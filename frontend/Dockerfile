# syntax=docker/dockerfile:1
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY frontend/package.json frontend/package.json
COPY backend/package.json backend/package.json
RUN npm ci --workspace @aevio/frontend --include-workspace-root=false --no-audit --no-fund
COPY frontend/ frontend/
RUN npm run build --workspace @aevio/frontend

FROM caddy:2-alpine AS runtime
RUN addgroup -S -g 10001 aevio && adduser -S -D -H -u 10001 -G aevio aevio \
    && if command -v getcap >/dev/null && [ -n "$(getcap /usr/bin/caddy)" ]; then setcap -r /usr/bin/caddy; fi
COPY frontend/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/frontend/dist/ /srv/
ENV XDG_CONFIG_HOME=/tmp/caddy-config XDG_DATA_HOME=/tmp/caddy-data
USER 10001:10001
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
CMD ["caddy","run","--config","/etc/caddy/Caddyfile","--adapter","caddyfile"]
