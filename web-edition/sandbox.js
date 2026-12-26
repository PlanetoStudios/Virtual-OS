/** Mesmo QuickJS do servidor, em um Web Worker. A worker lê uma cópia dos arquivos e envia cada alteração. */
import workerCode from 'planeto:sandbox-worker';
import { OsError } from '../src/errors.mjs';

export const SANDBOX = { memoryMb: 64, timeoutMs: 5000, maxTimeoutMs: 30_000, outputBytes: 100_000, concurrent: 2 };
const SNAPSHOT_MAX = 20_000_000;
let url;

export class Sandbox {
  running = new Map();
  seq = 0;
  run({ code, file, argv = [], stdin = '', cwd = '/', fsApi, timeoutMs = SANDBOX.timeoutMs }) {
    if (this.running.size >= SANDBOX.concurrent) throw new OsError('Limite de execuções simultâneas do sandbox atingido', 'quota');
    timeoutMs = Math.min(Math.max(timeoutMs, 100), SANDBOX.maxTimeoutMs);
    const files = {}, dirs = [];
    let total = 0;
    const walk = (d) => {
      dirs.push(d);
      for (const n of fsApi.list(d)) {
        const p = d === '/' ? `/${n}` : `${d}/${n}`;
        if (!fsApi.isFile(p)) walk(p);
        else if ((total += (files[p] = fsApi.read(p)).length) > SNAPSHOT_MAX) throw new OsError('Os arquivos do disco virtual passam do limite do sandbox na versão web (20 MB)', 'quota');
      }
    };
    walk('/');
    const id = ++this.seq, started = Date.now();
    return new Promise((resolve) => {
      url ??= URL.createObjectURL(new Blob([workerCode], { type: 'text/javascript' }));
      const worker = new Worker(url, { type: 'module' });
      const bad = [];
      let timer, done = false;
      const finish = (r) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        this.running.delete(id);
        worker.terminate();
        if (bad.length) r = { ...r, exit_code: r.exit_code || 1, error: [r.error, ...bad].filter(Boolean).join('\n') };
        resolve({ ...r, ms: Date.now() - started });
      };
      this.running.set(id, { id, label: file ?? '(código direto)', started, kill: () => finish({ output: '', exit_code: 137, error: 'Processo encerrado' }) });
      timer = setTimeout(() => finish({ output: '', exit_code: 124, error: `Tempo limite excedido (${timeoutMs} ms)` }), timeoutMs + 6000);
      worker.onerror = (e) => finish({ output: '', exit_code: 1, error: `Falha no sandbox: ${e.message ?? 'a worker não iniciou'}` });
      worker.onmessage = ({ data }) => {
        if (data.result) return finish(data.result);
        try { if (['write', 'mkdir', 'trash'].includes(data.fn)) fsApi[data.fn](...data.args); } catch (e) { bad.push(e.message); }
      };
      worker.postMessage({ code, file, argv, stdin, cwd, timeoutMs, memoryMb: SANDBOX.memoryMb, outputBytes: SANDBOX.outputBytes, files, dirs });
    });
  }
  list() { return [...this.running.values()].map(({ id, label, started }) => ({ id, label, started })); }
  kill(id) { const r = this.running.get(id); r?.kill(); return !!r; }
}
