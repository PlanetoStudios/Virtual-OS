import { campoCor, campoNumero, ferramenta, gestos, longa, modelador, trocarPainel } from '../modelador.js';
import { DIGITOS, NOVO, PALETA, normalizar, pintarForma, pintarQuadro } from '../modelos.js';
import { btn, dialog, h } from '../util.js';

const RAD = Math.PI / 180, copia = (x) => structuredClone(x), lim = (v, a, b) => Math.max(a, Math.min(b, v));
const I = {
  sel: '<path d="M6 3l12 9-5.500 1L10 19z"/>', ret: '<rect x="4" y="6" width="16" height="12" rx="1.500"/>', elipse: '<ellipse cx="12" cy="12" rx="9" ry="7"/>', poligono: '<path d="M12 3l9 7-4 10H7L3 10z"/>', linha: '<path d="M5 19 19 5"/><circle cx="5" cy="19" r="1.500"/><circle cx="19" cy="5" r="1.500"/>', traco: '<path d="M3 16c3-9 6-9 8-3s5 5 10-5"/>',
  lapis: '<path d="M4 20l1-4.500L16 4.500l3.500 3.500L8.500 19z"/>', borracha: '<path d="M8 19 3.500 14.500 13 5l7 7-7 7zM8 10l7 7M13 19h7"/>', balde: '<path d="M4 12l8-8 7 7-8 8zM12 4 9.500 1.500M20 14c1.500 2 2 3 2 4a2 2 0 0 1-4 0c0-1 .5-2 2-4z"/>', gotas: '<path d="M4 20l1-4 8-8 3 3-8 8zM12 7l5 5M14.500 5.500a2.100 2.100 0 0 1 3 0l1 1a2.100 2.100 0 0 1 0 3L16 12"/>', mover: '<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
};
const FERR = { formas: [['sel', 'Selecionar (V)'], ['ret', 'Retângulo (R)'], ['elipse', 'Elipse (E)'], ['poligono', 'Polígono (P)'], ['linha', 'Linha (L)'], ['traco', 'Traço livre (B)']], pixels: [['lapis', 'Lápis (B)'], ['borracha', 'Borracha (E)'], ['balde', 'Balde (G)'], ['linha', 'Linha (L)'], ['ret', 'Retângulo (R)'], ['gotas', 'Conta-gotas (I)'], ['mover', 'Mover tudo (V)']] };
const NOMES = { ret: 'Retângulo', elipse: 'Elipse', poligono: 'Polígono', linha: 'Linha', traco: 'Traço' };
const DICAS = { sel: 'Clique para selecionar; Shift soma. Arraste no vazio para selecionar vários.', ret: 'Arraste para desenhar. Shift deixa quadrado.', elipse: 'Arraste para desenhar. Shift deixa redonda.', poligono: 'Clique para pôr cada ponto; clique no primeiro (ou Enter) para fechar.', linha: 'Clique para pôr cada ponto; clique de novo no último (ou Enter) para terminar.', traco: 'Desenhe com o dedo ou o mouse.' };

/** Menor caixa, em coordenadas da forma. */
function caixa(f) {
  if (f.pontos) { const x = f.pontos.map((p) => p[0]), y = f.pontos.map((p) => p[1]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; }
  return [-f.l / 2, -f.a / 2, f.l / 2, f.a / 2];
}
const fora = (f, [x, y]) => { const a = (f.giro ?? 0) * RAD, c = Math.cos(a), s = Math.sin(a); return [f.x + x * c - y * s, f.y + x * s + y * c]; };
const dentro = (f, [x, y]) => { const a = -(f.giro ?? 0) * RAD, c = Math.cos(a), s = Math.sin(a), dx = x - f.x, dy = y - f.y; return [dx * c - dy * s, dx * s + dy * c]; };
/** Volta a origem de uma forma de pontos para o centro da caixa: giro e tamanho agem em torno do meio. */
function recentrar(f) {
  if (!f.pontos) return;
  const [a, b, c, d] = caixa(f), m = [(a + c) / 2, (b + d) / 2], [x, y] = fora(f, m);
  f.pontos = f.pontos.map((p) => [p[0] - m[0], p[1] - m[1]]); f.x = x; f.y = y;
}
/** Tira pontos que não mudam o desenho (Ramer-Douglas-Peucker). */
function simplificar(p, tol) {
  if (p.length < 3) return p;
  const [a, b] = [p[0], p.at(-1)], n = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let pior = 0, k = 0;
  for (let i = 1; i < p.length - 1; i++) { const d = n ? Math.abs((b[0] - a[0]) * (a[1] - p[i][1]) - (a[0] - p[i][0]) * (b[1] - a[1])) / n : Math.hypot(p[i][0] - a[0], p[i][1] - a[1]); if (d > pior) { pior = d; k = i; } }
  return pior <= tol ? [a, b] : [...simplificar(p.slice(0, k + 1), tol).slice(0, -1), ...simplificar(p.slice(k), tol)];
}

export default function modeler2d(ctx) {
  const { body } = ctx;
  let ferr = 'sel', q = 0, sel = [], cor = '#e9a23b', tinta = 4, grade = 1, fantasma = false, tocando = null, vista = null, gesto = null, rascunho = null, copiado = null, mouse = null, agendado = 0;
  const app = modelador(ctx, { tipo: '2d', nome: 'Modelador 2D', inicial: () => normalizar(NOVO.formas()), novo: async () => {
    const r = await dialog({ title: 'Novo modelo 2D', ok: 'Criar', fields: [{ name: 'nome', label: 'Nome', value: 'Modelo' }, { name: 'modo', label: 'Tipo', options: [['formas', 'Formas (liso em qualquer escala)'], ['pixels', 'Pixel art']] }, { name: 'tam', label: 'Tamanho', options: [['', 'Padrão (128, ou 16 em pixel art)'], ['8', '8 × 8'], ['16', '16 × 16'], ['24', '24 × 24'], ['32', '32 × 32'], ['64', '64 × 64'], ['128', '128 × 128'], ['256', '256 × 256 (só formas)']], required: false }] });
    if (!r) return null;
    const n = Number(r.tam) || (r.modo === 'pixels' ? 16 : 128);
    return normalizar(r.modo === 'pixels' ? NOVO.pixels(r.nome, Math.min(n, 128)) : { ...NOVO.formas(r.nome), largura: n, altura: n });
  }, mostrar(tudo) {
    if (tudo) { sel = []; q = 0; vista = null; rascunho = null; ferr = app.m.modo === 'pixels' ? 'lapis' : 'sel'; barra(); }
    q = Math.min(q, app.m.quadros.length - 1);
    if (!px()) sel = sel.filter((i) => i < quadro().formas.length); else tinta = Math.min(tinta, app.m.paleta.length - 1);
    pintar(); setTimeout(painelNovo); quadrosNovos();
  } });
  const px = () => app.m.modo === 'pixels', quadro = () => app.m.quadros[q], formas = () => quadro().formas, uma = () => (sel.length === 1 ? formas()[sel[0]] : null);

  const ferrs = h('div', { class: 'ferrs', role: 'toolbar', 'aria-label': 'Ferramentas' }), tela = h('canvas', { tabIndex: 0, 'aria-label': 'Área de desenho' }), dica = h('div', { class: 'dica' }), painel = h('div', { class: 'painel' }), faixa = h('div', { class: 'quadros' });
  const miolo = h('div', { class: 'split mod' }, ferrs, h('div', { class: 'palco' }, tela, h('div', { class: 'vista' }, btn('−', () => zoom(1 / 1.25), '', { 'aria-label': 'Afastar' }), btn('+', () => zoom(1.25), '', { 'aria-label': 'Aproximar' }), btn('Enquadrar', () => { vista = null; pintar(); }), btn('Painel', () => miolo.classList.toggle('aberto'), 'so-estreito')), dica), painel);
  body.append(miolo, faixa);
  const c = tela.getContext('2d'), prova = document.createElement('canvas').getContext('2d'), buf = document.createElement('canvas');

  // ── Vista ──
  const area = () => [tela.clientWidth, tela.clientHeight];
  function enquadrar() { const [w, a] = area(), k = Math.min((w - 48) / app.m.largura, (a - 84) / app.m.altura); vista = { k: Math.max(k, 0.05), x: (w - app.m.largura * k) / 2, y: (a - app.m.altura * k) / 2 }; }
  function zoom(f, x = area()[0] / 2, y = area()[1] / 2) { if (!vista) return; const k = lim(vista.k * f, 0.05, 400), r = k / vista.k; vista = { k, x: x - (x - vista.x) * r, y: y - (y - vista.y) * r }; pintar(); }
  const mundo = (p) => [(p.x - vista.x) / vista.k, (p.y - vista.y) / vista.k], naTela = ([x, y]) => [x * vista.k + vista.x, y * vista.k + vista.y];
  const encaixe = (p) => (grade ? p.map((v) => Math.round(v / grade) * grade) : p.map((v) => Math.round(v * 100) / 100));

  function pintar() { if (!agendado) agendado = requestAnimationFrame(() => { agendado = 0; desenhar(); }); }
  function desenhar() {
    const [w, a] = area(), d = Math.min(devicePixelRatio || 1, 2), m = app.m, css = getComputedStyle(body), acento = css.getPropertyValue('--accent').trim() || '#e9a23b';
    if (!w || !a) return;
    if (tela.width !== Math.round(w * d) || tela.height !== Math.round(a * d)) { tela.width = Math.round(w * d); tela.height = Math.round(a * d); }
    if (!vista) enquadrar();
    c.setTransform(d, 0, 0, d, 0, 0);
    c.clearRect(0, 0, w, a);
    const { k, x, y } = vista, L = m.largura * k, A = m.altura * k;
    c.fillStyle = '#eef1ef'; c.fillRect(x, y, L, A);
    c.save(); c.beginPath(); c.rect(x, y, L, A); c.clip(); c.fillStyle = '#d3dad7';
    const t = px() ? Math.max(k, 6) : 12;
    for (let j = Math.max(0, Math.floor(-y / t)); j * t < Math.min(A, a - y); j++) for (let i = Math.max(0, Math.floor(-x / t)); i * t < Math.min(L, w - x); i++) if ((i + j) % 2) c.fillRect(x + i * t, y + j * t, t, t);
    c.restore();
    const quadroEm = (i, alfa) => {
      c.save(); c.globalAlpha = alfa; c.translate(x, y); c.scale(k, k);
      if (px() || alfa < 1) {
        // Pixels passam por uma tela 1:1 para não abrir frestas; o quadro fantasma, para a transparência valer uma vez só.
        const e = px() ? 1 : Math.min(k * d, 2048 / Math.max(m.largura, m.altura));
        buf.width = Math.ceil(m.largura * e); buf.height = Math.ceil(m.altura * e);
        const b = buf.getContext('2d'); b.scale(e, e); pintarQuadro(b, m, i);
        c.imageSmoothingEnabled = !px(); c.drawImage(buf, 0, 0, m.largura, m.altura);
      } else pintarQuadro(c, m, i);
      c.restore();
    };
    if (fantasma && !tocando && m.quadros.length > 1) quadroEm((q + m.quadros.length - 1) % m.quadros.length, 0.28);
    quadroEm(q, 1);
    if (tocando) return;
    if (px() && k >= 7) { c.strokeStyle = '#0002'; c.lineWidth = 1; c.beginPath(); for (let i = 1; i < m.largura; i++) { c.moveTo(Math.round(x + i * k) + 0.5, y); c.lineTo(Math.round(x + i * k) + 0.5, y + A); } for (let i = 1; i < m.altura; i++) { c.moveTo(x, Math.round(y + i * k) + 0.5); c.lineTo(x + L, Math.round(y + i * k) + 0.5); } c.stroke(); }
    c.strokeStyle = '#0006'; c.lineWidth = 1; c.strokeRect(x - 0.5, y - 0.5, L + 1, A + 1);
    if (rascunho) {
      c.save(); c.translate(x, y); c.scale(k, k);
      if (rascunho.cel) { c.fillStyle = ferr === 'borracha' ? '#fff' : m.paleta[tinta]; for (const [i, j] of rascunho.cel) c.fillRect(i, j, 1, 1); } else if (rascunho.pontos?.length > 1 || !rascunho.pontos) pintarForma(c, rascunho.f === 'poligono' && rascunho.pontos.length < 3 ? { ...rascunho, f: 'linha', borda: rascunho.cor ?? cor, cor: null } : rascunho);
      c.restore();
      if (rascunho.pontos && ferr !== 'traco') rascunho.pontos.slice(0, rascunho.fixos).forEach((p) => alca(naTela(p), acento, true));
    }
    if (gesto?.laco) { const [i, j] = naTela(gesto.de), [u, v] = naTela(gesto.laco); c.strokeStyle = acento; c.setLineDash([4, 3]); c.strokeRect(i, j, u - i, v - j); c.setLineDash([]); }
    if (px()) return;
    for (const i of sel) {
      const f = formas()[i], [a1, b1, c1, d1] = caixa(f);
      c.strokeStyle = acento; c.lineWidth = 1.5; c.beginPath();
      [[a1, b1], [c1, b1], [c1, d1], [a1, d1]].forEach((p, n) => c[n ? 'lineTo' : 'moveTo'](...naTela(fora(f, p))));
      c.closePath(); c.stroke();
    }
    for (const z of alcas()) alca(z.p, acento, z.t !== 'lado' && z.t !== 'meio', z.t === 'meio');
  }
  function alca([x, y], cor1, cheia, fraca) { c.globalAlpha = fraca ? 0.55 : 1; c.beginPath(); c.arc(x, y, fraca ? 4 : 5.5, 0, 7); c.fillStyle = cheia ? cor1 : '#fff'; c.fill(); c.strokeStyle = cheia ? '#fff' : cor1; c.lineWidth = 1.5; c.stroke(); c.globalAlpha = 1; }
  /** Pontos que se arrasta na forma selecionada: tamanho, vértices e giro. */
  function alcas() {
    const f = uma(), l = [];
    if (!f || ferr !== 'sel') return l;
    const [a, b, d, e] = caixa(f), mx = (a + d) / 2, my = (b + e) / 2, por = (p, z) => l.push({ p: naTela(fora(f, p)), ...z });
    if (f.f === 'poligono' || f.f === 'linha') {
      f.pontos.forEach((p, i) => { const n = f.pontos[i + 1] ?? (f.f === 'poligono' ? f.pontos[0] : null); if (n) por([(p[0] + n[0]) / 2, (p[1] + n[1]) / 2], { t: 'meio', i }); });
      f.pontos.forEach((p, i) => por(p, { t: 'ponto', i }));
    } else for (const [i, j] of [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]]) por([i < 0 ? a : i ? d : mx, j < 0 ? b : j ? e : my], { t: i && j ? 'canto' : 'lado', i, j });
    const topo = naTela(fora(f, [mx, b])), g = (f.giro ?? 0) * RAD;
    l.push({ p: [topo[0] + Math.sin(g) * 26, topo[1] - Math.cos(g) * 26], t: 'giro' });
    return l;
  }
  function sob([x, y]) {
    for (let i = formas().length - 1; i >= 0; i--) {
      const f = formas()[i], fina = f.f === 'linha' || f.f === 'traco' || !f.cor;
      let achou = false;
      prova.fill = () => { achou ||= prova.isPointInPath(x, y); };
      prova.stroke = () => { achou ||= prova.isPointInStroke(x, y); };
      pintarForma(prova, fina ? { ...f, espessura: Math.max(f.espessura, 12 / vista.k) } : f);
      if (achou) return i;
    }
    return -1;
  }

  // ── Pixels ──
  const cel = (p) => mundo(p).map(Math.floor), vale = ([x, y]) => x >= 0 && y >= 0 && x < app.m.largura && y < app.m.altura;
  function por(cels, ch) { const l = quadro().linhas.map((s) => [...s]); for (const p of cels) if (vale(p)) l[p[1]][p[0]] = ch; quadro().linhas = l.map((s) => s.join('')); }
  function reta([x, y], [u, v]) { const o = [], dx = Math.abs(u - x), dy = -Math.abs(v - y), sx = x < u ? 1 : -1, sy = y < v ? 1 : -1; let e = dx + dy; for (;;) { o.push([x, y]); if (x === u && y === v) return o; const t = 2 * e; if (t >= dy) { e += dy; x += sx; } if (t <= dx) { e += dx; y += sy; } } }
  function moldura([x, y], [u, v], cheio) { const o = [], [a, b] = [Math.min(x, u), Math.max(x, u)], [d, e] = [Math.min(y, v), Math.max(y, v)]; for (let j = d; j <= e; j++) for (let i = a; i <= b; i++) if (cheio || i === a || i === b || j === d || j === e) o.push([i, j]); return o; }
  function balde(p) { const l = quadro().linhas, de = l[p[1]][p[0]], vistos = new Set(), fila = [p], o = []; while (fila.length) { const [x, y] = fila.pop(), k = y * 1000 + x; if (vistos.has(k) || !vale([x, y]) || l[y][x] !== de) continue; vistos.add(k); o.push([x, y]); fila.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]); } return o; }

  // ── Gestos ──
  gestos(tela, {
    inicio(p) {
      if (!vista) return;
      parar();
      const m = mundo(p);
      if (px()) {
        const o = cel(p), ch = ferr === 'borracha' ? '.' : DIGITOS[tinta];
        if (ferr === 'gotas') { if (vale(o) && quadro().linhas[o[1]][o[0]] !== '.') { tinta = DIGITOS.indexOf(quadro().linhas[o[1]][o[0]]); usar('lapis'); } } else if (ferr === 'balde') { if (vale(o)) { por(balde(o), ch); app.gravar(); } } else if (ferr === 'mover') gesto = { mover: o, linhas: quadro().linhas };
        else if (ferr === 'linha' || ferr === 'ret') { gesto = { de: o }; rascunho = { cel: [o] }; } else { gesto = { pinta: ch, ult: o, antes: quadro().linhas }; por([o], ch); }
        return pintar();
      }
      if (ferr === 'sel') {
        const perto = alcas().map((z) => ({ ...z, d: Math.hypot(z.p[0] - p.x, z.p[1] - p.y) })).filter((z) => z.d < (p.toque ? 20 : 10)).sort((a, b) => a.d - b.d + (a.t === 'meio' ? 3 : 0) - (b.t === 'meio' ? 3 : 0))[0];
        if (perto) {
          const f = uma();
          if (perto.t === 'meio') { const n = f.pontos[(perto.i + 1) % f.pontos.length], u = f.pontos[perto.i]; f.pontos.splice(perto.i + 1, 0, [(u[0] + n[0]) / 2, (u[1] + n[1]) / 2]); perto.i++; perto.t = 'ponto'; }
          gesto = { alca: perto, orig: copia(f), de: m, antes: copia(formas()) };
          return;
        }
        const i = sob(m);
        if (i < 0) { if (!p.shift) sel = []; gesto = { laco: m, de: m, base: [...sel] }; } else { if (p.shift) sel = sel.includes(i) ? sel.filter((x) => x !== i) : [...sel, i]; else if (!sel.includes(i)) sel = [i]; gesto = { arrasta: true, de: m, orig: sel.map((x) => copia(formas()[x])) }; }
        painelNovo();
        return pintar();
      }
      const e = encaixe(m);
      if (ferr === 'ret' || ferr === 'elipse') gesto = { nova: true, de: e };
      else if (ferr === 'traco') { gesto = { traco: true }; rascunho = { f: 'traco', x: 0, y: 0, pontos: [m, m], borda: cor, espessura: espessura() }; } else {
        const pts = rascunho?.pontos?.slice(0, rascunho.fixos) ?? [], alvo = ferr === 'poligono' ? pts[0] : pts.at(-1), t = alvo && naTela(alvo);
        if (alvo && pts.length >= (ferr === 'poligono' ? 3 : 2) && Math.hypot(t[0] - p.x, t[1] - p.y) < (p.toque ? 18 : 9)) return terminar();
        if (t && Math.hypot(t[0] - p.x, t[1] - p.y) < 4) return;
        pts.push(e);
        rascunho = { ...estilo(ferr), pontos: [...pts, e], fixos: pts.length };
      }
      pintar();
    },
    move(p, apertado) {
      if (!vista) return;
      const m = mundo(p), e = encaixe(m);
      if (!apertado) { mouse = p; if (rascunho?.fixos) { rascunho.pontos[rascunho.fixos] = e; pintar(); } else if (!px() && ferr === 'sel') tela.style.cursor = alcas().some((z) => Math.hypot(z.p[0] - p.x, z.p[1] - p.y) < 10) ? 'pointer' : sob(m) >= 0 ? 'move' : 'default'; else tela.style.cursor = 'crosshair'; return; }
      if (!gesto) return;
      const g = gesto;
      if (g.pinta) { const o = cel(p); por(reta(g.ult, o), g.pinta); g.ult = o; } else if (g.mover) { const [dx, dy] = cel(p).map((v, i) => v - g.mover[i]), { largura: L, altura: A } = app.m, mod = (v, n) => ((v % n) + n) % n; quadro().linhas = Array.from({ length: A }, (_, y) => { const s = g.linhas[mod(y - dy, A)], k = mod(-dx, L); return s.slice(k) + s.slice(0, k); }); } else if (px() && g.de) rascunho = { cel: ferr === 'linha' ? reta(g.de, cel(p)) : moldura(g.de, cel(p), p.shift) };
      else if (g.nova) {
        let [w, a] = [e[0] - g.de[0], e[1] - g.de[1]];
        if (p.shift) { const n = Math.max(Math.abs(w), Math.abs(a)); w = Math.sign(w || 1) * n; a = Math.sign(a || 1) * n; }
        rascunho = w && a ? { ...estilo(ferr), x: g.de[0] + w / 2, y: g.de[1] + a / 2, l: Math.abs(w), a: Math.abs(a) } : null;
      } else if (g.traco) rascunho.pontos.push(m);
      else if (g.laco) { g.laco = m; const [a, b, d, f] = [Math.min(g.de[0], m[0]), Math.min(g.de[1], m[1]), Math.max(g.de[0], m[0]), Math.max(g.de[1], m[1])]; sel = [...new Set([...g.base, ...formas().flatMap((x, i) => (x.x >= a && x.x <= d && x.y >= b && x.y <= f ? [i] : []))])]; } else if (g.arrasta) {
        const [dx, dy] = grade ? [m[0] - g.de[0], m[1] - g.de[1]].map((v) => Math.round(v / grade) * grade) : [m[0] - g.de[0], m[1] - g.de[1]];
        sel.forEach((i, n) => { formas()[i].x = g.orig[n].x + dx; formas()[i].y = g.orig[n].y + dy; });
        g.andou ||= dx || dy;
      } else if (g.alca) {
        const f = uma(), o = g.orig, { t, i, j } = g.alca;
        if (!f) return;
        if (t === 'giro') { const [a, b, d] = caixa(o), z = fora(o, [(a + d) / 2, (b + caixa(o)[3]) / 2]); let v = Math.atan2(m[0] - z[0], z[1] - m[1]) / RAD; v = p.shift ? Math.round(v / 15) * 15 : Math.round(v); f.giro = v; } else if (t === 'ponto') f.pontos[i] = dentro(f, e);
        else {
          // O lado oposto fica parado, mesmo com a forma girada.
          const [a, b, d, z] = caixa(o), l = dentro(o, e), nx = i < 0 ? [Math.min(l[0], d - 1), d] : i ? [a, Math.max(l[0], a + 1)] : [a, d], ny = j < 0 ? [Math.min(l[1], z - 1), z] : j ? [b, Math.max(l[1], b + 1)] : [b, z];
          let sx = (nx[1] - nx[0]) / (d - a || 1), sy = (ny[1] - ny[0]) / (z - b || 1);
          if (p.shift && i && j) { sx = sy = Math.max(sx, sy); if (i < 0) nx[0] = d - (d - a) * sx; else nx[1] = a + (d - a) * sx; if (j < 0) ny[0] = z - (z - b) * sy; else ny[1] = b + (z - b) * sy; }
          if (f.pontos) { f.pontos = o.pontos.map(([x, y]) => [nx[0] + (x - a) * sx, ny[0] + (y - b) * sy]); } else { f.l = nx[1] - nx[0]; f.a = ny[1] - ny[0]; [f.x, f.y] = fora(o, [(nx[0] + nx[1]) / 2, (ny[0] + ny[1]) / 2]); }
        }
      }
      pintar();
    },
    fim(p, cancela) {
      const g = gesto;
      gesto = null;
      if (!g) return pintar();
      if (cancela) { if (g.antes && px()) quadro().linhas = g.antes; else if (g.linhas) quadro().linhas = g.linhas; else if (g.antes) quadro().formas = g.antes; else if (g.arrasta) sel.forEach((i, n) => { formas()[i] = g.orig[n]; }); if (!rascunho?.fixos) rascunho = null; return pintar(); }
      if (g.pinta || g.mover) return app.gravar();
      if (px()) { if (rascunho) por(rascunho.cel, DIGITOS[tinta]); rascunho = null; return app.gravar(); }
      if (g.nova && rascunho) { const f = rascunho; rascunho = null; juntar(f); } else if (g.traco) {
        const pts = simplificar(rascunho.pontos, 1 / vista.k), f = { ...rascunho, pontos: pts.length < 2 || Math.hypot(...pts[0].map((v, i) => v - pts.at(-1)[i])) < 0.01 && pts.length === 2 ? [pts[0], [pts[0][0] + 0.1, pts[0][1]]] : pts };
        rascunho = null; recentrar(f); formas().push(f); app.gravar();
      } else if (g.alca) { const f = uma(); if (f) recentrar(f); app.gravar(); } else if (g.arrasta && g.andou) app.gravar();
      painelNovo(); pintar();
    },
    vista(dx, dy) { if (vista) { vista.x += dx; vista.y += dy; pintar(); } }, zoom,
  });
  tela.addEventListener('dblclick', () => {
    if (rascunho?.fixos) return terminar();
    const f = uma(), z = mouse && f?.pontos && alcas().find((a) => a.t === 'ponto' && Math.hypot(a.p[0] - mouse.x, a.p[1] - mouse.y) < 10);
    if (z && f.pontos.length > (f.f === 'linha' ? 2 : 3)) { f.pontos.splice(z.i, 1); recentrar(f); app.gravar(); }
  });

  const espessura = () => Math.max(1, Math.round(Math.max(app.m.largura, app.m.altura) / 32));
  const estilo = (f) => ({ f, x: 0, y: 0, cor: f === 'linha' ? null : cor, borda: f === 'linha' ? cor : null, espessura: espessura() });
  function juntar(f) { formas().push(f); sel = [formas().length - 1]; usar('sel'); app.gravar(); }
  function terminar() {
    const f = rascunho, min = ferr === 'poligono' ? 3 : 2;
    rascunho = null;
    if (f?.fixos >= min) { f.pontos = f.pontos.slice(0, f.fixos); delete f.fixos; recentrar(f); juntar(f); } else pintar();
  }
  function usar(f) { if (rascunho?.fixos && f !== ferr) { const era = rascunho; if (era.fixos >= (ferr === 'poligono' ? 3 : 2)) { terminar(); if (f === 'sel') return; } } rascunho = null; ferr = f; if (f !== 'sel') sel = []; tela.style.cursor = f === 'sel' ? 'default' : 'crosshair'; barra(); painelNovo(); pintar(); }
  function barra() {
    ferrs.replaceChildren(...FERR[app.m.modo].map(([f, t]) => { const b = ferramenta(I[f], t, () => usar(f)); b.classList.toggle('on', f === ferr); b.setAttribute('aria-pressed', String(f === ferr)); return b; }));
    dica.textContent = px() ? '' : DICAS[ferr];
  }

  // ── Ações sobre formas ──
  const apagar = () => { quadro().formas = formas().filter((_, i) => !sel.includes(i)); sel = []; app.gravar(); };
  const colar = (l, d = 0) => { const n = formas().length; formas().push(...copia(l).map((f) => ({ ...f, x: f.x + d, y: f.y + d }))); sel = l.map((_, i) => n + i); app.gravar(); };
  const duplicar = () => colar(sel.toSorted((a, b) => a - b).map((i) => formas()[i]), Math.max(1, Math.round(app.m.largura / 32)));
  const ordem = (d) => { const l = formas(), f = uma(); if (!f) return; const i = sel[0], n = lim(i + d, 0, l.length - 1); l.splice(i, 1); l.splice(n, 0, f); sel = [n]; app.gravar(); };
  function espelhar(eixo) {
    if (px()) { quadro().linhas = eixo === 'x' ? quadro().linhas.map((s) => [...s].reverse().join('')) : quadro().linhas.toReversed(); return app.gravar(); }
    const l = sel.map((i) => formas()[i]), meio = l.length ? l.reduce((s, f) => s + f[eixo], 0) / l.length : 0;
    for (const f of l) { f[eixo] = 2 * meio - f[eixo]; if (f.giro) f.giro = -f.giro; if (f.pontos) f.pontos = f.pontos.map(([x, y]) => (eixo === 'x' ? [-x, y] : [x, -y])); }
    app.gravar();
  }
  app.tecla = (e, ctrl, k) => {
    if (e.key === ' ' && e.target === tela) { tela.dataset.espaco = '1'; return true; }
    if (k === 'escape') { if (!rascunho && !sel.length) return false; rascunho = null; sel = []; painelNovo(); pintar(); return true; }
    if (k === 'enter' && rascunho?.fixos) { terminar(); return true; }
    if (!px()) {
      if (ctrl && k === 'a') { ferr = 'sel'; barra(); sel = formas().map((_, i) => i); painelNovo(); pintar(); return true; }
      if (ctrl && k === 'v' && copiado) { colar(copiado, 4); return true; }
      if (sel.length) {
        if (k === 'delete' || k === 'backspace') { apagar(); return true; }
        if (ctrl && k === 'd') { duplicar(); return true; }
        if (ctrl && (k === 'c' || k === 'x')) { copiado = copia(sel.map((i) => formas()[i])); if (k === 'x') apagar(); return true; }
        if (k === ']' || k === '[') { ordem(k === ']' ? 1 : -1); return true; }
        const d = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
        if (d && e.target === tela) { const n = (grade || 0.5) * (e.shiftKey ? 8 : 1); for (const i of sel) { formas()[i].x += d[0] * n; formas()[i].y += d[1] * n; } app.gravar(); return true; }
      }
    }
    if (ctrl || e.altKey) return false;
    const f = FERR[app.m.modo].find(([, t]) => t.toLowerCase().endsWith(`(${k})`));
    if (f) { usar(f[0]); return true; }
    return false;
  };
  tela.addEventListener('keyup', (e) => { if (e.key === ' ') delete tela.dataset.espaco; });

  // ── Painel ──
  function painelNovo() {
    const m = app.m, f = uma(), l = sel.map((i) => formas()?.[i]).filter(Boolean), g = () => app.gravar(), muda = (k) => (v) => { for (const x of l) x[k] = v; g(); };
    const corDe = (k, rot) => { const v = l[0][k]; return h('div', { class: 'cn' }, h('span', null, rot), v && h('input', { type: 'color', class: 'cor', value: longa(v), 'data-k': rot, 'aria-label': rot, oninput: (e) => { for (const x of l) x[k] = e.target.value; cor = e.target.value; pintar(); }, onchange: g }), btn(v ? 'Tirar' : 'Pôr', () => { for (const x of l) x[k] = v ? null : cor; g(); }, 'flat', { 'aria-label': `${v ? 'Tirar' : 'Pôr'} ${rot.toLowerCase()}` })); };
    const partes = [];
    if (px()) {
      partes.push(h('h3', null, 'Paleta'), h('div', { class: 'paleta' }, m.paleta.map((p, i) => h('button', { type: 'button', class: i === tinta ? 'on' : '', style: { background: p }, title: p, 'aria-label': `Cor ${i + 1}, ${p}`, 'aria-pressed': String(i === tinta), onclick: () => { tinta = i; if (ferr === 'borracha') usar('lapis'); painelNovo(); } }))),
        campoCor('Cor escolhida', m.paleta[tinta], (v) => { m.paleta[tinta] = v; pintar(); }, g),
        h('div', { class: 'acoes' }, m.paleta.length < 36 && btn('Nova cor', () => { m.paleta.push(m.paleta[tinta]); tinta = m.paleta.length - 1; g(); }), btn('Espelhar ↔', () => espelhar('x')), btn('Espelhar ↕', () => espelhar('y')), btn('Limpar', () => { quadro().linhas = quadro().linhas.map((s) => '.'.repeat(s.length)); g(); })));
    } else if (l.length) {
      partes.push(h('h3', null, f ? f.nome ?? NOMES[f.f] : `${l.length} formas`));
      if (f) partes.push(h('label', { class: 'cn' }, h('span', null, 'Nome'), h('input', { class: 'in largo', value: f.nome ?? '', placeholder: NOMES[f.f], maxlength: '60', 'data-k': 'nome', onchange: (e) => { f.nome = e.target.value.trim() || undefined; g(); } })));
      partes.push(f?.f !== 'linha' && f?.f !== 'traco' && corDe('cor', 'Preenchimento'), corDe('borda', 'Borda'), l[0].borda && campoNumero('Espessura', l[0].espessura, muda('espessura'), { passo: 0.5, min: 0.1, max: 500 }));
      if (f?.f === 'ret') partes.push(campoNumero('Cantos redondos', f.raio ?? 0, muda('raio'), { min: 0 }));
      partes.push(h('label', { class: 'cn' }, h('span', null, 'Opacidade'), h('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(l[0].opacidade ?? 1), 'data-k': 'op', oninput: (e) => { for (const x of l) x.opacidade = Number(e.target.value); pintar(); }, onchange: g })));
      if (f) {
        const [a, b, d, e] = caixa(f), escala = (i) => (v) => { if (f.pontos) { const n = [d - a, e - b][i] || 1; f.pontos = f.pontos.map((p) => p.map((x, j) => (j === i ? (x * v) / n : x))); } else f[i ? 'a' : 'l'] = v; g(); };
        partes.push(h('div', { class: 'trio', style: { 'grid-template-columns': '1fr 1fr' } }, campoNumero('X', f.x, muda('x')), campoNumero('Y', f.y, muda('y')), campoNumero('Largura', d - a, escala(0), { min: 0.1 }), campoNumero('Altura', e - b, escala(1), { min: 0.1 })), campoNumero('Giro (graus)', f.giro ?? 0, muda('giro'), { passo: 5 }));
      }
      partes.push(h('div', { class: 'acoes' }, btn('Duplicar', duplicar), btn('Espelhar ↔', () => espelhar('x')), btn('Espelhar ↕', () => espelhar('y')), f && btn('Para frente', () => ordem(1)), f && btn('Para trás', () => ordem(-1)), btn('Apagar', apagar, 'bad')));
    } else partes.push(h('h3', null, 'Próximo desenho'), campoCor('Cor', cor, (v) => { cor = v; }, () => {}), h('div', { class: 'paleta' }, PALETA.map((p) => h('button', { type: 'button', class: p === cor ? 'on' : '', style: { background: p }, 'aria-label': `Cor ${p}`, onclick: () => { cor = p; painelNovo(); } }))));
    if (!px()) partes.push(h('hr'), h('h3', null, 'Camadas'), formas().length ? h('div', { class: 'camadas' }, formas().map((x, i) => h('button', { type: 'button', class: sel.includes(i) ? 'on' : '', onclick: (e) => { ferr = 'sel'; barra(); sel = e.shiftKey ? [...new Set([...sel, i])] : [i]; painelNovo(); pintar(); } }, h('i', { style: { background: x.cor ?? x.borda ?? 'none' } }), h('span', { class: 'corta' }, x.nome ?? `${NOMES[x.f]} ${i + 1}`))).reverse()) : h('p', { class: 'muted small' }, 'Escolha uma ferramenta e desenhe na área.'),
      h('hr'), h('label', { class: 'cn' }, h('span', null, 'Encaixar em'), h('select', { class: 'in', 'data-k': 'grade', onchange: (e) => { grade = Number(e.target.value); } }, [[0, 'Livre'], [1, '1'], [4, '4'], [8, '8'], [16, '16']].map(([v, t]) => h('option', { value: String(v), selected: v === grade }, t)))));
    partes.push(h('hr'), h('h3', null, 'Modelo'), h('label', { class: 'cn' }, h('span', null, 'Nome'), h('input', { class: 'in largo', value: m.nome, maxlength: '60', 'data-k': 'mnome', onchange: (e) => { m.nome = e.target.value.trim() || 'Modelo'; g(); } })),
      h('div', { class: 'trio', style: { 'grid-template-columns': '1fr 1fr' } }, ['largura', 'altura'].map((k) => campoNumero(k === 'largura' ? 'Largura' : 'Altura', m[k], (v) => { m[k] = Math.round(v); app.m = normalizar(m.modo === 'pixels' ? { ...m, quadros: m.quadros.map((x) => ({ linhas: x.linhas.slice(0, m.altura) })) } : m); vista = null; g(); }, { min: 1, max: px() ? 128 : 2048, k: `m${k}` }))));
    trocarPainel(painel, partes);
  }

  // ── Quadros ──
  let previas = [];
  function quadrosNovos() {
    const m = app.m, n = m.quadros.length;
    previas = previas.slice(0, n);
    const itens = m.quadros.map((x, i) => {
      const chave = JSON.stringify(px() ? [x, m.paleta, m.largura] : [x, m.largura, m.altura]);
      if (previas[i]?.chave !== chave) {
        const t = h('canvas', { width: 92, height: 92 }), z = t.getContext('2d'), k = 92 / Math.max(m.largura, m.altura);
        z.translate((92 - m.largura * k) / 2, (92 - m.altura * k) / 2); z.scale(k, k); pintarQuadro(z, m, i);
        previas[i] = { chave, t };
      }
      return h('button', { type: 'button', class: `qd ${i === q ? 'on' : ''}`, 'aria-label': `Quadro ${i + 1}`, 'aria-pressed': String(i === q), onclick: () => { parar(); irQuadro(i); } }, previas[i].t);
    });
    faixa.replaceChildren(btn(tocando ? 'Parar' : 'Tocar', tocar, '', { disabled: n < 2 }), ...itens, btn('+ Quadro', () => { parar(); m.quadros.splice(q + 1, 0, copia(quadro())); q++; sel = []; app.gravar(); }, '', { disabled: n >= 60, title: 'Copia o quadro atual' }),
      ...(n > 1 ? [btn('Apagar quadro', () => { parar(); m.quadros.splice(q, 1); q = Math.max(0, q - 1); sel = []; app.gravar(); }, 'flat bad'), btn('Fantasma', () => { fantasma = !fantasma; quadrosNovos(); pintar(); }, fantasma ? 'on' : '', { 'aria-pressed': String(fantasma), title: 'Mostra o quadro anterior por baixo' }), campoNumero('Quadros por segundo', m.fps, (v) => { m.fps = v; app.gravar(); if (tocando) { parar(); tocar(); } }, { min: 1, max: 60 })] : []));
  }
  function irQuadro(i) { q = i; sel = []; rascunho = null; quadrosNovos(); painelNovo(); pintar(); }
  function parar() { if (!tocando) return; clearInterval(tocando); tocando = null; quadrosNovos(); pintar(); }
  function tocar() { if (tocando) return parar(); sel = []; painelNovo(); tocando = setInterval(() => { q = (q + 1) % app.m.quadros.length; [...faixa.querySelectorAll('.qd')].forEach((b, i) => b.classList.toggle('on', i === q)); pintar(); }, 1000 / (app.m.fps || 8)); quadrosNovos(); }

  let tamanho = '';
  const ro = new ResizeObserver(() => { const t = area().join(); if (t !== tamanho) { tamanho = t; if (!gesto) vista = null; desenhar(); } });
  ro.observe(tela);
  barra();
  app.pronto();
  return { update: app.update, dispose() { ro.disconnect(); clearInterval(tocando); cancelAnimationFrame(agendado); app.dispose(); } };
}
