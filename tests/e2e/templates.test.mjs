/** Um robô joga os projetos prontos do começo ao fim, com as mesmas ações do teclado: prova que dá para vencer. */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { after, before, test } from 'node:test';
import { GAME_TEMPLATES } from '../../src/game-templates.mjs';

let chromium, b, srv, url;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* ausente */ }
const opts = { skip: !chromium && 'Playwright não instalado' };
before(async () => {
  if (!chromium) return;
  const arq = Object.fromEntries(['jogo2d', 'jogo3d'].flatMap((t) => Object.entries(GAME_TEMPLATES[t]('Teste')).map(([f, c]) => [`/${t}/${f}`, f === 'jogo.js' ? `${c}\nwindow.jogo = jogo;` : c])));
  srv = createServer((q, r) => { const c = arq[q.url]; r.writeHead(c ? 200 : 404, { 'content-type': q.url.endsWith('.js') ? 'text/javascript' : 'text/html' }); r.end(c); });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  url = `http://127.0.0.1:${srv.address().port}`;
  b = await chromium.launch();
});
after(async () => { await b?.close(); srv?.close(); });

async function jogar(nome, robo) {
  const p = await b.newPage(), erros = [];
  p.on('pageerror', (e) => erros.push(e.stack));
  await p.goto(`${url}/${nome}/index.html`);
  await p.waitForFunction(() => window.jogo?.atual);
  const r = await p.evaluate(robo);
  await p.close();
  assert.deepEqual(erros, []);
  return r;
}

test('jogo2d: as duas fases têm fim', opts, async () => {
  const r = await jogar('jogo2d', () => {
    const { jogo } = window, e = jogo.entrada, passo = () => { jogo.atual.passo(1 / 60); e.fimDoPasso(); };
    jogo.parar();
    e.novas.add(':pular'); passo();
    const fases = new Set();
    for (let i = 0; i < 60 * 240 && jogo.atual.nome !== 'fim'; i++) {
      const c = jogo.atual, h = c.heroi;
      if (c.nome !== 'fase') { passo(); continue; }
      fases.add(c.dados.fase);
      e.teclas.clear(); e.teclas.add('ArrowRight');
      const buraco = !c.bloco(h.x + 14, h.y + 14), parede = c.bloco(h.x + 20, h.y), inimigo = c.todos('inimigo').some((x) => x.x - h.x > 0 && x.x - h.x < 34 && Math.abs(x.y - h.y) < 20);
      if (h.noChao && (buraco || parede || inimigo)) e.novas.add('Space');
      e.teclas.add('Space');
      passo();
    }
    return { cena: jogo.atual.nome, venceu: jogo.atual.dados.venceu, fases: [...fases], moedas: jogo.atual.dados.moedas };
  });
  assert.deepEqual([r.cena, r.venceu, r.fases], ['fim', true, [0, 1]], JSON.stringify(r));
});

test('jogo3d: dá para pegar os oito cristais e entrar no portal', opts, async () => {
  const r = await jogar('jogo3d', () => {
    const { jogo } = window, e = jogo.entrada, c = jogo.atual, h = c.heroi;
    jogo.parar();
    const ilhas = c.todos('ilha'), topo = (i) => i.y + i.altura / 2;
    let n = 0, i = 0;
    for (; i < 60 * 300 && !c.venceu; i++) {
      e.teclas.clear();
      // Primeiro os cristais da ilha atual; depois a ilha seguinte; no fim, o portal.
      const ilha = ilhas[n], prox = ilhas[n + 1], dentro = (o, k = 0.6) => Math.abs(o.x - ilha.x) < ilha.largura / 2 + k && Math.abs(o.z - ilha.z) < ilha.profundidade / 2 + k && Math.abs(o.y - topo(ilha)) < 3;
      const alvo = c.todos('cristal').find((k) => dentro(k)) ?? prox ?? c.portal;
      const ir = (x, z) => { if (x > 0.25) e.teclas.add('ArrowRight'); if (x < -0.25) e.teclas.add('ArrowLeft'); if (z > 0.25) e.teclas.add('ArrowDown'); if (z < -0.25) e.teclas.add('ArrowUp'); };
      if (h.noChao && h.apoio === prox) { n++; continue; }
      if (h.noChao && h.apoio !== ilha && ilhas.includes(h.apoio)) n = ilhas.indexOf(h.apoio);
      ir(alvo.x - h.x, alvo.z - h.z);
      if (alvo === prox && h.noChao) {
        const vao = Math.hypot(Math.max(0, Math.abs(prox.x - h.x) - prox.largura / 2), Math.max(0, Math.abs(prox.z - h.z) - prox.profundidade / 2)), borda = Math.min(ilha.largura / 2 - Math.abs(h.x - ilha.x), ilha.profundidade / 2 - Math.abs(h.z - ilha.z));
        if (borda < 0.45 || vao < 2) { if (vao < 3 && Math.abs(topo(prox) - topo(ilha)) < 1.5) e.novas.add('Space'); else e.teclas.clear(); }
      } else if (h.noChao && h.vx ** 2 + h.vz ** 2 < 0.01 && i % 30 === 0) e.novas.add('Space');
      c.passo(1 / 60); e.fimDoPasso();
    }
    return { venceu: c.venceu, cristais: c.feitos, ilha: n, x: h.x, y: h.y, z: h.z, tempo: i / 60 };
  });
  assert.ok(r.venceu && r.cristais === 8, JSON.stringify(r));
});
