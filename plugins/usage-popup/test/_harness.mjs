import { mkdtemp, readFile, readdir, rm, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ts from 'typescript'
import { buildClientFactoryBody } from '../scripts/build.mjs'

const here = dirname(fileURLToPath(import.meta.url))
export const pluginRoot = dirname(here)

/** Transpile `src/host.ts` and `src/host/*.ts` into an isolated temp directory. */
export async function buildHostSources() {
  const buildDir = await mkdtemp(join(tmpdir(), 'usage-popup-host-build-'))
  await mkdir(join(buildDir, 'host'), { recursive: true })
  const compile = async (sourcePath, outPath) => {
    const source = await readFile(sourcePath, 'utf8')
    const compiled = ts.transpileModule(source, {
      fileName: sourcePath,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        sourceMap: false,
      },
    })
    await writeFile(outPath, compiled.outputText, 'utf8')
  }
  await compile(join(pluginRoot, 'src', 'host.ts'), join(buildDir, 'host.js'))
  for (const name of await readdir(join(pluginRoot, 'src', 'host'))) {
    if (!name.endsWith('.ts')) continue
    await compile(join(pluginRoot, 'src', 'host', name), join(buildDir, 'host', name.replace(/\.ts$/, '.js')))
  }
  return {
    dir: buildDir,
    moduleUrl: (relative) => pathToFileURL(join(buildDir, relative)).href,
    cleanup: () => rm(buildDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }),
  }
}

/**
 * Evaluate the multi-file client bundle in memory with browser/React stubs.
 * Mirrors the DSH `window.__ModuleLoader__` factory contract.
 */
export async function loadClientModule(options = {}) {
  const store = new Map()
  const localStorageStub = {
    get length() {
      return store.size
    },
    key(index) {
      return Array.from(store.keys())[index] ?? null
    },
    getItem(key) {
      return store.has(key) ? store.get(key) : null
    },
    setItem(key, value) {
      store.set(key, String(value))
    },
    removeItem(key) {
      store.delete(key)
    },
    clear() {
      store.clear()
    },
  }

  const windowStub = {
    innerWidth: 1440,
    innerHeight: 900,
    localStorage: localStorageStub,
    btoa: (value) => Buffer.from(String(value), 'binary').toString('base64'),
    atob: (value) => Buffer.from(String(value), 'base64').toString('binary'),
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {},
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    cancelAnimationFrame() {},
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    confirm: () => false,
    ...(options.window ?? {}),
  }

  const documentStub = {
    documentElement: { tagName: 'HTML', hasAttribute: () => false },
    body: { tagName: 'BODY' },
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {},
    visibilityState: 'visible',
    ...(options.document ?? {}),
  }

  class BroadcastChannelStub {
    postMessage() {}
    addEventListener() {}
    removeEventListener() {}
    close() {}
  }

  const fetchStub = options.fetch ?? (() => Promise.reject(new Error('no network in tests')))
  const navigatorStub = { userAgent: 'usage-popup-test', ...(options.navigator ?? {}) }

  const reactStub = {
    Fragment: Symbol('Fragment'),
    createElement: (type, props, ...children) => ({ type, props, children }),
    memo: (component) => component,
    useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
    useEffect() {},
    useLayoutEffect() {},
    useMemo: (fn) => fn(),
    useRef: (initial) => ({ current: initial }),
    useCallback: (fn) => fn,
    useSyncExternalStore: (_sub, getSnapshot) => getSnapshot(),
  }
  const jsxRuntimeStub = {
    Fragment: Symbol('Fragment'),
    jsx: (type, props) => ({ type, props }),
    jsxs: (type, props) => ({ type, props }),
    jsxDEV: (type, props) => ({ type, props }),
  }
  const reactDomStub = {
    createPortal: (node) => node,
  }

  const factoryBody = await buildClientFactoryBody()
  const evaluate = new Function(
    'hostRequire',
    'window',
    'document',
    'localStorage',
    'BroadcastChannel',
    'fetch',
    'navigator',
    factoryBody,
  )
  const plugin = evaluate(
    (specifier) => {
      if (specifier === 'react') return reactStub
      if (specifier === 'react/jsx-runtime') return jsxRuntimeStub
      if (specifier === 'react-dom') return reactDomStub
      throw new Error(`unexpected require("${specifier}")`)
    },
    windowStub,
    documentStub,
    localStorageStub,
    BroadcastChannelStub,
    fetchStub,
    navigatorStub,
  )

  return { plugin, store, localStorageStub, windowStub, documentStub }
}
