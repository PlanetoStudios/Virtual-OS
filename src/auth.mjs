import { createHmac, randomBytes, timingSafeEqual, createCipheriv, createDecipheriv } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const rnd = (n = 32) => randomBytes(n).toString('base64url');
const same = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};

export function loadKeys(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, 'auth.json');
  if (!existsSync(file)) {
    try {
      writeFileSync(file, JSON.stringify({ user: rnd(), agent: rnd(), secret: rnd() }), { mode: 0o600, flag: 'wx' });
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
  }
  return JSON.parse(readFileSync(file, 'utf8'));
}

/**
 * Dois papéis: "user" (interface aberta pela pessoa) e "agent" (MCP e tela headless).
 * O papel agent passa pelo controle de permissões e nunca aprova os próprios pedidos.
 */
export class Auth {
  constructor(dir) {
    this.keys = loadKeys(dir);
    this.codes = new Map();
  }
  roleOf(token) {
    if (!token) return null;
    if (same(token, this.keys.user)) return 'user';
    if (same(token, this.keys.agent)) return 'agent';
    return null;
  }
  /** Código de uso único, para não colocar o token permanente em URLs. */
  loginCode(role) {
    const code = rnd(18);
    this.codes.set(code, { role, exp: Date.now() + 10 * 60_000 });
    return code;
  }
  redeem(code) {
    const c = this.codes.get(code);
    this.codes.delete(code);
    if (!c || c.exp < Date.now()) return null;
    return { role: c.role, token: this.keys[c.role] };
  }

  /** URL de conteúdo assinada: dá acesso somente à pasta `root`. */
  signContent(root, scope) {
    const payload = Buffer.from(JSON.stringify({ r: root, s: scope })).toString('base64url');
    return `/s/${this.#mac(payload)}/${payload}`;
  }
  openContent(sig, payload) {
    if (!same(sig, this.#mac(payload))) return null;
    const { r, s } = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return { root: r, scope: s };
  }
  #mac(p) {
    return createHmac('sha256', this.keys.secret).update('content:' + p).digest('base64url').slice(0, 32);
  }

  // Credenciais de email externo em repouso: AES-256-GCM.
  encrypt(obj) {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', this.#encKey(), iv);
    const body = Buffer.concat([c.update(JSON.stringify(obj)), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
  }
  decrypt(s) {
    const b = Buffer.from(s, 'base64');
    const d = createDecipheriv('aes-256-gcm', this.#encKey(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString());
  }
  #encKey() {
    return createHmac('sha256', this.keys.secret).update('email-credentials').digest();
  }
}
