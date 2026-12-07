#!/usr/bin/env bash
# Writes the archive's nginx site ($NGINX_SITE). Used by 3-nginx.sh and 4-https.sh.
# With a certificate (after step 4): https://$PUBLIC_HOST, and every http address redirects there.
# Without: plain http on port 80.
SSL_DIR="${SSL_DIR:-/etc/letsencrypt/live/$PUBLIC_HOST}"

archive_locations() {
cat <<EOF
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
EOF
}

write_archive_site() {
  if [ -f "$SSL_DIR/fullchain.pem" ] && [ -f "$SSL_DIR/privkey.pem" ]; then
cat > "$NGINX_SITE" <<EOF
# IPH mail archive - written by deploy-ubuntu (nginx-site.sh). HTTPS mode.
# http://$SERVER_IP, http://$PUBLIC_HOST, ... -> https://$PUBLIC_HOST
server {
    listen       80 default_server;
    listen       [::]:80 default_server;
    server_name  $SERVER_IP $PUBLIC_HOST $OTHER_NAMES _;
    return 301 https://$PUBLIC_HOST\$request_uri;
}

server {
    listen       443 ssl default_server;
    listen       [::]:443 ssl default_server;
    server_name  $PUBLIC_HOST;

    ssl_certificate     $SSL_DIR/fullchain.pem;
    ssl_certificate_key $SSL_DIR/privkey.pem;
    ssl_protocols       TLSv1.2 TLSv1.3;
    ssl_session_cache   shared:iph_archive_ssl:10m;
    ssl_session_timeout 1d;
    # browsers remember to use https for this name (1 year)
    add_header Strict-Transport-Security "max-age=31536000" always;

$(archive_locations)
}
EOF
    echo https
  else
cat > "$NGINX_SITE" <<EOF
# IPH mail archive - written by deploy-ubuntu (nginx-site.sh). HTTP mode (no certificate yet).
# http://$SERVER_IP and http://$PUBLIC_HOST -> archive website; /api -> Node on 127.0.0.1:$API_PORT
server {
    listen       80 default_server;
    listen       [::]:80 default_server;
    server_name  $SERVER_IP $PUBLIC_HOST $OTHER_NAMES _;

$(archive_locations)
}
EOF
    echo http
  fi
}
