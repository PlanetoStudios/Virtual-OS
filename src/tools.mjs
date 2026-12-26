import { z } from 'zod';

/**
 * Definição única das operações expostas ao Claude. O MCP publica esta lista e
 * o servidor valida as chamadas com os mesmos esquemas.
 */
const path = (d = 'Caminho absoluto no disco virtual, ex.: /Projetos/site/index.html') => z.string().min(1).max(4096).describe(d);
const id = (d) => z.string().min(1).max(100).describe(d);
const files = z.array(z.object({ path: z.string().min(1).max(500).describe('Caminho relativo, ex.: index.html'), content: z.string().max(2_000_000) })).min(1).max(100);
const RO = { readOnlyHint: true, openWorldHint: false };
const RW = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
const DEL = { readOnlyHint: false, destructiveHint: true, openWorldHint: false };
const NET = { readOnlyHint: false, destructiveHint: false, openWorldHint: true };

export const TOOLS = {
  // ── Desktop ──
  desktop_open_app: { title: 'Abrir aplicativo', ann: RW, description: 'Abre um aplicativo em uma janela do desktop. Ids: files, browser, email, editor, terminal, calculator, notepad, taskmanager, games, projects, modeler2d, modeler3d, store, settings, ou o id de um app/jogo instalado. files, editor, notepad e os modeladores aceitam path.', input: { app: id('Id ou nome do aplicativo'), path: path('Arquivo ou pasta a abrir').optional() } },
  desktop_open_file: { title: 'Abrir arquivo', ann: RW, description: 'Abre um arquivo ou pasta virtual com o aplicativo adequado (HTML no navegador, código no editor, imagem no visualizador).', input: { path: path() } },
  desktop_close_app: { title: 'Fechar aplicativo', ann: RW, description: 'Fecha uma janela pelo window_id ou todas as janelas de um app. Recusa se houver alterações não salvas, a menos que force=true.', input: { window_id: id('Id da janela').optional(), app: id('Id do aplicativo').optional(), force: z.boolean().default(false).describe('Descarta alterações não salvas') } },
  desktop_list_apps: { title: 'Listar aplicativos', ann: RO, description: 'Lista aplicativos instalados, disponíveis na loja e janelas abertas.', input: {} },
  desktop_notify: { title: 'Notificar', ann: RW, description: 'Mostra uma notificação no desktop.', input: { title: z.string().min(1).max(120), body: z.string().max(1000).default('') } },
  desktop_customize: { title: 'Personalizar desktop', ann: RW, description: 'Muda tema e papel de parede. wallpaper: horizonte, aneis, dunas, cometa, ou o caminho de uma imagem virtual.', input: { theme: z.enum(['dark', 'light']).optional(), wallpaper: z.string().max(4096).optional(), accent: z.enum(['ambar', 'coral', 'musgo', 'ceu']).optional() } },
  desktop_open_ui: { title: 'Mostrar desktop ao usuário', ann: RW, description: 'Abre a interface do Planeto no navegador padrão do computador onde o servidor roda.', input: {} },
  desktop_screenshot: { title: 'Capturar tela', ann: RO, description: 'Captura a tela do desktop virtual (1280×800) e devolve a imagem. Usa um Chrome/Chromium headless.', input: {} },
  desktop_click: { title: 'Clicar na tela', ann: RW, description: 'Clica nas coordenadas da captura de tela (desktop_screenshot).', input: { x: z.number().min(0).max(1280), y: z.number().min(0).max(800), button: z.enum(['left', 'right']).default('left'), double: z.boolean().default(false) } },
  desktop_type: { title: 'Digitar', ann: RW, description: 'Digita texto no elemento em foco da tela virtual.', input: { text: z.string().max(5000) } },
  desktop_key: { title: 'Pressionar tecla', ann: RW, description: 'Pressiona uma tecla na tela virtual, ex.: Enter, Escape, ArrowLeft, Space, a. hold_ms mantém a tecla pressionada (útil em jogos).', input: { key: z.string().min(1).max(20), ctrl: z.boolean().default(false), shift: z.boolean().default(false), hold_ms: z.number().int().min(0).max(5000).default(0) } },

  // ── Arquivos ──
  filesystem_list: { title: 'Listar pasta', ann: RO, description: 'Lista os itens de uma pasta virtual.', input: { path: path('Pasta').default('/') } },
  filesystem_read: { title: 'Ler arquivo', ann: RO, description: 'Lê um arquivo virtual. Binários voltam em base64.', input: { path: path(), encoding: z.enum(['auto', 'utf8', 'base64']).default('auto') } },
  filesystem_write: { title: 'Gravar arquivo', ann: DEL, description: 'Cria ou substitui um arquivo virtual, criando as pastas necessárias. Não acessa o disco real.', input: { path: path(), content: z.string().max(14_000_000), encoding: z.enum(['utf8', 'base64']).default('utf8'), append: z.boolean().default(false) } },
  filesystem_edit: { title: 'Editar arquivo', ann: DEL, description: 'Troca um trecho exato de um arquivo de texto. old_text precisa aparecer uma única vez, a menos que replace_all=true.', input: { path: path(), old_text: z.string().min(1), new_text: z.string(), replace_all: z.boolean().default(false) } },
  filesystem_create_folder: { title: 'Criar pasta', ann: RW, description: 'Cria uma pasta virtual e as intermediárias.', input: { path: path() } },
  filesystem_rename: { title: 'Renomear', ann: RW, description: 'Renomeia um arquivo ou pasta sem mudar de lugar.', input: { path: path(), new_name: z.string().min(1).max(255) } },
  filesystem_move: { title: 'Mover', ann: RW, description: 'Move um item para o caminho completo de destino.', input: { from: path(), to: path('Caminho final do item') } },
  filesystem_copy: { title: 'Copiar', ann: RW, description: 'Copia um arquivo ou pasta para o caminho completo de destino.', input: { from: path(), to: path('Caminho final da cópia') } },
  filesystem_delete: { title: 'Excluir', ann: DEL, description: 'Envia para a lixeira (reversível). Com permanent=true a exclusão é definitiva e pede confirmação da pessoa no desktop.', input: { path: path(), permanent: z.boolean().default(false) } },
  filesystem_search: { title: 'Pesquisar arquivos', ann: RO, description: 'Pesquisa por nome e, opcionalmente, pelo conteúdo.', input: { query: z.string().min(1).max(200), path: path('Pasta inicial').default('/'), content: z.boolean().default(false) } },
  filesystem_trash_list: { title: 'Ver lixeira', ann: RO, description: 'Lista os itens da lixeira.', input: {} },
  filesystem_restore: { title: 'Restaurar da lixeira', ann: RW, description: 'Devolve um item da lixeira ao lugar de origem.', input: { trash_id: z.number().int() } },
  filesystem_empty_trash: { title: 'Esvaziar lixeira', ann: DEL, description: 'Apaga definitivamente a lixeira, ou só um item. Pede confirmação da pessoa no desktop.', input: { trash_id: z.number().int().optional() } },

  // ── Navegador ──
  browser_open: { title: 'Abrir no navegador', ann: NET, description: 'Abre um arquivo HTML virtual (/Projetos/x/index.html) ou uma URL pública no navegador do desktop. Sites externos são realmente acessados; o resultado traz o status HTTP.', input: { url: z.string().min(1).max(4096), new_tab: z.boolean().default(false) } },
  browser_get_page: { title: 'Ler página', ann: RO, description: 'Lê a aba ativa (ou tab_id). Para páginas próprias em execução devolve o DOM atual; para sites externos, o texto e os links obtidos pelo servidor.', input: { tab_id: id('Id da aba').optional(), include_html: z.boolean().default(false) } },
  browser_get_console_errors: { title: 'Erros do console', ann: RO, description: 'Erros e avisos capturados em páginas próprias, apps e jogos. Informe tab_id ou window_id; sem eles, usa a aba ativa. rendered=false indica que a página ainda não foi executada por nenhuma tela.', input: { tab_id: id('Id da aba').optional(), window_id: id('Id da janela de jogo ou app').optional(), all_levels: z.boolean().default(false).describe('Inclui console.log e info') } },
  browser_navigate: { title: 'Voltar, avançar, recarregar', ann: NET, description: 'Controla a navegação de uma aba.', input: { action: z.enum(['back', 'forward', 'reload']), tab_id: id('Id da aba').optional() } },
  browser_close_tab: { title: 'Fechar aba', ann: RW, description: 'Fecha uma aba do navegador.', input: { tab_id: id('Id da aba') } },
  browser_history: { title: 'Histórico do navegador', ann: RO, description: 'Lista as páginas visitadas mais recentes.', input: { limit: z.number().int().min(1).max(500).default(100) } },
  browser_bookmark: { title: 'Favoritos', ann: RW, description: 'Lista, adiciona ou remove favoritos.', input: { action: z.enum(['list', 'add', 'remove']), url: z.string().max(4096).optional(), title: z.string().max(200).optional() } },

  // ── Email ──
  email_list_accounts: { title: 'Contas de email', ann: RO, description: 'Lista as contas virtuais (@planeto.local) e externas autorizadas.', input: {} },
  email_create_account: { title: 'Criar conta virtual', ann: RW, description: 'Cria uma identidade fictícia @planeto.local para simulações. Não cria contas em provedores reais.', input: { username: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,40}$/, 'Use letras minúsculas, números, ponto, hífen ou sublinhado'), name: z.string().min(1).max(80) } },
  email_send_internal: { title: 'Enviar email interno', ann: RW, description: 'Envia uma mensagem entre contas virtuais. Não sai do sistema.', input: { from: z.string().max(200), to: z.array(z.string().max(200)).min(1).max(50), subject: z.string().max(300).default(''), body: z.string().max(200_000).default(''), reply_to: z.number().int().optional().describe('Id da mensagem respondida') } },
  email_read_inbox: { title: 'Ler caixa', ann: RO, description: 'Lista as mensagens de uma pasta (inbox, sent ou trash) de uma conta.', input: { account: z.string().max(200), folder: z.enum(['inbox', 'sent', 'trash']).default('inbox'), unread_only: z.boolean().default(false), limit: z.number().int().min(1).max(200).default(50) } },
  email_read_message: { title: 'Ler mensagem', ann: RW, description: 'Lê uma mensagem completa e a marca como lida.', input: { id: z.number().int() } },
  email_delete: { title: 'Excluir mensagem', ann: DEL, description: 'Move a mensagem para a lixeira do email.', input: { id: z.number().int() } },
  email_send_external: { title: 'Enviar email externo', ann: { ...NET, destructiveHint: true }, description: 'Envia um email real por uma conta externa que a pessoa autorizou nas Configurações. Pede confirmação da pessoa.', input: { from: z.string().max(200), to: z.array(z.string().email()).min(1).max(20), subject: z.string().max(300), body: z.string().max(200_000) } },
  email_sync_external: { title: 'Sincronizar email externo', ann: NET, description: 'Busca as mensagens recentes de uma conta externa autorizada. Pede confirmação da pessoa.', input: { account: z.string().max(200) } },

  // ── Jogos e apps ──
  game_list: { title: 'Listar jogos', ann: RO, description: 'Jogos instalados, catálogo e jogos em execução.', input: {} },
  game_install: { title: 'Instalar jogo', ann: RW, description: 'Instala do catálogo (game_id), de uma pasta virtual com index.html (path) ou cria um jogo novo (game_id, name e files). Jogos rodam em iframe isolado, sem internet; salve progresso com localStorage ou planeto.save(obj)/planeto.load().', input: { game_id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,40}$/).optional(), path: path('Pasta virtual do jogo').optional(), name: z.string().max(80).optional(), description: z.string().max(300).optional(), files: files.optional(), width: z.number().int().min(240).max(1600).optional(), height: z.number().int().min(200).max(1200).optional() } },
  game_uninstall: { title: 'Desinstalar jogo', ann: DEL, description: 'Desinstala um jogo. Os arquivos vão para a lixeira e o progresso é mantido; delete_saves=true apaga o progresso e pede confirmação.', input: { game_id: id('Id do jogo'), delete_saves: z.boolean().default(false) } },
  game_launch: { title: 'Iniciar jogo', ann: RW, description: 'Abre um jogo instalado em janela própria. Verifique problemas com browser_get_console_errors usando o window_id.', input: { game_id: id('Id do jogo') } },
  game_stop: { title: 'Encerrar jogo', ann: RW, description: 'Fecha a janela do jogo.', input: { game_id: id('Id do jogo') } },
  app_install: { title: 'Instalar aplicativo', ann: RW, description: 'Instala um app da loja (app_id), de uma pasta virtual (path) ou cria um app web novo (app_id, name e files).', input: { app_id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,40}$/).optional(), path: path('Pasta virtual do app').optional(), name: z.string().max(80).optional(), description: z.string().max(300).optional(), files: files.optional(), width: z.number().int().min(240).max(1600).optional(), height: z.number().int().min(200).max(1200).optional() } },
  app_uninstall: { title: 'Desinstalar aplicativo', ann: DEL, description: 'Remove um aplicativo não essencial. Pode ser reinstalado pela loja.', input: { app_id: id('Id do aplicativo') } },

  // ── Modelos e motor de jogos ──
  engine_guide: { title: 'Guia do motor de jogos', ann: RO, description: 'Referência do motor 2D/3D (motor.js) e do formato dos modelos. Leia antes de criar um jogo ou modelo.', input: {} },
  engine_install: { title: 'Copiar motor de jogos', ann: RW, description: 'Copia ou atualiza motor.js em uma pasta virtual. Os projetos jogo2d e jogo3d já vêm com ele.', input: { path: path('Pasta do jogo') } },
  model_create: { title: 'Criar modelo 2D ou 3D', ann: RW, description: 'Confere e grava um modelo editável nos apps Modelador 2D/3D. 2D por formas ou pixels, com quadros de animação; 3D por peças sólidas ou malhas. O formato está em engine_guide. Substitui o arquivo se já existir.', input: { path: path('Arquivo do modelo, ex.: /Projetos/jogo/modelos/nave (a extensão é completada)'), model: z.record(z.string(), z.any()).describe('{ tipo: "2d", modo: "formas"|"pixels", ... } ou { tipo: "3d", pecas: [...] }') } },
  model_export: { title: 'Exportar modelo como código', ann: RW, description: 'Transforma um modelo em JavaScript. mode: arquivo (módulo .js), pasta (módulo, motor.js e página de exemplo), inserir (dentro de um .js ou .html existente; repetir atualiza o trecho) ou codigo (só devolve o texto).', input: { path: path('Arquivo do modelo').optional(), mode: z.enum(['arquivo', 'pasta', 'inserir', 'codigo']).default('arquivo'), to: path('Arquivo ou pasta de destino; por padrão, ao lado do modelo').optional(), name: z.string().min(1).max(60).optional().describe('Nome da constante no código'), model: z.record(z.string(), z.any()).optional().describe('Modelo direto, sem arquivo') } },

  // ── Projetos ──
  project_list: { title: 'Listar projetos', ann: RO, description: 'Lista projetos e suas tarefas.', input: {} },
  project_create: { title: 'Criar projeto', ann: RW, description: 'Cria um projeto em /Projetos/<nome> com um modelo inicial. jogo2d e jogo3d trazem o motor de jogos, modelos editáveis e um jogo completo que já roda; jogo é um canvas vazio, sem motor.', input: { name: z.string().min(1).max(60).regex(/^[^\/\\]+$/), description: z.string().max(500).default(''), template: z.enum(['web', 'jogo2d', 'jogo3d', 'jogo', 'script', 'vazio']).default('web') } },
  project_update: { title: 'Atualizar projeto', ann: RW, description: 'Altera descrição ou situação do projeto.', input: { project_id: z.number().int(), description: z.string().max(500).optional(), status: z.enum(['ativo', 'pausado', 'concluido']).optional() } },
  project_delete: { title: 'Excluir projeto', ann: DEL, description: 'Remove o projeto da lista e envia a pasta para a lixeira.', input: { project_id: z.number().int() } },
  project_run: { title: 'Executar projeto', ann: RW, description: 'Abre index.html no navegador ou executa main.js no terminal.', input: { project_id: z.number().int() } },
  project_task: { title: 'Tarefas do projeto', ann: RW, description: 'Adiciona, atualiza ou remove uma tarefa.', input: { action: z.enum(['add', 'update', 'remove']), project_id: z.number().int().optional(), task_id: z.number().int().optional(), title: z.string().max(300).optional(), status: z.enum(['a_fazer', 'fazendo', 'feito']).optional() } },

  // ── Terminal e sistema ──
  terminal_execute: { title: 'Executar no terminal', ann: DEL, description: 'Executa comandos no shell virtual (ls, cat, grep, find, cp, mv, rm, js, curl, open...). Suporta pipes, redirecionamento, && e ||. JavaScript roda em sandbox QuickJS. Não há acesso ao shell do host.', input: { command: z.string().min(1).max(100_000), session: z.string().max(60).default('principal') } },
  system_get_status: { title: 'Estado do sistema', ann: RO, description: 'Estado geral: janelas, disco, telas conectadas, limites, permissões e pedidos de confirmação pendentes.', input: {} },
  system_activity: { title: 'Registro de atividades', ann: RO, description: 'Últimas operações executadas pela pessoa e pelo Claude.', input: { limit: z.number().int().min(1).max(500).default(50), actor: z.enum(['user', 'agent']).optional() } },
  system_approval_status: { title: 'Situação da confirmação', ann: RO, description: 'Consulta um pedido de confirmação (approval_id) e, se aprovado, o resultado.', input: { approval_id: id('Id do pedido') } },
};

const any = z.any();
/** Operações internas da interface. userOnly nunca é aceito com o token do Claude. */
export const INTERNAL = {
  state_get: { quiet: true, input: {} },
  window_update: { quiet: true, input: { id: id(''), geom: z.object({ x: z.number(), y: z.number(), w: z.number().min(120), h: z.number().min(80) }).optional(), minimized: z.boolean().optional(), maximized: z.boolean().optional(), state: z.record(z.string(), any).optional(), title: z.string().max(200).optional() } },
  window_focus: { quiet: true, input: { id: id('') } },
  browser_activate_tab: { quiet: true, input: { tab_id: id('') } },
  browser_local_nav: { quiet: true, input: { tab_id: id(''), url: z.string().max(4096), title: z.string().max(300).default('') } },
  web_report: { quiet: true, input: { target: id(''), nonce: z.string().max(40), entries: z.array(z.object({ level: z.string().max(10), message: z.string().max(4000), source: z.string().max(500).optional(), line: z.number().optional() })).max(100).default([]) } },
  web_storage_set: { quiet: true, input: { target: id(''), key: z.string().max(500).optional(), value: z.string().max(1_000_000).nullable().optional() } },
  bridge_reply: { quiet: true, input: { id: id(''), data: any } },
  terminal_history: { quiet: true, input: { session: z.string().max(60).default('principal') } },
  system_processes: { quiet: true, input: {} },
  system_kill: { input: { id: id('') } },
  notifications_read: { quiet: true, input: { clear: z.boolean().default(false) } },
  settings_set: { userOnly: true, input: { clock24: z.boolean().optional(), username: z.string().min(1).max(40).optional(), page_network: z.boolean().optional(), reduce_notifications: z.boolean().optional() } },
  permissions_set: { userOnly: true, input: { capability: z.string().max(40), mode: z.enum(['allow', 'ask', 'deny']) } },
  approval_decide: { userOnly: true, input: { approval_id: id(''), approve: z.boolean() } },
  email_configure_external: { userOnly: true, input: { address: z.string().email(), name: z.string().max(80).default(''), user: z.string().min(1).max(200), password: z.string().min(1).max(500), smtp_host: z.string().min(1).max(200), smtp_port: z.number().int().min(1).max(65535), imap_host: z.string().max(200).default(''), imap_port: z.number().int().min(1).max(65535).default(993) } },
  email_remove_account: { userOnly: true, input: { address: z.string().max(200) } },
  email_mark_read: { quiet: true, input: { id: z.number().int(), read: z.boolean() } },
  system_reset: { userOnly: true, input: { confirm: z.literal('APAGAR TUDO') } },
  system_shutdown: { userOnly: true, input: {} },
};

for (const d of [...Object.values(TOOLS), ...Object.values(INTERNAL)]) d.schema = z.object(d.input).strict();
export const OPS = { ...TOOLS, ...INTERNAL };
