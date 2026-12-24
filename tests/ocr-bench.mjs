// 用真正的瀏覽器跑 OCR，把原始文字行存成 json。node tests/ocr-bench.mjs <port> <engine,...> <dev|holdout>
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const [port, engines, set] = process.argv.slice(2);
const files = fs.readdirSync(`tests/receipts/${set}`).filter(f => f.endsWith('.jpg'));
const b = await chromium.launch({ channel: 'chrome' });
fs.mkdirSync('tests/out', { recursive: true });
for (const eng of engines.split(',')) {
  const p = await b.newPage(); p.on('console', m => m.type() === 'error' && console.log('ERR', m.text())); p.on('pageerror', e => console.log('PE', e.message));
  await p.goto(`http://localhost:${port}/tests/bench.html`);
  const res = await p.evaluate(async ({ eng, files, set }) => {
    const { PaddleOCR } = await import('/vendor/ocr/paddleocr.js');
    const t0 = performance.now(); const m = n => ({ url: `/vendor/models/${n}.tar` });
    const ocr = await PaddleOCR.create({ textDetectionModelName: eng + '_det', textDetectionModelAsset: m(eng + '_det'), textRecognitionModelName: eng + '_rec', textRecognitionModelAsset: m(eng + '_rec'), worker: true, ortOptions: { backend: 'wasm', wasmPaths: location.origin + '/vendor/ocr/', numThreads: 1, simd: true } });
    const init = performance.now() - t0, out = {};
    for (const f of files) { const blob = await (await fetch(`/tests/receipts/${set}/${f}`)).blob(); const t = performance.now(); const [r] = await ocr.predict(blob); out[f] = { ms: Math.round(performance.now() - t), items: r.items.map(i => ({ text: i.text, score: +i.score.toFixed(3), poly: i.poly })) }; }
    return { init: Math.round(init), out };
  }, { eng, files, set });
  fs.writeFileSync(`tests/out/${eng}_${set}.json`, JSON.stringify(res));
  console.log('\n###', eng, 'init', res.init); for (const [f, r] of Object.entries(res.out)) console.log(f, r.ms + 'ms', r.items.map(i => i.text).join(' ¦ '));
  await p.close();
}
await b.close();
