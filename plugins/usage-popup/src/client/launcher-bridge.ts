// Shared plugin-launcher v1 global registry bridge.
// Keep this contract aligned with `plugins/plugin-launcher/src/index.tsx`.

export const LAUNCHER_REGISTRY_KEY = '__DSH_PLUGIN_LAUNCHER_V1__'

export interface LauncherTool {
  id: string
  label: string
  description?: string
  icon?: unknown
  badge?: string
  order?: number
  onOpen: () => void
}

export function normalizeTool(tool: LauncherTool): LauncherTool {
  if (tool === null || typeof tool !== 'object') {
    throw new TypeError('plugin-launcher: a tool must be an object')
  }
  const id = typeof tool.id === 'string' ? tool.id.trim() : ''
  if (id === '') throw new TypeError('plugin-launcher: tool.id must be a non-empty string')
  if (typeof tool.onOpen !== 'function') {
    throw new TypeError(`plugin-launcher: tool "${id}" needs an onOpen() function`)
  }
  const label = typeof tool.label === 'string' && tool.label.trim() !== '' ? tool.label.trim() : id
  const order = typeof tool.order === 'number' && Number.isFinite(tool.order) ? tool.order : 0
  return { ...tool, id, label, order }
}

export function launcherRegistry(host: any = typeof window === 'undefined' ? {} : window): any {
  const existing = host[LAUNCHER_REGISTRY_KEY]
  if (
    existing !== null &&
    typeof existing === 'object' &&
    existing.version === 1 &&
    typeof existing.register === 'function' &&
    typeof existing.getSnapshot === 'function' &&
    typeof existing.subscribe === 'function'
  ) {
    return existing
  }
  const tools = new Map<string, LauncherTool>()
  const listeners = new Set<() => void>()
  let snapshot: LauncherTool[] = []
  const emit = (): void => {
    snapshot = Array.from(tools.values()).sort((left, right) => {
      const order = (left.order ?? 0) - (right.order ?? 0)
      return order !== 0 ? order : left.label.localeCompare(right.label)
    })
    for (const listener of Array.from(listeners)) {
      try {
        listener()
      } catch {
        /* a broken subscriber must not break registration */
      }
    }
  }
  const registry = {
    version: 1,
    register(tool: LauncherTool) {
      const entry = normalizeTool(tool)
      tools.set(entry.id, entry)
      emit()
      return () => {
        if (tools.get(entry.id) !== entry) return
        tools.delete(entry.id)
        emit()
      }
    },
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    get: (id: string) => tools.get(id) ?? null,
    select(id: string) {
      const tool = tools.get(id)
      if (tool === undefined) return false
      try {
        tool.onOpen()
      } catch (error) {
        try {
          host?.console?.error?.('[plugin-launcher] tool failed to open', error)
        } catch {
          /* ignore consoles that cannot be written */
        }
      }
      return true
    },
  }
  try {
    Object.defineProperty(host, LAUNCHER_REGISTRY_KEY, {
      value: registry,
      configurable: true,
      enumerable: false,
      writable: false,
    })
  } catch {
    host[LAUNCHER_REGISTRY_KEY] = registry
  }
  return registry
}

/** Register this plugin's tool, returning the unregister disposer. */
export function registerLauncherTool(tool: LauncherTool): () => void {
  return launcherRegistry().register(tool)
}
