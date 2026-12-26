/** Substitutos dos módulos do núcleo que dependem de servidor. */
import { OsError } from '../src/errors.mjs';
export { extract, decodeEntities } from 'planeto:netguard';

export const VERSION = '1.1.0 (web)';
export const CATALOG_DIR = '/catalog';
export const MOTOR_FILE = '/catalog/motor.js';

const enc = (o) => Buffer.from(JSON.stringify(o)).toString('hex');
/** Sem servidor não há segredo a guardar: o caminho só diz qual pasta a página enxerga. */
export class Auth {
  signContent(root, scope) { return `/s/web/${enc({ r: root, s: scope })}`; }
  openContent(_, p) { const { r, s } = JSON.parse(Buffer.from(p, 'hex').toString()); return { root: r, scope: s }; }
  encrypt() { throw new OsError('Email real só funciona no Planeto instalado no computador'); }
  decrypt() { return this.encrypt(); }
}
export class Screen {
  available = false; active = false;
  async stop() {}
}
export async function safeFetch() {
  throw new OsError('Nesta versão, que roda dentro de uma página, o navegador do Planeto só abre arquivos do seu disco virtual. O site pode ser aberto em uma aba do seu navegador.', 'blocked', 403);
}
