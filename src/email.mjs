import { OsError, notFound } from './errors.mjs';

export const DOMAIN = 'planeto.local';
const addrOf = (s) => (/<([^>]+)>/.exec(s)?.[1] ?? s).trim().toLowerCase();

export class Email {
  constructor(os) { this.os = os; this.db = os.db; }

  accounts() {
    return this.db.all(`SELECT a.address,a.name,a.kind,a.created_at,(SELECT COUNT(*) FROM emails e WHERE e.account_id=a.id AND e.folder='inbox' AND e.read=0) unread FROM email_accounts a ORDER BY a.id`);
  }
  account(address) {
    const a = this.db.get('SELECT * FROM email_accounts WHERE address=?', addrOf(address));
    if (!a) throw notFound(`Conta não encontrada: ${address}`);
    return a;
  }
  create(username, name) {
    const address = `${username}@${DOMAIN}`;
    if (this.db.get('SELECT 1 FROM email_accounts WHERE address=?', address)) throw new OsError(`${address} já existe`, 'exists');
    this.db.run("INSERT INTO email_accounts(address,name,kind,created_at) VALUES(?,?,'virtual',?)", address, name, Date.now());
    this.os.emit('email', { address });
    return { address, name, kind: 'virtual' };
  }
  #store(accountId, folder, m) {
    return Number(this.db.run('INSERT OR IGNORE INTO emails(account_id,folder,from_addr,to_addrs,subject,body,read,ts,reply_to,ext_uid) VALUES(?,?,?,?,?,?,?,?,?,?)',
      accountId, folder, m.from, JSON.stringify(m.to), m.subject, m.body, +!!m.read, m.ts ?? Date.now(), m.reply_to ?? null, m.ext_uid ?? null).lastInsertRowid);
  }
  sendInternal({ from, to, subject, body, reply_to }) {
    const a = this.account(from);
    if (a.kind !== 'virtual') throw new OsError('Para contas externas use email_send_external');
    const list = [...new Set(to.map(addrOf))];
    const outside = list.filter((x) => !x.endsWith('@' + DOMAIN));
    if (outside.length) throw new OsError(`Contas virtuais só enviam para @${DOMAIN}. Endereços externos: ${outside.join(', ')}`);
    const sender = `${a.name} <${a.address}>`;
    const delivered = [], failed = [];
    const id = this.db.tx(() => {
      const sent = this.#store(a.id, 'sent', { from: sender, to: list, subject, body, read: true, reply_to });
      for (const addr of list) {
        const r = this.db.get("SELECT id FROM email_accounts WHERE address=? AND kind='virtual'", addr);
        if (r) { this.#store(r.id, 'inbox', { from: sender, to: list, subject, body }); delivered.push(addr); }
        else failed.push(addr);
      }
      if (failed.length) this.#store(a.id, 'inbox', { from: `Entrega de email <sistema@${DOMAIN}>`, to: [a.address], subject: `Não entregue: ${subject || '(sem assunto)'}`, body: `Estes endereços não existem no Planeto:\n\n${failed.join('\n')}` });
      return sent;
    });
    if (delivered.length) this.os.desktop.notify(`Novo email de ${a.name}`, subject || '(sem assunto)', 'email');
    this.os.emit('email', {});
    return { id, delivered, failed };
  }
  list({ account, folder, unread_only, limit }) {
    const a = this.account(account);
    return {
      account: a.address, folder,
      messages: this.db.all(`SELECT id,from_addr "from",to_addrs,subject,substr(body,1,160) preview,read,ts FROM emails WHERE account_id=? AND folder=? ${unread_only ? 'AND read=0' : ''} ORDER BY ts DESC,id DESC LIMIT ?`, a.id, folder, limit)
        .map(({ to_addrs, ...m }) => ({ ...m, to: JSON.parse(to_addrs), read: !!m.read })),
    };
  }
  #row(id) {
    const m = this.db.get('SELECT e.*,a.address account,a.kind FROM emails e JOIN email_accounts a ON a.id=e.account_id WHERE e.id=?', id);
    if (!m) throw notFound(`Mensagem não encontrada: ${id}`);
    return m;
  }
  isExternal(id) { return this.db.get('SELECT a.kind FROM emails e JOIN email_accounts a ON a.id=e.account_id WHERE e.id=?', id)?.kind === 'external'; }
  read(id) {
    const m = this.#row(id);
    if (!m.read) this.mark(id, true);
    return { id, account: m.account, folder: m.folder, from: m.from_addr, to: JSON.parse(m.to_addrs), subject: m.subject, body: m.body, ts: m.ts, reply_to: m.reply_to };
  }
  mark(id, read) {
    this.#row(id);
    this.db.run('UPDATE emails SET read=? WHERE id=?', +read, id);
    this.os.emit('email', {});
    return { id, read };
  }
  remove(id) {
    const m = this.#row(id);
    if (m.folder === 'trash') throw new OsError('A mensagem já está na lixeira');
    this.db.run("UPDATE emails SET folder='trash' WHERE id=?", id);
    this.os.emit('email', {});
    return { id, folder: 'trash' };
  }

  // ── Provedores reais: só com credenciais que a pessoa digitou nas Configurações ──
  async configure({ address, name, password, ...c }) {
    address = address.toLowerCase();
    if (address.endsWith('@' + DOMAIN)) throw new OsError('Este domínio é reservado às contas virtuais');
    const cfg = { ...c, password };
    const t = await transport(cfg);
    try { await t.verify(); } catch (e) { throw new OsError(`O servidor SMTP recusou a conexão: ${clean(e, cfg)}`); } finally { t.close(); }
    const enc = this.os.auth.encrypt(cfg);
    this.db.run("INSERT INTO email_accounts(address,name,kind,config_enc,created_at) VALUES(?,?,'external',?,?) ON CONFLICT(address) DO UPDATE SET name=excluded.name,config_enc=excluded.config_enc", address, name || address, enc, Date.now());
    this.os.emit('email', { address });
    return { address, verified: true };
  }
  removeAccount(address) {
    const a = this.account(address);
    this.db.run('DELETE FROM email_accounts WHERE id=?', a.id);
    this.os.emit('email', {});
    return { removed: a.address };
  }
  #config(address) {
    const a = this.account(address);
    if (a.kind !== 'external') throw new OsError(`${a.address} é uma conta virtual, não externa`);
    return { a, cfg: this.os.auth.decrypt(a.config_enc) };
  }
  async sendExternal({ from, to, subject, body }) {
    const { a, cfg } = this.#config(from);
    const t = await transport(cfg);
    let info;
    try { info = await t.sendMail({ from: { name: a.name, address: a.address }, to, subject, text: body }); }
    catch (e) { throw new OsError(`Falha no envio: ${clean(e, cfg)}`); } finally { t.close(); }
    const id = this.#store(a.id, 'sent', { from: `${a.name} <${a.address}>`, to, subject, body, read: true });
    this.os.emit('email', {});
    return { id, accepted: info.accepted, rejected: info.rejected };
  }
  async sync(address) {
    const { a, cfg } = this.#config(address);
    if (!cfg.imap_host) throw new OsError('Esta conta não tem servidor IMAP configurado');
    const [{ ImapFlow }, { simpleParser }] = await Promise.all([import('imapflow'), import('mailparser')]);
    const secure = cfg.imap_port === 993;
    const c = new ImapFlow({ host: cfg.imap_host, port: cfg.imap_port, secure, doSTARTTLS: secure || isLocal(cfg.imap_host) ? undefined : true, auth: { user: cfg.user, pass: cfg.password }, logger: false, clientInfo: { name: 'planeto', version: '1.0', vendor: '', 'support-url': '', os: '', 'os-version': '' } });
    c.on('error', () => {});
    let added = 0;
    try {
      await c.connect();
      const box = await c.mailboxOpen('INBOX', { readOnly: true });
      if (box.exists) {
        for await (const m of c.fetch(`${Math.max(1, box.exists - 29)}:*`, { uid: true, flags: true, source: { maxLength: 2_000_000 } })) {
          const p = await simpleParser(m.source, { skipImageLinks: true });
          const uid = `${box.uidValidity}:${m.uid}`;
          if (this.db.get('SELECT 1 FROM emails WHERE account_id=? AND ext_uid=?', a.id, uid)) continue;
          this.#store(a.id, 'inbox', { from: p.from?.text ?? '(desconhecido)', to: [].concat(p.to ?? []).map((x) => x.text), subject: p.subject ?? '', body: (p.text ?? '').slice(0, 200_000), read: m.flags?.has('\\Seen'), ts: p.date?.getTime(), ext_uid: uid });
          added++;
        }
      }
      await c.logout();
    } catch (e) {
      c.close();
      throw new OsError(`Falha ao sincronizar: ${clean(e, cfg)}`);
    }
    this.os.emit('email', {});
    return { account: a.address, new_messages: added };
  }
}

const isLocal = (h) => h === 'localhost' || h === '127.0.0.1';
async function transport(c) {
  const nm = (await import('nodemailer')).default;
  const secure = c.smtp_port === 465;
  // TLS é obrigatório, exceto para um servidor de teste na própria máquina.
  return nm.createTransport({ host: c.smtp_host, port: c.smtp_port, secure, requireTLS: !secure && !isLocal(c.smtp_host), ignoreTLS: isLocal(c.smtp_host) && !secure, auth: { user: c.user, pass: c.password }, connectionTimeout: 15_000, greetingTimeout: 10_000, disableFileAccess: true, disableUrlAccess: true });
}
const clean = (e, cfg) => String(e.responseText ?? e.message).replaceAll(cfg.password, '***').slice(0, 300);
