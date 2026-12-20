# TradeSpar 技术栈与代码优化 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在不改业务行为的前提下，修掉快照恢复的健壮性缺口、统一平仓与结算口径、让生产构建跨平台且被 CI 验证、清理依赖元数据；重构类项（eslint 类型化、组件/hook 拆分）作为阶段二单独确认。

**Architecture:** 先做「纯函数 + 单测」的确定性改动（快照校验、平仓口径），再做构建/CI/元数据这类可独立验证的工程改动，最后按需做文件拆分。全程 TDD，每步可单独回滚。

**Tech Stack:** React 19 / Vite 8 / Tailwind 4 / TypeScript 5.9 / Vitest 5 / Playwright / Cloudflare Pages(wrangler)。

**Spec:** 本计划即规格（来源：`优化方案-v1.1.md` 的技术层评审 + 2026-12-19 三子代理评审结论）。产品级 P0 见该文档，不在本计划范围。

## Global Constraints

- 需求/设计/计划文档一律中文（AGENTS.md）；代码标识符与提交信息沿用仓库英文习惯。
- 涨跌语义全站「涨红跌绿」，不得反转（AGENTS.md 第 3 节契约）。
- 只使用 9 个基础 token + 语义色变量，不编造 `--xxx-bg/border` 派生 token。
- 测试命令用 `npm test`（vitest），单文件 `npx vitest run <path>`；`npm run typecheck`、`npm run lint:eslint` 必须保持 0 错。
- 本机 `pwsh` 为 PowerShell 7；脚本优先 `.mjs`（Node），不依赖 bash。
- 不改动 FX 产品行为（价格、爆仓阈值、时间线），只统一账本口径与健壮性。

## Review Focus

- **损坏的 sessionStorage 快照**：数组元素缺字段时，`calculateFloatingPnL` 会产出 NaN 并污染 equity —— 任何元素非法都必须整份丢弃（T1 覆盖）。
- **极端亏损手动平仓**：`balance + pnl < 0` 时余额不得为负，shortfall 必须进 debt（T2 覆盖）。
- **生产构建产物**：`dist/output/index.html` 不存在即为失败（T4 覆盖）。
- **Windows 上 `npm run build`**：不得再依赖 bash（T4 覆盖）。

---

### Task 1: 快照恢复元素级校验

**Files:**
- Modify: `src/pages/HomePage/simulation-persistence.ts:79-101`
- Test: `src/pages/HomePage/simulation-persistence.test.ts`（追加用例）

**Interfaces:**
- Consumes: `IPosition / IClosedTrade / ILoan / IEquityEvent / ISimulationReport / EquityPoint / IForexPair`（`@/data/forex-trading`，字段见该文件 9-98 行）。
- Produces: 内部 `isValidPosition / isValidClosedTrade / isValidLoan / isValidEquityEvent / isValidReport / isValidEquityPoint`，均 `(value: unknown) => boolean`；`isValidSnapshot` 改为逐元素校验。

**说明**：`isRecord`/`isFiniteNumber` 已存在（60-66 行）可复用。pair 用 `isValidPair` 校验 `symbol/base/quote/name` 为 string、`basePrice/pip` 为有限数。direction 校验 `'buy'|'sell'`。

- [ ] **Step 1: 写失败测试**（追加到 `describe('simulation persistence')`）

```ts
it('positions 元素缺字段时丢弃', () => {
  const snapshot = makeSnapshot();
  snapshot.fx.positions = [{ id: 'p1' } as never];
  sessionStorage.setItem('tradespar.sim.v1', JSON.stringify(snapshot));
  expect(loadSimulationSnapshot()).toBeNull();
});

it('equityCurve 元素 t 非数字时丢弃', () => {
  const snapshot = makeSnapshot();
  (snapshot.fx.equityCurve as unknown[]).push({ t: 'x', equity: 1 });
  sessionStorage.setItem('tradespar.sim.v1', JSON.stringify(snapshot));
  expect(loadSimulationSnapshot()).toBeNull();
});

it('loans 元素 principal 非数字时丢弃', () => {
  const snapshot = makeSnapshot();
  (snapshot.fx.loans as unknown[]).push({ id: 'l', principal: 'a', rate: 0.08, totalRepay: 1, borrowedTime: 'x' });
  sessionStorage.setItem('tradespar.sim.v1', JSON.stringify(snapshot));
  expect(loadSimulationSnapshot()).toBeNull();
});
```

- [ ] **Step 2: 跑测试确认失败** — `npx vitest run src/pages/HomePage/simulation-persistence.test.ts`，期望 3 例 FAIL（当前返回非 null）。

- [ ] **Step 3: 实现校验** — 在 `isValidAnchor` 后加 `isValidPair` 与各 `isValidX`，把 `isValidSnapshot` 的 `ARRAY_KEYS.every(Array.isArray)` 换成按 key 分配对应元素校验（positions→isValidPosition，history→isValidClosedTrade，loans→isValidLoan，equityEvents→isValidEquityEvent，reports→isValidReport，equityCurve→isValidEquityPoint）。`isValidReport` 至少校验 `id/startTime/endTime/timeline/...` 为 string 与数值字段为有限数（可只校验关键数值字段：initialBalance/finalBalance/finalEquity/totalPnL）。

- [ ] **Step 4: 跑测试确认通过** — 同一命令，期望全 PASS；再 `npm test` 全绿。

- [ ] **Step 5: 提交**

```bash
git add src/pages/HomePage/simulation-persistence.ts src/pages/HomePage/simulation-persistence.test.ts
git commit -m "fix: validate snapshot array elements to avoid NaN account state"
```

---

### Task 2: 平仓/梭哈平仓口径统一（夹 0 + shortfall 入 debt）

**Files:**
- Create: `src/pages/HomePage/sections/forex/close-position.ts`
- Test: `src/pages/HomePage/sections/forex/close-position.test.ts`
- Modify: `src/pages/HomePage/sections/forex/useForexSimulation.ts:610-675`（`handleAllInSell` / `handleClosePosition` 改用纯函数）

**Interfaces:**
- Consumes: `IAccount / IPosition / IClosedTrade`（`@/data/forex-trading`）。
- Produces:
  - `closeOnePosition(account: IAccount, position: IPosition, closeTime: string): { account: IAccount; closed: IClosedTrade }`
  - `closeAllPositions(account: IAccount, positions: IPosition[], closeTime: string): { account: IAccount; closed: IClosedTrade[] }`
  - 两者都：`rawBalance = account.balance + totalPnl`；`balance = max(0, rawBalance)`；`shortfall = max(0, -rawBalance)`；`debt = account.debt + shortfall`；`realizedPnL += totalPnl`；`equity = balance + floatingAfter - debt`。单笔 `floatingAfter = account.floatingPnL - pnl`，全平 `floatingAfter = 0`。

- [ ] **Step 1: 写失败测试**

```ts
import { describe, expect, it } from 'vitest';
import { getInitialAccount } from '@/data/forex-trading';
import { closeAllPositions, closeOnePosition } from './close-position';

const base = { ...getInitialAccount(10000), balance: 1000, equity: 1000 };

const pos = (id: string, floatingPnL: number) => ({
  id, pair: { symbol: 'EUR/USD', base: 'EUR', quote: 'USD', name: 'x', basePrice: 1, pip: 0.0001 },
  direction: 'buy' as const, amount: 100, openPrice: 1, currentPrice: 1,
  openTime: '2026/01/01 10:00', floatingPnL,
});

describe('close-position', () => {
  it('单笔平仓把盈亏计入余额与已实现', () => {
    const r = closeOnePosition(base, pos('p1', 50), '2026/01/02 10:00');
    expect(r.account.balance).toBe(1050);
    expect(r.account.realizedPnL).toBe(50);
    expect(r.closed.pnl).toBe(50);
  });

  it('单笔巨亏时余额夹 0、shortfall 进 debt', () => {
    const r = closeOnePosition(base, pos('p1', -1500), '2026/01/02 10:00');
    expect(r.account.balance).toBe(0);
    expect(r.account.debt).toBe(500);
    expect(r.account.equity).toBe(-500);
  });

  it('全平把多笔盈亏汇总一次结算', () => {
    const r = closeAllPositions(base, [pos('p1', 30), pos('p2', -10)], '2026/01/02 10:00');
    expect(r.account.balance).toBe(1020);
    expect(r.closed.map((t) => t.pnl)).toEqual([30, -10]);
    expect(r.account.floatingPnL).toBe(0);
  });
});
```

- [ ] **Step 2: 跑测试确认失败** — `npx vitest run src/pages/HomePage/sections/forex/close-position.test.ts`，期望模块不存在 → FAIL。

- [ ] **Step 3: 实现纯函数**（`close-position.ts`），按上方 Interfaces 精确实现。

- [ ] **Step 4: 跑测试确认通过**。

- [ ] **Step 5: 接入 hook** — `useForexSimulation.ts` 的 `handleAllInSell`（627-640）改为 `const {account, closed} = closeAllPositions(prev, positions, formatDateTime(simTime))` 形式，`handleClosePosition`（650-671）改为 `closeOnePosition`。保持 toast 文案与历史拼接顺序不变。

- [ ] **Step 6: 全量回归** — `npm test` + `npm run typecheck` 全绿；`npx playwright test e2e/home.spec.ts` 若环境允许。

- [ ] **Step 7: 提交**

```bash
git add src/pages/HomePage/sections/forex/close-position.ts src/pages/HomePage/sections/forex/close-position.test.ts src/pages/HomePage/sections/forex/useForexSimulation.ts
git commit -m "refactor: unify close-position bookkeeping (clamp balance, record shortfall as debt)"
```

---

### Task 3: 依赖与元数据清理

**Files:**
- Modify: `package.json`

**说明**：`tailwindcss` 由 `dependencies` 挪到 `devDependencies`；`tailwindcss` 版本与 `@tailwindcss/vite` 齐平为 `^4.3.3`；`tailwind-merge` 属运行时库但只被样式工具引用——保留在 dependencies（避免误判）；新增 `engines`。

- [ ] **Step 1: 改 `package.json`** — `dependencies` 删除 `tailwindcss`；`devDependencies` 增加 `"tailwindcss": "^4.3.3"`；顶层加 `"engines": { "node": ">=22" }`。

- [ ] **Step 2: 重装并锁版本** — `npm install`（更新 `package-lock.json`）。若仓库主锁文件是 `bun.lock`，则 `bun install`。

- [ ] **Step 3: 验证** — `npm run build:standalone` 成功（证明 tailwind 仍可构建）。

- [ ] **Step 4: 提交**

```bash
git add package.json package-lock.json
git commit -m "chore: move tailwindcss to devDependencies, align version, add engines"
```

---

### Task 4: 跨平台生产构建 + CI 校验产物

**Files:**
- Create: `scripts/build.mjs`（Node 版，移植 `scripts/build.sh` 的 1-6 步）
- Modify: `package.json:8`（`"build": "node scripts/build.mjs"`）
- Modify: `.github/workflows/ci.yml`（在 `Build standalone` 后加 `Build production` 步骤并断言产物）
- 删除: `scripts/build.sh`（`build.mjs` 已逐条等价验证，含 shared/static 与 capabilities 分支实跑；统一入口后不再双维护）

**Interfaces:**
- Consumes: 环境变量 `CLIENT_BASE_PATH / MIAODA_APP_ID / MIAODA_RESOURCE_CDN_PREFIX / MIAODA_STATIC_CDN_PREFIX / NODE_ENV`（见 `build.sh:9-29`）。
- Produces: `dist/output/index.html`、`dist/output/assets/*`、`dist/output_resource/`、`dist/output_static/`、`dist/output_capabilities/`。

**说明**：`build.mjs` 用 `node:fs`/`node:path` 复刻原 build.sh 的 copy/占位符替换逻辑；`CLIENT_BASE_PATH` 若是 Windows 盘符路径则按 `build-vite.mjs:16-18` 规则改写。

- [ ] **Step 1: 写 `scripts/build.mjs`**（Node 实现，`process.exit(1)` on error；调用 `build-vite.mjs standalone --outDir dist/client --emptyOutDir`）。

- [ ] **Step 2: 本地验证** — `node scripts/build.mjs`，断言 `Test-Path dist/output/index.html` 为 True 且 `dist/output/assets` 有文件。

- [ ] **Step 3: 换 package.json 脚本** — `build` 改为 `node scripts/build.mjs`；跑 `npm run build` 通过。

- [ ] **Step 4: 改 CI** — 在 `verify` job 的 `Build standalone` 之后加：

```yaml
      - name: Build production (dist/output)
        run: bun run build
      - name: Assert production artifact
        run: test -f dist/output/index.html
```

- [ ] **Step 5: 提交**

```bash
git add scripts/build.mjs package.json .github/workflows/ci.yml
git commit -m "build: cross-platform Node build + CI verifies dist/output"
```

---

### Task 5（阶段二，需再次确认）: ESLint 类型化

**Files:** `eslint.config.mjs` + 全仓修复。

**说明**：改为 `tseslint.configs.recommendedTypeChecked` + `parserOptions.projectService`，优先只启用 `no-floating-promises`、`no-misused-promises`。该改动会产生若干既有告警/报错，需逐条修（预计数十处）。风险中等、diff 较大，**单独确认后再做**。

- [ ] Step 1: 在配置里加 type-checked（先只开两条规则）。
- [ ] Step 2: `npm run lint:eslint` 列出问题并逐条修（异步函数 `void` / `await`）。
- [ ] Step 3: 0 错后提交。

---

### Task 6（阶段二，需再次确认）: 组件与 hook 拆分

**Files:**
- Create: `src/pages/HomePage/sections/forex/MusicPanel.tsx`（从 `TradeCard.tsx:271-333` 抽出）
- Create: `src/pages/HomePage/sections/forex/OrderForm.tsx`（从 `TradeCard.tsx:443-592` 抽出）
- 可选: 把 `useForexSimulation.ts` 的「新闻推送」「定价 tick」抽成 `useFxNews` / `useFxPricing`。

**说明**：纯展示抽取，props 直传 `ctrl` 子集；行为不变，靠 e2e `home.spec.ts` 回归。行数收益明确但无功能收益，**建议在 T1–T4 稳定发布后单独做**。

- [ ] Step 1: 抽 `MusicPanel`，`TradeCard` 引用，`npm run typecheck` + e2e 通过。
- [ ] Step 2: 抽 `OrderForm`，同上。
- [ ] Step 3: 提交。

---

## Self-Review

- **Spec 覆盖**：技术栈严重项（CI 产物）→ T4；重要项（构建跨平台）→ T4；依赖归位/engines/版本→ T3；代码重要项（快照 NaN）→ T1、（平仓口径）→ T2；eslint 类型化 → T5（阶段二）；文件过大 → T6（阶段二）。覆盖完整。
- **步骤扫描**：T1/T2 均为「测试→失败→实现→通过→提交」，无空步骤；T3/T4 为可验证命令。
- **类型一致**：T2 的 `closeOnePosition/closeAllPositions` 返回值在 Step 5 接入处命名一致；T1 校验函数名与 `isValidSnapshot` 调用一致。
- **Review Focus 对账**：快照元素→T1 三条用例；负余额→T2 巨亏用例；dist/output→T4 Step 2/4；Windows 构建→T4 用 Node。
- **比例**：计划未写业务实现体，只给签名与断言；T5/T6 明确标阶段二，避免一次性大爆炸。

## 执行建议

**推荐 Native（我本会话直接做 T1–T4）**：4 个任务相互独立、都有明确验证命令，最坏改动是 `build.mjs` 与 CI，成本可控。T5/T6 建议发布稳定后单独开一轮。

## 执行记录（2026-12-19 / 分支 feat/optimization-tech-stack）

| 任务 | 状态 | 提交 |
|---|---|---|
| T1 快照元素级校验 | 完成 | 随 T1 提交（见 `git log`） |
| T2 平仓口径统一 | 完成 | 同上 |
| T3 依赖归位 + engines | 完成 | `0e59012` |
| T4 build.mjs + CI 产物校验 | 完成 | `ffe0023` |
| 评审后续（函数式 setAccount、平仓/快照边界测试） | 完成 | `fc03e4d` |
| CI 加 setup-node 22 | 完成 | `b7841b9` |
| T5 ESLint 类型化 | 完成（2026-12-20 用户确认纳入本轮；只开 `no-floating-promises` / `no-misused-promises`） | 见 `git log` |
| T6 组件/hook 拆分 | 完成（2026-12-20 用户确认纳入本轮；TradeCard 675→430 行抽出 MusicPanel / OrderForm；useForexSimulation 901 行拆为 market/audio/account 三 hook + 门面） | — |

验证：`npm run lint` 0 错（typecheck + eslint），`npm test` 20 文件 / 149 用例全绿，`npm run build` 产出 `dist/output/index.html`。
