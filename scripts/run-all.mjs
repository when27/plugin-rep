import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const cmd = process.argv[2]
const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm'

const plugins = ['plugins/plugin-launcher', 'plugins/usage-popup', 'plugins/obsidian-task-sync']

function run(bin, args, cwd = root) {
  const useShell = process.platform === 'win32' && /\.cmd$/i.test(bin)
  const res = spawnSync(bin, args, { cwd, stdio: 'inherit', shell: useShell })
  if (res.error) throw res.error
  if ((res.status ?? 1) !== 0) process.exit(res.status ?? 1)
}

if (cmd === 'build') {
  for (const p of plugins) {
    console.log(`\n=== build ${p} ===`)
    run(npmBin, ['--prefix', p, 'run', 'build'])
  }
} else if (cmd === 'test') {
  console.log('\n=== test presets/architect-preset ===')
  run(process.execPath, ['presets/architect-preset/smoke.test.mjs'])
  for (const p of plugins) {
    console.log(`\n=== test ${p} ===`)
    run(npmBin, ['--prefix', p, 'test'])
  }
} else if (cmd === 'pack') {
  const cacheDir = join(tmpdir(), 'npm-cache-dsh')
  for (const p of plugins) {
    console.log(`\n=== pack ${p} ===`)
    run(npmBin, ['pack', '--cache', cacheDir], join(root, p))
  }
} else {
  console.error('Usage: node scripts/run-all.mjs <build|test|pack>')
  process.exit(2)
}
