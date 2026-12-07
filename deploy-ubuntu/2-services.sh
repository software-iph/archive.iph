#!/usr/bin/env bash
# STEP 2 - makes the archive a service: it starts by itself when the server boots
# (for example after a power cut) and restarts by itself if it crashes.
# Also adds a nightly backup (02:00, kept $KEEP_DAYS days; runs at boot if the PC was off at 02:00).
#   sudo bash 2-services.sh
# Undo:  sudo systemctl disable --now iph-archive iph-archive-backup.timer
#        sudo rm /etc/systemd/system/iph-archive*.service /etc/systemd/system/iph-archive-backup.timer
set -euo pipefail
. "$(dirname "$0")/settings.sh"
need_root "$@"
KIT=$(dirname "$(readlink -f "$0")")
[ -f "$APP_DIR/server/.env" ] || die "run 1-install.sh first"

step "archive service ($SERVICE)"
cat > "/etc/systemd/system/$SERVICE.service" <<EOF
[Unit]
Description=IPH Archive server (API on 127.0.0.1:$API_PORT)
After=network-online.target postgresql.service
Wants=network-online.target postgresql.service
# keep retrying (e.g. while the database is still starting at boot)
StartLimitIntervalSec=0

[Service]
Type=simple
User=$APP_USER
Group=$APP_USER
WorkingDirectory=$APP_DIR/server
Environment=PATH=$NODE_DIR/bin:/usr/local/bin:/usr/bin:/bin
ExecStart=$APP_DIR/server/node_modules/.bin/tsx src/index.ts
Restart=always
RestartSec=5
# safety: the service cannot change the system
NoNewPrivileges=yes
ProtectSystem=full
ProtectHome=yes
PrivateTmp=yes
ReadWritePaths=$DATA_DIR $APP_DIR

[Install]
WantedBy=multi-user.target
EOF
ok "/etc/systemd/system/$SERVICE.service"

step "nightly backup"
install -m 755 "$KIT/backup.sh" /usr/local/sbin/iph-archive-backup
cat > /etc/systemd/system/iph-archive-backup.service <<EOF
[Unit]
Description=IPH Archive backup (database + uploaded files)
After=postgresql.service

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/iph-archive-backup
EOF
cat > /etc/systemd/system/iph-archive-backup.timer <<EOF
[Unit]
Description=IPH Archive backup every night

[Timer]
OnCalendar=*-*-* 02:00:00
Persistent=true

[Install]
WantedBy=timers.target
EOF
# the backup script reads the settings from here
install -m 644 "$KIT/settings.sh" "$CONF_DIR/settings.sh"
ok "backup at 02:00 into $BACKUP_DIR (kept $KEEP_DAYS days)"

step "start on boot"
systemctl daemon-reload
systemctl enable postgresql nginx "$SERVICE" iph-archive-backup.timer >/dev/null 2>&1
systemctl restart "$SERVICE"
systemctl start iph-archive-backup.timer
if wait_port "$API_PORT" 60; then ok "archive API is running on 127.0.0.1:$API_PORT"
else
  journalctl -u "$SERVICE" -n 30 --no-pager
  die "the archive did not start (log above)"
fi
for s in postgresql nginx "$SERVICE" iph-archive-backup.timer; do
  printf "  %-26s running: %-8s on boot: %s\n" "$s" "$(systemctl is-active $s)" "$(systemctl is-enabled $s)"
done

# The asset app: make sure it also starts on boot (only if it is a service that is not enabled)
for u in $(systemctl list-units --type=service --state=running --no-legend --plain | awk '{print $1}' | grep -iE "asset|inventory|iph" | grep -v "^$SERVICE"); do
  if [ "$(systemctl is-enabled "$u" 2>/dev/null)" = "disabled" ]; then
    systemctl enable "$u" >/dev/null 2>&1 && ok "also enabled on boot: $u"
  else ok "$u: on boot = $(systemctl is-enabled "$u" 2>/dev/null)"; fi
done

echo
echo "${c_ok}Done.${c_off} Logs:  journalctl -u $SERVICE -f"
echo "Next:  sudo bash $KIT/3-nginx.sh"
