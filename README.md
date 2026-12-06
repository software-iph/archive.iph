# أرشيف البريد — Mail Archive

A standalone system (separate from the IPH Coding System): its own server, website, login and database.

| Part | Folder | Address |
|---|---|---|
| Server (API) | `server/` | http://localhost:3002 |
| Website | `client/` | http://localhost:5175 |
| Database | PostgreSQL `iph_archive_db` | localhost:5432 |
| Uploaded files | `server/uploads/` | — |

## Run it

**Easiest:** double-click `START-ARCHIVE.bat`. It opens the server and the website in two windows. Keep them open, then go to **http://localhost:5175**.

**Or by hand**, in two PowerShell windows:

```powershell
cd "C:\Users\Muetaz layyas\Desktop\ARCHIVE-SYSTM\server"
npm run dev
```

```powershell
cd "C:\Users\Muetaz layyas\Desktop\ARCHIVE-SYSTM\client"
npm run dev
```

PostgreSQL must be running (it starts with Windows).
Other computers on the network can open `http://<this-PC-IP>:5175`.

## First time only: create the main admin

The database starts empty. Create the first main admin (use your own email, name and password):

```powershell
cd "C:\Users\Muetaz layyas\Desktop\ARCHIVE-SYSTM\server"
npm run create-admin -- "admin@example.com" "الاسم" "a-strong-password"
```

Then log in and:
1. **المستخدمون** → create an account for each folder owner (board member / head).
2. **الأرشيف** → **مجلد رئيسي جديد** → give it a name and choose its owner.
3. The owner logs in, creates subfolders and users, and gives permissions in **إعدادات المجلد**.

## Two-step sign-in (Google Authenticator)

The **main admin** and **every folder owner** must use a code from an authenticator app (Google Authenticator, Microsoft Authenticator, ...). Normal users sign in with their password only.

- **First sign-in:** after the password, the page shows a QR code. Scan it in the app, then type the 6-digit code. Done once.
- **Every sign-in after that:** password, then the 6-digit code from the app.
- **Someone becomes a folder owner:** they are asked to set it up at their next sign-in.
- **Lost phone:** the main admin opens **المستخدمون** and clicks **إعادة ضبط التحقق** for that person. They scan a new QR code at the next sign-in.
- **The main admin lost their own phone** (and there is no other admin):

```powershell
cd "C:\Users\Muetaz layyas\Desktop\ARCHIVE-SYSTM\server"
npm run reset-mfa -- "admin@example.com"
```

5 wrong codes in a row lock the code step for 5 minutes. Turning it on and every reset are written in **سجل العمليات**.

Do not change `JWT_SECRET` in `server/.env` later: the authenticator keys are encrypted with it, so everyone would have to set up the app again.

## Sign-in safety

- **Wrong passwords:** 5 wrong passwords for one account lock it for 10 minutes (written in **سجل العمليات**). 30 wrong tries from one computer within 15 minutes block that computer for 15 minutes. Restarting the server clears the locks.
- **Old sessions end:** changing a password (by the user or by the admin/owner), disabling an account, or resetting the authenticator signs that account out everywhere. A user who changes their own password stays signed in on the browser they used.

## Features

- **Search inside files:** the search box also finds words inside attached **PDF** and **Word (.docx)** files. Results found that way are marked "وجدت الكلمة داخل الملف". Scanned PDFs (photos of paper) have no text, so they are not searched inside.
- **Excel export:** **تصدير Excel** opens a window to choose what goes into the file: date range, incoming/outgoing, search words, subfolders, and oldest or newest first ("كم سجلا سيتم تصديره؟" shows the count first). The file has a title block with the chosen filters, coloured incoming/outgoing cells, a totals row, filter arrows on every column, and prints on A4 landscape with the header on every page.
- **Print the form:** open a record → **طباعة النموذج** prints it on A4 as the archive paper form, with signature and stamp lines.
- **Summary:** **الملخص** shows totals, incoming/outgoing by month (last 12 months) and by main folder. Each user only sees folders they can open.
- **Dates** are shown and typed as day/month/year (e.g. `01/12/2026`); the calendar button still works.
- **Drag and drop** files onto the new-record form or onto an open record's file list.

## On the server (IPH-SVR-01)

The server runs the archive and the coding system as Windows services behind nginx, at
**http://archive.iph.local** and **http://coding.iph.local**, with a health check and nightly backups.
Everything is in [`deploy/`](deploy/README.md): the steps, what each one changes, and how to undo it.

Updates go through GitHub: push here, then on the server run `deploy\update.ps1`.

## On a new computer

1. Install Node.js and PostgreSQL.
2. Copy `server/.env.example` to `server/.env` and fill in the database password and a long random `JWT_SECRET`.
3. In `server/`: `npm install`, then `npm run db:push` (creates the database tables).
4. In `client/`: `npm install`.
5. Create the main admin (see above), then run it.

## Backups

A Windows scheduled task **"IPH Archive Backup"** runs every night at 02:00 (or at the next start if the PC was off) and saves into `backups\`:
- `archive_db_YYYYMMDD_HHMM.dump`: the database (kept 30 days)
- `uploads\`: a copy of all uploaded files (new files are added, nothing is removed)
- `backup-log.txt`: what happened each night

It runs only while this Windows user is signed in. Keep a copy of the `backups` folder on **another disk or computer**: a backup on the same disk is lost if that disk fails.

```powershell
# Run a backup now
powershell -ExecutionPolicy Bypass -File "C:\Users\Muetaz layyas\Desktop\ARCHIVE-SYSTM\scripts\backup-archive.ps1"

# Save backups to another drive instead (re-creates the scheduled task)
powershell -ExecutionPolicy Bypass -File "C:\Users\Muetaz layyas\Desktop\ARCHIVE-SYSTM\scripts\install-backup-task.ps1" -BackupDir "D:\ArchiveBackups"
```

Restore a database backup (this replaces the current data):

```powershell
& "C:\Program Files\PostgreSQL\18\bin\pg_restore.exe" --clean --if-exists -d "postgresql://USER:PASSWORD@localhost:5432/iph_archive_db" "backups\archive_db_YYYYMMDD_HHMM.dump"
```

Then copy `backups\uploads\` back to `server\uploads\`.

## Plan

See `docs/ARCHIVE_PHASE1.md`. Code requests to Document Control (Phase 2) will connect this archive to the coding system later.
