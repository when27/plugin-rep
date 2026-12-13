window.__ModuleLoader__.load({
  id: "usage-popup",
  factory: (hostRequire) => {
  var __modules = {
    "./client/import": { dir: "./client", fn: function (require, module, exports) {
      "use strict";
      Object.defineProperty(exports, "__esModule", { value: true });
      exports.parseDashboardDate = parseDashboardDate;
      exports.parseDashboardExport = parseDashboardExport;
      const pricing_1 = require("./pricing");
      const shared_1 = require("./shared");
      // ---------------------------------------------------------------------------
      // D1 — dashboard export import. Accepts JSON envelopes/rows and CSV/TSV with
      // the column aliases the DeepSeek dashboard (and older exports) emit.
      // ---------------------------------------------------------------------------
      const DASHBOARD_ALIASES = {
          date: ['date', 'day', 'timestamp', 'createdat', 'time'],
          model: ['model', 'modelname'],
          apiKey: ['apikey', 'apikeyname', 'keyname', 'key'],
          input: ['input', 'inputtokens', 'prompttokens', 'uncachedinputtokens'],
          output: ['output', 'outputtokens', 'completiontokens'],
          cacheHit: ['cachehit', 'cachehittokens', 'cachereadtokens'],
          cacheMiss: [
              'cachemiss',
              'cachemisstokens',
              'promptcachemisstokens',
              'uncachedinput',
              'uncachedinputtokens',
          ],
          cacheWrite: ['cachewrite', 'cachecreationtokens'],
          cost: ['cost', 'amount', 'totalcost', 'charge', 'spend'],
          currency: ['currency'],
          requests: ['requests', 'requestcount'],
      };
      function normalizeHeader(value) {
          return String(value ?? '')
              .toLowerCase()
              .replace(/[^a-z0-9]/g, '');
      }
      function dashboardFieldForHeader(value) {
          const normalized = normalizeHeader(value);
          if (normalized.length === 0)
              return null;
          for (const [field, aliases] of Object.entries(DASHBOARD_ALIASES)) {
              if (aliases.includes(normalized))
                  return field;
          }
          return null;
      }
      function dashboardNumber(value) {
          if (typeof value === 'number' && Number.isFinite(value) && value >= 0)
              return value;
          if (typeof value === 'string' && value.trim().length > 0) {
              const parsed = Number(value);
              if (Number.isFinite(parsed) && parsed >= 0)
                  return parsed;
          }
          return null;
      }
      function parseDashboardDate(value) {
          if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
              return value < 1e11 ? Math.round(value * 1_000) : Math.round(value);
          }
          if (typeof value !== 'string')
              return null;
          const text = value.trim();
          if (text.length === 0)
              return null;
          if (/^\d+$/.test(text)) {
              const numeric = Number(text);
              if (!Number.isFinite(numeric) || numeric <= 0)
                  return null;
              return numeric < 1e11 ? numeric * 1_000 : numeric;
          }
          const local = (0, pricing_1.parseLocalDate)(text);
          if (local !== null)
              return local;
          const parsed = Date.parse(text);
          return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
      }
      /** RFC4180-ish splitter: quoted fields, escaped quotes, CRLF, embedded delimiters. */
      function parseDelimitedRows(text, delimiter) {
          const rows = [];
          let row = [];
          let field = '';
          let quoted = false;
          for (let index = 0; index < text.length; index += 1) {
              const character = text[index];
              if (quoted) {
                  if (character === '"') {
                      if (text[index + 1] === '"') {
                          field += '"';
                          index += 1;
                      }
                      else {
                          quoted = false;
                      }
                  }
                  else {
                      field += character;
                  }
                  continue;
              }
              if (character === '"') {
                  quoted = true;
              }
              else if (character === delimiter) {
                  row.push(field);
                  field = '';
              }
              else if (character === '\n') {
                  row.push(field);
                  field = '';
                  rows.push(row);
                  row = [];
              }
              else if (character !== '\r') {
                  field += character;
              }
          }
          if (field.length > 0 || row.length > 0) {
              row.push(field);
              rows.push(row);
          }
          return rows.filter((candidate) => candidate.some((cell) => cell.trim() !== ''));
      }
      function pickDashboardField(record, field) {
          const aliases = DASHBOARD_ALIASES[field] ?? [];
          for (const [key, value] of Object.entries(record)) {
              if (aliases.includes(normalizeHeader(key)))
                  return value;
          }
          return undefined;
      }
      function dashboardEntryFromFields(picked) {
          const at = parseDashboardDate(picked.date);
          if (at === null)
              return null;
          const modelText = typeof picked.model === 'string' ? picked.model.trim() : '';
          const cacheRead = dashboardNumber(picked.cacheHit);
          // Exports may give the total prompt and the cache-hit count separately; in
          // that case the uncached input is total - cacheHit. An explicit miss/uncached
          // field is authoritative and must never be reduced again.
          const explicitMiss = picked.cacheMiss !== undefined ? dashboardNumber(picked.cacheMiss) : null;
          const totalPrompt = dashboardNumber(picked.input);
          let input;
          if (explicitMiss !== null)
              input = explicitMiss;
          else if (totalPrompt !== null && cacheRead !== null && cacheRead > 0) {
              input = Math.max(0, totalPrompt - cacheRead);
          }
          else
              input = totalPrompt;
          const output = dashboardNumber(picked.output);
          const cacheWrite = dashboardNumber(picked.cacheWrite);
          const hasTokens = input !== null || output !== null || cacheRead !== null || cacheWrite !== null;
          const costValue = dashboardNumber(picked.cost);
          if (!hasTokens && costValue === null)
              return null;
          const currency = String(picked.currency ?? '').trim().toUpperCase();
          const costRmb = costValue === null
              ? 0
              : (0, pricing_1.round4)(Math.max(0, currency === 'USD' ? costValue * shared_1.USD_CNY : costValue));
          const usage = {
              uncachedInputTokens: input ?? 0,
              outputTokens: output ?? 0,
              cacheReadTokens: cacheRead ?? 0,
              cacheWriteTokens: cacheWrite ?? 0,
          };
          const keyName = typeof picked.apiKey === 'string' && picked.apiKey.trim().length > 0
              ? picked.apiKey.trim()
              : 'dashboard';
          const sessionId = `import:${keyName}`;
          const model = (0, shared_1.classifyModelText)(modelText) ?? 'flash';
          const dateKey = (0, pricing_1.localDateKey)(at);
          // A stable identity for dashboard rows: one (date, apiKey, model) row is the
          // same logical row across re-imports, so a grown export replaces it instead of
          // double counting. Without date/key/model identity, fall back to a rounded
          // token+cost signature so identical replays still dedupe.
          const hasStableIdentity = keyName !== 'dashboard' && modelText !== '' && dateKey !== '';
          const importKey = `d${(0, shared_1.hashText)(hasStableIdentity
              ? `${dateKey}|${keyName}|${modelText}`
              : [
                  dateKey,
                  modelText,
                  Math.round(usage.uncachedInputTokens),
                  Math.round(usage.outputTokens),
                  Math.round(usage.cacheReadTokens),
                  Math.round(usage.cacheWriteTokens),
                  (0, pricing_1.round4)(costRmb),
              ].join('|'))}`;
          return {
              id: (0, shared_1.makeEntryId)(),
              sessionId,
              sessionTitle: sessionId,
              date: dateKey,
              model,
              tier: (0, pricing_1.peakTier)((0, pricing_1.isPeakUtc)(new Date(at))),
              usage,
              costRmb,
              at,
              sessionType: 'import',
              source: 'import',
              calls: dashboardNumber(picked.requests) ?? 1,
              importKey,
          };
      }
      /**
       * Parse a DeepSeek dashboard export (CSV / TSV / JSON) or a previously exported
       * universal ledger. Never throws; unparseable rows are counted as `skipped`.
       */
      function parseDashboardExport(text, filename, normalizeEntryFn) {
          const warnings = [];
          const entries = [];
          let skipped = 0;
          const trimmed = text.replace(/^\uFEFF/, '').trim();
          if (trimmed.length === 0) {
              return { entries, skipped, warnings: ['The file was empty.'] };
          }
          const isJsonCandidate = trimmed.startsWith('[') || trimmed.startsWith('{');
          if (isJsonCandidate) {
              let parsed = null;
              let parsedOk = false;
              try {
                  parsed = JSON.parse(trimmed);
                  parsedOk = true;
              }
              catch (error) {
                  warnings.push(`JSON parse failed${error instanceof Error ? `: ${error.message}` : ''}.`);
              }
              if (parsedOk) {
                  let list = null;
                  if (Array.isArray(parsed))
                      list = parsed;
                  else if ((0, shared_1.isRecord)(parsed)) {
                      for (const key of ['entries', 'data', 'items', 'rows']) {
                          if (Array.isArray(parsed[key])) {
                              list = parsed[key];
                              break;
                          }
                      }
                  }
                  if (list === null) {
                      return { entries, skipped, warnings: [...warnings, 'No entries/data/items/rows array found.'] };
                  }
                  for (const candidate of list) {
                      if (!(0, shared_1.isRecord)(candidate)) {
                          skipped += 1;
                          continue;
                      }
                      const canonical = typeof candidate.sessionId === 'string' ||
                          (0, shared_1.isRecord)(candidate.usage) ||
                          typeof candidate.tier === 'string';
                      if (canonical) {
                          const entry = normalizeEntryFn ? normalizeEntryFn(candidate, 'import:ledger') : null;
                          if (entry === null)
                              skipped += 1;
                          else
                              entries.push(entry);
                          continue;
                      }
                      const picked = {};
                      for (const field of Object.keys(DASHBOARD_ALIASES)) {
                          const value = pickDashboardField(candidate, field);
                          if (value !== undefined)
                              picked[field] = value;
                      }
                      const entry = dashboardEntryFromFields(picked);
                      if (entry === null)
                          skipped += 1;
                      else
                          entries.push(entry);
                  }
                  return { entries, skipped, warnings };
              }
          }
          const looksTabSeparated = /\.tsv$/i.test(filename) ||
              (trimmed.split('\n')[0]?.split('\t').length ?? 0) >
                  (trimmed.split('\n')[0]?.split(',').length ?? 0);
          const rows = parseDelimitedRows(trimmed, looksTabSeparated ? '\t' : ',');
          if (rows.length < 1) {
              return { entries, skipped, warnings: [...warnings, 'No rows found.'] };
          }
          const header = rows[0].map((cell) => dashboardFieldForHeader(cell));
          const knownColumns = header.some((field) => field !== null);
          if (!knownColumns) {
              return {
                  entries,
                  skipped,
                  warnings: [...warnings, 'No recognized dashboard columns in the header row.'],
              };
          }
          for (let index = 1; index < rows.length; index += 1) {
              const cells = rows[index];
              const picked = {};
              for (let column = 0; column < header.length; column += 1) {
                  const field = header[column];
                  if (field === null)
                      continue;
                  const value = cells[column];
                  if (value !== undefined && value.trim() !== '')
                      picked[field] = value;
              }
              const entry = dashboardEntryFromFields(picked);
              if (entry === null)
                  skipped += 1;
              else
                  entries.push(entry);
          }
          if (entries.length === 0 && skipped === 0) {
              warnings.push('The file had a header but no data rows.');
          }
          return { entries, skipped, warnings };
      }
    } },
    "./client/launcher-bridge": { dir: "./client", fn: function (require, module, exports) {
      "use strict";
      // Shared plugin-launcher v1 global registry bridge.
      // Keep this contract aligned with `plugins/plugin-launcher/src/index.tsx`.
      Object.defineProperty(exports, "__esModule", { value: true });
      exports.LAUNCHER_REGISTRY_KEY = void 0;
      exports.normalizeTool = normalizeTool;
      exports.launcherRegistry = launcherRegistry;
      exports.registerLauncherTool = registerLauncherTool;
      exports.LAUNCHER_REGISTRY_KEY = '__DSH_PLUGIN_LAUNCHER_V1__';
      function normalizeTool(tool) {
          if (tool === null || typeof tool !== 'object') {
              throw new TypeError('plugin-launcher: a tool must be an object');
          }
          const id = typeof tool.id === 'string' ? tool.id.trim() : '';
          if (id === '')
              throw new TypeError('plugin-launcher: tool.id must be a non-empty string');
          if (typeof tool.onOpen !== 'function') {
              throw new TypeError(`plugin-launcher: tool "${id}" needs an onOpen() function`);
          }
          const label = typeof tool.label === 'string' && tool.label.trim() !== '' ? tool.label.trim() : id;
          const order = typeof tool.order === 'number' && Number.isFinite(tool.order) ? tool.order : 0;
          return { ...tool, id, label, order };
      }
      function launcherRegistry(host = typeof window === 'undefined' ? {} : window) {
          const existing = host[exports.LAUNCHER_REGISTRY_KEY];
          if (existing !== null &&
              typeof existing === 'object' &&
              existing.version === 1 &&
              typeof existing.register === 'function' &&
              typeof existing.getSnapshot === 'function' &&
              typeof existing.subscribe === 'function') {
              return existing;
          }
          const tools = new Map();
          const listeners = new Set();
          let snapshot = [];
          const emit = () => {
              snapshot = Array.from(tools.values()).sort((left, right) => {
                  const order = (left.order ?? 0) - (right.order ?? 0);
                  return order !== 0 ? order : left.label.localeCompare(right.label);
              });
              for (const listener of Array.from(listeners)) {
                  try {
                      listener();
                  }
                  catch {
                      /* a broken subscriber must not break registration */
                  }
              }
          };
          const registry = {
              version: 1,
              register(tool) {
                  const entry = normalizeTool(tool);
                  tools.set(entry.id, entry);
                  emit();
                  return () => {
                      if (tools.get(entry.id) !== entry)
                          return;
                      tools.delete(entry.id);
                      emit();
                  };
              },
              getSnapshot: () => snapshot,
              subscribe(listener) {
                  listeners.add(listener);
                  return () => {
                      listeners.delete(listener);
                  };
              },
              get: (id) => tools.get(id) ?? null,
              select(id) {
                  const tool = tools.get(id);
                  if (tool === undefined)
                      return false;
                  try {
                      tool.onOpen();
                  }
                  catch (error) {
                      try {
                          host?.console?.error?.('[plugin-launcher] tool failed to open', error);
                      }
                      catch {
                          /* ignore consoles that cannot be written */
                      }
                  }
                  return true;
              },
          };
          try {
              Object.defineProperty(host, exports.LAUNCHER_REGISTRY_KEY, {
                  value: registry,
                  configurable: true,
                  enumerable: false,
                  writable: false,
              });
          }
          catch {
              host[exports.LAUNCHER_REGISTRY_KEY] = registry;
          }
          return registry;
      }
      /** Register this plugin's tool, returning the unregister disposer. */
      function registerLauncherTool(tool) {
          return launcherRegistry().register(tool);
      }
    } },
    "./client/pricing": { dir: "./client", fn: function (require, module, exports) {
      "use strict";
      Object.defineProperty(exports, "__esModule", { value: true });
      exports.MODEL_COLORS = exports.MODEL_LABELS = exports.CONTEXT_BLOAT_TOKENS = exports.RATE_CARDS = exports.DAY_MS = void 0;
      exports.billedOutputTokens = billedOutputTokens;
      exports.isZeroUsage = isZeroUsage;
      exports.rateCard = rateCard;
      exports.isPeakUtc = isPeakUtc;
      exports.peakTier = peakTier;
      exports.round4 = round4;
      exports.usageCostRmb = usageCostRmb;
      exports.entryCostRmb = entryCostRmb;
      exports.cacheSavingsRmb = cacheSavingsRmb;
      exports.pad2 = pad2;
      exports.localDateKey = localDateKey;
      exports.startOfLocalDay = startOfLocalDay;
      exports.startOfNextLocalDay = startOfNextLocalDay;
      exports.startOfLocalWeek = startOfLocalWeek;
      exports.startOfLocalMonth = startOfLocalMonth;
      exports.parseLocalDate = parseLocalDate;
      exports.inclusiveDays = inclusiveDays;
      exports.formatClockCountdown = formatClockCountdown;
      exports.nextRateSwitch = nextRateSwitch;
      exports.DAY_MS = 86_400_000;
      function billedOutputTokens(usage) {
          const output = typeof usage.outputTokens === 'number' ? usage.outputTokens : 0;
          const reasoning = typeof usage.reasoningTokens === 'number' ? usage.reasoningTokens : 0;
          return Math.max(output, reasoning);
      }
      function isZeroUsage(usage) {
          return (usage.uncachedInputTokens === 0 &&
              usage.outputTokens === 0 &&
              usage.cacheReadTokens === 0 &&
              usage.cacheWriteTokens === 0 &&
              (usage.reasoningTokens ?? 0) === 0);
      }
      exports.RATE_CARDS = {
          flash: {
              offPeak: { uncachedInput: 1.0, cacheRead: 0.02, cacheWrite: 1.0, output: 4.0 },
              peak: { uncachedInput: 2.0, cacheRead: 0.04, cacheWrite: 2.0, output: 8.0 },
          },
          pro: {
              offPeak: { uncachedInput: 4.5, cacheRead: 0.15, cacheWrite: 4.5, output: 13.5 },
              peak: { uncachedInput: 9.0, cacheRead: 0.3, cacheWrite: 9.0, output: 27.0 },
          },
          // Server-tool-search is not a token meter in this plugin. Its cost is taken
          // from the recorded entry instead of being invented from a token rate.
          search: {
              offPeak: { uncachedInput: 0, cacheRead: 0, cacheWrite: 0, output: 0 },
              peak: { uncachedInput: 0, cacheRead: 0, cacheWrite: 0, output: 0 },
          },
          // Costs that cannot be token-priced (reconciliation, imports, non-DeepSeek
          // routes). The recorded costRmb is the only source of truth for these rows.
          unattributed: {
              offPeak: { uncachedInput: 0, cacheRead: 0, cacheWrite: 0, output: 0 },
              peak: { uncachedInput: 0, cacheRead: 0, cacheWrite: 0, output: 0 },
          },
      };
      exports.CONTEXT_BLOAT_TOKENS = 1_500_000;
      exports.MODEL_LABELS = {
          flash: 'deepseek-flash',
          pro: 'deepseek-v4-pro',
          search: 'server-tool-search',
          unattributed: 'Unattributed',
      };
      exports.MODEL_COLORS = {
          flash: '#3fb950',
          pro: '#58a6ff',
          search: '#d29922',
          unattributed: '#8b949e',
      };
      function rateCard(model, peak) {
          const cards = exports.RATE_CARDS[model];
          return peak ? cards.peak : cards.offPeak;
      }
      function isPeakUtc(date) {
          const day = date.getUTCDay(); // 0 = Sunday … 6 = Saturday
          if (day === 0 || day === 6)
              return false;
          const minutes = date.getUTCHours() * 60 + date.getUTCMinutes();
          return (minutes >= 60 && minutes < 240) || (minutes >= 360 && minutes < 600);
      }
      function peakTier(peak) {
          return peak ? 'peak' : 'off-peak';
      }
      function round4(value) {
          return Math.round(value * 10_000) / 10_000;
      }
      function usageCostRmb(usage, model, peak) {
          const card = rateCard(model, peak);
          const weighted = usage.uncachedInputTokens * card.uncachedInput +
              usage.cacheReadTokens * card.cacheRead +
              usage.cacheWriteTokens * card.cacheWrite +
              billedOutputTokens(usage) * card.output;
          return weighted / 1_000_000;
      }
      /**
       * The one true price of a ledger row, used by every total and by-model split.
       * Rows that carry an authoritative recorded cost (reconciliation, imports,
       * server tools, provider routes without a price card) must never be re-priced
       * from tokens; only genuinely token-priced rows use the rate card.
       */
      function entryCostRmb(entry) {
          if (entry.model === 'unattributed')
              return Math.max(0, entry.costRmb);
          if (entry.model === 'search')
              return Math.max(0, entry.costRmb);
          if (entry.costKnown === false)
              return Math.max(0, entry.costRmb);
          if (entry.source === 'reconcile' || entry.source === 'host-tool') {
              return Math.max(0, entry.costRmb);
          }
          if (entry.source === 'import' && entry.costRmb > 0)
              return Math.max(0, entry.costRmb);
          if (isZeroUsage(entry.usage) && entry.costRmb > 0)
              return Math.max(0, entry.costRmb);
          return usageCostRmb(entry.usage, entry.model, entry.tier === 'peak');
      }
      function cacheSavingsRmb(usage, model, peak) {
          const card = rateCard(model, peak);
          const difference = Math.max(0, card.uncachedInput - card.cacheRead);
          return (usage.cacheReadTokens * difference) / 1_000_000;
      }
      // ---------------------------------------------------------------------------
      // Calendar helpers. Ledger dates are local calendar days (what a person means
      // by "today"), while the rate tier is always computed in UTC.
      // ---------------------------------------------------------------------------
      function pad2(value) {
          return String(value).padStart(2, '0');
      }
      function localDateKey(value) {
          const date = typeof value === 'number' ? new Date(value) : value;
          return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
      }
      function startOfLocalDay(value) {
          const date = new Date(value);
          date.setHours(0, 0, 0, 0);
          return date.getTime();
      }
      function startOfNextLocalDay(value) {
          const date = new Date(value);
          date.setHours(0, 0, 0, 0);
          date.setDate(date.getDate() + 1);
          return date.getTime();
      }
      function startOfLocalWeek(value) {
          const date = new Date(value);
          date.setHours(0, 0, 0, 0);
          const offset = (date.getDay() + 6) % 7; // Monday = 0
          date.setDate(date.getDate() - offset);
          return date.getTime();
      }
      function startOfLocalMonth(value) {
          const date = new Date(value);
          date.setHours(0, 0, 0, 0);
          date.setDate(1);
          return date.getTime();
      }
      function parseLocalDate(value) {
          const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
          if (match === null)
              return null;
          const year = Number(match[1]);
          const month = Number(match[2]);
          const day = Number(match[3]);
          if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day))
              return null;
          const date = new Date(year, month - 1, day, 0, 0, 0, 0);
          return Number.isFinite(date.getTime()) ? date.getTime() : null;
      }
      function inclusiveDays(start, end) {
          const from = Date.parse(`${start}T00:00:00Z`);
          const to = Date.parse(`${end}T00:00:00Z`);
          if (!Number.isFinite(from) || !Number.isFinite(to) || to < from)
              return 1;
          return Math.max(1, Math.round((to - from) / exports.DAY_MS) + 1);
      }
      function formatClockCountdown(ms) {
          if (!Number.isFinite(ms) || ms <= 0)
              return 'now';
          const seconds = Math.ceil(ms / 1_000);
          if (seconds < 60)
              return `${seconds}s`;
          const minutes = Math.ceil(seconds / 60);
          if (minutes < 60)
              return `${minutes}m`;
          if (minutes < 1_440)
              return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
          return `${Math.floor(minutes / 1_440)}d ${Math.floor((minutes % 1_440) / 60)}h`;
      }
      /**
       * Peak windows change only at fixed UTC hours. Checking those boundaries for
       * the next week is cheap and exact, including the long weekend off-peak run.
       */
      function nextRateSwitch(fromMs) {
          const now = new Date(fromMs);
          const current = isPeakUtc(now);
          const base = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
          const boundaries = [0, 1, 4, 6, 10];
          for (let dayOffset = 0; dayOffset < 9; dayOffset += 1) {
              const dayBase = base + dayOffset * exports.DAY_MS;
              for (const hour of boundaries) {
                  const candidate = dayBase + hour * 3_600_000;
                  if (candidate <= fromMs)
                      continue;
                  const candidatePeak = isPeakUtc(new Date(candidate));
                  if (candidatePeak !== current)
                      return { at: candidate, tier: peakTier(candidatePeak) };
              }
          }
          return { at: fromMs + exports.DAY_MS, tier: peakTier(!current) };
      }
    } },
    "./client/shared": { dir: "./client", fn: function (require, module, exports) {
      "use strict";
      Object.defineProperty(exports, "__esModule", { value: true });
      exports.USD_CNY = void 0;
      exports.isRecord = isRecord;
      exports.hashText = hashText;
      exports.makeEntryId = makeEntryId;
      exports.nonnegativeCount = nonnegativeCount;
      exports.classifyModelText = classifyModelText;
      exports.USD_CNY = 7.2;
      function isRecord(value) {
          return typeof value === 'object' && value !== null && !Array.isArray(value);
      }
      function hashText(value) {
          let hash = 0;
          for (let index = 0; index < value.length; index += 1) {
              hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
          }
          return hash;
      }
      function makeEntryId() {
          return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      }
      function nonnegativeCount(value) {
          return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
      }
      function classifyModelText(raw) {
          if (typeof raw !== 'string' || raw.length === 0)
              return null;
          const text = raw.toLowerCase();
          if (/(^|[^a-z0-9])flash([^a-z0-9]|$)/.test(text))
              return 'flash';
          if (/(^|[^a-z0-9])pro([^a-z0-9]|$)/.test(text))
              return 'pro';
          if (/reasoner|reasoning|\br1\b|thinking|deepseek-r/.test(text))
              return 'pro';
          if (/deepseek-chat|\bchat\b|v3|v4|exp|fast|turbo|lite|mini|air/.test(text))
              return 'flash';
          return null;
      }
    } },
    "./client/styles": { dir: "./client", fn: function (require, module, exports) {
      "use strict";
      Object.defineProperty(exports, "__esModule", { value: true });
      exports.modelRowStyle = exports.modelSegmentStyle = exports.modelBarStyle = exports.sectionValueStyle = exports.sectionTitleStyle = exports.sectionTitleRowStyle = exports.sectionStyle = exports.gaugeFillStyle = exports.gaugeTrackStyle = exports.savingsValueStyle = exports.metricValueStyle = exports.metricLabelStyle = exports.metricRowStyle = exports.liveBadgeStyle = exports.liveBadgeRowStyle = exports.countdownStyle = exports.tierDotStyle = exports.tierBadgeStyle = exports.tierRowStyle = exports.scopeBadgeStyle = exports.scopeRowStyle = exports.timeframeButtonStyle = exports.segmentButtonStyle = exports.timeframeGroupStyle = exports.segmentGroupStyle = exports.rightColumnStyle = exports.leftColumnStyle = exports.hudColumnsStyle = exports.hintStyle = exports.valueStyle = exports.labelStyle = exports.detailsStyle = exports.cacheHitValueStyle = exports.cacheHitStyle = exports.totalUnitStyle = exports.totalNumberStyle = exports.totalRowStyle = exports.bodyStyle = exports.iconButtonStyle = exports.pillStatsStyle = exports.pillTextStyle = exports.bloatTextStyle = exports.headerTotalStyle = exports.titleStyle = exports.gripStyle = exports.handleStyle = exports.hudStyle = exports.HUD_Z_INDEX = exports.VIEWPORT_MARGIN = exports.HUD_WIDTH = void 0;
      exports.stopInputStyle = exports.stopLabelStyle = exports.footerStyle = exports.sessionCountStyle = exports.dateInputStyle = exports.customDateRowStyle = exports.customPanelStyle = exports.linkButtonStyle = exports.primaryMiniButtonStyle = exports.miniButtonStyle = exports.passwordInputStyle = exports.syncDotStyle = exports.syncStatusStyle = exports.syncRowStyle = exports.tinyHintStyle = exports.warnTextStyle = exports.dangerTextStyle = exports.budgetCaptionRowStyle = exports.dailyTargetStyle = exports.budgetRowStyle = exports.balanceMetricValueStyle = exports.balanceMetricLabelStyle = exports.balanceMetricStyle = exports.balanceGridStyle = exports.balanceHeadlineUnitStyle = exports.balanceHeadlineStyle = exports.balanceHeadlineRowStyle = exports.modelShareStyle = exports.modelCostStyle = exports.modelTokensStyle = exports.modelNameStyle = exports.modelDotStyle = void 0;
      exports.HUD_WIDTH = 424;
      exports.VIEWPORT_MARGIN = 8;
      exports.HUD_Z_INDEX = 2_147_483_000;
      // ---------------------------------------------------------------------------
      // Styles. Only theme tokens (with literal fallbacks) are used, so light/dark
      // switching follows the host automatically.
      // ---------------------------------------------------------------------------
      const hudStyle = (position, minimized, dragging, topInset) => ({
          position: 'fixed',
          left: position.x,
          top: position.y,
          zIndex: exports.HUD_Z_INDEX,
          width: minimized ? undefined : exports.HUD_WIDTH,
          maxWidth: 'calc(100vw - 16px)',
          boxSizing: 'border-box',
          maxHeight: `calc(100vh - ${topInset + exports.VIEWPORT_MARGIN}px)`,
          overflowX: 'hidden',
          overflowY: 'auto',
          textAlign: 'left',
          border: '1px solid var(--dsw-alias-border-l1, rgba(128, 128, 128, 0.35))',
          borderRadius: 12,
          background: 'var(--dsw-alias-bg-overlay, Canvas)',
          color: 'var(--dsw-alias-label-secondary, CanvasText)',
          boxShadow: '0 12px 32px rgba(0, 0, 0, 0.35)',
          fontSize: 12,
          lineHeight: '18px',
          userSelect: dragging ? 'none' : 'auto',
          pointerEvents: 'auto',
          // Even if the card ends up over the host's Windows caption band, opt this
          // subtree out of window dragging so its own controls keep receiving input.
          WebkitAppRegion: 'no-drag',
      });
      exports.hudStyle = hudStyle;
      const handleStyle = (minimized, dragging) => ({
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '8px 10px',
          cursor: dragging ? 'grabbing' : 'grab',
          touchAction: 'none',
          borderBottom: minimized ? 0 : '1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.25))',
      });
      exports.handleStyle = handleStyle;
      exports.gripStyle = {
          display: 'inline-flex',
          flex: '0 0 auto',
          color: 'var(--dsw-alias-label-secondary, CanvasText)',
          opacity: 0.55,
      };
      exports.titleStyle = {
          minWidth: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          fontWeight: 600,
          color: 'var(--dsw-alias-label-primary, CanvasText)',
      };
      exports.headerTotalStyle = {
          marginLeft: 'auto',
          flex: '0 0 auto',
          color: 'var(--dsw-alias-label-secondary, CanvasText)',
          fontVariantNumeric: 'tabular-nums',
      };
      /** Runaway-context alert: bold amber, never a quiet tint. */
      exports.bloatTextStyle = {
          color: 'var(--dsw-alias-state-warning-primary, #d29922)',
          background: 'rgba(210, 153, 34, 0.14)',
          border: '1px solid rgba(210, 153, 34, 0.42)',
          borderRadius: 5,
          padding: '1px 5px',
          fontWeight: 700,
      };
      exports.pillTextStyle = {
          flex: '0 1 auto',
          minWidth: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          fontWeight: 600,
          color: 'var(--dsw-alias-label-primary, CanvasText)',
          fontVariantNumeric: 'tabular-nums',
      };
      exports.pillStatsStyle = {
          flex: '0 0 auto',
          paddingLeft: 7,
          borderLeft: '1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.25))',
          color: 'var(--dsw-alias-label-secondary, CanvasText)',
          fontSize: 10,
          lineHeight: '15px',
          opacity: 0.7,
          fontVariantNumeric: 'tabular-nums',
          whiteSpace: 'nowrap',
      };
      exports.iconButtonStyle = {
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flex: '0 0 auto',
          width: 22,
          height: 22,
          marginLeft: 2,
          padding: 0,
          border: 0,
          borderRadius: 5,
          background: 'transparent',
          color: 'var(--dsw-alias-label-secondary, CanvasText)',
          cursor: 'pointer',
      };
      exports.bodyStyle = {
          padding: '10px 12px 12px',
      };
      exports.totalRowStyle = {
          display: 'flex',
          alignItems: 'baseline',
          gap: 6,
          marginBottom: 8,
      };
      exports.totalNumberStyle = {
          fontSize: 20,
          fontWeight: 650,
          lineHeight: '24px',
          color: 'var(--dsw-alias-label-primary, CanvasText)',
          fontVariantNumeric: 'tabular-nums',
      };
      exports.totalUnitStyle = {
          color: 'var(--dsw-alias-label-secondary, CanvasText)',
          opacity: 0.72,
      };
      exports.cacheHitStyle = {
          display: 'flex',
          justifyContent: 'space-between',
          gap: 12,
          padding: '6px 8px',
          marginBottom: 10,
          borderRadius: 6,
          background: 'var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.12))',
          color: 'var(--dsw-alias-label-secondary, CanvasText)',
      };
      exports.cacheHitValueStyle = {
          color: 'var(--dsw-alias-label-secondary, CanvasText)',
          fontVariantNumeric: 'tabular-nums',
      };
      exports.detailsStyle = {
          display: 'grid',
          gridTemplateColumns: 'minmax(96px, auto) minmax(0, 1fr)',
          gap: '4px 12px',
          margin: 0,
      };
      exports.labelStyle = {
          minWidth: 0,
          margin: 0,
          color: 'var(--dsw-alias-label-secondary, CanvasText)',
          opacity: 0.78,
      };
      exports.valueStyle = {
          minWidth: 0,
          margin: 0,
          textAlign: 'right',
          color: 'var(--dsw-alias-label-secondary, CanvasText)',
          fontVariantNumeric: 'tabular-nums',
      };
      exports.hintStyle = {
          margin: '8px 0 0',
          color: 'var(--dsw-alias-label-secondary, CanvasText)',
          opacity: 0.72,
      };
      // Two side-by-side columns inside the one draggable card: token breakdown on
      // the left, RMB cost & burn-rate telemetry on the right.
      exports.hudColumnsStyle = {
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
          alignItems: 'start',
      };
      exports.leftColumnStyle = {
          minWidth: 0,
          paddingRight: 12,
      };
      exports.rightColumnStyle = {
          minWidth: 0,
          paddingLeft: 12,
          borderLeft: '1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.25))',
      };
      exports.segmentGroupStyle = {
          display: 'flex',
          gap: 2,
          padding: 2,
          borderRadius: 6,
          background: 'var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.12))',
      };
      exports.timeframeGroupStyle = {
          ...exports.segmentGroupStyle,
          marginBottom: 8,
      };
      /** Inverted chip reads correctly in both light and dark themes. */
      const segmentButtonStyle = (active) => ({
          flex: '1 1 0',
          minWidth: 0,
          padding: '2px 0',
          border: 0,
          borderRadius: 4,
          background: active ? 'var(--dsw-alias-label-primary, CanvasText)' : 'transparent',
          color: active ? 'var(--dsw-alias-bg-overlay, Canvas)' : 'var(--dsw-alias-label-secondary, CanvasText)',
          font: 'inherit',
          fontSize: 11,
          lineHeight: '16px',
          fontWeight: active ? 600 : 500,
          fontVariantNumeric: 'tabular-nums',
          whiteSpace: 'nowrap',
          cursor: 'pointer',
          opacity: active ? 1 : 0.78,
      });
      exports.segmentButtonStyle = segmentButtonStyle;
      const timeframeButtonStyle = (active) => ({
          ...(0, exports.segmentButtonStyle)(active),
          fontSize: 10,
          letterSpacing: -0.1,
      });
      exports.timeframeButtonStyle = timeframeButtonStyle;
      /**
       * Explicit scope badge. Day / Week / Month / Custom always print "All chats" so
       * a global total can never be mistaken for the open conversation's total.
       */
      exports.scopeRowStyle = {
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          margin: '-2px 0 8px',
      };
      const scopeBadgeStyle = (global) => ({
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          padding: '0 6px',
          borderRadius: 999,
          background: global ? 'rgba(63, 185, 80, 0.14)' : 'var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.12))',
          color: global
              ? 'var(--dsw-alias-state-success-primary, #3fb950)'
              : 'var(--dsw-alias-label-secondary, CanvasText)',
          fontSize: 9,
          lineHeight: '15px',
          fontWeight: 650,
          whiteSpace: 'nowrap',
      });
      exports.scopeBadgeStyle = scopeBadgeStyle;
      exports.tierRowStyle = {
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 6,
          marginBottom: 6,
      };
      const tierBadgeStyle = (peak) => ({
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          padding: '1px 7px',
          borderRadius: 999,
          background: 'var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.12))',
          color: peak
              ? 'var(--dsw-alias-state-warning-primary, #d29922)'
              : 'var(--dsw-alias-state-success-primary, #3fb950)',
          fontSize: 11,
          lineHeight: '16px',
          fontWeight: 600,
          whiteSpace: 'nowrap',
      });
      exports.tierBadgeStyle = tierBadgeStyle;
      exports.tierDotStyle = {
          width: 5,
          height: 5,
          flex: '0 0 auto',
          borderRadius: 999,
          background: 'currentColor',
      };
      exports.countdownStyle = {
          minWidth: 0,
          color: 'var(--dsw-alias-label-secondary, CanvasText)',
          fontSize: 10,
          lineHeight: '15px',
          opacity: 0.68,
          fontVariantNumeric: 'tabular-nums',
          whiteSpace: 'nowrap',
      };
      exports.liveBadgeRowStyle = {
          display: 'flex',
          marginBottom: 8,
      };
      /** Small live / mixed badge under the session total. */
      const liveBadgeStyle = (mixed) => ({
          display: 'inline-flex',
          alignItems: 'center',
          gap: 5,
          minWidth: 0,
          maxWidth: '100%',
          padding: '1px 7px',
          borderRadius: 999,
          background: 'var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.12))',
          color: mixed
              ? 'var(--dsw-alias-state-warning-primary, #d29922)'
              : 'var(--dsw-alias-state-success-primary, #3fb950)',
          fontSize: 11,
          lineHeight: '16px',
          fontWeight: 600,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
      });
      exports.liveBadgeStyle = liveBadgeStyle;
      exports.metricRowStyle = {
          display: 'flex',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          gap: 8,
          marginTop: 6,
      };
      exports.metricLabelStyle = {
          minWidth: 0,
          color: 'var(--dsw-alias-label-secondary, CanvasText)',
          fontSize: 11,
          lineHeight: '16px',
          opacity: 0.78,
          whiteSpace: 'nowrap',
      };
      exports.metricValueStyle = {
          minWidth: 0,
          textAlign: 'right',
          color: 'var(--dsw-alias-label-secondary, CanvasText)',
          fontSize: 11,
          lineHeight: '16px',
          fontVariantNumeric: 'tabular-nums',
          whiteSpace: 'nowrap',
      };
      exports.savingsValueStyle = {
          ...exports.metricValueStyle,
          color: 'var(--dsw-alias-state-success-primary, #3fb950)',
      };
      exports.gaugeTrackStyle = {
          height: 5,
          marginTop: 5,
          borderRadius: 999,
          overflow: 'hidden',
          background: 'var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.12))',
      };
      const gaugeFillStyle = (ratio) => {
          const filled = ratio === null ? 0 : Math.min(1, Math.max(0, ratio));
          // Green under 80% of the daily target, amber from 80%, red at/over 100%.
          const color = ratio === null
              ? 'var(--dsw-alias-state-idle-primary, GrayText)'
              : ratio >= 1
                  ? 'var(--dsw-alias-state-danger-primary, #f85149)'
                  : ratio >= 0.8
                      ? 'var(--dsw-alias-state-warning-primary, #d29922)'
                      : 'var(--dsw-alias-state-success-primary, #3fb950)';
          return {
              width: `${filled * 100}%`,
              height: '100%',
              borderRadius: 999,
              background: color,
              transition: 'width 160ms ease, background 160ms ease',
          };
      };
      exports.gaugeFillStyle = gaugeFillStyle;
      exports.sectionStyle = {
          marginTop: 10,
          padding: '8px 9px',
          borderRadius: 8,
          border: '1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.22))',
          background: 'var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.07))',
      };
      exports.sectionTitleRowStyle = {
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          minHeight: 20,
      };
      exports.sectionTitleStyle = {
          minWidth: 0,
          color: 'var(--dsw-alias-label-primary, CanvasText)',
          fontSize: 11,
          lineHeight: '16px',
          fontWeight: 650,
          whiteSpace: 'nowrap',
      };
      exports.sectionValueStyle = {
          marginLeft: 'auto',
          color: 'var(--dsw-alias-label-secondary, CanvasText)',
          fontSize: 11,
          lineHeight: '16px',
          fontVariantNumeric: 'tabular-nums',
          whiteSpace: 'nowrap',
      };
      exports.modelBarStyle = {
          display: 'flex',
          gap: 1,
          height: 6,
          marginTop: 7,
          borderRadius: 999,
          overflow: 'hidden',
          background: 'var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.12))',
      };
      const modelSegmentStyle = (color, share) => {
          const clamped = Math.max(0, Math.min(1, share));
          return {
              width: `${clamped * 100}%`,
              minWidth: clamped > 0 ? 2 : 0,
              height: '100%',
              background: color,
              opacity: 0.85,
              transition: 'width 160ms ease',
          };
      };
      exports.modelSegmentStyle = modelSegmentStyle;
      exports.modelRowStyle = {
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          marginTop: 4,
          fontSize: 10,
          lineHeight: '14px',
      };
      const modelDotStyle = (color) => ({
          width: 6,
          height: 6,
          flex: '0 0 auto',
          borderRadius: 2,
          background: color,
      });
      exports.modelDotStyle = modelDotStyle;
      exports.modelNameStyle = {
          flex: '1 1 auto',
          minWidth: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          color: 'var(--dsw-alias-label-primary, CanvasText)',
      };
      exports.modelTokensStyle = {
          flex: '0 0 auto',
          color: 'var(--dsw-alias-label-secondary, CanvasText)',
          opacity: 0.68,
          fontVariantNumeric: 'tabular-nums',
          whiteSpace: 'nowrap',
      };
      exports.modelCostStyle = {
          flex: '0 0 auto',
          minWidth: 58,
          textAlign: 'right',
          color: 'var(--dsw-alias-label-primary, CanvasText)',
          fontWeight: 600,
          fontVariantNumeric: 'tabular-nums',
          whiteSpace: 'nowrap',
      };
      exports.modelShareStyle = {
          flex: '0 0 auto',
          width: 34,
          textAlign: 'right',
          color: 'var(--dsw-alias-label-secondary, CanvasText)',
          opacity: 0.62,
          fontVariantNumeric: 'tabular-nums',
          whiteSpace: 'nowrap',
      };
      exports.balanceHeadlineRowStyle = {
          display: 'flex',
          alignItems: 'baseline',
          gap: 6,
          marginTop: 4,
      };
      exports.balanceHeadlineStyle = {
          fontSize: 18,
          fontWeight: 650,
          lineHeight: '22px',
          color: 'var(--dsw-alias-label-primary, CanvasText)',
          fontVariantNumeric: 'tabular-nums',
      };
      exports.balanceHeadlineUnitStyle = {
          fontSize: 9,
          lineHeight: '13px',
          color: 'var(--dsw-alias-label-secondary, CanvasText)',
          opacity: 0.6,
          whiteSpace: 'nowrap',
      };
      exports.balanceGridStyle = {
          display: 'grid',
          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
          gap: 6,
          marginTop: 7,
      };
      exports.balanceMetricStyle = {
          minWidth: 0,
      };
      exports.balanceMetricLabelStyle = {
          display: 'block',
          color: 'var(--dsw-alias-label-secondary, CanvasText)',
          fontSize: 9,
          lineHeight: '13px',
          opacity: 0.66,
          whiteSpace: 'nowrap',
      };
      exports.balanceMetricValueStyle = {
          display: 'block',
          overflow: 'hidden',
          color: 'var(--dsw-alias-label-primary, CanvasText)',
          fontSize: 12,
          lineHeight: '17px',
          fontWeight: 650,
          fontVariantNumeric: 'tabular-nums',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
      };
      exports.budgetRowStyle = {
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 8,
          marginTop: 9,
      };
      exports.dailyTargetStyle = {
          marginLeft: 'auto',
          color: 'var(--dsw-alias-label-secondary, CanvasText)',
          fontSize: 10,
          lineHeight: '15px',
          fontVariantNumeric: 'tabular-nums',
          whiteSpace: 'nowrap',
      };
      exports.budgetCaptionRowStyle = {
          display: 'flex',
          justifyContent: 'space-between',
          gap: 8,
          marginTop: 4,
          color: 'var(--dsw-alias-label-secondary, CanvasText)',
          fontSize: 9,
          lineHeight: '13px',
          opacity: 0.78,
          fontVariantNumeric: 'tabular-nums',
      };
      exports.dangerTextStyle = {
          color: 'var(--dsw-alias-state-danger-primary, #f85149)',
      };
      exports.warnTextStyle = {
          color: 'var(--dsw-alias-state-warning-primary, #d29922)',
      };
      exports.tinyHintStyle = {
          marginTop: 6,
          color: 'var(--dsw-alias-label-secondary, CanvasText)',
          fontSize: 9,
          lineHeight: '13px',
          opacity: 0.62,
      };
      exports.syncRowStyle = {
          display: 'flex',
          alignItems: 'center',
          gap: 5,
          marginTop: 6,
      };
      exports.syncStatusStyle = {
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          marginLeft: 6,
          color: 'var(--dsw-alias-label-secondary, CanvasText)',
          fontSize: 9,
          lineHeight: '13px',
          opacity: 0.7,
          whiteSpace: 'nowrap',
      };
      const syncDotStyle = (color) => ({
          width: 5,
          height: 5,
          flex: '0 0 auto',
          borderRadius: 999,
          background: color,
      });
      exports.syncDotStyle = syncDotStyle;
      exports.passwordInputStyle = {
          flex: '1 1 auto',
          minWidth: 0,
          boxSizing: 'border-box',
          padding: '3px 6px',
          border: '1px solid var(--dsw-alias-border-l1, rgba(128, 128, 128, 0.35))',
          borderRadius: 5,
          background: 'var(--dsw-alias-bg-overlay, Canvas)',
          color: 'var(--dsw-alias-label-primary, CanvasText)',
          font: 'inherit',
          fontSize: 10,
          lineHeight: '16px',
      };
      exports.miniButtonStyle = {
          flex: '0 0 auto',
          padding: '2px 6px',
          border: '1px solid var(--dsw-alias-border-l1, rgba(128, 128, 128, 0.35))',
          borderRadius: 5,
          background: 'transparent',
          color: 'var(--dsw-alias-label-secondary, CanvasText)',
          font: 'inherit',
          fontSize: 9,
          lineHeight: '14px',
          whiteSpace: 'nowrap',
          cursor: 'pointer',
      };
      exports.primaryMiniButtonStyle = {
          ...exports.miniButtonStyle,
          borderColor: 'transparent',
          background: 'var(--dsw-alias-label-primary, CanvasText)',
          color: 'var(--dsw-alias-bg-overlay, Canvas)',
          fontWeight: 600,
      };
      exports.linkButtonStyle = {
          flex: '0 0 auto',
          padding: 0,
          border: 0,
          background: 'transparent',
          color: 'var(--dsw-alias-label-secondary, CanvasText)',
          font: 'inherit',
          fontSize: 9,
          lineHeight: '14px',
          textDecoration: 'underline',
          opacity: 0.64,
          cursor: 'pointer',
      };
      exports.customPanelStyle = {
          marginBottom: 9,
          padding: '7px 8px',
          borderRadius: 7,
          background: 'var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.09))',
      };
      exports.customDateRowStyle = {
          display: 'flex',
          alignItems: 'center',
          gap: 5,
      };
      exports.dateInputStyle = {
          minWidth: 0,
          flex: '1 1 0',
          boxSizing: 'border-box',
          padding: '2px 4px',
          border: '1px solid var(--dsw-alias-border-l1, rgba(128, 128, 128, 0.35))',
          borderRadius: 4,
          background: 'var(--dsw-alias-bg-overlay, Canvas)',
          color: 'var(--dsw-alias-label-primary, CanvasText)',
          font: 'inherit',
          fontSize: 9,
          lineHeight: '14px',
      };
      exports.sessionCountStyle = {
          flex: '0 0 auto',
          color: 'var(--dsw-alias-label-secondary, CanvasText)',
          fontSize: 9,
          opacity: 0.64,
          fontVariantNumeric: 'tabular-nums',
          whiteSpace: 'nowrap',
      };
      exports.footerStyle = {
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 5,
          marginTop: 10,
          paddingTop: 8,
          borderTop: '1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.22))',
      };
      exports.stopLabelStyle = {
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          color: 'var(--dsw-alias-label-secondary, CanvasText)',
          fontSize: 9,
          lineHeight: '14px',
          whiteSpace: 'nowrap',
      };
      exports.stopInputStyle = {
          width: 46,
          boxSizing: 'border-box',
          padding: '1px 3px',
          border: '1px solid var(--dsw-alias-border-l1, rgba(128, 128, 128, 0.35))',
          borderRadius: 4,
          background: 'var(--dsw-alias-bg-overlay, Canvas)',
          color: 'var(--dsw-alias-label-primary, CanvasText)',
          font: 'inherit',
          fontSize: 9,
          lineHeight: '14px',
          fontVariantNumeric: 'tabular-nums',
      };
    } },
    "./client/types": { dir: "./client", fn: function (require, module, exports) {
      "use strict";
      Object.defineProperty(exports, "__esModule", { value: true });
    } },
    "./index": { dir: ".", fn: function (require, module, exports) {
      "use strict";
      Object.defineProperty(exports, "__esModule", { value: true });
      exports.inject = exports.name = exports.usageCostRmb = exports.launcherRegistry = exports.entryCostRmb = exports.billedOutputTokens = void 0;
      exports.parseDashboardExport = parseDashboardExport;
      exports.resolveProjectionMode = resolveProjectionMode;
      exports.hostCursorWasReset = hostCursorWasReset;
      exports.apply = apply;
      exports.entryDedupKey = entryDedupKey;
      exports.normalizeEntry = normalizeEntry;
      exports.replaceImportedEntries = replaceImportedEntries;
      exports.entriesForHostRecords = entriesForHostRecords;
      exports.apiSpendInWindow = apiSpendInWindow;
      exports.planReconciliation = planReconciliation;
      exports.buildChatOptions = buildChatOptions;
      const jsx_runtime_1 = require("react/jsx-runtime");
      const react_1 = require("react");
      const react_dom_1 = require("react-dom");
      const shared_1 = require("./client/shared");
      const launcher_bridge_1 = require("./client/launcher-bridge");
      Object.defineProperty(exports, "launcherRegistry", { enumerable: true, get: function () { return launcher_bridge_1.launcherRegistry; } });
      const pricing_1 = require("./client/pricing");
      Object.defineProperty(exports, "billedOutputTokens", { enumerable: true, get: function () { return pricing_1.billedOutputTokens; } });
      Object.defineProperty(exports, "entryCostRmb", { enumerable: true, get: function () { return pricing_1.entryCostRmb; } });
      Object.defineProperty(exports, "usageCostRmb", { enumerable: true, get: function () { return pricing_1.usageCostRmb; } });
      const import_1 = require("./client/import");
      const styles_1 = require("./client/styles");
      function parseDashboardExport(text, filename) {
          return (0, import_1.parseDashboardExport)(text, filename, normalizeEntry);
      }
      exports.name = 'usage-popup';
      // Services this client plugin needs before it may activate. `slots` is
      // provided by the renderer plugin (a sibling fiber), so reading `ctx.slots`
      // without declaring it throws `cannot get property "slots" without inject`
      // and the web-boot audit reports `usage-popup: failed`.
      exports.inject = ['slots', 'sessions'];
      /** Run a registration on the Cordis effect scope when the client provides one. */
      function effectOnce(ctx, callback, label) {
          const effect = ctx.effect;
          if (typeof effect === 'function')
              effect.call(ctx, callback, label);
          else
              callback();
      }
      /** The host collector lives in the same plugin package and owns this route. */
      const HOST_USAGE_ENDPOINT = '/usage-popup/api/usage';
      const HOST_CURSOR_KEY = 'usage-popup.host-cursor.v1';
      const HOST_REFRESH_MS = 10_000;
      const HOST_FETCH_TIMEOUT_MS = 8_000;
      /** Pure projection gate: `skip` suppresses local attribution, `project` runs it. */
      function resolveProjectionMode(hostProbe) {
          return hostProbe === 'inactive' ? 'project' : 'skip';
      }
      /**
       * Whether a host payload means the persisted cursor must be reset. A store
       * restart/rotation restarts seq at 1, so a stored cursor can exceed the
       * payload's (optional `reset` flag, or a cursor below the stored one).
       */
      function hostCursorWasReset(payloadCursor, storedCursor, resetFlag) {
          return resetFlag === true || payloadCursor < storedCursor;
      }
      function apply(ctx) {
          const controller = createLedgerController(ctx);
          // Frame-wide floating panel. `shell.overlay` is root-scoped and sits above
          // every column, so the panel is reachable from any screen — not only from an
          // open conversation.
          ctx.slots.inject('shell.overlay', () => ctx.slots.register({ name: 'shell.overlay', id: 'usage-popup-ledger', order: 110 }, (props) => (0, react_1.createElement)(LedgerOverlay, { ...props, controller })));
          // The single visible entry point is `plugin-launcher`'s global sidebar
          // button. Register the ledger as one of its selectable tools; the returned
          // disposer keeps Cordis hot-reloads and plugin unloads from leaving a stale
          // row behind.
          effectOnce(ctx, () => (0, launcher_bridge_1.registerLauncherTool)({
              id: 'usage-popup.ledger',
              label: 'True-sync ledger',
              description: 'Token, cost and balance ledger for every chat',
              badge: 'LIVE',
              order: 20,
              icon: (0, react_1.createElement)(LedgerGlyph, { size: 18 }),
              onOpen: () => controller.setOpen(true),
          }), 'usage-popup: plugin-launcher tool');
          // dsh-plugin-save-token's composer strip now lives inside this panel (the
          // "Token saver" face). Replace its dock cell with an empty component at the
          // same id + order so the saver UI costs no extra composer space; the
          // plugin's settings section and host behavior are untouched. This occupant
          // renders nothing and is not this plugin's entry point.
          ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
              name: 'conversation.composer.dock',
              id: 'save-token-strip',
              order: 85,
              priority: -1,
          }, () => null));
      }
      // ---------------------------------------------------------------------------
      // Launcher controller. The Plugin Tools menu and the root overlay are separate
      // mounts with no common ancestor, so open state lives in one small controller
      // shared through `apply` instead of React context.
      // ---------------------------------------------------------------------------
      /** New key so a previously "always visible" dock HUD does not start open. */
      const OPEN_KEY = 'usage-popup.ledger.open.v1';
      function createLedgerController(ctx) {
          let open = readStoredFlag(OPEN_KEY, false);
          const listeners = new Set();
          const emit = () => {
              for (const listener of Array.from(listeners)) {
                  try {
                      listener();
                  }
                  catch {
                      /* a broken listener must not break the launcher */
                  }
              }
          };
          return {
              ctx,
              getOpen: () => open,
              setOpen: (next) => {
                  if (open === next)
                      return;
                  open = next;
                  writeStored(OPEN_KEY, next ? '1' : '0');
                  emit();
              },
              toggle: () => {
                  open = !open;
                  writeStored(OPEN_KEY, open ? '1' : '0');
                  emit();
              },
              subscribe: (listener) => {
                  listeners.add(listener);
                  return () => {
                      listeners.delete(listener);
                  };
              },
          };
      }
      /** Subscribe a component to the shared open state. */
      function useLedgerOpen(controller) {
          return (0, react_1.useSyncExternalStore)(controller.subscribe, controller.getOpen, controller.getOpen);
      }
      function LedgerGlyph({ size = 15 }) {
          return ((0, jsx_runtime_1.jsxs)("svg", { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", style: { flex: '0 0 auto', display: 'block' }, children: [(0, jsx_runtime_1.jsx)("path", { d: "M5 3.5h11.5L20 7v13.5H5z" }), (0, jsx_runtime_1.jsx)("path", { d: "M8.5 9.5h8" }), (0, jsx_runtime_1.jsx)("path", { d: "M8.5 13h8" }), (0, jsx_runtime_1.jsx)("path", { d: "M8.5 16.5h5" })] }));
      }
      function LedgerOverlay(props) {
          const open = useLedgerOpen(props.controller);
          return (0, react_1.createElement)(LedgerHud, { ...props, open });
      }
      // ---------------------------------------------------------------------------
      // HUD geometry, persistence keys, and display helpers.
      // ---------------------------------------------------------------------------
      const WINDOWS_TITLEBAR_FALLBACK = 40;
      /**
       * The Windows desktop frame paints a `-webkit-app-region: drag` caption band
       * across the top of the window (40px unless the host overrides the CSS
       * variable). Chromium hands that band to the OS window-drag hit test, so a
       * body-level portal sitting inside it never receives pointer events: it cannot
       * be clicked, hovered, or dragged. The HUD is such a portal, so it must stay
       * below the band *and* exclude itself from the caption region.
       */
      function windowsTitlebarHeight() {
          if (typeof document === 'undefined' || typeof window === 'undefined')
              return 0;
          const root = document.documentElement;
          if (root === null || !root.hasAttribute('data-windows-titlebar'))
              return 0;
          // In fullscreen the frame hides the band, so the whole viewport is usable.
          if (root.hasAttribute('data-fullscreen'))
              return 0;
          const raw = window.getComputedStyle(root).getPropertyValue('--dsh-windows-titlebar-height');
          const height = Number.parseFloat(raw);
          return Number.isFinite(height) && height > 0 ? height : WINDOWS_TITLEBAR_FALLBACK;
      }
      /** Smallest `top` the HUD may occupy without landing in the caption band. */
      function hudTopInset() {
          return styles_1.VIEWPORT_MARGIN + windowsTitlebarHeight();
      }
      const POSITION_KEY = 'usage-popup.hud.position.v1';
      const MINIMIZED_KEY = 'usage-popup.hud.minimized.v1';
      const TIMEFRAME_KEY = 'usage-popup.hud.timeframe.v1';
      const CUSTOM_START_KEY = 'usage-popup.hud.custom-start.v1';
      const CUSTOM_END_KEY = 'usage-popup.hud.custom-end.v1';
      const TARGET_RUNWAY_KEY = 'usage-popup.hud.target-runway.v1';
      const DEFAULT_TARGET_RUNWAY_DAYS = 30;
      const MAX_TARGET_RUNWAY_DAYS = 3650;
      // One unified ledger across every chat. The per-session anchor stores only the
      // last cumulative projection so the next incremental delta can be derived
      // without ever inventing a refund when the projection is reset/reloaded.
      const UNIVERSAL_LEDGER_KEY = 'usage-popup.universal-ledger.v2';
      const ANCHORS_KEY = 'usage-popup.session-anchors.v2';
      const BALANCE_KEY = 'usage-popup.api-balance.v1';
      const BALANCE_HISTORY_KEY = 'usage-popup.balance-history.v1';
      const API_KEY_KEY = 'usage-popup.deepseek-api-key.v1';
      const LEGACY_SESSION_LEDGER_PREFIX = 'usage-popup.session-ledger.v1.';
      const BALANCE_ENDPOINT = 'https://api.deepseek.com/user/balance';
      const BALANCE_REFRESH_MS = 5 * 60_000;
      const MAX_BALANCE_POINTS = 2_880; // 10 days at one sample every 5 minutes
      const LEDGER_EVENT = 'usage-popup:ledger-changed';
      const LEDGER_CHANNEL = 'usage-popup.ledger.v1';
      /** 517 / 12.2K / 517K / 1.2M — matches the built-in stat pills. */
      function compactCount(value) {
          const scaled = (candidate) => candidate >= 100 ? String(Math.round(candidate)) : String(Math.round(candidate * 10) / 10);
          if (value < 1_000)
              return String(value);
          if (value < 1_000_000)
              return `${scaled(value / 1_000)}K`;
          return `${scaled(value / 1_000_000)}M`;
      }
      function exactCount(value) {
          return value.toLocaleString();
      }
      /** One decimal is enough; a partial hit must never read as a full 100%. */
      function percent(ratio) {
          const rounded = Math.round(ratio * 1_000) / 10;
          if (ratio < 1 && rounded >= 100)
              return '99.9%';
          return `${rounded}%`;
      }
      /** ¥0.284 / ¥1.28 — enough precision that a cheap session never reads as 0. */
      function yuan(value) {
          if (!Number.isFinite(value))
              return '¥—';
          if (value < 0)
              return `-¥${Math.abs(value).toFixed(2)}`;
          if (value === 0)
              return '¥0.00';
          const digits = value >= 1 ? 2 : value >= 0.01 ? 3 : 4;
          return `¥${value.toFixed(digits)}`;
      }
      function formatAgo(ms) {
          if (!Number.isFinite(ms) || ms < 0)
              return 'just now';
          const seconds = Math.floor(ms / 1_000);
          if (seconds < 45)
              return 'just now';
          const minutes = Math.round(seconds / 60);
          if (minutes < 60)
              return `${minutes}m ago`;
          const hours = Math.floor(minutes / 60);
          if (hours < 24)
              return `${hours}h ago`;
          return `${Math.floor(hours / 24)}d ago`;
      }
      // ---------------------------------------------------------------------------
      const ROUTER_USAGE_ENDPOINT = '/tier-router/api/usage';
      const ROUTER_USAGE_REFRESH_MS = 5_000;
      const SAVE_TOKEN_DASHBOARD_ENDPOINT = '/save-token/api/dashboard';
      const SAVE_TOKEN_TOGGLE_ENDPOINT = '/save-token/api/set-enabled';
      const SAVER_REFRESH_MS = 4_000;
      const ROUTED_MODEL_META = {
          'deepseek-account/deepseek-flash': { label: 'deepseek-flash', color: pricing_1.MODEL_COLORS.flash, pricing: 'flash' },
          'deepseek-account/deepseek-v4-pro': { label: 'deepseek-v4-pro', color: pricing_1.MODEL_COLORS.pro, pricing: 'pro' },
          'deepseek-account/deepseek-pro': { label: 'deepseek-v4-pro', color: pricing_1.MODEL_COLORS.pro, pricing: 'pro' },
          'google/gemini-3.5-flash': { label: 'gemini-3.5-flash', color: '#3fb950' },
          'google/gemini-3.1-flash-lite': { label: 'gemini-3.1-flash-lite', color: '#2ea043' },
          'google-vertex/gemini-3.5-flash': { label: 'vertex · gemini-3.5-flash', color: '#39c5cf' },
          'zai/glm-5.3-flash': { label: 'glm-5.3-flash', color: '#d29922' },
          'zai/glm-5.3': { label: 'glm-5.3', color: '#bb8009' },
          'zai-2/glm-5.3-flash': { label: 'glm-5.3-flash (key 2)', color: '#e3b341' },
          'zai-2/glm-5.3': { label: 'glm-5.3 (key 2)', color: '#c69026' },
      };
      const ROUTED_FALLBACK_COLORS = ['#58a6ff', '#bc8cff', '#ff7b72', '#56d4dd', '#f0883e', '#7ee787'];
      function routedModelMeta(provider, model) {
          const key = `${provider}/${model}`;
          const registered = ROUTED_MODEL_META[key];
          if (registered !== undefined)
              return registered;
          const providerLabel = provider === '' ? 'unknown' : provider;
          return {
              label: model === '' ? providerLabel : `${providerLabel} · ${model}`,
              color: ROUTED_FALLBACK_COLORS[(0, shared_1.hashText)(key) % ROUTED_FALLBACK_COLORS.length],
          };
      }
      function normalizeRoutedBuckets(value) {
          if (typeof value !== 'object' || value === null)
              return null;
          const record = value;
          const provider = typeof record.provider === 'string' ? record.provider : '';
          const model = typeof record.model === 'string' ? record.model : '';
          return {
              provider,
              model,
              calls: (0, shared_1.nonnegativeCount)(record.calls),
              inputTokens: (0, shared_1.nonnegativeCount)(record.inputTokens),
              outputTokens: (0, shared_1.nonnegativeCount)(record.outputTokens),
              cacheReadTokens: (0, shared_1.nonnegativeCount)(record.cacheReadTokens),
              cacheWriteTokens: (0, shared_1.nonnegativeCount)(record.cacheWriteTokens),
          };
      }
      function normalizeRoutedBucketsMap(value) {
          if (typeof value !== 'object' || value === null || Array.isArray(value))
              return {};
          const out = {};
          for (const [key, entry] of Object.entries(value)) {
              const buckets = normalizeRoutedBuckets(entry);
              if (buckets !== null)
                  out[key] = buckets;
          }
          return out;
      }
      function normalizeRoutedUsage(value) {
          if (typeof value !== 'object' || value === null)
              return null;
          const record = value;
          const totals = normalizeRoutedBuckets(record.totals);
          if (totals === null)
              return null;
          const sessions = {};
          if (typeof record.sessions === 'object' && record.sessions !== null && !Array.isArray(record.sessions)) {
              for (const [sessionId, sessionValue] of Object.entries(record.sessions)) {
                  if (typeof sessionValue !== 'object' || sessionValue === null)
                      continue;
                  const sessionRecord = sessionValue;
                  const sessionTotals = normalizeRoutedBuckets(sessionRecord.total);
                  if (sessionTotals === null)
                      continue;
                  sessions[sessionId] = {
                      total: sessionTotals,
                      byModel: normalizeRoutedBucketsMap(sessionRecord.byModel),
                      updatedAt: (0, shared_1.nonnegativeCount)(sessionRecord.updatedAt),
                  };
              }
          }
          return {
              totals,
              byModel: normalizeRoutedBucketsMap(record.byModel),
              sessions,
              workers: normalizeRoutedBucketsMap(record.workers),
              updatedAt: (0, shared_1.nonnegativeCount)(record.updatedAt),
          };
      }
      function routedUsageTotal(buckets) {
          return buckets.inputTokens + buckets.outputTokens + buckets.cacheReadTokens + buckets.cacheWriteTokens;
      }
      function routedUsageAsTokenUsage(buckets) {
          return {
              uncachedInputTokens: buckets.inputTokens,
              outputTokens: buckets.outputTokens,
              cacheReadTokens: buckets.cacheReadTokens,
              cacheWriteTokens: buckets.cacheWriteTokens,
          };
      }
      function routedRowsOf(map, tier) {
          const rows = Object.entries(map)
              .map(([key, buckets]) => {
              const meta = routedModelMeta(buckets.provider, buckets.model);
              const tokens = routedUsageTotal(buckets);
              return {
                  key,
                  label: meta.label,
                  color: meta.color,
                  calls: buckets.calls,
                  tokens,
                  costKnown: meta.pricing !== undefined,
                  costRmb: meta.pricing === undefined
                      ? 0
                      : (0, pricing_1.usageCostRmb)(routedUsageAsTokenUsage(buckets), meta.pricing, tier === 'peak'),
                  share: 0,
              };
          })
              .filter((row) => row.tokens > 0)
              .sort((left, right) => right.tokens - left.tokens);
          const total = rows.reduce((sum, row) => sum + row.tokens, 0);
          return rows.map((row) => ({ ...row, share: total > 0 ? row.tokens / total : 0 }));
      }
      function normalizeSaverDashboard(value) {
          if (typeof value !== 'object' || value === null)
              return null;
          const record = value;
          const totals = typeof record.totals === 'object' && record.totals !== null
              ? record.totals
              : {};
          const compression = typeof record.compression === 'object' && record.compression !== null
              ? record.compression
              : {};
          const flags = typeof record.flags === 'object' && record.flags !== null
              ? record.flags
              : {};
          const recent = Array.isArray(record.recent)
              ? record.recent.slice(0, 6).flatMap((entry) => {
                  if (typeof entry !== 'object' || entry === null)
                      return [];
                  const row = entry;
                  return [{
                          ts: (0, shared_1.nonnegativeCount)(row.ts),
                          kind: typeof row.kind === 'string' ? row.kind : 'request',
                          label: typeof row.label === 'string' ? row.label : '',
                          detail: typeof row.detail === 'string' ? row.detail : '',
                          saved: (0, shared_1.nonnegativeCount)(row.saved),
                      }];
              })
              : [];
          return {
              uptimeSec: (0, shared_1.nonnegativeCount)(record.uptimeSec),
              flags: {
                  compress: flags.compress === true,
                  dedupe: flags.dedupe === true,
                  expandTool: flags.expandTool === true,
              },
              reliefPct: (0, shared_1.nonnegativeCount)(record.reliefPct),
              cacheHitPct: (0, shared_1.nonnegativeCount)(record.cacheHitPct),
              totals: {
                  requests: (0, shared_1.nonnegativeCount)(totals.requests),
                  auxRequests: (0, shared_1.nonnegativeCount)(totals.auxRequests),
                  inputTokens: (0, shared_1.nonnegativeCount)(totals.inputTokens),
                  cachedTokens: (0, shared_1.nonnegativeCount)(totals.cachedTokens),
                  cacheReadTokens: (0, shared_1.nonnegativeCount)(totals.cacheReadTokens),
                  outputTokens: (0, shared_1.nonnegativeCount)(totals.outputTokens),
                  avoidedTokens: (0, shared_1.nonnegativeCount)(totals.avoidedTokens),
              },
              compression: {
                  count: (0, shared_1.nonnegativeCount)(compression.count),
                  bytesBefore: (0, shared_1.nonnegativeCount)(compression.bytesBefore),
                  bytesAfter: (0, shared_1.nonnegativeCount)(compression.bytesAfter),
                  dedupeHits: (0, shared_1.nonnegativeCount)(compression.dedupeHits),
                  dedupeSavedBytes: (0, shared_1.nonnegativeCount)(compression.dedupeSavedBytes),
                  losslessEncodes: (0, shared_1.nonnegativeCount)(compression.losslessEncodes),
                  tabularWindows: (0, shared_1.nonnegativeCount)(compression.tabularWindows),
              },
              recent,
          };
      }
      function formatBytes(value) {
          if (!Number.isFinite(value) || value <= 0)
              return '0 B';
          if (value < 1024)
              return `${Math.round(value)} B`;
          const units = ['KB', 'MB', 'GB'];
          let scaled = value / 1024;
          let unit = 0;
          while (scaled >= 1024 && unit < units.length - 1) {
              scaled /= 1024;
              unit += 1;
          }
          return `${scaled >= 10 ? scaled.toFixed(0) : scaled.toFixed(1)} ${units[unit]}`;
      }
      // ---------------------------------------------------------------------------
      // Usage helpers.
      // ---------------------------------------------------------------------------
      function zeroUsage() {
          return {
              uncachedInputTokens: 0,
              outputTokens: 0,
              cacheReadTokens: 0,
              cacheWriteTokens: 0,
              reasoningTokens: 0,
          };
      }
      function addUsage(left, right) {
          return {
              uncachedInputTokens: left.uncachedInputTokens + right.uncachedInputTokens,
              outputTokens: left.outputTokens + right.outputTokens,
              cacheReadTokens: left.cacheReadTokens + right.cacheReadTokens,
              cacheWriteTokens: left.cacheWriteTokens + right.cacheWriteTokens,
              reasoningTokens: (left.reasoningTokens ?? 0) + (right.reasoningTokens ?? 0),
          };
      }
      function usageDelta(next, previous) {
          return {
              uncachedInputTokens: Math.max(0, next.uncachedInputTokens - previous.uncachedInputTokens),
              outputTokens: Math.max(0, next.outputTokens - previous.outputTokens),
              cacheReadTokens: Math.max(0, next.cacheReadTokens - previous.cacheReadTokens),
              cacheWriteTokens: Math.max(0, next.cacheWriteTokens - previous.cacheWriteTokens),
              reasoningTokens: Math.max(0, (next.reasoningTokens ?? 0) - (previous.reasoningTokens ?? 0)),
          };
      }
      function isZeroUsage(usage) {
          return (usage.uncachedInputTokens === 0 &&
              usage.outputTokens === 0 &&
              usage.cacheReadTokens === 0 &&
              usage.cacheWriteTokens === 0);
      }
      function sameUsage(left, right) {
          return (left.uncachedInputTokens === right.uncachedInputTokens &&
              left.outputTokens === right.outputTokens &&
              left.cacheReadTokens === right.cacheReadTokens &&
              left.cacheWriteTokens === right.cacheWriteTokens &&
              (left.reasoningTokens ?? 0) === (right.reasoningTokens ?? 0));
      }
      function usageTotal(usage) {
          return (usage.uncachedInputTokens + usage.outputTokens + usage.cacheReadTokens + usage.cacheWriteTokens);
      }
      function sumUsage(entries) {
          return entries.reduce((total, entry) => addUsage(total, entry.usage), zeroUsage());
      }
      function entryDedupKey(entry) {
          return [
              entry.hostId ?? '',
              entry.importKey ?? '',
              entry.sessionId,
              entry.at,
              entry.model,
              entry.tier,
              entry.usage.uncachedInputTokens,
              entry.usage.cacheReadTokens,
              entry.usage.cacheWriteTokens,
              entry.usage.outputTokens,
          ].join('|');
      }
      /**
       * Accept both the canonical counters and the aliases used by older projections
       * and exported ledgers. Returns `null` only when no counter exists at all, so a
       * genuinely zeroed session still normalizes to four zeros.
       */
      function normalizeUsage(value) {
          if (typeof value !== 'object' || value === null)
              return null;
          const record = value;
          const nested = record.usage ?? record.tokens ?? record.tokenUsage;
          const source = typeof nested === 'object' && nested !== null && !Array.isArray(nested)
              ? { ...nested, ...record }
              : record;
          const pick = (...keys) => {
              for (const key of keys) {
                  const candidate = source[key];
                  if (typeof candidate === 'number' && Number.isFinite(candidate) && candidate >= 0) {
                      return candidate;
                  }
                  if (typeof candidate === 'string') {
                      const parsed = Number(candidate);
                      if (Number.isFinite(parsed) && parsed >= 0)
                          return parsed;
                  }
              }
              return null;
          };
          const uncachedInputTokens = pick('uncachedInputTokens', 'uncachedInput', 'inputTokens', 'promptTokens', 'input_tokens');
          const outputTokens = pick('outputTokens', 'completionTokens', 'output_tokens');
          const cacheReadTokens = pick('cacheReadTokens', 'cacheReadInputTokens', 'cachedInputTokens', 'cacheHitTokens', 'cache_read_tokens');
          const cacheWriteTokens = pick('cacheWriteTokens', 'cacheWriteInputTokens', 'cacheCreationTokens', 'cache_write_tokens');
          const reasoningTokens = pick('reasoningTokens', 'reasoning_tokens', 'reasoning');
          if (uncachedInputTokens === null &&
              outputTokens === null &&
              cacheReadTokens === null &&
              cacheWriteTokens === null &&
              reasoningTokens === null) {
              return null;
          }
          return {
              uncachedInputTokens: uncachedInputTokens ?? 0,
              outputTokens: outputTokens ?? 0,
              cacheReadTokens: cacheReadTokens ?? 0,
              cacheWriteTokens: cacheWriteTokens ?? 0,
              reasoningTokens: reasoningTokens ?? undefined,
          };
      }
      function cleanTitle(value) {
          if (typeof value !== 'string')
              return null;
          const title = value.replace(/\s+/g, ' ').trim();
          if (title.length < 2 || title.length > 120)
              return null;
          if (/(?:^|\s)(?:usage-popup|deepseek harness)(?:\s|$)/i.test(title))
              return null;
          return title;
      }
      // ---------------------------------------------------------------------------
      // Universal localStorage ledger. Every access is guarded: the plugin must keep
      // working when storage is unavailable (private mode, embedded webview policy).
      // ---------------------------------------------------------------------------
      function normalizeModelClass(value) {
          if (typeof value !== 'string')
              return 'flash';
          const text = value.toLowerCase();
          if (/unattributed|reconcile|unknown/.test(text))
              return 'unattributed';
          if (/search|tool/.test(text))
              return 'search';
          return (0, shared_1.classifyModelText)(text) ?? (text === 'pro' ? 'pro' : 'flash');
      }
      const LEDGER_SOURCES = ['projection', 'host', 'host-tool', 'reconcile', 'import'];
      const LEDGER_SESSION_TYPES = [
          'main',
          'subagent',
          'background',
          'compaction',
          'reconcile',
          'import',
          'unknown',
      ];
      function normalizeSource(value) {
          return typeof value === 'string' && LEDGER_SOURCES.includes(value)
              ? value
              : undefined;
      }
      function normalizeSessionType(value) {
          return typeof value === 'string' && LEDGER_SESSION_TYPES.includes(value)
              ? value
              : undefined;
      }
      function normalizeEntry(value, fallbackSessionId) {
          if (!(0, shared_1.isRecord)(value))
              return null;
          const record = value;
          const rawSessionId = typeof record.sessionId === 'string' && record.sessionId.length > 0
              ? record.sessionId
              : typeof fallbackSessionId === 'string' && fallbackSessionId.length > 0
                  ? fallbackSessionId
                  : null;
          if (rawSessionId === null)
              return null;
          const atCandidate = record.at ?? record.timestamp ?? record.time;
          const at = typeof atCandidate === 'number' && Number.isFinite(atCandidate) && atCandidate > 0
              ? atCandidate
              : typeof atCandidate === 'string'
                  ? Date.parse(atCandidate)
                  : Number.NaN;
          if (!Number.isFinite(at) || at <= 0)
              return null;
          const model = normalizeModelClass(record.model);
          const tier = record.tier === 'peak' || record.tier === 'off-peak'
              ? record.tier
              : (0, pricing_1.peakTier)((0, pricing_1.isPeakUtc)(new Date(at)));
          const date = typeof record.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(record.date)
              ? record.date
              : (0, pricing_1.localDateKey)(at);
          const usage = normalizeUsage(record) ?? zeroUsage();
          const source = normalizeSource(record.source);
          const sessionType = normalizeSessionType(record.sessionType);
          const costCandidate = record.costRmb ?? record.cost;
          const parsedCost = typeof costCandidate === 'number'
              ? costCandidate
              : typeof costCandidate === 'string'
                  ? Number(costCandidate)
                  : Number.NaN;
          const hasRecordedCost = Number.isFinite(parsedCost) && parsedCost >= 0;
          const costRmb = hasRecordedCost
              ? parsedCost
              : (0, pricing_1.usageCostRmb)(usage, model, tier === 'peak');
          // Zero-usage rows are real spend only when they carry a recorded cost and a
          // source that says so (reconciliation, imports, server tools). Everything
          // else with no tokens is an accidental empty row and must be dropped.
          if (isZeroUsage(usage)) {
              const costBearingSource = source === 'reconcile' || source === 'import' || source === 'host-tool';
              const serverToolRow = (0, shared_1.isRecord)(record.serverTool);
              if (!(costBearingSource || serverToolRow) || !(costRmb > 0))
                  return null;
          }
          const reasoningTokensRaw = record.reasoningTokens;
          const reasoningTokens = typeof reasoningTokensRaw === 'number' && Number.isFinite(reasoningTokensRaw)
              ? Math.max(0, reasoningTokensRaw)
              : usage.reasoningTokens;
          const rawTitle = record.sessionTitle ?? record.title ?? record.session_title;
          const sessionTitle = cleanTitle(rawTitle) ?? 'Untitled chat';
          const callsRaw = record.calls;
          const calls = typeof callsRaw === 'number' && Number.isFinite(callsRaw) && callsRaw >= 0
              ? Math.round(callsRaw)
              : undefined;
          const costUsdRaw = record.costUsd;
          const costUsd = typeof costUsdRaw === 'number' && Number.isFinite(costUsdRaw)
              ? Math.max(0, costUsdRaw)
              : undefined;
          return {
              id: typeof record.id === 'string' && record.id.length > 0
                  ? record.id
                  : `${rawSessionId}-${at}-${model}-${tier}-${usageTotal(usage)}`,
              sessionId: rawSessionId,
              sessionTitle,
              date,
              model,
              tier,
              usage,
              costRmb,
              at,
              reasoningTokens,
              sessionType,
              source,
              hostId: typeof record.hostId === 'string' && record.hostId.length > 0 ? record.hostId : undefined,
              calls,
              costUsd,
              importKey: typeof record.importKey === 'string' && record.importKey.length > 0
                  ? record.importKey
                  : undefined,
              costKnown: record.costKnown === false ? false : undefined,
          };
      }
      /**
       * Pull ledger rows out of every shape a stored value can take: a bare array, an
       * `{ entries: [...] }` envelope, an `{ entries: { entries: [...] } }` envelope
       * (older builds nested one level), a `{ ledger: [...] }` envelope, or a single
       * row object.
       */
      function entriesFromUnknown(raw, fallbackSessionId) {
          let list = [];
          if (Array.isArray(raw)) {
              list = raw;
          }
          else if ((0, shared_1.isRecord)(raw)) {
              if (Array.isArray(raw.entries))
                  list = raw.entries;
              else if ((0, shared_1.isRecord)(raw.entries) && Array.isArray(raw.entries.entries))
                  list = raw.entries.entries;
              else if (Array.isArray(raw.ledger))
                  list = raw.ledger;
              else if (Array.isArray(raw.rows))
                  list = raw.rows;
              else
                  list = [raw];
          }
          const entries = [];
          for (const candidate of list) {
              const entry = normalizeEntry(candidate, fallbackSessionId);
              if (entry !== null)
                  entries.push(entry);
          }
          return entries;
      }
      function mergeLedger(left, right) {
          const seen = new Set();
          const merged = [];
          for (const entry of [...left, ...right]) {
              const key = entryDedupKey(entry);
              if (seen.has(key))
                  continue;
              seen.add(key);
              merged.push(entry);
          }
          merged.sort((a, b) => a.at - b.at);
          return merged;
      }
      /**
       * Merge freshly imported rows: any existing `source:'import'` row whose stable
       * `importKey` is re-imported is dropped first (latest wins), so a grown
       * dashboard row replaces instead of double counting.
       */
      function replaceImportedEntries(existing, incoming) {
          const freshKeys = new Set();
          for (const entry of incoming) {
              if (entry.source === 'import' && typeof entry.importKey === 'string') {
                  freshKeys.add(entry.importKey);
              }
          }
          const kept = existing.filter((entry) => !(entry.source === 'import' && entry.importKey !== undefined && freshKeys.has(entry.importKey)));
          return mergeLedger(kept, incoming);
      }
      /** Every storage key that could hold ledger rows (legacy per-session included). */
      function ledgerStorageKeys() {
          const keys = [];
          try {
              const storage = window.localStorage;
              for (let index = 0; index < storage.length; index += 1) {
                  const key = storage.key(index);
                  if (key === null || key === UNIVERSAL_LEDGER_KEY)
                      continue;
                  // Stay inside this plugin's namespace: never parse or delete another
                  // plugin's "ledger"-named keys.
                  if (!key.startsWith('usage-popup.'))
                      continue;
                  if (/ledger/i.test(key))
                      keys.push(key);
              }
          }
          catch {
              // Storage unavailable: no legacy keys to migrate.
          }
          return keys;
      }
      /**
       * Read the whole database: the global ledger plus every legacy per-session
       * ledger key. This is what the Day / Week / Month tabs aggregate, so the totals
       * cannot be constrained by the active session id.
       */
      function readLedgerDatabase() {
          const collected = [];
          try {
              const primary = window.localStorage.getItem(UNIVERSAL_LEDGER_KEY);
              if (primary !== null) {
                  try {
                      collected.push(...entriesFromUnknown(JSON.parse(primary), null));
                  }
                  catch {
                      // A corrupt primary blob must not hide migrated legacy data.
                  }
              }
          }
          catch {
              // Storage unavailable.
          }
          for (const key of ledgerStorageKeys()) {
              try {
                  const raw = window.localStorage.getItem(key);
                  if (raw === null)
                      continue;
                  // A legacy per-session key carries its session id in the suffix. Any other
                  // ledger-shaped key (for example a v1 global ledger) has no id at all, so
                  // it gets a synthetic one: those rows must still be counted by the global
                  // Day / Week / Month totals, while never matching a real chat's Session tab.
                  const fallbackSessionId = key.startsWith(LEGACY_SESSION_LEDGER_PREFIX)
                      ? key.slice(LEGACY_SESSION_LEDGER_PREFIX.length)
                      : `legacy:${key}`;
                  try {
                      collected.push(...entriesFromUnknown(JSON.parse(raw), fallbackSessionId));
                  }
                  catch {
                      // Skip unparseable legacy blobs.
                  }
              }
              catch {
                  // Ignore a single unreadable key.
              }
          }
          return mergeLedger([], collected);
      }
      const MAX_LEDGER_ENTRIES = 10_000;
      function writeUniversalLedger(entries) {
          try {
              const bounded = entries.length > MAX_LEDGER_ENTRIES
                  ? [...entries].sort((a, b) => a.at - b.at).slice(-MAX_LEDGER_ENTRIES)
                  : entries;
              window.localStorage.setItem(UNIVERSAL_LEDGER_KEY, JSON.stringify({ entries: bounded }));
          }
          catch {
              // Storage pressure must never take down the HUD. The in-memory ledger keeps
              // working for the rest of the session.
          }
      }
      function readSessionIndex(ctxInput = null) {
          const ctx = ctxInput;
          try {
              const list = ctx?.sessions?.list;
              if (list === undefined || list === null)
                  return {};
              // The real SDK exposes `ctx.sessions.list` as an ObservableSnapshot
              // (`get()`); a plain service may expose `list()`; tolerate `.value`.
              const state = typeof list === 'function'
                  ? list()
                  : (list.get?.() ?? list.value);
              const out = {};
              const add = (id, item) => {
                  if (typeof id !== 'string' || id.length === 0 || !(0, shared_1.isRecord)(item))
                      return;
                  // SessionSummary carries `parentId`/`origin`; a live Session nests them
                  // under `header` (`parentSession`/`origin`).
                  const header = (0, shared_1.isRecord)(item.header) ? item.header : item;
                  const parentRaw = header.parentSession ?? item.parentId ?? item.parentSession ?? null;
                  const parentId = typeof parentRaw === 'string'
                      ? parentRaw === ''
                          ? null
                          : parentRaw
                      : (0, shared_1.isRecord)(parentRaw) && typeof parentRaw.id === 'string'
                          ? parentRaw.id
                          : null;
                  const originRaw = header.origin ?? item.origin ?? null;
                  out[id] = { parentId, origin: typeof originRaw === 'string' ? originRaw : null };
              };
              if ((0, shared_1.isRecord)(state)) {
                  const byId = state.byId;
                  if ((0, shared_1.isRecord)(byId)) {
                      for (const [id, item] of Object.entries(byId))
                          add(id, item);
                  }
                  if (Array.isArray(state.ids)) {
                      for (const id of state.ids) {
                          if (typeof id !== 'string' || out[id] !== undefined)
                              continue;
                          add(id, (0, shared_1.isRecord)(byId) ? byId[id] : undefined);
                      }
                  }
                  if ((0, shared_1.isRecord)(byId) || Array.isArray(state.ids))
                      return out;
              }
              if (state instanceof Map) {
                  for (const [key, item] of state)
                      add(key, item);
              }
              else if (Array.isArray(state)) {
                  for (const item of state)
                      if ((0, shared_1.isRecord)(item))
                          add(item.id, item);
              }
              else if ((0, shared_1.isRecord)(state)) {
                  for (const [key, item] of Object.entries(state))
                      add(key, item);
              }
              return out;
          }
          catch {
              return {};
          }
      }
      function hostSessionType(record, sessionId, sessionIndex) {
          const declared = normalizeSessionType(record.sessionType) ?? 'unknown';
          if (declared !== 'unknown')
              return declared;
          const meta = sessionIndex[sessionId];
          if (meta !== undefined && (meta.origin === 'subagent' || (meta.parentId ?? '') !== '')) {
              return 'subagent';
          }
          return 'unknown';
      }
      /**
       * Pure mapper from the host's `UsageRecord` list to ledger rows. Exported so
       * the test suite can drive it without a running host.
       */
      function entriesForHostRecords(records, sessionIndex = {}) {
          const entries = [];
          for (const candidate of records) {
              if (!(0, shared_1.isRecord)(candidate))
                  continue;
              const record = candidate;
              const atRaw = record.at;
              const at = typeof atRaw === 'number' && Number.isFinite(atRaw) && atRaw > 0 ? atRaw : Number.NaN;
              if (!Number.isFinite(at))
                  continue;
              const rawSessionId = typeof record.sessionId === 'string' && record.sessionId.length > 0
                  ? record.sessionId
                  : null;
              const hostId = typeof record.id === 'string' && record.id.length > 0
                  ? record.id
                  : `h:${typeof record.seq === 'number' ? record.seq : at}`;
              const tier = (0, pricing_1.peakTier)((0, pricing_1.isPeakUtc)(new Date(at)));
              if (record.kind === 'tool') {
                  const tool = (0, shared_1.isRecord)(record.serverTool) ? record.serverTool : null;
                  const feeUsd = tool !== null && typeof tool.feeUsd === 'number' && Number.isFinite(tool.feeUsd)
                      ? Math.max(0, tool.feeUsd)
                      : 0;
                  if (feeUsd <= 0)
                      continue;
                  const name = tool !== null && typeof tool.name === 'string' && tool.name.length > 0
                      ? tool.name
                      : 'server-tool';
                  const requests = tool !== null && typeof tool.requests === 'number' && Number.isFinite(tool.requests)
                      ? Math.max(1, Math.round(tool.requests))
                      : 1;
                  const sessionId = rawSessionId ?? 'server-tool';
                  entries.push({
                      id: hostId,
                      sessionId,
                      sessionTitle: cleanTitle(name) ?? 'server-tool',
                      date: (0, pricing_1.localDateKey)(at),
                      model: 'search',
                      tier,
                      usage: zeroUsage(),
                      costRmb: (0, pricing_1.round4)(feeUsd * shared_1.USD_CNY),
                      at,
                      sessionType: hostSessionType(record, sessionId, sessionIndex),
                      source: 'host-tool',
                      hostId,
                      calls: requests,
                      costUsd: feeUsd,
                  });
                  continue;
              }
              if (record.kind !== 'llm')
                  continue;
              const rawUsage = (0, shared_1.isRecord)(record.usage) ? record.usage : null;
              if (rawUsage === null)
                  continue;
              const inputTokens = (0, shared_1.nonnegativeCount)(rawUsage.inputTokens);
              const outputTokens = (0, shared_1.nonnegativeCount)(rawUsage.outputTokens);
              const reasoningTokens = (0, shared_1.nonnegativeCount)(rawUsage.reasoningTokens);
              const cacheReadTokens = (0, shared_1.nonnegativeCount)(rawUsage.cacheReadTokens);
              const cacheWriteTokens = (0, shared_1.nonnegativeCount)(rawUsage.cacheWriteTokens);
              if (inputTokens === 0 &&
                  outputTokens === 0 &&
                  reasoningTokens === 0 &&
                  cacheReadTokens === 0 &&
                  cacheWriteTokens === 0) {
                  continue;
              }
              const modelText = typeof record.model === 'string' && record.model.length > 0 ? record.model : '';
              const provider = typeof record.provider === 'string' ? record.provider.toLowerCase() : '';
              // Only DeepSeek-billed routes belong in the DeepSeek token/cost totals.
              // Everything else keeps its tokens but is priced as `unattributed`, so it
              // cannot pollute the flash/pro token sums with an invented model class.
              const deepseekBilled = provider.includes('deepseek') || /^deepseek/i.test(modelText);
              const modelClass = deepseekBilled
                  ? ((0, shared_1.classifyModelText)(modelText) ?? 'flash')
                  : 'unattributed';
              const sessionId = rawSessionId ?? 'unknown';
              const usage = {
                  uncachedInputTokens: inputTokens,
                  outputTokens: (0, pricing_1.billedOutputTokens)({ outputTokens, reasoningTokens }),
                  cacheReadTokens,
                  cacheWriteTokens,
                  reasoningTokens: reasoningTokens > 0 ? reasoningTokens : undefined,
              };
              entries.push({
                  id: hostId,
                  sessionId,
                  sessionTitle: cleanTitle(record.purpose) ??
                      cleanTitle(record.agentPreset) ??
                      pricing_1.MODEL_LABELS[modelClass],
                  date: (0, pricing_1.localDateKey)(at),
                  model: modelClass,
                  tier,
                  usage,
                  costRmb: deepseekBilled ? (0, pricing_1.usageCostRmb)(usage, modelClass, tier === 'peak') : 0,
                  at,
                  reasoningTokens: usage.reasoningTokens,
                  sessionType: hostSessionType(record, sessionId, sessionIndex),
                  source: 'host',
                  hostId,
                  calls: 1,
                  costKnown: deepseekBilled ? undefined : false,
              });
          }
          return entries;
      }
      /**
       * Fold legacy per-session keys into the global database. The legacy keys are
       * intentionally left in place: re-reading them is deduplicated by
       * `entryDedupKey`, so keeping them is safer than deleting a format this build
       * might not fully understand. Only a non-empty database is written, which also
       * means a transient storage/parse failure can never blank the ledger.
       */
      function migrateLegacyLedgers() {
          const database = readLedgerDatabase();
          if (database.length > 0)
              writeUniversalLedger(database);
          return database;
      }
      function normalizeAnchor(value, sessionId) {
          if (!(0, shared_1.isRecord)(value))
              return null;
          const lastUsage = normalizeUsage(value.lastUsage);
          if (lastUsage === null)
              return null;
          const lastModel = value.lastModel === 'flash' || value.lastModel === 'pro' ? value.lastModel : null;
          const updatedAt = typeof value.updatedAt === 'number' && Number.isFinite(value.updatedAt) ? value.updatedAt : 0;
          const rawTitle = value.sessionTitle ?? value.title;
          return {
              sessionId,
              sessionTitle: cleanTitle(rawTitle) ?? 'Untitled chat',
              lastUsage,
              lastModel,
              updatedAt,
          };
      }
      function readAnchors() {
          try {
              const raw = window.localStorage.getItem(ANCHORS_KEY);
              if (raw === null)
                  return {};
              const parsed = JSON.parse(raw);
              if (!(0, shared_1.isRecord)(parsed))
                  return {};
              const anchors = {};
              for (const [sessionId, candidate] of Object.entries(parsed)) {
                  const anchor = normalizeAnchor(candidate, sessionId);
                  if (anchor !== null)
                      anchors[sessionId] = anchor;
              }
              return anchors;
          }
          catch {
              return {};
          }
      }
      function writeAnchors(anchors) {
          try {
              window.localStorage.setItem(ANCHORS_KEY, JSON.stringify(anchors));
          }
          catch {
              // See writeUniversalLedger: persistence is a convenience.
          }
      }
      function readBalanceMeta() {
          try {
              const raw = window.localStorage.getItem(BALANCE_KEY);
              if (raw === null)
                  return null;
              const parsed = JSON.parse(raw);
              if (!(0, shared_1.isRecord)(parsed))
                  return null;
              const balance = typeof parsed.balanceRmb === 'number' && Number.isFinite(parsed.balanceRmb)
                  ? parsed.balanceRmb
                  : null;
              const syncedAt = typeof parsed.syncedAt === 'number' && Number.isFinite(parsed.syncedAt)
                  ? parsed.syncedAt
                  : null;
              if (balance === null || syncedAt === null)
                  return null;
              return { balanceRmb: balance, syncedAt, currency: 'CNY' };
          }
          catch {
              return null;
          }
      }
      function readBalanceHistory() {
          try {
              const raw = window.localStorage.getItem(BALANCE_HISTORY_KEY);
              if (raw === null)
                  return [];
              const parsed = JSON.parse(raw);
              const list = Array.isArray(parsed)
                  ? parsed
                  : (0, shared_1.isRecord)(parsed) && Array.isArray(parsed.points)
                      ? parsed.points
                      : [];
              const points = [];
              for (const candidate of list) {
                  if (!(0, shared_1.isRecord)(candidate))
                      continue;
                  const at = candidate.at;
                  const balanceRmb = candidate.balanceRmb;
                  if (typeof at === 'number' &&
                      Number.isFinite(at) &&
                      at > 0 &&
                      typeof balanceRmb === 'number' &&
                      Number.isFinite(balanceRmb)) {
                      points.push({ at, balanceRmb });
                  }
              }
              points.sort((a, b) => a.at - b.at);
              return points.slice(-MAX_BALANCE_POINTS);
          }
          catch {
              return [];
          }
      }
      function writeBalanceHistory(points) {
          try {
              window.localStorage.setItem(BALANCE_HISTORY_KEY, JSON.stringify({ points }));
          }
          catch {
              // Non-fatal: the last-known balance still lives in BALANCE_KEY.
          }
      }
      function appendBalancePoint(balanceRmb, at) {
          const stored = readBalanceHistory();
          const last = stored[stored.length - 1];
          if (last !== undefined &&
              at - last.at < 30_000 &&
              Math.abs(last.balanceRmb - balanceRmb) < 1e-9) {
              return stored;
          }
          stored.push({ at, balanceRmb });
          const trimmed = stored.slice(-MAX_BALANCE_POINTS);
          writeBalanceHistory(trimmed);
          return trimmed;
      }
      /**
       * True spend inside a window, measured from API balance samples only:
       * the sum of every negative balance move between the last sample at/ before
       * `windowStartMs` (or the first sample inside the window) and now. Top-ups are
       * therefore ignored instead of producing a negative spend. Returns `null` when
       * the history cannot cover the window with at least two samples.
       */
      function apiSpendInWindow(points, currentBalanceRmb, windowStartMs, nowMs) {
          if (windowStartMs === null || currentBalanceRmb === null)
              return null;
          const ordered = [...points].sort((a, b) => a.at - b.at);
          const series = [];
          let baseline = null;
          for (const point of ordered) {
              if (point.at <= windowStartMs)
                  baseline = point;
              else if (point.at < nowMs)
                  series.push(point);
          }
          // Without a sample at or before the window start, the measured delta would
          // silently omit the beginning of the period. Report "unknown" instead and let
          // the UI fall back to the explicitly-labelled ledger estimate.
          if (baseline === null)
              return null;
          series.unshift(baseline);
          const last = series[series.length - 1];
          if (last === undefined || Math.abs(last.balanceRmb - currentBalanceRmb) > 1e-9) {
              series.push({ at: nowMs, balanceRmb: currentBalanceRmb });
          }
          if (series.length < 2)
              return null;
          let spend = 0;
          for (let index = 1; index < series.length; index += 1) {
              spend += Math.max(0, series[index - 1].balanceRmb - series[index].balanceRmb);
          }
          return spend;
      }
      function planReconciliation(input) {
          void input.rateCardFor;
          const { prevBalance, prevAt, newBalance, nowMs, entries } = input;
          const apiDelta = Math.max(0, prevBalance - newBalance);
          const ledgerDelta = entries.reduce((sum, entry) => entry.source !== 'reconcile' && entry.at > prevAt && entry.at <= nowMs
              ? sum + (0, pricing_1.entryCostRmb)(entry)
              : sum, 0);
          const diff = apiDelta - ledgerDelta;
          if (!(diff > 0.005))
              return null;
          return {
              id: (0, shared_1.makeEntryId)(),
              sessionId: 'reconcile:balance',
              sessionTitle: 'Unattributed / Subagent & Tool Spend',
              date: (0, pricing_1.localDateKey)(nowMs),
              at: nowMs,
              model: 'unattributed',
              tier: (0, pricing_1.peakTier)((0, pricing_1.isPeakUtc)(new Date(nowMs))),
              costRmb: (0, pricing_1.round4)(diff),
              usage: zeroUsage(),
              source: 'reconcile',
              sessionType: 'reconcile',
              calls: 0,
          };
      }
      function encodeApiKey(value) {
          try {
              return `b64:${window.btoa(value)}`;
          }
          catch {
              return value;
          }
      }
      function decodeApiKey(value) {
          if (!value.startsWith('b64:'))
              return value;
          try {
              return window.atob(value.slice(4));
          }
          catch {
              return '';
          }
      }
      function readApiKey() {
          try {
              const raw = window.localStorage.getItem(API_KEY_KEY);
              return raw === null ? '' : decodeApiKey(raw).trim();
          }
          catch {
              return '';
          }
      }
      // ---------------------------------------------------------------------------
      // Cross-instance ledger notification. `storage` events only fire in other
      // documents, so a same-document custom event plus a BroadcastChannel keep every
      // mounted HUD (and every tab) reading the same global database.
      // ---------------------------------------------------------------------------
      let channelHandle;
      function ledgerChannel() {
          if (channelHandle !== undefined)
              return channelHandle;
          try {
              channelHandle =
                  typeof BroadcastChannel === 'function' ? new BroadcastChannel(LEDGER_CHANNEL) : null;
          }
          catch {
              channelHandle = null;
          }
          return channelHandle;
      }
      function notifyLedgerChanged() {
          try {
              window.dispatchEvent(new Event(LEDGER_EVENT));
          }
          catch {
              // Same-document notification is best-effort.
          }
          try {
              ledgerChannel()?.postMessage('changed');
          }
          catch {
              // Cross-tab notification is best-effort.
          }
      }
      // ---------------------------------------------------------------------------
      // Which pricing model is live? The durable `modelSelection` projection carries
      // `{ lastUsed, next }`; `lastUsed` is what produced the settled tokens, while
      // `next` is the user's pending choice. Billing therefore prefers `lastUsed`.
      // The composer model label also exposes `data-model-id`/`data-provider-id`, so
      // a DOM fallback still works when the projection is absent.
      // ---------------------------------------------------------------------------
      function modelIdFromSelection(value) {
          if (typeof value === 'string')
              return (0, shared_1.classifyModelText)(value);
          if (!(0, shared_1.isRecord)(value))
              return null;
          for (const key of ['model', 'modelId', 'id', 'name', 'displayName']) {
              const candidate = value[key];
              if (typeof candidate === 'string') {
                  const model = (0, shared_1.classifyModelText)(candidate);
                  if (model !== null)
                      return model;
              }
          }
          const badge = value.badge;
          if ((0, shared_1.isRecord)(badge) && typeof badge.text === 'string') {
              const model = (0, shared_1.classifyModelText)(badge.text);
              if (model !== null)
                  return model;
          }
          return null;
      }
      function liveModelInfo(value) {
          if (!(0, shared_1.isRecord)(value)) {
              const model = modelIdFromSelection(value);
              return { used: model, selected: model };
          }
          const lastUsed = modelIdFromSelection(value.lastUsed);
          const next = modelIdFromSelection(value.next);
          if (lastUsed !== null || next !== null) {
              return { used: lastUsed ?? next, selected: next ?? lastUsed };
          }
          // Some hosts publish the selection itself rather than `{ lastUsed, next }`.
          const direct = modelIdFromSelection(value);
          return { used: direct, selected: direct };
      }
      function modelFromDom() {
          if (typeof document === 'undefined' || typeof window === 'undefined')
              return null;
          const readElement = (element) => (0, shared_1.classifyModelText)(element.getAttribute('data-model-id')) ??
              (0, shared_1.classifyModelText)(element.textContent) ??
              (0, shared_1.classifyModelText)(element.getAttribute('data-provider-id')) ??
              (0, shared_1.classifyModelText)(element.getAttribute('aria-label')) ??
              (0, shared_1.classifyModelText)(element.getAttribute('title'));
          const usable = (element) => {
              if (element.closest('[data-usage-popup-hud]') !== null)
                  return false;
              if (element.closest('[role="menu"], [role="listbox"], [role="dialog"], [aria-modal="true"]') !==
                  null) {
                  return false;
              }
              // Never read model names out of transcript cards; only the composer counts.
              if (element.closest('[data-conversation-scroll]') !== null)
                  return false;
              const rect = element.getBoundingClientRect();
              return (rect.width > 0 &&
                  rect.height > 0 &&
                  rect.bottom > 0 &&
                  rect.top < window.innerHeight);
          };
          const labelled = document.querySelectorAll('[data-model-id], [data-provider-id]');
          let best = null;
          let bestTop = Number.NEGATIVE_INFINITY;
          for (const element of Array.from(labelled)) {
              if (!usable(element))
                  continue;
              const model = readElement(element);
              if (model === null)
                  continue;
              const top = element.getBoundingClientRect().top;
              if (top > bestTop) {
                  best = model;
                  bestTop = top;
              }
          }
          if (best !== null)
              return best;
          // Last resort: a compact control in the composer that shows a Flash/Pro name.
          for (const element of Array.from(document.querySelectorAll('button, [role="combobox"], [aria-haspopup="menu"]'))) {
              if (!usable(element))
                  continue;
              const rect = element.getBoundingClientRect();
              if (rect.top < window.innerHeight * 0.5)
                  continue;
              const model = readElement(element);
              if (model !== null)
                  return model;
          }
          return null;
      }
      // ---------------------------------------------------------------------------
      // Best-effort session title/id. The standard dock props do not promise a title
      // or even a session id on every host, so read optional runtime fields first and
      // fall back to the active sidebar row or the page heading.
      // ---------------------------------------------------------------------------
      function activeSessionIdFromDom() {
          if (typeof document === 'undefined')
              return null;
          for (const selector of ['[data-active-session-id]', '[data-current-session-id]']) {
              const element = document.querySelector(selector);
              if (element === null)
                  continue;
              const value = element.getAttribute('data-active-session-id') ??
                  element.getAttribute('data-current-session-id');
              if (value !== null && value.length > 0)
                  return value;
          }
          // The DSH workspace tree marks the open chat with `aria-selected` on a row
          // keyed `session:<id>`. This is a fallback for hosts whose retention source
          // is unavailable; the retention signal above is preferred.
          for (const row of Array.from(document.querySelectorAll('[data-row-key^="session:"]'))) {
              if (row.closest('[data-usage-popup-hud]') !== null)
                  continue;
              if (row.getAttribute('aria-selected') !== 'true')
                  continue;
              const key = row.getAttribute('data-row-key');
              const id = key === null ? '' : key.slice('session:'.length);
              if (id.length > 0)
                  return id;
          }
          for (const row of Array.from(document.querySelectorAll('[data-session-id]'))) {
              if (row.closest('[data-usage-popup-hud]') !== null)
                  continue;
              const active = row.getAttribute('aria-current') === 'page' ||
                  row.getAttribute('aria-selected') === 'true' ||
                  row.getAttribute('data-active') === 'true' ||
                  row.getAttribute('data-state') === 'active';
              if (!active)
                  continue;
              const id = row.getAttribute('data-session-id');
              if (id !== null && id.length > 0)
                  return id;
          }
          return null;
      }
      function sessionTitleFromDom(sessionId) {
          if (typeof document === 'undefined')
              return null;
          const readElement = (element) => cleanTitle(element.getAttribute('data-session-title')) ??
              cleanTitle(element.getAttribute('aria-label')) ??
              cleanTitle(element.textContent);
          const rows = Array.from(document.querySelectorAll('[data-session-id]'));
          for (const row of rows) {
              if (row.closest('[data-usage-popup-hud]') !== null)
                  continue;
              const id = row.getAttribute('data-session-id');
              if (sessionId !== null && id !== sessionId)
                  continue;
              const active = row.getAttribute('aria-current') === 'page' ||
                  row.getAttribute('aria-selected') === 'true' ||
                  row.getAttribute('data-active') === 'true' ||
                  row.getAttribute('data-state') === 'active';
              if (sessionId === null && !active)
                  continue;
              const title = readElement(row);
              if (title !== null)
                  return title;
          }
          for (const selector of [
              '[data-session-header] h1',
              'header h1',
              'main h1',
              '[role="main"] h1',
          ]) {
              const heading = document.querySelector(selector);
              if (heading === null)
                  continue;
              const title = cleanTitle(heading.textContent);
              if (title !== null)
                  return title;
          }
          return null;
      }
      // ---------------------------------------------------------------------------
      // Generic localStorage helpers.
      // ---------------------------------------------------------------------------
      function readStoredPosition() {
          try {
              const raw = window.localStorage.getItem(POSITION_KEY);
              if (raw === null)
                  return null;
              const parsed = JSON.parse(raw);
              if (!(0, shared_1.isRecord)(parsed))
                  return null;
              const x = parsed.x;
              const y = parsed.y;
              if (typeof x !== 'number' || typeof y !== 'number')
                  return null;
              if (!Number.isFinite(x) || !Number.isFinite(y))
                  return null;
              return { x, y };
          }
          catch {
              return null;
          }
      }
      function readStoredFlag(key, fallback) {
          try {
              const raw = window.localStorage.getItem(key);
              if (raw === '1')
                  return true;
              if (raw === '0')
                  return false;
              return fallback;
          }
          catch {
              return fallback;
          }
      }
      function readStoredChoice(key, allowed, fallback) {
          try {
              const raw = window.localStorage.getItem(key);
              return allowed.includes(raw) ? raw : fallback;
          }
          catch {
              return fallback;
          }
      }
      function readStoredText(key, fallback) {
          try {
              const raw = window.localStorage.getItem(key);
              return raw === null ? fallback : raw;
          }
          catch {
              return fallback;
          }
      }
      function readStoredNumber(key, fallback) {
          try {
              const raw = window.localStorage.getItem(key);
              if (raw === null)
                  return fallback;
              const parsed = Number(raw);
              return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
          }
          catch {
              return fallback;
          }
      }
      function writeStored(key, value) {
          try {
              window.localStorage.setItem(key, value);
          }
          catch {
              // Persistence is a convenience; never break the HUD over it.
          }
      }
      function removeStored(key) {
          try {
              window.localStorage.removeItem(key);
          }
          catch {
              // Ignore unavailable storage.
          }
      }
      function persistPosition(position) {
          writeStored(POSITION_KEY, JSON.stringify({ x: Math.round(position.x), y: Math.round(position.y) }));
      }
      /** Keep the whole card inside the viewport, with a small breathing margin. */
      function clampPosition(x, y, width, height, topInset = styles_1.VIEWPORT_MARGIN) {
          const maxX = Math.max(styles_1.VIEWPORT_MARGIN, window.innerWidth - width - styles_1.VIEWPORT_MARGIN);
          const maxY = Math.max(topInset, window.innerHeight - height - styles_1.VIEWPORT_MARGIN);
          return {
              x: Math.round(Math.min(Math.max(x, styles_1.VIEWPORT_MARGIN), maxX)),
              y: Math.round(Math.min(Math.max(y, topInset), maxY)),
          };
      }
      function initialPosition(topInset = styles_1.VIEWPORT_MARGIN) {
          const stored = readStoredPosition();
          if (stored !== null)
              return stored;
          const viewportWidth = typeof window === 'undefined' ? styles_1.HUD_WIDTH + 48 : window.innerWidth;
          return {
              x: Math.max(styles_1.VIEWPORT_MARGIN, viewportWidth - styles_1.HUD_WIDTH - 24),
              y: Math.max(88, topInset),
          };
      }
      // ---------------------------------------------------------------------------
      // Inline glyphs — no icon package, no external asset.
      // ---------------------------------------------------------------------------
      function GripGlyph() {
          return ((0, jsx_runtime_1.jsxs)("svg", { width: "10", height: "14", viewBox: "0 0 10 14", "aria-hidden": "true", focusable: "false", style: { display: 'block' }, children: [(0, jsx_runtime_1.jsx)("circle", { cx: "3", cy: "3", r: "1.15", fill: "currentColor" }), (0, jsx_runtime_1.jsx)("circle", { cx: "7", cy: "3", r: "1.15", fill: "currentColor" }), (0, jsx_runtime_1.jsx)("circle", { cx: "3", cy: "7", r: "1.15", fill: "currentColor" }), (0, jsx_runtime_1.jsx)("circle", { cx: "7", cy: "7", r: "1.15", fill: "currentColor" }), (0, jsx_runtime_1.jsx)("circle", { cx: "3", cy: "11", r: "1.15", fill: "currentColor" }), (0, jsx_runtime_1.jsx)("circle", { cx: "7", cy: "11", r: "1.15", fill: "currentColor" })] }));
      }
      function CollapseGlyph({ collapsed }) {
          return ((0, jsx_runtime_1.jsx)("svg", { width: "12", height: "12", viewBox: "0 0 12 12", "aria-hidden": "true", focusable: "false", style: { display: 'block' }, children: collapsed ? ((0, jsx_runtime_1.jsx)("rect", { x: "2.2", y: "2.2", width: "7.6", height: "7.6", rx: "1.4", fill: "none", stroke: "currentColor", strokeWidth: "1.3" })) : ((0, jsx_runtime_1.jsx)("line", { x1: "2.2", y1: "6", x2: "9.8", y2: "6", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round" })) }));
      }
      // ---------------------------------------------------------------------------
      // Token-saver face (previously the separate composer strip).
      // ---------------------------------------------------------------------------
      function formatUptime(seconds) {
          if (seconds < 60)
              return `${seconds}s`;
          const minutes = Math.floor(seconds / 60);
          if (minutes < 60)
              return `${minutes}m`;
          const hours = Math.floor(minutes / 60);
          return `${hours}h ${minutes % 60}m`;
      }
      const saverWrapStyle = {
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          marginTop: 2,
      };
      const saverHeadlineStyle = {
          fontSize: 26,
          fontWeight: 650,
          lineHeight: 1.05,
          fontVariantNumeric: 'tabular-nums',
      };
      const saverHeadlineUnitStyle = {
          fontSize: 11,
          opacity: 0.7,
          marginLeft: 6,
      };
      const saverGridStyle = {
          display: 'grid',
          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
          gap: 6,
      };
      const saverMetricStyle = {
          minWidth: 0,
          padding: '6px 8px',
          borderRadius: 6,
          background: 'var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.12))',
      };
      const saverMetricLabelStyle = {
          display: 'block',
          fontSize: 10,
          lineHeight: 1.25,
          opacity: 0.66,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
      };
      const saverMetricValueStyle = {
          display: 'block',
          marginTop: 2,
          fontSize: 13,
          fontWeight: 600,
          fontVariantNumeric: 'tabular-nums',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
      };
      const saverToggleRowStyle = {
          display: 'flex',
          gap: 6,
          alignItems: 'center',
      };
      const saverToggleStyle = (on) => ({
          border: '1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.3))',
          borderRadius: 999,
          padding: '2px 9px',
          fontSize: 11,
          cursor: 'pointer',
          color: on
              ? 'var(--dsw-alias-state-success-primary, #3fb950)'
              : 'var(--dsw-alias-label-secondary, inherit)',
          background: on
              ? 'color-mix(in srgb, var(--dsw-alias-state-success-primary, #3fb950) 14%, transparent)'
              : 'transparent',
          opacity: 0.95,
      });
      const saverRecentRowStyle = {
          display: 'grid',
          gridTemplateColumns: '38px minmax(0, 1fr) auto',
          gap: 6,
          alignItems: 'baseline',
          fontSize: 11,
          lineHeight: 1.35,
      };
      /**
       * The merged dsh-plugin-save-token dashboard. Everything is read from the
       * saver's own local `/save-token/api/dashboard` counters; no model calls, no
       * provider API.
       */
      function SaverPanel() {
          const [data, setData] = (0, react_1.useState)(null);
          const [error, setError] = (0, react_1.useState)(null);
          const [busy, setBusy] = (0, react_1.useState)(false);
          (0, react_1.useEffect)(() => {
              let cancelled = false;
              let timer = 0;
              const load = async () => {
                  try {
                      const response = await fetch(SAVE_TOKEN_DASHBOARD_ENDPOINT, {
                          headers: { accept: 'application/json' },
                      });
                      if (!response.ok)
                          throw new Error(`HTTP ${response.status}`);
                      const payload = await response.json();
                      const normalized = normalizeSaverDashboard(payload);
                      if (cancelled)
                          return;
                      setData(normalized);
                      setError(normalized === null ? 'unexpected dashboard payload' : null);
                  }
                  catch (cause) {
                      if (cancelled)
                          return;
                      setError(cause instanceof Error ? cause.message : 'unavailable');
                  }
                  if (!cancelled)
                      timer = window.setTimeout(() => void load(), SAVER_REFRESH_MS);
              };
              void load();
              return () => {
                  cancelled = true;
                  window.clearTimeout(timer);
              };
          }, []);
          const toggle = async (key) => {
              if (data === null || busy)
                  return;
              const next = !data.flags[key];
              setBusy(true);
              try {
                  const response = await fetch(SAVE_TOKEN_TOGGLE_ENDPOINT, {
                      method: 'POST',
                      headers: { 'content-type': 'application/json' },
                      body: JSON.stringify({ key, value: next }),
                  });
                  if (!response.ok)
                      throw new Error(`HTTP ${response.status}`);
                  setData((previous) => previous === null ? previous : { ...previous, flags: { ...previous.flags, [key]: next } });
                  setError(null);
              }
              catch (cause) {
                  setError(cause instanceof Error ? cause.message : 'toggle failed');
              }
              finally {
                  setBusy(false);
              }
          };
          if (data === null) {
              return ((0, jsx_runtime_1.jsxs)("div", { style: saverWrapStyle, children: [(0, jsx_runtime_1.jsxs)("div", { style: styles_1.sectionTitleRowStyle, children: [(0, jsx_runtime_1.jsx)("span", { style: styles_1.sectionTitleStyle, children: "Token saver" }), (0, jsx_runtime_1.jsx)("span", { style: styles_1.sectionValueStyle, children: "\u2014" })] }), (0, jsx_runtime_1.jsx)("div", { style: styles_1.tinyHintStyle, children: error === null
                              ? 'Loading local save-token counters…'
                              : `Token saver unavailable (${error}). Install dsh-plugin-save-token to populate this tab.` })] }));
          }
          const compressedBytes = Math.max(0, data.compression.bytesBefore - data.compression.bytesAfter);
          const dedupeBytes = data.compression.dedupeSavedBytes;
          const recent = data.recent.slice(0, 4);
          return ((0, jsx_runtime_1.jsxs)("div", { style: saverWrapStyle, children: [(0, jsx_runtime_1.jsxs)("div", { style: styles_1.sectionTitleRowStyle, children: [(0, jsx_runtime_1.jsx)("span", { style: styles_1.sectionTitleStyle, children: "Token saver" }), (0, jsx_runtime_1.jsxs)("span", { style: styles_1.syncStatusStyle, title: `Local counters · uptime ${formatUptime(data.uptimeSec)}`, children: [(0, jsx_runtime_1.jsx)("span", { "aria-hidden": "true", style: (0, styles_1.syncDotStyle)(data.flags.compress ? 'var(--dsw-alias-state-success-primary, #3fb950)' : 'var(--dsw-alias-label-secondary, #8b949e)') }), "live"] })] }), (0, jsx_runtime_1.jsxs)("div", { style: styles_1.balanceHeadlineRowStyle, children: [(0, jsx_runtime_1.jsx)("span", { style: saverHeadlineStyle, children: compactCount(data.totals.avoidedTokens) }), (0, jsx_runtime_1.jsx)("span", { style: saverHeadlineUnitStyle, children: "tokens avoided" })] }), (0, jsx_runtime_1.jsxs)("div", { style: styles_1.tinyHintStyle, children: [data.reliefPct, "% of billed input relief \u00B7 no model calls, no provider sync"] }), (0, jsx_runtime_1.jsxs)("div", { style: saverGridStyle, children: [(0, jsx_runtime_1.jsxs)("div", { style: saverMetricStyle, children: [(0, jsx_runtime_1.jsx)("span", { style: saverMetricLabelStyle, children: "Requests" }), (0, jsx_runtime_1.jsx)("span", { style: saverMetricValueStyle, children: compactCount(data.totals.requests) })] }), (0, jsx_runtime_1.jsxs)("div", { style: saverMetricStyle, children: [(0, jsx_runtime_1.jsx)("span", { style: saverMetricLabelStyle, children: "Compressed" }), (0, jsx_runtime_1.jsx)("span", { style: saverMetricValueStyle, children: compactCount(data.compression.count) })] }), (0, jsx_runtime_1.jsxs)("div", { style: saverMetricStyle, children: [(0, jsx_runtime_1.jsx)("span", { style: saverMetricLabelStyle, children: "Cache hit" }), (0, jsx_runtime_1.jsxs)("span", { style: saverMetricValueStyle, children: [data.cacheHitPct, "%"] })] }), (0, jsx_runtime_1.jsxs)("div", { style: saverMetricStyle, children: [(0, jsx_runtime_1.jsx)("span", { style: saverMetricLabelStyle, children: "Lossless" }), (0, jsx_runtime_1.jsx)("span", { style: saverMetricValueStyle, children: compactCount(data.compression.losslessEncodes) })] }), (0, jsx_runtime_1.jsxs)("div", { style: saverMetricStyle, children: [(0, jsx_runtime_1.jsx)("span", { style: saverMetricLabelStyle, children: "Dedupe hits" }), (0, jsx_runtime_1.jsx)("span", { style: saverMetricValueStyle, children: compactCount(data.compression.dedupeHits) })] }), (0, jsx_runtime_1.jsxs)("div", { style: saverMetricStyle, children: [(0, jsx_runtime_1.jsx)("span", { style: saverMetricLabelStyle, children: "Bytes cut" }), (0, jsx_runtime_1.jsx)("span", { style: saverMetricValueStyle, children: formatBytes(compressedBytes + dedupeBytes) })] })] }), (0, jsx_runtime_1.jsxs)("div", { style: saverToggleRowStyle, children: [(0, jsx_runtime_1.jsxs)("button", { type: "button", disabled: busy, onClick: () => void toggle('compress'), style: saverToggleStyle(data.flags.compress), title: "Toggle dsh-plugin-save-token compression", children: ["compress ", data.flags.compress ? 'on' : 'off'] }), (0, jsx_runtime_1.jsxs)("button", { type: "button", disabled: busy, onClick: () => void toggle('dedupe'), style: saverToggleStyle(data.flags.dedupe), title: "Toggle duplicate-output dedupe", children: ["dedupe ", data.flags.dedupe ? 'on' : 'off'] }), (0, jsx_runtime_1.jsxs)("span", { style: { ...styles_1.tinyHintStyle, marginLeft: 'auto' }, children: [data.totals.auxRequests, " aux"] })] }), recent.length > 0 && ((0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("div", { style: { ...styles_1.tinyHintStyle, marginBottom: 3 }, children: "Recent" }), recent.map((row, index) => ((0, jsx_runtime_1.jsxs)("div", { style: saverRecentRowStyle, children: [(0, jsx_runtime_1.jsx)("span", { style: { opacity: 0.6 }, children: row.ts > 0
                                          ? new Date(row.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                                          : '—' }), (0, jsx_runtime_1.jsxs)("span", { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, children: [row.label || row.kind, row.detail !== '' ? (0, jsx_runtime_1.jsxs)("span", { style: { opacity: 0.6 }, children: [" \u00B7 ", row.detail] }) : null] }), (0, jsx_runtime_1.jsx)("span", { style: { opacity: 0.72 }, children: row.saved > 0 ? `-${compactCount(row.saved)}` : '—' })] }, `${row.ts}-${index}`)))] })), error !== null && ((0, jsx_runtime_1.jsx)("div", { style: { ...styles_1.tinyHintStyle, ...styles_1.dangerTextStyle }, children: error })), (0, jsx_runtime_1.jsx)("div", { style: styles_1.tinyHintStyle, children: "Merged from dsh-plugin-save-token \u00B7 dashboard moved here so the composer stays clean." })] }));
      }
      const EMPTY_MODELS = { used: null, selected: null };
      /**
       * Aggregate ledger rows into per-chat options, newest activity first.
       *
       * Only chats with at least one recorded turn are listed: a row contributes
       * `entries > 0`, and the followed chat contributes live tokens as soon as its
       * first turn starts. A blank New Session draft therefore never appears.
       */
      function buildChatOptions(ledgerEntries, activeChatId, activeTokens) {
          const map = new Map();
          for (const entry of ledgerEntries) {
              const id = entry.sessionId;
              if (typeof id !== 'string' || id.length === 0)
                  continue;
              const title = cleanTitle(entry.sessionTitle);
              const existing = map.get(id);
              if (existing === undefined) {
                  map.set(id, {
                      sessionId: id,
                      title,
                      entries: 1,
                      tokens: usageTotal(entry.usage),
                      costRmb: (0, pricing_1.entryCostRmb)(entry),
                      lastAt: entry.at,
                  });
                  continue;
              }
              if (title !== null)
                  existing.title = title;
              existing.entries += 1;
              existing.tokens += usageTotal(entry.usage);
              existing.costRmb += (0, pricing_1.entryCostRmb)(entry);
              existing.lastAt = Math.max(existing.lastAt, entry.at);
          }
          if (activeChatId !== null) {
              const tracked = map.get(activeChatId);
              if (tracked !== undefined) {
                  tracked.tokens = Math.max(tracked.tokens, activeTokens);
              }
              else if (activeTokens > 0) {
                  // First turn of a brand-new chat: register it at the top immediately,
                  // before the asynchronous ledger poll lands.
                  map.set(activeChatId, {
                      sessionId: activeChatId,
                      title: null,
                      entries: 0,
                      tokens: activeTokens,
                      costRmb: 0,
                      lastAt: Date.now(),
                  });
              }
          }
          return Array.from(map.values())
              .filter((option) => option.entries > 0 || option.tokens > 0)
              .sort((left, right) => right.lastAt - left.lastAt);
      }
      /**
       * Live `tokenUsage` / `modelSelection` for exactly one chat, read at the root
       * scope where no Session-scoped `useProjection` exists. The retained
       * generation exposes an identity-stable face per projection key, so this
       * follows the active chat's stream without the plugin holding the conversation
       * open.
       */
      function useLiveSessionUsage(ctx, sessionId) {
          const [state, setState] = (0, react_1.useState)({
              usage: null,
              models: EMPTY_MODELS,
          });
          (0, react_1.useEffect)(() => {
              setState({ usage: null, models: EMPTY_MODELS });
              if (ctx === null || sessionId === null)
                  return;
              const sessions = ctx.sessions;
              if (sessions === undefined || typeof sessions.retain !== 'function')
                  return;
              let cancelled = false;
              let subscribed = false;
              let reference = null;
              const disposers = [];
              const read = () => {
                  if (cancelled || subscribed)
                      return;
                  try {
                      const session = reference.binding.session;
                      const usageFace = session.projections.faceOf('tokenUsage');
                      const modelFace = session.projections.faceOf('modelSelection');
                      subscribed = true;
                      const publish = () => {
                          if (cancelled)
                              return;
                          try {
                              setState({
                                  usage: normalizeUsage(usageFace.getSnapshot()),
                                  models: liveModelInfo(modelFace.getSnapshot()),
                              });
                          }
                          catch {
                              /* a torn-down generation must never break the panel */
                          }
                      };
                      publish();
                      if (typeof usageFace.subscribe === 'function')
                          disposers.push(usageFace.subscribe(publish));
                      if (typeof modelFace.subscribe === 'function')
                          disposers.push(modelFace.subscribe(publish));
                  }
                  catch {
                      /* projections appear once the retained generation opens */
                  }
              };
              try {
                  reference = sessions.retain(sessionId, { source: 'usagePopup' });
                  read();
                  const ready = reference.ready;
                  if (ready !== undefined && typeof ready.then === 'function') {
                      ready.then(read).catch(() => undefined);
                  }
              }
              catch {
                  /* unknown session on this surface: fall back to ledger rows */
              }
              return () => {
                  cancelled = true;
                  for (const dispose of disposers) {
                      try {
                          dispose();
                      }
                      catch {
                          /* already disposed */
                      }
                  }
                  try {
                      reference?.release?.();
                  }
                  catch {
                      /* already released */
                  }
              };
          }, [ctx, sessionId]);
          return state;
      }
      // ---------------------------------------------------------------------------
      // Session / chat selector (rendered in the Session tab)
      // ---------------------------------------------------------------------------
      const chatSelectRootStyle = {
          position: 'relative',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          minWidth: 0,
          flex: '0 1 auto',
      };
      const chatSelectButtonStyle = (open) => ({
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          minWidth: 0,
          maxWidth: 232,
          padding: '2px 8px',
          border: '1px solid var(--dsw-alias-border-l1, rgba(128,128,128,.35))',
          borderRadius: 8,
          background: open
              ? 'var(--dsw-alias-bg-layer-2, rgba(128,128,128,.18))'
              : 'transparent',
          color: 'var(--dsw-alias-label-primary, inherit)',
          font: 'inherit',
          fontSize: 11,
          lineHeight: '18px',
          fontWeight: 600,
          cursor: 'pointer',
          textAlign: 'left',
      });
      const chatSelectTitleStyle = {
          minWidth: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
      };
      const chatSelectChevronStyle = {
          flex: '0 0 auto',
          fontSize: 9,
          opacity: 0.6,
      };
      const chatSelectDotStyle = {
          width: 6,
          height: 6,
          flex: '0 0 auto',
          borderRadius: 999,
          background: 'var(--dsw-alias-state-success-primary, #3fb950)',
      };
      const chatSelectMenuStyle = {
          zIndex: styles_1.HUD_Z_INDEX + 1,
          width: 320,
          maxHeight: 300,
          overflowY: 'auto',
          padding: 4,
          border: '1px solid var(--dsw-alias-border-l1, rgba(128,128,128,.35))',
          borderRadius: 10,
          background: 'var(--dsw-alias-bg-overlay, Canvas)',
          color: 'var(--dsw-alias-label-primary, CanvasText)',
          boxShadow: '0 10px 28px rgba(0,0,0,.4)',
      };
      const chatSelectRowStyle = (selected) => ({
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) auto',
          columnGap: 8,
          rowGap: 1,
          width: '100%',
          padding: '6px 8px',
          border: 0,
          borderRadius: 7,
          background: selected
              ? 'rgba(126, 224, 189, 0.14)'
              : 'transparent',
          color: 'inherit',
          font: 'inherit',
          fontSize: 11,
          lineHeight: '16px',
          textAlign: 'left',
          cursor: 'pointer',
      });
      const currentChatPillStyle = {
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          padding: '2px 8px',
          border: '1px solid var(--dsw-alias-border-l1, rgba(128,128,128,.35))',
          borderRadius: 999,
          background: 'rgba(126, 224, 189, 0.12)',
          color: '#7ee0bd',
          font: 'inherit',
          fontSize: 10,
          lineHeight: '16px',
          fontWeight: 650,
          whiteSpace: 'nowrap',
          cursor: 'pointer',
      };
      function chatOptionTitle(option) {
          if (option.title !== null && option.title.length > 0)
              return option.title;
          if (option.sessionId.length > 0)
              return `Chat ${option.sessionId.slice(0, 8)}`;
          return 'Untitled chat';
      }
      function chatOptionAge(lastAt) {
          const delta = Date.now() - lastAt;
          if (!Number.isFinite(delta) || delta <= 0)
              return 'just now';
          if (delta < 60_000)
              return 'just now';
          if (delta < 3_600_000)
              return `${Math.round(delta / 60_000)}m ago`;
          if (delta < 86_400_000)
              return `${Math.round(delta / 3_600_000)}h ago`;
          return `${Math.round(delta / 86_400_000)}d ago`;
      }
      function ChatSelect({ options, value, onChange, }) {
          const [open, setOpen] = (0, react_1.useState)(false);
          const [anchor, setAnchor] = (0, react_1.useState)(null);
          const buttonRef = (0, react_1.useRef)(null);
          const menuRef = (0, react_1.useRef)(null);
          const selected = options.find((option) => option.sessionId === value) ?? null;
          (0, react_1.useEffect)(() => {
              if (!open)
                  return;
              const onPointerDown = (event) => {
                  const target = event.target;
                  if (!(target instanceof Node))
                      return;
                  if (menuRef.current?.contains(target) === true)
                      return;
                  if (buttonRef.current?.contains(target) === true)
                      return;
                  setOpen(false);
              };
              const onKeyDown = (event) => {
                  if (event.key === 'Escape')
                      setOpen(false);
              };
              document.addEventListener('pointerdown', onPointerDown, true);
              document.addEventListener('keydown', onKeyDown);
              return () => {
                  document.removeEventListener('pointerdown', onPointerDown, true);
                  document.removeEventListener('keydown', onKeyDown);
              };
          }, [open]);
          const toggle = () => {
              if (open) {
                  setOpen(false);
                  return;
              }
              const rect = buttonRef.current?.getBoundingClientRect();
              if (rect !== undefined) {
                  const left = Math.min(Math.max(styles_1.VIEWPORT_MARGIN, rect.left), Math.max(styles_1.VIEWPORT_MARGIN, window.innerWidth - 320 - styles_1.VIEWPORT_MARGIN));
                  setAnchor({ left, top: rect.bottom + 4, width: rect.width });
              }
              setOpen(true);
          };
          return ((0, jsx_runtime_1.jsxs)("div", { style: chatSelectRootStyle, children: [(0, jsx_runtime_1.jsxs)("button", { ref: buttonRef, type: "button", style: chatSelectButtonStyle(open), "aria-haspopup": "listbox", "aria-expanded": open, "aria-label": "Select a chat stored in the ledger", title: selected === null
                          ? 'Select a chat stored in the ledger'
                          : `${chatOptionTitle(selected)} · ${selected.entries.toLocaleString()} entries`, onClick: toggle, "data-usage-hud-no-drag": "", children: [(0, jsx_runtime_1.jsx)("span", { "aria-hidden": "true", style: chatSelectDotStyle }), (0, jsx_runtime_1.jsx)("span", { style: chatSelectTitleStyle, children: selected === null ? 'Select chat' : chatOptionTitle(selected) }), (0, jsx_runtime_1.jsx)("span", { "aria-hidden": "true", style: chatSelectChevronStyle, children: "\u25BE" })] }), open &&
                      anchor !== null &&
                      (0, react_dom_1.createPortal)((0, jsx_runtime_1.jsx)("div", { ref: menuRef, role: "listbox", "aria-label": "Chats stored in the ledger", "data-usage-hud-no-drag": "", style: { ...chatSelectMenuStyle, position: 'fixed', left: anchor.left, top: anchor.top }, children: options.length === 0 ? ((0, jsx_runtime_1.jsx)("div", { style: { ...styles_1.tinyHintStyle, padding: '6px 8px' }, children: "No recorded chats yet." })) : (options.map((option) => ((0, jsx_runtime_1.jsxs)("button", { type: "button", role: "option", "aria-selected": option.sessionId === value, style: chatSelectRowStyle(option.sessionId === value), onClick: () => {
                                  onChange(option.sessionId);
                                  setOpen(false);
                              }, onMouseEnter: (event) => {
                                  event.currentTarget.style.background = 'var(--dsw-alias-bg-layer-2, rgba(128,128,128,.18))';
                              }, onMouseLeave: (event) => {
                                  event.currentTarget.style.background =
                                      option.sessionId === value ? 'rgba(126, 224, 189, 0.14)' : 'transparent';
                              }, children: [(0, jsx_runtime_1.jsx)("span", { style: chatSelectTitleStyle, children: chatOptionTitle(option) }), (0, jsx_runtime_1.jsxs)("span", { style: { ...styles_1.countdownStyle, textAlign: 'right' }, children: [option.entries.toLocaleString(), " ent \u00B7 ", compactCount(option.tokens), " tok"] }), (0, jsx_runtime_1.jsxs)("span", { style: { ...styles_1.countdownStyle, opacity: 0.55 }, children: [yuan(option.costRmb), " \u00B7 ", chatOptionAge(option.lastAt)] }), (0, jsx_runtime_1.jsx)("span", { style: { ...styles_1.countdownStyle, textAlign: 'right', opacity: 0.55 }, children: option.sessionId.slice(0, 8) })] }, option.sessionId)))) }), document.body)] }));
      }
      function LedgerHud(props) {
          const { useSessions, usePanelInfo, controller, open } = props;
          // The app's active chat. `mainView` is the retention source the workspace
          // tree and its shortcuts use to identify the selected Session; a blank New
          // Session draft is not a chat yet. A global panel (Plugins, Automation
          // tasks, Memory System, ...) hides the conversation entirely, so there is no
          // active chat to follow there even though a Session stays retained.
          const panelId = usePanelInfo((info) => info.activePanelId);
          const mainViewChatId = useSessions((list) => {
              for (const id of Object.keys(list.byId)) {
                  const row = list.byId[id];
                  if (row !== undefined && row.blank !== true && (row.retainedBy.mainView ?? 0) > 0)
                      return id;
              }
              return null;
          });
          const activeChatId = panelId === null ? mainViewChatId : null;
          // Live projection of exactly the followed chat. Historical chats are read
          // from the ledger instead (below), which is already per-session.
          const live = useLiveSessionUsage(controller.ctx, activeChatId);
          // Manual override: a historical chat chosen from the Session dropdown.
          const [lockedChatId, setLockedChatId] = (0, react_1.useState)(null);
          // Opening the ledger always resumes live tracking, even if the previous
          // visit ended on a historical chat.
          (0, react_1.useEffect)(() => {
              if (open)
                  setLockedChatId(null);
          }, [open]);
          // The host's window caption band (Windows only) must never be part of the
          // draggable area. Recomputed on render so a fullscreen toggle recovers.
          const topInset = hudTopInset();
          const [minimized, setMinimized] = (0, react_1.useState)(() => readStoredFlag(MINIMIZED_KEY, false));
          const [panel, setPanel] = (0, react_1.useState)('usage');
          // Local per-model / per-session token counters fetched from the tier router.
          // `null` means the router is absent or has not recorded a call yet.
          const [routedUsage, setRoutedUsage] = (0, react_1.useState)(null);
          const [position, setPosition] = (0, react_1.useState)(() => initialPosition(topInset));
          const [dragging, setDragging] = (0, react_1.useState)(false);
          const [timeframe, setTimeframe] = (0, react_1.useState)(() => readStoredChoice(TIMEFRAME_KEY, ['session', 'day', 'week', 'month', 'custom'], 'session'));
          const [customStart, setCustomStart] = (0, react_1.useState)(() => readStoredText(CUSTOM_START_KEY, (0, pricing_1.localDateKey)(Date.now() - 6 * pricing_1.DAY_MS)));
          const [customEnd, setCustomEnd] = (0, react_1.useState)(() => readStoredText(CUSTOM_END_KEY, (0, pricing_1.localDateKey)(Date.now())));
          const [runwayDraft, setRunwayDraft] = (0, react_1.useState)(() => String(readStoredNumber(TARGET_RUNWAY_KEY, DEFAULT_TARGET_RUNWAY_DAYS)));
          // Drives the live peak/off-peak countdown, the calendar boundaries and the
          // "synced Nm ago" label.
          const [nowMs, setNowMs] = (0, react_1.useState)(() => Date.now());
          // DOM fallbacks for hosts whose model/session/title projections are absent.
          const [domModel, setDomModel] = (0, react_1.useState)(null);
          const [domSessionId, setDomSessionId] = (0, react_1.useState)(null);
          const [domSessionTitle, setDomSessionTitle] = (0, react_1.useState)({ sessionKey: null, title: null });
          // The universal ledger database. `ledgerRef` mirrors the state so a rapid
          // sequence of projection updates can never race a React state write.
          const [ledgerEntries, setLedgerEntries] = (0, react_1.useState)(() => readLedgerDatabase());
          const ledgerRef = (0, react_1.useRef)(ledgerEntries);
          const [balanceMeta, setBalanceMeta] = (0, react_1.useState)(() => readBalanceMeta());
          const [balanceHistory, setBalanceHistory] = (0, react_1.useState)(() => {
              const stored = readBalanceHistory();
              if (stored.length > 0)
                  return stored;
              const meta = readBalanceMeta();
              return meta === null ? [] : [{ at: meta.syncedAt, balanceRmb: meta.balanceRmb }];
          });
          const [apiKey, setApiKey] = (0, react_1.useState)(() => readApiKey());
          const [apiKeyDraft, setApiKeyDraft] = (0, react_1.useState)('');
          const [keyEditorOpen, setKeyEditorOpen] = (0, react_1.useState)(false);
          const [syncing, setSyncing] = (0, react_1.useState)(false);
          const [syncError, setSyncError] = (0, react_1.useState)(null);
          const [syncNotice, setSyncNotice] = (0, react_1.useState)(null);
          const [dataMessage, setDataMessage] = (0, react_1.useState)(null);
          // Host-collector probe state. `pending` on mount (first poll has not settled)
          // and `active` both suppress the projection diff; only a confirmed-absent host
          // half (`inactive`) lets the projection write ledger rows.
          const [hostProbe, setHostProbe] = (0, react_1.useState)('pending');
          const hudRef = (0, react_1.useRef)(null);
          const positionRef = (0, react_1.useRef)(position);
          const dragRef = (0, react_1.useRef)(null);
          const fileInputRef = (0, react_1.useRef)(null);
          const syncInFlightRef = (0, react_1.useRef)(false);
          const lastSyncAttemptRef = (0, react_1.useRef)(0);
          const hostPollInFlightRef = (0, react_1.useRef)(false);
          const activeTotalLive = live.usage === null ? 0 : usageTotal(live.usage);
          // Every chat stored in the ledger, newest activity first. A live chat with a
          // first turn but no ledger row yet (host poll is asynchronous) is inserted at
          // the top immediately; unstarted drafts with no turns never enter the list.
          const chatOptions = (0, react_1.useMemo)(() => buildChatOptions(ledgerEntries, activeChatId, activeTotalLive), [ledgerEntries, activeChatId, activeTotalLive]);
          const fallbackChatId = chatOptions.length > 0 ? chatOptions[0].sessionId : null;
          // Auto target: the chat the app has open, else the most recently active one
          // in the ledger (New Session, Plugins, Automation tasks, Memory System, ...).
          const autoChatId = activeChatId ?? fallbackChatId;
          // Priority: manual lock → auto target → DOM fallback.
          const sessionKey = lockedChatId ?? autoChatId ?? domSessionId;
          // A lock that points at the auto target is not an override; it is the same
          // live chat, so no "Current chat" snap-back pill is needed.
          const manualOverride = lockedChatId !== null && lockedChatId !== autoChatId;
          const followingChat = sessionKey !== null && sessionKey === activeChatId;
          // Only the followed chat may show the live projection; a historical chat is
          // a pure ledger slice so its numbers never borrow the open chat's tokens.
          const usage = followingChat ? live.usage : null;
          const models = followingChat ? live.models : EMPTY_MODELS;
          const currentModel = followingChat ? (models.selected ?? domModel) : null;
          const selectedRowTitle = useSessions((list) => sessionKey === null
              ? null
              : (list.byId[sessionKey]?.displayTitle ?? null));
          const chatOption = chatOptions.find((option) => option.sessionId === sessionKey);
          const sessionTitle = chatOption?.title ??
              (selectedRowTitle !== null && selectedRowTitle !== sessionKey ? selectedRowTitle : null) ??
              (domSessionTitle.sessionKey === sessionKey ? domSessionTitle.title : null) ??
              (sessionKey === null ? 'No active chat' : `Chat ${sessionKey.slice(0, 8)}`);
          // Durable title of the chat the app has open, used for the anchor and for
          // the ledger rows the projection path writes. It is independent of the
          // Session-tab selection.
          const activeRowTitle = useSessions((list) => activeChatId === null
              ? null
              : (list.byId[activeChatId]?.displayTitle ?? null));
          const activeChatOption = chatOptions.find((option) => option.sessionId === activeChatId);
          const activeChatTitle = activeChatId === null
              ? 'No active chat'
              : activeRowTitle !== null && activeRowTitle !== activeChatId
                  ? activeRowTitle
                  : (activeChatOption?.title ?? `Chat ${activeChatId.slice(0, 8)}`);
          const activeTotal = usage === null ? 0 : usageTotal(usage);
          const naturalPeak = (0, pricing_1.isPeakUtc)(new Date(nowMs));
          const targetRunwayDays = (0, react_1.useMemo)(() => {
              const parsed = Number(runwayDraft);
              if (!Number.isFinite(parsed) || parsed < 1)
                  return DEFAULT_TARGET_RUNWAY_DAYS;
              return Math.min(MAX_TARGET_RUNWAY_DAYS, parsed);
          }, [runwayDraft]);
          const dayStart = (0, pricing_1.startOfLocalDay)(nowMs);
          const dayEnd = (0, pricing_1.startOfNextLocalDay)(nowMs);
          const weekStart = (0, pricing_1.startOfLocalWeek)(nowMs);
          const monthStart = (0, pricing_1.startOfLocalMonth)(nowMs);
          const customStartMs = (0, pricing_1.parseLocalDate)(customStart);
          const customEndMs = (0, pricing_1.parseLocalDate)(customEnd);
          const customEndExclusive = customEndMs === null ? null : (0, pricing_1.startOfNextLocalDay)(customEndMs);
          /**
           * THE single aggregation point for the whole HUD.
           *
           * The Session tab is the only session-scoped view: it filters by
           * `entry.sessionId`. Day / Week / Month / Custom NEVER read `sessionId` — they
           * only test `entry.at`, so they sum every row in
           * `usage-popup.universal-ledger.v2` across all chats. Custom is a pure date
           * range as well; there is no hidden "active chat" narrowing anywhere in this
           * function. Any future predicate added here must be time-based only.
           */
          const selectedEntries = (0, react_1.useMemo)(() => {
              if (timeframe === 'session') {
                  if (sessionKey === null)
                      return [];
                  return ledgerEntries.filter((entry) => entry.sessionId === sessionKey);
              }
              if (timeframe === 'day') {
                  return ledgerEntries.filter((entry) => entry.at >= dayStart && entry.at < dayEnd);
              }
              if (timeframe === 'week') {
                  return ledgerEntries.filter((entry) => entry.at >= weekStart);
              }
              if (timeframe === 'month') {
                  return ledgerEntries.filter((entry) => entry.at >= monthStart);
              }
              // Custom: inclusive local calendar dates, global across every chat.
              if (customStartMs === null || customEndExclusive === null)
                  return [];
              return ledgerEntries.filter((entry) => entry.at >= customStartMs && entry.at < customEndExclusive);
          }, [
              ledgerEntries,
              timeframe,
              sessionKey,
              dayStart,
              dayEnd,
              weekStart,
              monthStart,
              customStartMs,
              customEndExclusive,
          ]);
          /** True when the active tab must not be scoped to the open chat. */
          const isGlobalScope = timeframe !== 'session';
          const selectedLedgerUsage = (0, react_1.useMemo)(() => sumUsage(selectedEntries), [selectedEntries]);
          // The Session view shows the host's cumulative projection so tokens earned
          // before this plugin first anchored the chat are still visible. Other views
          // are pure ledger slices (incremental deltas only).
          const displayedUsage = timeframe === 'session' && usage !== null && usageTotal(usage) > 0
              ? usage
              : selectedLedgerUsage;
          const displayedTotal = usageTotal(displayedUsage);
          const contextBloat = timeframe === 'session' && displayedTotal > pricing_1.CONTEXT_BLOAT_TOKENS;
          const untrackedTokens = timeframe === 'session' ? Math.max(0, activeTotal - usageTotal(selectedLedgerUsage)) : 0;
          const hitRatio = (() => {
              const input = displayedUsage.uncachedInputTokens + displayedUsage.cacheReadTokens;
              return input > 0 ? displayedUsage.cacheReadTokens / input : null;
          })();
          const trueSelectedCost = (0, react_1.useMemo)(() => selectedEntries.reduce((sum, entry) => sum + (0, pricing_1.entryCostRmb)(entry), 0), [selectedEntries]);
          const displaySavings = (0, react_1.useMemo)(() => selectedEntries.reduce((sum, entry) => sum + (0, pricing_1.cacheSavingsRmb)(entry.usage, entry.model, entry.tier === 'peak'), 0), [selectedEntries]);
          const modelTokens = (0, react_1.useMemo)(() => {
              const totals = {
                  flash: 0,
                  pro: 0,
                  search: 0,
                  unattributed: 0,
              };
              for (const entry of selectedEntries)
                  totals[entry.model] += usageTotal(entry.usage);
              return totals;
          }, [selectedEntries]);
          const modelRows = (0, react_1.useMemo)(() => {
              const costs = {
                  flash: 0,
                  pro: 0,
                  search: 0,
                  unattributed: 0,
              };
              for (const entry of selectedEntries)
                  costs[entry.model] += (0, pricing_1.entryCostRmb)(entry);
              const total = costs.flash + costs.pro + costs.search + costs.unattributed > 0
                  ? costs.flash + costs.pro + costs.search + costs.unattributed
                  : trueSelectedCost;
              const ids = ['flash', 'pro', 'search', 'unattributed'];
              return ids.map((id) => ({
                  id,
                  label: pricing_1.MODEL_LABELS[id],
                  color: pricing_1.MODEL_COLORS[id],
                  tokens: modelTokens[id],
                  costRmb: costs[id],
                  share: total > 0 ? costs[id] / total : 0,
              }));
          }, [modelTokens, selectedEntries, trueSelectedCost]);
          // Actual routes that answered this session (DeepSeek + any fetch-boy route).
          // Only available when the patched tier router is loaded; otherwise the
          // DeepSeek ledger breakdown above is the fallback.
          const routedTier = (0, pricing_1.peakTier)(naturalPeak);
          const routedRows = (0, react_1.useMemo)(() => {
              if (routedUsage === null || sessionKey === null)
                  return null;
              const session = routedUsage.sessions[sessionKey];
              if (session === undefined)
                  return null;
              const rows = routedRowsOf(session.byModel, routedTier);
              return rows.length > 0 ? rows : null;
          }, [routedUsage, sessionKey, routedTier]);
          const routedSessionTokens = (0, react_1.useMemo)(() => (routedRows === null ? 0 : routedRows.reduce((sum, row) => sum + row.tokens, 0)), [routedRows]);
          const workerRows = (0, react_1.useMemo)(() => (routedUsage === null ? [] : routedRowsOf(routedUsage.workers, routedTier)), [routedUsage, routedTier]);
          const workerTokens = (0, react_1.useMemo)(() => workerRows.reduce((sum, row) => sum + row.tokens, 0), [workerRows]);
          const flashUsed = modelTokens.flash > 0;
          const proUsed = modelTokens.pro > 0;
          const usedLabel = flashUsed && proUsed ? 'Mixed' : proUsed ? 'Pro' : flashUsed ? 'Flash' : null;
          const liveLabel = usedLabel ?? (currentModel === 'pro' ? 'Pro' : currentModel === 'flash' ? 'Flash' : null);
          const badgeText = `${followingChat ? 'Live' : 'History'} · ${liveLabel ?? '—'}`;
          const badgeTitle = `True tracked cost. Flash ${exactCount(modelTokens.flash)} tok · Pro ${exactCount(modelTokens.pro)} tok. Each delta is priced at the model and UTC peak/off-peak tier active when it arrived.`;
          const liveSessionCost = (0, react_1.useMemo)(() => ledgerEntries.reduce((sum, entry) => (entry.sessionId === sessionKey ? sum + (0, pricing_1.entryCostRmb)(entry) : sum), 0), [ledgerEntries, sessionKey]);
          const todaySpend = (0, react_1.useMemo)(() => ledgerEntries.reduce((sum, entry) => entry.at >= dayStart && entry.at < dayEnd ? sum + (0, pricing_1.entryCostRmb)(entry) : sum, 0), [ledgerEntries, dayStart, dayEnd]);
          const trueBalance = balanceMeta === null ? null : balanceMeta.balanceRmb;
          // Trailing burn is normalised by the real span it covers, so a brand-new
          // ledger does not report a 1/7th-of-reality burn rate.
          const burnTelemetry = (0, react_1.useMemo)(() => {
              const floor = nowMs - 7 * pricing_1.DAY_MS;
              let spend = 0;
              let oldest = nowMs;
              for (const entry of ledgerEntries) {
                  if (entry.at < floor)
                      continue;
                  spend += (0, pricing_1.entryCostRmb)(entry);
                  if (entry.at < oldest)
                      oldest = entry.at;
              }
              const spanDays = Math.min(7, Math.max(1, (nowMs - oldest) / pricing_1.DAY_MS));
              return { spend, spanDays, averageDailySpend: spend / spanDays };
          }, [ledgerEntries, nowMs]);
          const averageDailySpend = burnTelemetry.averageDailySpend;
          const runwayDays = trueBalance === null
              ? null
              : trueBalance <= 0
                  ? 0
                  : averageDailySpend <= 0
                      ? Number.POSITIVE_INFINITY
                      : trueBalance / averageDailySpend;
          const runwayLabel = runwayDays === null
              ? '—'
              : runwayDays === Number.POSITIVE_INFINITY
                  ? 'no burn'
                  : runwayDays <= 0
                      ? 'empty'
                      : runwayDays < 1
                          ? `${Math.max(1, Math.round(runwayDays * 24))}h`
                          : runwayDays >= 100
                              ? '99+ d'
                              : `${runwayDays.toFixed(runwayDays < 10 ? 1 : 0)} d`;
          // A1: when the API key is present the balance movement is the primary cost
          // number. The ledger is still shown explicitly, but never claims to be the
          // primary spend when measured samples exist. Computed before the budget gauge
          // so "today" means the same thing in the Today card and the runway gauge.
          const apiSpendToday = (0, react_1.useMemo)(() => apiSpendInWindow(balanceHistory, trueBalance, dayStart, nowMs), [balanceHistory, trueBalance, dayStart, nowMs]);
          const todayApiSpend = apiSpendToday !== null && apiKey.length > 0 ? apiSpendToday : null;
          const todayBudgetSpend = todayApiSpend ?? todaySpend;
          // Dynamic daily budget: the true API balance spread across the target runway.
          const dailyTargetBudget = trueBalance !== null && targetRunwayDays > 0 ? trueBalance / targetRunwayDays : null;
          const budgetRatio = dailyTargetBudget === null
              ? null
              : dailyTargetBudget > 0
                  ? todayBudgetSpend / dailyTargetBudget
                  : todayBudgetSpend > 0
                      ? Number.POSITIVE_INFINITY
                      : 0;
          const budgetPercentLabel = budgetRatio === null
              ? '—'
              : Number.isFinite(budgetRatio)
                  ? percent(budgetRatio)
                  : '∞';
          const balanceSampledAt = balanceMeta === null ? null : balanceMeta.syncedAt;
          const postSyncSpend = (0, react_1.useMemo)(() => balanceSampledAt === null
              ? 0
              : ledgerEntries.reduce((sum, entry) => (entry.at >= balanceSampledAt ? sum + (0, pricing_1.entryCostRmb)(entry) : sum), 0), [ledgerEntries, balanceSampledAt]);
          const periodWindowStart = (0, react_1.useMemo)(() => {
              if (timeframe === 'day')
                  return dayStart;
              if (timeframe === 'week')
                  return weekStart;
              if (timeframe === 'month')
                  return monthStart;
              if (timeframe === 'custom')
                  return customStartMs;
              if (timeframe === 'session') {
                  let oldest = null;
                  for (const entry of selectedEntries) {
                      if (oldest === null || entry.at < oldest)
                          oldest = entry.at;
                  }
                  return oldest;
              }
              return null;
          }, [timeframe, dayStart, weekStart, monthStart, customStartMs, selectedEntries]);
          // "True period spend" is the API's own balance movement, not local math.
          const periodWindowEnd = timeframe === 'custom' && customEndExclusive !== null
              ? Math.min(nowMs, customEndExclusive)
              : nowMs;
          const apiPeriodSpend = (0, react_1.useMemo)(() => apiSpendInWindow(balanceHistory, trueBalance, periodWindowStart, periodWindowEnd), [balanceHistory, trueBalance, periodWindowStart, periodWindowEnd]);
          const ledgerPeriodSpend = trueSelectedCost;
          const periodSpendIsEstimate = apiPeriodSpend === null;
          const periodSpendLabel = apiPeriodSpend === null
              ? ledgerPeriodSpend > 0
                  ? `≈ ${yuan(ledgerPeriodSpend)}`
                  : '—'
              : yuan(apiPeriodSpend);
          const reconciliationDrift = apiPeriodSpend === null ? null : apiPeriodSpend - ledgerPeriodSpend;
          // A1: when the API key is present the balance movement is the primary cost
          // number. The ledger is still shown explicitly, but never claims to be the
          // primary spend when measured samples exist.
          const primaryUsesApi = apiPeriodSpend !== null && apiKey.length > 0;
          const primaryPeriodCost = primaryUsesApi && apiPeriodSpend !== null ? apiPeriodSpend : trueSelectedCost;
          const primaryPeriodLabel = primaryUsesApi ? 'API balance Δ' : 'ledger estimate';
          const todayDisplaySpend = todayApiSpend ?? todaySpend;
          // Exact recorded-call metrics replace the old ~600-tokens-per-turn guess.
          const recordedCalls = (0, react_1.useMemo)(() => selectedEntries.reduce((sum, entry) => sum + (typeof entry.calls === 'number' ? entry.calls : 1), 0), [selectedEntries]);
          const burnPerCall = selectedEntries.length === 0 || recordedCalls <= 0
              ? null
              : primaryPeriodCost / Math.max(1, recordedCalls);
          // Subagent / background / compaction share of the selected window. These
          // calls are often invisible in the projection, so surface them explicitly.
          const delegatedSummary = (0, react_1.useMemo)(() => {
              let tokens = 0;
              let costRmb = 0;
              let calls = 0;
              let entries = 0;
              for (const entry of selectedEntries) {
                  if (entry.sessionType !== 'subagent' &&
                      entry.sessionType !== 'background' &&
                      entry.sessionType !== 'compaction') {
                      continue;
                  }
                  entries += 1;
                  tokens += usageTotal(entry.usage);
                  costRmb += (0, pricing_1.entryCostRmb)(entry);
                  calls += typeof entry.calls === 'number' && entry.calls > 0 ? entry.calls : 1;
              }
              return { entries, tokens, costRmb, calls };
          }, [selectedEntries]);
          const elapsedDays = (0, react_1.useMemo)(() => {
              if (periodWindowStart === null)
                  return 1;
              return Math.max(1 / 24, (nowMs - periodWindowStart) / pricing_1.DAY_MS);
          }, [periodWindowStart, nowMs]);
          const nextSwitch = (0, react_1.useMemo)(() => (0, pricing_1.nextRateSwitch)(nowMs), [nowMs]);
          const countdown = (0, pricing_1.formatClockCountdown)(nextSwitch.at - nowMs);
          const countdownLabel = `${nextSwitch.tier === 'peak' ? 'Peak' : 'Off-Peak'} in ${countdown}`;
          const timeframeLabel = timeframe === 'session'
              ? 'Session'
              : timeframe === 'day'
                  ? 'Today'
                  : timeframe === 'week'
                      ? 'This week'
                      : timeframe === 'month'
                          ? 'This month'
                          : 'Custom range';
          const syncStatusColor = syncing
              ? 'var(--dsw-alias-state-success-primary, #3fb950)'
              : syncError !== null
                  ? 'var(--dsw-alias-state-danger-primary, #f85149)'
                  : balanceMeta === null
                      ? 'var(--dsw-alias-state-idle-primary, GrayText)'
                      : nowMs - balanceMeta.syncedAt > BALANCE_REFRESH_MS * 2
                          ? 'var(--dsw-alias-state-warning-primary, #d29922)'
                          : 'var(--dsw-alias-state-success-primary, #3fb950)';
          const syncStatusLabel = apiKey.length === 0
              ? 'auto-sync off'
              : syncing
                  ? 'syncing…'
                  : syncError !== null
                      ? 'sync error'
                      : balanceMeta === null
                          ? 'waiting for first sync'
                          : `synced ${formatAgo(nowMs - balanceMeta.syncedAt)}`;
          // --- persistence effects --------------------------------------------------
          (0, react_1.useEffect)(() => {
              writeStored(MINIMIZED_KEY, minimized ? '1' : '0');
          }, [minimized]);
          (0, react_1.useEffect)(() => {
              writeStored(TIMEFRAME_KEY, timeframe);
          }, [timeframe]);
          (0, react_1.useEffect)(() => {
              writeStored(CUSTOM_START_KEY, customStart);
          }, [customStart]);
          (0, react_1.useEffect)(() => {
              writeStored(CUSTOM_END_KEY, customEnd);
          }, [customEnd]);
          (0, react_1.useEffect)(() => {
              writeStored(TARGET_RUNWAY_KEY, String(targetRunwayDays));
          }, [targetRunwayDays]);
          // Poll the tier router's LOCAL per-model counters. The router only records
          // what its adapters reported, so this works for Google/Z.ai routes too with
          // no provider API. Failure is non-fatal: the DeepSeek ledger breakdown stays.
          (0, react_1.useEffect)(() => {
              if (!open || minimized || panel !== 'usage')
                  return;
              let cancelled = false;
              let timer = 0;
              const load = async () => {
                  try {
                      const response = await fetch(ROUTER_USAGE_ENDPOINT, {
                          headers: { accept: 'application/json' },
                      });
                      if (response.ok) {
                          const payload = await response.json();
                          const record = typeof payload === 'object' && payload !== null
                              ? payload
                              : {};
                          const normalized = normalizeRoutedUsage(record.usage);
                          if (!cancelled)
                              setRoutedUsage(normalized);
                      }
                  }
                  catch {
                      // Router absent or still booting; keep the last snapshot.
                  }
                  if (!cancelled)
                      timer = window.setTimeout(() => void load(), ROUTER_USAGE_REFRESH_MS);
              };
              void load();
              return () => {
                  cancelled = true;
                  window.clearTimeout(timer);
              };
          }, [open, minimized, panel]);
          // Fold any legacy per-session ledgers into the global database once on mount.
          (0, react_1.useEffect)(() => {
              const database = mergeLedger(ledgerRef.current, migrateLegacyLedgers());
              ledgerRef.current = database;
              setLedgerEntries(database);
              notifyLedgerChanged();
          }, []);
          // Poll the host collector once at mount and then every 10s. Its records are
          // authoritative (subagents, background turns and server tools included).
          // Probe state machine: `pending` until the first poll settles; a valid 200
          // means `active` (stays active, no TTL); a 404 or format mismatch means
          // `inactive` (projection fallback); network errors/timeouts keep the previous
          // state. The effect is mount-only so no dependency can cause re-probing.
          (0, react_1.useEffect)(() => {
              let cancelled = false;
              let timer = 0;
              const settle = (next) => {
                  if (!cancelled)
                      setHostProbe(next);
              };
              const poll = async () => {
                  if (hostPollInFlightRef.current)
                      return;
                  hostPollInFlightRef.current = true;
                  const abortController = new AbortController();
                  const timeout = window.setTimeout(() => abortController.abort(), HOST_FETCH_TIMEOUT_MS);
                  try {
                      for (let page = 0; page < 10 && !cancelled; page += 1) {
                          const storedCursor = readStoredNumber(HOST_CURSOR_KEY, 0);
                          const response = await fetch(`${HOST_USAGE_ENDPOINT}?since=${storedCursor}`, {
                              method: 'GET',
                              headers: { accept: 'application/json' },
                              cache: 'no-store',
                              signal: abortController.signal,
                          });
                          if (response.status === 404) {
                              // The host half is not installed on this surface: project locally.
                              settle('inactive');
                              return;
                          }
                          // Any other non-2xx is transient; keep the previous probe state and retry.
                          if (!response.ok)
                              return;
                          const payload = await response.json();
                          if (!(0, shared_1.isRecord)(payload) ||
                              payload.format !== 'usage-popup.host-usage' ||
                              payload.version !== 1 ||
                              !Array.isArray(payload.records) ||
                              typeof payload.cursor !== 'number') {
                              settle('inactive');
                              return;
                          }
                          const entries = entriesForHostRecords(payload.records, readSessionIndex(controller.ctx));
                          const reset = hostCursorWasReset(payload.cursor, storedCursor, payload.reset);
                          if (entries.length > 0 || reset) {
                              const merged = mergeLedger(mergeLedger(ledgerRef.current, readLedgerDatabase()), entries);
                              writeUniversalLedger(merged);
                              ledgerRef.current = merged;
                              if (!cancelled)
                                  setLedgerEntries(merged);
                              notifyLedgerChanged();
                          }
                          writeStored(HOST_CURSOR_KEY, String(payload.cursor));
                          settle('active');
                          if (payload.hasMore !== true || payload.records.length === 0)
                              break;
                      }
                  }
                  catch {
                      // Network error or timeout: keep the previous state (never flip to
                      // inactive, which would re-enable projection and double count).
                  }
                  finally {
                      window.clearTimeout(timeout);
                      hostPollInFlightRef.current = false;
                  }
              };
              void poll();
              timer = window.setInterval(() => void poll(), HOST_REFRESH_MS);
              return () => {
                  cancelled = true;
                  window.clearInterval(timer);
              };
          }, []);
          // Seed the balance history from the last persisted sync. Without this the
          // first new 5-minute sample would replace the only point we have, making the
          // API-measured period spend unavailable until two more syncs have passed.
          (0, react_1.useEffect)(() => {
              const meta = readBalanceMeta();
              if (meta === null)
                  return;
              if (readBalanceHistory().length > 0)
                  return;
              writeBalanceHistory([{ at: meta.syncedAt, balanceRmb: meta.balanceRmb }]);
          }, []);
          // Keep every HUD instance and tab on the same database, balance and key.
          (0, react_1.useEffect)(() => {
              const refreshLedger = () => {
                  try {
                      // Distinguish "storage unavailable" from "legitimately empty": a
                      // throwing read must not blank the in-memory ledger.
                      window.localStorage.getItem(UNIVERSAL_LEDGER_KEY);
                  }
                  catch {
                      return;
                  }
                  const next = readLedgerDatabase();
                  ledgerRef.current = next;
                  setLedgerEntries(next);
              };
              const refreshBalance = () => {
                  setBalanceMeta(readBalanceMeta());
                  setBalanceHistory(readBalanceHistory());
                  setApiKey(readApiKey());
              };
              const onStorage = (event) => {
                  if (event.key === null || /ledger/i.test(event.key))
                      refreshLedger();
                  else if (event.key === BALANCE_KEY ||
                      event.key === BALANCE_HISTORY_KEY ||
                      event.key === API_KEY_KEY) {
                      refreshBalance();
                  }
              };
              const onLocalLedger = () => refreshLedger();
              window.addEventListener('storage', onStorage);
              window.addEventListener(LEDGER_EVENT, onLocalLedger);
              const channel = ledgerChannel();
              channel?.addEventListener('message', onLocalLedger);
              return () => {
                  window.removeEventListener('storage', onStorage);
                  window.removeEventListener(LEDGER_EVENT, onLocalLedger);
                  channel?.removeEventListener('message', onLocalLedger);
              };
          }, []);
          // --- true delta attribution ----------------------------------------------
          // Runs on every cumulative usage change of the ACTIVE chat; a zero or
          // negative delta only resyncs the anchor (and never invents a refund).
          // Anchors are re-read from storage before every write so sibling HUD
          // instances cannot clobber them. Selecting a historical chat in the Session
          // tab never changes what is tracked here: the live chat keeps recording while
          // the user reads the past.
          (0, react_1.useEffect)(() => {
              if (activeChatId === null || live.usage === null)
                  return;
              const anchors = readAnchors();
              const anchor = anchors[activeChatId];
              const attributed = live.models.used ?? live.models.selected ?? anchor?.lastModel ?? 'flash';
              const saveAnchor = (next) => {
                  anchors[next.sessionId] = next;
                  writeAnchors(anchors);
              };
              // While the host collector is live (or its first probe is still pending) it
              // records every call for this session (including subagent traffic the
              // projection never surfaces). Keep the anchor in sync silently — writing a
              // ledger row here would double-count — so a later host outage resumes
              // cleanly from the current totals.
              if (resolveProjectionMode(hostProbe) === 'skip') {
                  if (anchor === undefined ||
                      !sameUsage(live.usage, anchor.lastUsage) ||
                      anchor.lastModel !== attributed ||
                      anchor.sessionTitle !== activeChatTitle) {
                      saveAnchor({
                          sessionId: activeChatId,
                          sessionTitle: activeChatTitle,
                          lastUsage: live.usage,
                          lastModel: attributed,
                          updatedAt: Date.now(),
                      });
                  }
                  return;
              }
              if (anchor === undefined) {
                  // First sight of this Session: anchor at the current totals, record no
                  // cost. Everything after this point is a true incremental delta.
                  saveAnchor({
                      sessionId: activeChatId,
                      sessionTitle: activeChatTitle,
                      lastUsage: live.usage,
                      lastModel: attributed,
                      updatedAt: Date.now(),
                  });
                  return;
              }
              const delta = usageDelta(live.usage, anchor.lastUsage);
              const titleChanged = anchor.sessionTitle !== activeChatTitle;
              // A reload/reset can make the cumulative projection briefly report less
              // than the anchor. Lowering the anchor here would re-bill every token when
              // the real total comes back, so keep the high-water mark instead.
              if (usageTotal(live.usage) < usageTotal(anchor.lastUsage)) {
                  if (anchor.sessionTitle !== activeChatTitle || anchor.lastModel !== attributed) {
                      saveAnchor({
                          ...anchor,
                          sessionTitle: activeChatTitle,
                          lastModel: attributed,
                          updatedAt: Date.now(),
                      });
                  }
                  return;
              }
              if (isZeroUsage(delta)) {
                  if (!sameUsage(live.usage, anchor.lastUsage) ||
                      anchor.lastModel !== attributed ||
                      titleChanged) {
                      saveAnchor({
                          ...anchor,
                          sessionTitle: activeChatTitle,
                          lastUsage: live.usage,
                          lastModel: attributed,
                          updatedAt: Date.now(),
                      });
                      if (titleChanged) {
                          const updated = mergeLedger(ledgerRef.current, readLedgerDatabase()).map((entry) => entry.sessionId === activeChatId
                              ? { ...entry, sessionTitle: activeChatTitle }
                              : entry);
                          writeUniversalLedger(updated);
                          ledgerRef.current = updated;
                          setLedgerEntries(updated);
                          notifyLedgerChanged();
                      }
                  }
                  return;
              }
              const at = Date.now();
              const tier = (0, pricing_1.peakTier)((0, pricing_1.isPeakUtc)(new Date(at)));
              const entry = {
                  id: (0, shared_1.makeEntryId)(),
                  sessionId: activeChatId,
                  sessionTitle: activeChatTitle,
                  date: (0, pricing_1.localDateKey)(at),
                  model: attributed,
                  tier,
                  usage: delta,
                  costRmb: (0, pricing_1.usageCostRmb)(delta, attributed, tier === 'peak'),
                  at,
                  reasoningTokens: delta.reasoningTokens,
                  sessionType: 'main',
                  source: 'projection',
              };
              // Merge with a fresh read (and the in-memory copy, in case storage is
              // briefly unavailable) so entries written by another HUD instance or tab
              // between renders are never overwritten.
              const nextEntries = mergeLedger(mergeLedger(ledgerRef.current, readLedgerDatabase()), [entry]);
              writeUniversalLedger(nextEntries);
              ledgerRef.current = nextEntries;
              setLedgerEntries(nextEntries);
              notifyLedgerChanged();
              saveAnchor({
                  sessionId: activeChatId,
                  sessionTitle: activeChatTitle,
                  lastUsage: live.usage,
                  lastModel: attributed,
                  updatedAt: at,
              });
          }, [activeChatId, live.usage, live.models, activeChatTitle, hostProbe]);
          // Keep the DOM fallbacks current when the panel is open and projection metadata is missing.
          const needsDomFallback = open && (activeChatId === null || live.models.selected === null);
          (0, react_1.useEffect)(() => {
              if (!needsDomFallback || typeof document === 'undefined' || typeof window === 'undefined')
                  return;
              let frame = 0;
              const refresh = () => {
                  frame = 0;
                  const nextModel = modelFromDom();
                  setDomModel((previous) => (previous === nextModel ? previous : nextModel));
                  const nextSessionId = activeSessionIdFromDom();
                  setDomSessionId((previous) => (previous === nextSessionId ? previous : nextSessionId));
                  const nextTitle = sessionTitleFromDom(sessionKey);
                  setDomSessionTitle((previous) => previous.sessionKey === sessionKey && previous.title === nextTitle
                      ? previous
                      : { sessionKey, title: nextTitle });
              };
              const schedule = () => {
                  if (frame !== 0)
                      return;
                  frame = window.requestAnimationFrame(refresh);
              };
              schedule();
              const observer = new MutationObserver(schedule);
              observer.observe(document.body, {
                  subtree: true,
                  attributes: true,
                  attributeFilter: [
                      'data-model-id',
                      'data-provider-id',
                      'aria-label',
                      'title',
                      'data-session-title',
                      'data-session-id',
                      'data-row-key',
                      'data-active-session-id',
                      'aria-current',
                      'aria-selected',
                      'data-active',
                      'data-state',
                  ],
              });
              const timer = window.setInterval(schedule, 1_500);
              return () => {
                  observer.disconnect();
                  window.clearInterval(timer);
                  if (frame !== 0)
                      window.cancelAnimationFrame(frame);
              };
          }, [needsDomFallback, sessionKey]);
          // One-second tick keeps the countdown, budget caption and sync age live while visible.
          (0, react_1.useEffect)(() => {
              if (!open || minimized)
                  return;
              setNowMs(Date.now());
              const timer = window.setInterval(() => setNowMs(Date.now()), 1_000);
              return () => window.clearInterval(timer);
          }, [open, minimized]);
          // --- automatic true-balance sync -----------------------------------------
          async function syncBalance(keyRaw) {
              const key = keyRaw.trim();
              if (key.length === 0)
                  return;
              const attemptedAt = Date.now();
              if (attemptedAt - lastSyncAttemptRef.current < 2_000)
                  return;
              lastSyncAttemptRef.current = attemptedAt;
              if (syncInFlightRef.current)
                  return;
              syncInFlightRef.current = true;
              setSyncing(true);
              setSyncError(null);
              const controller = new AbortController();
              const timeout = window.setTimeout(() => controller.abort(), 15_000);
              try {
                  const response = await fetch(BALANCE_ENDPOINT, {
                      method: 'GET',
                      headers: {
                          Accept: 'application/json',
                          Authorization: `Bearer ${key}`,
                      },
                      credentials: 'omit',
                      cache: 'no-store',
                      signal: controller.signal,
                  });
                  if (!response.ok)
                      throw new Error(`HTTP ${response.status}`);
                  const payload = await response.json();
                  const infos = (0, shared_1.isRecord)(payload) && Array.isArray(payload.balance_infos) ? payload.balance_infos : [];
                  let cny = null;
                  for (const candidate of infos) {
                      if (!(0, shared_1.isRecord)(candidate))
                          continue;
                      if (String(candidate.currency ?? '').toUpperCase() === 'CNY') {
                          cny = candidate;
                          break;
                      }
                  }
                  if (cny === null)
                      throw new Error('no CNY balance entry in the response');
                  const rawBalance = cny.total_balance;
                  const balanceRmb = typeof rawBalance === 'number' ? rawBalance : Number.parseFloat(String(rawBalance));
                  if (!Number.isFinite(balanceRmb))
                      throw new Error('CNY total_balance was not a number');
                  const at = Date.now();
                  // Capture the previous sample *before* the new point is appended: it is
                  // the baseline for the automatic reconciliation below.
                  const previousPoints = readBalanceHistory();
                  const prior = previousPoints.filter((point) => point.at < at).slice(-1)[0];
                  const points = appendBalancePoint(balanceRmb, at);
                  // A2: reconcile the measured balance drop against the ledger for exactly
                  // this interval. A gap means subagent / server-tool / background spend
                  // that never reached the projection path; record it explicitly. This is
                  // best-effort and must never fail the balance sync itself.
                  try {
                      if (prior !== undefined) {
                          const reconciliation = planReconciliation({
                              prevBalance: prior.balanceRmb,
                              prevAt: prior.at,
                              newBalance: balanceRmb,
                              nowMs: at,
                              entries: readLedgerDatabase(),
                          });
                          if (reconciliation !== null) {
                              const merged = mergeLedger(mergeLedger(ledgerRef.current, readLedgerDatabase()), [reconciliation]);
                              writeUniversalLedger(merged);
                              ledgerRef.current = merged;
                              setLedgerEntries(merged);
                              notifyLedgerChanged();
                          }
                      }
                  }
                  catch {
                      // Reconciliation is an enhancement; a failure must not surface as a
                      // sync error.
                  }
                  const meta = { balanceRmb, syncedAt: at, currency: 'CNY' };
                  writeStored(BALANCE_KEY, JSON.stringify(meta));
                  setBalanceMeta(meta);
                  setBalanceHistory(points);
                  setSyncError(null);
                  setSyncNotice(null);
              }
              catch (error) {
                  const detail = error instanceof DOMException && error.name === 'AbortError'
                      ? 'request timed out'
                      : error instanceof Error
                          ? error.message
                          : 'network error';
                  setSyncError(`Auto-sync failed: ${detail}`);
              }
              finally {
                  window.clearTimeout(timeout);
                  syncInFlightRef.current = false;
                  setSyncing(false);
              }
          }
          // Fetch on load / key change, then every 5 minutes. Re-checking when the tab
          // becomes visible catches up after the browser throttled background timers.
          // A failed sync is retried on the next 5-minute tick instead of disabling the
          // scheduler, so a transient 401/offline window cannot silently stop sync.
          (0, react_1.useEffect)(() => {
              if (apiKey.length === 0)
                  return;
              let disposed = false;
              const tick = () => {
                  if (disposed)
                      return;
                  void syncBalance(apiKey);
              };
              tick();
              const timer = window.setInterval(tick, BALANCE_REFRESH_MS);
              const onVisibility = () => {
                  if (document.visibilityState === 'visible')
                      tick();
              };
              document.addEventListener('visibilitychange', onVisibility);
              window.addEventListener('online', tick);
              return () => {
                  disposed = true;
                  window.clearInterval(timer);
                  document.removeEventListener('visibilitychange', onVisibility);
                  window.removeEventListener('online', tick);
              };
              // `syncBalance` only touches refs and state setters, so the key is the only
              // meaningful dependency here.
              // eslint-disable-next-line react-hooks/exhaustive-deps
          }, [apiKey]);
          // --- drag handling -------------------------------------------------------
          const rememberPosition = (next) => {
              positionRef.current = next;
              setPosition(next);
          };
          // Re-clamp after the card mounts, expands, or is shown again. The card's
          // measured size decides the lower bound, so the first render from storage is
          // corrected before paint.
          (0, react_1.useLayoutEffect)(() => {
              if (!open)
                  return;
              const card = hudRef.current;
              if (card === null)
                  return;
              const rect = card.getBoundingClientRect();
              const next = clampPosition(positionRef.current.x, positionRef.current.y, rect.width, rect.height, topInset);
              if (next.x !== positionRef.current.x || next.y !== positionRef.current.y) {
                  rememberPosition(next);
                  persistPosition(next);
              }
          }, [open, minimized, usage === null, timeframe, keyEditorOpen, apiKey.length, topInset]);
          // A viewport resize must not strand the HUD off-screen.
          (0, react_1.useEffect)(() => {
              const onResize = () => {
                  const card = hudRef.current;
                  if (card === null)
                      return;
                  const rect = card.getBoundingClientRect();
                  const next = clampPosition(positionRef.current.x, positionRef.current.y, rect.width, rect.height, topInset);
                  if (next.x !== positionRef.current.x || next.y !== positionRef.current.y) {
                      rememberPosition(next);
                      persistPosition(next);
                  }
              };
              window.addEventListener('resize', onResize);
              return () => window.removeEventListener('resize', onResize);
          }, [topInset]);
          const closePanel = () => controller.setOpen(false);
          const toggleMinimized = () => setMinimized((current) => !current);
          const handleDragStart = (event) => {
              if (event.button !== 0)
                  return;
              const target = event.target;
              if (target instanceof Element && target.closest('[data-usage-hud-no-drag]') !== null)
                  return;
              const card = hudRef.current;
              if (card === null)
                  return;
              const rect = card.getBoundingClientRect();
              dragRef.current = {
                  pointerId: event.pointerId,
                  startClientX: event.clientX,
                  startClientY: event.clientY,
                  startX: positionRef.current.x,
                  startY: positionRef.current.y,
                  width: rect.width,
                  height: rect.height,
              };
              setDragging(true);
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
          };
          const handleDragMove = (event) => {
              const drag = dragRef.current;
              if (drag === null || drag.pointerId !== event.pointerId)
                  return;
              const next = clampPosition(drag.startX + (event.clientX - drag.startClientX), drag.startY + (event.clientY - drag.startClientY), drag.width, drag.height, topInset);
              rememberPosition(next);
          };
          const finishDrag = (event) => {
              const drag = dragRef.current;
              if (drag === null || drag.pointerId !== event.pointerId)
                  return;
              dragRef.current = null;
              setDragging(false);
              if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                  event.currentTarget.releasePointerCapture(event.pointerId);
              }
              persistPosition(positionRef.current);
          };
          const handleLostPointerCapture = () => {
              if (dragRef.current === null)
                  return;
              dragRef.current = null;
              setDragging(false);
              persistPosition(positionRef.current);
          };
          // --- ledger portability --------------------------------------------------
          const saveApiKey = () => {
              const key = apiKeyDraft.trim();
              if (key.length === 0)
                  return;
              writeStored(API_KEY_KEY, encodeApiKey(key));
              lastSyncAttemptRef.current = 0;
              setApiKey(key);
              setApiKeyDraft('');
              setKeyEditorOpen(false);
              setSyncError(null);
              setSyncNotice('API key saved — the true balance now auto-syncs every 5 minutes.');
              // The key-change effect performs the immediate fetch; this direct call also
              // covers re-saving the same key after a transient failure.
              void syncBalance(key);
          };
          const forgetApiKey = () => {
              removeStored(API_KEY_KEY);
              removeStored(BALANCE_KEY);
              removeStored(BALANCE_HISTORY_KEY);
              setApiKey('');
              setApiKeyDraft('');
              setKeyEditorOpen(true);
              setBalanceMeta(null);
              setBalanceHistory([]);
              setSyncNotice(null);
              setSyncError(null);
          };
          const exportLedger = () => {
              const payload = {
                  format: 'usage-popup.universal-ledger',
                  version: 3,
                  exportedAt: new Date().toISOString(),
                  entries: ledgerRef.current,
              };
              const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
              const url = URL.createObjectURL(blob);
              const anchor = document.createElement('a');
              anchor.href = url;
              anchor.download = `usage-popup-ledger-${(0, pricing_1.localDateKey)(Date.now())}.json`;
              anchor.style.display = 'none';
              document.body.appendChild(anchor);
              anchor.click();
              anchor.remove();
              window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
              setDataMessage(`Exported ${ledgerRef.current.length.toLocaleString()} ledger entries.`);
          };
          const importLedger = async (event) => {
              const input = event.currentTarget;
              const file = input.files?.[0];
              input.value = '';
              if (file === undefined)
                  return;
              try {
                  const text = await file.text();
                  const parsed = parseDashboardExport(text, file.name);
                  const warnings = parsed.warnings.length > 0 ? ` ${parsed.warnings.slice(0, 2).join(' ')}` : '';
                  if (parsed.entries.length === 0) {
                      setDataMessage(`Imported 0 rows (skipped ${parsed.skipped}).${warnings}`.trim());
                      return;
                  }
                  const current = mergeLedger(ledgerRef.current, readLedgerDatabase());
                  const merged = replaceImportedEntries(current, parsed.entries);
                  writeUniversalLedger(merged);
                  ledgerRef.current = merged;
                  setLedgerEntries(merged);
                  notifyLedgerChanged();
                  const added = merged.length - current.length;
                  setDataMessage(`Imported ${added.toLocaleString()} rows (skipped ${parsed.skipped.toLocaleString()}).${warnings}`.trim());
              }
              catch (error) {
                  const detail = error instanceof Error ? error.message : 'Unknown import error.';
                  setDataMessage(`Import failed: ${detail}`);
              }
          };
          const resetLogs = () => {
              if (!window.confirm('Clear every locally recorded usage log? The API balance sync, balance history and HUD settings are kept.')) {
                  return;
              }
              writeUniversalLedger([]);
              ledgerRef.current = [];
              setLedgerEntries([]);
              notifyLedgerChanged();
              const freshAnchors = {};
              if (activeChatId !== null && live.usage !== null) {
                  freshAnchors[activeChatId] = {
                      sessionId: activeChatId,
                      sessionTitle: activeChatTitle,
                      lastUsage: live.usage,
                      lastModel: live.models.used ?? live.models.selected ?? 'flash',
                      updatedAt: Date.now(),
                  };
              }
              writeAnchors(freshAnchors);
              try {
                  const storage = window.localStorage;
                  const doomed = [];
                  for (let index = 0; index < storage.length; index += 1) {
                      const key = storage.key(index);
                      if (key === null || key === UNIVERSAL_LEDGER_KEY)
                          continue;
                      if (!key.startsWith('usage-popup.'))
                          continue;
                      if (/ledger/i.test(key))
                          doomed.push(key);
                  }
                  for (const key of doomed)
                      storage.removeItem(key);
              }
              catch {
                  // Best-effort cleanup of the old per-session keys.
              }
              setDataMessage('Local usage logs cleared. The current session is re-anchored.');
          };
          const breakdown = [
              ['Uncached input', displayedUsage.uncachedInputTokens],
              ['Cache read', displayedUsage.cacheReadTokens],
              ['Cache write', displayedUsage.cacheWriteTokens],
              ['Output', displayedUsage.outputTokens],
          ];
          const customDays = customStart.length > 0 && customEnd.length > 0 ? (0, pricing_1.inclusiveDays)(customStart, customEnd) : 1;
          return ((0, jsx_runtime_1.jsx)(jsx_runtime_1.Fragment, { children: open && ((0, jsx_runtime_1.jsxs)("div", { ref: hudRef, className: "usage-popup__hud", "data-usage-popup-hud": "", role: "region", "aria-label": "True-sync universal multi-chat token usage and RMB cost ledger", style: (0, styles_1.hudStyle)(position, minimized, dragging, topInset), children: [(0, jsx_runtime_1.jsxs)("div", { className: "usage-popup__hud-handle", style: (0, styles_1.handleStyle)(minimized, dragging), title: "Drag to move", onPointerDown: handleDragStart, onPointerMove: handleDragMove, onPointerUp: finishDrag, onPointerCancel: finishDrag, onLostPointerCapture: handleLostPointerCapture, children: [(0, jsx_runtime_1.jsx)("span", { style: styles_1.gripStyle, "aria-hidden": "true", children: (0, jsx_runtime_1.jsx)(GripGlyph, {}) }), minimized ? ((0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsx)("span", { style: contextBloat ? { ...styles_1.pillTextStyle, ...styles_1.bloatTextStyle } : styles_1.pillTextStyle, title: contextBloat
                                              ? `Runaway context: ${exactCount(displayedTotal)} tokens in this chat (over 1.5M).`
                                              : 'Selected chat tokens', children: displayedTotal === 0 ? 'Usage —' : `Usage ${compactCount(displayedTotal)} tok` }), (0, jsx_runtime_1.jsxs)("span", { style: styles_1.pillStatsStyle, title: "Ledger cost of the selected chat \u00B7 true CNY balance remaining (api.deepseek.com)", children: [yuan(liveSessionCost), " \u00B7 ", trueBalance === null ? '— left' : `${yuan(trueBalance)} left`] })] })) : ((0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsx)("span", { style: styles_1.titleStyle, children: "True-sync ledger" }), (0, jsx_runtime_1.jsx)("span", { style: contextBloat ? { ...styles_1.headerTotalStyle, ...styles_1.bloatTextStyle } : styles_1.headerTotalStyle, title: contextBloat
                                              ? `Runaway context: ${exactCount(displayedTotal)} tokens in this chat (over 1.5M).`
                                              : `${exactCount(displayedTotal)} tokens in the selected chat`, children: displayedTotal === 0 ? '—' : `${compactCount(displayedTotal)} tok` })] })), (0, jsx_runtime_1.jsx)("button", { type: "button", "data-usage-hud-no-drag": "", "aria-label": minimized ? 'Expand the token usage HUD' : 'Minimize the token usage HUD', "aria-pressed": minimized, title: minimized ? 'Expand' : 'Minimize', onClick: toggleMinimized, style: styles_1.iconButtonStyle, children: (0, jsx_runtime_1.jsx)(CollapseGlyph, { collapsed: minimized }) }), (0, jsx_runtime_1.jsx)("button", { type: "button", "data-usage-hud-no-drag": "", "aria-label": "Close the True-sync ledger", title: "Close the ledger (reopen it from Plugin Tools)", onClick: closePanel, style: styles_1.iconButtonStyle, children: (0, jsx_runtime_1.jsx)("span", { "aria-hidden": "true", style: { fontSize: 14, lineHeight: '14px' }, children: "\u00D7" }) })] }), !minimized && ((0, jsx_runtime_1.jsxs)("div", { style: styles_1.bodyStyle, children: [(0, jsx_runtime_1.jsxs)("div", { style: { ...styles_1.segmentGroupStyle, marginBottom: 8 }, role: "group", "aria-label": "Usage panel", children: [(0, jsx_runtime_1.jsx)("button", { type: "button", "aria-pressed": panel === 'usage', onClick: () => setPanel('usage'), style: (0, styles_1.segmentButtonStyle)(panel === 'usage'), children: "Usage" }), (0, jsx_runtime_1.jsx)("button", { type: "button", "aria-pressed": panel === 'saver', onClick: () => setPanel('saver'), style: (0, styles_1.segmentButtonStyle)(panel === 'saver'), title: "dsh-plugin-save-token dashboard, merged into this HUD", children: "Token saver" })] }), panel === 'saver' ? ((0, jsx_runtime_1.jsx)(SaverPanel, {})) : ((0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsx)("div", { style: styles_1.timeframeGroupStyle, role: "group", "aria-label": "Usage timeframe", title: "Day, Week and Month always sum every saved chat in the global ledger.", children: [
                                              ['session', 'Session'],
                                              ['day', 'Day'],
                                              ['week', 'Week'],
                                              ['month', 'Month'],
                                              ['custom', 'Custom'],
                                          ].map(([value, label]) => ((0, jsx_runtime_1.jsx)("button", { type: "button", "aria-pressed": timeframe === value, onClick: () => setTimeframe(value), style: (0, styles_1.timeframeButtonStyle)(timeframe === value), children: label }, value))) }), (0, jsx_runtime_1.jsx)("div", { style: styles_1.scopeRowStyle, children: isGlobalScope ? ((0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsx)("span", { style: (0, styles_1.scopeBadgeStyle)(true), title: "This view sums every chat in the universal ledger for the selected time range. It is not scoped to the open conversation.", children: "All chats \u00B7 global" }), (0, jsx_runtime_1.jsxs)("span", { style: styles_1.countdownStyle, children: [ledgerEntries.length.toLocaleString(), " entries \u00B7 ", chatOptions.length, " chats"] })] })) : ((0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsx)(ChatSelect, { options: chatOptions, value: sessionKey, onChange: (id) => setLockedChatId(id === autoChatId ? null : id) }), manualOverride && ((0, jsx_runtime_1.jsxs)("button", { type: "button", style: currentChatPillStyle, title: "Manual history selection \u2014 click to auto-follow the current chat again.", "aria-label": "Follow the current chat again", onClick: () => setLockedChatId(null), "data-usage-hud-no-drag": "", children: [(0, jsx_runtime_1.jsx)("span", { "aria-hidden": "true", style: chatSelectDotStyle }), "Current chat"] })), (0, jsx_runtime_1.jsxs)("span", { style: styles_1.countdownStyle, children: [sessionKey === null
                                                              ? 'no chat selected'
                                                              : `${selectedEntries.length.toLocaleString()} entries`, sessionKey === null ? '' : followingChat ? ' · live' : ' · history'] })] })) }), timeframe === 'custom' && ((0, jsx_runtime_1.jsxs)("div", { style: styles_1.customPanelStyle, children: [(0, jsx_runtime_1.jsxs)("div", { style: styles_1.customDateRowStyle, children: [(0, jsx_runtime_1.jsx)("span", { style: styles_1.metricLabelStyle, children: "From" }), (0, jsx_runtime_1.jsx)("input", { type: "date", "aria-label": "Custom range start", value: customStart, max: customEnd.length > 0 ? customEnd : undefined, onChange: (event) => setCustomStart(event.target.value), style: styles_1.dateInputStyle }), (0, jsx_runtime_1.jsx)("span", { style: styles_1.metricLabelStyle, children: "To" }), (0, jsx_runtime_1.jsx)("input", { type: "date", "aria-label": "Custom range end", value: customEnd, min: customStart.length > 0 ? customStart : undefined, onChange: (event) => setCustomEnd(event.target.value), style: styles_1.dateInputStyle })] }), (0, jsx_runtime_1.jsx)("div", { style: { ...styles_1.tinyHintStyle, marginTop: 6 }, children: "Global range: every chat in the ledger is included." })] })), (0, jsx_runtime_1.jsxs)("div", { style: styles_1.hudColumnsStyle, children: [(0, jsx_runtime_1.jsxs)("div", { style: styles_1.leftColumnStyle, children: [(0, jsx_runtime_1.jsxs)("div", { style: styles_1.totalRowStyle, children: [(0, jsx_runtime_1.jsx)("span", { style: timeframe === 'session' && contextBloat
                                                                      ? { ...styles_1.totalNumberStyle, ...styles_1.bloatTextStyle }
                                                                      : styles_1.totalNumberStyle, title: timeframe === 'session' && contextBloat
                                                                      ? `Runaway context: ${exactCount(displayedTotal)} tokens in this chat (over 1.5M).`
                                                                      : undefined, children: exactCount(displayedTotal) }), (0, jsx_runtime_1.jsx)("span", { style: styles_1.totalUnitStyle, children: timeframe === 'session'
                                                                      ? 'session tokens'
                                                                      : `${timeframeLabel.toLowerCase()} tokens` })] }), (0, jsx_runtime_1.jsxs)("div", { style: styles_1.cacheHitStyle, children: [(0, jsx_runtime_1.jsx)("span", { children: "Cache hit" }), (0, jsx_runtime_1.jsx)("span", { style: styles_1.cacheHitValueStyle, children: hitRatio === null ? '—' : percent(hitRatio) })] }), (0, jsx_runtime_1.jsx)("dl", { style: styles_1.detailsStyle, children: breakdown.map(([label, value]) => ((0, jsx_runtime_1.jsxs)(react_1.Fragment, { children: [(0, jsx_runtime_1.jsx)("dt", { style: styles_1.labelStyle, children: label }), (0, jsx_runtime_1.jsx)("dd", { style: styles_1.valueStyle, children: exactCount(value) })] }, label))) }), (0, jsx_runtime_1.jsxs)("div", { style: styles_1.metricRowStyle, title: "RMB avoided by reading cached input instead of paying the uncached input rate.", children: [(0, jsx_runtime_1.jsx)("span", { style: styles_1.metricLabelStyle, children: "Cache savings" }), (0, jsx_runtime_1.jsx)("span", { style: styles_1.savingsValueStyle, children: yuan(displaySavings) })] })] }), (0, jsx_runtime_1.jsxs)("div", { style: styles_1.rightColumnStyle, children: [(0, jsx_runtime_1.jsxs)("div", { style: styles_1.totalRowStyle, title: primaryUsesApi
                                                              ? 'Primary spend: the measured API balance decrease in this window (top-ups ignored).'
                                                              : 'Ledger estimate: priced token deltas at the model and UTC peak/off-peak tier active when they arrived.', children: [(0, jsx_runtime_1.jsx)("span", { style: styles_1.totalNumberStyle, children: primaryUsesApi ? yuan(primaryPeriodCost) : `≈ ${yuan(primaryPeriodCost)}` }), (0, jsx_runtime_1.jsxs)("span", { style: styles_1.totalUnitStyle, children: [timeframe === 'session'
                                                                          ? 'session cost'
                                                                          : `${timeframeLabel.toLowerCase()} cost`, primaryUsesApi ? ` · ${primaryPeriodLabel}` : ' · ledger estimate'] })] }), (0, jsx_runtime_1.jsx)("div", { style: styles_1.liveBadgeRowStyle, children: (0, jsx_runtime_1.jsxs)("span", { style: (0, styles_1.liveBadgeStyle)(usedLabel === 'Mixed'), title: badgeTitle, children: [(0, jsx_runtime_1.jsx)("span", { "aria-hidden": "true", style: styles_1.tierDotStyle }), badgeText] }) }), (0, jsx_runtime_1.jsxs)("div", { style: styles_1.tierRowStyle, children: [(0, jsx_runtime_1.jsxs)("span", { style: (0, styles_1.tierBadgeStyle)(naturalPeak), title: naturalPeak
                                                                      ? 'Peak window: Mon–Fri 01:00–04:00 or 06:00–10:00 UTC — peak rate card'
                                                                      : 'Off-peak: off-peak rate card (all weekend traffic is off-peak)', children: [(0, jsx_runtime_1.jsx)("span", { "aria-hidden": "true", style: styles_1.tierDotStyle }), naturalPeak ? 'Peak' : 'Off-Peak'] }), (0, jsx_runtime_1.jsx)("span", { style: styles_1.countdownStyle, title: "Live countdown to the next natural UTC peak/off-peak rate switch", children: countdownLabel })] }), burnPerCall !== null && ((0, jsx_runtime_1.jsxs)("div", { style: styles_1.metricRowStyle, title: `Derived from recorded API calls in this window (${recordedCalls.toLocaleString()} call${recordedCalls === 1 ? '' : 's'}).`, children: [(0, jsx_runtime_1.jsx)("span", { style: styles_1.metricLabelStyle, children: "Avg burn / recorded call" }), (0, jsx_runtime_1.jsx)("span", { style: styles_1.metricValueStyle, children: yuan(burnPerCall) })] })), (0, jsx_runtime_1.jsxs)("div", { style: styles_1.metricRowStyle, title: "Sum of the priced ledger entries in this window. Reconciliation rows are included so this can be compared with the API balance delta.", children: [(0, jsx_runtime_1.jsx)("span", { style: styles_1.metricLabelStyle, children: "Ledger total" }), (0, jsx_runtime_1.jsx)("span", { style: styles_1.metricValueStyle, children: yuan(ledgerPeriodSpend) })] }), reconciliationDrift !== null && Math.abs(reconciliationDrift) >= 0.005 && ((0, jsx_runtime_1.jsxs)("div", { style: styles_1.tinyHintStyle, title: "Measured API balance \u0394 minus the ledger total for the same window.", children: ["API \u0394 vs ledger \u0394:", ' ', `${reconciliationDrift >= 0 ? '+' : ''}${yuan(reconciliationDrift)}`, " over", ' ', timeframeLabel.toLowerCase(), "."] }))] })] }), timeframe === 'session' && untrackedTokens > 0 && usage !== null && ((0, jsx_runtime_1.jsxs)("div", { style: styles_1.tinyHintStyle, children: ["Tracking began after ~", compactCount(untrackedTokens), " earlier tokens in this chat; only tracked deltas are priced."] })), contextBloat && ((0, jsx_runtime_1.jsxs)("div", { style: { ...styles_1.tinyHintStyle, ...styles_1.bloatTextStyle, marginTop: 8 }, role: "status", children: ["Runaway context: ", exactCount(displayedTotal), " tokens in this chat (over 1.5M)."] })), timeframe === 'session' && routedRows !== null ? ((0, jsx_runtime_1.jsxs)("div", { style: styles_1.sectionStyle, children: [(0, jsx_runtime_1.jsxs)("div", { style: styles_1.sectionTitleRowStyle, children: [(0, jsx_runtime_1.jsx)("span", { style: styles_1.sectionTitleStyle, children: "Models \u00B7 this session" }), (0, jsx_runtime_1.jsxs)("span", { style: styles_1.sectionValueStyle, children: [compactCount(routedSessionTokens), " tok"] })] }), (0, jsx_runtime_1.jsx)("div", { style: styles_1.modelBarStyle, "aria-hidden": "true", children: routedRows.map((row) => ((0, jsx_runtime_1.jsx)("div", { style: (0, styles_1.modelSegmentStyle)(row.color, row.share), title: `${row.label}: ${exactCount(row.tokens)} tokens` }, row.key))) }), routedRows.map((row) => ((0, jsx_runtime_1.jsxs)("div", { style: styles_1.modelRowStyle, title: `${row.label} · ${exactCount(row.tokens)} tokens · ${row.calls} call${row.calls === 1 ? '' : 's'}${row.costKnown
                                                      ? ` · ${yuan(row.costRmb)}`
                                                      : ' · local token count (no provider sync)'}`, children: [(0, jsx_runtime_1.jsx)("span", { "aria-hidden": "true", style: (0, styles_1.modelDotStyle)(row.color) }), (0, jsx_runtime_1.jsx)("span", { style: styles_1.modelNameStyle, children: row.label }), (0, jsx_runtime_1.jsxs)("span", { style: styles_1.modelTokensStyle, children: [compactCount(row.tokens), " tok"] }), (0, jsx_runtime_1.jsx)("span", { style: styles_1.modelCostStyle, children: row.costKnown ? yuan(row.costRmb) : 'local' }), (0, jsx_runtime_1.jsx)("span", { style: styles_1.modelShareStyle, children: percent(row.share) })] }, row.key))), (0, jsx_runtime_1.jsx)("div", { style: styles_1.tinyHintStyle, children: "Local route counts from the tier router. DeepSeek rows are priced; other models stay tokens-only and are never synced against a provider API." })] })) : ((0, jsx_runtime_1.jsxs)("div", { style: styles_1.sectionStyle, children: [(0, jsx_runtime_1.jsxs)("div", { style: styles_1.sectionTitleRowStyle, children: [(0, jsx_runtime_1.jsx)("span", { style: styles_1.sectionTitleStyle, children: "Cost by model" }), (0, jsx_runtime_1.jsx)("span", { style: styles_1.sectionValueStyle, children: yuan(trueSelectedCost) })] }), (0, jsx_runtime_1.jsx)("div", { style: styles_1.modelBarStyle, "aria-hidden": "true", children: modelRows.map((row) => ((0, jsx_runtime_1.jsx)("div", { style: (0, styles_1.modelSegmentStyle)(row.color, row.share), title: `${row.label}: ${yuan(row.costRmb)}` }, row.id))) }), modelRows.map((row) => ((0, jsx_runtime_1.jsxs)("div", { style: styles_1.modelRowStyle, title: row.id === 'search'
                                                      ? 'server-tool-search charges. Recorded only when the host ledger carries such entries; otherwise ¥0.00.'
                                                      : `${row.label} · ${exactCount(row.tokens)} tokens · ${yuan(row.costRmb)}`, children: [(0, jsx_runtime_1.jsx)("span", { "aria-hidden": "true", style: (0, styles_1.modelDotStyle)(row.color) }), (0, jsx_runtime_1.jsx)("span", { style: styles_1.modelNameStyle, children: row.label }), (0, jsx_runtime_1.jsx)("span", { style: styles_1.modelTokensStyle, children: row.tokens === 0 ? '—' : `${compactCount(row.tokens)} tok` }), (0, jsx_runtime_1.jsx)("span", { style: styles_1.modelCostStyle, children: yuan(row.costRmb) }), (0, jsx_runtime_1.jsx)("span", { style: styles_1.modelShareStyle, children: row.costRmb <= 0 ? '0%' : percent(row.share) })] }, row.id)))] })), delegatedSummary.entries > 0 && ((0, jsx_runtime_1.jsxs)("div", { style: styles_1.sectionStyle, children: [(0, jsx_runtime_1.jsxs)("div", { style: styles_1.sectionTitleRowStyle, children: [(0, jsx_runtime_1.jsx)("span", { style: styles_1.sectionTitleStyle, children: "Subagents & background" }), (0, jsx_runtime_1.jsx)("span", { style: styles_1.sectionValueStyle, children: delegatedSummary.tokens === 0
                                                              ? '—'
                                                              : `${compactCount(delegatedSummary.tokens)} tok` })] }), (0, jsx_runtime_1.jsxs)("div", { style: styles_1.modelRowStyle, title: `${delegatedSummary.entries.toLocaleString()} recorded subagent/background/compaction ${delegatedSummary.entries === 1 ? 'entry' : 'entries'} · ${delegatedSummary.calls.toLocaleString()} call${delegatedSummary.calls === 1 ? '' : 's'}`, children: [(0, jsx_runtime_1.jsx)("span", { "aria-hidden": "true", style: (0, styles_1.modelDotStyle)(pricing_1.MODEL_COLORS.unattributed) }), (0, jsx_runtime_1.jsx)("span", { style: styles_1.modelNameStyle, children: "Delegated & background" }), (0, jsx_runtime_1.jsx)("span", { style: styles_1.modelTokensStyle, children: delegatedSummary.tokens === 0
                                                              ? '—'
                                                              : `${compactCount(delegatedSummary.tokens)} tok` }), (0, jsx_runtime_1.jsx)("span", { style: styles_1.modelCostStyle, children: yuan(delegatedSummary.costRmb) }), (0, jsx_runtime_1.jsx)("span", { style: styles_1.modelShareStyle, children: `${delegatedSummary.calls}×` })] }), (0, jsx_runtime_1.jsx)("div", { style: styles_1.tinyHintStyle, children: "Calls recorded by the host collector outside the main chat thread. Their cost is included in the totals above." })] })), timeframe === 'session' && workerRows.length > 0 && ((0, jsx_runtime_1.jsxs)("div", { style: styles_1.sectionStyle, children: [(0, jsx_runtime_1.jsxs)("div", { style: styles_1.sectionTitleRowStyle, children: [(0, jsx_runtime_1.jsx)("span", { style: styles_1.sectionTitleStyle, children: "Fetch boys \u00B7 this run" }), (0, jsx_runtime_1.jsxs)("span", { style: styles_1.sectionValueStyle, children: [compactCount(workerTokens), " tok"] })] }), workerRows.map((row) => ((0, jsx_runtime_1.jsxs)("div", { style: styles_1.modelRowStyle, title: `${row.label} · ${exactCount(row.tokens)} tokens · ${row.calls} call${row.calls === 1 ? '' : 's'} · delegated session, local count only`, children: [(0, jsx_runtime_1.jsx)("span", { "aria-hidden": "true", style: (0, styles_1.modelDotStyle)(row.color) }), (0, jsx_runtime_1.jsx)("span", { style: styles_1.modelNameStyle, children: row.label }), (0, jsx_runtime_1.jsxs)("span", { style: styles_1.modelTokensStyle, children: [compactCount(row.tokens), " tok"] }), (0, jsx_runtime_1.jsx)("span", { style: styles_1.modelCostStyle, children: "local" }), (0, jsx_runtime_1.jsxs)("span", { style: styles_1.modelShareStyle, children: [row.calls, "\u00D7"] })] }, row.key))), (0, jsx_runtime_1.jsx)("div", { style: styles_1.tinyHintStyle, children: "Delegated subagent sessions since the router last started. Tokens only \u2014 no provider sync." })] })), (0, jsx_runtime_1.jsxs)("div", { style: styles_1.sectionStyle, children: [(0, jsx_runtime_1.jsxs)("div", { style: styles_1.sectionTitleRowStyle, children: [(0, jsx_runtime_1.jsx)("span", { style: styles_1.sectionTitleStyle, children: "True balance" }), (0, jsx_runtime_1.jsxs)("span", { style: styles_1.syncStatusStyle, title: "Automatic sync from api.deepseek.com/user/balance", children: [(0, jsx_runtime_1.jsx)("span", { "aria-hidden": "true", style: (0, styles_1.syncDotStyle)(syncStatusColor) }), syncStatusLabel] }), (0, jsx_runtime_1.jsx)("button", { type: "button", onClick: () => setKeyEditorOpen((current) => !current), style: { ...styles_1.linkButtonStyle, marginLeft: 'auto' }, title: "Add, replace or forget the saved DeepSeek API key", children: apiKey.length > 0 ? 'API key' : 'Add key' })] }), (0, jsx_runtime_1.jsxs)("div", { style: styles_1.balanceHeadlineRowStyle, children: [(0, jsx_runtime_1.jsx)("span", { style: {
                                                              ...styles_1.balanceHeadlineStyle,
                                                              ...(trueBalance !== null && trueBalance <= 0 ? styles_1.dangerTextStyle : {}),
                                                          }, children: trueBalance === null ? '—' : yuan(trueBalance) }), (0, jsx_runtime_1.jsx)("span", { style: styles_1.balanceHeadlineUnitStyle, children: "CNY \u00B7 source of truth" })] }), (0, jsx_runtime_1.jsxs)("div", { style: styles_1.balanceGridStyle, children: [(0, jsx_runtime_1.jsxs)("div", { style: styles_1.balanceMetricStyle, children: [(0, jsx_runtime_1.jsx)("span", { style: styles_1.balanceMetricLabelStyle, children: "Runway" }), (0, jsx_runtime_1.jsx)("span", { style: styles_1.balanceMetricValueStyle, children: runwayLabel })] }), (0, jsx_runtime_1.jsxs)("div", { style: styles_1.balanceMetricStyle, children: [(0, jsx_runtime_1.jsxs)("span", { style: styles_1.balanceMetricLabelStyle, title: todayApiSpend !== null
                                                                      ? 'API balance decrease since local midnight (top-ups ignored)'
                                                                      : 'Ledger spend since local midnight', children: ["Today \u00B7 ", todayApiSpend !== null ? 'API Δ' : 'ledger'] }), (0, jsx_runtime_1.jsx)("span", { style: styles_1.balanceMetricValueStyle, children: todayApiSpend !== null ? yuan(todayApiSpend) : `≈ ${yuan(todayDisplaySpend)}` })] }), (0, jsx_runtime_1.jsxs)("div", { style: styles_1.balanceMetricStyle, children: [(0, jsx_runtime_1.jsx)("span", { style: styles_1.balanceMetricLabelStyle, title: "API balance decrease inside the selected window (top-ups ignored)", children: "True period spend" }), (0, jsx_runtime_1.jsx)("span", { style: styles_1.balanceMetricValueStyle, title: periodSpendIsEstimate
                                                                      ? 'Not enough /user/balance samples in this window yet; showing the local ledger estimate.'
                                                                      : `Measured from ${balanceHistory.length} /user/balance samples.`, children: periodSpendLabel })] })] }), (0, jsx_runtime_1.jsxs)("div", { style: styles_1.budgetRowStyle, children: [(0, jsx_runtime_1.jsxs)("label", { style: styles_1.stopLabelStyle, title: "Target number of days the true balance should last", children: ["Target runway", (0, jsx_runtime_1.jsx)("input", { type: "number", min: 1, max: MAX_TARGET_RUNWAY_DAYS, step: 1, value: runwayDraft, onChange: (event) => setRunwayDraft(event.target.value), onBlur: () => setRunwayDraft(String(targetRunwayDays)), style: styles_1.stopInputStyle }), "d"] }), (0, jsx_runtime_1.jsxs)("span", { style: styles_1.dailyTargetStyle, title: "True API balance \u00F7 target runway", children: ["Daily target ", dailyTargetBudget === null ? '—' : yuan(dailyTargetBudget)] })] }), (0, jsx_runtime_1.jsx)("div", { style: styles_1.gaugeTrackStyle, role: "progressbar", "aria-label": "Today's spend versus the daily target budget", "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": budgetRatio === null ? 0 : Math.round(Math.min(1, budgetRatio) * 100), title: "Today's true tracked spend versus the balance-derived daily target budget.", children: (0, jsx_runtime_1.jsx)("div", { style: (0, styles_1.gaugeFillStyle)(budgetRatio) }) }), (0, jsx_runtime_1.jsxs)("div", { style: styles_1.budgetCaptionRowStyle, children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Today ", yuan(todayDisplaySpend), " / ", dailyTargetBudget === null ? '—' : yuan(dailyTargetBudget), todayApiSpend !== null ? ' · API Δ' : ' · ledger'] }), (0, jsx_runtime_1.jsx)("span", { style: budgetRatio !== null && budgetRatio >= 1
                                                              ? styles_1.dangerTextStyle
                                                              : budgetRatio !== null && budgetRatio >= 0.8
                                                                  ? styles_1.warnTextStyle
                                                                  : undefined, children: budgetPercentLabel })] }), (keyEditorOpen || apiKey.length === 0) && ((0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsxs)("div", { style: styles_1.syncRowStyle, children: [(0, jsx_runtime_1.jsx)("input", { type: "password", autoComplete: "off", spellCheck: false, "aria-label": "DeepSeek API key", placeholder: apiKey.length > 0 ? 'Replace API key' : 'sk-…', value: apiKeyDraft, onChange: (event) => setApiKeyDraft(event.target.value), onKeyDown: (event) => {
                                                                      if (event.key === 'Enter')
                                                                          saveApiKey();
                                                                  }, style: styles_1.passwordInputStyle }), (0, jsx_runtime_1.jsx)("button", { type: "button", disabled: apiKeyDraft.trim().length === 0, onClick: saveApiKey, style: {
                                                                      ...styles_1.primaryMiniButtonStyle,
                                                                      opacity: apiKeyDraft.trim().length === 0 ? 0.55 : 1,
                                                                  }, children: "Save key" }), apiKey.length > 0 && ((0, jsx_runtime_1.jsx)("button", { type: "button", onClick: () => {
                                                                      setKeyEditorOpen(false);
                                                                      setApiKeyDraft('');
                                                                      setSyncError(null);
                                                                  }, style: styles_1.miniButtonStyle, children: "Cancel" }))] }), apiKey.length > 0 && ((0, jsx_runtime_1.jsx)("button", { type: "button", onClick: forgetApiKey, style: { ...styles_1.linkButtonStyle, marginTop: 4 }, children: "Forget saved key" })), (0, jsx_runtime_1.jsx)("div", { style: styles_1.tinyHintStyle, children: "Stored only in this browser's localStorage, base64-encoded, never included in JSON exports. The balance is fetched automatically every 5 minutes." })] })), syncError !== null && ((0, jsx_runtime_1.jsx)("div", { style: { ...styles_1.tinyHintStyle, ...styles_1.dangerTextStyle }, children: syncError })), syncNotice !== null && syncError === null && ((0, jsx_runtime_1.jsx)("div", { style: { ...styles_1.tinyHintStyle, color: 'var(--dsw-alias-state-success-primary, #3fb950)' }, children: syncNotice })), (0, jsx_runtime_1.jsx)("div", { style: styles_1.tinyHintStyle, children: apiKey.length === 0
                                                      ? 'Add a DeepSeek API key to auto-sync the true CNY balance.'
                                                      : balanceMeta === null
                                                          ? 'Auto-sync runs on load and every 5 minutes.'
                                                          : `Last sync ${new Date(balanceMeta.syncedAt).toLocaleString()} · ledger spend since sync ${yuan(postSyncSpend)}.` })] }), (0, jsx_runtime_1.jsxs)("div", { style: styles_1.footerStyle, children: [(0, jsx_runtime_1.jsx)("button", { type: "button", onClick: exportLedger, style: styles_1.miniButtonStyle, title: "Download the universal ledger as JSON", children: "Export" }), (0, jsx_runtime_1.jsx)("button", { type: "button", onClick: () => fileInputRef.current?.click(), style: styles_1.miniButtonStyle, title: "Merge a universal ledger JSON export or a DeepSeek dashboard CSV / TSV / JSON export", children: "Import" }), (0, jsx_runtime_1.jsx)("button", { type: "button", onClick: resetLogs, style: styles_1.miniButtonStyle, title: "Clear all local usage logs", children: "Reset" }), (0, jsx_runtime_1.jsxs)("span", { style: { ...styles_1.sessionCountStyle, marginLeft: 'auto' }, children: [ledgerEntries.length.toLocaleString(), " entries \u00B7 ", chatOptions.length, " chats"] }), (0, jsx_runtime_1.jsx)("input", { ref: fileInputRef, type: "file", accept: ".json,.csv,.tsv,application/json,text/csv,text/tab-separated-values", onChange: (event) => void importLedger(event), style: { display: 'none' } })] }), (0, jsx_runtime_1.jsx)("div", { style: styles_1.tinyHintStyle, children: timeframe === 'custom'
                                              ? `${customDays} day${customDays === 1 ? '' : 's'} · ${elapsedDays.toFixed(1)}d elapsed · ${balanceHistory.length} API balance samples`
                                              : `${timeframeLabel} · ${balanceHistory.length} API balance samples · avg burn ${yuan(averageDailySpend)}/day` }), dataMessage !== null && (0, jsx_runtime_1.jsx)("div", { style: styles_1.tinyHintStyle, children: dataMessage }), usage === null && displayedTotal === 0 && ((0, jsx_runtime_1.jsx)("p", { style: styles_1.hintStyle, children: "No session data yet." }))] }))] }))] })) }));
      }
    } }
  };
  var __cache = Object.create(null);
  function __resolve(baseDir, spec) {
    var joined = posixJoin(baseDir, spec).replace(/\.(tsx?|jsx?)$/, '');
    if (__modules[joined]) return joined;
    if (__modules[joined + '/index']) return joined + '/index';
    throw new Error('Cannot find bundled module: ' + spec + ' from ' + baseDir);
  }
  function posixJoin(base, rel) {
    var parts = (base === '.' ? [] : base.replace(/^\.\//, '').split('/')).concat(rel.split('/'));
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (!p || p === '.') continue;
      if (p === '..') out.pop();
      else out.push(p);
    }
    return './' + out.join('/');
  }
  function __load(id) {
    if (__cache[id]) return __cache[id].exports;
    var entry = __modules[id];
    var mod = { exports: {} };
    Object.defineProperty(mod.exports, Symbol.toStringTag, { value: 'Module' });
    __cache[id] = mod;
    var localRequire = function (spec) {
      if (spec.startsWith('./') || spec.startsWith('../')) return __load(__resolve(entry.dir, spec));
      return hostRequire(spec);
    };
    entry.fn(localRequire, mod, mod.exports);
    return mod.exports;
  }
  return __load('./index');
  },
});
