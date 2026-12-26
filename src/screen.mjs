import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { OsError } from './errors.mjs';

const W = 1280, H = 800;
const env = process.env;
const CANDIDATES = [
  '/opt/pw-browsers/chromium', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge', '/snap/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  ...[env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean).flatMap((d) => [path.join(d, 'Google/Chrome/Application/chrome.exe'), path.join(d, 'Microsoft/Edge/Application/msedge.exe')]),
];
export const findChrome = () => (env.PLANETO_CHROME ? (existsSync(env.PLANETO_CHROME) ? env.PLANETO_CHROME : null) : CANDIDATES.find((p) => existsSync(p)) ?? null);

const KEYS = { Enter: [13, '\r'], Escape: [27], Tab: [9], Backspace: [8], Delete: [46], ArrowLeft: [37], ArrowUp: [38], ArrowRight: [39], ArrowDown: [40], Home: [36], End: [35], PageUp: [33], PageDown: [34], Space: [32, ' '] };

/**
 * Tela headless: abre a mesma interface em um Chrome próprio, com o papel "agent".
 * Serve para capturas e para executar páginas quando ninguém está com o desktop aberto.
 * O controle usa pipe (não porta TCP), então outros programas não conseguem se conectar.
 */
export class Screen {
  constructor(os) { this.os = os; this.proc = null; this.pending = new Map(); this.seq = 0; }
  get available() { return !!findChrome(); }
  get active() { return !!this.proc; }

  async ensure() {
    clearTimeout(this.idle);
    this.idle = setTimeout(() => this.stop(), 10 * 60_000);
    this.idle.unref();
    this.starting ??= this.#start().catch((e) => { this.stop(); throw e; });
    return this.starting;
  }
  async #start() {
    const bin = findChrome();
    if (!bin) throw new OsError('Nenhum Chrome, Chromium ou Edge encontrado. Instale um deles ou defina PLANETO_CHROME; enquanto isso, abra o desktop no seu navegador.', 'unavailable');
    const args = ['--headless=new', '--remote-debugging-pipe', `--user-data-dir=${path.join(this.os.dir, 'screen-profile')}`, `--window-size=${W},${H}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-networking', '--mute-audio', '--hide-scrollbars'];
    if (process.getuid?.() === 0) args.push('--no-sandbox'); // o Chrome recusa iniciar como root sem isto
    const proc = (this.proc = spawn(bin, [...args, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] }));
    const gone = () => { if (this.proc === proc) this.stop(); };
    proc.on('exit', gone);
    proc.on('error', gone);
    proc.stdio[3].on('error', gone);
    let buf = Buffer.alloc(0);
    proc.stdio[4].on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      for (let i; (i = buf.indexOf(0)) >= 0; buf = buf.subarray(i + 1)) {
        const m = JSON.parse(buf.subarray(0, i).toString());
        const p = this.pending.get(m.id);
        if (p) { this.pending.delete(m.id); clearTimeout(p.t); m.error ? p.reject(new OsError(`Tela virtual: ${m.error.message}`)) : p.resolve(m.result); }
      }
    });
    const { targetId } = await this.#cmd('Target.createTarget', { url: 'about:blank' });
    this.sid = (await this.#cmd('Target.attachToTarget', { targetId, flatten: true })).sessionId;
    await this.#cmd('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false }, true);
    const ready = this.os.waitClient('screen', 10_000);
    await this.#cmd('Page.navigate', { url: `http://127.0.0.1:${this.os.ports.ui}/#codigo=${this.os.auth.loginCode('agent')}&tela=1` }, true);
    if (!(await ready)) throw new OsError('A tela virtual não conseguiu carregar o desktop');
    await new Promise((r) => setTimeout(r, 400));
  }
  #cmd(method, params = {}, session = false) {
    return new Promise((resolve, reject) => {
      if (!this.proc) return reject(new OsError('A tela virtual foi encerrada'));
      const id = ++this.seq;
      const t = setTimeout(() => { this.pending.delete(id); reject(new OsError('A tela virtual não respondeu')); }, 15_000);
      this.pending.set(id, { resolve, reject, t });
      this.proc.stdio[3].write(JSON.stringify({ id, method, params, ...(session && { sessionId: this.sid }) }) + '\0');
    });
  }
  async screenshot() {
    await this.ensure();
    await new Promise((r) => setTimeout(r, 300)); // deixa animações de janela terminarem
    const { data } = await this.#cmd('Page.captureScreenshot', { format: 'png' }, true);
    return { image: data, mime: 'image/png', width: W, height: H };
  }
  async click({ x, y, button, double }) {
    await this.ensure();
    await this.#cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }, true);
    for (let n = 1; n <= (double ? 2 : 1); n++) {
      await this.#cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button, clickCount: n }, true);
      await this.#cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button, clickCount: n }, true);
    }
    return { clicked: { x, y } };
  }
  async type({ text }) {
    await this.ensure();
    await this.#cmd('Input.insertText', { text }, true);
    return { typed: text.length };
  }
  async key({ key, ctrl, shift, hold_ms }) {
    await this.ensure();
    const known = KEYS[key];
    if (!known && [...key].length !== 1) throw new OsError(`Tecla desconhecida: ${key}. Use ${Object.keys(KEYS).join(', ')} ou um caractere.`);
    const text = known ? known[1] : key;
    const ev = { key: key === 'Space' ? ' ' : key, code: known ? key : /[a-z]/i.test(key) ? `Key${key.toUpperCase()}` : /\d/.test(key) ? `Digit${key}` : '', windowsVirtualKeyCode: known ? known[0] : key.toUpperCase().charCodeAt(0), modifiers: (ctrl ? 2 : 0) | (shift ? 8 : 0) };
    await this.#cmd('Input.dispatchKeyEvent', { type: text && !ctrl ? 'keyDown' : 'rawKeyDown', ...ev, ...(text && !ctrl && { text }) }, true);
    if (hold_ms) await new Promise((r) => setTimeout(r, hold_ms));
    await this.#cmd('Input.dispatchKeyEvent', { type: 'keyUp', ...ev }, true);
    return { pressed: key };
  }
  stop() {
    clearTimeout(this.idle);
    const p = this.proc;
    this.proc = null;
    this.starting = undefined;
    for (const x of this.pending.values()) { clearTimeout(x.t); x.reject(new OsError('A tela virtual foi encerrada')); }
    this.pending.clear();
    if (!p || p.exitCode !== null || p.signalCode || !p.pid) return Promise.resolve();
    return new Promise((ok) => {
      // Fechamento limpo pelo protocolo encerra também os processos filhos; o sinal fica como último recurso.
      const t = setTimeout(() => p.kill('SIGKILL'), 4000);
      p.once('close', () => { clearTimeout(t); ok(); });
      p.stdio[3].write(JSON.stringify({ id: ++this.seq, method: 'Browser.close' }) + '\0');
    });
  }
}
