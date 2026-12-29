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
python3 ci/check_grafana.py
docker compose logs app | tail -5
