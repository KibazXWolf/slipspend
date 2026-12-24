import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseSlip, mergeParsed, needsSecondPass, moneyIn } from '../js/parser.js';

const fixture = (name) => readFileSync(new URL('./fixtures/' + name, import.meta.url), 'utf8');
const NOW = new Date(2026, 11, 24);

// Text recognition output of the sample K PLUS slip, saved from real runs.
// clean = threshold 140 (what the app tries first), raw = the plain image.
test('K PLUS English slip, cleaned-up image', () => {
  const p = parseSlip(fixture('kbank-en-clean.txt'), NOW);
  assert.equal(p.isSlip, true);
  assert.equal(p.app, 'K PLUS');
  assert.equal(p.amount, 5000);
  assert.equal(p.fee, 0);
  assert.equal(p.date, '2019-03-06');
  assert.equal(p.time, '14:46');
  assert.equal(p.reference, '019065144648708170');
  assert.deepEqual(p.recipient, { name: 'MR. Testsam Kasikorn', bank: 'KBank', account: '032-8-19933-5' });
  assert.equal(p.sender.name, 'MR. Kasikorn R');
  assert.equal(p.sender.account, 'xxx-x-xx9917-x');
  assert.equal(p.sender.bank, 'KBank');
  assert.deepEqual(p.missing, []);
  assert.equal(needsSecondPass(p), false);
});

test('K PLUS English slip, plain image: time is garbled', () => {
  const p = parseSlip(fixture('kbank-en-raw.txt'), NOW);
  assert.equal(p.isSlip, true);
  assert.equal(p.amount, 5000);
  assert.equal(p.date, '2019-03-06');
  assert.equal(p.time, null);
  assert.equal(p.reference, '019065144648708170');
  assert.equal(p.recipient.name, 'MR. Testsam Kasikorn');
  assert.equal(needsSecondPass(p), true);
});

test('K PLUS English slip, harsher threshold drops AM/PM but keeps the rest', () => {
  const p = parseSlip(fixture('kbank-en-t170.txt'), NOW);
  assert.equal(p.amount, 5000);
  assert.equal(p.reference, '019065144648708170');
  assert.equal(p.recipient.account, '032-8-19933-5');
});

test('merging two reads fills the gaps', () => {
  const raw = parseSlip(fixture('kbank-en-raw.txt'), NOW);
  const clean = parseSlip(fixture('kbank-en-clean.txt'), NOW);
  const m = mergeParsed(raw, clean);
  assert.equal(m.time, '14:46');
  assert.equal(m.amount, 5000);
  assert.deepEqual(m.missing, []);
});

test('K PLUS Thai slip with Buddhist-era year', () => {
  const text = [
    'โอนเงินสำเร็จ',
    '24 ธ.ค. 69 14:05 น.',
    'นาย สมชาย ใจดี',
    'ธ.กสิกรไทย',
    'xxx-x-x1234-x',
    'บจก. ตลาดสด',
    'ธ.ไทยพาณิชย์',
    '123-4-56789-0',
    'เลขที่รายการ:',
    '016358140512ATF07355',
    'จำนวน:',
    '1,250.50 บาท',
    'ค่าธรรมเนียม:',
    '0.00 บาท',
  ].join('\n');
  const p = parseSlip(text, NOW);
  assert.equal(p.isSlip, true);
  assert.equal(p.amount, 1250.5);
  assert.equal(p.date, '2026-12-24');
  assert.equal(p.time, '14:05');
  assert.equal(p.reference, '016358140512ATF07355');
  assert.equal(p.recipient.name, 'บจก. ตลาดสด');
  assert.equal(p.recipient.bank, 'SCB');
  assert.equal(p.sender.bank, 'KBank');
});

test('a fee is part of what was spent', () => {
  const p = parseSlip('Transfer Completed\n1 Dec 26 9:00 AM\nAmount:\n100.00 Baht\nFee:\n10.00 Baht', NOW);
  assert.equal(p.transferAmount, 100);
  assert.equal(p.fee, 10);
  assert.equal(p.amount, 110);
  assert.equal(p.time, '09:00');
  assert.ok(p.missing.includes('recipient'));
});

test('a photo that is not a slip is rejected', () => {
  const p = parseSlip('Happy birthday!\nSee you at 7:30 PM\nTotal 2 people', NOW);
  assert.equal(p.isSlip, false);
});

test('money reading copes with misread separators', () => {
  assert.deepEqual(moneyIn('5,000.00 Baht'), [5000]);
  assert.deepEqual(moneyIn('5.000.00 Baht'), [5000]);
  assert.deepEqual(moneyIn('12,345,678.90'), [12345678.9]);
  assert.deepEqual(moneyIn('ref 019065144648708170'), []);
});
