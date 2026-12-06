# أرشيف بريد مجلس الإدارة — Board of Directors Mail Archive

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

## On a new computer

1. Install Node.js and PostgreSQL.
2. Copy `server/.env.example` to `server/.env` and fill in the database password and a long random `JWT_SECRET`.
3. In `server/`: `npm install`, then `npm run db:push` (creates the database tables).
4. In `client/`: `npm install`.
5. Create the main admin (see above), then run it.

## Backups

Back up **both**:
- the database `iph_archive_db` (for example with `pg_dump`)
- the folder `server/uploads/` (the PDF and image files)

## Plan

See `docs/ARCHIVE_PHASE1.md`. Code requests to Document Control (Phase 2) will connect this archive to the coding system later.
