#!/usr/bin/env bash
# STEP 6 - "Sign in with Microsoft" (company accounts, Microsoft 365 / Entra ID).
#
# After this:
#   - the main admin(s) sign in as before: password + authenticator app.
#   - everyone else signs in ONLY with the "الدخول بحساب Microsoft" button. Their account must still be
#     added in the archive (Users page) with the same email, then given folders. No archive passwords.
#
# Before running: register the app in entra.microsoft.com (see README, "Sign in with Microsoft").
#
#   sudo bash 6-microsoft.sh          # asks for Tenant ID, Client ID and the secret (hidden), tests them, turns it on
#   sudo bash 6-microsoft.sh --off    # back to passwords for everyone (users need a password set by an admin)
set -euo pipefail
. "$(dirname "$0")/settings.sh"
need_root "$@"

ENV_FILE="$APP_DIR/server/.env"
[ -f "$ENV_FILE" ] || die "$ENV_FILE not found (run 1-install.sh first)"
GUID='^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'

restart_and_show() {
  systemctl restart "$SERVICE"
  wait_port "$API_PORT" 60 || die "the archive did not start: journalctl -u $SERVICE -n 50"
  sleep 1
  echo "  login options: $(curl -s -m 5 "http://127.0.0.1:$API_PORT/api/auth/options")"
}

if [ "${1:-}" = "--off" ]; then
  step "Microsoft sign-in: off"
  env_set MS_CLIENT_SECRET '""'
  restart_and_show
  warn "users now need a password again: the main admin sets one on the Users page (edit user)"
  exit 0
fi

step "1. values from entra.microsoft.com -> App registrations -> IPH Archive"
cur_tenant=$(env_get MS_TENANT_ID); cur_client=$(env_get MS_CLIENT_ID)
read -rp "  Directory (tenant) ID${cur_tenant:+ [$cur_tenant]}: " tenant; tenant=${tenant:-$cur_tenant}
[[ "$tenant" =~ $GUID ]] || die "the tenant ID looks like 11111111-2222-3333-4444-555555555555"
read -rp "  Application (client) ID${cur_client:+ [$cur_client]}: " client; client=${client:-$cur_client}
[[ "$client" =~ $GUID ]] || die "the client ID looks like 11111111-2222-3333-4444-555555555555"
read -rsp "  Client secret VALUE (not the Secret ID; hidden while typing, Enter = keep the current one): " secret; echo
if [ -z "$secret" ]; then
  secret=$(env_get MS_CLIENT_SECRET)
  [ -n "$secret" ] || die "no secret given"
fi
[[ "$secret" =~ ^[A-Za-z0-9._~+/=-]+$ ]] || die "the secret has unexpected characters (copy the Value column, not the Secret ID)"

origins="https://$PUBLIC_HOST"
[ -n "${EXTRA_HTTPS_PORT:-}" ] && origins="$origins,https://$PUBLIC_HOST:$EXTRA_HTTPS_PORT"

step "2. test the values with Microsoft"
# the secret goes through stdin, so it never shows in the process list
resp=$(printf '%s' "$secret" | curl -s -m 20 -X POST "https://login.microsoftonline.com/$tenant/oauth2/v2.0/token" \
  --data-urlencode "client_id=$client" --data-urlencode "client_secret@-" \
  --data-urlencode "grant_type=client_credentials" --data-urlencode "scope=https://graph.microsoft.com/.default" || true)
if echo "$resp" | grep -q '"access_token"'; then
  ok "Microsoft accepted the tenant ID, client ID and secret"
  # Directory search (Users page) needs the application permission User.Read.All.
  tok=$(echo "$resp" | sed -E 's/.*"access_token":"([^"]+)".*/\1/')
  code=$(curl -s -m 20 -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $tok" "https://graph.microsoft.com/v1.0/users?\$top=1&\$select=id")
  if [ "$code" = "200" ]; then ok "company directory search: allowed"
  else warn "company directory search not allowed yet (HTTP $code). Optional: add the APPLICATION permission User.Read.All + Grant admin consent. Until then, type emails by hand."; fi
else
  err=$(echo "$resp" | sed -nE 's/.*"error_description":"([^"]{0,200}).*/\1/p')
  die "Microsoft refused: ${err:-no answer (does the server reach login.microsoftonline.com?)}"
fi

step "3. save and restart the archive"
env_set MS_TENANT_ID "\"$tenant\""
env_set MS_CLIENT_ID "\"$client\""
env_set MS_CLIENT_SECRET "\"$secret\""
env_set MS_REDIRECT_ORIGINS "\"$origins\""
chmod 600 "$ENV_FILE"; chown "$APP_USER:$APP_USER" "$ENV_FILE"
ok "saved in $ENV_FILE (only the archive user can read it)"
restart_and_show

echo
echo "${c_ok}Done.${c_off} Redirect URIs that must be in the app registration (Authentication -> Web):"
for o in ${origins//,/ }; do echo "  $o/api/auth/microsoft/callback"; done
echo
echo "Next: Users page -> add each person with their company email -> give them folders."
echo "They open the archive and press  الدخول بحساب Microsoft."
echo "The main admin keeps signing in with password + authenticator."
echo "Secret expires (see Certificates & secrets): make a new one before that date and run this script again."
