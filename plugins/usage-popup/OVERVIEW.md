# usage-popup — True-sync Token/Cost Ledger

A two-half DeepSeek Harness plugin that keeps a true-sync token and cost ledger. The host half hooks the global `llm/stream` and `session/event` feeds, wraps `POST` model `fetch` calls, persists JSONL records under `$DSH_HOME/usage-popup/`, and serves `/usage-popup/api/*`; the web client registers `True-sync ledger` into `plugin-launcher`'s shared tool registry (id `usage-popup.ledger`) and mounts one root panel (`shell.overlay`), merges host records with a bounded `localStorage` ledger, and shows per-chat usage, costs, balance/runway, routed-worker rows, and dashboard imports.

## File Dictionary

| File | Purpose |
| --- | --- |
| [`src/index.tsx`](./src/index.tsx) | Web client entrypoint (`name = 'usage-popup'`, `inject = ['slots', 'sessions']`, `apply(ctx)`). Registers `usage-popup.ledger` into `plugin-launcher`, wires `shell.overlay` + the null `save-token-strip` cell, and renders `ChatSelect`, `SaverPanel`, and `LedgerHud` (with gated timers/DOM observers, pagination catch-up loop, and 10,000-entry `localStorage` cap). |
| [`src/client/`](./src/client/) | Modular client helpers: `types.ts`, `shared.ts`, `launcher-bridge.ts` (v1 registry contract with `normalizeTool` and `select()` error isolation), `pricing.ts` (RMB rate cards, UTC peak windows, calendar helpers), `import.ts` (`parseDashboardExport` CSV/TSV/JSON), and `styles.ts`. |
| [`src/host.ts`](./src/host.ts) | Host bundle entry (`name = 'usage-popup'`, `apply(ctx)`). Creates `UsageStore` and `Collector`, installs the fetch transport, subscribes to `session/event` and `llm/stream` with `{ global: true }`, registers `/usage-popup` routes (including clean disposal of late `ctx.inject(['webServer'])` routes), and returns a disposer. |
| [`src/host/collector.ts`](./src/host/collector.ts) | Collector: server-tool fees (`$0.00075`/request), 5-second `claimToolFee` dedupe, `canonicalServerTool`, `serverToolFee`, session metadata, `normalizeUsage` (clamped ≥ 0), bounded `sessions` map (2,000) and `emittedTools` set, `Collector`, and `wrapLlmStream`. |
| [`src/host/route.ts`](./src/host/route.ts) | Web server handler: `ROUTE_PREFIX`, `USAGE_PATH`, `HEALTH_PATH`, `MAX_LIMIT = 500`. `GET /api/usage?since=<seq>` returns `{format, version, cursor, latestCursor, hasMore, records[]}` (advancing `cursor` to the last returned record's `seq` so >500-record bursts never skip); `GET /api/health` includes `loadErrors`/`writeErrors`. |
| [`src/host/store.ts`](./src/host/store.ts) | Append-only JSONL store (`MAX_RECORDS = 20_000`, `ROTATE_BYTES = 32 MiB`) with binary-search `since()`, single-shot directory creation, and `maxSeq` preservation across boot rotation. |
| [`src/host/transport.ts`](./src/host/transport.ts) | Global `fetch` wrapper: injects `stream_options.include_usage` on `POST /chat/completions`, observes `POST` model endpoints only, uses high-water `Math.max` for cumulative SSE `server_tool_use` frames, and restores cleanly without clobbering newer wrappers. |
| [`scripts/build.mjs`](./scripts/build.mjs) | TypeScript compiler build: bundles `src/index.tsx` + `src/client/**/*.ts(x)` into `dist/client.js` (`window.__ModuleLoader__` factory with internal module map) and emits ESM host modules (`dist/index.js`, `dist/host/*.js`). |
| [`dist/`](./dist/) | Generated host (`dist/index.js`, `dist/host/*.js`) and client (`dist/client.js`) build output. |
| [`package.json`](./package.json) | Package manifest `usage-popup@0.3.0` (`main`/`exports`, `files`, `dsh.bundle`/`dsh.client`, `engines.dsh ^0.3.0-rc.1`, peer deps Cordis `~4.2.0` / React 18/19, `build`/`test`/`prepack` scripts). |
| [`cordis.patch.yml`](./cordis.patch.yml) | Profile bundle patch inserting the `usage-popup` row. |
| [`ARCHITECTURE.md`](./ARCHITECTURE.md) | Deep-dive maintenance map: architecture diagram, Cordis injection/slot contracts, attribution rules, release checklist, failure modes, and invariants. |
| [`test/_harness.mjs`](./test/_harness.mjs) | Shared test harness: isolated `os.tmpdir()` host transpile (no `test/.build/` dirt) and in-memory multi-file client bundle evaluator. |
| [`test/logic.test.mjs`](./test/logic.test.mjs) | 75 checks: pricing, ledger merge/migration, reconciliation, dashboard import, projection gate. |
| [`test/host.test.mjs`](./test/host.test.mjs) | 105 checks: store, collector, tool fees, session metadata, route pagination, health errors, async `webServer` disposal. |
| [`test/transport.test.mjs`](./test/transport.test.mjs) | 62 checks: fetch wrapper, `POST`-only gating, `include_usage`, SSE cumulative tool max, stats/restore. |
| [`test/integration.test.mjs`](./test/integration.test.mjs) | 55 checks: host `apply()` against fake `ctx`, route registration, record → ledger flow, reconciliation. |
| [`test/client.test.mjs`](./test/client.test.mjs) | 28 checks: slot wiring, `buildChatOptions`, and `launcherRegistry` validation/error isolation. |
| [`usage-popup-0.3.0.tgz`](./usage-popup-0.3.0.tgz) | Current packed release. `profiles/desktop/package.json` installs this file via `file:`. |
| [`OVERVIEW.md`](./OVERVIEW.md) | This feature dictionary. |

## How It Works & Wiring

- **Entrypoints & Mounting:** the profile bundle installs `usage-popup`; `cordis.patch.yml` inserts the `usage-popup` row, `dsh.client` loads `dist/client.js` into the Web UI, and the host row loads `dist/index.js` serving `/usage-popup/api/usage` and `/usage-popup/api/health`.
- **Slots:** registers `usage-popup.ledger` into `plugin-launcher`'s global registry, contributes one `shell.overlay` panel (`usage-popup-ledger`), and keeps a null `save-token-strip` cell on `conversation.composer.dock`.
- **Host pipeline:** `llm/stream` and `session/event` (global) feed `Collector`, `UsageStore` appends JSONL records, and the client polls `/usage-popup/api/usage` every 10 s (looping up to 10 pages per tick when `hasMore: true`). When the host is inactive, the client falls back to session projection deltas.
- **Related Docs:** [`ARCHITECTURE.md`](./ARCHITECTURE.md) for invariants and release checklist; [`../../profiles/desktop/OVERVIEW.md`](../../profiles/desktop/OVERVIEW.md) for profile install; [`../../packages/dsh-tier-router/OVERVIEW.md`](../../packages/dsh-tier-router/OVERVIEW.md) for `/tier-router/api/usage`.

## Build, Verification & Caveats

```bash
cd plugins/usage-popup
npm run build   # -> dist/index.js, dist/client.js, dist/host/*.js
npm test        # build + all 5 suites (325 checks total)
npm pack        # -> usage-popup-0.3.0.tgz (prepack runs build)
```

- **Full DSH restart is required** after installing a new build so the host collector/routes reload.
- **Windows caption band:** `hudTopInset()` clamps `top` below the 40px `-webkit-app-region: drag` strip and `hudStyle` sets `-webkit-app-region: no-drag`.
- **Background work gating:** `LedgerHud` stays mounted when closed to keep host/balance syncs alive, but gates its 1 s clock tick on `open && !minimized` and its DOM `MutationObserver` on `open` when projection metadata is missing.
