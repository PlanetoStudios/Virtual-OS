/** Formato dos modelos 2D e 3D e a conversão deles em código. Usado pelos modeladores e pelo servidor. */
import { malha, triangular } from './motor.js';

export const FORMAS_2D = ['ret', 'elipse', 'poligono', 'linha', 'traco'];
export const FORMAS_3D = ['cubo', 'esfera', 'cilindro', 'cone', 'toro', 'piramide', 'rampa', 'plano', 'malha'];
export const DIGITOS = '0123456789abcdefghijklmnopqrstuvwxyz';
export const PALETA = ['#1a1c2c', '#5d275d', '#b13e53', '#ef7d57', '#ffcd75', '#a7f070', '#38b764', '#257179', '#29366f', '#3b5dc9', '#41a6f6', '#73eff7', '#f4f4f4', '#94b0c2', '#566c86', '#333c57'];
const LIM = { quadros: 60, formas: 400, pontos: 2000, lado: 2048, pixels: 128, pecas: 300, vertices: 20_000 };

const erro = (m) => { throw new Error(`Modelo inválido: ${m}`); };
const obj = (v, onde) => (v && typeof v === 'object' && !Array.isArray(v) ? v : erro(`${onde} precisa ser um objeto`));
const lista = (v, onde, max, min = 0) => (Array.isArray(v) && v.length >= min && v.length <= max ? v : erro(`${onde} precisa ser uma lista de ${min} a ${max} itens`));
const r = (v, casas = 3) => { const k = 10 ** casas, x = Math.round(v * k) / k; return x === 0 ? 0 : x; };
const num = (v, onde, pad, a = -100_000, b = 100_000) => { v ??= pad; return typeof v === 'number' && Number.isFinite(v) ? Math.max(a, Math.min(b, r(v))) : erro(`${onde} precisa ser um número`); };
const cor = (v, onde, pad = null) => { v ??= pad; return v === null || v === 'nenhuma' ? null : typeof v === 'string' && /^#([\da-f]{3}|[\da-f]{6})$/i.test(v) ? v.toLowerCase() : erro(`${onde} precisa ser uma cor como #e9a23b`); };
const texto = (v, pad) => (typeof v === 'string' && v.trim() ? v.replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ').trim().slice(0, 60) : pad);
const trio = (v, onde, pad) => { v = typeof v === 'number' ? [v, v, v] : v ?? pad; return lista(v, onde, 3, 3).map((n) => num(n, onde)); };

function forma(f, onde) {
  obj(f, onde);
  if (!FORMAS_2D.includes(f.f)) erro(`${onde}.f precisa ser ${FORMAS_2D.join(', ')}`);
  const o = { f: f.f, ...(texto(f.nome) && { nome: texto(f.nome) }), x: num(f.x, `${onde}.x`, 0), y: num(f.y, `${onde}.y`, 0) };
  if (f.f === 'ret' || f.f === 'elipse') { o.l = num(f.l, `${onde}.l`, 20, 0.1); o.a = num(f.a, `${onde}.a`, 20, 0.1); if (f.raio) o.raio = num(f.raio, `${onde}.raio`, 0, 0); } else o.pontos = lista(f.pontos, `${onde}.pontos`, LIM.pontos, 2).map((p) => lista(p, `${onde}.pontos`, 2, 2).map((n) => num(n, `${onde}.pontos`)));
  const linha = f.f === 'linha' || f.f === 'traco';
  o.cor = linha ? null : cor(f.cor, `${onde}.cor`, f.borda ? null : '#e9a23b');
  o.borda = cor(f.borda, `${onde}.borda`, linha ? (cor(f.cor, `${onde}.cor`) ?? '#1c2b2e') : null);
  o.espessura = num(f.espessura, `${onde}.espessura`, 2, 0.1, 500);
  if (f.giro) o.giro = num(f.giro, `${onde}.giro`, 0);
  if (f.opacidade != null && f.opacidade !== 1) o.opacidade = num(f.opacidade, `${onde}.opacidade`, 1, 0, 1);
  return o;
}
function peca(p, i) {
  const onde = `pecas[${i}]`;
  obj(p, onde);
  if (!FORMAS_3D.includes(p.forma)) erro(`${onde}.forma precisa ser ${FORMAS_3D.join(', ')}`);
  const o = { nome: texto(p.nome, `${p.forma} ${i + 1}`), forma: p.forma, pos: trio(p.pos, `${onde}.pos`, [0, 0, 0]), giro: trio(p.giro, `${onde}.giro`, [0, 0, 0]), escala: trio(p.escala, `${onde}.escala`, [1, 1, 1]).map((v) => (Math.abs(v) < 0.001 ? 0.001 : v)), cor: cor(p.cor, `${onde}.cor`, '#c9d3cf') ?? '#c9d3cf', brilho: num(p.brilho, `${onde}.brilho`, 0, 0, 1), suave: !!(p.suave ?? ['esfera', 'cilindro', 'cone', 'toro'].includes(p.forma)) };
  if (p.forma === 'malha') {
    o.vertices = lista(p.vertices, `${onde}.vertices`, LIM.vertices, 3).map((v) => trio(v, `${onde}.vertices`));
    o.faces = lista(p.faces, `${onde}.faces`, LIM.vertices, 1).map((f) => lista(f, `${onde}.faces`, 200, 3).map((k) => (Number.isInteger(k) && k >= 0 && k < o.vertices.length ? k : erro(`${onde}.faces cita um vértice que não existe`))));
  } else if (['esfera', 'cilindro', 'cone', 'toro'].includes(p.forma)) o.lados = Math.round(num(p.lados, `${onde}.lados`, 16, 3, 64));
  if (p.cores) { const c = Object.entries(obj(p.cores, `${onde}.cores`)).filter(([, v]) => v).map(([k, v]) => [Math.trunc(Number(k)) || 0, cor(v, `${onde}.cores`)]); if (c.length) o.cores = Object.fromEntries(c); }
  return o;
}
/** Confere um modelo vindo de fora e completa o que faltar. Lança erro com o campo errado. */
export function normalizar(m) {
  obj(m, 'o modelo');
  if (m.tipo === '3d') {
    const d = { tipo: '3d', nome: texto(m.nome, 'Modelo'), pecas: lista(m.pecas, 'pecas', LIM.pecas).map(peca) };
    if (d.pecas.reduce((n, p) => n + solido(p).vertices.length, 0) > LIM.vertices) erro(`mais de ${LIM.vertices} vértices`);
    return d;
  }
  if (m.tipo !== '2d') erro('tipo precisa ser "2d" ou "3d"');
  const px = m.modo === 'pixels', max = px ? LIM.pixels : LIM.lado;
  if (!px && m.modo != null && m.modo !== 'formas') erro('modo precisa ser "formas" ou "pixels"');
  const d = { tipo: '2d', modo: px ? 'pixels' : 'formas', nome: texto(m.nome, 'Modelo'), largura: Math.round(num(m.largura, 'largura', px ? 16 : 128, 1, max)), altura: Math.round(num(m.altura, 'altura', px ? 16 : 128, 1, max)), fps: num(m.fps, 'fps', 8, 0, 60) };
  const quadros = lista(m.quadros, 'quadros', LIM.quadros, 1);
  if (px) {
    d.paleta = lista(m.paleta ?? PALETA, 'paleta', 36, 1).map((c, i) => cor(c, `paleta[${i}]`) ?? erro(`paleta[${i}] precisa de uma cor`));
    d.quadros = quadros.map((q, i) => {
      const l = Array.isArray(q) ? q : obj(q, `quadros[${i}]`).linhas;
      return { linhas: Array.from({ length: d.altura }, (_, y) => {
        const s = lista(l, `quadros[${i}].linhas`, d.altura)[y] ?? '';
        if (typeof s !== 'string') erro(`quadros[${i}].linhas[${y}] precisa ser texto`);
        for (const ch of s) if (ch !== '.' && ch !== ' ' && !(DIGITOS.indexOf(ch) >= 0 && DIGITOS.indexOf(ch) < d.paleta.length)) erro(`"${ch}" em quadros[${i}].linhas[${y}] não está na paleta`);
        return s.replace(/ /g, '.').slice(0, d.largura).padEnd(d.largura, '.');
      }) };
    });
  } else d.quadros = quadros.map((q, i) => ({ formas: lista(Array.isArray(q) ? q : obj(q, `quadros[${i}]`).formas, `quadros[${i}].formas`, LIM.formas).map((f, k) => forma(f, `quadros[${i}].formas[${k}]`)) }));
  return d;
}

// ── 2D ──
/** Desenha uma forma com comandos comuns de canvas. O gerador de código grava estes mesmos comandos. */
export function pintarForma(c, f) {
  const move = f.x || f.y || f.giro, volta = move || f.opacidade != null;
  if (volta) c.save();
  if (f.x || f.y) c.translate(f.x, f.y);
  if (f.giro) c.rotate(r((f.giro * Math.PI) / 180, 5));
  if (f.opacidade != null) c.globalAlpha = f.opacidade;
  c.beginPath();
  if (f.f === 'ret') { if (f.raio) c.roundRect(r(-f.l / 2), r(-f.a / 2), f.l, f.a, Math.min(f.raio, r(f.l / 2), r(f.a / 2))); else c.rect(r(-f.l / 2), r(-f.a / 2), f.l, f.a); } else if (f.f === 'elipse') c.ellipse(0, 0, r(f.l / 2), r(f.a / 2), 0, 0, 6.2832);
  else if (f.f === 'traco' && f.pontos.length > 2) {
    const p = f.pontos;
    c.moveTo(...p[0]);
    for (let i = 1; i < p.length - 1; i++) c.quadraticCurveTo(...p[i], ...(i === p.length - 2 ? p[i + 1] : [r((p[i][0] + p[i + 1][0]) / 2), r((p[i][1] + p[i + 1][1]) / 2)]));
  } else { c.moveTo(...f.pontos[0]); for (const p of f.pontos.slice(1)) c.lineTo(...p); if (f.f === 'poligono') c.closePath(); }
  if (f.cor) { c.fillStyle = f.cor; c.fill(); }
  if (f.borda) { c.strokeStyle = f.borda; c.lineWidth = f.espessura; c.lineJoin = 'round'; if (f.pontos) c.lineCap = 'round'; c.stroke(); }
  if (volta) c.restore();
}
export function pintarPixels(c, m, q) {
  const porCor = new Map();
  q.linhas.forEach((l, y) => { for (let x = 0; x < l.length;) { const ch = l[x]; let n = 1; while (l[x + n] === ch) n++; if (ch !== '.') { if (!porCor.has(ch)) porCor.set(ch, []); porCor.get(ch).push([x, y, n, 1]); } x += n; } });
  for (const [ch, l] of [...porCor].sort()) {
    // Junta faixas iguais de linhas vizinhas em um retângulo só.
    const out = [];
    for (const a of l) { const b = out.find((o) => o[0] === a[0] && o[2] === a[2] && o[1] + o[3] === a[1]); if (b) b[3]++; else out.push([...a]); }
    c.fillStyle = m.paleta[DIGITOS.indexOf(ch)];
    for (const a of out) c.fillRect(...a);
  }
}
export function pintarQuadro(c, m, i = 0) { const q = m.quadros[i]; if (m.modo === 'pixels') pintarPixels(c, m, q); else q.formas.forEach((f) => pintarForma(c, f)); }

// ── 3D ──
/** Vértices e faces de uma peça, seja sólido pronto ou malha editada. */
export const solido = (p) => (p.forma === 'malha' ? { vertices: p.vertices, faces: p.faces } : malha(p.forma, p.lados));
/** Peças no formato que o motor desenha e que o código exportado carrega. */
export function compilar3d(m) {
  return { tipo: '3d', nome: m.nome, pecas: m.pecas.map((p) => {
    const s = solido(p), o = { nome: p.nome, pos: p.pos, giro: p.giro, escala: p.escala, cor: p.cor, suave: p.suave, brilho: p.brilho, v: s.vertices.flat().map((x) => r(x)), t: triangular(s.faces) };
    if (p.cores) o.cores = s.faces.flatMap((f, i) => Array(f.length - 2).fill(p.cores[i] ?? p.cor));
    return o;
  }) };
}

// ── Código ──
const RESERVADAS = new Set('break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof new null return super switch this throw true try typeof var void while with let static yield await async of jogo motor window document self planeto eval arguments undefined'.split(' '));
/** "Nave Azul" vira naveAzul. */
export function identificador(nome) {
  const s = nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, ' ').trim().split(' ').map((x, i) => (i ? x.charAt(0).toUpperCase() + x.slice(1) : x === x.toUpperCase() ? x.toLowerCase() : x.charAt(0).toLowerCase() + x.slice(1))).join('');
  return !s ? 'modelo' : /^\d/.test(s) || RESERVADAS.has(s) ? `modelo${s[0].toUpperCase()}${s.slice(1)}` : s;
}
const lit = (v) => (typeof v === 'string' ? `'${v.replace(/[\\']/g, '\\$&').replace(/</g, '\\x3c')}'` : Array.isArray(v) ? `[${v.map(lit).join(', ')}]` : String(v));
function gravar(f) {
  const l = [], c = new Proxy({}, { get: (_, k) => (...a) => { l.push(`c.${k}(${a.map(lit).join(', ')});`); }, set: (_, k, v) => { l.push(`c.${k} = ${lit(v)};`); return true; } });
  f(c);
  return l;
}
const linhas = (l, largura = 150) => { const o = ['']; for (const x of l) { if (o.at(-1).length + x.length + 1 > largura) o.push(''); o[o.length - 1] += (o.at(-1) ? ' ' : '') + x; } return o; };
const numeros = (l) => { const t = l.map((v) => String(v).replace(/^(-?)0\./, '$1.')); return `[${linhas(t.map((v, i) => v + (i < t.length - 1 ? ',' : ''))).join('\n      ')}]`; };

/**
 * Converte o modelo em JavaScript legível e independente.
 * formato "modulo": arquivo com export; "script": constante global, para colar em qualquer lugar.
 */
export function gerarCodigo(modelo, { formato = 'modulo', nome } = {}) {
  const m = normalizar(modelo), id = identificador(nome || m.nome), ex = formato === 'modulo' ? 'export ' : '', titulo = m.nome.replace(/\*\//g, '* /').replace(/</g, '‹');
  const fim = formato === 'modulo' ? `export default ${id};\n` : '';
  if (m.tipo === '2d') {
    const quadros = m.quadros.map((_, i) => `    (c) => {\n${linhas(gravar((c) => pintarQuadro(c, m, i)), 130).map((l) => `      ${l}`).join('\n')}\n    },`).join('\n');
    return { id, codigo: `/* ${titulo}: modelo 2D de ${m.largura}×${m.altura}, ${m.quadros.length} quadro(s).
 * No motor:  cena.adicionar({ x, y, visual: ${id} })
 * Em canvas: ${id}.desenhar(ctx, x, y, { quadro: 0, escala: 1, giro: 0, espelhar: false })   (x, y = centro)
 */
${ex}const ${id} = {
  nome: ${lit(m.nome)}, largura: ${m.largura}, altura: ${m.altura}, fps: ${m.fps},
  quadros: [
${quadros}
  ],
  desenhar(c, x = 0, y = 0, { quadro = 0, escala = 1, giro = 0, espelhar = false } = {}) {
    c.save();
    c.translate(x, y);
    c.rotate((giro * Math.PI) / 180);
    c.scale(espelhar ? -escala : escala, escala);
    c.translate(-this.largura / 2, -this.altura / 2);
    this.quadros[Math.floor(quadro) % this.quadros.length](c);
    c.restore();
  },
};
${fim}` };
  }
  const d = compilar3d(m);
  const pecas = d.pecas.map((p) => {
    const tons = p.cores && [...new Set(p.cores)];
    return `    {
      nome: ${lit(p.nome)}, pos: ${lit(p.pos)}, giro: ${lit(p.giro)}, escala: ${lit(p.escala)}, cor: ${lit(p.cor)}, suave: ${p.suave}, brilho: ${p.brilho},
      v: ${numeros(p.v)},
      t: ${numeros(p.t)},${tons ? `\n      cores: ${numeros(p.cores.map((c) => tons.indexOf(c)))}.map((i) => ${lit(tons)}[i]),` : ''}
    },`;
  }).join('\n');
  return { id, codigo: `/* ${titulo}: modelo 3D com ${d.pecas.length} peça(s) e ${d.pecas.reduce((n, p) => n + p.t.length / 3, 0)} triângulos.
 * No motor: cena.adicionar({ x, y, z, visual: ${id} })
 * Cada peça tem v (vértices x, y, z), t (triângulos), pos, giro em graus (ordem y, x, z), escala e cor.
 * Para outra biblioteca, geometria(${id}), do motor.js, devolve posicoes, normais e cores prontas.
 */
${ex}const ${id} = {
  tipo: '3d', nome: ${lit(m.nome)},
  pecas: [
${pecas}
  ],
};
${fim}` };
}

/** Página pronta que mostra o modelo exportado rodando no motor. */
export function gerarExemplo(m, id, arquivo) {
  const js = m.tipo === '2d' ? `const jogo = new Jogo({ largura: 320, altura: 240, pixelado: ${m.modo === 'pixels'} });
jogo.cena('exemplo', {
  criar(cena) {
    // Setas movem o modelo.
    cena.heroi = cena.adicionar({ x: 160, y: 120, visual: ${id}, escala: ${r(Math.min(160 / m.largura, 160 / m.altura, 8), 2)} });
  },
  atualizar(cena) {
    cena.heroi.vx = jogo.eixo('esquerda', 'direita') * 120;
    cena.heroi.vy = jogo.eixo('cima', 'baixo') * 120;
    if (cena.heroi.vx) cena.heroi.espelhar = cena.heroi.vx < 0;
  },
});` : `const jogo = new Jogo({ modo: '3d', largura: 640, altura: 400 });
jogo.cena('exemplo', {
  criar(cena) {
    const [l, a, p] = medidas(${id}), t = Math.max(l, a, p);
    cena.adicionar({ y: -0.05 * t, largura: t * 8, altura: t * 0.1, profundidade: t * 8, cor: '#7fa36b' });
    // Setas giram o modelo; sem tocar em nada, ele gira sozinho.
    cena.heroi = cena.adicionar({ chao: 0, visual: ${id} });
    Object.assign(cena.camera, { x: 0, y: t * 0.95, z: t * 1.7, alvo: [0, a / 2, 0] });
    cena.alcanceSombra = t * 3;
    cena.neblina = [t * 8, t * 20];
  },
  atualizar(cena, dt) {
    cena.heroi.giro[1] += (jogo.eixo('esquerda', 'direita') * 3 || 0.6) * 60 * dt;
  },
});`;
  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${m.nome.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])}</title>
</head>
<body>
  <script type="module">
import { Jogo${m.tipo === '3d' ? ', medidas' : ''} } from './motor.js';
import { ${id} } from './${arquivo}';

${js}
jogo.iniciar('exemplo');
  </script>
</body>
</html>
`;
}
/** Insere (ou troca, se já estiver lá) o código do modelo dentro de um .js ou .html existente. */
export function inserirCodigo(fonte, id, codigo, html) {
  const a = `/* <modelo ${id}> */`, b = `/* </modelo ${id}> */`, bloco = `${a}\n${codigo.trimEnd()}\n${b}`, i = fonte.indexOf(a), j = fonte.indexOf(b);
  if (i >= 0 && j > i) return fonte.slice(0, i) + bloco + fonte.slice(j + b.length);
  if (!html) return `${bloco}\n\n${fonte}`;
  const tag = `<script>\n${bloco}\n</script>\n`, k = [/<script\b/i, /<\/body>/i, /<\/html>/i].map((x) => fonte.search(x)).find((x) => x >= 0) ?? fonte.length;
  return fonte.slice(0, k) + tag + fonte.slice(k);
}

export const NOVO = {
  formas: (nome = 'Modelo') => ({ tipo: '2d', modo: 'formas', nome, largura: 128, altura: 128, fps: 8, quadros: [{ formas: [] }] }),
  pixels: (nome = 'Modelo', n = 16) => ({ tipo: '2d', modo: 'pixels', nome, largura: n, altura: n, fps: 8, paleta: [...PALETA], quadros: [{ linhas: Array(n).fill('.'.repeat(n)) }] }),
  '3d': (nome = 'Modelo') => normalizar({ tipo: '3d', nome, pecas: [{ nome: 'Cubo', forma: 'cubo', pos: [0, 0.5, 0], cor: '#e9a23b' }] }),
};
