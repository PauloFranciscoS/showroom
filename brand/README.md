# Marca — Vitrine

Identidade do produto de sinalização. Conceito: **a tela que toca ao vivo** — símbolo de display com play e ponto "ao vivo".

## Arquivos

| Arquivo | Uso |
|---------|-----|
| [`logo-symbol.svg`](logo-symbol.svg) | Símbolo isolado (ícone, app, redes) — fundo transparente |
| [`logo-horizontal.svg`](logo-horizontal.svg) | Assinatura (símbolo + nome) para **fundo claro** |
| [`logo-horizontal-inverse.svg`](logo-horizontal-inverse.svg) | Assinatura para **fundo escuro** |
| [`favicon.svg`](favicon.svg) | Favicon / ícone do app (tile âmbar preenchido) |

## Cores

| Papel | Hex |
|-------|-----|
| Âmbar (primária) | `#E8972F` |
| Tinta (texto/fundo escuro) | `#15211B` |
| Creme (fundo claro/contraste) | `#FBF3E6` |
| Coral ("ao vivo") | `#EF6A4B` |

## Tipografia

Wordmark em sans geométrica, minúsculas, peso médio/semibold. Nos SVGs vai como `system-ui` para não depender de fonte externa; para peças finais, uma boa opção é **Outfit** ou **Inter** (já usada no painel).

## Regras

- Respiro mínimo ao redor = altura do ponto "ao vivo".
- Tamanho mínimo do símbolo: 16px (favicon). Abaixo disso, o ponto coral some — use a versão sem o ponto.
- Não gira, não aplica gradiente/sombra, não troca as cores.
- O nome `vitrine` é a marca do produto; a marca **de cada cliente** (loja) é configurada à parte via `BRAND_NAME`.
