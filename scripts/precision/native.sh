#!/usr/bin/env bash
# Optional Apple Silicon inference. Standard Linux launch remains available.
# This runs the pinned server in the foreground, with a private Unix socket.
set -euo pipefail
[[ "$(uname -s)/$(uname -m)" = Darwin/arm64 ]] || { echo 'Use the Linux launcher on this machine.' >&2;exit 2; }
umask 077
dir=.runtime/native-llama
mkdir -p "$dir"
archive="$dir/b13574.tar.gz"
pin=9d8341cafcb9c4c1b56ac4d80b4ad4cc0d52b0cf1c9a6745eb00bb360d777fc8
if ! test -f "$archive"; then
 curl -fL --retry 3 'https://github.com/ggml-org/llama.cpp/releases/download/b13574/llama-b13574-bin-macos-arm64.tar.gz' -o "$archive.part"
 echo "$pin  $archive.part"|shasum -a 256 -c -
 mv "$archive.part" "$archive"
fi
echo "$pin  $archive"|shasum -a 256 -c -
echo '3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597  .runtime/dispatch.gguf'|shasum -a 256 -c -
build="$dir/llama-b13574/llama-server"
if ! test -x "$build"; then tar xzf "$archive" -C "$dir";fi
test -x "$build"
location="${1:-.runtime/precision-socket}"
[[ "$location" =~ ^\.runtime/[a-zA-Z0-9_-]+$ ]]||exit 2
if test -s "$location" && test -S "$(cat "$location")";then echo 'Use the running private listener or specify a different local path.' >&2;exit 1;fi
sock="$(mktemp -d /tmp/shiftproof-local-XXXXXX)/inference.sock"
printf '%s\n' "$sock" >"$location"
echo "Use SP_SOCKET=\$(cat $location) in the collector terminal after startup."
args=(--model .runtime/dispatch.gguf --host "$sock" --alias shiftproof-local --ctx-size 8192 --parallel 1 --threads 4 --jinja --temp 0 --cache-ram 256 --no-webui)
if [[ "${SP_CACHE:-0}" == 0 ]]; then args+=(--no-cache-prompt);fi
exec "$build" "${args[@]}"
