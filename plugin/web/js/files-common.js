import { op } from './api.js';
import { saveFile } from './platform.js';
import { basename, b64ToBlob, btn, dialog, h, join, menu, dirname, toast } from './util.js';

/** Área de transferência de arquivos, comum a todas as janelas. */
export const clip = { mode: null, paths: [] };
const suffix = (n, i) => { const d = n.lastIndexOf('.'); return d > 0 ? `${n.slice(0, d)} (${i})${n.slice(d)}` : `${n} (${i})`; };

export async function paste(dir) {
  const names = new Set((await op('filesystem_list', { path: dir })).items.map((f) => f.name));
  for (const from of clip.paths) {
    let name = basename(from);
    if (clip.mode === 'cut' && dirname(from) === dir) continue;
    for (let i = 1; names.has(name); i++) name = suffix(basename(from), i);
    names.add(name);
    await op(clip.mode === 'cut' ? 'filesystem_move' : 'filesystem_copy', { from, to: join(dir, name) });
  }
  if (clip.mode === 'cut') clip.paths = [];
}
export async function rename(f) {
  const r = await dialog({ title: 'Renomear', fields: [{ name: 'n', label: 'Novo nome', value: f.name }], ok: 'Renomear' });
  if (r && r.n !== f.name) await op('filesystem_rename', { path: f.path, new_name: r.n });
}
export async function trash(list) {
  for (const f of list) await op('filesystem_delete', { path: f.path });
  toast(list.length > 1 ? `${list.length} itens na lixeira` : `${list[0].name} foi para a lixeira`);
}
export async function download(f) {
  const r = await op('filesystem_read', { path: f.path, encoding: 'base64' });
  await saveFile(b64ToBlob(r.content, 'application/octet-stream'), f.name);
}
export function fileMenu(x, y, sel, dir) {
  const f = sel[0], one = sel.length === 1, file = one && f.type === 'file';
  menu(x, y, [
    one && { label: 'Abrir', run: () => op('desktop_open_file', { path: f.path }) },
    file && { label: 'Abrir no editor', run: () => op('desktop_open_app', { app: 'editor', path: f.path }) },
    file && f.mime?.startsWith('image/') && { label: 'Usar como papel de parede', run: () => op('desktop_customize', { wallpaper: f.path }) },
    one && f.type === 'folder' && { label: 'Instalar como jogo', run: async () => { const g = await op('game_install', { path: f.path }); toast(`${g.name} instalado`); } },
    '-',
    { label: 'Copiar', run: () => { clip.mode = 'copy'; clip.paths = sel.map((s) => s.path); } },
    { label: 'Recortar', run: () => { clip.mode = 'cut'; clip.paths = sel.map((s) => s.path); } },
    one && f.type === 'folder' && { label: 'Colar dentro', off: !clip.paths.length, run: () => paste(f.path) },
    '-',
    one && { label: 'Renomear', run: () => rename(f) },
    file && { label: 'Baixar para o computador', run: () => download(f) },
    one && { label: 'Propriedades', run: () => dialog({ title: f.name, detail: f.path, message: `${f.type === 'folder' ? 'Pasta' : `${f.mime}, ${f.size} bytes`}\nCriado em ${new Date(f.created_at).toLocaleString('pt-BR')}\nModificado em ${new Date(f.modified_at).toLocaleString('pt-BR')}`, cancel: null, ok: 'Fechar' }) },
    { label: 'Excluir', run: () => trash(sel) },
  ]);
}

/** Seletor de arquivo ou destino; devolve o caminho ou null. */
export function pick({ title, save, folder, start = '/Documentos', name = '' }) {
  return new Promise((resolve) => {
    let dir = start;
    const list = h('div', { class: 'scroll', style: { height: '230px', border: '1px solid var(--line)', 'border-radius': '6px' } });
    const where = h('span', { class: 'mono' });
    const input = h('input', { class: 'in', value: name, 'aria-label': 'Nome do arquivo', placeholder: 'Nome do arquivo', required: true });
    const end = (v) => { d.close(); d.remove(); resolve(v); };
    const go = async (p) => {
      try { const r = await op('filesystem_list', { path: p }); dir = r.path; where.textContent = dir;
        list.replaceChildren(h('div', { class: 'stack', style: { gap: 0, padding: '4px' } }, dir !== '/' && btn('↑ Pasta acima', () => go(dirname(dir)), 'flat', { style: { 'justify-content': 'start' } }),
          r.items.filter((f) => !folder || f.type === 'folder').map((f) => btn(`${f.type === 'folder' ? '📁' : '📄'} ${f.name}`, () => (f.type === 'folder' ? go(f.path) : save ? (input.value = f.name) : end(f.path)), 'flat', { style: { 'justify-content': 'start' } }))));
      } catch (e) { if (p !== '/') go('/'); else toast('Não foi possível listar', e.message, 'err'); }
    };
    const d = h('dialog', { 'aria-label': title }, h('form', { method: 'dialog', onsubmit: (e) => { e.preventDefault(); if (folder) end(dir); else if (save) end(join(dir, input.value.trim())); } }, h('h2', null, title), where, list, save && input, h('div', { class: 'acts' }, btn('Cancelar', () => end(null)), (save || folder) && h('button', { class: 'btn pri' }, folder ? 'Usar esta pasta' : 'Salvar aqui'))));
    d.addEventListener('cancel', (e) => { e.preventDefault(); end(null); });
    document.body.append(d);
    d.showModal();
    go(dir);
  });
}
