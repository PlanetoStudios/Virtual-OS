import { op } from '../api.js';
import { btn, debounce, dialog, guard, h, toast, when } from '../util.js';

const FOLDERS = [['inbox', '📥', 'Entrada'], ['sent', '📤', 'Enviadas'], ['trash', '🗑️', 'Lixeira']];
const short = (a) => a.replace(/\s*<.*>$/, '') || a;

export default function email({ body, on, win, setState }) {
  let accounts = [], acc = win.state.account, folder = win.state.folder ?? 'inbox', list = [], cur = null, seq = 0;
  const who = h('select', { class: 'in', 'aria-label': 'Conta', style: { 'max-width': '260px' }, onchange: () => { acc = who.value; cur = null; keep(); draw(); } });
  const bSync = btn('Sincronizar', guard(async () => { bSync.disabled = true; try { const r = await op('email_sync_external', { account: acc }); toast(`${r.new_messages} mensagens novas`); } finally { bSync.disabled = false; } }));
  const side = h('div', { class: 'side' }), mails = h('div', { class: 'mails' }), pane = h('div', { class: 'main reader-pane' });
  const box = h('div', { class: 'split mailbox' }, side, mails, pane);
  body.append(h('div', { class: 'bar' }, btn('Escrever', () => compose(), 'pri'), who, bSync, h('span', { class: 'grow' }), btn('Nova conta virtual', guard(create), 'flat')), box);
  const keep = () => setState({ account: acc, folder }).catch(() => {});
  const me = () => accounts.find((a) => a.address === acc);

  async function create() {
    const r = await dialog({ title: 'Nova conta virtual', message: 'Uma identidade fictícia que só existe dentro do Planeto.', fields: [{ name: 'name', label: 'Nome', placeholder: 'Ana Souza' }, { name: 'username', label: 'Usuário', placeholder: 'ana', hint: 'O endereço será usuario@planeto.local' }], ok: 'Criar conta' });
    if (r) { acc = (await op('email_create_account', { name: r.name, username: r.username.trim().toLowerCase() })).address; keep(); }
  }
  function compose(reply) {
    cur = null;
    box.classList.add('reading');
    const ext = me()?.kind === 'external';
    const to = h('input', { class: 'in', value: reply ? (/<(.+)>/.exec(reply.from)?.[1] ?? reply.from) : '', placeholder: ext ? 'pessoa@exemplo.com' : 'claude@planeto.local', 'aria-label': 'Para', required: true });
    const subject = h('input', { class: 'in', value: reply ? `Re: ${reply.subject.replace(/^Re: /i, '')}` : '', placeholder: 'Assunto', 'aria-label': 'Assunto' });
    const text = h('textarea', { class: 'in', rows: '11', 'aria-label': 'Mensagem', style: { flex: 1 } });
    if (reply) text.value = `\n\nEm ${when(reply.ts)}, ${reply.from} escreveu:\n${reply.body.split('\n').map((l) => `> ${l}`).join('\n')}`;
    const go = h('button', { class: 'btn pri' }, ext ? 'Enviar email real' : 'Enviar');
    to.setAttribute('list', 'planeto-contas');
    pane.replaceChildren(h('form', { class: 'msg', style: { flex: 1, 'grid-template-rows': 'auto auto auto 1fr auto' }, onsubmit: guard(async (e) => {
      e.preventDefault();
      go.disabled = true;
      try {
        const m = { from: acc, to: to.value.split(/[,;]/).map((s) => s.trim()).filter(Boolean), subject: subject.value, body: text.value };
        const r = await op(ext ? 'email_send_external' : 'email_send_internal', { ...m, ...(!ext && reply && { reply_to: reply.id }) });
        const bad = r.failed ?? r.rejected ?? [];
        toast(bad.length ? 'Entrega parcial' : 'Mensagem enviada', bad.length ? `Não entregue: ${bad.join(', ')}` : '', bad.length ? 'err' : '');
        blank();
      } finally { go.disabled = false; }
    }) }, h('div', { class: 'row' }, h('h2', { class: 'grow' }, reply ? 'Responder' : 'Nova mensagem'), btn('Descartar', blank, 'flat')), to, h('datalist', { id: 'planeto-contas' }, accounts.filter((a) => a.kind === 'virtual').map((a) => h('option', { value: a.address }, a.name))), subject, text, h('div', null, go)));
    (reply ? text : to).focus();
    if (reply) text.setSelectionRange(0, 0);
  }
  function blank() { cur = null; box.classList.remove('reading'); pane.replaceChildren(h('div', { class: 'empty' }, 'Selecione uma mensagem')); paint(); }
  const show = guard(async (m) => {
    const x = await op('email_read_message', { id: m.id });
    cur = x.id;
    box.classList.add('reading');
    pane.replaceChildren(h('div', { class: 'scroll' }, h('div', { class: 'msg' }, h('div', { class: 'row', style: { 'flex-wrap': 'wrap' } }, btn('← Voltar', blank, 'flat back'), btn('Responder', () => compose(x)), btn('Marcar como não lida', guard(async () => { await op('email_mark_read', { id: x.id, read: false }); blank(); }), 'flat'), folder !== 'trash' && btn('Excluir', guard(async () => { await op('email_delete', { id: x.id }); blank(); }), 'flat bad')), h('h2', null, x.subject || '(sem assunto)'), h('div', null, h('strong', null, x.from), h('div', { class: 'muted small' }, `Para ${x.to.join(', ')}, ${when(x.ts)}`)), h('pre', null, x.body))));
    paint();
  });
  function paint() {
    side.replaceChildren(...FOLDERS.map(([k, i, n]) => h('button', { class: k === folder ? 'on' : '', title: n, onclick: () => { folder = k; keep(); blank(); draw(); } }, i, h('span', { class: 'lbl' }, n), k === 'inbox' && me()?.unread > 0 && h('span', { class: 'count' }, me().unread))));
    mails.replaceChildren(...(list.length ? list.map((m) => h('button', { class: `mail ${m.read ? '' : 'unread'} ${m.id === cur ? 'on' : ''}`, onclick: () => show(m) }, h('span', { class: 'top' }, h('b', null, folder === 'sent' ? `Para ${m.to.join(', ')}` : short(m.from)), h('span', { class: 'muted small' }, when(m.ts))), h('span', null, m.subject || '(sem assunto)'), h('span', { class: 'muted small' }, m.preview))) : [h('div', { class: 'empty' }, folder === 'inbox' ? 'Nenhuma mensagem recebida' : 'Nada por aqui')]));
  }
  async function draw() {
    const my = ++seq;
    accounts = (await op('email_list_accounts')).accounts;
    if (!accounts.some((a) => a.address === acc)) acc = accounts[0]?.address;
    const r = acc ? await op('email_read_inbox', { account: acc, folder, limit: 200 }) : { messages: [] };
    if (my !== seq) return;
    list = r.messages;
    who.replaceChildren(...accounts.map((a) => h('option', { value: a.address }, `${a.name} (${a.address})${a.unread ? ` • ${a.unread}` : ''}`)));
    if (acc) who.value = acc;
    bSync.hidden = me()?.kind !== 'external';
    paint();
  }
  on('email', debounce(guard(draw), 80));
  blank();
  guard(draw)();
}
