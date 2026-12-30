FROM node:26.13.1@sha256:f8e5d4bb28fa55c74f1345166a082a10b7c68f22304350c1ce0d18358ae94996 AS builder

LABEL maintainer="KNS"
LABEL org.opencontainers.image.source=""

WORKDIR /usr/local/bin/app


COPY package.json bun.lock ./

RUN --mount=type=cache,target=/root/.bun \
    npm install -g bun && bun install

COPY . .

RUN bun run build

FROM node:26.13.1-alpine AS runner

WORKDIR /usr/local/bin/app

COPY --from=builder --chown=node:node /usr/local/bin/app/dist ./dist
COPY --from=builder --chown=node:node /usr/local/bin/app/package.json ./package.json
COPY --from=builder --chown=node:node /usr/local/bin/app/node_modules ./node_modules

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=30s --start-period=5s --retries=3 CMD curl -f http://localhost:3000/health || exit 1

USER node

ENTRYPOINT ["npm"]

CMD ["run", "start:prod"]