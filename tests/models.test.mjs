/** Modelos: gravação, código gerado, exportação e projetos com motor, pelas mesmas operações do MCP. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FORMAS_3D, gerarCodigo, identificador, normalizar } from '../plugin/web/js/modelos.js';
import { geometria } from '../plugin/web/js/motor.js';
import { boot } from './helpers.mjs';

const importar = (codigo) => import(`data:text/javascript;base64,${Buffer.from(codigo).toString('base64')}`);
const NAVE = { tipo: '2d', nome: 'Nave Azul', largura: 32, altura: 32, quadros: [{ formas: [{ f: 'poligono', x: 16, y: 16, pontos: [[0, -12], [10, 10], [-10, 10]], cor: '#41a6f6' }] }, { formas: [{ f: 'elipse', x: 16, y: 16, l: 8, a: 8 }] }] };
const CASA = { tipo: '3d', nome: 'Casa', pecas: [{ forma: 'cubo', cores: { 0: '#ff0000' }, pos: [0, 0.5, 0] }, { forma: 'piramide', pos: [0, 1.5, 0], giro: [0, 45, 0] }] };

test('código 2D desenha com comandos comuns de canvas, sem o motor', async () => {
  const { id, codigo } = gerarCodigo(NAVE), m = await importar(codigo);
  assert.equal(id, 'naveAzul'); assert.equal(m.default, m.naveAzul);
  const feito = [], c = new Proxy({}, { get: (_, k) => (...a) => feito.push([k, ...a]), set: (_, k, v) => { feito.push([k, v]); return true; } });
  m.naveAzul.desenhar(c, 100, 50, { quadro: 3, escala: 2, espelhar: true });
  assert.deepEqual(feito[1], ['translate', 100, 50]); assert.deepEqual(feito[3], ['scale', -2, 2]);
  assert.ok(feito.some(([k]) => k === 'ellipse')); // quadro 3 de 2 = quadro 1
  assert.equal(feito.filter(([k]) => k === 'save').length, feito.filter(([k]) => k === 'restore').length);
});

test('código 3D carrega todas as formas, com cores por face', async () => {
  const { casa } = await importar(gerarCodigo(CASA).codigo), g = geometria(casa);
  assert.equal(g.posicoes.length, 18 * 9);
  assert.deepEqual([...g.cores.slice(0, 3)], [1, 0, 0]);
  const todas = { tipo: '3d', nome: 'todas', pecas: FORMAS_3D.filter((f) => f !== 'malha').map((forma) => ({ forma })) };
  assert.ok((await importar(gerarCodigo(todas).codigo)).todas.pecas.every((p) => p.t.every((i) => i < p.v.length / 3)));
});

test('nome malicioso não escapa para o código', async () => {
  const nome = `*/ globalThis.furo = 1; </script><script>'\\"\u2028`;
  for (const m of [{ ...NAVE, nome }, { ...CASA, nome, pecas: [{ ...CASA.pecas[0], nome }] }]) {
    const { codigo } = gerarCodigo(m, { nome });
    assert.doesNotMatch(codigo, /<\/?script/i);
    await importar(codigo);
    assert.equal(globalThis.furo, undefined);
  }
  assert.throws(() => normalizar({ tipo: '3d', pecas: [{ forma: 'cubo', cor: "red';x" }] }), /cor/);
  assert.equal(identificador('class'), 'modeloClass'); assert.equal(identificador('9 vidas'), 'modelo9Vidas'); assert.equal(identificador('minhaNave'), 'minhaNave'); assert.equal(identificador('ção!'), 'cao');
});

test('operações: cria, exporta nos quatro modos e respeita permissões', async (t) => {
  const s = await boot();
  t.after(() => s.stop());
  const ler = (p) => s.os.vfs.read(p).toString('utf8');
  const g = await s.agent('engine_guide', {});
  assert.match(g.guide, /Jogo\(/);
  const c = await s.agent('model_create', { path: '/Documentos/nave', model: NAVE });
  assert.equal(c.path, '/Documentos/nave.modelo2d.json'); assert.equal(c.frames, 2);
  await assert.rejects(s.agent('model_create', { path: '/Documentos/x', model: { tipo: '3d', pecas: [{ forma: 'bola' }] } }), /pecas\[0\]\.forma/);
  assert.deepEqual((await s.agent('model_export', { path: c.path, mode: 'arquivo' })).files, ['/Documentos/naveAzul.js']);
  assert.match(ler('/Documentos/naveAzul.js'), /^export const naveAzul/m);
  const cod = await s.agent('model_export', { model: CASA, mode: 'codigo', name: 'Lar' });
  assert.match(cod.code, /^const lar = /m);
  const pasta = await s.agent('model_export', { path: c.path, mode: 'pasta', to: '/Projetos/n' });
  assert.deepEqual(pasta.files, ['/Projetos/n/naveAzul.js', '/Projetos/n/index.html', '/Projetos/n/motor.js']);
  const outra = await s.agent('model_export', { model: CASA, mode: 'pasta', to: '/Projetos/n' });
  assert.equal(outra.page, '/Projetos/n/exemplo.html'); // não apaga a página que já existe
  await s.agent('filesystem_write', { path: '/Projetos/n/j.html', content: '<html><body><script>\nusar(naveAzul);\n</script></body></html>' });
  for (const n of [1, 2]) await s.agent('model_export', { path: c.path, mode: 'inserir', to: '/Projetos/n/j.html' });
  const html = ler('/Projetos/n/j.html');
  assert.equal(html.match(/const naveAzul/g).length, 1); assert.ok(html.indexOf('const naveAzul') < html.indexOf('usar(naveAzul)'));
  await assert.rejects(s.agent('model_export', { path: c.path, mode: 'inserir', to: c.path }), /\.js ou \.html/);
  const w = await s.agent('desktop_open_file', { path: c.path });
  assert.equal(s.os.desktop.windows().find((x) => x.id === (w.window_id ?? w.id)).app, 'modeler2d');
  assert.equal((await s.agent('engine_install', { path: '/Documentos' })).updated, false);
});

test('projetos jogo2d e jogo3d vêm completos', async (t) => {
  const s = await boot();
  t.after(() => s.stop());
  for (const template of ['jogo2d', 'jogo3d']) {
    const p = await s.agent('project_create', { name: template, template }), jogo = s.os.vfs.read(`${p.path}/jogo.js`).toString('utf8');
    for (const [, f] of jogo.matchAll(/from '\.\/(.+?)'/g)) assert.ok(s.os.vfs.exists(`${p.path}/${f}`), f);
    for (const f of s.os.vfs.list(`${p.path}/modelos`)) if (f.name.endsWith('.json')) normalizar(JSON.parse(s.os.vfs.read(f.path).toString('utf8')));
  }
});
