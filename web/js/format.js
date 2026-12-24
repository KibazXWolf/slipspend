export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const pad = (n) => String(n).padStart(2, '0');
const nf2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

export const fmt = (n) => (n < 0 ? '-' : '') + '฿' + nf2.format(Math.abs(n));
export const fmt0 = (n) => (n < -0.5 ? '-' : '') + '฿' + nf0.format(Math.abs(Math.round(n)));
export const short = (n) => (n >= 1000 ? '฿' + (n / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 }) + 'k' : '฿' + Math.round(n));
export const round2 = (n) => Math.round(n * 100) / 100;

// Dates are stored as local-time strings, 'YYYY-MM-DDTHH:mm', so a day never shifts with the time zone.
export const localISO = (d = new Date()) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
export const todayKey = () => localISO().slice(0, 10);
export const monthOf = (s) => s.slice(0, 7);
export const parseDay = (k) => new Date(Number(k.slice(0, 4)), Number(k.slice(5, 7)) - 1, Number(k.slice(8, 10)));
export const addDays = (k, n) => { const d = parseDay(k); d.setDate(d.getDate() + n); return localISO(d).slice(0, 10); };
export const addMonths = (k, n) => { const d = new Date(Number(k.slice(0, 4)), Number(k.slice(5, 7)) - 1 + n, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); };
export const daysIn = (k) => new Date(Number(k.slice(0, 4)), Number(k.slice(5, 7)), 0).getDate();
export const mName = (k) => MONTHS_LONG[Number(k.slice(5, 7)) - 1];
export const mShort = (k) => MONTHS[Number(k.slice(5, 7)) - 1];

export function dayLabel(day, today = todayKey()) {
  if (day === today) return 'Today';
  if (day === addDays(today, -1)) return 'Yesterday';
  const base = Number(day.slice(8, 10)) + ' ' + MONTHS_LONG[Number(day.slice(5, 7)) - 1];
  return day.slice(0, 4) === today.slice(0, 4) ? base : base + ' ' + day.slice(0, 4);
}

export const longDate = (s) => Number(s.slice(8, 10)) + ' ' + MONTHS[Number(s.slice(5, 7)) - 1] + ' ' + s.slice(0, 4) + ' at ' + s.slice(11, 16);
export const headerDate = (k = todayKey()) => WEEKDAYS[parseDay(k).getDay()] + ', ' + Number(k.slice(8, 10)) + ' ' + MONTHS_LONG[Number(k.slice(5, 7)) - 1];
export const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
