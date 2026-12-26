import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { SMTPServer } from 'smtp-server';
import { boot } from './helpers.mjs';
import { startServer } from '../src/server.mjs';
import { Client as Api } from '../src/client.mjs';
import { TOOLS } from '../src/tools.mjs';

test('dados sobrevivem ao reinício do servidor', async () => {
  let s = await boot();
  await s.agent('filesystem_write', { path: '/Projetos/w/index.html', content: '<title>W</title>' });
  await s.agent('email_create_account', { username: 'bia', name: 'Bia' });
  await s.agent('desktop_customize', { theme: 'light', wallpaper: 'dunas' });
  await s.agent('game_install', { game_id: 'pares-celestes' });
  await s.user('browser_open', { url: '/Projetos/w/index.html' });
  const w = await s.user('desktop_open_app', { app: 'notepad' });
  await s.user('window_update', { id: w.window_id, geom: { x: 5, y: 6, w: 400, h: 300 } });
  const oldPath = s.os.browser.tab().t.content_path;
  await s.stop(true);

  s = await boot(s.dir);
  const st = await s.user('state_get');
  assert.deepEqual([st.settings.theme, st.settings.wallpaper], ['light', 'dunas']);
  assert.ok(st.games.some((g) => g.id === 'pares-celestes'));
  assert.deepEqual(st.windows.find((x) => x.id === w.window_id).geom, { x: 5, y: 6, w: 400, h: 300 });
  assert.ok((await s.agent('email_list_accounts')).accounts.some((a) => a.address === 'bia@planeto.local'));
  assert.ok((await s.agent('system_activity', { limit: 100 })).activity.some((a) => a.op === 'game_install'));
  const t = s.os.browser.tab().t;
  assert.equal(t.content_path, oldPath);
  assert.equal((await fetch(`http://127.0.0.1:${s.contentPort}${t.content_path}`)).status, 200);
  await s.stop();
});

test('duas instâncias não usam a mesma pasta', async () => {
  const s = await boot();
  await assert.rejects(startServer({ dir: s.dir, port: 0 }), /já está usando/);
  await s.stop();
});

test('servidor MCP: inicia o Planeto sozinho e executa ferramentas', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'planeto-mcp-'));
  const c = new Client({ name: 'teste', version: '1' });
  await c.connect(new StdioClientTransport({ command: process.execPath, args: ['plugin/dist/mcp.mjs'], env: { ...process.env, PLANETO_DATA_DIR: dir, PLANETO_PORT: '0' } }));
  try {
    const { tools } = await c.listTools();
    assert.deepEqual(tools.map((t) => t.name).sort(), Object.keys(TOOLS).sort());
    for (const n of 'desktop_open_app desktop_close_app desktop_list_apps filesystem_list filesystem_read filesystem_write filesystem_create_folder filesystem_delete filesystem_rename browser_open browser_get_page browser_get_console_errors email_send_internal email_read_inbox game_install game_launch game_stop game_list terminal_execute system_get_status'.split(' ')) assert.ok(tools.some((t) => t.name === n), n);
    const call = async (name, args = {}) => { const r = await c.callTool({ name, arguments: args }); return { err: r.isError, text: r.content[0].text }; };
    assert.match((await call('terminal_execute', { command: 'js -e "console.log(6*7)"' })).text, /"output": "42"/);
    const bad = await call('filesystem_read', { path: '/nao' });
    assert.ok(bad.err && /Não encontrado/.test(bad.text));
    assert.ok((await call('email_configure_external', {})).err);
  } finally {
    await c.close();
    await new Api('user', dir).op('system_shutdown').catch(() => {});
    await new Promise((r) => setTimeout(r, 600));
    rmSync(dir, { recursive: true, force: true });
  }
});

test('email externo: verifica credenciais, pede confirmação e entrega por SMTP', async () => {
  const got = [];
  const smtp = new SMTPServer({ disabledCommands: ['STARTTLS'], allowInsecureAuth: true, onAuth: (a, _s, cb) => (a.password === 'certa' ? cb(null, { user: a.username }) : cb(new Error('credencial recusada'))), onData: (st, _s, cb) => { let b = ''; st.on('data', (d) => (b += d)); st.on('end', () => { got.push(b); cb(); }); } });
  smtp.on('error', () => {});
  await new Promise((r) => smtp.listen(0, '127.0.0.1', r));
  const s = await boot();
  const cfg = { address: 'eu@exemplo.com', name: 'Eu', user: 'eu', password: 'certa', smtp_host: '127.0.0.1', smtp_port: smtp.server.address().port };
  await assert.rejects(s.agent('email_configure_external', cfg), /Só a pessoa/);
  await assert.rejects(s.user('email_configure_external', { ...cfg, password: 'errada' }), /recusou/);
  await s.user('email_configure_external', cfg);
  assert.doesNotMatch(s.os.db.get('SELECT config_enc c FROM email_accounts WHERE address=?', cfg.address).c, /certa/);
  assert.doesNotMatch(JSON.stringify(await s.agent('email_list_accounts')), /certa|config/);
  const r = await s.agent('email_send_external', { from: cfg.address, to: ['x@exemplo.com'], subject: 'Teste', body: 'Corpo' });
  assert.equal(r.status, 'aguardando_confirmacao');
  assert.equal(got.length, 0);
  assert.equal((await s.user('approval_decide', { approval_id: r.approval_id, approve: true })).status, 'aprovado');
  assert.match(got[0], /Subject: Teste[\s\S]*Corpo/);
  assert.equal((await s.agent('email_read_inbox', { account: cfg.address })).status, 'aguardando_confirmacao');
  await s.stop();
  await new Promise((r2) => smtp.close(r2));
});
