import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cumulative, byCategory, compare, sum, inMonth } from '../js/stats.js';
import { addMonths, addDays, dayLabel, fmt, fmt0 } from '../js/format.js';

const tx = (date, amount, category = 'Food') => ({ date, amount, category });
const TXS = [
  tx('2026-11-01T10:00', 8500, 'Bills'), tx('2026-11-10T12:00', 100), tx('2026-11-28T12:00', 900),
  tx('2026-12-01T10:00', 8500, 'Bills'), tx('2026-12-05T19:00', 580.5, 'Shopping'), tx('2026-12-24T09:15', 85), tx('2026-12-24T12:40', 0.1),
];

test('month totals', () => {
  assert.equal(sum(inMonth(TXS, '2026-12')), 9165.6);
  assert.equal(sum(inMonth(TXS, '2026-11')), 9500);
});

test('running total stops at today in the current month', () => {
  const c = cumulative(TXS, '2026-12', '2026-12-24');
  assert.equal(c.length, 24);
  assert.equal(c[0], 8500);
  assert.equal(c[4], 9080.5);
  assert.equal(c[23], 9165.6);
  assert.equal(cumulative(TXS, '2026-11', '2026-12-24').length, 30);
});

test('compare uses the same day of the other month', () => {
  const cur = cumulative(TXS, '2026-12', '2026-12-24');
  const prev = cumulative(TXS, '2026-11', '2026-12-24');
  const r = compare(cur, prev);
  assert.equal(r.base, 8600); // 1–24 November, not the whole month
  assert.equal(r.diff, 565.6);
  assert.equal(r.pct, 7);
});

test('categories', () => {
  const c = byCategory(TXS.concat([tx('2026-12-02T08:00', 50, '')]), '2026-12');
  assert.equal(c.Bills, 8500);
  assert.equal(c.Uncategorized, 50);
});

test('date helpers', () => {
  assert.equal(addMonths('2026-01', -1), '2025-12');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(dayLabel('2026-12-24', '2026-12-24'), 'Today');
  assert.equal(dayLabel('2026-12-23', '2026-12-24'), 'Yesterday');
  assert.equal(dayLabel('2025-12-20', '2026-12-24'), '20 December 2025');
  assert.equal(fmt(1234.5), '฿1,234.50');
  assert.equal(fmt0(-1499.6), '-฿1,500');
});
