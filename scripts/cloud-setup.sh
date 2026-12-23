#!/usr/bin/env bash
# Prepares a Claude Code cloud environment (Ubuntu 24.04, root) to work on Laralis.
# Paste it into the environment's "Setup script" field or run it from the repo root.
# It needs no secrets and is safe to run twice. Details: docs/ENTORNO-NUBE.md.
set -euo pipefail

REPO="${LARALIS_DIR:-$PWD}"
[ -d "$REPO/apps/dental" ] || REPO=/home/user/laralis
cd "$REPO"

# Never reinstall over a machine that already works against a real Convex.
if grep -qs '^CONVEX_DEPLOYMENT=' apps/dental/.env.local &&
  ! grep -qs '^CONVEX_DEPLOYMENT=anonymous:' apps/dental/.env.local; then
  echo "This machine already has a real .env.local. Nothing was changed."
  exit 1
fi

# The image clones with a shallow history. Best effort, the app does not need it.
if [ "$(git rev-parse --is-shallow-repository)" = "true" ]; then
  git fetch --quiet --unshallow origin || true
fi

# Install scripts stay off: Cypress and the Supabase CLI download binaries there and
# would break the whole install when their host is not in "Allowed domains".
npm ci --ignore-scripts --no-audit --no-fund

# Cypress is only needed for browser tests, so a blocked download is not fatal.
(cd apps/dental && npx cypress install) || echo "Cypress not installed: allow download.cypress.io and cdn.cypress.io."

# Older branches do not have the cloud scripts yet.
if [ -f apps/dental/scripts/cloud-dev.mjs ]; then
  npm run dev:cloud -- --prepare || echo "Local Convex not ready: run 'npm run dev:cloud' to retry."
fi

echo "Laralis cloud environment ready: node $(node -v), npm $(npm -v)."
