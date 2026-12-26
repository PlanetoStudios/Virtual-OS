// Gera a versão web: o núcleo de src/ e a interface de plugin/web/ em uma página, sem servidor.
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const root = path.resolve(import.meta.dirname, '..'), web = path.join(root, 'web-edition'), out = path.join(root, 'site');
const at = (f) => path.join(web, f);
const catalog = Object.fromEntries(readdirSync(path.join(root, 'plugin/catalog'), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => {
  const f = path.join(e.parentPath, e.name);
  return ['/catalog/' + path.relative(path.join(root, 'plugin/catalog'), f).split(path.sep).join('/'), readFileSync(f).toString('base64')];
}));

catalog['/catalog/motor.js'] = readFileSync(path.join(root, 'plugin/web/js/motor.js')).toString('base64');

const common = { bundle: true, format: 'esm', target: 'es2022', minify: true, legalComments: 'none', logLevel: 'warning', absWorkingDir: root };
const worker = (await build({
  ...common, entryPoints: ['src/sandbox-worker.mjs'], write: false, define: { 'Atomics.wait': '__noWait' },
  banner: { js: "const __noWait=()=>'ok';" }, alias: { 'node:worker_threads': at('worker-threads.js') },
  external: ['module', 'fs', 'path', 'url'],
})).outputFiles[0].text;

const node = { 'node:sqlite': 'sqlite.js', 'node:fs': 'node-shims.js', 'node:path': 'node-shims.js', 'node:crypto': 'node-shims.js', 'node:child_process': 'node-shims.js' };
const core = { './auth.mjs': 'core-shims.js', './paths.mjs': 'core-shims.js', './screen.mjs': 'core-shims.js', './netguard.mjs': 'core-shims.js', './sandbox.mjs': 'sandbox.js' };
const plugin = {
  name: 'versao-web',
  setup(b) {
    b.onResolve({ filter: /^node:/ }, (a) => (a.importer.includes('netguard') ? { path: a.path, namespace: 'nada' } : node[a.path] && { path: at(node[a.path]) }));
    b.onLoad({ filter: /.*/, namespace: 'nada' }, () => ({ contents: 'module.exports = { BlockList: class { addSubnet() {} addAddress() {} addRange() {} check() { return true; } } }', loader: 'js' }));
    b.onResolve({ filter: /^\.\/\w+\.mjs$/ }, (a) => a.importer.startsWith(path.join(root, 'src')) && core[a.path] ? { path: at(core[a.path]) } : undefined);
    b.onResolve({ filter: /(^|\/)(api|platform)\.js$/ }, (a) => a.importer.startsWith(path.join(root, 'plugin')) ? { path: at(path.basename(a.path)) } : undefined);
    b.onResolve({ filter: /^(imapflow|mailparser|nodemailer)$/ }, (a) => ({ path: a.path, namespace: 'nada' }));
    b.onResolve({ filter: /^(fs|path|crypto)$/ }, (a) => ({ path: a.path, namespace: 'nada' }));
    b.onResolve({ filter: /^planeto:/ }, (a) => (a.path === 'planeto:netguard' ? { path: path.join(root, 'src/netguard.mjs') } : { path: a.path, namespace: 'gerado' }));
    b.onLoad({ filter: /.*/, namespace: 'gerado' }, (a) => (a.path === 'planeto:catalogo' ? { contents: `export const files = ${JSON.stringify(catalog)}`, loader: 'js' } : { contents: worker, loader: 'text' }));
  },
};
rmSync(out, { recursive: true, force: true });
mkdirSync(path.join(out, 'js'), { recursive: true });
await build({ ...common, entryPoints: ['plugin/web/js/main.js'], outfile: 'site/js/planeto.js', plugins: [plugin], inject: [at('globals.js')], define: { global: 'globalThis' } });
cpSync(path.join(root, 'plugin/web/css'), path.join(out, 'css'), { recursive: true });
const html = readFileSync(path.join(root, 'plugin/web/index.html'), 'utf8')
  .replace('</title>', '</title>\n  <meta name="claude:search" content="Computador virtual que roda inteiro nesta página, com área de trabalho, janelas, barra de tarefas e menu iniciar. Tem arquivos, editor de código, terminal, navegador para páginas próprias, email interno, projetos, calculadora e jogos como Órbita. Os dados ficam salvos no navegador. Também chamado de PC virtual ou web desktop.">')
  .replace(', viewport-fit=cover', '').replace('js/main.js', 'js/planeto.js');
writeFileSync(path.join(out, 'index.html'), html);
console.log('Pronto: site/');
