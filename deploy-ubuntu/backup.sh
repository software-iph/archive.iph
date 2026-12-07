#!/usr/bin/env bash
# Backup of the archive: database (pg_dump) + uploaded files. Old backups are deleted after KEEP_DAYS.
# Runs every night (iph-archive-backup.timer). By hand:  sudo iph-archive-backup
# Restore on a new server:  1-install.sh --restore-db <file.dump> --restore-uploads <file.tar.gz>
set -euo pipefail
if [ -f /etc/iph-archive/settings.sh ]; then . /etc/iph-archive/settings.sh
else . "$(dirname "$(readlink -f "$0")")/settings.sh"; fi
[ "$(id -u)" -eq 0 ] || { echo "run with sudo" >&2; exit 1; }

stamp=$(date +%Y%m%d_%H%M)
mkdir -p "$BACKUP_DIR"; chmod 700 "$BACKUP_DIR"
log="$BACKUP_DIR/backup-log.txt"
say() { echo "$(date '+%Y-%m-%d %H:%M:%S')  $*" | tee -a "$log"; }
trap 'say "Backup FAILED"' ERR

db="$BACKUP_DIR/archive_db_$stamp.dump"
sudo -u postgres pg_dump -Fc "$DB_NAME" > "$db.part" && mv "$db.part" "$db"
say "Database saved: $(basename "$db") ($(du -h "$db" | cut -f1))"

files="$BACKUP_DIR/archive_uploads_$stamp.tar.gz"
tar -czf "$files.part" -C "$UPLOAD_DIR" . && mv "$files.part" "$files"
say "Files saved: $(basename "$files") ($(find "$UPLOAD_DIR" -type f | wc -l) files, $(du -h "$files" | cut -f1))"

find "$BACKUP_DIR" -maxdepth 1 -name 'archive_*' -mtime +"$KEEP_DAYS" -delete
say "Backup finished OK"
