// 安裝成 App 與離線準備。判斷平台、保存瀏覽器的安裝事件，畫面由 app.js 負責。
export const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
// ios：只能從分享選單加入；inapp：LINE 等內建瀏覽器不能安裝；android / desktop：沒有安裝事件時給選單說明
export function platformOf(ua, touch) {
  if (/\bLine\/|FBAN|FBAV|Instagram|MicroMessenger/i.test(ua)) return 'inapp';
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touch > 1)) return 'ios';
  return /Android/.test(ua) ? 'android' : 'desktop';
}
export const platform = () => platformOf(navigator.userAgent, navigator.maxTouchPoints);

let saved = null;
export function watchInstall(onChange) {
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); saved = e; onChange(); });
  addEventListener('appinstalled', () => { saved = null; onChange(true); });
  matchMedia('(display-mode: standalone)').addEventListener('change', () => onChange());
  if (standalone()) navigator.storage?.persist?.().catch(() => {}); // 請瀏覽器不要自動清掉帳目
}
export const canPrompt = () => !!saved;
export async function promptInstall() { const e = saved; saved = null; e.prompt(); return (await e.userChoice).outcome === 'accepted'; }
