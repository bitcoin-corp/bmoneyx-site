/*
 * Reads bank statements in the browser: CSV and OFX in, one tidy list out. Nothing here talks to a network.
 * Money is whole pence throughout. Tested by test/money.test.mjs.
 */
(function (root) {
  'use strict';
  const MAX_BYTES = 10 * 1024 * 1024, MAX_ROWS = 50000;
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  const pad = (n) => String(n).padStart(2, '0');

  const UNCLOSED = 'A quote mark in that file is never closed, so I can’t tell where the payments end. Download it from your bank again.';
  function splitCSV(text) {
    const first = text.slice(0, 5000);
    const count = (c) => first.split(c).length;
    const sep = [',', ';', '\t'].sort((a, b) => count(b) - count(a))[0];
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else { q = false; if (/\n\s*\d{1,4}[-/. ][\dA-Za-z]{1,9}[-/. ]\d{2,4}\s*[,;\t]/.test(cell)) throw new Error(UNCLOSED); } } else cell += c; }
      else if (c === '"' && !cell.trim()) { q = true; cell = ''; }
      else if (c === sep) { row.push(cell.trim()); cell = ''; }
      else if (c === '\n') { row.push(cell.trim()); rows.push(row); row = []; cell = ''; if (rows.length > MAX_ROWS + 50) throw new Error('That file is too long. Try one year at a time.'); }
      else if (c !== '\r') cell += c;
    }
    if (q) throw new Error(UNCLOSED);
    if (cell || row.length) { row.push(cell.trim()); rows.push(row); }
    return rows.filter((r) => r.some(Boolean));
  }

  /** "1,234.56", "£-12.00", "(12.00)", "12.00 DR", "12.00-" → pence, or null when it isn't clearly an amount. Never a guess. */
  function pence(s) {
    let t = String(s ?? '').replace(/\u2212/g, '-').trim(); if (!t) return null;
    const mark = /\b(dr|debit|od|cr|credit)$/i.exec(t), out = mark && /^(dr|debit|od)$/i.test(mark[1]);
    let neg = !!out;
    if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1); }
    t = t.replace(/\b(dr|cr|debit|credit|od)$/i, '').replace(/GBP|USD|EUR|[£$€\s']/gi, '');
    if (/-$/.test(t)) { neg = true; t = t.slice(0, -1); }
    if (/^-/.test(t)) { neg = true; t = t.slice(1); } else if (/^\+/.test(t)) t = t.slice(1);
    if (mark && !out && neg) return null; // a minus and a CR: they disagree
    if (/^(\d+|\d{1,3}(\.\d{3})+),\d{2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
    else if (t.includes(',')) { if (!/^\d{1,3}(,\d{3})+(\.\d*)?$/.test(t)) return null; t = t.replace(/,/g, ''); }
    const m = /^(\d{0,12})(?:\.(\d{1,2})0*)?$/.exec(t); if (!m || (!m[1] && !m[2])) return null;
    const n = Number(m[1] || 0) * 100 + Number((m[2] || '0').padEnd(2, '0'));
    return neg && n ? -n : n;
  }

  const real = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return y > 1970 && y < 2100 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null; };
  const year = (y) => (y.length === 2 ? 2000 + Number(y) : Number(y));
  function date(s, monthFirst) {
    const t = String(s ?? '').trim().replace(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+/i, ''); let m;
    if ((m = /^(\d{4})(\d{2})(\d{2})$/.exec(t))) return real(+m[1], +m[2], +m[3]);
    if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(t))) return real(+m[1], +m[2], +m[3]);
    if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/.exec(t))) return monthFirst ? real(year(m[3]), +m[1], +m[2]) : real(year(m[3]), +m[2], +m[1]);
    if ((m = /^(\d{1,2})(?:st|nd|rd|th)?[\s-]?([A-Za-z]{3})[a-z]*[\s-]?(\d{4}|\d{2})\b/.exec(t))) return MONTHS[m[2].toLowerCase()] ? real(year(m[3]), MONTHS[m[2].toLowerCase()], +m[1]) : null;
    if ((m = /^([A-Za-z]{3})[a-z]*\s(\d{1,2}),?\s(\d{4})\b/.exec(t))) return MONTHS[m[1].toLowerCase()] ? real(+m[3], MONTHS[m[1].toLowerCase()], +m[2]) : null;
    return null;
  }

  const WANT = {
    date: [/^(transaction |posting |completed |posted )?date( \(utc\))?$/i, /^(completed|started) date$/i, /date/i],
    amount: [/^amount( \((gbp|usd|eur)\))?$/i, /^(transaction amount|value)$/i, /^amount/i, /^debit ?\/ ?credit$/i],
    out: [/^(paid|money) out/i, /^debit( amount)?$/i, /^withdrawals?/i],
    in: [/^(paid|money) in/i, /^credit( amount)?$/i, /^deposits?/i],
    balance: [/^balance/i, /^(running|account|closing) balance/i],
    who: [/^(counter ?party|name|payee|merchant)( name)?$/i, /^(transaction )?description$/i, /^(memo|details|narrative|particulars)$/i, /description|details|narrative/i],
    ref: [/^(reference|notes( and #tags)?|memo)$/i],
    dir: [/^(debit ?\/ ?credit|credit ?\/ ?debit|dr ?\/ ?cr|cr ?\/ ?dr|direction)$/i, /^(transaction )?type$/i],
    account: [/^account (number|no\.?)$/i, /^account( name)?$/i, /^product$/i],
    label: [/^account name$/i], currency: [/^currency$/i], fee: [/^fees?$/i], state: [/^(state|status)$/i],
  };
  const column = (head, tests, taken) => { for (const t of tests) { const i = head.findIndex((h, n) => !taken.has(n) && t.test(h)); if (i >= 0) return i; } return -1; };
  function columns(head) {
    const got = {}, taken = new Set();
    for (const k of ['date', 'out', 'in', 'amount', 'balance', 'who', 'ref', 'dir', 'account', 'label', 'currency', 'fee', 'state']) { const i = column(head, WANT[k], taken); got[k] = i; if (i >= 0) taken.add(i); }
    return got.date >= 0 && (got.amount >= 0 || got.out >= 0 || got.in >= 0) ? got : null;
  }

  const digits = (s) => String(s || '').replace(/\D/g, '');
  const DEBIT = /^(debit|dr|d|out|money out)$/i, CREDIT = /^(credit|cr|c|in|money in)$/i;
  const moneyOf = (s) => (/€|EUR/i.test(s) ? 'EUR' : /\$|USD/i.test(s) ? 'USD' : '');

  /** Each row's balance should be the one before it plus the payment. 1: they all are. -1: they are when the balance is what's owed. 0: no. */
  function follows(list) {
    if (!list.length || list.some((t) => t.balance === null)) return null;
    const ok = (k) => list.every((t, i) => !i || k * t.balance === k * list[i - 1].balance + t.amount);
    return ok(1) ? 1 : ok(-1) ? -1 : 0;
  }
  /**
   * One account's payments from one file, oldest first. `sure`: the file itself says which way the money went. `broken`: its balances and its
   * payments don't agree. `seg`: the stretch it covers, with the balance before and after when the file proves them.
   */
  function statement(o) {
    let { list } = o; const a = list[0].date, z = list[list.length - 1].date;
    if (a > z) list = list.reverse(); else if (a === z && list.length > 1 && !follows(list) && follows([...list].reverse())) list = list.reverse();
    let f = o.ofx ? null : follows(list);
    if (f === 0) { const asc = list.map((t, i) => [t, i]).sort((p, q) => (p[0].date < q[0].date ? -1 : p[0].date > q[0].date ? 1 : p[1] - q[1])).map((p) => p[0]); if (follows(asc)) { list = asc; f = follows(asc); } }
    if (f === -1) for (const t of list) t.balance = -t.balance;
    const good = f === 1 || f === -1, last = [...list].reverse().find((t) => t.balance !== null);
    const from = list.reduce((m, t) => (t.date < m ? t.date : m), list[0].date), to = list.reduce((m, t) => (t.date > m ? t.date : m), from);
    const seg = { from, to, open: good ? list[0].balance - list[0].amount : null, close: good || last ? last.balance : null, on: (last && last.balanceOn) || (good ? to : last && last.date) };
    return { id: o.id || '', label: o.label || '', list, sure: o.sure, broken: f === 0, seg };
  }

  /** Santander's text download: Date, Description, Amount and Balance each on a line of their own. */
  function fromText(text) {
    const get = (b, k) => (new RegExp(`^${k}:[ \\t\\u00a0]*(.*)$`, 'im').exec(b) || [])[1] || '';
    return [['Date', 'Description', 'Amount', 'Balance'], ...text.split(/^(?=Date:)/im).slice(1).map((b) => ['Date', 'Description', 'Amount', 'Balance'].map((k) => get(b, k).trim()))];
  }

  function fromCSV(text) {
    const rows = /^Date:/im.test(text) && /^Amount:/im.test(text) ? fromText(text) : splitCSV(text);
    let c = null, at = -1;
    for (let i = 0; i < Math.min(rows.length, 30) && !c; i++) { c = columns(rows[i]); at = i; }
    const wide = c ? rows[at].length : 3;
    // HSBC gives no headings: just a date, who it was, and the amount.
    if (!c && rows.length && rows.every((r) => r.length === 3 && date(r[0]) && pence(r[2]) !== null)) { c = columns(['Date', 'Description', 'Amount']); at = -1; }
    if (!c) throw new Error('I couldn’t find the date and amount columns in that file. Is it a statement in CSV form?');
    const cell = (r, k) => (c[k] >= 0 ? r[c[k]] || '' : ''), body = rows.slice(at + 1), heading = at >= 0 ? moneyOf(['amount', 'out', 'in'].map((k) => (c[k] >= 0 ? rows[at][c[k]] : '')).join(' ')) : '';
    // Day first, unless the file itself shows otherwise: one place always 12 or less, the other not.
    const parts = body.map((r) => /^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/.exec(cell(r, 'date'))).filter(Boolean);
    const monthFirst = parts.some((p) => +p[2] > 12) && !parts.some((p) => +p[1] > 12);
    // Which way the money went, when the amounts carry no minus: a Debit or Credit column, or a CR after what came in.
    const sums = body.map((r) => cell(r, 'amount')), minus = sums.some((x) => (pence(x) || 0) < 0), ways = body.map((r) => cell(r, 'dir')).filter(Boolean);
    const byDir = c.amount >= 0 && !minus && ways.length > 0 && body.every((r) => pence(cell(r, 'amount')) === null || DEBIT.test(cell(r, 'dir')) || CREDIT.test(cell(r, 'dir')));
    const byCR = c.amount >= 0 && !minus && !byDir && sums.some((x) => /\b(cr|credit)$/i.test(x));
    const groups = new Map(); let skipped = 0, failed = 0;
    for (const r of body) {
      if (/revert|declin|fail|cancel/i.test(cell(r, 'state'))) { failed++; continue; }
      const d = date(cell(r, 'date'), monthFirst), extra = r.slice(wide).some(Boolean);
      let a = c.amount >= 0 ? pence(cell(r, 'amount')) : null;
      if (a !== null && byDir) a = DEBIT.test(cell(r, 'dir')) ? -a : a;
      if (a !== null && byCR && !/\b(cr|credit)$/i.test(cell(r, 'amount'))) a = -a;
      if (c.amount < 0) { const o = pence(cell(r, 'out')), n = pence(cell(r, 'in')), bad = (cell(r, 'out') && o === null) || (cell(r, 'in') && n === null); if (!bad && (o !== null || n !== null)) a = Math.abs(n || 0) - Math.abs(o || 0); }
      const fee = cell(r, 'fee') ? pence(cell(r, 'fee')) : 0, bal = cell(r, 'balance') ? pence(cell(r, 'balance')) : null;
      // More cells than headings means a comma somewhere it shouldn't be, so nothing after it can be trusted.
      if (!d || a === null || extra || fee === null || (cell(r, 'balance') && bal === null)) { skipped++; continue; }
      const money = (cell(r, 'currency') || moneyOf(cell(r, 'amount') + cell(r, 'out') + cell(r, 'in')) || heading || 'GBP').toUpperCase(), key = cell(r, 'account').toLowerCase() + '|' + money;
      if (!groups.has(key)) groups.set(key, { id: digits(cell(r, 'account')), label: (cell(r, 'label') || cell(r, 'account')).replace(/^'/, ''), money, list: [] });
      const who = cell(r, 'who') || cell(r, 'ref') || 'No description';
      groups.get(key).list.push({ date: d, amount: a - Math.abs(fee), who: who.replace(/^'/, '').replace(/\s+/g, ' ').trim().slice(0, 120), balance: bal });
    }
    const all = [...groups.values()]; if (!all.length) throw new Error('I found the columns, but no payments I could read.');
    const twoColumns = c.amount < 0 && c.out >= 0 && c.in >= 0;
    // One column of amounts with as many pluses as minuses could be a card, where a plus is spending. Then the person is asked.
    return { skipped, failed, foreign: all.filter((g) => g.money !== 'GBP').map((g) => g.money), statements: all.filter((g) => g.money === 'GBP').map((g) => statement({ ...g, sure: twoColumns || byDir || byCR || (g.list.filter((t) => t.amount < 0).length > g.list.length / 2 && (g.list.length > 4 || g.list.some((t) => t.balance !== null))) })) };
  }

  function fromOFX(text) {
    const tag = (b, t) => { const m = new RegExp(`<${t}>([^<\\r\\n]*)`, 'i').exec(b); return m ? m[1].trim().replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') : ''; };
    const day = (s) => (/^\d{8}/.test(s) ? real(+s.slice(0, 4), +s.slice(4, 6), +s.slice(6, 8)) : null);
    const statements = [], foreign = []; let skipped = 0;
    const blocks = text.split(/<(?:CC)?STMTRS>/i); // one for each account in the file
    for (const block of blocks.length > 1 ? blocks.slice(1) : blocks) {
      const list = [];
      for (const b of block.split(/<STMTTRN>/i).slice(1)) {
        const d = day(tag(b, 'DTPOSTED')), a = pence(tag(b, 'TRNAMT'));
        if (!d || a === null) { skipped++; continue; }
        list.push({ date: d, amount: a, who: (tag(b, 'NAME') || tag(b, 'MEMO') || 'No description').slice(0, 120), balance: null });
      }
      if (!list.length) continue;
      const money = (tag(block, 'CURDEF') || 'GBP').toUpperCase(); if (money !== 'GBP') { foreign.push(money); continue; }
      list.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
      const end = block.split(/<LEDGERBAL>/i)[1];
      if (end) { const b = pence(tag(end, 'BALAMT')), on = day(tag(end, 'DTASOF')); if (b !== null) { list[list.length - 1].balance = b; list[list.length - 1].balanceOn = on || undefined; } }
      statements.push(statement({ id: digits(tag(block, 'ACCTID')), list, sure: true, ofx: true }));
    }
    if (!statements.length && !foreign.length) throw new Error('I couldn’t find any payments in that file.');
    return { statements, skipped, failed: 0, foreign };
  }

  /** A file's bytes as text. Older bank downloads aren't UTF-8, and then every £ would be lost. */
  function decode(bytes) {
    const b = new Uint8Array(bytes);
    if ((b[0] === 0x50 && b[1] === 0x4b) || (b[0] === 0xd0 && b[1] === 0xcf)) throw new Error('That’s an Excel file. Open it and save it as CSV, or download CSV from your bank.');
    if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
    if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); }
  }

  /** → { statements, skipped, failed, foreign }. A file can hold several accounts, and each is its own statement. */
  function read(text) {
    if (text.length > MAX_BYTES) throw new Error('That file is over 10 MB. Try one year at a time.');
    if (/^\s*%PDF/.test(text)) throw new Error('That’s a PDF. Your bank’s website can also download the statement as CSV or OFX: use one of those.');
    text = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    return /<OFX>|OFXHEADER/i.test(text.slice(0, 4000)) ? fromOFX(text) : fromCSV(text);
  }

  /** Spending written as a plus, turned round. What a card says you owe is then money you don't have. */
  function flip(x) {
    const neg = (n) => (n ? -n : n);
    for (const t of x.list) { t.amount = neg(t.amount); t.balance = neg(t.balance); }
    for (const s of x.segs || [x.seg]) { s.open = neg(s.open); s.close = neg(s.close); }
    x.flipped = !x.flipped;
    return x;
  }

  /** The same account by its number. A short or hidden number (****1234) proves nothing. */
  const sameNumber = (a, b) => { const [s, l] = a.length < b.length ? [a, b] : [b, a]; return s.length >= 6 && (s === l || (s.length >= 8 && l.endsWith(s))); };

  const account = (name, s) => ({ name, id: s.id || '', list: s.list, segs: s.segs || [s.seg], broken: !!s.broken, flipped: !!s.flipped });
  const strict = (t) => [t.date, t.amount, t.who.toLowerCase(), t.balance ?? ''].join('|'), loose = (t) => t.date + '|' + t.amount;
  function pair(have, more, key) { const left = new Map(); for (const t of have) left.set(key(t), (left.get(key(t)) || 0) + 1); return more.filter((t) => { const k = key(t), n = left.get(k) || 0; if (n) left.set(k, n - 1); return !n; }); }
  /** Is this statement, line for line, already in the account? */
  const already = (acc, s) => s.list.length >= 3 && !pair(acc.list, s.list, strict).length;
  /**
   * Adds a statement to the account it belongs to. Both list every payment of a day they share, so a day and sum in both is one payment, however
   * each file words it. Two alike in ONE file are two.
   */
  function join(acc, s) {
    if (already(acc, s)) return { added: 0, same: s.list.length };
    const fresh = pair(acc.list, s.list, loose), all = acc.list.concat(fresh).map((t, i) => [t, i]);
    all.sort((a, b) => (a[0].date < b[0].date ? -1 : a[0].date > b[0].date ? 1 : a[1] - b[1]));
    acc.list = all.map((x) => x[0]); acc.segs.push(...(s.segs || [s.seg])); acc.id = acc.id || s.id; acc.broken = acc.broken || s.broken;
    return { added: fresh.length, same: s.list.length - fresh.length };
  }
  /** Start, plus every payment, should be the end. → how far out it is, 0 when it's right, null when the statements don't give enough to tell. */
  function gap(acc) {
    if (acc.segs.some((s) => s.open === null || s.close === null)) return null;
    const first = acc.segs.reduce((m, s) => (s.from < m ? s.from : m), acc.segs[0].from), last = acc.segs.reduce((m, s) => (s.to > m ? s.to : m), acc.segs[0].to), sum = acc.list.reduce((n, t) => n + t.amount, 0);
    const outs = acc.segs.filter((s) => s.from === first).flatMap((a) => acc.segs.filter((s) => s.to === last).map((z) => z.close - a.open - sum));
    return outs.reduce((m, n) => (Math.abs(n) < Math.abs(m) ? n : m));
  }
  /** The newest balance the statements themselves give, with its date; null when they give none. Two for one day: the one the payments lead to. */
  function balance(acc) {
    const has = acc.segs.filter((x) => x.close !== null); if (!has.length) return null;
    const on = has.reduce((m, x) => (x.on > m ? x.on : m), has[0].on), last = has.filter((x) => x.on === on), first = [...acc.segs].sort((p, q) => (p.from < q.from ? -1 : p.from > q.from ? 1 : 0))[0];
    const off = (x) => Math.abs(x.close - first.open - acc.list.reduce((n, t) => n + t.amount, 0));
    const s = first.open === null ? last[last.length - 1] : last.reduce((m, x) => (off(x) <= off(m) ? x : m));
    return { amount: s.close, on };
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

  // Anything a spreadsheet might split or quote on becomes a space, so a formula can only ever be at the start, and there it is disarmed.
  const safe = (s) => '"' + String(s).replace(/[;|"\s\u0000-\u001f]+/g, ' ').trim().replace(/^(?=[=+\-@])/, "'") + '"';
  const plain = (p) => (p < 0 ? '-' : '') + Math.floor(Math.abs(p) / 100) + '.' + pad(Math.abs(p) % 100);
  const toCSV = (all) => ['Date,Account,Description,Kind,Amount', ...all.map((t) => [t.date, safe(t.account || ''), safe(t.who), safe(t.kind || ''), plain(t.amount)].join(','))].join('\r\n') + '\r\n';

  root.Money = { decode, read, statement, flip, account, already, sameNumber, join, gap, balance, markMoves, regular, months, kinds, toCSV, pence, date, MAX_BYTES };
})(typeof globalThis !== 'undefined' ? globalThis : this);
