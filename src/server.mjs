import http from 'node:http';
import { createReadStream, existsSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PlanetoOS } from './os.mjs';
import { contentHandler } from './content-server.mjs';
import { VERSION, WEB_DIR, dataDir } from './paths.mjs';
import { OsError } from './errors.mjs';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
const BODY_MAX = 16 * 1024 * 1024;

async function readJson(req) {
  const chunks = [];
  let n = 0;
  for await (const c of req) {
    if ((n += c.length) > BODY_MAX) throw new OsError('Requisição grande demais', 'quota', 413);
    chunks.push(c);
  }
  try { return chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}; } catch { throw new OsError('JSON inválido'); }
}
const listen = (srv, port, host) => new Promise((ok, no) => { srv.once('error', no); srv.listen(port, host, () => { srv.off('error', no); ok(srv.address().port); }); });

export async function startServer({ dir = dataDir(), port = Number(process.env.PLANETO_PORT ?? 4860), host = process.env.PLANETO_HOST || '127.0.0.1', idleExitMin = 0 } = {}) {
  const allowedHosts = (process.env.PLANETO_ALLOWED_HOSTS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const os = new PlanetoOS(dir, { allowedHosts });

  const json = (res, code, data) => { const b = JSON.stringify(data); res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); res.end(b); };
  const ui = http.createServer(async (req, res) => {
    try {
      // Host e Origin barram DNS rebinding e páginas de terceiros; o token barra o resto.
      if (!os.hostAllowed(req.headers.host)) return json(res, 403, { error: 'Host não permitido' });
      const origin = req.headers.origin;
      if (origin && origin !== `http://${req.headers.host}`) return json(res, 403, { error: 'Origem não permitida' });
      const url = new URL(req.url, 'http://x');
      if (url.pathname.startsWith('/api/')) return await api(req, res, url);
      return serveStatic(req, res, url.pathname);
    } catch (e) {
      if (res.headersSent) return res.end();
      if (!(e instanceof OsError)) console.error(e);
      json(res, e.status ?? 500, { error: e instanceof OsError ? e.message : 'Erro interno: ' + e.message, code: e.code });
    }
  });

  async function api(req, res, url) {
    if (url.pathname === '/api/health') return json(res, 200, { name: 'planeto-virtual-os', version: VERSION });
    if (url.pathname === '/api/login' && req.method === 'POST') {
      const s = os.auth.redeem(String((await readJson(req)).code ?? ''));
      return s ? json(res, 200, s) : json(res, 401, { error: 'Link de acesso expirado ou já usado' });
    }
    const role = os.auth.roleOf(req.headers['x-planeto-token']);
    if (!role) return json(res, 401, { error: 'Acesso não autorizado' });
    if (url.pathname === '/api/events' && req.method === 'GET') return events(req, res, role);
    if (url.pathname === '/api/link' && req.method === 'POST' && role === 'user') return json(res, 200, { url: `http://127.0.0.1:${os.ports.ui}/#codigo=${os.auth.loginCode('user')}` });
    const m = /^\/api\/op\/([a-z_]+)$/.exec(url.pathname);
    if (m && req.method === 'POST') return json(res, 200, await os.call(m[1], await readJson(req), { role }));
    return json(res, 404, { error: 'Rota não encontrada' });
  }
  function events(req, res, role) {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
    res.write(':ok\n\n');
    const remove = os.addClient({ kind: role === 'user' ? 'user' : 'screen', send: (m) => { if (res.writableLength > 8e6) res.destroy(); else res.write(`data: ${m}\n\n`); } });
    const beat = setInterval(() => res.write(':\n\n'), 20_000);
    res.on('close', () => { clearInterval(beat); remove(); os.lastActivity = Date.now(); });
  }
  function serveStatic(req, res, p) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'Método não permitido' });
    const file = path.resolve(WEB_DIR, '.' + (p === '/' ? '/index.html' : decodeURIComponent(p)));
    if (!file.startsWith(WEB_DIR + path.sep) || !existsSync(file) || !statSync(file).isFile()) return json(res, 404, { error: 'Não encontrado' });
    const h = req.headers.host.replace(/:\d+$/, '');
    res.writeHead(200, {
      'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY',
      'content-security-policy': `default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; frame-src http://${h}:${os.ports.content} https: http:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    });
    createReadStream(file).pipe(res);
  }

  const content = http.createServer(contentHandler(os));
  // Se a porta preferida estiver ocupada por outro programa, usa a próxima livre.
  for (let p = port, i = 0; ; p = port && p + 2, i++) {
    try {
      os.ports.ui = await listen(ui, p, host);
      try { os.ports.content = await listen(content, p && p + 1, host); } catch (e) { await new Promise((r) => ui.close(r)); throw e; }
      break;
    } catch (e) {
      if (e.code !== 'EADDRINUSE' || i >= 10) { await os.close(); throw e; }
    }
  }
  const info = path.join(dir, 'runtime.json');
  writeFileSync(info, JSON.stringify({ port: os.ports.ui, content_port: os.ports.content, pid: process.pid, version: VERSION }), { mode: 0o600 });

  let closed;
  const close = () => (closed ??= (async () => {
    clearInterval(idle);
    rmSync(info, { force: true });
    for (const s of [ui, content]) { s.closeAllConnections(); await new Promise((r) => s.close(r)); }
    await os.close();
  })());
  const idle = setInterval(() => {
    if (idleExitMin && !os.hasClient('user') && Date.now() - os.lastActivity > idleExitMin * 60_000) os.onShutdown?.();
  }, 60_000);
  idle.unref();
  os.onShutdown = () => close().then(() => process.exit(0));
  os.onReset = () => close().then(() => {
    for (const f of ['planeto.db', 'planeto.db-wal', 'planeto.db-shm', 'auth.json', 'screen-profile']) rmSync(path.join(dir, f), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    process.exit(0);
  });
  return { os, close, port: os.ports.ui, contentPort: os.ports.content };
}
