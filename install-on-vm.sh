#!/usr/bin/env bash
set -euo pipefail

archive="${1:?archive required}"
release_id="${2:?release id required}"
[[ "$release_id" =~ ^[0-9a-f]{40}$ ]]
[[ "$archive" == "/tmp/cosplay-yearbook-${release_id}.tgz" ]]

site_root=/var/www/coscircle/yearbook
release_dir="${site_root}/releases/${release_id}"
current="${site_root}/current"
config=/etc/nginx/coscircle-extra/coscircle.app.conf
backup="$(mktemp -d /var/backups/coscircle/yearbook-XXXXXXXX)"
old_target="$(readlink "$current" || true)"

rollback() {
  cp "$backup/nginx.conf" "$config"
  if [[ -f "$backup/service" ]]; then
    cp "$backup/service" /etc/systemd/system/coscircle-yearbook.service
  else
    systemctl disable --now coscircle-yearbook.service || true
    rm -f /etc/systemd/system/coscircle-yearbook.service
  fi
  systemctl daemon-reload
  if [[ -n "$old_target" ]]; then
    ln -sfn "$old_target" "${current}.next"
    mv -Tf "${current}.next" "$current"
  else
    rm -f "$current"
  fi
  nginx -t && systemctl reload nginx
  if [[ -f "$backup/service" ]]; then systemctl restart coscircle-yearbook.service; fi
}

rollback_on_failure() {
  local status=$?
  if (( status != 0 )); then
    rollback || true
  fi
}

install -d -m 0755 "${site_root}/releases"
install -d -m 0755 "$release_dir"
tar -xzf "$archive" -C "$release_dir" --no-same-owner
for file in index.html script.js styles.css server.js; do
  test -s "${release_dir}/${file}"
  chmod 0644 "${release_dir}/${file}"
done
cp "$config" "$backup/nginx.conf"
if [[ -f /etc/systemd/system/coscircle-yearbook.service ]]; then
  cp /etc/systemd/system/coscircle-yearbook.service "$backup/service"
fi
trap rollback_on_failure EXIT

if ! id coscircle-yearbook >/dev/null 2>&1; then
  useradd --system --home-dir /var/lib/coscircle/yearbook --shell /usr/sbin/nologin coscircle-yearbook
fi
install -d -o coscircle-yearbook -g coscircle-yearbook -m 0750 /var/lib/coscircle/yearbook
install -d -o coscircle-yearbook -g coscircle-yearbook -m 0750 /var/lib/coscircle/yearbook/posters

cat > /etc/systemd/system/coscircle-yearbook.service <<'UNIT'
[Unit]
Description=CosCircle Yearbook publication service
After=network.target

[Service]
Type=simple
User=coscircle-yearbook
Group=coscircle-yearbook
WorkingDirectory=/var/www/coscircle/yearbook/current
Environment=PORT=8097
Environment=DATA_DIR=/var/lib/coscircle/yearbook/posters
ExecStart=/usr/bin/node /var/www/coscircle/yearbook/current/server.js
Restart=on-failure
RestartSec=2
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=/var/lib/coscircle/yearbook/posters

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload

ln -sfn "$release_dir" "${current}.next"
mv -Tf "${current}.next" "$current"
systemctl enable --now coscircle-yearbook.service
systemctl restart coscircle-yearbook.service

python3 - "$config" <<'PY'
from pathlib import Path
import sys

path = Path(sys.argv[1])
config = path.read_text()
marker = '  # cosplay-yearbook route\n'
api_route = (
    '  location ^~ /yearbook/api/ {\n'
    '    proxy_pass http://127.0.0.1:8097;\n'
    '    proxy_set_header Host $host;\n'
    '    proxy_set_header X-Real-IP $remote_addr;\n'
    '    client_max_body_size 30m;\n'
    '  }\n'
)
if marker not in config:
    if 'location ^~ /yearbook/' in config:
        raise SystemExit('An unrelated /yearbook/ route already exists')
    needle = '  location / {\n    try_files $uri $uri/ /index.html;\n  }'
    if config.count(needle) != 1:
        raise SystemExit('Unexpected CosCircle HTTPS route layout')
    route = (
        marker
        + '  location = /yearbook { return 301 /yearbook/; }\n'
        + api_route
        + '  location ^~ /yearbook/ {\n'
        + '    alias /var/www/coscircle/yearbook/current/;\n'
        + '    index index.html;\n'
        + '  }\n\n'
    )
    path.write_text(config.replace(needle, route + needle, 1))
elif api_route not in config:
    needle = '  location ^~ /yearbook/ {'
    if config.count(needle) != 1:
        raise SystemExit('Unexpected Yearbook route layout')
    path.write_text(config.replace(needle, api_route + needle, 1))
PY

nginx -t
systemctl reload nginx
nginx -T 2>/dev/null > "$backup/loaded-nginx.conf"
grep -q 'location ^~ /yearbook/' "$backup/loaded-nginx.conf"
grep -q 'location ^~ /yearbook/api/' "$backup/loaded-nginx.conf"
systemctl is-active --quiet coscircle-yearbook.service
printf 'Checking publication service\n'
for attempt in {1..10}; do
  if curl --noproxy '*' -fsS --resolve coscircle.app:443:127.0.0.1 https://coscircle.app/yearbook/api/health -o "$backup/health.json" \
      && grep -q '"ok":true' "$backup/health.json"; then
    break
  fi
  sleep 1
done
grep -q '"ok":true' "$backup/health.json"
printf 'Checking /yearbook/\n'
for attempt in {1..10}; do
  if curl --noproxy '*' -fsS --resolve coscircle.app:443:127.0.0.1 https://coscircle.app/yearbook/ -o "$backup/served-index.html" \
      && grep -q '角色預告所' "$backup/served-index.html"; then
    break
  fi
  sleep 1
done
grep -q '角色預告所' "$backup/served-index.html"
printf 'Checking /yearbook/script.js\n'
curl --noproxy '*' -fsSI --resolve coscircle.app:443:127.0.0.1 https://coscircle.app/yearbook/script.js >/dev/null
printf 'Checking CosCircle routes\n'
curl --noproxy '*' -fsSI --resolve coscircle.app:443:127.0.0.1 https://coscircle.app/ >/dev/null
curl --noproxy '*' -fsSI --resolve coscircle.app:443:127.0.0.1 https://coscircle.app/app/ >/dev/null
curl --noproxy '*' -fsSI --resolve coscircle.app:443:127.0.0.1 https://coscircle.app/admin/ >/dev/null
curl --noproxy '*' -fsS --resolve coscircle.app:443:127.0.0.1 https://coscircle.app/api/health >/dev/null
trap - EXIT
rm -f "$archive" "/tmp/cosplay-yearbook-install-${release_id}.sh"
printf 'Deployed https://coscircle.app/yearbook/ from %s\n' "$release_id"
