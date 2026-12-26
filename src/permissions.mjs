/** Permissões do Claude (papel agent). A pessoa altera em Configurações > Permissões. */
export const CAPABILITIES = {
  'fs.read': { label: 'Ler arquivos virtuais', def: 'allow' },
  'fs.write': { label: 'Criar e alterar arquivos virtuais', def: 'allow' },
  'fs.delete': { label: 'Enviar para a lixeira', def: 'allow' },
  'fs.purge': { label: 'Exclusão definitiva', def: 'ask', locked: true },
  desktop: { label: 'Controlar janelas e aparência', def: 'allow' },
  screen: { label: 'Capturar a tela virtual, clicar e digitar nela', def: 'allow' },
  browser: { label: 'Usar o navegador virtual', def: 'allow' },
  internet: { label: 'Acessar sites públicos', def: 'allow' },
  packages: { label: 'Instalar e remover apps e jogos', def: 'allow' },
  terminal: { label: 'Usar o terminal virtual e o sandbox', def: 'allow' },
  projects: { label: 'Gerenciar projetos', def: 'allow' },
  email: { label: 'Usar as contas virtuais de email', def: 'allow' },
  'email.external': { label: 'Ler e enviar por contas de email reais', def: 'ask', locked: true },
};

const extAccount = (os, addr) => {
  try { return os.email.account(addr).kind === 'external'; } catch { return false; }
};
const mail = (ext) => (ext ? ['email.external'] : ['email']);

/** Permissões exigidas por operação; funções decidem conforme os argumentos. */
const NEED = {
  desktop_open_app: (a) => (a.path ? ['desktop', 'fs.read'] : ['desktop']),
  desktop_open_file: ['desktop', 'fs.read'], desktop_close_app: ['desktop'], desktop_list_apps: [], desktop_notify: ['desktop'],
  desktop_customize: ['desktop'], desktop_open_ui: ['desktop'],
  desktop_screenshot: ['screen'], desktop_click: ['screen'], desktop_type: ['screen'], desktop_key: ['screen'],
  filesystem_list: ['fs.read'], filesystem_read: ['fs.read'], filesystem_search: ['fs.read'], filesystem_trash_list: ['fs.read'],
  filesystem_write: ['fs.write'], filesystem_edit: ['fs.read', 'fs.write'], filesystem_create_folder: ['fs.write'], filesystem_rename: ['fs.write'],
  filesystem_move: ['fs.write'], filesystem_copy: ['fs.write'], filesystem_restore: ['fs.write'],
  filesystem_delete: (a) => (a.permanent ? ['fs.delete', 'fs.purge'] : ['fs.delete']), filesystem_empty_trash: ['fs.purge'],
  browser_open: (a, os) => (os.browser.resolveUrl(a.url).startsWith('http') ? ['browser', 'internet'] : ['browser']),
  browser_navigate: ['browser'], browser_get_page: ['browser'], browser_get_console_errors: ['browser'], browser_close_tab: ['browser'], browser_history: ['browser'], browser_bookmark: ['browser'],
  browser_activate_tab: ['browser'], browser_local_nav: ['browser'],
  email_list_accounts: ['email'], email_create_account: ['email'], email_send_internal: ['email'],
  email_read_inbox: (a, os) => mail(extAccount(os, a.account)),
  email_read_message: (a, os) => mail(os.email.isExternal(a.id)), email_delete: (a, os) => mail(os.email.isExternal(a.id)), email_mark_read: (a, os) => mail(os.email.isExternal(a.id)),
  email_send_external: ['email.external'], email_sync_external: ['email.external'],
  game_list: [], game_install: ['packages'], game_launch: ['desktop'], game_stop: ['desktop'], app_install: ['packages'], app_uninstall: ['packages'],
  game_uninstall: (a) => (a.delete_saves ? ['packages', 'fs.purge'] : ['packages']),
  engine_guide: [], engine_install: ['fs.write'], model_create: ['fs.write'], model_export: (a) => (a.mode === 'codigo' ? ['fs.read'] : ['fs.read', 'fs.write']),
  project_list: [], project_create: ['projects', 'fs.write'], project_update: ['projects'], project_task: ['projects'], project_run: ['projects'], project_delete: ['projects', 'fs.delete'],
  terminal_execute: ['terminal'], terminal_history: ['terminal'],
  system_get_status: [], system_activity: [], system_approval_status: [],
  state_get: [], window_update: ['desktop'], window_focus: ['desktop'], web_report: [], web_storage_set: [], bridge_reply: [], system_processes: [], system_kill: ['desktop'], notifications_read: ['desktop'],
};

export class Permissions {
  constructor(os) { this.os = os; }
  mode(cap) { return this.os.db.setting('permissions', {})[cap] ?? CAPABILITIES[cap].def; }
  list() { return Object.entries(CAPABILITIES).map(([id, c]) => ({ id, label: c.label, mode: this.mode(id), locked: !!c.locked })); }
  set(cap, mode) {
    this.os.db.setSetting('permissions', { ...this.os.db.setting('permissions', {}), [cap]: mode });
    this.os.emit('permissions', this.list());
    return this.list();
  }
  /** Decisão para uma chamada do Claude. Operação sem regra definida é negada. */
  check(op, args) {
    const need = NEED[op];
    if (!need) return { mode: 'deny', caps: [op] };
    const caps = typeof need === 'function' ? need(args, this.os) : need;
    const modes = caps.map((c) => this.mode(c));
    return { caps, mode: modes.includes('deny') ? 'deny' : modes.includes('ask') ? 'ask' : 'allow' };
  }
}
