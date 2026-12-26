import { campoCor, campoNumero, ferramenta, gestos, modelador, trocarPainel } from '../modelador.js';
import { compilar3d, FORMAS_3D, NOVO, normalizar, solido } from '../modelos.js';
import { forma3d, mat, Render3D } from '../motor.js';
import { btn, dialog, h, menu } from '../util.js';

const copia = (x) => structuredClone(x), lim = (v, a, b) => Math.max(a, Math.min(b, v));
const mais = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const n = Math.hypot(...a) || 1; return a.map((v) => v / n); }, media = (l) => l.reduce((s, p) => mais(s, p, 1 / l.length), [0, 0, 0]);
const NOMES = { cubo: 'Cubo', esfera: 'Esfera', cilindro: 'Cilindro', cone: 'Cone', toro: 'Anel', piramide: 'Pirâmide', rampa: 'Rampa', plano: 'Plano', malha: 'Malha' };
const FERR = [
  ['mover', 'Mover (G)', '<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>'],
  ['girar', 'Girar (R)', '<path d="M20 12a8 8 0 1 1-2.500-5.800M20 3v4.500h-4.500"/>'],
  ['escalar', 'Escalar (S)', '<path d="M4 20 20 4M13 4h7v7M11 20H4v-7"/>'],
  ['vertices', 'Pontos (V)', '<path d="M5 6l14 3-4 10L6 17z"/><circle cx="5" cy="6" r="2"/><circle cx="19" cy="9" r="2"/><circle cx="15" cy="19" r="2"/><circle cx="6" cy="17" r="2"/>'],
  ['faces', 'Faces (F)', '<path d="M4 8l8-4 8 4-8 4zM4 8v8l8 4V12M20 8v8l-8 4"/>'],
];
const DICAS = { mover: 'Arraste uma peça ou as setas. Arraste no vazio para girar a vista.', girar: 'Arraste um dos anéis. Shift gira de 15 em 15 graus.', escalar: 'Arraste as pontas, ou o centro para mudar tudo junto.', vertices: 'Clique nos pontos (Shift soma) e arraste as setas.', faces: 'Clique em uma face para mover, puxar ou pintar.' };
const EIXOS = [['#e5533d', [1, 0, 0]], ['#5fb04a', [0, 1, 0]], ['#4b86e0', [0, 0, 1]]];
const NEUTRO = [[0, 0, 0], [0, 0, 0], [1, 1, 1]];

/** Chão quadriculado de 20 × 20, com os eixos X e Z marcados. */
function piso(claro) {
  const l = [], linha = (pos, escala, cor) => { const p = forma3d('plano', cor, escala, { brilho: 1 }).pecas[0]; l.push({ ...p, pos }); };
  for (let i = -10; i <= 10; i++) { const c = i % 5 ? (claro ? '#c3bba9' : '#33494c') : claro ? '#a99f88' : '#4b686c'; linha([i, 0.002, 0], [0.015, 1, 20], i ? c : EIXOS[2][0]); linha([0, 0.002, i], [20, 1, 0.015], i ? c : EIXOS[0][0]); }
  return { pecas: l };
}

export default function modeler3d(ctx) {
  const { body } = ctx;
  let ferr = 'mover', sel = [], pts = [], face = -1, cor = '#e9a23b', gesto = null, agendado = 0, versao = 0, render = null, semGl = '';
  const cam = { yaw: 0.7, pitch: 0.45, dist: 5, alvo: [0, 0.5, 0], campo: 45 };
  const app = modelador(ctx, { tipo: '3d', nome: 'Modelador 3D', inicial: () => NOVO['3d'](), novo: async () => { const r = await dialog({ title: 'Novo modelo 3D', ok: 'Criar', fields: [{ name: 'nome', label: 'Nome', value: 'Modelo' }] }); return r && NOVO['3d'](r.nome); }, mostrar(tudo) {
    versao++;
    if (tudo) { sel = []; limpa(); enquadrar(); }
    sel = sel.filter((i) => i < app.m.pecas.length);
    if (sel.length !== 1) { limpa(); } else { const s = solido(uma()); pts = pts.filter((i) => i < s.vertices.length); if (face >= s.faces.length) face = -1; }
    pintar(); setTimeout(painelNovo);
  } });
  const uma = () => (sel.length === 1 ? app.m.pecas[sel[0]] : null), limpa = () => { pts = []; face = -1; }, gravar = () => { versao++; app.gravar(); };
  const matriz = (p) => mat.objeto(p.pos, p.giro, p.escala), noMundo = (p) => { const m = matriz(p); return solido(p).vertices.map((v) => mat.ponto(m, v).slice(0, 3)); };

  const ferrs = h('div', { class: 'ferrs', role: 'toolbar', 'aria-label': 'Ferramentas' }), gl = h('canvas', { 'aria-hidden': 'true' }), tela = h('canvas', { tabIndex: 0, 'aria-label': 'Vista 3D' }), dica = h('div', { class: 'dica' }), painel = h('div', { class: 'painel' });
  const olharDe = (yaw, pitch) => () => { cam.yaw = yaw; cam.pitch = pitch; pintar(); };
  const miolo = h('div', { class: 'split mod' }, ferrs, h('div', { class: 'palco' }, gl, tela, h('div', { class: 'vista' }, btn('Frente', olharDe(Math.PI, 0)), btn('Lado', olharDe(Math.PI / 2, 0)), btn('Cima', olharDe(0, 1.55)), btn('Enquadrar', () => { enquadrar(); pintar(); }), btn('Painel', () => miolo.classList.toggle('aberto'), 'so-estreito')), dica), painel);
  body.append(miolo);
  const c = tela.getContext('2d');
  try { render = new Render3D(gl, { guardarImagem: true }); } catch (e) { semGl = `${e.message}. Dá para montar o modelo pelo painel, só sem ver as cores e a luz.`; }

  // ── Câmera ──
  const area = () => [tela.clientWidth || 1, tela.clientHeight || 1];
  const olho = () => mais(cam.alvo, [Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), Math.cos(cam.yaw) * Math.cos(cam.pitch)], cam.dist);
  const camera = () => ({ olho: olho(), alvo: cam.alvo, campo: cam.campo, perto: cam.dist / 200, longe: cam.dist * 20 + 60 });
  let VP;
  const calcular = () => { const [w, a] = area(), k = camera(); VP = mat.vezes(mat.perspectiva(k.campo, w / a, k.perto, k.longe), mat.olhar(k.olho, k.alvo)); };
  const naTela = (p) => { const [x, y, , w] = mat.ponto(VP, p), [L, A] = area(); return w <= 0.001 ? null : [(x / w / 2 + 0.5) * L, (0.5 - y / w / 2) * A, w]; };
  const raio = (p) => { const [w, a] = area(); return Render3D.raio(camera(), w / a, p.x / w, p.y / a); };
  function enquadrar() {
    const l = (sel.length ? sel.map((i) => app.m.pecas[i]) : app.m.pecas).flatMap(noMundo);
    if (!l.length) { cam.alvo = [0, 0.5, 0]; cam.dist = 5; return; }
    const a = [0, 1, 2].map((i) => Math.min(...l.map((v) => v[i]))), b = [0, 1, 2].map((i) => Math.max(...l.map((v) => v[i])));
    cam.alvo = a.map((v, i) => (v + b[i]) / 2);
    const [w, t] = area();
    cam.dist = lim((Math.hypot(...a.map((v, i) => b[i] - v)) / 2 / Math.sin((cam.campo * Math.PI) / 360) / Math.min(1, w / t)) * 1.35, 0.5, 400);
  }

  // ── Desenho ──
  const cache = new Map(), pisos = {};
  let feita = -1, itens = [];
  function montar() {
    if (feita === versao) return itens;
    feita = versao;
    const usados = new Set();
    itens = app.m.pecas.map((p) => {
      const chave = JSON.stringify([p.forma, p.lados, p.vertices, p.faces, p.cor, p.cores, p.brilho, p.suave]);
      usados.add(chave);
      if (!cache.has(chave)) { const x = compilar3d({ nome: '', pecas: [p] }).pecas[0]; cache.set(chave, { pecas: [{ ...x, pos: NEUTRO[0], giro: NEUTRO[1], escala: NEUTRO[2] }] }); }
      return { modelo: cache.get(chave), matriz: matriz(p), escala: p.escala };
    });
    for (const [k, v] of cache) if (!usados.has(k)) { render?.soltar(v); cache.delete(k); }
    return itens;
  }
  function pintar() { if (!agendado) agendado = requestAnimationFrame(() => { agendado = 0; desenhar(); }); }
  function desenhar() {
    const [w, a] = area(), d = Math.min(devicePixelRatio || 1, 2), css = getComputedStyle(body);
    if (w < 2 || a < 2) return;
    for (const t of [gl, tela]) if (t.width !== Math.round(w * d) || t.height !== Math.round(a * d)) { t.width = Math.round(w * d); t.height = Math.round(a * d); }
    calcular();
    const fundo = css.getPropertyValue('--sunk').trim(), claro = css.colorScheme === 'light', acento = css.getPropertyValue('--accent').trim() || '#e9a23b';
    if (render) {
      const o = olho(), chao = (pisos[claro] ??= piso(claro)), l = [...montar(), { modelo: chao, matriz: mat.objeto([0, 0, 0]), sombra: false }];
      if (o[1] > 0) l.push({ modelo: (pisos[`p${claro}`] ??= forma3d('plano', '#ffffff', [20, 1, 20])), matriz: mat.objeto([0, 0, 0]), sombra: false, tinta: claro ? '#d9d2c0' : '#2b4043' });
      render.desenhar(l, camera(), { fundo, neblina: null, centroSombra: cam.alvo, alcanceSombra: lim(cam.dist, 2, 40) });
    }
    c.setTransform(d, 0, 0, d, 0, 0);
    c.clearRect(0, 0, w, a);
    c.lineJoin = 'round';
    for (const [i, p] of app.m.pecas.entries()) {
      if (!sel.includes(i) && render) continue;
      const s = solido(p), v = noMundo(p).map(naTela), vistas = new Set();
      c.strokeStyle = sel.includes(i) ? acento : '#8a9a98'; c.lineWidth = sel.includes(i) ? 1.5 : 1; c.globalAlpha = ferr === 'vertices' || ferr === 'faces' ? 0.9 : s.faces.length > 60 ? 0.35 : 0.8;
      c.beginPath();
      for (const f of s.faces) f.forEach((x, n) => { const y = f[(n + 1) % f.length], k = x < y ? x * 1e5 + y : y * 1e5 + x; if (vistas.has(k) || !v[x] || !v[y]) return; vistas.add(k); c.moveTo(v[x][0], v[x][1]); c.lineTo(v[y][0], v[y][1]); });
      c.stroke();
      c.globalAlpha = 1;
      if (sel.length !== 1) continue;
      if (ferr === 'faces' && face >= 0) { const f = s.faces[face].map((x) => v[x]); if (f.every(Boolean)) { c.beginPath(); f.forEach((q, n) => c[n ? 'lineTo' : 'moveTo'](q[0], q[1])); c.closePath(); c.globalAlpha = 0.4; c.fillStyle = acento; c.fill(); c.globalAlpha = 1; c.lineWidth = 2.5; c.stroke(); } }
      if (ferr === 'vertices') v.forEach((q, n) => { if (!q) return; const on = pts.includes(n); c.beginPath(); c.arc(q[0], q[1], on ? 5.5 : 3.5, 0, 7); c.fillStyle = on ? acento : '#fff'; c.fill(); c.lineWidth = 1; c.strokeStyle = '#1d2b2d'; c.stroke(); });
    }
    pintarPuxador();
    if (semGl) { c.fillStyle = css.getPropertyValue('--muted'); c.font = '13px system-ui'; c.fillText(semGl, 12, a - 34, w - 24); }
  }

  // ── Puxadores ──
  /** Centro e eixos do que está selecionado, com tamanho constante na tela. */
  function alvo() {
    if (!sel.length) return null;
    const p = uma();
    let o;
    if (p && ferr === 'vertices') { if (!pts.length) return null; const v = noMundo(p); o = media(pts.map((i) => v[i])); } else if (p && ferr === 'faces') { if (face < 0) return null; const v = noMundo(p); o = media(solido(p).faces[face].map((i) => v[i])); } else if (ferr === 'vertices' || ferr === 'faces') return null; else o = media(sel.map((i) => app.m.pecas[i].pos));
    const t = naTela(o);
    if (!t) return null;
    const tam = (t[2] * Math.tan((cam.campo * Math.PI) / 360) * 2 * 78) / area()[1];
    let eixos = EIXOS.map((e) => e[1]);
    if (ferr === 'escalar' || ferr === 'girar') {
      if (!p) eixos = ferr === 'girar' ? [null, eixos[1], null] : eixos;
      else {
        const [gx, gy] = p.giro, m = mat.objeto([0, 0, 0], ferr === 'escalar' ? p.giro : [gx, gy, 0]);
        eixos = [0, 1, 2].map((i) => [m[i * 4], m[i * 4 + 1], m[i * 4 + 2]]);
        // Os anéis seguem a ordem do giro: y no mundo, x depois de y, z depois dos dois.
        if (ferr === 'girar') { const y = mat.objeto([0, 0, 0], [0, gy, 0]); eixos = [[y[0], y[1], y[2]], [0, 1, 0], eixos[2]]; }
      }
    }
    return { o, tam, eixos, t };
  }
  const aro = (g, e) => { const u = unit(cross(e, Math.abs(e[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), v = cross(e, u); return Array.from({ length: 49 }, (_, i) => { const a = (i / 48) * 2 * Math.PI; return naTela(mais(mais(g.o, u, Math.cos(a) * g.tam), v, Math.sin(a) * g.tam)); }).filter(Boolean); };
  function pintarPuxador() {
    const g = alvo();
    if (!g) return;
    g.eixos.forEach((e, i) => {
      if (!e) return;
      const on = gesto?.eixo === i;
      c.strokeStyle = c.fillStyle = EIXOS[i][0]; c.lineWidth = on ? 5 : 3; c.globalAlpha = gesto && gesto.eixo != null && !on ? 0.3 : 1;
      c.beginPath();
      if (ferr === 'girar') { aro(g, e).forEach((p, n) => c[n ? 'lineTo' : 'moveTo'](p[0], p[1])); c.stroke(); } else {
        const f = naTela(mais(g.o, e, g.tam));
        if (!f) return;
        c.moveTo(g.t[0], g.t[1]); c.lineTo(f[0], f[1]); c.stroke();
        c.beginPath(); if (ferr === 'escalar') c.rect(f[0] - 6, f[1] - 6, 12, 12); else c.arc(f[0], f[1], 7, 0, 7); c.fill();
        c.fillStyle = '#fff'; c.font = '700 10px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('XYZ'[i], f[0], f[1] + 0.5); c.textAlign = 'start'; c.textBaseline = 'alphabetic';
      }
    });
    c.globalAlpha = 1;
    if (ferr !== 'girar') { c.fillStyle = '#fff'; c.strokeStyle = '#1d2b2d'; c.lineWidth = 1.5; c.beginPath(); c.rect(g.t[0] - 5, g.t[1] - 5, 10, 10); c.fill(); c.stroke(); }
  }
  const longe = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = lim(((p.x - a[0]) * dx + (p.y - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1); return Math.hypot(p.x - a[0] - dx * t, p.y - a[1] - dy * t); };
  function pegar(p) {
    const g = alvo(), folga = p.toque ? 20 : 9;
    if (!g) return null;
    if (ferr !== 'girar' && Math.hypot(p.x - g.t[0], p.y - g.t[1]) < folga + 1) return { eixo: 'centro', g };
    let melhor = null, perto = folga;
    g.eixos.forEach((e, i) => {
      if (!e) return;
      const l = ferr === 'girar' ? aro(g, e) : [g.t, naTela(mais(g.o, e, g.tam * 1.08))].filter(Boolean);
      for (let n = 1; n < l.length; n++) { const d = longe(p, l[n - 1], l[n]); if (d < perto) { perto = d; melhor = { eixo: i, g }; } }
    });
    return melhor;
  }
  /** Peça e face sob o ponteiro. */
  function mirar(p, so) {
    const { origem: o, direcao: d } = raio(p);
    let r = null;
    app.m.pecas.forEach((q, i) => {
      if (so != null && i !== so) return;
      const v = noMundo(q);
      solido(q).faces.forEach((f, k) => {
        for (let n = 1; n < f.length - 1; n++) {
          const [a, b, e] = [v[f[0]], v[f[n]], v[f[n + 1]]], u = mais(b, a, -1), w = mais(e, a, -1), x = cross(d, w), det = dot(u, x);
          if (Math.abs(det) < 1e-9) continue;
          const s = mais(o, a, -1), l = dot(s, x) / det, y = cross(s, u), m = dot(d, y) / det, t = dot(w, y) / det;
          if (l >= 0 && m >= 0 && l + m <= 1 && t > 0 && (!r || t < r.t)) r = { t, peca: i, face: k, frente: dot(cross(u, w), d) < 0 };
        }
      });
    });
    return r;
  }
  const noPlano = (p, o, n) => { const { origem, direcao } = raio(p), k = dot(n, direcao); return Math.abs(k) < 0.02 ? null : mais(origem, direcao, dot(mais(o, origem, -1), n) / k); };
  /** Deslocamento do mundo no espaço da peça. */
  const paraLocal = (p, v) => { const m = mat.objeto([0, 0, 0], p.giro); return [0, 1, 2].map((i) => dot([m[i * 4], m[i * 4 + 1], m[i * 4 + 2]], v) / p.escala[i]); };
  function virarMalha(p) { if (p.forma === 'malha') return p; const s = solido(p); Object.assign(p, { forma: 'malha', vertices: copia(s.vertices), faces: copia(s.faces) }); delete p.lados; return p; }

  function mexer(p) {
    const g = gesto, ig = g.g, passo = p.shift ? 0.5 : 0;
    if (ferr === 'girar') {
      const e = ig.eixos[g.eixo], frente = dot(e, mais(olho(), ig.o, -1)) > 0 ? 1 : -1, ang = (q) => Math.atan2(q.y - ig.t[1], q.x - ig.t[0]);
      let d = ang(p) - g.ang; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
      g.ang = ang(p); g.soma = (g.soma ?? 0) - (d * frente * 180) / Math.PI;
      const v = p.shift ? Math.round(g.soma / 15) * 15 : Math.round(g.soma);
      sel.forEach((i, n) => { const q = app.m.pecas[i], o = g.orig[n]; if (sel.length > 1) { const a = (v * Math.PI) / 180, x = o.pos[0] - ig.o[0], z = o.pos[2] - ig.o[2]; q.pos = [ig.o[0] + x * Math.cos(a) + z * Math.sin(a), o.pos[1], ig.o[2] - x * Math.sin(a) + z * Math.cos(a)]; } q.giro = o.giro.map((w, k) => (k === g.eixo ? (((w + v + 180) % 360) + 360) % 360 - 180 : w)); });
      return;
    }
    const dx = p.x - g.de.x, dy = p.y - g.de.y;
    let v;
    if (g.eixo === 'centro' || g.eixo === 'chao') {
      if (ferr === 'escalar') { const k = Math.exp((dx - dy) / 120); sel.forEach((i, n) => { const o = g.orig[n], q = app.m.pecas[i]; q.escala = o.escala.map((s) => s * k); q.pos = mais(ig.o, mais(o.pos, ig.o, -1), k); }); return; }
      const n = ferr === 'mover' && Math.abs(unit(mais(cam.alvo, olho(), -1))[1]) > 0.12 ? [0, 1, 0] : unit(mais(cam.alvo, olho(), -1)), a = noPlano(g.de, g.ponto ?? ig.o, n), b = noPlano(p, g.ponto ?? ig.o, n);
      if (!a || !b) return;
      v = mais(b, a, -1);
    } else {
      // Projeta o arrasto na direção em que o eixo aparece na tela.
      const e = ig.eixos[g.eixo], f = naTela(mais(ig.o, e, ig.tam)) ?? ig.t, ex = f[0] - ig.t[0], ey = f[1] - ig.t[1], n2 = ex * ex + ey * ey;
      if (n2 < 30) return;
      const k = ((dx * ex + dy * ey) / n2) * ig.tam;
      if (ferr === 'escalar') { sel.forEach((i, n) => { const o = g.orig[n], q = app.m.pecas[i], m = lim(1 + k / ig.tam, 0.02, 200); q.escala = o.escala.map((s, j) => (j === g.eixo ? s * m : s)); if (sel.length > 1) q.pos = o.pos.map((s, j) => (j === g.eixo ? ig.o[j] + (s - ig.o[j]) * m : s)); }); return; }
      v = e.map((x) => x * k);
    }
    const q = passo || g.passo;
    if (q) v = v.map((x) => Math.round(x / q) * q);
    if (g.pontos) { const pc = uma(), l = paraLocal(pc, v); for (const [i, o] of g.pontos) pc.vertices[i] = mais(o, l); } else sel.forEach((i, n) => { app.m.pecas[i].pos = mais(g.orig[n].pos, v); });
  }
  gestos(tela, {
    inicio(p) {
      calcular();
      const alca = pegar(p), base = { de: p, orig: sel.map((i) => copia(app.m.pecas[i])), antes: copia(app.m), passo: 0.05 };
      const pontos = () => { const q = virarMalha(uma()), l = ferr === 'faces' ? q.faces[face] : pts; return l.map((i) => [i, q.vertices[i]]); };
      if (alca) { gesto = { ...base, ...alca, ang: Math.atan2(p.y - alca.g.t[1], p.x - alca.g.t[0]) }; if (ferr === 'vertices' || ferr === 'faces') gesto.pontos = pontos(); return pintar(); }
      const s = uma();
      if (s && ferr === 'vertices') {
        const perto = noMundo(s).map((v, i) => { const t = naTela(v); return { i, d: t ? Math.hypot(t[0] - p.x, t[1] - p.y) : 1e9, w: t?.[2] }; }).filter((x) => x.d < (p.toque ? 20 : 9)).sort((a, b) => (Math.abs(a.d - b.d) < 3 ? a.w - b.w : a.d - b.d))[0];
        if (perto) { pts = p.shift ? (pts.includes(perto.i) ? pts.filter((x) => x !== perto.i) : [...pts, perto.i]) : [perto.i]; painelNovo(); pintar(); return; }
      }
      const m = mirar(p);
      if (s && ferr === 'faces' && m?.peca === sel[0]) { face = m.face; painelNovo(); pintar(); gesto = { orbita: p }; return; }
      if (m && !(ferr === 'vertices' && s && m.peca === sel[0])) {
        const tinha = sel.includes(m.peca);
        if (p.shift && ferr !== 'vertices' && ferr !== 'faces') sel = tinha ? sel.filter((x) => x !== m.peca) : [...sel, m.peca]; else if (!tinha) sel = [m.peca];
        if (!tinha) limpa();
        if (ferr === 'faces') face = m.face;
        if (ferr === 'mover' && sel.includes(m.peca)) { const r = raio(p), g = alvo(); if (g) gesto = { ...base, orig: sel.map((i) => copia(app.m.pecas[i])), eixo: 'chao', g, ponto: mais(r.origem, r.direcao, m.t), clique: true }; } else gesto = { orbita: p };
        painelNovo(); pintar();
        return;
      }
      gesto = { orbita: p, vazio: !p.shift };
    },
    move(p, apertado) {
      if (!apertado || !gesto) { if (!apertado && VP) tela.style.cursor = pegar(p) ? 'pointer' : 'default'; return; }
      if (gesto.orbita) {
        const a = gesto.orbita, dx = p.x - a.x, dy = p.y - a.y;
        if (gesto.vazio && Math.hypot(p.x - (gesto.x0 ??= a.x), p.y - (gesto.y0 ??= a.y)) > 4) gesto.vazio = false;
        cam.yaw -= dx * 0.008; cam.pitch = lim(cam.pitch + dy * 0.008, -1.55, 1.55); gesto.orbita = p;
        return pintar();
      }
      if (gesto.clique) { if (Math.hypot(p.x - gesto.de.x, p.y - gesto.de.y) < 5) return; gesto.clique = false; }
      mexer(p); versao++; gesto.andou = true; pintar();
    },
    fim(p, cancela) {
      const g = gesto;
      gesto = null;
      if (g?.andou) { if (cancela) { app.m = g.antes; versao++; pintar(); } else gravar(); } else if (g?.vazio && !cancela) { if (ferr === 'vertices' && pts.length) pts = []; else if (ferr === 'faces' && face >= 0) face = -1; else sel = []; painelNovo(); pintar(); } else { if (g?.pontos) app.m = g.antes; pintar(); }
    },
    vista(dx, dy, anda) {
      if (!anda) { cam.yaw -= dx * 0.008; cam.pitch = lim(cam.pitch + dy * 0.008, -1.55, 1.55); return pintar(); }
      const z = unit(mais(cam.alvo, olho(), -1)), x = unit(cross(z, [0, 1, 0])), y = cross(x, z), k = (cam.dist * Math.tan((cam.campo * Math.PI) / 360) * 2) / area()[1];
      cam.alvo = mais(mais(cam.alvo, x, -dx * k), y, dy * k); pintar();
    },
    zoom(f) { cam.dist = lim(cam.dist / f, 0.3, 400); pintar(); },
  });

  // ── Ações ──
  function usar(f) { ferr = f; if (f === 'vertices' || f === 'faces') { if (sel.length > 1) sel = [sel.at(-1)]; if (!sel.length && app.m.pecas.length === 1) sel = [0]; } else limpa(); barra(); painelNovo(); pintar(); }
  function barra() {
    const novo = ferramenta('<path d="M12 5v14M5 12h14"/>', 'Nova peça (A)', (e) => abrirNovas(e.currentTarget));
    ferrs.replaceChildren(novo, h('hr'), ...FERR.map(([f, t, d]) => { const b = ferramenta(d, t, () => usar(f)); b.classList.toggle('on', f === ferr); b.setAttribute('aria-pressed', String(f === ferr)); return b; }));
    dica.textContent = DICAS[ferr];
  }
  function abrirNovas(b) { const r = b.getBoundingClientRect(); menu(r.right + 4, r.top, FORMAS_3D.filter((f) => f !== 'malha').map((f) => ({ label: NOMES[f], run: () => criar(f) }))); }
  function criar(forma) {
    const ps = app.m.pecas, livre = (x) => !ps.some((q) => Math.hypot(q.pos[0] - x, q.pos[2]) < 0.6);
    let x = 0; while (!livre(x) && x < 9) x += 1.25;
    ps.push(normalizar({ tipo: '3d', pecas: [{ nome: `${NOMES[forma]} ${ps.length + 1}`, forma, cor, pos: [x, forma === 'plano' ? 0.01 : forma === 'toro' ? 0.14 : 0.5, 0] }] }).pecas[0]);
    sel = [ps.length - 1]; limpa(); if (ferr === 'vertices' || ferr === 'faces') { ferr = 'mover'; barra(); }
    gravar();
  }
  const apagar = () => { app.m.pecas = app.m.pecas.filter((_, i) => !sel.includes(i)); sel = []; limpa(); gravar(); };
  function duplicar(espelho) {
    const n = app.m.pecas.length, novas = sel.map((i) => {
      const p = copia(app.m.pecas[i]);
      // Espelhar em X: a malha é virada e o giro nos outros eixos troca de sinal.
      if (espelho) { p.pos[0] = -p.pos[0]; p.giro = [p.giro[0], -p.giro[1], -p.giro[2]]; if (p.forma === 'malha') { p.vertices = p.vertices.map(([x, y, z]) => [-x, y, z]); p.faces = p.faces.map((f) => f.toReversed()); } } else p.pos = mais(p.pos, [0.25, 0, 0.25]);
      return p;
    });
    app.m.pecas.push(...novas); sel = novas.map((_, i) => n + i); limpa(); gravar();
  }
  function extrudar() {
    const p = virarMalha(uma()), f = p.faces[face], v = p.vertices, a = mais(v[f[1]], v[f[0]], -1), n = unit(cross(a, mais(v[f[2]], v[f[0]], -1))), n0 = v.length;
    const tam = Math.max(0.1, Math.hypot(...a) * 0.4);
    f.forEach((i) => v.push(mais(v[i], n, tam)));
    const lados = f.map((i, k) => [i, f[(k + 1) % f.length], n0 + ((k + 1) % f.length), n0 + k]), tinta = p.cores?.[face];
    p.faces[face] = f.map((_, k) => n0 + k);
    if (tinta) lados.forEach((_, k) => { p.cores[p.faces.length + k] = tinta; });
    p.faces.push(...lados);
    p.suave = false;
    gravar();
  }
  function apagarFace() {
    const p = virarMalha(uma());
    if (p.faces.length < 2) return apagar();
    p.faces.splice(face, 1);
    if (p.cores) p.cores = Object.fromEntries(Object.entries(p.cores).filter(([k]) => Number(k) !== face).map(([k, v]) => [Number(k) > face ? k - 1 : k, v]));
    face = -1; gravar();
  }
  function dividirFace() {
    const p = virarMalha(uma()), f = p.faces[face], n = p.vertices.length, tinta = p.cores?.[face];
    p.vertices.push(media(f.map((i) => p.vertices[i])));
    const novas = f.map((i, k) => [i, f[(k + 1) % f.length], n]);
    p.faces[face] = novas[0];
    if (tinta) novas.slice(1).forEach((_, k) => { p.cores[p.faces.length + k] = tinta; });
    p.faces.push(...novas.slice(1)); pts = [n]; face = -1; ferr = 'vertices'; barra(); gravar();
  }
  const noChao = () => { for (const i of sel) { const p = app.m.pecas[i]; p.pos[1] -= Math.min(...noMundo(p).map((v) => v[1])); } gravar(); };
  app.tecla = (e, ctrl, k) => {
    if (ctrl && k === 'd' && sel.length) { duplicar(); return true; }
    if (ctrl && k === 'a') { sel = app.m.pecas.map((_, i) => i); if (ferr === 'vertices' || ferr === 'faces') ferr = 'mover'; limpa(); barra(); painelNovo(); pintar(); return true; }
    if ((k === 'delete' || k === 'backspace') && sel.length) { if (ferr === 'faces' && face >= 0) apagarFace(); else if (ferr !== 'vertices') apagar(); return true; }
    if (k === 'escape' && sel.length) { if (pts.length || face >= 0) limpa(); else sel = []; painelNovo(); pintar(); return true; }
    const d = { arrowleft: [-1, 0, 0], arrowright: [1, 0, 0], arrowup: [0, 0, -1], arrowdown: [0, 0, 1], pageup: [0, 1, 0], pagedown: [0, -1, 0] }[k];
    if (d && e.target === tela && sel.length) { for (const i of sel) app.m.pecas[i].pos = mais(app.m.pecas[i].pos, d, e.shiftKey ? 0.5 : 0.05); gravar(); return true; }
    if (ctrl || e.altKey) return false;
    if (k === 'a') { abrirNovas(ferrs.firstChild); return true; }
    const f = FERR.find(([, t]) => t.toLowerCase().endsWith(`(${k})`));
    if (f) { usar(f[0]); return true; }
    return false;
  };

  // ── Painel ──
  function painelNovo() {
    const m = app.m, p = uma(), l = sel.map((i) => m.pecas[i]).filter(Boolean), partes = [];
    const vivo = (f) => (v) => { f(v); versao++; pintar(); };
    if (l.length) {
      partes.push(h('h3', null, p ? NOMES[p.forma] : `${l.length} peças`));
      if (p) partes.push(h('label', { class: 'cn' }, h('span', null, 'Nome'), h('input', { class: 'in largo', value: p.nome, maxlength: '60', 'data-k': 'nome', onchange: (e) => { p.nome = e.target.value.trim() || NOMES[p.forma]; gravar(); } })));
      if (p && ferr === 'faces' && face >= 0) partes.push(campoCor('Cor da face', p.cores?.[face] ?? p.cor, vivo((v) => { (p.cores ??= {})[face] = v; cor = v; }), gravar), h('div', { class: 'acoes' }, btn('Puxar face', extrudar, '', { title: 'Extrudar: cria um volume a partir da face' }), btn('Dividir', dividirFace, '', { title: 'Põe um ponto novo no meio da face' }), btn('Apagar face', apagarFace, 'bad')), h('hr'));
      partes.push(campoCor('Cor', l[0].cor, vivo((v) => { for (const x of l) x.cor = v; cor = v; }), gravar),
        h('label', { class: 'cn' }, h('span', null, 'Brilho próprio'), h('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(l[0].brilho), 'data-k': 'brilho', oninput: (e) => vivo((v) => { for (const x of l) x.brilho = v; })(Number(e.target.value)), onchange: gravar })),
        h('label', { class: 'cn' }, h('span', null, 'Superfície lisa'), h('input', { type: 'checkbox', checked: l[0].suave, 'data-k': 'suave', onchange: (e) => { for (const x of l) x.suave = e.target.checked; gravar(); } })));
      if (p?.lados) partes.push(campoNumero('Lados', p.lados, (v) => { p.lados = Math.round(v); gravar(); }, { min: 3, max: 64 }));
      if (p) for (const [k, t, passo] of [['pos', 'Posição', 0.1], ['giro', 'Giro (graus)', 5], ['escala', 'Tamanho', 0.1]]) partes.push(h('h3', null, t), h('div', { class: 'trio' }, [0, 1, 2].map((i) => campoNumero('XYZ'[i], p[k][i], (v) => { p[k][i] = k === 'escala' && Math.abs(v) < 0.001 ? 0.001 : v; gravar(); }, { passo, k: `${k}${i}` }))));
      partes.push(h('div', { class: 'acoes' }, btn('Duplicar', () => duplicar()), btn('Espelhar cópia', () => duplicar(true), '', { title: 'Cria uma cópia do outro lado do eixo X' }), btn('Apoiar no chão', noChao), p?.cores && btn('Tirar pintura', () => { delete p.cores; gravar(); }), btn('Apagar', apagar, 'bad')));
    } else partes.push(h('p', { class: 'muted small' }, 'Clique em uma peça para editar, ou use "Nova peça".'), campoCor('Cor das novas peças', cor, (v) => { cor = v; }, () => {}));
    partes.push(h('hr'), h('h3', null, 'Peças'), h('div', { class: 'camadas' }, m.pecas.map((x, i) => h('button', { type: 'button', class: sel.includes(i) ? 'on' : '', onclick: (e) => { sel = e.shiftKey ? [...new Set([...sel, i])] : [i]; limpa(); painelNovo(); pintar(); } }, h('i', { style: { background: x.cor } }), h('span', { class: 'corta' }, x.nome)))),
      h('hr'), h('label', { class: 'cn' }, h('span', null, 'Nome do modelo'), h('input', { class: 'in', value: m.nome, maxlength: '60', 'data-k': 'mnome', onchange: (e) => { m.nome = e.target.value.trim() || 'Modelo'; gravar(); } })));
    trocarPainel(painel, partes);
  }

  let primeira = true;
  const ro = new ResizeObserver(() => { if (primeira && area()[0] > 1) { primeira = false; enquadrar(); } desenhar(); });
  ro.observe(tela);
  gl.addEventListener('webglcontextrestored', () => setTimeout(pintar));
  barra();
  app.pronto();
  return { update: app.update, dispose() { ro.disconnect(); cancelAnimationFrame(agendado); app.dispose(); render?.liberar(); } };
}
