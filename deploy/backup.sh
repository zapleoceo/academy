#!/usr/bin/env bash
# Ночная копия базы академии. Ставится в cron рядом с sim-backup.sh; дерево /var/backups/vera забирает NAS.
# Восстановление описано в deploy/README.md.
set -euo pipefail
DEST=${DEST:-/var/backups/vera}
KEEP_DAILY_DAYS=${KEEP_DAILY_DAYS:-2}
OUT="$DEST/academy/daily/$(date +%F)"
mkdir -p "$OUT"
# Копию делает сам SQLite, поэтому она целая даже во время записи; academy.backup проверяет её integrity_check.
docker exec academy-api python -m academy.backup /data/backup.db
docker cp -q academy-api:/data/backup.db "$OUT/academy.db"
docker exec academy-api rm /data/backup.db
( cd "$OUT" && sha256sum academy.db > SHA256SUMS )
chgrp -R verabackup "$DEST/academy" 2>/dev/null || true
chmod -R g+rX,o-rwx "$DEST/academy"
find "$DEST/academy/daily" -maxdepth 1 -type d -name "20*" -mtime +"$KEEP_DAILY_DAYS" -exec rm -rf {} +
echo "[$(date)] academy backup done: $OUT"
