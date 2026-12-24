// 逐一計算可見文字與實際底色的對比，並檢查觸控目標與橫向溢出。node tests/contrast.mjs <url>
import { chromium } from 'playwright-core';
const b = await chromium.launch({ channel: 'chrome' }), base = process.argv[2];
const state = spent => ({ v: 1, settings: { currency: 'JPY', warnPct: 30 }, income: { '2026-12': [{ id: 'a', name: '薪資', amount: 100000 }] }, expenses: [{ id: '1', date: '2026-12-03', amount: spent, store: 'テスト', category: 'food', note: 'x', source: 'receipt', at: 1 }, { id: '2', date: '2026-12-04', amount: 500, store: '', category: 'transport', note: '', source: 'manual', at: 2 }] });
await Promise.all(['light', 'dark'].flatMap(c => [320, 390, 768, 1280].map(async w => {
  const p = await (await b.newContext({ viewport: { width: w, height: 800 }, colorScheme: c, reducedMotion: 'reduce' })).newPage(); await p.clock.setFixedTime(new Date('2026-12-25T10:00:00')); await p.goto(base);
  for (const [lv, spent] of [['ok', 20000], ['warn', 75000], ['danger', 93000], ['over', 120000]]) for (const dlg of [null, 'openSettings', 'openIncome', 'manual']) {
    await p.evaluate(s => localStorage.setItem('kakeibo.v1', JSON.stringify(s)), state(spent)); await p.reload(); if (dlg) await p.click('#' + dlg);
    const bad = await p.evaluate(() => {
      const rgb = s => { const m = s.match(/[\d.]+/g)?.map(Number) || [0, 0, 0, 0]; return /srgb/.test(s) ? [m[0] * 255, m[1] * 255, m[2] * 255, m[3] ?? 1] : [m[0], m[1], m[2], m[3] ?? 1]; };
      const lum = c => c.slice(0, 3).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((t, v, i) => t + v * [.2126, .7152, .0722][i], 0), out = [], root = document.querySelector('dialog[open]') || document.body;
      const mix = (f, g) => f.slice(0, 3).map((v, i) => v * f[3] + g[i] * (1 - f[3]));
      const bg = e => { const st = []; for (let n = e; n; n = n.parentElement) { const s = getComputedStyle(n); st.push(rgb(s.backgroundColor)); if (st.at(-1)[3] === 1) break; } return st.reverse().reduce((g, f) => mix(f, g), [255, 255, 255]); };
      for (const e of root.querySelectorAll('*')) { if (!e.checkVisibility() || e.closest('dialog:not([open]),#toast')) continue; const own = [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()); if (own) { if (e.closest('.slip') && !e.closest('dl') && !e.closest('.remind')) continue; const g = bg(e), f = mix(rgb(getComputedStyle(e).color), g), [a, z] = [lum(f), lum(g)].sort((x, y) => y - x), r = (a + .05) / (z + .05); if (r < 4.5) out.push(`${r.toFixed(2)} ${e.textContent.trim().slice(0, 12)}`); } const q = e.getBoundingClientRect(); if (e.tagName === 'BUTTON' && q.height < 43.5) out.push(`高 ${q.height | 0} ${e.textContent}`); }
      if (document.documentElement.scrollWidth > innerWidth || root.scrollWidth > root.clientWidth + 1) out.push('橫向溢出'); return [...new Set(out)]; });
    if (bad.length) console.log(c, w, lv, dlg, bad);
  } })));
console.log('檢查完成'); await b.close();
