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
| Nightly backups (02:00, kept 30 days) | `/var/backups/iph-archive` |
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
| Restart the archive | `sudo systemctl restart iph-archive` |
| Logs | `journalctl -u iph-archive -n 100` |
| Undo the nginx change | `sudo bash /opt/iph/archive/deploy-ubuntu/3-nginx.sh --undo` |

**Copy the backups off the server** (another PC or a NAS): a backup on the same disk is lost with the disk.

## HTTPS (step 4)

```bash
sudo bash /opt/iph/archive/deploy-ubuntu/4-https.sh    # run 1: shows ONE record to add at ns.ly
sudo bash /opt/iph/archive/deploy-ubuntu/4-https.sh    # run 2, after adding it: certificate + https on
```

`archive.iph-ly.com` points to a private address, so Let's Encrypt checks a DNS record instead of visiting the server.
acme-dns (auth.acme-dns.io) answers that check, so renewals (automatic, `certbot.timer`) need no work at ns.ly.
After step 4 every http address redirects to https://archive.iph-ly.com. Undo: `4-https.sh --undo`.

## Forgot the admin password

```bash
cd /opt/iph/archive/server
sudo -u iph-archive -H env PATH=/opt/iph/node/bin:$PATH npm run reset-password             # lists admin emails
sudo -u iph-archive -H env PATH=/opt/iph/node/bin:$PATH npm run reset-password -- "email"  # asks for a new password
```
