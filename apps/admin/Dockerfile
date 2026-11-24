# Imagens alinhadas ao build que passou no Coolify (teste): node:20-alpine
FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/admin/package.json apps/admin/
# O admin consome tipos de @arenasport/shared (páginas de signage) — provisiona o workspace.
COPY packages/shared/package.json packages/shared/
RUN npm ci --workspace=@arenasport/shared --workspace=@arenasport/admin --include-workspace-root \
  && mkdir -p apps/admin/node_modules

FROM node:20-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json package-lock.json ./
COPY packages/shared packages/shared
COPY apps/admin ./apps/admin
# Dependências que o npm não consegue içar para a raiz ficam em apps/admin/node_modules.
COPY --from=deps /app/apps/admin/node_modules ./apps/admin/node_modules
# @arenasport/shared é consumido por tipos nas páginas de signage — precisa do dist (.d.ts).
RUN npm run build -w @arenasport/shared
WORKDIR /app/apps/admin
ARG NEXT_PUBLIC_API_URL=https://arena.pfstech.com.br
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
# Marca/vertical por instância (inlinados no build do Next).
ARG NEXT_PUBLIC_BRAND_NAME=ArenaSport
ARG NEXT_PUBLIC_PRODUCT_MODE=arena
ENV NEXT_PUBLIC_BRAND_NAME=$NEXT_PUBLIC_BRAND_NAME
ENV NEXT_PUBLIC_PRODUCT_MODE=$NEXT_PUBLIC_PRODUCT_MODE
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV API_INTERNAL_URL=http://api:3001
ENV PORT=3000
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages/shared ./packages/shared
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/apps/admin ./apps/admin
WORKDIR /app/apps/admin
EXPOSE 3000
CMD ["npm", "run", "start"]
