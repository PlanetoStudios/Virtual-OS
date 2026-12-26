/** Conexão com o servidor: token, operações e fluxo de eventos. */
const params = new URLSearchParams(location.hash.slice(1));
export const isScreen = params.has('tela');
const KEY = 'planeto-token';
let token = null;

export async function login() {
  const code = params.get('codigo');
  if (code) {
    history.replaceState(null, '', location.pathname);
    const r = await fetch('/api/login', { method: 'POST', body: JSON.stringify({ code }) });
    if (r.ok) {
      token = (await r.json()).token;
      if (!isScreen) localStorage.setItem(KEY, token);
      return true;
    }
  }
  token = localStorage.getItem(KEY);
  if (!token) return false;
  const r = await fetch('/api/op/system_get_status', { method: 'POST', headers: { 'x-planeto-token': token }, body: '{}' });
  if (r.status === 401) localStorage.removeItem(KEY);
  return r.ok;
}

export async function op(name, args = {}) {
  let r;
  try { r = await fetch(`/api/op/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-planeto-token': token }, body: JSON.stringify(args) }); }
  catch { throw new Error('Sem conexão com o servidor do Planeto'); }
  const d = await r.json();
  if (!r.ok) throw Object.assign(new Error(d.error ?? `Erro ${r.status}`), { code: d.code });
  return d;
}

const subs = new Map();
export function on(type, f) {
  if (!subs.has(type)) subs.set(type, new Set());
  subs.get(type).add(f);
  return () => subs.get(type).delete(f);
}
export const fire = (type, data) => { for (const f of [...(subs.get(type) ?? [])]) try { f(data); } catch (e) { console.error(e); } };

/** fetch em vez de EventSource: permite mandar o token em cabeçalho, sem cookie nem URL. */
export async function listen({ up, down }) {
  for (let wait = 500; ; wait = Math.min(wait * 2, 8000)) {
    try {
      const r = await fetch('/api/events', { headers: { 'x-planeto-token': token } });
      if (r.status === 401) return down(true);
      if (r.ok) {
        const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
        await up();
        wait = 500;
        let buf = '';
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += value;
          const parts = buf.split('\n\n');
          buf = parts.pop();
          for (const p of parts) if (p.startsWith('data: ')) { const m = JSON.parse(p.slice(6)); fire(m.type, m.data); }
        }
      }
    } catch (e) { console.debug('eventos', e); }
    down(false);
    await new Promise((ok) => setTimeout(ok, wait));
  }
}
