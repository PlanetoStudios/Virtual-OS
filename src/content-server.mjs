import { mimeOf, norm, within } from './vfs.mjs';

/**
 * Serve arquivos virtuais em uma origem separada da interface. Cada URL carrega uma assinatura
 * que só vale para uma pasta, e toda resposta leva CSP sandbox: a página roda em origem opaca.
 */
export function contentHandler(os) {
  return (req, res) => {
    const deny = (code, msg) => { res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8', 'x-content-type-options': 'nosniff' }); res.end(msg); };
    if (req.method !== 'GET' && req.method !== 'HEAD') return deny(405, 'Método não permitido');
    if (!os.hostAllowed(req.headers.host)) return deny(403, 'Host não permitido');
    const m = /^\/s\/([\w-]+)\/([\w-]+)(\/[^?#]*)/.exec(req.url);
    const cap = m && os.auth.openContent(m[1], m[2]);
    if (!cap) return deny(403, 'Endereço inválido');
    let path;
    try { path = norm('.' + decodeURIComponent(m[3]), cap.root); } catch { return deny(400, 'Caminho inválido'); }
    if (!within(path, cap.root)) return deny(403, 'Fora da pasta da página');
    try {
      if (os.vfs.isDir(path)) path += '/index.html';
      if (!os.vfs.exists(path)) return deny(404, `Não encontrado: ${path}`);
      let body = os.vfs.read(path);
      const mime = mimeOf(path);
      const self = `http://${req.headers.host}`;
      const ui = `http://${hostname(req.headers.host)}:${os.ports.ui}`;
      const net = os.desktop.settings().page_network ? ' https:' : '';
      if (mime === 'text/html') body = Buffer.from(inject(body.toString('utf8'), os.web.storage(cap.scope), `/s/${m[1]}/${m[2]}`, cap.root));
      res.writeHead(200, {
        'content-type': /^text\/|json|xml|svg/.test(mime) ? `${mime}; charset=utf-8` : mime,
        'content-length': body.length, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
        'access-control-allow-origin': '*', // a origem da página é opaca; quem protege é a assinatura na URL
        'content-security-policy': `sandbox allow-scripts allow-forms allow-pointer-lock allow-modals; default-src ${self} data: blob:${net}; script-src ${self} 'unsafe-inline' 'unsafe-eval' data: blob:${net}; style-src ${self} 'unsafe-inline' data:${net}; object-src 'none'; form-action 'none'; frame-src ${self} data: blob:; frame-ancestors ${ui} ${self}`,
        'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), clipboard-read=()',
      });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch (e) {
      deny(500, e.message);
    }
  };
}
const hostname = (h) => h.replace(/:\d+$/, '');

export function inject(html, storage, prefix, root, embedded) {
  // Em origem opaca, erros de scripts sem CORS viram "Script error."; com crossorigin a mensagem real aparece.
  html = html.replace(/<script\b(?=[^>]*\ssrc\s*=\s*["']?(?![a-z][a-z\d+.-]*:|\/\/))(?![^>]*\scrossorigin)/gi, '<script crossorigin="anonymous"');
  const data = JSON.stringify({ storage, prefix, root, ...embedded }).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  const tag = `<script>(${bridge.toString()})(${data});document.currentScript.remove()</script>`;
  const at = /<head\b[^>]*>/i.exec(html) ?? /<html\b[^>]*>/i.exec(html) ?? /<!doctype[^>]*>/i.exec(html);
  const i = at ? at.index + at[0].length : 0;
  return html.slice(0, i) + tag + html.slice(i);
}

/* Executada dentro da página isolada. Conversa com o desktop somente por postMessage. */
/* c8 ignore start */
function bridge(cfg) {
  const post = (m) => { try { parent.postMessage({ planeto: 1, ...m }, '*'); } catch { /* não clonável */ } };
  const text = (v) => {
    if (typeof v === 'string') return v;
    if (v instanceof Error) return v.stack || String(v);
    try { return typeof v === 'object' && v !== null ? JSON.stringify(v) ?? String(v) : String(v); } catch { return String(v); }
  };
  const here = cfg.base ?? location.href; // embutida (versão web), a página não tem endereço próprio
  const tidy = (u) => { try { const p = decodeURIComponent(new URL(u, here).pathname); return p.startsWith(cfg.prefix) ? (cfg.root === '/' ? '' : cfg.root) + p.slice(cfg.prefix.length) : String(u).slice(0, 400); } catch { return ''; } };
  let sent = 0;
  const entry = (level, message, source, line) => {
    if (sent++ > 300) return;
    message = message.split(location.origin + cfg.prefix).join(cfg.root === '/' ? '' : cfg.root);
    post({ kind: 'console', level, message: message.slice(0, 3900), source: source && tidy(source), line });
  };
  for (const l of ['log', 'info', 'warn', 'error', 'debug']) {
    const o = console[l].bind(console);
    console[l] = (...a) => { o(...a); entry(l === 'debug' ? 'log' : l, a.map(text).join(' ')); };
  }
  addEventListener('error', (e) => {
    if (e.target && e.target !== window) entry('error', 'Falha ao carregar ' + e.target.tagName.toLowerCase() + ': ' + tidy(e.target.src || e.target.href || ''));
    else entry('error', e.error ? text(e.error) : e.message, e.filename, e.lineno);
  }, true);
  addEventListener('unhandledrejection', (e) => entry('error', 'Promise rejeitada: ' + text(e.reason)));
  addEventListener('securitypolicyviolation', (e) => entry('error', 'Bloqueado pelo sandbox (' + e.effectiveDirective + '): ' + e.blockedURI));

  if (cfg.base) {
    for (const f of cfg.missing) entry('error', 'Falha ao carregar: ' + tidy(f));
    const data = (u) => { try { return cfg.files[new URL(u, here).pathname]; } catch { return undefined; } };
    const relative = (u) => !/^([a-z][a-z\d+.-]*:|\/\/)/i.test(u);
    const net = window.fetch.bind(window);
    window.fetch = async (u, o) => {
      if (typeof u !== 'string' || !relative(u)) return net(u, o);
      const d = data(u);
      if (!d) return new Response('Não encontrado', { status: 404 });
      return new Response(Uint8Array.from(atob(d.slice(d.indexOf(',') + 1)), (c) => c.charCodeAt(0)), { headers: { 'content-type': d.slice(5, d.indexOf(';')) } });
    };
    for (const C of [HTMLImageElement, HTMLMediaElement, HTMLSourceElement]) {
      const p = Object.getOwnPropertyDescriptor(C.prototype, 'src');
      Object.defineProperty(C.prototype, 'src', { ...p, set(v) { p.set.call(this, (relative(String(v)) && data(v)) || v); } });
    }
    const Sound = window.Audio;
    window.Audio = function Audio(u) { const a = new Sound(); if (u !== undefined) a.src = u; return a; };
  }
  const src = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, 'src');
  Object.defineProperty(HTMLScriptElement.prototype, 'src', { ...src, set(v) { try { if (new URL(v, document.baseURI).origin === new URL(location.href).origin) this.crossOrigin ??= 'anonymous'; } catch { /* URL inválida */ } src.set.call(this, v); } });

  // localStorage não existe em origem opaca; este substituto grava no disco virtual.
  const mem = new Map(Object.entries(cfg.storage));
  const api = {
    getItem: (k) => (mem.has(String(k)) ? mem.get(String(k)) : null),
    setItem: (k, v) => {
      k = String(k); v = String(v);
      let n = k.length + v.length;
      for (const [a, b] of mem) if (a !== k) n += a.length + b.length;
      if (n > 2e6 || v.length > 1e6 || k.length > 500) throw new DOMException('Armazenamento cheio', 'QuotaExceededError');
      mem.set(k, v);
      post({ kind: 'storage', key: k, value: v });
    },
    removeItem: (k) => { mem.delete(String(k)); post({ kind: 'storage', key: String(k), value: null }); },
    clear: () => { mem.clear(); post({ kind: 'storage' }); },
    key: (i) => [...mem.keys()][i] ?? null,
  };
  const store = new Proxy(api, {
    get: (t, k) => (k === 'length' ? mem.size : k in t ? t[k] : typeof k === 'string' && mem.has(k) ? mem.get(k) : undefined),
    set: (t, k, v) => { api.setItem(k, v); return true; },
    deleteProperty: (t, k) => { api.removeItem(k); return true; },
    has: (t, k) => mem.has(k) || k in t,
    ownKeys: () => [...mem.keys()],
    getOwnPropertyDescriptor: (t, k) => (mem.has(k) ? { value: mem.get(k), enumerable: true, configurable: true, writable: true } : undefined),
  });
  Object.defineProperty(window, 'localStorage', { value: store, configurable: true });
  const ses = new Map();
  Object.defineProperty(window, 'sessionStorage', { configurable: true, value: { getItem: (k) => ses.get(String(k)) ?? null, setItem: (k, v) => ses.set(String(k), String(v)), removeItem: (k) => ses.delete(String(k)), clear: () => ses.clear(), key: (i) => [...ses.keys()][i] ?? null, get length() { return ses.size; } } });
  window.planeto = Object.freeze({
    save: (o) => api.setItem('__planeto_save', JSON.stringify(o)),
    load: () => { const s = api.getItem('__planeto_save'); return s === null ? null : JSON.parse(s); },
  });

  addEventListener('message', (e) => {
    if (e.source !== parent || e.data?.planeto !== 1 || e.data.kind !== 'snapshot') return;
    post({ kind: 'snapshot', id: e.data.id, title: document.title, text: (document.body?.innerText ?? '').slice(0, 60000), html: document.documentElement.outerHTML.slice(0, 200000) });
  });
  addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href]');
    if (a && cfg.base) {
      const ref = a.getAttribute('href');
      if (e.defaultPrevented || ref.startsWith('#')) return;
      const u = new URL(ref, here);
      e.preventDefault();
      if (u.origin === new URL(here).origin) post({ kind: 'nav', url: tidy(u.href) }); else if (/^https?:$/.test(u.protocol)) post({ kind: 'link', url: u.href });
      return;
    }
    if (a && /^https?:$/.test(a.protocol) && a.origin !== new URL(location.href).origin && !e.defaultPrevented) { e.preventDefault(); post({ kind: 'link', url: a.href }); }
  });
  addEventListener('pointerdown', () => post({ kind: 'focus' }), true);
  const loaded = () => post({ kind: 'loaded', url: tidy(here), title: document.title });
  if (document.readyState === 'complete') loaded(); else addEventListener('load', loaded);
}
/* c8 ignore stop */
