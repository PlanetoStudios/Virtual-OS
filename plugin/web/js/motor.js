/*
 * Motor do Planeto 1.0: jogos 2D e 3D em um arquivo só, sem dependências.
 *
 *   import { Jogo } from './motor.js';
 *   const jogo = new Jogo({ largura: 480, altura: 270 });
 *   jogo.cena('fase', { criar(cena) {}, atualizar(cena, dt) {}, interface(cena, c) {} });
 *   jogo.iniciar('fase');
 *
 * Em 2D, y cresce para baixo; em 3D (modo: '3d'), para cima. A posição de um objeto é o centro dele.
 */

// ── Matemática ──
const RAD = Math.PI / 180;
export const limitar = (v, a, b) => Math.max(a, Math.min(b, v));
export const misturar = (a, b, t) => a + (b - a) * t;
export const sortear = (a, b) => a + Math.random() * (b - a);
export const escolher = (l) => l[Math.floor(Math.random() * l.length)];
export const distancia = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));
export const CURVAS = {
  linear: (t) => t, entrada: (t) => t * t, saida: (t) => 1 - (1 - t) ** 2, suave: (t) => t * t * (3 - 2 * t),
  elastica: (t) => (t === 0 || t === 1 ? t : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * 2.0944) + 1),
  quique: (t) => { const n = 7.5625, d = 2.75; if (t < 1 / d) return n * t * t; if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75; if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375; return n * (t -= 2.625 / d) * t + 0.984375; },
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const n = Math.hypot(...a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };

/** Matrizes 4×4 em ordem de coluna, como o WebGL espera. */
export const mat = {
  vezes(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  },
  /** Posição, giro em graus (y, depois x, depois z) e escala. */
  objeto([x, y, z], [gx, gy, gz] = [0, 0, 0], [sx, sy, sz] = [1, 1, 1]) {
    const a = Math.cos(gx * RAD), b = Math.sin(gx * RAD), c = Math.cos(gy * RAD), d = Math.sin(gy * RAD), e = Math.cos(gz * RAD), f = Math.sin(gz * RAD);
    return new Float32Array([
      (c * e + d * b * f) * sx, a * f * sx, (c * b * f - d * e) * sx, 0,
      (d * b * e - c * f) * sy, a * e * sy, (d * f + c * b * e) * sy, 0,
      d * a * sz, -b * sz, c * a * sz, 0, x, y, z, 1]);
  },
  perspectiva(campo, aspecto, perto, longe) {
    const f = 1 / Math.tan((campo * RAD) / 2), n = 1 / (perto - longe);
    return new Float32Array([f / aspecto, 0, 0, 0, 0, f, 0, 0, 0, 0, (longe + perto) * n, -1, 0, 0, 2 * longe * perto * n, 0]);
  },
  ortogonal(r, perto, longe) { return new Float32Array([1 / r, 0, 0, 0, 0, 1 / r, 0, 0, 0, 0, -2 / (longe - perto), 0, 0, 0, -(longe + perto) / (longe - perto), 1]); },
  olhar(olho, alvo) {
    const z = unit(sub(olho, alvo)), x = unit(cross(Math.abs(z[1]) > 0.999 ? [0, 0, -1] : [0, 1, 0], z)), y = cross(z, x);
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, olho), -dot(y, olho), -dot(z, olho), 1]);
  },
  ponto: (m, [x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14], m[3] * x + m[7] * y + m[11] * z + m[15]],
};
export function corRgb(s) {
  const m = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(s ?? '');
  if (!m) return [1, 1, 1];
  const x = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16) / 255);
}

// ── Malhas ──
/** Sólidos de tamanho 1 centrados na origem. Faces em ordem anti-horária vistas de fora. */
export function malha(forma, lados = 16) {
  lados = limitar(Math.round(lados), 3, 64);
  const anel = (y, r) => Array.from({ length: lados }, (_, i) => { const a = (i / lados) * 2 * Math.PI; return [Math.sin(a) * r, y, Math.cos(a) * r]; });
  const prox = (i) => (i + 1) % lados;
  const base = Array.from({ length: lados }, (_, i) => lados - 1 - i);
  switch (forma) {
    case 'cubo': return { vertices: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5]], faces: [[0, 1, 2, 3], [5, 4, 7, 6], [1, 5, 6, 2], [4, 0, 3, 7], [3, 2, 6, 7], [4, 5, 1, 0]] };
    case 'plano': return { vertices: [[-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 0, -0.5], [-0.5, 0, -0.5]], faces: [[0, 1, 2, 3], [3, 2, 1, 0]] };
    case 'rampa': return { vertices: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]], faces: [[0, 1, 5, 4], [3, 2, 4, 5], [2, 3, 1, 0], [1, 3, 5], [2, 0, 4]] };
    case 'piramide': return { vertices: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [0, 0.5, 0]], faces: [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4], [3, 2, 1, 0]] };
    case 'cilindro': return { vertices: [...anel(-0.5, 0.5), ...anel(0.5, 0.5)], faces: [...base.map((_, i) => [i, prox(i), lados + prox(i), lados + i]), base.map((i) => i), base.map((_, i) => lados + i)] };
    case 'cone': return { vertices: [...anel(-0.5, 0.5), [0, 0.5, 0]], faces: [...base.map((_, i) => [i, prox(i), lados]), base] };
    case 'esfera': {
      const n = Math.max(2, Math.round(lados / 2)), v = [[0, -0.5, 0]], f = [];
      for (let k = 1; k < n; k++) { const a = (k / n) * Math.PI; v.push(...anel(-Math.cos(a) / 2, Math.sin(a) / 2)); }
      const topo = v.push([0, 0.5, 0]) - 1, at = (k, i) => 1 + (k - 1) * lados + i;
      for (let i = 0; i < lados; i++) {
        f.push([0, at(1, prox(i)), at(1, i)]);
        for (let k = 1; k < n - 1; k++) f.push([at(k, i), at(k, prox(i)), at(k + 1, prox(i)), at(k + 1, i)]);
        f.push([at(n - 1, i), at(n - 1, prox(i)), topo]);
      }
      return { vertices: v, faces: f };
    }
    case 'toro': {
      const n = Math.max(3, Math.round(lados / 2)), v = [], f = [];
      for (let i = 0; i < lados; i++) for (let k = 0; k < n; k++) { const a = (i / lados) * 2 * Math.PI, b = (k / n) * 2 * Math.PI, r = 0.36 + 0.14 * Math.cos(b); v.push([Math.sin(a) * r, 0.14 * Math.sin(b), Math.cos(a) * r]); }
      for (let i = 0; i < lados; i++) for (let k = 0; k < n; k++) { const j = prox(i), m = (k + 1) % n; f.push([i * n + k, j * n + k, j * n + m, i * n + m]); }
      return { vertices: v, faces: f };
    }
    default: throw new Error(`Forma 3D desconhecida: ${forma}`);
  }
}
/** Une as peças de um modelo em triângulos: posicoes, normais, cores (rgb de 0 a 1) e brilhos. */
export function geometria(modelo) {
  const P = [], N = [], C = [], B = [];
  for (const p of modelo.pecas) {
    const m = mat.objeto(p.pos ?? [0, 0, 0], p.giro, p.escala), v = [];
    for (let i = 0; i < p.v.length; i += 3) v.push(mat.ponto(m, [p.v[i], p.v[i + 1], p.v[i + 2]]).slice(0, 3));
    const inverte = (p.escala ?? [1, 1, 1]).reduce((a, b) => a * b, 1) < 0, tris = [], de = v.map(() => []);
    for (let i = 0; i < p.t.length; i += 3) {
      const t = inverte ? [p.t[i], p.t[i + 2], p.t[i + 1]] : [p.t[i], p.t[i + 1], p.t[i + 2]];
      const area = cross(sub(v[t[1]], v[t[0]]), sub(v[t[2]], v[t[0]])), tri = { t, area, n: unit(area), cor: p.cores?.[i / 3] ?? p.cor };
      tris.push(tri);
      for (const k of t) de[k].push(tri);
    }
    for (const { t, n, cor } of tris) {
      const rgb = corRgb(cor);
      for (const k of t) {
        // Suaviza só entre faces próximas do mesmo ângulo: a tampa do cilindro continua plana.
        const nn = p.suave ? unit(de[k].reduce((s, o) => (dot(o.n, n) > 0.6 ? [s[0] + o.area[0], s[1] + o.area[1], s[2] + o.area[2]] : s), [0, 0, 0])) : n;
        P.push(...v[k]); N.push(...nn); C.push(...rgb); B.push(p.brilho ?? 0);
      }
    }
  }
  return { posicoes: new Float32Array(P), normais: new Float32Array(N), cores: new Float32Array(C), brilhos: new Float32Array(B) };
}
/** Modelo 3D de uma peça só: forma3d('esfera', '#e9a23b', [1, 1, 1]). */
export function forma3d(forma, cor = '#cccccc', tamanho = [1, 1, 1], { lados = 20, suave = ['esfera', 'cilindro', 'cone', 'toro'].includes(forma), brilho = 0 } = {}) {
  const m = malha(forma, lados);
  return { tipo: '3d', nome: forma, pecas: [{ pos: [0, 0, 0], giro: [0, 0, 0], escala: tamanho, cor, suave, brilho, v: m.vertices.flat(), t: triangular(m.faces) }] };
}
export const triangular = (faces) => faces.flatMap((f) => f.slice(2).flatMap((_, i) => [f[0], f[i + 1], f[i + 2]]));

// ── Renderizador 3D ──
const VERT = `#version 300 es
in vec3 p; in vec3 n; in vec3 c; in float b;
uniform mat4 camera, objeto, luz; uniform vec3 escala;
out vec3 vn, vc, vp; out vec4 vl; out float vb;
void main() { vec4 w = objeto * vec4(p, 1.); vp = w.xyz; vn = mat3(objeto) * (n / (escala * escala)); vc = c; vb = b; vl = luz * w; gl_Position = camera * w; }`;
const FRAG = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 vn, vc, vp; in vec4 vl; in float vb;
uniform vec3 sol, corSol, ceu, solo, olho, neblina, tinta; uniform vec2 distNeblina; uniform float alfa, comSombra; uniform sampler2DShadow mapa;
out vec4 cor;
float sombra(float lado) {
  vec3 q = vl.xyz * .5 + .5;
  if (comSombra < .5 || q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1. || q.z > 1.) return 1.;
  float s = 0., vies = mix(.004, .0012, lado);
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) s += texture(mapa, vec3(q.xy + vec2(x, y) / 2048., q.z - vies));
  return s / 9.;
}
void main() {
  vec3 n = normalize(vn), base = pow(vc * tinta, vec3(2.2));
  float d = max(dot(n, sol), 0.);
  vec3 h = normalize(sol + normalize(olho - vp));
  vec3 l = mix(solo, ceu, n.y * .5 + .5) + corSol * d * sombra(d);
  vec3 r = mix(base * l + corSol * pow(max(dot(n, h), 0.), 40.) * .12 * step(.001, d), base * 1.6, vb);
  r = pow(r, vec3(1. / 2.2));
  cor = vec4(mix(r, neblina, smoothstep(distNeblina.x, distNeblina.y, distance(olho, vp))), alfa);
}`;
const VS = `#version 300 es
in vec3 p; uniform mat4 luz, objeto; void main() { gl_Position = luz * objeto * vec4(p, 1.); }`;
const FS = `#version 300 es
precision mediump float; void main() {}`;

export class Render3D {
  constructor(tela, { sombras = true, antisserrilhado = true, guardarImagem = false } = {}) {
    const gl = (this.gl = tela.getContext('webgl2', { antialias: antisserrilhado, alpha: false, preserveDrawingBuffer: guardarImagem }));
    if (!gl) throw new Error('Este navegador não tem WebGL2, necessário para jogos 3D');
    this.tela = tela;
    this.sombras = sombras;
    this.buffers = new WeakMap();
    this.luz = { direcao: [0.5, 1, 0.35], cor: '#fff1dc', forca: 1.15, ceu: '#8fa9c4', solo: '#57493c', ambiente: 0.75 };
    this.#preparar();
    tela.addEventListener('webglcontextlost', (e) => e.preventDefault());
    tela.addEventListener('webglcontextrestored', () => { this.buffers = new WeakMap(); this.#preparar(); });
  }
  #programa(v, f) {
    const { gl } = this, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) {
      const o = gl.createShader(t);
      gl.shaderSource(o, s); gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(o));
      gl.attachShader(p, o);
    }
    ['p', 'n', 'c', 'b'].forEach((a, i) => gl.bindAttribLocation(p, i, a));
    gl.linkProgram(p);
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const { name } = gl.getActiveUniform(p, i); u[name] = gl.getUniformLocation(p, name); }
    return { p, u };
  }
  #preparar() {
    const { gl } = this;
    this.cores = this.#programa(VERT, FRAG);
    this.fundo = this.#programa(VS, FS);
    this.mapa = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.mapa);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, 2048, 2048);
    for (const [k, v] of [['MIN_FILTER', 'LINEAR'], ['MAG_FILTER', 'LINEAR'], ['WRAP_S', 'CLAMP_TO_EDGE'], ['WRAP_T', 'CLAMP_TO_EDGE'], ['COMPARE_MODE', 'COMPARE_REF_TO_TEXTURE']]) gl.texParameteri(gl.TEXTURE_2D, gl[`TEXTURE_${k}`], gl[v]);
    this.alvo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.alvo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.mapa, 0);
    gl.drawBuffers([gl.NONE]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }
  #buffer(modelo) {
    let b = this.buffers.get(modelo);
    if (b) return b;
    const { gl } = this, g = geometria(modelo), vao = gl.createVertexArray(), vbo = [];
    gl.bindVertexArray(vao);
    [[g.posicoes, 3], [g.normais, 3], [g.cores, 3], [g.brilhos, 1]].forEach(([d, n], i) => {
      vbo.push(gl.createBuffer());
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo[i]);
      gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, 0, 0);
    });
    this.buffers.set(modelo, (b = { vao, vbo, n: g.posicoes.length / 3 }));
    return b;
  }
  /** Libera a memória de um modelo que não será mais usado. */
  soltar(modelo) {
    const b = this.buffers.get(modelo);
    if (!b) return;
    b.vbo.forEach((x) => this.gl.deleteBuffer(x));
    this.gl.deleteVertexArray(b.vao);
    this.buffers.delete(modelo);
  }
  /** itens: [{ modelo, matriz, escala, tinta, alfa, sombra }]. camera: { olho, alvo, campo, perto, longe }. */
  desenhar(itens, camera, { fundo = '#8fc3dd', neblina = [60, 160], centroSombra = camera.alvo, alcanceSombra = 24 } = {}) {
    const { gl, luz } = this, w = this.tela.width, h = this.tela.height;
    if (gl.isContextLost() || !w || !h) return;
    const sol = unit(luz.direcao), VP = this.matriz(camera);
    let L = mat.vezes(mat.ortogonal(alcanceSombra, 1, 160), mat.olhar(centroSombra.map((v, i) => v + sol[i] * 80), centroSombra));
    // Prende o centro à grade do mapa: a borda da sombra não treme quando a câmera anda.
    const o = mat.ponto(L, [0, 0, 0]), passo = 2 / 2048;
    L = Float32Array.from(L); L[12] += Math.round(o[0] / passo) * passo - o[0]; L[13] += Math.round(o[1] / passo) * passo - o[1];
    if (this.sombras) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.alvo);
      gl.viewport(0, 0, 2048, 2048);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(this.fundo.p);
      gl.uniformMatrix4fv(this.fundo.u.luz, false, L);
      for (const i of itens) if (i.sombra !== false && (i.alfa ?? 1) > 0.5) this.#emitir(i, this.fundo.u);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    const { p, u } = this.cores, f = corRgb(fundo), forte = (c, k) => corRgb(c).map((v) => v ** 2.2 * k);
    gl.viewport(0, 0, w, h);
    gl.clearColor(...f, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(p);
    gl.bindTexture(gl.TEXTURE_2D, this.mapa);
    gl.uniform1i(u.mapa, 0);
    gl.uniform1f(u.comSombra, this.sombras ? 1 : 0);
    gl.uniformMatrix4fv(u.camera, false, VP);
    gl.uniformMatrix4fv(u.luz, false, L);
    gl.uniform3fv(u.sol, sol);
    gl.uniform3fv(u.corSol, forte(luz.cor, luz.forca));
    gl.uniform3fv(u.ceu, forte(luz.ceu, luz.ambiente * 2));
    gl.uniform3fv(u.solo, forte(luz.solo, luz.ambiente * 2));
    gl.uniform3fv(u.olho, camera.olho);
    gl.uniform3fv(u.neblina, f);
    gl.uniform2fv(u.distNeblina, neblina ?? [1e8, 1e9]);
    const claro = (i) => (i.alfa ?? 1) < 1, longe = (i) => Math.hypot(i.matriz[12] - camera.olho[0], i.matriz[13] - camera.olho[1], i.matriz[14] - camera.olho[2]);
    const pinta = (i) => { gl.uniform3fv(u.escala, i.escala ?? [1, 1, 1]); gl.uniform3fv(u.tinta, corRgb(i.tinta ?? '#ffffff')); gl.uniform1f(u.alfa, i.alfa ?? 1); this.#emitir(i, u); };
    itens.filter((i) => !claro(i)).forEach(pinta);
    const transparentes = itens.filter(claro).sort((a, b) => longe(b) - longe(a));
    if (transparentes.length) { gl.enable(gl.BLEND); gl.depthMask(false); transparentes.forEach(pinta); gl.depthMask(true); gl.disable(gl.BLEND); }
    gl.bindVertexArray(null);
  }
  #emitir(i, u) {
    const { gl } = this, b = this.#buffer(i.modelo);
    if (!b.n) return;
    gl.uniformMatrix4fv(u.objeto, false, i.matriz);
    gl.frontFace(i.escala && i.escala[0] * i.escala[1] * i.escala[2] < 0 ? gl.CW : gl.CCW);
    gl.bindVertexArray(b.vao);
    gl.drawArrays(gl.TRIANGLES, 0, b.n);
  }
  matriz(c) { return mat.vezes(mat.perspectiva(c.campo ?? 55, this.tela.width / this.tela.height || 1, c.perto ?? 0.1, c.longe ?? 400), mat.olhar(c.olho, c.alvo)); }
  /** Raio que sai do olho e passa por um ponto da tela (0 a 1). */
  static raio(c, aspecto, u, v) {
    const z = unit(sub(c.alvo, c.olho)), x = unit(cross(z, Math.abs(z[1]) > 0.999 ? [0, 0, -1] : [0, 1, 0])), y = cross(x, z), t = Math.tan(((c.campo ?? 55) * RAD) / 2);
    const a = (u * 2 - 1) * t * aspecto, b = (1 - v * 2) * t;
    return { origem: c.olho, direcao: unit([0, 1, 2].map((i) => z[i] + x[i] * a + y[i] * b)) };
  }
  liberar() { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}

// ── Som ──
const EFEITOS = {
  pulo: ['square', 260, 620, 0.16, 0.12], moeda: ['square', 880, 1320, 0.18, 0.1], tiro: ['sawtooth', 900, 120, 0.14, 0.12], explosao: ['ruido', 900, 60, 0.5, 0.35],
  dano: ['sawtooth', 220, 70, 0.25, 0.16], clique: ['sine', 700, 500, 0.05, 0.12], vitoria: ['triangle', 520, 1560, 0.6, 0.18], derrota: ['triangle', 400, 90, 0.7, 0.18], passo: ['ruido', 400, 200, 0.05, 0.08],
};
class Som {
  volume = 1;
  #ctx;
  get ctx() { this.#ctx ??= new (window.AudioContext ?? window.webkitAudioContext)(); if (this.#ctx.state === 'suspended') this.#ctx.resume().catch(() => {}); return this.#ctx; }
  /** Efeitos: pulo, moeda, tiro, explosao, dano, clique, vitoria, derrota, passo; ou [onda, de, até, segundos, volume]. */
  tocar(nome, { tom = 1, volume = 1 } = {}) {
    const [onda, de, ate, dur, vol] = Array.isArray(nome) ? nome : EFEITOS[nome] ?? EFEITOS.clique;
    this.#emitir(onda, de * tom, ate * tom, dur, vol * volume, 0);
  }
  #emitir(onda, de, ate, dur, vol, quando) {
    if (!this.volume || !navigator.userActivation?.hasBeenActive) return; // o navegador só libera som depois de um toque
    const c = this.ctx, t = c.currentTime + quando, g = c.createGain();
    g.gain.setValueAtTime(Math.max(vol * this.volume, 0.0001), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let s, freq;
    if (onda === 'ruido') {
      const b = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      s = c.createBufferSource(); s.buffer = b;
      const f = c.createBiquadFilter(); freq = f.frequency; s.connect(f).connect(g);
    } else { s = c.createOscillator(); s.type = onda; freq = s.frequency; s.connect(g); }
    freq.setValueAtTime(de, t);
    freq.exponentialRampToValueAtTime(Math.max(ate, 1), t + dur);
    g.connect(c.destination);
    s.start(t); s.stop(t + dur);
  }
  /** Melodia em repetição: musica('C4 E4 G4 - C5', { bpm: 120 }). Devolve a função que para. */
  musica(notas, { bpm = 120, onda = 'triangle', volume = 0.05 } = {}) {
    this.parar?.();
    const l = notas.trim().split(/\s+/), passo = 60 / bpm / 2;
    let i = 0;
    const id = setInterval(() => {
      const m = /^([A-G])(#?)(\d)$/.exec(l[i++ % l.length]);
      if (m && !document.hidden) { const f = 440 * 2 ** (({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (m[2] ? 1 : 0) - 9 + (m[3] - 4) * 12) / 12); this.#emitir(onda, f, f, passo * 1.6, volume, 0); }
    }, passo * 1000);
    return (this.parar = () => { clearInterval(id); this.parar = null; });
  }
}

// ── Entrada ──
const ACOES = { esquerda: ['ArrowLeft', 'KeyA'], direita: ['ArrowRight', 'KeyD'], cima: ['ArrowUp', 'KeyW'], baixo: ['ArrowDown', 'KeyS'], pular: ['Space', 'KeyZ', 'KeyK'], acao: ['KeyX', 'KeyJ', 'Enter'], pausa: ['KeyP', 'Escape'] };
const CONTROLE = { pular: 0, acao: 2, pausa: 9, cima: 12, baixo: 13, esquerda: 14, direita: 15 };
class Entrada {
  constructor(jogo, acoes) {
    this.acoes = { ...ACOES, ...acoes };
    this.teclas = new Set(); this.novas = new Set(); this.toques = new Map(); this.controle = new Set();
    this.ponteiro = { x: 0, y: 0, pressionado: false, apertou: false, soltou: false };
    const usadas = new Set(Object.values(this.acoes).flat());
    addEventListener('keydown', (e) => { if (usadas.has(e.code) && !e.ctrlKey && !e.metaKey) e.preventDefault(); if (!e.repeat) { this.teclas.add(e.code); this.novas.add(e.code); } });
    addEventListener('keyup', (e) => this.teclas.delete(e.code));
    addEventListener('blur', () => { this.teclas.clear(); this.toques.clear(); this.ponteiro.pressionado = false; });
    const p = this.ponteiro, area = jogo.area;
    const mover = (e) => { const r = area.getBoundingClientRect(); p.x = ((e.clientX - r.left) / r.width) * jogo.largura; p.y = ((e.clientY - r.top) / r.height) * jogo.altura; };
    area.addEventListener('pointerdown', (e) => { mover(e); p.pressionado = p.apertou = true; });
    addEventListener('pointermove', mover);
    addEventListener('pointerup', (e) => { if (p.pressionado) { mover(e); p.pressionado = false; p.soltou = true; } });
    addEventListener('pointercancel', () => { p.pressionado = false; });
    area.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  #ligada(a, set) { return (this.acoes[a] ?? [a]).some((k) => set.has(k)); }
  /** A ação (ou código de tecla, como "KeyE") está pressionada agora. */
  segurando(a) { return this.#ligada(a, this.teclas) || [...this.toques.values()].includes(a) || this.controle.has(a); }
  /** Foi pressionada neste passo. */
  apertou(a) { return this.#ligada(a, this.novas) || this.novas.has(`:${a}`); }
  /** -1, 0 ou 1 entre duas ações: eixo('esquerda', 'direita'). */
  eixo(neg, pos) { return (this.segurando(pos) ? 1 : 0) - (this.segurando(neg) ? 1 : 0); }
  tocar(id, a) { this.toques.set(id, a); this.novas.add(`:${a}`); }
  lerControle() {
    const g = [...(navigator.getGamepads?.() ?? [])].find(Boolean), antes = this.controle;
    if (!g) { if (antes.size) this.controle = new Set(); return; }
    const on = new Set(Object.entries(CONTROLE).filter(([, i]) => g.buttons[i]?.pressed).map(([a]) => a));
    const [x = 0, y = 0] = g.axes;
    if (x < -0.4) on.add('esquerda'); if (x > 0.4) on.add('direita'); if (y < -0.4) on.add('cima'); if (y > 0.4) on.add('baixo');
    for (const a of on) if (!antes.has(a)) this.novas.add(`:${a}`);
    this.controle = on;
  }
  fimDoPasso() { this.novas.clear(); this.ponteiro.apertou = this.ponteiro.soltou = false; }
}

// ── Cena ──
const TAM = { x: 'largura', y: 'altura', z: 'profundidade' };
export class Cena {
  constructor(jogo, nome, def, dados) {
    this.jogo = jogo; this.nome = nome; this.def = def; this.dados = dados ?? {};
    this.eixos = jogo.modo === '3d' ? ['x', 'y', 'z'] : ['x', 'y'];
    this.objetos = []; this.gravidade = 0; this.tempo = 0; this.pausada = false;
    this.camera = jogo.modo === '3d' ? new Camera3D() : new Camera2D(jogo);
    this.fundo = jogo.fundo; this.neblina = jogo.neblina;
    this.tarefas = []; this.pares = []; this.grade = null; this.gotas = [];
  }
  /**
   * Objeto do jogo. Campos: x, y, z (centro), chao (no lugar de y: onde o objeto se apoia), largura, altura, profundidade, vx, vy, vz, giro, escala, visual, cor, tag, camada, alfa, visivel;
   * corpo (sofre gravidade e para nos sólidos), solido, plataforma (sólida só por cima), atualizar(o, dt), desenhar(o, c), aoTocar.
   */
  adicionar(o) {
    const v = o.visual, t3 = this.jogo.modo === '3d', d = t3 && v ? medidas(v) : null, e = typeof o.escala === 'number' ? o.escala : 1;
    const base = { x: 0, y: 0, vx: 0, vy: 0, giro: t3 ? [0, 0, 0] : 0, escala: 1, alfa: 1, visivel: true, camada: 0, largura: (d?.[0] ?? v?.largura ?? (t3 ? 1 : 16)) * e, altura: (d?.[1] ?? v?.altura ?? (t3 ? 1 : 16)) * e, noChao: false, tempo: 0 };
    if (t3) Object.assign(base, { z: 0, vz: 0, profundidade: (d?.[2] ?? 1) * e });
    if (o.chao != null && o.y == null) o.y = o.chao + ((o.altura ?? base.altura) / 2) * (t3 ? 1 : -1);
    for (const k in base) o[k] ??= base[k];
    o.cena = this; o.morto = false;
    o.remover = () => this.remover(o);
    this.objetos.push(o);
    return o;
  }
  remover(o) { o.morto = true; }
  todos(tag) { return this.objetos.filter((o) => !o.morto && o.tag === tag); }
  primeiro(tag) { return this.objetos.find((o) => !o.morto && o.tag === tag); }
  /** Chama f(a, b) enquanto um objeto com a tag A encosta em um com a tag B. */
  aoEncostar(a, b, f) { this.pares.push([a, b, f]); }
  encosta(a, b, folga = 0) { return this.eixos.every((k) => Math.abs(a[k] - b[k]) < (a[TAM[k]] + b[TAM[k]]) / 2 + folga); }
  depois(s, f) { const t = { resta: s, f }; this.tarefas.push(t); return () => { t.fim = true; }; }
  cada(s, f) { const t = { resta: s, cada: s, f }; this.tarefas.push(t); return () => { t.fim = true; }; }
  /** Leva propriedades numéricas até um valor: animar(porta, { y: 40 }, 0.5, 'quique'). Devolve uma promessa. */
  animar(o, para, s = 0.3, curva = 'suave') {
    const de = Object.fromEntries(Object.keys(para).map((k) => [k, o[k]])), f = CURVAS[curva] ?? curva;
    return new Promise((ok) => this.tarefas.push({ anima: (p) => { for (const k in para) o[k] = misturar(de[k], para[k], f(p)); }, dura: s, foi: 0, f: ok }));
  }
  /**
   * Fase desenhada com letras: mapa(['....', '####'], 16, { '#': { solido: true, visual: bloco }, o: (x, y) => cena.adicionar(...) }).
   * Só 2D. Blocos sólidos ficam em uma grade rápida e não contam como objetos.
   */
  mapa(linhas, tam, legenda) {
    const g = { linhas, tam, legenda, largura: Math.max(...linhas.map((l) => l.length)) * tam, altura: linhas.length * tam };
    this.grade = g;
    linhas.forEach((l, j) => [...l].forEach((ch, i) => { const f = legenda[ch]; if (typeof f === 'function') f(i * tam + tam / 2, j * tam + tam / 2, i, j); }));
    return g;
  }
  bloco(x, y) { const g = this.grade, b = g && g.legenda[g.linhas[Math.floor(y / g.tam)]?.[Math.floor(x / g.tam)]]; return typeof b === 'function' ? undefined : b; }
  /** Explosão de partículas: particulas(x, y, { cor, quantas, forca, dura, tamanho, gravidade, z }). */
  particulas(x, y, { cor = '#ffffff', quantas = 12, forca = this.jogo.modo === '3d' ? 4 : 90, dura = 0.6, tamanho = this.jogo.modo === '3d' ? 0.15 : 3, gravidade = 0, z = 0 } = {}) {
    for (let i = 0; i < quantas && this.gotas.length < 800; i++) {
      const a = sortear(0, 2 * Math.PI), f = sortear(0.3, 1) * forca, t3 = this.jogo.modo === '3d', c = t3 ? sortear(-1, 1) : 0, r = Math.sqrt(1 - c * c);
      this.gotas.push({ x, y, z, vx: Math.cos(a) * f * r, vy: t3 ? Math.abs(c) * f : Math.sin(a) * f, vz: Math.sin(a) * f * r, cor: Array.isArray(cor) ? escolher(cor) : cor, vida: dura * sortear(0.6, 1), dura, tamanho, gravidade });
    }
  }
  /** Objeto sob o ponteiro (ou sob x, y da tela), opcionalmente só de uma tag. */
  sob(tag, x = this.jogo.ponteiro.x, y = this.jogo.ponteiro.y) {
    const l = this.objetos.filter((o) => !o.morto && o.visivel && (!tag || o.tag === tag));
    if (this.jogo.modo === '2d') { const m = this.camera.mundo(x, y); return l.sort((a, b) => b.camada - a.camada).find((o) => Math.abs(o.x - m.x) <= o.largura / 2 && Math.abs(o.y - m.y) <= o.altura / 2); }
    const { origem, direcao } = Render3D.raio(this.camera.dados(), this.jogo.largura / this.jogo.altura, x / this.jogo.largura, y / this.jogo.altura);
    let melhor, perto = Infinity;
    for (const o of l) {
      let t0 = 0, t1 = Infinity;
      this.eixos.forEach((k, i) => { const m = o[TAM[k]] / 2, a = (o[k] - m - origem[i]) / direcao[i], b = (o[k] + m - origem[i]) / direcao[i]; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); });
      if (t0 <= t1 && t0 < perto) { perto = t0; melhor = o; }
    }
    return melhor;
  }

  passo(dt) {
    this.tempo += dt;
    for (const t of [...this.tarefas]) {
      if (t.fim) continue;
      if (t.anima) { t.foi += dt; t.anima(Math.min(t.foi / t.dura, 1)); if (t.foi >= t.dura) { t.fim = true; t.f(); } } else if ((t.resta -= dt) <= 0) { if (t.cada) t.resta += t.cada; else t.fim = true; t.f(); }
    }
    this.tarefas = this.tarefas.filter((t) => !t.fim);
    this.def.atualizar?.(this, dt);
    for (const o of [...this.objetos]) if (!o.morto) { o.tempo += dt; o.atualizar?.(o, dt); }
    // Quem não tem corpo anda antes: ao mover os corpos, plataformas já estão no lugar novo.
    const vivos = this.objetos.filter((o) => !o.morto), solidos = vivos.filter((o) => o.solido || o.plataforma);
    for (const o of vivos) if (!o.corpo) for (const k of this.eixos) o[k] += o[`v${k}`] * dt;
    for (const o of vivos) if (o.corpo && !o.morto) this.#mover(o, dt, solidos);
    for (const [ta, tb, f] of this.pares) for (const a of this.todos(ta)) for (const b of this.todos(tb)) if (a !== b && !a.morto && !b.morto && this.encosta(a, b)) f(a, b);
    for (const g of this.gotas) { g.vida -= dt; g.vy += g.gravidade * dt; g.x += g.vx * dt; g.y += g.vy * dt; g.z += g.vz * dt; }
    this.gotas = this.gotas.filter((g) => g.vida > 0);
    this.objetos = this.objetos.filter((o) => !o.morto);
    this.camera.passo(dt);
  }
  /** Anda um eixo por vez e para na superfície do que encontrar. */
  #mover(o, dt, solidos) {
    const t3 = this.eixos.length === 3, g = this.gravidade * (o.pesoGravidade ?? 1), desce = t3 ? -1 : 1;
    const a = o.apoio;
    if (a && !a.bloco && !a.morto && !a.corpo) for (const k of this.eixos) o[k] += (a[`v${k}`] ?? 0) * dt; // anda junto com a plataforma
    o.vy += g * desce * dt;
    o.noChao = false; o.naParede = 0; o.apoio = null;
    const maior = Math.max(...this.eixos.map((k) => Math.abs(o[`v${k}`] * dt))), menor = Math.min(...this.eixos.map((k) => o[TAM[k]])), n = limitar(Math.ceil(maior / Math.max(menor / 2, 0.01)), 1, 16);
    // y primeiro: em pé sobre algo que sobe, o corpo é erguido em vez de jogado para o lado.
    for (let i = 0; i < n; i++) for (const k of t3 ? ['y', 'x', 'z'] : ['y', 'x']) {
      const v = o[`v${k}`], antes = o[k];
      o[k] += (v * dt) / n;
      for (const s of [...solidos, ...this.#blocos(o)]) {
        if (s === o || s.morto || !this.encosta(o, s, -1e-6)) continue;
        const vs = s === a ? 0 : s[`v${k}`] ?? 0, // com o apoio já andou junto
           meio = (o[TAM[k]] + s[TAM[k]]) / 2, lado = Math.sign(v - vs);
        // Já estava bem dentro neste eixo: quem barra é outro eixo.
        if (!lado || meio - Math.abs(antes - s[k]) > Math.max(Math.abs(vs) * dt * 1.5, Math.min(o[TAM[k]], s[TAM[k]]) / 4)) continue;
        if (s.plataforma && (k !== 'y' || lado !== desce || (s.y - antes) * desce < meio - 1e-3 - Math.abs(vs) * dt * 1.5)) continue;
        o[k] = s[k] - lado * meio;
        if (v * lado > 0) o[`v${k}`] = o.quica ? -v * o.quica : 0;
        if (k === 'y' && lado === desce) { o.noChao = true; o.apoio = s; } else if (k === 'x') o.naParede = lado;
        o.aoTocar?.(s, k, lado);
      }
    }
  }
  #blocos(o) {
    const g = this.grade;
    if (!g) return [];
    const t = g.tam, l = [];
    for (let j = Math.floor((o.y - o.altura / 2) / t); j <= Math.floor((o.y + o.altura / 2) / t); j++) for (let i = Math.floor((o.x - o.largura / 2) / t); i <= Math.floor((o.x + o.largura / 2) / t); i++) {
      const b = g.legenda[g.linhas[j]?.[i]];
      if (b?.solido || b?.plataforma) l.push({ x: i * t + t / 2, y: j * t + t / 2, largura: t, altura: t, plataforma: b.plataforma, bloco: b });
    }
    return l;
  }
}
const cacheLimites = new WeakMap();
/** Tamanho [largura, altura, profundidade] e centro [x, y, z] de um modelo 3D. */
export function limites(modelo) {
  let m = cacheLimites.get(modelo);
  if (!m) {
    const { posicoes: p } = geometria(modelo), a = [Infinity, Infinity, Infinity], b = [-Infinity, -Infinity, -Infinity];
    p.forEach((v, i) => { a[i % 3] = Math.min(a[i % 3], v); b[i % 3] = Math.max(b[i % 3], v); });
    cacheLimites.set(modelo, (m = p.length ? { tamanho: b.map((v, i) => Math.max(v - a[i], 0.01)), centro: b.map((v, i) => (v + a[i]) / 2) } : { tamanho: [1, 1, 1], centro: [0, 0, 0] }));
  }
  return m;
}
export const medidas = (modelo) => limites(modelo).tamanho;

// ── Câmeras ──
class Camera2D {
  constructor(jogo) { this.jogo = jogo; this.x = jogo.largura / 2; this.y = jogo.altura / 2; this.zoom = 1; this.t = 0; }
  /** limites: [x, y, largura, altura] do mundo que a câmera pode mostrar. */
  seguir(o, { suavidade = 0.12, limites, adiante = [0, 0] } = {}) { this.alvo = o; this.op = { suavidade, limites, adiante }; [this.x, this.y] = this.#onde(); }
  #onde() {
    const { limites: l, adiante } = this.op, w = this.jogo.largura / this.zoom / 2, h = this.jogo.altura / this.zoom / 2;
    const f = (v, a, t, m) => (t <= m * 2 ? a + t / 2 : limitar(v, a + m, a + t - m));
    const x = this.alvo.x + adiante[0], y = this.alvo.y + adiante[1];
    return l ? [f(x, l[0], l[2], w), f(y, l[1], l[3], h)] : [x, y];
  }
  tremer(forca = 4, dura = 0.25) { this.forca = forca; this.t = this.dura = dura; }
  passo(dt) {
    if (this.alvo) { const [x, y] = this.#onde(), k = 1 - (1 - this.op.suavidade) ** (dt * 60); this.x = misturar(this.x, x, k); this.y = misturar(this.y, y, k); }
    this.t = Math.max(0, this.t - dt);
  }
  get treme() { return this.t ? this.forca * (this.t / this.dura) : 0; }
  mundo(x, y) { return { x: (x - this.jogo.largura / 2) / this.zoom + this.x, y: (y - this.jogo.altura / 2) / this.zoom + this.y }; }
}
class Camera3D {
  constructor() { Object.assign(this, { x: 0, y: 6, z: 10, alvo: [0, 0, 0], campo: 55, t: 0 }); }
  /** A câmera fica em objeto + distancia, olhando para objeto + altura. */
  seguir(o, { distancia: d = [0, 5, 9], altura = 1, suavidade = 0.12 } = {}) { this.op = { o, d, altura, suavidade }; this.passo(100); }
  tremer(forca = 0.25, dura = 0.25) { this.forca = forca; this.t = this.dura = dura; }
  passo(dt) {
    this.t = Math.max(0, this.t - dt);
    if (!this.op) return;
    const { o, d, altura, suavidade } = this.op, k = 1 - (1 - suavidade) ** (dt * 60);
    this.x = misturar(this.x, o.x + d[0], k); this.y = misturar(this.y, o.y + d[1], k); this.z = misturar(this.z, o.z + d[2], k);
    this.alvo = [o.x, o.y + altura, o.z].map((v, i) => misturar(this.alvo[i], v, k));
  }
  dados() { const f = this.t ? this.forca * (this.t / this.dura) : 0, r = () => sortear(-f, f); return { olho: [this.x + r(), this.y + r(), this.z + r()], alvo: this.alvo, campo: this.campo, longe: 600 }; }
}

// ── Jogo ──
export class Jogo {
  constructor({ largura = 480, altura = 270, modo = '2d', fundo = modo === '3d' ? '#8fc3dd' : '#0d1b1e', pixelado = false, neblina = [40, 130], sombras = true, acoes = {}, onde = document.body } = {}) {
    Object.assign(this, { largura, altura, modo, fundo, pixelado, neblina, cenas: {}, atual: null, som: new Som(), quadros: 0, fps: 0 });
    if (onde === document.body) Object.assign(document.body.style, { margin: 0, height: '100vh', overflow: 'hidden', background: '#000' });
    const e = (tag, css, pai) => { const x = document.createElement(tag); Object.assign(x.style, css); pai.append(x); return x; };
    this.moldura = e('div', { position: 'relative', width: '100%', height: '100%', overflow: 'hidden', touchAction: 'none', userSelect: 'none', webkitUserSelect: 'none' }, onde);
    this.area = e('div', { position: 'absolute' }, this.moldura);
    const camada = { position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' };
    if (modo === '3d') this.render = new Render3D(e('canvas', camada, this.area), { sombras });
    this.tela = e('canvas', { ...camada, imageRendering: pixelado ? 'pixelated' : 'auto' }, this.area);
    this.c = this.tela.getContext('2d');
    this.entrada = new Entrada(this, acoes);
    this.ponteiro = this.entrada.ponteiro;
    this.luz = this.render?.luz;
    this.grao = forma3d('cubo', '#ffffff');
    this.#medir = this.#medir.bind(this);
    new ResizeObserver(this.#medir).observe(this.moldura);
    this.#medir();
  }
  #medir = function medir() {
    const W = this.moldura.clientWidth, H = this.moldura.clientHeight, k = Math.min(W / this.largura, H / this.altura) || 1, w = Math.round(this.largura * k), h = Math.round(this.altura * k);
    Object.assign(this.area.style, { width: `${w}px`, height: `${h}px`, left: `${Math.round((W - w) / 2)}px`, top: `${Math.round((H - h) / 2)}px` });
    const d = Math.min(devicePixelRatio || 1, 2);
    this.densidade = this.pixelado ? 1 : k * d;
    for (const [t, m] of [[this.tela, this.densidade], ...(this.render ? [[this.render.tela, k * d]] : [])]) { t.width = Math.max(1, Math.round(this.largura * m)); t.height = Math.max(1, Math.round(this.altura * m)); }
    if (this.atual) this.#desenhar();
  };
  segurando(a) { return this.entrada.segurando(a); }
  apertou(a) { return this.entrada.apertou(a); }
  eixo(a, b) { return this.entrada.eixo(a, b); }

  /** cena(nome, { criar(cena, dados), atualizar(cena, dt), desenhar(cena, c), interface(cena, c), sair(cena) }) */
  cena(nome, def) { this.cenas[nome] = def; return this; }
  ir(nome, dados) {
    if (!this.cenas[nome]) throw new Error(`Cena não encontrada: ${nome}`);
    this.atual?.def.sair?.(this.atual);
    this.atual = new Cena(this, nome, this.cenas[nome], dados);
    this.atual.def.criar?.(this.atual, this.atual.dados);
    return this.atual;
  }
  iniciar(nome, dados) {
    this.ir(nome, dados);
    let antes = performance.now(), sobra = 0, marca = antes, n = 0;
    const PASSO = 1 / 60;
    const quadro = (agora) => {
      try {
        sobra = Math.min(sobra + (agora - antes) / 1000, 0.1);
        antes = agora;
        this.entrada.lerControle();
        while (sobra >= PASSO) {
          sobra -= PASSO;
          const c = this.atual;
          if (c.pausada) c.def.pausado?.(c, PASSO); else c.passo(PASSO);
          this.entrada.fimDoPasso();
        }
        this.#desenhar();
        this.quadros++;
        if (++n && agora - marca >= 1000) { this.fps = Math.round((n * 1000) / (agora - marca)); marca = agora; n = 0; }
      } catch (e) { this.#falha(e); throw e; } // um erro para o jogo uma vez, em vez de se repetir 60 vezes por segundo
      this.pedido = requestAnimationFrame(quadro);
    };
    this.pedido = requestAnimationFrame(quadro);
    return this;
  }
  parar() { cancelAnimationFrame(this.pedido); this.som.parar?.(); }
  #falha(e) {
    const { c } = this;
    c.setTransform(this.densidade, 0, 0, this.densidade, 0, 0);
    c.fillStyle = '#3a1410'; c.fillRect(0, 0, this.largura, this.altura);
    this.texto(`O jogo parou: ${e.message}`, this.largura / 2, this.altura / 2, { tamanho: Math.max(9, this.largura / 40), cor: '#ffd9cf' });
  }

  #desenhar() {
    const { c, atual: s, largura: W, altura: H, densidade: d } = this;
    c.setTransform(d, 0, 0, d, 0, 0);
    c.imageSmoothingEnabled = !this.pixelado;
    c.clearRect(0, 0, W, H);
    if (this.modo === '3d') this.#desenhar3d(s); else {
      c.fillStyle = s.fundo; c.fillRect(0, 0, W, H);
      const k = s.camera, t = k.treme, fixo = this.pixelado ? Math.round : (v) => v;
      c.save();
      s.def.cenario?.(s, c);
      c.translate(W / 2 + sortear(-t, t), H / 2 + sortear(-t, t)); c.scale(k.zoom, k.zoom); c.translate(-fixo(k.x), -fixo(k.y));
      this.#mapa(s, c);
      s.def.desenhar?.(s, c);
      for (const o of [...s.objetos].sort((a, b) => a.camada - b.camada)) if (o.visivel) this.#objeto(o, c);
      for (const g of s.gotas) { c.globalAlpha = limitar(g.vida / g.dura, 0, 1); c.fillStyle = g.cor; c.fillRect(g.x - g.tamanho / 2, g.y - g.tamanho / 2, g.tamanho, g.tamanho); }
      c.restore();
    }
    s.def.interface?.(s, c);
  }
  #objeto(o, c) {
    c.save();
    c.translate(this.pixelado ? Math.round(o.x) : o.x, this.pixelado ? Math.round(o.y) : o.y);
    if (o.giro) c.rotate(o.giro * RAD);
    c.globalAlpha *= o.alfa;
    const [ex, ey] = Array.isArray(o.escala) ? o.escala : [o.escala, o.escala];
    c.scale(o.espelhar ? -ex : ex, ey);
    if (o.desenhar) o.desenhar(o, c);
    else if (o.visual) this.pintar(o.visual, c, o.quadro ?? Math.floor(o.tempo * (o.fps ?? o.visual.fps ?? 0)));
    else if (o.cor) { c.fillStyle = o.cor; c.fillRect(-o.largura / 2 / ex, -o.altura / 2 / ey, o.largura / ex, o.altura / ey); }
    c.restore();
  }
  #copias = new WeakMap();
  /** Desenha um modelo 2D exportado, ou uma imagem, centrado na origem atual. Modelos ficam guardados já prontos. */
  pintar(v, c = this.c, quadro = 0) {
    if (!v.desenhar) return c.drawImage(v, -v.width / 2, -v.height / 2);
    const q = ((quadro % v.quadros.length) + v.quadros.length) % v.quadros.length, k = this.pixelado ? 1 : Math.min(4, Math.max(1, Math.ceil(this.densidade)));
    let m = this.#copias.get(v);
    if (!m || m.k !== k) this.#copias.set(v, (m = { k, l: [] }));
    if (!m.l[q]) {
      // Uma folga em volta guarda bordas que passam do tamanho do modelo.
      const t = (m.l[q] = document.createElement('canvas')), f = Math.ceil(Math.max(v.largura, v.altura) * 0.25);
      t.folga = f; t.width = (v.largura + 2 * f) * k; t.height = (v.altura + 2 * f) * k;
      const x = t.getContext('2d'); x.scale(k, k); x.translate(f, f); v.quadros[q](x);
    }
    const t = m.l[q];
    c.drawImage(t, -v.largura / 2 - t.folga, -v.altura / 2 - t.folga, t.width / k, t.height / k);
  }
  #mapa(s, c) {
    const g = s.grade;
    if (!g) return;
    const a = s.camera.mundo(0, 0), b = s.camera.mundo(this.largura, this.altura), t = g.tam;
    for (let j = Math.max(0, Math.floor(a.y / t) - 1); j <= Math.min(g.linhas.length - 1, Math.floor(b.y / t) + 1); j++) for (let i = Math.max(0, Math.floor(a.x / t) - 1); i <= Math.floor(b.x / t) + 1; i++) {
      const l = g.legenda[g.linhas[j][i]];
      if (!l || typeof l === 'function') continue;
      if (l.visual) { c.save(); c.translate(i * t + t / 2, j * t + t / 2); c.scale(t / l.visual.largura || 1, t / l.visual.altura || 1); this.pintar(l.visual, c, Math.floor(s.tempo * (l.visual.fps ?? 0))); c.restore(); } else if (l.cor) { c.fillStyle = l.cor; c.fillRect(i * t, j * t, t + 0.5, t + 0.5); }
    }
  }
  #desenhar3d(s) {
    const itens = [];
    for (const o of s.objetos) {
      if (!o.visivel) continue;
      const giro = typeof o.giro === 'number' ? [0, o.giro, 0] : o.giro, e = Array.isArray(o.escala) ? o.escala : [o.escala, o.escala, o.escala];
      const v = o.visual ?? (o.cor && (o.caixa ??= forma3d('cubo', o.cor, [o.largura, o.altura, o.profundidade])));
      if (!v) continue;
      // O centro do modelo fica na posição do objeto, como em 2D e como na colisão.
      const matriz = mat.objeto([0, 0, 0], giro, e), d = mat.ponto(matriz, limites(v).centro);
      matriz[12] = o.x - d[0]; matriz[13] = o.y - d[1]; matriz[14] = o.z - d[2];
      itens.push({ modelo: v, matriz, escala: e, tinta: o.tinta, alfa: o.alfa, sombra: o.sombra });
    }
    for (const g of s.gotas) { const t = g.tamanho * limitar(g.vida / g.dura, 0.05, 1); itens.push({ modelo: this.grao, matriz: mat.objeto([g.x, g.y, g.z], [g.x * 90, g.y * 90, 0], [t, t, t]), escala: [t, t, t], tinta: g.cor, sombra: false }); }
    this.render.desenhar(itens, s.camera.dados(), { fundo: s.fundo, neblina: s.neblina, centroSombra: s.camera.op ? [s.camera.op.o.x, 0, s.camera.op.o.z] : s.camera.alvo, alcanceSombra: s.alcanceSombra ?? 24 });
  }
  /** Onde um ponto do mundo 3D aparece na tela; null se estiver atrás da câmera. */
  naTela(x, y, z) { const p = mat.ponto(this.render.matriz(this.atual.camera.dados()), [x, y, z]); return p[3] <= 0 ? null : { x: (p[0] / p[3] * 0.5 + 0.5) * this.largura, y: (0.5 - p[1] / p[3] * 0.5) * this.altura }; }

  texto(t, x, y, { tamanho = 12, cor = '#ffffff', alinhar = 'center', contorno, fonte = 'system-ui, sans-serif', peso = 700, c = this.c } = {}) {
    c.font = `${peso} ${tamanho}px ${fonte}`; c.textAlign = alinhar; c.textBaseline = 'middle';
    const max = this.largura * 0.94, linhas = String(t).split('\n');
    linhas.forEach((l, i) => {
      const yy = y + (i - (linhas.length - 1) / 2) * tamanho * 1.3;
      if (contorno) { c.strokeStyle = contorno; c.lineWidth = tamanho / 5; c.lineJoin = 'round'; c.strokeText(l, x, yy, max); }
      c.fillStyle = cor; c.fillText(l, x, yy, max);
    });
  }
  barra(x, y, w, h, valor, { cor = '#7bc86c', fundo = '#0008', c = this.c } = {}) { c.fillStyle = fundo; c.fillRect(x, y, w, h); c.fillStyle = cor; c.fillRect(x, y, w * limitar(valor, 0, 1), h); }

  /** Botões na tela, só em aparelhos de toque: controles({ setas: ['esquerda', 'direita'], botoes: { pular: '▲' } }). */
  controles({ setas = ['esquerda', 'direita'], botoes = { pular: '▲' }, sempre = false } = {}) {
    if (!sempre && !matchMedia('(pointer: coarse)').matches) return;
    const SETA = { esquerda: '◀', direita: '▶', cima: '▲', baixo: '▼' };
    const grupo = (lado, l) => {
      const g = document.createElement('div');
      Object.assign(g.style, { position: 'absolute', [lado]: '14px', bottom: '14px', display: 'flex', gap: '12px' });
      for (const [a, t] of l) {
        const b = document.createElement('button');
        b.textContent = t; b.setAttribute('aria-label', a);
        Object.assign(b.style, { width: '62px', height: '62px', borderRadius: '50%', border: '2px solid #fff8', background: '#0006', color: '#fff', font: '22px system-ui', touchAction: 'none' });
        b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); b.setPointerCapture(e.pointerId); this.entrada.tocar(e.pointerId, a); b.style.background = '#fff5'; });
        for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, (e) => { this.entrada.toques.delete(e.pointerId); b.style.background = '#0006'; });
        g.append(b);
      }
      this.moldura.append(g);
    };
    grupo('left', setas.map((s) => [s, SETA[s] ?? s]));
    grupo('right', Object.entries(botoes));
  }
  /** Progresso: salvar({ recorde: 10 }) e carregar({ recorde: 0 }). */
  salvar(dados) { try { if (window.planeto) window.planeto.save(dados); else localStorage.setItem('motor-planeto', JSON.stringify(dados)); } catch (e) { console.warn('Não foi possível salvar', e); } }
  carregar(padrao = {}) { try { return { ...padrao, ...(window.planeto ? window.planeto.load() : JSON.parse(localStorage.getItem('motor-planeto') ?? 'null')) }; } catch { return { ...padrao }; } }
}
