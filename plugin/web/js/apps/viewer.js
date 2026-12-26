import { op } from '../api.js';
import { b64ToBlob, h } from '../util.js';

export default function viewer({ body, win }) {
  const box = h('div', { class: 'scroll', style: { display: 'grid', 'place-items': 'center', padding: '12px' } });
  body.append(box);
  let url;
  (async () => {
    try {
      const f = await op('filesystem_read', { path: win.state.path, encoding: 'base64' });
      url = URL.createObjectURL(b64ToBlob(f.content, f.mime));
      const kind = f.mime.split('/')[0], fit = { 'max-width': '100%', 'max-height': '100%' };
      box.append(kind === 'image' ? h('img', { src: url, alt: win.state.path, style: { ...fit, 'object-fit': 'contain', cursor: 'zoom-in' }, onclick: (e) => { const big = e.target.style.maxWidth === 'none'; e.target.style.maxWidth = e.target.style.maxHeight = big ? '100%' : 'none'; } }) : h(kind, { src: url, controls: true, style: fit }));
    } catch (e) { box.append(h('p', { class: 'bad' }, e.message)); }
  })();
  return { dispose: () => URL.revokeObjectURL(url) };
}
