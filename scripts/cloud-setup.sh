#!/usr/bin/env bash
# Prepares a Claude Code cloud session to work on Laralis. The SessionStart hook in
# .claude/settings.json runs it. It does nothing on any other machine.
# Details: docs/ENTORNO-NUBE.md.
[ "${CLAUDE_CODE_REMOTE:-}" = "true" ] || exit 0
cd "$(dirname "${BASH_SOURCE[0]}")/.." || exit 0

# Commits belong to the repository owner, never to an AI agent.
git config user.name "Karasowl"
git config user.email "96896642+Karasowl@users.noreply.github.com"

# Sessions start from a shallow clone.
if [ "$(git rev-parse --is-shallow-repository)" = "true" ]; then
  git fetch --quiet --unshallow origin 2>/dev/null || true
fi

# Install scripts stay off: they download binaries from hosts that a default cloud
# environment blocks. "installed" keeps a resumed session from reinstalling.
installed=node_modules/.cloud-package-lock.json
if ! cmp -s package-lock.json "$installed"; then
  if npm ci --ignore-scripts --no-audit --no-fund >/tmp/laralis-npm-ci.log 2>&1; then
    cp package-lock.json "$installed"
  else
    echo "Laralis: npm ci failed. Read /tmp/laralis-npm-ci.log and run it again."
    exit 0
  fi
fi

echo "Laralis: dependencies are installed. Start the app with: npm run dev:cloud"
