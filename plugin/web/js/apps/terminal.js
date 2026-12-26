import { op } from '../api.js';
import { h, toast } from '../util.js';

export default function terminal({ body, on }) {
  const log = h('div');
  const ps = h('span', { class: 'p' });
  const input = h('input', { 'aria-label': 'Comando', spellcheck: false, autocapitalize: 'off', autocomplete: 'off' });
  let hist = [], pos = 0, live = null;
  const form = h('form', { onsubmit: async (e) => {
    e.preventDefault();
    const command = input.value;
    if (!command.trim()) return;
    input.value = '';
    hist.push(command);
    pos = hist.length;
    try { await op('terminal_execute', { command }); } catch (er) { toast('Terminal', er.message, 'err'); }
    input.focus();
  } }, ps, input);
  const box = h('div', { class: 'term', onclick: () => getSelection().isCollapsed && input.focus() }, log, form);
  body.append(box);
  const end = () => { box.scrollTop = box.scrollHeight; };
  const cwd = (p) => { ps.textContent = `planeto:${p}$`; };
  const line = (e) => h('div', null, h('div', null, h('span', { class: `p ${e.actor}` }, `${e.actor === 'agent' ? 'claude' : 'planeto'}:${e.cwd}$ `), e.command), e.output && h('pre', null, e.output), e.exit_code > 0 && h('span', { class: 'code' }, `[código ${e.exit_code}]`));
  async function load() {
    const r = await op('terminal_history');
    hist = r.entries.map((e) => e.command);
    pos = hist.length;
    log.replaceChildren(...(r.entries.length ? r.entries.map(line) : [h('div', { style: { opacity: 0.7, 'margin-bottom': '8px' } }, 'Planeto Virtual OS. Digite help para ver os comandos.')]));
    cwd(r.cwd);
    end();
  }
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); pos = Math.max(0, Math.min(hist.length, pos + (e.key === 'ArrowUp' ? -1 : 1))); input.value = hist[pos] ?? ''; }
    if (e.key === 'l' && e.ctrlKey) { e.preventDefault(); op('terminal_execute', { command: 'clear' }); }
  });
  on('terminal_start', (e) => { if (e.session !== 'principal') return; live = line(e); log.append(live); form.hidden = true; end(); });
  on('terminal', (e) => {
    if (e.session !== 'principal') return;
    live?.remove();
    live = null;
    if (e.clear) log.replaceChildren(); else log.append(line(e));
    cwd(e.new_cwd);
    form.hidden = false;
    end();
  });
  load().then(() => input.focus()).catch((e) => toast('Terminal', e.message, 'err'));
}
