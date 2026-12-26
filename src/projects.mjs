import { OsError, notFound } from './errors.mjs';
import { GAME_TEMPLATES } from './game-templates.mjs';
import { join } from './vfs.mjs';

const TEMPLATES = {
  ...GAME_TEMPLATES,
  vazio: () => ({ 'LEIAME.md': '' }),
  script: (n) => ({ 'main.js': `// ${n}\nconsole.log('Olá do Planeto!');\n` }),
  web: (n) => ({
    'index.html': `<!doctype html>\n<html lang="pt-BR">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1">\n  <title>${esc(n)}</title>\n  <link rel="stylesheet" href="estilo.css">\n</head>\n<body>\n  <main>\n    <h1>${esc(n)}</h1>\n    <button id="botao">Contar: <span>0</span></button>\n  </main>\n  <script src="app.js"></script>\n</body>\n</html>\n`,
    'estilo.css': 'body { margin: 0; min-height: 100vh; display: grid; place-items: center; font: 1rem/1.5 system-ui, sans-serif; background: #f6f1e7; color: #1c2b2e; }\nmain { text-align: center; }\nbutton { font: inherit; padding: .6rem 1.2rem; border: 0; border-radius: 6px; background: #1c2b2e; color: #fff; cursor: pointer; }\n',
    'app.js': "const saida = document.querySelector('#botao span');\nlet n = Number(localStorage.getItem('n') ?? 0);\nsaida.textContent = n;\ndocument.querySelector('#botao').addEventListener('click', () => {\n  saida.textContent = ++n;\n  localStorage.setItem('n', n);\n});\n",
  }),
  jogo: (n) => ({
    'index.html': `<!doctype html>\n<html lang="pt-BR">\n<head>\n  <meta charset="utf-8">\n  <title>${esc(n)}</title>\n  <style>html,body{margin:0;height:100%;background:#0d1b1e}canvas{display:block;width:100%;height:100%}</style>\n</head>\n<body>\n  <canvas id="tela"></canvas>\n  <script src="jogo.js"></script>\n</body>\n</html>\n`,
    'jogo.js': "const tela = document.getElementById('tela');\nconst c = tela.getContext('2d');\nconst teclas = new Set();\naddEventListener('keydown', (e) => teclas.add(e.key));\naddEventListener('keyup', (e) => teclas.delete(e.key));\n\nconst jogador = { x: 100, y: 100, v: 260 };\nlet recorde = planeto.load()?.recorde ?? 0;\nlet tempo = 0, antes = performance.now();\n\nfunction quadro(agora) {\n  const dt = Math.min((agora - antes) / 1000, 0.05);\n  antes = agora;\n  tela.width = innerWidth;\n  tela.height = innerHeight;\n  if (teclas.has('ArrowLeft')) jogador.x -= jogador.v * dt;\n  if (teclas.has('ArrowRight')) jogador.x += jogador.v * dt;\n  if (teclas.has('ArrowUp')) jogador.y -= jogador.v * dt;\n  if (teclas.has('ArrowDown')) jogador.y += jogador.v * dt;\n  jogador.x = Math.max(12, Math.min(tela.width - 12, jogador.x));\n  jogador.y = Math.max(12, Math.min(tela.height - 12, jogador.y));\n  tempo += dt;\n  if (Math.floor(tempo) > recorde) planeto.save({ recorde: (recorde = Math.floor(tempo)) });\n  c.fillStyle = '#e9a23b';\n  c.beginPath();\n  c.arc(jogador.x, jogador.y, 12, 0, Math.PI * 2);\n  c.fill();\n  c.fillStyle = '#e8efe9';\n  c.font = '16px system-ui';\n  c.fillText(`Tempo: ${Math.floor(tempo)}s  Recorde: ${recorde}s`, 16, 28);\n  requestAnimationFrame(quadro);\n}\nrequestAnimationFrame(quadro);\n",
  }),
};
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export class Projects {
  constructor(os) { this.os = os; this.db = os.db; }
  list() {
    const tasks = this.db.all('SELECT * FROM project_tasks ORDER BY id');
    return this.db.all('SELECT * FROM projects ORDER BY created_at DESC').map((p) => ({ ...p, exists: this.os.vfs.exists(p.path), tasks: tasks.filter((t) => t.project_id === p.id).map(({ id, title, status }) => ({ id, title, status })) }));
  }
  get(id) {
    const p = this.list().find((x) => x.id === id);
    if (!p) throw notFound(`Projeto não encontrado: ${id}`);
    return p;
  }
  create({ name, description, template }) {
    name = name.trim();
    const path = join('/Projetos', name);
    if (this.db.get('SELECT 1 FROM projects WHERE name=?', name)) throw new OsError(`Já existe um projeto chamado ${name}`, 'exists');
    const id = this.db.tx(() => {
      // Pasta já existente vira projeto sem sobrescrever nada.
      if (!this.os.vfs.exists(path)) {
        this.os.vfs.mkdir(path);
        for (const [f, c] of Object.entries(TEMPLATES[template](name))) this.os.vfs.write(join(path, f), c);
      }
      return Number(this.db.run('INSERT INTO projects(name,path,description,template,created_at) VALUES(?,?,?,?,?)', name, path, description, template, Date.now()).lastInsertRowid);
    });
    this.os.emit('projects');
    return { ...this.get(id), files: this.os.vfs.list(path).map((f) => f.path) };
  }
  update({ project_id, description, status }) {
    const p = this.get(project_id);
    this.db.run('UPDATE projects SET description=?,status=? WHERE id=?', description ?? p.description, status ?? p.status, project_id);
    this.os.emit('projects');
    return this.get(project_id);
  }
  remove(id) {
    const p = this.get(id);
    this.db.run('DELETE FROM projects WHERE id=?', id);
    if (p.exists) this.os.vfs.trash(p.path);
    this.os.emit('projects');
    return { removed: p.name, files: p.exists ? 'na lixeira' : 'já não existiam' };
  }
  task({ action, project_id, task_id, title, status }) {
    if (action === 'add') {
      if (!project_id || !title?.trim()) throw new OsError('Informe project_id e title');
      this.get(project_id);
      this.db.run('INSERT INTO project_tasks(project_id,title,status,created_at) VALUES(?,?,?,?)', project_id, title.trim(), status ?? 'a_fazer', Date.now());
    } else {
      const t = this.db.get('SELECT * FROM project_tasks WHERE id=?', task_id ?? -1);
      if (!t) throw notFound('Tarefa não encontrada');
      project_id = t.project_id;
      if (action === 'remove') this.db.run('DELETE FROM project_tasks WHERE id=?', t.id);
      else this.db.run('UPDATE project_tasks SET title=?,status=? WHERE id=?', title ?? t.title, status ?? t.status, t.id);
    }
    this.os.emit('projects');
    return this.get(project_id);
  }
  async run(id, ctx) {
    const p = this.get(id);
    if (this.os.vfs.exists(join(p.path, 'index.html'))) return this.os.call('browser_open', { url: join(p.path, 'index.html') }, ctx);
    if (this.os.vfs.exists(join(p.path, 'main.js'))) {
      this.os.desktop.open('terminal');
      return this.os.call('terminal_execute', { command: `js '${join(p.path, 'main.js').replaceAll("'", "'\\''")}'` }, ctx);
    }
    throw new OsError('O projeto não tem index.html nem main.js');
  }
}
