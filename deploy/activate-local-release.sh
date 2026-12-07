#!/usr/bin/env bash
set -Eeuo pipefail

release_id="${1:-}"
if [[ ! "$release_id" =~ ^[0-9]{8}-[0-9]{6}-[a-f0-9]{8}-[a-f0-9]{8}$ ]]; then
  echo "Invalid release ID." >&2
  exit 1
fi

cd /opt/devforge
stage=".deploy-$release_id"
previous="$stage/previous"
node=/opt/node/bin/node

exec 9>.deploy.lock
if ! flock -n 9; then
  echo "Another release is being activated." >&2
  exit 1
fi
if systemctl is-active --quiet devforge-update.timer || systemctl is-active --quiet devforge-update.service; then
  echo "The server updater is active. Stop it before using the local release script." >&2
  exit 1
fi

test -f "$stage/server.tar"
test -f "$stage/dist/index.html"
test -d server
test -d dist
mkdir -- "$previous"
tar -xf "$stage/server.tar" -C "$stage"
test -f "$stage/server/index.js"
test -f "$stage/server/resume.js"
while IFS= read -r -d '' file; do
  "$node" --check "$file"
done < <(find "$stage/server" -type f -name '*.js' -print0)

health_check() {
  local attempt
  for ((attempt = 1; attempt <= 30; attempt++)); do
    if curl -fsS --max-time 2 http://127.0.0.1:3000/api/health >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  return 1
}

rollback() {
  local status=$? part restore_failed=0
  if ((status == 0)); then return; fi
  trap - EXIT HUP INT TERM
  set +e
  echo "Activation failed. Restoring the previous frontend and backend." >&2
  systemctl stop devforge || restore_failed=1
  for part in server dist; do
    if [[ -e "$previous/$part" || -L "$previous/$part" ]]; then
      if [[ -e "$part" || -L "$part" ]]; then
        mv -T -- "$part" "$stage/failed-$part" || { restore_failed=1; continue; }
      fi
      mv -T -- "$previous/$part" "$part" || restore_failed=1
    fi
  done
  if ((restore_failed == 0)) && systemctl start devforge && health_check; then
    echo "Rollback succeeded. Failed release kept in $stage." >&2
  else
    echo "Rollback needs manual recovery. Inspect $stage and devforge service status." >&2
  fi
  exit "$status"
}

echo "Backing up the live database with the current server code."
runuser -u devforge -- "$node" server/backup.js

trap rollback EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM
systemctl stop devforge
mv -T -- server "$previous/server"
mv -T -- dist "$previous/dist"
mv -T -- "$stage/server" server
mv -T -- "$stage/dist" dist
systemctl start devforge
health_check
trap - EXIT HUP INT TERM
echo "Release activated. Previous frontend and backend kept in $previous."
