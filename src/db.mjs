import { mkdirSync, chmodSync } from 'node:fs';
import path from 'node:path';

// node:sqlite ainda emite ExperimentalWarning no Node 22; o aviso só polui o terminal.
const emit = process.emitWarning;
process.emitWarning = function (w, ...a) {
  if (String(w?.message ?? w).includes('SQLite is an experimental')) return;
  return emit.call(process, w, ...a);
};
const { DatabaseSync } = await import('node:sqlite');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS nodes(
  id INTEGER PRIMARY KEY, parent_id INTEGER REFERENCES nodes(id) ON DELETE CASCADE,
  name TEXT NOT NULL, type TEXT NOT NULL CHECK(type IN('dir','file')),
  content BLOB, size INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL, modified_at INTEGER NOT NULL,
  trashed_at INTEGER, orig_path TEXT, UNIQUE(parent_id,name));
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS packages(
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL, version TEXT NOT NULL, description TEXT NOT NULL,
  path TEXT NOT NULL, entry TEXT NOT NULL, icon TEXT NOT NULL, color TEXT NOT NULL,
  width INTEGER NOT NULL, height INTEGER NOT NULL, source TEXT NOT NULL, installed_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS windows(
  id TEXT PRIMARY KEY, app_id TEXT NOT NULL, title TEXT NOT NULL, state TEXT NOT NULL, geom TEXT NOT NULL,
  minimized INTEGER NOT NULL DEFAULT 0, maximized INTEGER NOT NULL DEFAULT 0, z INTEGER NOT NULL, opened_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS web_storage(scope TEXT, key TEXT, value TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY(scope,key));
CREATE TABLE IF NOT EXISTS browser_history(id INTEGER PRIMARY KEY, url TEXT NOT NULL, title TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS bookmarks(url TEXT PRIMARY KEY, title TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS email_accounts(
  id INTEGER PRIMARY KEY, address TEXT UNIQUE NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL,
  config_enc TEXT, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS emails(
  id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES email_accounts(id) ON DELETE CASCADE,
  folder TEXT NOT NULL, from_addr TEXT NOT NULL, to_addrs TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL,
  read INTEGER NOT NULL DEFAULT 0, ts INTEGER NOT NULL, reply_to INTEGER, ext_uid TEXT, UNIQUE(account_id,ext_uid));
CREATE INDEX IF NOT EXISTS emails_box ON emails(account_id,folder,ts);
CREATE TABLE IF NOT EXISTS projects(
  id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, path TEXT NOT NULL, description TEXT NOT NULL,
  template TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'ativo', created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS project_tasks(
  id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'a_fazer', created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS terminal_log(
  id INTEGER PRIMARY KEY, session TEXT NOT NULL, cwd TEXT NOT NULL, command TEXT NOT NULL,
  output TEXT NOT NULL, exit_code INTEGER NOT NULL, actor TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS notifications(
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, app TEXT, read INTEGER NOT NULL DEFAULT 0, ts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS activity(
  id INTEGER PRIMARY KEY, actor TEXT NOT NULL, op TEXT NOT NULL, detail TEXT NOT NULL, status TEXT NOT NULL, ms INTEGER NOT NULL, ts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS approvals(
  id TEXT PRIMARY KEY, op TEXT NOT NULL, args TEXT NOT NULL, detail TEXT NOT NULL,
  status TEXT NOT NULL, result TEXT, ts INTEGER NOT NULL);
`;

export function openDb(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, 'planeto.db');
  const raw = new DatabaseSync(file);
  try {
    // Trava exclusiva do SO: impede dois servidores na mesma pasta e se solta sozinha se o processo morrer.
    raw.exec('PRAGMA locking_mode=EXCLUSIVE; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; BEGIN IMMEDIATE; COMMIT;');
  } catch (e) {
    raw.close();
    if (/locked|busy/i.test(e.message)) {
      throw Object.assign(new Error(`Outra instância do Planeto Virtual OS já está usando ${dir}`), { code: 'ALREADY_RUNNING' });
    }
    throw e;
  }
  chmodSync(file, 0o600);
  raw.exec(SCHEMA);

  const cache = new Map();
  const prep = (sql) => {
    let s = cache.get(sql);
    if (!s) cache.set(sql, (s = raw.prepare(sql)));
    return s;
  };
  let depth = 0;
  return {
    file,
    get: (sql, ...a) => prep(sql).get(...a),
    all: (sql, ...a) => prep(sql).all(...a),
    run: (sql, ...a) => prep(sql).run(...a),
    /** Transação síncrona; chamadas aninhadas participam da externa. */
    tx(fn) {
      if (depth) return fn();
      raw.exec('BEGIN');
      depth++;
      try {
        const r = fn();
        raw.exec('COMMIT');
        return r;
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      } finally {
        depth--;
      }
    },
    setting(key, fallback) {
      const r = prep('SELECT value FROM settings WHERE key=?').get(key);
      return r ? JSON.parse(r.value) : fallback;
    },
    setSetting(key, value) {
      prep('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, JSON.stringify(value));
    },
    close: () => raw.close(),
  };
}
