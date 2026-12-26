/** Pontos em que a interface depende de haver um servidor. A versão web troca este arquivo por web-edition/platform.js. */
import { h } from './util.js';

/** Só existe na versão web: cópia de segurança do disco guardado no navegador. */
export const edition = null;
export const mount = (frame, content_path, port) => { frame.src = `http://${location.hostname}:${port}${content_path}`; };
export function saveFile(blob, name) {
  const url = URL.createObjectURL(blob);
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
