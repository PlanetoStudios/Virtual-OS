/** Física e matemática do motor, sem tela: uma cena roda com um jogo mínimo. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Cena, forma3d, geometria, malha, mat, medidas, Render3D } from '../plugin/web/js/motor.js';

const PASSO = 1 / 60;
const cena = (modo = '2d') => { const c = new Cena({ modo, largura: 320, altura: 180, ponteiro: {} }, 't', {}); c.gravidade = modo === '3d' ? 25 : 900; return c; };
const roda = (c, s, f) => { for (let i = 0; i < s * 60; i++) { f?.(); c.passo(PASSO); } };

test('sólidos prontos são fechados e virados para fora', () => {
  const alvo = { cubo: 1, rampa: 0.5, piramide: 1 / 3, cilindro: 0.785, cone: 0.262, esfera: 0.523, toro: 0.139 };
  for (const [f, v] of Object.entries(alvo)) {
    const p = geometria(forma3d(f, '#ffffff', [1, 1, 1], { lados: 48 })).posicoes;
    let vol = 0;
    for (let i = 0; i < p.length; i += 9) { const [a, b, c, d, e, g, h, j, k] = p.slice(i, i + 9); vol += (a * (e * k - g * j) - b * (d * k - g * h) + c * (d * j - e * h)) / 6; }
    assert.ok(Math.abs(vol - v) < v * 0.05, `${f}: ${vol}`);
    // Cada aresta aparece uma vez em cada sentido: não há buracos.
    const arestas = new Map();
    for (const face of malha(f, 12).faces) face.forEach((x, i) => { const y = face[(i + 1) % face.length]; arestas.set(`${x}>${y}`, (arestas.get(`${x}>${y}`) ?? 0) + 1); });
    for (const [k, n] of arestas) { assert.equal(n, 1, f); assert.ok(arestas.has(k.split('>').reverse().join('>')), `${f}: aresta aberta ${k}`); }
  }
  const [l, a, p] = medidas(forma3d('cubo', '#fff', [2, 3, 4]));
  assert.deepEqual([l, a, p].map(Math.round), [2, 3, 4]);
});

test('corpo cai, pousa, para na parede e não atravessa em alta velocidade', () => {
  const c = cena();
  c.mapa(['....#', '....#', '....#', '#####'], 16, { '#': { solido: true } });
  const o = c.adicionar({ x: 20, y: 8, largura: 10, altura: 14, corpo: true });
  roda(c, 1);
  assert.ok(o.noChao); assert.equal(o.y, 41);
  roda(c, 1, () => { o.vx = 100; });
  assert.equal(o.x, 59); assert.equal(o.naParede, 1); assert.equal(o.y, 41);
  Object.assign(o, { x: 20, y: -300, vy: 3000 });
  roda(c, 0.5);
  assert.equal(o.y, 41);
});

test('plataforma: sobe por baixo, pousa por cima e é carregado por ela', () => {
  const c = cena();
  const p = c.adicionar({ x: 0, y: 100, largura: 60, altura: 10, plataforma: true, vx: 40 });
  const o = c.adicionar({ x: 0, y: 130, largura: 10, altura: 10, corpo: true, vy: -400 });
  roda(c, 0.12);
  assert.ok(o.y < 95, `subiu por baixo: ${o.y}`);
  Object.assign(o, { x: p.x, y: 90, vy: 0 });
  roda(c, 1.2);
  assert.ok(o.noChao); assert.ok(Math.abs(o.x - p.x) < 1.5);
});

test('elevador ergue e bloco lateral empurra, sem teleporte', () => {
  for (const vy of [6, -6]) {
    const c = cena('3d');
    const e = c.adicionar({ solido: true, largura: 4, altura: 1, profundidade: 4, vy: 0 });
    const o = c.adicionar({ y: 1.5, x: 1.9, corpo: true });
    roda(c, 0.5); e.vy = vy; roda(c, 0.5, () => { o.vx = 0.1; });
    assert.ok(o.noChao); assert.ok(Math.abs(o.y - e.y - 1) < 0.15, `${o.y} ${e.y}`); assert.ok(Math.abs(o.x - 1.95) < 0.05, `x ${o.x}`);
  }
  const c = cena('3d');
  c.adicionar({ solido: true, y: -0.5, largura: 40, altura: 1, profundidade: 40 });
  const b = c.adicionar({ solido: true, x: -4, y: 1.01, altura: 2, vx: 3 }), o = c.adicionar({ y: 0.5, corpo: true });
  roda(c, 2);
  assert.ok(Math.abs(o.y - 0.5) < 0.01, `y ${o.y}`); assert.ok(Math.abs(o.x - b.x - 1) < 0.1, `${o.x} ${b.x}`);
});

test('encostar, remover, tarefas e animação', async () => {
  const c = cena(); c.gravidade = 0;
  let pegou = 0, vezes = 0, fim = 0;
  c.adicionar({ tag: 'a', vx: 60 }); for (const x of [30, 60, 500]) c.adicionar({ tag: 'b', x });
  c.aoEncostar('a', 'b', (a, b) => { b.remover(); pegou++; });
  const para = c.cada(0.1, () => { vezes++; });
  const alvo = { x: 0 }; const anima = c.animar(alvo, { x: 10 }, 0.5).then(() => { fim++; });
  roda(c, 1.01); await anima; para(); roda(c, 1);
  assert.equal(pegou, 2); assert.equal(c.todos('b').length, 1); assert.equal(vezes, 10); assert.equal(alvo.x, 10); assert.equal(fim, 1);
});

test('raio do ponteiro 3D passa pelo ponto projetado', () => {
  const cam = { olho: [3, 4, 9], alvo: [0, 1, 0], campo: 50 }, alvo = [1.2, 0.7, -2], aspecto = 1.6;
  const m = mat.vezes(mat.perspectiva(50, aspecto, 0.1, 100), mat.olhar(cam.olho, cam.alvo)), p = mat.ponto(m, alvo);
  const { origem, direcao } = Render3D.raio(cam, aspecto, p[0] / p[3] / 2 + 0.5, 0.5 - p[1] / p[3] / 2);
  const d = alvo.map((v, i) => v - origem[i]), t = d.reduce((s, v, i) => s + v * direcao[i], 0);
  d.forEach((v, i) => assert.ok(Math.abs(v - direcao[i] * t) < 1e-3));
});
