#!/usr/bin/env bash
# Stage a protected deployment. The frozen experimental launchers stay intact.
set -euo pipefail
export REVIEW_CONTAINER="${REVIEW_CONTAINER:-shiftproof-review}"
[[ "$REVIEW_CONTAINER" =~ ^shiftproof-[a-zA-Z0-9_-]+$ ]] || exit 2
if docker inspect "$REVIEW_CONTAINER" >/dev/null 2>&1;then
 echo 'A reviewer already exists with this name. Use the running one.' >&2;exit 1
fi
export SP_PRECISION=1 SP_DISPATCH_MODE=release
build="$(node scripts/stage.mjs)"
echo "$build"
dir="$(printf '%s\n' "$build"|tail -1)"
[[ "$dir" =~ ^\.runtime/precision-review-v[0-9]+-[0-9a-f]+$ ]] || exit 2
(cd "$dir" && shasum -a 256 -c serving.sha256 >/dev/null && shasum -a 256 -c client.sha256 >/dev/null)
case "${SP_ENGINE:-linux}" in
 linux)exec bash "$dir/live.sh";;
 native)
  export SP_SOCKET="${SP_SOCKET:-$(cat .runtime/precision-socket)}"
  [[ -S "$SP_SOCKET" ]] || { echo 'Start native.sh first.' >&2;exit 2; }
  export LLAMA_SERVER_BIN=/work/scripts/precision/native-child.mjs
  ;;
 *) echo 'Choose linux or native.' >&2;exit 2;;
esac
log=()
if [[ -n "${SP_INFERENCE_LOG:-}" ]];then
 [[ "$SP_INFERENCE_LOG" =~ ^\.runtime/[a-zA-Z0-9_-]+\.jsonl$ ]]||exit 2
 log+=("$SP_INFERENCE_LOG")
fi
bash "$dir/live.sh" & p=$!
# Bash 3.2 treats an empty array as unbound under nounset.
if [[ "${#log[@]}" == 1 ]];then
 node scripts/precision/native-host.mjs "${log[0]}" & link=$!
else
 node scripts/precision/native-host.mjs & link=$!
fi
stop(){
 kill "$link" 2>/dev/null||true
 if kill -0 "$p" 2>/dev/null;then docker stop -t 10 "$REVIEW_CONTAINER" >/dev/null 2>&1||true;fi
}
trap stop EXIT
trap 'exit 130' INT TERM
wait "$p"
