# AGENTS.md

Master repository dictionary and operating guide for `plugin-rep` (**DeepSeek Harness** setup). Humans should read [README.md](./README.md).

Every feature folder carries its own **`OVERVIEW.md`** dictionary (`<feature>/OVERVIEW.md`) with file maps, wiring, build/test commands, and caveats. Read only the feature you need.

## Feature Directory Dictionary

| Feature | Primary entrypoint | What it is |
| --- | --- | --- |
| [`profiles/desktop/`](./profiles/desktop/OVERVIEW.md) | [`cordis.patch.yml`](./profiles/desktop/cordis.patch.yml) | Active DSH profile config, bundle manifest, and model/preset defaults. |
| [`presets/architect-preset/`](./presets/architect-preset/OVERVIEW.md) | [`index.js`](./presets/architect-preset/index.js) | Role-split Architect/Worker preset, tool restrictions, and role-based reasoning-effort hooks. |
| [`plugins/plugin-launcher/`](./plugins/plugin-launcher/OVERVIEW.md) | [`src/index.tsx`](./plugins/plugin-launcher/src/index.tsx) | Unified **Plugin Tools** sidebar button, `shell.overlay` selection modal, and shared v1 tool registry. |
| [`plugins/usage-popup/`](./plugins/usage-popup/OVERVIEW.md) | [`src/index.tsx`](./plugins/usage-popup/src/index.tsx) | True-sync token/cost ledger panel; registers `True-sync ledger` into `plugin-launcher`. |
| [`plugins/obsidian-task-sync/`](./plugins/obsidian-task-sync/OVERVIEW.md) | [`src/host.js`](./plugins/obsidian-task-sync/src/host.js) | Obsidian vault SSE bridge, daily checklist widget, and skill-tree canvas; registers `Obsidian checklist` into `plugin-launcher`. |
| [`packages/dsh-tier-router/`](./packages/dsh-tier-router/OVERVIEW.md) | [`dsh-tier-router-0.6.0.tgz`](./packages/dsh-tier-router/dsh-tier-router-0.6.0.tgz) | Locally patched `dsh-tier-router@0.6.0` tarball and source patch files. |
| [`skills/modern-web-guidance/`](./skills/modern-web-guidance/OVERVIEW.md) | [`SKILL.md`](./skills/modern-web-guidance/SKILL.md) | Modern web development skill (`SKILL.md`) and 209 categorized guidance files. |

Deep-dive docs: [`plugins/usage-popup/ARCHITECTURE.md`](./plugins/usage-popup/ARCHITECTURE.md), [`plugins/obsidian-task-sync/README.md`](./plugins/obsidian-task-sync/README.md), [`packages/dsh-tier-router/README.md`](./packages/dsh-tier-router/README.md), [`skills/modern-web-guidance/SKILL.md`](./skills/modern-web-guidance/SKILL.md).

## Global operating rules — Architect / Worker

Enforced by [`presets/architect-preset/index.js`](./presets/architect-preset/index.js):

**ARCHITECT (main agent — no file/shell tools; delegation is its only action):**
- Delegate with untagged `subagent` / `subagent_fork` calls (no budget tag).
- Name exact files/paths, exact commands, and required output.
- Add: "Do not explore beyond this list; no broad searches, no unrelated tests."
- Never ask a worker to investigate, explore, find out, or survey the repo.
- Use the fewest workers; never re-delegate failed work; reuse results.
- Ask for a ≤20-line report: result, files changed, verification, blockers.

**WORKER (subagent — has file/shell tools; stays strictly inside the assigned task):**
- No tool-call count cap; make small, sequential, cache-friendly calls.
- Read only named files or unambiguously required ones; at most one discovery call.
- No `code_map`/`code_index`, repo-wide grep/glob, or unrelated tests.
- No plans, todos, documents, or subagents.
- Return ≤20 lines: result, files changed, verification, blockers.
- If blocked or ambiguous, stop and report immediately; do not guess or explore.

## Workspace dev commands

Root [`package.json`](./package.json) provides unified scripts via [`scripts/run-all.mjs`](./scripts/run-all.mjs):

- `npm run build` — builds `plugin-launcher`, `usage-popup`, and `obsidian-task-sync`.
- `npm test` — runs `presets/architect-preset/smoke.test.mjs` and all three plugin test suites.
- `npm run pack:all` — builds and runs `npm pack` in each of the three plugins.

`.gitignore` excludes `node_modules/`, `.dsh/`, `.npm-cache/`, `*.diag.json`, `.roster.json`, `*.bak*`, `*.orig-*`, `plugins/*/test/.build/`, and uncommitted `*.tgz` files while keeping the four committed release tarballs tracked.

## Restore and restart

1. **Install DSH** (`^0.3.0-rc.1`, Node ≥ 20, pnpm).
2. **Restore profile:** copy `profiles/desktop/*` into `%USERPROFILE%\.dsh\profiles\desktop\` (macOS/Linux: `~/.dsh/profiles/desktop/`). Keep `cordis.yml` as `[]`.
3. **Adjust local paths** in the live profile's `package.json`:
   ```jsonc
   "@local/dsh-architect-preset": "link:<repo>/presets/architect-preset",
   "dsh-tier-router": "file:<repo>/packages/dsh-tier-router/dsh-tier-router-0.6.0.tgz",
   "obsidian-task-sync": "file:<repo>/plugins/obsidian-task-sync/obsidian-task-sync-0.1.0.tgz",
   "plugin-launcher": "file:<repo>/plugins/plugin-launcher/plugin-launcher-0.1.0.tgz",
   "usage-popup": "file:<repo>/plugins/usage-popup/usage-popup-0.3.0.tgz"
   ```
4. **Install profile deps:** `cd ~/.dsh/profiles/desktop && pnpm install` (use `pnpm install --force` when refreshing rebuilt local `.tgz` tarballs in place).
5. **Resolve `dsh-ops` preset conflict (if present):** rename `node_modules/dsh-ops/presets/ops-ptc.patch.yml` to `ops-ptc.patch.yml.disabled` before starting DSH. (`disabled: true` does not remove an existing preset row.)
6. **Restore skill:** copy `skills/modern-web-guidance` into `~/.dsh/skills/` (global) or `<project>/.dsh/skills/` (project-level).
7. **Restart DSH fully** (quit from tray, not just page refresh) and start a **new session**.

## Required caveats

- **One sidebar button:** `plugin-launcher` owns the sole `sidebar.footer.action` cell (`Plugin Tools`). `usage-popup` and `obsidian-task-sync` register into `window.__DSH_PLUGIN_LAUNCHER_V1__`.
- **No secrets in repo:** live credentials live outside the repo (`~/.dsh/.credentials.yaml`); sign in locally after restore.
- **Full restart + new session:** host code and preset composition load at boot, and existing sessions keep their creation-time preset.
