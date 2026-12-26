import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, test } from 'node:test';
import { statSync } from 'node:fs';
import path from 'node:path';
import { boot } from './helpers.mjs';
import { extract, isPrivateIp } from '../src/netguard.mjs';
import { OPS } from '../src/tools.mjs';
import { Permissions } from '../src/permissions.mjs';

let s;
before(async () => { s = await boot(); });
after(() => s.stop());
const get = (port, p, headers) => new Promise((ok, no) => http.get({ host: '127.0.0.1', port, path: p, headers }, (r) => { let b = ''; r.on('data', (d) => (b += d)); r.on('end', () => ok({ status: r.statusCode, body: b, headers: r.headers })); }).on('error', no));

describe('acesso à API', () => {
  test('exige token, Host e Origin corretos', async () => {
    assert.equal((await s.raw('system_get_status', {}, {})).status, 401);
    assert.equal((await s.raw('system_get_status', {}, { 'x-planeto-token': 'x' })).status, 401);
    assert.equal((await s.raw('system_get_status', {}, { 'x-planeto-token': s.keys.agent, origin: 'https://mau.example' })).status, 403);
    assert.equal((await get(s.port, '/', { host: 'mau.example' })).status, 403);
  });
  test('estáticos não saem da pasta web', async () => {
    for (const p of ['/../package.json', '/%2e%2e/%2e%2e/package.json', '/..%2f..%2fpackage.json']) assert.equal((await get(s.port, p)).status, 404, p);
  });
  test('código de acesso vale uma vez', async () => {
    const code = s.os.auth.loginCode('user');
    const go = () => fetch(`${s.base}/api/login`, { method: 'POST', body: JSON.stringify({ code }) });
    assert.equal((await go()).status, 200);
    assert.equal((await go()).status, 401);
  });
  test('segredos ficam restritos ao dono', { skip: process.platform === 'win32' }, () => {
    for (const f of ['auth.json', 'planeto.db', 'runtime.json']) assert.equal(statSync(path.join(s.dir, f)).mode & 0o077, 0, f);
  });
});

describe('conteúdo isolado', () => {
  test('URL assinada só alcança a pasta da página', async () => {
    await s.user('filesystem_write', { path: '/Projetos/p/index.html', content: '<head></head>oi' });
    await s.user('filesystem_write', { path: '/Documentos/segredo.txt', content: 'x' });
    await s.user('browser_open', { url: '/Projetos/p/index.html' });
    const url = s.os.browser.tab().t.content_path;
    const ok = await get(s.contentPort, url);
    assert.equal(ok.status, 200);
    assert.match(ok.headers['content-security-policy'], /^sandbox allow-scripts/);
    assert.doesNotMatch(ok.headers['content-security-policy'], /allow-same-origin|https:/);
    const dir = url.slice(0, url.lastIndexOf('/'));
    assert.equal((await get(s.contentPort, dir + '/..%2f..%2fDocumentos/segredo.txt')).status, 403);
    assert.equal((await get(s.contentPort, dir.replace(/^\/s\/.{4}/, '/s/AAAA') + '/index.html')).status, 403);
    assert.equal((await get(s.contentPort, '/api/op/state_get')).status, 403);
  });
  test('dados salvos não escapam do script injetado', async () => {
    const t = s.os.browser.tab().t;
    await s.user('web_storage_set', { target: t.id, key: 'k', value: '</script><script>mau()' });
    assert.doesNotMatch((await get(s.contentPort, t.content_path)).body, /<\/script><script>mau/);
  });
});

describe('permissões e confirmação', () => {
  test('toda operação do Claude tem regra de permissão', () => {
    const p = new Permissions(s.os);
    const sample = { url: '/x', account: 'x', id: 1 };
    for (const [op, d] of Object.entries(OPS)) if (!d.userOnly) assert.notDeepEqual(p.check(op, sample), { mode: 'deny', caps: [op] }, op);
  });
  test('Claude não altera permissões, não aprova e não desliga', async () => {
    for (const [op, a] of [['permissions_set', { capability: 'fs.purge', mode: 'allow' }], ['approval_decide', { approval_id: 'x', approve: true }], ['system_reset', { confirm: 'APAGAR TUDO' }], ['settings_set', { page_network: true }]]) await assert.rejects(s.agent(op, a), /Só a pessoa/);
  });
  test('exclusão definitiva só acontece depois da aprovação', async () => {
    await s.agent('filesystem_write', { path: '/adeus.txt', content: 'x' });
    const r = await s.agent('filesystem_delete', { path: '/adeus.txt', permanent: true });
    assert.equal(r.status, 'aguardando_confirmacao');
    assert.ok(s.os.vfs.exists('/adeus.txt'));
    await s.user('approval_decide', { approval_id: r.approval_id, approve: true });
    assert.ok(!s.os.vfs.exists('/adeus.txt'));
    assert.equal(s.os.vfs.trashList().length, 0);
    assert.equal((await s.agent('system_approval_status', { approval_id: r.approval_id })).status, 'aprovado');
    await assert.rejects(s.user('approval_decide', { approval_id: r.approval_id, approve: true }), /já foi respondido/);
  });
  test('recusa não executa', async () => {
    await s.agent('filesystem_write', { path: '/fica.txt', content: 'x' });
    const r = await s.agent('filesystem_delete', { path: '/fica.txt', permanent: true });
    await s.user('approval_decide', { approval_id: r.approval_id, approve: false });
    assert.ok(s.os.vfs.exists('/fica.txt'));
  });
  test('bloqueio vale também por dentro do terminal e do sandbox', async () => {
    await s.user('permissions_set', { capability: 'fs.write', mode: 'deny' });
    try {
      await assert.rejects(s.agent('filesystem_write', { path: '/n.txt', content: '' }), /Permissão negada/);
      await s.agent('terminal_execute', { command: 'echo x > /n.txt; touch /n.txt; js -e "fs.writeFileSync(\'/n.txt\',\'x\')"; open /fica.txt' });
      assert.ok(!s.os.vfs.exists('/n.txt'));
    } finally { await s.user('permissions_set', { capability: 'fs.write', mode: 'allow' }); }
    await s.user('permissions_set', { capability: 'internet', mode: 'deny' });
    try {
      await assert.rejects(s.agent('browser_open', { url: 'https://example.com' }), /Permissão negada/);
      assert.equal((await s.agent('terminal_execute', { command: 'curl https://example.com' })).exit_code, 126);
      assert.match((await s.agent('terminal_execute', { command: 'open https://example.com' })).output, /Permissão negada/);
    } finally { await s.user('permissions_set', { capability: 'internet', mode: 'allow' }); }
  });
  test('registro não guarda conteúdo, corpo nem senha', async () => {
    await s.agent('filesystem_write', { path: '/l.txt', content: 'SEGREDO-123' });
    await s.user('email_configure_external', { address: 'a@b.com', user: 'a', password: 'SENHA-123', smtp_host: '127.0.0.1', smtp_port: 1 }).catch(() => {});
    const a = JSON.stringify((await s.agent('system_activity', { limit: 100 })).activity);
    assert.doesNotMatch(a, /SEGREDO-123|SENHA-123/);
    assert.match(a, /password=\(9\)/);
  });
});

describe('rede', () => {
  test('endereços internos são recusados', async () => {
    for (const ip of ['127.0.0.1', '10.1.1.1', '169.254.169.254', '192.168.0.1', '::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1', 'fd00::1', '0.0.0.0', '64:ff9b::a00:1']) assert.ok(isPrivateIp(ip), ip);
    for (const ip of ['1.1.1.1', '2606:4700::1111', '::ffff:1.1.1.1']) assert.ok(!isPrivateIp(ip), ip);
    for (const u of [`${s.base}/`, 'http://localhost/', 'http://2130706433/', 'http://0x7f.1/', 'http://[::1]/', 'http://[::ffff:127.0.0.1]/', 'http://169.254.169.254/latest', 'http://intranet/', 'http://a.internal/']) assert.match((await s.agent('browser_open', { url: u })).error, /bloqueado/, u);
    await assert.rejects(s.agent('browser_open', { url: 'file:///etc/passwd' }), /Protocolo/);
    await assert.rejects(s.agent('browser_open', { url: 'javascript:alert(1)' }), /Protocolo/);
  });
  test('extração de texto e links', () => {
    const r = extract('<title>A &amp; B</title><body><script>x()</script><p>Ol&aacute;</p><a href="/p">ir</a><a href="javascript:x">n</a>', 'https://e.com/d/');
    assert.deepEqual([r.title, r.text.startsWith('Olá'), r.links], ['A & B', true, [{ text: 'ir', url: 'https://e.com/p' }]]);
  });
});
