#!/usr/bin/env bash
# Publica la demo en Cloudflare Pages (https://busnow-demo.pages.dev si el nombre está libre).
# La primera vez crea la base D1 de opiniones y el proyecto. Requiere `wrangler login`.
set -euo pipefail
WRANGLER="${WRANGLER:-npx wrangler}"
cd "$(dirname "$0")/.."

npm run demo:build

if ! $WRANGLER d1 info busnow-demo >/dev/null 2>&1; then
  $WRANGLER d1 create busnow-demo
fi
$WRANGLER pages project create busnow-demo --production-branch main >/dev/null 2>&1 || true

DB_ID="$($WRANGLER d1 info busnow-demo --json | node -e 'process.stdout.write(JSON.parse(require("fs").readFileSync(0)).uuid)')"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
cp -r dist-demo "$WORK/web"
cat > "$WORK/wrangler.toml" <<TOML
name = "busnow-demo"
compatibility_date = "2026-01-01"
pages_build_output_dir = "web"

[[d1_databases]]
binding = "DB"
database_name = "busnow-demo"
database_id = "$DB_ID"
TOML
cd "$WORK"
$WRANGLER pages deploy --branch main
