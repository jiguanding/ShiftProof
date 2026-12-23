#!/usr/bin/env bash
set -euo pipefail
# Synapse owns an isolated network namespace. The reviewer shares its loopback only.
network=none
if [[ "${SP_MATRIX:-1}" = 1 ]]; then
 chat="${SP_CHAT_CONTAINER:-shiftproof-chat}"
 if ! docker inspect "$chat" >/dev/null 2>&1; then bash scripts/matrix-local.sh; fi
 test "$(docker inspect -f '{{.HostConfig.NetworkMode}} {{index .Config.Labels "shiftproof.sandbox"}}' "$chat")" = 'none matrix'
 network="container:$chat"
fi
exec docker run --rm --init --network "$network" --name "${REVIEW_CONTAINER:-shiftproof-review}" \
 -v "$PWD/.runtime/precision-review-v7-050353f4cf5e/scripts:/work/scripts:ro" -v "$PWD/app:/work/app:ro" -v "$PWD/.runtime:/work/.runtime" -v "$PWD/ShiftProof.html:/work/ShiftProof-Scope.html:ro" -w /work -v "${CLAW_VOLUME:-shiftproof-claw-001}:/claw:ro" \
 -e OPENCLAW_BIN=/claw/node_modules/.bin/openclaw -e SP_MATRIX="${SP_MATRIX:-1}" \
 -e SP_PRECISION="${SP_PRECISION:-1}" -e LLAMA_SERVER_BIN="${LLAMA_SERVER_BIN:-/work/.runtime/llama/llama-b13574/llama-server}" \
 -e SP_DISPATCH_MODE="${SP_DISPATCH_MODE:-release}" \
 -e SHIFTPROOF_MODEL_PATH="${SHIFTPROOF_MODEL_PATH:-/work/.runtime/dispatch.gguf}" \
 -e SHIFTPROOF_BASE_PORT="${SHIFTPROOF_BASE_PORT:-19772}" \
 node@sha256:d1ad65ef0c4244223de9fb5fb5752cf756231585484fd1de67e1d66e156ca4c5 node scripts/rpc-entry.mjs
