import { gerarCodigo, identificador, normalizar } from '../plugin/web/js/modelos.js';
import { motorSource } from './models.mjs';

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const page = (n) => `<!doctype html>\n<html lang="pt-BR">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1">\n  <title>${esc(n)}</title>\n</head>\n<body>\n  <script type="module" src="jogo.js"></script>\n</body>\n</html>\n`;
/** Cada modelo vai como fonte editável e já exportado em código. */
const pack = (n, jogo, models) => Object.assign({ 'index.html': page(n), 'jogo.js': jogo(JSON.stringify(n).replace(/</g, '\\x3c')), 'motor.js': motorSource() }, ...models.map((m) => {
  const id = identificador(m.nome), ext = m.tipo === '3d' ? 'modelo3d' : 'modelo2d';
  return { [`modelos/${id}.${ext}.json`]: JSON.stringify(normalizar(m)), [`modelos/${id}.js`]: gerarCodigo(m).codigo };
}));

const P = ['#1a1c2c', '#f4f4f4', '#ef7d57', '#b13e53', '#ffcd75', '#38b764', '#257179', '#a7f070', '#5d4037', '#8d6e63', '#41a6f6', '#3b5dc9'];
const px = (nome, quadros, fps = 8) => ({ tipo: '2d', modo: 'pixels', nome, largura: quadros[0][0].length, altura: quadros[0].length, fps, paleta: P, quadros: quadros.map((linhas) => ({ linhas })) });
const corpo = ['...2222222......', '..222222222.....', '..2211121112....', '..2210121012....', '..2211121112....', '..222222222.....', '..224444422.....', '..222222222.....', '...2222222......', '..333333333.....', '..3.33333.3.....'];
const HEROI = px('Heroi', [
  [...corpo, '...33...33......', '...33...33......', '...00...00......'],
  [...corpo, '...333.33.......', '..33....33......', '..00.....00.....'],
  [...corpo, '....3333........', '....3333........', '....0000........'],
].map((q) => q.map((l) => l.slice(1, 13))));
const MOEDA = px('Moeda', [
  ['..4444..', '.444444.', '44411444', '44414444', '44414444', '44411444', '.444444.', '..4444..'],
  ['...444..', '..44444.', '..41444.', '..41444.', '..41444.', '..41444.', '..44444.', '...444..'],
  ['...44...', '...44...', '...44...', '...44...', '...44...', '...44...', '...44...', '...44...'],
], 6);
const INIMIGO = px('Inimigo', [
  ['...33333333...', '..3333333333..', '.333113311333.', '.333103310333.', '.333333333333.', '.333000000333.', '.333333333333.', '..3333333333..', '..00......00..', '..............'],
  ['..............', '...33333333...', '..3333333333..', '.333113311333.', '.333103310333.', '.333333333333.', '.333000000333.', '.333333333333.', '..3333333333..', '.000......000.'],
], 4);
const TERRA = px('Terra', [['8888888888888888', '8898888888889888', '8888888988888888', '8888888888888888', '8988888888898888', '8888889888888888', '8888888888888888', '8888888888898888', '8898888888888888', '8888888889888888', '8888898888888888', '8888888888888888', '8988888888888988', '8888888898888888', '8888988888888888', '8888888888888888']], 0);
const TABUA = px('Tabua', [['4444444444444444', '9999999999999999', '9999989999999899', '9999999999999999', '8888888888888888', '0000000000000000', '.....8....8.....', '................', '................', '................', '................', '................', '................', '................', '................', '................']], 0);
const CHAO = px('Chao', [['7757775777577757', '5555555555555555', '5655565556555655', '6866686668666866', '8888888888888888', '8898888888889888', '8888888988888888', '8888888888888888', '8988888888898888', '8888889888888888', '8888888888888888', '8888888888898888', '8898888888888888', '8888888889888888', '8888898888888888', '8888888888888888']], 0);
const BANDEIRA = px('Bandeira', [
  ['1aaaaaaaa.', '1aaaaaaaaa', '1aaa1aaaaa', '1aaaaaaaa.', '1aaaaaa...', '1.........', '1.........', '1.........', '1.........', '1.........', '1.........', '1.........', '1.........', '1.........', '1.........', '1.........'],
  ['1aaaaaa...', '1aaaaaaaa.', '1aaa1aaaaa', '1aaaaaaaaa', '1aaaaaaaa.', '1.........', '1.........', '1.........', '1.........', '1.........', '1.........', '1.........', '1.........', '1.........', '1.........', '1.........'],
], 3);

const JOGO_2D = (n) => `import { Jogo, limitar } from './motor.js';
import { heroi } from './modelos/heroi.js';
import { moeda } from './modelos/moeda.js';
import { inimigo } from './modelos/inimigo.js';
import { chao } from './modelos/chao.js';
import { terra } from './modelos/terra.js';
import { tabua } from './modelos/tabua.js';
import { bandeira } from './modelos/bandeira.js';

const NOME = ${n};
// H herói, o moeda, x inimigo, F bandeira, # grama, % terra, = plataforma (sólida só por cima)
const FASES = [
  [
    '..................................................',
    '..................................................',
    '..............................o...................',
    '.............o.o............=====.................',
    '............=====......................o.o........',
    '.......o............................=======.......',
    '......===.......o.......................o.........',
    '.H...........x..#....x...........x.....#........F.',
    '##################..##########..##################',
    '%%%%%%%%%%%%%%%%%%..%%%%%%%%%%..%%%%%%%%%%%%%%%%%%',
  ],
  [
    '..................................................',
    '.....................o............................',
    '...................=====.......o..................',
    '.........o.o..................===......o..........',
    '........=====...o...................=====...o.....',
    '...............===.........................===....',
    '....o.............................................',
    '.H..#................x..x.....#.x...x..#........F.',
    '#########..####..##########..##############..#####',
    '%%%%%%%%%..%%%%..%%%%%%%%%%..%%%%%%%%%%%%%%..%%%%%',
  ],
];

const jogo = new Jogo({ largura: 320, altura: 160, fundo: '#73c6e8', pixelado: true });
let salvo = jogo.carregar({ recorde: 0 });
jogo.controles({ setas: ['esquerda', 'direita'], botoes: { pular: '▲' } });

jogo.cena('menu', {
  atualizar() { if (jogo.apertou('pular') || jogo.apertou('acao') || jogo.ponteiro.apertou) jogo.ir('fase', { fase: 0, moedas: 0, vidas: 3 }); },
  interface(cena, c) {
    heroi.desenhar(c, 160, 100 + Math.sin(cena.tempo * 4) * 3, { escala: 2 });
    jogo.texto(NOME, 160, 42, { tamanho: 22, contorno: '#1a1c2c' });
    jogo.texto('Espaço ou toque para começar', 160, 134, { tamanho: 10, contorno: '#1a1c2c' });
    if (salvo.recorde) jogo.texto(\`Recorde: \${salvo.recorde} moedas\`, 160, 66, { tamanho: 9, cor: '#ffcd75', contorno: '#1a1c2c' });
  },
});

jogo.cena('fase', {
  criar(cena, dados) {
    cena.gravidade = 900;
    const mapa = cena.mapa(FASES[dados.fase], 16, {
      '#': { solido: true, visual: chao },
      '%': { solido: true, visual: terra },
      '=': { plataforma: true, visual: tabua },
      H: (x, y) => { cena.heroi = cena.adicionar({ tag: 'heroi', x, y, visual: heroi, largura: 9, corpo: true, camada: 2, folga: 0 }); },
      o: (x, y) => cena.adicionar({ tag: 'moeda', x, y, visual: moeda }),
      F: (x, y) => cena.adicionar({ tag: 'bandeira', x, y, visual: bandeira, altura: 400 }),
      x: (x, y) => cena.adicionar({ tag: 'inimigo', x, y: y + 3, visual: inimigo, corpo: true, vx: -30, atualizar: patrulhar }),
    });
    cena.camera.seguir(cena.heroi, { limites: [0, 0, mapa.largura, mapa.altura], adiante: [30, 0] });

    cena.aoEncostar('heroi', 'moeda', (h, m) => {
      m.remover();
      dados.moedas++;
      jogo.som.tocar('moeda');
      cena.particulas(m.x, m.y, { cor: '#ffcd75', quantas: 8, forca: 60, dura: 0.4, tamanho: 2 });
    });
    cena.aoEncostar('heroi', 'inimigo', (h, i) => {
      if (h.vy > 40 && h.y < i.y - 3) {
        i.remover();
        h.vy = -240;
        jogo.som.tocar('explosao', { volume: 0.5 });
        cena.particulas(i.x, i.y, { cor: ['#b13e53', '#1a1c2c'], quantas: 14, gravidade: 300 });
      } else perder(cena);
    });
    cena.aoEncostar('heroi', 'bandeira', () => {
      if (dados.fase + 1 < FASES.length) jogo.ir('fase', { ...dados, fase: dados.fase + 1 }); else jogo.ir('fim', { ...dados, venceu: true });
    });
  },
  atualizar(cena, dt) {
    const h = cena.heroi, dir = jogo.eixo('esquerda', 'direita');
    h.vx += (dir * 120 - h.vx) * Math.min(1, dt * 12);
    if (dir) h.espelhar = dir < 0;
    // Tolerâncias que deixam o pulo justo: logo após sair da borda e pouco antes de pousar.
    h.folga = h.noChao ? 0.1 : h.folga - dt;
    h.pedido = jogo.apertou('pular') ? 0.12 : (h.pedido ?? 0) - dt;
    if (h.pedido > 0 && h.folga > 0) { h.vy = -315; h.folga = h.pedido = 0; jogo.som.tocar('pulo'); }
    if (h.vy < -120 && !jogo.segurando('pular')) h.vy = -120;
    h.quadro = !h.noChao ? 1 : Math.abs(h.vx) > 15 ? 1 + (Math.floor(cena.tempo * 10) % 2) : 0;
    h.x = limitar(h.x, 5, cena.grade.largura - 5);
    if (h.y > 190) perder(cena);
  },
  cenario(cena, c) {
    const x = cena.camera.x;
    c.fillStyle = '#a5dcf0';
    for (let i = 0; i < 7; i++) c.fillRect(((i * 90 - x * 0.15) % 560 + 560) % 560 - 60, 18 + (i % 3) * 16, 40, 8);
    c.fillStyle = '#5fae86';
    for (let i = 0; i < 9; i++) { c.beginPath(); c.arc(((i * 70 - x * 0.35) % 560 + 560) % 560 - 90, 150, 46 + (i % 2) * 14, 0, 7); c.fill(); }
  },
  interface(cena) {
    const { moedas, vidas, fase } = cena.dados, o = { tamanho: 10, contorno: '#1a1c2c' };
    jogo.texto(\`Moedas \${moedas}\`, 8, 10, { ...o, alinhar: 'left' });
    jogo.texto(\`Fase \${fase + 1}\`, 160, 10, o);
    jogo.texto(\`Vidas \${vidas}\`, 312, 10, { ...o, alinhar: 'right' });
  },
});

jogo.cena('fim', {
  criar(cena, { moedas, venceu }) {
    jogo.som.tocar(venceu ? 'vitoria' : 'derrota');
    if (moedas > salvo.recorde) jogo.salvar((salvo = { recorde: moedas }));
  },
  atualizar(cena) { if (cena.tempo > 0.5 && (jogo.apertou('pular') || jogo.apertou('acao') || jogo.ponteiro.apertou)) jogo.ir('menu'); },
  interface(cena) {
    const o = { contorno: '#1a1c2c' };
    jogo.texto(cena.dados.venceu ? 'Você chegou!' : 'Fim de jogo', 160, 58, { ...o, tamanho: 24 });
    jogo.texto(\`\${cena.dados.moedas} moedas   Recorde \${salvo.recorde}\`, 160, 92, { ...o, tamanho: 12, cor: '#ffcd75' });
  },
});

function patrulhar(o) {
  if (o.naParede) o.vx = -o.naParede * 30; else if (!o.vx) o.vx = 30;
  // Vira antes de cair do chão.
  if (o.noChao && !o.cena.bloco(o.x + Math.sign(o.vx) * 9, o.y + 12)) o.vx *= -1;
  o.espelhar = o.vx > 0;
}
function perder(cena) {
  if (cena.perdeu) return;
  cena.perdeu = true;
  const h = cena.heroi, d = cena.dados;
  h.visivel = false;
  h.corpo = false;
  h.vx = h.vy = 0;
  h.tag = '';
  jogo.som.tocar('dano');
  cena.camera.tremer(5, 0.4);
  cena.particulas(h.x, h.y, { cor: ['#ef7d57', '#f4f4f4'], quantas: 20, gravidade: 400 });
  cena.depois(0.9, () => (d.vidas > 1 ? jogo.ir('fase', { ...d, vidas: d.vidas - 1 }) : jogo.ir('fim', { ...d, venceu: false })));
}

jogo.iniciar('menu');
`;

const ROBO = { tipo: '3d', nome: 'Robo', pecas: [
  { nome: 'Corpo', forma: 'cilindro', pos: [0, 0.62, 0], escala: [0.8, 0.7, 0.8], cor: '#f3ead7', lados: 20 },
  { nome: 'Cabeça', forma: 'esfera', pos: [0, 1.05, 0], escala: [0.82, 0.72, 0.82], cor: '#ef7d57', lados: 20 },
  { nome: 'Visor', forma: 'esfera', pos: [0, 1.08, -0.2], escala: [0.6, 0.34, 0.5], cor: '#1f3a44', lados: 16 },
  { nome: 'Olho esquerdo', forma: 'esfera', pos: [-0.12, 1.1, -0.43], escala: [0.1, 0.13, 0.06], cor: '#8ff3ff', brilho: 1, lados: 10 },
  { nome: 'Olho direito', forma: 'esfera', pos: [0.12, 1.1, -0.43], escala: [0.1, 0.13, 0.06], cor: '#8ff3ff', brilho: 1, lados: 10 },
  { nome: 'Roda', forma: 'esfera', pos: [0, 0.22, 0], escala: [0.5, 0.44, 0.5], cor: '#2d4048', lados: 16 },
  { nome: 'Antena', forma: 'cilindro', pos: [0, 1.5, 0], escala: [0.05, 0.3, 0.05], cor: '#2d4048', lados: 8 },
  { nome: 'Luz', forma: 'esfera', pos: [0, 1.68, 0], escala: [0.15, 0.15, 0.15], cor: '#ffcd75', brilho: 1, lados: 10 },
] };
const CRISTAL = { tipo: '3d', nome: 'Cristal', pecas: [
  { nome: 'Ponta de cima', forma: 'cone', pos: [0, 0.3, 0], escala: [0.5, 0.6, 0.5], cor: '#73eff7', lados: 6, suave: false, brilho: 0.35 },
  { nome: 'Ponta de baixo', forma: 'cone', pos: [0, -0.2, 0], giro: [180, 0, 0], escala: [0.5, 0.4, 0.5], cor: '#41a6f6', lados: 6, suave: false, brilho: 0.35 },
] };
const ARVORE = { tipo: '3d', nome: 'Arvore', pecas: [
  { nome: 'Tronco', forma: 'cilindro', pos: [0, 0.35, 0], escala: [0.28, 0.7, 0.28], cor: '#7a5236', lados: 8 },
  { nome: 'Copa 1', forma: 'cone', pos: [0, 1.1, 0], escala: [1.5, 1.1, 1.5], cor: '#3f8f5b', lados: 8, suave: false },
  { nome: 'Copa 2', forma: 'cone', pos: [0, 1.75, 0], escala: [1.15, 1, 1.15], cor: '#4fa56b', lados: 8, suave: false },
  { nome: 'Copa 3', forma: 'cone', pos: [0, 2.3, 0], escala: [0.75, 0.8, 0.75], cor: '#66bb7c', lados: 8, suave: false },
] };
const PORTAL = { tipo: '3d', nome: 'Portal', pecas: [
  { nome: 'Aro', forma: 'toro', pos: [0, 1.3, 0], giro: [90, 0, 0], escala: [2.6, 1.6, 2.6], cor: '#ffcd75', lados: 28 },
  { nome: 'Luz', forma: 'cilindro', pos: [0, 1.3, 0], giro: [90, 0, 0], escala: [1.7, 0.04, 1.7], cor: '#c8a6ff', brilho: 0.9, lados: 28 },
  { nome: 'Base', forma: 'cubo', pos: [0, 0.1, 0], escala: [1.6, 0.2, 0.8], cor: '#6d5a7a' },
] };

const JOGO_3D = (n) => `import { Jogo, forma3d } from './motor.js';
import { robo } from './modelos/robo.js';
import { cristal } from './modelos/cristal.js';
import { arvore } from './modelos/arvore.js';
import { portal } from './modelos/portal.js';

const NOME = ${n};
// Ilhas: [x, topo, z, largura, profundidade, movimento]. movimento = [eixo, alcance, velocidade]
const ILHAS = [
  [0, 0, 0, 10, 10], [0, 0.6, -9, 4, 4], [5.5, 1.4, -13, 4, 4], [11, 2, -13, 3, 3, ['z', 2.5, 1]],
  [16, 2.4, -13, 6, 7], [16, 3.2, -20.5, 3, 3, ['x', 3, 1.2]], [12, 4, -26, 5, 5], [5.4, 4.4, -27, 3, 3, ['y', 1, 1.1]], [-2, 5, -27, 8, 8],
];
const CRISTAIS = [[3, 0, 2], [-3, 0, -2], [0, 0.6, -9], [5.5, 1.4, -13], [17.5, 2.4, -11], [14.5, 2.4, -15], [12, 4, -26], [-4, 5, -24.5]];
const ARVORES = [[-3.8, 0, 3.6, 1], [3.9, 0, -3.7, 1.2], [-4, 0, -3.9, 0.8], [18, 2.4, -15.6, 1], [-5, 5, -30, 1.3], [1, 5, -30.2, 0.9], [13.8, 4, -27.8, 0.8]];

const jogo = new Jogo({ modo: '3d', largura: 640, altura: 360, fundo: '#9fd3e6', neblina: [30, 75] });
let salvo = jogo.carregar({ melhor: null });
jogo.controles({ setas: ['esquerda', 'direita', 'cima', 'baixo'], botoes: { pular: '▲' } });
const sombra = '#17323c';

jogo.cena('aventura', {
  criar(cena) {
    cena.gravidade = 26;
    cena.feitos = 0;
    cena.relogio = 0;
    for (const [x, y, z, l, p, move] of ILHAS) {
      const cor = move ? '#d9a45b' : '#79b66a';
      const i = cena.adicionar({ tag: 'ilha', solido: true, x, y: y - 0.4, z, largura: l, altura: 0.8, profundidade: p, visual: forma3d('cubo', cor, [l, 0.8, p]), move, base: { x, y: y - 0.4, z },
        atualizar(o, dt) { if (o.move) { const [e, a, v] = o.move; o['v' + e] = Math.cos(cena.tempo * v) * a * v; } } });
      if (!move) cena.adicionar({ x, y: y - 1.7, z, visual: forma3d('cubo', '#8a6a4f', [l * 0.86, 1.8, p * 0.86]) });
      if (move) i.sombra = true;
    }
    for (const [x, y, z, e] of ARVORES) { cena.adicionar({ x, chao: y, z, visual: arvore, escala: e, giro: [0, x * 40, 0] }); cena.adicionar({ solido: true, x, y: y + 1, z, largura: 0.5, altura: 2, profundidade: 0.5 }); }
    for (const [x, y, z] of CRISTAIS) cena.adicionar({ tag: 'cristal', x, y: y + 1, z, visual: cristal, atualizar(o, dt) { o.giro[1] += 90 * dt; o.y = y + 1 + Math.sin(o.tempo * 3 + x) * 0.12; } });
    cena.portal = cena.adicionar({ tag: 'portal', x: -2, chao: 5, z: -28.5, largura: 1.4, profundidade: 0.6, visual: portal, tinta: '#777777' });
    cena.heroi = cena.adicionar({ tag: 'heroi', corpo: true, x: 0, y: 1.2, z: 3, visual: robo, largura: 0.7, profundidade: 0.7, retorno: [0, 1.2, 3] });
    cena.camera.seguir(cena.heroi, { distancia: [0, 5.2, 8.5], altura: 0.4, suavidade: 0.1 });

    cena.aoEncostar('heroi', 'cristal', (h, c) => {
      c.remover();
      cena.feitos++;
      jogo.som.tocar('moeda', { tom: 1 + cena.feitos * 0.06 });
      cena.particulas(c.x, c.y, { z: c.z, cor: ['#73eff7', '#ffffff'], quantas: 16 });
      if (cena.feitos === CRISTAIS.length) { cena.portal.tinta = '#ffffff'; cena.aviso = 'O portal abriu!'; cena.depois(3, () => { cena.aviso = null; }); }
    });
    cena.aoEncostar('heroi', 'portal', () => {
      if (cena.feitos < CRISTAIS.length || cena.venceu) return;
      cena.venceu = true;
      jogo.som.tocar('vitoria');
      if (!salvo.melhor || cena.relogio < salvo.melhor) jogo.salvar((salvo = { melhor: cena.relogio }));
    });
  },
  atualizar(cena, dt) {
    const h = cena.heroi;
    if (cena.comecou && !cena.venceu) cena.relogio += dt;
    let x = jogo.eixo('esquerda', 'direita'), z = jogo.eixo('cima', 'baixo');
    if (cena.venceu) { x = z = 0; if (jogo.apertou('acao') || jogo.ponteiro.apertou) return jogo.ir('aventura'); }
    if (x || z || jogo.apertou('pular')) cena.comecou = true;
    const n = Math.hypot(x, z) || 1, k = Math.min(1, dt * (h.noChao ? 12 : 5));
    h.vx += ((x / n) * 6 - h.vx) * k;
    h.vz += ((z / n) * 6 - h.vz) * k;
    h.ar = h.noChao ? 0 : (h.ar ?? 0) + dt;
    if (jogo.apertou('pular') && h.ar < 0.12) { h.vy = 10; h.ar = 1; jogo.som.tocar('pulo'); }
    if (h.noChao && h.apoio.tag === 'ilha' && !h.apoio.move) h.retorno = [h.apoio.x, h.apoio.y + 2, h.apoio.z];
    if (h.y < -8) {
      [h.x, h.y, h.z] = h.retorno;
      h.vx = h.vy = h.vz = 0;
      cena.camera.tremer();
      jogo.som.tocar('dano');
    }
    if (x || z) { const alvo = Math.atan2(-x, -z) * 180 / Math.PI, d = ((alvo - h.giro[1] + 540) % 360) - 180; h.giro[1] += d * Math.min(1, dt * 12); }
    h.giro[0] = -Math.hypot(h.vx, h.vz) * 2; // inclina ao correr
  },
  interface(cena) {
    const o = { contorno: sombra };
    jogo.texto(\`Cristais \${cena.feitos}/\${CRISTAIS.length}\`, 16, 22, { ...o, tamanho: 18, alinhar: 'left' });
    jogo.texto(cena.relogio.toFixed(1) + ' s', 624, 22, { ...o, tamanho: 18, alinhar: 'right' });
    if (cena.aviso) jogo.texto(cena.aviso, 320, 80, { ...o, tamanho: 24, cor: '#ffcd75' });
    if (!cena.comecou) {
      jogo.texto(NOME, 320, 92, { ...o, tamanho: 40 });
      jogo.texto('Setas para andar, espaço para pular\\nPegue os cristais e entre no portal', 320, 306, { ...o, tamanho: 16 });
    }
    if (cena.venceu) {
      jogo.texto('Você conseguiu!', 320, 110, { ...o, tamanho: 42, cor: '#ffcd75' });
      jogo.texto(\`Tempo \${cena.relogio.toFixed(1)} s   Melhor \${salvo.melhor.toFixed(1)} s\\nX, Enter ou toque para jogar de novo\`, 320, 170, { ...o, tamanho: 16 });
    }
  },
});
jogo.iniciar('aventura');
`;

export const GAME_TEMPLATES = {
  jogo2d: (n) => pack(n, JOGO_2D, [HEROI, MOEDA, INIMIGO, CHAO, TERRA, TABUA, BANDEIRA]),
  jogo3d: (n) => pack(n, JOGO_3D, [ROBO, CRISTAL, ARVORE, PORTAL]),
};
