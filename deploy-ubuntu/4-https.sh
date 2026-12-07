#!/usr/bin/env bash
# STEP 4 - HTTPS for https://archive.iph-ly.com with a free Let's Encrypt certificate that renews by itself.
#
# archive.iph-ly.com points to a private address, so Let's Encrypt cannot visit the server.
# It checks a DNS record instead. acme-dns (auth.acme-dns.io) answers that check for us, so renewals
# every ~60 days need no work at ns.ly. You add ONE record at ns.ly, once.
#
#   sudo bash 4-https.sh          # run 1: prints the record to add at ns.ly
#                                 # run 2 (after adding it): waits for the record, gets the certificate, turns on https
#   sudo bash 4-https.sh --undo   # back to plain http (the certificate is kept)
#
# After this, every http address (http://172.18.75.33, http://archive.iph-ly.com) redirects to https://archive.iph-ly.com.
set -euo pipefail
. "$(dirname "$0")/settings.sh"
. "$(dirname "$0")/nginx-site.sh"
need_root "$@"

ACME_URL="https://auth.acme-dns.io"
CREDS="$CONF_DIR/acme-dns.env"
HOOK="/usr/local/sbin/iph-acme-dns-hook"
CHALLENGE="_acme-challenge.$PUBLIC_HOST"
ZONE="${PUBLIC_HOST#*.}"                  # iph-ly.com
RECORD_NAME="_acme-challenge.${PUBLIC_HOST%%.*}"   # what to type in the "name" box at ns.ly

reload_nginx_safely() {
  local bk="/etc/nginx.before-iph-https-$(date +%Y%m%d-%H%M%S)"
  cp -a /etc/nginx "$bk"
  local mode; mode=$(SSL_DIR="${1:-$SSL_DIR}" write_archive_site)
  if ! nginx -t >/dev/null 2>&1; then
    nginx -t 2>&1 | sed 's/^/  /' || true
    rm -rf /etc/nginx && cp -a "$bk" /etc/nginx
    die "nginx test failed: put back as before. Send the lines above to Claude."
  fi
  systemctl reload nginx
  ok "nginx now serves the archive over $mode (copy of the old settings: $bk)"
}

if [ "${1:-}" = "--undo" ]; then
  reload_nginx_safely /nonexistent
  exit 0
fi
[ -z "${1:-}" ] || die "unknown option $1"
[ -f "$NGINX_SITE" ] || die "run 3-nginx.sh first"

step "1. programs"
export DEBIAN_FRONTEND=noninteractive
missing=()
for pkg in certbot bind9-dnsutils python3 curl; do dpkg -s "$pkg" >/dev/null 2>&1 || missing+=("$pkg"); done
if [ ${#missing[@]} -gt 0 ]; then apt-get update -q; apt-get install -y -q "${missing[@]}"; fi
ok "certbot $(certbot --version 2>&1 | awk '{print $2}'), dig"

step "2. acme-dns account (answers the Let's Encrypt check)"
mkdir -p "$CONF_DIR"
if [ -f "$CREDS" ]; then
  ok "already registered ($CREDS)"
else
  json=$(curl -fsS -m 30 -X POST "$ACME_URL/register") || die "could not reach $ACME_URL (internet?)"
  echo "$json" | python3 -c '
import json, sys
d = json.load(sys.stdin)
for k, v in (("ACMEDNS_USER", d["username"]), ("ACMEDNS_KEY", d["password"]),
             ("ACMEDNS_SUBDOMAIN", d["subdomain"]), ("ACMEDNS_FULLDOMAIN", d["fulldomain"])):
    print(f"{k}=\"{v}\"")' > "$CREDS.tmp" || die "unexpected answer from acme-dns: $json"
  echo "ACMEDNS_URL=\"$ACME_URL\"" >> "$CREDS.tmp"
  chmod 600 "$CREDS.tmp"; mv "$CREDS.tmp" "$CREDS"
  ok "registered; key saved in $CREDS (root only)"
fi
. "$CREDS"
TARGET="${ACMEDNS_FULLDOMAIN%.}"

step "3. DNS record at ns.ly"
mapfile -t NS < <(dig +short NS "$ZONE" @1.1.1.1 | sed 's/\.$//' | sort)
[ ${#NS[@]} -gt 0 ] || NS=(ns1.ns.ly ns2.ns.ly ns3.ns.ly ns4.ns.ly ns5.ns.ly)
check_ns() { # prints how many name servers already show the right CNAME
  local good=0 ns v
  for ns in "${NS[@]}"; do
    v=$(dig +short +time=3 +tries=1 CNAME "$CHALLENGE" "@$ns" 2>/dev/null | sed 's/\.$//' | tr 'A-Z' 'a-z')
    [ "$v" = "$(echo "$TARGET" | tr 'A-Z' 'a-z')" ] && good=$((good+1))
  done
  echo $good
}
good=$(check_ns)
if [ "$good" -eq 0 ]; then
  current=$(dig +short CNAME "$CHALLENGE" "@${NS[0]}" | sed 's/\.$//')
  echo
  echo "${c_warn}Add (or change) this record at ns.ly for the domain $ZONE:${c_off}"
  echo
  echo "     Type:   CNAME"
  echo "     Name:   $RECORD_NAME"
  echo "     Value:  $TARGET"
  echo
  [ -n "$current" ] && echo "  It exists now with an OLD value ($current): replace that value with the one above."
  echo "  Do not touch any other record. Then run this script again:  sudo bash $0"
  exit 0
fi
printf "  waiting until all %s name servers show it" "${#NS[@]}"
for _ in $(seq 1 180); do                 # up to 30 minutes
  good=$(check_ns)
  [ "$good" -ge "${#NS[@]}" ] && break
  printf "."; sleep 10
done
echo
[ "$good" -ge "${#NS[@]}" ] || die "only $good of ${#NS[@]} name servers show the record after 30 minutes. Check it at ns.ly, then run again."
ok "record correct on all ${#NS[@]} name servers"

step "4. certificate from Let's Encrypt (about 1 minute)"
cat > "$HOOK" <<'EOF'
#!/usr/bin/env bash
# certbot calls this to publish the Let's Encrypt check value through acme-dns
set -euo pipefail
. /etc/iph-archive/acme-dns.env
curl -fsS -m 30 -X POST "$ACMEDNS_URL/update" \
  -H "X-Api-User: $ACMEDNS_USER" -H "X-Api-Key: $ACMEDNS_KEY" \
  --data "{\"subdomain\":\"$ACMEDNS_SUBDOMAIN\",\"txt\":\"$CERTBOT_VALIDATION\"}" >/dev/null
sleep 10
EOF
chmod 700 "$HOOK"
certbot certonly --manual --preferred-challenges dns \
  --manual-auth-hook "$HOOK" \
  --deploy-hook "systemctl reload nginx" \
  -d "$PUBLIC_HOST" --cert-name "$PUBLIC_HOST" \
  --agree-tos --register-unsafely-without-email --non-interactive --keep-until-expiring
[ -f "$SSL_DIR/fullchain.pem" ] || die "certbot did not create $SSL_DIR"
ok "certificate valid until $(openssl x509 -enddate -noout -in "$SSL_DIR/fullchain.pem" | cut -d= -f2)"

step "5. nginx: https on"
reload_nginx_safely
if ufw status 2>/dev/null | grep -q "Status: active"; then ufw allow 443/tcp >/dev/null && ok "firewall: port 443 open"; fi

step "6. automatic renewal"
systemctl enable --now certbot.timer >/dev/null 2>&1 || true
ok "certbot.timer: $(systemctl is-enabled certbot.timer 2>/dev/null) (checks twice a day, renews ~30 days before expiry)"
if certbot renew --dry-run --cert-name "$PUBLIC_HOST" >/dev/null 2>&1; then ok "renewal test passed"
else warn "renewal test failed (the certificate works now; tell Claude):  sudo certbot renew --dry-run"; fi

step "check"
echo "  https://$PUBLIC_HOST -> $(curl -s -m 10 -o /dev/null -w '%{http_code}' --resolve "$PUBLIC_HOST:443:127.0.0.1" "https://$PUBLIC_HOST/")  (200 = OK)"
echo "  http://$SERVER_IP    -> $(curl -s -m 5 -o /dev/null -w '%{http_code} %{redirect_url}' "http://127.0.0.1/")"
echo "  http://$SERVER_IP:$ASSETS_PORT -> $(curl -s -m 5 -o /dev/null -w '%{http_code}' "http://127.0.0.1:$ASSETS_PORT/")  (asset app, unchanged)"
echo
echo "${c_ok}Done. The archive is on https://$PUBLIC_HOST${c_off}"
echo "Undo:  sudo bash $0 --undo"
