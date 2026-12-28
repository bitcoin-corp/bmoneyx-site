import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
(0, eval)(readFileSync(new URL('../money.js', import.meta.url), 'utf8'));
const M = globalThis.Money, { markMoves, regular, months, kinds, toCSV, pence, date } = M;
/** One-account files: the shape most tests want. */
const read = (t) => { const r = M.read(t); return { ...r, list: r.statements[0].list, s: r.statements[0] }; };
const bal = (r) => M.balance(M.account('A', r.s ?? r));
const H = 'Date,Description,Amount,Balance\n', total = (l) => l.reduce((n, t) => n + t.amount, 0);
const trn = (d, a, n, i) => `<STMTTRN><TRNTYPE>OTHER<DTPOSTED>${d}<TRNAMT>${a}<FITID>${i}<NAME>${n}</STMTTRN>`;

test('amounts, however a bank writes them', () => {
  for (const [s, n] of [['1,234.56', 123456], ['-12.00', -1200], ['£-12.00', -1200], ['-£12', -1200], ['(12.00)', -1200], ['12.00 DR', -1200], ['12.00 CR', 1200], ['12.00-', -1200], ['+3.5', 350], ['1.234,56', 123456], ['.99', 99], ['0.00', 0], ['\u22125.00', -500], ['1.50000', 150], ['1234,56', 123456], ['50.00 OD', -5000], ['-12.00 DR', -1200], ['(-12.00)', -1200], ['- £5.00', -500]]) assert.equal(pence(s), n, s);
  for (const s of ['', 'abc', '12/01/2026', null, undefined, '1.2.3', '1.005', '1,23,456.00', '1,2', '-5.00 CR', '1e3', '\uFFFD5.00']) assert.equal(pence(s), null, String(s));
});
test('dates, and no made-up ones', () => {
  for (const s of ['2026-03-04', '04/03/2026', '4-3-26', '04 Mar 2026', '4 March 2026', 'Mar 4, 2026', '2026-03-04 10:22:01', '20260304', '04MAR2026', 'Wed 4 Mar 2026', '4th March 2026']) assert.equal(date(s), '2026-03-04', s);
  assert.equal(date('03/04/2026', true), '2026-03-04');
  for (const s of ['31/02/2026', '2026-13-01', 'yesterday', '']) assert.equal(date(s), null, s);
});
test('one amount column, a preamble, quotes and a sum with a comma', () => {
  const r = read('\uFEFFAccount Name,Joint\nAccount Number,****1234\n\nDate,Description,Amount,Balance\n01/03/2026,"TESCO, LONDON","-1,012.50",100.00\n02/03/2026,"The ""Best"" Cafe",-3.00,97.00\n');
  assert.deepEqual(r.list.map((t) => [t.date, t.who, t.amount, t.balance]), [['2026-03-01', 'TESCO, LONDON', -101250, 10000], ['2026-03-02', 'The "Best" Cafe', -300, 9700]]);
});
test('money in and money out in two columns, newest first', () => {
  const r = read('Date,Transaction Type,Description,Paid out,Paid in,Balance\n05 Mar 2026,DD,OCTOPUS ENERGY,£80.00,,£920.00\n01 Mar 2026,CR,SALARY,,£1000.00,£1000.00\n');
  assert.deepEqual(r.list.map((t) => t.amount), [100000, -8000]); assert.deepEqual(bal(r), { amount: 92000, on: '2026-03-05' });
});
test('month first only when the file shows it', () => {
  assert.equal(read('Date,Description,Amount\n03/25/2026,A,-1\n03/04/2026,B,-1\n').list[0].date, '2026-03-04');
  assert.equal(read('Date,Description,Amount\n03/04/2026,B,-1\n').list[0].date, '2026-04-03');
});
test('OFX', () => {
  const r = read('OFXHEADER:100\n<OFX><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260304120000<TRNAMT>-9.99<FITID>a1<NAME>NETFLIX &amp; CO</STMTTRN><STMTTRN><DTPOSTED>20260301<TRNAMT>50.00<FITID>a0<NAME>GRAN</STMTTRN><LEDGERBAL><BALAMT>140.01<DTASOF>20260305</LEDGERBAL></OFX>');
  assert.deepEqual(r.list.map((t) => [t.date, t.amount, t.who]), [['2026-03-01', 5000, 'GRAN'], ['2026-03-04', -999, 'NETFLIX & CO']]); assert.deepEqual(bal(r), { amount: 14001, on: '2026-03-05' });
});
test('files it can’t read say why', () => {
  assert.throws(() => read('%PDF-1.7'), /PDF/); assert.throws(() => read('hello\nworld'), /date and amount/); assert.throws(() => read('Date,Amount\nx,y\n'), /no payments/);
});
test('a bad line is counted, never guessed', () => { const r = read('Date,Description,Amount\n01/03/2026,A,-1\n31/02/2026,B,-1\n01/03/2026,C,?\n'); assert.equal(r.list.length, 1); assert.equal(r.skipped, 2); });
test('overlapping statements: once each, but two alike in one file stay two', () => {
  const a = M.account('A', read('Date,Description,Amount\n01/03/2026,COFFEE,-3\n01/03/2026,COFFEE,-3\n02/03/2026,BUS,-2\n').s), b = read('Date,Description,Amount\n01/03/2026,COFFEE,-3\n01/03/2026,COFFEE,-3\n02/03/2026,BUS,-2\n03/03/2026,TEA,-1\n').s;
  assert.equal(M.already(a, b), false); assert.deepEqual(M.join(a, b), { added: 1, same: 3 }); assert.equal(a.list.length, 4);
});
test('January then February of one account: one balance, and it is checked', () => {
  const jan = read(H + '05/01/2026,SAL,1000,1000\n10/01/2026,RENT,-500,500\n31/01/2026,SHOP,-50,450\n').s, feb = () => read(H + '05/02/2026,SAL,1000,1450\n10/02/2026,RENT,-500,950\n11/02/2026,X,-1,949\n').s;
  const a = M.account('A', jan); M.join(a, feb()); assert.equal(M.balance(a).amount, 94900); assert.equal(M.gap(a), 0); assert.equal(M.already(a, feb()), true);
  const mar = read(H + '02/04/2026,X,-1,700\n').s; M.join(a, mar); assert.notEqual(M.gap(a), 0);
  const one = M.account('B', read(H + '31/01/2026,SHOP,-50,450\n').s); assert.deepEqual(M.join(one, read(H + '31/01/2026,SHOP,-50,450\n01/02/2026,X,-1,449\n').s), { added: 1, same: 1 }); assert.equal(M.gap(one), 0);
});
test('a card that writes spending as a plus is asked about, and can be turned round', () => {
  const r = read('Date,Description,Amount\n05/03/2026,TESCO,120.50\n04/03/2026,PAYMENT RECEIVED,-300.00\n'); assert.equal(r.s.sure, false);
  assert.equal(total(M.flip(r.s).list), 17950); assert.equal(read(H + '01/03/2026,A,-5,95\n02/03/2026,B,-6,89\n').s.sure, true);
  const owed = M.account('Card', M.flip(read(H + '01/03/2026,SHOP,20,20\n02/03/2026,CAFE,5,25\n').s)); assert.equal(M.balance(owed).amount, -2500); assert.equal(M.gap(owed), 0);
});
test('no minus, but a Debit or Credit column, or a CR', () => {
  for (const h of ['Debit/Credit', 'Type', 'Transaction Type', 'DR/CR']) { const r = read(`Date,Description,Amount,${h}\n05/03/2026,TESCO,12.50,Debit\n01/03/2026,SAL,1500.00,Credit\n`); assert.deepEqual(r.list.map((t) => t.amount), [150000, -1250], h); assert.equal(r.s.sure, true); }
  assert.deepEqual(read('Date,Description,Amount\n01/03/2026,SHOP,12.50\n02/03/2026,PAID,300.00 CR\n').list.map((t) => t.amount), [-1250, 30000]);
});
test('several accounts in one file stay apart', () => {
  const r = M.read('Date,Type,Description,Value,Balance,Account Name,Account Number\n05/03/2026,TFR,TO SAVINGS,-200.00,800.00,Current,112233-12345678\n01/03/2026,BAC,SAL,1000.00,1000.00,Current,112233-12345678\n05/03/2026,TFR,FROM CURRENT,200.00,5200.00,Saver,112233-87654321\n01/03/2026,INT,INTEREST,1.00,5000.00,Saver,112233-87654321\n');
  assert.deepEqual(r.statements.map((s) => [s.label, s.id, bal(s).amount]), [['Current', '11223312345678', 80000], ['Saver', '11223387654321', 520000]]);
  const o = M.read('OFXHEADER:100\n<OFX><STMTRS><CURDEF>GBP<ACCTID>12345678' + trn('20260301', '-5', 'A', 1) + '<LEDGERBAL><BALAMT>100<DTASOF>20260302</LEDGERBAL></STMTRS><STMTRS><CURDEF>GBP<ACCTID>87654321' + trn('20260303', '-6', 'B', 1) + '<LEDGERBAL><BALAMT>5000<DTASOF>20260304</LEDGERBAL></STMTRS></OFX>');
  assert.deepEqual(o.statements.map((s) => [s.id, bal(s).amount]), [['12345678', 10000], ['87654321', 500000]]);
  assert.equal(M.sameNumber('11223312345678', '12345678'), true); assert.equal(M.sameNumber('1234', '1234'), false); assert.equal(M.sameNumber('12345678', '12345679'), false); assert.equal(M.sameNumber('', ''), false);
});
test('one account as CSV and as OFX is counted once', () => {
  const a = M.account('A', read(H + '01/03/2026,A SHOP,-5,95\n02/03/2026,B,-6,89\n03/03/2026,C,-7,82\n').s);
  assert.deepEqual(M.join(a, read('OFXHEADER:100\n<OFX>' + trn('20260301', '-5', 'A', 1) + trn('20260302', '-6', 'B', 2) + trn('20260303', '-7', 'C', 3) + '<LEDGERBAL><BALAMT>82<DTASOF>20260310</LEDGERBAL></OFX>').s), { added: 0, same: 3 }); assert.equal(M.balance(a).amount, 8200);
});
test('only pounds are added up', () => {
  const r = M.read('Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance\nTRANSFER,Current,2026-03-01 10:00:00,2026-03-01 10:00:01,Bob,-100.00,2.50,EUR,COMPLETED,897.50\nTRANSFER,Current,2026-03-01 10:00:00,2026-03-01 10:00:01,Al,-100.00,2.50,GBP,COMPLETED,897.50\nCARD,Current,2026-03-02 10:00:00,,Shop,-40.00,0.00,GBP,REVERTED,\n');
  assert.deepEqual(r.foreign, ['EUR']); assert.equal(r.statements.length, 1); assert.equal(r.statements[0].list[0].amount, -10250); assert.equal(r.failed, 1); assert.equal(r.skipped, 0);
  assert.deepEqual(M.read('<OFX><STMTRS><CURDEF>USD' + trn('20260301', '-5', 'A', 1) + '</STMTRS></OFX>').foreign, ['USD']); assert.deepEqual(M.read('Date,Description,Amount\n01/03/2026,A,-€5.00\n').foreign, ['EUR']);
});
test('a stray comma or quote is never guessed at', () => {
  const r = M.read(H + '01/03/2026,OK,-1,99\n01/03/2026,RENT,-1,012.50,2,000.00\n01/03/2026,SHOP, 24,-12.50,2000.00\n'); assert.equal(r.skipped, 2); assert.equal(r.statements[0].list.length, 1);
  assert.throws(() => M.read('Date,Description,Amount\n01/03/2026,A,-1\n02/03/2026,"BAD,-2\n03/03/2026,C,-3\n'), /quote mark/); assert.throws(() => M.read('Date,Description,Amount\n02/03/2026,"BAD,-2\n03/03/2026,C,-3\n04/03/2026,"D",-3\n'), /quote mark/);
  assert.equal(read('Date,Description,Amount\n01/03/2026,"A\nB",-1\n').list[0].who, 'A B');
});
test('balances that don’t follow the payments are noticed', () => { assert.equal(read(H + '01/03/2026,A,-5,95\n02/03/2026,B,-6,50\n').s.broken, true); assert.equal(read(H + '01/03/2026,A,-5,95\n02/03/2026,B,-6,89\n').s.broken, false); });
test('newest first, all on one day', () => assert.equal(bal(read(H + '01/03/2026,B,-10,90\n01/03/2026,A,100,100\n')).amount, 9000));
test('older files, and layouts with no headings', () => {
  const l1 = (t) => M.decode(Buffer.from(t, 'latin1')), n = read(l1('"Account Name:","FlexAccount ****1"\r\n"Account Balance:","£920.00"\r\n\r\n"Date","Transaction type","Description","Paid out","Paid in","Balance"\r\n"05 Mar 2026","Direct debit","OCTOPUS","£80.00","","£920.00"\r\n"01 Mar 2026","Bank credit","SAL","","£1000.00","£1000.00"\r\n'));
  assert.deepEqual(n.list.map((t) => t.amount), [100000, -8000]); assert.equal(n.s.sure, true);
  assert.equal(read(M.decode(Buffer.concat([Buffer.from([255, 254]), Buffer.from('Date,Description,Amount\n05/03/2026,A,-1\n', 'utf16le')]))).list[0].amount, -100);
  assert.deepEqual(read('05/03/2026,TESCO STORES,-12.50\n01/03/2026,SALARY,"1,500.00"\n').list.map((t) => t.amount), [150000, -1250]);
  assert.deepEqual(read('Date;Type;Merchant/Description;Debit/Credit;Balance\n05/03/2026;DEB;TESCO;-£12.50;+£1487.50\n').list.map((t) => [t.who, t.amount, t.balance]), [['TESCO', -1250, 148750]]);
  assert.deepEqual(read(l1('From: 01/03/2026 to 05/03/2026\n\nAccount: XXXX 1234\n\nDate:\u00a005/03/2026\nDescription:\u00a0TESCO\nAmount:\u00a0-12.50\u00a0\nBalance:\u00a0100.00\n')).list.map((t) => [t.date, t.who, t.amount, t.balance]), [['2026-03-05', 'TESCO', -1250, 10000]]);
  assert.throws(() => M.decode(Buffer.from('504b0304aabb', 'hex')), /Excel/);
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
test('two downloads on one day: the balance the payments lead to', () => {
  for (const flipOrder of [false, true]) { const am = read(H + '01/03/2026,A,100,100\n01/03/2026,B,-10,90\n').s, pm = read(H + '01/03/2026,A,100,100\n01/03/2026,B,-10,90\n01/03/2026,C,-10,80\n').s; const a = M.account('A', flipOrder ? pm : am); M.join(a, flipOrder ? am : pm); assert.equal(M.balance(a).amount, 8000); assert.equal(M.gap(a), 0); }
});
test('a phone number in a quoted field isn’t a new line', () => assert.equal(read('Date,Description,Amount\n01/03/2026,"SHOP\n0800 505 555",-1\n').list[0].who, 'SHOP 0800 505 555'));
test('a euro heading on paid in and paid out', () => assert.deepEqual(M.read('Date,Description,Paid out (€),Paid in (€)\n01/03/2026,A,5.00,\n').foreign, ['EUR']));
test('a tiny card file is asked about', () => assert.equal(read('Date,Description,Amount\n01/03/2026,SHOP,20\n02/03/2026,PAID,-10\n03/03/2026,PAID,-10\n').s.sure, false));
