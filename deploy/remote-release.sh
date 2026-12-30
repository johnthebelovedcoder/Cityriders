#!/usr/bin/env bash
# Runs ON the server after CI has copied the built app to /srv/cityrider.
set -euo pipefail
cd /srv/cityrider

# Apply database migrations with the API's production environment.
set -a; . /etc/cityrider/api.env; set +a
pnpm --filter @cityrider/database db:migrate:deploy

pm2 startOrReload deploy/ecosystem.config.cjs --update-env
pm2 save

# Wait for the API to answer (any HTTP status means the server is listening).
for i in $(seq 1 20); do
  code=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:4000/ || true)
  if [ "$code" != "000" ]; then echo "API is up (HTTP $code)"; exit 0; fi
  sleep 3
done
echo "API did not come up"; pm2 logs cityrider-api --lines 40 --nostream; exit 1
