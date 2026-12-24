// 裝置端辨識。照片只在瀏覽器裡處理，不會上傳。
import { parseReceipt } from './parse.js';
import { t } from './i18n.js';
const BASE = new URL('../vendor/', import.meta.url).href, MODELS = ['PP-OCRv6_small_det', 'PP-OCRv6_small_rec'], CACHE = 'kakeibo-ocr-v1';
let engine = null;

async function fetchModel(name, onBytes) {
  const url = `${BASE}models/${name}.tar`, cache = globalThis.caches ? await caches.open(CACHE).catch(() => null) : null;
  let res = await cache?.match(url);
  if (!res) {
    const r = await fetch(url); if (!r.ok) throw new Error(`model ${r.status}`);
    const reader = r.body.getReader(), chunks = [];
    for (let x; !(x = await reader.read()).done;) { chunks.push(x.value); onBytes(x.value.length); }
    res = new Response(new Blob(chunks)); await cache?.put(url, res.clone()).catch(() => {});
  }
  return URL.createObjectURL(await res.blob());
}
// 模型與引擎都在快取裡，才算離線可用
export async function offlineReady() {
  if (!globalThis.caches) return false;
  const c = await caches.open(CACHE), need = [...MODELS.map(m => `${BASE}models/${m}.tar`), BASE + 'ocr/paddleocr.js', BASE + 'ocr/ort-wasm-simd-threaded.jsep.wasm'];
  return (await Promise.all(need.map(u => c.match(u)))).every(Boolean);
}
export function prepare(onStatus = () => {}) {
  engine ??= (async () => {
    let got = 0; const urls = await Promise.all(MODELS.map(m => fetchModel(m, n => { got += n; onStatus(t('stModel', { p: Math.min(99, Math.round(got / 312115.2)) })); })));
    onStatus(t('stStart'));
    const { PaddleOCR } = await import(BASE + 'ocr/paddleocr.js');
    try {
      return await PaddleOCR.create({ textDetectionModelName: MODELS[0], textDetectionModelAsset: { url: urls[0] }, textRecognitionModelName: MODELS[1], textRecognitionModelAsset: { url: urls[1] }, worker: true, ortOptions: { backend: 'wasm', wasmPaths: BASE + 'ocr/', numThreads: 1, simd: true } });
    } finally { urls.forEach(u => URL.revokeObjectURL(u)); }
  })().catch(e => { engine = null; throw e; });
  return engine;
}

// 依 EXIF 轉正、縮到 2200 px 以內，再依需要旋轉
export async function toCanvas(source, turns = 0) {
  const img = await createImageBitmap(source, { imageOrientation: 'from-image' });
  const k = Math.min(1, 2200 / Math.max(img.width, img.height)), w = Math.round(img.width * k), h = Math.round(img.height * k), side = turns % 2;
  const c = document.createElement('canvas'); c.width = side ? h : w; c.height = side ? w : h;
  const x = c.getContext('2d'); x.translate(c.width / 2, c.height / 2); x.rotate(turns * Math.PI / 2); x.drawImage(img, -w / 2, -h / 2, w, h); img.close();
  return c;
}
export async function recognize(canvas, today, onStatus) {
  const ocr = await prepare(onStatus); onStatus(t('stRead'));
  const [r] = await ocr.predict(canvas);
  return parseReceipt(r.items, today);
}
