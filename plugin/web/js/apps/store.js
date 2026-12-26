import { op } from '../api.js';
import { appIcon } from '../icons.js';
import { btn, confirmBox, guard, h, toast } from '../util.js';

export default function store({ body, on, win, setState }) {
  let tab = win.state.tab ?? 'apps';
  const side = h('div', { class: 'side words' }), main = h('div', { class: 'scroll pad stack' });
  body.append(h('div', { class: 'split words' }, side, main));
  const card = (a, ...acts) => h('div', { class: 'card' }, appIcon(a, 46), h('div', null, h('h3', null, a.name), h('p', null, a.description)), h('div', { class: 'acts' }, acts));
  const sec = (t, l) => l.length > 0 && h('section', { class: 'stack' }, h('h2', null, t), h('div', { class: 'cards' }, l));
  async function draw() {
    side.replaceChildren(...[['apps', 'Aplicativos'], ['games', 'Jogos']].map(([k, n]) => h('button', { class: k === tab ? 'on' : '', onclick: () => { tab = k; setState({ tab }).catch(() => {}); draw(); } }, h('span', { class: 'lbl' }, n))));
    const game = tab === 'games';
    const r = await op(game ? 'game_list' : 'desktop_list_apps');
    const key = game ? 'game_id' : 'app_id', px = game ? 'game' : 'app';
    const inst = guard(async (a) => { await op(`${px}_install`, { [key]: a.id }); toast(`${a.name} instalado`); });
    const uni = guard(async (a) => { if (await confirmBox(`Desinstalar ${a.name}?`, a.builtin ? 'Você pode instalar de novo pela loja.' : 'Os arquivos vão para a lixeira e o progresso salvo é mantido.', 'Desinstalar')) await op(`${px}_uninstall`, { [key]: a.id }); });
    const launch = guard((a) => op(game ? 'game_launch' : 'desktop_open_app', game ? { game_id: a.id } : { app: a.id }));
    main.replaceChildren(...[
      sec('Disponíveis', (game ? r.catalog : r.available).map((a) => card(a, btn('Instalar', () => inst(a), 'pri')))),
      sec('Instalados', r.installed.map((a) => card(a, btn(game ? 'Jogar' : 'Abrir', () => launch(a)), a.essential ? h('span', { class: 'muted small', style: { 'align-self': 'center' } }, 'Essencial') : btn('Desinstalar', () => uni(a), 'flat bad')))),
    ].filter(Boolean));
  }
  on('apps_changed', guard(draw));
  guard(draw)();
}
