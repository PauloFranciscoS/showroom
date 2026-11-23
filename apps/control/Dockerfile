# Build: node:20-alpine | Serve: nginx:1.27-alpine (versões do ambiente de teste Coolify)
FROM node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/control/package.json apps/control/
RUN npm ci --workspace=@arenasport/control --include-workspace-root
COPY apps/control apps/control
WORKDIR /app/apps/control
ARG VITE_API_URL=https://arena.pfstech.com.br
ENV VITE_API_URL=$VITE_API_URL
RUN npm run build

FROM nginx:1.27-alpine AS runner
COPY apps/control/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/control/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
