/** Mesmo contrato de plugin/web/js/api.js, com o núcleo rodando nesta página em vez de em um servidor. */
import { load, state } from './state.js';
import { setOs } from './platform.js';

export const isScreen = false;
let os;
const plain = (v) => (v === undefined ? {} : JSON.parse(JSON.stringify(v)));

const subs = new Map();
export function on(type, f) {
  if (!subs.has(type)) subs.set(type, new Set());
  subs.get(type).add(f);
  return () => subs.get(type).delete(f);
}
export const fire = (type, data) => { for (const f of [...(subs.get(type) ?? [])]) try { f(data); } catch (e) { console.error(e); } };

function stop(text) {
  document.getElementById('boot').hidden = false;
  document.getElementById('boot-msg').textContent = text;
}
export async function login() {
  await load(() => stop('O Planeto foi aberto em outra aba. Tudo foi salvo; continue por lá ou recarregue esta página.'));
  const { PlanetoOS } = await import('../src/os.mjs');
  const fresh = !state.bytes;
  os = new PlanetoOS('/');
  if (fresh) os.vfs.write('/Área de Trabalho/Bem-vindo.md', WELCOME);
  setOs(os);
  return true;
}
export async function op(name, args = {}) { return plain(await os.call(name, plain(args), { role: 'user' })); }

export async function listen({ up }) {
  // Como no servidor, os eventos chegam depois da resposta da operação que os causou.
  os.addClient({ kind: 'user', send: (s) => { const m = JSON.parse(s); setTimeout(() => fire(m.type, m.data)); } });
  await up();
  // O claude.ai também escreve data-theme na raiz; aqui vale o tema escolhido no Planeto.
  const root = document.documentElement;
  new MutationObserver(() => { const t = os.desktop.settings().theme; if (root.dataset.theme !== t) root.dataset.theme = t; }).observe(root, { attributeFilter: ['data-theme'] });
  const warn = (title, body) => fire('notification', { id: 0, title, body, ts: Date.now(), read: 0 });
  if (!state.persistent) warn('Nada será salvo', 'Este navegador bloqueou o armazenamento da página. Baixe uma cópia em Configurações > Sistema antes de sair.');
  state.onError = (e) => warn('Não foi possível salvar', e?.name === 'QuotaExceededError' ? 'O espaço do navegador acabou. Apague arquivos e esvazie a lixeira.' : String(e?.message ?? e));
}
const WELCOME = `# Bem-vindo ao Planeto Virtual OS

Esta é a versão web: o computador inteiro roda dentro desta página, sem instalar nada.

## O que fica salvo

Arquivos, projetos, emails, jogos e recordes ficam guardados neste navegador, neste aparelho.
Eles não aparecem em outro aparelho, e limpar os dados do navegador apaga tudo.
Em Configurações > Sistema você baixa uma cópia e a restaura quando quiser.

## Experimente

- Abra Jogos e jogue Órbita
- Crie um projeto web em Projetos e abra no Navegador
- No Terminal, digite: help

## O que só existe na versão instalada

- Controle pelo Claude Code
- Email real e sites externos dentro do Planeto
`;
