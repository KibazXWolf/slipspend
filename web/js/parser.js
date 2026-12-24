// Reads the text of a K PLUS (KBank) transfer slip, in English or Thai.
//
//   Transfer Completed            โอนเงินสำเร็จ
//   6 Mar 19 2:46 PM              6 มี.ค. 62 14:46 น.
//   MR. Kasikorn R   (sender)     ...
//   KBank
//   xxx-x-x9917-x
//   MR. Testsam Kasikorn (recipient)
//   KBank
//   032-8-19933-5
//   Transaction ID: 0190651...    เลขที่รายการ: ...
//   Amount: 5,000.00 Baht         จำนวน: 5,000.00 บาท
//   Fee: 0.00 Baht                ค่าธรรมเนียม: 0.00 บาท
//
// Text recognition output is noisy (the watermark and QR code add junk lines,
// characters get dropped), so every field is found by its label first and by
// its shape second, and anything that cannot be found is reported in `missing`.

const HEADER = /transfer\s*(?:complete|success)|โอนเงิน\s*สำเร็จ|pa(?:id|yment)\s*success|ชำระ(?:เงิน)?\s*สำเร็จ|top\s*-?\s*up\s*success|เติมเงิน\s*สำเร็จ/i;
const KPLUS = /verified\s*by\s*k|\bk\s?\+|k\s?plus/i;
const AMOUNT_LABEL = /\bamount\b|จำนวน(?:เงิน)?/i;
const FEE_LABEL = /\bfee\b|ค่าธรรมเนียม/i;
const REF_LABEL = /transaction\s*(?:id|no)|ref(?:erence)?\s*(?:no|id|code)?\s*[:.]|เลขที่รายการ|รหัสอ้างอิง/i;
const ANY_LABEL = new RegExp([AMOUNT_LABEL, FEE_LABEL, REF_LABEL].map((r) => r.source).join('|'), 'i');

const BANKS = [
  ['KBank', /\bk\s?-?bank\b|kasikorn\s*bank|ธ\.?\s?กสิกรไทย|กสิกรไทย/i],
  ['SCB', /\bscb\b|siam\s*commercial|ไทยพาณิชย์/i],
  ['Krungthai', /krungthai|\bktb\b|กรุงไทย/i],
  ['Bangkok Bank', /bangkok\s*bank|\bbbl\b|ธ\.?\s?กรุงเทพ/i],
  ['Krungsri', /krungsri|\bbay\b|กรุงศรี/i],
  ['ttb', /\bttb\b|tmb\s*thanachart|ทหารไทย|ทีทีบี/i],
  ['GSB', /\bgsb\b|ออมสิน/i],
  ['BAAC', /\bbaac\b|ธ\.?ก\.?ส/i],
  ['UOB', /\buob\b|ยูโอบี/i],
  ['CIMB', /\bcimb\b|ซีไอเอ็มบี/i],
  ['KKP', /kiatnakin|\bkkp\b|เกียรตินาคิน/i],
  ['LH Bank', /\blh\s*bank\b|แลนด์\s*แอนด์\s*เฮ้าส์/i],
  ['PromptPay', /prompt\s*pay|พร้อมเพย์/i],
  ['TrueMoney', /true\s*money|ทรูมันนี่/i],
];

const EN_MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
// Thai short month names with the dots and spaces taken out.
const TH_MONTHS = { 'มค': 1, 'กพ': 2, 'มีค': 3, 'เมย': 4, 'พค': 5, 'มิย': 6, 'กค': 7, 'สค': 8, 'กย': 9, 'ตค': 10, 'พย': 11, 'ธค': 12 };

const pad = (n) => String(n).padStart(2, '0');

export function cleanLines(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/[|¦“”"]/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((l) => (l.match(/[\p{L}\p{N}]/gu) || []).length >= 2);
}

// Money like 5,000.00 or 120.50. A misread separator (5.000.00) still counts.
const MONEY = /(?<![\d,.])(\d{1,3}(?:[,.]\d{3})+|\d+)[.,](\d{2})(?![\d])/g;
export function moneyIn(line) {
  const out = [];
  for (const m of line.matchAll(MONEY)) out.push(Number(m[1].replace(/[,.]/g, '') + '.' + m[2]));
  return out;
}

function afterLabel(line, re) {
  const m = line.match(re);
  return m ? line.slice(m.index + m[0].length) : '';
}

function valueNear(lines, labelRe, pick) {
  for (let i = 0; i < lines.length; i++) {
    if (!labelRe.test(lines[i])) continue;
    const here = pick(afterLabel(lines[i], labelRe));
    if (here != null) return here;
    for (let j = i + 1; j <= i + 2 && j < lines.length; j++) {
      if (ANY_LABEL.test(lines[j]) && !labelRe.test(lines[j])) break;
      const v = pick(lines[j]);
      if (v != null) return v;
    }
  }
  return null;
}

function findAmounts(lines) {
  const first = (s) => { const m = moneyIn(s); return m.length ? m[0] : null; };
  let amount = valueNear(lines, AMOUNT_LABEL, first);
  const fee = valueNear(lines, FEE_LABEL, first);
  if (amount == null) {
    // No label: take the first "… Baht" figure that is not on the fee line.
    const feeAt = lines.findIndex((l) => FEE_LABEL.test(l));
    for (let i = 0; i < lines.length; i++) {
      if (i === feeAt || i === feeAt + 1) continue;
      if (/baht|บาท|thb/i.test(lines[i])) { const v = first(lines[i]); if (v != null && v > 0) { amount = v; break; } }
    }
  }
  return { amount, fee: fee ?? 0 };
}

// Transaction IDs are long and mostly digits (some newer ones end in letters).
function refIn(s) {
  for (const tok of s.split(/\s+/)) {
    const t = tok.replace(/[^0-9A-Za-z]/g, '');
    if (t.length < 10 || t.length > 30) continue;
    const fixed = t.replace(/[Oo]/g, '0');
    const digits = (fixed.match(/\d/g) || []).length;
    if (/^\d{8}/.test(fixed) && digits / fixed.length >= 0.6) return fixed.toUpperCase();
  }
  return null;
}

function findReference(lines) {
  const near = valueNear(lines, REF_LABEL, refIn);
  if (near) return near;
  for (const l of lines) {
    if (/-/.test(l)) continue; // account numbers have dashes
    const m = l.match(/(?<![\d,.])\d{12,}[0-9A-Z]{0,10}(?![\d.,])/);
    if (m) return m[0];
  }
  return null;
}

function toYear(raw, thaiMonth, now) {
  let y = Number(raw);
  if (raw.length === 4) return y > 2400 ? y - 543 : y;
  // Two digits: Thai slips use the Buddhist era (69 = 2569 = 2026).
  if (thaiMonth) return 2500 + y - 543;
  y += 2000;
  return y > now.getFullYear() + 1 ? 2500 + (y - 2000) - 543 : y;
}

function timeIn(s) {
  const m = s.match(/(?<![\d,.])(\d{1,2})\s?:\s?(\d{2})(?![\d])\s*(am|pm|a\.m\.|p\.m\.)?/i)
    || s.match(/(?<![\d,.])(\d{1,2})\.(\d{2})\s*(น\.?)/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  const ap = (m[3] || '').toLowerCase().replace(/\./g, '');
  if (ap === 'pm' && h < 12) h += 12;
  if (ap === 'am' && h === 12) h = 0;
  if (h > 23 || min > 59) return null;
  return pad(h) + ':' + pad(min);
}

export function findDate(lines, now = new Date()) {
  const en = /(?<!\d)(\d{1,2})\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s*(\d{4}|\d{2})(?!\d)/i;
  const th = /(?<!\d)(\d{1,2})\s*([\u0E00-\u0E7F][\u0E00-\u0E7F.\s]{1,7}?)\s*(\d{4}|\d{2})(?!\d)/;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let day, month, yearRaw, thai = false, rest;
    let m = line.match(en);
    if (m) { day = Number(m[1]); month = EN_MONTHS[m[2].toLowerCase()]; yearRaw = m[3]; }
    else {
      m = line.match(th);
      if (m) { month = TH_MONTHS[m[2].replace(/[.\s]/g, '')]; if (month) { day = Number(m[1]); yearRaw = m[3]; thai = true; } }
    }
    if (!month) continue;
    const year = toYear(yearRaw, thai, now);
    if (day < 1 || day > new Date(year, month, 0).getDate()) continue;
    rest = line.slice(m.index + m[0].length);
    const time = timeIn(rest) || (lines[i + 1] && !ANY_LABEL.test(lines[i + 1]) ? timeIn(lines[i + 1]) : null);
    return { date: year + '-' + pad(month) + '-' + pad(day), time };
  }
  return null;
}

function bankOf(line) {
  if (!line) return null;
  for (const [name, re] of BANKS) if (re.test(line)) return name;
  return null;
}

// xxx-x-x9917-x, 032-8-19933-5, xxx-xxx-1234 (PromptPay phone), xxxxxx1234 (e-wallet)
function isAccount(line) {
  const t = line.replace(/\s/g, '');
  if (!/^[\dxX*•-]{8,24}$/.test(t)) return false;
  const dashes = (t.match(/-/g) || []).length;
  const digits = (t.match(/\d/g) || []).length;
  const masks = (t.match(/[xX*•]/g) || []).length;
  return digits >= 3 && (dashes >= 2 || (masks >= 3 && digits >= 4));
}

const cleanAccount = (line) => line.replace(/\s/g, '').replace(/[X*•]/g, 'x');

function cleanName(line) {
  return line
    .replace(/^[^\p{L}]+/u, '')
    .replace(/[^\p{L}\p{M}.)]+$/u, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function looksLikeName(line) {
  if (!line || HEADER.test(line) || ANY_LABEL.test(line) || isAccount(line)) return false;
  if (/\d{2}/.test(line)) return false;
  return (line.match(/\p{L}/gu) || []).length >= 3;
}

function findParties(lines) {
  const parties = [];
  const used = new Set();
  const take = (accountAt, bankAt) => {
    const nameAt = bankAt - 1;
    const name = looksLikeName(lines[nameAt]) ? cleanName(lines[nameAt]) : '';
    parties.push({ name, bank: bankOf(lines[bankAt]) || '', account: accountAt != null ? cleanAccount(lines[accountAt]) : '' });
    used.add(bankAt);
  };
  lines.forEach((l, i) => {
    if (!isAccount(l)) return;
    if (bankOf(lines[i - 1])) take(i, i - 1);
    else if (looksLikeName(lines[i - 1])) parties.push({ name: cleanName(lines[i - 1]), bank: '', account: cleanAccount(l) });
  });
  if (parties.length < 2) {
    // Account numbers unreadable: fall back to "name above a bank line".
    lines.forEach((l, i) => {
      if (used.has(i) || !bankOf(l)) return;
      if (parties.length < 2 && looksLikeName(lines[i - 1]) && !parties.some((p) => p.name === cleanName(lines[i - 1]))) take(null, i);
    });
  }
  return parties;
}

export function parseSlip(text, now = new Date()) {
  const lines = cleanLines(text);
  const all = lines.join('\n');
  const { amount, fee } = findAmounts(lines);
  const reference = findReference(lines);
  const when = findDate(lines, now);
  const parties = findParties(lines);
  let sender = null, recipient = null;
  if (parties.length >= 2) { sender = parties[0]; recipient = parties[1]; }
  else if (parties.length === 1) {
    if (/[xX*•]/.test(parties[0].account)) sender = parties[0]; else recipient = parties[0];
  }
  const isSlip = HEADER.test(all) || (AMOUNT_LABEL.test(all) && (REF_LABEL.test(all) || KPLUS.test(all)));
  return finish({
    isSlip,
    app: KPLUS.test(all) ? 'K PLUS' : '',
    transferAmount: amount,
    fee,
    date: when ? when.date : null,
    time: when ? when.time : null,
    sender,
    recipient,
    reference,
  });
}

function finish(p) {
  p.amount = p.transferAmount != null ? round2(p.transferAmount + (p.fee || 0)) : null;
  const missing = [];
  if (p.amount == null || p.amount <= 0) missing.push('amount');
  if (!p.date) missing.push('date');
  if (!p.recipient || !p.recipient.name) missing.push('recipient');
  if (!p.reference) missing.push('reference');
  p.missing = missing;
  return p;
}

const round2 = (n) => Math.round(n * 100) / 100;

// Two reads of the same slip (cleaned-up and plain image): keep what each got right.
export function mergeParsed(a, b) {
  const pickParty = (x, y) => {
    if (!x) return y;
    if (!y) return x;
    return { name: x.name || y.name, bank: x.bank || y.bank, account: x.account || y.account };
  };
  return finish({
    isSlip: a.isSlip || b.isSlip,
    app: a.app || b.app,
    transferAmount: a.transferAmount ?? b.transferAmount,
    fee: a.transferAmount != null ? a.fee : b.fee,
    date: a.date || b.date,
    time: (a.date && a.time) || (a.date && b.date === a.date ? b.time : null) || (!a.date ? b.time : null),
    sender: pickParty(a.sender, b.sender),
    recipient: pickParty(a.recipient, b.recipient),
    reference: a.reference || b.reference,
  });
}

// Worth a second read with a different image treatment?
export const needsSecondPass = (p) => !p.isSlip || p.missing.some((f) => f !== 'reference') || !p.time;
