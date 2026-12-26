import { h } from '../util.js';
import { textApp } from './text-app.js';

export default (ctx) => textApp(ctx, { name: 'Bloco de notas', ext: 'txt', makeWidget: (body, changed) => {
  const t = h('textarea', { class: 'page', 'aria-label': 'Texto', oninput: changed });
  body.append(t);
  return { get: () => t.value, set: (v) => { t.value = v; } };
} });
