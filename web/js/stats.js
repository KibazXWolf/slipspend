import { daysIn, round2 } from './format.js';

export const CATS = ['Food', 'Bills', 'Shopping', 'Transfer', 'Travel', 'Other'];
export const catOf = (c) => (CATS.includes(c) ? c : 'Uncategorized');

export const inMonth = (txs, k) => txs.filter((t) => t.date.startsWith(k));
export const sum = (txs) => round2(txs.reduce((n, t) => n + (Number(t.amount) || 0), 0));

// Running total per day. A month still in progress stops at today.
export function cumulative(txs, k, today) {
  const n = daysIn(k);
  const last = today && today.startsWith(k) ? Number(today.slice(8, 10)) : n;
  const perDay = new Array(n + 1).fill(0);
  inMonth(txs, k).forEach((t) => { perDay[Number(t.date.slice(8, 10))] += Number(t.amount) || 0; });
  const out = [];
  let run = 0;
  for (let d = 1; d <= last; d++) { run += perDay[d]; out.push(round2(run)); }
  return out;
}

export function byCategory(txs, k) {
  const o = {};
  inMonth(txs, k).forEach((t) => { const c = catOf(t.category); o[c] = round2((o[c] || 0) + (Number(t.amount) || 0)); });
  return o;
}

// Compare a month with another one. If the month is still going, compare the same
// number of days of the other month, so day 24 of December is set against 1–24 November.
export function compare(cur, other) {
  if (!other.length) return null;
  const total = cur.length ? cur[cur.length - 1] : 0;
  const base = other[Math.min(Math.max(cur.length, 1), other.length) - 1] || 0;
  const diff = round2(total - base);
  return { total, base, diff, pct: base ? Math.round((Math.abs(diff) / base) * 100) : null };
}
