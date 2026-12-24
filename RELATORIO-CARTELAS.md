# Relatório das cartelas geradas

Arquivos entregues: `Bingo-Cartelas-4.pdf` (1 página A4, 4 cartelas em 2x2, cartelas #001 a #004) e este relatório. A auditoria abaixo descreve a primeira geração, feita com o padrão atual do app. Depois dela, o PDF foi regenerado com o padrão global proposto ao final, em preto e branco, e as medidas da versão final estão na seção "PDF final entregue".

As quatro cartelas foram geradas do zero com a mesma regra do app: grade 5x5, B de 1 a 15, I de 16 a 30, N de 31 a 45, G de 46 a 60, O de 61 a 75, sem repetir número dentro da coluna, com o centro como LIVRE. Foram validadas por script antes da impressão: 24 números por cartela, um único LIVRE no centro, nenhum número fora da faixa da coluna. As grades estão no anexo ao final.

A primeira geração foi produzida com o CSS de impressão atual do app (`@media print` em `index.html`, linhas 330 a 385) e a marcação de tela que o modal gera, para que a auditoria medisse o que o app imprime hoje. A régua e os defeitos abaixo são dessa geração. A régua usada para julgar contraste é a WCAG 2.2 nível AA: texto comum pede 4,5:1, texto grande (18pt, ou 14pt em negrito) pede 3:1 e bordas de elementos gráficos pedem 3:1. Para leitura confortável de pessoas mais velhas, considerei ainda que número impresso abaixo de 12pt exige esforço a 40 cm de distância, e que 14pt ou mais é a faixa confortável.

## Resumo

| Item | Resultado |
| --- | --- |
| Números no papel | Contraste 17,85:1, negrito. Passa com folga. |
| Título "Cartela #001" no papel | Contraste 1,67:1. Reprovado. Sai em azul-claro sobre branco. |
| Nota ao lado do título no papel | Contraste 2,56:1, fonte de 7,5pt. Reprovado. |
| Cabeçalhos B-I-N-G-O no papel | Contraste entre 4,83:1 e 9,31:1. Passa. |
| Tamanho do número impresso | 10,5pt, célula de cerca de 16 mm. Pequeno para idosos. |
| Aproveitamento da página A4 | As 4 cartelas ocupam 240 mm de 297 mm. Sobram cerca de 51 mm em branco no rodapé. |
| Tela (modal de cartelas) | Contrastes acima de 7,9:1 nos estados marcados e de 11,8:1 nos números. Passa. |

## Legibilidade no papel

O ponto forte é o número em si. Ele sai em `#0f172a` sobre branco, contraste de 17,85:1, em Inter negrito, centralizado na célula. Dígitos como 1 e 7 continuam distinguíveis nessa fonte. Quem enxerga bem lê sem dificuldade.

O problema está no tamanho. O número sai com 10,5pt (a classe `text-sm` do Tailwind, 14px). A altura do glifo mede cerca de 2,6 mm. Para um jogador jovem isso basta. Para uma pessoa de 70 anos lendo a 50 cm, com presbiopia e sensibilidade ao contraste reduzida, 10,5pt está no limite. Cartelas comerciais pensadas para idosos costumam trabalhar com números de 14pt a 20pt.

A célula mede cerca de 16 mm de lado (passo de 16,7 mm entre centros, medido no PDF). Uma caneta marcando um X cabe. Um marcador redondo de feltro, o tipo mais comum em bingo com idosos porque não exige força nem precisão, tende a vazar para as células vizinhas.

O título e a nota falham de forma objetiva. No papel, "Cartela #001" sai em `sky-300` (`#7dd3fc`) sobre branco, contraste de 1,67:1, e a nota "Amarelo = anotação (não conta p/ BINGO)" sai em `slate-400` a 7,5pt, contraste de 2,56:1. A causa está no cascade: a regra de impressão coloca `color: #0f172a !important` na cartela, mas isso não sobrescreve a cor declarada no próprio `span` pelas classes `text-sky-300` e `text-slate-400` em `index.html` (linhas 3227 e 3230). O resultado é que a identificação da cartela, que é justamente o que o conferente precisa ler em voz alta na hora do prêmio, é o texto menos legível da página.

A borda das células também é fraca. Ela sai em `#94a3b8` sobre branco, contraste de 2,56:1, abaixo dos 3:1 pedidos para gráficos. Sob luz forte, papel brilhante ou impressão econômica, a grade some e os números ficam soltos na página.

Há desperdício de página. Cada cartela mede 91,5 mm x 106,9 mm e o conjunto 2x2 ocupa 240 mm dos 297 mm do A4. A folha impressa em casa costuma terminar com uma faixa branca de 5 cm no rodapé, que poderia virar tamanho de número.

## Cores

Os cabeçalhos B, I, N, G e O são a parte colorida que sobra no papel, porque a regra de impressão não mexe neles. Todos passam no contraste com a cor do texto que o app já usa: B branco sobre `#2563eb` dá 5,17:1, I branco sobre `#dc2626` dá 4,83:1, N escuro sobre `#f97316` dá 6,37:1, G branco sobre `#15803d` dá 5,02:1 e O escuro sobre `#eab308` dá 9,31:1.

A cor não é o único canal de informação ali, o que é correto. Cada coluna tem a letra escrita, então quem não distingue vermelho de verde (daltonismo comum nos tipos verde-vermelho mais frequentes) continua identificando a coluna. Vermelho e verde aparecem lado a lado em I e G, mas a letra e a faixa numérica diferente fazem esse trabalho sem depender da cor.

O custo é tinta e comportamento em impressora monocromática. Em preto e branco, os cinco cabeçalhos viram tons médios de cinza: a letra branca sobre o cinza do azul e do vermelho perde contraste, e a letra escura sobre o cinza claro do amarelo continua legível. Uma festa de família costuma imprimir em casa, muitas vezes em modo econômico ou monocromático, e é nesse cenário que a cor decorativa vira ruído.

A nota ao lado do título também não faz sentido no papel. "Amarelo = anotação" descreve a marcação manual da tela. Na cartela impressa não há amarelo de anotação: o LIVRE sai em cinza claro (`#f1f5f9`) e quem joga com papel marca com caneta ou marcador, em qualquer cor. Para um iniciante, a frase sugere que existe um jeito certo de marcar que ele não está usando.

## Acessibilidade para todas as idades

Para jogadores novos, falta a informação mais básica na cartela: qual faixa de números cada coluna aceita. Nada na folha diz que B vai de 1 a 15 ou que O vai de 61 a 75. Quem está aprendendo precisa decorar isso ou perguntar, e o erro típico é procurar o número na coluna errada. O LIVRE também não é explicado: no papel ele é só uma célula cinza com a palavra LIVRE, sem dizer que aquela casa já conta como marcada desde o início.

Para jogadores mais velhos, os problemas são tamanho de fonte, contraste do título e da nota e o marcador que vaza da célula, já descritos. Some a isso a ausência de `@page` no CSS do app: o tamanho do papel e as margens ficam por conta do padrão do navegador. Numa máquina configurada para papel Carta, por exemplo, o conjunto encolhe e os números de 10,5pt ficam ainda menores.

Na tela, o quadro é outro. Os números saem em `slate-200` sobre `slate-800`, contraste de 11,87:1. A marcação automática de bola sorteada, verde com texto escuro, dá 7,95:1. A anotação manual amarela dá 12,08:1. O LIVRE em âmbar sobre fundo escuro dá cerca de 9,3:1. Tudo passa com folga, e a tela permite zoom, o que resolve o tamanho para quem tem baixa visão. O único cuidado na tela é a borda das células, `border-white/10` sobre fundo escuro, que separa pouco uma célula da outra sob reflexo de luz. É um problema menor que o do papel.

Um ponto neutro: entre as quatro cartelas há números repetidos. São 96 casas com número e 63 números distintos, então 33 repetições. Isso é esperado em sorteio independente por cartela, que é o que o app faz, e significa apenas que dois jogadores podem torcer pela mesma bola. Não é defeito. Só registro porque algumas mesas preferem conjuntos sem repetição entre cartelas da mesma rodada, o que exigiria outra regra de geração.

## Melhorias propostas

Uma única proposta, um único padrão para todos. Não há modo, opção ou variante por idade, perfil ou impressora. O padrão é dimensionado pelo jogador mais exigente, a pessoa mais velha ou com menos visão na mesa, e é o mesmo para quem tem 8 anos e para quem tem 80. Ninguém precisa escolher nada na tela do app, e nenhuma cartela sai menor ou menos legível que outra.

Em ordem de impacto, do menor esforço para o maior:

1. Corrigir o título e a nota no papel. Dentro do `@media print`, forçar a cor dos textos da cartela para escuro, por exemplo `.bingo-card-print span { color: #0f172a !important; }`, ou trocar as classes por variantes de impressão. Subir a nota para no mínimo 10pt. É uma mudança de poucas linhas em `index.html` e resolve os dois únicos textos reprovados no contraste.

2. Escurecer a borda da célula no papel, de `#94a3b8` para `#555555`, e engrossar para perto de 1,25pt. Com isso a borda passa do contraste de 3:1 pedido para elementos gráficos (7,46:1), e a grade continua visível com impressão econômica e luz forte.

3. Manter 4 cartelas por folha em 2x2 retrato, ocupando a largura e a altura úteis da página. Esta é a mudança central da proposta, e vale para todo mundo. Cada cartela mede cerca de 94 x 136 mm, a célula de número cerca de 15 x 18 mm, e o número sai a 26pt em fonte monoespaçada do sistema: um par de dígitos monoespaçados a 26pt ocupa cerca de 11 mm de largura, então cabe na célula mais estreita com folga lateral, e a altura da linha é o que manda no tamanho da fonte. O título sai a 14pt sozinho na linha dele, sem texto de instrução no papel. Linhas tracejadas nos dois sentidos marcam onde cortar a folha em quatro. O custo do padrão em relação a 2 cartelas por página é a largura da célula: quem marca com marcador redondo de feltro maior que 15 mm vai vazar um pouco para a célula vizinha, embora o número continue grande e legível.
   Na prática, isso significa mudar o `#cards-grid` de impressão para uma coluna, distribuir a altura útil entre as duas cartelas e remover o `aspect-square` das células no papel, para a linha esticar na altura em vez de na largura. Uma linha tracejada entre as duas cartelas marca onde cortar a folha ao meio.

4. Manter o cabeçalho só com a letra, em preto sobre branco e sem borda nas células das letras, sem a faixa de números embaixo. A faixa foi incluída numa primeira versão desta proposta e depois removida a pedido, então o cabeçalho impresso é só o B, I, N, G, O grande centralizado. O papel inteiro sai em preto e branco, sem cor nenhuma, para todo mundo: textos em preto sobre branco, borda externa preta, bordas internas em cinza escuro e o fundo do LIVRE em cinza claro. Isso tem o mesmo contraste na impressora colorida e na monocromática, não gasta tinta de cor e não perde nada quando a impressão sai em modo econômico. As cores continuam apenas na tela do app e nas bolas do globo, onde ajudam sem depender de impressão.

5. Explicar o centro na própria cartela: "LIVRE" em destaque acompanhado de "(já vale)" em letra menor, na mesma célula. Quem está aprendendo entende na hora que aquela casa já conta, e quem já joga ignora a linha pequena sem custo.

6. Manter a nota sobre o amarelo só na tela, fora do papel, e não imprimir instrução nenhuma. A frase sobre amarelo descreve a marcação manual da tela e não pertence ao papel, e uma instrução do tipo "marque os números sorteados" é redundante para quem está jogando. Basta marcar o `span` atual com a classe `no-print`, que o app já tem.

7. Declarar `@page { size: A4 portrait; margin: 6mm; }` no CSS de impressão, para o resultado não depender do padrão do navegador de quem imprime.

## PDF final entregue

O PDF entregue foi regenerado com o padrão acima, em preto e branco, e conferido por leitura do arquivo: 1 página A4 em retrato, margens de 6 mm, 4 cartelas em 2x2 separadas por linhas tracejadas de corte nos dois sentidos. Com 6 cartelas, a paginação sai 4 na primeira folha e 2 na segunda, conferido em geração separada.

| Item | Medida no PDF final |
| --- | --- |
| Cartela | 94,2 mm x 136,3 mm, borda externa preta de 2,5pt |
| Célula de número | 15,3 mm x 17,5 mm, borda interna `#555555` de 1,25pt (7,46:1) |
| Número | 26pt em fonte monoespaçada do sistema (Menlo-Bold embutida nesta geração), preto sobre branco (21:1) |
| Título da cartela | 14pt em negrito, preto sobre branco (21:1) |
| Cabeçalho | Só a letra, a 16pt em negrito, preto sobre branco (21:1) |
| LIVRE | 12pt com "(já vale)" a 7pt em uma linha, preto sobre cinza claro `#ededed` (17,9:1) |
| Cores no arquivo | Somente preto, branco e duas escalas de cinza (`#555555` e `#ededed`). Verificado nos objetos de desenho do PDF. |

Este padrão já foi aplicado ao app, no `@media print` de `index.html`, e o PDF final foi regenerado a partir desse CSS. A tela do modal não mudou: "(já vale)" aparece só no impresso, e a nota sobre o amarelo continua só na tela. As cartelas medem 137 mm de altura no CSS, com intervalos de 8 mm entre colunas e 7 mm entre fileiras, totalizando 281 mm dentro dos 285 mm úteis da folha. Uma versão anterior, com 2 cartelas empilhadas por página, precisou descer para 136 mm porque a medida anterior gerava uma página em branco no Chrome; no 2x2 esse problema não ocorre.

## Anexo: grades geradas

As linhas seguem a ordem de impressão, de cima para baixo. A casa central é o LIVRE.

Cartela #001

| B 1-15 | I 16-30 | N 31-45 | G 46-60 | O 61-75 |
| --- | --- | --- | --- | --- |
| 10 | 19 | 43 | 59 | 74 |
| 11 | 25 | 40 | 54 | 69 |
| 8 | 21 | LIVRE | 55 | 65 |
| 13 | 27 | 42 | 49 | 68 |
| 9 | 28 | 37 | 51 | 71 |

Cartela #002

| B 1-15 | I 16-30 | N 31-45 | G 46-60 | O 61-75 |
| --- | --- | --- | --- | --- |
| 14 | 18 | 41 | 47 | 73 |
| 9 | 26 | 38 | 50 | 74 |
| 2 | 23 | LIVRE | 46 | 65 |
| 4 | 27 | 35 | 52 | 71 |
| 13 | 29 | 33 | 54 | 64 |

Cartela #003

| B 1-15 | I 16-30 | N 31-45 | G 46-60 | O 61-75 |
| --- | --- | --- | --- | --- |
| 10 | 30 | 42 | 60 | 61 |
| 2 | 19 | 43 | 57 | 62 |
| 13 | 24 | LIVRE | 56 | 68 |
| 3 | 18 | 32 | 46 | 65 |
| 1 | 28 | 40 | 54 | 72 |

Cartela #004

| B 1-15 | I 16-30 | N 31-45 | G 46-60 | O 61-75 |
| --- | --- | --- | --- | --- |
| 5 | 25 | 34 | 53 | 67 |
| 14 | 30 | 45 | 50 | 62 |
| 15 | 18 | LIVRE | 52 | 74 |
| 11 | 21 | 41 | 48 | 70 |
| 7 | 17 | 44 | 55 | 71 |
