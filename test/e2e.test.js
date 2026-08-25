/**
 * 実ブラウザ（Chromium）でのエンドツーエンド確認。
 * 依存を増やさないよう、静的配信は Node 標準の http モジュールで済ませている。
 *
 *   npm run test:e2e
 */
import { describe, it, after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
};

function startServer() {
  const server = http.createServer(async (req, res) => {
    const urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const relative = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
    const filePath = path.resolve(ROOT, relative);

    if (!filePath.startsWith(ROOT)) {
      res.writeHead(403).end('forbidden');
      return;
    }
    try {
      const body = await fs.readFile(filePath);
      res.writeHead(200, {
        'content-type': MIME[path.extname(filePath)] ?? 'application/octet-stream',
      });
      res.end(body);
    } catch {
      res.writeHead(404).end('not found');
    }
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, origin: `http://127.0.0.1:${port}` });
    });
  });
}

describe('今日どこ行く？ (E2E)', () => {
  let server;
  let origin;
  let browser;
  let page;
  const consoleErrors = [];

  before(async () => {
    ({ server, origin } = await startServer());
    browser = await chromium.launch();
    // iPhone 相当の縦画面で確認する
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true,
    });
    page = await context.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (error) => consoleErrors.push(String(error)));
    await page.goto(origin);
  });

  after(async () => {
    await browser?.close();
    server?.close();
  });

  it('初期候補が表示される', async () => {
    await page.waitForSelector('.spot');
    assert.equal(await page.locator('.spot').count(), 8);
    assert.equal(await page.locator('#spotCount').textContent(), '8');
    assert.match(await page.locator('.spot').first().textContent(), /公園/);
  });

  it('候補を追加できる', async () => {
    await page.fill('#spotInput', 'キャンプ場');
    await page.click('#addBtn');
    assert.equal(await page.locator('#spotCount').textContent(), '9');
    assert.equal(await page.locator('.spot', { hasText: 'キャンプ場' }).count(), 1);
  });

  it('重複した候補はエラーになる', async () => {
    await page.fill('#spotInput', 'キャンプ場');
    await page.click('#addBtn');
    assert.match(await page.locator('#formError').textContent(), /もう候補にあります/);
    assert.equal(await page.locator('#spotCount').textContent(), '9');
  });

  it('候補を削除できる', async () => {
    await page.locator('.spot', { hasText: 'キャンプ場' }).locator('.spot__remove').click();
    assert.equal(await page.locator('#spotCount').textContent(), '8');
    assert.equal(await page.locator('.spot', { hasText: 'キャンプ場' }).count(), 0);
  });

  it('「決める！」で候補のどれかが選ばれる', async () => {
    const spots = await page.locator('.spot__text').allTextContents();
    const labels = spots.map((text) => text.replace(/^\S+\s/, ''));

    await page.click('#decideBtn');
    await page.waitForSelector('#result[data-state="spinning"]');
    await page.waitForSelector('#result[data-state="done"]', { timeout: 10_000 });

    const winner = await page.locator('#resultLabel').textContent();
    assert.ok(labels.includes(winner), `${winner} は候補に含まれるはず: ${labels.join(', ')}`);
    assert.equal(await page.locator('#resultCaption').textContent(), '今日はここ！');
    // 選ばれた候補はリスト上でも強調される
    assert.equal(await page.locator('.spot--highlight').count(), 1);
  });

  it('抽選中は決定ボタンが押せない', async () => {
    await page.click('#decideBtn');
    await page.waitForSelector('#result[data-state="spinning"]');
    assert.equal(await page.locator('#decideBtn').isDisabled(), true);
    await page.waitForSelector('#result[data-state="done"]', { timeout: 10_000 });
    assert.equal(await page.locator('#decideBtn').isDisabled(), false);
  });

  it('編集した候補はリロード後も残る', async () => {
    await page.fill('#spotInput', '海辺のカフェ');
    await page.click('#addBtn');
    await page.reload();
    await page.waitForSelector('.spot');
    assert.equal(await page.locator('.spot', { hasText: '海辺のカフェ' }).count(), 1);
    assert.equal(await page.locator('#spotCount').textContent(), '9');
  });

  it('候補が空になると決定ボタンが無効になる', async () => {
    const removeAll = async () => {
      while ((await page.locator('.spot__remove').count()) > 0) {
        await page.locator('.spot__remove').first().click();
      }
    };
    await removeAll();
    assert.equal(await page.locator('#emptyState').isVisible(), true);
    assert.equal(await page.locator('#decideBtn').isDisabled(), true);
    assert.match(await page.locator('#resultLabel').textContent(), /候補を追加/);
  });

  it('「初期候補に戻す」で既定の8件に戻る', async () => {
    await page.click('#resetBtn');
    assert.equal(await page.locator('#spotCount').textContent(), '8');
    await page.reload();
    await page.waitForSelector('.spot');
    assert.equal(await page.locator('#spotCount').textContent(), '8');
  });

  it('横スクロールが発生しない（スマホ縦画面）', async () => {
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    assert.ok(overflow <= 0, `横方向にはみ出している: ${overflow}px`);
  });

  it('コンソールエラーが出ていない', () => {
    assert.deepEqual(consoleErrors, []);
  });
});
