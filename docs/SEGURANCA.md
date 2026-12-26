# Segurança

## O que o sistema protege

| Risco | Proteção |
|---|---|
| Código virtual ler o computador | O disco virtual são linhas do SQLite; não existe função que receba um caminho do host. O terminal é um interpretador próprio, sem `child_process` |
| Script malicioso ou travado | QuickJS em WebAssembly, em worker sem variáveis de ambiente: 64 MB, 5 s, saída de 100 KB, quatro execuções por vez |
| Página ou jogo atacar a interface | Outra origem, `sandbox` sem `allow-same-origin`, CSP restritiva. A URL é assinada e só alcança a pasta do projeto |
| Site qualquer chamar a API local | Token obrigatório em cabeçalho, checagem de `Host` (DNS rebinding) e de `Origin`, escuta só em `127.0.0.1` |
| Navegador virtual alcançar a rede interna | IPs privados, locais e de metadados são recusados na resolução DNS e em cada redirecionamento |
| Perda de dados | Exclusão comum vai para a lixeira. A definitiva pede confirmação da pessoa |
| Vazamento de credenciais | Senha de email cifrada com AES-256-GCM, nunca devolvida por operação alguma e removida das mensagens de erro; arquivos de dados com modo 0600 |
| Falta de rastro | Registro de operações com autor e situação, em Gerenciador de tarefas > Atividades |

## Permissões do Claude

Em Configurações > Permissões, cada capacidade pode ser permitida, perguntada ou bloqueada. Vêm em **perguntar**: exclusão definitiva e contas de email reais. O Claude não consegue mudar permissões, responder a confirmações, conectar contas nem restaurar o sistema por suas ferramentas. A tela headless usa o mesmo papel restrito, então clicar nela também não aprova nada.

## O que fica fora do alcance

- **Processos do seu usuário no computador real.** O Claude Code tem as próprias ferramentas, como o Bash, fora do Planeto. Um programa com a sua conta pode ler `~/.planeto-virtual-os`, inclusive a chave que cifra as senhas. As permissões do Planeto valem para as ferramentas do Planeto; use as do Claude Code para o restante.
- **Saída por navegação.** Uma página própria não faz requisições à internet, mas pode redirecionar o próprio quadro para um site externo e levar dados na URL. Ela só conhece os arquivos da própria pasta e o próprio progresso salvo.
- **Rede com proxy.** Se `HTTPS_PROXY` estiver definido, quem resolve o DNS é o proxy. Endereços literais e nomes locais ainda são recusados, mas um domínio público que aponte para a rede interna depende das regras do proxy.
- **Chrome como root.** A tela headless precisa de `--no-sandbox` quando o servidor roda como root. Em um computador pessoal, use um usuário comum.
- **Rede local.** Com `PLANETO_HOST=0.0.0.0` o tráfego não é criptografado.
