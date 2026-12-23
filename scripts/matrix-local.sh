#!/usr/bin/env bash
# Isolated local Matrix. No host ports, federation, registration or external accounts.
set -euo pipefail
image="matrixdotorg/synapse@sha256:51cd87504ab4e6816d5587f2c75f5a3f7da3af348fa74feaf5003c01906e0d2e"
name="${SP_CHAT_CONTAINER:-shiftproof-chat}"
vol="${SP_CHAT_VOLUME:-shiftproof-chat-v1}"
umask 077
mkdir -p .runtime/private
if ! docker image inspect "$image" >/dev/null 2>&1; then docker pull "$image"; fi
if ! docker volume inspect "$vol" >/dev/null 2>&1; then
 docker volume create "$vol" >/dev/null
fi
if ! docker run --rm --network none --entrypoint sh -v "$vol:/data:ro" "$image" -c 'test -s /data/homeserver.yaml'; then
 docker run --rm --network none -v "$vol:/data" -e SYNAPSE_SERVER_NAME=shiftproof.test -e SYNAPSE_REPORT_STATS=no "$image" generate
fi
if ! docker container inspect "$name" >/dev/null 2>&1; then
 # One isolated loopback address is shared by three fixture clients and
 # multiple browser sessions. Keep Synapse's failed-login budget unchanged.
 docker run --rm --network none --entrypoint sh -v "$vol:/data" "$image" -c '
  test "$(grep -c "^server_name: .*shiftproof.test" /data/homeserver.yaml)" -eq 1
  if ! grep -q "^rc_login:" /data/homeserver.yaml; then
   printf "\nrc_login:\n  address: {per_second: 0.2, burst_count: 12}\n  account: {per_second: 0.1, burst_count: 6}\n" >> /data/homeserver.yaml
  fi'
 docker run --rm --network none --name "$name" --label shiftproof.sandbox=matrix -v "$vol:/data" -d "$image"
fi
test "$(docker inspect -f '{{.HostConfig.NetworkMode}} {{index .Config.Labels "shiftproof.sandbox"}}' "$name")" = 'none matrix'
for i in {1..90}; do
 if docker exec "$name" curl -fsS http://127.0.0.1:8008/health >/dev/null 2>&1; then break; fi
 sleep 1
done
docker exec "$name" curl -fsS http://127.0.0.1:8008/health >/dev/null
for user in clerk maya sofia; do
 file=".runtime/private/$user.txt"
 if ! test -f "$file"; then
  node -p "require('node:crypto').randomBytes(18).toString('base64url')" > "$file"
 fi
 docker exec -i "$name" register_new_matrix_user --exists-ok --no-admin -u "$user" --password-file /dev/stdin -c /data/homeserver.yaml http://127.0.0.1:8008 < "$file"
done
echo 'Local Matrix is ready. Sandbox passwords are in .runtime/private/ and must not be packaged.'
