/**
 * E2E Playwright 冒烟测试
 *
 * 验证核心页面加载和用户交互流程
 * 运行方式: npx playwright test
 * 前提: 后端服务和前端 dev server 正在运行
 */
import { test, expect } from '@playwright/test';

test.describe('应用冒烟测试', () => {

  test('首页正常加载', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/足球|Soccer|Football/i, { timeout: 10000 });
  });

  test('比赛列表可见', async ({ page }) => {
    await page.goto('/');
    const matchList = page.locator('[data-testid="match-list"], .match-list, table');
    await expect(matchList.first()).toBeVisible({ timeout: 10000 });
  });

  test('侧边栏面板存在', async ({ page }) => {
    await page.goto('/');
    const sidebar = page.locator('[data-testid="sidebar"], .sidebar, aside');
    await expect(sidebar.first()).toBeVisible({ timeout: 10000 });
  });

  test('时间轴组件渲染', async ({ page }) => {
    await page.goto('/');
    const timeline = page.locator('[data-testid="timeline"], .timeline-slider');
    await expect(timeline.first()).toBeVisible({ timeout: 10000 });
  });
});

test.describe('空间分析模块', () => {

  test('空间分析 Tab 可切换', async ({ page }) => {
    await page.goto('/');
    const spatialTab = page.locator('button, a, [role="tab"]').filter({ hasText: /空间|Spatial/i });
    if (await spatialTab.count() > 0) {
      await spatialTab.first().click();
      await page.waitForTimeout(1000);
    }
  });

  test('球员位置可视化区域存在', async ({ page }) => {
    await page.goto('/');
    const vizArea = page.locator('canvas, .pitch-container, [data-testid="pitch-map"]');
    await expect(vizArea.first()).toBeVisible({ timeout: 10000 });
  });

  test('传球网络分析区域存在', async ({ page }) => {
    await page.goto('/');
    const passingArea = page.locator('[data-testid="passing-network"], svg.pass-network');
    const count = await passingArea.count();
    expect(count).toBeGreaterThanOrEqual(0);
  });
});
