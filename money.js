/*
 * Reads bank statements in the browser: CSV and OFX in, one tidy list out. Nothing here talks to a network.
 * Money is whole pence throughout. Tested by test/money.test.mjs.
 */
(function (root) {
  'use strict';
  const MAX_BYTES = 10 * 1024 * 1024, MAX_ROWS = 50000;
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  const pad = (n) => String(n).padStart(2, '0');

  function splitCSV(text) {
    const first = text.slice(0, 5000);
    const count = (c) => first.split(c).length;
    const sep = [',', ';', '\t'].sort((a, b) => count(b) - count(a))[0];
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"' && !cell.trim()) { q = true; cell = ''; }
      else if (c === sep) { row.push(cell.trim()); cell = ''; }
      else if (c === '\n') { row.push(cell.trim()); rows.push(row); row = []; cell = ''; if (rows.length > MAX_ROWS + 50) throw new Error('That file is too long. Try one year at a time.'); }
      else if (c !== '\r') cell += c;
    }
    if (cell || row.length) { row.push(cell.trim()); rows.push(row); }
    return rows.filter((r) => r.some(Boolean));
  }

  /** "1,234.56", "£-12.00", "(12.00)", "12.00 DR", "12.00-" → pence, or null when it isn't an amount. */
  function pence(s) {
    let t = String(s ?? '').replace(/\u2212/g, '-').trim(); if (!t) return null;
    let neg = false;
    if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1); }
    if (/\b(dr|debit)$/i.test(t)) neg = true;
    t = t.replace(/\b(dr|cr|debit|credit|od)$/i, '').replace(/GBP|USD|EUR|[£$€\s']/gi, '');
    if (/-$/.test(t)) { neg = true; t = t.slice(0, -1); }
    if (/^-/.test(t)) { neg = !neg; t = t.slice(1); } else if (/^\+/.test(t)) t = t.slice(1);
    if (/^\d{1,3}(\.\d{3})*,\d{2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
    t = t.replace(/,/g, '');
    const m = /^(\d{1,12})(?:\.(\d+))?$/.exec(t) || /^()\.(\d+)$/.exec(t); if (!m) return null;
    const n = Number(m[1] || 0) * 100 + Math.round(Number('0.' + (m[2] || '0')) * 100);
    return neg && n ? -n : n;
  }

  const real = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return y > 1970 && y < 2100 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null; };
  const year = (y) => (y.length === 2 ? 2000 + Number(y) : Number(y));
  function date(s, monthFirst) {
    const t = String(s ?? '').trim(); let m;
    if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(t))) return real(+m[1], +m[2], +m[3]);
    if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/.exec(t))) return monthFirst ? real(year(m[3]), +m[1], +m[2]) : real(year(m[3]), +m[2], +m[1]);
    if ((m = /^(\d{1,2})[\s-]([A-Za-z]{3})[a-z]*[\s-](\d{4}|\d{2})\b/.exec(t))) return MONTHS[m[2].toLowerCase()] ? real(year(m[3]), MONTHS[m[2].toLowerCase()], +m[1]) : null;
    if ((m = /^([A-Za-z]{3})[a-z]*\s(\d{1,2}),?\s(\d{4})\b/.exec(t))) return MONTHS[m[1].toLowerCase()] ? real(+m[3], MONTHS[m[1].toLowerCase()], +m[2]) : null;
    return null;
  }

  const WANT = {
    date: [/^(transaction |posting |completed |posted )?date( \(utc\))?$/i, /^(completed|started) date$/i, /date/i],
    amount: [/^amount( \((gbp|usd|eur)\))?$/i, /^(transaction amount|value)$/i, /^amount/i],
    out: [/^(paid|money) out/i, /^debit( amount)?$/i, /^withdrawals?/i],
    in: [/^(paid|money) in/i, /^credit( amount)?$/i, /^deposits?/i],
    balance: [/^balance/i, /^(running|account|closing) balance/i],
    who: [/^(counter ?party|name|payee|merchant)( name)?$/i, /^(transaction )?description$/i, /^(memo|details|narrative|particulars)$/i, /description|details|narrative/i],
    ref: [/^(reference|notes( and #tags)?|memo)$/i],
  };
  const column = (head, tests, taken) => { for (const t of tests) { const i = head.findIndex((h, n) => !taken.has(n) && t.test(h)); if (i >= 0) return i; } return -1; };
  function columns(head) {
    const got = {}, taken = new Set();
    for (const k of ['date', 'out', 'in', 'amount', 'balance', 'who', 'ref']) { const i = column(head, WANT[k], taken); got[k] = i; if (i >= 0) taken.add(i); }
    return got.date >= 0 && (got.amount >= 0 || got.out >= 0 || got.in >= 0) ? got : null;
  }

  function fromCSV(text) {
    const rows = splitCSV(text);
    let c = null, at = -1;
    for (let i = 0; i < Math.min(rows.length, 30) && !c; i++) { c = columns(rows[i]); at = i; }
    if (!c) throw new Error('I couldn’t find the date and amount columns in that file. Is it a statement in CSV form?');
    const body = rows.slice(at + 1);
    // Day first, unless the file itself shows otherwise: one place always 12 or less, the other not.
    const parts = body.map((r) => /^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/.exec(r[c.date] || '')).filter(Boolean);
    const monthFirst = parts.some((p) => +p[2] > 12) && !parts.some((p) => +p[1] > 12);
    const list = []; let skipped = 0;
    for (const r of body) {
      const d = date(r[c.date], monthFirst);
      let a = c.amount >= 0 ? pence(r[c.amount]) : null;
      if (a === null) { const o = c.out >= 0 ? pence(r[c.out]) : null, n = c.in >= 0 ? pence(r[c.in]) : null; if (o !== null || n !== null) a = Math.abs(n || 0) - Math.abs(o || 0); }
      if (!d || a === null) { skipped++; continue; }
      const who = (c.who >= 0 && r[c.who]) || (c.ref >= 0 && r[c.ref]) || 'No description';
      list.push({ date: d, amount: a, who: who.replace(/\s+/g, ' ').slice(0, 120), balance: c.balance >= 0 ? pence(r[c.balance]) : null });
    }
    if (!list.length) throw new Error('I found the columns, but no payments I could read.');
    if (list[0].date > list[list.length - 1].date) list.reverse();
    return { list, skipped };
  }

  function fromOFX(text) {
    const tag = (b, t) => { const m = new RegExp(`<${t}>([^<\\r\\n]*)`, 'i').exec(b); return m ? m[1].trim().replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>') : ''; };
    const day = (s) => (/^\d{8}/.test(s) ? real(+s.slice(0, 4), +s.slice(4, 6), +s.slice(6, 8)) : null);
    const list = []; let skipped = 0;
    for (const b of text.split(/<STMTTRN>/i).slice(1)) {
      const d = day(tag(b, 'DTPOSTED')), a = pence(tag(b, 'TRNAMT'));
      if (!d || a === null) { skipped++; continue; }
      list.push({ date: d, amount: a, who: (tag(b, 'NAME') || tag(b, 'MEMO') || 'No description').slice(0, 120), balance: null, id: tag(b, 'FITID') || undefined });
    }
    if (!list.length) throw new Error('I couldn’t find any payments in that file.');
    list.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
    const end = text.split(/<LEDGERBAL>/i)[1];
    if (end) { const b = pence(tag(end, 'BALAMT')), on = day(tag(end, 'DTASOF')); if (b !== null) list[list.length - 1].balance = b, list[list.length - 1].balanceOn = on || undefined; }
    return { list, skipped };
  }

  function read(text) {
    if (text.length > MAX_BYTES) throw new Error('That file is over 10 MB. Try one year at a time.');
    if (/^\s*%PDF/.test(text)) throw new Error('That’s a PDF. Your bank’s website can also download the statement as CSV or OFX: use one of those.');
    text = text.replace(/^\uFEFF/, '');
    return /<OFX>|OFXHEADER/i.test(text.slice(0, 4000)) ? fromOFX(text) : fromCSV(text);
  }

  /** Two statements for one account can overlap. A payment in both is one payment; two alike in ONE file are two. */
  function merge(have, more) {
    const key = (t) => t.id || [t.date, t.amount, t.who.toLowerCase(), t.balance ?? ''].join('|');
    const left = new Map(); for (const t of have) left.set(key(t), (left.get(key(t)) || 0) + 1);
    const fresh = []; for (const t of more) { const k = key(t), n = left.get(k) || 0; if (n) left.set(k, n - 1); else fresh.push(t); }
    const all = have.concat(fresh).map((t, i) => [t, i]);
    all.sort((a, b) => (a[0].date < b[0].date ? -1 : a[0].date > b[0].date ? 1 : a[1] - b[1]));
    return { list: all.map((x) => x[0]), added: fresh.length, same: more.length - fresh.length };
  }

  const KINDS = [
    ['Rent and mortgage', /\b(rent|mortgage|lettings?|landlord|estate agents?|openrent)\b/i],
    ['Tax', /\b(hmrc|council tax|tv licen[cs]e|dvla)\b/i],
    ['Bills', /\b(british gas|octopus|e\.?on|edf|ovo|bulb|scottish ?power|thames water|water|electric(ity)?|broadband|virgin media|sky|bt group|vodafone|o2|ee limited|three|giffgaff|insurance|aviva|admiral|council)\b/i],
    ['Food', /\b(tesco|sainsbury'?s?|asda|aldi|lidl|morrisons|waitrose|co-?op|ocado|iceland|m&s|marks|greggs|pret|costa|starbucks|cafe|deliveroo|just eat|uber eats|mcdonald'?s|nando'?s|restaurant|bakery|pizza)\b/i],
    ['Travel', /\b(tfl|trainline|rail|uber|bolt|bus|shell|bp|esso|texaco|petrol|parking|ryanair|easyjet|airways|airbnb|booking\.com|hotel)\b/i],
    ['Subscriptions', /\b(netflix|spotify|apple\.com|disney|prime|youtube|google|openai|anthropic|claude|github|vercel|adobe|microsoft|dropbox|gym|puregym|patreon|playstation|xbox)\b/i],
    ['Shopping', /\b(amazon|amzn|ebay|argos|ikea|john lewis|boots|superdrug|next|asos|currys|b&q|screwfix|etsy|paypal|vinted)\b/i],
    ['Cash and fees', /\b(atm|cash|withdrawal|fee|charge|interest)\b/i],
  ];
  const kindOf = (t) => (t.moved ? 'Between your accounts' : t.amount > 0 ? 'Money in' : (KINDS.find((k) => k[1].test(t.who)) || ['Everything else'])[0]);

  /** The same sum leaving one account and reaching another within three days is one person moving their own money. */
  function markMoves(all) {
    for (const t of all) t.moved = false;
    const outs = all.filter((t) => t.amount < 0), ins = new Map();
    for (const t of all) if (t.amount > 0) { if (!ins.has(t.amount)) ins.set(t.amount, []); ins.get(t.amount).push(t); }
    const days = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;
    for (const o of outs) {
      const m = (ins.get(-o.amount) || []).filter((i) => !i.moved && i.account !== o.account && days(i.date, o.date) <= 3).sort((a, b) => days(a.date, o.date) - days(b.date, o.date))[0];
      if (m) o.moved = m.moved = true;
    }
    for (const t of all) t.kind = kindOf(t);
    return all;
  }

  const name = (s) => s.toLowerCase().replace(/\b(card payment|direct debit|standing order|faster payment|payment|to|ref(erence)?|dd|so|fpo|bgc|pos|ltd|limited|plc)\b/g, ' ').replace(/[^a-z&]+/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 3).join(' ');
  const middle = (n) => { const s = [...n].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
  /** Paid to the same people at least three times, a steady time apart, for about the same sum. */
  function regular(all) {
    const by = new Map();
    for (const t of all) { if (t.amount >= 0 || t.moved) continue; const k = name(t.who); if (!k) continue; if (!by.has(k)) by.set(k, []); by.get(k).push(t); }
    const last = all.reduce((m, t) => (t.date > m ? t.date : m), ''), out = [];
    for (const list of by.values()) {
      if (list.length < 3) continue;
      list.sort((a, b) => (a.date < b.date ? -1 : 1));
      const gaps = list.slice(1).map((t, i) => (Date.parse(t.date) - Date.parse(list[i].date)) / 864e5), g = middle(gaps);
      const every = g >= 6 && g <= 8 ? ['week', 52, 7] : g >= 26 && g <= 35 ? ['month', 12, 31] : g >= 85 && g <= 97 ? ['quarter', 4, 92] : g >= 355 && g <= 375 ? ['year', 1, 365] : null;
      if (!every || gaps.filter((x) => Math.abs(x - g) <= Math.max(4, g * 0.15)).length < gaps.length * 0.7) continue;
      const usual = middle(list.map((t) => -t.amount));
      if (list.filter((t) => Math.abs(-t.amount - usual) <= Math.max(200, usual * 0.25)).length < list.length * 0.7) continue;
      const t = list[list.length - 1];
      if ((Date.parse(last) - Date.parse(t.date)) / 864e5 > every[2] * 1.6) continue;
      const now = -t.amount, before = -list[list.length - 2].amount;
      out.push({ who: t.who, kind: t.kind, every: every[0], amount: now, yearly: now * every[1], times: list.length, last: t.date, first: list[0].date, rose: now > before ? now - before : 0 });
    }
    return out.sort((a, b) => b.yearly - a.yearly);
  }

  function months(all) {
    const m = new Map();
    for (const t of all) { const k = t.date.slice(0, 7); if (!m.has(k)) m.set(k, { month: k, in: 0, out: 0 }); if (t.moved) continue; const x = m.get(k); if (t.amount > 0) x.in += t.amount; else x.out -= t.amount; }
    const keys = [...m.keys()].sort(); if (!keys.length) return [];
    const out = []; let [y, n] = keys[0].split('-').map(Number);
    for (let k = keys[0]; k <= keys[keys.length - 1]; k = `${y}-${pad(n)}`) { out.push(m.get(k) || { month: k, in: 0, out: 0 }); if (++n > 12) { n = 1; y++; } }
    return out;
  }
  function kinds(all) {
    const m = new Map(); for (const t of all) if (t.amount < 0 && !t.moved) m.set(t.kind, (m.get(t.kind) || 0) - t.amount);
    return [...m].map(([kind, total]) => ({ kind, total })).sort((a, b) => b.total - a.total);
  }
  /** The newest balance the statement itself gives, with its date; null when it gives none. */
  function balance(list) { for (let i = list.length - 1; i >= 0; i--) if (list[i].balance !== null && list[i].balance !== undefined) return { amount: list[i].balance, on: list[i].balanceOn || list[i].date }; return null; }

  // Anything a spreadsheet might split or quote on becomes a space, so a formula can only ever be at the start, and there it is disarmed.
  const safe = (s) => '"' + String(s).replace(/[;|"\s\u0000-\u001f]+/g, ' ').trim().replace(/^(?=[=+\-@])/, "'") + '"';
  const plain = (p) => (p < 0 ? '-' : '') + Math.floor(Math.abs(p) / 100) + '.' + pad(Math.abs(p) % 100);
  const toCSV = (all) => ['Date,Account,Description,Kind,Amount', ...all.map((t) => [t.date, safe(t.account || ''), safe(t.who), safe(t.kind || ''), plain(t.amount)].join(','))].join('\r\n') + '\r\n';

  root.Money = { read, merge, markMoves, regular, months, kinds, balance, toCSV, pence, date, MAX_BYTES };
})(typeof globalThis !== 'undefined' ? globalThis : this);
