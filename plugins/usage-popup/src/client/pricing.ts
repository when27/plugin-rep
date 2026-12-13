import type { LedgerEntry, ModelClass, Tier, TokenUsage } from './types'

export const DAY_MS = 86_400_000

export function billedOutputTokens(usage: { outputTokens?: number; reasoningTokens?: number }): number {
  const output = typeof usage.outputTokens === 'number' ? usage.outputTokens : 0
  const reasoning = typeof usage.reasoningTokens === 'number' ? usage.reasoningTokens : 0
  return Math.max(output, reasoning)
}

export function isZeroUsage(usage: TokenUsage): boolean {
  return (
    usage.uncachedInputTokens === 0 &&
    usage.outputTokens === 0 &&
    usage.cacheReadTokens === 0 &&
    usage.cacheWriteTokens === 0 &&
    (usage.reasoningTokens ?? 0) === 0
  )
}

// ---------------------------------------------------------------------------
// RMB pricing. DeepSeek list prices in Yuan per 1M tokens. The rate card is
// explicit per tier so uncached input, cache reads, cache writes and output can
// each carry their own peak/off-peak price. Peak windows are Mon–Fri
// 01:00–04:00 and 06:00–10:00 UTC; everything else (including all weekend
// traffic) is off-peak. Cache writes are billed at the uncached-input rate.
// ---------------------------------------------------------------------------

export interface RateCard {
  uncachedInput: number
  cacheRead: number
  cacheWrite: number
  output: number
}

export const RATE_CARDS: Record<ModelClass, { peak: RateCard; offPeak: RateCard }> = {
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
}

export const CONTEXT_BLOAT_TOKENS = 1_500_000

export const MODEL_LABELS: Record<ModelClass, string> = {
  flash: 'deepseek-flash',
  pro: 'deepseek-v4-pro',
  search: 'server-tool-search',
  unattributed: 'Unattributed',
}

export const MODEL_COLORS: Record<ModelClass, string> = {
  flash: '#3fb950',
  pro: '#58a6ff',
  search: '#d29922',
  unattributed: '#8b949e',
}

export function rateCard(model: ModelClass, peak: boolean): RateCard {
  const cards = RATE_CARDS[model]
  return peak ? cards.peak : cards.offPeak
}

export function isPeakUtc(date: Date): boolean {
  const day = date.getUTCDay() // 0 = Sunday … 6 = Saturday
  if (day === 0 || day === 6) return false
  const minutes = date.getUTCHours() * 60 + date.getUTCMinutes()
  return (minutes >= 60 && minutes < 240) || (minutes >= 360 && minutes < 600)
}

export function peakTier(peak: boolean): Tier {
  return peak ? 'peak' : 'off-peak'
}

export function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000
}

export function usageCostRmb(usage: TokenUsage, model: ModelClass, peak: boolean): number {
  const card = rateCard(model, peak)
  const weighted =
    usage.uncachedInputTokens * card.uncachedInput +
    usage.cacheReadTokens * card.cacheRead +
    usage.cacheWriteTokens * card.cacheWrite +
    billedOutputTokens(usage) * card.output
  return weighted / 1_000_000
}

/**
 * The one true price of a ledger row, used by every total and by-model split.
 * Rows that carry an authoritative recorded cost (reconciliation, imports,
 * server tools, provider routes without a price card) must never be re-priced
 * from tokens; only genuinely token-priced rows use the rate card.
 */
export function entryCostRmb(entry: LedgerEntry): number {
  if (entry.model === 'unattributed') return Math.max(0, entry.costRmb)
  if (entry.model === 'search') return Math.max(0, entry.costRmb)
  if (entry.costKnown === false) return Math.max(0, entry.costRmb)
  if (entry.source === 'reconcile' || entry.source === 'host-tool') {
    return Math.max(0, entry.costRmb)
  }
  if (entry.source === 'import' && entry.costRmb > 0) return Math.max(0, entry.costRmb)
  if (isZeroUsage(entry.usage) && entry.costRmb > 0) return Math.max(0, entry.costRmb)
  return usageCostRmb(entry.usage, entry.model, entry.tier === 'peak')
}

export function cacheSavingsRmb(usage: TokenUsage, model: ModelClass, peak: boolean): number {
  const card = rateCard(model, peak)
  const difference = Math.max(0, card.uncachedInput - card.cacheRead)
  return (usage.cacheReadTokens * difference) / 1_000_000
}

// ---------------------------------------------------------------------------
// Calendar helpers. Ledger dates are local calendar days (what a person means
// by "today"), while the rate tier is always computed in UTC.
// ---------------------------------------------------------------------------

export function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

export function localDateKey(value: number | Date): string {
  const date = typeof value === 'number' ? new Date(value) : value
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

export function startOfLocalDay(value: number): number {
  const date = new Date(value)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

export function startOfNextLocalDay(value: number): number {
  const date = new Date(value)
  date.setHours(0, 0, 0, 0)
  date.setDate(date.getDate() + 1)
  return date.getTime()
}

export function startOfLocalWeek(value: number): number {
  const date = new Date(value)
  date.setHours(0, 0, 0, 0)
  const offset = (date.getDay() + 6) % 7 // Monday = 0
  date.setDate(date.getDate() - offset)
  return date.getTime()
}

export function startOfLocalMonth(value: number): number {
  const date = new Date(value)
  date.setHours(0, 0, 0, 0)
  date.setDate(1)
  return date.getTime()
}

export function parseLocalDate(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (match === null) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null
  const date = new Date(year, month - 1, day, 0, 0, 0, 0)
  return Number.isFinite(date.getTime()) ? date.getTime() : null
}

export function inclusiveDays(start: string, end: string): number {
  const from = Date.parse(`${start}T00:00:00Z`)
  const to = Date.parse(`${end}T00:00:00Z`)
  if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) return 1
  return Math.max(1, Math.round((to - from) / DAY_MS) + 1)
}

export function formatClockCountdown(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return 'now'
  const seconds = Math.ceil(ms / 1_000)
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.ceil(seconds / 60)
  if (minutes < 60) return `${minutes}m`
  if (minutes < 1_440) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`
  return `${Math.floor(minutes / 1_440)}d ${Math.floor((minutes % 1_440) / 60)}h`
}

/**
 * Peak windows change only at fixed UTC hours. Checking those boundaries for
 * the next week is cheap and exact, including the long weekend off-peak run.
 */
export function nextRateSwitch(fromMs: number): { at: number; tier: Tier } {
  const now = new Date(fromMs)
  const current = isPeakUtc(now)
  const base = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const boundaries = [0, 1, 4, 6, 10]
  for (let dayOffset = 0; dayOffset < 9; dayOffset += 1) {
    const dayBase = base + dayOffset * DAY_MS
    for (const hour of boundaries) {
      const candidate = dayBase + hour * 3_600_000
      if (candidate <= fromMs) continue
      const candidatePeak = isPeakUtc(new Date(candidate))
      if (candidatePeak !== current) return { at: candidate, tier: peakTier(candidatePeak) }
    }
  }
  return { at: fromMs + DAY_MS, tier: peakTier(!current) }
}
