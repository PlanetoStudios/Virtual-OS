import { readFileSync } from 'node:fs';
import { gerarCodigo, gerarExemplo, inserirCodigo, normalizar } from '../plugin/web/js/modelos.js';
import { OsError } from './errors.mjs';
import { MOTOR_FILE } from './paths.mjs';
import { basename, dirname, join, norm } from './vfs.mjs';

export const MODEL_EXT = { '2d': '.modelo2d.json', '3d': '.modelo3d.json' };
export const modelerOf = (p) => (/\.modelo2d\.json$/i.test(p) ? 'modeler2d' : /\.modelo3d\.json$/i.test(p) ? 'modeler3d' : null);
let motor;
export const motorSource = () => (motor ??= readFileSync(MOTOR_FILE, 'utf8'));

/** Modelos 2D e 3D: gravação conferida e exportação como código. */
export class Models {
  constructor(os) { this.os = os; }
  #check(m) { try { return normalizar(m); } catch (e) { throw new OsError(e.message); } }
  read(path) {
    let m;
    try { m = JSON.parse(this.os.vfs.read(path).toString('utf8')); } catch (e) { if (e instanceof SyntaxError) throw new OsError(`${path} não é um modelo`); throw e; }
    return this.#check(m);
  }
  save(path, model) {
    const m = this.#check(model), ext = MODEL_EXT[m.tipo];
    path = norm(path);
    if (modelerOf(path) !== modelerOf(ext)) path = path.replace(/(\.modelo[23]d)?(\.json)?$/i, '') + ext;
    const f = this.os.vfs.write(path, JSON.stringify(m));
    return { path: f.path, name: m.nome, type: m.tipo, ...(m.tipo === '3d' ? { pieces: m.pecas.length } : { frames: m.quadros.length, width: m.largura, height: m.altura }) };
  }
  /** `model` permite à interface exportar o que está na tela, mesmo sem salvar. */
  export({ path, model, mode, to, name }) {
    if (!path && !model) throw new OsError('Informe path');
    const v = this.os.vfs, m = model ? this.#check(model) : this.read(norm(path));
    const from = path ? dirname(norm(path)) : '/Documentos';
    const make = (formato) => gerarCodigo(m, { formato, nome: name });
    if (mode === 'codigo') { const { id, codigo } = make('script'); return { name: id, code: codigo }; }
    if (mode === 'inserir') {
      if (!to) throw new OsError('Informe em "to" o arquivo .js ou .html que vai receber o código');
      to = norm(to);
      if (!/\.(m?js|html?)$/i.test(to)) throw new OsError('O código só pode ser inserido em arquivos .js ou .html');
      const { id, codigo } = make('script');
      v.write(to, inserirCodigo(v.read(to).toString('utf8'), id, codigo, /\.html?$/i.test(to)));
      return { name: id, files: [to], usage: `O arquivo agora tem a constante ${id}. Exportar de novo atualiza o mesmo trecho.` };
    }
    const { id, codigo } = make('modulo');
    if (mode === 'pasta') {
      const dir = to ? norm(to) : join(from, id);
      if (v.exists(dir) && !v.isDir(dir)) throw new OsError(`${dir} é um arquivo; informe uma pasta`);
      const page = v.exists(join(dir, 'index.html')) ? 'exemplo.html' : 'index.html', files = [join(dir, `${id}.js`), join(dir, page)];
      this.os.db.tx(() => {
        v.write(files[0], codigo);
        v.write(files[1], gerarExemplo(m, id, `${id}.js`));
        if (!v.exists(join(dir, 'motor.js'))) { v.write(join(dir, 'motor.js'), motorSource()); files.push(join(dir, 'motor.js')); }
      });
      return { name: id, folder: dir, files, page: files[1], usage: `import { ${id} } from './${id}.js';` };
    }
    let file = to ? norm(to) : join(from, `${id}.js`);
    if (v.exists(file) && v.isDir(file)) file = join(file, `${id}.js`);
    else if (!/\.m?js$/i.test(file)) file = join(file, `${id}.js`);
    v.write(file, codigo);
    return { name: id, files: [file], usage: `import { ${id} } from './${basename(file)}';` };
  }
  installEngine(path) {
    const dir = norm(path), v = this.os.vfs;
    if (!v.isDir(dir)) throw new OsError(`${dir} não é uma pasta`);
    const file = join(dir, 'motor.js'), updated = v.exists(file);
    v.write(file, motorSource());
    return { path: file, updated, usage: "import { Jogo } from './motor.js';  (em <script type=\"module\">)" };
  }
}
