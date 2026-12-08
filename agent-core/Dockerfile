# Luna Command agent-core — remote worker for Codex Luna 6 missions
FROM node:22-alpine

ENV NODE_ENV=production \
    PORT=8787 \
    LUNA_DATA_DIR=/data \
    LUNA_MODE=cli \
    LUNA_MODEL=luna-6

WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY src ./src

RUN addgroup -S luna && adduser -S luna -G luna && mkdir -p /data && chown -R luna:luna /data /app
USER luna

EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- http://127.0.0.1:8787/health || exit 1

CMD ["node", "src/server.js"]
