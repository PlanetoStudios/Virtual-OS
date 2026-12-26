import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot } from './helpers.mjs';

let s;
before(async () => { s = await boot(); });
after(() => s.stop());

describe('arquivos', () => {
  test('cria, lê, edita, renomeia, move, copia e pesquisa', async () => {
    const { agent } = s;
    await agent('filesystem_write', { path: '/Documentos/a/b.txt', content: 'olá mundo' });
    assert.equal((await agent('filesystem_read', { path: '/Documentos/a/b.txt' })).content, 'olá mundo');
    await agent('filesystem_edit', { path: '/Documentos/a/b.txt', old_text: 'mundo', new_text: 'planeto' });
    await agent('filesystem_rename', { path: '/Documentos/a/b.txt', new_name: 'c.txt' });
    await agent('filesystem_move', { from: '/Documentos/a/c.txt', to: '/Downloads/c.txt' });
    await agent('filesystem_copy', { from: '/Documentos/a', to: '/Documentos/z' });
    await agent('filesystem_copy', { from: '/Downloads/c.txt', to: '/Documentos/z/d.txt' });
    const r = await agent('filesystem_search', { query: 'PLANETO', path: '/', content: true });
    assert.ok(r.results.some((x) => x.path === '/Documentos/z/d.txt' && x.line === 1));
  });
  test('binário volta em base64 sem perda', async () => {
    const b = Buffer.from([0, 255, 1, 128]).toString('base64');
    await s.agent('filesystem_write', { path: '/x.bin', content: b, encoding: 'base64' });
    const r = await s.agent('filesystem_read', { path: '/x.bin' });
    assert.deepEqual([r.encoding, r.content], ['base64', b]);
  });
  test('".." não sai da raiz virtual e o disco real é invisível', async () => {
    await assert.rejects(s.agent('filesystem_read', { path: '/../../../../etc/passwd' }), /Não encontrado: \/etc\/passwd/);
    await assert.rejects(s.agent('filesystem_write', { path: '/a\u0000b', content: '' }), /inválido/);
  });
  test('não move pasta para dentro de si nem sobrescreve destino', async () => {
    await s.agent('filesystem_create_folder', { path: '/m/n' });
    await assert.rejects(s.agent('filesystem_move', { from: '/m', to: '/m/n/m' }), /dentro dela/);
    await assert.rejects(s.agent('filesystem_move', { from: '/m', to: '/Documentos' }), /Já existe/);
    await assert.rejects(s.agent('filesystem_copy', { from: '/', to: '/m/raiz' }));
  });
  test('lixeira restaura no lugar e evita colisão de nome', async () => {
    await s.agent('filesystem_write', { path: '/r.txt', content: '1' });
    const d = await s.agent('filesystem_delete', { path: '/r.txt' });
    await s.agent('filesystem_write', { path: '/r.txt', content: '2' });
    assert.equal((await s.agent('filesystem_restore', { trash_id: d.trash_id })).path, '/r (1).txt');
    await assert.rejects(s.agent('filesystem_delete', { path: '/' }), /bloqueado/);
  });
  test('limite de tamanho por arquivo', async () => {
    await assert.rejects(s.agent('filesystem_write', { path: '/g', content: 'x'.repeat(10 * 1048576 + 1) }), /10 MB/);
  });
});

describe('terminal e sandbox', () => {
  const sh = (command, session = 't') => s.agent('terminal_execute', { command, session });
  test('pipes, redirecionamento, encadeamento e curingas', async () => {
    const r = await sh("mkdir -p /t && cd /t && echo 'b\na\nb' > l.txt; echo c >> l.txt; sort -u l.txt | head -n 2; touch q1 q2; ls q*; false || echo ok");
    assert.equal(r.output, 'a\nb\nq1\nq2\nok');
    assert.equal(r.cwd, '/t');
  });
  test('erros não derrubam a linha e o código de saída é o do último', async () => {
    const r = await sh('cat nada; echo fim');
    assert.match(r.output, /Não encontrado[^\n]*\nfim$/);
    assert.equal(r.exit_code, 0);
    assert.equal((await sh('grep zzz l.txt')).exit_code, 1);
  });
  test('comandos perigosos são bloqueados', async () => {
    for (const c of ['rm -rf /', 'rm -rf /*/..', 'sudo ls', 'bash -c id', 'dd if=/dev/zero of=/x', 'shutdown now', 'ssh a@b']) {
      const r = await sh(c);
      assert.equal(r.exit_code, 126, c);
    }
    assert.ok((await s.agent('filesystem_list', { path: '/' })).items.length > 5);
  });
  test('sintaxe não suportada é recusada em vez de ignorada', async () => {
    for (const c of ['echo $(id)', 'ls &', "echo 'a", 'ls |', 'ls > ']) assert.equal((await sh(c)).exit_code, 2, c);
  });
  test('JavaScript usa o disco virtual, módulos e temporizadores', async () => {
    await s.agent('filesystem_write', { path: '/t/m.js', content: 'module.exports = { dobro: (n) => n * 2 };' });
    await s.agent('filesystem_write', { path: '/t/p.js', content: "const { dobro } = require('./m'); const fs = require('fs'); fs.writeFileSync('s.txt', String(dobro(21))); setTimeout(() => console.log('fim', process.argv[2]), 5000);" });
    assert.equal((await sh('cd /t; js p.js oi && cat s.txt')).output, 'fim oi\n42');
    await s.agent('filesystem_write', { path: '/t/e.mjs', content: "import fs from 'node:fs'; import d from './d.mjs'; console.log(d, fs.existsSync('m.js'));" });
    await s.agent('filesystem_write', { path: '/t/d.mjs', content: 'export default 7;' });
    assert.equal((await sh('js e.mjs')).output, '7 true');
  });
  test('sandbox não enxerga o host', async () => {
    const r = await sh(`js -e "console.log(typeof fetch, typeof WebAssembly, typeof process.binding, Object.keys(process.env).length, typeof __host)"`);
    assert.equal(r.output, 'undefined undefined undefined 0 undefined');
    assert.match((await sh(`js -e "require('child_process')"`)).output, /indisponível/);
    assert.match((await sh(`js -e "fs.readFileSync('/etc/passwd')"`)).output, /Não encontrado/);
  });
  test('laço infinito, consumo de memória e rejeição são contidos', async () => {
    assert.equal((await sh('js -e "for(;;){}"')).exit_code, 124);
    assert.notEqual((await sh(`js -e "let a='x'; for(;;) a+=a"`)).exit_code, 0);
    const r = await sh(`js -e "(async () => { throw new Error('falhou') })()"`);
    assert.deepEqual([r.exit_code, /falhou/.test(r.output)], [1, true]);
    assert.equal((await sh('echo vivo')).output, 'vivo');
  });
});

describe('email', () => {
  test('entrega interna, resposta, aviso de não entrega', async () => {
    await s.agent('email_create_account', { username: 'ana', name: 'Ana' });
    const r = await s.agent('email_send_internal', { from: 'claude@planeto.local', to: ['Ana <ana@planeto.local>', 'ninguem@planeto.local'], subject: 'Olá', body: 'corpo secreto' });
    assert.deepEqual([r.delivered, r.failed], [['ana@planeto.local'], ['ninguem@planeto.local']]);
    const box = await s.agent('email_read_inbox', { account: 'ana@planeto.local' });
    assert.equal(box.messages[0].read, false);
    assert.equal((await s.agent('email_read_message', { id: box.messages[0].id })).body, 'corpo secreto');
    assert.equal((await s.agent('email_read_inbox', { account: 'ana@planeto.local', unread_only: true })).messages.length, 0);
    assert.match((await s.agent('email_read_inbox', { account: 'claude@planeto.local' })).messages[0].subject, /Não entregue/);
  });
  test('conta virtual não envia para fora', async () => {
    await assert.rejects(s.agent('email_send_internal', { from: 'claude@planeto.local', to: ['x@gmail.com'], subject: '', body: '' }), /só enviam/);
    await assert.rejects(s.agent('email_create_account', { username: 'a@b', name: 'x' }), /Parâmetros inválidos/);
  });
});

describe('projetos, jogos e apps', () => {
  test('projeto com tarefas', async () => {
    const p = await s.agent('project_create', { name: 'Loja', template: 'script' });
    const t = (await s.agent('project_task', { action: 'add', project_id: p.id, title: 'Testar' })).tasks[0];
    assert.equal((await s.agent('project_task', { action: 'update', task_id: t.id, status: 'feito' })).tasks[0].status, 'feito');
    assert.equal((await s.agent('project_run', { project_id: p.id })).output, 'Olá do Planeto!');
    await assert.rejects(s.agent('project_create', { name: 'Loja' }), /Já existe/);
  });
  test('instala do catálogo, cria jogo, atualiza e desinstala', async () => {
    const l = await s.agent('game_list');
    assert.ok(l.installed.some((g) => g.id === 'orbita'));
    await s.agent('game_install', { game_id: 'pares-celestes' });
    await assert.rejects(s.agent('game_install', { game_id: 'pares-celestes' }), /já está instalado/);
    const mk = (n) => s.agent('game_install', { game_id: 'meu', name: 'Meu', files: [{ path: 'index.html', content: `<h1>${n}</h1>` }] });
    await mk(1); await mk(2);
    assert.equal((await s.agent('filesystem_read', { path: '/Jogos/meu/index.html' })).content, '<h1>2</h1>');
    await assert.rejects(s.agent('game_install', { game_id: 'mau', name: 'M', files: [{ path: '../../x.html', content: '' }, { path: 'index.html', content: '' }] }), /dentro da pasta/);
    await s.agent('game_uninstall', { game_id: 'meu' });
    assert.ok(!(await s.agent('game_list')).installed.some((g) => g.id === 'meu'));
  });
  test('apps essenciais não saem; os demais voltam pela loja', async () => {
    await assert.rejects(s.agent('app_uninstall', { app_id: 'files' }), /essencial/);
    await s.agent('app_uninstall', { app_id: 'calculator' });
    await assert.rejects(s.agent('desktop_open_app', { app: 'calculator' }), /não está instalado/);
    await s.agent('app_install', { app_id: 'calculator' });
    assert.equal((await s.agent('desktop_open_app', { app: 'Calculadora' })).app, 'calculator');
  });
  test('fechar com alterações não salvas exige force', async () => {
    const w = await s.agent('desktop_open_app', { app: 'editor' });
    await s.user('window_update', { id: w.window_id, state: { dirty: true } });
    await assert.rejects(s.agent('desktop_close_app', { window_id: w.window_id }), /não salvas/);
    await s.agent('desktop_close_app', { window_id: w.window_id, force: true });
  });
});
