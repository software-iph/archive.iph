#!/usr/bin/env bash
# Empties the archive and keeps only the main admin account(s) (role ADMIN, with their password and authenticator).
#
# Deleted: every folder, record, uploaded file and picture, permission, the action log, and every other user.
# Kept:    main admin accounts, all settings (.env, Microsoft sign-in, https, backups on the server and USB).
#
#   sudo bash reset-data.sh              # shows what will be deleted, makes a backup, asks you to type DELETE
#
# A full backup is made first, so it can be undone with the restore steps in README.md.
set -euo pipefail
. "$(dirname "$0")/settings.sh"
need_root "$@"

psql_db() { sudo -u postgres psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -qtA "$@"; }
count() { psql_db -c "SELECT count(*) FROM \"$1\"${2:+ WHERE $2}"; }

step "what is in the archive now"
echo "  folders:      $(count ArchiveFolder)"
echo "  records:      $(count ArchiveRecord)"
echo "  files:        $(count ArchiveFile)  ($(du -sh "$UPLOAD_DIR" 2>/dev/null | cut -f1) in $UPLOAD_DIR)"
echo "  permissions:  $(count FolderPermission)"
echo "  log entries:  $(count ArchiveLog)"
echo "  users:        $(count User "role <> 'ADMIN'")  (deleted)"
echo "  main admins:  $(count User "role = 'ADMIN'")  (kept):"
psql_db -c "SELECT '    ' || email || '  ' || coalesce(name, '') FROM \"User\" WHERE role = 'ADMIN' ORDER BY id"
[ "$(count User "role = 'ADMIN'")" -gt 0 ] || die "there is no main admin: nothing would be left to sign in with"

echo
echo "${c_err}This deletes ALL folders, records, files, users and the log. Only the main admin(s) above stay.${c_off}"
read -rp "  Type DELETE to continue (anything else cancels): " answer
[ "$answer" = "DELETE" ] || { echo "  Cancelled. Nothing changed."; exit 0; }

step "1. backup first"
if [ -x /usr/local/sbin/iph-archive-backup ]; then
  /usr/local/sbin/iph-archive-backup || die "backup failed, nothing deleted. Check: sudo cat $BACKUP_DIR/backup-log.txt"
  ok "backup made ($BACKUP_DIR; and on the USB if one is plugged in)"
else
  die "backup command not installed (run 2-services.sh). Nothing deleted."
fi

step "2. delete"
systemctl stop "$SERVICE"
trap 'systemctl start "$SERVICE"' EXIT
psql_db <<'SQL'
BEGIN;
DELETE FROM "ArchiveFile";
DELETE FROM "ArchiveRecord";
DELETE FROM "FolderPermission";
UPDATE "ArchiveFolder" SET "parentId" = NULL;
DELETE FROM "ArchiveFolder";
DELETE FROM "ArchiveLog";
UPDATE "User" SET "createdById" = NULL WHERE role = 'ADMIN';
DELETE FROM "User" WHERE role <> 'ADMIN';
COMMIT;
SQL
ok "database emptied (main admins kept)"
if [ -d "$UPLOAD_DIR" ]; then
  find "$UPLOAD_DIR" -mindepth 1 -delete
  ok "uploaded files deleted ($UPLOAD_DIR is empty)"
fi

step "3. start the archive"
trap - EXIT
systemctl start "$SERVICE"
wait_port "$API_PORT" 60 && ok "archive running" || warn "archive did not start: journalctl -u $SERVICE -n 50"
echo "  folders: $(count ArchiveFolder)  records: $(count ArchiveRecord)  users: $(count User)  (all main admins)"
echo
echo "${c_ok}Done.${c_off} Sign in as the main admin and start again: create users, then folders."
