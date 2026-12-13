// Build both halves of obsidian-task-sync:
//   dist/client.js - web client bundle in the DSH client-module loader format
//   dist/index.js  - ESM host entry
//   dist/host/*.js - ESM host helper modules
//
// Usage: npm run build

import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join, posix, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const srcDir = join(root, 'src')
const clientSourcePath = join(srcDir, 'client.tsx')
const clientSubdir = join(srcDir, 'client')
const hostPath = join(srcDir, 'host.js')
const hostDir = join(srcDir, 'host')
const outDir = join(root, 'dist')
const hostOutDir = join(outDir, 'host')

function transpile(sourcePath, source) {
  const compiled = ts.transpileModule(source, {
    fileName: sourcePath,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      moduleResolution: ts.ModuleResolutionKind.Node10,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
      sourceMap: false,
      removeComments: false,
      newLine: ts.NewLineKind.LineFeed,
    },
    reportDiagnostics: true,
  })
  const errors = (compiled.diagnostics ?? []).filter(
    (diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error,
  )
  if (errors.length > 0) {
    const formatHost = {
      getCanonicalFileName: (fileName) => fileName,
      getCurrentDirectory: () => root,
      getNewLine: () => '\n',
    }
    throw new Error(ts.formatDiagnostics(errors, formatHost))
  }
  return compiled.outputText.replace(/\r\n/g, '\n').trimEnd()
}

async function collectClientFiles(dir) {
  const out = []
  if (!existsSync(dir)) return out
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      out.push(...(await collectClientFiles(full)))
    } else if (entry.isFile() && /\.(ts|tsx|css)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
      out.push(full)
    }
  }
  return out
}

function moduleIdFor(filePath) {
  if (filePath.endsWith('.css')) {
    return `./${relative(srcDir, filePath).replace(/\\/g, '/').replace(/\.css$/, '')}`
  }
  return `./${relative(srcDir, filePath).replace(/\\/g, '/').replace(/\.(tsx?|jsx?)$/, '')}`
}

async function buildClientFactoryBody() {
  const files = [clientSourcePath, ...(await collectClientFiles(clientSubdir))]
  files.sort((a, b) => a.localeCompare(b))
  const entries = []
  for (const file of files) {
    const source = await readFile(file, 'utf8')
    const code = file.endsWith('.css')
      ? // `__esModule` is required: the transpiled `import CSS from './x.css'` goes
        // through `__importDefault`, which would otherwise wrap this object again
        // and hand React `{ default: '...' }` as the <style> child — a render
        // crash that the Harness slot error boundary silently swallows, so the
        // widget simply never appears.
        `module.exports = { __esModule: true, default: ${JSON.stringify(source.replace(/\r\n/g, '\n'))} };`
      : transpile(file, source)
    const id = moduleIdFor(file)
    const dir = posix.dirname(id)
    const indented = code
      .split('\n')
      .map((line) => (line === '' ? line : `      ${line}`))
      .join('\n')
    entries.push(
      `    ${JSON.stringify(id)}: { dir: ${JSON.stringify(dir)}, fn: function (require, module, exports) {\n${indented}\n    } }`,
    )
  }
  return `var __modules = {\n${entries.join(',\n')}\n  };\n  var __cache = Object.create(null);\n  function __resolve(baseDir, spec) {\n    var joined = posixJoin(baseDir, spec).replace(/\\.(tsx?|jsx?|css)$/, '');\n    if (__modules[joined]) return joined;\n    if (__modules[joined + '/index']) return joined + '/index';\n    throw new Error('Cannot find bundled module: ' + spec + ' from ' + baseDir);\n  }\n  function posixJoin(base, rel) {\n    var parts = (base === '.' ? [] : base.replace(/^\\.\\//, '').split('/')).concat(rel.split('/'));\n    var out = [];\n    for (var i = 0; i < parts.length; i++) {\n      var p = parts[i];\n      if (!p || p === '.') continue;\n      if (p === '..') out.pop();\n      else out.push(p);\n    }\n    return './' + out.join('/');\n  }\n  function __load(id) {\n    if (__cache[id]) return __cache[id].exports;\n    var entry = __modules[id];\n    var mod = { exports: {} };\n    Object.defineProperty(mod.exports, Symbol.toStringTag, { value: 'Module' });\n    __cache[id] = mod;\n    var localRequire = function (spec) {\n      if (spec.startsWith('./') || spec.startsWith('../')) return __load(__resolve(entry.dir, spec));\n      return hostRequire(spec);\n    };\n    entry.fn(localRequire, mod, mod.exports);\n    return mod.exports;\n  }\n  return __load('./client');`
}

const [hostSource, manifestText, factoryBody] = await Promise.all([
  readFile(hostPath, 'utf8'),
  readFile(join(root, 'package.json'), 'utf8'),
  buildClientFactoryBody(),
])
const manifest = JSON.parse(manifestText)

const clientBundle = `window.__ModuleLoader__.load({
  id: ${JSON.stringify(manifest.name)},
  factory: (hostRequire) => {
  ${factoryBody}
  },
});
`

const hostHelpers = []
if (existsSync(hostDir)) {
  for (const entry of await readdir(hostDir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.js')) continue
    hostHelpers.push({
      output: join(hostOutDir, entry.name),
      code: await readFile(join(hostDir, entry.name), 'utf8'),
    })
  }
}

await rm(hostOutDir, { recursive: true, force: true })
await mkdir(hostOutDir, { recursive: true })
await writeFile(join(outDir, 'client.js'), clientBundle, 'utf8')
await writeFile(join(outDir, 'index.js'), hostSource, 'utf8')
for (const helper of hostHelpers) {
  await writeFile(helper.output, helper.code, 'utf8')
}
console.log(`built dist/index.js, dist/client.js and ${hostHelpers.length} host module(s)`)
