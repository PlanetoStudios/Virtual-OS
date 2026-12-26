import { op } from '../api.js';
import { createEditor } from '../../vendor/codemirror.js';
import { basename, btn, dirname, guard, h, join, toast } from '../util.js';
import { textApp } from './text-app.js';

export default (ctx) => textApp(ctx, {
  name: 'Editor de código', ext: 'html',
  makeWidget: (body, changed) => {
    const host = h('div', { class: 'cm-host' });
    body.append(host);
    const dark = () => document.documentElement.dataset.theme === 'dark';
    const ed = createEditor(host, { dark: dark(), onChange: changed });
    ctx.on('settings', () => ed.theme(dark()));
    return { get: ed.get, set: (v, p) => { ed.set(v); ed.language(p ?? 'x.html'); }, language: ed.language, dispose: ed.destroy };
  },
  extra: ({ save, path, dirty }) => [btn('Executar', guard(async () => {
    if (dirty() || !path()) { if (!(await save())) return; }
    const p = path();
    if (/\.html?$/i.test(p)) return op('browser_open', { url: p });
    if (/\.m?js$/i.test(p)) {
      const index = join(dirname(p), 'index.html');
      const { items } = await op('filesystem_list', { path: dirname(p) });
      if (basename(p) !== 'main.js' && items.some((i) => i.path === index)) return op('browser_open', { url: index });
      await op('desktop_open_app', { app: 'terminal' });
      return op('terminal_execute', { command: `js '${p.replaceAll("'", "'\\''")}'` });
    }
    if (/\.css$/i.test(p)) return op('browser_open', { url: join(dirname(p), 'index.html') });
    toast('Nada para executar', 'Abra um arquivo HTML ou JavaScript.');
  }), 'pri')],
});
