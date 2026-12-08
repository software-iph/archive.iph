#!/usr/bin/env bash
# Settings for the Ubuntu server kit. Every script loads this file.
# Server-only changes go in /etc/iph-archive/settings.local.sh (not in GitHub).

SERVER_IP="172.18.75.33"
PUBLIC_HOST="archive.iph-ly.com"          # domain name of the archive (DNS A record -> SERVER_IP)
OTHER_NAMES="archive.iph.local"           # extra names that also open the archive

GIT_URL="https://github.com/software-iph/archive.iph.git"
GIT_BRANCH="main"

APP_USER="iph-archive"                     # Linux user that runs the archive (no login)
IPH_ROOT="/opt/iph"
APP_DIR="$IPH_ROOT/archive"                # code (git clone)
NODE_DIR="$IPH_ROOT/node"                  # private Node.js for the archive only (the asset app keeps its own)
NODE_MAJOR="22"
DATA_DIR="/var/lib/iph-archive"            # home of APP_USER
UPLOAD_DIR="$DATA_DIR/uploads"             # uploaded files and pictures
BACKUP_DIR="/var/backups/iph-archive"
KEEP_DAYS=30                               # database dumps and keys kept on the server
KEEP_LOCAL_FILES_DAYS=7                    # daily file snapshots kept on the server (unchanged files take no extra space)
CONF_DIR="/etc/iph-archive"

# Backup USB (encrypted). Prepared once with 5-usb-setup.sh; leave it plugged in.
USB_CONF="$CONF_DIR/usb.conf"              # IDs of the prepared USB disks (one per line)
USB_KEY="$CONF_DIR/usb.key"                # key that opens them on this server (root only)
USB_MOUNT="/mnt/iph-backup-usb"
KEEP_USB_DAYS=90                           # daily copies kept on the USB
BACKUP_TIME="02:00"                        # daily backup time (change with backup-time.sh)
BACKUP_STATUS="$BACKUP_DIR/status.txt"     # last result, shown at SSH login and by 0-check.sh

API_PORT=3002
DB_NAME="iph_archive_db"
DB_USER="iph_archive"

SERVICE="iph-archive"
NGINX_SITE="/etc/nginx/sites-available/iph-archive.conf"
NGINX_LINK="/etc/nginx/sites-enabled/iph-archive.conf"
ASSETS_PORT=5170                           # the IT asset app stays on this port
# Second https port, for networks whose firewall blocks 443 (the 10.x network).
# Set EXTRA_HTTPS_PORT="" to turn it off. Networks in EXTRA_HTTPS_NETS are sent there from http.
EXTRA_HTTPS_PORT=5001
EXTRA_HTTPS_NETS="10.0.0.0/8"

[ -f "$CONF_DIR/settings.local.sh" ] && . "$CONF_DIR/settings.local.sh"

# ---------- helpers ----------
c_ok=$'\e[32m'; c_warn=$'\e[33m'; c_err=$'\e[31m'; c_step=$'\e[36m'; c_off=$'\e[0m'
step() { echo; echo "${c_step}== $* ==${c_off}"; }
ok()   { echo "${c_ok}  OK${c_off}  $*"; }
warn() { echo "${c_warn}  !!${c_off}  $*"; }
die()  { echo "${c_err}  FAILED${c_off}  $*" >&2; exit 1; }

need_root() { [ "$(id -u)" -eq 0 ] || die "run with sudo:  sudo bash $0 $*"; }

# Run a command as the archive user, with the private Node.js first in PATH.
as_app() { sudo -u "$APP_USER" -H env "PATH=$NODE_DIR/bin:/usr/local/bin:/usr/bin:/bin" "$@"; }

# Value of KEY in server/.env (without quotes)
# (empty, not an error, when the key is missing: scripts run with "set -e -o pipefail")
env_get() { { grep -E "^\s*$1\s*=" "$APP_DIR/server/.env" 2>/dev/null || true; } | tail -1 | sed -E "s/^\s*$1\s*=\s*//; s/^[\"']//; s/[\"']\s*$//"; }

# Set KEY=VALUE in server/.env (replace or add)
env_set() {
  local f="$APP_DIR/server/.env" key="$1" val="$2"
  if grep -qE "^\s*#?\s*$key\s*=" "$f"; then
    local tmp; tmp=$(mktemp)
    awk -v k="$key" -v v="$val" '
      BEGIN { done = 0 }
      $0 ~ "^[ \t]*#?[ \t]*" k "[ \t]*=" { if (!done) { print k "=" v; done = 1 }; next }
      { print }' "$f" > "$tmp" && cat "$tmp" > "$f" && rm -f "$tmp"
  else
    echo "$key=$val" >> "$f"
  fi
}

wait_port() { # port seconds
  for _ in $(seq 1 "${2:-60}"); do ss -ltn "( sport = :$1 )" | grep -q LISTEN && return 0; sleep 1; done; return 1
}

# Installs the backup command, its settings copy and the SSH-login message from a kit folder.
install_backup_tools() { # kit_dir
  mkdir -p "$CONF_DIR"
  install -m 644 "$1/settings.sh" "$CONF_DIR/settings.sh"
  install -m 755 "$1/backup.sh" /usr/local/sbin/iph-archive-backup
  install -m 755 "$1/backup-motd.sh" /etc/update-motd.d/99-iph-archive-backup
}
