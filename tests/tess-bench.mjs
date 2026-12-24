// 對照組：tesseract.js（jpn+chi_tra+eng）。語言檔由套件預設 CDN 下載。
import { createWorker } from 'tesseract.js'; import fs from 'node:fs';
const set = process.argv[2]; const w = await createWorker(['jpn', 'chi_tra', 'eng'], 1, { cachePath: process.env.TEMP });
for (const f of fs.readdirSync(`tests/receipts/${set}`).filter(f => f.endsWith('.jpg'))) { const t = Date.now(); const r = await w.recognize(`tests/receipts/${set}/${f}`); console.log(f, Date.now() - t + 'ms', r.data.text.replace(/\s*\n\s*/g, ' ¦ ')); }
await w.terminate();
