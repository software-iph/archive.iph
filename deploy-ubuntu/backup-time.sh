#!/usr/bin/env bash
# Changes the time of the daily backup (24-hour clock, server's local time).
#   sudo bash backup-time.sh            # shows the current time, time zone and the next backup
#   sudo bash backup-time.sh 12:30      # every day at 12:30 (half past noon)
#   sudo bash backup-time.sh 04:40      # every day at 04:40 in the morning
# The archive keeps running during the backup.
set -euo pipefail
. "$(dirname "$0")/settings.sh"
need_root "$@"
TIMER=/etc/systemd/system/iph-archive-backup.timer
NEW="${1:-}"

[ -f "$TIMER" ] || die "backup timer not installed: run 2-services.sh first"

if [ -n "$NEW" ]; then
  [[ "$NEW" =~ ^([01]?[0-9]|2[0-3]):[0-5][0-9]$ ]] || die "use HH:MM, 24-hour clock, e.g. 12:30 or 04:40"
  NEW=$(printf '%02d:%s' "$((10#${NEW%%:*}))" "${NEW##*:}")
  sed -i -E "s/^OnCalendar=.*/OnCalendar=*-*-* $NEW:00/" "$TIMER"
  # remember it, so re-running 2-services.sh keeps this time
  mkdir -p "$CONF_DIR"; touch "$CONF_DIR/settings.local.sh"
  sed -i '/^BACKUP_TIME=/d' "$CONF_DIR/settings.local.sh"
  echo "BACKUP_TIME=\"$NEW\"" >> "$CONF_DIR/settings.local.sh"
  systemctl daemon-reload
  systemctl restart iph-archive-backup.timer
  ok "backup time set to $NEW every day"
fi

tz=$(timedatectl show -p Timezone --value 2>/dev/null || cat /etc/timezone 2>/dev/null || echo "?")
echo "  server clock now:  $(date '+%Y-%m-%d %H:%M')  (time zone: $tz)"
if [ "$tz" = "Etc/UTC" ] || [ "$tz" = "UTC" ]; then
  warn "the server runs on UTC time, so the times above are UTC, not Libya time."
  echo "       For Libya time run:  sudo timedatectl set-timezone Africa/Tripoli   (then run this script again)"
fi
echo "  backup time:       $(grep -oP '^OnCalendar=\*-\*-\* \K[0-9:]+' "$TIMER" | cut -c1-5) every day"
echo "  next backup:       $(systemctl show iph-archive-backup.timer -p NextElapseUSecRealtime --value 2>/dev/null || echo '?')"
echo "  last result:       $(cat "$BACKUP_STATUS" 2>/dev/null || echo 'not run yet')"
