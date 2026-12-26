import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { after, before, test } from 'node:test';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { /* ausente */ }
const opts = { skip: !chromium && 'Playwright não instalado' };
const ROOT = path.resolve(import.meta.dirname, '../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
// Parecida com a do claude.ai: nada de outros servidores, só os arquivos da própria página.
const CSP = "default-src 'none'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src data: blob:; font-src data:; connect-src 'self'; frame-src 'self'";
let server, browser, ctx, page, url;
const errors = [];

before(async () => {
  if (!chromium) return;
  execFileSync('node', ['scripts/build-web.mjs'], { cwd: ROOT });
  server = createServer((q, r) => {
    const f = path.join(ROOT, 'site', q.url === '/' ? 'index.html' : path.normalize(q.url.split('?')[0]));
    try { const b = readFileSync(f); r.writeHead(200, { 'content-type': TYPES[path.extname(f)], 'content-security-policy': CSP }); r.end(b); } catch { r.writeHead(404).end(); }
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  url = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch();
  ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  page = await ctx.newPage();
  page.setDefaultTimeout(6000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.locator('#desktop').waitFor();
});
after(async () => { await browser?.close(); server?.close(); });

const start = async (n) => { await page.keyboard.press('Alt+Space'); await page.getByLabel('Buscar aplicativos').fill(n); await page.keyboard.press('Enter'); };
const win = (app) => page.locator(`.win[data-app="${app}"]`);
const icon = (n) => page.locator('.dicon', { hasText: n }).first();
async function term(cmd) {
  const w = win('terminal'), input = w.getByLabel('Comando');
  const n = await w.locator('.term > div > div').count();
  await input.fill(cmd);
  await input.press('Enter');
  if (cmd !== 'clear') await page.waitForFunction((k) => document.querySelectorAll('.term > div > div').length > k && !document.querySelector('.term form').hidden, n - 1);
  return w;
}

test('abre sozinha e mostra a área de trabalho', opts, async () => {
  assert.ok(await icon('Arquivos').isVisible());
  assert.ok(await icon('Órbita').isVisible());
});

test('terminal grava arquivos e o sandbox executa JavaScript', opts, async () => {
  await icon('Terminal').dblclick();
  await page.locator('.win').waitFor();
  const w = await term('mkdir /Projetos/t && echo ola > /Projetos/t/a.txt && cat /Projetos/t/a.txt');
  await w.getByText('ola', { exact: false }).last().waitFor();
  await term(`js -e "fs.writeFileSync('/Projetos/t/b.txt','veio do js'); console.log(6*7, fs.readFileSync('/Projetos/t/a.txt').trim())"`);
  await w.getByText('42 ola').waitFor({ timeout: 15_000 });
  await term('cat /Projetos/t/b.txt');
  await w.getByText('veio do js', { exact: true }).waitFor();
  await term('js -e "while(true){}"');
  await w.getByText(/Tempo limite/).waitFor({ timeout: 15_000 });
});

test('Órbita roda isolada e aceita o teclado', opts, async () => {
  await start('Órbita');
  const f = win('orbita').frameLocator('iframe');
  await f.locator('canvas').waitFor();
  assert.equal(await f.locator('html').evaluate(() => { try { return parent.document.title; } catch { return 'isolada'; } }), 'isolada');
  await f.locator('canvas').click();
  assert.equal(await f.locator('html').evaluate(() => typeof planeto.save), 'function');
  await win('orbita').getByLabel('Fechar').click();
});

test('site com CSS, módulos, imagem, fetch e links entre páginas', opts, async () => {
  const put = async (p, s) => { await term(`echo '${s}' > /Projetos/t/${p}`); await page.waitForTimeout(120); };
  await put('index.html', '<html><head><title>Teste</title><link rel="stylesheet" href="e.css"></head><body><h1>Um</h1><img src="i.svg"><a href="dois.html">ir</a><script type="module" src="m.js"></script></body></html>');
  await put('e.css', 'h1 { color: rgb(1, 2, 3); background: url(i.svg) }');
  await put('i.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"></svg>');
  await put('n.js', 'export const pre = "m:";');
  await put('m.js', 'import { pre } from "./n.js"; const t = await (await fetch("a.txt")).text(); document.title = pre + t.trim(); localStorage.setItem("k", "v"); console.error("erro de teste");');
  await put('dois.html', '<title>Dois</title><h1>Pagina dois</h1>');
  await start('Navegador');
  const b = win('browser');
  await b.getByLabel('Endereço').fill('/Projetos/t');
  await b.getByLabel('Endereço').press('Enter');
  const f = b.frameLocator('iframe');
  await f.locator('h1').waitFor();
  assert.equal(await f.locator('h1').evaluate((e) => getComputedStyle(e).color), 'rgb(1, 2, 3)');
  assert.equal(await f.locator('img').evaluate((e) => e.naturalWidth), 20);
  await f.locator('html').evaluate(async () => { for (let i = 0; document.title !== 'm:ola' && i < 40; i++) await new Promise((r) => setTimeout(r, 50)); if (document.title !== 'm:ola') throw new Error(document.title); });
  await b.getByRole('button', { name: 'Console (1)' }).click();
  await b.getByText(/erro de teste/).waitFor();
  await f.locator('a').click();
  await f.getByText('Pagina dois').waitFor();
});

test('sites externos: explica e oferece o link real', opts, async () => {
  const b = win('browser');
  await b.getByLabel('Endereço').fill('https://example.com/');
  await b.getByLabel('Endereço').press('Enter');
  assert.equal(await b.getByRole('link', { name: 'Abrir em outra aba' }).getAttribute('href'), 'https://example.com/');
});

test('modeladores e motor funcionam aqui também', opts, async () => {
  for (const [nome, app] of [['Modelador 2D', 'modeler2d'], ['Modelador 3D', 'modeler3d']]) {
    await start(nome);
    const w = win(app);
    if (app === 'modeler2d') { await w.getByRole('button', { name: /^Elipse/ }).click(); const b = await w.getByLabel('Área de desenho').boundingBox(); await page.mouse.move(b.x + b.width / 2 - 40, b.y + b.height / 2 - 40); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2 + 40, b.y + b.height / 2 + 40, { steps: 3 }); await page.mouse.up(); }
    await w.getByRole('button', { name: 'Exportar código' }).click();
    const d = page.getByRole('dialog', { name: 'Exportar código' });
    await d.getByLabel('Nome no código').fill(app);
    await d.getByRole('button', { name: 'Pasta pronta' }).click();
    await page.waitForFunction((n) => document.querySelector('dialog input.mono + *, dialog .row input')?.value.endsWith(n), app);
    await d.getByRole('button', { name: 'Exportar', exact: true }).click();
    const f = page.frameLocator('.win[data-app="browser"] iframe:visible').last();
    await f.locator('canvas').first().waitFor();
    assert.ok(await f.locator('canvas').last().evaluate((c) => c.width > 100)); // o motor mediu a janela
    await win('browser').getByRole('button', { name: 'Fechar', exact: true }).click();
    await w.getByRole('button', { name: 'Fechar', exact: true }).click();
    const aviso = page.locator('dialog[open]');
    if (await aviso.count()) await aviso.locator('button').last().click();
    await w.waitFor({ state: 'detached' });
  }
});

test('tudo continua ali depois de recarregar', opts, async () => {
  await page.waitForTimeout(900);
  await page.reload();
  await page.locator('#desktop').waitFor();
  const w = await term('cat /Projetos/t/b.txt; ls /Projetos/t');
  await w.getByText(/dois\.html/).last().waitFor();
});

test('configurações, cópia de segurança e restauração', opts, async () => {
  await page.getByRole('button', { name: 'Menu iniciar' }).click();
  await page.locator('#startmenu button', { hasText: 'Configurações' }).click();
  const s = win('settings');
  assert.equal(await s.getByRole('button', { name: 'Permissões' }).count(), 0);
  await s.getByRole('button', { name: 'Sistema' }).click();
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Baixar cópia' }).click()]);
  const file = await d.path();
  await term('rm /Projetos/t/b.txt');
  const [c] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Restaurar cópia' }).click()]);
  await c.setFiles(file);
  await Promise.all([page.waitForEvent('load'), page.locator('dialog[open]').getByRole('button', { name: 'Restaurar' }).click()]);
  await page.locator('#desktop').waitFor();
  const w = await term('clear');
  await term('cat /Projetos/t/b.txt');
  await w.getByText('veio do js', { exact: true }).waitFor();
});

test('uma segunda aba assume sem perder dados', opts, async () => {
  await term('echo aba1 > /Projetos/t/c.txt');
  const other = await ctx.newPage();
  await other.goto(url);
  await other.locator('#desktop').waitFor();
  await page.getByText(/aberto em outra aba/).waitFor();
  const found = await other.evaluate(() => new Promise((ok) => { const r = indexedDB.open('planeto-virtual-os'); r.onsuccess = () => { const q = r.result.transaction('arquivos').objectStore('arquivos').get('planeto.db'); q.onsuccess = () => ok(new TextDecoder('latin1').decode(q.result).includes('aba1')); }; }));
  assert.ok(found);
  await other.close();
});

test('nenhum erro de script na interface', opts, () => assert.deepEqual(errors, []));
