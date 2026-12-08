#!/usr/bin/env bash
# STEP 1 - installs the archive. Touches no other system (own user, own Node.js, own database).
#
# Fresh start (empty archive):
#   sudo bash 1-install.sh
# With old data:
#   sudo bash 1-install.sh --restore-db /path/archive.dump  [--restore-uploads /path/uploads-folder-or.tar.gz]
#   (.dump = pg_dump -Fc, or .sql = plain pg_dump)
#   add --restore-env /path/server.env to reuse the old settings and keys (see README "Restore")
#
# Safe to run again: it skips what is already done. It never deletes an existing database.
set -euo pipefail
. "$(dirname "$0")/settings.sh"
need_root "$@"
KIT=$(dirname "$(readlink -f "$0")")

RESTORE_DB=""; RESTORE_UPLOADS=""; RESTORE_ENV=""
while [ $# -gt 0 ]; do
  case "$1" in
    --restore-db) RESTORE_DB=$(readlink -f "$2"); shift 2 ;;
    --restore-uploads) RESTORE_UPLOADS=$(readlink -f "$2"); shift 2 ;;
    --restore-env) RESTORE_ENV=$(readlink -f "$2"); shift 2 ;;
    *) die "unknown option $1" ;;
  esac
done
[ -z "$RESTORE_DB" ] || [ -f "$RESTORE_DB" ] || die "file not found: $RESTORE_DB"
[ -z "$RESTORE_UPLOADS" ] || [ -e "$RESTORE_UPLOADS" ] || die "not found: $RESTORE_UPLOADS"

step "1. Ubuntu packages"
export DEBIAN_FRONTEND=noninteractive
wanted=(git curl ca-certificates xz-utils openssl nginx)
# PostgreSQL already there (any version) -> keep it, don't install a second one
ls /usr/lib/postgresql/*/bin/postgres >/dev/null 2>&1 || wanted+=(postgresql postgresql-contrib)
missing=()
for pkg in "${wanted[@]}"; do
  dpkg -s "$pkg" >/dev/null 2>&1 || missing+=("$pkg")
done
if [ ${#missing[@]} -gt 0 ]; then
  apt-get update -q
  apt-get install -y -q "${missing[@]}"
  ok "installed: ${missing[*]}"
else
  ok "git, nginx, PostgreSQL already installed"
fi
systemctl enable --now postgresql >/dev/null 2>&1
ok "PostgreSQL $(sudo -u postgres psql -tAc 'SHOW server_version' | cut -d' ' -f1) running"

step "2. Node.js $NODE_MAJOR for the archive only ($NODE_DIR)"
if [ -x "$NODE_DIR/bin/node" ] && "$NODE_DIR/bin/node" --version | grep -q "^v$NODE_MAJOR\."; then
  ok "already there: $("$NODE_DIR/bin/node" --version)"
else
  base="https://nodejs.org/dist/latest-v$NODE_MAJOR.x"
  tmp=$(mktemp -d)
  curl -fsSL "$base/SHASUMS256.txt" -o "$tmp/SHASUMS256.txt"
  file=$(grep -oE "node-v[0-9.]+-linux-x64\.tar\.xz" "$tmp/SHASUMS256.txt" | head -1)
  [ -n "$file" ] || die "could not find the Node.js download"
  curl -fsSL "$base/$file" -o "$tmp/$file"
  (cd "$tmp" && grep " $file\$" SHASUMS256.txt | sha256sum -c --quiet) || die "Node.js download is damaged (checksum)"
  mkdir -p "$IPH_ROOT"
  tar -xJf "$tmp/$file" -C "$IPH_ROOT"
  ln -sfn "$IPH_ROOT/${file%.tar.xz}" "$NODE_DIR"
  rm -rf "$tmp"
  ok "Node.js $("$NODE_DIR/bin/node" --version) (checksum verified). The system Node.js is not touched."
fi

step "3. user $APP_USER and folders"
if ! id "$APP_USER" >/dev/null 2>&1; then
  useradd --system --home-dir "$DATA_DIR" --create-home --shell /usr/sbin/nologin "$APP_USER"
  ok "user $APP_USER created"
else ok "user $APP_USER exists"; fi
mkdir -p "$DATA_DIR" "$UPLOAD_DIR" "$BACKUP_DIR" "$CONF_DIR"
chown "$APP_USER:$APP_USER" "$DATA_DIR" "$UPLOAD_DIR"
chmod 750 "$DATA_DIR" "$UPLOAD_DIR"; chmod 700 "$BACKUP_DIR"
mkdir -p "$APP_DIR"; chown "$APP_USER:$APP_USER" "$APP_DIR"; chmod 755 "$IPH_ROOT" "$APP_DIR"
ok "$APP_DIR, $UPLOAD_DIR, $BACKUP_DIR"

step "4. code from GitHub"
if [ -d "$APP_DIR/.git" ]; then
  ok "already cloned ($(as_app git -C "$APP_DIR" log --oneline -1))"
else
  [ -z "$(ls -A "$APP_DIR")" ] || die "$APP_DIR is not empty and is not a git folder"
  as_app git clone --branch "$GIT_BRANCH" "$GIT_URL" "$APP_DIR"
  ok "cloned $(as_app git -C "$APP_DIR" log --oneline -1)"
fi

step "5. settings (server/.env)"
ENV="$APP_DIR/server/.env"
if [ -n "$RESTORE_ENV" ] && [ ! -f "$ENV" ]; then
  install -o "$APP_USER" -g "$APP_USER" -m 600 "$RESTORE_ENV" "$ENV"
  ok ".env restored from the backup (same JWT_SECRET: two-step sign-in keeps working)"
fi
if [ ! -f "$ENV" ]; then
  install -o "$APP_USER" -g "$APP_USER" -m 600 "$APP_DIR/server/.env.example" "$ENV"
  env_set JWT_SECRET "\"$(openssl rand -hex 32)\""
  ok "new .env with a random JWT_SECRET"
else ok ".env exists (kept)"; fi
env_set HOST 127.0.0.1
env_set PORT "$API_PORT"
env_set UPLOAD_DIR "$UPLOAD_DIR"
chown "$APP_USER:$APP_USER" "$ENV"; chmod 600 "$ENV"
ok "HOST=127.0.0.1 (only nginx reaches the API), PORT=$API_PORT, UPLOAD_DIR=$UPLOAD_DIR"

step "6. database $DB_NAME"
pg() { sudo -u postgres psql -v ON_ERROR_STOP=1 -tAc "$1"; }
db_exists=$(pg "SELECT 1 FROM pg_database WHERE datname='$DB_NAME'")
if [ "$db_exists" = "1" ]; then
  ok "database exists: left as it is"
  [ -z "$RESTORE_DB" ] || warn "--restore-db ignored: the database already exists (nothing was overwritten)"
  RESTORE_DB=""
else
  pass=$(openssl rand -hex 24)
  if [ "$(pg "SELECT 1 FROM pg_roles WHERE rolname='$DB_USER'")" = "1" ]; then
    pg "ALTER ROLE $DB_USER WITH LOGIN PASSWORD '$pass'" >/dev/null
  else
    pg "CREATE ROLE $DB_USER WITH LOGIN PASSWORD '$pass'" >/dev/null
  fi
  pg "CREATE DATABASE $DB_NAME OWNER $DB_USER ENCODING 'UTF8' TEMPLATE template0" >/dev/null
  env_set DATABASE_URL "\"postgresql://$DB_USER:$pass@localhost:5432/$DB_NAME?schema=public\""
  ok "database and user created (password only in server/.env)"
  if [ -n "$RESTORE_DB" ]; then
    case "$RESTORE_DB" in
      *.sql) PGPASSWORD="$pass" psql -h localhost -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -q -f "$RESTORE_DB" ;;
      *)     PGPASSWORD="$pass" pg_restore -h localhost -U "$DB_USER" -d "$DB_NAME" --no-owner --no-privileges --exit-on-error "$RESTORE_DB" \
               || die "restore failed. If it says 'unsupported version', make a plain dump on the PC instead:  pg_dump -Fp -U postgres iph_archive_db > archive.sql   and use the .sql file" ;;
    esac
    ok "old data restored from $(basename "$RESTORE_DB")"
  fi
fi

if [ -n "$RESTORE_UPLOADS" ]; then
  step "6b. uploaded files"
  if [ -d "$RESTORE_UPLOADS" ]; then cp -a "$RESTORE_UPLOADS/." "$UPLOAD_DIR/"
  else tar -xzf "$RESTORE_UPLOADS" -C "$UPLOAD_DIR"; fi
  chown -R "$APP_USER:$APP_USER" "$UPLOAD_DIR"
  ok "$(find "$UPLOAD_DIR" -type f | wc -l) files in $UPLOAD_DIR"
fi

step "7. packages, tables, website"
cd "$APP_DIR/server"
as_app npm ci --no-audit --no-fund
as_app npx prisma db push --skip-generate
as_app npx prisma generate
cd "$APP_DIR/client"
as_app npm ci --no-audit --no-fund
as_app npm run build
ok "website built in $APP_DIR/client/dist"

echo
echo "${c_ok}Done. The archive is installed but not running yet.${c_off}"
users=$(sudo -u postgres psql -d "$DB_NAME" -tAc 'SELECT count(*) FROM "User"' 2>/dev/null || echo 0)
if [ "${users:-0}" = "0" ]; then
  echo "${c_warn}Create the first main admin (your email, name, password):${c_off}"
  echo "   cd $APP_DIR/server && sudo -u $APP_USER -H env PATH=$NODE_DIR/bin:\$PATH npm run create-admin -- \"admin@iph-ly.com\" \"Name\" \"a-strong-password\""
fi
echo "Next:  sudo bash $KIT/2-services.sh"
