import assert from 'node:assert/strict';
import { test } from 'node:test';
import { b, closeAll, opts, p, problems, s, shot, until, win } from './setup.mjs';

test('página isolada não alcança a interface nem a API', opts, async () => {
  await s.agent('filesystem_write', { path: '/Projetos/mau/index.html', content: `<title>mau</title><body><script>
    const r = []; const t = (n, f) => { try { f(); r.push(n + ':PASSOU'); } catch { r.push(n + ':negado'); } };
    t('dom', () => parent.document.body); t('ls', () => parent.localStorage.getItem('planeto-token')); t('cookie', () => document.cookie);
    fetch('http://127.0.0.1:${s.port}/api/health').then(() => r.push('api:PASSOU'), () => r.push('api:negado')).then(() => fetch('https://example.com', { mode: 'no-cors' })).then(() => r.push('net:PASSOU'), () => r.push('net:negado')).then(() => { document.body.textContent = r.join(' '); });
  </script>` });
  await s.agent('browser_open', { url: '/Projetos/mau/index.html' });
  const text = await until(async () => { const x = (await s.agent('browser_get_page', {})).text; return /net:/.test(x) && x; });
  assert.equal(text, 'dom:negado ls:negado cookie:negado api:negado net:negado');
  await closeAll();
});

test('jogo roda em janela própria e o progresso persiste', opts, async () => {
  const r = await s.agent('game_launch', { game_id: 'orbita' });
  assert.deepEqual([r.rendered, r.console], [true, []]);
  const w = win('orbita');
  await until(async () => p.evaluate(() => document.activeElement?.tagName === 'IFRAME'));
  await p.keyboard.press('Space');
  await p.waitForTimeout(900);
  await shot('orbita');
  // Sem saltar, a órbita decai e a partida termina, gravando o progresso.
  await until(() => s.os.db.get("SELECT value FROM web_storage WHERE scope='pkg:orbita'"), 25_000);
  await s.agent('game_stop', { game_id: 'orbita' });
  await until(async () => !(await w.count()));
  assert.equal((await s.agent('game_list')).installed.find((g) => g.id === 'orbita').has_save, true);
});

test('apps da loja instalam e abrem sem erros', opts, async () => {
  await s.agent('desktop_open_app', { app: 'store' });
  const w = win('store');
  await shot('loja');
  for (const n of ['Pintura', 'Cronômetro']) {
    const c = w.locator('.card', { hasText: n });
    await c.getByRole('button', { name: 'Instalar' }).click();
    await c.getByRole('button', { name: 'Abrir' }).click();
    const id = n === 'Pintura' ? 'pintura' : 'cronometro';
    await until(() => s.os.desktop.byApp(id) && s.os.web.get(s.os.desktop.byApp(id).id)?.rendered);
    assert.deepEqual((await s.agent('browser_get_console_errors', { window_id: s.os.desktop.byApp(id).id })).console, []);
    await s.agent('desktop_close_app', { app: id });
  }
  await s.agent('game_install', { game_id: 'pares-celestes' });
  assert.deepEqual((await s.agent('game_launch', { game_id: 'pares-celestes' })).console, []);
  await shot('pares');
  await closeAll();
});

test('email: escrever, receber e responder', opts, async () => {
  await s.agent('email_send_internal', { from: 'claude@planeto.local', to: ['voce@planeto.local'], subject: 'Relatório pronto', body: 'O projeto está em /Projetos.' });
  await s.agent('desktop_open_app', { app: 'email' });
  const w = win('email');
  await w.locator('.mail', { hasText: 'Relatório pronto' }).click();
  await shot('email');
  await w.getByRole('button', { name: 'Responder' }).click();
  await w.getByLabel('Mensagem').fill('Obrigado!');
  await w.getByRole('button', { name: 'Enviar', exact: true }).click();
  const m = await until(async () => (await s.agent('email_read_inbox', { account: 'claude@planeto.local' })).messages[0]);
  assert.deepEqual([m.subject, m.preview], ['Re: Relatório pronto', 'Obrigado!']);
  await closeAll();
});

test('terminal mostra comandos do Claude e da pessoa', opts, async () => {
  await s.agent('desktop_open_app', { app: 'terminal' });
  const w = win('terminal');
  await s.agent('terminal_execute', { command: 'echo feito-pelo-claude' });
  await w.getByText('feito-pelo-claude').last().waitFor();
  await w.getByLabel('Comando').fill('pwd'); await p.keyboard.press('Enter');
  await until(() => s.os.db.get("SELECT 1 FROM terminal_log WHERE command='pwd' AND actor='user'"));
  await closeAll();
});

test('confirmação aparece para a pessoa e libera a ação', opts, async () => {
  await s.agent('filesystem_write', { path: '/apagar.txt', content: 'x' });
  const call = s.agent('filesystem_delete', { path: '/apagar.txt', permanent: true });
  await p.getByText('O Claude pede a sua confirmação').waitFor();
  await shot('confirmacao');
  await p.getByRole('button', { name: 'Permitir' }).click();
  assert.equal((await call).restorable, false);
  const no = assert.rejects(s.agent('filesystem_empty_trash', {}), /recusou/);
  await p.getByRole('button', { name: 'Recusar' }).click();
  await no;
});

test('projetos, gerenciador de tarefas e configurações', opts, async () => {
  await s.agent('project_create', { name: 'Meu Site' });
  await s.agent('project_task', { action: 'add', project_id: 1, title: 'Publicar' });
  await s.agent('desktop_open_app', { app: 'projects' });
  await win('projects').getByLabel('Mover para Fazendo').click();
  await until(() => s.os.projects.get(1).tasks[0].status === 'fazendo');
  await shot('projetos');
  await s.agent('desktop_open_app', { app: 'taskmanager' });
  await win('taskmanager').getByRole('button', { name: 'Atividades' }).click();
  await win('taskmanager').getByText('project_create').first().waitFor();
  await win('taskmanager').getByRole('button', { name: 'Recursos' }).click();
  await win('taskmanager').getByText('Disco virtual').waitFor();
  await s.agent('desktop_open_app', { app: 'settings' });
  const w = win('settings');
  await w.getByRole('button', { name: 'Permissões' }).click();
  await w.getByLabel('Acessar sites públicos').selectOption('deny');
  await until(() => s.os.permissions.mode('internet') === 'deny');
  await s.user('permissions_set', { capability: 'internet', mode: 'allow' });
  await w.getByRole('button', { name: 'Contas de email' }).click();
  await w.getByText('Provedores reais').waitFor();
  await w.getByRole('button', { name: 'Aparência' }).click();
  await w.getByRole('button', { name: 'Claro' }).click();
  await until(async () => (await p.evaluate(() => document.documentElement.dataset.theme)) === 'light');
  await w.getByLabel('Dunas').click();
  await shot('claro');
  await closeAll();
});

test('rascunho não salvo sobrevive a recarregar a página', opts, async () => {
  await s.agent('desktop_open_app', { app: 'notepad' });
  await win('notepad').getByLabel('Texto').fill('rascunho importante');
  await until(() => s.os.desktop.byApp('notepad').state.draft === 'rascunho importante');
  p.once('dialog', (d) => d.accept());
  await p.reload();
  await until(async () => (await win('notepad').getByLabel('Texto').inputValue().catch(() => '')) === 'rascunho importante');
  await closeAll();
});

test('celular: janelas ocupam a tela e nada transborda', opts, async () => {
  const c = await b.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
  const q = await c.newPage();
  await q.goto(`${s.base}/#codigo=${s.os.auth.loginCode('user')}`);
  await q.locator('#taskbar').waitFor();
  await shot('celular-inicio', q);
  for (const a of ['files', 'email', 'projects', 'settings']) {
    await s.agent('desktop_open_app', { app: a });
    const w = q.locator(`.win[data-app="${a}"]`);
    await w.waitFor();
    const r = await w.boundingBox();
    assert.deepEqual([r.x, Math.round(r.width)], [0, 390]);
    assert.ok(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth), a);
    await shot(`celular-${a}`, q);
  }
  await c.close();
});

test('nenhum erro de JavaScript na interface', opts, () => assert.deepEqual(problems, []));
