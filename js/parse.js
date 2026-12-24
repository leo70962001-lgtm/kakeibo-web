// 把 OCR 的文字框整理成行，再找出店名、日期、總額、分類。只做建議，入帳前一律由使用者確認。
import { isValidDate, isoDate } from './money.js';

const clean = s => s.normalize('NFKC').replace(/[‐‑–—−]/g, '-').trim();
const median = a => [...a].sort((x, y) => x - y)[a.length >> 1] ?? 0;

// 依傾斜角轉正後，把同一高度的文字框合成一行
export function toLines(items) {
  const boxes = items.filter(i => i.text.trim()).map(i => {
    const [a, b, c, d] = i.poly.map(p => Array.isArray(p) ? p : [p.x, p.y]);
    return { text: clean(i.text), score: i.score, cx: (a[0] + b[0] + c[0] + d[0]) / 4, cy: (a[1] + b[1] + c[1] + d[1]) / 4, w: Math.hypot(b[0] - a[0], b[1] - a[1]), h: Math.hypot(d[0] - a[0], d[1] - a[1]), ang: Math.atan2(b[1] - a[1], b[0] - a[0]) };
  });
  if (!boxes.length) return [];
  const wide = boxes.filter(b => b.w > b.h * 3);
  const ang = median((wide.length ? wide : boxes).map(b => b.ang)), sin = Math.sin(-ang), cos = Math.cos(-ang);
  for (const b of boxes) { b.x = b.cx * cos - b.cy * sin; b.y = b.cx * sin + b.cy * cos; }
  const h = median(boxes.map(b => b.h)), lines = [];
  for (const b of boxes.sort((p, q) => p.y - q.y)) {
    const l = lines.at(-1);
    if (l && Math.abs(b.y - l.y) < h * 0.55) { l.parts.push(b); l.y = l.parts.reduce((t, p) => t + p.y, 0) / l.parts.length; }
    else lines.push({ y: b.y, parts: [b] });
  }
  return lines.map(l => {
    l.parts.sort((p, q) => p.x - q.x);
    return { text: l.parts.map(p => p.text).join('  '), h: Math.max(...l.parts.map(p => p.h)) / h, score: Math.min(...l.parts.map(p => p.score)) };
  });
}

// ── 金額 ──
const NUM = /(NT\$|US\$|HK\$|[¥$€])?\s*(-)?\s*(\d{1,3}(?:[,.]\s?\d{3})+(?:\.\d{2})?|\d+(?:\.\d{1,2})?)(?!\d)\s*(円|元|TX|%|点|點|個|项|項|件|枚|名|P\b|ml|kg|g\b|L\b)?/gi;
export function amountsIn(text) {
  const out = [];
  for (const m of text.matchAll(NUM)) {
    if (m[2] || (m[4] && !/円|元|TX/i.test(m[4]))) continue;
    let s = m[3].replace(/\s/g, '');
    const cents = /[,.]\d{3}\.\d{2}$/.test(s) || /^\d+\.\d{1,2}$/.test(s);
    s = cents ? s.replace(/[,.](?=\d{3})/g, '') : s.replace(/[,.]/g, ''); // 「3.268」是千分位逗號被看成句點
    const n = Number(s);
    if (n > 0 && n < 1e8) out.push({ value: n, marked: !!(m[1] || m[4]) || /,/.test(m[3]) });
  }
  return out;
}
const BEST = /総合計|總合計|總計金額|税込合計|含稅總計|お?買上げ?(合?計|金額)|ご?請求(金?額)|應付|应付|實付|实付|實收金額|領収金額|お会計|現計|grandtotal|amountdue|totaldue|balancedue/i;
const GOOD = /合計|合计|總計|総計|总计|(?<!sub)total/i;
const NOT_TOTAL = /小計|小计|subtotal|対象|對象|内消費税|內含|消費税|稅額|税額|ポイント|點數|点数|残高|餘額|余额|値引|割引|折扣|\btax\b|内税|外税/i;
const CASH = /お?預|現金|cash|收現|実収/i, CHANGE = /釣|找零|找錢|找回|change/i;
const PAID = /クレジット|カード|電子マネー|信用卡|支付|悠遊卡|一卡通|suica|pasmo|paypay|visa|master|交通系|line\s?pay/i;

export function findAmount(lines) {
  const cand = []; let cash = null, change = null;
  lines.forEach((l, i) => {
    const t = l.text.replace(/\s/g, '');
    let nums = amountsIn(l.text);
    const best = BEST.test(t), good = GOOD.test(t) && !/小計|小计|subtotal/i.test(t);
    const label = best || good || CASH.test(t) || CHANGE.test(t);
    if (!nums.length && label && lines[i + 1] && !/[\p{L}]{2}/u.test(lines[i + 1].text.replace(/NT|TX/g, ''))) nums = amountsIn(lines[i + 1].text);
    if (!nums.length) return;
    const n = nums.at(-1);
    const bad = NOT_TOTAL.test(t) && !best;
    if (!best && !good && CHANGE.test(t)) { change = n.value; return; }
    if (!best && !good && CASH.test(t)) { cash = n.value; return; }
    if (bad) return;
    const rank = best ? 100 : good ? 90 : PAID.test(t) ? 60 : /金額|金额/.test(t) ? 50 : n.marked ? 10 : 0;
    if (rank) cand.push({ value: n.value, rank, score: l.score });
  });
  const diff = cash !== null && change !== null ? Math.round((cash - change) * 100) / 100 : null;
  if (diff > 0) cand.push({ value: diff, rank: 80, score: 0.9 });
  if (!cand.length && cash) cand.push({ value: cash, rank: 20, score: 0.5 });
  cand.sort((a, b) => b.rank - a.rank || b.value - a.value);
  const top = cand[0];
  if (!top) return { value: null, sure: false, options: [] };
  const conflict = diff !== null && diff !== top.value;
  return { value: top.value, sure: top.rank >= 80 && top.score >= 0.85 && !conflict, options: [...new Set(cand.map(c => c.value))].slice(0, 4) };
}

// ── 日期 ──
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const END = '(?!\\d(?!\\d?:\\d\\d)|\\s*月)'; // 日期後可直接黏著時間 2819:05，但「11-12月」是發票期別
export function findDate(lines, today = isoDate(new Date())) {
  const limit = new Date(today + 'T00:00:00'); limit.setDate(limit.getDate() + 1);
  const ok = (y, m, d) => {
    const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    return isValidDate(iso) && iso <= isoDate(limit) && y >= +today.slice(0, 4) - 10 ? iso : null;
  };
  for (const { text, score } of lines) {
    const hit = (iso, sure = true) => ({ value: iso, sure: sure && score >= 0.8 });
    let m, r;
    if ((m = new RegExp(`(?:令和|R)\\s*(\\d{1,2}|元)\\s*[年./-]\\s*(\\d{1,2})\\s*[月./-]\\s*(\\d{1,2})${END}`).exec(text)) && (r = ok(2018 + (m[1] === '元' ? 1 : +m[1]), m[2], m[3]))) return hit(r);
    if ((m = new RegExp(`(?<!\\d)(20\\d\\d)\\s*[年./-]\\s*(\\d{1,2})\\s*[月./-]\\s*(\\d\\d|\\d)${END}`).exec(text)) && (r = ok(+m[1], m[2], m[3]))) return hit(r);
    if ((m = new RegExp(`(?<!\\d)(1\\d\\d)\\s*[年./-]\\s*(\\d{1,2})\\s*[月./-]\\s*(\\d\\d|\\d)${END}`).exec(text)) && (r = ok(1911 + +m[1], m[2], m[3]))) return hit(r);
    if ((m = /\b([a-z]{3})[a-z]*\.?\s*(\d{1,2})(?:st|nd|rd|th)?,?\s*(20\d\d)/i.exec(text)) && MONTHS.includes(m[1].toLowerCase()) && (r = ok(+m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, m[2]))) return hit(r);
    if ((m = /\b(\d{1,2})\s*([a-z]{3})[a-z]*\.?,?\s*(20\d\d)/i.exec(text)) && MONTHS.includes(m[2].toLowerCase()) && (r = ok(+m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, m[1]))) return hit(r);
    if ((m = /(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](20\d\d)(?!\d)/.exec(text))) { // 美式月/日，月份不合理再當日/月
      if ((r = ok(+m[3], m[1], m[2]))) return hit(r, +m[2] > 12 || m[1] === m[2]);
      if ((r = ok(+m[3], m[2], m[1]))) return hit(r);
    }
    if ((m = new RegExp(`(?<![\\d-])(\\d\\d)\\s*[年/.-]\\s*(\\d{1,2})\\s*[月/.-]\\s*(\\d\\d|\\d)(?!-)${END}`).exec(text)) && (r = ok(2000 + +m[1], m[2], m[3]))) return hit(r);
  }
  return { value: null, sure: false };
}

// ── 店名 ──
const SKIP = /領\s*収|領\s*收|收\s*據|收\s*银|receipt|invoice|發票|発票|明細|tel|電話|电话|fax|〒|登録番号|登錄番号|統編|統一編號|地址|住所|いらっしゃい|ありがとう|謝謝|谢谢|歡迎|欢迎|thank|welcome|order|桌號|テーブル|レジ|車番|車號|隨機碼|格式|賣方|伝票|担当|https?:|www\.|[都道府県市區区町村].*\d|street|road|\bave/i;
const COMPANY = /株式会社|有限会社|股份有限公司|有限公司|\b(inc|ltd|llc)\b/i;
export function findStore(lines) {
  let best = null;
  lines.forEach((l, i) => {
    const t = l.text, digits = (t.match(/\d/g) || []).length, letters = (t.match(/\p{L}/gu) || []).length;
    if (SKIP.test(t) || letters < 2 || digits > 2 || BEST.test(t) || GOOD.test(t) || NOT_TOTAL.test(t) || CASH.test(t) || CHANGE.test(t)) return;
    if (/[¥$€]/.test(t)) return;
    const head = i < Math.max(5, lines.length * 0.25), company = COMPANY.test(t);
    if (!head && !company) return;
    const v = Math.min(l.h, 2) - i * 0.12 * (company ? 0.2 : 1) + (company ? 0.6 : 0);
    if (!best || v > best.v) best = { v, value: t.replace(/\s{2,}/g, ' ').replace(/^[^\p{L}\d]+|[^\p{L}\d)）]+$/gu, ''), sure: l.score >= 0.85 };
  });
  return best ? { value: best.value.slice(0, 40), sure: best.sure } : { value: '', sure: false };
}

// ── 分類 ──
const WORDS = {
  transport: /タクシー|交通(?!系)|鉄道|電鉄|バス|高鐵|台鐵|捷運|計程車|加油|停車|駐車|ガソリン|給油|石油|乗車|運賃|車資|汽油|taxi|uber|parking|railway|高速|客運/i,
  medical: /薬|藥|医院|醫院|診所|クリニック|病院|歯科|牙醫|ドラッグ|pharmacy|clinic|hospital|マスク|処方/i,
  education: /書店|書局|ブックス|文具|學校|学校|補習|塾|講座|bookstore|教材|參考書|參考書|練習本/i,
  fun: /映画|影城|電影|シネマ|カラオケ|ktv|遊園|ゲーム|劇場|cinema|チケット|門票|美術館|水族館/i,
  housing: /家賃|房租|電気料|電費|水道|水費|瓦斯|ガス料金|電信|通信料|携帯|物業|管理費/i,
  grocery: /スーパー|マート|超商|超市|便利|コンビニ|全聯|家樂福|セブン|ローソン|ファミリー|7-?eleven|イオン|市場|生鮮|market|grocery|ストア|百圓|百均/i,
  food: /レストラン|食堂|居酒屋|ラーメン|寿司|焼肉|焼き鳥|カフェ|珈琲|咖啡|餐|麵|麺|飯店|小吃|火鍋|茶飲|飲料店|cafe|coffee|restaurant|pizza|burger|bakery|パン屋|定食|テーブル|桌號|人數/i,
  shopping: /百貨|デパート|ユニクロ|uniqlo|無印|家電|電器|ホーム|服|靴|鞋|衣料|ニトリ|ikea|3c|収納/i,
};
export function guessCategory(store, lines) {
  const body = lines.map(l => l.text).join('\n'), score = {};
  for (const [id, re] of Object.entries(WORDS)) score[id] = (re.test(store) ? 3 : 0) + (re.test(body) ? 1 : 0);
  const [id, v] = Object.entries(score).sort((a, b) => b[1] - a[1])[0];
  return { value: v ? id : 'other', sure: v >= 3 };
}

export function guessCurrency(lines) {
  const t = lines.map(l => l.text).join('\n');
  if (/NT\$|\dTX|統編|統一編號|電子發票|中華民國|悠遊卡/.test(t)) return 'TWD';
  if (/HK\$/.test(t)) return 'HKD';
  if (/€/.test(t)) return 'EUR';
  if (/[ぁ-んァ-ヶ]/.test(t) || /\d\s*円/.test(t)) return 'JPY';
  if (/\$\s?\d+\.\d{2}/.test(t) && !/\p{Script=Han}/u.test(t)) return 'USD';
  return null;
}

export function parseReceipt(items, today) {
  const lines = toLines(items), store = findStore(lines);
  return { store, date: findDate(lines, today), amount: findAmount(lines), category: guessCategory(store.value, lines), currency: guessCurrency(lines), text: lines.map(l => l.text).join('\n') };
}
