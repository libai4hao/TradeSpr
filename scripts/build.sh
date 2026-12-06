#!/bin/bash
set -e

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUTPUT="$ROOT/dist/output"
OUTPUT_RESOURCE="$ROOT/dist/output_resource"
OUTPUT_STATIC="$ROOT/dist/output_static"

# 映射平台环境变量到 preset 期望的变量名
#   MIAODA_APP_ID            → /app/<appId> 作为客户端 base path
#   MIAODA_RESOURCE_CDN_PREFIX → assets (JS/CSS) 的 CDN 前缀
# CLI 注入约定见 miaoda-cli src/services/deploy/modern/atoms/build.ts
if [ -n "${CLIENT_BASE_PATH:-}" ]; then
  msys_root="$(cd / && pwd -W)"
  case "$CLIENT_BASE_PATH" in
    "$msys_root"/*)
      CLIENT_BASE_PATH="${CLIENT_BASE_PATH#"$msys_root"/}"
      ;;
  esac
  export CLIENT_BASE_PATH
elif [ -n "${MIAODA_APP_ID:-}" ]; then
  # 不带前导斜杠，避免 Git Bash 将 /app/... 转换成 Windows 路径。
  export CLIENT_BASE_PATH="app/$MIAODA_APP_ID"
else
  export CLIENT_BASE_PATH=""
fi
export ASSETS_CDN_PATH="${MIAODA_RESOURCE_CDN_PREFIX:-}"
export STATIC_ASSETS_BASE_URL="${MIAODA_STATIC_CDN_PREFIX}"
export NODE_ENV="${NODE_ENV:-production}"

# 清理
rm -rf "$ROOT/dist"

# 1. Vite 构建 → dist/client/（相对于项目根目录输出）
node "$ROOT/scripts/build-vite.mjs" standalone --outDir "$ROOT/dist/client" --emptyOutDir

# 2. public/ 静态资源 + HTML → dist/output/（模型 B：public = 应用根目录，同源 /app/<appId>/*）
mkdir -p "$OUTPUT"
# 2a. public/*：vite copyPublicDir 已把 public/* 平铺进 dist/client，但下面白名单只取
#     *.html/routes.json，其余（favicon / 图片 / 运行时 fetch 的数据文件）会随 dist/client 被删。
#     从源 public/ 补拷到 output/（同源根），让 fetch('/x') / resolveAppUrl('/x') 线上可用。
#     先拷 public、再拷 HTML，保证构建产出的 index.html/routes.json 覆盖 public 里的同名文件（若有）。
if [ -d "$ROOT/public" ]; then
  cp -R "$ROOT/public/." "$OUTPUT/"
fi
# 2b. HTML + routes.json（构建产物）
find "$ROOT/dist/client" -maxdepth 1 \( -name '*.html' -o -name 'routes.json' \) -exec cp {} "$OUTPUT/" \;

# 3. assets/ → dist/output_resource/（JS/CSS/字体，上传到 CDN）
if [ -d "$ROOT/dist/client/assets" ]; then
  mkdir -p "$OUTPUT_RESOURCE"
  cp -r "$ROOT/dist/client/assets" "$OUTPUT_RESOURCE/"
fi
# 新增：将 resources 也复制到 output，实现同源访问
if [ -d "$OUTPUT_RESOURCE" ]; then
  cp -r "$OUTPUT_RESOURCE/." "$OUTPUT/"
fi

# 4. 私有静态资源 → dist/output_static/（排除代码文件）
if [ -d "$ROOT/shared/static" ]; then
  mkdir -p "$OUTPUT_STATIC"
  # 先用 cp 复制所有文件
  cp -R "$ROOT/shared/static/." "$OUTPUT_STATIC/"
  # 再删除不需要的源码文件
  find "$OUTPUT_STATIC" -type f \( -name '*.ts' -o -name '*.tsx' -o -name '*.js' -o -name '*.jsx' \) -delete
fi

# 5. capability 配置 → dist/output_capabilities/
if [ -d "$ROOT/shared/capabilities" ]; then
  mkdir -p "$ROOT/dist/output_capabilities"
  cp -r "$ROOT/shared/capabilities/." "$ROOT/dist/output_capabilities/"
fi

# 清理中间产物
rm -rf "$ROOT/dist/client"

# 6. 替换脚手架模板占位符（跨平台 Node 脚本）
echo "→ 替换模板占位符"
node -e '
const fs = require("fs");
const path = require("path");
const dir = path.resolve("dist/output");
const rawBase = process.env.CLIENT_BASE_PATH || "";
const clientBase = rawBase.startsWith("/") || /^https?:\/\//.test(rawBase)
  ? rawBase
  : `/${rawBase}`;
const normalizedClientBase = clientBase.endsWith("/") ? clientBase : `${clientBase}/`;
const rules = [
  [/\{\{basename\}\}/g, normalizedClientBase],
  [/\{\{appId\}\}/g, process.env.MIAODA_APP_ID || ""],
  [/\{\{resourceCdnPrefix\}\}/g, process.env.ASSETS_CDN_PATH || "/"],
  [/\{\{staticAssetsBaseUrl\}\}/g, ""],
  [/\{\{API_BASE\}\}/gi, ""]
];
function walk(d){
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) { walk(p); continue; }
    if (/\.(html|js|json|css|mjs)$/.test(f)) {
      let s = fs.readFileSync(p, "utf8");
      let changed = false;
      for (const [re, val] of rules) {
        if (re.test(s)) { s = s.replace(re, val); changed = true; }
      }
      // 兜底：任何残留的 {{xxx}} 全部清空
      if (/\{\{[^}]+\}\}/.test(s)) {
        s = s.replace(/\{\{[^}]+\}\}/g, "");
        changed = true;
      }
      if (changed) fs.writeFileSync(p, s);
    }
  }
}
walk(dir);
console.log("✅ 占位符替换完成");
'

echo "Build complete"
echo "  HTML         → dist/output/"
[ -d "$OUTPUT_RESOURCE" ] && echo "  Resource     → dist/output_resource/" || true
[ -d "$OUTPUT_STATIC" ] && echo "  Static       → dist/output_static/" || true
[ -d "$ROOT/dist/output_capabilities" ] && echo "  Capabilities → dist/output_capabilities/" || true
