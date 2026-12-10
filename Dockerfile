# Runtime contínuo: front/PWA estático + handlers /api/* servidos pelo Express (server.js).
# Etapa 1: gera os bundles do front (Vite) com nomes com hash.
FROM node:24-alpine AS build
ARG GIT_COMMIT=
ENV GIT_COMMIT=$GIT_COMMIT
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN node scripts/sync-app-version.cjs --stamp-assets && npx vite build

# Etapa 2: runtime enxuto (sem devDependencies).
FROM node:24-alpine

ARG GIT_COMMIT=
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    GIT_COMMIT=$GIT_COMMIT

RUN apk add --no-cache wget

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY --chown=node:node . .
COPY --from=build --chown=node:node /app/dist ./dist
RUN chmod +x /app/scripts/docker-entrypoint.sh \
  && node scripts/sync-app-version.cjs --stamp-assets

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=7s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/readyz || exit 1

ENTRYPOINT ["/app/scripts/docker-entrypoint.sh"]
