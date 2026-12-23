#!/usr/bin/env bash
# macOS on Apple Silicon, or an ARM64 Linux Docker host.
set -euo pipefail
mkdir -p .runtime/llama
fetch_verified(){
 local target="$1" digest="$2" url="$3"
 if ! test -f "$target"; then
  curl -fL --retry 4 --retry-all-errors -o "$target.part" "$url"
  echo "$digest  $target.part" | shasum -a 256 -c -
  mv "$target.part" "$target"
 fi
 echo "$digest  $target" | shasum -a 256 -c -
}
fetch_verified .runtime/dispatch.gguf 3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597 \
 'https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/resolve/a06e946bb6b655725eafa393f4a9745d460374c9/Qwen3-4B-Instruct-2507-Q4_K_M.gguf'
fetch_verified .runtime/llama.tar.gz d8804a2385ca78052b010a9c45a541bc68afb24eb3e531250af9b568d5b7055f \
 'https://github.com/ggml-org/llama.cpp/releases/download/b13574/llama-b13574-bin-ubuntu-arm64.tar.gz'
tar xzf .runtime/llama.tar.gz -C .runtime/llama
bash scripts/setup-gateway.sh
if [[ "${SP_MATRIX:-1}" = 1 ]]; then bash scripts/matrix-local.sh; fi
