#!/usr/bin/env bash
# Backup of the local copy's own data: the admin panel's database (.pglite-data) and the keys made by
# start-local (.lan-hub-key, .auth-secret), into backups/spir-local-YYYY-MM-DD-HHMM.tar.gz — the last
# 10 are kept. start-local makes one at every start (after checking the database opens).
# The stations' data lives in each computer's browser: back it up from «محطة المزامنة» ← «النسخ الاحتياطي».
set -e
cd "$(dirname "$0")/.."
mkdir -p backups
items=()
for f in .pglite-data .lan-hub-key .auth-secret; do [ -e "$f" ] && items+=("$f"); done
[ ${#items[@]} -gt 0 ] || { echo "لا شيء للنسخ بعد."; exit 0; }
out="backups/spir-local-$(date +%F-%H%M).tar.gz"
tar -czf "$out" "${items[@]}"
ls -1t backups/spir-local-*.tar.gz 2>/dev/null | tail -n +11 | xargs -r rm -f
echo "حُفظت النسخة: $out (تُحفظ آخر 10 نسخ) — انسخ مجلد backups إلى قرص خارجي من حين لآخر."
