// Build both halves of the plugin:
//   dist/client.js - web client bundle in the DSH client-module loader format
//                    (window.__ModuleLoader__.load factory receiving `require`)
//   dist/index.js  - ESM host entry
//   dist/host/*.js - ESM host modules (store/collector/transport/route)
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
const clientSourcePath = join(srcDir, 'index.tsx')
const clientSubdir = join(srcDir, 'client')
const hostSourcePath = join(srcDir, 'host.ts')
const hostDir = join(srcDir, 'host')
const outDir = join(root, 'dist')
const hostOutDir = join(outDir, 'host')

export function transpile(sourcePath, source, moduleKind, jsx) {
  const compiled = ts.transpileModule(source, {
    fileName: sourcePath,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: moduleKind,
      moduleResolution: ts.ModuleResolutionKind.Node10,
      ...(jsx === undefined ? {} : { jsx }),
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
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
      out.push(full)
    }
  }
  return out
}

function moduleIdFor(filePath) {
  const rel = relative(srcDir, filePath).replace(/\\/g, '/').replace(/\.(tsx?|jsx?)$/, '')
  return `./${rel}`
}

export async function buildClientFactoryBody() {
  const files = [clientSourcePath, ...(await collectClientFiles(clientSubdir))]
  files.sort((a, b) => a.localeCompare(b))
  const entries = []
  for (const file of files) {
    const source = await readFile(file, 'utf8')
    const code = transpile(file, source, ts.ModuleKind.CommonJS, ts.JsxEmit.ReactJSX)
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
  return `var __modules = {\n${entries.join(',\n')}\n  };\n  var __cache = Object.create(null);\n  function __resolve(baseDir, spec) {\n    var joined = posixJoin(baseDir, spec).replace(/\\.(tsx?|jsx?)$/, '');\n    if (__modules[joined]) return joined;\n    if (__modules[joined + '/index']) return joined + '/index';\n    throw new Error('Cannot find bundled module: ' + spec + ' from ' + baseDir);\n  }\n  function posixJoin(base, rel) {\n    var parts = (base === '.' ? [] : base.replace(/^\\.\\//, '').split('/')).concat(rel.split('/'));\n    var out = [];\n    for (var i = 0; i < parts.length; i++) {\n      var p = parts[i];\n      if (!p || p === '.') continue;\n      if (p === '..') out.pop();\n      else out.push(p);\n    }\n    return './' + out.join('/');\n  }\n  function __load(id) {\n    if (__cache[id]) return __cache[id].exports;\n    var entry = __modules[id];\n    var mod = { exports: {} };\n    Object.defineProperty(mod.exports, Symbol.toStringTag, { value: 'Module' });\n    __cache[id] = mod;\n    var localRequire = function (spec) {\n      if (spec.startsWith('./') || spec.startsWith('../')) return __load(__resolve(entry.dir, spec));\n      return hostRequire(spec);\n    };\n    entry.fn(localRequire, mod, mod.exports);\n    return mod.exports;\n  }\n  return __load('./index');`
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
  if (!existsSync(clientSourcePath)) throw new Error(`missing client source: ${clientSourcePath}`)
  if (!existsSync(hostSourcePath)) throw new Error(`missing host source: ${hostSourcePath}`)

  const factoryBody = await buildClientFactoryBody()
  const clientBundle = `window.__ModuleLoader__.load({
  id: ${JSON.stringify(manifest.name)},
  factory: (hostRequire) => {
  ${factoryBody}
  },
});
`

  const hostModules = []
  if (existsSync(hostDir)) {
    for (const entry of await readdir(hostDir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.ts')) continue
      const sourcePath = join(hostDir, entry.name)
      hostModules.push({
        output: join(hostOutDir, entry.name.replace(/\.ts$/, '.js')),
        code: transpile(sourcePath, await readFile(sourcePath, 'utf8'), ts.ModuleKind.ESNext),
      })
    }
  }
  hostModules.sort((a, b) => a.output.localeCompare(b.output))

  const hostSource = await readFile(hostSourcePath, 'utf8')
  const hostEntry = transpile(hostSourcePath, hostSource, ts.ModuleKind.ESNext)

  await rm(hostOutDir, { recursive: true, force: true })
  await mkdir(hostOutDir, { recursive: true })
  await writeFile(join(outDir, 'client.js'), clientBundle, 'utf8')
  await writeFile(join(outDir, 'index.js'), `${hostEntry}\n`, 'utf8')
  for (const module of hostModules) {
    await writeFile(module.output, `${module.code}\n`, 'utf8')
  }

  console.log(`built dist/index.js, dist/client.js and ${hostModules.length} host module(s)`)
}
