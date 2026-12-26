import assert from 'node:assert/strict';
import { test } from 'node:test';
import { b, closeAll, opts, p, problems, s, shot, until, win } from './setup.mjs';

test('sem link de acesso a interface não abre', opts, async () => {
  const c = await b.newContext();
  const q = await c.newPage();
  await q.goto(s.base);
  await q.getByText('não está autorizado').waitFor();
  assert.equal(await q.locator('#taskbar').isVisible(), false);
  await c.close();
});

test('menu iniciar abre app; janela arrasta, redimensiona, maximiza e minimiza', opts, async () => {
  await p.keyboard.press('Alt+Space');
  await p.getByLabel('Buscar aplicativos').fill('calc');
  await p.keyboard.press('Enter');
  const w = win('calculator');
  await w.waitFor();
  const before = await w.boundingBox();
  await p.mouse.move(before.x + 90, before.y + 15); await p.mouse.down(); await p.mouse.move(before.x + 290, before.y + 75, { steps: 4 }); await p.mouse.up();
  await until(() => s.os.desktop.byApp('calculator').geom.x === before.x + 200);
  const r = await w.boundingBox();
  await p.mouse.move(r.x + r.width - 5, r.y + r.height - 5); await p.mouse.down(); await p.mouse.move(r.x + r.width + 57, r.y + r.height + 37, { steps: 4 }); await p.mouse.up();
  await until(() => s.os.desktop.byApp('calculator').geom.w >= before.width + 55);
  await w.getByLabel('Maximizar').click();
  await until(async () => (await w.boundingBox()).width === 1280);
  await w.getByLabel('Maximizar').click();
  await w.getByLabel('Minimizar').click();
  await until(async () => !(await w.isVisible()));
  await p.locator('.task', { hasText: 'Calculadora' }).click();
  await until(() => w.isVisible());
});

test('calculadora respeita precedência', opts, async () => {
  const w = win('calculator');
  await w.locator('.calc').focus();
  for (const k of '2+3*4') await p.keyboard.press(k);
  await p.keyboard.press('Enter');
  assert.equal(await w.locator('output b').textContent(), '14');
  await w.getByRole('button', { name: '√' }).click();
  await p.keyboard.type('81'); await p.keyboard.press('Enter');
  assert.equal(await w.locator('output b').textContent(), '9');
  await closeAll();
});

test('explorador: cria pasta, abre com duplo clique, renomeia, exclui e restaura', opts, async () => {
  await p.locator('.dicon', { hasText: 'Arquivos' }).dblclick();
  const w = win('files');
  await w.getByRole('button', { name: 'Documentos' }).click();
  await w.getByRole('button', { name: 'Nova pasta' }).click();
  await p.locator('dialog input').fill('Fotos'); await p.keyboard.press('Enter');
  await w.locator('.file', { hasText: 'Fotos' }).dblclick();
  await until(() => s.os.desktop.byApp('files').state.path === '/Documentos/Fotos');
  await s.agent('filesystem_write', { path: '/Documentos/Fotos/do-claude.txt', content: 'x' });
  const f = w.locator('.file', { hasText: 'do-claude.txt' });
  await f.click();
  await p.keyboard.press('Control+a');
  await w.getByRole('button', { name: 'Renomear' }).click();
  await p.locator('dialog input').fill('novo.txt'); await p.keyboard.press('Enter');
  await w.locator('.file', { hasText: 'novo.txt' }).click({ button: 'right' });
  await shot('arquivos');
  await p.getByRole('menuitem', { name: 'Excluir' }).click();
  await until(() => !s.os.vfs.exists('/Documentos/Fotos/novo.txt'));
  await w.getByRole('button', { name: 'Lixeira' }).click();
  await w.locator('.file', { hasText: 'novo.txt' }).click();
  await w.getByRole('button', { name: 'Restaurar' }).click();
  await until(() => s.os.vfs.exists('/Documentos/Fotos/novo.txt'));
  await closeAll();
});

test('editor salva, executa e o navegador mostra erros com arquivo e linha', opts, async () => {
  await s.agent('project_create', { name: 'Meu Site' });
  await s.agent('desktop_open_app', { app: 'editor', path: '/Projetos/Meu Site/app.js' });
  const ed = win('editor');
  await ed.locator('.cm-content').click();
  await p.keyboard.press('Control+End');
  await p.keyboard.type('naoExiste();');
  await until(() => s.os.desktop.byApp('editor').state.dirty);
  await shot('editor');
  await ed.getByRole('button', { name: 'Executar' }).click();
  const w = win('browser');
  await w.locator('iframe').waitFor();
  await until(async () => /Console \(1\)/.test(await w.textContent()));
  const r = await s.agent('browser_get_console_errors', {});
  assert.equal(r.console[0].source, '/Projetos/Meu Site/app.js');
  assert.match(r.console[0].message, /naoExiste is not defined/);
  await w.getByRole('button', { name: /^Console/ }).click();
  await w.frameLocator('iframe').getByRole('button').click();
  assert.match((await s.agent('browser_get_page', {})).text, /Contar: 1/);
  await shot('navegador');
  await until(() => s.os.db.get("SELECT value FROM web_storage WHERE scope='site:/Projetos/Meu Site' AND key='n'")?.value === '1');
  await w.getByLabel('Recarregar').click();
  await until(async () => /Contar: 1/.test((await s.agent('browser_get_page', {})).text));
});

test('links, voltar, abas, favoritos e histórico', opts, async () => {
  await s.agent('filesystem_write', { path: '/Projetos/L/index.html', content: '<title>Um</title><a href="dois.html">ir</a>' });
  await s.agent('filesystem_write', { path: '/Projetos/L/dois.html', content: '<title>Dois</title>dois' });
  const w = win('browser');
  await w.getByLabel('Endereço').fill('/Projetos/L/index.html'); await p.keyboard.press('Enter');
  await w.frameLocator('iframe').getByText('ir').click();
  await until(() => s.os.browser.tab().t.title === 'Dois');
  await w.getByLabel('Voltar').click();
  await until(() => s.os.browser.tab().t.title === 'Um');
  await w.getByLabel('Favorito').click();
  await until(() => s.os.browser.bookmarks().length === 1);
  await w.getByLabel('Nova aba').click();
  await until(() => s.os.browser.tab().w.state.tabs.length === 2);
  await w.getByRole('button', { name: 'Um' }).first().waitFor();
  await w.getByLabel('Fechar Nova aba').click();
  await until(() => s.os.browser.tab().w.state.tabs.length === 1);
  await w.getByRole('button', { name: 'Histórico' }).click();
  await p.locator('dialog').getByRole('button', { name: 'Dois' }).waitFor();
  await p.locator('dialog').getByRole('button', { name: 'Fechar' }).click();
  await closeAll();
});

test('nenhum erro de JavaScript na interface', opts, () => assert.deepEqual(problems, []));
