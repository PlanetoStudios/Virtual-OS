import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boot } from './helpers.mjs';

test('todo aplicativo abre pelo ícone e o sistema religa com as janelas abertas', async () => {
  let s = await boot();
  const { apps } = await s.user('state_get');
  for (const a of apps) await s.user('desktop_open_app', { app: a.id });
  await s.user('browser_open', { url: 'planeto://inicio' });
  // Bancos da 1.0.0 podem ter uma janela do navegador gravada sem abas.
  const w = s.os.desktop.byApp('browser');
  s.os.db.run("UPDATE windows SET state='{}' WHERE id=?", w.id);
  await s.stop(true);
  s = await boot(s.dir);
  assert.equal(s.os.desktop.windows().length, apps.length);
  assert.equal((await s.user('browser_open', { url: 'planeto://inicio' })).tab_id, s.os.desktop.byApp('browser').state.active);
  await s.stop();
});
