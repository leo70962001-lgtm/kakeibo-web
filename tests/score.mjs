// 用已存的 OCR 結果評分解析：node tests/score.mjs <engine> <dev|holdout>
import fs from 'node:fs'; import { parseReceipt } from '../js/parse.js';
const [eng, set] = process.argv.slice(2);
const { out } = JSON.parse(fs.readFileSync(`tests/out/${eng}_${set}.json`)); const specs = JSON.parse(fs.readFileSync(`tests/receipts/${set}.json`));
const tot = {}; for (const s of specs) { const p = parseReceipt(out[s.id + '.jpg'].items, '2026-12-25'); const row = ['store', 'date', 'amount', 'category'].map(k => { const ok = p[k].value === s.expect[k]; tot[k] = (tot[k] || 0) + ok; return `${ok ? 'O' : 'X'} ${k}=${p[k].value}${p[k].sure ? '' : '?'}${ok ? '' : ` (應為 ${s.expect[k]})`}`; }); console.log(s.id, row.join(' | '), p.currency, p.amount.options.join('/')); }
console.log(eng, set, tot, '/', specs.length);
