#!/usr/bin/env bash
set -euo pipefail

# Run against an already-started Compose stack; COMPOSE_PROJECT_NAME may isolate CI.
url="http://127.0.0.1:${AEVIO_HTTP_PORT:-8080}"
dc() { docker compose "$@"; }
get() { curl --fail --silent --show-error --retry 4 --retry-all-errors --max-time 30 "$url$1"; }

get /healthz | grep -q '^ok$'
get /readyz | python3 -c 'import json,sys; assert json.load(sys.stdin)["status"]=="ready"'
get / | grep -q 'id="root"'
get /api/epg | python3 -c 'import json,sys; d=json.load(sys.stdin); assert isinstance(d["channels"],dict) and isinstance(d["providers"],list)'
[[ "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$url/api/epg")" == 405 ]]
get /api/clips | python3 -c 'import json,sys; d=json.load(sys.stdin); assert isinstance(d["clips"],list) and isinstance(d["providers"],list)'
[[ "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$url/api/clips")" == 405 ]]
[[ "$(curl -s -o /dev/null -w '%{http_code}' "$url/api/clips/thumbnail/000000000000000000000000")" == 404 ]]

for service in frontend backend; do
  [[ "$(dc exec -T "$service" id -u)" != 0 ]]
  [[ "$(docker inspect --format '{{.HostConfig.ReadonlyRootfs}}' "$(dc ps -q "$service")")" == true ]]
done
docker inspect --format '{{json .HostConfig.PortBindings}}' "$(dc ps -q backend)" | python3 -c 'import json,sys; assert not json.load(sys.stdin), "Backend unexpectedly exposed on the host"'

# Write a unique probe row as the actual runtime user; verify the persistent
# volume survives container replacement, then remove the probe.
probe="__compose_smoke_${RANDOM}_$$"
dc exec -T backend node --input-type=module -e '
  import {DatabaseSync} from "node:sqlite";
  const db=new DatabaseSync(process.env.DATABASE_PATH);
  db.exec("PRAGMA busy_timeout=5000");
  db.prepare("INSERT INTO provider_cache(name,payload) VALUES(?,?)").run(process.argv[1],"[]");
  db.close();
' "$probe"
dc up -d --no-deps --force-recreate --wait --wait-timeout 90 backend
dc exec -T backend node --input-type=module -e '
  import assert from "node:assert/strict";
  import {DatabaseSync} from "node:sqlite";
  const db=new DatabaseSync(process.env.DATABASE_PATH);
  db.exec("PRAGMA busy_timeout=5000");
  assert.equal(db.prepare("SELECT payload FROM provider_cache WHERE name=?").get(process.argv[1])?.payload,"[]");
  db.prepare("DELETE FROM provider_cache WHERE name=?").run(process.argv[1]);
  db.close();
' "$probe"
get /readyz | python3 -c 'import json,sys; assert json.load(sys.stdin)["status"]=="ready"'
echo "PASS: Caddy, API routing, health/readiness, non-root, read-only, private backend, SQLite persistence"
