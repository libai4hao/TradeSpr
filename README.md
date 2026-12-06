# 快速开始

```shell
# 1. 安装依赖（用 bun，速度快）
bun install

# 2. 启动开发服务器
bun run dev

# 普通构建（走 scripts/build.sh）
bun run build

# 飞书/多维表格 APAAS 环境
bun run build:lark

# 独立部署版本
bun run build:standalone

# 单元测试
bun test

# 完整门禁
bun run lint && bun test && bun run build
```

一条龙命令

```shell
# 本地开发
bun install && bun run dev

# 本地测生产包
bun run build && cd dist/output && bunx serve .
```

本地验证

http://localhost:18001/

# 项目技术规范

## 数据与部署说明

- 天气默认请求 Open-Meteo 实时数据；接口不可用时降级为示例数据。设置 `VITE_WEATHER_SOURCE=mock` 可强制使用示例天气。
- 汇率、黄金和外汇交易均为本地模拟数据，不接入券商，也不构成投资建议。
- Miaoda 子路径部署由 `MIAODA_APP_ID` 生成 `/app/<appId>` 基础路径；独立部署可设置 `CLIENT_BASE_PATH` 覆盖。
- `build:lark` 和 `build:standalone` 均通过 Node 包装脚本运行，可在 Windows、Linux 和 macOS 使用。

## 技术栈

- 前端: React 19 + TypeScript
- 样式: Tailwind CSS v4
- UI 组件: shadcn/ui `import { Button } from "@/components/ui/button";`
- 图标: lucide-react `import { SearchIcon } from "lucide-react";`
- 图表: echarts-for-react `import ReactECharts from "echarts-for-react";`
- 动画: framer-motion `import { motion } from "framer-motion";`
- 路由: react-router-dom `import { Link, useNavigate } from "react-router-dom";`

---

## 目录结构

```
src/
├── index.tsx            # 应用入口、Router 与错误边界
├── App.tsx              # 路由配置（仅在 <Routes> 内增删 <Route>）
├── index.css            # 全局样式 + 主题变量
├── components/          # 基础 UI 组件（禁止存放业务组件）
│   ├── Layout.tsx       # 全局布局容器（含 <Outlet />）
│   └── ui/              # shadcn/ui 内置组件（勿修改）
├── pages/               # 页面模块（每个页面一个目录）
│   ├── <PageName>/      # 页面目录示例
│   │   ├── PageName.tsx        # 页面入口文件与目录同名
│   │   └── components/         # 页面专属组件
│   └── NotFoundPage/
│       └── NotFoundPage.tsx
├── hooks/               # 自定义 Hooks
└── lib/                 # 工具函数（cn() 等）

shared/
└── static/              # 静态资源
    ├── data/            # 数据文件（JSON）
    └── images/          # 图片资源
```

---

## 应用入口

- `src/App.tsx` 注册首页、模拟交易页与 404 页面
- `src/components/Layout.tsx` 提供全局布局与 `<Outlet />`
- `src/index.tsx` 负责 Provider、错误边界和基于 Vite `base` 的 Router 配置

---

## 组件修改约束

| 文件                  | 原因                                 |
| --------------------- | ------------------------------------ |
| `src/components/ui/*` | shadcn/ui 内置组件，版本锁定         |

---

## 文件放置规则


| 内容类型     | 放置位置                            |
| ------------ | ----------------------------------- |
| 新页面       | `src/pages/<PageName>/PageName.tsx` |
| 页面专属组件 | `src/pages/<PageName>/components/`  |
| 自定义 Hooks | `src/hooks/`                        |
| 工具函数     | `src/lib/`                          |
| 静态数据文件 | `shared/static/data/`               |
| 静态图片     | `shared/static/images/`             |

---

## 导入路径

```typescript
// @/ 别名 → src/
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";

// @shared/ 别名 → shared/
import heroImage from "@shared/static/images/hero.png";
import configData from "@shared/static/config.json";
```

---

## 路由配置

- 新增页面需在 `src/App.tsx` 的 `<Routes>` 内注册 `<Route>`
- `BrowserRouter` 已在 `index.tsx` 中配置，`app.tsx` 中**禁止**再包裹 Router

---

## 主题变量

主题色定义在 `src/index.css`，通过 `:root` CSS 变量 + `@theme inline` 注册到 Tailwind。


| 用途     | Tailwind 类                   | CSS 变量                  |
| -------- | ----------------------------- | ------------------------- |
| 页面背景 | `bg-background`               | `--background`            |
| 主文本   | `text-foreground`             | `--foreground`            |
| 卡片背景 | `bg-card`                     | `--card`                  |
| 次要文本 | `text-muted-foreground`       | `--muted-foreground`      |
| 主色     | `bg-primary` / `text-primary` | `--primary`               |
| 强调色   | `bg-accent`                   | `--accent`                |
| 边框     | `border-border`               | `--border`                |
| 危险色   | `text-destructive`            | `--destructive`           |
| 图表色   | `bg-chart-1` ~ `bg-chart-5`   | `--chart-1` ~ `--chart-5` |

HSL 格式使用**空格分隔**：`--primary: hsl(150 60% 40%);`
