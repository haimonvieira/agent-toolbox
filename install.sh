#!/usr/bin/env bash
# Instala skills, plugins, MCPs e hooks do agent-toolbox nesta máquina.
#   curl -fsSL https://raw.githubusercontent.com/haimonvieira/agent-toolbox/main/install.sh | bash
#   curl -fsSL .../install.sh | bash -s -- --dry-run --only skills,mcps
set -euo pipefail

REPO_URL="${AGENT_TOOLBOX_REPO:-https://github.com/haimonvieira/agent-toolbox.git}"
DEST="${AGENT_TOOLBOX_HOME:-$HOME/.local/share/agent-toolbox}"

need() { command -v "$1" >/dev/null 2>&1 || { echo "Falta '$1' no PATH." >&2; exit 1; }; }
need git
need python3
need npx

# Rodando de dentro de um clone? Usa ele mesmo.
SELF_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" 2>/dev/null && pwd || true)"
if [ -n "$SELF_DIR" ] && [ -f "$SELF_DIR/scripts/install.py" ]; then
  DEST="$SELF_DIR"
elif [ -d "$DEST/.git" ]; then
  git -C "$DEST" pull --ff-only --quiet
else
  mkdir -p "$(dirname "$DEST")"
  git clone --depth 1 --quiet "$REPO_URL" "$DEST"
fi

exec python3 "$DEST/scripts/install.py" "$@"
