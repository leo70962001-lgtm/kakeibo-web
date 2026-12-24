import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
const { platformOf } = await import('../js/install.js'); const { TEXT } = await import('../js/i18n.js');
test('平台判斷', () => { const I = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Version/26.0 Mobile/15E148 Safari/604.1'; for (const [ua, n, want] of [[I, 5, 'ios'], ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605', 5, 'ios'], ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605', 0, 'desktop'], [I + ' Line/15.0', 5, 'inapp'], ['Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile', 5, 'android'], ['Mozilla/5.0 (Windows NT 10.0) Chrome/140 Online/1', 10, 'desktop']]) assert.equal(platformOf(ua, n), want, ua); });
test('安裝步驟四語都是三步', () => { for (const k of ['ios', 'android', 'desktop', 'inapp']) for (const s of TEXT['st_' + k]) assert.equal(s.split('|').length, 3, s); });
test('manifest 圖檔都存在', () => { for (const i of JSON.parse(fs.readFileSync('manifest.webmanifest')).icons) assert.ok(fs.existsSync(i.src)); });
