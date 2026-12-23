#!/usr/bin/env bash
# Install the exact Linux arm64 lock into an empty project volume. A populated
# volume is never wiped. Choose a new CLAW_VOLUME to make a clean installation.
set -euo pipefail
image='node@sha256:d1ad65ef0c4244223de9fb5fb5752cf756231585484fd1de67e1d66e156ca4c5'
docker run --rm -v "${CLAW_VOLUME:-shiftproof-claw-001}:/claw" -v "$PWD/deps/arm64:/lock:ro" -w /claw "$image" sh -eu -c '
 if test -x node_modules/.bin/openclaw; then
  node -e "if(require(\"./node_modules/openclaw/package.json\").version!==\"2026.12.17\") throw Error(\"Choose a new CLAW_VOLUME for OpenClaw 2026.12.17\")"
  echo "Using existing OpenClaw 2026.12.17 installation."
  exit 0
 fi
 if test -d node_modules; then
  echo "Existing incomplete volume. Supply an empty CLAW_VOLUME and retry." >&2
  exit 1
 fi
 cp /lock/package*.json .
 npm ci --no-audit --no-fund
 node -p "require(\"./node_modules/openclaw/package.json\").version"
'
