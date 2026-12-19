#!/usr/bin/env node
// 跨平台构建脚本：与 scripts/build.sh 等价，避免 Windows 依赖 WSL/Git Bash。
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const output = path.join(root, 'dist', 'output')
const outputResource = path.join(root, 'dist', 'output_resource')
const outputStatic = path.join(root, 'dist', 'output_static')
const outputCapabilities = path.join(root, 'dist', 'output_capabilities')

// 映射平台环境变量到 preset 期望的变量名（与 build.sh 一致）
const env = { ...process.env }
const rawBase = env.CLIENT_BASE_PATH ?? ''
if (rawBase && /^[A-Za-z]:[\\/]/.test(rawBase)) {
  // 绝对路径形式（如 Git Bash 传入的 C:\...）统一改写成 app/<appId>
  env.CLIENT_BASE_PATH = env.MIAODA_APP_ID ? `app/${env.MIAODA_APP_ID}` : ''
} else if (rawBase) {
  env.CLIENT_BASE_PATH = rawBase
} else if (env.MIAODA_APP_ID) {
  env.CLIENT_BASE_PATH = `app/${env.MIAODA_APP_ID}`
} else {
  env.CLIENT_BASE_PATH = ''
}
env.ASSETS_CDN_PATH = env.MIAODA_RESOURCE_CDN_PREFIX || ''
env.STATIC_ASSETS_BASE_URL = env.MIAODA_STATIC_CDN_PREFIX || ''
env.NODE_ENV = env.NODE_ENV || 'production'

const run = (args) => {
  const result = spawnSync(process.execPath, args, { cwd: root, env, stdio: 'inherit' })
  if (result.status !== 0) process.exit(result.status ?? 1)
}

// 清理
fs.rmSync(path.join(root, 'dist'), { recursive: true, force: true })

// 1. Vite 构建 → dist/client/
run([path.join(root, 'scripts', 'build-vite.mjs'), 'standalone', '--outDir', path.join(root, 'dist', 'client'), '--emptyOutDir'])

// 2. public/ 静态资源 + HTML → dist/output/
fs.mkdirSync(output, { recursive: true })
const publicDir = path.join(root, 'public')
if (fs.existsSync(publicDir)) fs.cpSync(publicDir, output, { recursive: true })

// HTML + routes.json（构建产物）覆盖 public 中的同名文件
const clientDir = path.join(root, 'dist', 'client')
for (const name of fs.readdirSync(clientDir)) {
  if (name.endsWith('.html') || name === 'routes.json') {
    fs.cpSync(path.join(clientDir, name), path.join(output, name))
  }
}

// 3. assets/ → dist/output_resource/，并镜像到 output 实现同源访问
const clientAssets = path.join(clientDir, 'assets')
if (fs.existsSync(clientAssets)) {
  fs.mkdirSync(outputResource, { recursive: true })
  fs.cpSync(clientAssets, path.join(outputResource, 'assets'), { recursive: true })
  fs.cpSync(outputResource, output, { recursive: true })
}

// 4. 私有静态资源 → dist/output_static/（排除代码文件）
const sharedStatic = path.join(root, 'shared', 'static')
if (fs.existsSync(sharedStatic)) {
  fs.mkdirSync(outputStatic, { recursive: true })
  fs.cpSync(sharedStatic, outputStatic, { recursive: true })
  const strip = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name)
      if (fs.statSync(p).isDirectory()) { strip(p); continue }
      if (/\.(ts|tsx|js|jsx)$/.test(name)) fs.rmSync(p, { force: true })
    }
  }
  strip(outputStatic)
}

// 5. capability 配置 → dist/output_capabilities/
const sharedCapabilities = path.join(root, 'shared', 'capabilities')
if (fs.existsSync(sharedCapabilities)) {
  fs.mkdirSync(outputCapabilities, { recursive: true })
  fs.cpSync(sharedCapabilities, outputCapabilities, { recursive: true })
}

// 清理中间产物
fs.rmSync(clientDir, { recursive: true, force: true })

// 6. 替换脚手架模板占位符
console.log('→ 替换模板占位符')
const base = env.CLIENT_BASE_PATH || ''
const clientBase = base.startsWith('/') || /^https?:\/\//.test(base) ? base : `/${base}`
const normalizedClientBase = clientBase.endsWith('/') ? clientBase : `${clientBase}/`
const rules = [
  [/\{\{basename\}\}/g, normalizedClientBase],
  [/\{\{appId\}\}/g, env.MIAODA_APP_ID || ''],
  [/\{\{resourceCdnPrefix\}\}/g, env.ASSETS_CDN_PATH || '/'],
  [/\{\{staticAssetsBaseUrl\}\}/g, ''],
  [/\{\{API_BASE\}\}/gi, ''],
]
const walk = (dir) => {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name)
    if (fs.statSync(p).isDirectory()) { walk(p); continue }
    if (!/\.(html|js|json|css|mjs)$/.test(name)) continue
    let s = fs.readFileSync(p, 'utf8')
    let changed = false
    for (const [re, val] of rules) {
      if (re.test(s)) { s = s.replace(re, val); changed = true }
    }
    if (/\{\{[^}]+\}\}/.test(s)) {
      s = s.replace(/\{\{[^}]+\}\}/g, '')
      changed = true
    }
    if (changed) fs.writeFileSync(p, s)
  }
}
walk(output)
console.log('✅ 占位符替换完成')

console.log('Build complete')
console.log('  HTML         → dist/output/')
if (fs.existsSync(outputResource)) console.log('  Resource     → dist/output_resource/')
if (fs.existsSync(outputStatic)) console.log('  Static       → dist/output_static/')
if (fs.existsSync(outputCapabilities)) console.log('  Capabilities → dist/output_capabilities/')
