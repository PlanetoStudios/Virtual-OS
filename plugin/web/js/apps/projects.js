import { op } from '../api.js';
import { btn, confirmBox, dialog, guard, h, toast } from '../util.js';

const COLS = [['a_fazer', 'A fazer'], ['fazendo', 'Fazendo'], ['feito', 'Feito']];
const STATUS = [['ativo', 'Ativo'], ['pausado', 'Pausado'], ['concluido', 'Concluído']];

export default function projects({ body, on, win, setState }) {
  let list = [], cur = win.state.project;
  const side = h('div', { class: 'side words' }), main = h('div', { class: 'scroll pad stack' });
  body.append(h('div', { class: 'bar' }, btn('Novo projeto', guard(create), 'pri')), h('div', { class: 'split words' }, side, main));
  const pickP = (id) => { cur = id; setState({ project: id }).catch(() => {}); paint(); };
  async function create() {
    const r = await dialog({ title: 'Novo projeto', fields: [{ name: 'name', label: 'Nome' }, { name: 'template', label: 'Modelo', options: [['web', 'Página web'], ['jogo2d', 'Jogo 2D com motor'], ['jogo3d', 'Jogo 3D com motor'], ['jogo', 'Jogo em canvas, sem motor'], ['script', 'Script JavaScript'], ['vazio', 'Vazio']] }, { name: 'description', label: 'Descrição', required: false }], ok: 'Criar' });
    if (r) pickP((await op('project_create', r)).id);
  }
  const task = (a) => op('project_task', a);
  function paint() {
    side.replaceChildren(...list.map((p) => h('button', { class: p.id === cur ? 'on' : '', onclick: () => pickP(p.id) }, h('span', { class: 'lbl' }, p.name), h('span', { class: 'count' }, p.tasks.filter((t) => t.status !== 'feito').length || ''))));
    const p = list.find((x) => x.id === cur) ?? list[0];
    if (!p) return main.replaceChildren(h('div', { class: 'empty' }, h('p', null, 'Nenhum projeto ainda.'), h('p', null, 'Crie um aqui ou peça ao Claude.')));
    cur = p.id;
    const st = h('select', { class: 'in', 'aria-label': 'Situação', onchange: guard(() => op('project_update', { project_id: p.id, status: st.value })) }, STATUS.map(([v, l]) => h('option', { value: v }, l)));
    st.value = p.status;
    const input = h('input', { class: 'in', placeholder: 'Adicionar tarefa', 'aria-label': 'Nova tarefa', required: true });
    main.replaceChildren(...[
      h('div', { class: 'row', style: { 'flex-wrap': 'wrap' } }, h('div', { class: 'grow' }, h('h2', null, p.name), h('p', { class: 'muted' }, p.description || p.path)), st),
      h('div', { class: 'row', style: { 'flex-wrap': 'wrap' } }, btn('Executar', guard(() => op('project_run', { project_id: p.id })), 'pri', { disabled: !p.exists }), btn('Abrir pasta', guard(() => op('desktop_open_app', { app: 'files', path: p.path })), '', { disabled: !p.exists }),
        p.template.startsWith('jogo') && btn('Instalar como jogo', guard(async () => { await op('game_install', { path: p.path, name: p.name }); toast(`${p.name} instalado em Jogos`); })),
        btn('Editar descrição', guard(async () => { const r = await dialog({ title: 'Descrição', fields: [{ name: 'd', label: 'Descrição', value: p.description, multiline: true, required: false }], ok: 'Salvar' }); if (r) await op('project_update', { project_id: p.id, description: r.d }); }), 'flat'),
        btn('Excluir', guard(async () => { if (await confirmBox(`Excluir ${p.name}?`, 'As tarefas serão removidas e a pasta irá para a lixeira.', 'Excluir')) await op('project_delete', { project_id: p.id }); }), 'flat bad')),
      !p.exists && h('p', { class: 'bad' }, `A pasta ${p.path} não existe mais. Restaure pela lixeira ou exclua o projeto.`),
      h('form', { class: 'row', onsubmit: guard(async (e) => { e.preventDefault(); await task({ action: 'add', project_id: p.id, title: input.value }); }) }, input, h('button', { class: 'btn' }, 'Adicionar')),
      h('div', { class: 'board' }, COLS.map(([k, n], ci) => {
        const col = h('div', { class: 'col', ondragover: (e) => { e.preventDefault(); col.classList.add('drop'); }, ondragleave: () => col.classList.remove('drop'), ondrop: guard(async (e) => { e.preventDefault(); const id = Number(e.dataTransfer.getData('application/x-tarefa')); if (id) await task({ action: 'update', task_id: id, status: k }); }) }, h('h3', null, n),
          p.tasks.filter((t) => t.status === k).map((t) => h('div', { class: 'todo', draggable: true, ondragstart: (e) => e.dataTransfer.setData('application/x-tarefa', String(t.id)) }, h('span', null, t.title),
            ci > 0 && btn('‹', guard(() => task({ action: 'update', task_id: t.id, status: COLS[ci - 1][0] })), 'flat', { 'aria-label': `Mover para ${COLS[ci - 1][1]}` }), ci < 2 && btn('›', guard(() => task({ action: 'update', task_id: t.id, status: COLS[ci + 1][0] })), 'flat', { 'aria-label': `Mover para ${COLS[ci + 1][1]}` }), btn('×', guard(() => task({ action: 'remove', task_id: t.id })), 'flat', { 'aria-label': 'Remover tarefa' }))));
        return col;
      }))].filter(Boolean));
  }
  const draw = guard(async () => { list = (await op('project_list')).projects; paint(); });
  on('projects', draw);
  draw();
}
