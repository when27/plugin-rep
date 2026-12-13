const TREE_SEED_KEY = 'obsidian-task-sync.tree-seed.v1'

// ---------------------------------------------------------------------------
// Progression model
// ---------------------------------------------------------------------------

export const RANKS = [
  { id: 'novice', key: 'rankNovice', min: 0 },
  { id: 'proficient', key: 'rankProficient', min: 10 },
  { id: 'master', key: 'rankMaster', min: 25 },
  { id: 'engineer', key: 'rankSoftware', min: 40 },
  { id: 'senior', key: 'rankSenior', min: 50 },
  { id: 'principal', key: 'rankPrincipal', min: 60 },
]

export function rankFor(rawPoints) {
  const points = Number.isFinite(rawPoints) ? Math.max(0, rawPoints) : 0
  let index = 0
  for (let position = 0; position < RANKS.length; position += 1) {
    if (points >= RANKS[position].min) index = position
  }
  const rank = RANKS[index]
  const next = RANKS[index + 1] ?? null
  return {
    index,
    rank,
    next,
    toNext: next === null ? 0 : Math.max(0, next.min - points),
    progress:
      next === null
        ? 1
        : Math.min(1, Math.max(0, (points - rank.min) / (next.min - rank.min))),
  }
}

export function treeSeedDone(vault) {
  try {
    return window.localStorage.getItem(TREE_SEED_KEY) === vault
  } catch {
    // A blocked localStorage means we cannot remember the seed; never write
    // into the vault uninvited, so treat it as already seeded.
    return true
  }
}

export function markTreeSeeded(vault) {
  try {
    window.localStorage.setItem(TREE_SEED_KEY, vault)
  } catch {
    // The tree still works; the next empty state simply offers the button.
  }
}

// ---------------------------------------------------------------------------
// Skill tree layout
// ---------------------------------------------------------------------------

export const LANE_COLORS = ['#7ee0bd', '#efc06e', '#79a8ff', '#c79bff']
export const TREE_NODE_W = 178
export const TREE_NODE_H = 64
export const TREE_COL_STEP = 250
export const TREE_ROW_STEP = 84
export const TREE_LANE_HEADER = 30
export const TREE_LANE_GAP = 26
export const TREE_PAD = 28
export const TREE_ROOT_H = 92

export function treeEdgePath(fromX, fromY, toX, toY) {
  const curve = Math.max(34, (toX - fromX) * 0.46)
  return `M ${Math.round(fromX)} ${Math.round(fromY)} C ${Math.round(fromX + curve)} ${Math.round(
    fromY,
  )}, ${Math.round(toX - curve)} ${Math.round(toY)}, ${Math.round(toX)} ${Math.round(toY)}`
}

// Left-to-right tidy layout: column = nesting depth, row = leaf order. A parent
// is centred on its children, so a branch reads as one continuous path even
// when the markdown nests several nodes below it.
export function layoutSkillTree(doc) {
  const nodes = Array.isArray(doc?.nodes) ? doc.nodes : []
  const lanes = Array.isArray(doc?.lanes) ? doc.lanes : []
  const children = new Map()
  for (const node of nodes) {
    const parentKey = node.parentId ?? ''
    const list = children.get(parentKey) ?? []
    list.push(node)
    children.set(parentKey, list)
  }
  const laneBands = []
  const placed = []
  let top = TREE_PAD
  for (let laneIndex = 0; laneIndex < lanes.length; laneIndex += 1) {
    const lane = lanes[laneIndex]
    const laneNodes = nodes.filter((node) => node.lane === laneIndex)
    const roots = laneNodes.filter((node) => node.parentId === null)
    const rows = new Map()
    let cursor = 0
    const assign = (node) => {
      const kids = (children.get(node.id) ?? []).filter((kid) => kid.lane === laneIndex)
      if (kids.length === 0) {
        const row = cursor
        cursor += 1
        rows.set(node.id, row)
        return row
      }
      let min = Infinity
      let max = -Infinity
      for (const kid of kids) {
        const row = assign(kid)
        if (row < min) min = row
        if (row > max) max = row
      }
      const row = (min + max) / 2
      rows.set(node.id, row)
      return row
    }
    for (const root of roots) assign(root)
    for (const node of laneNodes) {
      if (rows.has(node.id)) continue
      rows.set(node.id, cursor)
      cursor += 1
    }
    const rowCount = Math.max(1, cursor)
    const contentHeight = rowCount * TREE_ROW_STEP - (TREE_ROW_STEP - TREE_NODE_H)
    const height = TREE_LANE_HEADER + contentHeight
    laneBands.push({ ...lane, index: laneIndex, top, height })
    for (const node of laneNodes) {
      const row = rows.get(node.id) ?? 0
      placed.push({
        ...node,
        laneIndex,
        x: TREE_PAD + (node.depth + 1) * TREE_COL_STEP,
        y: top + TREE_LANE_HEADER + row * TREE_ROW_STEP,
      })
    }
    top += height + TREE_LANE_GAP
  }
  let maxDepth = 0
  for (const node of placed) maxDepth = Math.max(maxDepth, node.depth)
  const width = TREE_PAD * 2 + (maxDepth + 1) * TREE_COL_STEP + TREE_NODE_W
  const height = Math.max(TREE_PAD * 2 + TREE_NODE_H, top - TREE_LANE_GAP + TREE_PAD)
  const lastBand = laneBands[laneBands.length - 1]
  const rootY =
    lastBand === undefined
      ? height / 2 - TREE_ROOT_H / 2
      : (laneBands[0].top + lastBand.top + lastBand.height) / 2 - TREE_ROOT_H / 2
  const root = {
    id: '__root__',
    x: TREE_PAD,
    y: rootY,
    width: TREE_NODE_W,
    height: TREE_ROOT_H,
  }
  const placedById = new Map(placed.map((node) => [node.id, node]))
  const annotated = placed.map((node) => {
    const parent = node.parentId === null ? null : placedById.get(node.parentId) ?? null
    return {
      ...node,
      width: TREE_NODE_W,
      height: TREE_NODE_H,
      unlocked: parent === null || parent.checked === true,
      locked: parent !== null && parent.checked !== true && node.checked !== true,
    }
  })
  const edges = []
  for (const node of annotated) {
    const parent = node.parentId === null ? null : placedById.get(node.parentId) ?? null
    const fromX = parent === null ? root.x + root.width : parent.x + TREE_NODE_W
    const fromY = parent === null ? root.y + root.height / 2 : parent.y + TREE_NODE_H / 2
    edges.push({
      id: `${parent === null ? '__root__' : parent.id}->${node.id}`,
      laneIndex: node.laneIndex,
      state: node.checked ? 'done' : node.locked ? 'locked' : 'open',
      path: treeEdgePath(fromX, fromY, node.x, node.y + TREE_NODE_H / 2),
    })
  }
  return { width, height, root, nodes: annotated, lanes: laneBands, edges }
}

export function withToggledNode(doc, nodeId, checked) {
  if (doc === null) return null
  const nodes = doc.nodes.map((node) => (node.id === nodeId ? { ...node, checked } : node))
  const lanes = doc.lanes.map((lane) => {
    const own = nodes.filter((node) => node.lane === lane.index)
    return {
      ...lane,
      completed: own.filter((node) => node.checked).length,
      earned: own.reduce((sum, node) => sum + (node.checked ? node.points : 0), 0),
    }
  })
  return {
    ...doc,
    nodes,
    lanes,
    checkedCount: nodes.filter((node) => node.checked).length,
    earnedPoints: nodes.reduce((sum, node) => sum + (node.checked ? node.points : 0), 0),
  }
}
