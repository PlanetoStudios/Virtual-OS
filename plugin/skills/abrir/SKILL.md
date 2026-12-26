---
name: abrir
description: Abre o desktop do Planeto Virtual OS para a pessoa ver e usar.
disable-model-invocation: true
---

Mostre o desktop do Planeto Virtual OS à pessoa.

1. Chame a ferramenta `desktop_open_ui`.
2. Se ela responder `opened: false` porque não há interface gráfica, rode `node "${CLAUDE_PLUGIN_ROOT}/dist/cli.mjs" open --print` e entregue o link. Ele é de uso único e vale 10 minutos. O link só funciona no mesmo computador do servidor; em uma sessão na nuvem, use `desktop_screenshot` para mostrar a tela.
3. Diga em uma frase o que está aberto (`system_get_status`).
