// 用一般（非無痕）的暫時設定檔問 Chrome 能不能安裝，不會真的安裝。node tests/installable.mjs <url>
import { chromium } from 'playwright-core'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kakeibo-')), c = await chromium.launchPersistentContext(dir, { channel: 'chrome' }), p = c.pages()[0] || await c.newPage();
await p.addInitScript(() => addEventListener('beforeinstallprompt', () => { window.bip = true; })); await p.goto(process.argv[2]); await p.waitForTimeout(3000); const s = await c.newCDPSession(p);
console.log('安裝問題', JSON.stringify((await s.send('Page.getInstallabilityErrors')).installabilityErrors), 'manifest', (await s.send('Page.getAppManifest')).errors, '安裝事件', await p.evaluate(() => !!window.bip), '按鈕', await p.locator('#installGo').innerText()); await c.close(); fs.rmSync(dir, { recursive: true, force: true });
