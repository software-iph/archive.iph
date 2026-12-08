#!/usr/bin/env bash
# Shown at every SSH login (installed as /etc/update-motd.d/99-iph-archive-backup).
# Warns when the nightly archive backup failed, is old, or the backup USB is not plugged in.
[ -f /etc/iph-archive/settings.sh ] && . /etc/iph-archive/settings.sh 2>/dev/null
BACKUP_DIR="${BACKUP_DIR:-/var/backups/iph-archive}"
STATUS="${BACKUP_STATUS:-$BACKUP_DIR/status.txt}"
USB_CONF="${USB_CONF:-/etc/iph-archive/usb.conf}"
red=$'\e[1;31m'; yellow=$'\e[1;33m'; green=$'\e[32m'; off=$'\e[0m'

hours_since() { # "YYYY-MM-DD HH:MM" -> whole hours ago (empty if unknown)
  local t; t=$(date -d "$1" +%s 2>/dev/null) || return 0
  echo $(( ($(date +%s) - t) / 3600 ))
}

echo
if [ ! -f "$STATUS" ]; then
  echo "${yellow}  Archive backup: has not run yet.${off}"
  exit 0
fi
line=$(head -1 "$STATUS")
when=$(echo "$line" | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}' | head -1)
age=$(hours_since "$when")
case "$line" in
  FAILED*) echo "${red}  !! Archive backup FAILED on $when. Check: sudo tail -20 $BACKUP_DIR/backup-log.txt${off}" ;;
  *) if [ -n "$age" ] && [ "$age" -gt 36 ]; then
       echo "${red}  !! No archive backup for $age hours (last: $when). Check: systemctl status iph-archive-backup.timer${off}"
     else
       echo "${green}  Archive backup OK: $when${off}"
     fi ;;
esac
if [ -s "$USB_CONF" ]; then
  usb_last=$(cat "$BACKUP_DIR/usb-last-ok.txt" 2>/dev/null)
  usb_age=$(hours_since "$usb_last")
  if [ -z "$usb_last" ] || { [ -n "$usb_age" ] && [ "$usb_age" -gt 48 ]; }; then
    echo "${yellow}  !! Backup USB: last copy ${usb_last:-never}. Plug the backup USB into the server.${off}"
  else
    echo "${green}  Backup USB: last copy $usb_last${off}"
  fi
  echo "$line" | grep -q "ALMOST FULL" && echo "${yellow}  !! Backup USB is almost full: use a bigger one or lower KEEP_USB_DAYS.${off}"
else
  echo "${yellow}  !! No backup USB set up. Run: sudo bash /opt/iph/archive/deploy-ubuntu/5-usb-setup.sh${off}"
fi
echo
exit 0
