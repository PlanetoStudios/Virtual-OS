/** node:worker_threads dentro do Web Worker: o "processo principal" vira uma cópia local dos arquivos. */
const W = await new Promise((ok) => { self.onmessage = (e) => ok(e.data); });
const files = new Map(Object.entries(W.files)), dirs = new Set(W.dirs);
const parent = (p) => p.slice(0, p.lastIndexOf('/')) || '/';
const mkdir = (p) => { for (; !dirs.has(p); p = parent(p)) { if (files.has(p)) throw new Error(`Já existe um arquivo em ${p}`); dirs.add(p); } };
const api = {
  read: (p) => { if (!files.has(p)) throw new Error(dirs.has(p) ? `É uma pasta: ${p}` : `Não encontrado: ${p}`); return files.get(p); },
  exists: (p) => files.has(p) || dirs.has(p),
  isFile: (p) => files.has(p),
  list: (p) => { if (!dirs.has(p)) throw new Error(`Não encontrado: ${p}`); return [...files.keys(), ...dirs].filter((x) => x !== '/' && parent(x) === p).map((x) => x.slice(x.lastIndexOf('/') + 1)).sort(); },
  write: (p, d) => { if (dirs.has(p)) throw new Error(`É uma pasta: ${p}`); mkdir(parent(p)); files.set(p, d); },
  mkdir,
  trash: (p) => { if (!api.exists(p)) throw new Error(`Não encontrado: ${p}`); for (const s of [files, dirs]) for (const x of [...s.keys()]) if (x === p || x.startsWith(p + '/')) s.delete(x); },
};
let reply;
const port = {
  postMessage({ fn, args }) {
    // O prelude do sandbox já entrega caminhos absolutos; aqui só se resolvem "." e "..".
    const out = [];
    for (const x of String(args[0]).split('/')) if (x === '..') out.pop(); else if (x && x !== '.') out.push(x);
    args = ['/' + out.join('/'), ...args.slice(1)];
    try {
      reply = { ok: api[fn](...args) };
      if (['write', 'mkdir', 'trash'].includes(fn)) self.postMessage({ fn, args });
    } catch (e) { reply = { err: e.message }; }
  },
};
export const workerData = { ...W, port, flag: new Int32Array(1) };
export const receiveMessageOnPort = () => ({ message: reply });
export const parentPort = { postMessage: (result) => self.postMessage({ result }) };
/** Atomics.wait não funciona sem memória compartilhada, e aqui a resposta já chegou. */
export const noWait = () => 'ok';
