import { op } from '../api.js';
import { pick } from '../files-common.js';
import { edition } from '../platform.js';
import { btn, confirmBox, dialog, guard, h, size, toast } from '../util.js';
import { paperUrl, WALLPAPERS } from '../wallpapers.js';

const PRESETS = { gmail: ['Gmail', 'smtp.gmail.com', 465, 'imap.gmail.com'], yahoo: ['Yahoo', 'smtp.mail.yahoo.com', 465, 'imap.mail.yahoo.com'], icloud: ['iCloud', 'smtp.mail.me.com', 587, 'imap.mail.me.com'], outro: ['Outro', '', 587, ''] };
const ACCENTS = { ambar: '#e9a23b', coral: '#e8745a', musgo: '#93b85c', ceu: '#6bb3d1' };

export default function settings({ body, on, win, setState }) {
  let tab = win.state.tab ?? 'look', s;
  const side = h('div', { class: 'side words' }), main = h('div', { class: 'scroll pad stack', style: { gap: '18px' } });
  body.append(h('div', { class: 'split words' }, side, main));
  const row = (label, hint, ctl) => h('div', { class: 'set' }, h('div', null, h('div', null, label), hint && h('div', { class: 'muted small' }, hint)), ctl);
  const check = (key, label) => h('input', { type: 'checkbox', checked: !!s.settings[key], 'aria-label': label, onchange: guard((e) => op('settings_set', { [key]: e.target.checked })) });
  const readOnly = () => s.role !== 'user' && h('p', { class: 'notice' }, 'Esta tela está sendo usada pelo Claude. Só a pessoa pode alterar estes itens.');

  const TABS = {
    look: ['Aparência', () => {
      const c = s.settings;
      return [
        h('section', { class: 'stack' }, h('h2', null, 'Tema'), h('div', { class: 'row' }, [['dark', 'Escuro'], ['light', 'Claro']].map(([k, n]) => btn(n, guard(() => op('desktop_customize', { theme: k })), c.theme === k ? 'on' : '')))),
        h('section', { class: 'stack' }, h('h2', null, 'Cor de destaque'), h('div', { class: 'row' }, Object.entries(ACCENTS).map(([k, v]) => h('button', { class: `swatch ${c.accent === k ? 'on' : ''}`, 'aria-label': k, style: { background: v }, onclick: guard(() => op('desktop_customize', { accent: k })) })))),
        h('section', { class: 'stack' }, h('h2', null, 'Papel de parede'), h('div', { class: 'papers' }, Object.entries(WALLPAPERS).map(([k, [n]]) => h('button', { class: c.wallpaper === k ? 'on' : '', title: n, 'aria-label': n, style: { 'background-image': paperUrl(k) }, onclick: guard(() => op('desktop_customize', { wallpaper: k })) }))), h('div', null, btn('Escolher imagem do disco', guard(async () => { const p = await pick({ title: 'Escolher imagem', start: '/Imagens' }); if (p) await op('desktop_customize', { wallpaper: p }); })))),
        h('section', null, h('h2', null, 'Geral'), readOnly(), row('Seu nome', null, h('input', { class: 'in', style: { width: '180px' }, value: c.username, 'aria-label': 'Seu nome', onchange: guard((e) => op('settings_set', { username: e.target.value.trim() || 'Usuário' })) })), row('Relógio de 24 horas', null, check('clock24', 'Relógio de 24 horas')), row('Silenciar avisos', 'As notificações continuam na lista', check('reduce_notifications', 'Silenciar avisos'))),
      ];
    }],
    perms: ['Permissões', async () => {
      const list = (await op('system_get_status')).permissions;
      const NAMES = { 'fs.read': 'Ler arquivos virtuais', 'fs.write': 'Criar e alterar arquivos virtuais', 'fs.delete': 'Enviar para a lixeira', 'fs.purge': 'Apagar definitivamente', desktop: 'Controlar janelas e aparência', screen: 'Ver a tela virtual, clicar e digitar nela', browser: 'Usar o navegador virtual', internet: 'Acessar sites públicos', packages: 'Instalar e remover apps e jogos', terminal: 'Usar o terminal virtual e o sandbox', projects: 'Gerenciar projetos', email: 'Usar as contas virtuais de email', 'email.external': 'Usar contas de email reais' };
      return [h('div', null, h('h2', null, 'O que o Claude pode fazer'), h('p', { class: 'muted' }, 'Nenhuma opção dá acesso a arquivos ou programas do computador real.')), readOnly(),
        h('div', null, Object.entries(list).map(([k, mode]) => row(NAMES[k] ?? k, k === 'fs.purge' || k === 'email.external' ? 'Recomendado: perguntar' : null, h('select', { class: 'in', disabled: s.role !== 'user', 'aria-label': NAMES[k] ?? k, onchange: guard((e) => op('permissions_set', { capability: k, mode: e.target.value })) }, [['allow', 'Permitir'], ['ask', 'Perguntar'], ['deny', 'Bloquear']].map(([v, l]) => h('option', { value: v, selected: v === mode }, l)))))),
        row('Páginas próprias podem carregar recursos da internet', 'Desligado, projetos e jogos só usam os próprios arquivos', check('page_network', 'Recursos da internet em páginas próprias'))];
    }],
    mail: ['Contas de email', async () => {
      const { accounts } = await op('email_list_accounts');
      const add = async () => {
        const p = await dialog({ title: 'Conectar email real', message: 'Escolha o provedor. É preciso ter uma conta sua e uma senha de aplicativo criada no site do provedor.', fields: [{ name: 'p', label: 'Provedor', options: Object.entries(PRESETS).map(([k, v]) => [k, v[0]]) }], ok: 'Continuar' });
        if (!p) return;
        const [n, smtp, port, imap] = PRESETS[p.p];
        const r = await dialog({ title: `Conectar ${n}`, message: 'A senha fica cifrada neste computador e o Claude não consegue lê-la.', fields: [{ name: 'name', label: 'Seu nome' }, { name: 'address', label: 'Endereço', type: 'email' }, { name: 'password', label: 'Senha de aplicativo', type: 'password' }, { name: 'smtp_host', label: 'Servidor SMTP', value: smtp }, { name: 'smtp_port', label: 'Porta SMTP', type: 'number', value: port }, { name: 'imap_host', label: 'Servidor IMAP', value: imap, required: false, hint: 'Deixe vazio se só for enviar' }], ok: 'Verificar e conectar' });
        if (!r) return;
        await op('email_configure_external', { ...r, user: r.address, smtp_port: Number(r.smtp_port) });
        toast('Conta conectada', r.address);
        draw();
      };
      const kind = (k) => accounts.filter((a) => a.kind === k);
      const del = (a) => btn('Remover', guard(async () => { if (await confirmBox(`Remover ${a.address}?`, 'As mensagens desta conta guardadas no Planeto serão apagadas.', 'Remover')) { await op('email_remove_account', { address: a.address }); draw(); } }), 'flat bad');
      return [readOnly(), h('section', null, h('h2', null, 'Provedores reais'), kind('external').map((a) => row(a.address, a.name, del(a))), h('p', { class: 'muted', style: { margin: '10px 0' } }, 'O envio e a leitura pelo Claude pedem a sua confirmação. Contas que só aceitam login OAuth, como Outlook.com, não funcionam com senha de aplicativo.'), btn('Conectar conta', guard(add), '', { disabled: s.role !== 'user' })),
        h('section', null, h('h2', null, 'Contas virtuais'), kind('virtual').map((a) => row(a.address, a.name, del(a))))];
    }],
    sys: ['Sistema', async () => {
      const x = await op('system_get_status');
      return [h('section', null, h('h2', null, 'Planeto Virtual OS'), row('Versão', null, x.version), row('Disco virtual', null, `${size(x.disk.bytes)} de ${size(x.disk.limit_bytes)}`), row('Aplicativos e jogos', null, `${x.installed.apps} e ${x.installed.games}`), !edition && row('Tela para o Claude', 'Usada em capturas quando ninguém está com o desktop aberto', x.screens.headless ? 'Ativa' : x.screens.headless_available ? 'Disponível' : 'Chrome não encontrado')),
        readOnly(),
        edition && h('section', { class: 'stack' }, h('h2', null, 'Cópia de segurança'), h('p', null, 'Seus arquivos ficam só neste navegador. Baixe uma cópia para não perdê-los ou para levá-los a outro aparelho.'), h('div', { class: 'row' }, btn('Baixar cópia', guard(edition.backup), 'pri'), btn('Restaurar cópia', guard(async () => {
          const pick = h('input', { type: 'file' });
          pick.addEventListener('change', guard(async () => { if (pick.files[0] && await confirmBox('Restaurar esta cópia?', 'Tudo o que está no Planeto agora será trocado pelo conteúdo da cópia.', 'Restaurar')) await edition.restore(pick.files[0]); }));
          pick.click();
        })))),
        h('section', { class: 'stack' }, h('h2', null, 'Restaurar o sistema'), h('p', null, 'Apaga todos os arquivos virtuais, emails, projetos, jogos e configurações. Não há como desfazer.'), h('div', null, btn('Restaurar', guard(async () => {
          const r = await dialog({ title: 'Apagar tudo?', message: 'Digite APAGAR TUDO para confirmar.', fields: [{ name: 'c', label: 'Confirmação' }], ok: 'Apagar tudo', danger: true });
          if (!r) return;
          if (r.c !== 'APAGAR TUDO') throw new Error('O texto não confere. Nada foi apagado.');
          await op('system_reset', { confirm: r.c });
        }), 'bad', { disabled: s.role !== 'user' })))];
    }],
  };
  if (edition) { delete TABS.perms; delete TABS.mail; if (!(tab in TABS)) tab = 'look'; }
  const draw = guard(async () => {
    s = await op('state_get');
    side.replaceChildren(...Object.entries(TABS).map(([k, [n]]) => h('button', { class: k === tab ? 'on' : '', onclick: () => { tab = k; setState({ tab }).catch(() => {}); draw(); } }, h('span', { class: 'lbl' }, n))));
    const my = tab, kids = await TABS[tab][1]();
    if (my === tab) main.replaceChildren(...kids.filter(Boolean));
  });
  on('settings', draw);
  on('permissions', draw);
  draw();
}
