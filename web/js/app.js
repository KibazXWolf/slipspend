import { db } from './db.js';
import { prepareReader, readSlip, hashFile } from './ocr.js';
import { CATS, catOf, cumulative, byCategory, compare, inMonth, sum } from './stats.js';
import * as F from './format.js';
import { I, TILE, catGlyph } from './icons.js';

const { esc, fmt, fmt0 } = F;
const BUDGETS = [15000, 20000, 30000];
const METHODS = [['cash', 'Cash'], ['card', 'Card'], ['transfer', 'Transfer']];
const METHOD_LABEL = { cash: 'Cash', card: 'Card', transfer: 'Bank transfer' };
const FIELD_WORD = { amount: 'the amount', date: 'the date', recipient: 'who it went to' };
const W = 300, H = 160; // chart drawing box; it stretches to the card's width
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const memKey = (account, name) => (account || name || '').toLowerCase().replace(/\s+/g, ' ').trim();

const S = {
  ready: false, txs: [], screen: 'list', tab: 'list', selId: null, budget: 20000,
  importing: false, done: 0, total: 0, preparing: false, prep: 0, toast: '', toastWarn: false, freshIds: [],
  month: null, compareOn: false, compareMonth: null, hoverDay: null, showRaw: false, draft: null,
  catMemory: {}, hideInstall: false, confirm: null, imageUrl: null, readerReady: false,
};
const blankDraft = () => ({ amount: '', recipient: '', date: F.todayKey(), category: 'Food', method: 'cash' });

// ── Rendering ────────────────────────────────────────────────────────────────
// The whole screen is described as HTML and patched into the page, so focus,
// scroll and running animations survive updates.
const root = document.getElementById('app');
let queued = false;
function set(patch) {
  Object.assign(S, patch);
  if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; render(); }); }
}
function render() {
  const tpl = document.createElement('template');
  tpl.innerHTML = view();
  morphChildren(root, tpl.content);
  document.body.classList.toggle('locked', S.screen === 'add' || !!S.confirm);
}
function morphChildren(a, b) {
  const ac = [...a.childNodes], bc = [...b.childNodes];
  bc.forEach((n, i) => { if (i < ac.length) morph(ac[i], n); else a.appendChild(n); });
  for (let i = bc.length; i < ac.length; i++) ac[i].remove();
}
function morph(a, b) {
  if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName || (a.dataset && a.dataset.key) !== (b.dataset && b.dataset.key)) { a.replaceWith(b); return; }
  if (a.nodeType !== 1) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
  const live = a.hasAttribute('data-live');
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name) && !(live && name === 'style')) a.removeAttribute(name);
  for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  if (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') {
    const v = b.getAttribute('value') ?? '';
    if (document.activeElement !== a && a.value !== v) a.value = v;
    return;
  }
  morphChildren(a, b);
}

function view() {
  if (!S.ready) return '';
  const tabScreen = S.screen === 'list' || S.screen === 'dashboard' || S.screen === 'add';
  let out = '';
  if (S.screen === 'detail') out += viewDetail();
  else if (S.screen === 'settings') out += viewSettings();
  else out += S.tab === 'dashboard' ? viewDashboard() : viewList();
  if (tabScreen) out += viewTabs();
  if (S.screen === 'add') out += viewAdd();
  if (S.importing || S.toast) out += viewIsland();
  if (S.confirm) out += viewConfirm();
  return out;
}

const sorted = () => [...S.txs].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
const seg = (items, index, act, extra = '') => `
  <div class="seg ${extra}" style="--n:${items.length};--i:${Math.max(0, index)}">
    <div class="seg-thumb"></div>
    ${items.map(([value, label], i) => `<button data-act="${act}" data-arg="${esc(value)}" aria-pressed="${i === index}" class="${i === index ? 'on' : ''}">${esc(label)}</button>`).join('')}
  </div>`;
const chips = (selected, act) => `
  <div class="chips">${CATS.map((c) => `
    <button class="chip ${selected === c ? 'on' : ''}" data-act="${act}" data-arg="${c}" aria-pressed="${selected === c}">
      <span class="chip-dot" style="background:${TILE[c]}">${catGlyph(c, 15, 2.2)}</span>${c}</button>`).join('')}
  </div>`;

// ── Spending ─────────────────────────────────────────────────────────────────
function viewList() {
  const today = F.todayKey();
  const month = today.slice(0, 7);
  const txs = sorted();
  const spent = sum(inMonth(txs, month));
  const left = S.budget - spent;
  const over = left < 0;
  const daysLeft = F.daysIn(month) - Number(today.slice(8, 10));
  const reviews = txs.filter((t) => t.review);
  const groups = [];
  txs.forEach((t) => {
    const day = t.date.slice(0, 10);
    let g = groups[groups.length - 1];
    if (!g || g.day !== day) { g = { day, list: [] }; groups.push(g); }
    g.list.push(t);
  });
  const pct = S.importing && S.total ? (S.done / S.total) * 100 : 0;
  const cardLabel = `${F.mName(month)}: spent ${fmt0(spent)} of ${fmt0(S.budget)} budget, ${over ? fmt0(-left) + ' over' : fmt0(left) + ' left'}, ${daysLeft} days to go`;

  return `<main class="page" data-key="list">
  <header class="top">
    <div><div class="eyebrow">${esc(F.headerDate(today))}</div><h1 class="title">Spending</h1></div>
    <div class="top-actions">
      <button class="icon-btn" data-act="settings" aria-label="Settings"><span>${I.sliders}</span></button>
      <button class="icon-btn tinted" data-act="add" aria-label="Add spending"><span>${I.plus}</span></button>
    </div>
  </header>
  ${isIOS && !standalone && !S.hideInstall ? `
  <div class="install">
    <div><b>Put SlipSpend on your Home Screen.</b> Tap <span class="share-glyph">${I.share}</span> then <b>Add to Home Screen</b>. It opens like an app and your records stay safer.</div>
    <button data-act="hideInstall" aria-label="Dismiss">${I.close}</button>
  </div>` : ''}
  <div class="budget-wrap">
    <div class="budget rise" data-tilt data-live role="img" aria-label="${esc(cardLabel)}">
      <div class="sheen"></div><div class="ring r1"></div><div class="ring r2"></div>
      <div class="budget-body">
        <div class="budget-row"><span>${F.mName(month)} budget</span><span class="num">${Math.round((spent / S.budget) * 100)}%</span></div>
        <div class="budget-spent num">${fmt0(spent)}</div>
        <div class="budget-of">of ${fmt0(S.budget)}</div>
        <div class="bar"><div style="width:${Math.min(100, (spent / S.budget) * 100).toFixed(1)}%;background:${over ? '#FF6961' : 'rgba(255,255,255,.95)'}"></div></div>
        <div class="budget-stats">
          <div><div class="num">${fmt0(Math.abs(left))}</div><div>${over ? 'over budget' : 'left'}</div></div>
          <div><div>${daysLeft}</div><div>${daysLeft === 1 ? 'day' : 'days'} to go</div></div>
          <div><div class="num">${over || !daysLeft ? '฿0' : fmt0(left / daysLeft)}</div><div>per day</div></div>
        </div>
      </div>
    </div>
  </div>
  <div class="actions">
    <button class="btn btn-primary press" data-act="pick" ${S.importing ? 'disabled' : ''}>
      <span class="btn-progress" style="width:${pct.toFixed(0)}%"></span>${I.photos}<span>${S.importing ? 'Reading…' : 'Add slips'}</span></button>
    <button class="btn btn-secondary press" data-act="add">${I.cash}Add cash</button>
  </div>
  ${reviews.length ? `
  <div class="pad-x"><button class="banner press" data-act="open" data-arg="${reviews[0].id}">
    ${I.warn}<span>${reviews.length} slip${reviews.length === 1 ? ' needs' : 's need'} a quick check</span>${I.chevRight}</button></div>` : ''}
  ${txs.length === 0 ? `
  <div class="empty">
    <div class="empty-title">No spending yet</div>
    <div class="empty-text">Tap <b>Add slips</b> and choose the transfer slips your bank app saved to Photos. You can pick many at once.</div>
  </div>` : groups.map((g) => `
  <section data-key="d${g.day}">
    <div class="day-head"><span>${esc(F.dayLabel(g.day, today))}</span><span class="num">${fmt(sum(g.list))}</span></div>
    <div class="group">${g.list.map((t) => row(t)).join('')}</div>
  </section>`).join('')}
</main>`;
}

function row(t) {
  const c = catOf(t.category);
  const meta = t.date.slice(11, 16) + ' · ' + (t.category || 'Uncategorized') + (t.source === 'slip' ? '' : ' · ' + METHOD_LABEL[t.method]);
  return `<button class="row ${S.freshIds.includes(t.id) ? 'fresh' : ''}" data-key="${t.id}" data-act="open" data-arg="${t.id}">
    <span class="tile" style="background:${TILE[c]}">${catGlyph(c)}</span>
    <span class="row-main">
      <span class="row-text"><span class="row-title">${esc(t.recipient || 'Unknown recipient')}</span>
        <span class="row-meta"><span>${esc(meta)}</span>${t.review ? '<span class="tag">Check</span>' : ''}</span></span>
      <span class="row-amt num">${fmt(t.amount)}</span>
    </span>
  </button>`;
}

// ── Dashboard ────────────────────────────────────────────────────────────────
function monthWindow() {
  const cur = F.todayKey().slice(0, 7);
  return [F.addMonths(cur, -2), F.addMonths(cur, -1), cur];
}

function viewDashboard() {
  const today = F.todayKey();
  const months = monthWindow();
  const k = S.month || months[2];
  const cmpK = S.compareOn ? S.compareMonth : null;
  const txs = S.txs;
  const cur = cumulative(txs, k, today);
  const cmp = cmpK ? cumulative(txs, cmpK, today) : [];
  const monthTx = inMonth(txs, k);
  const total = cur.length ? cur[cur.length - 1] : 0;
  const isCurrent = k === today.slice(0, 7);
  const elapsed = cur.length;
  const max = Math.max(1, ...cur, ...cmp);
  const step = max > 10000 ? 5000 : max > 2000 ? 1000 : 500;
  const top = Math.ceil(max / step) * step;
  const x = (d) => ((d - 1) / 30) * W;
  const y = (v) => H - (v / top) * H;
  const path = (arr) => arr.map((v, i) => (i ? 'L' : 'M') + x(i + 1).toFixed(1) + ' ' + y(v).toFixed(1)).join(' ');
  const curPath = cur.length ? path(cur) : '';
  const delta = cmpK ? compare(cur, cmp) : null;
  let deltaHtml = '';
  if (delta) {
    const when = isCurrent ? ` than ${F.mName(cmpK)} by day ${elapsed}` : ` than ${F.mName(cmpK)}`;
    const pctText = delta.pct != null ? ` (${delta.pct}%)` : '';
    if (Math.abs(delta.diff) < 1) deltaHtml = `<div class="delta same">${I.same}Same as ${F.mName(cmpK)}</div>`;
    else if (delta.diff > 0) deltaHtml = `<div class="delta more">${I.up}${fmt0(delta.diff)}${pctText} more${when}</div>`;
    else deltaHtml = `<div class="delta less">${I.down}${fmt0(-delta.diff)}${pctText} less${when}</div>`;
  }
  const hd = S.hoverDay;
  const hovering = hd != null && (hd <= cur.length || hd <= cmp.length);
  let readout = 'Touch the chart to see any day';
  if (hovering) {
    const parts = [];
    if (hd <= cur.length) parts.push(`${hd} ${F.mShort(k)}: ${fmt0(cur[hd - 1])}`);
    if (cmpK && hd <= cmp.length) parts.push(`${hd} ${F.mShort(cmpK)}: ${fmt0(cmp[hd - 1])}`);
    readout = parts.join('  ·  ');
  }
  const pctX = (d) => ((x(d) / W) * 100).toFixed(2) + '%';
  const pctY = (v) => ((y(v) / H) * 100).toFixed(2) + '%';
  const cc = byCategory(txs, k), pc = cmpK ? byCategory(txs, cmpK) : {};
  const names = [...new Set([...Object.keys(cc), ...Object.keys(pc)])].sort((a, b) => (cc[b] || 0) - (cc[a] || 0) || (pc[b] || 0) - (pc[a] || 0));
  const catMax = Math.max(1, ...names.map((n) => Math.max(cc[n] || 0, pc[n] || 0)));
  const slips = monthTx.filter((t) => t.source === 'slip');
  const manual = monthTx.filter((t) => t.source !== 'slip');
  const lastDay = F.daysIn(k);

  return `<main class="page dash" data-key="dash">
  <header class="top"><div><div class="eyebrow">Insights</div><h1 class="title">Dashboard</h1></div></header>
  <div class="stack">
    ${seg(months.map((m) => [m, F.mName(m)]), months.indexOf(k), 'month', 'seg-lg')}
    <div class="card pad rise" data-key="total-${k}">
      <div class="muted">${isCurrent ? 'Spent so far in ' : 'Spent in '}${F.mName(k)}</div>
      <div class="big num">${fmt(total)}</div>
      <div class="muted">${F.plural(monthTx.length, 'payment')} · ${fmt0(elapsed ? total / elapsed : 0)} a day on average</div>
      ${deltaHtml}
    </div>
    <div class="card">
      <button class="switch-row" data-act="compare" role="switch" aria-checked="${S.compareOn}">
        <span>Compare with another month</span><span class="switch ${S.compareOn ? 'on' : ''}"><span></span></span>
      </button>
      ${S.compareOn ? `<div class="cmp-chips fade">${months.filter((m) => m !== k).map((m) => `
        <button class="${S.compareMonth === m ? 'on' : ''}" data-act="cmpMonth" data-arg="${m}" aria-pressed="${S.compareMonth === m}">${F.mName(m)}</button>`).join('')}</div>` : ''}
    </div>
    <div class="card chart-card">
      <div class="chart-head">
        <span class="h">Through the month</span>
        <span class="legend">
          <span><svg width="14" height="4" aria-hidden="true"><line x1="1" y1="2" x2="13" y2="2" stroke-width="2.5" stroke-linecap="round" style="stroke:var(--c1)"/></svg>${F.mName(k)}</span>
          ${cmpK ? `<span><svg width="14" height="4" aria-hidden="true"><line x1="1" y1="2" x2="13" y2="2" stroke-width="2.5" stroke-dasharray="3 3" stroke-linecap="round" style="stroke:var(--c2)"/></svg>${F.mName(cmpK)}</span>` : ''}
        </span>
      </div>
      <div class="readout num" aria-live="polite">${esc(readout)}</div>
      <div class="chart">
        <div class="y-axis num"><span>${F.short(top)}</span><span>${F.short(top / 2)}</span><span>฿0</span></div>
        <div class="plot" data-chart>
          <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(`Running total of spending by day in ${F.mName(k)}${cmpK ? ', compared with ' + F.mName(cmpK) : ''}`)}">
            <defs><linearGradient id="fillGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-opacity=".22" style="stop-color:var(--c1)"/><stop offset="1" stop-opacity="0" style="stop-color:var(--c1)"/></linearGradient></defs>
            <line x1="0" y1="0.5" x2="${W}" y2="0.5" vector-effect="non-scaling-stroke" style="stroke:var(--grid)"/>
            <line x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}" vector-effect="non-scaling-stroke" style="stroke:var(--grid)"/>
            <line x1="0" y1="${H - 0.5}" x2="${W}" y2="${H - 0.5}" vector-effect="non-scaling-stroke" style="stroke:var(--axis)"/>
            ${cur.length ? `<path d="${curPath} L${x(cur.length).toFixed(1)} ${H} L0 ${H} Z" fill="url(#fillGrad)"/>` : ''}
            ${cmp.length ? `<path d="${path(cmp)}" fill="none" stroke-width="2" stroke-dasharray="4 4" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" style="stroke:var(--c2)"/>` : ''}
            ${cur.length ? `<path d="${curPath}" fill="none" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" style="stroke:var(--c1)"/>` : ''}
          </svg>
          ${cur.length ? `<span class="dot c1" style="left:${pctX(cur.length)};top:${pctY(total)}"></span>` : ''}
          ${hovering ? `<span class="crosshair" style="left:${pctX(hd)}"></span>
            ${hd <= cur.length ? `<span class="dot c1 small" style="left:${pctX(hd)};top:${pctY(cur[hd - 1])}"></span>` : ''}
            ${cmpK && hd <= cmp.length ? `<span class="dot c2 small" style="left:${pctX(hd)};top:${pctY(cmp[hd - 1])}"></span>` : ''}` : ''}
        </div>
      </div>
      <div class="x-axis num">${[1, 8, 15, 22, lastDay].map((d) => `<span style="left:${pctX(d)}">${d}</span>`).join('')}</div>
    </div>
    <div class="card cats">
      <div class="h pad-h">By category</div>
      ${names.length === 0 ? '<div class="muted pad-h nothing">Nothing recorded this month.</div>' : names.map((n) => `
      <div class="cat-row">
        <span class="tile sm" style="background:${TILE[n]}">${catGlyph(n, 17)}</span>
        <div class="cat-main">
          <div class="cat-line"><span>${n}</span><span class="num"><b>${fmt0(cc[n] || 0)}</b> <span class="muted sm">${total ? Math.round(((cc[n] || 0) / total) * 100) : 0}%</span></span></div>
          <div class="meter"><div style="width:${(((cc[n] || 0) / catMax) * 100).toFixed(1)}%"></div></div>
          ${cmpK ? `<div class="cmp-line"><div class="meter thin"><div style="width:${(((pc[n] || 0) / catMax) * 100).toFixed(1)}%"></div></div><span class="muted sm num">${F.mShort(cmpK)} ${fmt0(pc[n] || 0)}</span></div>` : ''}
        </div>
      </div>`).join('')}
    </div>
    <div class="tiles">
      <div class="card pad-s"><div class="muted sm">From bank slips</div><div class="mid num">${fmt0(sum(slips))}</div><div class="muted sm">${F.plural(slips.length, 'payment')}</div></div>
      <div class="card pad-s"><div class="muted sm">Added by hand</div><div class="mid num">${fmt0(sum(manual))}</div><div class="muted sm">${F.plural(manual.length, 'payment')} · cash &amp; card</div></div>
    </div>
  </div>
</main>`;
}

function viewTabs() {
  const dash = S.tab === 'dashboard';
  return `<nav class="tabbar" data-key="tabs">
    <button data-act="tab" data-arg="list" aria-pressed="${!dash}" class="${dash ? '' : 'on'}">${I.list}Spending</button>
    <button data-act="tab" data-arg="dashboard" aria-pressed="${dash}" class="${dash ? 'on' : ''}">${I.chart}Dashboard</button>
  </nav>`;
}

// ── Add cash ─────────────────────────────────────────────────────────────────
function viewAdd() {
  const dr = S.draft;
  const today = F.todayKey();
  const yesterday = F.addDays(today, -1);
  const amount = Number(dr.amount);
  const canSave = amount > 0;
  const parts = (dr.amount || '0').split('.');
  const display = '฿' + Number(parts[0] || 0).toLocaleString('en-US') + (parts[1] !== undefined ? '.' + parts[1] : '');
  const size = display.length <= 8 ? 56 : display.length <= 11 ? 44 : 36;
  const dateWord = dr.date === today ? 'Today' : dr.date === yesterday ? 'Yesterday' : dr.date ? Number(dr.date.slice(8, 10)) + ' ' + F.MONTHS[Number(dr.date.slice(5, 7)) - 1] : '';
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'];
  return `<div class="overlay" data-key="add">
  <div class="backdrop fade" data-act="back"></div>
  <div class="sheet" role="dialog" aria-modal="true" aria-label="Add spending">
    <div class="grabber"></div>
    <div class="sheet-head"><button class="link" data-act="back">Cancel</button><span class="h">Add Spending</span><span class="spacer"></span></div>
    <div class="amount">
      <div class="amount-value num ${canSave ? '' : 'muted'}" style="font-size:${size}px" aria-live="polite">${display}</div>
      <div class="muted sm">${METHOD_LABEL[dr.method]} · ${esc(dateWord)} · ${dr.category}</div>
    </div>
    ${seg(METHODS, METHODS.findIndex((m) => m[0] === dr.method), 'draftMethod')}
    <div class="form">
      <label class="field"><span class="field-label short">For</span><input data-input="draftRecipient" value="${esc(dr.recipient)}" placeholder="Street food, taxi…" enterkeyhint="done" autocomplete="off"></label>
      <div class="field">
        <span class="field-label short">Date</span>
        ${[['Today', today], ['Yesterday', yesterday]].map(([l, v]) => `<button class="pill ${dr.date === v ? 'on' : ''}" data-act="draftDate" data-arg="${v}" aria-pressed="${dr.date === v}">${l}</button>`).join('')}
        <input type="date" class="date-input" data-input="draftDateInput" value="${dr.date}" max="${today}" aria-label="Pick a date">
      </div>
    </div>
    ${chips(dr.category, 'draftCat')}
    <div class="keypad">${keys.map((k) => `<button class="press" data-act="key" data-arg="${k}" aria-label="${k === 'del' ? 'Delete digit' : k === '.' ? 'Decimal point' : k}">${k === 'del' ? '⌫' : k}</button>`).join('')}</div>
    <button class="btn btn-save press ${canSave ? '' : 'off'}" data-act="saveDraft" ${canSave ? '' : 'disabled'}>${canSave ? 'Add ' + fmt(amount) : 'Enter an amount'}</button>
  </div>
</div>`;
}

// ── Detail ───────────────────────────────────────────────────────────────────
function viewDetail() {
  const t = S.txs.find((x) => x.id === S.selId);
  if (!t) return '<main class="page" data-key="gone"></main>';
  const c = catOf(t.category);
  const slip = t.source === 'slip';
  const missing = (t.missing || []).filter((f) => FIELD_WORD[f]);
  const words = missing.map((f) => FIELD_WORD[f]);
  const what = words.length > 1 ? words.slice(0, -1).join(', ') + ' and ' + words[words.length - 1] : words[0];
  const info = slip ? [
    ['To account', [t.recipientBank, t.recipientAccount].filter(Boolean).join(' · ')],
    ['From', [t.sender, t.senderAccount].filter(Boolean).join(' · ')],
    ['Fee', t.fee ? fmt(t.fee) + ' (included)' : ''],
    ['Reference', t.ref],
  ].filter(([, v]) => v) : [];
  return `<main class="page sub" data-key="detail-${t.id}">
  <header class="navbar"><button class="nav-back" data-act="back">${I.chevLeft}${S.tab === 'dashboard' ? 'Dashboard' : 'Spending'}</button><span></span><span></span></header>
  <div class="detail fade">
    <div class="hero">
      <span class="tile xl" style="background:${TILE[c]};box-shadow:0 10px 24px -10px ${TILE[c]}">${catGlyph(c, 30)}</span>
      <div class="big num">${fmt(t.amount)}</div>
      <div class="h">${esc(t.recipient || 'Unknown recipient')}</div>
      <div class="muted">${esc(F.longDate(t.date))}</div>
    </div>
    ${t.review ? `
    <div class="review">
      <div>${what ? `We couldn't read ${what} on this slip. Fix it below, then confirm.` : 'Check the details below, then confirm.'}</div>
      <button class="btn btn-primary press" data-act="looksRight">Looks right</button>
    </div>` : ''}
    <div class="form">
      <label class="field"><span class="field-label">${slip ? 'Recipient' : 'For'}</span><input data-change="recipient" value="${esc(t.recipient)}" placeholder="Add a name" enterkeyhint="done" autocomplete="off"></label>
      <label class="field"><span class="field-label">Amount</span><input data-change="amount" inputmode="decimal" value="${t.amount ? t.amount.toFixed(2) : ''}" placeholder="0.00" enterkeyhint="done" class="num"></label>
      <label class="field"><span class="field-label">Date</span><input type="datetime-local" data-change="date" value="${t.date}"></label>
      <div class="field"><span class="field-label">Paid with</span>${slip ? '<span class="field-value">Bank transfer</span>' : `<div class="mini">${METHODS.map(([v, l]) => `<button class="${t.method === v ? 'on' : ''}" data-act="method" data-arg="${v}" aria-pressed="${t.method === v}">${l}</button>`).join('')}</div>`}</div>
      <label class="field"><span class="field-label">Note</span><input data-change="note" value="${esc(t.note)}" placeholder="Add a note" enterkeyhint="done" autocomplete="off"></label>
    </div>
    <div><div class="section-label">Category</div>${chips(t.category, 'cat')}</div>
    ${slip ? `
    ${info.length ? `<div class="form">${info.map(([l, v]) => `<div class="field"><span class="field-label">${l}</span><span class="field-value num">${esc(v)}</span></div>`).join('')}</div>` : ''}
    <div>
      <div class="section-label">Original slip</div>
      <div class="card slip-card">${S.imageUrl ? `<img src="${S.imageUrl}" alt="The transfer slip this was read from">` : `<div class="muted sm">${t.hasImage ? 'Loading…' : 'No picture kept for this one.'}</div>`}</div>
    </div>
    <div class="card">
      <button class="disclosure" data-act="raw" aria-expanded="${S.showRaw}"><span>Text read from the slip</span><span class="${S.showRaw ? 'flip' : ''}">${I.chevDown}</span></button>
      ${S.showRaw ? `<pre class="raw fade">${esc(t.rawText || '')}</pre>` : ''}
    </div>` : ''}
    <button class="card danger-btn" data-act="askDelete">Delete</button>
  </div>
</main>`;
}

// ── Settings ─────────────────────────────────────────────────────────────────
function viewSettings() {
  const preset = BUDGETS.indexOf(S.budget);
  return `<main class="page sub" data-key="settings">
  <header class="navbar"><span></span><span class="h">Settings</span><button class="link strong" data-act="back">Done</button></header>
  <div class="settings fade">
    <div class="section-label">Monthly budget</div>
    ${seg(BUDGETS.map((b) => [b, F.short(b)]), preset, 'budget', 'seg-lg')}
    <div class="form spaced"><label class="field"><span class="field-label">Other amount</span><input data-change="budget" inputmode="numeric" value="${preset < 0 ? S.budget : ''}" placeholder="${preset < 0 ? '' : 'e.g. 25000'}" class="num" enterkeyhint="done"></label></div>
    <div class="footnote">The card on the Spending tab shows how much of this is left.</div>

    <div class="section-label">Slip reading</div>
    <div class="form">
      <div class="field"><span class="field-label wide">Works with</span><span class="field-value">K PLUS slips · Thai &amp; English</span></div>
      <button class="field action" data-act="prepare" ${S.preparing ? 'disabled' : ''}>
        <span>${S.readerReady ? 'Ready to read slips' : S.preparing ? `Downloading reader… ${Math.round(S.prep * 100)}%` : 'Download reader for offline use'}</span>
        ${S.readerReady ? I.check('var(--accent)', 16) : ''}</button>
    </div>
    <div class="footnote">Slips are read on this phone. The pictures are never uploaded anywhere.</div>

    <div class="section-label">Your data</div>
    <div class="form">
      <button class="field action" data-act="exportJson"><span>Back up everything</span></button>
      <button class="field action" data-act="exportCsv"><span>Export as spreadsheet (CSV)</span></button>
      <button class="field action" data-act="restore"><span>Restore from a backup</span></button>
    </div>
    <div class="footnote">${F.plural(S.txs.length, 'record')} saved on this device. Back up now and then, and keep the file in iCloud Drive or Files.</div>

    <div class="form spaced-lg"><button class="field action danger" data-act="askWipe"><span>Delete all data</span></button></div>
  </div>
</main>`;
}

function viewIsland() {
  let icon = '', text = S.toast;
  if (S.importing) {
    const C = 2 * Math.PI * 8;
    const f = S.preparing ? S.prep : S.total ? S.done / S.total : 0;
    icon = `<svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8" fill="none" stroke="rgba(255,255,255,.2)" stroke-width="2.5"/><circle cx="10" cy="10" r="8" fill="none" stroke="#30D158" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="${(C * f).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 10 10)"/></svg>`;
    text = S.preparing ? `Getting slip reader ready ${Math.round(S.prep * 100)}%` : `Reading ${Math.min(S.done + 1, S.total)} of ${S.total}`;
  } else {
    icon = S.toastWarn ? `<span class="warn-dot">!</span>` : I.check();
  }
  return `<div class="island-wrap" data-key="island"><div class="island" role="status">${icon}<span class="num">${esc(text)}</span></div></div>`;
}

function viewConfirm() {
  const c = S.confirm;
  return `<div class="overlay" data-key="confirm">
  <div class="backdrop fade" data-act="cancelConfirm"></div>
  <div class="action-sheet" role="alertdialog" aria-modal="true" aria-label="${esc(c.title)}">
    <div class="as-group"><div class="as-title">${esc(c.title)}</div><button class="as-btn danger" data-act="doConfirm">${esc(c.action)}</button></div>
    <button class="as-btn as-cancel" data-act="cancelConfirm">Cancel</button>
  </div>
</div>`;
}

// ── Navigation ───────────────────────────────────────────────────────────────
const scrollMem = {};
function go(screen, extra = {}) {
  scrollMem[S.tab] = scrollY;
  history.pushState({ screen }, '');
  set({ screen, ...extra });
  if (screen !== 'add') requestAnimationFrame(() => scrollTo(0, 0));
}
const back = () => history.back();
addEventListener('popstate', () => {
  const from = S.screen;
  if (from === S.tab && !S.confirm) return;
  set({ screen: S.tab, confirm: null, showRaw: false });
  if (from === 'detail' || from === 'settings') requestAnimationFrame(() => requestAnimationFrame(() => scrollTo(0, scrollMem[S.tab] || 0)));
  if (S.imageUrl) { URL.revokeObjectURL(S.imageUrl); S.imageUrl = null; }
});

let toastTimer;
function toast(msg, warn = false) {
  clearTimeout(toastTimer);
  set({ toast: msg, toastWarn: warn });
  toastTimer = setTimeout(() => set({ toast: '' }), warn ? 4200 : 2600);
}
function flashFresh(ids) {
  set({ freshIds: ids });
  setTimeout(() => set({ freshIds: [] }), 2600);
}

async function updateTx(id, patch) {
  const t = S.txs.find((x) => x.id === id);
  if (!t) return;
  Object.assign(t, patch);
  set({ txs: [...S.txs] });
  await db.putTx(t);
}

// ── Importing slips ──────────────────────────────────────────────────────────
const picker = document.getElementById('slipPicker');
picker.addEventListener('change', () => {
  const files = [...picker.files];
  picker.value = '';
  if (files.length) importFiles(files);
});

async function importFiles(files) {
  if (S.importing) return;
  set({ importing: true, done: 0, total: files.length, toast: '', preparing: !S.readerReady, prep: 0 });
  try {
    await prepareReader((p) => set({ prep: p }));
    set({ preparing: false, readerReady: true });
  } catch {
    set({ importing: false, preparing: false });
    toast('Couldn’t get the slip reader. Check your connection and try again.', true);
    return;
  }
  const r = { added: 0, dup: 0, notSlip: 0, failed: 0 };
  const hashes = new Set(S.txs.map((t) => t.fileHash).filter(Boolean));
  const refs = new Set(S.txs.map((t) => t.ref).filter(Boolean));
  const fresh = [];
  for (let i = 0; i < files.length; i++) {
    set({ done: i });
    const file = files[i];
    try {
      const hash = await hashFile(file);
      if (hashes.has(hash)) { r.dup++; continue; }
      const res = await readSlip(file);
      if (!res.parsed.isSlip) { r.notSlip++; continue; }
      if (res.parsed.reference && refs.has(res.parsed.reference)) { r.dup++; continue; }
      const tx = txFromSlip(res, hash, file);
      await db.addSlip(tx, res.thumb);
      S.txs.push(tx);
      hashes.add(hash);
      if (tx.ref) refs.add(tx.ref);
      fresh.push(tx.id);
      r.added++;
    } catch (e) {
      console.error('Could not read', file.name, e);
      r.failed++;
    }
  }
  set({ importing: false, done: files.length, txs: [...S.txs] });
  if (S.screen !== 'list') { set({ tab: 'list' }); if (S.screen === 'dashboard') set({ screen: 'list' }); }
  flashFresh(fresh);
  if (r.added && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  const parts = [];
  if (r.added) parts.push(F.plural(r.added, 'slip') + ' added');
  if (r.dup) parts.push(r.dup + ' already saved');
  if (r.notSlip) parts.push(r.notSlip + ' not a slip');
  if (r.failed) parts.push(r.failed + ' couldn’t be read');
  toast(parts.join(' · ') || 'Nothing new', !r.added && (r.notSlip + r.failed) > 0);
}

function txFromSlip(res, hash, file) {
  const p = res.parsed;
  const recipient = p.recipient ? p.recipient.name : '';
  const missing = p.missing.filter((f) => f !== 'reference');
  return {
    id: uid(), source: 'slip', method: 'transfer',
    amount: p.amount || 0, fee: p.fee || 0,
    date: p.date ? p.date + 'T' + (p.time || '00:00') : F.localISO(new Date(file.lastModified || Date.now())),
    recipient, recipientBank: p.recipient ? p.recipient.bank : '', recipientAccount: p.recipient ? p.recipient.account : '',
    sender: p.sender ? p.sender.name : '', senderAccount: p.sender ? p.sender.account : '',
    ref: p.reference || '', note: '',
    category: S.catMemory[memKey(p.recipient && p.recipient.account, recipient)] || '',
    review: missing.length > 0, missing,
    rawText: res.text, fileHash: hash, hasImage: !!res.thumb, createdAt: Date.now(),
  };
}

// ── Backup ───────────────────────────────────────────────────────────────────
async function saveFile(name, type, text) {
  const file = new File([text], name, { type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
const stamp = () => F.todayKey();
const csvCell = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

const restorePicker = document.getElementById('restorePicker');
restorePicker.addEventListener('change', async () => {
  const file = restorePicker.files[0];
  restorePicker.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const list = Array.isArray(data.transactions) ? data.transactions : [];
    const ids = new Set(S.txs.map((t) => t.id));
    const refs = new Set(S.txs.map((t) => t.ref).filter(Boolean));
    const add = list.filter((t) => t && t.id && t.date && typeof t.amount === 'number' && !ids.has(t.id) && !(t.ref && refs.has(t.ref)))
      .map((t) => ({ ...t, hasImage: false }));
    await db.putMany(add);
    if (data.catMemory) { S.catMemory = { ...data.catMemory, ...S.catMemory }; await db.setMeta('catMemory', S.catMemory); }
    set({ txs: S.txs.concat(add) });
    toast(add.length ? F.plural(add.length, 'record') + ' restored' : 'Everything in that backup is already here');
  } catch {
    toast('That file isn’t a SlipSpend backup', true);
  }
});

// ── Actions ──────────────────────────────────────────────────────────────────
const sel = () => S.txs.find((x) => x.id === S.selId);
const ACT = {
  pick: () => picker.click(),
  add: () => go('add', { draft: blankDraft() }),
  settings: () => go('settings'),
  back,
  tab: (tab) => {
    if (S.tab === tab) { scrollTo({ top: 0, behavior: reduceMotion() ? 'auto' : 'smooth' }); return; }
    scrollMem[S.tab] = scrollY;
    set({ tab, screen: tab, hoverDay: null });
    requestAnimationFrame(() => scrollTo(0, scrollMem[tab] || 0));
  },
  hideInstall: () => { set({ hideInstall: true }); db.setMeta('hideInstall', true); },
  open: async (id) => {
    go('detail', { selId: id, showRaw: false, imageUrl: null });
    const t = S.txs.find((x) => x.id === id);
    if (t && t.hasImage) {
      const blob = await db.getImage(id);
      if (blob && S.selId === id && S.screen === 'detail') set({ imageUrl: URL.createObjectURL(blob) });
    }
  },
  // dashboard
  month: (k) => {
    const months = monthWindow();
    let c = S.compareMonth;
    if (c === k || c == null) c = months[months.indexOf(k) - 1] || months.find((m) => m !== k);
    set({ month: k, compareMonth: c, hoverDay: null });
  },
  compare: () => {
    const months = monthWindow();
    const k = S.month || months[2];
    const c = S.compareMonth && S.compareMonth !== k ? S.compareMonth : months[months.indexOf(k) - 1] || months.find((m) => m !== k);
    set({ compareOn: !S.compareOn, compareMonth: c });
  },
  cmpMonth: (m) => set({ compareMonth: m, hoverDay: null }),
  // add sheet
  draftMethod: (m) => set({ draft: { ...S.draft, method: m } }),
  draftDate: (d) => set({ draft: { ...S.draft, date: d } }),
  draftCat: (c) => set({ draft: { ...S.draft, category: c } }),
  key: (k) => {
    let a = S.draft.amount;
    if (k === 'del') a = a.slice(0, -1);
    else if (k === '.') { if (!a.includes('.')) a = (a || '0') + '.'; }
    else {
      const p = a.split('.');
      if (p[1] !== undefined && p[1].length >= 2) return;
      if (p[1] === undefined && p[0].length >= 7) return;
      a = a === '0' ? k : a + k;
    }
    if (navigator.vibrate) navigator.vibrate(5);
    set({ draft: { ...S.draft, amount: a } });
  },
  saveDraft: async () => {
    const dr = S.draft;
    const amount = F.round2(Number(dr.amount));
    if (!(amount > 0)) return;
    const now = new Date();
    const tx = {
      id: uid(), source: 'manual', method: dr.method, amount, fee: 0,
      date: (dr.date || F.todayKey()) + 'T' + F.pad(now.getHours()) + ':' + F.pad(now.getMinutes()),
      recipient: dr.recipient.trim(), category: dr.category, note: '', ref: '', review: false, missing: [], createdAt: Date.now(),
    };
    await db.putTx(tx);
    S.txs.push(tx);
    set({ txs: [...S.txs] });
    back();
    flashFresh([tx.id]);
    toast(fmt(amount) + ' added');
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  },
  // detail
  looksRight: () => updateTx(S.selId, { review: false, missing: [] }),
  method: (m) => updateTx(S.selId, { method: m }),
  cat: (c) => {
    const t = sel();
    if (!t) return;
    updateTx(t.id, { category: c });
    if (t.source === 'slip') {
      const key = memKey(t.recipientAccount, t.recipient);
      if (key) { S.catMemory[key] = c; db.setMeta('catMemory', S.catMemory); }
    }
  },
  raw: () => set({ showRaw: !S.showRaw }),
  askDelete: () => set({ confirm: { title: 'Delete this payment? This can’t be undone.', action: 'Delete Payment', run: 'deleteTx' } }),
  // settings
  budget: (b) => { set({ budget: Number(b) }); db.setMeta('budget', Number(b)); },
  prepare: async () => {
    if (S.readerReady) return;
    set({ preparing: true, prep: 0 });
    try { await prepareReader((p) => set({ prep: p })); set({ readerReady: true }); toast('Slip reader ready'); }
    catch { toast('Download failed. Check your connection.', true); }
    set({ preparing: false });
  },
  exportJson: () => saveFile(`slipspend-backup-${stamp()}.json`, 'application/json', JSON.stringify({
    app: 'SlipSpend', version: 1, exportedAt: new Date().toISOString(), budget: S.budget, catMemory: S.catMemory,
    transactions: S.txs.map(({ fileHash, ...t }) => t),
  }, null, 1)),
  exportCsv: () => {
    const head = ['Date', 'Time', 'Amount', 'Recipient', 'Category', 'Paid with', 'Source', 'Reference', 'Note'];
    const rows = sorted().map((t) => [t.date.slice(0, 10), t.date.slice(11, 16), t.amount.toFixed(2), t.recipient, t.category || 'Uncategorized', METHOD_LABEL[t.method], t.source === 'slip' ? 'Slip' : 'Manual', t.ref, t.note]);
    saveFile(`slipspend-${stamp()}.csv`, 'text/csv', '\uFEFF' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\n'));
  },
  restore: () => restorePicker.click(),
  askWipe: () => set({ confirm: { title: 'Delete every record and slip picture on this device? Back up first if you might want them.', action: 'Delete All Data', run: 'wipe' } }),
  // confirm sheet
  cancelConfirm: () => set({ confirm: null }),
  doConfirm: async () => {
    const run = S.confirm && S.confirm.run;
    set({ confirm: null });
    if (run === 'deleteTx') {
      const id = S.selId;
      await db.deleteTx(id);
      set({ txs: S.txs.filter((t) => t.id !== id) });
      back();
      toast('Deleted');
    } else if (run === 'wipe') {
      await db.clearAll();
      set({ txs: [], catMemory: {}, budget: 20000 });
      toast('All data deleted');
    }
  },
};

const CHANGE = {
  recipient: (v) => updateTx(S.selId, { recipient: v.trim() }),
  note: (v) => updateTx(S.selId, { note: v.trim() }),
  amount: (v, el) => {
    const n = F.round2(Number(v.replace(/[^\d.]/g, '')));
    if (n > 0) updateTx(S.selId, { amount: n });
    else { const t = sel(); el.value = t && t.amount ? t.amount.toFixed(2) : ''; }
  },
  date: (v) => { if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) updateTx(S.selId, { date: v.slice(0, 16) }); },
  budget: (v) => {
    const n = Math.round(Number(v.replace(/[^\d.]/g, '')));
    if (n >= 100) { set({ budget: n }); db.setMeta('budget', n); }
  },
};
const INPUT = {
  draftRecipient: (v) => { S.draft.recipient = v; },
  draftDateInput: (v) => { if (v) set({ draft: { ...S.draft, date: v } }); },
};

root.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled || !root.contains(el)) return;
  const fn = ACT[el.dataset.act];
  if (fn) fn(el.dataset.arg, el, e);
});
root.addEventListener('change', (e) => { const el = e.target; if (el.dataset && CHANGE[el.dataset.change]) CHANGE[el.dataset.change](el.value, el); });
root.addEventListener('input', (e) => { const el = e.target; if (el.dataset && INPUT[el.dataset.input]) INPUT[el.dataset.input](el.value, el); });
root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.target.blur(); });

// Budget card tilt and chart scrubbing.
function tilt(card, e) {
  const r = card.getBoundingClientRect();
  const px = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  const py = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
  card.style.setProperty('--rx', ((0.5 - py) * 12).toFixed(2) + 'deg');
  card.style.setProperty('--ry', ((px - 0.5) * 14).toFixed(2) + 'deg');
  card.style.setProperty('--sx', Math.round(px * 100) + '%');
  card.style.setProperty('--sy', Math.round(py * 100) + '%');
  card.classList.add('tilting');
}
function untilt() {
  const card = root.querySelector('[data-tilt]');
  if (!card) return;
  card.classList.remove('tilting');
  ['--rx', '--ry', '--sx', '--sy'].forEach((p) => card.style.removeProperty(p));
}
function scrub(plot, e) {
  const r = plot.getBoundingClientRect();
  const day = Math.min(31, Math.max(1, Math.round(((e.clientX - r.left) / r.width) * 30) + 1));
  if (S.hoverDay !== day) set({ hoverDay: day });
}
function onPointer(e) {
  const card = e.target.closest && e.target.closest('[data-tilt]');
  if (card && !reduceMotion() && (e.pointerType === 'mouse' || e.type === 'pointerdown' || e.buttons)) tilt(card, e);
  const plot = e.target.closest && e.target.closest('[data-chart]');
  if (plot) scrub(plot, e);
}
root.addEventListener('pointermove', onPointer);
root.addEventListener('pointerdown', onPointer);
['pointerup', 'pointercancel'].forEach((t) => root.addEventListener(t, (e) => { if (e.pointerType !== 'mouse') untilt(); }));
root.addEventListener('pointerleave', (e) => {
  if (e.target.matches && e.target.matches('[data-tilt]')) untilt();
  if (e.target.matches && e.target.matches('[data-chart]') && e.pointerType === 'mouse') set({ hoverDay: null });
}, true);

// ── Start ────────────────────────────────────────────────────────────────────
(async function start() {
  history.replaceState({ screen: 'tab' }, '');
  try {
    const [txs, budget, catMemory, hideInstall] = await Promise.all([db.allTx(), db.getMeta('budget'), db.getMeta('catMemory'), db.getMeta('hideInstall')]);
    Object.assign(S, { txs: txs || [], budget: budget || 20000, catMemory: catMemory || {}, hideInstall: !!hideInstall });
  } catch (e) {
    console.error(e);
    S.toast = 'Storage is unavailable, so nothing will be saved. Private Browsing can cause this.';
    S.toastWarn = true;
  }
  S.ready = true;
  render();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(() => {});
})();
