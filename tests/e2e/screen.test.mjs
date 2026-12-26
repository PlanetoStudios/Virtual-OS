// Claude sozinho: nenhuma pessoa com o desktop aberto, só a tela headless.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { boot } from '../helpers.mjs';
import { findChrome } from '../../src/screen.mjs';

const opts = { skip: !findChrome() && 'Chrome não encontrado' };
let s;
before(async () => { s = await boot(); });
after(() => s.stop());

test('executa página, captura a tela, clica, digita e usa o teclado', opts, async () => {
  await s.agent('filesystem_write', { path: '/Projetos/c/index.html', content: '<title>C</title><body><input id=i autofocus><p id=o></p><script>onkeydown=e=>{if(e.key==="Enter")o.textContent=i.value};onclick=()=>console.warn("clicou")</script>' });
  const r = await s.agent('browser_open', { url: '/Projetos/c/index.html' });
  assert.deepEqual([r.rendered, r.console], [true, []]);
  const st = await s.agent('system_get_status');
  assert.deepEqual([st.screens.user, st.screens.headless], [0, true]);
  const shot = await s.agent('desktop_screenshot');
  assert.equal(Buffer.from(shot.image, 'base64').subarray(1, 4).toString(), 'PNG');
  const g = s.os.desktop.byApp('browser').geom;
  await s.agent('desktop_click', { x: g.x + 60, y: g.y + 145 });
  await s.agent('desktop_type', { text: 'olá' });
  await s.agent('desktop_key', { key: 'Enter' });
  assert.match((await s.agent('browser_get_page', {})).text, /olá/);
  assert.equal((await s.agent('browser_get_console_errors', {})).console[0].message, 'clicou');
});
test('a tela do Claude não mostra nem responde confirmações', opts, async () => {
  const r = await s.agent('filesystem_empty_trash', {});
  assert.equal(r.status, 'aguardando_confirmacao');
  assert.equal((await s.agent('state_get')).approvals.length, 0);
});
