# Reproducing ShiftProof

Run commands from the repository root. Choose the offline checks or a live session. The hosted pages remain usable when the local machine is off.

## Offline verification

Use Node.js 24 and npm on macOS or Linux, with `shasum` available. The trace audit uses symbolic links. The first installation needs network access to the npm registry.

```sh
npm ci --prefix scripts/tracing --ignore-scripts --no-audit --no-fund
npm test
```

- The core suite runs 13 dispatch checks and 12,000 deterministic state transitions with seed `1943919`. It checks retries, stale revisions, mixed updates, denial, approval, revocation and lookup isolation. These generated transitions do not call an LLM.
- The handoff verifier matches the two recorded flows to nine Gateway sessions and 37 tool calls. Use **Check slips** in `ShiftProof.html` to follow one code through a change. The recorded codes are examples and cannot activate a new shift.
- The trace audit reconstructs both instrumented variants and verifies their source hashes, model request sequence, tool arguments and results, SDK spans and relay receipts. It also tests tampering and checks the data used by `ShiftProof-Sentry.html`. The published screenshots show selected traces in Sentry. A relay HTTP success alone only shows acceptance by the endpoint.

## Local model and worker

The tested live path uses an Apple Silicon Mac with Docker running, Node.js 24, npm, curl, tar and shasum. Reserve several GB for the model, Docker images and dependencies. The setup script pins the Qwen3-4B-Instruct-2507 Q4_K_M weights and llama.cpp b13574. OpenClaw 2026.12.17 is installed into a Docker volume. The first native run also fetches the macOS llama.cpp build. The ARM64 Linux CPU path is available but was not rechecked for this snapshot.

```sh
SP_MATRIX=0 bash scripts/setup-arm64.sh
node scripts/precision/reviewer.mjs --check
npm run live
```

Wait for the ready message. Open [Try a message](http://127.0.0.1:19777/) or run this in a second terminal to exercise the actual comparison and worker endpoints.

```sh
node scripts/showcase/check-live.mjs
```

To check a continuous shift, open the [shift desk](http://127.0.0.1:19775/#desk). Save the North ID, send `Move pickup to South.` as Maya and save the South ID. Send `Cancel pickup.` as Maya with a newer revision. Paste each saved ID into the [worker lookup](http://127.0.0.1:19776/slip). Inspect the events that replaced and revoked the two codes. The key and crew IDs should still work.

Stop the foreground process with Ctrl+C before starting another session. Keep the services on loopback. These are fictional identities on a trusted local machine. The reviewer and worker run on separate ports. Anyone with access to the reviewer can simulate a lead.

For the optional Matrix room, use a separate container and volume if another installation is present. The following commands start an isolated Synapse sandbox with no published chat port. Keep the same environment variables throughout the session.

```sh
export SP_CHAT_CONTAINER=shiftproof-chat-review SP_CHAT_VOLUME=shiftproof-chat-review
bash scripts/matrix-local.sh
npm run replay
node scripts/precision/reviewer.mjs --chat
```

Use **Matrix room** on the reviewer. After stopping it, `docker stop "$SP_CHAT_CONTAINER"` stops that sandbox. Keep the local password files and volume together.

## Trace a new run

Use the same setup and SDK installation. Start one variant at a time. The live comparison above uses the recorded OpenClaw baseline. The trace launcher adds SDK hooks in a fresh directory. The `distinct` variant also changes the one-candidate path. The `v7` string in the receipt is the base protocol identifier. [The launcher](../scripts/tracing/run.mjs) checks each source substitution and writes a new profile with the resulting hashes.

```sh
npm run replay
node scripts/tracing/run.mjs distinct
```

In a second terminal, set `d` to the printed Capture directory. Set `container` to the name in the private log filename, without the directory or `.log`. Replace both examples below. Wait for readiness before running the commands.

```sh
d=.runtime/sp-observe-distinct-REPLACE_ME
container=shiftproof-judge-REPLACE_ME
node scripts/tracing/demo.mjs "$d"
docker exec -w /work "$container" node scripts/gateway-crosscheck.mjs --history "$d/history.json" "$d/gateway.json" --native
node scripts/tracing/export.mjs "$d"
```

The short demonstration creates a North approval, moves pickup to South, then asks for the cycling-event entrance. The recorded outcome opens E005 and leaves the change in review. Exact timings, identifiers and model results can differ.

For the paired study, start `node scripts/tracing/run.mjs original` and then `node scripts/tracing/run.mjs distinct` in separate sessions. For each, substitute `node scripts/tracing/study.mjs "$d"` for the demo command above. Use one fresh capture per study, avoid other UI actions, and run the Gateway cross-check while that reviewer is still running. Each study has three setup turns and twelve probes.

### Optional Sentry delivery

The reviewer records SDK envelopes locally. The test suite and export command above never upload them. To send a new sandbox capture to your own Sentry SaaS project, use `node scripts/tracing/configure.mjs` and the temporary loopback form, or supply `SENTRY_DSN` privately. No Sentry API token is needed. Inspect [the attribute allowlist](../scripts/tracing/export.mjs) before enabling delivery.

```sh
node scripts/tracing/export.mjs "$d" --send
```

After delivering both complete studies, run `node scripts/tracing/audit.mjs "$originalDir" "$distinctDir"` with the two capture paths. This check requires relay receipts. The bundled evidence already includes those receipts for the published experiment.

## Data boundaries

Use only fictional data. The selected files in `evidence/` contain scenario messages, model decisions, trace IDs, tool results and timing data. Raw local sessions, passwords, models and DSNs stay outside version control. Keep `.runtime/` and `.shiftproof-sentry-dsn` private. If a release source changes, the manifests in `engine/` will fail verification. Keep the recorded fixtures intact when testing modifications.
