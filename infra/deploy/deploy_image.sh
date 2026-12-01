#!/usr/bin/env bash
# PACK-50 (30.08): deploy or roll back one environment's host to an application image, run on the host over SSH by
# .github/workflows/release.yml:   ssh host 'bash -s' -- deploy|rollback <env> <image> < infra/deploy/deploy_image.sh
# The host holds the compose file and infra/ of the repository in ERP_HOST_DIR (default /srv/erp) and the secrets in its environment.
# ERP_SERVICES names the services to start (default "blue nginx"; the local rehearsal starts blue alone).
#  deploy <env> <image>  remembers the running image in .erp-image.previous, pulls the new one, starts it (migrations run on start) and
#                        waits for /api/health. The number of migrations the new image adds is written to .erp-image.added.
#  rollback <env>        reverts those migrations with the down scripts of the image that added them, then starts the previous image.
set -euo pipefail
action="${1:?deploy or rollback}"; env="${2:?environment}"; image="${3:-}"
cd "${ERP_HOST_DIR:-/srv/erp}"
compose() { ERP_ENV="$env" ERP_IMAGE="$1" docker compose --env-file "infra/environments/$env.env" "${@:2}"; }
migrations_of() { docker run --rm --entrypoint sh "$1" -c 'ls migrations | grep -c "\.up\.sql$"'; }
wait_health() { for _ in $(seq 1 60); do if compose "$1" exec -T blue node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"; then return 0; fi; sleep 3; done; return 1; }
case "$action" in
  deploy)
    : "${image:?image}"
    current="$(cat .erp-image 2>/dev/null || true)"
    docker pull "$image"
    added=0; if [ -n "$current" ]; then added=$(( $(migrations_of "$image") - $(migrations_of "$current") )); fi
    [ -n "$current" ] && printf '%s\n' "$current" > .erp-image.previous
    printf '%s\n' "$added" > .erp-image.added
    compose "$image" up -d ${ERP_SERVICES:-blue nginx}
    printf '%s\n' "$image" > .erp-image
    wait_health "$image"
    echo "deployed $image to $env ($added new migration(s); previous ${current:-none})" ;;
  rollback)
    current="$(cat .erp-image)"; previous="$(cat .erp-image.previous)"; added="$(cat .erp-image.added 2>/dev/null || echo 0)"
    if [ "$added" -gt 0 ]; then compose "$current" stop blue; compose "$current" run --rm blue node scripts/migrate.mjs down "$added"; fi
    compose "$previous" up -d ${ERP_SERVICES:-blue nginx}
    printf '%s\n' "$previous" > .erp-image; printf '0\n' > .erp-image.added
    wait_health "$previous"
    echo "rolled $env back to $previous ($added migration(s) reverted)" ;;
  *) echo "deploy or rollback" >&2; exit 2 ;;
esac
