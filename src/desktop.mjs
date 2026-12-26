import { randomBytes } from 'node:crypto';
import { OsError, notFound } from './errors.mjs';
import { modelerOf } from './models.mjs';
import { basename, dirname, mimeOf, norm } from './vfs.mjs';

export const uid = (p) => p + randomBytes(5).toString('hex');

/** Apps nativos. essential: não pode ser desinstalado. multi: aceita várias janelas. */
export const BUILTIN = {
  files: { name: 'Arquivos', description: 'Explorador do disco virtual', essential: true, multi: true, w: 860, h: 540 },
  browser: { name: 'Navegador', description: 'Abre suas páginas e sites públicos', essential: true, w: 1000, h: 640 },
  terminal: { name: 'Terminal', description: 'Shell virtual com sandbox JavaScript', essential: true, w: 760, h: 460 },
  settings: { name: 'Configurações', description: 'Aparência, permissões e contas', essential: true, w: 800, h: 580 },
  store: { name: 'Loja', description: 'Instale aplicativos e jogos', essential: true, w: 860, h: 580 },
  taskmanager: { name: 'Gerenciador de tarefas', description: 'Processos, recursos e registro de atividades', essential: true, w: 760, h: 520 },
  email: { name: 'Email', description: 'Contas virtuais e provedores autorizados', w: 960, h: 600 },
  editor: { name: 'Editor de código', description: 'Edite HTML, CSS, JavaScript e mais', multi: true, w: 900, h: 600 },
  notepad: { name: 'Bloco de notas', description: 'Texto simples', multi: true, w: 560, h: 440 },
  calculator: { name: 'Calculadora', description: 'Operações básicas e científicas', w: 320, h: 480 },
  games: { name: 'Jogos', description: 'Sua biblioteca de jogos', w: 800, h: 540 },
  modeler2d: { name: 'Modelador 2D', description: 'Desenhe personagens e cenários e exporte como código', multi: true, w: 1040, h: 680 },
  modeler3d: { name: 'Modelador 3D', description: 'Monte objetos em 3D e exporte como código', multi: true, w: 1080, h: 700 },
  projects: { name: 'Projetos', description: 'Projetos e quadro de tarefas', w: 920, h: 580 },
};
const VIEWER = { name: 'Visualizador', multi: true, w: 720, h: 540, hidden: true };

export class Desktop {
  constructor(os) {
    this.os = os;
    this.db = os.db;
  }
  removed() { return this.db.setting('builtins_removed', []); }
  isInstalled(id) { return id in BUILTIN ? !this.removed().includes(id) : !!this.os.packages.get(id); }
  apps() {
    const removed = this.removed();
    return [
      ...Object.entries(BUILTIN).filter(([id]) => !removed.includes(id)).map(([id, a]) => ({ id, name: a.name, description: a.description, builtin: true, essential: !!a.essential })),
      ...this.os.packages.list('app').map((p) => ({ id: p.id, name: p.name, description: p.description, builtin: false, essential: false, icon: p.icon, color: p.color })),
    ];
  }
  resolveApp(q) {
    if (q === 'viewer' || q in BUILTIN) return q;
    const s = q.toLowerCase();
    const hit = Object.entries(BUILTIN).find(([, a]) => a.name.toLowerCase() === s)?.[0] ?? this.os.packages.find(q)?.id;
    if (!hit) throw notFound(`Aplicativo não encontrado: ${q}`);
    return hit;
  }

  #row(r) {
    return { id: r.id, app: r.app_id, title: r.title, state: JSON.parse(r.state), geom: JSON.parse(r.geom), minimized: !!r.minimized, maximized: !!r.maximized, z: r.z, opened_at: r.opened_at };
  }
  windows() { return this.db.all('SELECT * FROM windows ORDER BY z').map(this.#row); }
  window(id) {
    const r = this.db.get('SELECT * FROM windows WHERE id=?', id);
    if (!r) throw notFound(`Janela não encontrada: ${id}`);
    return this.#row(r);
  }
  byApp(app) { return this.windows().filter((w) => w.app === app).at(-1); }
  #top() { return (this.db.get('SELECT MAX(z) z FROM windows').z ?? 0) + 1; }
  #emit(id) { this.os.emit('window', this.window(id)); }

  create(app, { title, state = {}, w, h, id = uid('w') }) {
    const n = this.db.get('SELECT COUNT(*) n FROM windows').n;
    if (n >= 40) throw new OsError('Limite de 40 janelas abertas atingido', 'quota');
    const off = (n % 8) * 30;
    const geom = { x: 90 + off, y: 40 + off, w, h };
    this.db.run('INSERT INTO windows(id,app_id,title,state,geom,z,opened_at) VALUES(?,?,?,?,?,?,?)', id, app, title, JSON.stringify(state), JSON.stringify(geom), this.#top(), Date.now());
    this.#emit(id);
    return this.window(id);
  }
  open(q, { path, state } = {}) {
    const app = this.resolveApp(q);
    if (!(app in BUILTIN) && app !== 'viewer') return this.os.packages.launch(app);
    if (!(app === 'viewer' || this.isInstalled(app))) throw new OsError(`${BUILTIN[app].name} não está instalado. Instale pela loja (app_install).`);
    if (app === 'browser') return path ? this.os.browser.open(path).window : this.os.browser.ensureWindow();
    const def = BUILTIN[app] ?? VIEWER;
    if (path) {
      path = norm(path);
      const st = this.os.vfs.stat(path);
      if (app === 'files' && st.type === 'file') path = dirname(path);
      if (['editor', 'notepad', 'viewer', 'modeler2d', 'modeler3d'].includes(app)) {
        if (st.type === 'folder') throw new OsError(`É uma pasta: ${path}`);
        const same = this.windows().find((w) => w.app === app && w.state.path === path);
        if (same) return this.focus(same.id);
      }
      state = { ...state, path };
    }
    if (!def.multi) {
      const w = this.byApp(app);
      if (w) {
        if (state) this.update(w.id, { state: { ...w.state, ...state } });
        return this.focus(w.id);
      }
    }
    const title = path && app !== 'files' ? `${basename(path)} — ${def.name}` : def.name;
    return this.create(app, { title, state: state ?? {}, w: def.w, h: def.h });
  }
  openFile(p) {
    p = norm(p);
    const st = this.os.vfs.stat(p);
    if (st.type === 'folder') return this.open('files', { path: p });
    const mime = mimeOf(p);
    if (mime === 'text/html') return this.os.browser.open(p).window;
    const modeler = modelerOf(p);
    if (modeler && this.isInstalled(modeler)) return this.open(modeler, { path: p });
    if (/^(image|audio|video)\//.test(mime)) return this.open('viewer', { path: p });
    if (/\.(txt|log)$/i.test(p) && this.isInstalled('notepad')) return this.open('notepad', { path: p });
    if (this.os.vfs.read(p).subarray(0, 8000).includes(0)) throw new OsError('Não há aplicativo para abrir este arquivo binário');
    return this.open(this.isInstalled('editor') ? 'editor' : 'notepad', { path: p });
  }
  focus(id) {
    const w = this.window(id);
    const top = this.#top();
    if (w.minimized || w.z !== top - 1) {
      this.db.run('UPDATE windows SET z=?,minimized=0 WHERE id=?', top, id);
      this.#emit(id);
    }
    return this.window(id);
  }
  update(id, { geom, minimized, maximized, state, title }) {
    const w = this.window(id);
    if (state && JSON.stringify(state).length > 200_000) throw new OsError('Estado da janela grande demais', 'quota');
    this.db.run('UPDATE windows SET geom=?,minimized=?,maximized=?,state=?,title=? WHERE id=?',
      JSON.stringify(geom ?? w.geom), +(minimized ?? w.minimized), +(maximized ?? w.maximized), JSON.stringify(state ?? w.state), title ?? w.title, id);
    this.#emit(id);
    return this.window(id);
  }
  close({ window_id, app, force }) {
    if (!window_id && !app) throw new OsError('Informe window_id ou app');
    const list = window_id ? [this.window(window_id)] : this.windows().filter((w) => w.app === this.resolveApp(app));
    if (!list.length) throw notFound(`${app} não está aberto`);
    const dirty = list.filter((w) => w.state.dirty);
    if (dirty.length && !force) throw new OsError(`Há alterações não salvas em: ${dirty.map((w) => w.title).join(', ')}. Use force=true para descartar.`, 'unsaved');
    for (const w of list) {
      this.db.run('DELETE FROM windows WHERE id=?', w.id);
      this.os.web.drop(w.id);
      for (const t of w.state.tabs ?? []) this.os.web.drop(t.id);
      this.os.emit('window_closed', { id: w.id });
    }
    return { closed: list.map((w) => w.id) };
  }

  notify(title, body = '', app = null) {
    const ts = Date.now();
    const id = Number(this.db.run('INSERT INTO notifications(title,body,app,ts) VALUES(?,?,?,?)', title, body, app, ts).lastInsertRowid);
    this.db.run('DELETE FROM notifications WHERE id<=?', id - 200);
    const n = { id, title, body, app, read: 0, ts };
    this.os.emit('notification', n);
    return n;
  }
  notifications() { return this.db.all('SELECT * FROM notifications ORDER BY id DESC LIMIT 100'); }

  settings() {
    return { theme: 'dark', wallpaper: 'horizonte', accent: 'ambar', clock24: true, username: 'Usuário', page_network: false, reduce_notifications: false, ...this.db.setting('desktop', {}) };
  }
  customize(patch) {
    if (patch.wallpaper && !['horizonte', 'aneis', 'dunas', 'cometa'].includes(patch.wallpaper)) {
      const st = this.os.vfs.stat(patch.wallpaper);
      if (!st.mime?.startsWith('image/')) throw new OsError('O papel de parede precisa ser uma imagem');
      patch.wallpaper = st.path;
    }
    const s = { ...this.settings(), ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) };
    this.db.setSetting('desktop', s);
    this.os.emit('settings', s);
    return s;
  }
}
