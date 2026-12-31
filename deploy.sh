#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "$0")" && pwd)"
release_id="$(git -C "$repo_root" rev-parse HEAD)"
vm_name="${VM_NAME:-coscircle-free-vm}"
zone="${ZONE:-us-west1-b}"
archive="$(mktemp "/tmp/cosplay-yearbook-${release_id}-XXXXXX.tgz")"
trap 'rm -f "$archive"' EXIT

tar --no-xattrs --no-mac-metadata -C "$repo_root" -czf "$archive" index.html script.js styles.css server.js
remote_archive="/tmp/cosplay-yearbook-${release_id}.tgz"
remote_installer="/tmp/cosplay-yearbook-install-${release_id}.sh"

gcloud compute scp --zone "$zone" "$archive" "${vm_name}:${remote_archive}" --quiet
gcloud compute scp --zone "$zone" "$repo_root/install-on-vm.sh" "${vm_name}:${remote_installer}" --quiet
gcloud compute ssh "$vm_name" --zone "$zone" --command="sudo bash '$remote_installer' '$remote_archive' '$release_id'" --quiet

curl --noproxy '*' -fsSI https://coscircle.app/yearbook/
curl --noproxy '*' -fsS https://coscircle.app/yearbook/api/health
curl --noproxy '*' -fsSI https://coscircle.app/
curl --noproxy '*' -fsS https://coscircle.app/api/health
