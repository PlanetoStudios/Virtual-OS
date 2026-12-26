/** Persistência: o banco inteiro fica no IndexedDB deste navegador. */
const NAME = 'planeto-virtual-os', KEY = 'planeto.db';
export const state = { bytes: null, exportDb: null, persistent: true, stopped: false, touch, onError: null };

const wait = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
let idb;
async function store(mode, f) {
  if (!idb) {
    const open = indexedDB.open(NAME, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('arquivos');
    idb = await wait(open);
  }
  const tx = idb.transaction('arquivos', mode);
  const done = new Promise((ok, no) => { tx.oncomplete = ok; tx.onabort = tx.onerror = () => no(tx.error); });
  const r = await wait(f(tx.objectStore('arquivos')));
  await done;
  return r;
}

let timer, dirty = false, saving = Promise.resolve();
function touch() {
  dirty = true;
  timer ??= setTimeout(flush, 400);
}
export function flush() {
  clearTimeout(timer);
  timer = null;
  if (!dirty || state.stopped || !state.exportDb || !state.persistent) return saving;
  dirty = false;
  const bytes = state.exportDb();
  saving = saving.then(() => store('readwrite', (s) => s.put(bytes, KEY))).catch((e) => { dirty = true; state.onError?.(e); });
  return saving;
}
export async function replaceDb(bytes) {
  await saving;
  state.stopped = true;
  await store('readwrite', (s) => (bytes ? s.put(bytes, KEY) : s.delete(KEY)));
}

// Uma aba por vez: a nova pede a vez, a antiga grava e para.
let channel;
export async function load(onTaken) {
  try {
    channel = new BroadcastChannel(NAME);
    const mine = Math.random();
    await new Promise((ok) => {
      channel.onmessage = async ({ data }) => {
        if (data.kind === 'livre') return ok();
        if (data.kind === 'vez' && data.id !== mine) { await flush(); state.stopped = true; channel.postMessage({ kind: 'livre' }); onTaken(); }
      };
      channel.postMessage({ kind: 'vez', id: mine });
      setTimeout(ok, 350);
    });
  } catch { /* sem BroadcastChannel: segue sem a proteção */ }
  try { state.bytes = (await store('readonly', (s) => s.get(KEY))) ?? null; } catch { state.persistent = false; }
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => document.hidden && flush());
  navigator.storage?.persist?.().catch(() => {});
}
