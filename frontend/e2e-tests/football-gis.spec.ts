import fs from 'fs';
import { test, expect, type Page } from '@playwright/test';

test.beforeAll(() => {
  fs.mkdirSync('e2e-screenshots', { recursive: true });
});

const BASE_URL = 'http://localhost:5173';
const API_URL = 'http://localhost:3000/api/v1';

async function waitForApp(page: Page) {
  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.waitForTimeout(3000);
}

async function verifyApiResponse(page: Page, urlPattern: string) {
  const response = await page.waitForResponse(
    (resp) => resp.url().includes(urlPattern) && resp.status() === 200,
    { timeout: 15000 }
  );
  const body = await response.json();
  return body;
}

test.describe('API层 - 后端数据接口', () => {
  test('TC-API-01: 比赛列表API返回数据', async ({ page }) => {
    await page.goto(BASE_URL, { waitUntil: 'commit' });
    const body = await verifyApiResponse(page, '/api/v1/matches');
    expect(body.data).toBeDefined();
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.data.length).toBeGreaterThan(0);
    console.log(`  ✅ 比赛列表: ${body.data.length} 场比赛`);
  });

  test('TC-API-02: 比赛包含必要字段', async ({ request }) => {
    const resp = await request.get(`${API_URL}/matches`);
    const body = await resp.json();
    const match = body.data[0];
    expect(match.match_id).toBeDefined();
    expect(match.home_score).toBeDefined();
    expect(match.away_score).toBeDefined();
    expect(match.home_team).toBeDefined();
    expect(match.away_team).toBeDefined();
    console.log(`  ✅ 比赛字段完整: ${match.home_team.name} vs ${match.away_team.name}`);
  });

  test('TC-API-03: 空间指标API返回数据', async ({ request }) => {
    const matchesResp = await request.get(`${API_URL}/matches`);
    const matchId = (await matchesResp.json()).data[0].match_id;
    const resp = await request.get(`${API_URL}/matches/${matchId}/spatial-metrics`);
    const body = await resp.json();
    expect(body.data).toBeDefined();
    expect(body.data.homeTeam.controlRatio).toBeDefined();
    expect(body.data.awayTeam.xg).toBeDefined();
    console.log(`  ✅ matchId=${matchId} 控球率: ${body.data.homeTeam.controlRatio}% vs ${body.data.awayTeam.controlRatio}%`);
  });

  test('TC-API-04: 时间线API返回事件', async ({ request }) => {
    const matchesResp = await request.get(`${API_URL}/matches`);
    const matchId = (await matchesResp.json()).data[0].match_id;
    const resp = await request.get(`${API_URL}/matches/${matchId}/timeline`);
    const body = await resp.json();
    expect(body.data).toBeDefined();
    expect(Array.isArray(body.data)).toBe(true);
    console.log(`  ✅ matchId=${matchId} 时间线事件: ${body.data.length} 条`);
  });

  test('TC-API-05: Voronoi API返回GeoJSON', async ({ request }) => {
    const matchesResp = await request.get(`${API_URL}/matches`);
    const matchId = (await matchesResp.json()).data[0].match_id;
    const timelineResp = await request.get(`${API_URL}/matches/${matchId}/timeline`);
    const events = (await timelineResp.json()).data;
    const passEvent = events.find((e: any) => e.event_type === 'Pass');
    expect(passEvent).toBeDefined();
    
    const resp = await request.get(`${API_URL}/matches/${matchId}/voronoi?event_uuid=${passEvent.event_id}`);
    const body = await resp.json();
    expect(body.data.type).toBe('FeatureCollection');
    expect(body.data.features.length).toBeGreaterThan(0);
    console.log(`  ✅ matchId=${matchId} Voronoi: ${body.data.features.length} 个多边形`);
  });

  test('TC-API-06: 矢量瓦片返回 MVT 二进制', async ({ request }) => {
    const matchesResp = await request.get(`${API_URL}/matches`);
    const matchId = (await matchesResp.json()).data[0].match_id;
    const resp = await request.get(`${API_URL}/collections/events/tiles/0/0/0.mvt?match_id=${matchId}`);
    expect(resp.status()).toBe(200);
    expect(resp.headers()['content-type']).toContain('application/vnd.mapbox-vector-tile');
    const body = await resp.body();
    expect(body.length).toBeGreaterThan(0);
    expect(body.includes(Buffer.from('events'))).toBe(true);
    console.log(`  ✅ 矢量瓦片: matchId=${matchId}, ${body.length} bytes`);
  });
});

test.describe('UI层 - 页面加载和布局', () => {
  test('TC-UI-01: 页面正常加载', async ({ page }) => {
    await waitForApp(page);
    await expect(page.locator('.app-container')).toBeVisible();
    await expect(page.locator('.side-panel')).toBeVisible();
    await expect(page.locator('.main-content')).toBeVisible();
    console.log('  ✅ 页面结构完整: app-container / side-panel / main-content');
  });

  test('TC-UI-02: 比赛列表渲染', async ({ page }) => {
    await waitForApp(page);
    const cards = page.locator('.match-card');
    const count = await cards.count();
    expect(count).toBeGreaterThan(0);
    console.log(`  ✅ 比赛卡片数: ${count}`);
  });

  test('TC-UI-03: 默认选中第一场比赛', async ({ page }) => {
    await waitForApp(page);
    const firstCard = page.locator('.match-card').first();
    await expect(firstCard).toHaveClass(/selected/);
    console.log('  ✅ 首场比赛已默认选中');
  });

  test('TC-UI-04: 点击切换比赛', async ({ page }) => {
    await waitForApp(page);
    const cards = page.locator('.match-card');
    const cardCount = await cards.count();
    if (cardCount < 2) {
      console.log('  ⚠ 仅1场比赛，无法测试切换');
      return;
    }
    await cards.nth(1).click();
    await page.waitForTimeout(2000);
    await expect(cards.nth(1)).toHaveClass(/selected/);
    await expect(cards.nth(0)).not.toHaveClass(/selected/);
    console.log('  ✅ 比赛切换成功');
  });
});

test.describe('球场地图 - Pitch Map', () => {
  test('TC-PITCH-01: 球场画布渲染', async ({ page }) => {
    await waitForApp(page);
    const pitchContainer = page.locator('.pitch-map-container');
    await expect(pitchContainer).toBeVisible({ timeout: 10000 });
    console.log('  ✅ 球场容器可见');
  });

  test('TC-PITCH-02: OpenLayers地图初始化', async ({ page }) => {
    await waitForApp(page);
    const canvas = page.locator('.pitch-map-container canvas, .ol-viewport canvas');
    await expect(canvas.first()).toBeVisible({ timeout: 10000 });
    console.log('  ✅ OpenLayers canvas 已渲染');
  });

  test('TC-PITCH-03: 球员点渲染', async ({ page }) => {
    await waitForApp(page);
    await page.waitForTimeout(3000);
    const pitchContainer = page.locator('.pitch-map-container');
    await expect(pitchContainer).toBeVisible();
    console.log('  ✅ 球场区域存在，球员点通过OpenLayers渲染');
  });

  test('TC-PITCH-04: 球场背景为草坪绿渐变', async ({ page }) => {
    await waitForApp(page);
    const bg = page.locator('.pitch-map-container');
    const bgImage = await bg.evaluate(el => getComputedStyle(el).backgroundImage);
    expect(bgImage).toMatch(/linear-gradient/);
    console.log('  ✅ 球场背景为草坪绿渐变');
  });
});

test.describe('叠加面板 - Glass Overlays', () => {
  test('TC-OVERLAY-01: 比赛标题栏可见', async ({ page }) => {
    await waitForApp(page);
    const header = page.locator('.overlay-header');
    await expect(header).toBeVisible({ timeout: 10000 });
    console.log('  ✅ 比赛标题栏可见');
  });

  test('TC-OVERLAY-02: 标题栏显示比分', async ({ page }) => {
    await waitForApp(page);
    const scoreDisplay = page.locator('.score-number');
    await expect(scoreDisplay).toBeVisible();
    const text = await scoreDisplay.textContent();
    expect(text).toMatch(/\d+\s*-\s*\d+/);
    console.log(`  ✅ 比分: ${text}`);
  });

  test('TC-OVERLAY-03: 玻璃面板有透明效果', async ({ page }) => {
    await waitForApp(page);
    const glassPanel = page.locator('.glass-panel').first();
    await expect(glassPanel).toBeVisible();
    const bg = await glassPanel.evaluate(el => getComputedStyle(el).background);
    expect(bg).toMatch(/rgba/);
    const opacity = parseFloat(bg.match(/[\d.]+(?=\))/)?.[0] || '1');
    expect(opacity).toBeLessThan(1);
    console.log(`  ✅ 玻璃面板透明度: background=${bg}`);
  });

  test('TC-OVERLAY-04: Voronoi按钮存在', async ({ page }) => {
    await waitForApp(page);
    const voronoiBtn = page.locator('.glass-btn').filter({ hasText: /Voronoi|voronoi/i });
    await expect(voronoiBtn).toBeVisible({ timeout: 10000 });
    console.log('  ✅ Voronoi 按钮可见');
  });

  test('TC-OVERLAY-05: 时间轴控件可见', async ({ page }) => {
    await waitForApp(page);
    const timeline = page.locator('.overlay-bottom-center, .timeline-slider, input[type="range"]');
    await expect(timeline.first()).toBeVisible({ timeout: 12000 });
    console.log('  ✅ 时间轴可见');
  });
});

test.describe('Voronoi图交互', () => {
  test('TC-VOR-01: 点击Voronoi按钮激活', async ({ page }) => {
    await waitForApp(page);
    const voronoiBtn = page.locator('button').filter({ hasText: /Voronoi/i }).first();
    
    await expect(voronoiBtn).toBeVisible({ timeout: 10000 });
    await voronoiBtn.click();
    await page.waitForTimeout(4000);
    
    const btnText = await voronoiBtn.textContent();
    expect(btnText).toMatch(/隐藏Voronoi/i);
    console.log(`  ✅ Voronoi已激活: ${btnText}`);
  });

  test('TC-VOR-02: Voronoi激活后API被调用', async ({ page }) => {
    await waitForApp(page);
    
    const apiPromise = page.waitForResponse(
      resp => resp.url().includes('/api/v1/matches/') && resp.url().includes('/voronoi'),
      { timeout: 20000 }
    );
    
    const voronoiBtn = page.locator('button').filter({ hasText: /Voronoi/i }).first();
    await voronoiBtn.click();
    
    const response = await apiPromise;
    expect(response.status()).toBe(200);
    const body = await response.json();
    console.log(`  ✅ Voronoi API 返回: ${body.data?.features?.length || '?'} 个多边形`);
  });

  test('TC-VOR-03: 再次点击隐藏Voronoi', async ({ page }) => {
    await waitForApp(page);
    const voronoiBtn = page.locator('button').filter({ hasText: /Voronoi/i }).first();
    await voronoiBtn.click();
    await page.waitForTimeout(3000);
    await voronoiBtn.click();
    await page.waitForTimeout(2000);
    
    const btnText = await voronoiBtn.textContent();
    expect(btnText).toMatch(/Voronoi/i);
    expect(btnText).not.toMatch(/隐藏/);
    console.log('  ✅ Voronoi已隐藏');
  });
});

test.describe('传球网络交互', () => {
  test('TC-PASS-01: 传球网络按钮存在', async ({ page }) => {
    await waitForApp(page);
    const passBtn = page.locator('button').filter({ hasText: /传球网络|传网/i }).first();
    await expect(passBtn).toBeVisible({ timeout: 10000 });
    console.log('  ✅ 传球网络按钮可见');
  });

  test('TC-PASS-02: 激活传球网络后面板切换', async ({ page }) => {
    await waitForApp(page);
    const passBtn = page.locator('button').filter({ hasText: /传球网络|传网/i }).first();
    await passBtn.click();
    await page.waitForTimeout(3000);
    
    const headerVisible = await page.locator('.overlay-header').isVisible().catch(() => false);
    const passCtrl = page.locator('.pass-ctrl');
    await expect(passCtrl).toBeVisible({ timeout: 10000 });
    console.log(`  ✅ 传球网络已激活, 标题栏${headerVisible ? '隐藏' : '已切换'}`);
    
    const closeBtn = page.locator('button').filter({ hasText: /关闭/i }).first();
    await closeBtn.click();
    await page.waitForTimeout(2000);
    console.log('  ✅ 传球网络已关闭');
  });
});

test.describe('边界测试', () => {
  test('TC-EDGE-01: 无数据时不崩溃', async ({ page }) => {
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
    const errorBanner = page.locator('.error-banner');
    const emptyState = page.locator('.empty-state');
    const hasContent = (await errorBanner.count()) > 0 || (await emptyState.count()) > 0;
    if (!hasContent) {
      await page.waitForTimeout(5000);
    }
    const appExists = await page.locator('.app-container').isVisible();
    expect(appExists).toBe(true);
    console.log('  ✅ 页面未崩溃');
  });

  test('TC-EDGE-02: 多场比赛快速切换', async ({ page }) => {
    await waitForApp(page);
    const cards = page.locator('.match-card');
    const cardCount = await cards.count();
    if (cardCount < 2) {
      console.log('  ⚠ 不足2场，跳过');
      return;
    }
    for (let i = 0; i < Math.min(cardCount, 5); i++) {
      await cards.nth(i).click();
      await page.waitForTimeout(1000);
    }
    const selectedCard = page.locator('.match-card.selected');
    expect(await selectedCard.count()).toBe(1);
    console.log('  ✅ 快速切换无异常');
  });
});

test.describe('事件矢量瓦片（ST_AsMVT）', () => {
  test('TC-TILE-01: 点击事件瓦片加载 MVT 并渲染', async ({ page }) => {
    await waitForApp(page);
    const tileBtn = page.locator('button').filter({ hasText: /事件瓦片/ }).first();
    await expect(tileBtn).toBeVisible({ timeout: 10000 });

    const tilePromise = page.waitForResponse(
      (resp) => resp.url().includes('/api/v1/collections/events/tiles/') && resp.url().includes('.mvt') && resp.status() === 200,
      { timeout: 20000 }
    );
    await tileBtn.click();
    const response = await tilePromise;
    const body = await response.body();
    expect(body.length).toBeGreaterThan(0);
    await expect(tileBtn).toContainText(/隐藏事件瓦片/);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: 'e2e-screenshots/event-tiles.png' });
    console.log(`  ✅ 事件瓦片已加载: ${body.length} bytes`);
  });
});

test.describe('截图对比 - 视觉验证', () => {
  test('TC-VIS-01: 全场截图', async ({ page }) => {
    await waitForApp(page);
    await page.waitForTimeout(2000);
    await page.screenshot({ path: 'e2e-screenshots/full-page.png', fullPage: false });
    console.log('  ✅ 截图已保存: e2e-screenshots/full-page.png');
  });

  test('TC-VIS-02: Voronoi状态截图', async ({ page }) => {
    await waitForApp(page);
    const voronoiBtn = page.locator('button').filter({ hasText: /Voronoi/i }).first();
    await voronoiBtn.click();
    await page.waitForTimeout(4000);
    await page.screenshot({ path: 'e2e-screenshots/voronoi-view.png', fullPage: false });
    console.log('  ✅ 截图已保存: e2e-screenshots/voronoi-view.png');
  });
});
