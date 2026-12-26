import { on, op } from './api.js';
import { mount } from './platform.js';
import { debounce, h } from './util.js';

/** Iframes de páginas próprias em execução, por alvo (aba ou janela). */
const views = new Map();
let contentPort = 0;
export const setContentPort = (p) => { contentPort = p; };

export function localView({ target, nonce, content_path, onLoaded, onLink, onNav, onFocus }) {
  views.get(target)?.dispose();
  const frame = h('iframe', { title: 'Conteúdo da página', sandbox: 'allow-scripts allow-forms allow-pointer-lock allow-modals', allow: 'autoplay; fullscreen; gamepad' });
  let queue = [];
  const send = () => { const entries = queue.splice(0, 100); return op('web_report', { target, nonce, entries }).catch(() => {}); };
  const flush = debounce(send, 120);
  const v = {
    frame, target,
    receive(m) {
      if (m.kind === 'console' && queue.length < 100) { queue.push({ level: String(m.level).slice(0, 10), message: String(m.message).slice(0, 4000), ...(m.source && { source: String(m.source).slice(0, 500) }), ...(Number.isFinite(m.line) && { line: m.line }) }); flush(); }
      else if (m.kind === 'storage') op('web_storage_set', { target, ...(m.key !== undefined && { key: String(m.key), value: m.value === null ? null : String(m.value) }) }).catch((e) => console.warn(e.message));
      else if (m.kind === 'loaded') { send(); onLoaded?.({ url: String(m.url), title: String(m.title ?? '').slice(0, 300) }); }
      else if (m.kind === 'link' && /^https?:/.test(m.url)) onLink?.(String(m.url));
      else if (m.kind === 'nav' && String(m.url).startsWith('/')) onNav?.(String(m.url));
      else if (m.kind === 'focus') onFocus?.();
      else if (m.kind === 'snapshot') op('bridge_reply', { id: String(m.id), data: { title: m.title, text: m.text, html: m.html } }).catch(() => {});
    },
    dispose() { if (views.get(target) === v) views.delete(target); frame.remove(); },
  };
  views.set(target, v);
  mount(frame, content_path, contentPort);
  return v;
}
addEventListener('message', (e) => {
  if (e.data?.planeto !== 1) return;
  // A identidade vem da janela de origem, nunca do que a página diz sobre si mesma.
  for (const v of views.values()) if (v.frame.contentWindow === e.source) return v.receive(e.data);
});
on('page_request', ({ id, target }) => views.get(target)?.frame.contentWindow?.postMessage({ planeto: 1, kind: 'snapshot', id }, '*'));

export function externalView(url) {
  // Origem própria e diferente da interface: allow-same-origin aqui só devolve ao site a origem dele.
  return h('iframe', { title: url, src: url, sandbox: 'allow-scripts allow-forms allow-same-origin', referrerpolicy: 'no-referrer', allow: '' });
}
