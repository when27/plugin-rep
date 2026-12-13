import type { LedgerEntry, TokenUsage } from './types'
import { isPeakUtc, localDateKey, parseLocalDate, peakTier, round4, usageCostRmb } from './pricing'
import { classifyModelText, hashText, isRecord, makeEntryId, USD_CNY } from './shared'

// ---------------------------------------------------------------------------
// D1 — dashboard export import. Accepts JSON envelopes/rows and CSV/TSV with
// the column aliases the DeepSeek dashboard (and older exports) emit.
// ---------------------------------------------------------------------------

const DASHBOARD_ALIASES: Record<string, readonly string[]> = {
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
}

function normalizeHeader(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

function dashboardFieldForHeader(value: unknown): string | null {
  const normalized = normalizeHeader(value)
  if (normalized.length === 0) return null
  for (const [field, aliases] of Object.entries(DASHBOARD_ALIASES)) {
    if (aliases.includes(normalized)) return field
  }
  return null
}

function dashboardNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value)
    if (Number.isFinite(parsed) && parsed >= 0) return parsed
  }
  return null
}

export function parseDashboardDate(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value < 1e11 ? Math.round(value * 1_000) : Math.round(value)
  }
  if (typeof value !== 'string') return null
  const text = value.trim()
  if (text.length === 0) return null
  if (/^\d+$/.test(text)) {
    const numeric = Number(text)
    if (!Number.isFinite(numeric) || numeric <= 0) return null
    return numeric < 1e11 ? numeric * 1_000 : numeric
  }
  const local = parseLocalDate(text)
  if (local !== null) return local
  const parsed = Date.parse(text)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

/** RFC4180-ish splitter: quoted fields, escaped quotes, CRLF, embedded delimiters. */
function parseDelimitedRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]
    if (quoted) {
      if (character === '"') {
        if (text[index + 1] === '"') {
          field += '"'
          index += 1
        } else {
          quoted = false
        }
      } else {
        field += character
      }
      continue
    }
    if (character === '"') {
      quoted = true
    } else if (character === delimiter) {
      row.push(field)
      field = ''
    } else if (character === '\n') {
      row.push(field)
      field = ''
      rows.push(row)
      row = []
    } else if (character !== '\r') {
      field += character
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((candidate) => candidate.some((cell) => cell.trim() !== ''))
}

function pickDashboardField(
  record: Record<string, unknown>,
  field: string,
): unknown {
  const aliases = DASHBOARD_ALIASES[field] ?? []
  for (const [key, value] of Object.entries(record)) {
    if (aliases.includes(normalizeHeader(key))) return value
  }
  return undefined
}

function dashboardEntryFromFields(
  picked: Record<string, unknown>,
): LedgerEntry | null {
  const at = parseDashboardDate(picked.date)
  if (at === null) return null
  const modelText = typeof picked.model === 'string' ? picked.model.trim() : ''
  const cacheRead = dashboardNumber(picked.cacheHit)
  // Exports may give the total prompt and the cache-hit count separately; in
  // that case the uncached input is total - cacheHit. An explicit miss/uncached
  // field is authoritative and must never be reduced again.
  const explicitMiss =
    picked.cacheMiss !== undefined ? dashboardNumber(picked.cacheMiss) : null
  const totalPrompt = dashboardNumber(picked.input)
  let input: number | null
  if (explicitMiss !== null) input = explicitMiss
  else if (totalPrompt !== null && cacheRead !== null && cacheRead > 0) {
    input = Math.max(0, totalPrompt - cacheRead)
  } else input = totalPrompt
  const output = dashboardNumber(picked.output)
  const cacheWrite = dashboardNumber(picked.cacheWrite)
  const hasTokens =
    input !== null || output !== null || cacheRead !== null || cacheWrite !== null
  const costValue = dashboardNumber(picked.cost)
  if (!hasTokens && costValue === null) return null
  const currency = String(picked.currency ?? '').trim().toUpperCase()
  const costRmb =
    costValue === null
      ? 0
      : round4(Math.max(0, currency === 'USD' ? costValue * USD_CNY : costValue))
  const usage: TokenUsage = {
    uncachedInputTokens: input ?? 0,
    outputTokens: output ?? 0,
    cacheReadTokens: cacheRead ?? 0,
    cacheWriteTokens: cacheWrite ?? 0,
  }
  const keyName =
    typeof picked.apiKey === 'string' && picked.apiKey.trim().length > 0
      ? picked.apiKey.trim()
      : 'dashboard'
  const sessionId = `import:${keyName}`
  const model = classifyModelText(modelText) ?? 'flash'
  const dateKey = localDateKey(at)
  // A stable identity for dashboard rows: one (date, apiKey, model) row is the
  // same logical row across re-imports, so a grown export replaces it instead of
  // double counting. Without date/key/model identity, fall back to a rounded
  // token+cost signature so identical replays still dedupe.
  const hasStableIdentity = keyName !== 'dashboard' && modelText !== '' && dateKey !== ''
  const importKey = `d${hashText(
    hasStableIdentity
      ? `${dateKey}|${keyName}|${modelText}`
      : [
          dateKey,
          modelText,
          Math.round(usage.uncachedInputTokens),
          Math.round(usage.outputTokens),
          Math.round(usage.cacheReadTokens),
          Math.round(usage.cacheWriteTokens),
          round4(costRmb),
        ].join('|'),
  )}`
  return {
    id: makeEntryId(),
    sessionId,
    sessionTitle: sessionId,
    date: dateKey,
    model,
    tier: peakTier(isPeakUtc(new Date(at))),
    usage,
    costRmb,
    at,
    sessionType: 'import',
    source: 'import',
    calls: dashboardNumber(picked.requests) ?? 1,
    importKey,
  }
}

export interface DashboardImportResult {
  entries: LedgerEntry[]
  skipped: number
  warnings: string[]
}

/**
 * Parse a DeepSeek dashboard export (CSV / TSV / JSON) or a previously exported
 * universal ledger. Never throws; unparseable rows are counted as `skipped`.
 */
export function parseDashboardExport(
  text: string,
  filename: string,
  normalizeEntryFn?: (candidate: unknown, fallbackSessionId: string) => LedgerEntry | null,
): DashboardImportResult {
  const warnings: string[] = []
  const entries: LedgerEntry[] = []
  let skipped = 0
  const trimmed = text.replace(/^\uFEFF/, '').trim()
  if (trimmed.length === 0) {
    return { entries, skipped, warnings: ['The file was empty.'] }
  }

  const isJsonCandidate = trimmed.startsWith('[') || trimmed.startsWith('{')
  if (isJsonCandidate) {
    let parsed: unknown = null
    let parsedOk = false
    try {
      parsed = JSON.parse(trimmed)
      parsedOk = true
    } catch (error) {
      warnings.push(
        `JSON parse failed${error instanceof Error ? `: ${error.message}` : ''}.`,
      )
    }
    if (parsedOk) {
      let list: unknown[] | null = null
      if (Array.isArray(parsed)) list = parsed
      else if (isRecord(parsed)) {
        for (const key of ['entries', 'data', 'items', 'rows']) {
          if (Array.isArray(parsed[key])) {
            list = parsed[key] as unknown[]
            break
          }
        }
      }
      if (list === null) {
        return { entries, skipped, warnings: [...warnings, 'No entries/data/items/rows array found.'] }
      }
      for (const candidate of list) {
        if (!isRecord(candidate)) {
          skipped += 1
          continue
        }
        const canonical =
          typeof candidate.sessionId === 'string' ||
          isRecord(candidate.usage) ||
          typeof candidate.tier === 'string'
        if (canonical) {
          const entry = normalizeEntryFn ? normalizeEntryFn(candidate, 'import:ledger') : null
          if (entry === null) skipped += 1
          else entries.push(entry)
          continue
        }
        const picked: Record<string, unknown> = {}
        for (const field of Object.keys(DASHBOARD_ALIASES)) {
          const value = pickDashboardField(candidate, field)
          if (value !== undefined) picked[field] = value
        }
        const entry = dashboardEntryFromFields(picked)
        if (entry === null) skipped += 1
        else entries.push(entry)
      }
      return { entries, skipped, warnings }
    }
  }

  const looksTabSeparated =
    /\.tsv$/i.test(filename) ||
    (trimmed.split('\n')[0]?.split('\t').length ?? 0) >
      (trimmed.split('\n')[0]?.split(',').length ?? 0)
  const rows = parseDelimitedRows(trimmed, looksTabSeparated ? '\t' : ',')
  if (rows.length < 1) {
    return { entries, skipped, warnings: [...warnings, 'No rows found.'] }
  }
  const header = rows[0].map((cell) => dashboardFieldForHeader(cell))
  const knownColumns = header.some((field) => field !== null)
  if (!knownColumns) {
    return {
      entries,
      skipped,
      warnings: [...warnings, 'No recognized dashboard columns in the header row.'],
    }
  }
  for (let index = 1; index < rows.length; index += 1) {
    const cells = rows[index]
    const picked: Record<string, unknown> = {}
    for (let column = 0; column < header.length; column += 1) {
      const field = header[column]
      if (field === null) continue
      const value = cells[column]
      if (value !== undefined && value.trim() !== '') picked[field] = value
    }
    const entry = dashboardEntryFromFields(picked)
    if (entry === null) skipped += 1
    else entries.push(entry)
  }
  if (entries.length === 0 && skipped === 0) {
    warnings.push('The file had a header but no data rows.')
  }
  return { entries, skipped, warnings }
}
