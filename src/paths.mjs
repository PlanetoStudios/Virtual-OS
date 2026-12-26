import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Este módulo roda tanto de src/ quanto empacotado em plugin/dist/.
const here = path.dirname(fileURLToPath(import.meta.url));
const pluginRoot = [path.join(here, '..'), path.join(here, '..', 'plugin')].find((d) => existsSync(path.join(d, 'web', 'index.html')))
  ?? path.join(here, '..', 'plugin');

export const VERSION = '1.1.0';
export const HERE = here;
export const WEB_DIR = path.join(pluginRoot, 'web');
export const MOTOR_FILE = path.join(WEB_DIR, 'js', 'motor.js');
export const CATALOG_DIR = path.join(pluginRoot, 'catalog');
export const dataDir = () => path.resolve(process.env.PLANETO_DATA_DIR || path.join(homedir(), '.planeto-virtual-os'));
