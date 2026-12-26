import assert from 'node:assert/strict';
import { test } from 'node:test';
import { closeAll, opts, p, problems, s, shot, until, win } from './setup.mjs';

const lerModelo = (path) => JSON.parse(s.os.vfs.read(path).toString('utf8'));
const tela = async (app, nome) => { const c = win(app).getByLabel(nome), b = await c.boundingBox(); return { c, em: (x, y) => [b.x + b.width * x, b.y + b.height * y] }; };
const arrasta = async (de, ate, teclas) => { if (teclas) await p.keyboard.down(teclas); await p.mouse.move(...de); await p.mouse.down(); await p.mouse.move((de[0] + ate[0]) / 2, (de[1] + ate[1]) / 2); await p.mouse.move(...ate, { steps: 4 }); await p.mouse.up(); if (teclas) await p.keyboard.up(teclas); };
const salvar = async (app, nome) => { await win(app).getByRole('button', { name: 'Salvar', exact: true }).click(); const d = p.getByRole('dialog', { name: 'Salvar modelo' }); await d.getByLabel('Nome do arquivo').fill(nome); await d.getByRole('button', { name: 'Salvar aqui' }).click(); await d.waitFor({ state: 'detached' }); };
const erros = async (tab_id) => { const r = await s.agent('browser_get_console_errors', tab_id ? { tab_id } : {}); assert.ok(r.rendered, JSON.stringify(r)); return r.console; };
const mexido = (app) => s.os.desktop.windows().find((w) => w.app === app).state.dirty;

test('2D: desenha, redimensiona, desfaz, anima, salva e exporta uma pasta que roda', opts, async () => {
  await s.user('desktop_open_app', { app: 'modeler2d' });
  const w = win('modeler2d');
  await w.getByLabel('Área de desenho').waitFor();
  const { em } = await tela('modeler2d', 'Área de desenho');
  await w.getByRole('button', { name: /^Retângulo/ }).click();
  await arrasta(em(0.4, 0.35), em(0.6, 0.65));
  await w.getByRole('heading', { name: 'Retângulo' }).waitFor();
  const largura = w.getByLabel('Largura', { exact: true }).first(), antes = Number(await largura.inputValue());
  await arrasta(em(0.6, 0.65), em(0.65, 0.7)); // puxador do canto
  await until(async () => Number(await largura.inputValue()) > antes);
  await p.keyboard.press('Control+z');
  await until(async () => Number(await largura.inputValue()) === antes);
  await w.getByLabel('Giro (graus)').fill('30'); await p.keyboard.press('Enter');
  await w.getByRole('button', { name: /^Elipse/ }).click();
  await arrasta(em(0.44, 0.4), em(0.5, 0.5), 'Shift');
  await w.getByRole('button', { name: /^Polígono/ }).click();
  for (const q of [[0.4, 0.75], [0.6, 0.75], [0.5, 0.85]]) await p.mouse.click(...em(...q));
  await p.keyboard.press('Enter');
  await w.getByRole('heading', { name: 'Polígono' }).waitFor();
  await w.getByRole('button', { name: /^Traço livre/ }).click();
  await arrasta(em(0.4, 0.2), em(0.6, 0.25));
  assert.equal(await w.locator('.camadas button').count(), 4);
  await w.getByRole('button', { name: '+ Quadro' }).click();
  assert.equal(await w.locator('.qd').count(), 2);
  await w.getByRole('button', { name: 'Tocar' }).click(); await w.getByRole('button', { name: 'Parar' }).click();
  await shot('modelador2d');
  await salvar('modeler2d', 'nave');
  const m = lerModelo('/Documentos/nave.modelo2d.json');
  assert.deepEqual(m.quadros[0].formas.map((f) => f.f), ['ret', 'elipse', 'poligono', 'traco']);
  assert.equal(m.quadros[0].formas[0].giro, 30);
  assert.equal(m.quadros[0].formas[1].l, m.quadros[0].formas[1].a);
  await until(() => mexido('modeler2d') === false);
  await w.getByRole('button', { name: 'Exportar código' }).click();
  const d = p.getByRole('dialog', { name: 'Exportar código' });
  await d.getByLabel('Nome no código').fill('minhaNave');
  await d.getByRole('button', { name: 'Pasta pronta' }).click();
  await until(async () => (await d.locator('.codigo').textContent()).includes('const minhaNave'));
  await shot('exportar');
  await d.getByRole('button', { name: 'Exportar', exact: true }).click();
  await until(() => s.os.vfs.exists('/Documentos/minhaNave/motor.js'));
  const quadro = p.frameLocator('.win[data-app="browser"] iframe');
  await quadro.locator('canvas').first().waitFor();
  await p.waitForTimeout(500);
  await shot('exportado2d');
  assert.deepEqual(await erros(), []);
});

test('2D: pixel art com lápis, balde e borracha; mudança do Claude aparece na hora', opts, async () => {
  await closeAll();
  await s.user('desktop_open_app', { app: 'modeler2d' });
  const w = win('modeler2d');
  await w.getByRole('button', { name: 'Novo', exact: true }).click();
  const d = p.getByRole('dialog', { name: 'Novo modelo 2D' });
  await d.getByLabel('Nome').fill('Bicho'); await d.getByLabel('Tipo').selectOption('pixels'); await d.getByLabel('Tamanho').selectOption('8'); await d.getByRole('button', { name: 'Criar' }).click();
  const { em } = await tela('modeler2d', 'Área de desenho');
  await w.getByRole('button', { name: 'Cor 3, #b13e53' }).click();
  await w.getByRole('button', { name: /^Balde/ }).click(); await p.mouse.click(...em(0.5, 0.5));
  await w.getByRole('button', { name: /^Borracha/ }).click(); await p.mouse.click(...em(0.5, 0.5));
  await salvar('modeler2d', 'bicho');
  const l = lerModelo('/Documentos/bicho.modelo2d.json').quadros[0].linhas.join('');
  assert.equal(l.length, 64); assert.equal([...l].filter((x) => x === '2').length, 63);
  await shot('pixels');
  await s.agent('model_create', { path: '/Documentos/bicho', model: { tipo: '2d', modo: 'pixels', nome: 'Trocado', largura: 8, altura: 8, quadros: [['0'], ['1'], ['2']] } });
  await until(async () => (await w.locator('.qd').count()) === 3);
});

test('3D: cria peças, move pelo eixo, puxa uma face, salva e exporta', opts, async () => {
  await closeAll();
  await s.user('desktop_open_app', { app: 'modeler3d' });
  const w = win('modeler3d');
  await w.getByLabel('Vista 3D').waitFor();
  const { em } = await tela('modeler3d', 'Vista 3D');
  await p.waitForTimeout(300);
  await p.mouse.click(...em(0.5, 0.5));
  await w.getByRole('heading', { name: 'Cubo' }).waitFor();
  const y = w.getByLabel('Y', { exact: true }).first(), y0 = Number(await y.inputValue());
  await arrasta(em(0.5, 0.5), em(0.6, 0.52)); // corpo: anda no chão
  await until(async () => Number(await w.getByLabel('X', { exact: true }).first().inputValue()) !== 0);
  assert.equal(Number(await y.inputValue()), y0);
  await p.keyboard.press('Control+z');
  await p.waitForTimeout(100);
  const [cx, cy] = em(0.5, 0.5);
  await arrasta([cx, cy - 66], [cx, cy - 116]); // seta Y
  await until(async () => Number(await y.inputValue()) > y0);
  await w.getByRole('button', { name: /^Faces/ }).click();
  await p.mouse.click(cx, cy - 30);
  await w.getByRole('button', { name: 'Puxar face' }).click();
  await w.getByRole('heading', { name: 'Malha' }).waitFor();
  await shot('faces');
  await w.getByRole('button', { name: /^Mover/ }).click();
  for (const n of ['Esfera', 'Cilindro', 'Anel']) { await w.getByRole('button', { name: /^Nova peça/ }).click(); await p.getByRole('menuitem', { name: n }).click(); await w.getByRole('heading', { name: n }).waitFor(); }
  await w.getByRole('button', { name: 'Enquadrar' }).click();
  await shot('modelador3d');
  await w.getByRole('button', { name: /^Girar/ }).click(); await shot('girar');
  await salvar('modeler3d', 'coisa');
  const m = lerModelo('/Documentos/coisa.modelo3d.json');
  assert.deepEqual(m.pecas.map((x) => x.forma), ['malha', 'esfera', 'cilindro', 'toro']);
  assert.equal(m.pecas[0].vertices.length, 12); assert.equal(m.pecas[0].faces.length, 10);
  await w.getByRole('button', { name: 'Exportar código' }).click();
  const d = p.getByRole('dialog', { name: 'Exportar código' });
  await d.getByRole('button', { name: 'Pasta pronta' }).click(); await d.getByRole('button', { name: 'Exportar', exact: true }).click();
  await p.frameLocator('.win[data-app="browser"] iframe').locator('canvas').first().waitFor();
  await p.waitForTimeout(700);
  assert.deepEqual(await erros(), []);
  await shot('exportado3d');
});

test('projetos com motor abrem sem erros, e o rascunho sobrevive a recarregar', opts, async () => {
  await closeAll();
  for (const t of ['jogo2d', 'jogo3d']) {
    const j = await s.agent('project_create', { name: t, template: t }), r = await s.agent('browser_open', { url: `${j.path}/index.html` });
    await p.waitForTimeout(900);
    assert.deepEqual(await erros(r.tab_id), [], t);
    await shot(t);
  }
  await closeAll();
  await s.user('desktop_open_app', { app: 'modeler3d' });
  const w = win('modeler3d');
  await w.getByRole('button', { name: /^Nova peça/ }).click(); await p.getByRole('menuitem', { name: 'Cone' }).click();
  await until(() => s.os.desktop.windows()[0].state.draft?.includes('"cone"'));
  await p.reload();
  await w.locator('.camadas button', { hasText: 'Cone' }).waitFor();
  await closeAll();
  assert.deepEqual(problems, []);
});
