import { op } from './api.js';
import { pick } from './files-common.js';
import { gerarCodigo, identificador, normalizar } from './modelos.js';
import { saveFile } from './platform.js';
import { basename, btn, confirmBox, debounce, dialog, dirname, guard, h, join, svg, toast } from './util.js';

const EXT = { '2d': '.modelo2d.json', '3d': '.modelo3d.json' };
const digitando = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'color' && e.target.type !== 'range';

/**
 * Base dos dois modeladores: abrir, salvar, rascunho, desfazer, exportar e acompanhar mudanças feitas pelo Claude.
 * O app altera `m` à vontade e chama gravar() no fim de cada ação; `mostrar(tudo)` redesenha.
 */
export function modelador({ body, win, on, setState, setTitle }, { tipo, nome, inicial, novo, mostrar }) {
  const ext = EXT[tipo];
  let path = win.state.path ?? null, saved, atual, stamp = 0, dirty = false, passado = [], futuro = [];
  const app = { m: inicial(), gravar, desfazer, refazer, pronto: null };
  saved = atual = JSON.stringify(app.m);
  const label = h('span', { class: 'grow mono corta' });
  const banner = h('div', { class: 'bar', hidden: true }, h('span', { class: 'grow' }, 'O arquivo deste modelo mudou enquanto você editava.'), btn('Recarregar', guard(() => load(path))), btn('Manter a minha versão', () => { banner.hidden = true; }));
  const icone = (d, titulo, f) => h('button', { type: 'button', class: 'btn flat ic', title: titulo, 'aria-label': titulo, onclick: f }, svg(`<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`));
  const bDes = icone('<path d="M9 7 4 12l5 5M4 12h10a5 5 0 0 1 0 10h-3"/>', 'Desfazer (Ctrl+Z)', () => desfazer()), bRef = icone('<path d="m15 7 5 5-5 5M20 12H10a5 5 0 0 0 0 10h3"/>', 'Refazer (Ctrl+Y)', () => refazer());
  body.append(h('div', { class: 'bar' },
    btn('Novo', guard(async () => { if (!(await leave())) return; const m = await novo(); if (!m) return; path = null; trocar(m); saved = ''; await setState({ path: null, dirty: true, draft: undefined }); status(); }), 'flat'),
    btn('Abrir', guard(async () => { if (!(await leave())) return; const p = await pick({ title: 'Abrir modelo', start: path ? dirname(path) : '/Documentos' }); if (p) await load(p); }), 'flat'),
    btn('Salvar', guard(() => save()), 'flat'), btn('Salvar como', guard(() => save(true)), 'flat esconde'), label, bDes, bRef, btn(['Exportar', h('span', { class: 'esconde' }, 'código')], guard(() => exportar()), 'pri', { 'aria-label': 'Exportar código' })), banner);

  const persist = debounce(() => setState({ path, dirty, draft: dirty && atual.length < 100_000 ? atual : undefined }).catch(() => {}), 500);
  function status() {
    dirty = atual !== saved;
    label.textContent = `${path ?? app.m.nome}${dirty ? ' •' : ''}`;
    bDes.disabled = !passado.length; bRef.disabled = !futuro.length;
    setTitle(`${dirty ? '• ' : ''}${path ? basename(path).replace(ext, '') : app.m.nome} — ${nome}`)?.catch?.(() => {});
  }
  function trocar(m) { app.m = m; atual = JSON.stringify(m); passado = []; futuro = []; banner.hidden = true; mostrar(true); }
  function gravar() {
    const j = JSON.stringify(app.m);
    if (j !== atual) {
      passado.push(atual);
      // Guarda até 100 passos ou cerca de 8 MB, o que vier primeiro.
      while (passado.length > 100 || (passado.length > 1 && passado.length * j.length > 8e6)) passado.shift();
      atual = j; futuro = [];
      const era = dirty;
      status();
      if (era !== dirty) { persist.cancel(); setState({ path, dirty }).catch(() => {}); }
      persist();
    }
    mostrar(false);
  }
  function voltar(de, para) { if (!de.length) return; para.push(atual); atual = de.pop(); app.m = JSON.parse(atual); status(); persist(); mostrar(false); }
  function desfazer() { voltar(passado, futuro); }
  function refazer() { voltar(futuro, passado); }
  const carimbo = async (p) => (await op('filesystem_list', { path: dirname(p) })).items.find((i) => i.path === p)?.modified_at ?? 0;
  async function load(p) {
    const f = await op('filesystem_read', { path: p });
    let m;
    try { m = normalizar(JSON.parse(f.content)); } catch (e) { throw new Error(e instanceof SyntaxError ? `${basename(p)} não é um modelo` : e.message); }
    if (m.tipo !== tipo) { await op('desktop_open_app', { app: `modeler${m.tipo}`, path: p }); return; }
    stamp = await carimbo(p);
    path = p;
    trocar(m);
    saved = atual;
    persist.cancel();
    status();
    await setState({ path, dirty: false, draft: undefined });
  }
  async function save(as) {
    let to = path;
    if (!to || as) {
      to = await pick({ title: 'Salvar modelo', save: true, start: path ? dirname(path) : '/Documentos', name: path ? basename(path) : identificador(app.m.nome) + ext });
      if (!to) return false;
      if (!to.endsWith(ext)) to = to.replace(/(\.json)?$/i, '') + ext;
      if (to !== path && (await carimbo(to)) && !(await confirmBox('Substituir arquivo?', `${to} já existe.`, 'Substituir'))) return false;
    }
    const antes = atual, r = await op('model_create', { path: to, model: app.m });
    path = r.path;
    stamp = await carimbo(path);
    saved = antes;
    banner.hidden = true;
    persist.cancel();
    status();
    await setState({ path, dirty, draft: dirty && atual.length < 100_000 ? atual : undefined });
    return true;
  }
  const leave = async () => !dirty || (await confirmBox('Descartar alterações?', 'O modelo atual não foi salvo.', 'Descartar'));

  async function exportar() {
    const MODOS = [['arquivo', 'Arquivo', 'Um .js com o modelo, para importar no seu jogo.'], ['pasta', 'Pasta pronta', 'O modelo, o motor e uma página de exemplo que já roda.'], ['inserir', 'Dentro de um arquivo', 'Coloca o código em um .js ou .html seu. Exportar de novo atualiza o trecho.'], ['codigo', 'Copiar código', 'Só o texto, para colar onde quiser.']];
    const base = path ? dirname(path) : '/Documentos', estado = { arquivo: null, pasta: null, inserir: '' };
    let modo = 'arquivo';
    const id = h('input', { class: 'in mono', value: identificador(app.m.nome), 'aria-label': 'Nome no código', maxlength: '60' });
    const destino = h('input', { class: 'in mono', 'aria-label': 'Destino' }), dica = h('p', { class: 'muted' }), previa = h('pre', { class: 'codigo', tabindex: '0', 'aria-label': 'Código gerado' });
    const linha = h('div', { class: 'row' }, destino, btn('Escolher', guard(async () => {
      const inicio = dirname(destino.value || base), p = await pick(modo === 'pasta' ? { title: 'Pasta de destino', folder: true, start: base } : modo === 'inserir' ? { title: 'Arquivo que recebe o código', start: base } : { title: 'Salvar código', save: true, start: inicio, name: `${identificador(id.value)}.js` });
      if (p) { estado[modo] = modo === 'pasta' ? join(p, identificador(id.value)) : p; pinta(); }
    })));
    const ok = h('button', { class: 'btn pri', type: 'submit' }), abas = h('div', { class: 'modos', role: 'group', 'aria-label': 'Forma de exportar' }, MODOS.map(([k, t]) => btn(t, () => { modo = k; pinta(); gerar(); }, '', { 'data-modo': k })));
    let codigo = '';
    const gerar = () => { ({ codigo } = gerarCodigo(app.m, { formato: modo === 'arquivo' || modo === 'pasta' ? 'modulo' : 'script', nome: id.value || 'modelo' })); previa.textContent = codigo.length > 20_000 ? `${codigo.slice(0, 20_000)}\n…` : codigo; };
    const pinta = () => {
      const n = identificador(id.value || 'modelo');
      for (const b of abas.children) { b.classList.toggle('on', b.dataset.modo === modo); b.setAttribute('aria-pressed', String(b.dataset.modo === modo)); }
      dica.textContent = MODOS.find((x) => x[0] === modo)[2];
      linha.hidden = modo === 'codigo';
      destino.value = modo === 'codigo' ? '' : estado[modo] ?? join(base, modo === 'pasta' ? n : `${n}.js`);
      destino.placeholder = modo === 'inserir' ? '/Projetos/jogo/index.html' : '';
      ok.textContent = modo === 'codigo' ? 'Copiar' : 'Exportar';
    };
    id.addEventListener('input', debounce(() => { pinta(); gerar(); }, 250));
    destino.addEventListener('input', () => { estado[modo] = destino.value; });
    const d = h('dialog', { 'aria-label': 'Exportar código', class: 'largo' }, h('form', { method: 'dialog', onsubmit: (e) => { e.preventDefault(); guard(concluir)(); } },
      h('h2', null, 'Exportar código'), abas, dica, h('label', { class: 'field' }, h('span', null, 'Nome no código'), id), linha, previa,
      h('div', { class: 'acts' }, btn('Fechar', () => fim()), btn('Baixar .js', guard(async () => { gerar(); await saveFile(new Blob([codigo], { type: 'text/javascript' }), `${identificador(id.value || 'modelo')}.js`); })), ok)));
    const fim = () => { d.close(); d.remove(); };
    async function concluir() {
      const name = id.value || 'modelo';
      if (modo === 'codigo') {
        gerar();
        try { await navigator.clipboard.writeText(codigo); } catch { getSelection().selectAllChildren(previa); if (codigo.length > 20_000 || !document.execCommand('copy')) throw new Error('O navegador não deixou copiar. Use "Baixar .js".'); }
        toast('Código copiado');
        return;
      }
      const to = destino.value.trim();
      if (!to) throw new Error('Escolha o arquivo que vai receber o código');
      if (modo === 'arquivo' && (await carimbo(to).catch(() => 0)) && !(await confirmBox('Substituir arquivo?', `${to} já existe.`, 'Substituir'))) return;
      if (modo === 'arquivo') await op('filesystem_create_folder', { path: dirname(to) }).catch(() => {});
      const r = await op('model_export', { model: app.m, mode: modo, to, name });
      fim();
      if (modo === 'pasta') await op('browser_open', { url: r.page });
      toast(modo === 'inserir' ? 'Código inserido' : 'Modelo exportado', modo === 'inserir' ? `${r.files[0]} agora tem ${r.name}` : r.files.join('\n'));
    }
    d.addEventListener('cancel', (e) => { e.preventDefault(); fim(); });
    document.body.append(d);
    d.showModal();
    pinta();
    gerar();
  }
  Object.assign(app, { exportar, save });

  body.addEventListener('keydown', (e) => {
    const c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (c && k === 's') guard(() => save(e.shiftKey))();
    else if (digitando(e)) return;
    else if (c && k === 'z') (e.shiftKey ? refazer : desfazer)();
    else if (c && k === 'y') refazer();
    else if (!app.tecla?.(e, c, k)) return;
    e.preventDefault(); e.stopPropagation();
  });
  on('fs', guard(async ({ paths }) => {
    if (!path || !paths.includes(path)) return;
    const s = await carimbo(path);
    if (!s || s === stamp) return;
    if (dirty) banner.hidden = false; else await load(path);
  }));
  app.pronto = async () => {
    const { draft, dirty: tinha } = win.state;
    if (path) await load(path).catch(async (e) => { path = null; await dialog({ title: 'Não foi possível abrir', message: e.message, cancel: null }); });
    if (tinha && draft) { try { app.m = normalizar(JSON.parse(draft)); atual = JSON.stringify(app.m); } catch { /* rascunho ilegível: fica o arquivo */ } }
    status();
    mostrar(true);
  };
  app.update = (w) => { if (w.state.path && w.state.path !== path && !dirty) guard(() => load(w.state.path))(); };
  app.dispose = () => persist.cancel();
  return app;
}

/** Botão de ferramenta com ícone. */
export const ferramenta = (d, titulo, onclick, k) => h('button', { type: 'button', class: 'btn flat ferr', title: titulo, 'aria-label': titulo, 'data-k': k, onclick }, svg(`<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`), h('span', null, titulo.replace(/ \(.*/, '')));
export const campoNumero = (rotulo, valor, f, { passo = 1, min, max, k = rotulo } = {}) => h('label', { class: 'cn' }, h('span', null, rotulo), h('input', { class: 'in', type: 'number', step: String(passo), min: min?.toString(), max: max?.toString(), value: String(Math.round(valor * 1000) / 1000), 'data-k': k, 'aria-label': rotulo, onchange: (e) => { const v = Number(e.target.value); if (e.target.value === '' || !Number.isFinite(v)) e.target.value = String(valor); else f(Math.max(min ?? -Infinity, Math.min(max ?? Infinity, v))); } }));
export const campoCor = (rotulo, valor, aoVivo, fim, k = rotulo) => h('label', { class: 'cn' }, h('span', null, rotulo), h('input', { type: 'color', class: 'cor', value: longa(valor), 'data-k': k, 'aria-label': rotulo, oninput: (e) => aoVivo(e.target.value), onchange: (e) => { aoVivo(e.target.value); fim(); } }));
export const longa = (c) => (c?.length === 4 ? `#${[...c.slice(1)].map((x) => x + x).join('')}` : c ?? '#000000');
/** Troca o conteúdo de um painel sem perder o campo em foco. */
export function trocarPainel(painel, ...filhos) {
  const a = document.activeElement, k = painel.contains(a) ? a.dataset.k : null, topo = painel.scrollTop;
  painel.replaceChildren(...filhos.flat(9).filter(Boolean));
  painel.scrollTop = topo;
  if (k) painel.querySelector(`[data-k="${CSS.escape(k)}"]`)?.focus();
}
/** Arrasto, pinça e roda sobre uma tela: um dedo ou botão edita, dois dedos ou botão do meio movem a vista. */
export function gestos(el, { inicio, move, fim, vista, zoom }) {
  const dedos = new Map();
  let modo = null, pinca;
  const pos = (e) => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, shift: e.shiftKey, alt: e.altKey, toque: e.pointerType === 'touch', botao: e.button }; };
  const medir = () => { const [a, b] = [...dedos.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) }; };
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault(); el.focus({ preventScroll: true }); el.setPointerCapture(e.pointerId);
    const p = pos(e);
    dedos.set(e.pointerId, p);
    if (dedos.size === 2) { if (modo === 'edita') fim?.(p, true); modo = 'pinca'; pinca = medir(); } else if (dedos.size === 1) { modo = e.button === 1 || e.button === 2 || el.dataset.espaco ? 'vista' : 'edita'; if (modo === 'edita') inicio(p); }
  });
  el.addEventListener('pointermove', (e) => {
    const p = pos(e), a = dedos.get(e.pointerId);
    if (!a) return move(p, false);
    dedos.set(e.pointerId, p);
    if (modo === 'pinca' && dedos.size === 2) { const n = medir(); vista(n.x - pinca.x, n.y - pinca.y, true); zoom(n.d / (pinca.d || 1), n.x, n.y); pinca = n; } else if (modo === 'vista') vista(p.x - a.x, p.y - a.y, e.buttons & 4 || el.dataset.espaco); else if (modo === 'edita') move(p, true);
  });
  const solta = (e) => { if (!dedos.delete(e.pointerId)) return; if (modo === 'edita') fim?.(pos(e), e.type === 'pointercancel'); if (!dedos.size) modo = null; else if (modo !== 'pinca') modo = null; };
  el.addEventListener('pointerup', solta);
  el.addEventListener('pointercancel', solta);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('wheel', (e) => { e.preventDefault(); const p = pos(e); zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), p.x, p.y); }, { passive: false });
}
