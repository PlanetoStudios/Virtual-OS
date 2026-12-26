import { randomBytes } from 'node:crypto';
import { OsError } from './errors.mjs';
import { norm } from './vfs.mjs';

const SCOPE_MAX = 2_000_000;

/** Registro das páginas próprias em execução (abas, jogos e apps web): endereço assinado, console e armazenamento. */
export class WebRuntime {
  constructor(os) {
    this.os = os;
    this.targets = new Map();
  }
  /** Prepara o carregamento; cada carga recebe um nonce para separar mensagens antigas das novas. */
  load(target, { root, file, scope }) {
    root = norm(root); file = norm(file);
    const nonce = randomBytes(6).toString('hex');
    this.targets.set(target, { nonce, root, file, scope, entries: [], rendered: false });
    const rel = file.slice(root === '/' ? 1 : root.length + 1).split('/').map(encodeURIComponent).join('/');
    return { nonce, content_path: `${this.os.auth.signContent(root, scope)}/${rel}`, root };
  }
  drop(target) { this.targets.delete(target); }
  get(target) { return this.targets.get(target); }

  report(target, nonce, entries) {
    const t = this.targets.get(target);
    if (!t || t.nonce !== nonce) return { ignored: true };
    t.rendered = true;
    for (const e of entries) {
      // Duas telas abertas executam a mesma página: não duplica a mesma mensagem.
      const same = t.entries.find((x) => x.level === e.level && x.message === e.message && x.line === e.line && x.source === e.source);
      if (same) same.count++;
      else if (t.entries.length < 200) t.entries.push({ ...e, count: 1, ts: Date.now() });
    }
    if (entries.some((e) => e.level === 'error')) this.os.emit('console', { target });
    return { ok: true };
  }

  storage(scope) {
    return Object.fromEntries(this.os.db.all('SELECT key,value FROM web_storage WHERE scope=?', scope).map((r) => [r.key, r.value]));
  }
  setStorage(target, key, value) {
    const t = this.targets.get(target);
    if (!t) throw new OsError('Página não está aberta');
    const db = this.os.db;
    if (key === undefined) db.run('DELETE FROM web_storage WHERE scope=?', t.scope);
    else if (value == null) db.run('DELETE FROM web_storage WHERE scope=? AND key=?', t.scope, key);
    else {
      const used = db.get('SELECT COALESCE(SUM(LENGTH(key)+LENGTH(value)),0) n FROM web_storage WHERE scope=? AND key<>?', t.scope, key).n;
      if (used + key.length + value.length > SCOPE_MAX) throw new OsError('Armazenamento da página cheio (2 MB)', 'quota');
      db.run('INSERT INTO web_storage(scope,key,value,updated_at) VALUES(?,?,?,?) ON CONFLICT(scope,key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at', t.scope, key, value, Date.now());
    }
    return { ok: true };
  }
}
