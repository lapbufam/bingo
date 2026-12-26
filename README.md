# Bingo 75 Bolas 3D

Aplicação estática de bingo tradicional (B-I-N-G-O, 75 bolas) com globo 3D em Three.js, áudio sintetizado pela Web Audio API, painel de bolas sorteadas, gerador de cartelas 5x5 para impressão em A4 em preto e branco (4 cartelas por folha) e uma janela dedicada para projetor.

## Como rodar

O projeto usa ES Modules com import map, então precisa ser servido por HTTP. Abrir `index.html` direto via `file://` não carrega o módulo do Three.js.

```bash
python3 -m http.server 8000
```

Depois abra `http://localhost:8000`.

Todos os recursos usados em runtime ficam no repositório (`vendor/` e `assets/`), então a aplicação funciona sem internet depois de baixada.

## Janela do projetor

Na janela principal, clique em **Abrir Projetor** ou pressione `P`. Uma janela widescreen é aberta com:

- palco 3D em tamanho grande;
- última bola, contador `x / 75` e painel geral 1–75;
- título discreto no canto superior esquerdo;
- overlay de revelação da bola, sem botão de confirmação.
- Ao confirmar um **BINGO!** na tela principal, o projetor mostra uma comemoração em tela cheia com a cartela vencedora e o modo de vitória (some após 10s ou no próximo sorteio).

A janela do projetor não tem controles de sorteio, som nem confete. Ela é somente leitura e acompanha a janela principal em tempo real por `BroadcastChannel`, com fallback para `localStorage`. Arraste a janela para o segundo monitor e use `F` ou o botão flutuante para tela cheia. O cursor e o botão flutuante somem depois de alguns segundos sem movimento do mouse.

Se a janela principal recarregar, o projetor mantém a última cena e reconecta sozinho. Se a principal fechar, aparece um aviso discreto de "Aguardando janela principal" e a última cena continua visível. Abrir `projetor.html` direto também funciona, mostrando o mesmo aviso até a principal conectar.

O navegador precisa permitir pop-ups para o endereço da aplicação. Se abrir outra vez com a janela já aberta, a janela existente é focada em vez de criar uma segunda.

## Arquivos

- `index.html`: janela principal com o jogo (física, áudio, HUD, cartelas, persistência e sincronização).
- `projetor.html` e `assets/projetor.js`: janela dedicada do projetor com cena 3D própria guiada por eventos e o mesmo motor físico da janela principal (gravidade, colisão bola-bola, pás, parede do globo, calha e bandeja).
- `assets/sync.js`: canal `BroadcastChannel` com fallback para `localStorage`.
- `vendor/three.module.js` e `vendor/addons/controls/OrbitControls.js`: Three.js r160 local.
- `assets/tailwind.css`: CSS do Tailwind gerado a partir das classes usadas nas duas janelas.
- `assets/fonts/`: fonte Inter self-hosted em WOFF2.
- `tailwind.config.js` e `package.json`: build do CSS.

## Alterando estilos

O Tailwind é compilado localmente, sem CDN. Depois de adicionar ou mudar classes no `index.html`, `projetor.html` ou `assets/projetor.js`, rode:

```bash
npm install
npm run build:css
```

Classes montadas por interpolação de string (por exemplo `` `bg-${cor}-600` ``) não são detectadas pelo Tailwind. Escreva as classes completas em strings literais.

## Atalhos

Na janela principal:

- `Espaço`: sortear a próxima bola (ou fechar o overlay de revelação).
- `G`: girar o globo sem sortear.
- `C`: resetar a câmera.
- `M`: ligar ou desligar o áudio.
- `F`: alternar tela cheia.
- `P`: abrir ou focar a janela do projetor.
- `Esc`: fechar o modal ou drawer aberto.

Na janela do projetor:

- `F`: alternar tela cheia.

## Persistência

O progresso da partida fica no `localStorage` na chave `bingo75_cards_v1`: cartelas geradas, anotações manuais, bolas já sorteadas, modo de vitória (`linha` ou `cheia`), ajustes do globo (velocidade, sentido e peso das bolas), a apresentação da bola sorteada, o som (ligado/desligado e modo) e o tema (escuro/claro). Ao recarregar a página, as bolas sorteadas voltam para a bandeja (exibindo sempre as últimas 4 em fila deslizante) e o painel é restaurado.

As marcações verdes são automáticas e contam para o BINGO. As marcações amarelas são apenas anotações manuais e não validam vitória.

## Configurações

Todas as configurações ficam no modal aberto pela engrenagem no topo da tela principal (ou tecla `O`). As mudanças valem na hora, são salvas no navegador e enviadas em tempo real para a janela do projetor quando aplicável. O modal reúne:

- **Globo**: velocidade, sentido e peso das bolas.
- **Critério de vitória**: linha/quina ou cartela cheia.
- **Som**: o botão no topo (tecla `M`) continua como mute rápido, espelhado neste modal. O modo `Só o giro` (padrão) toca apenas o som do globo girando, só enquanto ele gira; as bolas em movimento (colisões, calha e bandeja) ficam mudas. `Completo` mantém todos os sons de bola.
- **Tema**: `Escuro` (padrão) ou `Claro`, aplicado na tela principal e na do projetor, incluindo o fundo e a névoa da cena 3D.

Controles do globo:

- **Velocidade**: multiplicador de `0.5×` a `2.0×` (padrão `1.0×`).
- **Sentido**: horário ou anti-horário.
- **Peso das bolas**: `Leves`, `Normal` ou `Pesadas`, alterando gravidade, quique, atrito e impulsos de mistura.
- **Apresentação da bola**: `Direta` (padrão) mostra letra e número juntos. `Letra → Número` mostra só a letra grande no overlay de revelação; o operador clica em "Revelar número" (ou Espaço/Enter) para mostrar o número, e só então o botão vira "Continuar" e o fechamento automático de 6s começa a contar. Esc fecha o overlay direto em qualquer fase. A troca de modo vale da próxima bola em diante. Chime e confete tocam quando o número aparece. Durante a fase só-letra o fundo do overlay fica opaco, para o número atrás (badge, grade) não vazar pelo desfoque; só a tela principal mostra um chip discreto ("Operador: B7") com a bola completa, para o operador anunciar como quiser sem entregar o número à plateia. As bolas são de madeira natural com impressão escura queimada, no 3D, no overlay, no badge e na grade (células sorteadas em madeira; a gaiola continua cromada); os sons de colisão, calha e giro foram retunados para timbre de madeira.

As mudanças são salvas no navegador e enviadas em tempo real para a janela do projetor. A física limita a velocidade tangencial transmitida pela parede/pás e aplica queda suave acima do eixo para evitar que as bolas fiquem coladas na borda por força centrífuga.

## Salas de Bingo (Opcional / Online)

Além do modo offline padrão (`localStorage` + `BroadcastChannel`), a aplicação suporta **Salas de Bingo** opcionais via Supabase (schema `bingo` + RPCs `SECURITY DEFINER`):

- **Host (`index.html`)**: clique em **Salas** para criar uma sala com código/PIN de 6 caracteres, acompanhar novas cartelas por polling leve (4s) e clicar em **Iniciar sorteio** para travar o lobby.
- **Jogadores (`cartela.html?sala=CODE`)**: entram pelo link ou digitando o código da sala, escolhem um nome/seed (normalizado em maiúsculas) ou geram uma cartela aleatória. A cartela fica vinculada à sala com seed efetivo `${CODIGO}:${SEED}`.
- **Proximidade e privacidade**: durante o sorteio o controlador vê apenas contadores agregados (**Faltam 2**, **Falta 1**, **Bateu**), calculados localmente sem tráfego por bola. A lista individual fica atrás de um botão escondido com confirmação dupla.
- **Encerramento**: clicar em **Encerrar partida** grava as bolas sorteadas na nuvem em uma única escrita.
- **Modo offline intacto**: deixar `assets/supabase-config.js` vazio mantém a aplicação 100% offline sem erros de rede.

Arquivos de referência: `PLANO-SALAS.md`, `ROADMAP-SALAS.md` e `GUIA-SUPABASE.md`.
