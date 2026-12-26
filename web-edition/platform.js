/** O que muda na interface quando não há servidor: páginas próprias, cópia de segurança e downloads. */
import { inject } from '../src/content-server.mjs';
import { mimeOf, norm, within } from '../src/vfs.mjs';
import { flush, replaceDb, state } from './state.js';

let os;
export function setOs(o) {
  os = o;
  os.onReset = async () => { await replaceDb(null); location.reload(); };
}
/** Publicada no claude.ai, a página só salva pelo recurso "downloads", que aceita estas extensões. */
const ACCEPTED = /\.(gif|png|jpe?g|webp|mp4|webm|txt|json|md|docx|pptx|epub|csv|ttf|html|svg|pdf|xlsx|zip|ics|mp3|m4a|tiff?|otf|woff2)$/i;
export async function saveFile(blob, name) {
  const d = await globalThis.claude?.use?.('downloads');
  if (d) {
    try { await d.save({ filename: ACCEPTED.test(name) ? name : `${name}.txt`, data: blob }); } catch (e) { if (e.code !== 'declined') throw e; }
    return;
  }
  if (globalThis.claude) throw new Error('Este visualizador não permite baixar arquivos');
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
export const edition = {
  async backup() {
    await flush();
    const data = JSON.stringify({ formato: 'planeto-virtual-os', versao: 1, banco: Buffer.from(state.exportDb()).toString('base64') });
    await saveFile(new Blob([data], { type: 'application/json' }), `planeto-${new Date().toLocaleDateString('sv')}.json`);
  },
  async restore(file) {
    let b;
    try { const o = JSON.parse(await file.text()); if (o.formato === 'planeto-virtual-os') b = new Uint8Array(Buffer.from(o.banco, 'base64')); } catch { /* tratado abaixo */ }
    if (!b || new TextDecoder().decode(b.subarray(0, 15)) !== 'SQLite format 3') throw new Error('Este arquivo não é uma cópia do Planeto');
    await replaceDb(b);
    location.reload();
  },
};

/** Monta a página do disco virtual em um iframe isolado, com os arquivos dela embutidos. */
export function mount(frame, content_path) {
  const [, , , payload, ...rel] = content_path.split('/');
  const cap = os.auth.openContent('web', payload);
  const file = norm(rel.map(decodeURIComponent).join('/'), cap.root);
  frame.srcdoc = page(file, cap, `/s/web/${payload}`);
}
const ORIGIN = 'https://planeto.invalid';
const local = (ref, from, root) => {
  if (!ref || /^([a-z][a-z\d+.-]*:|\/\/|#)/i.test(ref)) return null;
  try { const p = norm('.' + decodeURIComponent(new URL(ref, ORIGIN + rooted(from, root)).pathname), root); return within(p, root) && os.vfs.exists(p) && !os.vfs.isDir(p) ? p : null; } catch { return null; }
};
const rooted = (p, root) => encodeURI(root === '/' ? p : p.slice(root.length));
const text = (p) => os.vfs.read(p).toString('utf8');
const dataUri = (p) => `data:${mimeOf(p)};base64,${os.vfs.read(p).toString('base64')}`;
const css = (src, from, root, depth = 0) => src
  .replace(/@import\s+(?:url\()?\s*["']?([^"')\s;]+)["']?\s*\)?([^;]*);/g, (m, u, media) => { const p = local(u, from, root); return p && depth < 5 ? (media.trim() ? `@media ${media}{${css(text(p), p, root, depth + 1)}}` : css(text(p), p, root, depth + 1)) : m; })
  .replace(/url\(\s*["']?([^"')]+)["']?\s*\)/g, (m, u) => { const p = local(u.trim(), from, root); return p ? `url("${dataUri(p)}")` : m; });

function page(file, { root, scope }, prefix) {
  const mime = mimeOf(file);
  if (mime.startsWith('image/')) return `<!doctype html><body style="margin:0;display:grid;place-items:center;min-height:100vh"><img style="max-width:100%" src="${dataUri(file)}">`;
  const doc = new DOMParser().parseFromString(mime === 'text/html' ? text(file) : '<!doctype html><body><pre style="white-space:pre-wrap"></pre>', 'text/html');
  if (mime !== 'text/html') doc.querySelector('pre').textContent = text(file);
  const missing = [], url = (p) => ORIGIN + prefix + rooted(p, root);
  const use = (el, attr, f) => {
    const ref = el.getAttribute(attr), p = local(ref, file, root);
    if (p) f(p); else if (ref && !/^([a-z][a-z\d+.-]*:|\/\/|#)/i.test(ref)) missing.push(ref);
  };
  // Módulos relativos entram por import map, já que a página não tem endereço próprio.
  const imports = {};
  const module = (src, from) => src.replace(/(\bfrom\s*|\bimport\s*\(?\s*)(["'])(\.{0,2}\/[^"']+)\2/g, (m, kw, q, ref) => {
    const p = local(ref, from, root);
    if (!p) return m;
    const key = 'planeto' + p;
    if (!(key in imports)) { imports[key] = ''; imports[key] = module(text(p), p); }
    return `${kw}${q}${key}${q}`;
  });
  const safe = (s) => s.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
  let deferred = [];
  for (const s of doc.querySelectorAll('script')) {
    const isModule = s.type === 'module';
    if (!s.hasAttribute('src')) { if (isModule) s.textContent = module(s.textContent, file); continue; }
    use(s, 'src', (p) => {
      s.textContent = safe((isModule ? module(text(p), p) : text(p)) + `\n//# sourceURL=${url(p)}`);
      if (s.defer && !isModule) deferred.push(s);
      for (const a of ['src', 'defer', 'async', 'integrity', 'crossorigin']) s.removeAttribute(a);
    });
  }
  for (const s of deferred) doc.body.append(s); // embutido, "defer" não vale: vai para o fim
  for (const l of doc.querySelectorAll('link[href]')) use(l, 'href', (p) => {
    if (l.rel === 'stylesheet') { const st = doc.createElement('style'); if (l.media) st.media = l.media; st.textContent = css(text(p), p, root); l.replaceWith(st); } else l.href = dataUri(p);
  });
  for (const s of doc.querySelectorAll('style')) s.textContent = css(s.textContent, file, root);
  for (const el of doc.querySelectorAll('[style*="url("]')) el.setAttribute('style', css(el.getAttribute('style'), file, root));
  for (const [sel, a] of [['img,audio,video,source,track,input[type=image]', 'src'], ['video', 'poster'], ['image,use', 'href']]) for (const el of doc.querySelectorAll(sel)) use(el, a, (p) => el.setAttribute(a, dataUri(p)));
  if (Object.keys(imports).length) { 
    // Os endereços blob: precisam nascer dentro da página isolada; data: é barrado pela política do claude.ai.
    const m = doc.createElement('script');
    m.textContent = `{const i=${JSON.stringify(imports).replace(/</g, '\\u003c')};for(const k in i)i[k]=URL.createObjectURL(new Blob([i[k]],{type:'text/javascript'}));const s=document.createElement('script');s.type='importmap';s.textContent=JSON.stringify({imports:i});document.head.append(s);document.currentScript.remove()}`;
    doc.head.prepend(m);
  }
  const net = os.desktop.settings().page_network ? ' https:' : '';
  const meta = doc.createElement('meta');
  meta.httpEquiv = 'Content-Security-Policy';
  meta.content = `default-src data: blob:${net}; script-src 'unsafe-inline' 'unsafe-eval' data: blob:${net}; style-src 'unsafe-inline' data:${net}; object-src 'none'; form-action 'none'; frame-src data: blob:`;
  doc.head.prepend(meta);
  // Arquivos pedidos em tempo de execução por fetch() ou .src.
  const files = {};
  let total = 0;
  const walk = (d) => { for (const f of os.vfs.list(d)) if (f.type === 'folder') walk(f.path); else if ((total += f.size) < 12_000_000) files[prefix + rooted(f.path, root)] = dataUri(f.path); };
  if (/\bfetch\s*\(|\.src\s*=|new\s+(Audio|Image)|setAttribute/.test(doc.documentElement.outerHTML)) walk(root);
  return inject('<!doctype html>' + doc.documentElement.outerHTML, os.web.storage(scope), prefix, root, { base: url(file), files, missing });
}
