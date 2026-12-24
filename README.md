# 餘款帳本 kakeibo-web

輸入每月收入，拍小票記支出，看還剩多少、花在哪裡。純靜態網頁，資料存在瀏覽器，辨識在裝置上執行。

- 啟動：`node tools/serve.mjs 5260`，或 launch.json 的 `kakeibo-web`
- 計算測試：`node --test tests/money.test.mjs`
- 操作測試（可並行）：`node tests/e2e.mjs http://localhost:5260/ mobile`，另有 `desktop`、`camera`、`data`
- 版面檢查：`node tests/contrast.mjs http://localhost:5260/ [語言] [主題]`
- 單張小票：`node tests/one.mjs http://localhost:5260/ <圖檔>`
- 辨識測試：`node tests/ocr-bench.mjs 5260 PP-OCRv6_small dev`，再 `node tests/score.mjs PP-OCRv6_small dev`
- 重新打包辨識引擎：`npm ci --ignore-scripts` 後 `node tools/build-ocr.mjs`

| 檔案 | 用途 |
|---|---|
| `js/money.js` | 餘額、比例、提醒（純計算） |
| `js/parse.js` | 從文字找店名、日期、總額、分類 |
| `js/ocr.js` | 載入模型、照片前處理 |
| `js/store.js` | localStorage 與備份檢查 |
| `js/app.js` | 畫面操作 |
| `js/i18n.js` | 四種語言的介面文字，新增文字要四語都填 |
| `js/install.js` | 安裝成 App：平台判斷與安裝事件。安裝條件用 `node tests/installable.mjs <url>` 查 |
| `js/helper.js` | 小幫手「餘餘」的問答計算 |
| `art/` | 角色六種表情（Gemini 生成），介面顏色定義在 `style.css` 的 `html[data-theme]` |
| `sw.js` | 離線快取。改了 `vendor/ocr` 要換快取版號 |

辨識引擎 [PaddleOCR.js](https://github.com/PaddlePaddle/PaddleOCR)（Apache-2.0）、onnxruntime-web 1.24.3（MIT）。版本需一致，因為 worker 內含 ORT 1.24.3。第三方授權見 [vendor/licenses](vendor/licenses/README.md)。
