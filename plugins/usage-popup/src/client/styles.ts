import type { CSSProperties } from 'react'
import type { HudPosition } from './types'

export const HUD_WIDTH = 424
export const VIEWPORT_MARGIN = 8
export const HUD_Z_INDEX = 2_147_483_000

// ---------------------------------------------------------------------------
// Styles. Only theme tokens (with literal fallbacks) are used, so light/dark
// switching follows the host automatically.
// ---------------------------------------------------------------------------

export const hudStyle = (
  position: HudPosition,
  minimized: boolean,
  dragging: boolean,
  topInset: number,
): CSSProperties => ({
  position: 'fixed',
  left: position.x,
  top: position.y,
  zIndex: HUD_Z_INDEX,
  width: minimized ? undefined : HUD_WIDTH,
  maxWidth: 'calc(100vw - 16px)',
  boxSizing: 'border-box',
  maxHeight: `calc(100vh - ${topInset + VIEWPORT_MARGIN}px)`,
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
})

export const handleStyle = (minimized: boolean, dragging: boolean): CSSProperties => ({
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '8px 10px',
  cursor: dragging ? 'grabbing' : 'grab',
  touchAction: 'none',
  borderBottom: minimized ? 0 : '1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.25))',
})

export const gripStyle: CSSProperties = {
  display: 'inline-flex',
  flex: '0 0 auto',
  color: 'var(--dsw-alias-label-secondary, CanvasText)',
  opacity: 0.55,
}

export const titleStyle: CSSProperties = {
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  fontWeight: 600,
  color: 'var(--dsw-alias-label-primary, CanvasText)',
}

export const headerTotalStyle: CSSProperties = {
  marginLeft: 'auto',
  flex: '0 0 auto',
  color: 'var(--dsw-alias-label-secondary, CanvasText)',
  fontVariantNumeric: 'tabular-nums',
}

/** Runaway-context alert: bold amber, never a quiet tint. */
export const bloatTextStyle: CSSProperties = {
  color: 'var(--dsw-alias-state-warning-primary, #d29922)',
  background: 'rgba(210, 153, 34, 0.14)',
  border: '1px solid rgba(210, 153, 34, 0.42)',
  borderRadius: 5,
  padding: '1px 5px',
  fontWeight: 700,
}

export const pillTextStyle: CSSProperties = {
  flex: '0 1 auto',
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  fontWeight: 600,
  color: 'var(--dsw-alias-label-primary, CanvasText)',
  fontVariantNumeric: 'tabular-nums',
}

export const pillStatsStyle: CSSProperties = {
  flex: '0 0 auto',
  paddingLeft: 7,
  borderLeft: '1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.25))',
  color: 'var(--dsw-alias-label-secondary, CanvasText)',
  fontSize: 10,
  lineHeight: '15px',
  opacity: 0.7,
  fontVariantNumeric: 'tabular-nums',
  whiteSpace: 'nowrap',
}

export const iconButtonStyle: CSSProperties = {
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
}

export const bodyStyle: CSSProperties = {
  padding: '10px 12px 12px',
}

export const totalRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  gap: 6,
  marginBottom: 8,
}

export const totalNumberStyle: CSSProperties = {
  fontSize: 20,
  fontWeight: 650,
  lineHeight: '24px',
  color: 'var(--dsw-alias-label-primary, CanvasText)',
  fontVariantNumeric: 'tabular-nums',
}

export const totalUnitStyle: CSSProperties = {
  color: 'var(--dsw-alias-label-secondary, CanvasText)',
  opacity: 0.72,
}

export const cacheHitStyle: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  gap: 12,
  padding: '6px 8px',
  marginBottom: 10,
  borderRadius: 6,
  background: 'var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.12))',
  color: 'var(--dsw-alias-label-secondary, CanvasText)',
}

export const cacheHitValueStyle: CSSProperties = {
  color: 'var(--dsw-alias-label-secondary, CanvasText)',
  fontVariantNumeric: 'tabular-nums',
}

export const detailsStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'minmax(96px, auto) minmax(0, 1fr)',
  gap: '4px 12px',
  margin: 0,
}

export const labelStyle: CSSProperties = {
  minWidth: 0,
  margin: 0,
  color: 'var(--dsw-alias-label-secondary, CanvasText)',
  opacity: 0.78,
}

export const valueStyle: CSSProperties = {
  minWidth: 0,
  margin: 0,
  textAlign: 'right',
  color: 'var(--dsw-alias-label-secondary, CanvasText)',
  fontVariantNumeric: 'tabular-nums',
}

export const hintStyle: CSSProperties = {
  margin: '8px 0 0',
  color: 'var(--dsw-alias-label-secondary, CanvasText)',
  opacity: 0.72,
}

// Two side-by-side columns inside the one draggable card: token breakdown on
// the left, RMB cost & burn-rate telemetry on the right.
export const hudColumnsStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
  alignItems: 'start',
}

export const leftColumnStyle: CSSProperties = {
  minWidth: 0,
  paddingRight: 12,
}

export const rightColumnStyle: CSSProperties = {
  minWidth: 0,
  paddingLeft: 12,
  borderLeft: '1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.25))',
}

export const segmentGroupStyle: CSSProperties = {
  display: 'flex',
  gap: 2,
  padding: 2,
  borderRadius: 6,
  background: 'var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.12))',
}

export const timeframeGroupStyle: CSSProperties = {
  ...segmentGroupStyle,
  marginBottom: 8,
}

/** Inverted chip reads correctly in both light and dark themes. */
export const segmentButtonStyle = (active: boolean): CSSProperties => ({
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
})

export const timeframeButtonStyle = (active: boolean): CSSProperties => ({
  ...segmentButtonStyle(active),
  fontSize: 10,
  letterSpacing: -0.1,
})

/**
 * Explicit scope badge. Day / Week / Month / Custom always print "All chats" so
 * a global total can never be mistaken for the open conversation's total.
 */
export const scopeRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  margin: '-2px 0 8px',
}

export const scopeBadgeStyle = (global: boolean): CSSProperties => ({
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
})

export const tierRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: 6,
  marginBottom: 6,
}

export const tierBadgeStyle = (peak: boolean): CSSProperties => ({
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
})

export const tierDotStyle: CSSProperties = {
  width: 5,
  height: 5,
  flex: '0 0 auto',
  borderRadius: 999,
  background: 'currentColor',
}

export const countdownStyle: CSSProperties = {
  minWidth: 0,
  color: 'var(--dsw-alias-label-secondary, CanvasText)',
  fontSize: 10,
  lineHeight: '15px',
  opacity: 0.68,
  fontVariantNumeric: 'tabular-nums',
  whiteSpace: 'nowrap',
}

export const liveBadgeRowStyle: CSSProperties = {
  display: 'flex',
  marginBottom: 8,
}

/** Small live / mixed badge under the session total. */
export const liveBadgeStyle = (mixed: boolean): CSSProperties => ({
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
})

export const metricRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  justifyContent: 'space-between',
  gap: 8,
  marginTop: 6,
}

export const metricLabelStyle: CSSProperties = {
  minWidth: 0,
  color: 'var(--dsw-alias-label-secondary, CanvasText)',
  fontSize: 11,
  lineHeight: '16px',
  opacity: 0.78,
  whiteSpace: 'nowrap',
}

export const metricValueStyle: CSSProperties = {
  minWidth: 0,
  textAlign: 'right',
  color: 'var(--dsw-alias-label-secondary, CanvasText)',
  fontSize: 11,
  lineHeight: '16px',
  fontVariantNumeric: 'tabular-nums',
  whiteSpace: 'nowrap',
}

export const savingsValueStyle: CSSProperties = {
  ...metricValueStyle,
  color: 'var(--dsw-alias-state-success-primary, #3fb950)',
}

export const gaugeTrackStyle: CSSProperties = {
  height: 5,
  marginTop: 5,
  borderRadius: 999,
  overflow: 'hidden',
  background: 'var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.12))',
}

export const gaugeFillStyle = (ratio: number | null): CSSProperties => {
  const filled = ratio === null ? 0 : Math.min(1, Math.max(0, ratio))
  // Green under 80% of the daily target, amber from 80%, red at/over 100%.
  const color =
    ratio === null
      ? 'var(--dsw-alias-state-idle-primary, GrayText)'
      : ratio >= 1
        ? 'var(--dsw-alias-state-danger-primary, #f85149)'
        : ratio >= 0.8
          ? 'var(--dsw-alias-state-warning-primary, #d29922)'
          : 'var(--dsw-alias-state-success-primary, #3fb950)'
  return {
    width: `${filled * 100}%`,
    height: '100%',
    borderRadius: 999,
    background: color,
    transition: 'width 160ms ease, background 160ms ease',
  }
}

export const sectionStyle: CSSProperties = {
  marginTop: 10,
  padding: '8px 9px',
  borderRadius: 8,
  border: '1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.22))',
  background: 'var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.07))',
}

export const sectionTitleRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  minHeight: 20,
}

export const sectionTitleStyle: CSSProperties = {
  minWidth: 0,
  color: 'var(--dsw-alias-label-primary, CanvasText)',
  fontSize: 11,
  lineHeight: '16px',
  fontWeight: 650,
  whiteSpace: 'nowrap',
}

export const sectionValueStyle: CSSProperties = {
  marginLeft: 'auto',
  color: 'var(--dsw-alias-label-secondary, CanvasText)',
  fontSize: 11,
  lineHeight: '16px',
  fontVariantNumeric: 'tabular-nums',
  whiteSpace: 'nowrap',
}

export const modelBarStyle: CSSProperties = {
  display: 'flex',
  gap: 1,
  height: 6,
  marginTop: 7,
  borderRadius: 999,
  overflow: 'hidden',
  background: 'var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.12))',
}

export const modelSegmentStyle = (color: string, share: number): CSSProperties => {
  const clamped = Math.max(0, Math.min(1, share))
  return {
    width: `${clamped * 100}%`,
    minWidth: clamped > 0 ? 2 : 0,
    height: '100%',
    background: color,
    opacity: 0.85,
    transition: 'width 160ms ease',
  }
}

export const modelRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  marginTop: 4,
  fontSize: 10,
  lineHeight: '14px',
}

export const modelDotStyle = (color: string): CSSProperties => ({
  width: 6,
  height: 6,
  flex: '0 0 auto',
  borderRadius: 2,
  background: color,
})

export const modelNameStyle: CSSProperties = {
  flex: '1 1 auto',
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  color: 'var(--dsw-alias-label-primary, CanvasText)',
}

export const modelTokensStyle: CSSProperties = {
  flex: '0 0 auto',
  color: 'var(--dsw-alias-label-secondary, CanvasText)',
  opacity: 0.68,
  fontVariantNumeric: 'tabular-nums',
  whiteSpace: 'nowrap',
}

export const modelCostStyle: CSSProperties = {
  flex: '0 0 auto',
  minWidth: 58,
  textAlign: 'right',
  color: 'var(--dsw-alias-label-primary, CanvasText)',
  fontWeight: 600,
  fontVariantNumeric: 'tabular-nums',
  whiteSpace: 'nowrap',
}

export const modelShareStyle: CSSProperties = {
  flex: '0 0 auto',
  width: 34,
  textAlign: 'right',
  color: 'var(--dsw-alias-label-secondary, CanvasText)',
  opacity: 0.62,
  fontVariantNumeric: 'tabular-nums',
  whiteSpace: 'nowrap',
}

export const balanceHeadlineRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  gap: 6,
  marginTop: 4,
}

export const balanceHeadlineStyle: CSSProperties = {
  fontSize: 18,
  fontWeight: 650,
  lineHeight: '22px',
  color: 'var(--dsw-alias-label-primary, CanvasText)',
  fontVariantNumeric: 'tabular-nums',
}

export const balanceHeadlineUnitStyle: CSSProperties = {
  fontSize: 9,
  lineHeight: '13px',
  color: 'var(--dsw-alias-label-secondary, CanvasText)',
  opacity: 0.6,
  whiteSpace: 'nowrap',
}

export const balanceGridStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
  gap: 6,
  marginTop: 7,
}

export const balanceMetricStyle: CSSProperties = {
  minWidth: 0,
}

export const balanceMetricLabelStyle: CSSProperties = {
  display: 'block',
  color: 'var(--dsw-alias-label-secondary, CanvasText)',
  fontSize: 9,
  lineHeight: '13px',
  opacity: 0.66,
  whiteSpace: 'nowrap',
}

export const balanceMetricValueStyle: CSSProperties = {
  display: 'block',
  overflow: 'hidden',
  color: 'var(--dsw-alias-label-primary, CanvasText)',
  fontSize: 12,
  lineHeight: '17px',
  fontWeight: 650,
  fontVariantNumeric: 'tabular-nums',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}

export const budgetRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: 8,
  marginTop: 9,
}

export const dailyTargetStyle: CSSProperties = {
  marginLeft: 'auto',
  color: 'var(--dsw-alias-label-secondary, CanvasText)',
  fontSize: 10,
  lineHeight: '15px',
  fontVariantNumeric: 'tabular-nums',
  whiteSpace: 'nowrap',
}

export const budgetCaptionRowStyle: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  gap: 8,
  marginTop: 4,
  color: 'var(--dsw-alias-label-secondary, CanvasText)',
  fontSize: 9,
  lineHeight: '13px',
  opacity: 0.78,
  fontVariantNumeric: 'tabular-nums',
}

export const dangerTextStyle: CSSProperties = {
  color: 'var(--dsw-alias-state-danger-primary, #f85149)',
}

export const warnTextStyle: CSSProperties = {
  color: 'var(--dsw-alias-state-warning-primary, #d29922)',
}

export const tinyHintStyle: CSSProperties = {
  marginTop: 6,
  color: 'var(--dsw-alias-label-secondary, CanvasText)',
  fontSize: 9,
  lineHeight: '13px',
  opacity: 0.62,
}

export const syncRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 5,
  marginTop: 6,
}

export const syncStatusStyle: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  marginLeft: 6,
  color: 'var(--dsw-alias-label-secondary, CanvasText)',
  fontSize: 9,
  lineHeight: '13px',
  opacity: 0.7,
  whiteSpace: 'nowrap',
}

export const syncDotStyle = (color: string): CSSProperties => ({
  width: 5,
  height: 5,
  flex: '0 0 auto',
  borderRadius: 999,
  background: color,
})

export const passwordInputStyle: CSSProperties = {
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
}

export const miniButtonStyle: CSSProperties = {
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
}

export const primaryMiniButtonStyle: CSSProperties = {
  ...miniButtonStyle,
  borderColor: 'transparent',
  background: 'var(--dsw-alias-label-primary, CanvasText)',
  color: 'var(--dsw-alias-bg-overlay, Canvas)',
  fontWeight: 600,
}

export const linkButtonStyle: CSSProperties = {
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
}

export const customPanelStyle: CSSProperties = {
  marginBottom: 9,
  padding: '7px 8px',
  borderRadius: 7,
  background: 'var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.09))',
}

export const customDateRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 5,
}

export const dateInputStyle: CSSProperties = {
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
}

export const sessionCountStyle: CSSProperties = {
  flex: '0 0 auto',
  color: 'var(--dsw-alias-label-secondary, CanvasText)',
  fontSize: 9,
  opacity: 0.64,
  fontVariantNumeric: 'tabular-nums',
  whiteSpace: 'nowrap',
}

export const footerStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: 5,
  marginTop: 10,
  paddingTop: 8,
  borderTop: '1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.22))',
}

export const stopLabelStyle: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  color: 'var(--dsw-alias-label-secondary, CanvasText)',
  fontSize: 9,
  lineHeight: '14px',
  whiteSpace: 'nowrap',
}

export const stopInputStyle: CSSProperties = {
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
}

