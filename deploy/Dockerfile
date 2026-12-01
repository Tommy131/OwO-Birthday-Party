# Multi-stage production Dockerfile for OwO-Birthday-Party
FROM node:24-slim AS builder

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json tsconfig.server.json vite.config.ts index.html ./
COPY src ./src
COPY server ./server
COPY public ./public
COPY locales ./locales
COPY data/games ./data/games
COPY data/feedback ./data/feedback
RUN npm run build

FROM node:24-slim AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000
ENV TRUST_PROXY=true

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/dist-server ./dist-server
COPY --from=builder /app/data/games ./data/games
COPY --from=builder /app/data/feedback ./data/feedback
COPY --from=builder /app/locales ./locales
COPY scripts/backup_data.mjs ./scripts/backup_data.mjs

RUN mkdir -p /app/data/runtime/uploads && chown -R node:node /app/data/runtime

# Never run the app as root. A bind-mounted data directory must be writable by this user.
USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/healthz').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist-server/server/index.js"]
