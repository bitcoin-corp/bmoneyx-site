(() => {
  'use strict';
  const M = window.Money, $ = (id) => document.getElementById(id), main = $('main'), file = $('file'), find = $('find');
  /** Everything lives here, in this tab. Nothing is sent, and nothing is stored unless the person asks (keep.js). */
  const S = { tab: 'overview', accounts: [], example: false, notes: [], left: [], ask: [], find: '', kind: '', wallet: false, lock: null, saved: false, kept: '', own: '', some: false, sheet: null };
  const gbp = (p, whole) => (p < 0 ? '−' : '') + '£' + (whole ? Math.round(Math.abs(p) / 100).toLocaleString('en-GB') : (Math.abs(p) / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const day = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const mon = (k, long) => new Date(k + '-01T00:00:00Z').toLocaleDateString('en-GB', { month: long ? 'long' : 'short', ...(long ? { year: 'numeric' } : {}), timeZone: 'UTC' });
  /** Text from a statement only ever goes in as text. */
  const el = (tag, props = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(props)) { if (k === 'class') n.className = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v); } n.append(...kids.flat().filter((k) => k != null && k !== false)); return n; };
  const svg = (tag, props = {}, ...kids) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(props)) n.setAttribute(k, v); n.append(...kids); return n; };
  const all = () => M.markMoves(S.accounts.flatMap((a) => a.list.map((t) => ((t.account = a.name), t)))).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const choose = () => file.click();
  const addBtn = (cls = 'ghost') => el('button', { class: cls, onclick: choose }, 'Add a statement');

  const plural = (n, one) => `${n.toLocaleString('en-GB')} ${one}${n === 1 ? '' : 's'}`;
  const freeName = (base) => { let name = base, n = 2; while (S.accounts.some((a) => a.name === name)) name = `${base} ${n++}`; return name; };
  let fileNo = 0;
  /** What is on the screen is about to change or go: payments already picked for bSheetsX go with it (to-sheets.js). */
  const unsend = () => { S.sheet = null; return ToSheets.stop(); };
  async function take(files) {
    const stopped = unsend();
    if (S.example) { S.accounts = []; S.example = false; }
    S.notes = stopped ? [{ ok: true, text: 'Nothing was sent to bSheetsX, because your statements were changing. Press Open in bSheetsX again.' }] : []; for (const q of S.ask) q.to = null;
    for (const f of files) {
      try {
        if (f.size > M.MAX_BYTES) throw new Error('That file is over 10 MB. Try one year at a time.');
        const r = M.read(M.decode(await f.arrayBuffer())), from = ++fileNo, base = f.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Account';
        const left = (text) => { if (!S.left.some((x) => x.text === text)) S.left.push({ from, text }); };
        if (r.skipped) left( `${f.name}: I left out ${plural(r.skipped, 'line')} I couldn’t read for certain, so the totals may be short.`);
        if (r.failed) S.notes.push({ ok: true, text: `${f.name}: I left out ${plural(r.failed, 'payment')} that didn’t go through.` });
        if (r.foreign.length) left( `${f.name}: I left out the money in ${[...new Set(r.foreign)].join(' and ')}. I can only add up pounds for now.`);
        r.statements.forEach((s, i) => S.ask.push({ s, from, file: f.name, to: null, name: s.label ? s.label.slice(0, 40) : s.id.length >= 6 ? `Account ending ${s.id.slice(-4)}` : r.statements.length > 1 ? `${base} ${i + 1}` : base }));
      } catch (e) { S.notes.push({ ok: false, text: `${f.name}: ${e.message}` }); }
    }
    settle(); save(); if (S.accounts.length && !S.ask.length) S.tab = 'overview'; draw(); main.focus({ preventScroll: true });
  }
  /** Which account a statement is for: that account, 'new', or null when only the person can say. */
  function owner(q) {
    const known = S.accounts.find((a) => M.sameNumber(a.id, q.s.id)) || S.accounts.find((a) => M.already(a, q.s)); if (known) return known;
    // Two accounts in one file are two accounts. A full number nobody here has is a new one, if everybody here has a number.
    return S.accounts.every((a) => a.files.has(q.from) || (a.id.length >= 8 && q.s.id.length >= 8)) ? 'new' : null;
  }
  function put(q, to) {
    if (to === 'new') { const a = M.account(freeName(q.name), q.s); a.files = new Set([q.from]); S.accounts.push(a); S.notes.push({ ok: true, text: `${q.file}: ${plural(q.s.list.length, 'payment')} read.` }); }
    else { const m = M.join(to, q.s); to.files.add(q.from); S.notes.push({ ok: true, text: `${q.file}: ${plural(m.added, 'new payment')} added to ${to.name}. ${m.same ? `${m.same.toLocaleString('en-GB')} ${m.same === 1 ? 'was' : 'were'} already there.` : ''}` }); }
  }
  /** Puts away every statement there is no doubt about. The rest stay in S.ask, for the person. */
  function settle() { for (let i = 0; i < S.ask.length;) { const q = S.ask[i], to = q.s.sure ? owner(q) : null; if (to) { S.ask.splice(i, 1); put(q, to); } else i++; } }
  function question() {
    const q = S.ask[0], s = q.s, sum = (k) => s.list.reduce((n, t) => n + (k * t.amount > 0 ? k * t.amount : 0), 0), guess = owner(q), opts = S.accounts.filter((a) => !a.files.has(q.from));
    const again = () => { draw(); main.focus({ preventScroll: true }); };
    const pick = el('select', { id: 'which' }, guess === null && el('option', { value: '' }, 'Choose…'), opts.map((a, i) => el('option', { value: String(i) }, a.name)), el('option', { value: 'new' }, opts.length ? 'A different account' : 'A new account'));
    pick.value = q.to ?? (guess === null ? '' : guess === 'new' ? 'new' : String(opts.indexOf(guess)));
    const add = el('button', { class: 'go', onclick: () => { const v = pick.value; if (!v) { pick.focus(); return; } S.ask.shift(); put(q, v === 'new' ? 'new' : opts[+v]); settle(); save(); S.tab = 'overview'; draw(); main.focus({ preventScroll: true }); } }, 'Add it');
    // An account whose last statement had to be swapped writes this one the same way. Until the person presses Swap, the direction follows
    // whichever account is chosen, and goes back to the file's own for any other choice.
    const ready = () => { add.disabled = !pick.value; q.to = pick.value || null; const a = pick.value ? opts[+pick.value] : null; if (!s.sure && !q.seen && !!(a && a.flipped) !== !!s.flipped) { M.flip(s); draw(); $('which').focus(); } }; pick.addEventListener('change', ready); ready();
    const big = [...s.list].sort((x, y) => Math.abs(y.amount) - Math.abs(x.amount)).slice(0, 3);
    return el('section', { class: 'card ask', 'aria-labelledby': 'askh' }, el('h1', { id: 'askh' }, 'Check this one first'), S.ask.length > 1 && el('p', { class: 'dim' }, `${S.ask.length} left to check`), el('p', { class: 'muted who' }, `${q.file}: ${plural(s.list.length, 'payment')}, ${day(s.seg.from)} to ${day(s.seg.to)}`),
      el('div', { class: 'two' }, el('div', {}, el('small', {}, 'Came in'), el('strong', { class: 'num' }, gbp(sum(1)))), el('div', {}, el('small', {}, 'Went out'), el('strong', { class: 'num' }, gbp(sum(-1))))),
      el('ul', { class: 'who' }, big.map((t) => el('li', {}, `${t.who}: ${gbp(Math.abs(t.amount))} ${t.amount > 0 ? 'in' : 'out'}`))),
      !s.sure && el('p', {}, 'Is that the right way round? Card statements often show spending as a plus. If so, swap them.'),
      el('button', { class: 'ghost', onclick: () => { q.seen = true; M.flip(s); again(); } }, 'Swap in and out'),
      el('label', { for: 'which' }, 'Which account is it?'), pick, el('p', { class: 'dim' }, 'A new month from an account you’ve already added belongs to that account.'),
      el('div', { class: 'row2' }, add, el('button', { class: 'ghost', onclick: () => { S.ask.shift(); if (!S.ask.some((x) => x.from === q.from) && !S.accounts.some((a) => a.files.has(q.from))) S.left = S.left.filter((x) => x.from !== q.from); again(); } }, 'Leave it out')));
  }
  /** What the statements themselves say is wrong. Said wherever the totals are. */
  function doubts() {
    const out = S.left.map((x) => x.text);
    for (const a of S.accounts) { const g = M.gap(a); if (g === null && a.segs.length > 1) out.push(`${a.name}: I can’t check that these statements join up, because they don’t all show a balance after each payment. Look out for a missing month or a payment counted twice.`); if (a.broken) out.push(`${a.name}: the balances in this statement don’t match its payments, so its totals may be wrong.`); else if (g) out.push(`${a.name}: these statements don’t join up. They are ${gbp(Math.abs(g))} apart, so some payments are missing or counted twice. Is there a statement in between?`); }
    return out;
  }
  /** Keeping statements, only when the person asks. `saved`: there is a locked copy here. `kept`: what to say about it. */
  const keeping = () => !!(S.lock && S.lock.on()) && !S.example;
  const pack = () => ({ accounts: S.accounts.map((a) => ({ ...a, files: [...a.files] })), left: S.left });
  const unpack = (d) => { S.accounts = d.accounts.map((a) => ({ ...a, files: new Set(a.files) })); S.left = d.left || []; fileNo = Math.max(0, ...S.accounts.flatMap((a) => [...a.files]), ...S.left.map((x) => x.from)); };
  const plainly = (e) => (e && e.message === 'OTHER' ? 'Your wallet is on a different account now. Disconnect, then connect again.' : e && e.message === 'NEWER' ? 'That copy was kept by a newer bMoneyX. Reload this page and try again.' : e && e.message === 'CHANGED' ? 'Another tab has saved since, so this one didn’t save over it. Reload to see the newest.' : e && e.name === 'QuotaExceededError' ? 'This device has no room left, so it didn’t save.' : 'Your wallet didn’t say yes, or didn’t answer, so nothing changed.');
  async function save() { if (!keeping()) return; const l = S.lock; try { await l.save(pack()); if (S.lock === l) { S.saved = S.some = true; S.kept = ''; S.own = l.who; } } catch (e) { S.kept = e && (e.message === 'CHANGED' || e.name === 'QuotaExceededError') ? plainly(e) : 'It didn’t save. Your statements are still on this screen.'; draw(); } }
  async function keep() { unsend(); const l = S.lock; S.kept = 'Approve it in your bWalletX…'; draw(); try { await l.start(); if (S.lock !== l) return; S.kept = ''; await save(); } catch (e) { if (S.lock !== l) return; S.kept = plainly(e); } draw(); }
  async function unlock() {
    unsend(); const l = S.lock; S.kept = 'Approve it in your bWalletX…'; draw();
    try { const d = await l.open(); if (S.lock !== l) return; if (!d) { S.saved = false; S.some = false; S.kept = 'That copy isn’t here any more.'; draw(); return; } const here = S.example ? [] : S.accounts; S.example = false; S.kept = ''; S.own = l.who; unsend();
      if (d) { const mine = here.map((a) => ({ ...a })), left = S.left, asked = fileNo; unpack(d);
        // Files read since the page opened were numbered from 1, as the kept ones were: move them past those.
        const past = fileNo; for (const q of S.ask) q.from += past; for (const x of left) x.from += past; fileNo += asked; // What was added before opening goes back through the same questions.
        for (const a of mine) S.ask.push({ s: { id: a.id, label: '', list: a.list, sure: true, broken: a.broken, flipped: a.flipped, segs: a.segs, seg: { from: a.list[0].date, to: a.list.at(-1).date } }, from: ++fileNo, file: a.name, to: null, name: a.name });
        for (const x of left) if (!S.left.some((y) => y.text === x.text)) S.left.push(x); settle(); if (mine.length) await save(); }
    } catch (e) { if (S.lock !== l) return; S.kept = e && e.name === 'OperationError' ? 'That copy can’t be opened with this wallet.' : plainly(e); }
    draw();
  }
  async function drop() { if (!S.sure) { S.sure = true; draw(); return; } S.sure = false; unsend(); try { await S.lock.drop(); S.saved = false; S.some = false; S.own = ''; S.kept = 'The kept copy is deleted.'; } catch (e) { S.kept = e && e.message === 'CHANGED' ? 'Another tab has kept something newer, so nothing was deleted. Reload to see it.' : 'It couldn’t be deleted. Try again.'; } draw(); }
  function keeper() {
    if (S.ask.length) return null; const b = (t, f, cls = 'ghost small') => el('button', { class: cls, onclick: f }, t), box = (t, ...k) => el('div', { class: 'example keep' }, el('span', {}, t), el('span', { class: 'grow' }), ...k), busy = S.kept.startsWith('Approve');
    if (busy) return box(S.kept, b('Cancel', () => { S.kept = ''; relock(); }));
    const del = (t) => [b(S.sure ? 'Yes, delete the kept copy' : t, drop), S.sure && b('No', () => { S.sure = false; draw(); })];
    if (S.lock && S.saved && !S.lock.on()) return box(S.kept || 'You have statements kept in this browser, locked with your bWalletX.', !S.sure && b('Open them', unlock), ...del('Delete them'));
    if (keeping() && S.accounts.length) return box(S.kept || 'Kept in this browser. Only your bWalletX can open them.', ...del('Stop keeping'));
    if (S.lock && S.accounts.length && !S.example) return box(S.kept || 'These go when you close the tab. Keep them in this browser, locked so only your bWalletX can open them? Your browser may still clear them: Safari often does after about a week without a visit. Without this wallet they can’t be opened. So keep your bank’s files too.', b('Keep them', keep));
    if (!S.wallet && S.some && !S.example) return box('You have statements kept in this browser. Connect your bWalletX to open them.');
    if (!S.wallet && S.accounts.length && !S.example) return box('These go when you close the tab. Connect your bWalletX to keep them.');
    return S.kept ? box(S.kept) : null;
  }
  file.addEventListener('change', () => { const f = [...file.files]; file.value = ''; if (f.length) take(f); });
  const showExample = () => { unsend(); S.accounts = window.bMoneyExample(); S.ask = []; S.left = []; S.example = true; S.notes = []; draw(); };
  $('new').addEventListener('click', choose); $('newHere').addEventListener('click', choose);
  $('brand').addEventListener('click', () => { if (S.ask.length) return; S.notes = []; go('overview'); });
  /** Looking for something opens Payments, with the cursor left where it is. */
  find.addEventListener('input', () => { S.find = find.value; if (refill) return refill(); S.notes = []; S.kind = ''; S.tab = 'payments'; history.replaceState(null, '', '#payments'); draw(); main.scrollTop = 0; });
  const clear = () => { ToSheets.cancel(); S.sheet = null; S.accounts = []; S.ask = []; S.left = []; S.example = false; S.notes = []; S.sure = false; S.kept = ''; S.own = ''; if (S.wallet) relock(); S.find = S.kind = ''; S.tab = 'overview'; draw(); };
  $('forget').addEventListener('click', clear);

  const tip = $('tip');
  const showTip = (e, head, lines) => { tip.replaceChildren(el('b', {}, head), ...lines.map((l) => el('div', { class: 'num' }, l))); tip.hidden = false; const r = e.currentTarget.getBoundingClientRect(), w = tip.offsetWidth, x = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)); tip.style.left = x + 'px'; tip.style.top = Math.max(58, r.top - tip.offsetHeight - 4) + 'px'; };
  const hideTip = () => { tip.hidden = true; };

  function chart(ms) {
    const slim = innerWidth < 700, W = slim ? 350 : 640, H = 230, L = 46, B = 24, T = 8, top = Math.max(...ms.map((m) => Math.max(m.in, m.out)), 1);
    const pow = 10 ** Math.floor(Math.log10(top)), step = [0.25, 0.5, 1, 2, 2.5, 5].map((n) => n * pow).find((n) => top / n <= 4) || pow * 5, max = Math.ceil(top / step) * step;
    const y = (v) => T + (H - T - B) * (1 - v / max), slot = (W - L) / ms.length, bw = Math.min(24, Math.max(3, (slot - (slim ? 6 : 10)) / 2));
    const s = svg('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': 'Money in and out each month' });
    for (let v = 0; v <= max + 1; v += step) { s.append(svg('line', { x1: L, x2: W, y1: y(v), y2: y(v), stroke: v ? 'var(--line)' : 'var(--line-strong)' })); const t = svg('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end' }); t.textContent = gbp(v, true); s.append(t); }
    const bar = (x, v, c) => { const h = y(0) - y(v), r = Math.min(4, h, bw / 2); return svg('path', { fill: c, d: h <= 0 ? '' : `M${x} ${y(0)}V${y(v) + r}q0-${r} ${r}-${r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${y(0)}z` }); };
    ms.forEach((m, i) => {
      const x = L + i * slot, mid = x + slot / 2, lines = [`In ${gbp(m.in)}`, `Out ${gbp(m.out)}`, `${m.in >= m.out ? 'Kept' : 'Short by'} ${gbp(Math.abs(m.in - m.out))}`];
      const g = svg('g', { tabindex: 0, role: 'img', 'aria-label': `${mon(m.month, true)}: ${lines.join(', ')}` }, svg('rect', { class: 'hit', x, y: T, width: slot, height: H - T - B }), bar(mid - bw - 1, m.in, 'var(--in)'), bar(mid + 1, m.out, 'var(--out)'));
      if (i % Math.ceil(ms.length / (slim ? 6 : 12)) === 0) { const t = svg('text', { x: mid, y: H - 6, 'text-anchor': 'middle' }); t.textContent = mon(m.month); g.append(t); }
      for (const ev of ['pointerenter', 'focus']) g.addEventListener(ev, (e) => showTip(e, mon(m.month, true), lines)); for (const ev of ['pointerleave', 'blur']) g.addEventListener(ev, hideTip); s.append(g);
    });
    return s;
  }
  const table = (heads, rows) => el('table', {}, el('thead', {}, el('tr', {}, heads.map((h, i) => el('th', { class: i ? 'r' : '' }, h)))), el('tbody', {}, rows.map((r) => el('tr', {}, r.map((c, i) => el('td', { class: i ? 'r num' : '' }, c))))));

  const head = (t, sub, ...right) => el('div', { class: 'head' }, el('div', {}, el('h1', {}, t), sub && el('p', {}, sub)), el('span', { class: 'grow' }), ...right);
  const tile = (label, value, note) => el('div', { class: 'card tile s4' }, el('p', {}, label), el('strong', { class: 'num' }, value), el('small', {}, note));

  function start() {
    const d = el('div', { class: 'drop' }, el('h1', {}, 'See all your money in one place'), el('p', {}, 'Drop in statements from your banks and cards. They are read right here on your device and never uploaded.'),
      el('div', { class: 'row2' }, el('button', { class: 'go', onclick: choose }, 'Choose statements'), el('button', { class: 'ghost', onclick: showExample }, 'Look round with made-up money')), el('p', { class: 'dim' }, 'CSV or OFX, from your bank’s website or app.'));
    return [d, el('div', { class: 'how' }, [['Every bank together', 'Add as many accounts as you like. Moving money between your own accounts isn’t counted as spending.'], ['Find what you’re still paying', 'Subscriptions, bills and rent are picked out for you, with what each costs a year and any price rise.'], ['Gone when you close the tab', 'Unless you choose to keep them. Then they stay in this browser, locked so only your bWalletX can open them.']].map(([h, p]) => el('div', { class: 'card' }, el('h2', {}, h), el('p', {}, p))))];
  }

  function overview(list) {
    if (!list.length) return start();
    const ms = M.months(list), full = ms.slice(-12), ks = M.kinds(list.filter((t) => t.date.slice(0, 7) >= full[0].month)), rs = M.regular([...list]), bal = S.accounts.map((a) => ({ a, b: M.balance(a) })), known = bal.filter((x) => x.b), oldest = known.map((x) => x.b.on).sort()[0];
    const sum = (k) => full.reduce((n, m) => n + m[k], 0), span = full.length === 1 ? mon(full[0].month, true) : `${mon(full[0].month, true)} to ${mon(full.at(-1).month, true)}`, big = ks[0]?.total || 1;
    return [head('Your money', span), el('div', { class: 'grid' },
      el('div', { class: 'tiles' },
        tile('In your accounts', known.length ? gbp(known.reduce((n, x) => n + x.b.amount, 0)) : 'Not known', known.length ? `As of ${day(oldest)}${known.length < bal.length ? `. ${bal.length - known.length} account${bal.length - known.length > 1 ? 's don’t' : ' doesn’t'} show a balance` : ''}` : 'These statements don’t show a balance'),
        tile('Came in', gbp(sum('in'), true), `About ${gbp(sum('in') / full.length, true)} a month`), tile('Went out', gbp(sum('out'), true), `About ${gbp(sum('out') / full.length, true)} a month`)),
      el('section', { class: 'card s8' }, el('div', { class: 'ch' }, el('h2', {}, 'Each month'), el('div', { class: 'legend' }, el('span', {}, el('i', { style: 'background:var(--in)' }), 'In'), el('span', {}, el('i', { style: 'background:var(--out)' }), 'Out'))), chart(full), el('details', {}, el('summary', {}, 'Show as a table'), table(['Month', 'In', 'Out', 'Kept'], full.map((m) => [mon(m.month, true), gbp(m.in), gbp(m.out), gbp(m.in - m.out)])))),
      el('section', { class: 'card s4' }, el('div', { class: 'ch' }, el('h2', {}, 'Where it went')), el('div', { class: 'bars' }, ks.slice(0, 8).map((k) => el('button', { onclick: () => { S.kind = k.kind; S.tab = 'payments'; draw(); } }, el('span', {}, k.kind), el('span', { class: 'num' }, gbp(k.total, true)), el('i', { style: `width:${Math.max(1, (k.total / big) * 100)}%` }))))),
      el('section', { class: 'card s6' }, el('div', { class: 'ch' }, el('h2', {}, 'Regular payments'), el('button', { class: 'ghost small', onclick: () => go('regular') }, 'See all')), rs.length ? el('div', { class: 'list' }, rs.slice(0, 4).map(regRow)) : el('p', { class: 'muted' }, 'None found yet. I need to see a payment at least three times.')),
      el('section', { class: 'card s6' }, el('div', { class: 'ch' }, el('h2', {}, 'Accounts')), el('div', { class: 'list' }, bal.map(({ a, b }) => el('div', { class: 'item' }, el('div', {}, el('span', { class: 'who' }, a.name), el('small', {}, `${a.list.length} payments, ${day(a.list[0].date)} to ${day(a.list.at(-1).date)}`), !S.example && el('button', { class: 'ghost small', style: 'margin-top:8px', onclick: () => { M.flip(a); save(); draw(); }, title: 'Some card statements write spending as a plus' }, 'In and out look swapped?')), el('div', { class: 'r num' }, b ? gbp(b.amount) : 'No balance', b && el('small', {}, day(b.on))))))))];
  }
  const regRow = (r) => el('div', { class: 'item' }, el('div', {}, el('span', { class: 'who' }, r.who), el('small', {}, `Every ${r.every}. Last paid ${day(r.last)}`), r.rose > 0 && el('small', { style: 'color:var(--warn)' }, `▲ Up ${gbp(r.rose)} last time`)), el('div', { class: 'r num' }, gbp(r.amount), el('small', {}, `${gbp(r.yearly, true)} a year`)));

  function regular(list) {
    if (!list.length) return start();
    const rs = M.regular([...list]);
    return [head('Regular payments', rs.length ? `${rs.length} still going, about ${gbp(rs.reduce((n, r) => n + r.yearly, 0), true)} a year` : 'None found yet'), el('section', { class: 'card' }, rs.length ? el('div', { class: 'list' }, rs.map(regRow)) : el('p', { class: 'muted' }, 'I look for payments to the same people, a steady time apart, at least three times. Add a longer statement to find more.')), el('p', { class: 'dim', style: 'margin-top:12px' }, 'bMoneyX only shows these. To stop one, tell your bank or the company.')];
  }
  /** The list as a file: what bSheetsX, Excel and an accountant can all open. */
  const give = (list) => { const a = el('a', { href: URL.createObjectURL(new Blob([M.toCSV(list)], { type: 'text/csv' })), download: 'bmoneyx-payments.csv' }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  const LINE = 'Your payments go straight to bSheetsX in this browser. Nothing is uploaded.';
  /** What to say about payments on their way to bSheetsX (to-sheets.js). `file`: a file is the other way. */
  const toSheets = (n, update, list) => (what) => {
    const many = plural(n, 'payment'), T = { opening: 'Opening bSheetsX in a new tab…', sending: `Sending your ${many}…`, got: update ? `bSheetsX has your ${many}.` : `bSheetsX has your ${many}. Go to its tab and choose Open.`, opened: update ? 'Your spreadsheet in bSheetsX is up to date. Its tab says what changed.' : `Your ${many} ${n === 1 ? 'is' : 'are'} in bSheetsX.`, no: update ? 'bSheetsX didn’t change anything. Its tab says why.' : 'bSheetsX didn’t open anything.', bad: 'bSheetsX couldn’t use that list, so nothing was opened. Save it as a file and open that instead.', blocked: 'Your browser stopped the new tab. Allow it and press again, or save a file and open that in bSheetsX.', silent: update ? 'Your spreadsheet hasn’t answered. Look in its tab: if it isn’t up to date, send them again, or press Update from bMoneyX there to start again.' : 'bSheetsX hasn’t answered. Close its tab and press again, or save a file and open that in bSheetsX.', many: `That’s over ${ToSheets.MAX.toLocaleString('en-GB')} payments, which is too many to send at once. Choose one kind first, or save a file.` };
    S.sheet = { text: T[what], list: ['bad', 'blocked', 'silent', 'many'].includes(what) ? list : null, again: update && what === 'silent' }; draw();
  };
  const sheetNote = () => S.sheet && el('div', { class: 'msg sheet' + (S.sheet.list ? ' bad' : '') }, el('span', {}, S.sheet.text), S.sheet.again && el('button', { class: 'go small', onclick: () => ToSheets.resend(S.sheet.list) }, 'Send again'), S.sheet.list && el('button', { class: 'ghost small', onclick: () => give(S.sheet.list) }, 'Save as a spreadsheet'));
  /** bSheetsX opened this tab to update a spreadsheet. Nothing goes until this is pressed. */
  const asking = (list) => { if (!ToSheets.asked) return null; const own = list.length > 0 && !S.example, ready = own && !S.ask.length; return el('div', { class: 'example sheets' }, el('b', {}, 'bSheetsX is waiting for your payments.'), ready ? LINE : S.ask.length ? 'Answer the question below, then send them.' : S.example ? 'These are made up. Add your own statements first, then send them.' : 'Add your statements here first, then send them.', el('span', { class: 'grow' }), el('span', { class: 'pair' }, el('button', { class: 'go small', disabled: !ready, onclick: () => ToSheets.answer(list, toSheets(list.length, true, list)) }, 'Send my payments'), el('button', { class: 'ghost small', onclick: () => { ToSheets.drop(); draw(); } }, 'Not now'))); };
  let refill = null; // the payments list, while it is on the screen: the search in the top row fills it again
  function payments(list) {
    if (!list.length) return start();
    const box = el('div', { class: 'card', style: 'padding:6px 12px' }), info = el('p', { class: 'muted', style: 'margin:0 0 12px' }), line = el('p', { class: 'dim sends' }); let seen = list;
    const send = el('button', { class: 'ghost', onclick: () => ToSheets.open(seen, { part: seen.length < list.length, made: S.example }, toSheets(seen.length, false, seen)) }, 'Open in bSheetsX');
    const fill = () => {
      const f = S.find.trim().toLowerCase(), hit = list.filter((t) => (!S.kind || t.kind === S.kind) && (!f || t.who.toLowerCase().includes(f) || t.account.toLowerCase().includes(f) || (Math.abs(t.amount) / 100).toFixed(2).includes(f))); seen = hit; line.textContent = LINE + (hit.length < list.length ? ` Only the ${hit.length.toLocaleString('en-GB')} shown here go${hit.length === 1 ? 'es' : ''}.` : ''); send.disabled = !hit.length;
      const i = hit.filter((t) => t.amount > 0 && !t.moved).reduce((n, t) => n + t.amount, 0), o = hit.filter((t) => t.amount < 0 && !t.moved).reduce((n, t) => n - t.amount, 0);
      info.textContent = `${hit.length.toLocaleString('en-GB')} payments. In ${gbp(i)}, out ${gbp(o)}.${hit.length > 300 ? ' Showing the newest 300.' : ''}`;
      box.replaceChildren(hit.length ? el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, 'Payment'), el('th', { class: 'hide-s' }, 'Kind'), el('th', { class: 'hide-s' }, 'Account'), el('th', { class: 'r' }, 'Amount'))), el('tbody', {}, hit.slice(0, 300).map((t) => el('tr', {}, el('td', { class: 'who' }, t.who, el('div', { class: 'dim' }, day(t.date))), el('td', { class: 'hide-s muted' }, t.kind), el('td', { class: 'hide-s muted who' }, t.account), el('td', { class: 'r num' + (t.amount > 0 ? ' plus' : '') }, (t.amount > 0 ? '+' : '') + gbp(t.amount)))))) : el('p', { class: 'muted', style: 'padding:16px 4px' }, 'Nothing matches.'));
    };
    fill(); refill = fill;
    return [head('Payments', 'Every account, newest first', send, el('button', { class: 'ghost', onclick: () => give(list) }, 'Save as a spreadsheet')), line, el('div', { class: 'filters' }, (() => { const s = el('select', { 'aria-label': 'Kind', onchange: (e) => { S.kind = e.target.value; fill(); } }, el('option', { value: '' }, 'All kinds'), [...new Set(list.map((t) => t.kind))].sort().map((k) => el('option', { value: k }, k))); s.value = S.kind; return s; })()), info, box];
  }

  const EX = () => el('span', { class: 'chip next' }, 'Example');
  function company() {
    const soon = (n) => { const d = new Date(Date.now() + n * 864e5); return day(d.toISOString().slice(0, 10)); };
    const line = (a, b, c) => el('div', { class: 'item' }, el('div', {}, a, el('small', {}, b)), el('div', { class: 'r num' }, c));
    return [head('Your company', 'An idea of the finished screen'), el('div', { class: 'example' }, el('b', {}, 'Made-up company.'), 'Nothing here is connected yet. It shows what the finished screen brings together.'), el('div', { class: 'grid' },
      el('section', { class: 'card s6' }, el('div', { class: 'ch' }, el('h2', {}, 'What’s due'), EX()), el('div', { class: 'list' }, line('Confirmation statement', 'Companies House', soon(12)), line('VAT return', 'HMRC, sent from your accounting software', soon(27)), line('Annual accounts', 'Companies House', soon(96)), line('Corporation tax', 'HMRC', soon(131)))),
      el('section', { class: 'card s6' }, el('div', { class: 'ch' }, el('h2', {}, 'Who owns it'), EX()), el('div', { class: 'list' }, line('A. Example', '600 shares. Certificate 001', '60%'), line('B. Sample', '250 shares. Certificate 002', '25%'), line('C. Madeup', '150 shares. Certificate 003', '15%')), el('p', { class: 'dim', style: 'margin-top:10px' }, 'From the company’s own register in bSharesX.')),
      el('section', { class: 'card s6' }, el('div', { class: 'ch' }, el('h2', {}, 'Does Companies House agree?'), EX()), el('div', { class: 'list' }, line('Shares in issue', 'Your register says 1,000', el('span', { style: 'color:var(--warn)' }, '▲ They show 900')), line('Directors', 'Same in both', '✓ Matches'), line('Registered address', 'Same in both', '✓ Matches')), el('p', { class: 'dim', style: 'margin-top:10px' }, 'So a mistake is found by you first.')),
      el('section', { class: 'card s6' }, el('div', { class: 'ch' }, el('h2', {}, 'Money, in pounds'), EX()), el('div', { class: 'list' }, line('Bank', 'From your statements', '£8,240.10'), line('BSV held', 'From bWalletX, at that day’s price', '£2,150.00'), line('Paid for shares, not issued yet', 'Kept apart from what you can spend', '£1,500.00'))))];
  }

  function connections() {
    const C = (t, chip, cls, p, items, btn) => el('section', { class: 'card' }, el('div', { class: 'ch' }, el('h2', {}, t), el('span', { class: 'chip ' + cls }, chip)), el('p', {}, p), el('ul', {}, items.map((i) => el('li', {}, i))), btn && el('div', {}, btn));
    const node = (x, y, w, t, sub, on) => [svg('rect', { x: x - w / 2, y: y - 25, width: w, height: 50, rx: 14, fill: on ? 'var(--on-bg)' : 'var(--raise)', stroke: on ? 'var(--in)' : 'var(--line-strong)' }), Object.assign(svg('text', { x, y: y - 2 }), { textContent: t }), Object.assign(svg('text', { x, y: y + 15, class: 'sub' }), { textContent: sub })];
    const slim = innerWidth < 700, VW = slim ? 350 : 720, cx = VW / 2, side = slim ? 82 : 110, cy = slim ? 185 : 130, NW = slim ? 150 : 160;
    const link = (x, y, on) => svg('line', { x1: cx, y1: cy, x2: x, y2: y, stroke: on ? 'var(--in)' : 'var(--line-strong)', 'stroke-width': 2 });
    const at = slim ? [[side, 105], [cx, 32], [VW - side, 105], [side, 265], [cx, 338], [VW - side, 265]] : [[side, 40], [cx, 30], [VW - side, 40], [side, 220], [cx, 232], [VW - side, 220]];
    const P = [['Your banks', S.accounts.length && !S.example ? 'Statements added' : 'By statement', true], ['bMoneyX', 'You are here', true], ['bSharesX', 'Next', false], ['HMRC', 'Later', false], ['bSheetsX', 'Works now', true], ['Companies House', 'Next', false]].map((p, i) => [...at[i], ...p]);
    const map = svg('svg', { viewBox: `0 0 ${VW} ${slim ? 370 : 264}`, role: 'img', 'aria-label': 'Your bWalletX in the middle, joined to your banks, bMoneyX, bSharesX, Companies House, HMRC and bSheetsX' }, ...P.map((p) => link(p[0], p[1], p[4])), ...P.flatMap((p) => node(p[0], p[1], NW, p[2], p[3], p[4])), svg('rect', { x: cx - 90, y: cy - 32, width: 180, height: 64, rx: 18, fill: '#ffd24d' }), Object.assign(svg('text', { x: cx, y: cy - 2, style: 'fill:#000;font-size:17px' }), { textContent: 'Your bWalletX' }), Object.assign(svg('text', { x: cx, y: cy + 17, class: 'sub', style: 'fill:#3a2f00' }), { textContent: S.wallet ? 'Connected' : 'Your key to all of it' }));
    return [head('Connections', 'One wallet, and you choose what joins it'), el('div', { class: 'card map' }, map), el('div', { class: 'con' },
      C('bWalletX', S.wallet ? 'Connected' : 'Works now', 'on', 'Your key to everything here. You connect it once and can disconnect at any time.', ['Connecting shares your wallet’s name and public ID with this page, never your keys', 'Keeps your statements in this browser, if you choose, locked so only your wallet can open them', 'Next: showing your BSV and pots beside your pounds']),
      C('Your banks', 'Works by statement', 'on', 'Add CSV or OFX statements yourself. Nothing is uploaded.', ['Later: a direct link that updates by itself, read only', 'That needs a licensed open banking company, such as Plaid or TrueLayer', 'It could never move your money'], addBtn('ghost small')),
      C('bSharesX', 'Next', 'next', 'Your company’s own register: who holds what, and what was paid for it.', ['Share money shown apart from spending money', 'Your own holdings beside your savings']),
      C('Companies House', 'Next', 'next', 'Its public record is free to read by computer.', ['Deadlines, officers and filings', 'Checked against your own register', 'Later: filing share forms from bSharesX, always pressed by a director']),
      C('HMRC', 'Later', 'wait', 'We’d help you get ready, not file for you.', ['Tax-year totals and a clean export for your accountant', 'Returns still go from HMRC-recognised software, such as Xero or FreeAgent']),
      C('bSheetsX', 'Works now', 'on', 'Your payments as a spreadsheet, with a summary of the last 12 months.', ['In Payments, press Open in bSheetsX. They go straight there in this browser, and nothing is uploaded', 'Update from bMoneyX, a button there, adds what’s new and keeps your own notes and columns', 'Bank details never go on chain, so Save on chain is off for those spreadsheets', 'You can still save the list as a file']))];
  }

  const SCREENS = { overview, payments, regular, company, connections };
  function go(t) { S.tab = t; history.replaceState(null, '', '#' + t); draw(); main.scrollTop = 0; main.focus({ preventScroll: true }); }
  function draw() {
    hideTip(); refill = null; const list = all();
    find.disabled = !list.length || S.ask.length > 0; if (find.value !== S.find) find.value = S.find;
    for (const b of document.querySelectorAll('#places button')) { b.disabled = S.ask.length > 0; if (b.dataset.tab === S.tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
    $('forget').hidden = !S.accounts.length && !S.ask.length && !S.left.length;
    const top = [asking(list), sheetNote(), ...S.notes.map((n) => el('div', { class: 'msg' + (n.ok ? '' : ' bad') }, n.text))];
    if (!['company', 'connections'].includes(S.tab)) for (const d of doubts()) top.push(el('div', { class: 'msg bad' }, d));
    if (!['company', 'connections'].includes(S.tab)) top.push(keeper());
    for (let i = top.length; i--;) if (!top[i]) top.splice(i, 1);
    const said = top.filter((n) => n.classList.contains('msg')).map((n) => n.textContent).join(' '); if ($('say').textContent !== said) $('say').textContent = said;
    if (S.ask.length) { main.replaceChildren(...top, question()); return; }
    if (S.example && !['company', 'connections'].includes(S.tab)) top.unshift(el('div', { class: 'example' }, el('b', {}, 'Made-up money.'), 'Have a look round, then try your own.', el('span', { class: 'grow' }), el('button', { class: 'ghost small', onclick: choose }, 'Use my statements'), el('button', { class: 'ghost small', onclick: clear }, 'Hide')));
    main.replaceChildren(...top, ...SCREENS[S.tab](list));
  }
  $('places').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { S.notes = []; S.sheet = null; if (b.dataset.tab === 'payments') S.kind = ''; go(b.dataset.tab); } });
  for (const ev of ['dragover', 'dragleave', 'drop']) addEventListener(ev, (e) => { if (![...(e.dataTransfer?.types || [])].includes('Files')) return; e.preventDefault(); document.querySelector('.drop')?.classList.toggle('over', ev === 'dragover'); if (ev === 'drop') take([...e.dataTransfer.files]); });
  /** A fresh lock for the wallet that's connected: what is kept stays kept, and has to be opened again. */
  async function relock() { unsend(); const w = S.wallet; S.lock = null; S.saved = false; if (!w || !w.wallet) return; let has = false; try { has = await Keep.has(w.identityKey); } catch { return; } if (S.wallet !== w) return; S.lock = Keep.lock(w.wallet, w.identityKey); S.saved = has; draw(); }
  /** `own`: whose kept statements are on the screen. They leave it with that wallet, whatever else went wrong; the locked copy stays. `first`: a wallet where there was none, so nobody leaves, and a spreadsheet waiting for payments may be why they connected. */
  const leave = (first) => { if (first) ToSheets.stop(); else ToSheets.cancel(); S.sheet = null; if (S.own) { S.accounts = []; S.ask = []; S.left = []; S.notes = []; } S.own = ''; S.lock = null; S.saved = false; S.kept = ''; S.sure = false; };
  document.addEventListener('bwalletx:connected', (e) => { const w = e.detail || {}; if (S.lock && S.lock.who === w.identityKey) { S.wallet = w; return; } leave(!S.wallet && !S.own); S.wallet = w; relock(); draw(); });
  document.addEventListener('bwalletx:disconnected', () => { leave(); S.wallet = false; draw(); });
  addEventListener('beforeunload', (e) => { if ((S.ask.length || (S.accounts.length && !(keeping() && !S.kept))) && !S.example) e.preventDefault(); });
  let slimNow = innerWidth < 700; addEventListener('resize', () => { if (slimNow !== innerWidth < 700) { slimNow = !slimNow; draw(); } });
  if (SCREENS[location.hash.slice(1)]) S.tab = location.hash.slice(1);
  draw(); ToSheets.listen(draw); Keep.any().then((y) => { if (y) { S.some = true; draw(); } }).catch(() => {});
})();
