#!/usr/bin/env bash
# Start the whole stack and check that the app and Grafana both read from TimescaleDB.
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose up -d --build --quiet-pull
for _ in $(seq 1 60); do
  curl -sf localhost:8000/api/farm >/dev/null && curl -sf localhost:3000/api/health >/dev/null && break
  sleep 3
done
curl -sf localhost:8000/api/farm | grep -q '"source":"timescaledb"'
curl -sf localhost:8000/api/frames | python3 -c "import json,sys; d=json.load(sys.stdin); assert len(d['times']) > 1000"
query='{"from":"1597881600000","to":"1600300800000","queries":[{"refId":"A","datasource":{"uid":"farm"},"format":"table","rawQuery":true,"rawSql":"SELECT count(*) AS n FROM scada"}]}'
curl -sf -H 'Content-Type: application/json' -d "$query" localhost:3000/api/ds/query | python3 -c "import json,sys; n=json.load(sys.stdin)['results']['A']['frames'][0]['data']['values'][0][0]; print('Grafana sees', n, 'rows'); assert n > 10000"
if command -v google-chrome >/dev/null; then
  google-chrome --headless=new --no-sandbox --hide-scrollbars --window-size=1400,900 --virtual-time-budget=25000 \
    --screenshot="$PWD/grafana.png" "http://localhost:3000/d/farm?kiosk&theme=light"
fi
docker compose logs app | tail -5
