#!/usr/bin/env bash
# STEP 3 - port 80 to the archive. The IT asset app stays on port 5170.
#   http://172.18.75.33        -> archive
#   http://archive.iph-ly.com  -> archive
#   http://172.18.75.33:5170   -> IT asset app (unchanged)
#
#   sudo bash 3-nginx.sh            # do it
#   sudo bash 3-nginx.sh --dry-run  # only show what would change
#   sudo bash 3-nginx.sh --undo     # put nginx back exactly as before (latest backup)
#
# How: a copy of /etc/nginx is saved first. In the other nginx sites, every "server { }" that answers
# port 80 by IP / any name loses its port-80 line (if it has other ports, e.g. 5170), or is commented
# out (if port 80 was its only port). Sites with their own domain name on port 80 are left alone.
# nginx is tested before reloading; if the test fails, the copy is put back.
set -euo pipefail
. "$(dirname "$0")/settings.sh"
need_root "$@"
MODE="${1:-apply}"
MARK="# [iph-archive]"

if [ "$MODE" = "--undo" ]; then
  last=$(ls -1d /etc/nginx.before-iph-archive-* 2>/dev/null | tail -1)
  [ -n "$last" ] || die "no backup found (/etc/nginx.before-iph-archive-*)"
  rm -rf /etc/nginx && cp -a "$last" /etc/nginx
  nginx -t && systemctl reload nginx
  ok "nginx restored from $last"
  exit 0
fi
[ "$MODE" = "apply" ] || [ "$MODE" = "--dry-run" ] || die "unknown option $MODE"
[ -d "$APP_DIR/client/dist" ] || die "run 1-install.sh first (website not built)"

# awk: rewrite one nginx file. Prints the new file; reports changes on stderr.
read -r -d '' AWK <<'AWKEOF' || true
function is80(l) { return l ~ /^[ \t]*listen[ \t]+(\[::\]:|\*:|0\.0\.0\.0:|[0-9.]+:)?80([ \t][^;]*)?;/ }
# "_", localhost or an IP address: these catch requests by address, which must go to the archive
function isgen(tok) { return tok ~ /^(_|localhost|[0-9.]+|\[[0-9a-f:]*\])$/ }
# server_name tokens of one line (comments removed), joined by spaces; keep only real names if realonly
function names_of(l, realonly,   t, a, k, i, out) {
  t = l; sub(/^[ \t]*server_name[ \t]+/, "", t); sub(/;.*/, "", t)
  k = split(t, a, /[ \t]+/); out = ""
  for (i = 1; i <= k; i++) if (a[i] != "" && (!realonly || !isgen(a[i]))) out = out (out == "" ? "" : " ") a[i]
  return out
}
function flush(   i, n80, nother, nlisten, names, real, ngen, l, def, a, k, j, ind, r) {
  n80 = 0; nother = 0; nlisten = 0; names = ""; real = ""; ngen = 0; def = 0
  for (i = 1; i <= n; i++) {
    l = buf[i]; sub(/#.*/, "", l)
    if (l ~ /^[ \t]*listen[ \t]/) { nlisten++; if (is80(l)) { n80++; if (l ~ /default_server/) def = 1 } else nother++ }
    if (l ~ /^[ \t]*server_name[ \t]/) {
      names = names (names == "" ? "" : " ") names_of(l, 0)
      r = names_of(l, 1); if (r != "") real = real (real == "" ? "" : " ") r
    }
  }
  k = split(names, a, / /); for (j = 1; j <= k; j++) if (a[j] != "" && isgen(a[j])) ngen++
  if (names == "") ngen = 1                  # no server_name = answers any name
  if (nlisten == 0) n80 = 1                  # no listen line = port 80
  if (n80 == 0) { for (i = 1; i <= n; i++) print buf[i]; return }
  if (real != "" && ngen == 0 && !def) {     # only its own domain names on port 80: no conflict, keep
    for (i = 1; i <= n; i++) print buf[i]
    printf("  keep   %s: server \"%s\" (own name on port 80)\n", FILENAME, names) > "/dev/stderr"; return
  }
  if (real != "") {                          # own names + IP/_ : keep port 80 for its own names only
    for (i = 1; i <= n; i++) {
      l = buf[i]; sub(/#.*/, "", l)
      if (l ~ /^[ \t]*server_name[ \t]/) {
        print MARK " " buf[i]
        r = names_of(l, 1)
        if (r != "") { ind = buf[i]; sub(/[^ \t].*/, "", ind); print ind "server_name " r ";" }
      } else if (is80(l) && l ~ /default_server/) {
        print MARK " " buf[i]; t = buf[i]; sub(/[ \t]+default_server/, "", t); print t
      } else print buf[i]
    }
    printf("  change %s: server \"%s\" keeps port 80 only for \"%s\" (the address goes to the archive)\n", FILENAME, names, real) > "/dev/stderr"
    return
  }
  if (nother > 0) {                          # e.g. 80 + 5170: drop only the port-80 lines
    for (i = 1; i <= n; i++) { l = buf[i]; sub(/#.*/, "", l); if (is80(l)) print MARK " " buf[i]; else print buf[i] }
    printf("  change %s: server \"%s\" loses port 80, keeps its other port(s)\n", FILENAME, names) > "/dev/stderr"
  } else {                                   # port 80 only: comment the whole block out
    for (i = 1; i <= n; i++) print MARK " " buf[i]
    printf("  off    %s: server \"%s\" (port 80 only) commented out\n", FILENAME, names) > "/dev/stderr"
  }
}
{
  if (!inb && $0 ~ /^[ \t]*server[ \t]*\{/) { inb = 1; depth = 0; n = 0 }
  if (inb) {
    buf[++n] = $0; t = $0; sub(/#.*/, "", t)
    depth += gsub(/\{/, "{", t); depth -= gsub(/\}/, "}", t)
    if (depth <= 0) { flush(); inb = 0 }
    next
  }
  print
}
END { if (inb) for (i = 1; i <= n; i++) print buf[i] }
AWKEOF

step "nginx: port 80 -> archive"
if [ "$MODE" = "apply" ]; then
  BK="/etc/nginx.before-iph-archive-$(date +%Y%m%d-%H%M%S)"
  cp -a /etc/nginx "$BK"
  ok "copy of /etc/nginx saved: $BK"
fi

changed=0
for f in /etc/nginx/sites-enabled/* /etc/nginx/conf.d/*.conf; do
  [ -e "$f" ] || continue
  real=$(readlink -f "$f")
  [ "$real" = "$NGINX_SITE" ] && continue
  if [ "$(basename "$f")" = "default" ] && [ -L "$f" ]; then
    echo "  off    $f (nginx welcome page)"
    [ "$MODE" = "apply" ] && rm -f "$f"
    changed=1; continue
  fi
  tmp=$(mktemp)
  awk -v MARK="$MARK" "$AWK" "$real" > "$tmp"
  if ! cmp -s "$tmp" "$real"; then
    changed=1
    [ "$MODE" = "apply" ] && cat "$tmp" > "$real"
  fi
  rm -f "$tmp"
done
if grep -qE '^\s*listen\s+([^;]*:)?80(\s|;)' /etc/nginx/nginx.conf; then
  warn "/etc/nginx/nginx.conf itself has a port-80 server: not changed by this script (tell IT/Claude)"
fi
[ $changed -eq 1 ] || ok "no other site uses port 80"

# the archive site
SITE=$(cat <<EOF
# IPH mail archive - written by deploy-ubuntu/3-nginx.sh
# http://$SERVER_IP and http://$PUBLIC_HOST -> archive website; /api -> Node on 127.0.0.1:$API_PORT
server {
    listen       80 default_server;
    listen       [::]:80 default_server;
    server_name  $SERVER_IP $PUBLIC_HOST $OTHER_NAMES _;

    root   $APP_DIR/client/dist;
    index  index.html;

    # up to 10 files of 20 MB in one upload
    client_max_body_size 210m;

    location /api/ {
        proxy_pass         http://127.0.0.1:$API_PORT;
        proxy_http_version 1.1;
        proxy_set_header   Host              \$host;
        proxy_set_header   X-Real-IP         \$remote_addr;
        # replace (not append) so a browser cannot fake its address for the login lock
        proxy_set_header   X-Forwarded-For   \$remote_addr;
        proxy_set_header   X-Forwarded-Proto \$scheme;
        proxy_read_timeout 300s;
        proxy_send_timeout 300s;
        proxy_request_buffering off;
    }

    # built files have a hash in their name: cache them
    location /assets/ {
        expires    30d;
        add_header Cache-Control "public, immutable";
        try_files  \$uri =404;
    }

    # the website (React): every page is index.html
    location / {
        add_header Cache-Control "no-cache";
        try_files  \$uri \$uri/ /index.html;
    }
}
EOF
)
if [ "$MODE" = "--dry-run" ]; then
  echo "  new    $NGINX_SITE (archive on port 80)"
  echo; echo "Dry run: nothing changed."; exit 0
fi
echo "$SITE" > "$NGINX_SITE"
ln -sfn "$NGINX_SITE" "$NGINX_LINK"
ok "$NGINX_SITE"

if ! nginx -t 2>&1 | sed 's/^/  /'; then :; fi
if ! nginx -t >/dev/null 2>&1; then
  rm -rf /etc/nginx && cp -a "$BK" /etc/nginx
  die "nginx test failed: everything put back as before (nothing changed). Send the lines above to Claude."
fi
systemctl reload nginx || systemctl restart nginx
ok "nginx reloaded"

if ufw status 2>/dev/null | grep -q "Status: active"; then
  ufw allow 80/tcp >/dev/null && ok "firewall: port 80 open"
fi

step "check"
sleep 1
for u in "http://127.0.0.1/" "http://127.0.0.1:$ASSETS_PORT/"; do
  t=$(curl -s -m 5 "$u" | grep -io '<title>[^<]*' | head -1 | sed 's/<title>//I')
  echo "  $u -> $(curl -s -m 5 -o /dev/null -w '%{http_code}' "$u")  ${t:-(no title)}"
done
code=$(curl -s -m 5 -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d '{}' http://127.0.0.1/api/auth/login)
echo "  archive API through nginx -> $code (400/401 = working, 502 = server not running)"
echo
echo "${c_ok}Done.${c_off} Open http://$SERVER_IP (archive) and http://$SERVER_IP:$ASSETS_PORT (assets)."
echo "Undo:  sudo bash $0 --undo"
