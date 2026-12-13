export interface TokenUsage {
  uncachedInputTokens: number
  outputTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
  reasoningTokens?: number
}

export type ModelId = 'flash' | 'pro'
export type ModelClass = ModelId | 'search' | 'unattributed'
export type Tier = 'off-peak' | 'peak'
export type Timeframe = 'session' | 'day' | 'week' | 'month' | 'custom'

export interface HudPosition {
  x: number
  y: number
}

export interface LedgerEntry {
  id: string
  sessionId: string
  sessionTitle: string
  date: string
  model: ModelClass
  tier: Tier
  usage: TokenUsage
  costRmb: number
  at: number
  reasoningTokens?: number
  sessionType?:
    | 'main'
    | 'subagent'
    | 'background'
    | 'compaction'
    | 'reconcile'
    | 'import'
    | 'unknown'
  source?: 'projection' | 'host' | 'host-tool' | 'reconcile' | 'import'
  hostId?: string
  calls?: number
  costUsd?: number
  importKey?: string
  costKnown?: boolean
}
