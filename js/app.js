import * as M from './money.js';
import * as Store from './store.js';
import { toCanvas, recognize } from './ocr.js';

const $ = id => document.getElementById(id);
const today = () => M.isoDate(new Date());
let { state, broken } = Store.load();
let ym = M.monthOf(today()), filter = null, editing = null, job = 0, photo = null, touched = new Set(), stream = null, undo = null, toastTimer = 0;
const cur = () => state.settings.currency, money = n => M.formatMoney(n, cur());
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const dot = id => { const n = el('i', { className: 'dot' }); n.style.background = `var(--${id})`; return n; };
const catName = id => M.CATEGORIES.find(c => c.id === id).name;
const monthLabel = m => `${+m.slice(0, 4)}年${+m.slice(5)}月`;

function commit() {
  try { Store.save(state); } catch { toast('存不進去，瀏覽器空間可能已滿。請先匯出備份'); }
  render();
}
function toast(text, undoFn) {
  undo = undoFn || null; $('toast').firstElementChild.textContent = text; $('toast').lastElementChild.hidden = !undoFn; $('toast').hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, undoFn ? 8000 : 5000);
}
$('toast').lastElementChild.onclick = () => { undo?.(); $('toast').hidden = true; };

function render() {
  const s = M.monthSummary(state, ym, today()), list = M.expensesOf(state, ym);
  $('month').textContent = monthLabel(ym); $('now').hidden = s.phase === 'current';
  $('slip').dataset.level = s.level;
  $('leftLabel').textContent = s.level === 'over' ? '超支' : s.phase === 'past' ? '這個月結餘' : '還剩';
  $('left').textContent = s.income ? money(s.level === 'over' ? -s.remaining : s.remaining) : '—';
  $('meter').hidden = !s.income;
  const pct = Math.max(0, Math.min(100, s.leftRatio * 100));
  $('meter').firstElementChild.style.width = pct + '%'; $('meter').setAttribute('aria-label', `剩餘 ${Math.round(pct)}%`);
  $('remind').textContent = M.reminder(s, cur());
  $('income').textContent = money(s.income); $('spent').textContent = money(s.spent);
  $('openIncome').textContent = s.income ? '修改收入' : '輸入收入';
  $('projRow').hidden = s.projected === null; if (s.projected !== null) $('proj').textContent = money(s.projected);

  const rows = M.breakdown(list);
  if (filter && !rows.some(r => r.id === filter)) filter = null;
  $('stack').replaceChildren(...M.CATEGORIES.map(c => rows.find(r => r.id === c.id)).filter(Boolean).map(r => { const i = el('i', { title: `${r.name} ${r.percent.toFixed(1)}%` }); i.style.cssText = `flex:${r.amount} 0 0;background:var(--${r.id})`; return i; }));
  $('stack').hidden = !rows.length;
  $('cats').replaceChildren(...(rows.length ? rows.map(r => {
    const b = el('button', { type: 'button', onclick: () => { filter = filter === r.id ? null : r.id; render(); } }, dot(r.id), el('span', { textContent: r.name }), el('span', { textContent: money(r.amount) }), el('b', { textContent: r.percent.toFixed(1) + '%' }));
    b.setAttribute('aria-pressed', filter === r.id); return el('li', {}, b);
  }) : [el('li', { className: 'empty', textContent: '記下第一筆支出後，這裡會顯示各分類的金額和比例。' })]));

  $('clearFilter').hidden = !filter; if (filter) $('clearFilter').textContent = `只看${catName(filter)}，顯示全部`;
  const shown = list.filter(e => !filter || e.category === filter).sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at), out = [];
  for (const date of new Set(shown.map(e => e.date))) {
    const day = shown.filter(e => e.date === date);
    out.push(el('p', { className: 'day' }, el('span', { textContent: new Date(date + 'T00:00').toLocaleDateString('zh-TW', { month: 'numeric', day: 'numeric', weekday: 'short' }) }), el('span', { textContent: money(M.sum(day)) })));
    for (const e of day) out.push(el('button', { type: 'button', className: 'entry', onclick: () => openExpense(e) }, dot(e.category), el('span', {}, el('span', { textContent: e.store || catName(e.category) }), el('small', { textContent: [e.store && catName(e.category), e.source === 'receipt' && '小票', e.note].filter(Boolean).join('　') })), el('b', { textContent: money(e.amount) })));
  }
  $('entries').replaceChildren(...(out.length ? out : [el('p', { className: 'empty', textContent: '這個月還沒有支出。拍一張小票開始記帳。' })]));
}

// ── 支出 ──
const FIELDS = { amount: 'fAmount', store: 'fStore', date: 'fDate' }, HINTS = { amount: 'eAmount', store: 'eStore', date: 'eDate', category: 'eCat' };
$('fCats').append(...M.CATEGORIES.map(c => el('label', {}, el('input', { type: 'radio', name: 'cat', value: c.id, onchange: () => { touched.add('category'); mark('category'); } }), el('span', {}, dot(c.id), c.name))));
const setCat = id => { for (const r of document.getElementsByName('cat')) r.checked = r.value === id; };
const getCat = () => [...document.getElementsByName('cat')].find(r => r.checked)?.value;
function mark(key, text = '') { $(HINTS[key]).textContent = text; if (FIELDS[key]) $(FIELDS[key]).classList.toggle('check', !!text); }
for (const [k, id] of Object.entries(FIELDS)) $(id).addEventListener('input', () => { touched.add(k); mark(k); $('eForm').textContent = ''; delete $('saveExp').dataset.dup; if (k === 'store') learnCat(); });
const pastCat = store => state.expenses.filter(e => store && e.store.trim().toLowerCase() === store.trim().toLowerCase()).sort((a, b) => b.at - a.at)[0]?.category;
function learnCat() { const c = pastCat($('fStore').value); if (c && !touched.has('category')) { setCat(c); mark('category'); } }

function openExpense(e, withPhoto = false) {
  editing = e; touched = new Set(); job++; photo = null;
  $('expTitle').textContent = e ? '修改支出' : withPhoto ? '確認小票內容' : '新增支出';
  $('saveExp').textContent = e ? '儲存修改' : '入帳'; $('del').hidden = !e; $('shot').hidden = !withPhoto; $('shot').classList.remove('zoom'); $('options').hidden = true;
  $('fAmount').value = e?.amount ?? ''; $('fStore').value = e?.store ?? ''; $('fNote').value = e?.note ?? '';
  $('fDate').value = e?.date ?? (ym === M.monthOf(today()) ? today() : ym + '-01'); setCat(e?.category);
  for (const k of Object.keys(HINTS)) mark(k); $('eForm').textContent = ''; delete $('saveExp').dataset.dup;
  $('stores').replaceChildren(...[...new Set(state.expenses.map(x => x.store).filter(Boolean))].slice(-50).map(value => el('option', { value })));
  $('expense').showModal(); $('expense').scrollTop = 0; if (!withPhoto) $('fAmount').focus();
}
async function readReceipt(source, turns = 0) {
  if (!turns) openExpense(null, true);
  const my = ++job, status = (t, busy = true) => { if (my === job) { $('ocrStatus').textContent = t; $('ocrStatus').classList.toggle('busy', busy); } };
  $('rawBox').hidden = true; $('photo').replaceChildren(); status('開啟照片'); $('rotate').disabled = true;
  try {
    const canvas = await toCanvas(source, turns); if (my !== job) return;
    photo = { source, turns }; showPhoto(canvas); $('rotate').disabled = false;
    let r = await recognize(canvas, today(), status); if (my !== job) return;
    if (!turns && !r.amount.value) for (const n of [1, 3, 2]) { // 讀不到總額時，可能是橫拍或顛倒
      status('換個方向再讀一次'); const c = await toCanvas(source, n), again = await recognize(c, today(), () => {}); if (my !== job) return;
      if (again.amount.value) { r = again; photo.turns = n; showPhoto(c); break; }
    }
    fill(r); status(r.text ? (r.amount.value ? '讀好了，請核對後入帳' : '找不到總額，請自己輸入') : '讀不到文字。請換亮一點的地方重拍，或直接輸入', false);
  } catch (err) {
    console.warn('小票辨識失敗', err); if (my !== job) return;
    status(photo ? '辨識沒有成功，可以直接輸入，或重選照片再試' : '這個檔案打不開，請換一張 JPG 或 PNG 照片', false);
  }
}
function fill(r) {
  const unsure = '不太確定，請對照小票', set = (k, value, sure, missing) => { if (touched.has(k)) return; if (value) $(FIELDS[k]).value = value; mark(k, !value ? missing : sure ? '' : unsure); };
  const foreign = r.currency && r.currency !== cur();
  set('amount', r.amount.value, r.amount.sure, '沒有讀到總額，請輸入'); set('store', r.store.value, r.store.sure, '沒有讀到店名'); set('date', r.date.value, r.date.sure, '沒有讀到日期，先填預設日期');
  if (foreign) mark('amount', `小票看起來是${M.CURRENCIES[r.currency].name}，帳本用${M.CURRENCIES[cur()].name}。請換算後輸入`);
  if (!touched.has('category')) { const past = pastCat($('fStore').value); setCat(past || r.category.value); mark('category', past || r.category.sure ? '' : '分類是推測的，請確認'); }
  $('options').replaceChildren(...r.amount.options.map(v => el('button', { type: 'button', textContent: v.toLocaleString('en-US'), onclick: () => { $('fAmount').value = v; touched.add('amount'); mark('amount'); $('eForm').textContent = ''; } })));
  $('options').hidden = r.amount.options.length < 2; $('raw').textContent = r.text; $('rawBox').hidden = !r.text;
}
function showPhoto(canvas) {
  const b = el('button', { type: 'button', onclick: () => { const big = $('shot').classList.toggle('zoom'); b.setAttribute('aria-expanded', big); b.lastElementChild.textContent = big ? '點一下縮小' : '點一下放大'; } }, canvas, el('span', { textContent: $('shot').classList.contains('zoom') ? '點一下縮小' : '點一下放大' }));
  b.setAttribute('aria-expanded', $('shot').classList.contains('zoom')); $('photo').replaceChildren(b);
}
$('rotate').onclick = () => photo && readReceipt(photo.source, photo.turns + 1);
$('expense').addEventListener('close', () => { if ($('expense').open) return; job++; // close 事件較晚到，可能已開了下一張
  photo = null; $('photo').replaceChildren(); });
$('expense').querySelector('form').onsubmit = ev => {
  ev.preventDefault();
  const amount = M.parseAmount($('fAmount').value, cur()), date = $('fDate').value, category = getCat(), store = $('fStore').value.trim();
  const bad = !amount ? ['fAmount', '請輸入大於 0 的金額'] : !M.isValidDate(date) ? ['fDate', '請選擇日期'] : !category ? [null, '請選一個分類'] : null;
  if (bad) { $('eForm').textContent = bad[1]; if (bad[0]) $(bad[0]).focus(); else document.getElementsByName('cat')[0].focus(); return; }
  const same = state.expenses.some(e => e !== editing && e.date === date && e.amount === amount && e.store === store);
  if (same && !editing && !$('saveExp').dataset.dup) { $('saveExp').dataset.dup = 1; $('eForm').textContent = '已有同一天、同店、同金額的紀錄。確定要記就再按一次「入帳」'; return; }
  const data = { date, amount, store, category, note: $('fNote').value.trim() };
  if (editing) { const id = editing.id; state.expenses = state.expenses.map(e => e.id === id ? { ...e, ...data } : e); }
  else state.expenses.push({ id: Store.newId(), ...data, source: $('shot').hidden ? 'manual' : 'receipt', at: Date.now() });
  const was = editing; ym = M.monthOf(date); filter = null; $('expense').close(); commit();
  const s = M.monthSummary(state, ym, today());
  toast(`${was ? '已修改' : `已記到${monthLabel(ym)}`}。${s.income ? (s.remaining < 0 ? `已超支 ${money(-s.remaining)}` : `還剩 ${money(s.remaining)}`) : '輸入收入就能看到餘款'}`);
};
$('del').onclick = () => {
  const gone = editing; state.expenses = state.expenses.filter(e => e.id !== gone.id); $('expense').close(); commit();
  toast('已刪除', () => { state.expenses.push(gone); commit(); });
};

// ── 小票來源 ──
const take = input => { const f = input.files[0]; input.value = ''; if (f) readReceipt(f); };
$('camFile').onchange = e => take(e.target); $('albumFile').onchange = e => take(e.target);
$('pick').onclick = () => $('albumFile').click(); $('manual').onclick = () => openExpense(null);
$('shoot').onclick = async () => {
  if (matchMedia('(pointer:coarse)').matches || !navigator.mediaDevices) { $('camFile').click(); return; } // 手機直接開系統相機，畫質最好
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } }); $('video').srcObject = stream; $('camera').showModal(); await $('video').play(); }
  catch { stopCam(); if ($('camera').open) $('camera').close(); toast('無法使用相機。請允許相機權限，或改用「選照片」'); }
};
const stopCam = () => { stream?.getTracks().forEach(t => t.stop()); stream = null; $('video').srcObject = null; };
$('camera').addEventListener('close', stopCam);
$('snap').onclick = () => {
  const v = $('video'); if (!v.videoWidth) return;
  const c = el('canvas', { width: v.videoWidth, height: v.videoHeight }); c.getContext('2d').drawImage(v, 0, 0);
  $('camera').close(); c.toBlob(b => readReceipt(b), 'image/jpeg', 0.95);
};

// ── 收入 ──
function incRow(x = {}) {
  const row = el('div', { className: 'incRow' }); row.dataset.id = x.id || '';
  row.append(el('label', {}, '名稱', el('input', { value: x.name ?? '薪資', maxLength: 40, className: 'iName' })), el('label', {}, '金額', el('input', { value: x.amount ?? '', inputMode: 'decimal', autocomplete: 'off', className: 'iAmt' })), el('button', { type: 'button', textContent: '✕', ariaLabel: '移除這筆收入', onclick: () => row.remove() }));
  return row;
}
$('openIncome').onclick = () => {
  const list = state.income[ym] || [], prev = state.income[M.shiftMonth(ym, -1)];
  $('incTitle').textContent = `${monthLabel(ym)}的收入`; $('eInc').textContent = ''; $('incRows').replaceChildren(...(list.length ? list : [{}]).map(incRow));
  $('copyInc').hidden = !(prev?.length && !list.length); if (prev) $('copyInc').textContent = `沿用上個月 ${money(M.sum(prev))}`;
  $('copyInc').onclick = () => $('incRows').replaceChildren(...prev.map(({ name, amount }) => incRow({ name, amount })));
  $('incomeDlg').showModal(); $('incRows').querySelector('.iAmt').focus();
};
$('addInc').onclick = () => { const r = incRow({ name: '其他收入' }); $('incRows').append(r); r.querySelector('.iAmt').focus(); };
$('incomeDlg').querySelector('form').onsubmit = ev => {
  ev.preventDefault(); const list = [];
  for (const r of $('incRows').children) {
    const text = r.querySelector('.iAmt').value.trim(), amount = M.parseAmount(text, cur());
    if (!text || /^[0０]+$/.test(text)) continue; // 空白或 0 等於沒有這筆
    if (!amount) { $('eInc').textContent = '金額只能填數字，例如 250000'; r.querySelector('.iAmt').focus(); return; }
    list.push({ id: r.dataset.id || Store.newId(), name: r.querySelector('.iName').value.trim() || '收入', amount });
  }
  if (list.length) state.income[ym] = list; else delete state.income[ym];
  $('incomeDlg').close(); commit();
};

// ── 設定與備份 ──
$('cur').append(...Object.entries(M.CURRENCIES).map(([value, c]) => el('option', { value, textContent: `${c.name} ${c.symbol}` })));
$('warnPct').append(...[10, 20, 30, 40, 50].map(value => el('option', { value, textContent: `剩 ${value}%` })));
let incoming = null;
const resetImport = () => { incoming = null; $('importAsk').hidden = true; $('eImport').textContent = ''; };
$('openSettings').onclick = () => { $('cur').value = cur(); $('warnPct').value = state.settings.warnPct; $('eCur').textContent = state.expenses.length ? '更改幣別只換符號，不會換算金額。' : ''; resetImport(); $('settings').showModal(); };
$('cur').onchange = e => {
  const all = [...state.expenses, ...Object.values(state.income).flat()];
  if (!M.CURRENCIES[e.target.value].decimals && all.some(x => x.amount % 1)) { e.target.value = cur(); $('eCur').textContent = '帳本裡有小數金額，不能改成沒有小數的幣別。'; return; }
  state.settings.currency = e.target.value; commit();
};
$('warnPct').onchange = e => { state.settings.warnPct = +e.target.value; commit(); };
$('export').onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 1)], { type: 'application/json' }));
  el('a', { href: url, download: `餘款帳本_${today()}.json` }).click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
};
$('import').onclick = () => $('importFile').click();
$('importFile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; resetImport(); if (!f) return;
  try { incoming = Store.validate(JSON.parse(await f.text())); $('importInfo').textContent = `備份內有 ${incoming.expenses.length} 筆支出。匯入會取代目前的 ${state.expenses.length} 筆支出和所有收入。`; $('importAsk').hidden = false; }
  catch (err) { $('eImport').textContent = err instanceof SyntaxError ? '這不是有效的備份檔' : err.message; }
};
$('importYes').onclick = () => { const old = state; state = incoming; resetImport(); $('settings').close(); commit(); toast('已匯入備份', () => { state = old; commit(); }); };
$('importNo').onclick = resetImport;

// ── 其他 ──
for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => b.closest('dialog').close();
const go = m => { ym = m; filter = null; render(); };
$('prev').onclick = () => go(M.shiftMonth(ym, -1)); $('next').onclick = () => go(M.shiftMonth(ym, 1)); $('now').onclick = () => go(M.monthOf(today()));
$('clearFilter').onclick = () => { filter = null; render(); };
Store.onOtherTab(() => { state = Store.load().state; render(); });
let seen = today(); document.addEventListener('visibilitychange', () => { if (!document.hidden && seen !== today()) { if (ym === M.monthOf(seen)) ym = M.monthOf(today()); seen = today(); render(); } });
render();
if (broken) toast('帳本資料讀不出來，已另外保留原始內容。可從設定匯入備份');
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
