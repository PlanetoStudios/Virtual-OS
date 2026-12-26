#!/usr/bin/env node
import{createRequire as __cr}from'node:module';const require=__cr(import.meta.url);
import{Client}from"./chunk-UXUU2IP5.mjs";import{VERSION,dataDir}from"./chunk-XG7BKVBF.mjs";import"./chunk-TFNQ3UFR.mjs";var[cmd="help",...rest]=process.argv.slice(2),user=new Client("user"),commands={async start(){let{startServer}=await import("./chunk-V5ELDL7U.mjs");if(await user.find())return commands.open();let s=await startServer(),url=`http://127.0.0.1:${s.port}/#codigo=${s.os.auth.loginCode("user")}`;console.log(`Planeto Virtual OS ${VERSION}
Dados: ${dataDir()}

Abra no navegador (link de uso \xFAnico, vale 10 minutos):
  ${url}

Ctrl+C encerra. Para outro link: planeto open`),process.on("SIGINT",s.os.onShutdown),process.on("SIGTERM",s.os.onShutdown)},async serve(){let{startServer}=await import("./chunk-V5ELDL7U.mjs"),s=await startServer({idleExitMin:Number(rest.find(a=>a.startsWith("--idle-exit="))?.split("=")[1]??0)});process.on("SIGINT",s.os.onShutdown),process.on("SIGTERM",s.os.onShutdown)},async open(){let port=await user.ensure(),{url}=await user.request("POST","/api/link",{},port),{openExternal}=await import("./chunk-C4YYGTCM.mjs");!rest.includes("--print")&&await openExternal(url)?console.log("Desktop aberto no navegador."):console.log(`Abra no navegador (link de uso \xFAnico, vale 10 minutos):
  ${url}`)},async status(){if(!await user.find())return console.log("Desligado.");let s=await user.op("system_get_status");console.log(`Ligado h\xE1 ${Math.round(s.uptime_s/60)} min. Telas: ${s.screens.user}. Janelas: ${s.windows.length}. Disco: ${(s.disk.bytes/1048576).toFixed(1)} MB. Confirma\xE7\xF5es pendentes: ${s.pending_approvals.length}.`)},async stop(){if(!await user.find())return console.log("J\xE1 estava desligado.");await user.op("system_shutdown"),console.log("Desligado. Os dados foram mantidos.")},help(){console.log(`Planeto Virtual OS ${VERSION}

  planeto start            inicia o servidor neste terminal
  planeto open [--print]   abre o desktop (inicia o servidor se preciso)
  planeto status           mostra o estado
  planeto stop             desliga, mantendo os dados

Vari\xE1veis: PLANETO_DATA_DIR, PLANETO_PORT, PLANETO_HOST, PLANETO_ALLOWED_HOSTS, PLANETO_CHROME`)}};if(!Object.hasOwn(commands,cmd))console.error(`Comando desconhecido: ${cmd}`),commands.help(),process.exitCode=1;else try{await commands[cmd]()}catch(e){console.error(e.message),process.exitCode=1}
