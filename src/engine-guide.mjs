/** Referência do motor, devolvida por engine_guide. */
export const GUIDE = `# Motor do Planeto (motor.js)

Módulo ES sem dependências. Comece com project_create template "jogo2d" ou "jogo3d" (já funcionam e servem de exemplo) ou copie o motor para uma pasta com engine_install.

    <script type="module" src="jogo.js"></script>
    import { Jogo, sortear, escolher, limitar, distancia, forma3d } from './motor.js';

## Jogo
new Jogo({ largura: 480, altura: 270, modo: '2d'|'3d', fundo: '#0d1b1e', pixelado: false, neblina: [40,130], sombras: true, acoes: { correr: ['ShiftLeft'] } })
A área lógica é fixa e o motor a encaixa em qualquer tela. O passo é fixo: 60 por segundo.
- jogo.cena(nome, { criar(cena, dados), atualizar(cena, dt), cenario(cena, c), desenhar(cena, c), interface(cena, c), pausado(cena), sair(cena) })
  cenario: 2D, atrás de tudo, sem câmera. desenhar: 2D, no mundo, antes dos objetos. interface: por cima, em coordenadas da tela, em 2D e 3D.
- jogo.iniciar(nome, dados); jogo.ir(nome, dados); cena.pausada = true|false
- Entrada: jogo.segurando(acao), jogo.apertou(acao), jogo.eixo('esquerda','direita') devolve -1, 0 ou 1.
  Ações prontas: esquerda, direita, cima, baixo (setas e WASD), pular (espaço, Z, K), acao (X, J, Enter), pausa (P, Esc). Aceita também códigos como 'KeyE'. Gamepad já funciona.
- jogo.ponteiro: { x, y, pressionado, apertou, soltou } para mouse e toque.
- jogo.controles({ setas: ['esquerda','direita'], botoes: { pular: '▲' } }): botões na tela, só em aparelhos de toque. Chame uma vez.
- jogo.texto(t, x, y, { tamanho, cor, alinhar, contorno }); jogo.barra(x, y, l, a, valorDe0a1, { cor })
- jogo.som.tocar('pulo'|'moeda'|'tiro'|'explosao'|'dano'|'clique'|'vitoria'|'derrota'|'passo', { tom, volume }); jogo.som.musica('C4 E4 G4 - C5', { bpm }) ; jogo.som.volume
- jogo.salvar({ recorde }); jogo.carregar({ recorde: 0 })

## Objetos
cena.adicionar({ x, y, z, visual, cor, largura, altura, profundidade, vx, vy, vz, giro, escala, espelhar, alfa, visivel, camada, tag, atualizar(o, dt), desenhar(o, c), ... })
- A posição é o centro do objeto e do visual. Use chao no lugar de y para apoiar o objeto em uma altura: { x, chao: 0, z, visual: arvore }. Sem largura/altura, vale o tamanho do visual. Sem visual, "cor" desenha uma caixa.
- visual: modelo exportado (2D ou 3D) ou, em 2D, uma imagem/canvas. Em 3D também forma3d('cubo'|'esfera'|'cilindro'|'cone'|'toro'|'piramide'|'rampa'|'plano', cor, [l,a,p], { brilho }).
- Animação 2D: roda sozinha no fps do modelo; "quadro" fixa um quadro.
- Física: corpo: true sofre cena.gravidade e para em quem tem solido: true (ou plataforma: true, sólida só por cima). Depois do passo: o.noChao, o.naParede (-1, 0, 1), o.apoio. quica: 0.5 faz ricochetear. aoTocar(solido, eixo, lado).
- Sem corpo, vx/vy/vz só deslocam. giro: graus em 2D; [x, y, z] em graus em 3D. tinta: cor que multiplica (3D).
- o.remover(). Um mesmo visual pode ser usado por muitos objetos; reutilize a constante em vez de recriar.
- Não mude largura/altura para efeitos visuais: use escala, que não altera a colisão.

## Cena
cena.gravidade (2D: ~900; 3D: ~25) · cena.todos(tag) · cena.primeiro(tag) · cena.aoEncostar('heroi', 'moeda', (a, b) => ...) · cena.encosta(a, b)
cena.depois(s, f) · cena.cada(s, f) (devolvem a função que cancela) · cena.animar(o, { y: 40 }, 0.5, 'linear|entrada|saida|suave|elastica|quique') devolve promessa
cena.particulas(x, y, { cor, quantas, forca, dura, tamanho, gravidade, z }) · cena.sob(tag): objeto sob o ponteiro
cena.mapa(['....', '#o##'], tam, { '#': { solido: true, cor | visual }, '=': { plataforma: true, cor }, o: (x, y) => cena.adicionar(...) }): fase 2D por letras; devolve { largura, altura }.

## Câmera
2D: cena.camera.seguir(o, { suavidade: 0.12, limites: [0, 0, mapa.largura, mapa.altura], adiante: [40, 0] }); .zoom; .tremer(forca, segundos)
3D: cena.camera.seguir(o, { distancia: [0, 5, 9], altura: 1 }), ou fixe x, y, z, alvo: [x,y,z], campo. Em 3D y é para cima e -z é "para a frente" com a câmera padrão. jogo.luz = { direcao, cor, forca, ceu, solo, ambiente }. jogo.naTela(x, y, z) para rótulos.

## Modelos
model_create grava um modelo; model_export o transforma em código. A pessoa edita os mesmos arquivos nos apps Modelador 2D e Modelador 3D.
2D formas: { tipo:'2d', modo:'formas', nome, largura:64, altura:64, fps:8, quadros:[{ formas:[
  { f:'ret', x, y, l, a, raio, cor }, { f:'elipse', x, y, l, a, cor }, { f:'poligono', x, y, pontos:[[x,y],...], cor }, { f:'linha'|'traco', x, y, pontos, borda, espessura } ] }] }
  Todas aceitam giro, opacidade, borda e espessura. x, y é o centro; pontos são relativos a ele. A ordem da lista é de trás para a frente.
2D pixels (até 128×128): { tipo:'2d', modo:'pixels', nome, largura:16, altura:16, paleta:['#1a1c2c', ...], quadros:[{ linhas:['..0110..', ...] }] }
  Cada caractere é o índice da cor (0-9, depois a-z); ponto é transparente. Use com new Jogo({ pixelado: true }).
3D: { tipo:'3d', nome, pecas:[{ nome, forma:'cubo'|'esfera'|'cilindro'|'cone'|'toro'|'piramide'|'rampa'|'plano'|'malha', pos:[x,y,z], giro:[x,y,z], escala:[x,y,z], cor, brilho:0..1, lados:3..64, suave, cores:{ '0':'#ff0000' } }] }
  Sólidos têm tamanho 1 antes da escala. "malha" leva vertices:[[x,y,z],...] e faces:[[0,1,2,3],...] em ordem anti-horária vista de fora. cores pinta faces pelo índice.
  Deixe a frente do modelo para -z.
model_export mode: "arquivo" (nome.js com export), "pasta" (nome.js + motor.js + página de exemplo), "inserir" (dentro de um .js ou .html que já existe; repetir atualiza o trecho), "codigo" (só devolve o texto).

## Ao terminar
Abra com browser_open, corrija tudo o que vier em console, jogue de verdade com desktop_key/desktop_click, veja uma captura e instale com game_install path.
`;
