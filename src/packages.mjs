import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import nodePath from 'node:path';
import { CATALOG_DIR } from './paths.mjs';
import { OsError, notFound } from './errors.mjs';
import { BUILTIN } from './desktop.mjs';
import { basename, join, norm } from './vfs.mjs';

const FOLDER = { game: '/Jogos', app: '/Aplicativos' };
const slug = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

/** Jogos e aplicativos web: mesmos pacotes, mesmas regras de isolamento. */
export class Packages {
  constructor(os) {
    this.os = os;
    this.db = os.db;
  }
  catalog(kind) {
    const dir = nodePath.join(CATALOG_DIR, kind === 'game' ? 'games' : 'apps');
    if (!existsSync(dir)) return [];
    return readdirSync(dir).filter((d) => existsSync(nodePath.join(dir, d, 'manifest.json'))).map((d) => ({ id: d, ...JSON.parse(readFileSync(nodePath.join(dir, d, 'manifest.json'), 'utf8')), dir: nodePath.join(dir, d) }));
  }
  list(kind) { return this.db.all('SELECT * FROM packages WHERE kind=? ORDER BY name COLLATE NOCASE', kind); }
  get(id) { return this.db.get('SELECT * FROM packages WHERE id=?', id); }
  find(q) { return this.db.get('SELECT * FROM packages WHERE id=? OR LOWER(name)=LOWER(?)', q, q); }

  install(kind, { id, path, name, description, files, width, height }) {
    if (id && !files && !path) {
      if (kind === 'app' && id in BUILTIN) {
        const removed = this.os.desktop.removed();
        if (!removed.includes(id)) throw new OsError(`${BUILTIN[id].name} já está instalado`, 'exists');
        this.db.setSetting('builtins_removed', removed.filter((x) => x !== id));
        this.os.emit('apps');
        return { id, name: BUILTIN[id].name, installed: true };
      }
      const c = this.catalog(kind).find((x) => x.id === id);
      if (!c) throw notFound(`Não há ${id} no catálogo. Para criar um novo, envie name e files.`);
      this.#free(id, kind);
      const dest = join(FOLDER[kind], id);
      this.#clear(dest);
      for (const f of hostFiles(c.dir)) if (f !== 'manifest.json') this.os.vfs.write(join(dest, f), readFileSync(nodePath.join(c.dir, f)));
      return this.#register(kind, { ...c, path: dest, source: 'catalogo' });
    }
    if (files) {
      if (!name && !id) throw new OsError('Informe name ou o id do pacote');
      id ??= slug(name);
      if (!id) throw new OsError('Nome inválido');
      this.#free(id, kind);
      const dest = join(FOLDER[kind], id);
      const list = files.map((f) => ({ to: norm(f.path, dest), content: f.content }));
      if (list.some((f) => !f.to.startsWith(dest + '/'))) throw new OsError('Os arquivos precisam ficar dentro da pasta do pacote');
      if (!list.some((f) => f.to === dest + '/index.html')) throw new OsError('Falta o arquivo index.html');
      this.#clear(dest);
      this.db.tx(() => list.forEach((f) => this.os.vfs.write(f.to, f.content)));
      return this.#register(kind, { id, name: name ?? id, description, width, height, path: dest, source: 'criado' });
    }
    if (!path) throw new OsError('Informe o id do catálogo, path ou files');
    path = norm(path);
    if (!this.os.vfs.isDir(path) || !this.os.vfs.exists(join(path, 'index.html'))) throw new OsError(`${path} precisa ser uma pasta com index.html`);
    let m = {};
    if (this.os.vfs.exists(join(path, 'manifest.json'))) {
      try { m = JSON.parse(this.os.vfs.read(join(path, 'manifest.json')).toString('utf8')) ?? {}; } catch { throw new OsError('manifest.json inválido'); }
    }
    id ??= slug(name ?? basename(path));
    if (!id) throw new OsError('Nome inválido');
    this.#free(id, kind);
    const num = (v, d) => (Number.isFinite(v) ? v : d);
    const str = (v) => (typeof v === 'string' ? v.slice(0, 300) : undefined);
    return this.#register(kind, { id, name: name ?? str(m.name) ?? basename(path), description: description ?? str(m.description), version: str(m.version), icon: str(m.icon), color: str(m.color), width: width ?? num(m.width), height: height ?? num(m.height), path, source: 'pasta' });
  }
  #free(id, kind) {
    if (id in BUILTIN || id === 'viewer') throw new OsError(`O id ${id} é reservado`, 'exists');
    const p = this.get(id);
    if (p && (p.kind !== kind || p.source !== 'criado')) throw new OsError(`${p.name} já está instalado`, 'exists');
  }
  #clear(dest) {
    // Reinstalar não destrói edições: a versão anterior vai para a lixeira.
    if (this.os.vfs.exists(dest)) this.os.vfs.trash(dest);
  }
  #register(kind, p) {
    const color = /^#[0-9a-f]{6}$/i.test(p.color ?? '') ? p.color : kind === 'game' ? '#b5533c' : '#4d7c8a';
    const clamp = (v, lo, hi, d) => Math.min(hi, Math.max(lo, Math.round(v ?? d)));
    this.db.run('INSERT OR REPLACE INTO packages(id,kind,name,version,description,path,entry,icon,color,width,height,source,installed_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',
      p.id, kind, p.name.slice(0, 80), p.version ?? '1.0.0', p.description ?? '', p.path, 'index.html', (p.icon ?? (kind === 'game' ? '🎮' : '📦')).slice(0, 8), color, clamp(p.width, 240, 1600, 720), clamp(p.height, 200, 1200, 520), p.source, Date.now());
    this.os.emit('apps');
    return this.get(p.id);
  }
  uninstall(id, kind, deleteSaves) {
    if (kind === 'app' && id in BUILTIN) {
      if (BUILTIN[id].essential) throw new OsError(`${BUILTIN[id].name} é essencial e não pode ser removido`);
      if (!this.os.desktop.isInstalled(id)) throw notFound('Não está instalado');
      if (this.os.desktop.byApp(id)) this.os.desktop.close({ app: id });
      this.db.setSetting('builtins_removed', [...this.os.desktop.removed(), id]);
      this.os.emit('apps');
      return { uninstalled: id };
    }
    const p = this.get(id);
    if (!p || p.kind !== kind) throw notFound(`Não está instalado: ${id}`);
    if (this.os.desktop.byApp(id)) this.os.desktop.close({ app: id });
    this.db.run('DELETE FROM packages WHERE id=?', id);
    // Pacotes registrados a partir de uma pasta do usuário não levam a pasta junto.
    if (p.source !== 'pasta' && this.os.vfs.exists(p.path)) this.os.vfs.trash(p.path);
    if (deleteSaves) this.db.run('DELETE FROM web_storage WHERE scope=?', `pkg:${id}`);
    this.os.emit('apps');
    return { uninstalled: id, files: p.source === 'pasta' ? `mantidos em ${p.path}` : 'na lixeira', saves: deleteSaves ? 'apagados' : 'mantidos' };
  }

  #load(windowId, p) {
    return this.os.web.load(windowId, { root: p.path, file: join(p.path, p.entry), scope: `pkg:${p.id}` });
  }
  launch(id) {
    const p = this.get(id);
    if (!p) throw notFound(`Não está instalado: ${id}`);
    if (!this.os.vfs.exists(join(p.path, p.entry))) throw notFound(`Arquivo principal ausente: ${join(p.path, p.entry)}`);
    const d = this.os.desktop;
    let w = d.byApp(id);
    // Relançar recarrega: é assim que alterações no código aparecem.
    if (w) w = d.update(w.id, { state: { web: this.#load(w.id, p) } });
    else {
      w = d.create(id, { title: p.name, w: p.width, h: p.height + 38, state: {} });
      w = d.update(w.id, { state: { web: this.#load(w.id, p) } });
    }
    return d.focus(w.id);
  }
  restore() {
    for (const w of this.os.desktop.windows()) {
      if (!w.state.web) continue;
      const p = this.get(w.app);
      if (p && this.os.vfs.exists(join(p.path, p.entry))) this.os.desktop.update(w.id, { state: { web: this.#load(w.id, p) } });
      else this.os.desktop.close({ window_id: w.id });
    }
  }
}

function hostFiles(dir, base = '') {
  return readdirSync(nodePath.join(dir, base)).flatMap((f) => {
    const rel = base ? `${base}/${f}` : f;
    return statSync(nodePath.join(dir, rel)).isDirectory() ? hostFiles(dir, rel) : [rel];
  });
}
