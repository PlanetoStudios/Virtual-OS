/** Módulos do Node usados pelo núcleo, reduzidos ao que faz sentido dentro de uma página. */
import { files } from 'planeto:catalogo';

const tidy = (p) => p.replace(/\/+$/, '');
export const existsSync = (p) => tidy(p) in files || Object.keys(files).some((f) => f.startsWith(tidy(p) + '/'));
export const readdirSync = (p, o) => {
  const base = tidy(p) + '/', names = [...new Set(Object.keys(files).filter((f) => f.startsWith(base)).map((f) => f.slice(base.length).split('/')[0]))];
  return o?.withFileTypes ? names.map((name) => ({ name, isDirectory: () => !(base + name in files), isFile: () => base + name in files })) : names;
};
export const statSync = (p) => ({ isDirectory: () => !(tidy(p) in files), isFile: () => tidy(p) in files, size: files[tidy(p)]?.length ?? 0 });
export const readFileSync = (p, enc) => { const b = Buffer.from(files[p], 'base64'); return enc ? b.toString(enc) : b; };
export const mkdirSync = () => {}, chmodSync = () => {};

export const join = (...a) => a.join('/').replace(/\/+/g, '/').replace(/\/\.(?=\/|$)/g, '');
export default { join, relative: (a, b) => b.slice(a.length + 1), sep: '/' };

export const randomBytes = (n) => Buffer.from(crypto.getRandomValues(new Uint8Array(n)));
export const spawn = () => { throw new Error('Indisponível na versão web'); };
