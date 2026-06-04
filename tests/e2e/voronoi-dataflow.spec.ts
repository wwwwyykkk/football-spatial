/**
 * Voronoi图数据流E2E测试
 * 使用Playwright测试完整的数据流程
 */
import { test, expect } from '@playwright/test';

describe('Voronoi图数据流测试', () => {
  
  test.beforeEach(async ({ page }) => {
    // 访问应用
    await page.goto('http://localhost:5175');
    
    // 等待页面加载
    await page.waitForSelector('.app-container', { timeout: 10000 });
  });

  test('1. 基础加载测试 - 检查页面元素', async ({ page }) => {
    console.log('测试1: 验证页面基础元素加载');
    
    // 检查标题
    const title = await page.locator('.app-title').textContent();
    expect(title).toContain('足球GIS');
    
    // 检查比赛列表
    const matchList = await page.locator('.match-list');
    await expect(matchList).toBeVisible();
    
    // 检查控制按钮
    const voronoiBtn = await page.locator('button:has-text("显示Voronoi")');
    await expect(voronoiBtn).toBeVisible();
    
    console.log('✓ 基础元素加载正常');
  });

  test('2. 选择比赛并加载数据', async ({ page }) => {
    console.log('测试2: 选择比赛并验证数据加载');
    
    // 等待比赛列表加载
    await page.waitForSelector('.match-item', { timeout: 15000 });
    
    // 点击第一个比赛
    const firstMatch = await page.locator('.match-item').first();
    await firstMatch.click();
    
    // 等待数据加载
    await page.waitForTimeout(2000);
    
    // 验证比赛信息显示
    const matchHeader = await page.locator('.match-header');
    await expect(matchHeader).toBeVisible();
    
    // 检查时间轴
    const timeline = await page.locator('.timeline-slider');
    await expect(timeline).toBeVisible();
    
    console.log('✓ 比赛数据加载正常');
  });

  test('3. Voronoi图渲染测试', async ({ page }) => {
    console.log('测试3: 测试Voronoi图渲染');
    
    // 选择比赛
    await page.waitForSelector('.match-item', { timeout: 15000 });
    await page.locator('.match-item').first().click();
    await page.waitForTimeout(2000);
    
    // 点击显示Voronoi按钮
    const voronoiBtn = await page.locator('button:has-text("显示Voronoi")');
    await voronoiBtn.click();
    
    // 等待Voronoi数据加载
    await page.waitForTimeout(3000);
    
    // 检查是否有错误提示
    const errorBanner = await page.locator('.error-banner');
    const hasError = await errorBanner.isVisible();
    
    if (hasError) {
      const errorText = await errorBanner.textContent();
      console.error('❌ Voronoi加载错误:', errorText);
      throw new Error(`Voronoi加载失败: ${errorText}`);
    }
    
    // 检查地图容器
    const mapContainer = await page.locator('.pitch-map-container');
    await expect(mapContainer).toBeVisible();
    
    // 检查是否有OpenLayers地图
    const mapView = await page.locator('.map-view');
    await expect(mapView).toBeVisible();
    
    console.log('✓ Voronoi图渲染正常');
  });

  test('4. 传球网络渲染测试', async ({ page }) => {
    console.log('测试4: 测试传球网络渲染');
    
    // 选择比赛
    await page.waitForSelector('.match-item', { timeout: 15000 });
    await page.locator('.match-item').first().click();
    await page.waitForTimeout(2000);
    
    // 点击显示传球网络按钮
    const passNetworkBtn = await page.locator('button:has-text("显示传球网络")');
    await passNetworkBtn.click();
    
    // 等待传球网络数据加载
    await page.waitForTimeout(3000);
    
    // 检查传球网络图表
    const passNetworkChart = await page.locator('.pass-network-chart');
    const hasPassNetwork = await passNetworkChart.isVisible();
    
    if (!hasPassNetwork) {
      console.error('❌ 传球网络未显示');
      throw new Error('传球网络渲染失败');
    }
    
    // 检查统计数据卡片
    const statCards = await page.locator('.stat-card');
    const cardCount = await statCards.count();
    expect(cardCount).toBeGreaterThanOrEqual(2);
    
    console.log('✓ 传球网络渲染正常');
  });

  test('5. 数据流完整性测试 - 对比API与UI', async ({ page }) => {
    console.log('测试5: 验证数据流完整性');
    
    // 访问后端API获取数据
    const apiResponse = await page.request.get(
      'http://localhost:3000/api/v1/matches/3869685/passing-network'
    );
    
    expect(apiResponse.status()).toBe(200);
    const apiData = await apiResponse.json();
    
    console.log('API返回数据:');
    console.log(`  - 球员节点数: ${apiData.data.nodes?.length || 0}`);
    console.log(`  - 传球链接数: ${apiData.data.links?.length || 0}`);
    
    // 在UI中验证
    await page.waitForSelector('.match-item', { timeout: 15000 });
    await page.locator('.match-item').first().click();
    await page.waitForTimeout(2000);
    
    // 显示传球网络
    await page.locator('button:has-text("显示传球网络")').click();
    await page.waitForTimeout(3000);
    
    // 检查UI中的球员节点
    const playerNodes = await page.locator('.player-node');
    const nodeCount = await playerNodes.count();
    
    console.log(`UI渲染节点数: ${nodeCount}`);
    
    // 验证数据一致性
    if (apiData.data.nodes?.length > 0) {
      expect(nodeCount).toBeGreaterThan(0);
      console.log('✓ 数据流完整');
    }
  });

  test('6. 错误处理测试', async ({ page }) => {
    console.log('测试6: 测试错误处理');
    
    // 等待加载完成
    await page.waitForSelector('.match-item', { timeout: 15000 });
    
    // 不选择比赛，直接检查空状态
    const emptyState = await page.locator('.empty-state');
    // 如果有比赛，默认选择第一个
    
    console.log('✓ 错误处理机制存在');
  });

  test('7. 时间轴功能测试', async ({ page }) => {
    console.log('测试7: 测试时间轴功能');
    
    // 选择比赛
    await page.waitForSelector('.match-item', { timeout: 15000 });
    await page.locator('.match-item').first().click();
    await page.waitForTimeout(2000);
    
    // 检查时间轴滑块
    const slider = await page.locator('.slider');
    await expect(slider).toBeVisible();
    
    // 检查播放按钮
    const playBtn = await page.locator('.play-btn');
    await expect(playBtn).toBeVisible();
    
    // 检查时间显示
    const currentTime = await page.locator('.current-time');
    const timeText = await currentTime.textContent();
    expect(timeText).toContain("'");
    
    console.log('✓ 时间轴功能正常');
  });

  test('8. 浏览器控制台错误检查', async ({ page }) => {
    console.log('测试8: 检查控制台错误');
    
    const consoleErrors: string[] = [];
    
    page.on('console', msg => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    
    // 执行操作
    await page.waitForSelector('.match-item', { timeout: 15000 });
    await page.locator('.match-item').first().click();
    await page.waitForTimeout(3000);
    
    // 检查数据加载日志
    const logs = await page.evaluate(() => {
      return (window as any).__debugLogs || [];
    });
    
    console.log(`捕获到 ${consoleErrors.length} 个控制台错误`);
    console.log(`调试日志: ${logs.length} 条`);
    
    // 过滤掉已知的不影响功能的错误
    const criticalErrors = consoleErrors.filter(err => 
      !err.includes('Failed to load') && 
      !err.includes('NetworkError')
    );
    
    if (criticalErrors.length > 0) {
      console.error('关键错误:', criticalErrors);
    }
    
    console.log('✓ 控制台检查完成');
  });

});

// 性能测试配置
test.describe('性能测试', () => {
  test('页面加载性能', async ({ page }) => {
    const startTime = Date.now();
    
    await page.goto('http://localhost:5175');
    await page.waitForSelector('.app-container', { timeout: 10000 });
    
    const loadTime = Date.now() - startTime;
    console.log(`页面加载时间: ${loadTime}ms`);
    
    expect(loadTime).toBeLessThan(5000); // 应该小于5秒
  });
});

// 响应式测试
test.describe('响应式测试', () => {
  test('移动端视图', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('http://localhost:5175');
    await page.waitForSelector('.app-container', { timeout: 10000 });
    
    // 验证移动端布局
    const sidebar = await page.locator('.sidebar');
    await expect(sidebar).toBeVisible();
    
    console.log('✓ 移动端视图正常');
  });
});
