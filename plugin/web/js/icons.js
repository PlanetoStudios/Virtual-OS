import { h, svg } from './util.js';

const G = {
  files: ['#c98a2b', '<path d="M3 7a2 2 0 0 1 2-2h4l2 2.500h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'],
  browser: ['#2f7f8f', '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3.500 3 3.500 15 0 18M12 3c-3.500 3-3.500 15 0 18"/>'],
  email: ['#b5533c', '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.500 7 8.500 6 8.500-6"/>'],
  editor: ['#4b5f9e', '<path d="m8 7-5 5 5 5M16 7l5 5-5 5M13.500 5l-3 14"/>'],
  terminal: ['#24393a', '<path d="m5 7 5 5-5 5M12.500 17H19"/>'],
  calculator: ['#6a7d46', '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8.500 7.500h7M8.500 12h.01M12 12h.01M15.500 12h.01M8.500 16.500h.01M12 16.500h.01M15.500 16.500h.01"/>'],
  notepad: ['#a3763f', '<path d="M6 3h9l4 4v14H6zM9 10h7M9 14h7M9 18h4"/>'],
  taskmanager: ['#43766a', '<path d="M3 13h4l2.500-7 4.500 12 2.500-7H21"/>'],
  games: ['#8c4568', '<path d="M7 8h10a4.500 4.500 0 0 1 4.400 5.500l-.6 2.500a2.600 2.600 0 0 1-4.600 1L15 15.500H9L7.800 17a2.600 2.600 0 0 1-4.600-1l-.6-2.500A4.500 4.500 0 0 1 7 8zM8 10.500v3M6.500 12h3M16 11h.01M17.800 13h.01"/>'],
  settings: ['#5e6b6b', '<path d="M4 7h9M17 7h3M4 17h3M11 17h9M4 12h3M11 12h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="9" cy="17" r="2"/>'],
  projects: ['#7a5d3a', '<rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="10" rx="1"/><rect x="17" y="4" width="4" height="13" rx="1"/>'],
  store: ['#3f6c86', '<path d="M5 9h14l-1 11H6zM9 9V7a3 3 0 0 1 6 0v2"/>'],
  modeler2d: ['#a34f6d', '<path d="M4 20l1-4.500L15.500 5a2 2 0 0 1 3 0l.5.500a2 2 0 0 1 0 3L8.500 19zM13.500 7l3.500 3.500M13 20h7"/>'],
  modeler3d: ['#4a6fa5', '<path d="M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9"/>'],
  viewer: ['#5d7a5a', '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 17 5-5 4 4 3-3 4 4"/><circle cx="15.500" cy="9.500" r="1.200"/>'],
};
/** Ícone de app nativo (traço) ou de pacote (emoji sobre a cor do manifesto). */
export function appIcon(app, px = 44) {
  const g = G[app.id ?? app];
  if (g) return h('span', { class: 'aicon', style: { '--s': `${px}px`, '--c': g[0] } }, svg(`<svg viewBox="0 0 24 24" aria-hidden="true">${g[1]}</svg>`));
  return h('span', { class: 'aicon', style: { '--s': `${px}px`, '--c': app.color ?? '#5e6b6b' }, 'aria-hidden': 'true' }, app.icon ?? '📦');
}
const KIND = { '2d': '#a34f6d', '3d': '#4a6fa5', html: '#d9713f', htm: '#d9713f', css: '#4b7fc4', js: '#d6a429', mjs: '#d6a429', json: '#8a9a3c', md: '#6d8f8c', png: '#7d9e56', jpg: '#7d9e56', jpeg: '#7d9e56', gif: '#7d9e56', svg: '#7d9e56', webp: '#7d9e56', mp3: '#a0608a', wav: '#a0608a', ogg: '#a0608a', mp4: '#a0608a', py: '#4b7fc4' };
export function fileIcon(f) {
  if (f.type === 'folder') return h('span', { class: 'fic' }, svg('<svg viewBox="0 0 44 44" aria-hidden="true"><path d="M4 12a4 4 0 0 1 4-4h9l4 5h15a4 4 0 0 1 4 4v16a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z" fill="#c98a2b"/><path d="M4 18h36v15a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z" fill="#e9b35c"/></svg>'));
  const ext = /\.modelo([23]d)\.json$/i.exec(f.name)?.[1].toLowerCase() ?? (f.name.includes('.') ? f.name.split('.').pop().toLowerCase() : '');
  const el = svg(`<svg viewBox="0 0 44 44" aria-hidden="true"><path d="M9 3h18l9 9v26a3 3 0 0 1-3 3H9a0 0 0 0 1 0 0V6a3 3 0 0 1 0-3z" fill="#f3eee2" stroke="#b9b19d"/><path d="M27 3v9h9" fill="#d8d0bd" stroke="#b9b19d"/><rect x="5" y="22" width="28" height="12" rx="2" fill="${KIND[ext] ?? '#76847f'}"/><text x="19" y="31" text-anchor="middle" font-size="8.500" font-weight="700" fill="#fff" font-family="system-ui"></text></svg>`);
  el.querySelector('text').textContent = (ext || 'arq').slice(0, 5).toUpperCase();
  return h('span', { class: 'fic' }, el);
}
export const BELL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.500 2h-15zM10 21h4"/></svg>';
export const CTRL = { min: '<svg viewBox="0 0 12 12"><path d="M1 9h10"/></svg>', max: '<svg viewBox="0 0 12 12"><rect x="1.500" y="1.500" width="9" height="9"/></svg>', x: '<svg viewBox="0 0 12 12"><path d="m1.500 1.500 9 9M10.500 1.500l-9 9"/></svg>' };
