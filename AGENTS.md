# 股真人 - 需求拆解文档

## 产品概述

- **产品类型**: 轻量数据查询工具站
- **场景类型**: <scene_type>prototype-app</scene_type>
- **目标用户**: 个人用户，需要快速查询天气、汇率、黄金价格等实时数据
- **核心价值**: 在同一页面集中展示天气、汇率、黄金三大类实时数据，一站式快速查询，无需切换多个网站
- **界面语言**: 中文
- **主题偏好**: 浅色
- **导航模式**: 单页 + 胶囊 Tab 切换（天气 / 汇率 / 黄金 / FX 模拟 四个模块）
- **导航布局**: 单层顶栏内联（品牌 + 胶囊 Tab + 实时时钟 + 运行状态），无二级导航

---

## 页面结构总览

> **说明**：三个数据模块合并在同一页面，用户目标是"快速查询实时数据"，属于同一任务流，不拆分多页。

**页面文件**: `src/pages/HomePage/HomePage.tsx`（四个模块以 Tab 分节，同页切换不换路由）

| 区域 | 说明 |
|-----|------|
| 顶部单层顶栏 | 品牌「股真人」+ 胶囊 Tab 导航 + 实时时钟 + 运行状态点，行高 56/64px，无全局刷新按钮 |
| 天气查询模块 | 城市搜索输入 + 实时天气卡片（气温、状况、湿度、风速、AQI、5 天预报），可折叠 |
| 汇率查询模块 | 双下拉货币选择器 + 当前汇率大卡 + 6 个常用货币对卡片 |
| 黄金价格模块 | 黑金概览条 + 4 张金价卡片（现货 / 人民币 / T+D / 纸黄金） |
| FX 模拟模块 | 时光机控制舱（局部暗色）+ 时间线卡 + 交易卡 + 市场快讯 |

---

## 页面布局建议

- **布局模式**: 单层顶栏 + 胶囊 Tab 切换内容区 —— 天气 / 汇率 / 黄金 / FX 模拟四模块按 Tab 切换（默认激活 FX 模拟 Tab），模块内部为卡片式布局
- **视觉重心**: 数据结果 —— 四个模块均以数据展示为核心，查询/交易控件集成在各自卡片顶部，首屏即可看到当前 Tab 默认数据
- **结果承载区**: 各模块以数据卡片网格展示结果；默认激活 FX 模拟 Tab（未开始模拟时展示账户与交易面板），天气模块默认城市为上海（切换到天气 Tab 后加载），各 Tab 按需挂载并加载对应模块数据

---

## 数据来源声明

| 数据/操作 | 来源类型 | 实现要求 | 兜底 |
|---|---|---|---|
| 实时天气数据 | real-api | Open-Meteo（`src/services/weather*`），按城市经纬度请求当前天气 + 5 天预报（内置 6 个热门城市坐标优先命中并缓存；其余城市先走 Open-Meteo Geocoding 解析坐标再请求）；定位需用户手动点击后才请求；全部请求 8s 超时，失败时界面明确提示并回退模拟数据 | ✅ 请求失败或查无该城市时降级 `src/data/weather.ts` 的 mock |
| 实时汇率数据 | real-api | fawazahmed0/currency-api（jsDelivr CDN，`src/services/market.ts`），CNY 基准 8 币种快照统一归一化为「1 单位货币兑 CNY」，货币对由快照换算；历史优先 Frankfurter（ECB，`api.frankfurter.dev`）一次请求返回区间时间序列（仅工作日），不可用时回退 currency-api 逐日全量（并发池 + 按日缓存并持久化 localStorage）；涨跌为近 N 日（7/30 天）区间首尾并标注窗口，mock 与真实源同口径 | ✅ 请求失败降级 `src/data/exchange.ts` 的 mock（基准汇率对齐真实量级） |
| 黄金价格数据 | real-api | 同上（`xau` 币种）：XAU/USD、XAU/CNY 换算现货与人民币金价，T+D / 纸黄金按固定溢价系数派生并标记为**估算**（UI 带「估算」角标，副标题「真实现货 · 国内品类为估算」）；30 天现货历史逐日拉取 `xau.usd`（带缓存与缺日提示），涨跌为 30 日区间首尾并标注「30日」；全部请求 8s 超时 | ✅ 请求失败降级 `src/data/gold.ts` 的 mock（基准价对齐真实量级，mock 涨跌同为 30 日区间口径） |
| FX 行情 | demo-mock | `src/data/forex-trading.ts` 基准价线性插值 + 时间线波动率 | 本身为 mock |

> **说明**: 天气、汇率、黄金已接真实 API（失联降级 mock），FX 仍为 demo-mock（基于真实历史汇率水平线性插值 + 时间线波动率）。数据源与刷新间隔可经 `VITE_MARKET_SOURCE` / `VITE_MARKET_REFRESH_INTERVAL_MINUTES` 配置（见 `.env.example`）。所有外部 fetch 统一走 `src/lib/fetch-timeout.ts` 的 `withTimeout`（默认 8000ms），历史缺失日期（上游 404 / 无报价）会在控制台告警并在卡片底部显式提示。

---

## 功能列表

- **页面/区块**: 顶部单层顶栏
  - **页面目标**: 品牌识别 + 模块快速切换 + 全局状态可见
  - **功能点**:
    - 站点名称与一句话定位展示
    - 胶囊 Tab 切换（键盘可见 focus ring，`aria-selected`）
    - 实时时钟（本地时间 HH:MM + 日期，仅 md 及以上屏宽显示）
    - 运行状态点（未开始模拟时显示「行情日更」，不标「实时数据」 / FX 模拟运行中）
    - 无全局刷新按钮：各模块自带刷新入口，天气依赖 API 返回时间戳

- **页面/区块**: 天气查询模块
  - **页面目标**: 用户可查询任意城市的实时天气信息（内置 6 城免地理编码，其余城市经 Open-Meteo Geocoding 解析坐标）
  - **功能点**:
    - 城市搜索：输入城市名称，回车或点击搜索按钮查询天气
    - 天气概览卡片：展示当前城市气温、天气状况（晴/雨/多云等图标化展示）
    - 详细指标展示：湿度、风速、风向、体感温度等辅助指标以小卡片网格展示
    - 常用城市快捷切换：提供北京/上海/广州/深圳/杭州/成都 6 个热门城市快捷标签，点击直接切换

- **页面/区块**: 汇率查询模块
  - **页面目标**: 用户可查询常用货币对之间的实时汇率
  - **功能点**:
    - 常用货币对列表：以卡片列表形式展示美元/人民币、欧元/人民币、日元/人民币、英镑/人民币、港币/人民币等汇率
    - 货币对自定义选择：提供两个下拉选择器，用户可自选货币对查询汇率
    - 汇率涨跌标识：每个货币对显示涨跌方向（↑/↓）、涨跌额与涨跌幅，并标注窗口（如「近7日」「近30日」），**涨红跌绿**（全站统一，见第 9 节契约）
    - 更新时间展示：显示汇率数据的更新时间；真实源失败回退模拟数据时显式提示；历史缺失日期提示缺几天
    - 涨跌同源：汇率 / 黄金 / FX 新闻影响标识三处共用一套涨跌色语义

- **页面/区块**: 黄金价格模块
  - **页面目标**: 用户可查询多种黄金品类的实时价格
  - **功能点**:
    - 多品类金价展示：国际现货黄金（美元/盎司）、人民币计价金价（元/克）、黄金T+D、纸黄金等价格卡片
    - 涨跌趋势标识：每个品类显示当前价格、涨跌额、涨跌幅，以颜色区分涨跌（涨红跌绿）；真实源与 mock 均为「30 日区间」首尾口径，徽章与涨跌额文案明确标注「30日」
    - 估算与来源标注：真实源副标题为「真实现货 · 国内品类为估算」，黄金 T+D / 纸黄金卡片带「估算」角标
    - 补充指标展示：开盘/最高/最低仅在数据存在时（mock）展示，真实源无 OHLC 时整行隐藏，不留 `--` 占位
    - 更新时间展示：显示金价数据的更新时间；真实源失败回退模拟数据时显式提示；历史缺失日期提示缺几天

-------

<scene_type>prototype-app</scene_type>

# UI 设计指南

## 1. 设计推导依据

- **参考意图**: Free —— 无参考材料，从产品语义与使用场景自主设计
- **核心情绪 / 应用类型**: 个人轻量数据查询工具，冷静、清晰、随手可用
- **独特记忆点**: 顶部品牌区用细金线 + 暖橙点组成「价格牌」识别，天气/汇率/黄金三个查询模块各用一枚细线 icon 与数字对位排布，数据大、标签小、查询入口统一在卡片顶部

## 2. Art Direction

- **方向名**: 轻量价格牌
- **Design Style**: Swiss Minimalist + Soft Blocks —— 数据密度适中、信息层级清晰，圆角柔化避免冰冷金融感
- **DNA 参数**: 圆角 `rounded-xl` / 阴影 `shadow-sm` / 间距 `space-y-4`（模块间）与 `p-6`（shadcn Card 默认内边距，紧凑区 `py-3 px-4`）/ 字体方向 无衬线+等宽数字 / 装饰手法 细金线分隔、点状状态指示、卡片顶部 1px 高光
- **应用类型**: Tool —— 单层顶栏 + 四模块 Tab 内容区（天气 / 汇率 / 黄金 / FX 模拟），默认首屏展示 FX 模拟 Tab

## 3. Color System

**色彩关系**: 暖白背景 + 米白卡片 + 墨青主文字 + 暖橙主交互 + 金棕强调 + 浅灰边界
**配色设计理由**: 暖橙对应金价与汇率的「市场温度」，墨青提供冷静可读的正文基底，金棕点缀黄金模块的识别度；整体低饱和，长时间查看不刺眼
**主色推导**: 从「黄金 + 实时数据」语义出发，选取暖橙作为 primary，既关联金价也传递实时更新的活跃感，避免直接用金色导致界面廉价
**使用比例**: 65% 中性 / 25% 辅助 / 10% primary；primary 仅用于主按钮、当前 tab、实时数字高亮，不与 icon 边框、链接、图表全部共用

| 角色 | CSS 变量 | Tailwind Class | HSL 值 | 设计说明 |
|---|---|---|---|---|
| bg | `--background` | `bg-background` | hsl(36 33% 97%) | 暖纸白页面背景 |
| card | `--card` | `bg-card` | hsl(0 0% 100%) | 纯白卡片承载查询与结果 |
| text | `--foreground` | `text-foreground` | hsl(210 24% 16%) | 深墨青标题与正文 |
| textMuted | `--muted-foreground` | `text-muted-foreground` | hsl(215 12% 45%) | 次级说明、标签、单位 |
| primary | `--primary` | `bg-primary` / `text-primary` | hsl(24 90% 55%) | 暖橙主交互与关键数字 |
| primaryForeground | `--primary-foreground` | `text-primary-foreground` | hsl(30 100% 98%) | 主按钮上的文字 |
| accent | `--accent` | `bg-accent` | hsl(36 40% 94%) | hover 浅底、选中态、骨架屏 |
| accentForeground | `--accent-foreground` | `text-accent-foreground` | hsl(24 70% 35%) | accent 上的文字与图标 |
| border | `--border` | `border-border` | hsl(30 15% 88%) | 卡片、输入框、分隔线 |

**语义色提示**: 浅色基底定义在 `src/tailwind-theme.css` 的 `:root`：成功 `--success: hsl(130 54% 42%)`、警告 `--warning: hsl(26 90% 49%)`、危险 `--destructive: hsl(0 84% 60%)`、信息 `--info: hsl(221 83% 53%)`；只提供主色 + `-foreground`，**没有** `-bg / -border` 派生变量，需要浅底时用 `bg-success/10` + `border-success/30` 这类透明度组合，不要编造 token。`--primary-border` 等派生描边由 `hsl(from var(--语义色) …)` 计算，并在 `.fx-cockpit` / `.fx-surface` 内**重新声明一次**（custom property 的 `var()` 在 `:root` 就已解析，不重声明会沿用浅色值）。FX 控制舱内四个语义色整体改写过（`--success 152 62% 46%`、`--warning 38 92% 58%`、`--destructive 0 72% 60%`、`--primary 187 85% 53%`），写样式时按作用域取值。

**涨跌色（全站契约，优先级高于模块习惯）**: **涨 = 红、跌 = 绿**，三处必须同源——汇率模块、黄金模块、FX 市场快讯影响标识。历史上汇率曾用「涨绿跌红」，已统一为涨红跌绿；不得在任一模块单独反转。

## 4. 字体与节奏

- **font-display**: Space Grotesk —— 几何感强，数字造型干净，适合价格与数据展示
- **font-body**: Noto Sans SC —— 中文正文清晰可读，与 Space Grotesk 气质兼容
- **font-mono**: 显式字栈（SF Mono / JetBrains Mono / Menlo / Consolas / 等宽回退），用于时钟、价格、涨跌额等所有 `tabular-nums` 数字，**不得自引用变量导致回落到浏览器默认等宽**
- **字号**: H1 text-3xl ~ text-4xl；H2 text-xl ~ text-2xl；body text-base；数据大字 text-3xl ~ text-4xl tracking-tight；muted text-sm
- **圆角**: 大 `rounded-xl`（shadcn Card 默认）—— 柔化金融冷感，保持工具利落；胶囊控件用 `rounded-full`，小按钮用 `rounded-md`

## 5. 全局布局契约

- **Reference Layout Use**: 按需求结构推导
- **Page / Section Order**: 单层顶栏(品牌 + 胶囊 Tab + 时钟 + 状态) → 当前 Tab 内容区(天气 / 汇率 / 黄金 / FX) → 底部轻量说明
- **Standard Content Zone**: Tool `max-w-5xl` + `mx-auto`，大屏逐级放宽 `xl:max-w-7xl 2xl:max-w-[1440px]`
- **Shell / Frame Alignment**: 同宽 —— 内容区与顶栏内容同宽对齐
- **Padding & Rhythm**: 页面 `px-4 md:px-6 py-6 md:py-8`，模块间距 `space-y-4`，卡片沿用 shadcn Card 默认 `p-6`（信息条等紧凑区 `py-3 px-4`）
- **Full-bleed Zones**: 无全宽区块，整体受内容区约束
- **Local Narrowing**: 查询输入区宽度由卡片内 grid 控制，不额外收窄
- **Overflow Strategy**: 汇率列表、多城市天气结果使用 `overflow-x-auto` 或网格换行
- **Flexibility Boundary**: 移动端四模块内容改为单列堆叠，卡片内边距可微调至 `p-4`；全局 max-w、圆角、主色、阴影语言不变

## 6. 视觉与动效

- **装饰**: 细金线分隔、点状实时状态、模块顶部细线 icon
- **阴影/边界**: 轻 —— `shadow-sm` + 1px 边框，卡片不堆重阴影
- **动效**: 克制 —— hover 用 accent 底色微过渡，数字更新用 200ms 淡入，加载态用骨架屏与呼吸点

## 7. 组件原则

- 查询输入框 + 查询按钮组合为卡片顶部统一形态，天气/汇率/黄金三个查询模块保持一致
- 数字结果采用大号等宽字体 + 小号单位/标签组合，主数字与 primary 色关联「上涨/活跃」语义
- 卡片 Default / Hover / Loading / Error 四态齐全；Error 用边框 + 图标 + 文字三重表达，不依赖纯红
- 加载与空状态延续暖白 + 细线语言，不回退默认 shadcn 样式
- 可访问性基线：Tab 用 `role="tablist"` / `role="tab"` + `aria-selected` + 左右方向键切换；互斥开关（倍速、时光机节点）用 `aria-pressed`；可点击元素触摸区不小于 20×20px（视觉可更小，用透明内边距扩热区）
- 盈亏文案统一走「正数带 +、负数带 -、0 不带符号且用中性灰」，禁止出现 `+$0.00`

## 8. Image Direction

- **Image Role**: 无强制图片需求，优先通过排版、色彩和细线 icon 建立视觉记忆点
- **Image Art Direction**: 无
- **Image Prompt Keywords**: 无
- **Image Avoidance**: 避免通用金融 K 线图素材、商务人物握手图、无意义霓虹渐变背景（FX 控制舱的霓虹辉光属已登记例外，见第 10 节）

## 9. Anti-patterns

- **Split personality**: 各数据模块各自用不同圆角、阴影、字号体系；统一卡片骨架，只通过 icon 与小色块区分主题
- **Phantom tokens**: 编造 shadcn 不存在的变量；只使用 9 个基础 token + 语义色变量
- **Default SaaS drift**: 回到默认蓝按钮、紫渐变、大量卡片堆叠；用暖橙 + 米白 + 细金线的价格牌语言
- **Invisible interaction**: 只做 hover 不做 focus-visible；所有输入与按钮必须有 `focus-visible:ring-2` 键盘可见状态，浅色区用 `ring-primary/40`，FX 暗舱内改用 `ring-cyan-300/50`（见第 10 节例外登记）
- **Mono-hue tyranny**: 主色铺满按钮、tab、icon、边框、链接；primary 只给主 CTA 与关键数字，其余用 accent 和中性色
- **Status color drift**: 涨跌色饱和度过高压过主色；语义色饱和度与 primary 对齐 ±10%，涨跌用箭头 + 颜色双通道表达；**禁止反转涨跌色**（见第 3 节契约）

---

## 10. 例外登记（有意偏离通用规则，改前先确认）

| 位置 | 偏离内容 | 理由 |
|---|---|---|
| FX 时光机控制舱 `.fx-cockpit` | 浅色基底内嵌一块暗色面板（`#0b1420` 系）+ 霓虹青辉光 + 网格底纹 | 把「模拟交易」与「真实数据查询」在视觉上切成两个世界；仅限该面板，不外溢到页面背景 |
| FX 暗舱内控件 | focus ring 用 `ring-cyan-300/50` 而非 `ring-primary/30` | 暗底上暖橙 ring 对比不足 |
| 顶栏胶囊 Tab | focus ring 用 `ring-primary/40` + `ring-offset-1` | 贴边元素需要 offset 才可见 |
| FX 交易卡弹窗 | `.fx-surface` 覆盖 `background-color` | 保证暗舱内弹窗与卡面同材质；仅在该作用域使用 |