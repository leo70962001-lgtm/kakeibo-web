// 把 PaddleOCR.js 打包到 vendor/ocr（網站本身不需打包）。worker 已內含 OpenCV 與 ORT，
// 主執行緒用不到，因此以空模組取代，省下約 10 MB。
import { build } from 'esbuild';
import fs from 'node:fs';
const pkg = 'node_modules/@paddleocr/paddleocr-js/dist/';
fs.mkdirSync('vendor/ocr/assets', { recursive: true });
await build({
  entryPoints: [pkg + 'index.mjs'], bundle: true, minify: true, format: 'esm', outfile: 'vendor/ocr/paddleocr.js',
  plugins: [{ name: 'stub', setup(b) {
    b.onResolve({ filter: /^(@techstark\/opencv-js|onnxruntime-web.*)$/ }, a => ({ path: a.path, namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'module.exports = {};', loader: 'js' }));
  } }],
});
const w = fs.readdirSync(pkg + 'assets').find(f => /^worker-entry.*\.js$/.test(f));
fs.copyFileSync(pkg + 'assets/' + w, 'vendor/ocr/assets/' + w);
for (const f of ['ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.wasm'])
  fs.copyFileSync('node_modules/onnxruntime-web/dist/' + f, 'vendor/ocr/' + f);
console.log(fs.readdirSync('vendor/ocr', { recursive: true }));
