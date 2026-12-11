#!/usr/bin/env bash
# Spir Supply Manager — the company's local copy (no internet needed): http://localhost:3000
# The company's other computers open http://<this computer's address>:3000 and sync with the key shown.
# Its data is in ./data: keep it when putting in a newer copy.
set -e
cd "$(dirname "$0")"
ROOT="$PWD"; NODE="$ROOT/node/node"
mkdir -p data
[ -f data/.lan-hub-key ] || "$NODE" -e "console.log(require('crypto').randomBytes(9).toString('base64url'))" > data/.lan-hub-key
[ -f data/.auth-secret ] || "$NODE" -e "console.log(require('crypto').randomBytes(32).toString('hex'))" > data/.auth-secret
export LAN_HUB_KEY="$(cat data/.lan-hub-key)" AUTH_SECRET="$(cat data/.auth-secret)"
# The full admin panel is not used (only the stations): its pages lead back to /welcome. ADMIN_PANEL_OPEN=1 opens it.
export ADMIN_PANEL_OPEN="${ADMIN_PANEL_OPEN:-0}"
export PGLITE_DATA_DIR="$ROOT/data/pglite" LOCAL_LICENSE_DIR="$ROOT/data" PORT="${PORT:-3000}" HOSTNAME=0.0.0.0 NODE_ENV=production
backup() {
  mkdir -p data/backups
  (cd data && tar -czf "backups/spir-local-$(date +%F-%H%M).tar.gz" $(ls -A | grep -E '^(pglite|\.lan-hub-key|\.auth-secret|\.local-install-id|\.local-license\.json)$'))
  ls -1t data/backups/spir-local-*.tar.gz | tail -n +11 | xargs -r rm --
}
if [ -d data/pglite ]; then
  if ! "$NODE" app/check-local-db.mjs "$PGLITE_DATA_DIR"; then
    latest="$(ls -1t data/backups/spir-local-*.tar.gz 2>/dev/null | head -1)"
    [ -n "$latest" ] || { echo "The database is damaged and there is no backup in data/backups — contact support."; exit 1; }
    mv data/pglite "data/pglite.damaged-$(date +%F-%H%M)"; tar -xzf "$latest" -C data pglite
    echo "Restored the database from $latest"
  fi
  backup
fi
echo; echo "  Spir Supply Manager:  http://localhost:$PORT/welcome"; echo "  Local network hub key: $LAN_HUB_KEY"; echo
exec "$NODE" app/server.js
