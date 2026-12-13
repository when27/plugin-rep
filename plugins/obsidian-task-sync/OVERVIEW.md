# obsidian-task-sync — Vault Bridge, Daily Checklist & Skill Tree

A DeepSeek Harness plugin that bridges an Obsidian vault folder into the Web UI. The host half (`src/host.js` + `src/host/fs-vault.js`) runs a same-origin, token-authenticated filesystem API with an SSE watcher over checklist and skill-tree Markdown files; the web client (`src/client.tsx` + `src/client/*`) registers its `Obsidian checklist` tool into `plugin-launcher` and renders a draggable, non-modal floating widget with a daily checklist, focus timer, rollover, and a game-style skill-tree canvas.

## File Dictionary

| File | Purpose |
| --- | --- |
| [`src/host.js`](./src/host.js) | Host half: `name = 'obsidian-task-sync'`, `inject = ['webServer']`, `apply(ctx)` (disposes routes, index-inject, and active SSE streams). Implements `/obsidian-task-sync` routes, constant-time token checks, same-origin checks, `fs.watch` + SSE stream (`persistent: false`, `file` validation, backpressure close/error race), YAML-frontmatter-aware Markdown parsers, and CRLF-safe exact-line mutators. |
| [`src/host/fs-vault.js`](./src/host/fs-vault.js) | Vault containment & filesystem primitives: `HttpError`, `requireRoot`, symlink-safe containment (`inspectContainedFile`), null-byte/control-char rejection, `readBoundedFile`, `revisionOf`, `atomicWrite` (with Windows `EPERM`/`EBUSY` retry), and `sanitizeName`. |
| [`src/client.tsx`](./src/client.tsx) | Web client entrypoint (`name`, `inject = ['slots', 'locale']`, `apply(ctx)`): registers `obsidian-task-sync.checklist` into `plugin-launcher`, mounts the `shell.overlay` widget, and hosts `BridgeApi`/`ChecklistBridge`, `ChecklistApp`, `SkillTreeApp`, `FocusTimer`, and `FloatingWidget`. |
| [`src/client/`](./src/client/) | Extracted client modules: `launcher.ts` (v1 registry contract with `normalizeTool` and `select()` error isolation), `locale.ts` (`en`/`zh` dictionaries), `skill-tree-model.ts` (rank model and tidy tree layout), and `styles.css`. |
| [`scripts/build.mjs`](./scripts/build.mjs) | Build script: bundles `src/client.tsx`, `src/client/*.ts`, and `src/client/styles.css` into `dist/client.js` (`window.__ModuleLoader__` format) and copies `src/host.js` + `src/host/*.js` into `dist/index.js` + `dist/host/*.js`. |
| [`package.json`](./package.json) | Package manifest `obsidian-task-sync@0.1.0` (`main`/`exports`, `files` including `dist/host/*.js`, `dsh.bundle`/`dsh.client` injecting `@deepseek-ai/dsh-client-ui-renderer` and `@deepseek-ai/dsh-client-locale`, `engines.dsh ^0.3.0-rc.1`, peer deps Cordis `~4.2.0` / React 18/19, `build`/`test`/`pack`/`prepack` scripts). |
| [`cordis.patch.yml`](./cordis.patch.yml) | Profile bundle patch inserting the `obsidian-task-sync` row. |
| [`locale/en.json`](./locale/en.json) & [`locale/zh.json`](./locale/zh.json) | Bundle metadata strings used by the Web UI locale registry. |
| [`icon.svg`](./icon.svg) | Bundle icon (64×64 SVG). |
| [`README.md`](./README.md) | User-facing documentation: features, install/pack, daily workflow, Markdown formats, and security model. |
| [`tests/backend.test.mjs`](./tests/backend.test.mjs) | 25 Node tests: task/tree parsing, YAML frontmatter skipping, CRLF preservation & EOF deletion, symlink/null-byte security, rollover, and filename validation. |
| [`tests/bridge.test.mjs`](./tests/bridge.test.mjs) | Real-HTTP integration test: token/origin enforcement, invalid `/events?file=`, read/write/toggle/rollover, stale-revision 409, and cleanup. |
| [`tests/client-smoke.mjs`](./tests/client-smoke.mjs) | Server-renders the skill-tree canvas and focus timer, tests duration parsing, tag pills, `launcherRegistry` validation/isolation, and built bundle markers. |
| [`obsidian-task-sync-0.1.0.tgz`](./obsidian-task-sync-0.1.0.tgz) | Packed release (`npm pack` output). `profiles/desktop/package.json` installs this file via `file:`. |
| [`OVERVIEW.md`](./OVERVIEW.md) | This feature dictionary. |

## How It Works & Wiring

- **Entrypoints & Mounting:** `cordis.patch.yml` inserts `obsidian-task-sync`; `dsh.client` loads `dist/client.js` and the host mounts `/obsidian-task-sync/*` + SSE on the Harness Web server.
- **Token/authentication:** a per-process random token is injected via `webserver/index-inject` (`__OBSIDIAN_TASK_SYNC__`) or fetched via `GET /obsidian-task-sync/bootstrap` (admitted via `dsh-host-webserver` `auth: 'required'` `PeerScope` on DSH `0.3.0-rc.1+`, with legacy `connection.admit()` fallback). All token comparisons use `crypto.timingSafeEqual`, and cross-origin `Origin`/`Sec-Fetch-Site` requests are rejected.
- **File conventions & safety:** checklists are `YYYY-MM-DD-Checklist-<Title>.md` and may sit in nested folders up to 4 levels deep (ids are vault-relative paths such as `Checklist/November 2026/2026-11-28-Checklist-Daily.md`; hidden folders are skipped). New checklists and rollovers follow the newest file's folder, mapping month folders (`November 2026`, `2026-11`) to the new date's month. Skill trees are `SkillTrees-<Name>.md` at the vault root. The watcher is recursive. Control characters, traversal, hidden segments, and any path whose resolved location (symlinks/junctions included) leaves the vault root are rejected. Writes use temp-file + `rename` with Windows lock retries.
- **Live sync:** `fs.watch(..., { persistent: false })` pushes edits over SSE; a 6-second poll activates only when SSE is degraded (`status !== 'live'`) without overwriting `'polling'` back to `'live'`.
- **Related Docs:** [`README.md`](./README.md) for user/format docs; [`../../AGENTS.md`](../../AGENTS.md) for restore steps.

## Build, Verification & Caveats

```bash
cd plugins/obsidian-task-sync
npm test        # build + backend (25) + bridge + client-smoke
npm run build   # dist/index.js, dist/host/*.js, dist/client.js
npm pack        # -> obsidian-task-sync-0.1.0.tgz (prepack runs build)
```

- **Vault folder must already exist** — the plugin never creates the Obsidian vault itself.
- **Restart requirement:** host code loads at boot, so changes to `src/host.js` or `src/host/*.js` require a full DSH restart.
- **Windows caption band:** overlay drag clamping uses a 40px fallback inset and `-webkit-app-region: no-drag`.
- **No pop-out window:** the desktop renderer denies `window.open`; the widget renders in-app via `shell.overlay`.
