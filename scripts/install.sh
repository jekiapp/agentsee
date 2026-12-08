#!/usr/bin/env bash
# Build the VSIX and install it into Cursor's Default profile and every named profile.
# Note: `--install-extension --force` with `--profile` silently updates only the Default
# profile when the extension already exists there, so each named profile is uninstalled first.
set -euo pipefail
cd "$(dirname "$0")/.."

CURSOR=/Applications/Cursor.app/Contents/Resources/app/bin/cursor
STORAGE="$HOME/Library/Application Support/Cursor/User/globalStorage/storage.json"

npm run package >/dev/null
VSIX="agentsee-$(node -p "require('./package.json').version").vsix"
echo "Built $VSIX"

"$CURSOR" --install-extension "$VSIX" --force >/dev/null 2>&1
echo "[Default] installed"

profiles=$(python3 -I -c "
import json, sys
for p in json.load(open(sys.argv[1])).get('userDataProfiles', []):
    print(p['name'])
" "$STORAGE" 2>/dev/null || true)

while IFS= read -r p; do
  [ -z "$p" ] && continue
  "$CURSOR" --profile "$p" --uninstall-extension jekiapp.agentsee >/dev/null 2>&1 || true
  "$CURSOR" --profile "$p" --install-extension "$VSIX" >/dev/null 2>&1
  echo "[$p] installed"
done <<< "$profiles"

echo "Done. Run 'Developer: Reload Window' in Cursor."
