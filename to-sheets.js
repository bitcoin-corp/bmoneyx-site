/*
 * Payments straight to bSheetsX, tab to tab, and only when the person presses the button. There is no server in it and nothing in the address: two tabs of one
 * browser talk with postMessage. bSheetsX speaks first with a code made for that one hand-over, and gets one answer, sent so that only bSheetsX's own address
 * can receive it. Words from any other page, or any other tab, are dropped. bSheetsX then asks before it opens anything.
 *   there → { app: 'bsheetsx', v: 1, what: 'ready', code, update }        then 'got', 'opened', 'no' or 'bad'
 *   here → { app: 'bmoneyx', v: 1, what: 'here' }   { …, what: 'payments', code, list: [[date, account, who, kind, pence]], part, made }
 */
window.ToSheets = (() => {
  'use strict';
  const SHEETS = 'https://bsheetsx.com', PAGE = SHEETS + '/app', MAX = 50000, SOON = 20000, LONG = 9e5, CODE = /^[0-9a-f]{32}$/;
  const words = (t, n) => String(t ?? '').replace(/[\s\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]+/g, ' ').trim().slice(0, n), rows = (list) => list.map((t) => [t.date, words(t.account, 80), words(t.who, 200), words(t.kind, 60), t.amount]); // amounts are whole pence, and stay so
  /** job: the one list on its way. ask: bSheetsX opened this tab, to update a spreadsheet, and waits for the person to press Send. */
  let job = null, ask = null, timer = 0, heard = () => {}; const say = (win, m) => { try { win.postMessage({ app: 'bmoneyx', v: 1, ...m }, SHEETS); return true; } catch { return false; } };
  /** Says so when nothing comes back. A late answer is still taken. */ const wait = () => { clearTimeout(timer); const mine = job; timer = setTimeout(() => { if (job === mine) mine.tell('silent'); }, SOON); };
  const send = (code) => { job.code = code; wait(); const { list, part, made } = job; job.list = null; say(job.win, { what: 'payments', code, list, part, made }); };
  addEventListener('message', (e) => {
    if (e.origin !== SHEETS || !e.source) return; const m = e.data; if (!m || typeof m !== 'object' || m.app !== 'bsheetsx' || m.v !== 1 || typeof m.code !== 'string' || !CODE.test(m.code)) return;
    if (job && e.source === job.win && job.code && m.code === job.code) { if (!['got', 'opened', 'no', 'bad'].includes(m.what)) return; clearTimeout(timer); const { tell } = job; if (m.what !== 'got') job = null; tell(m.what); return; }
    if (m.what !== 'ready') return; if (job && !job.code && e.source === job.win && !m.update && Date.now() - job.at < LONG) { send(m.code); return; }
    if (m.update === true && window.opener && e.source === window.opener) { ask = { win: e.source, code: m.code }; heard(); }
  });
  /** Opens bSheetsX with a list. tell: 'opening', 'blocked', 'many', 'silent', then what bSheetsX says. */
  function open(list, { part = false, made = false } = {}, tell = () => {}) {
    clearTimeout(timer); job = null; if (list.length > MAX) { tell('many'); return; } const win = window.open(PAGE, '_blank'); if (!win) { tell('blocked'); return; }
    job = { win, at: Date.now(), list: rows(list), part, made, tell, code: '' }; tell('opening'); wait();
  }
  /** Answers the spreadsheet that is waiting, once. */
  function answer(list, tell = () => {}) { if (!ask) return; if (list.length > MAX) { tell('many'); return; } const { win, code } = ask; ask = null; job = { win, at: Date.now(), list: rows(list), part: false, made: false, tell, code: '' }; send(code); tell('sending'); }
  return { MAX, rows, open, answer, get asked() { return !!ask; }, drop() { ask = null; }, /** f: told when bSheetsX asks. */ listen(f) { heard = f; if (window.opener) say(window.opener, { what: 'here' }); } };
})();
