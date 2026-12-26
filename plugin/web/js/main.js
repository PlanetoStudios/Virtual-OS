import { fire, isScreen, listen, login, on, op } from './api.js';
import { appIcon, BELL, fileIcon } from './icons.js';
import * as wm from './wm.js';
import { b64ToBlob, btn, confirmBox, dialog, guard, h, join, menu, svg, toast, when } from './util.js';
import { paperUrl, WALLPAPERS } from './wallpapers.js';
import { edition } from './platform.js';
import { setContentPort } from './webview.js';
import { fileMenu } from './files-common.js';

const $ = (id) => document.getElementById(id);
export const S = { settings: {}, apps: [], games: [], notifications: [], approvals: [], role: null };
const VIEWER = { id: 'viewer', name: 'Visualizador' };
const meta = (id) => S.apps.find((a) => a.id === id) ?? S.games.find((g) => g.id === id) ?? (id === 'viewer' ? VIEWER : { id, name: id });
const app = (f) => () => import(`./apps/${f}.js`);
wm.setup({
  meta, changed: () => renderTasks(),
  loaders: { files: app('files'), browser: app('browser'), terminal: app('terminal'), settings: app('settings'), store: app('store'), taskmanager: app('taskmanager'), email: app('email'), editor: app('editor'), notepad: app('notepad'), calculator: app('calculator'), games: app('games'), modeler2d: app('modeler2d'), modeler3d: app('modeler3d'), projects: app('projects'), viewer: app('viewer'), package: app('package') },
});
export const openApp = (id) => op(S.games.some((g) => g.id === id) ? 'game_launch' : 'desktop_open_app', S.games.some((g) => g.id === id) ? { game_id: id } : { app: id });

// ── Aparência ──
let paperBlob;
async function applySettings(s) {
  S.settings = s;
  document.documentElement.dataset.theme = s.theme;
  document.documentElement.dataset.accent = s.accent;
  tick();
  const d = $('desktop');
  if (s.wallpaper in WALLPAPERS) d.style.backgroundImage = paperUrl(s.wallpaper);
  else {
    try {
      const f = await op('filesystem_read', { path: s.wallpaper, encoding: 'base64' });
      URL.revokeObjectURL(paperBlob);
      paperBlob = URL.createObjectURL(b64ToBlob(f.content, f.mime));
      d.style.backgroundImage = `url("${paperBlob}")`;
    } catch { d.style.backgroundImage = paperUrl('horizonte'); }
  }
}

// ── Ícones da área de trabalho ──
const DESK = '/Área de Trabalho';
const PINNED = ['files', 'browser', 'email', 'editor', 'terminal', 'games', 'modeler2d', 'modeler3d', 'projects', 'store', 'settings'];
async function renderIcons() {
  const files = await op('filesystem_list', { path: DESK }).then((r) => r.items, () => []);
  const make = (icon, name, open, ctx) => {
    const b = h('button', { class: 'dicon', title: name, ondblclick: guard(open), oncontextmenu: ctx,
      onclick: (e) => { document.querySelectorAll('.dicon.sel').forEach((x) => x.classList.remove('sel')); b.classList.add('sel'); if (innerWidth <= 760 || e.pointerType === 'touch') guard(open)(); },
      onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); guard(open)(); } } }, icon, h('span', null, name));
    return b;
  };
  $('icons').replaceChildren(
    ...PINNED.filter((id) => S.apps.some((a) => a.id === id)).map((id) => make(appIcon(id), meta(id).name, () => openApp(id), (e) => { e.preventDefault(); e.stopPropagation(); menu(e.clientX, e.clientY, [{ label: 'Abrir', run: () => openApp(id) }]); })),
    ...S.games.map((g) => make(appIcon(g), g.name, () => openApp(g.id), (e) => { e.preventDefault(); e.stopPropagation(); menu(e.clientX, e.clientY, [{ label: 'Jogar', run: () => openApp(g.id) }, { label: 'Abrir pasta do jogo', run: () => op('desktop_open_app', { app: 'files', path: g.path }) }]); })),
    ...files.map((f) => make(fileIcon(f), f.name, () => op('desktop_open_file', { path: f.path }), (e) => { e.preventDefault(); e.stopPropagation(); fileMenu(e.clientX, e.clientY, [f], DESK); })));
}
$('icons').addEventListener('click', (e) => { if (e.target === $('icons')) document.querySelectorAll('.dicon.sel').forEach((x) => x.classList.remove('sel')); });
$('icons').addEventListener('contextmenu', (e) => {
  e.preventDefault();
  menu(e.clientX, e.clientY, [
    { label: 'Nova pasta', run: async () => { const r = await dialog({ title: 'Nova pasta', fields: [{ name: 'n', label: 'Nome', value: 'Nova pasta' }], ok: 'Criar' }); if (r) await op('filesystem_create_folder', { path: join(DESK, r.n) }); } },
    { label: 'Abrir terminal', run: () => openApp('terminal') }, '-',
    { label: S.settings.theme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro', run: () => op('desktop_customize', { theme: S.settings.theme === 'dark' ? 'light' : 'dark' }) },
    { label: 'Personalizar…', run: () => openApp('settings') },
  ]);
});

// ── Barra de tarefas ──
const tasks = h('div', { class: 'tasks' });
const clock = h('button', { class: 'clock', title: 'Data e hora', onclick: () => toggle('notes') });
const badge = h('b', { hidden: true });
const bell = h('button', { class: 'bell', 'aria-label': 'Notificações', onclick: () => toggle('notes') }, svg(BELL), badge);
const start = h('button', { class: 'start', 'aria-label': 'Menu iniciar', 'aria-expanded': 'false', onclick: () => toggle('startmenu') }, h('img', { src: 'css/icon.svg', alt: '' }));
$('taskbar').append(start, tasks, h('div', { class: 'tray' }, bell, clock));
function renderTasks() {
  const a = wm.active();
  tasks.replaceChildren(...[...wm.wins.values()].sort((p, q) => p.data.opened_at - q.data.opened_at).map((v) => h('button', {
    class: `task ${v === a ? 'on' : ''}`, title: v.data.title, onclick: guard(() => (v === wm.active() ? wm.minimize(v.data.id) : wm.focusWin(v.data.id))),
    onauxclick: (e) => e.button === 1 && guard(() => wm.closeWin(v.data.id))(),
    oncontextmenu: (e) => { e.preventDefault(); menu(e.clientX, e.clientY - 90, [{ label: 'Restaurar', run: () => wm.focusWin(v.data.id) }, { label: 'Minimizar', run: () => wm.minimize(v.data.id) }, '-', { label: 'Fechar', run: () => wm.closeWin(v.data.id) }]); },
  }, appIcon(meta(v.data.app), 26), h('span', null, v.data.title))));
}
function tick() {
  const n = new Date();
  clock.replaceChildren(n.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', hour12: S.settings.clock24 === false }), h('br'), n.toLocaleDateString('pt-BR'));
}
setInterval(tick, 5000);

// ── Menu iniciar e notificações ──
let fly = null;
function closeFly() { fly?.remove(); fly = null; start.setAttribute('aria-expanded', 'false'); }
function toggle(id) {
  const same = fly?.id === id;
  closeFly();
  if (same) return;
  fly = id === 'notes' ? notesPanel() : startMenu();
  document.body.append(fly);
  if (id === 'startmenu') { start.setAttribute('aria-expanded', 'true'); if (innerWidth > 760) fly.querySelector('input').focus(); }
}
addEventListener('pointerdown', (e) => { if (fly && !fly.contains(e.target) && !$('taskbar').contains(e.target) && !e.target.closest('dialog,.menu')) closeFly(); });
addEventListener('keydown', (e) => {
  if (e.altKey && e.code === 'Space') { e.preventDefault(); toggle('startmenu'); } else if (e.key === 'Escape' && fly) closeFly();
});
function startMenu() {
  const grid = h('div', { class: 'apps' });
  const draw = (q = '') => {
    const l = [...S.apps, ...S.games].filter((a) => a.name.toLowerCase().includes(q.toLowerCase()));
    grid.replaceChildren(...l.map((a) => h('button', { onclick: guard(async () => { closeFly(); await openApp(a.id); }) }, appIcon(a, 42), a.name)));
    if (!l.length) grid.append(h('p', { class: 'muted', style: { 'grid-column': '1/-1', padding: '12px' } }, 'Nenhum aplicativo com esse nome.'));
  };
  draw();
  return h('div', { id: 'startmenu', class: 'flyout' },
    h('input', { class: 'in', type: 'search', placeholder: 'Buscar aplicativos', 'aria-label': 'Buscar aplicativos', oninput: (e) => draw(e.target.value), onkeydown: (e) => e.key === 'Enter' && grid.querySelector('button')?.click() }),
    grid,
    h('footer', null, h('strong', null, S.settings.username), S.role === 'user' && !edition && btn('Desligar', guard(async () => { closeFly(); if (await confirmBox('Desligar o Planeto?', 'Os arquivos e as janelas abertas ficam salvos. O Claude pode ligar de novo quando precisar.', 'Desligar', false)) await op('system_shutdown'); }), 'flat')));
}
function notesPanel() {
  const list = h('div', { class: 'list' }, S.notifications.map((n) => h('div', { class: 'note' }, h('strong', null, n.title), n.body && h('p', null, n.body), h('small', null, when(n.ts)))));
  if (!S.notifications.length) list.append(h('div', { class: 'empty' }, 'Nenhuma notificação'));
  if (S.notifications.some((n) => !n.read)) op('notifications_read').catch(() => {});
  return h('div', { id: 'notes', class: 'flyout' }, h('header', null, h('h3', null, 'Notificações'), btn('Limpar', guard(() => op('notifications_read', { clear: true })), 'flat', { disabled: !S.notifications.length })), list);
}
function renderBadge() {
  const n = S.notifications.filter((x) => !x.read).length;
  badge.hidden = !n;
  badge.textContent = n > 99 ? '99+' : n;
}

// ── Confirmações pedidas pelo Claude ──
const showing = new Map();
const why = (a) => (/permanent=true|delete_saves=true/.test(a.detail) || a.op === 'filesystem_empty_trash' ? 'Esta ação apaga dados e não pode ser desfeita.' : /external$/.test(a.op) ? 'Esta ação usa a sua conta de email real.' : 'Suas permissões pedem uma confirmação antes desta operação.');
async function ask(a) {
  if (S.role !== 'user' || showing.has(a.id)) return;
  showing.set(a.id, true);
  const r = await dialog({ title: 'O Claude pede a sua confirmação', message: `${a.title}\n${why(a)}`, detail: a.detail || a.op, ok: 'Permitir', cancel: 'Recusar' });
  try {
    const d = await op('approval_decide', { approval_id: a.id, approve: !!r });
    if (d.status === 'erro') toast('A ação falhou', d.result?.error, 'err');
  } catch (e) { toast('Não foi possível responder', e.message, 'err'); }
  showing.delete(a.id);
}

// ── Sincronização com o servidor ──
async function sync() {
  const s = await op('state_get');
  Object.assign(S, { role: s.role, apps: s.apps, games: s.games, notifications: s.notifications, approvals: s.approvals, bookmarks: s.bookmarks });
  setContentPort(s.content_port);
  await applySettings(s.settings);
  const ids = new Set(s.windows.map((w) => w.id));
  for (const id of [...wm.wins.keys()]) if (!ids.has(id)) wm.remove(id);
  s.windows.forEach(wm.apply);
  await renderIcons();
  renderBadge();
  renderTasks();
  $('boot').hidden = true;
  $('offline').hidden = true;
  $('desktop').hidden = $('taskbar').hidden = false;
  wm.wins.forEach((v) => wm.apply(v.data)); // reposiciona agora que a área tem tamanho
  s.approvals.forEach(ask);
  fire('sync');
}
on('window', wm.apply);
on('window_closed', ({ id }) => wm.remove(id));
on('settings', applySettings);
on('apps', async () => { const s = await op('state_get'); S.apps = s.apps; S.games = s.games; renderIcons(); renderTasks(); wm.refreshIcons(); fire('apps_changed'); });
on('fs', ({ paths }) => { if (paths.includes(DESK)) renderIcons(); });
on('notification', (n) => { S.notifications.unshift(n); renderBadge(); if (!S.settings.reduce_notifications) toast(n.title, n.body); });
on('notifications', (l) => { S.notifications = l; renderBadge(); if (fly?.id === 'notes') { fly.remove(); fly = notesPanel(); document.body.append(fly); } });
on('bookmarks', (b) => { S.bookmarks = b; });
on('approval', ask);

function boot(...msg) { $('boot').hidden = false; $('boot-msg').replaceChildren(...msg); }
const locked = () => boot('Este navegador não está autorizado. Gere um link de acesso no terminal do seu computador:', h('br'), h('br'), h('code', null, 'node plugin/dist/cli.mjs open'), h('br'), h('br'), 'ou peça ao Claude: “abra o desktop do Planeto”.');
try {
  if (!(await login())) locked();
  else listen({ up: sync, down: (unauth) => { if (unauth) return locked(); $('offline').hidden = false; } });
} catch (e) { boot(`O servidor não respondeu: ${e.message}`); }
if (isScreen) document.documentElement.dataset.screen = '1';
