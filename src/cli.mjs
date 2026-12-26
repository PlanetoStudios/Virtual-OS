#!/usr/bin/env node
import { VERSION, dataDir } from './paths.mjs';
import { Client } from './client.mjs';

const [cmd = 'help', ...rest] = process.argv.slice(2);
const user = new Client('user');

const commands = {
  async start() {
    const { startServer } = await import('./server.mjs');
    if (await user.find()) return commands.open();
    const s = await startServer();
    const url = `http://127.0.0.1:${s.port}/#codigo=${s.os.auth.loginCode('user')}`;
    console.log(`Planeto Virtual OS ${VERSION}\nDados: ${dataDir()}\n\nAbra no navegador (link de uso único, vale 10 minutos):\n  ${url}\n\nCtrl+C encerra. Para outro link: planeto open`);
    process.on('SIGINT', s.os.onShutdown);
    process.on('SIGTERM', s.os.onShutdown);
  },
  // Usado pelo plugin para iniciar em segundo plano.
  async serve() {
    const { startServer } = await import('./server.mjs');
    const s = await startServer({ idleExitMin: Number(rest.find((a) => a.startsWith('--idle-exit='))?.split('=')[1] ?? 0) });
    process.on('SIGINT', s.os.onShutdown);
    process.on('SIGTERM', s.os.onShutdown);
  },
  async open() {
    const port = await user.ensure();
    const { url } = await user.request('POST', '/api/link', {}, port);
    const { openExternal } = await import('./os.mjs');
    if (!rest.includes('--print') && (await openExternal(url))) console.log('Desktop aberto no navegador.');
    else console.log(`Abra no navegador (link de uso único, vale 10 minutos):\n  ${url}`);
  },
  async status() {
    if (!(await user.find())) return console.log('Desligado.');
    const s = await user.op('system_get_status');
    console.log(`Ligado há ${Math.round(s.uptime_s / 60)} min. Telas: ${s.screens.user}. Janelas: ${s.windows.length}. Disco: ${(s.disk.bytes / 1048576).toFixed(1)} MB. Confirmações pendentes: ${s.pending_approvals.length}.`);
  },
  async stop() {
    if (!(await user.find())) return console.log('Já estava desligado.');
    await user.op('system_shutdown');
    console.log('Desligado. Os dados foram mantidos.');
  },
  help() {
    console.log(`Planeto Virtual OS ${VERSION}

  planeto start            inicia o servidor neste terminal
  planeto open [--print]   abre o desktop (inicia o servidor se preciso)
  planeto status           mostra o estado
  planeto stop             desliga, mantendo os dados

Variáveis: PLANETO_DATA_DIR, PLANETO_PORT, PLANETO_HOST, PLANETO_ALLOWED_HOSTS, PLANETO_CHROME`);
  },
};

if (!Object.hasOwn(commands, cmd)) { console.error(`Comando desconhecido: ${cmd}`); commands.help(); process.exitCode = 1; }
else try { await commands[cmd](); } catch (e) { console.error(e.message); process.exitCode = 1; }
