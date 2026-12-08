#!/usr/bin/env bash
# Nightly backup of the archive (iph-archive-backup.timer, at BACKUP_TIME). By hand:  sudo iph-archive-backup
#
# On the server ($BACKUP_DIR):
#   db/       database dump every night            (kept KEEP_DAYS)
#   files/    a full copy of the uploaded files every night; files that did not change are
#             shared with the night before, so each night only costs the space of NEW files
#                                                   (kept KEEP_LOCAL_FILES_DAYS)
#   secrets/  server settings and keys (.env, certificate login, nginx site)   (kept KEEP_DAYS)
# Then the same is copied to the encrypted backup USB if it is plugged in (kept KEEP_USB_DAYS).
# The result is written to $BACKUP_STATUS and shown at every SSH login.
#
# Restore: see README.md, "Restore from a backup".
set -euo pipefail
if [ -f /etc/iph-archive/settings.sh ]; then . /etc/iph-archive/settings.sh
else . "$(dirname "$(readlink -f "$0")")/settings.sh"; fi
[ "$(id -u)" -eq 0 ] || { echo "run with sudo" >&2; exit 1; }
# defaults, in case an older settings.sh is installed
: "${KEEP_LOCAL_FILES_DAYS:=7}" "${KEEP_USB_DAYS:=90}" "${USB_CONF:=$CONF_DIR/usb.conf}" "${USB_KEY:=$CONF_DIR/usb.key}"
: "${USB_MOUNT:=/mnt/iph-backup-usb}" "${BACKUP_STATUS:=$BACKUP_DIR/status.txt}"

stamp=$(date +%Y%m%d_%H%M)
mkdir -p "$BACKUP_DIR"/{db,files,secrets}; chmod 700 "$BACKUP_DIR"
log="$BACKUP_DIR/backup-log.txt"
say() { echo "$(date '+%Y-%m-%d %H:%M:%S')  $*" | tee -a "$log"; }
usb_mapper=""; usb_result="no backup USB set up yet (run 5-usb-setup.sh)"

cleanup() {
  if mountpoint -q "$USB_MOUNT" 2>/dev/null; then sync; umount "$USB_MOUNT" || true; fi
  [ -n "$usb_mapper" ] && [ -e "/dev/mapper/$usb_mapper" ] && cryptsetup close "$usb_mapper" || true
}
fail() {
  say "Backup FAILED (line $1)"
  echo "FAILED $(date '+%Y-%m-%d %H:%M') - see $log" > "$BACKUP_STATUS"
  cleanup
}
trap 'fail $LINENO' ERR
trap cleanup EXIT

# Delete dated entries (names containing YYYYMMDD_HHMM) older than N days, always keeping the newest.
prune() { # dir pattern days
  local dir="$1" pat="$2" days="$3" cutoff newest e name
  cutoff=$(date -d "-$days days" +%Y%m%d_%H%M)
  newest=$(ls -1d "$dir"/$pat 2>/dev/null | sort | tail -1 || true)
  for e in "$dir"/$pat; do
    [ -e "$e" ] || continue
    [ "$e" = "$newest" ] && continue
    name=$(basename "$e" | grep -oE '[0-9]{8}_[0-9]{4}' | head -1 || true)
    [ -n "$name" ] && [[ "$name" < "$cutoff" ]] && rm -rf "$e"
  done
  return 0
}

# Copy uploads to a dated snapshot; unchanged files are hard links to the previous snapshot.
snapshot_files() { # source target_parent
  local prev; prev=$(ls -1d "$2"/2* 2>/dev/null | sort | tail -1 || true)
  rsync -a --delete ${prev:+--link-dest="$prev"} "$1/" "$2/$stamp/"
}

# ---------- 1. on the server ----------
db="$BACKUP_DIR/db/archive_db_$stamp.dump"
sudo -u postgres pg_dump -Fc "$DB_NAME" > "$db.part" && mv "$db.part" "$db"
say "Database saved: $(basename "$db") ($(du -h "$db" | cut -f1))"

snapshot_files "$UPLOAD_DIR" "$BACKUP_DIR/files"
say "Files saved: files/$stamp ($(find "$UPLOAD_DIR" -type f | wc -l) files, $(du -sh "$UPLOAD_DIR" | cut -f1))"

# keys and settings (NOT the USB key: that must never be on the USB itself)
sec="$BACKUP_DIR/secrets/secrets_$stamp.tar"
( umask 077; tar -cf "$sec" -C / --ignore-failed-read \
    "${APP_DIR#/}/server/.env" \
    "${CONF_DIR#/}/acme-dns.env" "${CONF_DIR#/}/settings.local.sh" \
    "${NGINX_SITE#/}" etc/letsencrypt 2>/dev/null ) || true
[ -s "$sec" ] && say "Settings and keys saved: secrets/$(basename "$sec")"

prune "$BACKUP_DIR/db" 'archive_db_*.dump' "$KEEP_DAYS"
prune "$BACKUP_DIR/secrets" 'secrets_*.tar' "$KEEP_DAYS"
prune "$BACKUP_DIR/files" '2*' "$KEEP_LOCAL_FILES_DAYS"
prune "$BACKUP_DIR" 'archive_*' "$KEEP_DAYS"     # files from the first version of this script

# ---------- 2. on the backup USB ----------
if [ -s "$USB_CONF" ] && [ -f "$USB_KEY" ]; then
  usb_result="backup USB NOT CONNECTED: plug it in"
  while read -r -u 3 uuid label; do
    [ -n "$uuid" ] || continue
    dev="/dev/disk/by-uuid/$uuid"
    [ -e "$dev" ] || continue
    usb_mapper="iph-backup-usb"
    [ -e "/dev/mapper/$usb_mapper" ] || cryptsetup open --key-file "$USB_KEY" "$dev" "$usb_mapper"
    mkdir -p "$USB_MOUNT"
    mountpoint -q "$USB_MOUNT" || mount "/dev/mapper/$usb_mapper" "$USB_MOUNT"
    dest="$USB_MOUNT/iph-archive"
    mkdir -p "$dest"/{db,files,secrets}
    rsync -a "$BACKUP_DIR/db/" "$dest/db/"
    rsync -a "$BACKUP_DIR/secrets/" "$dest/secrets/"
    snapshot_files "$UPLOAD_DIR" "$dest/files"
    prune "$dest/db" 'archive_db_*.dump' "$KEEP_USB_DAYS"
    prune "$dest/secrets" 'secrets_*.tar' "$KEEP_USB_DAYS"
    prune "$dest/files" '2*' "$KEEP_USB_DAYS"
    echo "Last backup: $(date '+%Y-%m-%d %H:%M')  from $(hostname)" > "$dest/LAST-BACKUP.txt"
    sync
    free=$(df -h "$USB_MOUNT" | awk 'NR==2{print $4 " free of " $2}')
    pct=$(df "$USB_MOUNT" | awk 'NR==2{print $5}' | tr -d %)
    usb_result="copied to backup USB ${label:-$uuid} ($free)"
    [ "${pct:-0}" -ge 85 ] && usb_result="$usb_result - USB ALMOST FULL (${pct}%)"
    date '+%Y-%m-%d %H:%M' > "$BACKUP_DIR/usb-last-ok.txt"
    cleanup; usb_mapper=""
    break
  done 3< "$USB_CONF"
fi
say "USB: $usb_result"

echo "OK $(date '+%Y-%m-%d %H:%M') - $usb_result" > "$BACKUP_STATUS"
say "Backup finished OK"
