#!/usr/bin/env bash
set -euo pipefail
# Explicit one-command bootstrap from GitHub after the release is pushed.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [[ -f "$ROOT/lib/opencode-v2.mjs" && -f "$ROOT/package.json" ]]; then
  cd "$ROOT"
  env -u npm_config_allow_scripts -u NPM_CONFIG_ALLOW_SCRIPTS npm ci --ignore-scripts --no-audit --no-fund
  exec node bin/agent-toolbox.mjs install "$@"
fi
exec npx --yes github:haimonvieira/agent-toolbox install "$@"
