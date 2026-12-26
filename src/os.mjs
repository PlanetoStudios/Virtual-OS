import { spawn } from 'node:child_process';
import { z } from 'zod';
import { openDb } from './db.mjs';
import { Auth } from './auth.mjs';
import { Vfs, mimeOf, norm } from './vfs.mjs';
import { Desktop, BUILTIN, uid } from './desktop.mjs';
import { WebRuntime } from './web.mjs';
import { Browser } from './browser.mjs';
import { Packages } from './packages.mjs';
import { Projects } from './projects.mjs';
import { GUIDE } from './engine-guide.mjs';
import { Models } from './models.mjs';
import { Email } from './email.mjs';
import { Permissions } from './permissions.mjs';
import { Sandbox, SANDBOX } from './sandbox.mjs';
import { Screen } from './screen.mjs';
import { execute } from './shell.mjs';
import { OPS } from './tools.mjs';
import { VERSION } from './paths.mjs';
import { OsError, forbidden, notFound } from './errors.mjs';

/** Núcleo: compõe os módulos e concentra validação, permissões, confirmação e registro em `call`. */
export class PlanetoOS {
  constructor(dir, { allowedHosts = [] } = {}) {
    this.dir = dir;
    this.allowedHosts = new Set(['127.0.0.1', 'localhost', '[::1]', ...allowedHosts]);
    this.ports = { ui: 0, content: 0 };
    this.clients = new Set();
    this.waiting = new Map();
    this.decisions = new Map();
    this.sessions = new Map();
    this.started = Date.now();
    this.lastActivity = Date.now();
    this.db = openDb(dir);
    this.auth = new Auth(dir);
    this.vfs = new Vfs(this.db, (paths) => this.emit('fs', { paths }));
    this.desktop = new Desktop(this);
    this.web = new WebRuntime(this);
    this.browser = new Browser(this);
    this.packages = new Packages(this);
    this.projects = new Projects(this);
    this.models = new Models(this);
    this.email = new Email(this);
    this.permissions = new Permissions(this);
    this.sandbox = new Sandbox();
    this.screen = new Screen(this);
    this.#seed();
    this.browser.restore();
    this.packages.restore();
  }
  #seed() {
    if (this.db.setting('seeded')) return;
    this.db.tx(() => {
      for (const d of ['/Área de Trabalho', '/Documentos', '/Projetos', '/Jogos', '/Aplicativos', '/Imagens', '/Downloads']) this.vfs.mkdir(d);
      this.vfs.write('/Área de Trabalho/Bem-vindo.md', WELCOME);
      this.email.create('voce', 'Você');
      this.email.create('claude', 'Claude');
      if (this.packages.catalog('game').some((g) => g.id === 'orbita')) this.packages.install('game', { id: 'orbita' });
      this.db.setSetting('seeded', true);
    });
  }

  hostAllowed(h) { return !!h && this.allowedHosts.has(h.replace(/:\d+$/, '').toLowerCase()); }

  // ── Telas conectadas ──
  emit(type, data = null) {
    const msg = JSON.stringify({ type, data });
    for (const c of this.clients) c.send(msg);
  }
  addClient(c) {
    this.clients.add(c);
    for (const w of [...(this.clientWaiters ?? [])]) w();
    return () => this.clients.delete(c);
  }
  hasClient(kind) { return [...this.clients].some((c) => !kind || c.kind === kind); }
  waitClient(kind, ms) {
    if (this.hasClient(kind)) return Promise.resolve(true);
    this.clientWaiters ??= new Set();
    return new Promise((resolve) => {
      const done = (v) => { clearTimeout(t); this.clientWaiters.delete(check); resolve(v); };
      const check = () => this.hasClient(kind) && done(true);
      const t = setTimeout(() => done(false), ms);
      this.clientWaiters.add(check);
    });
  }
  /** Pergunta o DOM atual à tela que está executando a página. */
  askPage(target) {
    if (!this.web.get(target)?.rendered || !this.clients.size) return null;
    const id = uid('q');
    return new Promise((resolve) => {
      const t = setTimeout(() => { this.waiting.delete(id); resolve(null); }, 2000);
      this.waiting.set(id, (d) => { clearTimeout(t); this.waiting.delete(id); resolve(d); });
      this.emit('page_request', { id, target });
    });
  }
  /** Garante que uma página própria foi executada em alguma tela e devolve os erros vistos. */
  async renderedFor(target, ctx) {
    if (ctx.role !== 'agent') return {};
    if (!this.clients.size && this.screen.available) await this.screen.ensure().catch(() => {});
    for (let i = 0; i < 50 && this.clients.size && !this.web.get(target)?.rendered; i++) await sleep(100);
    if (this.web.get(target)?.rendered) await sleep(250); // erros logo após a carga
    return this.consoleFor(target, false);
  }
  consoleFor(target, all) {
    const t = this.web.get(target);
    if (!t) throw notFound('Nenhuma página própria neste alvo. Sites externos não expõem o console.');
    const entries = t.entries.filter((e) => all || e.level === 'error' || e.level === 'warn');
    return { rendered: t.rendered, console: entries.map(({ level, message, source, line, count }) => ({ level, message, ...(source && { source }), ...(line && { line }), ...(count > 1 && { count }) })), ...(!t.rendered && { note: 'A página ainda não foi executada: não há tela conectada nem Chrome disponível.' }) };
  }

  // ── Execução de operações ──
  async call(op, rawArgs, ctx) {
    const def = Object.hasOwn(OPS, op) && OPS[op];
    if (!def) throw notFound(`Operação desconhecida: ${op}`);
    this.lastActivity = Date.now();
    const started = Date.now();
    const parsed = def.schema.safeParse(rawArgs ?? {});
    let args = parsed.data, status = 'ok';
    try {
      if (!parsed.success) throw new OsError('Parâmetros inválidos: ' + z.prettifyError(parsed.error).replace(/\s+/g, ' '));
      if (ctx.role !== 'user') {
        if (def.userOnly) throw forbidden('Só a pessoa pode fazer isto, pela interface do desktop.');
        if (!ctx.approved) {
          const { mode, caps } = this.permissions.check(op, args);
          if (mode === 'deny') throw forbidden(`Permissão negada (${caps.join(', ')}). A pessoa pode alterar em Configurações > Permissões.`);
          if (mode === 'ask') {
            status = 'aguardando';
            return await this.#askUser(op, args);
          }
        }
      }
      return (await HANDLERS[op].call(this, args, ctx)) ?? { ok: true };
    } catch (e) {
      status = e.code === 'forbidden' || e.code === 'blocked' ? 'bloqueado' : 'erro';
      throw e;
    } finally {
      if (!def.quiet || status === 'bloqueado') this.#log(ctx.role, op, args ?? {}, status, Date.now() - started);
    }
  }
  #log(actor, op, args, status, ms) {
    try {
      const row = { actor, op, detail: describe(args), status, ms, ts: Date.now() };
      const id = this.db.run('INSERT INTO activity(actor,op,detail,status,ms,ts) VALUES(?,?,?,?,?,?)', actor, op, row.detail, status, ms, row.ts).lastInsertRowid;
      if (Number(id) % 100 === 0) this.db.run('DELETE FROM activity WHERE id<=?', Number(id) - 5000);
      this.emit('activity', { id: Number(id), ...row });
    } catch { /* banco já fechado durante o desligamento */ }
  }

  async #askUser(op, args) {
    const pendingCount = this.db.get("SELECT COUNT(*) n FROM approvals WHERE status='pendente'").n;
    if (pendingCount >= 20) throw new OsError('Há pedidos de confirmação demais aguardando resposta', 'quota');
    const id = uid('c');
    const row = { id, op, title: OPS[op].title, detail: describe(args, 600), ts: Date.now() };
    this.db.run("INSERT INTO approvals(id,op,args,detail,status,ts) VALUES(?,?,?,?,'pendente',?)", id, op, JSON.stringify(args), row.detail, row.ts);
    this.emit('approval', row);
    if (this.hasClient('user')) {
      const decided = await new Promise((resolve) => {
        const t = setTimeout(() => { this.decisions.delete(id); resolve(false); }, 45_000);
        this.decisions.set(id, () => { clearTimeout(t); this.decisions.delete(id); resolve(true); });
      });
      if (decided) {
        const r = this.approvalInfo(id);
        if (r.status === 'recusado') throw forbidden('A pessoa recusou esta ação.');
        if (r.status === 'erro') throw new OsError(r.result.error);
        return r.result;
      }
    }
    return { status: 'aguardando_confirmacao', approval_id: id, message: 'Esta ação precisa da confirmação da pessoa no desktop do Planeto e ainda não foi executada. Se for aprovada, será executada automaticamente. Consulte com system_approval_status.' };
  }
  approvalInfo(id) {
    const a = this.db.get('SELECT * FROM approvals WHERE id=?', id);
    if (!a) throw notFound('Pedido não encontrado');
    return { id: a.id, op: a.op, detail: a.detail, status: a.status, result: a.result ? JSON.parse(a.result) : null, ts: a.ts };
  }
  pendingApprovals() {
    return this.db.all("SELECT id,op,detail,ts FROM approvals WHERE status='pendente' ORDER BY ts").map((a) => ({ ...a, title: OPS[a.op]?.title ?? a.op }));
  }
  async decide(id, approve) {
    const row = this.db.get('SELECT * FROM approvals WHERE id=?', id);
    if (row?.status !== 'pendente') throw notFound('Este pedido já foi respondido');
    let status = 'recusado', result = null;
    // Marca antes de executar para que dois cliques não executem duas vezes.
    this.db.run('UPDATE approvals SET status=? WHERE id=?', approve ? 'executando' : status, id);
    if (approve) {
      try { result = await this.call(row.op, JSON.parse(row.args), { role: 'agent', approved: true }); status = 'aprovado'; }
      catch (e) { result = { error: e.message }; status = 'erro'; }
    }
    // Os argumentos podem ter conteúdo sensível e não são mais necessários.
    this.db.run("UPDATE approvals SET status=?,result=?,args='{}' WHERE id=?", status, JSON.stringify(result ?? null), id);
    this.emit('approval_done', { id, status });
    this.decisions.get(id)?.();
    return this.approvalInfo(id);
  }

  // ── Terminal ──
  session(name) {
    let s = this.sessions.get(name);
    if (!s) {
      if (this.sessions.size >= 50) throw new OsError('Sessões de terminal demais', 'quota');
      const last = this.db.get('SELECT cwd FROM terminal_log WHERE session=? ORDER BY id DESC LIMIT 1', name);
      this.sessions.set(name, (s = { name, cwd: last && this.vfs.isDir(last.cwd) ? last.cwd : '/', env: { HOME: '/', USER: 'planeto' }, queue: Promise.resolve() }));
    }
    return s;
  }
  terminal({ command, session }, ctx) {
    const s = this.session(session);
    // Um comando por vez em cada sessão.
    const run = s.queue.then(async () => {
      if (!this.vfs.isDir(s.cwd)) s.cwd = '/';
      const cwd = s.cwd;
      this.emit('terminal_start', { session, cwd, command, actor: ctx.role });
      const need = (cap) => {
        if (ctx.role === 'user') return;
        const mode = this.permissions.mode(cap);
        if (mode === 'allow' || (mode === 'ask' && ctx.approved)) return;
        throw new OsError(`permissão necessária: ${cap}`, 'blocked', 403);
      };
      let r;
      try {
        r = await execute(command, s, {
          vfs: this.vfs, need, actor: ctx.role, op: (o, a) => this.call(o, a, ctx),
          history: () => this.db.all('SELECT command FROM terminal_log WHERE session=? ORDER BY id DESC LIMIT 100', session).map((x) => x.command).reverse(),
          runSandbox: (o) => this.runSandbox(o, need),
        });
      } catch (e) {
        r = { output: `erro interno: ${e.message}`, exit_code: 1 };
      }
      if (r.clear) this.db.run('DELETE FROM terminal_log WHERE session=?', session);
      const row = { session, cwd, command, output: r.output, exit_code: r.exit_code, actor: ctx.role, ts: Date.now() };
      const id = Number(this.db.run('INSERT INTO terminal_log(session,cwd,command,output,exit_code,actor,ts) VALUES(?,?,?,?,?,?,?)', session, cwd, command.slice(0, 10_000), r.output, r.exit_code, ctx.role, row.ts).lastInsertRowid);
      this.db.run('DELETE FROM terminal_log WHERE id<=?', id - 1000);
      this.emit('terminal', { id, ...row, new_cwd: s.cwd, clear: !!r.clear });
      return { output: r.output, exit_code: r.exit_code, cwd: s.cwd };
    });
    s.queue = run.catch(() => {});
    return run;
  }
  runSandbox(opts, need) {
    need('fs.read');
    const v = this.vfs;
    return this.sandbox.run({
      ...opts,
      fsApi: {
        read: (p) => v.read(p).toString('utf8'), exists: (p) => v.exists(p), isFile: (p) => v.exists(p) && !v.isDir(p),
        list: (p) => v.list(p).map((f) => f.name),
        write: (p, d) => { need('fs.write'); v.write(p, d); }, mkdir: (p) => { need('fs.write'); v.mkdir(p); }, trash: (p) => { need('fs.delete'); v.trash(p); },
      },
    });
  }
  processes() {
    return [
      ...this.desktop.windows().map((w) => ({ id: w.id, kind: 'janela', app: w.app, name: w.title, started: w.opened_at })),
      ...this.sandbox.list().map((p) => ({ id: `js-${p.id}`, kind: 'sandbox', name: p.label, started: p.started })),
    ];
  }

  status() {
    const mem = process.memoryUsage();
    return {
      name: 'Planeto Virtual OS', version: VERSION, uptime_s: Math.round((Date.now() - this.started) / 1000),
      screens: { user: [...this.clients].filter((c) => c.kind === 'user').length, headless: this.screen.active, headless_available: this.screen.available },
      windows: this.desktop.windows().map((w) => ({ window_id: w.id, app: w.app, title: w.title, minimized: w.minimized })),
      disk: this.vfs.usage(),
      server: { memory_bytes: mem.rss, sandbox_running: this.sandbox.running.size },
      limits: { sandbox_memory_mb: SANDBOX.memoryMb, sandbox_timeout_ms: SANDBOX.timeoutMs, sandbox_concurrent: SANDBOX.concurrent },
      installed: { apps: this.desktop.apps().length, games: this.packages.list('game').length },
      unread_email: this.email.accounts().filter((a) => a.kind === 'virtual').reduce((n, a) => n + a.unread, 0),
      permissions: Object.fromEntries(this.permissions.list().map((p) => [p.id, p.mode])),
      pending_approvals: this.pendingApprovals().map(({ id, op, detail }) => ({ approval_id: id, op, detail })),
    };
  }
  async close() {
    await this.screen.stop(); // o Chrome precisa soltar o perfil antes de a pasta ser apagada
    this.db.close();
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SECRET = new Set(['content', 'body', 'password', 'files', 'state', 'data', 'old_text', 'new_text', 'text', 'value', 'model']);
/** Resumo para o registro: nunca inclui conteúdo de arquivos, corpo de email ou senhas. */
function describe(args, max = 300) {
  return Object.entries(args).filter(([, v]) => v !== undefined && v !== false && v !== '').map(([k, v]) => {
    if (SECRET.has(k)) return k === 'files' ? `files=${v.length}` : `${k}=(${typeof v === 'string' ? v.length : '…'})`;
    const s = typeof v === 'string' ? v : JSON.stringify(v);
    return `${k}=${s.length > 160 ? s.slice(0, 160) + '…' : s}`;
  }).join('  ').slice(0, max);
}
const win = (w) => ({ window_id: w.id, app: w.app, title: w.title });

/** Abre o navegador padrão do host. O endereço é montado aqui; nada vem do chamador. */
export function openExternal(url) {
  const [cmd, args] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]] : ['xdg-open', [url]];
  if (process.platform === 'linux' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY && !process.env.WSL_DISTRO_NAME) return Promise.resolve(false);
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { stdio: 'ignore', detached: true });
    p.on('error', () => resolve(false));
    p.on('spawn', () => { p.unref(); resolve(true); });
  });
}

const HANDLERS = {
  desktop_open_app(a) { return win(this.desktop.open(a.app, { path: a.path })); },
  desktop_open_file(a) { return win(this.desktop.openFile(a.path)); },
  desktop_close_app(a) { return this.desktop.close(a); },
  desktop_list_apps() {
    const installed = this.desktop.apps();
    const have = new Set(installed.map((a) => a.id));
    return {
      installed,
      available: [
        ...this.desktop.removed().map((id) => ({ id, name: BUILTIN[id].name, description: BUILTIN[id].description, builtin: true })),
        ...this.packages.catalog('app').filter((a) => !have.has(a.id)).map(({ id, name, description, icon, color }) => ({ id, name, description, icon, color })),
      ],
      open: this.desktop.windows().map(win),
    };
  },
  desktop_notify(a) { return { id: this.desktop.notify(a.title, a.body).id }; },
  desktop_customize(a) { return this.desktop.customize(a); },
  async desktop_open_ui() {
    if (this.hasClient('user')) return { opened: false, message: 'O desktop já está aberto no navegador da pessoa.' };
    const ok = await openExternal(`http://127.0.0.1:${this.ports.ui}/#codigo=${this.auth.loginCode('user')}`);
    return ok ? { opened: true } : { opened: false, message: 'Este computador não tem interface gráfica disponível. Rode "node dist/cli.mjs open" para obter um link de acesso, ou use desktop_screenshot.' };
  },
  desktop_screenshot() { return this.screen.screenshot(); },
  desktop_click(a) { return this.screen.click(a); },
  desktop_type(a) { return this.screen.type(a); },
  desktop_key(a) { return this.screen.key(a); },

  filesystem_list(a) { return { path: norm(a.path), items: this.vfs.list(a.path) }; },
  filesystem_read(a) {
    const buf = this.vfs.read(a.path);
    const bin = a.encoding === 'base64' || (a.encoding === 'auto' && buf.includes(0)) || (a.encoding === 'auto' && /^(image\/(?!svg)|audio|video|font)/.test(mimeOf(a.path)));
    return { path: norm(a.path), size: buf.length, mime: mimeOf(a.path), encoding: bin ? 'base64' : 'utf8', content: buf.toString(bin ? 'base64' : 'utf8') };
  },
  filesystem_write(a) {
    let buf = Buffer.from(a.content, a.encoding);
    if (a.append && this.vfs.exists(a.path)) buf = Buffer.concat([this.vfs.read(a.path), buf]);
    return this.vfs.write(a.path, buf);
  },
  filesystem_edit(a) {
    const s = this.vfs.read(a.path).toString('utf8');
    const n = s.split(a.old_text).length - 1;
    if (!n) throw new OsError('old_text não foi encontrado no arquivo');
    if (n > 1 && !a.replace_all) throw new OsError(`old_text aparece ${n} vezes. Inclua mais contexto ou use replace_all.`);
    return { ...this.vfs.write(a.path, s.split(a.old_text).join(a.new_text)), replacements: n };
  },
  filesystem_create_folder(a) { const r = this.vfs.mkdir(a.path); return { path: r.path, created: r.created }; },
  filesystem_rename(a) { return this.vfs.rename(a.path, a.new_name); },
  filesystem_move(a) { return this.vfs.move(a.from, a.to); },
  filesystem_copy(a) { return this.vfs.copy(a.from, a.to); },
  filesystem_delete(a) {
    const r = this.vfs.trash(a.path);
    if (!a.permanent) return r;
    this.vfs.purge(r.trash_id);
    return { path: r.path, restorable: false };
  },
  filesystem_search(a) { return { results: this.vfs.search(a.query, a) }; },
  filesystem_trash_list() { return { items: this.vfs.trashList() }; },
  filesystem_restore(a) { return this.vfs.restore(a.trash_id); },
  filesystem_empty_trash(a) { return this.vfs.purge(a.trash_id); },

  async browser_open(a, ctx) {
    const r = this.browser.open(a.url, { newTab: a.new_tab });
    if (ctx.role === 'user') { r.done?.catch(() => {}); return { tab_id: r.tab_id }; }
    if (r.done) await r.done;
    const { t, w } = this.browser.tab(r.tab_id);
    const base = { tab_id: t.id, window_id: w.id, url: t.url, title: t.title, kind: t.kind, status: t.status };
    if (t.kind === 'error') return { ...base, error: t.reason };
    if (t.kind === 'local') return { ...base, ...(await this.renderedFor(t.id, ctx)) };
    return { ...base, ...(t.kind === 'external' && { frameable: t.frameable, ...(t.frameable ? {} : { note: `${t.reason} O desktop mostra o modo leitura.` }) }) };
  },
  browser_get_page(a) { return this.browser.getPage(a.tab_id, a.include_html); },
  async browser_get_console_errors(a, ctx) {
    if (ctx.role === 'agent') await sleep(250); // a página envia as mensagens em lotes de ~120 ms
    const target = a.window_id ?? a.tab_id ?? this.browser.tab().t.id;
    return { target, ...this.consoleFor(target, a.all_levels) };
  },
  async browser_navigate(a, ctx) {
    const cur = this.browser.tab(a.tab_id).t;
    const next = cur.hist[cur.pos + { back: -1, forward: 1, reload: 0 }[a.action]];
    if (ctx.role === 'agent' && !ctx.approved && next?.startsWith('http') && this.permissions.mode('internet') !== 'allow') throw forbidden('Permissão necessária: internet');
    const r = this.browser.navigate(a.action, a.tab_id);
    if (ctx.role !== 'user' && r.done) await r.done;
    const { t } = this.browser.tab(r.tab_id);
    return { tab_id: t.id, url: t.url, title: t.title, kind: t.kind, status: t.status, ...(t.kind === 'error' && { error: t.reason }) };
  },
  browser_close_tab(a) { return this.browser.closeTab(a.tab_id); },
  browser_history(a) { return { history: this.browser.history(a.limit) }; },
  browser_bookmark(a) { return this.browser.bookmark(a.action, a.url, a.title); },
  browser_activate_tab(a) { return this.browser.activate(a.tab_id); },
  browser_local_nav(a) { return this.browser.localNav(a.tab_id, a.url, a.title); },

  email_list_accounts() { return { accounts: this.email.accounts() }; },
  email_create_account(a) { return this.email.create(a.username, a.name); },
  email_send_internal(a) { return this.email.sendInternal(a); },
  email_read_inbox(a) { return this.email.list(a); },
  email_read_message(a) { return this.email.read(a.id); },
  email_mark_read(a) { return this.email.mark(a.id, a.read); },
  email_delete(a) { return this.email.remove(a.id); },
  email_send_external(a) { return this.email.sendExternal(a); },
  email_sync_external(a) { return this.email.sync(a.account); },
  email_configure_external(a) { return this.email.configure(a); },
  email_remove_account(a) { return this.email.removeAccount(a.address); },

  game_list() {
    const installed = this.packages.list('game').map((g) => ({ ...g, has_save: !!this.db.get('SELECT 1 FROM web_storage WHERE scope=? LIMIT 1', `pkg:${g.id}`) }));
    const ids = new Set(installed.map((g) => g.id));
    return {
      installed,
      catalog: this.packages.catalog('game').filter((g) => !ids.has(g.id)).map(({ id, name, description, icon, color, version }) => ({ id, name, description, icon, color, version })),
      running: this.desktop.windows().filter((w) => ids.has(w.app)).map((w) => ({ game_id: w.app, window_id: w.id })),
    };
  },
  game_install({ game_id, ...a }) { return this.packages.install('game', { id: game_id, ...a }); },
  game_uninstall(a) { return this.packages.uninstall(a.game_id, 'game', a.delete_saves); },
  async game_launch(a, ctx) {
    const p = this.packages.find(a.game_id);
    if (p?.kind !== 'game') throw notFound(`Jogo não instalado: ${a.game_id}`);
    const w = this.packages.launch(p.id);
    return { ...win(w), ...(await this.renderedFor(w.id, ctx)) };
  },
  game_stop(a) {
    const p = this.packages.find(a.game_id);
    if (p?.kind !== 'game') throw notFound(`Jogo não instalado: ${a.game_id}`);
    return this.desktop.close({ app: p.id });
  },
  app_install({ app_id, ...a }) { return this.packages.install('app', { id: app_id, ...a }); },
  app_uninstall(a) { return this.packages.uninstall(a.app_id, 'app'); },

  engine_guide() { return { guide: GUIDE }; },
  engine_install(a) { return this.models.installEngine(a.path); },
  model_create(a) { return this.models.save(a.path, a.model); },
  model_export(a) { return this.models.export(a); },

  project_list() { return { projects: this.projects.list() }; },
  project_create(a) { return this.projects.create(a); },
  project_update(a) { return this.projects.update(a); },
  project_delete(a) { return this.projects.remove(a.project_id); },
  project_run(a, ctx) { return this.projects.run(a.project_id, ctx); },
  project_task(a) { return this.projects.task(a); },

  terminal_execute(a, ctx) { return this.terminal(a, ctx); },
  terminal_history(a) {
    return { cwd: this.session(a.session).cwd, entries: this.db.all('SELECT * FROM (SELECT id,cwd,command,output,exit_code,actor,ts FROM terminal_log WHERE session=? ORDER BY id DESC LIMIT 200) ORDER BY id', a.session) };
  },
  system_get_status() { return this.status(); },
  system_activity(a) {
    return { activity: a.actor ? this.db.all('SELECT * FROM activity WHERE actor=? ORDER BY id DESC LIMIT ?', a.actor, a.limit) : this.db.all('SELECT * FROM activity ORDER BY id DESC LIMIT ?', a.limit) };
  },
  system_approval_status(a) { return this.approvalInfo(a.approval_id); },
  system_processes() { return this.processes(); },
  system_kill(a) {
    const m = /^js-(\d+)$/.exec(a.id);
    if (m) { if (!this.sandbox.kill(+m[1])) throw notFound('Processo não encontrado'); return { killed: a.id }; }
    return this.desktop.close({ window_id: a.id });
  },

  state_get(a, ctx) {
    return {
      role: ctx.role, version: VERSION, content_port: this.ports.content, settings: this.desktop.settings(), windows: this.desktop.windows(), apps: this.desktop.apps(),
      games: this.packages.list('game'), notifications: this.desktop.notifications(), bookmarks: this.browser.bookmarks(),
      approvals: ctx.role === 'user' ? this.pendingApprovals() : [], builtin_sizes: Object.fromEntries(Object.entries(BUILTIN).map(([k, v]) => [k, [v.w, v.h]])),
    };
  },
  window_update({ id, ...a }) { this.desktop.update(id, a); },
  window_focus(a) { this.desktop.focus(a.id); },
  web_report(a) { return this.web.report(a.target, a.nonce, a.entries); },
  web_storage_set(a) { return this.web.setStorage(a.target, a.key, a.value); },
  bridge_reply(a) { this.waiting.get(a.id)?.(a.data && typeof a.data === 'object' ? { title: String(a.data.title ?? '').slice(0, 300), text: String(a.data.text ?? '').slice(0, 60_000), html: String(a.data.html ?? '').slice(0, 200_000) } : null); },
  notifications_read(a) {
    this.db.run(a.clear ? 'DELETE FROM notifications' : 'UPDATE notifications SET read=1');
    this.emit('notifications', this.desktop.notifications());
  },
  settings_set(a) { return this.desktop.customize(a); },
  permissions_set(a) {
    if (!this.permissions.list().some((p) => p.id === a.capability)) throw notFound('Permissão desconhecida');
    return this.permissions.set(a.capability, a.mode);
  },
  approval_decide(a) { return this.decide(a.approval_id, a.approve); },
  system_reset() { setTimeout(() => this.onReset?.(), 200); },
  system_shutdown() { setTimeout(() => this.onShutdown?.(), 200); },
};
const WELCOME = `# Bem-vindo ao Planeto Virtual OS

Este é um computador virtual. Os arquivos ficam em um banco de dados próprio e
continuam aqui depois de fechar o sistema. Nada aqui enxerga o disco real.

## Peça ao Claude

- "Crie um projeto web chamado Portfólio e abra no navegador."
- "Faça um jogo de nave em canvas e instale."
- "Crie duas contas de email fictícias e simule um atendimento."

## Atalhos

- Alt+Espaço abre o menu iniciar
- Duplo clique na barra de título maximiza a janela
- Botão direito nos arquivos mostra todas as ações

Exclusões vão para a lixeira. Apagar de vez sempre pede a sua confirmação.
`;
