# Arquitetura

```
Claude Code ──stdio──> mcp.mjs ──HTTP, token "agent"──┐
                                                      ├─> server.mjs ─> os.mjs (call) ─> módulos ─> SQLite
Seu navegador ──HTTP + eventos, token "user"──────────┤                      │
Chrome headless ──token "agent"───────────────────────┘                      └─> QuickJS em worker
        └─ iframes ──> servidor de conteúdo (outra porta, origem opaca)
```

Um único processo é dono do banco. O MCP e a interface são clientes da mesma API, então toda ação do Claude aparece na tela e toda ação da pessoa é visível ao Claude.

## O caminho de uma operação

`PlanetoOS.call(op, args, ctx)` em `src/os.mjs` é a única porta de entrada:

1. valida os argumentos com o esquema de `src/tools.mjs`, o mesmo que o MCP publica;
2. para o papel `agent`, consulta `src/permissions.mjs`: permitir, perguntar ou bloquear;
3. executa o handler;
4. grava em `activity`, sem conteúdo de arquivos, corpo de email ou senhas;
5. os módulos emitem eventos, e as telas conectadas se atualizam.

## Módulos em `src/`

| Arquivo | Responsabilidade |
|---|---|
| `server.mjs`, `content-server.mjs` | API e interface; páginas isoladas em outra porta |
| `os.mjs`, `tools.mjs`, `permissions.mjs` | Composição, definição das operações, permissões e confirmações |
| `db.mjs`, `auth.mjs` | SQLite com trava exclusiva; tokens, assinaturas, cifragem |
| `vfs.mjs` | Disco virtual: árvore de nós no banco, lixeira, cotas |
| `desktop.mjs`, `web.mjs` | Janelas, notificações, aparência; páginas em execução, console e armazenamento |
| `browser.mjs`, `netguard.mjs` | Abas e histórico; acesso à internet com filtro de endereços |
| `packages.mjs`, `projects.mjs`, `email.mjs` | Jogos e apps web; projetos e tarefas; contas virtuais e provedores |
| `models.mjs`, `game-templates.mjs`, `engine-guide.mjs` | Modelos e exportação; projetos com motor; referência do motor para o Claude |
| `shell.mjs`, `sandbox.mjs`, `sandbox-worker.mjs` | Shell virtual; execução de JavaScript |
| `screen.mjs` | Chrome headless para capturas e para executar páginas sem ninguém olhando |
| `mcp.mjs`, `client.mjs`, `cli.mjs` | Servidor MCP, cliente da API, linha de comando |

A interface em `plugin/web` é JavaScript modular sem etapa de build. `wm.js` projeta o estado das janelas que o servidor mantém; cada app é um módulo em `js/apps/` que recebe um contexto e devolve `{ update, dispose }`.

## Motor e modeladores

- `js/motor.js` é o motor. Um arquivo só, sem dependências e sem tocar no DOM ao ser importado: o Node o usa nos testes e ele é **copiado** para a pasta de cada jogo, que assim continua funcionando sozinho. Quem tem uma cópia antiga atualiza com `engine_install`.
- `js/modelos.js` define o formato (`*.modelo2d.json`, `*.modelo3d.json`), valida e gera o código. Servidor e interface usam o mesmo módulo. O código 2D sai gravando os comandos que o próprio modelador usa para desenhar, então a exportação é igual ao que se vê.
- Textos do usuário entram no código só por `lit()` e `identificador()`; cores passam por expressão regular.
- `js/modelador.js` cuida de abrir, salvar, desfazer e exportar; `apps/modeler2d.js` e `apps/modeler3d.js` cuidam de cada editor.

## Criar um jogo ou app para o catálogo

Crie `plugin/catalog/games/<id>/` (ou `apps/`) com `index.html` e `manifest.json` (`name`, `version`, `description`, `icon`, `color`, `width`, `height`). Dentro da página, `planeto.save(obj)`, `planeto.load()` e `localStorage` persistem no disco virtual.

## Acrescentar uma ferramenta MCP

1. Defina em `TOOLS` (`src/tools.mjs`).
2. Declare a permissão em `NEED` (`src/permissions.mjs`). Sem isso a chamada é negada, e um teste falha.
3. Escreva o handler em `HANDLERS` (`src/os.mjs`).

## Escolhas

- **`node:sqlite`** em vez de um módulo nativo: nada a compilar na instalação. O Node 22 ainda o marca como experimental.
- **QuickJS em WebAssembly** em vez de `node:vm`, que não é uma barreira de segurança.
- **Eventos por `fetch` em fluxo** em vez de WebSocket ou EventSource: o token vai em cabeçalho, sem cookie e sem URL.
