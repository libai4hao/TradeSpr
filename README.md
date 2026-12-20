# 快速开始

```shell
# 1. 安装依赖（用 bun，速度快）
bun install

# 2. 启动开发服务器
bun run dev

# 生产构建（scripts/build.mjs，纯 Node，跨平台）
bun run build

# 独立部署版本（纯 Node，Windows 可直接跑）
bun run build:standalone

# 飞书/多维表格 APAAS 环境
bun run build:lark

# 单元测试（vitest）
bun run test

# 覆盖率（v8，带最低阈值门禁；HTML 报告输出到 coverage/）
bun run test:coverage

# E2E（Playwright；本地优先使用系统 Chrome，自动构建并启动 4173 预览）
bun run test:e2e

# 完整门禁（Windows 无 bash 时跳过 build，只跑 lint + test；等价于 precommit）
bun run lint && bun run test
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

- 天气默认请求 Open-Meteo 实时数据（内置 6 城坐标优先，其余城市先经 Open-Meteo Geocoding 解析再请求天气）；接口不可用时降级为示例数据。设置 `VITE_WEATHER_SOURCE=mock` 可强制使用示例天气，`VITE_WEATHER_REFRESH_INTERVAL_MINUTES` 控制刷新间隔（默认 30 分钟）。
- 汇率与黄金默认请求真实行情：现价快照用 fawazahmed0/currency-api（jsDelivr CDN）；汇率历史优先 Frankfurter（`api.frankfurter.dev`，ECB 时间序列，一次请求返回区间全部交易日），不可用时回退 currency-api 逐日拉取（并发池上限 6，按日缓存并持久化到 localStorage，切换 Tab / 刷新 / 重叠窗口不重复请求）；黄金 30 天历史为 currency-api 逐日 `xau.usd`（同样带每日缓存与持久化）。接口不可用或 8 秒超时（统一由 `src/lib/fetch-timeout.ts` 控制）时降级为示例数据，并在界面上明确提示；历史缺失日期（上游 404 / 无报价）会在控制台告警并在卡片底部显示缺几天。设置 `VITE_MARKET_SOURCE=mock` 可强制使用示例数据，`VITE_MARKET_REFRESH_INTERVAL_MINUTES` 控制刷新间隔（默认 10 分钟）。涨跌口径统一为所选窗口（汇率 7/30 天、黄金 30 天）的区间首尾变化，页面标注窗口，mock 与真实源同口径。
- 外汇交易（FX 模拟）为本地模拟数据；全站不接入券商，也不构成投资建议。
- Miaoda 子路径部署由 `MIAODA_APP_ID` 生成 `/app/<appId>` 基础路径；独立部署可设置 `CLIENT_BASE_PATH` 覆盖。
- `build:lark` 和 `build:standalone` 均通过 Node 包装脚本运行，可在 Windows、Linux 和 macOS 使用。

## 技术栈

- 前端: React 19 + TypeScript
- 样式: Tailwind CSS v4
- UI 组件: shadcn/ui `import { Button } from "@/components/ui/button";`
- 图标: lucide-react `import { SearchIcon } from "lucide-react";`
- 图表: 轻量 SVG `MiniTrendChart`（纯前端绘制，无外部图表库依赖）
- 动画: framer-motion `import { motion } from "framer-motion";`
- 路由: react-router-dom `import { Link, useNavigate } from "react-router-dom";`

---

## 目录结构

```
src/
├── index.tsx            # 应用入口、Router 与错误边界
├── App.tsx              # 路由配置（仅在 <Routes> 内增删 <Route>）
├── index.css            # 只做 @import（tailwind / 主题 / 字体）
├── tailwind-theme.css   # 主题变量 + @theme inline 注册
├── components/          # 基础 UI 组件（禁止存放业务组件）
│   ├── Layout.tsx       # 全局布局容器（含 <Outlet />）
│   └── ui/              # shadcn/ui 内置组件（仅保留业务引用的 9 个组件，勿修改）
├── config/              # 站点配置（site.ts 品牌名/版本/标题唯一口径；weather.ts / market.ts 数据源与刷新间隔）
├── data/                # 模拟数据（weather / exchange / gold / forex-trading）
├── services/            # 外部接口封装（Open-Meteo 天气 / currency-api 与 Frankfurter 汇率与黄金）
├── pages/               # 页面模块（每个页面一个目录）
│   ├── HomePage/        # 首页：天气 / 汇率 / 黄金 / FX 四模块
│   │   ├── HomePage.tsx        # 页面状态与 Tab 内容装配
│   │   ├── ForexSimulationHost.tsx # FX 状态常驻宿主（切 Tab 不丢状态）
│   │   ├── HomePageChrome.tsx  # 顶栏、页脚、实时时钟与按 Tab 的状态语义
│   │   ├── TimeMachinePanel.tsx # FX 时光机控制舱视图（时钟/倍速/时间线标尺/节点）
│   │   ├── useTimeMachine.ts   # 时光机状态机（模拟时间、进度窗口、启动/暂停/结束）
│   │   ├── simulation-persistence.ts # sessionStorage 快照（刷新恢复）
│   │   ├── time-machine.ts     # 时光机节点配置与纯函数（节点→时间线/模拟时间）
│   │   ├── home-tabs.ts        # 模块 Tab 定义与类型
│   │   ├── home-time.ts        # 模拟时间格式化
│   │   └── sections/           # 各模块与子组件
│   │       └── forex/          # FX 模拟状态机、交易卡、快讯、弹窗、格式化与结算
│   │           ├── useForexSimulation.ts # 对外门面：组合市场/音频/账本三 hook + 开始/重置
│   │           ├── useForexMarket.ts     # 行情快照、统一取价与真实汇率锚点冻结
│   │           ├── useForexAudio.ts      # 背景音乐播放/曲目/音量/氛围提示
│   │           ├── useForexAccount.ts    # 账户、持仓、贷款、新闻、结算与爆仓
│   │           ├── close-position.ts / settle.ts # 平仓与结算账本纯函数
│   │           ├── start-simulation.ts   # 开始模拟的起点决策（纯函数）
│   │           ├── OrderForm.tsx / MusicPanel.tsx # 快速下单与音乐面板子组件
│   │           ├── TradeCard.tsx         # 时间线头卡 + 账户 + 下单 + 持仓/历史/战报
│   │           ├── NewsPanel.tsx / ForexDialogs.tsx
│   │           └── share-card.ts         # 1080×1350 战报分享卡（Canvas）
│   └── NotFoundPage/
├── hooks/               # 自定义 Hooks（useExchangeRates / useGoldMarket / useFxRealRates）
└── lib/                 # 工具函数（cn()、fetch-timeout.ts 统一请求超时等）

public/                  # 静态资源（favicon、图片等，Vite 原样拷贝）
```

> 说明：`vite.config.ts` 只保留 `@` 别名；原脚手架的 `pages/ExamplePage` 与 `@shared` 别名（指向不存在的 `shared/`）已于 2026-12-07 清理。静态资源放 `public/`，模拟数据放 `src/data/`。

---

## 应用入口

- `src/App.tsx` 注册首页（`index`）与 404（`*`）两条路由
- `src/components/Layout.tsx` 提供全局布局与 `<Outlet />`
- `src/index.tsx` 负责 StrictMode、错误边界和基于 Vite `base` 的 Router 配置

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
| 页面专属组件 | `src/pages/<PageName>/sections/`    |
| 自定义 Hooks | `src/hooks/`                        |
| 工具函数     | `src/lib/`                          |
| 模拟数据     | `src/data/`                         |
| 接口封装     | `src/services/`                     |
| 静态图片     | `public/`                           |

---

## 导入路径

```typescript
// @/ 别名 → src/
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
```

> `@shared` 别名已随脚手架清理移除，只用 `@/`。

---

## 路由配置

- 新增页面需在 `src/App.tsx` 的 `<Routes>` 内注册 `<Route>`
- `BrowserRouter` 已在 `index.tsx` 中配置，`App.tsx` 中**禁止**再包裹 Router

---

## 主题变量

主题色定义在 `src/tailwind-theme.css`（`:root` CSS 变量 + `@theme inline` 注册到 Tailwind），`src/index.css` 只负责 `@import` 汇总。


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
