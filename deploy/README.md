# Server kit: IPH-SVR-01 (Windows)

Puts the **mail archive** and the **coding system** on the server, beside the systems already there,
with local names, services that restart by themselves, a health check and nightly backups.

| Name | System | Inside the server |
|---|---|---|
| http://archive.iph.local or http://172.18.75.33:5174 | Mail archive | nginx -> `C:\IPH\ARCHIVE-SYSTM` (API 127.0.0.1:3002) |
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

## Later

- **HTTPS:** nginx already has certificates for the other names; ours can follow the same pattern.
- **UPS** and BIOS "power on after power loss" on the server.
- The IT asset app runs from the Desktop in dev mode (`npm run dev`); it could run as a service the same way.
