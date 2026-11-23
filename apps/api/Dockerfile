# Imagens alinhadas ao build que passou no Coolify (teste): node:20-alpine
FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
RUN npm ci --workspace=@arenasport/shared --workspace=@arenasport/api --include-workspace-root

FROM node:20-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json package-lock.json ./
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN npm run build -w @arenasport/shared
WORKDIR /app/apps/api
RUN npx prisma generate
# nest build deve gerar dist/main.js (não dist/src/main.js); teto de memória explícito para servidores pequenos
ENV NODE_OPTIONS=--max-old-space-size=1536
RUN npm run build \
  && test -f dist/main.js \
  || (echo "[api Dockerfile] dist/main.js em falta após nest build:" && ls -laR dist || true && exit 1)

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages/shared ./packages/shared
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/api/prisma ./apps/api/prisma
COPY --from=build /app/apps/api/scripts ./apps/api/scripts
COPY --from=build /app/apps/api/package.json ./apps/api/package.json
COPY --from=build /app/package.json ./package.json
WORKDIR /app/apps/api
# Fail-fast se o artefacto não chegou à imagem final
RUN test -f dist/main.js \
  || (echo "[api Dockerfile] dist/main.js em falta na imagem runner" && ls -laR dist || true && exit 1)
EXPOSE 3001
CMD ["node", "scripts/docker-entrypoint.js"]
