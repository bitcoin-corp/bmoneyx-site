import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
(0, eval)(readFileSync(new URL('../money.js', import.meta.url), 'utf8'));
const { read, merge, markMoves, regular, months, kinds, balance, toCSV, pence, date } = globalThis.Money;

test('amounts, however a bank writes them', () => {
  for (const [s, n] of [['1,234.56', 123456], ['-12.00', -1200], ['£-12.00', -1200], ['-£12', -1200], ['(12.00)', -1200], ['12.00 DR', -1200], ['12.00 CR', 1200], ['12.00-', -1200], ['+3.5', 350], ['1.234,56', 123456], ['.99', 99], ['0.00', 0], ['\u22125.00', -500], ['1.005', 101]]) assert.equal(pence(s), n, s);
  for (const s of ['', 'abc', '12/01/2026', null, undefined, '1.2.3']) assert.equal(pence(s), null, String(s));
});
test('dates, and no made-up ones', () => {
  for (const s of ['2026-03-04', '04/03/2026', '4-3-26', '04 Mar 2026', '4 March 2026', 'Mar 4, 2026', '2026-03-04 10:22:01']) assert.equal(date(s), '2026-03-04', s);
  assert.equal(date('03/04/2026', true), '2026-03-04');
  for (const s of ['31/02/2026', '2026-13-01', 'yesterday', '']) assert.equal(date(s), null, s);
});
test('one amount column, a preamble, quotes and a sum with a comma', () => {
  const r = read('\uFEFFAccount Name,Joint\nAccount Number,****1234\n\nDate,Description,Amount,Balance\n01/03/2026,"TESCO, LONDON","-1,012.50",100.00\n02/03/2026,"The ""Best"" Cafe",-3.00,97.00\n');
  assert.deepEqual(r.list.map((t) => [t.date, t.who, t.amount, t.balance]), [['2026-03-01', 'TESCO, LONDON', -101250, 10000], ['2026-03-02', 'The "Best" Cafe', -300, 9700]]);
});
test('money in and money out in two columns, newest first', () => {
  const r = read('Date,Transaction Type,Description,Paid out,Paid in,Balance\n05 Mar 2026,DD,OCTOPUS ENERGY,£80.00,,£920.00\n01 Mar 2026,CR,SALARY,,£1000.00,£1000.00\n');
  assert.deepEqual(r.list.map((t) => t.amount), [100000, -8000]); assert.deepEqual(balance(r.list), { amount: 92000, on: '2026-03-05' });
});
test('month first only when the file shows it', () => {
  assert.equal(read('Date,Description,Amount\n03/25/2026,A,-1\n03/04/2026,B,-1\n').list[0].date, '2026-03-04');
  assert.equal(read('Date,Description,Amount\n03/04/2026,B,-1\n').list[0].date, '2026-04-03');
});
test('OFX', () => {
  const r = read('OFXHEADER:100\n<OFX><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260304120000<TRNAMT>-9.99<FITID>a1<NAME>NETFLIX &amp; CO</STMTTRN><STMTTRN><DTPOSTED>20260301<TRNAMT>50.00<FITID>a0<NAME>GRAN</STMTTRN><LEDGERBAL><BALAMT>140.01<DTASOF>20260305</LEDGERBAL></OFX>');
  assert.deepEqual(r.list.map((t) => [t.date, t.amount, t.who]), [['2026-03-01', 5000, 'GRAN'], ['2026-03-04', -999, 'NETFLIX & CO']]); assert.deepEqual(balance(r.list), { amount: 14001, on: '2026-03-05' });
});
test('files it can’t read say why', () => {
  assert.throws(() => read('%PDF-1.7'), /PDF/); assert.throws(() => read('hello\nworld'), /date and amount/); assert.throws(() => read('Date,Amount\nx,y\n'), /no payments/);
});
test('a bad line is counted, never guessed', () => { const r = read('Date,Description,Amount\n01/03/2026,A,-1\n31/02/2026,B,-1\n01/03/2026,C,?\n'); assert.equal(r.list.length, 1); assert.equal(r.skipped, 2); });
test('overlapping statements: once each, but two alike in one file stay two', () => {
  const a = read('Date,Description,Amount\n01/03/2026,COFFEE,-3\n01/03/2026,COFFEE,-3\n02/03/2026,BUS,-2\n').list, b = read('Date,Description,Amount\n01/03/2026,COFFEE,-3\n01/03/2026,COFFEE,-3\n02/03/2026,BUS,-2\n03/03/2026,TEA,-1\n').list;
  const m = merge(a, b); assert.equal(m.list.length, 4); assert.equal(m.added, 1); assert.equal(m.same, 3); assert.equal(merge([], a).list.length, 3);
});
test('moving your own money isn’t spending', () => {
  const all = markMoves([{ date: '2026-03-01', amount: -20000, who: 'TO SAVINGS', account: 'A' }, { date: '2026-03-02', amount: 20000, who: 'FROM CURRENT', account: 'B' }, { date: '2026-03-02', amount: -20000, who: 'RENT', account: 'A' }]);
  assert.deepEqual(all.map((t) => t.moved), [true, true, false]); assert.deepEqual(months(all), [{ month: '2026-03', in: 0, out: 20000 }]); assert.deepEqual(kinds(all), [{ kind: 'Rent and mortgage', total: 20000 }]);
});
test('regular payments: steady ones only, with a rise, and not ones that stopped', () => {
  const m = (who, days, amt) => days.map((d, i) => ({ date: d, amount: -(Array.isArray(amt) ? amt[i] : amt), who, account: 'A' }));
  const all = markMoves([...m('NETFLIX.COM', ['2026-01-05', '2026-02-05', '2026-03-05', '2026-04-05'], [1099, 1099, 1099, 1299]), ...m('TESCO 123', ['2026-01-02', '2026-01-05', '2026-02-20', '2026-04-02'], [1200, 5600, 300, 9000]), ...m('OLD GYM', ['2025-06-01', '2025-07-01', '2025-08-01'], 2500)]);
  const r = regular(all); assert.equal(r.length, 1); assert.equal(r[0].every, 'month'); assert.equal(r[0].yearly, 1299 * 12); assert.equal(r[0].rose, 200);
});
test('months with nothing in them are still there', () => assert.deepEqual(months(markMoves([{ date: '2025-12-01', amount: -1, who: 'a' }, { date: '2026-02-01', amount: 5, who: 'b' }])).map((m) => m.month), ['2025-12', '2026-01', '2026-02']));
test('the export can’t run a formula in a spreadsheet', () => {
  const out = (who) => toCSV([{ date: '2026-03-01', account: 'A', who, kind: 'Food', amount: -105 }]).split('\r\n').slice(1).join('\n');
  assert.match(out('=HYPERLINK("x")'), /"A","'=HYPERLINK\( x \)","Food",-1\.05/);
  for (const bad of ['Shop;=1+1', 'Shop; =1+1', 'Shop\t=1+1', 'Shop\r\n=1+1', ' =1+1', '+1', '-1', 'a|=1', 'Shop;"=1+1;x', 'Shop;" =1+1;x', '"=1+1', '\u00a0=1']) assert.doesNotMatch(out(bad).replace(/,-1\.05\n?$/, ''), /(^|[;,|\t\r\n"])\s*[=+\-@]/, bad);
  assert.match(out('M&S - London'), /"M&S - London"/);
});
