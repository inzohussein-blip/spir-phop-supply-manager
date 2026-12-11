#!/usr/bin/env bash
# Runs Spir Supply Manager on one of the company's own computers, with no internet needed:
# the full admin panel (its data in .pglite-data on this computer) and the stations, and the
# company's «خادم الشبكة المحلية» — its other computers open http://<this computer's IP>:3000 and
# sync through it with the key printed below («محطة المزامنة»).
set -e
cd "$(dirname "$0")/.."
# The full admin panel is not used (only the stations): shown as «قريباً», its pages lead back to
# /welcome. Set ADMIN_PANEL_OPEN=1 before starting to open it again. (Before the build: the welcome
# page's card reads it then.) The API routes — sync, the local network hub, licenses — are not affected.
export ADMIN_PANEL_OPEN="${ADMIN_PANEL_OPEN:-0}"
[ -d node_modules ] || npm ci
# Built again when the copy was built with another panel setting (the welcome page's card is fixed at
# build time): a copy built before ADMIN_PANEL_OPEN was set here takes «قريباً» at its next start.
BUILT_WITH="panel=$ADMIN_PANEL_OPEN"
if [ ! -f .next/BUILD_ID ] || [ "$(cat .next/.local-build-env 2>/dev/null)" != "$BUILT_WITH" ]; then
  npm run build && echo "$BUILT_WITH" > .next/.local-build-env
fi
[ -f .lan-hub-key ] || node -e "console.log(require('crypto').randomBytes(9).toString('base64url'))" > .lan-hub-key
[ -f .auth-secret ] || node -e "console.log(require('crypto').randomBytes(32).toString('hex'))" > .auth-secret
export LAN_HUB_KEY="$(cat .lan-hub-key)"
export AUTH_SECRET="${AUTH_SECRET:-$(cat .auth-secret)}"
export PGLITE_DATA_DIR="${PGLITE_DATA_DIR:-$PWD/.pglite-data}"
# The local admin panel's database: checked before starting — a damaged one (the program killed while
# writing, a power cut) is replaced by the latest backup, the damaged folder kept beside it — then
# backed up at every start (the last 10 kept, in backups/).
if [ -d .pglite-data ] && ! node scripts/check-local-db.mjs .pglite-data; then
  latest="$(ls -1t backups/spir-local-*.tar.gz 2>/dev/null | head -1)"
  if [ -n "$latest" ]; then
    broken=".pglite-data.damaged-$(date +%F-%H%M)"
    mv .pglite-data "$broken"
    tar -xzf "$latest" .pglite-data
    echo "استُعيدت قاعدة النسخة المحلية من آخر نسخة: $latest (القاعدة التالفة في $broken)."
  else
    echo "قاعدة النسخة المحلية تالفة ولا توجد نسخة احتياطية في backups/ — تواصل مع الدعم قبل المتابعة."
    exit 1
  fi
fi
[ -d .pglite-data ] && { bash scripts/backup-local.sh || true; }
echo "مفتاح خادم الشبكة المحلية: $LAN_HUB_KEY"
exec npx next start -H 0.0.0.0 -p "${PORT:-3000}"
