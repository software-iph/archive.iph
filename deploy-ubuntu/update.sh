#!/usr/bin/env bash
# Puts the newest archive code from GitHub on the server.
#   sudo bash update.sh               # backup, then update to the newest code
#   sudo bash update.sh <commit>      # go to a given commit (e.g. to go back one version)
# Database: new tables/columns are added. A change that would delete data is refused (nothing is lost).
set -euo pipefail
. "$(dirname "$0")/settings.sh"
need_root "$@"
TO="${1:-}"

step "backup first"
bash "$(dirname "$(readlink -f "$0")")/backup.sh" | tail -1

step "code"
before=$(as_app git -C "$APP_DIR" rev-parse --short HEAD)
as_app git -C "$APP_DIR" fetch --quiet origin
if [ -n "$TO" ]; then as_app git -C "$APP_DIR" reset --hard "$TO"
else as_app git -C "$APP_DIR" merge --ff-only "origin/$GIT_BRANCH"; fi
after=$(as_app git -C "$APP_DIR" rev-parse --short HEAD)
if [ "$before" = "$after" ]; then ok "already up to date ($after)"; else ok "$before -> $after"; fi

step "packages, tables, website"
cd "$APP_DIR/server"
as_app npm ci --no-audit --no-fund
as_app npx prisma db push --skip-generate
as_app npx prisma generate
cd "$APP_DIR/client"
as_app npm ci --no-audit --no-fund
as_app npm run build

step "restart"
# keep the kit's copy of the settings current for the backup job
install -m 644 "$APP_DIR/deploy-ubuntu/settings.sh" "$CONF_DIR/settings.sh"
systemctl restart "$SERVICE"
sleep 2
wait_port "$API_PORT" 60 || { journalctl -u "$SERVICE" -n 30 --no-pager; die "the archive did not start (log above). Go back:  sudo bash $0 $before"; }
ok "archive running ($after)"
