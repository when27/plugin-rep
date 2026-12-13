# dsh-tier-router (patched 0.6.0)

Locally patched `dsh-tier-router@0.6.0` package for DeepSeek Harness. Two source
patches are applied on top of upstream `0.6.0`:

1. [`dsh-tier-router-0.6.0-tier-fallbacks.patch`](./dsh-tier-router-0.6.0-tier-fallbacks.patch)
   — adds optional `easyFallbacks` and `hardFallbacks` arrays (`[{ provider, model }]`)
   matching `visionFallbacks`, and inserts each tier's fallback list into
   `TierRouterAdapter.resolveChain()` before escalating to the next tier.
2. [`dsh-tier-router-0.6.0-worker-usage.patch`](./dsh-tier-router-0.6.0-worker-usage.patch)
   — adds the virtual `tier-router/worker` model (skips classification and always
   uses the easy chain), local provider-independent token counters in `lib/router.js`
   (totals, per-model, per-session, and plain-UUID worker sessions), and the
   `GET /tier-router/api/usage` route in `lib/models-api.js`.

## Config shape

```yaml
- id: tier-router
  name: dsh-tier-router
  config:
    easyProvider: google
    easyModel: gemini-3.5-flash
    easyEffort: ''
    easyFallbacks:
      - provider: google-vertex
        model: gemini-3.5-flash
      - provider: zai
        model: glm-5.3-flash
      - provider: zai-2
        model: glm-5.3-flash
    hardProvider: deepseek-account
    hardModel: deepseek-flash
```

## Effective routing chains

- `easy`: `google/gemini-3.5-flash` → `google-vertex/gemini-3.5-flash` → `zai/glm-5.3-flash` → `zai-2/glm-5.3-flash` → `deepseek-account/deepseek-flash`
- `hard`: `deepseek-account/deepseek-flash` → `google/gemini-3.5-flash` → `google-vertex/gemini-3.5-flash` → `zai/glm-5.3-flash` → `zai-2/glm-5.3-flash`
- `tier-router/worker`: bypasses classification and runs the `easy` chain directly.

## Caveats

- **Install from the prebuilt tarball** via `file:<repo>/packages/dsh-tier-router/dsh-tier-router-0.6.0.tgz`
  in `profiles/desktop/package.json`.
- **pnpm-store hardlink warning:** if re-applying patches manually against an
  installed `node_modules/dsh-tier-router`, copy the package to a physical directory
  first so `patch` does not mutate hardlinked files in the shared pnpm store.
- **Upgrades:** installing a newer `dsh-tier-router` from npm overwrites these
  patches; stock `0.6.0` ignores `easyFallbacks` and silently falls back to
  single-route behavior.
- **Restart requirement:** host plugin code and schema changes require a full DSH
  backend restart (quit from tray, not just a page refresh).
