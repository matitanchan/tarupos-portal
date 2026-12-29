FROM node:26.15.1-slim AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

FROM node:26.15.1-slim AS migrator
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts

COPY --chown=node:node server/db/migrations ./server/db/migrations
COPY --chown=node:node scripts ./scripts
RUN mkdir -p /s3-config && chown node:node /s3-config

USER node

FROM node:26.15.1-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NITRO_HOST=0.0.0.0
ENV NITRO_PORT=3000

COPY --from=builder --chown=node:node /app/.output ./.output
COPY --from=builder --chown=node:node /app/package.json ./package.json

# SEC-10: コンテナを非 root ユーザーで実行
USER node

EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]
