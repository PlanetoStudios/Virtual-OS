import { OsError, notFound } from './errors.mjs';
import { extract, safeFetch } from './netguard.mjs';
import { uid } from './desktop.mjs';
import { basename, dirname, mimeOf, norm } from './vfs.mjs';

export const HOME = 'planeto://inicio';

/** Raiz de recursos de uma página: o projeto/jogo inteiro, ou a pasta do arquivo. */
export function siteRoot(file) {
  const m = /^\/(Projetos|Jogos|Aplicativos)\/[^/]+(?=\/)/.exec(file);
  return m ? m[0] : dirname(file);
}

export class Browser {
  constructor(os) {
    this.os = os;
    this.pages = new Map(); // conteúdo externo extraído, por aba
  }

  resolveUrl(input) {
    const s = input.trim();
    if (s === HOME || s === 'planeto://home') return HOME;
    if (/^planeto:\/\//i.test(s)) {
      try { return norm('/' + decodeURIComponent(s.slice(10)).split(/[?#]/)[0]); } catch (e) { throw new OsError(`Endereço inválido: ${e.message}`); }
    }
    if (s.startsWith('/')) return norm(s);
    if (/^https?:\/\//i.test(s)) return s;
    if (/^[a-z][a-z\d+.-]*:/i.test(s) && !/^[\w.-]+:\d+(\/|$)/.test(s)) throw new OsError(`Protocolo não permitido: ${s.split(':')[0]}`, 'blocked', 403);
    if (/^[^\s/]+\.[a-z]{2,}(:\d+)?([/?#].*)?$/i.test(s)) return 'https://' + s;
    return 'https://html.duckduckgo.com/html/?q=' + encodeURIComponent(s);
  }

  #win() { return this.os.desktop.byApp('browser'); }
  ensureWindow() {
    const w = this.#win();
    const tab = this.#blank();
    if (w && !w.state.tabs?.length) this.os.desktop.update(w.id, { state: { tabs: [tab], active: tab.id } });
    if (w) return this.os.desktop.focus(w.id);
    return this.os.desktop.create('browser', { title: 'Navegador', w: 1000, h: 640, state: { tabs: [tab], active: tab.id } });
  }
  #blank() { return { id: uid('t'), url: HOME, title: 'Nova aba', kind: 'home', hist: [HOME], pos: 0 }; }
  tab(tabId) {
    const w = this.#win();
    if (!w) throw notFound('O navegador não está aberto');
    const id = tabId ?? w.state.active;
    const t = w.state.tabs.find((x) => x.id === id);
    if (!t) throw notFound(`Aba não encontrada: ${id}`);
    return { w, t };
  }
  #patch(tabId, patch) {
    // Relê a janela: ela pode ter mudado enquanto a rede respondia.
    const { w } = this.tab(tabId);
    const state = { ...w.state, tabs: w.state.tabs.map((t) => (t.id === tabId ? { ...t, ...patch } : t)) };
    const act = state.tabs.find((t) => t.id === state.active);
    return this.os.desktop.update(w.id, { state, title: `${act.title} — Navegador` });
  }

  /** Navega de forma síncrona para páginas locais; externas terminam em `done`. */
  open(input, { newTab = false } = {}) {
    const url = this.resolveUrl(input);
    if (url.startsWith('/')) this.#checkLocal(url);
    let w = this.ensureWindow();
    let t = w.state.tabs.find((x) => x.id === w.state.active);
    if (newTab && t.kind !== 'home') {
      if (w.state.tabs.length >= 20) throw new OsError('Limite de 20 abas atingido', 'quota');
      t = this.#blank();
      w = this.os.desktop.update(w.id, { state: { tabs: [...w.state.tabs, t], active: t.id } });
    }
    const hist = [...t.hist.slice(0, t.pos + 1), ...(t.hist[t.pos] === url ? [] : [url])].slice(-50);
    return this.#go(t.id, url, { hist, pos: hist.length - 1 });
  }
  #checkLocal(p) {
    const st = this.os.vfs.stat(p);
    if (st.type === 'folder') { if (!this.os.vfs.exists(p + '/index.html')) throw new OsError(`A pasta ${p} não tem index.html`); }
    else if (!/^(text\/(html|plain|css|javascript|markdown|csv)|image\/|application\/(json|pdf|xml))/.test(mimeOf(p))) throw new OsError('O navegador não abre este tipo de arquivo');
  }
  #go(tabId, url, extra) {
    this.pages.delete(tabId);
    if (url === HOME) {
      this.os.web.drop(tabId);
      return { tab_id: tabId, window: this.#patch(tabId, { ...extra, url, kind: 'home', title: 'Nova aba', loading: false }) };
    }
    if (url.startsWith('/')) {
      let file = url;
      try {
        this.#checkLocal(url);
        if (this.os.vfs.isDir(url)) file = url + '/index.html';
      } catch (e) {
        this.os.web.drop(tabId);
        return { tab_id: tabId, window: this.#patch(tabId, { ...extra, url, kind: 'error', title: 'Página não encontrada', reason: e.message, loading: false }) };
      }
      const root = siteRoot(file);
      const loaded = this.os.web.load(tabId, { root, file, scope: 'site:' + root });
      const title = (mimeOf(file) === 'text/html' && extract(this.os.vfs.read(file).toString('utf8')).title) || basename(file);
      const window = this.#patch(tabId, { ...extra, url: file, kind: 'local', title, status: 200, nonce: loaded.nonce, content_path: loaded.content_path, root, loading: false });
      this.#visit(file, title);
      return { tab_id: tabId, window };
    }
    this.os.web.drop(tabId);
    const nonce = uid('n');
    const window = this.#patch(tabId, { ...extra, url, kind: 'external', title: url, nonce, loading: true, status: null });
    return { tab_id: tabId, window, done: this.#fetch(tabId, url, nonce) };
  }
  async #fetch(tabId, url, nonce) {
    let patch;
    let page;
    try {
      const r = await safeFetch(url);
      const type = String(r.headers['content-type'] ?? '');
      const html = /html/.test(type);
      const body = /^text\/|json|xml/.test(type) ? r.body.toString('utf8') : '';
      const ex = html ? extract(body, r.url) : { title: '', text: body, links: [] };
      const csp = String(r.headers['content-security-policy'] ?? '');
      const anc = /frame-ancestors([^;]*)/i.exec(csp)?.[1].trim();
      const blocked = r.headers['x-frame-options'] || (anc !== undefined && !/(^|\s)\*(\s|$)/.test(anc));
      page = { ...ex, html: body, truncated: r.truncated };
      patch = {
        url: r.url, title: ex.title || new URL(r.url).hostname, status: r.status, frameable: !blocked,
        reason: blocked ? 'O site não permite ser exibido dentro de outra página (X-Frame-Options/CSP).' : null,
      };
    } catch (e) {
      patch = { kind: 'error', title: 'Não foi possível abrir', reason: netMessage(e), code: e.code };
    }
    let cur;
    try { cur = this.tab(tabId).t; } catch { return { superseded: true }; } // a aba foi fechada
    if (cur.nonce !== nonce) return { superseded: true };
    if (page) this.pages.set(tabId, page);
    const hist = patch.url ? cur.hist.map((u, i) => (i === cur.pos ? patch.url : u)) : cur.hist;
    this.#patch(tabId, { ...patch, hist, loading: false });
    if (page) this.#visit(patch.url, patch.title);
    return patch;
  }

  /** O usuário clicou em um link dentro da página local: atualiza a barra sem recarregar o iframe. */
  localNav(tabId, url, title) {
    const { t } = this.tab(tabId);
    if (t.kind !== 'local') return { ignored: true };
    url = norm(url);
    if (!url.startsWith(t.root === '/' ? '/' : t.root + '/')) return { ignored: true };
    const moved = url !== t.url;
    const hist = moved ? [...t.hist.slice(0, t.pos + 1), url].slice(-50) : t.hist;
    if (moved || (title && title !== t.title)) this.#patch(tabId, { url, title: title || t.title, hist, pos: moved ? hist.length - 1 : t.pos });
    if (moved) this.#visit(url, title || basename(url));
    return { ok: true };
  }
  navigate(action, tabId) {
    const { t } = this.tab(tabId);
    const pos = t.pos + { back: -1, forward: 1, reload: 0 }[action];
    if (pos < 0 || pos >= t.hist.length) throw new OsError(action === 'back' ? 'Não há página anterior' : 'Não há próxima página');
    return this.#go(t.id, t.hist[pos], { pos });
  }
  activate(tabId) {
    const { w, t } = this.tab(tabId);
    this.os.desktop.update(w.id, { state: { ...w.state, active: tabId }, title: `${t.title} — Navegador` });
    return { tab_id: tabId };
  }
  closeTab(tabId) {
    const { w } = this.tab(tabId);
    this.os.web.drop(tabId);
    this.pages.delete(tabId);
    const i = w.state.tabs.findIndex((t) => t.id === tabId);
    const tabs = w.state.tabs.filter((t) => t.id !== tabId);
    if (!tabs.length) return this.os.desktop.close({ window_id: w.id });
    const active = w.state.active === tabId ? tabs[Math.max(0, i - 1)].id : w.state.active;
    this.os.desktop.update(w.id, { state: { tabs, active }, title: `${tabs.find((t) => t.id === active).title} — Navegador` });
    return { closed: tabId };
  }

  async getPage(tabId, includeHtml) {
    const { t } = this.tab(tabId);
    const base = { tab_id: t.id, url: t.url, title: t.title, kind: t.kind, status: t.status };
    if (t.loading) return { ...base, loading: true };
    if (t.kind === 'home') return { ...base, text: '' };
    if (t.kind === 'error') return { ...base, error: t.reason };
    if (t.kind === 'external') {
      if (!this.pages.has(t.id)) await this.#fetch(t.id, t.url, t.nonce);
      const p = this.pages.get(t.id);
      if (!p) return { ...base, error: this.tab(t.id).t.reason ?? 'Não foi possível abrir' };
      return { ...base, source: 'HTML obtido pelo servidor (sem executar JavaScript)', text: p.text.slice(0, 60_000), links: p.links, frameable: t.frameable, reason: t.reason, truncated: p.truncated, ...(includeHtml && { html: p.html.slice(0, 200_000) }) };
    }
    const live = await this.os.askPage(t.id);
    if (live) return { ...base, title: live.title || t.title, rendered: true, source: 'DOM em execução', text: live.text, ...(includeHtml && { html: live.html }) };
    const src = this.os.vfs.read(t.url).toString('utf8');
    return { ...base, rendered: false, source: 'código-fonte (nenhuma tela executou a página)', text: extract(src).text || src.slice(0, 60_000), ...(includeHtml && { html: src.slice(0, 200_000) }) };
  }

  #visit(url, title) {
    const last = this.os.db.get('SELECT id,url FROM browser_history ORDER BY id DESC LIMIT 1');
    if (last?.url === url) this.os.db.run('UPDATE browser_history SET ts=?,title=? WHERE id=?', Date.now(), title, last.id);
    else this.os.db.run('INSERT INTO browser_history(url,title,ts) VALUES(?,?,?)', url, title, Date.now());
    this.os.db.run('DELETE FROM browser_history WHERE id<=(SELECT MAX(id) FROM browser_history)-2000');
  }
  history(limit = 100) { return this.os.db.all('SELECT url,title,ts FROM browser_history ORDER BY id DESC LIMIT ?', limit); }
  bookmarks() { return this.os.db.all('SELECT url,title,ts FROM bookmarks ORDER BY ts'); }
  bookmark(action, url, title) {
    if (action !== 'list') {
      if (!url) throw new OsError('Informe url');
      url = this.resolveUrl(url);
      if (action === 'add') this.os.db.run('INSERT INTO bookmarks(url,title,ts) VALUES(?,?,?) ON CONFLICT(url) DO UPDATE SET title=excluded.title', url, title || url, Date.now());
      else this.os.db.run('DELETE FROM bookmarks WHERE url=?', url);
      this.os.emit('bookmarks', this.bookmarks());
    }
    return { bookmarks: this.bookmarks() };
  }

  /** Após reiniciar o servidor, as abas locais voltam a ter endereço válido. */
  restore() {
    for (const w of this.os.desktop.windows()) {
      if (w.app !== 'browser') continue;
      if (!w.state.tabs?.length) { this.ensureWindow(); continue; }
      const tabs = w.state.tabs.map((t) => {
        if (t.loading) return { ...t, loading: false, kind: 'error', reason: 'O carregamento foi interrompido. Recarregue a página.' };
        if (t.kind !== 'local') return t;
        if (!this.os.vfs.exists(t.url)) return { ...t, kind: 'error', reason: `Não encontrado: ${t.url}` };
        const { nonce, content_path } = this.os.web.load(t.id, { root: t.root, file: t.url, scope: 'site:' + t.root });
        return { ...t, nonce, content_path };
      });
      this.os.desktop.update(w.id, { state: { ...w.state, tabs } });
    }
  }
}

function netMessage(e) {
  if (e instanceof OsError) return e.message;
  return { ERR_PROXY_TUNNEL: 'O proxy da rede não conseguiu alcançar este endereço', ENOTFOUND: 'Endereço não encontrado (DNS)', EAI_AGAIN: 'Falha de DNS', ECONNREFUSED: 'Conexão recusada', ECONNRESET: 'Conexão interrompida', ABORT_ERR: 'O site demorou demais para responder' }[e.code] ?? `Falha de rede: ${e.code ?? e.message}`;
}
