// Órbita: jogo original do Planeto Virtual OS.
// A nave gira em torno de um planeta; ao soltar, segue reto pela tangente até ser capturada por outro.
const tela = document.getElementById('tela');
const c = tela.getContext('2d');
const ALTURA = 640; // altura lógica; a largura acompanha a janela
const CORES = ['#e9a23b', '#d8694a', '#7fb39a', '#c9b27c', '#6ba4b8', '#b87a94'];

const salvo = planeto.load() ?? {};
let recorde = salvo.recorde ?? 0, cristais = salvo.cristais ?? 0;
let estado = 'inicio', planetas, nave, camera = 0, pontos = 0, coletados = 0, faiscas = [], rastro = [], tremor = 0, novoRecorde = false;

const sorteio = (a, b) => a + Math.random() * (b - a);
const larguraLogica = () => Math.min(560, (innerWidth / innerHeight) * ALTURA);

function novoPlaneta(anterior) {
  const nivel = Math.min(planetas.length / 25, 1);
  const raio = sorteio(24, 40) - nivel * 6;
  const orbita = raio + sorteio(34, 48) - nivel * 10;
  const meia = larguraLogica() / 2 - orbita - 8;
  const y = anterior.y - sorteio(190, 235 + nivel * 45);
  let x = anterior.x + sorteio(-150, 150);
  x = Math.max(-meia, Math.min(meia, x));
  const p = { x, y, raio, orbita, cor: CORES[planetas.length % CORES.length], anel: Math.random() < 0.35, visitado: false };
  if (Math.random() < 0.7) p.cristal = { x: (x + anterior.x) / 2, y: (y + anterior.y) / 2, pego: false };
  return p;
}
function comecar() {
  planetas = [{ x: 0, y: 0, raio: 38, orbita: 84, cor: CORES[0], anel: true, visitado: true }];
  while (planetas.length < 7) planetas.push(novoPlaneta(planetas.at(-1)));
  nave = { planeta: planetas[0], ang: Math.PI * 0.8, dir: 1, dist: 84, x: 0, y: 0, vx: 0, vy: 0 };
  camera = -150; pontos = 0; coletados = 0; faiscas = []; rastro = []; tremor = 0; novoRecorde = false;
  estado = 'jogando';
}
function acao() {
  if (estado !== 'jogando') { if (estado === 'inicio' || performance.now() - fimEm > 450) comecar(); return; }
  const n = nave;
  if (!n.planeta) return;
  const v = 400 + Math.min(pontos * 5, 120);
  n.vx = -Math.sin(n.ang) * n.dir * v;
  n.vy = Math.cos(n.ang) * n.dir * v;
  n.origem = n.planeta;
  n.planeta = null;
}
let fimEm = 0;
function perder() {
  estado = 'fim'; fimEm = performance.now(); tremor = 14;
  explodir(nave.x, nave.y, '#e9efe9', 34);
  if (pontos > recorde) { recorde = pontos; novoRecorde = true; }
  cristais += coletados;
  planeto.save({ recorde, cristais });
}
function explodir(x, y, cor, n) {
  for (let i = 0; i < n; i++) { const a = Math.random() * 7, v = sorteio(30, 190); faiscas.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vida: 1, cor }); }
}
function atualizar(dt) {
  for (const f of faiscas) { f.x += f.vx * dt; f.y += f.vy * dt; f.vida -= dt * 1.7; }
  faiscas = faiscas.filter((f) => f.vida > 0);
  tremor = Math.max(0, tremor - dt * 40);
  if (estado !== 'jogando') return;
  const n = nave;
  if (n.planeta) {
    const p = n.planeta;
    n.ang += n.dir * dt * (2.300 + Math.min(pontos * 0.045, 1.300));
    n.dist -= dt * (3.200 + Math.min(pontos * 0.3, 7)); // a órbita decai
    n.x = p.x + Math.cos(n.ang) * n.dist;
    n.y = p.y + Math.sin(n.ang) * n.dist;
    if (n.dist < p.raio + 5) return perder();
  } else {
    n.x += n.vx * dt; n.y += n.vy * dt;
    for (const p of planetas) {
      if (p === n.origem) continue;
      const dx = n.x - p.x, dy = n.y - p.y, d = Math.hypot(dx, dy);
      if (d > p.orbita) continue;
      n.planeta = p; n.ang = Math.atan2(dy, dx); n.dist = Math.max(d, p.raio + 24);
      n.dir = dx * n.vy - dy * n.vx >= 0 ? 1 : -1;
      if (!p.visitado) {
        const pulados = planetas.filter((q) => !q.visitado && q.y > p.y);
        pulados.forEach((q) => { q.visitado = true; });
        p.visitado = true;
        pontos += 1 + pulados.length * 2;
        explodir(n.x, n.y, p.cor, 12);
        while (planetas.at(-1).y > p.y - 1300) planetas.push(novoPlaneta(planetas.at(-1)));
      }
      break;
    }
    if (Math.abs(n.x) > larguraLogica() / 2 + 40 || n.y < camera - ALTURA / 2 - 90 || n.y > camera + ALTURA / 2 + 30) return perder();
  }
  for (const p of planetas) {
    if (p.cristal && !p.cristal.pego && Math.hypot(n.x - p.cristal.x, n.y - p.cristal.y) < 24) { p.cristal.pego = true; coletados++; explodir(p.cristal.x, p.cristal.y, '#f7e6b5', 9); }
  }
  rastro.push({ x: n.x, y: n.y });
  if (rastro.length > 26) rastro.shift();
  const alvo = (n.planeta?.y ?? n.y) - 150;
  if (alvo < camera) camera += (alvo - camera) * Math.min(1, dt * 4);
  planetas = planetas.filter((p) => p.y < camera + ALTURA || p === n.planeta || p === n.origem);
}
function estrelas(w) {
  for (let i = 0; i < 70; i++) {
    const prof = 0.15 + (i % 5) * 0.09;
    const x = ((i * 137.5) % w) - w / 2, y = ((((i * 251.3 - camera * prof) % ALTURA) + ALTURA) % ALTURA) - ALTURA / 2;
    c.globalAlpha = 0.25 + (i % 4) * 0.17;
    c.fillRect(x, y, 1 + (i % 3) * 0.6, 1 + (i % 3) * 0.6);
  }
  c.globalAlpha = 1;
}
function desenhar(agora) {
  const dpr = devicePixelRatio || 1;
  const W = Math.round(innerWidth * dpr), H = Math.round(innerHeight * dpr);
  if (tela.width !== W || tela.height !== H) { tela.width = W; tela.height = H; }
  const e = H / ALTURA, w = W / e;
  c.setTransform(e, 0, 0, e, W / 2, H / 2);
  c.fillStyle = '#101c1e'; c.fillRect(-w / 2, -ALTURA / 2, w, ALTURA);
  c.fillStyle = '#e9efe9'; estrelas(w);
  if (planetas) {
    c.save();
    c.translate(sorteio(-tremor, tremor) / 2, -camera + sorteio(-tremor, tremor) / 2);
    for (const p of planetas) {
      if (p.y < camera - ALTURA || p.y > camera + ALTURA) continue;
      c.setLineDash([3, 8]); c.strokeStyle = p.visitado ? '#30474a' : '#6b8583'; c.lineWidth = 1.5;
      c.beginPath(); c.arc(p.x, p.y, p.orbita, 0, 7); c.stroke(); c.setLineDash([]);
      c.fillStyle = p.cor; c.beginPath(); c.arc(p.x, p.y, p.raio, 0, 7); c.fill();
      c.save(); c.beginPath(); c.arc(p.x, p.y, p.raio, 0, 7); c.clip();
      c.fillStyle = 'rgba(10,20,22,.34)'; c.beginPath(); c.arc(p.x + p.raio * 0.5, p.y + p.raio * 0.4, p.raio * 1.150, 0, 7); c.arc(p.x - p.raio * 0.2, p.y - p.raio * 0.2, p.raio * 1.050, 0, 7, true); c.fill('evenodd'); c.restore();
      if (p.anel) { c.strokeStyle = '#f0e3c4'; c.lineWidth = 3; c.beginPath(); c.ellipse(p.x, p.y, p.raio * 1.450, p.raio * 0.38, -0.35, -0.25, Math.PI + 0.25); c.stroke(); }
      const k = p.cristal;
      if (k && !k.pego) { c.save(); c.translate(k.x, k.y + Math.sin(agora / 300 + k.x) * 3); c.rotate(Math.PI / 4); c.fillStyle = '#f7e6b5'; c.fillRect(-5, -5, 10, 10); c.restore(); }
    }
    rastro.forEach((r, i) => { c.globalAlpha = (i / rastro.length) * 0.6; c.fillStyle = '#e9efe9'; c.beginPath(); c.arc(r.x, r.y, (3.500 * i) / rastro.length, 0, 7); c.fill(); });
    c.globalAlpha = 1;
    if (estado === 'jogando') {
      const n = nave, a = n.planeta ? n.ang + (n.dir * Math.PI) / 2 : Math.atan2(n.vy, n.vx);
      c.save(); c.translate(n.x, n.y); c.rotate(a);
      c.fillStyle = '#fff'; c.beginPath(); c.moveTo(11, 0); c.lineTo(-7, 6.500); c.lineTo(-3.500, 0); c.lineTo(-7, -6.500); c.fill(); c.restore();
    }
    for (const f of faiscas) { c.globalAlpha = f.vida; c.fillStyle = f.cor; c.fillRect(f.x - 2, f.y - 2, 4, 4); }
    c.globalAlpha = 1;
    c.restore();
  }
  texto(w, agora);
}
function texto(w, agora) {
  const t = (s, x, y, tam, cor = '#e9efe9', al = 'center') => { c.font = `600 ${tam}px system-ui, sans-serif`; c.textAlign = al; c.fillStyle = cor; c.fillText(s, x, y); };
  if (estado === 'jogando') {
    t(pontos, 0, -ALTURA / 2 + 66, 50);
    t(`◆ ${coletados}`, w / 2 - 16, -ALTURA / 2 + 32, 17, '#f7e6b5', 'right');
    if (!pontos && nave.planeta) t('Espaço ou toque para lançar', 0, ALTURA / 2 - 44, 17, '#9db0ad');
    return;
  }
  c.fillStyle = 'rgba(16,28,30,.72)'; c.fillRect(-w / 2, -ALTURA / 2, w, ALTURA);
  if (estado === 'inicio') {
    t('Órbita', 0, -96, 58, '#e9a23b');
    t('Solte a nave na hora certa', 0, -44, 18); t('e alcance o próximo planeta.', 0, -18, 18);
  } else {
    t(pontos, 0, -70, 78, '#e9a23b');
    t(novoRecorde ? 'Novo recorde!' : `Recorde: ${recorde}`, 0, -28, 21);
  }
  if (estado === 'inicio' && recorde) t(`Recorde: ${recorde}`, 0, 26, 18, '#9db0ad');
  t(`◆ ${cristais} cristais`, 0, 54, 17, '#f7e6b5');
  c.globalAlpha = 0.65 + Math.sin(agora / 350) * 0.35; t('Espaço ou toque para jogar', 0, 124, 19); c.globalAlpha = 1;
}
let antes = performance.now();
function quadro(agora) {
  atualizar(Math.min((agora - antes) / 1000, 0.033));
  antes = agora;
  desenhar(agora);
  requestAnimationFrame(quadro);
}
addEventListener('pointerdown', (e) => { e.preventDefault(); tela.focus(); acao(); });
addEventListener('keydown', (e) => { if ((e.code === 'Space' || e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); acao(); } });
requestAnimationFrame(quadro);
