export const MAX_PLAYERS = 10;
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
export const todayStr = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const nowHM = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const weekday = (s) => { const d = new Date(s + 'T00:00:00'); return isNaN(d) ? '' : '日一二三四五六'[d.getDay()]; };

export function minutesBetween(a, b) {
  if (!a || !b) return null;
  const [ah, am] = a.split(':').map(Number);
  const [bh, bm] = b.split(':').map(Number);
  return (bh * 60 + bm - ah * 60 - am + 1440) % 1440;
}

export function fmtDuration(min) {
  if (min == null) return '';
  return min >= 60 ? `${Math.floor(min / 60)}小時${min % 60}分` : `${min}分鐘`;
}
