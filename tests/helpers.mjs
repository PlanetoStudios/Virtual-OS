import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { startServer } from '../src/server.mjs';
import { loadKeys } from '../src/auth.mjs';

export async function boot(dir = mkdtempSync(path.join(tmpdir(), 'planeto-'))) {
  const s = await startServer({ dir, port: 0 });
  const keys = loadKeys(dir);
  const base = `http://127.0.0.1:${s.port}`;
  const raw = (name, args, headers) => fetch(`${base}/api/op/${name}`, { method: 'POST', headers, body: JSON.stringify(args ?? {}) });
  const as = (role) => async (name, args) => {
    const r = await raw(name, args, { 'x-planeto-token': keys[role] });
    const d = await r.json();
    if (!r.ok) throw Object.assign(new Error(d.error), { code: d.code, status: r.status });
    return d;
  };
  return { ...s, dir, base, keys, raw, user: as('user'), agent: as('agent'), async stop(keep) { await s.close(); if (!keep) rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } };
}
