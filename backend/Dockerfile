# syntax=docker/dockerfile:1
FROM node:24-alpine AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
COPY frontend/package.json frontend/package.json
COPY backend/package.json backend/package.json
RUN npm ci --workspace @aevio/backend --include-workspace-root=false --omit=dev --no-audit --no-fund

FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DATABASE_PATH=/data/clips.sqlite
COPY --from=dependencies /app/node_modules/ /app/node_modules/
COPY backend/package.json /app/backend/package.json
COPY backend/src/ /app/backend/src/
COPY backend/healthcheck.mjs /app/backend/healthcheck.mjs
# Docker initializes an empty named volume from this non-root-owned directory.
RUN mkdir -p /data && touch /data/.keep && chown -R node:node /data
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 CMD ["node","/app/backend/healthcheck.mjs"]
CMD ["node","/app/backend/src/index.mjs"]
