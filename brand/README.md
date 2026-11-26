# Marca — GradeVivo

Identidade do produto de sinalização digital. Tagline: **GESTÃO DE CONTEÚDO PARA TVs**.

Conceito: **a grade que vive na tela** — um aparelho de TV com antenas em V (uma azul,
uma laranja), a tela ocupada por uma grade de blocos (a programação) e uma seta laranja
saindo pela direita (o conteúdo indo ao ar).

## Arquivos

| Arquivo | Uso |
|---------|-----|
| [`logo-symbol.svg`](logo-symbol.svg) | Símbolo isolado (ícone, app, redes) — fundo transparente |
| [`logo-horizontal.svg`](logo-horizontal.svg) | Assinatura completa (símbolo + wordmark + tagline) para **fundo claro** |
| [`logo-horizontal-inverse.svg`](logo-horizontal-inverse.svg) | Assinatura para **fundo escuro** |
| [`favicon.svg`](favicon.svg) | Favicon / ícone do app (tile azul-marinho preenchido) |

## Cores

| Papel | Hex | Onde |
|-------|-----|------|
| Azul-marinho (primária) | `#1B2A4A` | Texto, sidebar, botões principais, "Grade" |
| Laranja (ação/destaque) | `#F7931E` | Início do degradê, grade da TV, antena direita |
| Laranja profundo | `#F26522` | Fim do degradê, seta, "Vivo" |
| Branco | `#FFFFFF` | Fundo de painéis e do header |
| Cinza-claro (fundo) | `#F4F6FA` | Fundo da aplicação |
| Cinza-borda | `#DDE3ED` | Linhas e divisórias |
| Cinza-texto | `#5B6880` | Texto secundário |

O degradê laranja padrão vai de `#F7931E` (esquerda) a `#F26522` (direita), sempre na
horizontal.

### Contraste

- Azul-marinho `#1B2A4A` sobre branco: ~12.8:1 — aprovado para texto em qualquer tamanho.
- Laranja `#F26522` sobre branco: ~3.3:1 — **não usar em texto corrido**. Vale para
  elementos gráficos, bordas, ícones grandes e preenchimento de botão com texto branco.
- Texto sobre botão laranja: usar branco em peso 600+.

## Tipografia

Wordmark em sans geométrica bold: "Grade" em azul-marinho + "Vivo" em degradê laranja,
com um swoosh sobre o "Vivo". A tagline vai em caixa alta, peso 600, espaçamento largo
(~2.6px). A fonte do produto é **Outfit** (já usada no painel e na TV).

## Regras

- Respiro mínimo ao redor = altura do pé da TV.
- Tamanho mínimo do símbolo: 24px. Abaixo disso a grade empasta — use o favicon.
- Nunca girar, nunca trocar a ordem das cores (azul sempre à esquerda, laranja à direita).
- Não aplicar sombra nem outro degradê além do laranja oficial.
- `GradeVivo` é a marca do **produto**. A marca de cada **cliente** (loja) vem de
  `BRAND_NAME` e aparece no login, no título da aba e como nome do estabelecimento.
  Quando o cliente sobe o próprio logo, ele assume o header — e a assinatura GradeVivo
  passa a aparecer no rodapé do painel, como referência do produto.
