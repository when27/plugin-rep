# DeepSeek Harness Setup (`plugin-rep`)

A clean, self-contained **DeepSeek Harness (DSH)** setup repository containing the desktop profile configuration, the **Architect** agent preset, three local plugins, a patched `dsh-tier-router@0.6.0` build, and the **modern-web-guidance** skill.

Each feature folder includes an **`OVERVIEW.md`** dictionary with its file map, wiring, build/test commands, and caveats. Agent-facing operating rules live in [AGENTS.md](AGENTS.md).

## Features

| Feature | Dictionary | What it is |
| --- | --- | --- |
| `profiles/desktop/` | [OVERVIEW.md](profiles/desktop/OVERVIEW.md) | Active DSH profile: bundle list, `cordis.patch.yml`, lockfile, compatibility pin, and model/preset defaults. |
| `presets/architect-preset/` | [OVERVIEW.md](presets/architect-preset/OVERVIEW.md) | Role-split **Architect** preset, tool restrictions, role-based `reasoningEffort`, and smoke tests. |
| `plugins/plugin-launcher/` | [OVERVIEW.md](plugins/plugin-launcher/OVERVIEW.md) | Unified **Plugin Tools** sidebar button, `shell.overlay` modal, and shared v1 tool registry. |
| `plugins/usage-popup/` | [OVERVIEW.md](plugins/usage-popup/OVERVIEW.md) | True-sync token/cost ledger: host collector (`/usage-popup/api/*`) and root overlay panel. |
| `plugins/obsidian-task-sync/` | [OVERVIEW.md](plugins/obsidian-task-sync/OVERVIEW.md) | Obsidian vault SSE bridge, daily checklist widget, and skill-tree canvas. |
| `packages/dsh-tier-router/` | [OVERVIEW.md](packages/dsh-tier-router/OVERVIEW.md) | Patched `dsh-tier-router@0.6.0` tarball plus the two source patches that produced it. |
| `skills/modern-web-guidance/` | [OVERVIEW.md](skills/modern-web-guidance/OVERVIEW.md) | DSH skill manifest plus 209 categorized modern-web guidance files under `guides/`. |

## Development & Testing

From the repo root (requires Node ≥ 20):

```sh
npm run build      # build all three plugins
npm test           # run architect-preset smoke tests + all plugin test suites
npm run pack:all   # rebuild and pack all three plugin .tgz tarballs
```

## Restore onto a machine

1. Install DSH (`^0.3.0-rc.1`, Node ≥ 20, pnpm).
2. Copy `profiles/desktop/*` into `%USERPROFILE%\.dsh\profiles\desktop\` (macOS/Linux: `~/.dsh/profiles/desktop/`). Keep `cordis.yml` as `[]`.
3. Update the `link:`/`file:` paths in the live profile's `package.json` to point at your repo checkout:
   ```jsonc
   "@local/dsh-architect-preset": "link:<repo>/presets/architect-preset",
   "dsh-tier-router": "file:<repo>/packages/dsh-tier-router/dsh-tier-router-0.6.0.tgz",
   "obsidian-task-sync": "file:<repo>/plugins/obsidian-task-sync/obsidian-task-sync-0.1.0.tgz",
   "plugin-launcher": "file:<repo>/plugins/plugin-launcher/plugin-launcher-0.1.0.tgz",
   "usage-popup": "file:<repo>/plugins/usage-popup/usage-popup-0.3.0.tgz"
   ```
4. Run `pnpm install` inside `~/.dsh/profiles/desktop/` (never in the repo root for profile deps; use `pnpm install --force` when refreshing rebuilt local `.tgz` tarballs in place).
5. If `node_modules/dsh-ops/presets/ops-ptc.patch.yml` exists, rename it to `ops-ptc.patch.yml.disabled` before starting DSH.
6. Copy `skills/modern-web-guidance` into `~/.dsh/skills/` (global) or `<project>/.dsh/skills/` (project-level).
7. Quit DSH from the tray and restart it fully, then open a **new** session so the Architect preset applies.

## DSH Folder Reference

| Folder | Path | Purpose |
| --- | --- | --- |
| DSH home | `%USERPROFILE%\.dsh` | Profiles, sessions, storages, attachments, credentials. |
| Active profile | `%USERPROFILE%\.dsh\profiles\desktop` | `package.json`, `cordis.patch.yml`, `cordis.yml`, `pnpm-lock.yaml`, `compatibility.json`, `node_modules/`. |
| Project skill root | `<project>\.dsh\skills` | Priority 100 — wins over global skills. |
| Global skill root | `%USERPROFILE%\.dsh\skills` | Priority 400 — applies to all projects. |
| Instruction overlay | `<project>\AGENTS.md`, `AGENTS.local.md` | Project-level agent instructions; `AGENTS.local.md` overrides `AGENTS.md`. |

## Documentation

- [AGENTS.md](AGENTS.md) — master index, Architect/Worker rules, restore steps, and caveats.
- [plugins/usage-popup/ARCHITECTURE.md](plugins/usage-popup/ARCHITECTURE.md) — `usage-popup` architecture & maintenance map.
- [plugins/obsidian-task-sync/README.md](plugins/obsidian-task-sync/README.md) — `obsidian-task-sync` user & format guide.
- [packages/dsh-tier-router/README.md](packages/dsh-tier-router/README.md) — `dsh-tier-router` patch notes.
- [skills/modern-web-guidance/SKILL.md](skills/modern-web-guidance/SKILL.md) — skill manifest and usage instructions.
