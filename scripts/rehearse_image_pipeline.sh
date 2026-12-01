#!/usr/bin/env bash
# PACK-50: rehearse the image pipeline of .github/workflows/release.yml on this machine, with containers:
#   a local registry; release N pushed once and deployed by digest with infra/deploy/deploy_image.sh to a "host" folder (the test
#   environment, AUTH_MODE=dev-headers); a record written; release N+1 (N plus one migration) deployed; then rolled back: N+1's down script
#   reverts its migration and N runs again; scripts/remote_smoke.mjs after every step. Writes reports/image-pipeline-rehearsal.json.
# Usage: scripts/rehearse_image_pipeline.sh <image of release N, e.g. erp:rehearsal-n>
# Not staging: one machine, a local registry and the test environment (D-009 keeps the real staging host open).
set -euo pipefail
base_image="${1:?image of release N}"
repo="$(cd "$(dirname "$0")/.." && pwd)"
work="$repo/.deploy-rehearsal/image"; host="$work/host"
rm -rf "$work"; mkdir -p "$host"
rnd() { head -c 48 /dev/urandom | base64 | tr -dc A-Za-z0-9 | head -c "$1"; }
# the vault's part: every secret the compose file passes (an empty one is refused by the configuration, D-910)
export AUTH_SECRET="$(rnd 40)" VAULT_KEY="$(rnd 40)" FILE_URL_SECRET="$(rnd 40)" BACKUP_KEY="$(rnd 40)" HEALTH_TOKEN="$(rnd 24)"
export ERP_HOST_DIR="$host" ERP_SERVICES=blue
t0=$(date +%s.%N); steps=()
stamp() { local now; now=$(date +%s.%N); steps+=("{\"step\":\"$1\",\"seconds\":$(printf '%.1f' "$(echo "$now - $t0" | bc)")}"); t0=$now; echo "  $1"; }
in_app() { docker compose -p erp-test exec -T blue node -e "$1"; }
cleanup() { (cd "$host" && ERP_ENV=test ERP_IMAGE=x docker compose --env-file infra/environments/test.env down -v >/dev/null 2>&1) || true; docker rm -f erp-registry >/dev/null 2>&1 || true; }
trap cleanup EXIT

docker rm -f erp-registry >/dev/null 2>&1 || true
docker run -d --name erp-registry -p 5000:5000 registry:2 >/dev/null
for _ in $(seq 1 30); do curl -sf http://127.0.0.1:5000/v2/ >/dev/null && break; sleep 1; done
stamp "local registry up"
docker tag "$base_image" 127.0.0.1:5000/erp:sha-rehearsal-n && docker push -q 127.0.0.1:5000/erp:sha-rehearsal-n >/dev/null
img_n="$(docker inspect --format '{{index .RepoDigests 0}}' 127.0.0.1:5000/erp:sha-rehearsal-n)"
stamp "release N pushed once ($img_n)"
mkdir -p "$work/n1/migrations"
printf "CREATE TABLE IF NOT EXISTS rehearsal_release_notes (id INTEGER PRIMARY KEY, note TEXT NOT NULL);\nINSERT INTO rehearsal_release_notes (note) VALUES ('made by release N+1');\n" > "$work/n1/migrations/29991231000001_rehearsal_release.up.sql"
printf "DROP TABLE IF EXISTS rehearsal_release_notes;\n" > "$work/n1/migrations/29991231000001_rehearsal_release.down.sql"
printf "FROM %s\nCOPY --chown=node:node migrations/ ./migrations/\nENV BUILD_ID=sha-rehearsal-n1\n" "$img_n" > "$work/n1/Dockerfile"
docker build -q -t 127.0.0.1:5000/erp:sha-rehearsal-n1 "$work/n1" >/dev/null && docker push -q 127.0.0.1:5000/erp:sha-rehearsal-n1 >/dev/null
img_n1="$(docker inspect --format '{{index .RepoDigests 0}}' 127.0.0.1:5000/erp:sha-rehearsal-n1)"
stamp "release N+1 (one more migration) built and pushed"

cp "$repo/docker-compose.yml" "$host/"; mkdir -p "$host/infra"; cp -r "$repo/infra/environments" "$repo/infra/nginx" "$host/infra/"
printf 'services:\n  blue:\n    ports: [ "127.0.0.1:3301:3301" ]\n' > "$host/docker-compose.override.yml"
smoke() { node "$repo/scripts/remote_smoke.mjs" --url http://127.0.0.1:3301 --build "$1" --dev-headers --timeout 120; }

cd "$host"
bash "$repo/infra/deploy/deploy_image.sh" deploy test "$img_n"; smoke sha-rehearsal-n
stamp "release N deployed by digest, smoke test passed"
in_app "const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync(process.env.DATABASE_PATH);d.prepare(\"INSERT INTO core_feature_flags (key, description, default_enabled, enabled, created_by, source_type) VALUES ('ff.rehearsal.kept', 'written under N', 0, 1, 'rehearsal', 'rehearsal')\").run();"
bash "$repo/infra/deploy/deploy_image.sh" deploy test "$img_n1"; smoke sha-rehearsal-n1
in_app "const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync(process.env.DATABASE_PATH);const r=d.prepare('SELECT note FROM rehearsal_release_notes').get();if(!r)process.exit(1);console.log('  N+1 table present: '+r.note)"
stamp "release N+1 deployed, its migration applied, smoke test passed"
bash "$repo/infra/deploy/deploy_image.sh" rollback test; smoke sha-rehearsal-n
in_app "const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync(process.env.DATABASE_PATH);if(d.prepare(\"SELECT 1 FROM sqlite_master WHERE name='rehearsal_release_notes'\").get())process.exit(1);if(!d.prepare(\"SELECT 1 FROM core_feature_flags WHERE key='ff.rehearsal.kept'\").get())process.exit(2);console.log('  after rollback: the N+1 table is gone, the record written under N is kept')"
stamp "rolled back to N: down-migration run, smoke test passed, data kept"
mkdir -p "$repo/reports"
printf '{"at":"%s","releaseN":"%s","releaseN1":"%s","steps":[%s],"ok":true}\n' "$(date -u +%FT%TZ)" "$img_n" "$img_n1" "$(IFS=,; echo "${steps[*]}")" > "$repo/reports/image-pipeline-rehearsal.json"
echo "Image pipeline rehearsal PASSED."
