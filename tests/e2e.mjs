// 真瀏覽器操作驗收：node tests/e2e.mjs <base url> <mobile|desktop|camera|data|lang|helper|anim|install>
import { chromium } from 'playwright-core'; import assert from 'node:assert/strict'; import fs from 'node:fs';
const [base, which] = process.argv.slice(2), R = 'tests/receipts/', shot = n => `docs/shots/${which}_${n}.png`;
const args = []; if (which === 'camera') { fs.copyFileSync(R + 'dev/d1_jp_konbini.jpg', 'tests/out/cam.mjpeg'); args.push('--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + process.cwd().replace(/\\/g, '/') + '/tests/out/cam.mjpeg'); }
const b = await chromium.launch({ channel: 'chrome', args });
const ctx = await b.newContext(which === 'mobile' ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: 'zh-TW' } : { viewport: { width: 1280, height: 860 }, locale: 'zh-TW', permissions: which === 'camera' ? ['camera'] : [], acceptDownloads: true });
const p = await ctx.newPage(), errors = [], ext = [];
p.on('console', m => m.type() === 'error' && errors.push(m.text())); p.on('pageerror', e => errors.push(e.message));
ctx.on('request', r => { if (!r.url().startsWith(base) && !/^(blob|data):/.test(r.url())) ext.push(r.url()); });
await p.clock.setFixedTime(new Date('2026-12-25T10:00:00')); await p.goto(base);
const t = id => p.locator('#' + id).innerText(), step = s => console.log('ok', which, s);
const income = async v => { await p.click('#openIncome'); await p.locator('.iAmt').first().fill(v); await p.click('#saveInc'); };
const ready = () => p.waitForFunction(() => document.getElementById('ocrStatus').dataset.busy === 'false', null, { timeout: 60000 });
const add = async (amt, cat, date, store = '') => { await p.click('#manual'); await p.fill('#fAmount', amt); await p.fill('#fStore', store); if (date) await p.fill('#fDate', date); await p.check(`input[value=${cat}]`, { force: true }); await p.click('#saveExp'); };
const noScroll = async () => assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, '橫向溢出');
const flow = {
  async mobile() {
    assert.match(await t('remind'), /先輸入/); await p.screenshot({ path: shot('0_空白') }); await noScroll();
    await income('250,000'); assert.equal(await t('left'), '¥250,000'); step('收入');
    await p.setInputFiles('#camFile', R + 'dev/d2_jp_super.jpg'); await p.screenshot({ path: shot('1_辨識中') }); await ready();
    assert.equal(await p.inputValue('#fAmount'), '3268'); assert.equal(await p.inputValue('#fDate'), '2026-12-06'); assert.equal(await p.inputValue('#fStore'), 'スーパーひまわり'); await p.screenshot({ path: shot('2_確認') });
    await p.click('#photo button'); await p.screenshot({ path: shot('2b_放大小票') }); await p.click('#photo button'); await p.fill('#fStore', 'ひまわり'); await p.click('#saveExp'); assert.equal(await t('left'), '¥246,732'); assert.match(await p.locator('#toast').innerText(), /還剩 ¥246,732/); step('小票入帳並可修改');
    await p.setInputFiles('#albumFile', R + 'dev/d5_jp_taxi.jpg'); await ready(); assert.equal(await p.locator('input[value=transport]').isChecked(), true); await p.click('#saveExp'); step('相簿選圖');
    await add('80000', 'housing', '2026-12-01', '家賃'); await add('6930', 'food', '2026-12-20', '居酒屋'); await add('12800', 'shopping', '2026-12-18'); await add('1978', 'medical', '2026-12-15', 'ココロ薬局');
    assert.equal(await t('left'), '¥142,724'); assert.match(await t('cats'), /交通\s*¥2,300\s*2\.1%/); await p.waitForTimeout(400); await p.screenshot({ path: shot('3_首頁'), fullPage: true }); await noScroll();
    await p.reload(); assert.equal(await t('left'), '¥142,724'); step('重新整理後仍在');
    await p.click('#next'); assert.match(await t('month'), /2027年1月/); assert.equal(await t('left'), '—'); await p.click('#openIncome'); await p.click('#copyInc'); await p.click('#saveInc'); assert.equal(await t('left'), '¥250,000'); await p.click('#prev'); assert.equal(await t('left'), '¥142,724'); step('換月分開');
    await p.setViewportSize({ width: 320, height: 640 }); await noScroll(); await p.click('#manual'); await p.screenshot({ path: shot('4_320寬手動輸入') });
  },
  async desktop() {
    await income('30000'); await add('27500', 'food'); assert.match(await t('remind'), /快用完了，只剩 8%/);
    await add('5000', 'fun'); assert.equal(await t('leftLabel'), '超支'); assert.equal(await t('left'), '¥2,500'); await p.waitForTimeout(400); await p.screenshot({ path: shot('1_超支') }); step('超支');
    await p.locator('.entry', { hasText: '娛樂' }).click(); await p.fill('#fAmount', '1000'); await p.click('#saveExp'); assert.equal(await t('left'), '¥1,500'); step('修改');
    await p.locator('.entry', { hasText: '娛樂' }).click(); await p.click('#del'); assert.equal(await t('left'), '¥2,500'); await p.click('#toast .link'); assert.equal(await t('left'), '¥1,500'); step('刪除與復原');
    await p.setInputFiles('#albumFile', R + 'holdout/h5_faded.jpg'); await ready(); assert.match(await t('eAmount'), /不太確定/); await p.screenshot({ path: shot('2_不確定欄位') }); await p.click('#saveExp');
    await p.setInputFiles('#albumFile', R + 'holdout/h5_faded.jpg'); await ready(); await p.click('#saveExp'); assert.match(await t('eForm'), /已有同一天/); await p.locator('#expense [data-close]').click(); step('重複提醒');
    await p.setInputFiles('#albumFile', R + 'dev/d4_tw_restaurant.jpg'); await ready(); assert.match(await t('eAmount'), /新台幣/); await p.locator('#expense [data-close]').click(); step('幣別不符提醒');
    await p.setInputFiles('#albumFile', { name: 'x.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('bad') }); await p.waitForFunction(() => /打不開/.test(document.getElementById('ocrStatus').textContent)); await p.locator('#expense [data-close]').click(); step('壞檔');
    await p.emulateMedia({ colorScheme: 'dark' }); await p.waitForTimeout(600); await p.screenshot({ path: shot('3_深色') });
  },
  async lang() { // 切換、偵測、保存，以及每種語言都沒有殘留別種文字
    const { TEXT, LANGS } = await import('../js/i18n.js');
    await income('250000'); await add('6930', 'food', '2026-12-20', 'ABC'); await add('2300', 'transport'); await p.setInputFiles('#albumFile', R + 'holdout/h5_faded.jpg'); await ready(); await p.click('#saveExp');
    for (const [i, l] of LANGS.entries()) {
      await p.click('#openSettings'); await p.selectOption('#lang', l.id); assert.equal(await p.inputValue('#cur'), 'JPY'); await p.locator('#settings [data-close]').click(); await p.reload();
      assert.equal(await p.evaluate(() => document.documentElement.lang), l.id); assert.equal(await p.title(), TEXT.app[i]); assert.equal(await t('leftLabel'), TEXT.left[i]); assert.match(await t('cats'), new RegExp(TEXT.c_food[i]));
      await p.click('#manual'); await p.click('#saveExp'); assert.equal(await t('eForm'), TEXT.noAmount[i]); await p.locator('#expense [data-close]').click();
      if (l.id === 'en') { const han = await p.evaluate(() => { const w = document.createTreeWalker(document.body, 4), o = []; while (w.nextNode()) { const n = w.currentNode; if (/[\u3040-\u30ff\u4e00-\u9fff]/.test(n.data) && !n.parentElement.closest('#lang,.entry,datalist,pre')) o.push(n.data); } return o; }); assert.deepEqual(han, []); }
      await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(400); await noScroll(); await p.screenshot({ path: shot(l.id), fullPage: true }); await p.click('#openSettings'); await p.screenshot({ path: shot(l.id + '_設定') }); await p.locator('#settings [data-close]').click(); await p.setViewportSize({ width: 1280, height: 860 }); step(l.name);
    }
    const seen = new Set(); await p.setViewportSize({ width: 390, height: 844 });
    for (const th of ['peach', 'sky', 'lavender', 'lemon', 'mint']) { await p.click('#openSettings'); await p.check(`input[value=${th}]`, { force: true }); await p.waitForTimeout(300); await p.screenshot({ path: shot('色_' + th + '_設定') }); await p.locator('#settings [data-close]').click(); await p.reload(); assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), th); for (const colorScheme of ['dark', 'light']) { await p.emulateMedia({ colorScheme }); await p.waitForTimeout(400); const bg = await p.evaluate(() => getComputedStyle(document.body).backgroundColor); seen.add(bg); assert.equal(await p.evaluate(() => document.querySelector('meta[name=theme-color]').content), bg); await p.screenshot({ path: shot('色_' + th + '_' + colorScheme) }); } } assert.equal(seen.size, 10, '五組深淺底色都不同'); step('五種顏色，重新整理後仍在');
    for (const [loc, id] of [['zh-CN', 'zh-Hans'], ['ja-JP', 'ja'], ['en-US', 'en'], ['zh-HK', 'zh-Hant']]) { const c = await b.newContext({ locale: loc }), q = await c.newPage(); await q.goto(base); assert.equal(await q.evaluate(() => document.documentElement.lang), id); await c.close(); } step('依瀏覽器語言偵測');
  },
  async helper() {
    const q = async id => { await p.click(`[data-q=${id}]`); return t('helpText'); };
    await p.click('#openHelper'); assert.match(await q('today'), /先告訴我收入/); await p.click('#helpAct'); await p.locator('.iAmt').first().fill('100000'); await p.click('#saveInc'); assert.equal(await t('left'), '¥100,000'); step('沒有收入時帶去輸入');
    await add('9000', 'food', '2026-11-10'); await add('50000', 'food', '2026-11-28'); await p.click('#now'); await add('30000', 'food', '2026-12-10'); await add('5000', 'fun', '2026-12-11');
    await p.click('#openHelper'); assert.match(await q('today'), /¥9,285 .*¥65,000.* 7 天/); assert.match(await q('top'), /餐飲花最多，共 ¥30,000，占 85\.7%（1 筆）/); assert.match(await q('compare'), /25 日.*¥35,000.*¥9,000 多 ¥26,000/); step('今天、最多、比上月');
    await q('buy'); await p.fill('#helpAmt', '30000'); await p.press('#helpAmt', 'Enter'); assert.match(await t('helpText'), /還剩 ¥35,000。.*¥9,285 變成 ¥5,000/); await p.waitForTimeout(300); await p.screenshot({ path: shot('1_買得起嗎') }); await p.fill('#helpAmt', '70000'); await p.click('#helpCalc'); assert.match(await t('helpText'), /超支 ¥5,000/); await p.fill('#helpAmt', 'abc'); await p.click('#helpCalc'); assert.match(await t('helpText'), /大於 0/); step('買這個還夠嗎');
    await p.setViewportSize({ width: 390, height: 844 }); for (const l of ['zh-Hans', 'ja', 'en', 'zh-Hant']) { await p.locator('#helper [data-close]').click(); await p.click('#openSettings'); await p.selectOption('#lang', l); await p.locator('#settings [data-close]').click(); await p.click('#openHelper'); await q('today'); await p.waitForTimeout(300); await p.screenshot({ path: shot(l) }); } step('四種語言');
    await p.locator('#helper [data-close]').click(); await p.click('#prev'); await p.click('#openHelper'); assert.equal(await p.locator('[data-q=buy]').count(), 0); assert.match(await q('result'), /先告訴我收入/); step('過去月份');
  },
  async anim() { // 動畫會換上、真的在動，減少動態時停在靜態圖
    const src = () => p.locator('#mascot').getAttribute('src'), moving = async s => { const a = []; for (let i = 0; i < 8; i++) { a.push((await p.locator(s).screenshot()).toString('base64')); await p.waitForTimeout(180); } return p.evaluate(async list => { // 差 8 級以上才算看得出來的變化，略過繪圖雜訊
      const px = []; for (const x of list) { const i = await createImageBitmap(await (await fetch('data:image/png;base64,' + x)).blob()), c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); px.push(c.getImageData(0, 0, i.width, i.height).data); }
      const kinds = []; for (const d of px) if (!kinds.some(k => k.length === d.length && k.every((v, i) => Math.abs(v - d[i]) < 8))) kinds.push(d); return kinds.length; }, a); };
    const see = async face => { await p.waitForFunction(f => document.getElementById('mascot').src.endsWith(`art/${f}-anim.webp`), face); assert.ok(await moving('#mascot') > 2, face + ' 沒有動'); step(face); };
    await see('ask'); await income('100000'); await see('happy'); assert.match(await p.locator('#entries .mascot').getAttribute('src'), /ready-anim/); assert.ok(await moving('#entries .mascot') > 2); step('ready');
    await add('72000', 'food'); await see('think'); await add('20000', 'food'); await see('worry'); await add('25000', 'food'); await see('over');
    await p.click('#openHelper'); await p.waitForFunction(() => /happy-anim/.test(document.getElementById('helpFace').src)); await p.locator('#helper [data-close]').click();
    await p.emulateMedia({ reducedMotion: 'reduce' }); await p.waitForFunction(() => document.getElementById('mascot').getAttribute('src') === 'art/over.webp'); await p.reload(); await p.waitForTimeout(800); assert.equal(await src(), 'art/over.webp'); assert.equal(await moving('#mascot'), 1); step('減少動態效果時靜止');
  },
  async install() {
    const card = () => p.locator('#installCard').isVisible(), fire = outcome => p.evaluate(o => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => { window.asked = (window.asked || 0) + 1; }; e.userChoice = Promise.resolve({ outcome: o }); window.dispatchEvent(e); return e.defaultPrevented; }, outcome);
    const app = await (await ctx.newCDPSession(p)).send('Page.getAppManifest'); assert.deepEqual(app.errors, []);
    assert.equal(await card(), true); await p.click('#installGo'); assert.equal(await p.locator('#steps li').count(), 3); assert.match(await t('steps'), /Chrome 或 Edge/); assert.equal(await p.locator('#moveBox').isVisible(), false); await p.waitForTimeout(300); await p.screenshot({ path: shot('1_電腦步驟') }); await p.locator('#installDlg [data-close]').click(); step('沒有安裝事件時顯示步驟');
    assert.equal(await fire('dismissed'), true); assert.equal(await t('installGo'), '安裝 App'); await p.click('#installGo'); assert.equal(await p.evaluate(() => window.asked), 1); await p.waitForFunction(() => document.getElementById('installGo').textContent === '看安裝步驟'); assert.equal(await card(), true); step('可以一鍵安裝，取消後不壞');
    await fire('accepted'); await p.click('#installGo'); await p.evaluate(() => window.dispatchEvent(new Event('appinstalled'))); assert.equal(await card(), false); assert.match(await p.locator('#toast').innerText(), /已經安裝/); step('裝好後卡片消失');
    await p.reload(); await p.click('#installLater'); assert.equal(await card(), false); await p.reload(); assert.equal(await card(), false); await p.click('#openSettings'); assert.equal(await p.locator('#installSet').isVisible(), true); step('先不用會記住，設定裡仍可安裝');
    assert.match(await t('offState'), /68 MB/); await p.click('#offGet'); await p.waitForFunction(() => /已準備好/.test(document.getElementById('offState').textContent), null, { timeout: 60000 }); assert.equal(await p.locator('#offGet').isVisible(), false); await p.locator('#settings [data-close]').click(); step('下載離線辨識');
    await ctx.setOffline(true); await p.reload(); await p.setInputFiles('#albumFile', { name: 'd.jpg', mimeType: 'image/jpeg', buffer: fs.readFileSync(R + 'holdout/h1_jp_drug.jpg') }); await ready(); assert.equal(await p.inputValue('#fAmount'), '1978'); await ctx.setOffline(false); step('關網路後打開並讀小票');
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: 'zh-TW', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1' }), q = await c.newPage(); await q.goto(base); await q.waitForTimeout(500); await q.screenshot({ path: shot('2_手機首頁') });
    await q.click('#installGo'); assert.match(await q.locator('#steps').innerText(), /加入主畫面/); assert.equal(await q.locator('#moveBox').isVisible(), false); await q.locator('#installDlg [data-close]').click();
    await q.click('#openIncome'); await q.locator('.iAmt').first().fill('250000'); await q.click('#saveInc'); await q.click('#installGo'); assert.equal(await q.locator('#moveBox').isVisible(), true); const [d] = await Promise.all([q.waitForEvent('download'), q.click('#moveExport')]); assert.match(d.suggestedFilename(), /kakeibo_/); await q.waitForTimeout(300); await q.screenshot({ path: shot('3_iPhone步驟') }); await q.locator('#installDlg [data-close]').click(); await q.click('#openSettings'); await q.locator('#offGet').scrollIntoViewIfNeeded(); await q.screenshot({ path: shot('4_設定') }); await c.close(); step('iPhone 步驟與搬移提醒');
  },
  async camera() {
    await income('200000'); await p.click('#shoot'); await p.waitForFunction(() => document.getElementById('video').videoWidth > 0); await p.waitForTimeout(500); await p.screenshot({ path: shot('1_相機') }); await p.click('#snap'); await ready();
    assert.equal(await p.inputValue('#fAmount'), '842'); assert.equal(await p.evaluate(() => document.getElementById('video').srcObject), null); await p.click('#saveExp'); assert.equal(await t('left'), '¥199,158'); step('網路攝影機拍照入帳，相機已關閉');
    const side = await p.evaluate(async () => { const i = await createImageBitmap(await (await fetch('tests/receipts/dev/d1_jp_konbini.jpg')).blob()); const c = document.createElement('canvas'); c.width = i.height; c.height = i.width; const x = c.getContext('2d'); x.translate(0, c.height); x.rotate(-Math.PI / 2); x.drawImage(i, 0, 0); return c.toDataURL('image/jpeg', .9).split(',')[1]; });
    await p.setInputFiles('#albumFile', { name: 's.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(side, 'base64') }); await ready(); assert.equal(await p.inputValue('#fAmount'), '842'); step('橫拍自動轉正'); await p.locator('#expense [data-close]').click();
    await p.waitForTimeout(500); await ctx.setOffline(true); await p.reload(); assert.equal(await t('left'), '¥199,158'); await p.setInputFiles('#albumFile', { name: 'd.jpg', mimeType: 'image/jpeg', buffer: fs.readFileSync(R + 'holdout/h1_jp_drug.jpg') }); await ready(); assert.equal(await p.inputValue('#fAmount'), '1978'); step('離線可用含辨識');
  },
  async data() {
    await add('500', 'food', '2026-11-30'); assert.match(await t('month'), /11月/); assert.match(await t('remind'), /還沒輸入收入。這個月已花 ¥500/); step('零收入有支出、舊月份');
    await p.click('#now'); assert.match(await t('entries'), /還沒有支出/); await p.click('#manual'); await p.click('#saveExp'); assert.match(await t('eForm'), /大於 0/); await p.fill('#fAmount', '-5'); await p.click('#saveExp'); assert.match(await t('eForm'), /大於 0/); await p.fill('#fAmount', '5'); await p.click('#saveExp'); assert.match(await t('eForm'), /分類/); await p.locator('#expense [data-close]').click(); step('輸入檢查');
    await add('300', 'fun', '', '<img src=x onerror=alert(1)>'); assert.match(await t('entries'), /<img/); step('店名不會被當成 HTML');
    await p.click('#openSettings'); const [d] = await Promise.all([p.waitForEvent('download'), p.click('#export')]); await d.saveAs('tests/out/backup.json'); await p.setInputFiles('#importFile', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from('{"v":9}') }); await p.waitForFunction(() => document.getElementById('eImport').textContent); await p.locator('#settings [data-close]').click();
    await p.locator('.entry').click(); await p.click('#del'); await p.click('#openSettings'); await p.setInputFiles('#importFile', 'tests/out/backup.json'); await p.click('#importYes'); assert.match(await t('entries'), /<img/); step('匯出、壞檔拒絕、匯入');
    await p.click('#openSettings'); await p.selectOption('#cur', 'USD'); await p.locator('#settings [data-close]').click(); await income('10.10'); assert.equal(await t('left'), '−US$289.90'.replace('−', '')); await p.click('#openSettings'); await p.selectOption('#cur', 'JPY'); assert.match(await t('eCur'), /不能改/); assert.equal(await p.inputValue('#cur'), 'USD'); step('幣別');
    await p.locator('#settings [data-close]').click(); await p.evaluate(() => localStorage.setItem('kakeibo.v1', '{壞')); await p.reload(); assert.match(await p.locator('#toast').innerText(), /讀不出來/); assert.equal(await p.evaluate(() => localStorage.getItem('kakeibo.v1.broken')), '{壞'); step('損壞資料另存');
    await p.clock.setFixedTime(new Date('2027-01-01T00:10:00')); await p.reload(); assert.match(await t('month'), /2027年1月/); step('跨年換月');
  } };
try { await flow[which](); } catch (e) { console.log('FAIL', which, e.message.slice(0, 600)); await p.screenshot({ path: `tests/out/fail_${which}.png` }); process.exitCode = 1; }
console.log(which, 'console 錯誤', errors, '外部連線', ext); await b.close();
