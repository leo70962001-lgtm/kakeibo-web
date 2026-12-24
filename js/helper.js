// 小幫手「餘餘」：用帳本裡的數字回答固定問題。純計算，不連網，不碰 DOM。
import * as M from './money.js';

export function topics(s) {
  const q = s.phase === 'past' ? ['result', 'top', 'compare'] : ['today', 'buy', 'top', 'compare'];
  return [...q, 'howto', 'where'];
}
// 本月只比到今天為止的同一段日期，避免拿半個月和整個月比
export function compareSpan(state, ym, today) {
  const prev = M.shiftMonth(ym, -1), part = ym === M.monthOf(today) ? Math.min(+today.slice(8), M.daysInMonth(prev)) : 31;
  const upTo = (m, d) => M.sum(M.expensesOf(state, m).filter(e => +e.date.slice(8) <= d));
  return { day: part === 31 || ym !== M.monthOf(today) ? null : +today.slice(8), now: upTo(ym, ym === M.monthOf(today) ? +today.slice(8) : 31), before: upTo(prev, part), hasPrev: M.expensesOf(state, prev).length > 0 };
}
// 回傳 { text, face, act }；act 是可接著按的動作（income / shoot）
export function answer(id, { state, ym, today, t, amount }) {
  const cur = state.settings.currency, m = n => M.formatMoney(n, cur), s = M.monthSummary(state, ym, today), list = M.expensesOf(state, ym);
  const noIncome = { text: t('hNoIncome'), face: 'ask', act: 'income' };
  switch (id) {
    case 'today': case 'result':
      if (!s.income) return noIncome;
      if (s.remaining < 0) return { text: t(s.phase === 'past' ? 'hPastOver' : 'hOver', { a: m(-s.remaining) }), face: 'over' };
      if (s.phase === 'past') return { text: t('hPastLeft', { a: m(s.remaining) }), face: 'happy' };
      if (!s.remaining) return { text: t('rZero'), face: 'worry' };
      return { text: t('hToday', { a: m(s.perDay), b: m(s.remaining), d: s.daysLeft }), face: s.level === 'ok' ? 'happy' : s.level === 'danger' ? 'worry' : 'think' };
    case 'top': {
      const r = M.breakdown(list)[0]; if (!r) return { text: t('hNoSpend'), face: 'ready', act: 'shoot' };
      const big = list.filter(e => e.category === r.id).sort((a, b) => M.toMinor(b.amount) - M.toMinor(a.amount))[0];
      return { text: t('hTop', { c: t('c_' + r.id), a: m(r.amount), p: r.percent.toFixed(1), b: m(big.amount), n: r.count }), face: 'think' };
    }
    case 'compare': {
      const c = compareSpan(state, ym, today); if (!c.hasPrev) return { text: t('hNoPrev'), face: 'ready' };
      const diff = M.fromMinor(M.toMinor(c.now) - M.toMinor(c.before)), v = { a: m(c.now), b: m(c.before), d: m(Math.abs(diff)) };
      return { text: (c.day ? t('hSpan', { d: c.day }) : '') + t(diff > 0 ? 'hMore' : diff < 0 ? 'hLess' : 'hSame', v), face: diff > 0 ? 'think' : 'happy' };
    }
    case 'buy': {
      if (!amount) return { text: t('noAmount'), face: 'ask' };
      if (!s.income) return noIncome;
      const left = M.fromMinor(M.toMinor(s.remaining) - M.toMinor(amount));
      if (left < 0) return { text: t('hBuyOver', { a: m(-left) }), face: 'over' };
      const step = 10 ** M.CURRENCIES[cur].decimals, day = Math.floor(left / s.daysLeft * step) / step;
      return { text: t('hBuy', { a: m(left), b: m(day), c: m(s.perDay) }), face: left / s.income <= .1 ? 'worry' : left / s.income <= state.settings.warnPct / 100 ? 'think' : 'happy' };
    }
    case 'howto': return { text: t('hHowto'), face: 'happy', act: 'shoot' };
    default: return { text: t('hWhere'), face: 'happy' };
  }
}
