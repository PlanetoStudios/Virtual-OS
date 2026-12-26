import { op } from '../api.js';
import { btn, guard, h, size, when } from '../util.js';
import { closeWin } from '../wm.js';

export default function tm({ body, on, setState, win }) {
  let tab = win.state.tab ?? 'proc', timer;
  const side = h('div', { class: 'side words' }), main = h('div', { class: 'scroll' });
  body.append(h('div', { class: 'split words' }, side, main));
  const TABS = { proc: ['Processos', procs], perf: ['Recursos', perf], log: ['Atividades', log] };
  async function procs() {
    const l = await op('system_processes');
    main.replaceChildren(h('table', null, h('thead', null, h('tr', null, ['Nome', 'Tipo', 'Aberto em', ''].map((x) => h('th', null, x)))), h('tbody', null, l.map((p) => h('tr', null, h('td', null, p.name), h('td', null, p.kind), h('td', { class: 'num' }, when(p.started)), h('td', null, btn('Encerrar', guard(async () => { if (p.kind === 'janela') await closeWin(p.id); else await op('system_kill', { id: p.id }); draw(); }), 'flat bad')))))));
  }
  async function perf() {
    const s = await op('system_get_status');
    const m = (label, v, max, text) => h('div', { class: 'stack', style: { gap: '6px' } }, h('div', { class: 'row', style: { 'justify-content': 'space-between' } }, h('strong', null, label), h('span', { class: 'muted' }, text)), h('div', { class: 'meter' }, h('i', { style: { width: `${Math.min(100, (v / max) * 100)}%` } })));
    main.replaceChildren(h('div', { class: 'pad stack', style: { gap: '20px' } },
      m('Disco virtual', s.disk.bytes, s.disk.limit_bytes, `${size(s.disk.bytes)} de ${size(s.disk.limit_bytes)}`),
      m('Itens no disco', s.disk.nodes, s.disk.limit_nodes, `${s.disk.nodes} de ${s.disk.limit_nodes}`),
      m('Execuções no sandbox', s.server.sandbox_running, s.limits.sandbox_concurrent, `${s.server.sandbox_running} de ${s.limits.sandbox_concurrent}`),
      h('p', { class: 'muted' }, `Cada execução de código tem até ${s.limits.sandbox_memory_mb} MB de memória e ${s.limits.sandbox_timeout_ms / 1000} segundos. O servidor usa ${size(s.server.memory_bytes)} e está ligado há ${Math.floor(s.uptime_s / 60)} min.`)));
  }
  async function log() {
    const { activity } = await op('system_activity', { limit: 200 });
    main.replaceChildren(h('table', null, h('thead', null, h('tr', null, ['Quando', 'Quem', 'Operação', 'Detalhe', 'Situação'].map((x) => h('th', null, x)))), h('tbody', null, activity.map((a) => h('tr', null, h('td', { class: 'num small' }, new Date(a.ts).toLocaleTimeString('pt-BR')), h('td', null, a.actor === 'agent' ? 'Claude' : 'Você'), h('td', { class: 'mono' }, a.op), h('td', { class: 'small', style: { 'overflow-wrap': 'anywhere' } }, a.detail), h('td', { class: a.status === 'ok' ? '' : 'bad' }, a.status))))));
  }
  function draw() {
    side.replaceChildren(...Object.entries(TABS).map(([k, [n]]) => h('button', { class: k === tab ? 'on' : '', onclick: () => { tab = k; setState({ tab }).catch(() => {}); draw(); } }, h('span', { class: 'lbl' }, n))));
    guard(TABS[tab][1])();
  }
  for (const e of ['window', 'window_closed']) on(e, () => tab === 'proc' && draw());
  on('activity', () => { if (tab === 'log' && !timer) timer = setTimeout(() => { timer = null; if (tab === 'log') guard(log)(); }, 400); });
  const poll = setInterval(() => tab !== 'log' && guard(TABS[tab][1])(), 3000);
  draw();
  return { dispose: () => { clearInterval(poll); clearTimeout(timer); } };
}
