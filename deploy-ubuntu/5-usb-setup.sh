#!/usr/bin/env bash
# STEP 5 - prepares a USB disk for the nightly backup. Run once per USB disk.
#
#   sudo bash 5-usb-setup.sh            # lists the USB disks plugged in
#   sudo bash 5-usb-setup.sh /dev/sdb   # ERASES that USB and prepares it
#
# The USB is encrypted: someone who takes it cannot read the mail.
#  - This server opens it by itself with a key file ($USB_KEY), so the nightly backup needs nobody.
#  - You also get a PASSWORD, shown once: write it on paper and keep it in a safe place.
#    It opens the USB on another computer if this server is lost (see README "Restore").
# Leave the USB plugged in. Best: prepare two USB disks and swap them every week, keeping one away from the server.
set -euo pipefail
. "$(dirname "$0")/settings.sh"
need_root "$@"
DEV="${1:-}"

export DEBIAN_FRONTEND=noninteractive
missing=()
for pkg in cryptsetup rsync parted; do dpkg -s "$pkg" >/dev/null 2>&1 || missing+=("$pkg"); done
if [ ${#missing[@]} -gt 0 ]; then apt-get update -q; apt-get install -y -q "${missing[@]}"; fi
install_backup_tools "$(dirname "$(readlink -f "$0")")"

if [ -z "$DEV" ]; then
  step "USB disks plugged in"
  lsblk -dpno NAME,TRAN,SIZE,MODEL | awk '$2=="usb"{print "  " $0}' | grep . || warn "no USB disk found: plug one in and run again"
  echo
  echo "Then:  sudo bash $0 /dev/sdX     (the NAME from the list; everything on it is erased)"
  exit 0
fi

[ -b "$DEV" ] || die "$DEV is not a disk"
[ "$(lsblk -dno TYPE "$DEV")" = "disk" ] || die "$DEV is a partition; give the whole disk (e.g. /dev/sdb, not /dev/sdb1)"
[ "$(lsblk -dno TRAN "$DEV")" = "usb" ] || die "$DEV is not a USB disk (refused, to protect the server's own disks)"
root_disk=$(lsblk -no PKNAME "$(findmnt -no SOURCE /)" 2>/dev/null | head -1 || true)
[ "/dev/$root_disk" != "$DEV" ] || die "$DEV holds the system: refused"

step "This USB will be ERASED"
lsblk -po NAME,SIZE,FSTYPE,LABEL,MOUNTPOINT,MODEL "$DEV" | sed 's/^/  /'
echo
read -r -p "  Type the disk name ($DEV) to erase it, or anything else to stop: " answer
[ "$answer" = "$DEV" ] || die "stopped, nothing changed"

step "preparing"
# unmount anything on it
for p in $(lsblk -lnpo NAME "$DEV" | tail -n +2); do umount "$p" 2>/dev/null || true; done
wipefs -a -q "$DEV"
parted -s "$DEV" mklabel gpt mkpart iph-backup 1MiB 100%
partprobe "$DEV" 2>/dev/null || true; udevadm settle
PART=$(lsblk -lnpo NAME,TYPE "$DEV" | awk '$2=="part"{print $1; exit}')
[ -b "$PART" ] || die "partition not found on $DEV"

mkdir -p "$CONF_DIR"
if [ ! -f "$USB_KEY" ]; then
  ( umask 277; head -c 64 /dev/urandom > "$USB_KEY" )
  ok "new key file $USB_KEY (root only)"
fi
pass=$(openssl rand -base64 24 | tr -d '/+=' | cut -c1-24 | sed -E 's/(.{4})/\1-/g; s/-$//')
cryptsetup luksFormat --type luks2 --batch-mode "$PART" --key-file <(printf '%s' "$pass")
cryptsetup luksAddKey "$PART" "$USB_KEY" --key-file <(printf '%s' "$pass")
ok "encrypted (password + server key)"

n=$(( $(cat "$USB_CONF" 2>/dev/null | grep -c . || true) + 1 ))
label="IPH-BACKUP-$n"
cryptsetup open --key-file "$USB_KEY" "$PART" iph-backup-setup
mkfs.ext4 -q -L "$label" /dev/mapper/iph-backup-setup
cryptsetup close iph-backup-setup
uuid=$(cryptsetup luksUUID "$PART")
touch "$USB_CONF"; chmod 600 "$USB_CONF"
grep -q "^$uuid" "$USB_CONF" || echo "$uuid $label" >> "$USB_CONF"
ok "$label ready ($(lsblk -dno SIZE "$DEV"))"

echo
echo "${c_warn}=================================================================${c_off}"
echo "${c_warn}  PASSWORD of USB $label (shown only now):${c_off}"
echo
echo "      $pass"
echo
echo "${c_warn}  Write it on paper, mark it \"$label\", keep it in a safe place.${c_off}"
echo "${c_warn}  Without it, this USB cannot be opened if the server is lost.${c_off}"
echo "${c_warn}  Stick a label \"$label\" on the USB itself.${c_off}"
echo "${c_warn}=================================================================${c_off}"
echo
read -r -p "  Press Enter when you have written it down... " _
clear 2>/dev/null || true

step "first copy to the USB (can take a while the first time)"
iph-archive-backup | tail -2
echo
echo "${c_ok}Done.${c_off} Leave the USB plugged in. Every day at ${BACKUP_TIME:-02:00} the backup is copied to it."
echo "Check any time:  sudo bash $(dirname "$(readlink -f "$0")")/0-check.sh   (also shown at every SSH login)"
