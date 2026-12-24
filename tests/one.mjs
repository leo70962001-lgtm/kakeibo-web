// 單張小票走完整網頁流程：node tests/one.mjs <url> <圖檔>
import { chromium } from 'playwright-core';
const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage({ viewport: { width: 390, height: 844 } }); await p.clock.setFixedTime(new Date('2026-12-25T10:00:00'));
await p.goto(process.argv[2]); await p.setInputFiles('#albumFile', process.argv[3]);
await p.waitForFunction(() => /核對後入帳|找不到|沒有成功|讀不到/.test(document.getElementById('ocrStatus').textContent), null, { timeout: 60000 });
console.log(await p.evaluate(() => ({ 金額: fAmount.value, 店名: fStore.value, 日期: fDate.value, 分類: document.querySelector('[name=cat]:checked')?.value, 提示: [...document.querySelectorAll('#expense .hint')].map(x => x.textContent).filter(Boolean), 文字: raw.textContent }))); await b.close();
