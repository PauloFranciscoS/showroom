# Ambiente Showroom

Ambiente de **demonstração** sempre no ar, para apresentar o produto a qualquer
prospect sem precisar montar nada na hora.

- **Painel:** https://showroom.pfstech.com.br
- **TV:** https://tv-showroom.pfstech.com.br/?mode=display
- Recurso no Coolify: `showroom-app` (projeto do Coolify), stack único.
- Marca: `Showroom` · Pasta R2: `showroom`.

## Como apresentar

1. Abra a **TV** (`tv-showroom…/?mode=display`) numa tela/segunda janela — mostra a vitrine rodando.
2. No **painel**, mostre como o lojista troca uma promoção em segundos: Mídia → enviar arte → adicionar à playlist **Vitrine**. A TV atualiza sozinha.
3. Pareamento: a TV mostra um código; no painel, TVs divulgação → parear.

## Personalizar para um prospect

Para mostrar com a cara do cliente (ex.: uma padaria), sem criar outro ambiente:
- Troque `BRAND_NAME` (variável do Coolify, é build arg → **Rebuild**) para o nome do prospect.
- Suba as artes do prospect em **Mídia** e monte a **Vitrine**.
- Peças de exemplo (padaria JosePan) em [`deploy/demo/josepan/`](../deploy/demo/josepan).

Quando o cliente fecha, promova para um ambiente próprio dele seguindo o
[Deploy de um cliente](deploy.md) (domínios e pasta R2 do cliente).

## Credenciais

Login do painel: `admin@showroom.local` / valor de `ADMIN_PASSWORD` (variável do Coolify).
Troque a senha após o primeiro acesso.
