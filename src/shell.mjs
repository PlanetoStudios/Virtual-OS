import { OsError } from './errors.mjs';
import { basename, join, norm } from './vfs.mjs';
import { safeFetch, extract } from './netguard.mjs';

/**
 * Shell virtual. Cada comando é uma função JavaScript sobre o disco virtual;
 * nenhum caminho deste arquivo chega a child_process ou ao shell do host.
 */

const BLOCKED = {
  privilege: ['sudo', 'su', 'doas', 'passwd', 'chroot', 'mount', 'umount', 'insmod'],
  host: ['bash', 'sh', 'zsh', 'cmd', 'powershell', 'exec', 'eval', 'docker', 'systemctl', 'service', 'crontab', 'nc', 'ncat', 'telnet', 'ssh', 'scp', 'sftp', 'ftp', 'rsync'],
  disk: ['mkfs', 'fdisk', 'dd', 'shred', 'format', 'diskpart', 'parted'],
  power: ['shutdown', 'reboot', 'halt', 'poweroff'],
};
const blockedReason = (c) => {
  for (const [k, l] of Object.entries(BLOCKED)) if (l.includes(c)) return { privilege: 'elevação de privilégios', host: 'acesso ao sistema host', disk: 'operação destrutiva de disco', power: 'controle de energia do host' }[k];
};

/** Tokeniza respeitando aspas, escapes, variáveis e operadores. */
export function parse(line, env = {}) {
  const toks = [];
  let cur = null, glob = false;
  const push = () => { if (cur !== null) toks.push({ v: cur, glob }); cur = null; glob = false; };
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '`' || (c === '$' && line[i + 1] === '(')) throw new OsError('Substituição de comando não é suportada');
    if (c === "'") {
      const e = line.indexOf("'", i + 1);
      if (e < 0) throw new OsError('Aspas não fechadas');
      cur = (cur ?? '') + line.slice(i + 1, e);
      i = e;
    } else if (c === '"') {
      cur ??= '';
      for (i++; line[i] !== '"'; i++) {
        if (i >= line.length) throw new OsError('Aspas não fechadas');
        if (line[i] === '\\' && '"\\$'.includes(line[i + 1])) cur += line[++i];
        else if (line[i] === '$' && line[i + 1] === '(') throw new OsError('Substituição de comando não é suportada (use aspas simples para texto literal)');
        else if (line[i] === '$') { const m = /^\$(\w+|\?)/.exec(line.slice(i)); if (m) { cur += env[m[1]] ?? ''; i += m[0].length - 1; } else cur += '$'; }
        else cur += line[i];
      }
    } else if (c === '\\' && i + 1 < line.length) cur = (cur ?? '') + line[++i];
    else if (/\s/.test(c)) { push(); if (c === '\n') toks.push({ op: ';' }); }
    else if (c === '#' && cur === null) { const e = line.indexOf('\n', i); if (e < 0) break; i = e - 1; }
    else if ('|&;<>'.includes(c)) {
      push();
      const two = line.slice(i, i + 2);
      if (['&&', '||', '>>'].includes(two)) { toks.push({ op: two }); i++; }
      else if (c === '&') throw new OsError('Execução em segundo plano (&) não é suportada');
      else toks.push({ op: c });
    } else if (c === '$' && /[\w?]/.test(line[i + 1] ?? '')) {
      const m = /^\$(\w+|\?)/.exec(line.slice(i));
      cur = (cur ?? '') + (env[m[1]] ?? '');
      i += m[0].length - 1;
    } else {
      if (c === '*' || c === '?') glob = true;
      cur = (cur ?? '') + c;
    }
  }
  push();
  // lista de { joiner, pipeline: [{ argv, in, out, append }] }
  const jobs = [];
  let cmd = { argv: [] }, pipe = [], joiner = ';';
  const endCmd = (needed) => {
    if (cmd.argv.length || cmd.out || cmd.in) pipe.push(cmd);
    else if (needed) throw new OsError('Erro de sintaxe perto de operador');
    cmd = { argv: [] };
  };
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (!t.op) cmd.argv.push(t);
    else if (t.op === '|') endCmd(true);
    else if (['>', '>>', '<'].includes(t.op)) {
      const f = toks[++i];
      if (!f || f.op) throw new OsError('Faltou o arquivo do redirecionamento');
      if (t.op === '<') cmd.in = f.v;
      else { cmd.out = f.v; cmd.append = t.op === '>>'; }
    } else {
      endCmd(t.op !== ';' || pipe.length > 0);
      if (pipe.length) jobs.push({ joiner, pipe });
      pipe = [];
      joiner = t.op;
    }
  }
  endCmd(pipe.length > 0 || joiner !== ';');
  if (pipe.length) jobs.push({ joiner, pipe });
  return jobs;
}

const flags = (args, known) => {
  const f = {}, rest = [];
  let stop = false;
  for (const a of args) {
    if (!stop && a === '--') stop = true;
    else if (!stop && /^-[a-zA-Z]+$/.test(a)) for (const c of a.slice(1)) {
      if (!known.includes(c)) throw new OsError(`opção desconhecida: -${c}`);
      f[c] = true;
    } else rest.push(a);
  }
  return [f, rest];
};
const countArg = (args, dflt) => {
  let n = dflt;
  const rest = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '-n') n = +args[++i];
    else if (/^-\d+$/.test(args[i])) n = -args[i];
    else rest.push(args[i]);
  }
  if (!Number.isInteger(n) || n < 0) throw new OsError('número de linhas inválido');
  return [n, rest];
};
const lines = (s) => { const l = s.split('\n'); if (l.at(-1) === '') l.pop(); return l; };
const human = (n) => (n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB');
const dt = (t) => new Date(t).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

const input = (x, files) => (files.length ? files.map((f) => x.vfs.read(x.p(f)).toString('utf8')).join('') : x.stdin);
const into = (x, src, dst) => (x.vfs.isDir(dst) ? join(dst, basename(src)) : dst);

export const COMMANDS = {
  help: ['lista os comandos', () => Object.entries(COMMANDS).map(([k, [d]]) => `  ${k.padEnd(10)} ${d}`).join('\n') + '\n\nOperadores: |  >  >>  <  &&  ||  ;   Curingas: * ?'],
  pwd: ['mostra a pasta atual', (x) => x.s.cwd],
  cd: ['muda de pasta', (x, [d = '/']) => {
    const p = x.p(d);
    if (!x.vfs.isDir(p)) throw new OsError(`pasta não encontrada: ${p}`);
    x.s.cwd = p;
  }],
  ls: ['lista arquivos (-l detalhes)', (x, a) => {
    const [f, r] = flags(a, 'lah');
    const targets = r.length ? r : ['.'];
    return targets.map((t) => {
      const st = x.vfs.stat(x.p(t));
      const items = st.type === 'file' ? [{ ...st, name: t }] : x.vfs.list(st.path);
      const body = items.map((i) => { const n = i.name + (i.type === 'folder' ? '/' : ''); return f.l ? `${dt(i.modified_at)}  ${human(i.size).padStart(10)}  ${n}` : n; }).join('\n');
      return targets.length > 1 && st.type === 'folder' ? `${t}:\n${body}` : body;
    }).join('\n');
  }],
  tree: ['mostra a árvore de pastas', (x, [d = '.']) => {
    const out = [x.p(d)];
    const go = (p, pre) => x.vfs.list(p).forEach((f, i, l) => {
      if (out.length > 1000) return;
      const last = i === l.length - 1;
      out.push(pre + (last ? '└── ' : '├── ') + f.name);
      if (f.type === 'folder') go(f.path, pre + (last ? '    ' : '│   '));
    });
    go(x.p(d), '');
    return out.join('\n');
  }],
  cat: ['mostra o conteúdo de arquivos', (x, a) => input(x, a)],
  head: ['primeiras linhas (-n N)', (x, a) => { const [n, r] = countArg(a, 10); return lines(input(x, r)).slice(0, n).join('\n'); }],
  tail: ['últimas linhas (-n N)', (x, a) => { const [n, r] = countArg(a, 10); return n ? lines(input(x, r)).slice(-n).join('\n') : ''; }],
  wc: ['conta linhas, palavras e bytes', (x, a) => { const [f, r] = flags(a, 'lwc'); const s = input(x, r); const v = { l: lines(s).length, w: s.split(/\s+/).filter(Boolean).length, c: Buffer.byteLength(s) }; const k = Object.keys(f); return (k.length ? k : ['l', 'w', 'c']).map((i) => v[i]).join(' '); }],
  sort: ['ordena linhas (-r -n -u)', (x, a) => {
    const [f, r] = flags(a, 'rnu');
    let l = lines(input(x, r)).sort(f.n ? (p, q) => parseFloat(p) - parseFloat(q) : undefined);
    if (f.u) l = [...new Set(l)];
    return (f.r ? l.reverse() : l).join('\n');
  }],
  uniq: ['remove linhas repetidas vizinhas', (x, a) => lines(input(x, a)).filter((l, i, s) => l !== s[i - 1]).join('\n')],
  grep: ['procura texto (-i -n -v -r -c)', (x, a) => {
    const [f, [pat, ...files]] = flags(a, 'invrc');
    if (pat === undefined) throw new OsError('uso: grep [opções] TEXTO [arquivo...]');
    // Busca literal: evita expressões regulares catastróficas no processo do servidor.
    const needle = f.i ? pat.toLowerCase() : pat;
    const targets = [];
    for (const t of files.length ? files : f.r ? ['.'] : []) {
      const p = x.p(t);
      if (!x.vfs.isDir(p)) { x.vfs.stat(p); targets.push(p); }
      else if (f.r) for (const n of x.vfs.walk(p)) { if (n.type === 'file' && n.size < 1048576) targets.push(n.path); }
      else throw new OsError(`${t} é uma pasta (use -r)`);
    }
    const src = targets.length || files.length || f.r ? targets.map((p) => [p, x.vfs.read(p).toString('utf8')]) : [['', x.stdin]];
    const out = [];
    for (const [p, s] of src) {
      const hit = lines(s).map((l, i) => [l, i + 1]).filter(([l]) => (f.i ? l.toLowerCase() : l).includes(needle) !== !!f.v);
      const pre = src.length > 1 || f.r ? p + ':' : '';
      if (f.c) out.push(pre + hit.length);
      else for (const [l, i] of hit) out.push(pre + (f.n ? i + ':' : '') + l);
    }
    if (!out.length) x.code = 1;
    return out.join('\n');
  }],
  find: ['procura por nome: find PASTA TEXTO', (x, a) => {
    const args = a.filter((v) => v !== '-name');
    const [d, q] = args.length > 1 ? args : ['.', args[0] ?? ''];
    const re = globRe(q.includes('*') || q.includes('?') ? q : `*${q}*`);
    return [...x.vfs.walk(x.p(d))].filter((f) => re(f.name)).slice(0, 2000).map((f) => f.path).join('\n');
  }],
  echo: ['escreve texto', (x, a) => { const n = a[0] === '-n'; x.raw = n; return (n ? a.slice(1) : a).join(' '); }],
  mkdir: ['cria pastas', (x, a) => { x.need('fs.write'); const [, r] = flags(a, 'p'); if (!r.length) throw new OsError('uso: mkdir PASTA'); r.forEach((d) => x.vfs.mkdir(x.p(d))); }],
  touch: ['cria arquivos vazios', (x, a) => { x.need('fs.write'); a.forEach((f) => x.vfs.exists(x.p(f)) || x.vfs.write(x.p(f), '')); }],
  cp: ['copia arquivos ou pastas (-r)', (x, a) => {
    x.need('fs.write');
    const [f, r] = flags(a, 'rf');
    const dst = r.pop();
    if (!r.length) throw new OsError('uso: cp ORIGEM DESTINO');
    for (const s of r) {
      const from = x.p(s);
      if (x.vfs.isDir(from) && !f.r) throw new OsError(`${s} é uma pasta (use -r)`);
      const to = into(x, from, x.p(dst));
      if (to !== from && !x.vfs.isDir(from) && x.vfs.exists(to)) x.vfs.write(to, x.vfs.read(from));
      else x.vfs.copy(from, to);
    }
  }],
  mv: ['move ou renomeia', (x, a) => {
    x.need('fs.write');
    const [, r] = flags(a, 'f');
    const dst = r.pop();
    if (!r.length) throw new OsError('uso: mv ORIGEM DESTINO');
    for (const s of r) x.vfs.move(x.p(s), into(x, x.p(s), x.p(dst)));
  }],
  rm: ['envia para a lixeira (-r para pastas)', (x, a) => {
    x.need('fs.delete');
    const [f, r] = flags(a, 'rfRv');
    if (!r.length) throw new OsError('uso: rm [-r] CAMINHO');
    for (const t of r) {
      const p = x.p(t);
      if (p === '/') throw new OsError('comando bloqueado: excluir a raiz do sistema', 'blocked');
      if (!x.vfs.exists(p)) { if (f.f) continue; throw new OsError(`não encontrado: ${p}`); }
      if (x.vfs.isDir(p) && !f.r && !f.R) throw new OsError(`${t} é uma pasta (use -r)`);
      x.vfs.trash(p);
    }
  }],
  js: ['executa JavaScript no sandbox: js ARQUIVO | js -e CÓDIGO', runJs],
  node: ['o mesmo que js (QuickJS, não é o Node do host)', runJs],
  curl: ['baixa uma URL pública (-o arquivo, -t só texto)', async (x, a) => {
    x.need('internet');
    const o = a.indexOf('-o');
    const out = o >= 0 ? a.splice(o, 2)[1] : null;
    const t = a.indexOf('-t');
    if (t >= 0) a.splice(t, 1);
    if (a.length !== 1) throw new OsError('uso: curl [-t] [-o arquivo] URL');
    const r = await safeFetch(a[0]);
    if (r.status >= 400) x.code = 22;
    if (out) { x.need('fs.write'); x.vfs.write(x.p(out), r.body); return `HTTP ${r.status}, ${human(r.body.length)} salvos em ${x.p(out)}`; }
    const s = r.body.toString('utf8');
    return t >= 0 ? extract(s, r.url).text : s;
  }],
  open: ['abre arquivo, URL ou aplicativo no desktop', async (x, [t]) => {
    if (!t) throw new OsError('uso: open ALVO');
    if (/^(https?|planeto):/.test(t)) { await x.op('browser_open', { url: t }); return `aberto no navegador: ${t}`; }
    const p = x.p(t);
    if (x.vfs.exists(p)) return `aberto: ${(await x.op('desktop_open_file', { path: p })).title}`;
    return `aberto: ${(await x.op('desktop_open_app', { app: t })).title}`;
  }],
  ps: ['lista janelas e processos do sandbox', async (x) => (await x.op('system_processes', {})).map((p) => `${String(p.id).padEnd(8)} ${p.kind.padEnd(8)} ${p.name}`).join('\n')],
  kill: ['encerra uma janela ou processo pelo id', async (x, [id]) => { if (!id) throw new OsError('uso: kill ID'); await x.op('system_kill', { id }); }],
  apps: ['lista aplicativos instalados', async (x) => (await x.op('desktop_list_apps', {})).installed.map((a) => `${a.id.padEnd(14)} ${a.name}`).join('\n')],
  games: ['lista jogos instalados', async (x) => (await x.op('game_list', {})).installed.map((a) => `${a.id.padEnd(18)} ${a.name}`).join('\n')],
  df: ['uso do disco virtual', (x) => { const u = x.vfs.usage(); return `${human(u.bytes)} de ${human(u.limit_bytes)} em ${u.nodes} itens`; }],
  history: ['comandos anteriores', (x) => x.history().join('\n')],
  export: ['define variável: export NOME=valor', (x, a) => { for (const v of a) { const m = /^([A-Za-z_]\w*)=(.*)$/s.exec(v); if (!m) throw new OsError('uso: export NOME=valor'); if (Object.keys(x.s.env).length > 100) throw new OsError('variáveis demais'); x.s.env[m[1]] = m[2].slice(0, 4096); } }],
  env: ['mostra variáveis', (x) => Object.entries(x.s.env).filter(([k]) => k !== '?').map(([k, v]) => `${k}=${v}`).join('\n')],
  date: ['data e hora', () => new Date().toLocaleString('pt-BR')],
  whoami: ['usuário virtual', (x) => x.actor === 'agent' ? 'claude' : 'usuario'],
  uname: ['identificação do sistema', () => 'Planeto Virtual OS 1.0'],
  true: ['sucesso', () => {}],
  false: ['falha', (x) => { x.code = 1; }],
  clear: ['limpa a tela', (x) => { x.clear = true; }],
};

async function runJs(x, a) {
  let code, file, argv;
  if (a[0] === '-e') { code = a[1]; argv = a.slice(2); if (code === undefined) throw new OsError('uso: js -e CÓDIGO'); }
  else if (a[0]) { file = x.p(a[0]); code = x.vfs.read(file).toString('utf8'); argv = a.slice(1); }
  else if (x.stdin) { code = x.stdin; argv = []; }
  else throw new OsError('uso: js ARQUIVO  ou  js -e CÓDIGO');
  const r = await x.runSandbox({ code, file, argv, stdin: x.stdin, cwd: x.s.cwd });
  x.code = r.exit_code;
  return r.output + (r.error ? r.error : '');
}

/** Casamento de curinga linear, sem expressão regular (sem risco de backtracking). */
export function globRe(pat) {
  return (s) => {
    let i = 0, j = 0, star = -1, mark = 0;
    while (i < s.length) {
      if (j < pat.length && pat[j] === '*') { star = j++; mark = i; }
      else if (j < pat.length && (pat[j] === '?' || pat[j] === s[i])) { i++; j++; }
      else if (star >= 0) { j = star + 1; i = ++mark; }
      else return false;
    }
    while (pat[j] === '*') j++;
    return j === pat.length;
  };
}
function expand(tok, vfs, cwd) {
  if (!tok.glob) return [tok.v];
  const slash = tok.v.lastIndexOf('/');
  const dir = slash < 0 ? cwd : norm(tok.v.slice(0, slash) || '/', cwd);
  const pat = tok.v.slice(slash + 1);
  if (!vfs.isDir(dir)) return [tok.v];
  const m = globRe(pat);
  const hits = vfs.list(dir).filter((f) => m(f.name) && (pat[0] === '.' || f.name[0] !== '.')).map((f) => tok.v.slice(0, slash + 1) + f.name);
  return hits.length ? hits : [tok.v];
}

const OUT_MAX = 100_000;
const cap = (s) => (s.length > OUT_MAX ? s.slice(0, OUT_MAX) + '\n[saída truncada]' : s);

export async function execute(line, session, deps) {
  let out = '', code = 0, clear = false;
  let jobs;
  try { jobs = parse(line, { ...session.env, '?': session.last ?? 0, PWD: session.cwd }); } catch (e) { return { output: `erro: ${e.message}`, exit_code: 2 }; }
  if (jobs.length > 50) return { output: 'erro: comandos demais em uma linha', exit_code: 2 };
  for (const job of jobs) {
    if ((job.joiner === '&&' && code) || (job.joiner === '||' && !code)) continue;
    let data = '';
    for (const c of job.pipe) {
      const argv = c.argv.flatMap((t) => expand(t, deps.vfs, session.cwd));
      const name = argv.shift() ?? 'cat';
      const x = { ...deps, s: session, stdin: data, code: 0, raw: false, p: (p) => norm(p, session.cwd) };
      try {
        if (c.in) x.stdin = deps.vfs.read(x.p(c.in)).toString('utf8');
        const why = blockedReason(name);
        if (why) throw new OsError(`comando bloqueado: ${name} (${why}). Este terminal só opera dentro do sistema virtual.`, 'blocked');
        if (/^(python3?|pip3?|npm|npx|git|gcc|java|ruby|php|cargo|go)$/.test(name)) throw new OsError(`${name} não existe neste sistema virtual. O sandbox executa apenas JavaScript (comando js).`);
        if (!Object.hasOwn(COMMANDS, name)) throw new OsError(`comando não encontrado: ${name} (digite help)`);
        let r = (await COMMANDS[name][1](x, argv)) ?? '';
        if (r && !r.endsWith('\n') && !x.raw) r += '\n';
        code = x.code;
        clear ||= !!x.clear;
        if (c.out) {
          deps.need('fs.write');
          const p = x.p(c.out);
          deps.vfs.write(p, c.append && deps.vfs.exists(p) ? Buffer.concat([deps.vfs.read(p), Buffer.from(r)]) : r);
          r = '';
        }
        data = r;
      } catch (e) {
        if (!(e instanceof OsError) && !e.code) throw e;
        out += `${name}: ${e.message}\n`;
        code = e.code === 'blocked' ? 126 : 1;
        data = '';
      }
    }
    out += data;
    if (out.length > OUT_MAX) break;
  }
  session.last = code;
  return { output: cap(out).replace(/\n$/, ''), exit_code: code, ...(clear && { clear: true }) };
}
