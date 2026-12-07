# Server kit: IPH-SVR-01 (Windows)

Puts the **mail archive** and the **coding system** on the server, beside the systems already there,
with local names, services that restart by themselves, a health check and nightly backups.

| Name | System | Inside the server |
|---|---|---|
| **https://archive.iph-ly.com** (after step 9); before that http://archive.iph-ly.com, http://172.18.75.33, http://172.18.75.33:5174 | Mail archive | nginx -> `C:\IPH\ARCHIVE-SYSTM` (API 127.0.0.1:3002) |
| http://coding.iph.local | Coding system | nginx -> `C:\IPH\CODE-SYSTM2` (API 127.0.0.1:3001) |

Not touched: Naas-FRQ-Web (IIS, 5204), BioTime, MySQL, Veeam, the IT asset app, Hyper-V.

Every script is run on the server in **PowerShell as administrator**:
`powershell -ExecutionPolicy Bypass -File <script>`

---

## Before you start

1. **Ask IT** (DNS server 172.18.70.4, zone `iph.local`):
   - Add `archive.iph.local` -> `172.18.75.33` and `coding.iph.local` -> `172.18.75.33`
   - Update the old records `ossd`, `bio`, `itsupport`, `signature` (they still point to 192.168.1.248)
   - Make DNS server 172.18.70.2 answer `iph.local` too (conditional forwarder to 172.18.70.4)
2. **Download WinSW** (runs programs as services): https://github.com/winsw/winsw/releases, version 2.12,
   file `WinSW-x64.exe`. Save it on the server as `C:\IPH\tools\WinSW-x64.exe`.
3. **Second backup place:** create `C:\IPH\settings.local.ps1` on the server with one line, e.g.
   `$BackupCopyDir = 'D:\IPH-Backups'` (better: a network share or NAS). This file is not in GitHub.
4. **Veeam backup** of the whole server.

---

## Steps

| # | Where | What | Risk to other systems | Undo |
|---|---|---|---|---|
| 0 | Server | `0-save-server-state.ps1`: saves nginx, IIS settings, services, ports | none | - |
| 1 | Current PC | `1-export-from-this-pc.ps1`: databases, uploads, `.env` files, code of the coding system -> `Desktop\IPH-TRANSFER_...` | none | delete the folder |
| 2 | Server | clone, then `2-install-apps.ps1 -Fresh` (empty databases, new settings) or `-TransferDir <folder>` (old data from step 1). Then, fresh only: create the archive's main admin | none (new folders, new databases) | delete `C:\IPH\<system>`, drop databases/users `iph_*` |
| 3 | Server | `3-install-services.ps1`: services for both systems, prepares nginx (not started), firewall port 80 | none | see the top of the script |
| 4 | Server, **after hours** | `4-switch-port80.ps1`: IIS welcome site off, nginx on | low | `4-switch-port80.ps1 -Undo` (1 minute) |
| 5 | Server | `5-install-tasks.ps1`: nightly backup + health check, runs one backup | none | see the top of the script |
| 6 | Other PCs | test both names (sign-in with code, upload, search, export) | - | - |
| 7 | Current PC | stop the old copies; keep them off for 2 weeks as a fallback. **Never run both** | - | start them again |
| 8 | Server | `8-ip-port80.ps1`: http://172.18.75.33 (no port) opens the archive. Removes the address from the old IT-asset block in nginx.conf (the asset app stays on its own ports) | low | `8-ip-port80.ps1 -Undo` |
| 9 | Server | `9-https-letsencrypt.ps1`: real HTTPS for https://archive.iph-ly.com (Let's Encrypt), renews itself. See **HTTPS** below | low | `9-https-letsencrypt.ps1 -Undo` |

Step 1 is only for moving old data. Its folder is moved by USB and holds passwords: delete it after step 2.

Step 2, fresh start (empty databases):

```powershell
git clone https://github.com/software-iph/archive.iph.git C:\IPH\ARCHIVE-SYSTM
powershell -ExecutionPolicy Bypass -File C:\IPH\ARCHIVE-SYSTM\deploy\2-install-apps.ps1 -Fresh
cd C:\IPH\ARCHIVE-SYSTM\server
npm run create-admin -- "admin@example.com" "Name" "a-strong-password"
```

A system with no GitHub address and no transfer folder (the coding system, for now) is skipped
and can be installed later.

It asks for the password of the PostgreSQL `postgres` user on the server (PostgreSQL 18, not BioTime).

Before DNS is ready, test from one PC by adding to `C:\Windows\System32\drivers\etc\hosts`:

```
172.18.75.33  archive.iph.local
172.18.75.33  coding.iph.local
```

---

## After that

**Update the archive** (after you push to GitHub):

```powershell
powershell -ExecutionPolicy Bypass -File C:\IPH\ARCHIVE-SYSTM\deploy\update.ps1
```

Backup -> pull -> build -> restart (about 1 minute down). Go back: `update.ps1 -ToCommit <commit>`
(the previous commit is in `C:\IPH\logs\update.log`).

**The coding system** is not on GitHub yet, so `update.ps1` skips it. When it gets its own repository,
put its address in `GitUrl` in `settings.ps1`.

**What runs by itself**

| | |
|---|---|
| A system crashes | its service restarts it (10 s, 30 s, 60 s) |
| The server restarts | everything starts again, no one needs to sign in |
| A system hangs | the health check restarts it within 5 minutes |
| 02:00 every night | backup of both databases, uploads, settings; second copy; 30 days kept |
| Backup missing > 26 h | warning in `health.log` |

**Where to look**

| File | What |
|---|---|
| `C:\IPH\logs\health.log` | restarts done by the health check, backup warnings |
| `C:\IPH\logs\iph-archive-server\`, `iph-coding-server\` | server output and errors |
| `C:\IPH\logs\update.log` | every update, with the commit to go back to |
| `C:\IPH\backups\backup-log.txt` | every backup |
| `C:\nginx-1.30.2\logs\error.log` | nginx errors |

**Restore a database** (replaces its data; stop the service first):

```powershell
Stop-Service iph-archive-server
& "C:\Program Files\PostgreSQL\18\bin\pg_restore.exe" --clean --if-exists --no-owner -d "postgresql://iph_archive:<password>@localhost:5432/iph_archive_db" "C:\IPH\backups\db\archive_YYYYMMDD_HHMM.dump"
Start-Service iph-archive-server
```

The password is in `C:\IPH\ARCHIVE-SYSTM\server\.env` (DATABASE_URL). Uploaded files: copy
`C:\IPH\backups\uploads\archive\` back to `C:\IPH\ARCHIVE-SYSTM\server\uploads\`.

**Test a restore once a month** into a test database, to be sure the backups work.

**Never change** `JWT_SECRET` in the archive's `server\.env`: the authenticator keys are encrypted with it.

---

## HTTPS (step 9, the one to use)

A real, free certificate from Let's Encrypt for **archive.iph-ly.com**: the lock shows on every PC and
phone, nothing to install on them. It renews itself.

DNS of iph-ly.com (panel at ns.ly), already done: `archive` A `172.18.75.33`.

On the server, PowerShell as administrator:

```powershell
powershell -ExecutionPolicy Bypass -File C:\IPH\ARCHIVE-SYSTM\deploy\9-https-letsencrypt.ps1
```

1. It installs Posh-ACME, asks you to accept the Let's Encrypt terms (type `YES`).
2. It prints **one CNAME record**: add it at ns.ly (Name `_acme-challenge.archive`, Type CNAME,
   Content as printed). It waits until ns.ly shows it. This record stays forever; do not delete it.
3. It gets the certificate, switches nginx to HTTPS and creates the task **IPH Certificate Renew**
   (every day 03:30; renews about 30 days before the end). Log: `C:\IPH\logs\cert-renew.log`.

After it: everyone uses **https://archive.iph-ly.com**. The old addresses are sent there.
The health check warns in `health.log` if the certificate gets under 20 days (renewal failing).

Nothing is opened to the internet: Let's Encrypt checks the domain through DNS only (via
auth.acme-dns.io, which can only answer that one check record). The archive stays reachable only
inside the company network.

Undo (back to http): `9-https-letsencrypt.ps1 -Undo`. On again: run it without `-Undo`.

## HTTPS with a local CA (steps 6-7, replaced by step 9)

The certificate is signed by the company CA **IPH-Root-CA** (the same CA as bio/ossd/hr.iph.local).

| # | Where | What |
|---|---|---|
| 6 | Server | `6-https-request.ps1`: private key (stays on the server) + request `C:\IPH\ssl\iph-apps.csr` for archive.iph.local, coding.iph.local, 172.18.75.33 |
| - | IT | sign the request with IPH-Root-CA, Web Server template: `certreq -submit -attrib "CertificateTemplate:WebServer" iph-apps.csr iph-apps.cer`, give back `iph-apps.cer` |
| 6b | Server | **Instead of IT:** `6b-https-own-ca.ps1` makes our own CA "IPH Apps Local CA", locked to our names only (archive/coding.iph.local, 172.18.75.33), and signs the request |
| 7 | Server | `7-https-install.ps1 -CertFile C:\IPH\ssl\iph-apps.cer` (IT's certificate), or with our own CA add `-CaFile C:\IPH\ssl\IPH-Apps-CA.crt`. Checks the certificate, switches nginx to HTTPS. Undo: `7-https-install.ps1 -Undo` |

After step 7: **https://archive.iph.local** and **https://172.18.75.33:5174**; http addresses are sent to https.

**HTTPS on each PC (once per PC).** The PCs are not in a Windows domain, so each one must trust the CA
once: `IPH-Apps-CA.crt` (our own CA, step 6b) or `IPH-Root-CA.crt` (company CA, also makes the other
iph.local sites secure). Step 7 prints the file and its thumbprint. Copy the file from `C:\IPH\ssl\`
(USB or a share), then on the PC in PowerShell as administrator:

```powershell
Import-Certificate -FilePath "<folder>\IPH-Apps-CA.crt" -CertStoreLocation Cert:\LocalMachine\Root
```

Check the thumbprint it prints matches the one step 7 printed before trusting it.
Restart the browser. Phones: open the .crt file on the phone and install it as a CA certificate
(Android: Settings > Security > Install certificate; iPhone: install the profile, then
Settings > General > About > Certificate Trust Settings).

The health check warns 30 days before the certificate ends: run step 6 with `-Force`, have IT sign it, run step 7.

## Later
- **UPS** and BIOS "power on after power loss" on the server.
- The IT asset app runs from the Desktop in dev mode (`npm run dev`); it could run as a service the same way.
