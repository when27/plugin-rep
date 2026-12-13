import type { ModelId } from './types'

export const USD_CNY = 7.2

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function hashText(value: string): number {
  let hash = 0
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0
  }
  return hash
}

export function makeEntryId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export function nonnegativeCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : 0
}

export function classifyModelText(raw: string | null | undefined): ModelId | null {
  if (typeof raw !== 'string' || raw.length === 0) return null
  const text = raw.toLowerCase()
  if (/(^|[^a-z0-9])flash([^a-z0-9]|$)/.test(text)) return 'flash'
  if (/(^|[^a-z0-9])pro([^a-z0-9]|$)/.test(text)) return 'pro'
  if (/reasoner|reasoning|\br1\b|thinking|deepseek-r/.test(text)) return 'pro'
  if (/deepseek-chat|\bchat\b|v3|v4|exp|fast|turbo|lite|mini|air/.test(text)) return 'flash'
  return null
}
