import { op } from '../api.js';
import { btn, guard, h, toast, when } from '../util.js';
import { externalView, localView } from '../webview.js';

const show = (u) => (u === 'planeto://inicio' ? '' : u.startsWith('/') ? 'planeto:/' + u : u);

export default function browser({ body, win, on, focus }) {
  let state = win.state, consoleOpen = false;
  const views = new Map(); // aba → { nonce, el, dispose }
  const tabs = h('div', { class: 'tabs', role: 'tablist' });
  const addr = h('input', { class: 'in grow', 'aria-label': 'Endereço', placeholder: 'Endereço, arquivo (/Projetos/…) ou pesquisa', spellcheck: false, autocapitalize: 'off' });
  const view = h('div', { class: 'view' });
  const cons = h('div', { class: 'console', hidden: true });
  const cur = () => state.tabs.find((t) => t.id === state.active);
  const nav = (action) => guard(() => op('browser_navigate', { action, tab_id: state.active }));
  const bB = btn('←', nav('back'), 'flat', { 'aria-label': 'Voltar', title: 'Voltar' }), bF = btn('→', nav('forward'), 'flat', { 'aria-label': 'Avançar', title: 'Avançar' });
  const star = btn('☆', guard(async () => { const t = cur(); const has = marks.some((b) => b.url === t.url); marks = (await op('browser_bookmark', { action: has ? 'remove' : 'add', url: t.url, title: t.title })).bookmarks; paint(); }), 'flat', { 'aria-label': 'Favorito', title: 'Favorito' });
  const bCons = btn('Console', () => { consoleOpen = !consoleOpen; paint(); }, 'flat', { title: 'Erros e mensagens da página' });
  // Alguns sites carregam vazios dentro de um quadro; a pessoa pode alternar para o texto.
  const reading = new Set();
  const canFrame = (t) => t.frameable && !(t.status >= 400);
  const bRead = btn('Modo leitura', () => { const k = state.active + cur().url; if (!reading.delete(k)) reading.add(k); paint(); }, 'flat', { title: 'Mostrar só o texto da página' });
  let marks = [];
  const open = guard((url, new_tab = false) => op('browser_open', { url, new_tab }));
  body.append(tabs, h('form', { class: 'bar', onsubmit: (e) => { e.preventDefault(); if (addr.value.trim()) { open(addr.value.trim()); addr.blur(); } } }, bB, bF, btn('↻', nav('reload'), 'flat', { 'aria-label': 'Recarregar', title: 'Recarregar' }), addr, star, bRead, btn('Histórico', guard(history), 'flat'), bCons), view, cons);

  async function history() {
    const { history: l } = await op('browser_history', { limit: 100 });
    const d = h('dialog', { 'aria-label': 'Histórico' }, h('div', { class: 'stack' }, h('h2', null, 'Histórico'), h('div', { class: 'scroll', style: { 'max-height': '55vh' } }, l.length ? h('div', { class: 'stack' }, l.map((x) => h('div', null, h('button', { class: 'link', onclick: () => { d.close(); open(x.url); } }, x.title), h('div', { class: 'small muted', style: { 'overflow-wrap': 'anywhere' } }, `${when(x.ts)}  ${show(x.url)}`)))) : h('p', { class: 'muted' }, 'Nada visitado ainda.')), h('div', { class: 'acts' }, btn('Fechar', () => d.close()))));
    d.addEventListener('close', () => d.remove());
    document.body.append(d);
    d.showModal();
  }
  function build(t) {
    if (t.kind === 'local' && t.nonce) {
      const v = localView({ target: t.id, nonce: t.nonce, content_path: t.content_path, onFocus: focus, onLink: (u) => open(u, true), onNav: (u) => (t.root === '/' || u.startsWith(t.root + '/')) && open(u), onLoaded: ({ url, title }) => { if (url) op('browser_local_nav', { tab_id: t.id, url, title }).catch(() => {}); showConsole(); } });
      return { el: v.frame, dispose: v.dispose };
    }
    const box = h('div');
    if (t.loading) box.append(h('div', { class: 'empty' }, `Abrindo ${t.url}…`));
    else if (t.kind === 'error') box.append(h('div', { class: 'empty' }, h('h2', null, t.title), h('p', null, t.reason), h('p', { class: 'mono' }, show(t.url)), h('div', { class: 'row' }, btn('Tentar de novo', nav('reload')), /^https?:/.test(t.url) && h('a', { class: 'btn pri', href: t.url, target: '_blank', rel: 'noopener noreferrer' }, 'Abrir em outra aba'))));
    else if (t.kind === 'external' && canFrame(t) && !reading.has(t.id + t.url)) return { el: externalView(t.url), dispose() {} };
    else if (t.kind === 'external') reader(box, t);
    else home(box);
    return { el: box, dispose() {} };
  }
  async function reader(box, t) {
    box.append(h('div', { class: 'empty' }, 'Carregando modo leitura…'));
    try {
      const p = await op('browser_get_page', { tab_id: t.id });
      box.replaceChildren(h('article', { class: 'reader stack' }, h('p', { class: 'notice small' }, 'Modo leitura. ', t.reason ?? '', ' O texto abaixo foi obtido do endereço real pelo servidor.'), h('h1', null, p.title || t.url), t.status >= 400 && h('p', { class: 'bad' }, `O site respondeu com HTTP ${t.status}`), h('pre', null, p.text || p.error || 'A página não tem texto legível sem JavaScript.'),
        p.links?.length > 0 && h('div', { class: 'stack' }, h('h3', null, 'Links da página'), p.links.slice(0, 80).map((l) => h('button', { class: 'link', title: l.url, onclick: () => open(l.url) }, l.text))),
        h('a', { href: t.url, target: '_blank', rel: 'noopener noreferrer' }, 'Abrir no navegador do computador')));
    } catch (e) { box.replaceChildren(h('div', { class: 'empty' }, e.message)); }
  }
  async function home(box) {
    const wrap = h('div', { class: 'pad stack', style: { 'max-width': '820px', margin: '0 auto', gap: '18px' } });
    box.append(wrap);
    const [b, p, r] = await Promise.all([op('browser_bookmark', { action: 'list' }), op('project_list'), op('browser_history', { limit: 60 })]).catch(() => [{ bookmarks: [] }, { projects: [] }, { history: [] }]);
    const seen = new Set();
    const recent = r.history.filter((x) => !seen.has(x.url) && seen.add(x.url)).slice(0, 8);
    const sec = (t, l) => l.length > 0 && h('section', { class: 'stack' }, h('h3', null, t), h('div', { class: 'tiles' }, l.map((x) => h('button', { title: x.url, onclick: () => open(x.url) }, x.title))));
    wrap.append(...[sec('Favoritos', b.bookmarks), sec('Projetos', p.projects.filter((x) => x.exists && (x.template === 'web' || x.template.startsWith('jogo'))).map((x) => ({ url: `${x.path}/index.html`, title: x.name }))), sec('Visitados recentemente', recent)].filter(Boolean));
    if (!wrap.children.length) wrap.append(h('div', { class: 'empty' }, h('h2', null, 'Nova aba'), h('p', null, 'Digite um endereço acima ou abra um arquivo HTML do disco virtual.')));
  }
  async function showConsole() {
    const t = cur();
    if (t.kind !== 'local') { cons.replaceChildren(h('div', null, t.kind === 'external' ? 'Sites externos não expõem o console por segurança do navegador. A inspeção vale para páginas próprias.' : 'Abra uma página própria para inspecionar.')); bCons.textContent = 'Console'; return; }
    const r = await op('browser_get_console_errors', { tab_id: t.id, all_levels: true }).catch(() => ({ console: [] }));
    const n = r.console.filter((e) => e.level === 'error').length;
    bCons.textContent = n ? `Console (${n})` : 'Console';
    bCons.classList.toggle('bad', n > 0);
    cons.replaceChildren(...(r.console.length ? r.console.map((e) => h('div', { class: e.level }, `${e.message}${e.source ? `  (${e.source}${e.line ? `:${e.line}` : ''})` : ''}${e.count > 1 ? `  ×${e.count}` : ''}`)) : [h('div', { class: 'muted' }, 'Nenhuma mensagem.')]));
  }
  function paint() {
    const t = cur();
    tabs.replaceChildren(...state.tabs.map((x) => h('div', { class: `tab ${x.id === state.active ? 'on' : ''}` }, h('button', { class: 'n', role: 'tab', 'aria-selected': String(x.id === state.active), title: x.title, onclick: guard(() => op('browser_activate_tab', { tab_id: x.id })) }, x.loading ? 'Carregando…' : x.title), h('button', { class: 'c', 'aria-label': `Fechar ${x.title}`, onclick: guard(() => op('browser_close_tab', { tab_id: x.id })) }, '×'))), btn('+', guard(() => op('browser_open', { url: 'planeto://inicio', new_tab: true })), 'flat', { 'aria-label': 'Nova aba', title: 'Nova aba' }));
    if (document.activeElement !== addr) addr.value = show(t.url);
    bRead.hidden = !(t.kind === 'external' && !t.loading && canFrame(t));
    bRead.classList.toggle('on', reading.has(t.id + t.url));
    bB.disabled = t.pos <= 0;
    bF.disabled = t.pos >= t.hist.length - 1;
    const has = marks.some((b) => b.url === t.url);
    star.textContent = has ? '★' : '☆';
    star.disabled = t.kind === 'home' || t.kind === 'error';
    for (const [id, v] of views) if (!state.tabs.some((x) => x.id === id)) { v.dispose(); v.el.remove(); views.delete(id); }
    for (const x of state.tabs) {
      const key = `${x.kind}|${x.nonce ?? ''}|${x.loading ? 1 : 0}|${x.kind === 'local' ? '' : x.url + (x.reason ?? '')}|${reading.has(x.id + x.url)}`;
      let v = views.get(x.id);
      if (v?.key !== key) {
        // Abas em segundo plano só carregam ao serem vistas.
        if (!v && x.id !== state.active) continue;
        v?.dispose();
        v?.el.remove();
        v = { ...build(x), key };
        views.set(x.id, v);
        view.append(v.el);
      }
      v.el.hidden = x.id !== state.active;
    }
    cons.hidden = !consoleOpen;
    showConsole();
  }
  on('console', () => showConsole());
  on('bookmarks', (b) => { marks = b; paint(); });
  op('browser_bookmark', { action: 'list' }).then((r) => { marks = r.bookmarks; paint(); }).catch(() => {});
  if (!state.tabs) op('browser_open', { url: 'planeto://inicio' }).catch((e) => toast('Navegador', e.message, 'err')); else paint();
  return { update: (w) => { state = w.state; paint(); }, dispose: () => views.forEach((v) => v.dispose()) };
}
