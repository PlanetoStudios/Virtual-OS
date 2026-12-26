import { OsError, notFound } from './errors.mjs';

export const LIMITS = { file: 10 * 1024 * 1024, total: 500 * 1024 * 1024, nodes: 50_000 };
const ROOT = 1, TRASH = 2;

const MIME = {
  html: 'text/html', htm: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json',
  txt: 'text/plain', md: 'text/markdown', csv: 'text/csv', xml: 'application/xml', svg: 'image/svg+xml', png: 'image/png',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', ico: 'image/x-icon', mp3: 'audio/mpeg',
  ogg: 'audio/ogg', wav: 'audio/wav', mp4: 'video/mp4', webm: 'video/webm', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf',
  wasm: 'application/wasm', pdf: 'application/pdf', py: 'text/x-python', ts: 'text/x-typescript',
};
export const mimeOf = (name) => MIME[name.split('.').pop().toLowerCase()] ?? 'application/octet-stream';

/** Normaliza um caminho virtual. ".." nunca passa da raiz; não existe caminho do host aqui. */
export function norm(p, cwd = '/') {
  if (typeof p !== 'string' || !p) throw new OsError('Caminho vazio');
  if (p.length > 4096) throw new OsError('Caminho longo demais');
  const out = [];
  for (const part of (p.startsWith('/') ? p : `${cwd}/${p}`).split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') out.pop();
    else out.push(checkName(part));
  }
  return '/' + out.join('/');
}
export function checkName(n) {
  // eslint-disable-next-line no-control-regex
  if (!n || n === '.' || n === '..' || /[\/\u0000-\u001f\u007f]/.test(n) || Buffer.byteLength(n) > 255) {
    throw new OsError(`Nome inválido: ${JSON.stringify(n).slice(0, 80)}`);
  }
  return n;
}
export const dirname = (p) => p.slice(0, p.lastIndexOf('/')) || '/';
export const basename = (p) => p.slice(p.lastIndexOf('/') + 1);
export const join = (a, b) => (a === '/' ? '/' + b : `${a}/${b}`);
export const within = (p, dir) => dir === '/' || p === dir || p.startsWith(dir + '/');

export class Vfs {
  constructor(db, onChange = () => {}) {
    this.db = db;
    this.onChange = onChange;
    const now = Date.now();
    db.run("INSERT OR IGNORE INTO nodes(id,parent_id,name,type,created_at,modified_at) VALUES(1,NULL,'','dir',?,?)", now, now);
    db.run("INSERT OR IGNORE INTO nodes(id,parent_id,name,type,created_at,modified_at) VALUES(2,NULL,'#lixeira','dir',?,?)", now, now);
  }

  #child(pid, name) {
    return this.db.get('SELECT id,parent_id,name,type,size,created_at,modified_at FROM nodes WHERE parent_id=? AND name=?', pid, name);
  }
  #find(path) {
    let n = { id: ROOT, name: '', type: 'dir', size: 0 };
    for (const part of path.split('/').filter(Boolean)) {
      if (n.type !== 'dir') return null;
      n = this.#child(n.id, part);
      if (!n) return null;
    }
    return n;
  }
  #need(path, type) {
    const n = this.#find(path);
    if (!n) throw notFound(`Não encontrado: ${path}`);
    if (type && n.type !== type) throw new OsError(type === 'dir' ? `Não é uma pasta: ${path}` : `É uma pasta: ${path}`);
    return n;
  }
  #info(n, path) {
    return {
      name: n.name || '/', path, type: n.type === 'dir' ? 'folder' : 'file', size: n.size,
      ...(n.type === 'file' && { mime: mimeOf(n.name) }), created_at: n.created_at, modified_at: n.modified_at,
    };
  }
  #changed(...paths) {
    this.onChange([...new Set(paths)]);
  }
  usage() {
    const r = this.db.get('SELECT COALESCE(SUM(size),0) bytes, COUNT(*) n FROM nodes');
    return { bytes: r.bytes, nodes: r.n - 2, limit_bytes: LIMITS.total, limit_nodes: LIMITS.nodes, limit_file_bytes: LIMITS.file };
  }
  #quota(extraBytes, extraNodes) {
    const u = this.usage();
    if (u.bytes + extraBytes > LIMITS.total) throw new OsError('Disco virtual cheio (limite de 500 MB). Esvazie a lixeira ou apague arquivos.', 'quota');
    if (u.nodes + extraNodes > LIMITS.nodes) throw new OsError('Limite de arquivos do disco virtual atingido', 'quota');
  }

  exists(p) { return !!this.#find(norm(p)); }
  isDir(p) { return this.#find(norm(p))?.type === 'dir'; }
  stat(p) { p = norm(p); return this.#info(this.#need(p), p); }
  list(p) {
    p = norm(p);
    const d = this.#need(p, 'dir');
    return this.db.all("SELECT id,name,type,size,created_at,modified_at FROM nodes WHERE parent_id=? ORDER BY type='file', name COLLATE NOCASE", d.id)
      .map((n) => this.#info(n, join(p, n.name)));
  }
  read(p) {
    p = norm(p);
    const n = this.#need(p, 'file');
    return Buffer.from(this.db.get('SELECT content FROM nodes WHERE id=?', n.id).content ?? []);
  }
  mkdir(p) {
    p = norm(p);
    return this.db.tx(() => {
      let id = ROOT, cur = '';
      const created = [];
      for (const part of p.split('/').filter(Boolean)) {
        cur += '/' + part;
        const n = this.#child(id, part);
        if (n) {
          if (n.type !== 'dir') throw new OsError(`Já existe um arquivo em ${cur}`);
          id = n.id;
        } else {
          this.#quota(0, 1);
          const now = Date.now();
          id = Number(this.db.run("INSERT INTO nodes(parent_id,name,type,created_at,modified_at) VALUES(?,?,'dir',?,?)", id, part, now, now).lastInsertRowid);
          created.push(cur);
        }
      }
      if (created.length) this.#changed(...created.map(dirname));
      return { path: p, created: created.length > 0, id };
    });
  }
  write(p, data) {
    p = norm(p);
    if (p === '/') throw new OsError('Não é possível escrever na raiz');
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
    if (buf.length > LIMITS.file) throw new OsError('Arquivo maior que o limite de 10 MB', 'quota');
    return this.db.tx(() => {
      const old = this.#find(p);
      if (old?.type === 'dir') throw new OsError(`É uma pasta: ${p}`);
      this.#quota(buf.length - (old?.size ?? 0), old ? 0 : 1);
      const now = Date.now();
      if (old) this.db.run('UPDATE nodes SET content=?,size=?,modified_at=? WHERE id=?', buf, buf.length, now, old.id);
      else {
        const { id } = this.mkdir(dirname(p));
        this.db.run("INSERT INTO nodes(parent_id,name,type,content,size,created_at,modified_at) VALUES(?,?,'file',?,?,?,?)", id, basename(p), buf, buf.length, now, now);
      }
      this.#changed(dirname(p), p);
      return { ...this.stat(p), created: !old };
    });
  }
  move(from, to) {
    from = norm(from); to = norm(to);
    const n = this.#need(from);
    if (n.id === ROOT) throw new OsError('Não é possível mover a raiz');
    if (from === to) return this.stat(to);
    if (within(to, from)) throw new OsError('Não é possível mover uma pasta para dentro dela mesma');
    if (this.#find(to)) throw new OsError(`Já existe um item em ${to}`, 'exists');
    const dir = this.#need(dirname(to), 'dir');
    this.db.run('UPDATE nodes SET parent_id=?,name=?,modified_at=? WHERE id=?', dir.id, basename(to), Date.now(), n.id);
    this.#changed(dirname(from), dirname(to), from);
    return this.stat(to);
  }
  rename(p, name) {
    p = norm(p);
    return this.move(p, join(dirname(p), checkName(name)));
  }
  copy(from, to) {
    from = norm(from); to = norm(to);
    const n = this.#need(from);
    if (within(to, from)) throw new OsError('O destino precisa ser diferente da origem e não pode estar dentro dela');
    if (this.#find(to)) throw new OsError(`Já existe um item em ${to}`, 'exists');
    const dir = this.#need(dirname(to), 'dir');
    const sum = this.db.get(`${TREE} SELECT COALESCE(SUM(size),0) b, COUNT(*) c FROM nodes WHERE id IN (SELECT id FROM t)`, n.id);
    this.#quota(sum.b, sum.c);
    this.db.tx(() => {
      const dup = (srcId, pid, name) => {
        const now = Date.now();
        const id = Number(this.db.run('INSERT INTO nodes(parent_id,name,type,content,size,created_at,modified_at) SELECT ?,?,type,content,size,?,? FROM nodes WHERE id=?', pid, name, now, now, srcId).lastInsertRowid);
        for (const c of this.db.all('SELECT id,name FROM nodes WHERE parent_id=?', srcId)) dup(c.id, id, c.name);
      };
      dup(n.id, dir.id, basename(to));
    });
    this.#changed(dirname(to));
    return this.stat(to);
  }

  /** Exclusão reversível: vai para a lixeira. */
  trash(p) {
    p = norm(p);
    const n = this.#need(p);
    if (n.id === ROOT) throw new OsError('Excluir a raiz do sistema é bloqueado', 'blocked');
    this.db.run('UPDATE nodes SET parent_id=?,name=?,trashed_at=?,orig_path=? WHERE id=?', TRASH, String(n.id), Date.now(), p, n.id);
    this.#changed(dirname(p), p);
    return { trash_id: n.id, path: p, restorable: true };
  }
  trashList() {
    return this.db.all('SELECT id,type,size,trashed_at,orig_path FROM nodes WHERE parent_id=2 ORDER BY trashed_at DESC')
      .map((n) => ({ trash_id: n.id, name: basename(n.orig_path), original_path: n.orig_path, type: n.type === 'dir' ? 'folder' : 'file', size: n.size, trashed_at: n.trashed_at }));
  }
  restore(id) {
    const n = this.db.get('SELECT id,orig_path FROM nodes WHERE id=? AND parent_id=2', id);
    if (!n) throw notFound('Item não está na lixeira');
    let to = n.orig_path;
    for (let i = 1; this.#find(to); i++) to = suffix(n.orig_path, i);
    const dir = this.mkdir(dirname(to));
    this.db.run('UPDATE nodes SET parent_id=?,name=?,trashed_at=NULL,orig_path=NULL WHERE id=?', dir.id, basename(to), id);
    this.#changed(dirname(to));
    return this.stat(to);
  }
  /** Exclusão definitiva de um item (ou de tudo) que já está na lixeira. */
  purge(id) {
    const r = id === undefined
      ? this.db.run('DELETE FROM nodes WHERE parent_id=2')
      : this.db.run('DELETE FROM nodes WHERE id=? AND parent_id=2', id);
    if (id !== undefined && !r.changes) throw notFound('Item não está na lixeira');
    this.#changed('#lixeira');
    return { purged: true };
  }

  search(query, { path = '/', content = false, limit = 100 } = {}) {
    path = norm(path);
    this.#need(path, 'dir');
    const q = query.toLowerCase();
    const out = [];
    for (const f of this.walk(path)) {
      if (out.length >= limit) break;
      if (f.name.toLowerCase().includes(q)) out.push({ ...f, match: 'nome' });
      else if (content && f.type === 'file' && f.size < 1024 * 1024) {
        const buf = this.read(f.path);
        if (buf.includes(0)) continue;
        const lines = buf.toString('utf8').split('\n');
        const i = lines.findIndex((l) => l.toLowerCase().includes(q));
        if (i >= 0) out.push({ ...f, match: 'conteúdo', line: i + 1, snippet: lines[i].trim().slice(0, 200) });
      }
    }
    return out;
  }
  *walk(p) {
    for (const f of this.list(p)) {
      yield f;
      if (f.type === 'folder') yield* this.walk(f.path);
    }
  }
}

const TREE = 'WITH RECURSIVE t(id) AS (SELECT ? UNION ALL SELECT n.id FROM nodes n JOIN t ON n.parent_id=t.id)';
export function suffix(p, i) {
  const b = basename(p), dot = b.lastIndexOf('.');
  const [stem, ext] = dot > 0 ? [b.slice(0, dot), b.slice(dot)] : [b, ''];
  return join(dirname(p), `${stem} (${i})${ext}`);
}
