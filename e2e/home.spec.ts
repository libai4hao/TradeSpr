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

    const footer = page.locator('footer');
    await expect(footer).toContainText('股真人 v1.0.0');
    await expect(page.locator('body')).not.toContainText('数据侠');
    await expect(page.locator('body')).not.toContainText('v1.9.0');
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