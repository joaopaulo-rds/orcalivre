FROM node:20-alpine

RUN apk add --no-cache openssl

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm install --no-save --no-audit --no-fund prisma@5.22.0

COPY prisma/schema.prisma ./prisma/schema.prisma
RUN npx --no-install prisma generate --schema=prisma/schema.prisma

COPY server.js ./
COPY lib ./lib
COPY routes ./routes
COPY services ./services
COPY scripts ./scripts
COPY src ./src
COPY docker-entrypoint.sh ./docker-entrypoint.sh

RUN sed -i 's/\r$//' /app/docker-entrypoint.sh && chmod +x /app/docker-entrypoint.sh

RUN mkdir -p /data/dados-cub

ENV NODE_ENV=production
ENV APP_MODE=server
ENV PORT=3001
ENV HOST=0.0.0.0
ENV CUB_DATA_DIR=/data/dados-cub

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3001/health || exit 1

ENTRYPOINT ["/app/docker-entrypoint.sh"]
