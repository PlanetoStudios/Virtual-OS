import { op } from '../api.js';
import { pick } from '../files-common.js';
import { basename, btn, confirmBox, debounce, dialog, dirname, guard, h } from '../util.js';

/** Base do Editor e do Bloco de notas: abrir, salvar, rascunho e conflito com alterações do Claude. */
export function textApp({ body, win, on, setState, setTitle }, { name, makeWidget, extra = () => [], ext }) {
  let path = win.state.path ?? null, saved = '', dirty = false, stamp = 0;
  const label = h('span', { class: 'grow mono', style: { overflow: 'hidden', 'text-overflow': 'ellipsis', 'white-space': 'nowrap' } });
  const banner = h('div', { class: 'bar', hidden: true }, h('span', { class: 'grow' }, 'Este arquivo mudou no disco enquanto você editava.'), btn('Recarregar', guard(() => load(path))), btn('Manter a minha versão', () => { banner.hidden = true; }));
  const foot = h('div', { class: 'status' });
  const bar = h('div', { class: 'bar' });
  body.append(bar, banner);
  const widget = makeWidget(body, () => changed());
  body.append(foot);
  const persist = debounce(() => { const draft = widget.get(); return setState({ path, dirty, draft: dirty && draft.length < 100_000 ? draft : undefined }).catch(() => {}); }, 500);
  function status() {
    const t = widget.get();
    label.textContent = `${path ?? 'Sem título'}${dirty ? ' •' : ''}`;
    foot.replaceChildren(h('span', null, `${t ? t.split('\n').length : 0} linhas`), h('span', null, `${t.length} caracteres`), h('span', null, dirty ? 'Não salvo' : path ? 'Salvo' : 'Novo'));
    setTitle(`${dirty ? '• ' : ''}${path ? basename(path) : 'Sem título'} — ${name}`)?.catch?.(() => {});
  }
  function changed() {
    const d = widget.get() !== saved;
    const flip = d !== dirty;
    dirty = d;
    if (flip) { persist.cancel(); setState({ path, dirty }).catch(() => {}); }
    persist();
    status();
  }
  async function load(p) {
    const f = await op('filesystem_read', { path: p });
    if (f.encoding !== 'utf8') throw new Error('Este arquivo não é de texto');
    stamp = (await op('filesystem_list', { path: dirname(p) })).items.find((i) => i.path === p)?.modified_at ?? 0;
    path = p;
    saved = f.content;
    dirty = false;
    banner.hidden = true;
    widget.set(f.content, p);
    persist.cancel();
    await setState({ path, dirty: false, draft: undefined });
    status();
  }
  async function save(as) {
    let to = path;
    if (!to || as) {
      to = await pick({ title: 'Salvar como', save: true, start: path ? dirname(path) : '/Documentos', name: path ? basename(path) : `sem-titulo.${ext}` });
      if (!to) return false;
      const there = (await op('filesystem_list', { path: dirname(to) })).items.some((i) => i.path === to);
      if (there && to !== path && !(await confirmBox('Substituir arquivo?', `${to} já existe.`, 'Substituir'))) return false;
    }
    const content = widget.get();
    const r = await op('filesystem_write', { path: to, content });
    stamp = r.modified_at;
    path = to;
    saved = content;
    dirty = widget.get() !== saved;
    banner.hidden = true;
    widget.language?.(path);
    persist.cancel();
    await setState({ path, dirty, draft: undefined });
    status();
    return true;
  }
  const leave = async () => !dirty || (await confirmBox('Descartar alterações?', 'O texto atual não foi salvo.', 'Descartar'));
  bar.append(
    btn('Novo', guard(async () => { if (await leave()) { path = null; saved = ''; widget.set('', null); dirty = false; await setState({ path: null, dirty: false, draft: undefined }); status(); } }), 'flat'),
    btn('Abrir', guard(async () => { if (!(await leave())) return; const p = await pick({ title: 'Abrir arquivo', start: path ? dirname(path) : '/Documentos' }); if (p) await load(p); }), 'flat'),
    btn('Salvar', guard(() => save()), 'flat'), btn('Salvar como', guard(() => save(true)), 'flat'), label,
    ...extra({ save, path: () => path, dirty: () => dirty }));
  body.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); guard(() => save(e.shiftKey))(); } });
  on('fs', guard(async ({ paths }) => {
    if (!path || !paths.includes(path)) return;
    const now = (await op('filesystem_list', { path: dirname(path) })).items.find((i) => i.path === path);
    if (!now || now.modified_at === stamp) return;
    if (dirty) banner.hidden = false; else await load(path);
  }));
  const { draft, dirty: wasDirty } = win.state;
  (async () => {
    if (path) await load(path).catch(async (e) => { await dialog({ title: 'Não foi possível abrir', message: e.message, cancel: null }); path = null; });
    if (wasDirty && draft != null) { widget.set(draft, path); changed(); }
    status();
  })();
  return { update: (w) => { if (w.state.path && w.state.path !== path && !dirty) guard(() => load(w.state.path))(); }, dispose: () => { persist.cancel(); widget.dispose?.(); } };
}
