import { op } from '../api.js';
import { h, toast } from '../util.js';
import { localView } from '../webview.js';

/** Janela de jogo ou aplicativo web: um iframe isolado, sem barra de navegador. */
export default function pkg({ id, body, win, focus }) {
  const view = h('div', { class: 'view' });
  body.append(view);
  let v, nonce;
  const show = (web) => {
    if (!web || web.nonce === nonce) return;
    nonce = web.nonce;
    v?.dispose();
    v = localView({ target: id, nonce, content_path: web.content_path, onFocus: focus, onLink: (url) => op('browser_open', { url, new_tab: true }).catch((e) => toast('Link', e.message, 'err')), onLoaded: () => { if (!document.querySelector('dialog[open]')) v.frame.focus(); } });
    view.replaceChildren(v.frame);
  };
  show(win.state.web);
  return { update: (w) => show(w.state.web), dispose: () => v?.dispose() };
}
