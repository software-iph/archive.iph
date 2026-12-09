# Ubuntu server kit (172.18.75.33)

| Address | Opens |
|---|---|
| **http://172.18.75.33** | Mail archive |
| **http://archive.iph-ly.com** | Mail archive |
| **http://172.18.75.33:5170** | IT asset app (not changed) |

Everything starts by itself when the server boots (after a power cut too) and restarts if it crashes.

| Part | Where |
|---|---|
| Code | `/opt/iph/archive` (git clone) |
| Node.js 22 for the archive only | `/opt/iph/node` (the asset app's Node.js is not touched) |
| Settings and secrets | `/opt/iph/archive/server/.env` (readable only by the `iph-archive` user) |
| Uploaded files and pictures | `/var/lib/iph-archive/uploads` |
| Database | PostgreSQL `iph_archive_db`, user `iph_archive` |
| Daily backups (time: `backup-time.sh`) | `/var/backups/iph-archive` + encrypted backup USB |
| Service | `iph-archive` (logs: `journalctl -u iph-archive -f`) |

---

## Install (in the SSH window, about 10 minutes)

```bash
# get the code (the kit comes with it)
sudo mkdir -p /opt/iph && cd /opt/iph
sudo git clone https://github.com/software-iph/archive.iph.git archive-kit
cd archive-kit/deploy-ubuntu

sudo bash 0-check.sh          # read only: shows what is on the server
sudo bash 1-install.sh        # packages, Node.js, database, code, website
#   create the first main admin (command printed at the end of step 1)
sudo bash 2-services.sh       # service + start on boot + nightly backup
sudo bash 3-nginx.sh --dry-run  # shows what will change in nginx
sudo bash 3-nginx.sh          # port 80 -> archive (assets stays on 5170)
```

Then open http://172.18.75.33 and http://172.18.75.33:5170.
After the first install you can delete `/opt/iph/archive-kit`: the same kit is in `/opt/iph/archive/deploy-ubuntu`.

**With old data** (database and files from a backup), step 1 becomes:
```bash
sudo bash 1-install.sh --restore-db /path/archive_db.dump --restore-uploads /path/uploads
```

## Every day

| Task | Command |
|---|---|
| Status | `sudo bash /opt/iph/archive/deploy-ubuntu/0-check.sh` |
| New version from GitHub | `sudo bash /opt/iph/archive/deploy-ubuntu/update.sh` |
| Go back to a version | `sudo bash /opt/iph/archive/deploy-ubuntu/update.sh <commit>` |
| Backup now | `sudo iph-archive-backup` |
| Backup status | shown at SSH login; or `sudo cat /var/backups/iph-archive/backup-log.txt` |
| Restart the archive | `sudo systemctl restart iph-archive` |
| Logs | `journalctl -u iph-archive -n 100` |
| Microsoft sign-in (on / off) | `sudo bash /opt/iph/archive/deploy-ubuntu/6-microsoft.sh` (`--off`) |
| Undo the nginx change | `sudo bash /opt/iph/archive/deploy-ubuntu/3-nginx.sh --undo` |

## Backup

Every day at the backup time (or at the next boot if the server was off). The archive keeps running during the backup.
Change the time: `sudo bash /opt/iph/archive/deploy-ubuntu/backup-time.sh 04:40` (24-hour clock).

| What | On the server (`/var/backups/iph-archive`) | On the backup USB |
|---|---|---|
| Database | `db/`, 30 days | 90 days |
| Uploaded files and pictures | `files/<date>/`, 7 days | 90 days |
| Settings and keys (`.env`, certificate login, nginx) | `secrets/`, 30 days | 90 days |

Every night is a full copy, but files that did not change are shared with the night before,
so each night only uses the space of the NEW files.
The result is shown at every SSH login (green = OK, yellow/red = act).

### Backup USB (do this once)

1. Plug a USB disk into the server (64 GB or more; a USB hard disk is better than a stick).
2. `sudo bash /opt/iph/archive/deploy-ubuntu/5-usb-setup.sh` lists the USB disks.
3. `sudo bash /opt/iph/archive/deploy-ubuntu/5-usb-setup.sh /dev/sdX` **erases** it and prepares it.
4. It shows a **password once**: write it on paper, keep it in a safe place (not next to the server).
5. Leave the USB plugged in.

The USB is encrypted: if it is lost or stolen, nobody can read the mail.
This server opens it by itself every night with a key file; the paper password opens it anywhere else.

**Best practice:** prepare two USB disks (run step 3 for each). Every week swap them and keep the other one
away from the server (another office or a safe). Then a fire, theft or virus on the server cannot reach both.

### Restore from a backup (server lost)

On a new Ubuntu server with the USB plugged in:
```bash
sudo apt install -y cryptsetup
sudo cryptsetup open /dev/sdX1 usb          # asks for the paper password
sudo mkdir -p /mnt/usb && sudo mount /dev/mapper/usb /mnt/usb
ls /mnt/usb/iph-archive/db /mnt/usb/iph-archive/files     # pick the newest date
mkdir -p ~/restore && cd ~/restore
sudo tar -xf /mnt/usb/iph-archive/secrets/secrets_<date>.tar      # old settings and keys

sudo mkdir -p /opt/iph && cd /opt/iph
sudo git clone https://github.com/software-iph/archive.iph.git archive-kit && cd archive-kit/deploy-ubuntu
sudo bash 1-install.sh   --restore-env ~/restore/opt/iph/archive/server/.env   --restore-db /mnt/usb/iph-archive/db/archive_db_<date>.dump   --restore-uploads /mnt/usb/iph-archive/files/<date>
sudo bash 2-services.sh && sudo bash 3-nginx.sh && sudo bash 4-https.sh
```
With the old `.env`, everyone signs in as before (same passwords, same authenticator app).
For https, also copy back `~/restore/etc/iph-archive/acme-dns.env` to `/etc/iph-archive/` before step 4:
then the ns.ly record does not need to change.

**Test this once a year** on a spare PC, so you know it works.

## HTTPS (step 4)

```bash
sudo bash /opt/iph/archive/deploy-ubuntu/4-https.sh    # run 1: shows ONE record to add at ns.ly
sudo bash /opt/iph/archive/deploy-ubuntu/4-https.sh    # run 2, after adding it: certificate + https on
```

`archive.iph-ly.com` points to a private address, so Let's Encrypt checks a DNS record instead of visiting the server.
acme-dns (auth.acme-dns.io) answers that check, so renewals (automatic, `certbot.timer`) need no work at ns.ly.
After step 4 every http address redirects to https://archive.iph-ly.com. Undo: `4-https.sh --undo`.

**Networks that block port 443 (the 10.x Wi-Fi):** the archive also answers on
**https://archive.iph-ly.com:5001** (same certificate, same app). Typing `http://172.18.75.33` or
`http://archive.iph-ly.com` from a 10.x address goes there automatically. A laptop that already opened the
normal address may jump straight to port 443 (the browser remembers https): on 10.x, use the `:5001` link
(bookmark it). Change the port or the networks in `settings.sh` (`EXTRA_HTTPS_PORT`, `EXTRA_HTTPS_NETS`).

## Sign in with Microsoft (step 6)

Who signs in how, once this is on:

| Account | Signs in with |
|---|---|
| Main admin (role "مدير النظام") | password + authenticator app, as before |
| Everyone else (folder owners and users) | the **الدخول بحساب Microsoft** button only (no archive password) |

A company account alone does not open the archive: the person must be added on the Users page first
(same email as their Microsoft account), then given folders.

**1. Register the app (someone with admin rights in Microsoft 365), at entra.microsoft.com:**
1. App registrations → New registration. Name `IPH Archive`, "Accounts in this organizational directory only".
   Redirect URI: platform **Web**, `https://archive.iph-ly.com/api/auth/microsoft/callback`.
2. Authentication → add a second Web redirect URI: `https://archive.iph-ly.com:5001/api/auth/microsoft/callback`.
3. Certificates & secrets → New client secret (24 months). Copy the **Value** (shown once). Note the expiry date.
4. API permissions: `User.Read` (delegated) is there by default.
   Optional, for searching company accounts on the Users page: Add a permission → Microsoft Graph →
   **Application** permissions → `User.Read.All`. Then **Grant admin consent**.
   Optional, for **invitation emails** (sent when a user is added): also the **Application** permission
   `Mail.Send`, then **Grant admin consent**, and a mailbox to send from (e.g. a shared mailbox `archive@iph-ly.com`).
   `Mail.Send` alone allows sending from ANY mailbox: in Exchange, limit the app to that one mailbox
   (Exchange admin → "RBAC for Applications" or an "Application Access Policy").
   Without it, the Users page shows the invitation text to copy into Teams/WhatsApp instead.
5. Optional: Enterprise applications → IPH Archive → Properties → "Assignment required" = Yes, then add the
   people or group who may use the archive.

**2. On the server:**
```bash
sudo bash /opt/iph/archive/deploy-ubuntu/6-microsoft.sh
```
It asks for the Directory (tenant) ID, the Application (client) ID, the secret (typing is hidden) and the
mailbox for invitations (`-` = none), tests them with Microsoft, saves them in `.env` and restarts the archive.

**Adding a person:** Users page → New user → search the name → Save. They get an email
"تمت إضافتك إلى أرشيف البريد" with the `:5001` link (opens from every company network, the 10.x Wi-Fi too; the normal address is listed under it), and press
«الدخول بحساب Microsoft». The «دعوة» button sends it again until their first sign-in.
Turn it off again: `6-microsoft.sh --off`. **Before the secret expires**: make a new one and run the script again.

## Forgot the admin password

```bash
cd /opt/iph/archive/server
sudo -u iph-archive -H env PATH=/opt/iph/node/bin:$PATH npm run reset-password             # lists admin emails
sudo -u iph-archive -H env PATH=/opt/iph/node/bin:$PATH npm run reset-password -- "email"  # asks for a new password
```
