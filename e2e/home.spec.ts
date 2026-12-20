import { test, expect } from '@playwright/test';

test.describe('TradeSpar 首页', () => {
  test.beforeEach(async ({ page }) => {
    // 行情/汇率数据源失败时服务层会降级为本地 mock，保证 E2E 稳定可重复
    await page.route('https://cdn.jsdelivr.net/**', (route) => route.abort());
    await page.route('https://api.frankfurter.dev/**', (route) => route.abort());
  });

  test('默认进入 FX 模拟并统一品牌信息', async ({ page }) => {
    await page.goto('/');

    await expect(page).toHaveTitle('股真人 - 轻量数据查询工具站');
    await expect(page.getByRole('tab', { name: 'FX 模拟' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.getByText('账户概览')).toBeVisible();
    await expect(page.getByText('账户净值')).toBeVisible();
    await expect(page.getByRole('button', { name: '倍速 3600x' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.getByRole('button', { name: '开始模拟，解锁下单' })).toBeEnabled();

    const footer = page.locator('footer');
    await expect(footer).toContainText('股真人 v1.0.0');
    await expect(page.locator('body')).not.toContainText('数据侠');
    await expect(page.locator('body')).not.toContainText('v1.9.0');
  });

  test('切 Tab 不丢 FX 持仓', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('账户概览')).toBeVisible();

    await page.getByRole('button', { name: '开始模拟', exact: true }).click();
    await page.getByRole('button', { name: /^买入 EUR$/ }).click();
    await expect(page.getByRole('tab', { name: /持仓/ })).toContainText('持仓 (1)');

    await page.getByRole('tab', { name: '黄金' }).click();
    await page.getByRole('tab', { name: 'FX 模拟' }).click();
    await expect(page.getByRole('tab', { name: /持仓/ })).toContainText('持仓 (1)');

    await page.getByRole('button', { name: /结束模拟/ }).click();
    await page.getByRole('button', { name: '关闭', exact: true }).click();
    await expect(page.getByRole('tab', { name: /战报/ })).toContainText('战报 (1)');

    await page.getByRole('tab', { name: '黄金' }).click();
    await page.getByRole('tab', { name: 'FX 模拟' }).click();
    await expect(page.getByRole('tab', { name: /战报/ })).toContainText('战报 (1)');
  });

  test('刷新后恢复上一局（暂停）', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: '开始模拟', exact: true }).click();
    await page.getByRole('button', { name: /^买入 EUR$/ }).click();
    await expect(page.getByRole('tab', { name: /持仓/ })).toContainText('持仓 (1)');

    await page.reload();

    await expect(page.getByText(/已恢复上一局/)).toBeVisible();
    await expect(page.getByRole('tab', { name: /持仓/ })).toContainText('持仓 (1)');
  });

  test('战报可下载分享卡 PNG', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: '开始模拟', exact: true }).click();
    await page.getByRole('button', { name: /^买入 EUR$/ }).click();
    await page.getByRole('button', { name: /结束模拟/ }).click();
    await page.getByRole('button', { name: '关闭', exact: true }).click();

    await page.getByRole('tab', { name: /战报/ }).click();
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: '分享', exact: true }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^tradespar-.*\.png$/);
  });

  test('320px 战报卡不横向溢出且分享按钮可见', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto('/');
    await page.getByRole('button', { name: '开始模拟', exact: true }).click();
    await page.getByRole('button', { name: /^买入 EUR$/ }).click();
    await page.getByRole('button', { name: /结束模拟/ }).click();
    await page.getByRole('button', { name: '关闭', exact: true }).click();
    await page.getByRole('tab', { name: /战报/ }).click();

    await expect(page.getByRole('button', { name: '分享', exact: true })).toBeVisible();
    const overflow = await page.evaluate(
      'document.documentElement.scrollWidth > document.documentElement.clientWidth + 1',
    );
    expect(overflow).toBe(false);
  });

  test('键盘左方向键从 FX 切到黄金并展示非零行情与 SVG 走势图', async ({ page }) => {
    await page.goto('/');

    const fxTab = page.getByRole('tab', { name: 'FX 模拟' });
    await fxTab.focus();
    await page.keyboard.press('ArrowLeft');

    const goldTab = page.getByRole('tab', { name: '黄金' });
    await expect(goldTab).toHaveAttribute('aria-selected', 'true');
    await expect(goldTab).toBeFocused();
    await expect(page.getByText('黄金市场概览')).toBeVisible();

    for (const name of ['国际现货黄金', '人民币计价金价', '黄金T+D', '纸黄金']) {
      await expect(page.getByRole('heading', { name })).toBeVisible();
    }

    await expect(page.locator('main')).not.toContainText(/¥0\.00|\$0\.00/);
    expect(await page.locator('main svg').count()).toBeGreaterThan(0);
    await expect(page.locator('.recharts-wrapper')).toHaveCount(0);
  });

  test('10 年前节点：窗口长度明示，长窗口新闻锚点折叠', async ({ page }) => {
    await page.goto('/');

    await page.getByRole('button', { name: '10 年前', exact: true }).click();

    await expect(page.locator('main')).toContainText('窗口 10.0 年');
    await expect(page.locator('main')).toContainText('长窗口 · 新闻锚点已折叠');
  });

  test('切换 FX 战士时间线：从 2008 年第 0 天开始，不再落在终点前 7 天', async ({ page }) => {
    await page.goto('/');

    await page.getByRole('combobox').first().click();
    await page.getByRole('option', { name: 'FX 战士时间线' }).click();

    await expect(page.locator('main')).toContainText('2008.01.01');
    await expect(page.locator('main')).toContainText('0.0%');
  });

  test('时光机选择 2010 年：落入独立时间线，时钟/进度/新闻锚点一致', async ({ page }) => {
    await page.goto('/');

    await page.getByRole('button', { name: '2010 年', exact: true }).click();

    await expect(page.locator('main')).toContainText('2010 欧债危机');
    await expect(page.locator('main')).toContainText('2010.01.01');
    await expect(page.locator('main')).toContainText('0.0%');
    // 独立时间线的新闻锚点落在进度窗口内（不再出现「零新闻节点」）
    await expect(
      page.getByRole('button', { name: /希腊主权债务危机发酵/ }),
    ).toBeVisible();
  });
});