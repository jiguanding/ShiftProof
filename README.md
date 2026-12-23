# ShiftProof

**The van is back at North. Can the driver use yesterday’s North QR?**

No. A handoff ID identifies one instruction. Moving the pickup back to the same gate issues a new ID. A worker scanning the original sees which decision retired it.

[Try the handoff replay](https://shiftproof-demo.pages.dev/) · [Watch 42 seconds](https://shiftproof-demo.pages.dev/ShiftProof.mp4) · [Explore the Sentry traces](https://shiftproof-traces.pages.dev/) · [Watch 41 seconds](https://shiftproof-traces.pages.dev/watch)

## One sentence, two senders

> Move pickup to South.

| Sandbox sender | Qwen proposal | Policy decision | Original North QR | Current pickup |
| --- | --- | --- | --- | --- |
| Sofia, volunteer | South | `DENIED` | Valid | North |
| Maya, dispatch lead | South | `REPLACED` | Replaced | South, new ID |

Each sender starts with a separate copy of the same shift. The storage key and evening crew keep their IDs. In the continuous shift replay, follow one driver through subsequent decisions and check the old code again.

## Run the evidence first

Use Node.js 24 on macOS or Linux. From the repository root, the first command runs the ledger tests and builds `ShiftProof.html` with no dependencies. The next two install the pinned Sentry SDK and check both experiments.

```sh
npm run test:core
npm ci --prefix scripts/tracing --ignore-scripts --no-audit --no-fund
npm test
```

Open `ShiftProof.html` and `ShiftProof-Sentry.html` locally. Both replay recorded sandbox runs. The tests need no API keys, live model, Docker or Sentry account. To edit a message and get a **fresh** model response, follow the [live setup and reproduction guide](docs/Reproduction.md).

## What runs where

1. The [reviewer](scripts/dispatch/api.mjs) accepts sandbox messages. An optional [Matrix adapter](scripts/dispatch/matrix.mjs) maps known sender IDs to roles.
2. The [OpenClaw Gateway and MCP bridge](scripts/rpc-entry.mjs) execute a constrained tool sequence. [Qwen via llama.cpp](scripts/context/model.mjs) interprets wording. A [history lookup](scripts/precision/next/lookup.mjs) can open a prior decision for review. The host controls tool order.
3. The [ledger](scripts/dispatch/ledger.mjs) enforces role, revision and task boundaries. A lead can resolve a pending review. The [worker endpoint](scripts/worker.mjs) checks the submitted ID against current state and exposes no dispatch controls.
4. The [Sentry instrumentation](scripts/tracing/instrument.mjs) connects the agent turn, model requests and MCP tool spans. The [exporter](scripts/tracing/export.mjs) checks evidence and filters attributes before an optional upload.

## What tracing changed

Asking the model to rank one approval twice, once in each order, produced the same request twice. In the cycling example the second call used **131 tokens**. The [distinct-candidate change](scripts/tracing/run.mjs) treats one candidate as a single vote. A lone vote cannot establish consensus. Two genuinely different candidates still get the order check.

| Same 12 probes, excluding setup | Original | Distinct |
| --- | ---: | ---: |
| Model calls | 43 | 36 |
| Repeated requests | 5 | 0 |
| Input + output tokens | 5,348 | 4,455 |
| MCP tool calls | 52 | 52 |
| Missed matches | 1 | 1 |

All 12 paired decisions agree across variants. Both missed the [riders paraphrase](scripts/tracing/study.mjs). The total token difference includes downstream checks. Only 663 tokens belonged directly to repeated requests. [Inspect the paired results](docs/tracing/results.json) or compare the [before](docs/tracing/before.png) and [after](docs/tracing/after.png) screenshots.

## Evidence and limits

- [Handoff evidence](evidence/showcase) covers nine recorded Gateway sessions and 37 distinct tool calls, including seven worker checks in the Matrix scenario.
- [Trace evidence](evidence/tracing) covers two sets of 15 runs, each with three setup turns and 12 probes. A separate three-turn recording is excluded from the comparison. The [audit](scripts/tracing/audit.mjs) cross-checks local records, including request digests, Gateway call IDs and SDK spans. A local consistency check cannot authenticate the host.
- These are fictional pantry shifts. Roles are simulated, QR codes carry a lookup ID, and the local reviewer is intended for a trusted machine. These measurements establish behavior on the published cases only. No human time savings were measured.

[OpenClaw write-up](https://dev.to/jzewsidamxgq/shiftproof-the-van-is-back-at-north-would-you-accept-the-old-qr-4e0b) · [Sentry write-up](https://dev.to/jzewsidamxgq/one-approval-two-votes-how-sentry-exposed-a-131-token-repeat-in-shiftproof-777) · [Credits and rights](CREDITS.md)
