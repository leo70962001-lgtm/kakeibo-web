// 純計算：不碰 DOM、不碰儲存，方便測試。金額以「最小單位整數」加總，避免 0.1+0.2 的誤差。
export const CURRENCIES = {
  JPY: { symbol: '¥', decimals: 0, name: '日圓' },
  TWD: { symbol: 'NT$', decimals: 0, name: '新台幣' },
  CNY: { symbol: 'CN¥', decimals: 2, name: '人民幣' },
  HKD: { symbol: 'HK$', decimals: 2, name: '港幣' },
  USD: { symbol: 'US$', decimals: 2, name: '美元' },
  EUR: { symbol: '€', decimals: 2, name: '歐元' },
};

// 順序固定，圖表顏色跟著分類走，不隨排名改變。
export const CATEGORIES = [
  { id: 'food', name: '餐飲' },
  { id: 'transport', name: '交通' },
  { id: 'grocery', name: '食材日用' },
  { id: 'housing', name: '居住帳單' },
  { id: 'shopping', name: '購物' },
  { id: 'fun', name: '娛樂' },
  { id: 'medical', name: '醫療' },
  { id: 'education', name: '教育' },
  { id: 'other', name: '其他' },
];
const FIXED = 'housing'; // 房租水電多半一次付清，推估月底時不當成每天都會發生

export const toMinor = n => Math.round(Number(n) * 100);
export const fromMinor = n => n / 100;
export const sum = list => fromMinor(list.reduce((t, x) => t + toMinor(x.amount), 0));

export function formatMoney(n, currency = 'JPY') {
  const c = CURRENCIES[currency];
  const s = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: c.decimals, maximumFractionDigits: c.decimals });
  return (n < 0 ? '−' : '') + c.symbol + s;
}

// 接受全形數字、千分位與貨幣符號；無法解讀或小於等於 0 回傳 null
export function parseAmount(text, currency = 'JPY') {
  const s = String(text ?? '').normalize('NFKC').replace(/[,\s]|NT\$|US\$|HK\$|CN¥|[¥$€円元]/g, '');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const f = 10 ** CURRENCIES[currency].decimals;
  const n = Math.round(Number(s) * f) / f;
  return n > 0 && n <= 1e10 ? n : null;
}

const pad = n => String(n).padStart(2, '0');
export const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const monthOf = iso => iso.slice(0, 7);
export const daysInMonth = ym => new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0).getDate();
export function shiftMonth(ym, by) {
  const d = new Date(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + by, 1);
  return isoDate(d).slice(0, 7);
}
export function isValidDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  return !!m && +m[1] >= 1970 && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= daysInMonth(iso.slice(0, 7));
}

export const expensesOf = (state, ym) => state.expenses.filter(e => monthOf(e.date) === ym);

// 各分類金額與比例。比例取到 0.1%，用最大餘數法讓總和剛好 100.0%
export function breakdown(expenses) {
  const total = expenses.reduce((t, e) => t + toMinor(e.amount), 0);
  const rows = CATEGORIES.map(c => {
    const own = expenses.filter(e => e.category === c.id);
    const minor = own.reduce((t, e) => t + toMinor(e.amount), 0);
    const raw = total ? (minor / total) * 1000 : 0;
    return { ...c, count: own.length, amount: fromMinor(minor), tenths: Math.floor(raw), rest: raw - Math.floor(raw) };
  }).filter(r => r.count);
  let left = total ? 1000 - rows.reduce((t, r) => t + r.tenths, 0) : 0;
  for (const r of [...rows].sort((a, b) => b.rest - a.rest)) { if (left <= 0) break; r.tenths++; left--; }
  return rows.map(({ tenths, rest, ...r }) => ({ ...r, percent: tenths / 10 })).sort((a, b) => b.amount - a.amount);
}

export function monthSummary(state, ym, today) {
  const list = expensesOf(state, ym);
  const income = sum(state.income[ym] || []);
  const spent = sum(list);
  const remaining = fromMinor(toMinor(income) - toMinor(spent));
  const now = monthOf(today), total = daysInMonth(ym), day = +today.slice(8, 10);
  const phase = ym === now ? 'current' : ym < now ? 'past' : 'future';
  const daysLeft = phase === 'current' ? total - day + 1 : phase === 'past' ? 0 : total;
  const step = 10 ** CURRENCIES[state.settings.currency].decimals;
  const perDay = daysLeft && remaining > 0 ? Math.floor((remaining / daysLeft) * step) / step : 0;

  // 前幾天資料太少，推估沒有意義
  let projected = null;
  if (phase === 'current' && day >= 5 && list.length >= 3) {
    const daily = sum(list.filter(e => e.category !== FIXED && e.date <= today)) / day;
    projected = Math.round((spent + daily * (total - day)) * step) / step;
  }
  const s = { ym, phase, income, spent, remaining, daysLeft, perDay, projected, count: list.length, leftRatio: income ? remaining / income : 0 };
  return { ...s, level: levelOf(s, state.settings.warnPct) };
}

function levelOf(s, warnPct) {
  if (!s.income) return 'noincome';
  if (s.remaining < 0) return 'over';
  if (s.remaining === 0) return 'zero';
  if (s.leftRatio <= Math.min(0.1, warnPct / 100)) return 'danger';
  if (s.leftRatio <= warnPct / 100) return 'warn';
  if (s.projected !== null && s.projected > s.income) return 'pace';
  return 'ok';
}

export function reminder(s, currency) {
  const m = n => formatMoney(n, currency), pct = Math.round(s.leftRatio * 100);
  const daily = s.phase === 'past' ? '' : `，平均每天可用 ${m(s.perDay)}`;
  switch (s.level) {
    case 'noincome': return s.spent ? `還沒輸入收入。這個月已花 ${m(s.spent)}` : '先輸入這個月的收入，就能看到還剩多少';
    case 'over': return `支出已是收入的 ${Math.round(s.spent / s.income * 100)}%`;
    case 'zero': return '這個月的收入剛好用完';
    case 'danger': return `快用完了，只剩 ${pct < 1 ? '不到 1' : pct}%${daily}`;
    case 'warn': return `剩 ${pct}%，留意花費${daily}`;
    case 'pace': return `照目前速度，月底可能超支 ${m(s.projected - s.income)}`;
    default: return `還有 ${pct}%${daily}`;
  }
}
