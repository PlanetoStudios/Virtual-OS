import { op } from '../api.js';
import { appIcon } from '../icons.js';
import { btn, dialog, guard, h, toast } from '../util.js';

export default function games({ body, on }) {
  const main = h('div', { class: 'scroll pad stack' });
  body.append(h('div', { class: 'bar' }, h('span', { class: 'grow muted' }, 'Biblioteca'), btn('Instalar de uma pasta', guard(async () => {
    const r = await dialog({ title: 'Instalar jogo de uma pasta', message: 'A pasta precisa ter um index.html.', fields: [{ name: 'path', label: 'Pasta virtual', value: '/Projetos/' }, { name: 'name', label: 'Nome do jogo', required: false }], ok: 'Instalar' });
    if (r) { const g = await op('game_install', { path: r.path, ...(r.name && { name: r.name }) }); toast(`${g.name} instalado`); }
  })), btn('Ver catálogo', guard(async () => { await op('desktop_open_app', { app: 'store' }); }), 'flat')), main);
  async function draw() {
    const r = await op('game_list');
    const run = new Set(r.running.map((x) => x.game_id));
    main.replaceChildren(r.installed.length ? h('div', { class: 'cards' }, r.installed.map((g) => h('div', { class: 'card' }, appIcon(g, 54), h('div', null, h('h3', null, g.name), h('p', null, g.description), g.has_save && h('p', null, 'Progresso salvo')),
      h('div', { class: 'acts' }, run.has(g.id) ? btn('Encerrar', guard(() => op('game_stop', { game_id: g.id }))) : btn('Jogar', guard(() => op('game_launch', { game_id: g.id })), 'pri'), btn('Arquivos', guard(() => op('desktop_open_app', { app: 'files', path: g.path })), 'flat'),
        btn('Desinstalar', guard(async () => {
          const c = await dialog({ title: `Desinstalar ${g.name}?`, message: 'Os arquivos vão para a lixeira.', fields: [{ name: 'saves', label: 'Progresso salvo', options: [['keep', 'Manter para uma próxima instalação'], ['drop', 'Apagar definitivamente']] }], ok: 'Desinstalar', danger: true });
          if (c) await op('game_uninstall', { game_id: g.id, delete_saves: c.saves === 'drop' });
        }), 'flat bad'))))) : h('div', { class: 'empty' }, h('p', null, 'Nenhum jogo instalado.'), h('p', null, 'Veja o catálogo ou peça um jogo novo ao Claude.')));
  }
  on('apps_changed', guard(draw));
  on('window', guard(draw));
  on('window_closed', guard(draw));
  guard(draw)();
}
