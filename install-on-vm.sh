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
  if [[ -n "$old_target" ]]; then
    ln -sfn "$old_target" "${current}.next"
    mv -Tf "${current}.next" "$current"
  else
    rm -f "$current"
  fi
  nginx -t && systemctl reload nginx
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
for file in index.html script.js styles.css; do
  test -s "${release_dir}/${file}"
  chmod 0644 "${release_dir}/${file}"
done
cp "$config" "$backup/nginx.conf"
trap rollback_on_failure EXIT

ln -sfn "$release_dir" "${current}.next"
mv -Tf "${current}.next" "$current"

python3 - "$config" <<'PY'
from pathlib import Path
import sys

path = Path(sys.argv[1])
config = path.read_text()
marker = '  # cosplay-yearbook route\n'
if marker not in config:
    if 'location ^~ /yearbook/' in config:
        raise SystemExit('An unrelated /yearbook/ route already exists')
    needle = '  location / {\n    try_files $uri $uri/ /index.html;\n  }'
    if config.count(needle) != 1:
        raise SystemExit('Unexpected CosCircle HTTPS route layout')
    route = (
        marker
        + '  location = /yearbook { return 301 /yearbook/; }\n'
        + '  location ^~ /yearbook/ {\n'
        + '    alias /var/www/coscircle/yearbook/current/;\n'
        + '    index index.html;\n'
        + '  }\n\n'
    )
    path.write_text(config.replace(needle, route + needle, 1))
PY

nginx -t
systemctl reload nginx
nginx -T 2>/dev/null > "$backup/loaded-nginx.conf"
grep -q 'location ^~ /yearbook/' "$backup/loaded-nginx.conf"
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
