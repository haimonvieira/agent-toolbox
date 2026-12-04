#!/usr/bin/env bash
set -euo pipefail
# Explicit one-command bootstrap from GitHub after the release is pushed.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [[ -f "$ROOT/lib/opencode-v2.mjs" && -f "$ROOT/package.json" ]]; then
  cd "$ROOT"
  if [[ ! -f "$ROOT/node_modules/jsonc-parser/package.json" ]]; then
    for arg in "$@"; do
      if [[ "$arg" == "--dry-run" ]]; then
        echo "Dry-run requires the CLI dependencies to be installed. Run npm ci --ignore-scripts explicitly, then retry." >&2
        exit 1
      fi
    done
    env -u npm_config_allow_scripts -u NPM_CONFIG_ALLOW_SCRIPTS npm ci --ignore-scripts --no-audit --no-fund
  fi
  exec node bin/agent-toolbox.mjs install "$@"
fi
for arg in "$@"; do
  if [[ "$arg" == "--dry-run" ]]; then
    echo "Dry-run without a local CLI is unavailable. Obtain the CLI first, then run its dry-run." >&2
    exit 1
  fi
done
exec npx --yes github:haimonvieira/agent-toolbox install "$@"
