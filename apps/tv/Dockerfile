# Build: node:20-alpine | Serve: nginx:1.27-alpine (versões do ambiente de teste Coolify)
FROM node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/tv/package.json apps/tv/
RUN npm ci --workspace=@arenasport/tv --include-workspace-root
COPY apps/tv apps/tv
WORKDIR /app/apps/tv
ARG VITE_API_URL=https://arena.pfstech.com.br
ARG VITE_WS_URL=https://arena.pfstech.com.br
# Marca/vertical por instância (inlinados no build do Vite).
ARG VITE_BRAND_NAME=ArenaSport
ARG VITE_PRODUCT_MODE=arena
ENV VITE_API_URL=$VITE_API_URL
ENV VITE_WS_URL=$VITE_WS_URL
ENV VITE_BRAND_NAME=$VITE_BRAND_NAME
ENV VITE_PRODUCT_MODE=$VITE_PRODUCT_MODE
RUN npm run build

FROM nginx:1.27-alpine AS runner
COPY apps/tv/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/tv/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
