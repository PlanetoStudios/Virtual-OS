import { parentPort, receiveMessageOnPort, workerData as W } from 'node:worker_threads';
import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';
import variant from '@jitl/quickjs-singlefile-mjs-release-sync';

const { port, flag } = W;
/** Chamada síncrona ao processo principal: bloqueia só esta worker. */
function host(fn, ...args) {
  Atomics.store(flag, 0, 0);
  port.postMessage({ fn, args });
  Atomics.wait(flag, 0, 0, W.timeoutMs);
  const m = receiveMessageOnPort(port)?.message;
  if (!m) throw new Error('Sem resposta do sistema de arquivos');
  if (m.err) throw new Error(m.err);
  return m.ok;
}

let output = '', truncated = false;
const print = (s) => {
  if (truncated) return;
  output += s + '\n';
  if (output.length > W.outputBytes) {
    output = output.slice(0, W.outputBytes) + '\n[saída truncada]\n';
    truncated = true;
  }
};

const resolvePath = (base, p) => {
  const out = [];
  for (const x of (p.startsWith('/') ? p : `${base}/${p}`).split('/')) {
    if (x === '..') out.pop();
    else if (x && x !== '.') out.push(x);
  }
  return '/' + out.join('/');
};
const dirOf = (p) => p.slice(0, p.lastIndexOf('/')) || '/';
function resolveModule(base, name) {
  if (!/^\.{0,2}\//.test(name)) throw new Error(`Módulo indisponível no sandbox: ${name} (use caminhos relativos)`);
  const p = resolvePath(base, name);
  for (const c of [p, p + '.js', p + '.mjs', p + '.json', p + '/index.js']) if (host('isFile', c)) return c;
  throw new Error(`Módulo não encontrado: ${name}`);
}

const PRELUDE = `(() => {
  const H = globalThis.__host; delete globalThis.__host;
  const call = (fn, ...a) => { const r = JSON.parse(H(fn, JSON.stringify(a))); if ('err' in r) throw new Error(r.err); return r.ok; };
  const fmt = (v, d = 0, seen = []) => {
    if (typeof v === 'string') return d ? JSON.stringify(v) : v;
    if (typeof v === 'function') return '[Function ' + (v.name || 'anônima') + ']';
    if (typeof v === 'bigint') return v + 'n';
    if (v === null || typeof v !== 'object') return Object.is(v, -0) ? '-0' : String(v);
    if (v instanceof Error) return v.name + ': ' + v.message + (v.stack ? '\\n' + v.stack.trimEnd() : '');
    if (v instanceof Date) return v.toISOString();
    if (seen.includes(v)) return '[Circular]';
    if (d > 3) return Array.isArray(v) ? '[Array]' : '[Object]';
    const s = [...seen, v];
    if (Array.isArray(v)) return '[' + (v.length ? ' ' + v.slice(0, 200).map(x => fmt(x, d + 1, s)).join(', ') + ' ' : '') + ']';
    if (v instanceof Map) return 'Map(' + v.size + ') { ' + [...v].map(([k, x]) => fmt(k, d + 1, s) + ' => ' + fmt(x, d + 1, s)).join(', ') + ' }';
    if (v instanceof Set) return 'Set(' + v.size + ') { ' + [...v].map(x => fmt(x, d + 1, s)).join(', ') + ' }';
    const e = Object.entries(v);
    return e.length ? '{ ' + e.map(([k, x]) => k + ': ' + fmt(x, d + 1, s)).join(', ') + ' }' : '{}';
  };
  const out = (...a) => call('__print', a.map(x => fmt(x)).join(' '));
  globalThis.console = { log: out, info: out, debug: out, warn: out, error: out, table: out };
  const io = JSON.parse(globalThis.__io); delete globalThis.__io;
  const abs = p => String(p).startsWith('/') ? String(p) : io.cwd + '/' + p;
  const fs = {
    readFileSync: p => call('read', abs(p)),
    writeFileSync: (p, d) => { call('write', abs(p), String(d)); },
    appendFileSync: (p, d) => { const f = abs(p); call('write', f, (call('exists', f) ? call('read', f) : '') + d); },
    existsSync: p => call('exists', abs(p)),
    readdirSync: p => call('list', abs(p ?? '.')),
    mkdirSync: p => { call('mkdir', abs(p)); },
    unlinkSync: p => { call('trash', abs(p)); },
  };
  fs.promises = Object.fromEntries(Object.entries(fs).map(([k, f]) => [k.replace('Sync', ''), async (...a) => f(...a)]));
  globalThis.fs = fs;
  class Exit { constructor(c) { this.__exit = c; } }
  globalThis.process = { argv: ['js', io.file ?? '-e', ...io.argv], env: {}, platform: 'planeto', stdin: io.stdin, cwd: () => io.cwd,
    exitCode: 0, exit: (c = 0) => { throw new Exit(c); }, stdout: { write: s => { out(String(s).replace(/\\n$/, '')); return true; } } };
  // Laço de eventos com tempo virtual: temporizadores disparam em ordem, sem espera real.
  let timers = [], tid = 0, now = 0;
  const add = (every) => (f, ms = 0, ...a) => { const id = ++tid; ms = Math.max(+ms || 0, every ? 1 : 0); timers.push({ id, at: now + ms, f, a, ms, every }); return id; };
  globalThis.setTimeout = add(false); globalThis.setInterval = add(true);
  globalThis.clearTimeout = globalThis.clearInterval = id => { timers = timers.filter(t => t.id !== id); };
  globalThis.queueMicrotask = f => { Promise.resolve().then(f); };
  const cache = {};
  const require = base => name => {
    name = String(name).replace(/^node:/, '');
    if (name === 'fs') return fs;
    if (name === 'fs/promises') return fs.promises;
    const file = call('__resolve', base, name);
    if (cache[file]) return cache[file].exports;
    const module = cache[file] = { exports: {} };
    const src = call('read', file);
    if (file.endsWith('.json')) return module.exports = JSON.parse(src);
    run(src, file, module);
    return module.exports;
  };
  const mainFn = (module, exports, require, __filename, __dirname, __src) => eval(__src);
  const run = (src, file, module) => {
    const dir = file ? file.slice(0, file.lastIndexOf('/')) || '/' : io.cwd;
    (0, eval)('(function(module,exports,require,__filename,__dirname){' + src + '\\n})//# sourceURL=' + (file ?? 'codigo'))(module, module.exports, require(dir), file, dir);
  };
  // O programa principal usa eval direto para devolver o último valor: assim um main() rejeitado vira erro visível.
  return { run: (src, file) => { const m = { exports: {} }; const v = mainFn(m, m.exports, require(file ? file.slice(0, file.lastIndexOf('/')) || '/' : io.cwd), file, io.cwd, src); return v instanceof Promise ? v : undefined; },
    tick: () => { if (!timers.length) return false; timers.sort((a, b) => a.at - b.at || a.id - b.id); const t = timers.shift(); now = t.at;
      if (t.every) timers.push({ ...t, at: now + t.ms }); t.f(...t.a); return true; } };
})()`;

const trace = (st) => {
  const l = String(st ?? '').split('\n').filter((x) => x.trim() && !x.includes('planeto:prelude'));
  return l.length ? '\n' + l.slice(0, 8).join('\n') : '';
};
const FS_MODULE = `const f = globalThis.fs; export default f;
export const { readFileSync, writeFileSync, appendFileSync, existsSync, readdirSync, mkdirSync, unlinkSync, promises } = f;`;

async function main() {
  const QuickJS = await newQuickJSWASMModuleFromVariant(variant);
  const rt = QuickJS.newRuntime();
  rt.setMemoryLimit(W.memoryMb * 1024 * 1024);
  rt.setMaxStackSize(512 * 1024);
  const deadline = Date.now() + W.timeoutMs;
  rt.setInterruptHandler(() => Date.now() > deadline);
  rt.setModuleLoader(
    (name) => {
      try { return name === 'planeto:fs' ? FS_MODULE : host('read', name); } catch (e) { return { error: e }; }
    },
    (base, name) => {
      try { return /^(node:)?fs$/.test(name) ? 'planeto:fs' : resolveModule(base.startsWith('/') ? dirOf(base) : W.cwd, name); } catch (e) { return { error: e }; }
    },
  );
  const ctx = rt.newContext();
  const special = { __print: (s) => print(s), __resolve: resolveModule };
  const h = ctx.newFunction('__host', (fnH, argsH) => {
    let r;
    try {
      const fn = ctx.getString(fnH), args = JSON.parse(ctx.getString(argsH));
      r = { ok: (special[fn] ?? ((...a) => host(fn, ...a)))(...args) ?? null };
    } catch (e) {
      r = { err: e.message };
    }
    return ctx.newString(JSON.stringify(r));
  });
  ctx.setProp(ctx.global, '__host', h);
  ctx.setProp(ctx.global, '__io', ctx.newString(JSON.stringify({ cwd: W.cwd, file: W.file, argv: W.argv, stdin: W.stdin })));

  const kit = ctx.unwrapResult(ctx.evalCode(PRELUDE, 'planeto:prelude'));
  let exit = null, error;
  const fail = (handle) => {
    const e = ctx.dump(handle);
    handle.dispose();
    if (e && typeof e === 'object' && '__exit' in e) exit = Number(e.__exit) || 0;
    else if (Date.now() > deadline) { exit = 124; error = `Tempo limite excedido (${W.timeoutMs} ms)`; }
    else { exit = 1; error = e?.name ? `${e.name}: ${e.message}${trace(e.stack)}` : String(e); }
  };
  const settle = (r) => { if (r.error) fail(r.error); else return r.value; };
  const jobs = () => {
    while (exit === null && rt.hasPendingJob()) {
      const r = rt.executePendingJobs(200);
      if (r.error) fail(r.error);
      if (Date.now() > deadline) { exit = 124; error = `Tempo limite excedido (${W.timeoutMs} ms)`; }
    }
  };

  const isModule = W.file?.endsWith('.mjs') || /^\s*(import[\s{*]|export\s)/m.test(W.code);
  let promise;
  if (isModule) promise = settle(ctx.evalCode(W.code, W.file ?? 'codigo.mjs', { type: 'module' }));
  else {
    promise = settle(ctx.callFunction(ctx.getProp(kit, 'run'), ctx.undefined, ctx.newString(W.code), W.file ? ctx.newString(W.file) : ctx.undefined));
  }
  jobs();
  const tick = ctx.getProp(kit, 'tick');
  while (exit === null) {
    const more = settle(ctx.callFunction(tick, ctx.undefined));
    if (exit !== null) break;
    jobs();
    if (!more || !ctx.dump(more)) break;
  }
  // Módulos avaliam para uma promise; uma rejeição ali é erro do programa.
  if (exit === null && promise && ctx.typeof(promise) === 'object') {
    const st = ctx.getPromiseState(promise);
    if (st.type === 'rejected') fail(st.error);
  }
  if (exit === null) exit = Number(ctx.dump(ctx.unwrapResult(ctx.evalCode('process.exitCode')))) || 0;
  parentPort.postMessage({ output, exit_code: exit, error });
}
main().catch((e) => parentPort.postMessage({ output, exit_code: 1, error: String(e?.message ?? e) }));
