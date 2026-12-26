// Interface real em Chromium. Requer Playwright instalado (global ou no projeto); sem ele, é pulado.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { after, before } from 'node:test';
import { boot } from '../helpers.mjs';

let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* ausente */ }
export const opts = { skip: !chromium && 'Playwright não instalado' };
const SHOTS = process.env.PLANETO_SHOTS;
export let s, b, p;
export const problems = [];
export const shot = async (n, page = p) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.waitForTimeout(350); await page.screenshot({ path: `${SHOTS}/${n}.png` }); } };
export const win = (app) => p.locator(`.win[data-app="${app}"]`);
export const until = async (f, ms = 6000) => { const t = Date.now(); for (;;) { const v = await f(); if (v) return v; if (Date.now() - t > ms) assert.fail('tempo esgotado: ' + f); await new Promise((r) => setTimeout(r, 50)); } };
export const closeAll = async () => { for (const w of s.os.desktop.windows()) await s.user('desktop_close_app', { window_id: w.id, force: true }); };

before(async () => {
  if (!chromium) return;
  s = await boot();
  b = await chromium.launch();
  p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  p.setDefaultTimeout(8000);
  p.on('pageerror', (e) => { if (!e.stack?.includes(`:${s.contentPort}/`)) problems.push(e.stack); });
  p.on('console', (m) => { if (m.type() === 'error' && !/status of (4|5)\d\d/.test(m.text()) && !m.location().url.includes(`:${s.contentPort}/`)) problems.push(m.text()); });
  await p.goto(`${s.base}/#codigo=${s.os.auth.loginCode('user')}`);
  await p.locator('#taskbar').waitFor();
});
after(async () => { await b?.close(); await s?.stop(); });
