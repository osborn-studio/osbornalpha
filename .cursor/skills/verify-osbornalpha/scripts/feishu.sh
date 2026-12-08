#!/usr/bin/env bash
# Drive the Feishu connector (integrations/feishu) offline: real workflow + real Excel generator, loopback formal site,
# no real Feishu/LLM. Needs Node 22, node_modules (npm ci) in the checkout, and python3 with venv (pip needs network once).
# Usage: scripts/feishu.sh                 # verify the checkout this skill lives in
#        OSB_FEISHU_ROOT=/path/to/other/checkout scripts/feishu.sh   # e.g. a PR head worktree with node_modules linked in
# Exit code = driver's: 0 only if no check failed. Evidence: $OSB_EVIDENCE_ROOT/feishu-<UTC stamp>-<sha>-<pid>/
set -uo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$here/env.sh"
root="$(cd "${OSB_FEISHU_ROOT:-$REPO_ROOT}" && pwd)"
venv="${OSB_FEISHU_VENV:-$HOME/.cache/osbornalpha-verify/xlsx-venv}"
req="$root/integrations/feishu/xlsx-report/requirements.txt"
[ -f "$req" ] || { echo "feishu: $req missing (not an osbornalpha checkout?)"; exit 1; }
[ -d "$root/node_modules/tsx" ] || { echo "feishu: $root/node_modules/tsx missing (run npm ci, or symlink node_modules)"; exit 1; }
node -v | grep -q '^v22\.' || { echo "feishu: Node 22 required (set OSB_NODE22_BIN); got $(node -v)"; exit 1; }
# the venv is keyed by the requirements hash, so a changed pin rebuilds it
stamp="$venv/.requirements.sha"; want="$(sha256sum "$req" | cut -d' ' -f1)"
if [ ! -x "$venv/bin/python" ] || [ "$(cat "$stamp" 2>/dev/null)" != "$want" ]; then
  rm -rf "$venv"; python3 -m venv "$venv" && "$venv/bin/pip" install --quiet -r "$req" || { echo "feishu: venv setup failed"; exit 1; }
  echo "$want" > "$stamp"
fi
sha="$(git -C "$root" rev-parse --short=8 HEAD 2>/dev/null || echo nogit)"
ev="${OSB_EVIDENCE_DIR:-$OSB_EVIDENCE_ROOT/feishu-$(date -u +%Y%m%d-%H%M%S)-$sha-$$}"
cd "$root" && OSB_FEISHU_ROOT="$root" OSB_FEISHU_PY="$venv/bin/python" OSB_EVIDENCE_DIR="$ev" \
  node --import tsx "$here/feishu-drive.mjs"
