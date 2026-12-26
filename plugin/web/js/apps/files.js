import { op } from '../api.js';
import { fileIcon } from '../icons.js';
import { clip, fileMenu, paste, rename, trash } from '../files-common.js';
import { basename, btn, confirmBox, dialog, dirname, fileToB64, guard, h, join, menu, size, toast, when } from '../util.js';

const PLACES = [['/', '🖥️', 'Disco'], ['/Área de Trabalho', '📌', 'Área de Trabalho'], ['/Documentos', '📄', 'Documentos'], ['/Projetos', '🧩', 'Projetos'], ['/Jogos', '🎮', 'Jogos'], ['/Imagens', '🖼️', 'Imagens'], ['/Downloads', '⬇️', 'Downloads']];

export default function files({ body, win, on, setState, setTitle }) {
  let path = win.state.path ?? '/', view = win.state.view ?? 'grid', items = [], sel = new Set(), query = '', back = [], anchor = null, seq = 0;
  const side = h('div', { class: 'side' });
  const crumbs = h('div', { class: 'crumbs' });
  const grid = h('div', { class: 'files', tabindex: '0', 'aria-label': 'Itens da pasta' });
  const foot = h('div', { class: 'status' });
  const search = h('input', { class: 'in', type: 'search', placeholder: 'Pesquisar', 'aria-label': 'Pesquisar arquivos', style: { width: '150px' }, onkeydown: (e) => { if (e.key === 'Enter') { query = search.value.trim(); draw(); } }, oninput: () => { if (!search.value && query) { query = ''; draw(); } } });
  const bBack = btn('←', () => { if (back.length) { path = back.pop(); query = search.value = ''; draw(true); } }, 'flat', { title: 'Voltar', 'aria-label': 'Voltar' });
  const bUp = btn('↑', () => go(dirname(path)), 'flat', { title: 'Pasta acima', 'aria-label': 'Pasta acima' });
  const upload = h('input', { type: 'file', multiple: true, hidden: true, onchange: guard(async () => { await send(upload.files); upload.value = ''; }) });
  const actions = h('div', { class: 'row', style: { gap: '4px' } });
  const isTrash = () => path === '#lixeira';
  body.append(h('div', { class: 'bar' }, bBack, bUp, crumbs, search, btn('▦', () => { view = view === 'grid' ? 'list' : 'grid'; setState({ view }); paint(); }, 'flat', { title: 'Alternar grade e lista', 'aria-label': 'Alternar grade e lista' })), h('div', { class: 'bar' }, actions), h('div', { class: 'split' }, side, h('div', { class: 'main' }, h('div', { class: 'scroll' }, grid), foot)), upload);

  async function send(list) {
    for (const f of list) {
      if (f.size > 10 * 1048576) { toast('Arquivo grande demais', `${f.name} passa do limite de 10 MB`, 'err'); continue; }
      await op('filesystem_write', { path: join(path, f.name), content: await fileToB64(f), encoding: 'base64' });
    }
  }
  function go(p) { if (p === path) return; back.push(path); path = p; query = search.value = ''; draw(true); }
  async function draw(moved) {
    const my = ++seq;
    if (moved) { sel.clear(); if (!isTrash()) setState({ path }).catch(() => {}); setTitle(isTrash() ? 'Lixeira' : `${basename(path)} — Arquivos`)?.catch(() => {}); }
    try {
      const r = isTrash() ? (await op('filesystem_trash_list')).items.map((t) => ({ ...t, path: String(t.trash_id), modified_at: t.trashed_at })) : query ? (await op('filesystem_search', { query, path, content: true })).results : (await op('filesystem_list', { path })).items;
      if (my !== seq) return;
      items = r;
    } catch (e) {
      if (my !== seq) return;
      if (e.code === 'not_found' && path !== '/') { path = dirname(path); return draw(true); }
      toast('Não foi possível abrir a pasta', e.message, 'err');
      items = [];
    }
    for (const p of sel) if (!items.some((i) => i.path === p)) sel.delete(p);
    paint();
  }
  const chosen = () => items.filter((i) => sel.has(i.path));
  const open = (f) => (isTrash() ? null : f.type === 'folder' ? go(f.path) : op('desktop_open_file', { path: f.path }));
  const purge = async (f) => { if (await confirmBox('Apagar definitivamente?', f ? `${f.name} não poderá ser recuperado.` : 'Todos os itens da lixeira serão apagados e não poderão ser recuperados.', 'Apagar')) { await op('filesystem_empty_trash', f ? { trash_id: f.trash_id } : {}); draw(); } };
  const create = async (kind) => {
    const r = await dialog({ title: kind === 'dir' ? 'Nova pasta' : 'Novo arquivo', fields: [{ name: 'n', label: 'Nome', value: kind === 'dir' ? 'Nova pasta' : 'novo.txt' }], ok: 'Criar' });
    if (!r) return;
    const p = join(path, r.n.trim());
    if (items.some((i) => i.name === r.n.trim())) throw new Error('Já existe um item com esse nome');
    await op(kind === 'dir' ? 'filesystem_create_folder' : 'filesystem_write', kind === 'dir' ? { path: p } : { path: p, content: '' });
  };
  function paint() {
    side.replaceChildren(...PLACES.map(([p, i, n]) => h('button', { class: p === path ? 'on' : '', title: n, onclick: () => go(p) }, i, h('span', { class: 'lbl' }, n))), h('button', { class: isTrash() ? 'on' : '', title: 'Lixeira', onclick: () => go('#lixeira') }, '🗑️', h('span', { class: 'lbl' }, 'Lixeira')));
    const parts = isTrash() ? [] : path.split('/').filter(Boolean);
    crumbs.replaceChildren(h('button', { onclick: () => go(isTrash() ? '#lixeira' : '/') }, isTrash() ? 'Lixeira' : 'Disco'), ...parts.flatMap((n, i) => ['›', h('button', { onclick: () => go('/' + parts.slice(0, i + 1).join('/')) }, n)]));
    bBack.disabled = !back.length;
    bUp.disabled = path === '/' || isTrash();
    search.hidden = isTrash();
    const c = chosen();
    actions.replaceChildren(...(isTrash() ? [
      btn('Restaurar', guard(async () => { for (const f of c) await op('filesystem_restore', { trash_id: f.trash_id }); draw(); }), 'flat', { disabled: !c.length }),
      btn('Apagar', guard(() => purge(c[0])), 'flat bad', { disabled: c.length !== 1 }), btn('Esvaziar lixeira', guard(() => purge()), 'flat bad', { disabled: !items.length }),
    ] : [
      btn('Nova pasta', guard(() => create('dir')), 'flat'), btn('Novo arquivo', guard(() => create('file')), 'flat'), btn('Enviar do computador', () => upload.click(), 'flat'),
      clip.paths.length > 0 && btn(`Colar (${clip.paths.length})`, guard(async () => { await paste(path); draw(); }), 'flat'),
      c.length > 0 && btn('Copiar', () => { clip.mode = 'copy'; clip.paths = c.map((f) => f.path); paint(); }, 'flat'), c.length > 0 && btn('Recortar', () => { clip.mode = 'cut'; clip.paths = c.map((f) => f.path); paint(); }, 'flat'),
      c.length === 1 && btn('Renomear', guard(() => rename(c[0])), 'flat'), c.length > 0 && btn('Excluir', guard(() => trash(c)), 'flat bad'),
    ]).filter(Boolean));
    grid.className = `files ${view === 'list' ? 'list' : ''}`;
    grid.replaceChildren(...items.map((f, i) => {
      const el = h('div', { class: `file ${sel.has(f.path) ? 'sel' : ''} ${clip.mode === 'cut' && clip.paths.includes(f.path) ? 'cut' : ''}`, title: query ? `${f.path}${f.snippet ? `\nLinha ${f.line}: ${f.snippet}` : ''}` : (f.original_path ?? f.name), draggable: !isTrash(),
        onclick: (e) => { if (e.shiftKey && anchor !== null) { const [a, b] = [anchor, i].sort((x, y) => x - y); items.slice(a, b + 1).forEach((x) => sel.add(x.path)); } else { if (!e.ctrlKey && !e.metaKey) { sel.clear(); sel.add(f.path); } else if (!sel.delete(f.path)) sel.add(f.path); anchor = i; } mark(); },
        ondblclick: guard(() => open(f)), oncontextmenu: (e) => { e.preventDefault(); e.stopPropagation(); if (!sel.has(f.path)) { sel.clear(); sel.add(f.path); mark(); } if (isTrash()) menu(e.clientX, e.clientY, [{ label: 'Restaurar', run: async () => { await op('filesystem_restore', { trash_id: f.trash_id }); draw(); } }, { label: 'Apagar definitivamente', run: () => purge(f) }]); else fileMenu(e.clientX, e.clientY, chosen(), path); },
        ondragstart: (e) => { if (!sel.has(f.path)) { sel.clear(); sel.add(f.path); mark(); } e.dataTransfer.setData('application/x-planeto', JSON.stringify([...sel])); },
        ...(f.type === 'folder' && !isTrash() && { ondragover: (e) => { e.preventDefault(); el.classList.add('drop'); }, ondragleave: () => el.classList.remove('drop'), ondrop: (e) => { e.stopPropagation(); drop(e, f.path); } }) },
      fileIcon(f), h('span', null, query ? f.path : f.name), h('span', { class: 'meta small' }, f.type === 'folder' ? '' : size(f.size)), h('span', { class: 'meta small' }, when(f.modified_at)));
      return el;
    }));
    if (!items.length) grid.append(h('div', { class: 'empty', style: { 'grid-column': '1/-1' } }, query ? `Nada encontrado para “${query}”` : isTrash() ? 'A lixeira está vazia' : 'Esta pasta está vazia. Crie um arquivo ou arraste algo para cá.'));
    foot.textContent = `${items.length} ${items.length === 1 ? 'item' : 'itens'}${sel.size ? `, ${sel.size} selecionado${sel.size > 1 ? 's' : ''}` : ''}`;
  }
  // Atualiza a seleção sem recriar os elementos, para o duplo clique funcionar.
  let act;
  function mark() {
    [...grid.children].forEach((el, i) => el.classList.toggle('sel', !!items[i] && sel.has(items[i].path)));
    clearTimeout(act);
    act = setTimeout(paint, 350);
  }
  const drop = guard(async (e, dest) => {
    e.preventDefault();
    const own = e.dataTransfer.getData('application/x-planeto');
    if (own) { for (const p of JSON.parse(own)) if (dirname(p) !== dest && p !== dest) await op('filesystem_move', { from: p, to: join(dest, basename(p)) }); }
    else if (e.dataTransfer.files.length) await send(e.dataTransfer.files);
  });
  grid.addEventListener('dragover', (e) => e.preventDefault());
  grid.addEventListener('drop', (e) => { if (!isTrash() && !query) drop(e, path); });
  grid.addEventListener('click', (e) => { if (e.target === grid && sel.size) { sel.clear(); paint(); } });
  grid.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!isTrash()) menu(e.clientX, e.clientY, [{ label: 'Nova pasta', run: () => create('dir') }, { label: 'Novo arquivo', run: () => create('file') }, { label: 'Colar', off: !clip.paths.length, run: () => paste(path) }, '-', { label: 'Selecionar tudo', run: () => { items.forEach((i) => sel.add(i.path)); paint(); } }]); });
  grid.addEventListener('keydown', guard(async (e) => {
    const c = chosen(), k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
    const i = items.findIndex((x) => sel.has(x.path));
    if (k === 'arrowright' || k === 'arrowdown' || k === 'arrowleft' || k === 'arrowup') { e.preventDefault(); const n = items[Math.max(0, Math.min(items.length - 1, i + (/right|down/.test(k) ? 1 : -1)))]; if (n) { sel.clear(); sel.add(n.path); mark(); } }
    else if (k === 'enter' && c[0]) await open(c[0]);
    else if (k === 'delete' && c.length && !isTrash()) await trash(c);
    else if (k === 'f2' && c.length === 1 && !isTrash()) await rename(c[0]);
    else if (k === 'backspace' && !bUp.disabled) go(dirname(path));
    else if (ctrl && k === 'a') { e.preventDefault(); items.forEach((x) => sel.add(x.path)); paint(); }
    else if (ctrl && (k === 'c' || k === 'x') && c.length && !isTrash()) { clip.mode = k === 'c' ? 'copy' : 'cut'; clip.paths = c.map((f) => f.path); paint(); }
    else if (ctrl && k === 'v' && clip.paths.length && !isTrash()) await paste(path);
  }));
  on('fs', ({ paths }) => { if (query || paths.includes(path) || isTrash()) draw(); });
  draw(true);
  return { update: (w) => { if (w.state.path && w.state.path !== path && !isTrash()) go(w.state.path); } };
}
