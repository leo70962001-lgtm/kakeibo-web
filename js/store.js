// 資料只存在這台裝置的 localStorage。
import { CURRENCIES, CATEGORIES, isValidDate } from './money.js';
const KEY = 'kakeibo.v1';
const empty = () => ({ v: 1, settings: { currency: 'JPY', warnPct: 30 }, income: {}, expenses: [] });
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// 讀檔與匯入共用同一套檢查；格式不對就丟錯，不默默吞掉資料
export function validate(raw) {
  if (!raw || raw.v !== 1 || typeof raw.income !== 'object' || !raw.income || !Array.isArray(raw.expenses)) throw new Error('不是這個記帳本的備份檔');
  const s = empty(), amount = n => typeof n === 'number' && Number.isFinite(n) && n > 0;
  if (Object.hasOwn(CURRENCIES, raw.settings?.currency)) s.settings.currency = raw.settings.currency;
  if (raw.settings?.warnPct >= 5 && raw.settings.warnPct <= 90) s.settings.warnPct = Math.round(raw.settings.warnPct);
  for (const [ym, list] of Object.entries(raw.income)) {
    if (!isValidDate(ym + '-01') || !Array.isArray(list)) throw new Error('收入月份格式不正確');
    s.income[ym] = list.map(x => { if (!amount(x?.amount)) throw new Error('收入金額不正確'); return { id: String(x.id || newId()), name: String(x.name || '收入').slice(0, 40), amount: x.amount }; });
  }
  s.expenses = raw.expenses.map(e => {
    if (!isValidDate(e?.date) || !amount(e.amount)) throw new Error('支出的日期或金額不正確');
    return { id: String(e.id || newId()), date: e.date, amount: e.amount, store: String(e.store || '').slice(0, 60), category: CATEGORIES.some(c => c.id === e.category) ? e.category : 'other', note: String(e.note || '').slice(0, 200), source: e.source === 'receipt' ? 'receipt' : 'manual', at: Number(e.at) || 0 };
  });
  return s;
}
export function load() {
  const text = localStorage.getItem(KEY);
  if (!text) return { state: empty(), broken: false };
  try { return { state: validate(JSON.parse(text)), broken: false }; }
  catch { localStorage.setItem(KEY + '.broken', text); return { state: empty(), broken: true }; } // 損壞的原始資料另存，不覆蓋
}
export function save(state) { localStorage.setItem(KEY, JSON.stringify(state)); navigator.storage?.persist?.().catch(() => {}); }
export const onOtherTab = fn => addEventListener('storage', e => { if (e.key === KEY) fn(); });
