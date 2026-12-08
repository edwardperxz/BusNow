#!/usr/bin/env bash
# Muestra las opiniones recibidas en la demo publicada. Requiere `wrangler login`.
set -euo pipefail
WRANGLER="${WRANGLER:-npx wrangler}"
$WRANGLER d1 execute busnow-demo --remote --command \
  "SELECT answer, role, language, count(*) AS total FROM feedback GROUP BY answer, role, language ORDER BY total DESC"
$WRANGLER d1 execute busnow-demo --remote --command \
  "SELECT created_at, answer, role, language, comment FROM feedback ORDER BY id DESC LIMIT 100"
