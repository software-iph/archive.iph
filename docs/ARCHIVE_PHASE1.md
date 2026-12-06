# Archive — Phase 1 (Archive only)

Status: **built** (Phase 1). Standalone app in ARCHIVE-SYSTM; uploaded files are stored in `server/uploads/`.
Scope: Board of Directors mail archive (أرشيف بريد مجلس الإدارة).
**Not in this phase:** code requests and Document Control. They connect later (see `ARCHIVE_PLAN.md`).
Choices marked *(assumed)* can be changed before we start.

---

## 1. Archive record (from the paper form)

| Field (Arabic) | Field (English) | Type | Required |
|---|---|---|---|
| التاريخ | Archive date | Filled in automatically (date entered) | auto |
| نوع البريد | Mail type | **وارد Incoming** / **صادر Outgoing** | yes |
| الجهة | Party (sender or receiver) | Text | yes |
| الرقم الإشاري | Reference number | Text, **must be unique** | yes |
| الموضوع | Subject | Long text | yes |
| ملاحظات | Notes | Long text | no |
| تاريخ الرسالة | Letter date | Date | yes |
| اسم المستلم | Recipient name | Text | no |
| الوثيقة | Document | Text (meaning to be decided later) | no |
| اسم الملف | File name | Text | yes |
| الملف | Attachments | One or more files: PDF, pictures, Word, Excel | at least 1 |

The system also saves, automatically:
- the **folder** the record is in
- **who created** it and when
- **who last changed** it and when

---

## 2. Folders and owners

- The **main admin** creates a main folder and picks its **owner** (board member / head).
- The **owner** can:
  - create, rename and delete subfolders
  - add, edit and delete records in their folders
  - **create users** for their folder
  - give each user access to chosen folders only
- Permissions: the owner ticks what each user may do on each folder:
  - **View**: open records and download files
  - **Add**: add new records
  - **Edit**: change records
  - **Delete**: delete records
- The owner and the main admin always have all permissions.
- Access to a folder includes its subfolders.
- Users never see folders they weren't given.

---

## 3. Users

- The owner creates a user with a name, email, password and folder access.
- These users can log in, but they only see the **Archive** (not the code generator).
- An owner can't create admins or owners.
- The main admin sees and manages all users.

---

## 4. Log (سجل العمليات)

Every action is saved with **who**, **when** and **what**:

- record created / edited (old value → new value) / deleted
- PDF uploaded, viewed, downloaded
- folder created, renamed, deleted
- user created or changed, access given or removed
- login

Who sees the log:
- the **main admin** sees everything
- an **owner** sees the log of their own folders and users

The log can't be edited or deleted. Deleting a record moves it to a hidden "deleted" state *(assumed)*, so nothing is lost.

---

## 5. Screens

1. **Archive.** Folder tree on the right, records list on the left (right-to-left layout).
2. **Add / Edit record.** The form from the paper, with a PDF upload button.
3. **Record view.** All fields, with the PDF opened in the page and a download button.
4. **Search and filter.** By mail type, party, reference number, subject, and date range.
5. **Folder settings** (owner). Subfolders, users, access.
6. **Log** (admin and owner). Filter by user, action and date.
7. **Admin → Archive.** Create main folders and assign owners.

---

## 6. Files

- Files are saved on the **server disk** in `server/uploads/` *(assumed)*. Not in git; must be included in backups.
- Files are **not public**. Every view or download checks access and is logged.
- Allowed: PDF, JPG, PNG, Word, Excel. Size limit: **20 MB** per file *(assumed)*.
- Pictures and PDFs open in the page; other files download.

---

## 7. Build steps

| Step | What |
|---|---|
| 1 | Database tables: Folder, FolderAccess, ArchiveRecord, ArchiveLog, new user fields |
| 2 | Server APIs with access checks and logging |
| 3 | Folder tree and owner / user management screens |
| 4 | Record form, PDF upload and viewer |
| 5 | Search and filter, log screen |
| 6 | Test everything, then commit |

---

## 8. Decisions (answered)

1. **الوثيقة:** not decided yet, so it's an optional text field for now.
2. **Language:** Arabic, right-to-left.
3. **Files:** flexible. One or more files per record (PDF, pictures, Word, Excel).
4. **Reference number:** must be unique.
5. **Edit and delete:** anyone the owner gives permission to (the owner and the main admin always can). Each owner runs their own folder system.
