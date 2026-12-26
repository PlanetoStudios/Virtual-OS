/** node:sqlite sobre sql.js (asm.js, sem WebAssembly): o suficiente para src/db.mjs. */
import initSqlJs from 'sql.js/dist/sql-asm-memory-growth.js';
import { state } from './state.js';

const SQL = await initSqlJs();
const bind = (a) => a.map((v) => (typeof v === 'boolean' ? Number(v) : v));

export class DatabaseSync {
  constructor() {
    this.db = new SQL.Database(state.bytes ?? undefined);
    this.generation = 0;
    state.exportDb = () => {
      // export() fecha e reabre o banco: comandos preparados e pragmas precisam ser refeitos.
      const bytes = this.db.export();
      this.generation++;
      this.db.run('PRAGMA foreign_keys=ON');
      return bytes;
    };
  }
  exec(sql) { this.db.exec(sql.replace(/PRAGMA (locking_mode|journal_mode)=\w+;/g, '')); if (!/^(BEGIN|ROLLBACK)/.test(sql)) state.touch(); }
  prepare(sql) {
    let st, gen = -1;
    const ready = (args) => {
      if (gen !== this.generation) { st = this.db.prepare(sql); gen = this.generation; }
      st.reset();
      if (args.length) st.bind(bind(args));
      return st;
    };
    return {
      get: (...a) => { const s = ready(a); const r = s.step() ? s.getAsObject() : undefined; s.reset(); return r; },
      all: (...a) => { const s = ready(a), out = []; while (s.step()) out.push(s.getAsObject()); s.reset(); return out; },
      run: (...a) => {
        const s = ready(a);
        while (s.step());
        s.reset();
        state.touch();
        return { changes: this.db.getRowsModified(), lastInsertRowid: this.db.exec('SELECT last_insert_rowid()')[0].values[0][0] };
      },
    };
  }
  close() { this.db.close(); }
}
