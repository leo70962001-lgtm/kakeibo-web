import * as M from './money.js';
import { topics, answer } from './helper.js';
import * as Store from './store.js';
import { toCanvas, recognize, prepare, offlineReady } from './ocr.js';
import { standalone, platform, watchInstall, canPrompt, promptInstall } from './install.js';
import { t, LANGS, initLang, setLang, current, applyStatic, currencyName, monthLabel, dayLabel } from './i18n.js';

const $ = id => document.getElementById(id);
const today = () => M.isoDate(new Date());
let { state, broken } = Store.load();
let ym = M.monthOf(today()), filter = null, editing = null, job = 0, photo = null, touched = new Set(), stream = null, undo = null, toastTimer = 0;
const cur = () => state.settings.currency, money = n => M.formatMoney(n, cur());
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const dot = id => { const n = el('i', { className: 'dot' }); n.style.background = `var(--${id})`; return n; };
const MOOD = { noincome: 'ask', ok: 'happy', pace: 'think', warn: 'think', danger: 'worry', zero: 'worry', over: 'over' }; // 角色「餘餘」的表情
const still = matchMedia('(prefers-reduced-motion: reduce)');
// 先放靜態圖，動畫載好才換上；載不到或使用者要求減少動態時就停在靜態圖
function setFace(img, face) {
  if (img.dataset.face === face) return img;
  img.dataset.face = face; img.src = `art/${face}.webp`; if (still.matches) return img;
  const a = new Image(); a.onload = () => { if (img.dataset.face === face && !still.matches) img.src = a.src; }; a.src = `art/${face}-anim.webp`; return img;
}
still.addEventListener('change', () => { for (const img of document.querySelectorAll('.mascot[data-face]')) { const f = img.dataset.face; delete img.dataset.face; setFace(img, f); } });
const catName = id => t('c_' + id);

function commit() {
  try { Store.save(state); } catch { toast(t('saveFail')); }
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
  $('leftLabel').textContent = t(s.level === 'over' ? 'over' : s.phase === 'past' ? 'leftPast' : 'left');
  $('left').textContent = s.income ? money(s.level === 'over' ? -s.remaining : s.remaining) : '—';
  $('meter').hidden = !s.income;
  const pct = Math.max(0, Math.min(100, s.leftRatio * 100));
  $('meter').firstElementChild.style.width = pct + '%'; $('meter').setAttribute('aria-label', t('leftAria', { p: Math.round(pct) }));
  $('remind').textContent = M.reminder(s, cur(), t);
  setFace($('mascot'), MOOD[s.level]);
  $('income').textContent = money(s.income); $('spent').textContent = money(s.spent);
  $('openIncome').textContent = t(s.income ? 'incomeEdit' : 'incomeAdd');
  $('projRow').hidden = s.projected === null; if (s.projected !== null) $('proj').textContent = money(s.projected);

  const rows = M.breakdown(list);
  if (filter && !rows.some(r => r.id === filter)) filter = null;
  $('stack').replaceChildren(...M.CATEGORIES.map(c => rows.find(r => r.id === c.id)).filter(Boolean).map(r => { const i = el('i', { title: `${catName(r.id)} ${r.percent.toFixed(1)}%` }); i.style.cssText = `flex:${r.amount} 0 0;background:var(--${r.id})`; return i; }));
  $('stack').hidden = !rows.length;
  $('cats').replaceChildren(...(rows.length ? rows.map(r => {
    const b = el('button', { type: 'button', onclick: () => { filter = filter === r.id ? null : r.id; render(); } }, dot(r.id), el('span', { textContent: catName(r.id) }), el('span', { textContent: money(r.amount) }), el('b', { textContent: r.percent.toFixed(1) + '%' }));
    b.setAttribute('aria-pressed', filter === r.id); return el('li', {}, b);
  }) : [el('li', { className: 'empty', textContent: t('shareEmpty') })]));

  $('clearFilter').hidden = !filter; if (filter) $('clearFilter').textContent = t('onlyCat', { c: catName(filter) });
  const shown = list.filter(e => !filter || e.category === filter).sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at), out = [];
  for (const date of new Set(shown.map(e => e.date))) {
    const day = shown.filter(e => e.date === date);
    out.push(el('p', { className: 'day' }, el('span', { textContent: dayLabel(date) }), el('span', { textContent: money(M.sum(day)) })));
    for (const e of day) out.push(el('button', { type: 'button', className: 'entry', onclick: () => openExpense(e) }, dot(e.category), el('span', {}, el('span', { textContent: e.store || catName(e.category) }), el('small', { textContent: [e.store && catName(e.category), e.source === 'receipt' && t('fromReceipt'), e.note].filter(Boolean).join('　') })), el('b', { textContent: money(e.amount) })));
  }
  $('entries').replaceChildren(...(out.length ? out : [...(s.level === 'noincome' ? [] : [setFace(el('img', { className: 'mascot ready', alt: '', width: 384, height: 384 }), 'ready')]), el('p', { className: 'empty', textContent: t('listEmpty') })]));
}

// ── 支出 ──
const FIELDS = { amount: 'fAmount', store: 'fStore', date: 'fDate' }, HINTS = { amount: 'eAmount', store: 'eStore', date: 'eDate', category: 'eCat' };
$('fCats').append(...M.CATEGORIES.map(c => el('label', {}, el('input', { type: 'radio', name: 'cat', value: c.id, onchange: () => { touched.add('category'); mark('category'); } }), el('span', {}, dot(c.id), Object.assign(el('span'), { id: 'cat_' + c.id })))));
const setCat = id => { for (const r of document.getElementsByName('cat')) r.checked = r.value === id; };
const getCat = () => [...document.getElementsByName('cat')].find(r => r.checked)?.value;
function mark(key, text = '') { $(HINTS[key]).textContent = text; if (FIELDS[key]) $(FIELDS[key]).classList.toggle('check', !!text); }
for (const [k, id] of Object.entries(FIELDS)) $(id).addEventListener('input', () => { touched.add(k); mark(k); $('eForm').textContent = ''; delete $('saveExp').dataset.dup; if (k === 'store') learnCat(); });
const pastCat = store => state.expenses.filter(e => store && e.store.trim().toLowerCase() === store.trim().toLowerCase()).sort((a, b) => b.at - a.at)[0]?.category;
function learnCat() { const c = pastCat($('fStore').value); if (c && !touched.has('category')) { setCat(c); mark('category'); } }

function openExpense(e, withPhoto = false) {
  editing = e; touched = new Set(); job++; photo = null;
  $('expTitle').textContent = t(e ? 'editExpense' : withPhoto ? 'checkReceipt' : 'newExpense');
  $('saveExp').textContent = t(e ? 'saveEdit' : 'add'); $('del').hidden = !e; $('shot').hidden = !withPhoto; $('shot').classList.remove('zoom'); $('options').hidden = true;
  $('fAmount').value = e?.amount ?? ''; $('fStore').value = e?.store ?? ''; $('fNote').value = e?.note ?? '';
  $('fDate').value = e?.date ?? (ym === M.monthOf(today()) ? today() : ym + '-01'); setCat(e?.category);
  for (const k of Object.keys(HINTS)) mark(k); $('eForm').textContent = ''; delete $('saveExp').dataset.dup;
  $('stores').replaceChildren(...[...new Set(state.expenses.map(x => x.store).filter(Boolean))].slice(-50).map(value => el('option', { value })));
  $('expense').showModal(); $('expense').scrollTop = 0; if (!withPhoto) $('fAmount').focus();
}
async function readReceipt(source, turns = 0) {
  if (!turns) openExpense(null, true);
  const my = ++job, status = (text, busy = true) => { if (my === job) { $('ocrStatus').textContent = text; $('ocrStatus').classList.toggle('busy', busy); $('ocrStatus').dataset.busy = busy; } };
  $('rawBox').hidden = true; $('photo').replaceChildren(); status(t('stOpen')); $('rotate').disabled = true;
  try {
    const canvas = await toCanvas(source, turns); if (my !== job) return;
    photo = { source, turns }; showPhoto(canvas); $('rotate').disabled = false;
    let r = await recognize(canvas, today(), status); if (my !== job) return;
    if (!turns && !r.amount.value) for (const n of [1, 3, 2]) { // 讀不到總額時，可能是橫拍或顛倒
      status(t('stTurn')); const c = await toCanvas(source, n), again = await recognize(c, today(), () => {}); if (my !== job) return;
      if (again.amount.value) { r = again; photo.turns = n; showPhoto(c); break; }
    }
    fill(r); status(t(!r.text ? 'stNoText' : r.amount.value ? 'stDone' : 'stNoTotal'), false);
  } catch (err) {
    console.warn('receipt reading failed', err); if (my !== job) return;
    status(t(photo ? 'stFail' : 'stBadFile'), false);
  }
}
function fill(r) {
  const unsure = t('unsure'), set = (k, value, sure, missing) => { if (touched.has(k)) return; if (value) $(FIELDS[k]).value = value; mark(k, !value ? missing : sure ? '' : unsure); };
  const foreign = r.currency && r.currency !== cur();
  set('amount', r.amount.value, r.amount.sure, t('missAmount')); set('store', r.store.value, r.store.sure, t('missStore')); set('date', r.date.value, r.date.sure, t('missDate'));
  if (foreign) mark('amount', t('foreign', { a: currencyName(r.currency), b: currencyName(cur()) }));
  if (!touched.has('category')) { const past = pastCat($('fStore').value); setCat(past || r.category.value); mark('category', past || r.category.sure ? '' : t('guessCat')); }
  $('options').replaceChildren(...r.amount.options.map(v => el('button', { type: 'button', textContent: v.toLocaleString('en-US'), onclick: () => { $('fAmount').value = v; touched.add('amount'); mark('amount'); $('eForm').textContent = ''; } })));
  $('options').hidden = r.amount.options.length < 2; $('raw').textContent = r.text; $('rawBox').hidden = !r.text;
}
function showPhoto(canvas) {
  const b = el('button', { type: 'button', onclick: () => { const big = $('shot').classList.toggle('zoom'); b.setAttribute('aria-expanded', big); b.lastElementChild.textContent = t(big ? 'zoomOut' : 'zoomIn'); } }, canvas, el('span', { textContent: t($('shot').classList.contains('zoom') ? 'zoomOut' : 'zoomIn') }));
  b.setAttribute('aria-expanded', $('shot').classList.contains('zoom')); $('photo').replaceChildren(b);
}
$('rotate').onclick = () => photo && readReceipt(photo.source, photo.turns + 1);
$('expense').addEventListener('close', () => { if ($('expense').open) return; job++; // close 事件較晚到，可能已開了下一張
  photo = null; $('photo').replaceChildren(); });
$('expense').querySelector('form').onsubmit = ev => {
  ev.preventDefault();
  const amount = M.parseAmount($('fAmount').value, cur()), date = $('fDate').value, category = getCat(), store = $('fStore').value.trim();
  const bad = !amount ? ['fAmount', t('noAmount')] : !M.isValidDate(date) ? ['fDate', t('noDate')] : !category ? [null, t('noCat')] : null;
  if (bad) { $('eForm').textContent = bad[1]; if (bad[0]) $(bad[0]).focus(); else document.getElementsByName('cat')[0].focus(); return; }
  const same = state.expenses.some(e => e !== editing && e.date === date && e.amount === amount && e.store === store);
  if (same && !editing && !$('saveExp').dataset.dup) { $('saveExp').dataset.dup = 1; $('eForm').textContent = t('duplicate'); return; }
  const data = { date, amount, store, category, note: $('fNote').value.trim() };
  if (editing) { const id = editing.id; state.expenses = state.expenses.map(e => e.id === id ? { ...e, ...data } : e); }
  else state.expenses.push({ id: Store.newId(), ...data, source: $('shot').hidden ? 'manual' : 'receipt', at: Date.now() });
  const was = editing; ym = M.monthOf(date); filter = null; $('expense').close(); commit();
  const s = M.monthSummary(state, ym, today());
  toast([was ? t('edited') : t('addedTo', { m: monthLabel(ym) }), !s.income ? t('toastNoIncome') : s.remaining < 0 ? t('toastOver', { a: money(-s.remaining) }) : t('toastLeft', { a: money(s.remaining) })].join(current().id === 'en' ? ' ' : ''));
};
$('del').onclick = () => {
  const gone = editing; state.expenses = state.expenses.filter(e => e.id !== gone.id); $('expense').close(); commit();
  toast(t('deleted'), () => { state.expenses.push(gone); commit(); });
};

// ── 小票來源 ──
const take = input => { const f = input.files[0]; input.value = ''; if (f) readReceipt(f); };
$('camFile').onchange = e => take(e.target); $('albumFile').onchange = e => take(e.target);
$('pick').onclick = () => $('albumFile').click(); $('manual').onclick = () => openExpense(null);
$('shoot').onclick = async () => {
  if (matchMedia('(pointer:coarse)').matches || !navigator.mediaDevices) { $('camFile').click(); return; } // 手機直接開系統相機，畫質最好
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } }); $('video').srcObject = stream; $('camera').showModal(); await $('video').play(); }
  catch { stopCam(); if ($('camera').open) $('camera').close(); toast(t('camFail')); }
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
  row.append(el('label', {}, t('incName'), el('input', { value: x.name ?? t('salary'), maxLength: 40, className: 'iName' })), el('label', {}, t('amount'), el('input', { value: x.amount ?? '', inputMode: 'decimal', autocomplete: 'off', className: 'iAmt' })), el('button', { type: 'button', textContent: '✕', ariaLabel: t('removeIncome'), onclick: () => row.remove() }));
  return row;
}
$('openIncome').onclick = () => {
  const list = state.income[ym] || [], prev = state.income[M.shiftMonth(ym, -1)];
  $('incTitle').textContent = t('incomeOf', { m: monthLabel(ym) }); $('eInc').textContent = ''; $('incRows').replaceChildren(...(list.length ? list : [{}]).map(incRow));
  $('copyInc').hidden = !(prev?.length && !list.length); if (prev) $('copyInc').textContent = t('copyIncome', { a: money(M.sum(prev)) });
  $('copyInc').onclick = () => $('incRows').replaceChildren(...prev.map(({ name, amount }) => incRow({ name, amount })));
  $('incomeDlg').showModal(); $('incRows').querySelector('.iAmt').focus();
};
$('addInc').onclick = () => { const r = incRow({ name: t('otherIncome') }); $('incRows').append(r); r.querySelector('.iAmt').focus(); };
$('incomeDlg').querySelector('form').onsubmit = ev => {
  ev.preventDefault(); const list = [];
  for (const r of $('incRows').children) {
    const text = r.querySelector('.iAmt').value.trim(), amount = M.parseAmount(text, cur());
    if (!text || /^[0０]+$/.test(text)) continue; // 空白或 0 等於沒有這筆
    if (!amount) { $('eInc').textContent = t('numOnly'); r.querySelector('.iAmt').focus(); return; }
    list.push({ id: r.dataset.id || Store.newId(), name: r.querySelector('.iName').value.trim(), amount });
  }
  if (list.length) state.income[ym] = list; else delete state.income[ym];
  $('incomeDlg').close(); commit();
};

// ── 設定與備份 ──
$('lang').append(...LANGS.map(l => el('option', { value: l.id, textContent: l.name, lang: l.id })));
function relabel() { // 語言改變時重填所有固定文字與選單
  applyStatic(); for (const c of M.CATEGORIES) $('cat_' + c.id).textContent = catName(c.id); for (const id of THEMES) $('theme_' + id).textContent = t('t_' + id);
  $('cur').replaceChildren(...Object.entries(M.CURRENCIES).map(([value, c]) => el('option', { value, textContent: `${currencyName(value)} ${c.symbol}` }))); $('cur').value = cur();
  $('warnPct').replaceChildren(...[10, 20, 30, 40, 50].map(value => el('option', { value, textContent: t('warnOpt', { p: value }) }))); $('warnPct').value = state.settings.warnPct;
  $('lang').value = current().id; curHint(); render(); showInstall(); showOffline();
}
// 顏色主題：值定義在 style.css 的 html[data-theme]，和語言一樣只記在這台裝置
const THEMES = ['mint', 'peach', 'sky', 'lavender', 'lemon'], root = document.documentElement;
function setTheme(id) {
  root.dataset.theme = THEMES.includes(id) ? id : 'mint';
  for (const m of document.querySelectorAll('meta[name=theme-color]')) { m.removeAttribute('media'); m.content = getComputedStyle(document.body).backgroundColor; }
}
$('themes').append(...THEMES.map(id => {
  const label = el('label', {}, el('input', { type: 'radio', name: 'theme', value: id, checked: root.dataset.theme === id, onchange: () => { setTheme(id); try { localStorage.setItem('kakeibo.theme', id); } catch { /* 無痕模式 */ } } }), el('i'), Object.assign(el('span'), { id: 'theme_' + id }));
  label.dataset.swatch = id; return label;
}));
setTheme(root.dataset.theme); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => setTheme(root.dataset.theme));
const curHint = () => { $('eCur').textContent = state.expenses.length ? t('curNote') : ''; };
$('lang').onchange = e => { setLang(e.target.value); resetImport(); relabel(); };
let incoming = null;
const resetImport = () => { incoming = null; $('importAsk').hidden = true; $('eImport').textContent = ''; };
// ── 安裝與離線 ──
const LATER = 'kakeibo.installLater';
let installed = false;
function showInstall() {
  let later = false; try { later = !!localStorage.getItem(LATER); } catch { /* 無痕模式 */ }
  const done = standalone() || installed, label = t(canPrompt() ? 'inBtn' : 'inHow');
  $('installCard').hidden = done || later; $('installSet').parentElement.hidden = done;
  $('installGo').textContent = label; $('installSet').textContent = label;
  $('inState').textContent = t(standalone() ? 'inIsApp' : installed ? 'inDone' : 'inText');
}
async function install() {
  if (canPrompt()) { if (!await promptInstall()) showInstall(); return; }
  const os = platform(); $('steps').replaceChildren(...t('st_' + os).split('|').map(textContent => el('li', { textContent })));
  $('moveBox').hidden = !(os === 'ios' && (state.expenses.length || Object.keys(state.income).length));
  $('settings').close(); $('installDlg').showModal();
}
$('installGo').onclick = $('installSet').onclick = install;
$('installLater').onclick = () => { try { localStorage.setItem(LATER, '1'); } catch { /* 同上 */ } showInstall(); };
$('moveExport').onclick = () => $('export').click();
watchInstall(done => { if (done) { installed = true; toast(t('inDone')); } showInstall(); });
async function showOffline() { const ok = await offlineReady().catch(() => false); if ($('offGet').disabled) return; $('offState').textContent = t(ok ? 'offReady' : 'offNote'); $('offGet').parentElement.hidden = ok; }
$('offGet').onclick = async () => {
  $('offGet').disabled = true; let ok = true;
  try { await prepare(x => { $('offState').textContent = x; }); } catch { ok = false; }
  $('offGet').disabled = false; await showOffline(); if (!ok) $('offState').textContent = t('offFail');
};

// ── 小幫手 ──
function say({ text, face, act }) {
  $('helpText').textContent = text; setFace($('helpFace'), face); $('helpAct').hidden = !act;
  if (act) { $('helpAct').textContent = t(act === 'income' ? 'incomeAdd' : 'shoot'); $('helpAct').onclick = () => { $('helper').close(); $(act === 'income' ? 'openIncome' : 'shoot').click(); }; }
}
const ask = (id, amount) => say(answer(id, { state, ym, today: today(), t, amount }));
$('openHelper').onclick = () => {
  const s = M.monthSummary(state, ym, today()); $('helpBuy').hidden = true; $('helpAmt').value = '';
  $('helpTopics').replaceChildren(...topics(s).map(id => { const b = el('button', { type: 'button', textContent: t('q_' + id), onclick: () => {
    for (const x of $('helpTopics').children) x.setAttribute('aria-pressed', x === b); $('helpBuy').hidden = id !== 'buy';
    if (id === 'buy') { say({ text: t('hPrice'), face: 'think' }); $('helpAmt').focus(); } else ask(id);
  } }); b.dataset.q = id; b.setAttribute('aria-pressed', false); return b; }));
  say({ text: t('hHello', { m: monthLabel(ym) }), face: 'happy' }); $('helper').showModal();
};
$('helpForm').onsubmit = e => { e.preventDefault(); if (!$('helpBuy').hidden) ask('buy', M.parseAmount($('helpAmt').value, cur())); };

$('openSettings').onclick = () => { $('cur').value = cur(); $('warnPct').value = state.settings.warnPct; curHint(); resetImport(); showInstall(); showOffline(); $('settings').showModal(); };
$('cur').onchange = e => {
  const all = [...state.expenses, ...Object.values(state.income).flat()];
  if (!M.CURRENCIES[e.target.value].decimals && all.some(x => x.amount % 1)) { e.target.value = cur(); $('eCur').textContent = t('curBlocked'); return; }
  state.settings.currency = e.target.value; commit();
};
$('warnPct').onchange = e => { state.settings.warnPct = +e.target.value; commit(); };
$('export').onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 1)], { type: 'application/json' }));
  el('a', { href: url, download: `kakeibo_${today()}.json` }).click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
};
$('import').onclick = () => $('importFile').click();
$('importFile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; resetImport(); if (!f) return;
  try { incoming = Store.validate(JSON.parse(await f.text())); $('importInfo').textContent = t('importInfo', { a: incoming.expenses.length, b: state.expenses.length }); $('importAsk').hidden = false; }
  catch { $('eImport').textContent = t('badBackup'); }
};
$('importYes').onclick = () => { const old = state; state = incoming; resetImport(); $('settings').close(); commit(); toast(t('imported'), () => { state = old; commit(); }); };
$('importNo').onclick = resetImport;

// ── 其他 ──
for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => b.closest('dialog').close();
const go = m => { ym = m; filter = null; render(); };
$('prev').onclick = () => go(M.shiftMonth(ym, -1)); $('next').onclick = () => go(M.shiftMonth(ym, 1)); $('now').onclick = () => go(M.monthOf(today()));
$('clearFilter').onclick = () => { filter = null; render(); };
Store.onOtherTab(() => { state = Store.load().state; render(); });
let seen = today(); document.addEventListener('visibilitychange', () => { if (!document.hidden && seen !== today()) { if (ym === M.monthOf(seen)) ym = M.monthOf(today()); seen = today(); render(); } });
initLang(); relabel();
if (broken) toast(t('broken'));
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
