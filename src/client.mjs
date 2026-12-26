import { spawn } from 'node:child_process';
import { existsSync, openSync, closeSync, readFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { loadKeys } from './auth.mjs';
import { HERE, dataDir } from './paths.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Cliente da API local, usado pelo MCP (papel agent) e pela linha de comando (papel user). */
export class Client {
  constructor(role, dir = dataDir()) { this.role = role; this.dir = dir; }

  async find() {
    try {
      const { port } = JSON.parse(readFileSync(path.join(this.dir, 'runtime.json'), 'utf8'));
      const r = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(2000) });
      if ((await r.json()).name === 'planeto-virtual-os') return port;
    } catch { /* não está no ar */ }
    return null;
  }
  async ensure() {
    let port = await this.find();
    if (port) return port;
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    const log = path.join(this.dir, 'server.log');
    const fd = openSync(log, 'w', 0o600);
    spawn(process.execPath, [path.join(HERE, 'cli.mjs'), 'serve', '--idle-exit=30'], { detached: true, stdio: ['ignore', fd, fd], env: { ...process.env, PLANETO_DATA_DIR: this.dir }, windowsHide: true }).unref();
    closeSync(fd);
    for (let i = 0; i < 75; i++) {
      await sleep(200);
      if ((port = await this.find())) return port;
    }
    throw new Error(`O servidor do Planeto não iniciou. Registro: ${existsSync(log) ? readFileSync(log, 'utf8').trim().slice(-600) : log}`);
  }
  async request(method, route, body, port) {
    const res = await fetch(`http://127.0.0.1:${port}${route}`, {
      method, headers: { 'content-type': 'application/json', 'x-planeto-token': loadKeys(this.dir)[this.role] },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) throw Object.assign(new Error(data.error ?? `HTTP ${res.status}`), { code: data.code, expected: true });
    return data;
  }
  async op(name, args = {}) {
    return this.request('POST', `/api/op/${name}`, args, await this.ensure());
  }
}
