# Planeto Virtual OS

Um PC virtual persistente que o Claude Code controla. Ele tem desktop, arquivos, navegador, terminal, email de testes, projetos, loja, jogos, modeladores 2D e 3D e um motor de jogos. Você usa pelo navegador; o Claude usa por ferramentas MCP; os dois veem a mesma tela.

![Desktop com o editor e o navegador abertos](docs/imagens/desktop.png)

Nada dentro do Planeto enxerga os arquivos ou o shell do seu computador. O disco virtual vive em um banco SQLite próprio.

## Instalação

Requisitos: **Node.js 22.13 ou mais novo**. Para capturas de tela pelo Claude, também um Chrome, Chromium ou Edge instalado (opcional).

No Claude Code:

```
/plugin marketplace add PlanetoStudios/Virtual-OS
/plugin install planeto-virtual-os@planeto
```

O plugin já vem empacotado: não é preciso rodar `npm install`. Reinicie a sessão se o Claude Code pedir e confira com `/mcp` se o servidor `planeto` está conectado.

<details><summary>A partir de um clone local</summary>

Dentro desta pasta, o `.mcp.json` já conecta o servidor. Para instalar o plugin a partir do clone: `/plugin marketplace add ./`.
</details>

## Versão web, sem instalar nada

`npm run build:web` gera em `site/` uma página estática com o Planeto inteiro: o mesmo núcleo de `src/`, com SQLite em JavaScript e o disco no IndexedDB do navegador. Ela pode ser hospedada em qualquer lugar que sirva arquivos.

Os dados ficam só naquele navegador; em Configurações > Sistema há cópia de segurança e restauração. Nessa versão não há controle pelo Claude Code, email real nem sites externos, porque dependem do servidor. As trocas entre as duas versões ficam em `web-edition/`.

## Abrir o desktop

O servidor liga sozinho quando o Claude usa a primeira ferramenta. Para ver a tela:

- no Claude Code, digite `/planeto-virtual-os:abrir` ou peça "abra o desktop do Planeto";
- ou, em um clone, rode no terminal:

```bash
node plugin/dist/cli.mjs open     # abre no navegador, ligando o servidor se preciso
node plugin/dist/cli.mjs start    # servidor preso a este terminal
node plugin/dist/cli.mjs status
node plugin/dist/cli.mjs stop     # desliga e mantém os dados
```

O link de acesso vale uma vez, por 10 minutos. Depois disso aquele navegador fica autorizado. Ligado pelo plugin, o servidor desliga após 30 minutos sem uso e volta quando for necessário.

**Claude Code na nuvem:** o desktop roda no contêiner remoto, que o seu navegador não alcança. Peça capturas ao Claude. Os dados duram o que durar o contêiner.

## Exemplos de pedidos

- "Crie no Planeto um site de receitas, abra no navegador e corrija os erros do console."
- "Faça um jogo de nave 2D com o motor, desenhe a nave no modelador, instale e jogue para testar."
- "Modele um carrinho em 3D e exporte como código para a pasta do meu jogo."
- "Crie os emails da Ana e do Bruno e simule uma negociação de cinco mensagens."
- "Escreva um script que some os valores de /Documentos/gastos.csv e rode no terminal."

## O que há dentro

| Parte | Recursos |
|---|---|
| Desktop | Janelas arrastáveis e redimensionáveis, barra de tarefas, menu iniciar, notificações, temas claro e escuro, quatro papéis de parede ou imagem própria, PC, tablet e celular |
| Arquivos | Criar, editar, renomear, mover, copiar, pesquisar (nome e conteúdo), enviar e baixar, lixeira com restauração |
| Navegador | Abas, histórico, favoritos, console de páginas próprias, sites públicos, modo leitura |
| Terminal | Shell virtual com pipes e redirecionamento, JavaScript em sandbox |
| Email | Contas `@planeto.local`, entrada, enviadas, lixeira, respostas; provedores reais por SMTP e IMAP |
| Modelador 2D | Formas ou pixel art, camadas, quadros de animação com prévia |
| Modelador 3D | Peças prontas, mover, girar, escalar, editar pontos e faces, puxar face, pintar |
| Motor de jogos | `motor.js`: 2D e 3D (WebGL2 com sombras), física, fases por texto, câmera, partículas, som, teclado, toque e controle, progresso |
| Jogos | Órbita e Pares Celestes, instalação por pasta ou pelo Claude, progresso salvo |
| Apps | Editor de código, Bloco de notas, Calculadora, Gerenciador de tarefas, Projetos, Loja, Configurações; Pintura e Cronômetro na loja |

## Modelos viram código

Nos dois modeladores, **Exportar código** oferece:

- **Arquivo**: um `.js` com o modelo, para importar no jogo.
- **Pasta pronta**: o modelo, o motor e uma página de exemplo que já roda.
- **Dentro de um arquivo**: põe o código em um `.js` ou `.html` seu; exportar de novo atualiza o mesmo trecho.
- **Copiar código**: só o texto. Também dá para baixar o `.js` para o computador.

O código 2D usa comandos comuns de canvas e funciona sem o motor. O 3D traz vértices, triângulos e cores. Em Projetos, os modelos "Jogo 2D com motor" e "Jogo 3D com motor" criam jogos completos para você modificar.

São 60 ferramentas MCP. A lista completa, com parâmetros, está em [`src/tools.mjs`](src/tools.mjs).

## Limitações

- **Só JavaScript executa no sandbox.** Python, npm, git e binários não existem no terminal virtual. Rodá-los com segurança exigiria um contêiner ou uma máquina virtual, que nem todo computador tem. O motor é o QuickJS, sem as APIs do Node além de um `fs` virtual e `require` relativo.
- **Sites que proíbem incorporação** (Google, bancos, redes sociais) aparecem em modo leitura: texto e links reais, sem executar a página. Login nesses sites não funciona.
- **Navegar por links dentro de um site externo** não atualiza a barra de endereço, e o console dele não é visível. O navegador hospedeiro impede isso.
- **Páginas próprias não acessam a internet** por padrão, inclusive CDNs. Libere em Configurações > Permissões.
- **Email real** exige senha de aplicativo. Outlook.com e outros que só aceitam OAuth não funcionam.
- Limites: 10 MB por arquivo, 500 MB no disco, 5 s e 64 MB por execução, 2 MB salvos por jogo.

## Dados e configuração

Tudo fica em `~/.planeto-virtual-os`. Para fazer backup, desligue com `stop` e copie a pasta. Para recomeçar, use Configurações > Sistema > Restaurar.

| Variável | Padrão | Uso |
|---|---|---|
| `PLANETO_DATA_DIR` | `~/.planeto-virtual-os` | Pasta de dados |
| `PLANETO_PORT` | `4860` | Porta da interface; o conteúdo isolado usa a seguinte |
| `PLANETO_CHROME` | detectado | Navegador da tela headless |
| `PLANETO_HOST`, `PLANETO_ALLOWED_HOSTS` | `127.0.0.1`, vazio | Acesso pela rede local, por exemplo do celular: `0.0.0.0` e o IP do computador. O tráfego é HTTP sem criptografia; use só em rede confiável |

## Desenvolvimento

```bash
npm install
npm start            # roda direto de src/
npm run build        # gera plugin/dist e o editor em plugin/web/vendor
npm test             # núcleo, segurança, persistência, MCP e SMTP
npm run test:e2e     # interface em Chromium; requer Playwright
```

`plugin/dist` é versionado porque o Claude Code copia o plugin sem instalar dependências. Rode o build antes de cada commit que altere `src/`.

Leia também: [arquitetura](docs/ARQUITETURA.md) e [segurança](docs/SEGURANCA.md).
