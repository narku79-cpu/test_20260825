/** 実ブラウザで表示を確認するためのスクリーンショット採取スクリプト。 */
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2] ?? path.join(ROOT, 'test/screenshots');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
};

const server = http.createServer(async (req, res) => {
  const rel = new URL(req.url, 'http://x').pathname.replace(/^\/+/, '') || 'index.html';
  try {
    const body = await fs.readFile(path.resolve(ROOT, rel));
    res.writeHead(200, { 'content-type': MIME[path.extname(rel)] ?? 'text/plain' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;
await fs.mkdir(OUT, { recursive: true });

const browser = await chromium.launch();
for (const scheme of ['light', 'dark']) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    colorScheme: scheme,
  });
  const page = await context.newPage();
  await page.goto(origin);
  await page.waitForSelector('.spot');
  await page.screenshot({ path: path.join(OUT, `${scheme}-idle.png`) });

  await page.click('#decideBtn');
  await page.waitForSelector('#result[data-state="spinning"]');
  await page.screenshot({ path: path.join(OUT, `${scheme}-spinning.png`) });
  await page.waitForSelector('#result[data-state="done"]', { timeout: 10_000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, `${scheme}-result.png`) });
  await context.close();
}
await browser.close();
server.close();
console.log(`screenshots -> ${OUT}`);
