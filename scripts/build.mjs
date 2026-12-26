// Empacota servidor, MCP e CLI em plugin/dist para o plugin funcionar sem npm install.
import { rmSync } from 'node:fs';
import { build } from 'esbuild';

rmSync('plugin/dist', { recursive: true, force: true });
await build({
  entryPoints: { cli: 'src/cli.mjs', mcp: 'src/mcp.mjs', 'sandbox-worker': 'src/sandbox-worker.mjs' }, outdir: 'plugin/dist', outExtension: { '.js': '.mjs' }, entryNames: '[name]', chunkNames: 'chunk-[hash]',
  bundle: true, splitting: true, format: 'esm', platform: 'node', target: 'node22', minifySyntax: true, minifyWhitespace: true, legalComments: 'eof', logLevel: 'warning',
  // Dependências CommonJS empacotadas em ESM precisam de require().
  banner: { js: "import{createRequire as __cr}from'node:module';const require=__cr(import.meta.url);" },
});
await build({ entryPoints: ['scripts/codemirror-entry.mjs'], outfile: 'plugin/web/vendor/codemirror.js', bundle: true, format: 'esm', minify: true, legalComments: 'eof', logLevel: 'warning' });
console.log('Pronto: plugin/dist e plugin/web/vendor');
