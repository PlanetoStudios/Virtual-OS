import { MessageChannel, Worker } from 'node:worker_threads';
import { OsError } from './errors.mjs';

export const SANDBOX = { memoryMb: 64, timeoutMs: 5000, maxTimeoutMs: 30_000, outputBytes: 100_000, concurrent: 4 };

/**
 * Executa JavaScript em QuickJS (WebAssembly) dentro de uma worker thread.
 * O código convidado só enxerga as funções de `fsApi`; não há process, rede ou disco do host.
 */
export class Sandbox {
  constructor() {
    this.running = new Map();
    this.seq = 0;
  }
  run({ code, file, argv = [], stdin = '', cwd = '/', fsApi, timeoutMs = SANDBOX.timeoutMs }) {
    if (this.running.size >= SANDBOX.concurrent) throw new OsError('Limite de execuções simultâneas do sandbox atingido', 'quota');
    timeoutMs = Math.min(Math.max(timeoutMs, 100), SANDBOX.maxTimeoutMs);
    const id = ++this.seq;
    return new Promise((resolve) => {
      const { port1, port2 } = new MessageChannel();
      const flag = new Int32Array(new SharedArrayBuffer(4));
      const worker = new Worker(new URL('./sandbox-worker.mjs', import.meta.url), {
        workerData: { code, file, argv, stdin, cwd, timeoutMs, flag, port: port2, memoryMb: SANDBOX.memoryMb, outputBytes: SANDBOX.outputBytes },
        transferList: [port2],
        env: {}, // nenhuma variável de ambiente do host chega à worker
        stdin: false, execArgv: [], resourceLimits: { maxOldGenerationSizeMb: 192, stackSizeMb: 4 },
      });
      const started = Date.now();
      let done = false;
      const finish = (r) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        this.running.delete(id);
        port1.close();
        worker.terminate();
        resolve({ ...r, ms: Date.now() - started });
      };
      this.running.set(id, { id, label: file ?? '(código direto)', started, kill: () => finish({ output: '', exit_code: 137, error: 'Processo encerrado' }) });
      // Rede de segurança caso o interrupt handler do QuickJS não dispare.
      const timer = setTimeout(() => finish({ output: '', exit_code: 124, error: `Tempo limite excedido (${timeoutMs} ms)` }), timeoutMs + 3000);
      port1.on('message', ({ fn, args }) => {
        let reply;
        try {
          if (!Object.hasOwn(fsApi, fn)) throw new OsError('Função não permitida');
          reply = { ok: fsApi[fn](...args) };
        } catch (e) {
          reply = { err: e.message };
        }
        port1.postMessage(reply);
        Atomics.store(flag, 0, 1);
        Atomics.notify(flag, 0);
      });
      worker.on('message', finish);
      worker.on('error', (e) => finish({ output: '', exit_code: 1, error: `Falha no sandbox: ${e.message}` }));
      worker.on('exit', () => finish({ output: '', exit_code: 1, error: 'O sandbox terminou inesperadamente' }));
    });
  }
  list() {
    return [...this.running.values()].map(({ id, label, started }) => ({ id, label, started }));
  }
  kill(id) {
    const r = this.running.get(id);
    if (!r) return false;
    r.kill();
    return true;
  }
}
