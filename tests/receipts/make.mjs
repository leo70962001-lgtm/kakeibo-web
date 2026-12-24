// 產生自製測試小票：HTML 排版 → Chrome 截圖 → 模擬手機拍照（歪斜、陰影、雜訊、模糊）
// 店名、地址、電話均為虛構。用法：node tests/receipts/make.mjs dev|holdout
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
const set = process.argv[2] || 'dev';
const dir = path.dirname(new URL(import.meta.url).pathname.slice(1));
const specs = JSON.parse(fs.readFileSync(path.join(dir, set + '.json'), 'utf8'));
const out = path.join(dir, set); fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome' });
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
await Promise.all(specs.map(async s => {
  const p = await b.newPage({ viewport: { width: 1200, height: 1700 } });
  const lines = s.lines.map(l => {
    if (l === '---') return '<hr>';
    const big = l.startsWith('#'); const c = l.startsWith('^') || big; const t = l.replace(/^[#^]/, '');
    const seg = t.split('|'); const z = seg.length > 1 ? seg.pop() : undefined; const a = seg.join('   ');
    return `<div class="${big ? 'big ' : ''}${c ? 'c' : ''}"><span>${esc(a)}</span>${z !== undefined ? `<span>${esc(z)}</span>` : ''}</div>`;
  }).join('');
  const e = s.effect || {};
  await p.setContent(`<style>body{margin:0;background:${e.bg || '#6b5a48'};height:1700px;overflow:hidden;display:grid;place-items:center}
  #r{width:${s.width || 640}px;box-sizing:border-box;padding:44px 36px;background:#fbfaf6;color:${e.ink || '#222'};font:${s.size || 26}px/1.5 ${s.font || "'MS Gothic','MingLiU',monospace"};transform:perspective(1800px) rotate(${e.rot || 0}deg) rotateX(${e.rx || 0}deg) rotateY(${e.ry || 0}deg);box-shadow:0 12px 40px #0008}
  #r div{display:flex;justify-content:space-between;white-space:pre}#r .c{justify-content:center}.big{font-size:1.5em;font-weight:bold}hr{border:0;border-top:2px dashed #444}</style><div id=r>${lines}</div>`);
  const png = (await p.screenshot()).toString('base64');
  const jpg = await p.evaluate(async ({ png, e }) => {
    const i = new Image(); i.src = 'data:image/png;base64,' + png; await i.decode();
    const c = document.createElement('canvas'); c.width = 1200; c.height = 1700; const x = c.getContext('2d');
    x.filter = `blur(${e.blur || 0}px)`; x.drawImage(i, 0, 0); x.filter = 'none';
    if (e.shadow) { const g = x.createLinearGradient(0, 0, 1200, 1700); g.addColorStop(.2, 'rgba(0,0,0,0)'); g.addColorStop(.8, `rgba(0,0,0,${e.shadow})`); x.fillStyle = g; x.fillRect(0, 0, 1200, 1700); }
    const d = x.getImageData(0, 0, 1200, 1700); let seed = 7; const n = e.noise || 0;
    for (let k = 0; k < d.data.length; k += 4) { seed = (seed * 16807) % 2147483647; const v = (seed / 2147483647 - .5) * n; d.data[k] += v; d.data[k + 1] += v; d.data[k + 2] += v; }
    x.putImageData(d, 0, 0); return c.toDataURL('image/jpeg', e.q || .85).split(',')[1];
  }, { png, e });
  fs.writeFileSync(path.join(out, s.id + '.jpg'), Buffer.from(jpg, 'base64')); await p.close();
}));
await b.close(); console.log('ok', specs.length);
