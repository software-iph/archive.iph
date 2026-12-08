#!/usr/bin/env bash
# STEP 0 - read only. Shows what is on the server now. Changes nothing.
#   sudo bash 0-check.sh
# Run it again at any time as a status check.
. "$(dirname "$0")/settings.sh"
need_root

step "System"
. /etc/os-release; echo "  $PRETTY_NAME, $(nproc) CPU, $(free -h | awk '/Mem:/{print $2}') RAM"
df -h / | awk 'NR==2{print "  disk /: " $3 " used of " $2 " (" $5 ")"}'

step "Programs"
for p in git curl nginx psql node npm; do
  if command -v $p >/dev/null 2>&1; then
    case $p in
      nginx) v=$(nginx -v 2>&1) ;;
      psql)  v=$(psql --version) ;;
      *)     v=$($p --version 2>&1 | head -1) ;;
    esac
    ok "$p: $v  ($(command -v $p))"
  else warn "$p: not installed"; fi
done
[ -x "$NODE_DIR/bin/node" ] && ok "archive Node.js: $("$NODE_DIR/bin/node" --version) ($NODE_DIR)"
ls /usr/lib/postgresql 2>/dev/null | sed 's/^/  PostgreSQL versions installed: /'

step "Services (start by themselves after a restart = enabled)"
for s in nginx postgresql "$SERVICE" iph-archive-backup.timer; do
  printf "  %-26s running: %-8s on boot: %s\n" "$s" "$(systemctl is-active $s 2>/dev/null)" "$(systemctl is-enabled $s 2>/dev/null)"
done
echo "  other services that look like web apps:"
systemctl list-units --type=service --state=running --no-pager --no-legend 2>/dev/null \
  | grep -viE "nginx|postgres|$SERVICE|systemd|ssh|cron|dbus|snap|network|udev|journal|rsyslog|polkit|udisks|multipath|getty|unattended|fwupd|ModemManager|thermald|upower|irqbalance|accounts|packagekit|serial" \
  | awk '{print "    " $1}' | while read -r u; do printf "%-36s on boot: %s\n" "$u" "$(systemctl is-enabled ${u## } 2>/dev/null)"; done

step "Ports listening"
ss -ltnp | awk 'NR>1{print "  " $4 "  " $6}' | sort -u

step "nginx sites"
for f in /etc/nginx/sites-enabled/* /etc/nginx/conf.d/*.conf; do
  [ -e "$f" ] || continue
  echo "  $f -> $(readlink -f "$f")"
  grep -nE '^\s*(listen|server_name|root|proxy_pass)\b' "$(readlink -f "$f")" | sed 's/^/      /'
done
grep -nE '^\s*listen\b' /etc/nginx/nginx.conf | sed 's/^/  nginx.conf: /'

step "Firewall"
ufw status 2>/dev/null | head -1 | sed 's/^/  /'

step "Backup"
if [ -x /etc/update-motd.d/99-iph-archive-backup ]; then /etc/update-motd.d/99-iph-archive-backup | grep .
else warn "backup not installed (run 2-services.sh)"; fi
[ -d "$BACKUP_DIR" ] && echo "  on the server: $(du -sh "$BACKUP_DIR" 2>/dev/null | cut -f1) in $BACKUP_DIR"

step "Web pages"
for u in "http://127.0.0.1/" "http://127.0.0.1:$ASSETS_PORT/"; do
  t=$(curl -s -m 5 "$u" | grep -io '<title>[^<]*' | head -1 | sed 's/<title>//I')
  code=$(curl -s -m 5 -o /dev/null -w '%{http_code}' "$u")
  echo "  $u -> $code  ${t:-(no title)}"
done
if [ -n "${EXTRA_HTTPS_PORT:-}" ] && [ -f "/etc/letsencrypt/live/$PUBLIC_HOST/fullchain.pem" ]; then
  for port in 443 "$EXTRA_HTTPS_PORT"; do
    echo "  https://$PUBLIC_HOST:$port/ -> $(curl -s -m 5 -o /dev/null -w '%{http_code}' --resolve "$PUBLIC_HOST:$port:127.0.0.1" "https://$PUBLIC_HOST:$port/")"
  done
fi
[ -f "$APP_DIR/server/.env" ] && ok "archive installed in $APP_DIR" || warn "archive not installed yet"
code=$(curl -s -m 5 -o /dev/null -w '%{http_code}' "http://127.0.0.1:$API_PORT/api/" 2>/dev/null || true)
[ "$code" != "000" ] && ok "archive API answers on 127.0.0.1:$API_PORT" || warn "archive API not running on 127.0.0.1:$API_PORT"
echo
