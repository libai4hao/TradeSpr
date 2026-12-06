#!/usr/bin/env node
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const platform = process.argv[2]
const viteEntry = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js')

if (!['lark', 'standalone'].includes(platform)) {
  console.error('Usage: node scripts/build-vite.mjs <lark|standalone> [vite args...]')
  process.exit(1)
}

const env = { ...process.env, VITE_TARGET_PLATFORM: platform }
if (env.CLIENT_BASE_PATH && /^[A-Za-z]:[\\/]/.test(env.CLIENT_BASE_PATH)) {
  env.CLIENT_BASE_PATH = env.MIAODA_APP_ID ? `app/${env.MIAODA_APP_ID}` : ''
}

const result = spawnSync(
  process.execPath,
  [viteEntry, 'build', ...process.argv.slice(3)],
  {
    cwd: root,
    env,
    stdio: 'inherit',
  },
)

process.exit(result.status ?? 1)
