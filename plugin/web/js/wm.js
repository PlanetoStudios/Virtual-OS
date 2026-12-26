import { isScreen, on, op } from './api.js';
import { appIcon, CTRL } from './icons.js';
import { confirmBox, guard, h, svg, toast } from './util.js';

/** Gerenciador de janelas. O servidor é a fonte da verdade; aqui só há a projeção na tela. */
export const wins = new Map();
const host = document.getElementById('windows');
let loaders, meta, changed = () => {};
export const setup = (o) => { loaders = o.loaders; meta = o.meta; changed = o.changed; };
/** Refaz os ícones quando a lista de apps muda: um jogo recém-instalado pode abrir antes de ela chegar. */
export const refreshIcons = () => wins.forEach((v) => v.el.querySelector('header .aicon').replaceWith(appIcon(meta(v.data.app), 20)));
export const active = () => [...wins.values()].filter((w) => !w.data.minimized).sort((a, b) => b.data.z - a.data.z)[0];
const area = () => ({ w: host.parentElement.clientWidth, h: host.parentElement.clientHeight });

function place(v) {
  const { geom: g, minimized, maximized, z } = v.data;
  const a = area();
  const w = Math.min(g.w, a.w), hh = Math.min(g.h, a.h);
  const x = Math.max(80 - w, Math.min(g.x, a.w - 80)), y = Math.max(0, Math.min(g.y, a.h - 36));
  // Uma janela nova que não cabe é puxada para dentro da tela.
  const fit = !v.moved;
  Object.assign(v.el.style, { left: `${fit ? Math.max(0, Math.min(x, a.w - w)) : x}px`, top: `${fit ? Math.max(0, Math.min(y, a.h - hh)) : y}px`, width: `${w}px`, height: `${hh}px`, zIndex: z });
  v.el.classList.toggle('min', minimized);
  v.el.classList.toggle('max', maximized);
}
export function refresh() {
  const a = active();
  for (const v of wins.values()) v.el.classList.toggle('active', v === a);
  changed();
}

export async function closeWin(id) {
  const v = wins.get(id);
  if (!v) return;
  if (v.data.state.dirty && !(await confirmBox('Descartar alterações?', `${v.data.title} tem alterações não salvas.`, 'Descartar'))) return;
  await op('desktop_close_app', { window_id: id, force: true });
}
export const focusWin = (id) => { const v = wins.get(id); if (v && (v !== active() || v.data.minimized)) return op('window_focus', { id }); };
export const minimize = (id) => op('window_update', { id, minimized: true });

export function apply(data) {
  let v = wins.get(data.id);
  const fresh = !v;
  if (fresh) v = make(data);
  const oldState = JSON.stringify(v.data.state);
  v.data = data;
  v.title.textContent = data.title;
  v.el.setAttribute('aria-label', data.title);
  if (!v.busy) place(v);
  if (!fresh && JSON.stringify(data.state) !== oldState) v.app?.update?.(data);
  refresh();
  if (fresh) load(v);
}
export function remove(id) {
  const v = wins.get(id);
  if (!v) return;
  v.offs.forEach((f) => f());
  v.app?.dispose?.();
  v.el.remove();
  wins.delete(id);
  refresh();
}

function make(data) {
  const title = h('span', { class: 't' });
  const v = { data, title, offs: [], busy: false, moved: false };
  const id = data.id;
  const toggleMax = () => op('window_update', { id, maximized: !v.data.maximized });
  const head = h('header', { ondblclick: (e) => e.target.closest('button') || guard(toggleMax)() }, appIcon(meta(data.app), 20), title,
    h('button', { 'aria-label': 'Minimizar', onclick: guard(() => minimize(id)) }, svg(CTRL.min)),
    h('button', { class: 'mx', 'aria-label': 'Maximizar', onclick: guard(toggleMax) }, svg(CTRL.max)),
    h('button', { class: 'x', 'aria-label': 'Fechar', onclick: guard(() => closeWin(id)) }, svg(CTRL.x)));
  v.body = h('div', { class: 'body' });
  v.el = h('section', { class: 'win', role: 'dialog', 'data-id': id, 'data-app': data.app, onpointerdown: () => guard(() => focusWin(id))() }, head, v.body, ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].map((d) => h('div', { class: `rz ${d}`, onpointerdown: (e) => drag(v, e, d) })));
  head.addEventListener('pointerdown', (e) => e.target.closest('button') || drag(v, e, 'move'));
  host.append(v.el);
  wins.set(id, v);
  return v;
}
async function load(v) {
  const { data } = v;
  try {
    const mod = await (loaders[data.app] ?? loaders.package)();
    if (!wins.has(data.id)) return;
    v.app = mod.default({
      id: data.id, body: v.body, get win() { return v.data; },
      on: (t, f) => v.offs.push(on(t, f)),
      setState: (patch) => { v.data.state = { ...v.data.state, ...patch }; return op('window_update', { id: data.id, state: v.data.state }); },
      setTitle: (title) => title !== v.data.title && op('window_update', { id: data.id, title }),
      focus: () => focusWin(data.id), close: () => closeWin(data.id),
    }) ?? {};
  } catch (e) {
    v.body.replaceChildren(h('div', { class: 'empty' }, h('p', null, 'Este aplicativo não abriu.'), h('p', { class: 'small' }, e.message)));
    toast('Falha ao abrir aplicativo', e.message, 'err');
  }
}
function drag(v, e, dir) {
  if (e.button || innerWidth <= 760) return;
  const max = v.data.maximized;
  if (max && dir !== 'move') return;
  e.preventDefault();
  const r = v.el.getBoundingClientRect();
  const sx = e.clientX, sy = e.clientY;
  let g = { x: r.left, y: r.top, w: r.width, h: r.height };
  let base = g, moved = false;
  document.body.classList.add('dragging');
  const move = (ev) => {
    const dx = ev.clientX - sx, dy = ev.clientY - sy;
    if (!moved && Math.hypot(dx, dy) < 4) return;
    if (!moved && max) {
      // Arrastar uma janela maximizada a restaura sob o cursor.
      const { w, h: hh } = v.data.geom;
      base = { x: Math.max(0, sx - w * (sx / innerWidth)), y: 0, w, h: hh };
      v.data = { ...v.data, maximized: false };
      v.el.classList.remove('max');
    }
    moved = v.busy = v.moved = true;
    g = { ...base };
    if (dir === 'move') { g.x += dx; g.y = Math.max(0, g.y + dy); }
    else {
      if (dir.includes('e')) g.w = Math.max(280, base.w + dx);
      if (dir.includes('s')) g.h = Math.max(180, base.h + dy);
      if (dir.includes('w')) { g.w = Math.max(280, base.w - dx); g.x = base.x + base.w - g.w; }
      if (dir.includes('n')) { const top = Math.max(0, base.y + dy); g.h = Math.max(180, base.y + base.h - top); g.y = base.y + base.h - g.h; }
    }
    v.data.geom = g;
    place(v);
  };
  const up = () => {
    document.body.classList.remove('dragging');
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', up);
    removeEventListener('pointercancel', up);
    v.busy = false;
    if (moved) guard(() => op('window_update', { id: v.data.id, geom: g, maximized: false }))();
  };
  addEventListener('pointermove', move);
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
}
addEventListener('resize', () => wins.forEach(place));
addEventListener('beforeunload', (e) => { if (!isScreen && [...wins.values()].some((w) => w.data.state.dirty)) e.preventDefault(); });
