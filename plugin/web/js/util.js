/** Cria elementos sem innerHTML: textos nunca viram marcação. */
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k in el && !['list', 'form'].includes(k) && typeof v !== 'string') el[k] = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter((x) => x != null && x !== false));
  return el;
}
/** Só para SVG constante do próprio código. */
export const svg = (markup) => { const t = document.createElement('template'); t.innerHTML = markup; return t.content.firstElementChild; };
export const btn = (label, onclick, cls = '', props = {}) => h('button', { type: 'button', class: `btn ${cls}`, onclick, ...props }, label);

export const size = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`).replace('.', ',');
export const when = (t) => new Date(t).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
export const dirname = (p) => p.slice(0, p.lastIndexOf('/')) || '/';
export const basename = (p) => p.slice(p.lastIndexOf('/') + 1) || 'Disco';
export const join = (a, b) => (a === '/' ? `/${b}` : `${a}/${b}`);
export const debounce = (f, ms) => { let t; const g = (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; g.cancel = () => clearTimeout(t); return g; };
export const b64ToBlob = (b, type) => new Blob([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], { type });
export const fileToB64 = (f) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => no(r.error); r.readAsDataURL(f); });

export function toast(title, body, kind = '') {
  const t = h('div', { class: `toast ${kind}` }, h('strong', null, title), body && h('p', null, body));
  const box = document.getElementById('toasts');
  box.append(t);
  while (box.children.length > 4) box.firstChild.remove();
  setTimeout(() => t.remove(), kind === 'err' ? 7000 : 4500);
}
/** Executa uma ação de botão e mostra a falha, em vez de engoli-la. */
export const guard = (f) => async (...a) => { try { return await f(...a); } catch (e) { toast('Não deu certo', e.message, 'err'); } };

export function dialog({ title, message, detail, fields = [], ok = 'OK', cancel = 'Cancelar', danger = false }) {
  return new Promise((resolve) => {
    const inputs = {};
    const d = h('dialog', { 'aria-label': title });
    const form = h('form', { method: 'dialog', onsubmit: (e) => { e.preventDefault(); done(Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.type === 'checkbox' ? i.checked : i.value]))); } },
      h('h2', null, title), message && h('p', null, message), detail && h('div', { class: 'detail' }, detail),
      fields.map((f) => {
        const i = f.options ? h('select', { class: 'in', style: { width: '100%' } }, f.options.map(([v, l]) => h('option', { value: v }, l))) : h(f.multiline ? 'textarea' : 'input', { class: 'in', ...(f.multiline ? { rows: '4' } : { type: f.type ?? 'text' }), placeholder: f.placeholder, autocomplete: 'off' });
        if (f.required !== false) i.required = true;
        if (f.value != null) i.value = f.value;
        inputs[f.name] = i;
        return h('label', { class: 'field' }, h('span', null, f.label), i, f.hint && h('small', { class: 'muted' }, f.hint));
      }),
      h('div', { class: 'acts' }, cancel && btn(cancel, () => done(null)), h('button', { class: `btn ${danger ? 'bad' : 'pri'}`, type: 'submit' }, ok)));
    const done = (v) => { d.close(); d.remove(); resolve(v); };
    d.append(form);
    d.addEventListener('cancel', (e) => { e.preventDefault(); done(null); });
    document.body.append(d);
    d.showModal();
    const first = Object.values(inputs)[0];
    if (first) { first.focus(); first.select?.(); }
  });
}
export const confirmBox = async (title, message, ok = 'Confirmar', danger = true) => !!(await dialog({ title, message, ok, danger }));

let openMenu;
export function menu(x, y, items) {
  openMenu?.();
  const m = h('div', { class: 'menu', role: 'menu' }, items.filter(Boolean).map((i) => (i === '-' ? h('hr') : h('button', { role: 'menuitem', disabled: !!i.off, onclick: () => { close(); guard(i.run)(); } }, i.label))));
  const prev = document.activeElement;
  const close = () => { m.remove(); removeEventListener('pointerdown', out, true); removeEventListener('blur', close); openMenu = null; };
  const out = (e) => m.contains(e.target) || close();
  m.addEventListener('keydown', (e) => {
    const l = [...m.querySelectorAll('button:not(:disabled)')], i = l.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') l[(i + 1) % l.length].focus();
    else if (e.key === 'ArrowUp') l[(i - 1 + l.length) % l.length].focus();
    else if (e.key === 'Escape') { close(); prev?.focus?.(); } else return;
    e.preventDefault(); e.stopPropagation();
  });
  document.body.append(m);
  m.style.left = `${Math.max(8, Math.min(x, innerWidth - m.offsetWidth - 8))}px`;
  m.style.top = `${Math.max(8, Math.min(y, innerHeight - m.offsetHeight - 8))}px`;
  m.querySelector('button:not(:disabled)')?.focus();
  addEventListener('pointerdown', out, true);
  addEventListener('blur', close);
  openMenu = close;
}
