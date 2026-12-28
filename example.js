/* A made-up person and a made-up company, so somebody can look round before using their own statements. */
window.bMoneyExample = () => {
  const now = new Date(), end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = (a) => a[Math.floor(rnd() * a.length)];
  const cur = [], sav = [], add = (l, d, amount, who) => l.push({ date: d.toISOString().slice(0, 10), amount: Math.round(amount), who, balance: null });
  for (let m = 11; m >= 0; m--) {
    const y = end.getUTCFullYear(), n = end.getUTCMonth() - m, day = (d) => new Date(Date.UTC(y, n, d));
    add(cur, day(1), -95000, 'OAKFIELD LETTINGS RENT'); add(cur, day(2), -3800, 'EXAMPLE BROADBAND'); add(cur, day(3), -14200, 'COUNCIL TAX');
    add(cur, day(5), m > 3 ? -1099 : -1299, 'NETFLIX.COM'); add(cur, day(8), -1199, 'SPOTIFY'); add(cur, day(12), -(8200 + Math.cos(n / 2) * 2600), 'OCTOPUS ENERGY'); add(cur, day(14), -2499, 'PUREGYM');
    for (let w = 0; w < 5; w++) { add(cur, day(3 + w * 5), -(3800 + rnd() * 5200), pick(['TESCO STORES', 'ALDI', 'SAINSBURYS'])); add(cur, day(4 + w * 5), -(700 + rnd() * 2200), pick(['TFL TRAVEL', 'TRAINLINE', 'SHELL'])); add(cur, day(5 + w * 5), -(400 + rnd() * 3400), pick(['COSTA', 'AMAZON', 'DELIVEROO', 'BOOTS'])); }
    if (m % 4 === 1) add(cur, day(18), -(9000 + rnd() * 24000), pick(['EASYJET', 'IKEA', 'JOHN LEWIS']));
    add(cur, day(26), -20000, 'TO SAVINGS'); add(sav, day(26), 20000, 'FROM CURRENT'); add(sav, day(27), 900 + rnd() * 500, 'INTEREST'); add(cur, day(27), 265000 + (m < 5 ? 12000 : 0), 'EXAMPLE LTD SALARY');
  }
  const run = (l, b) => { l.sort((a, c) => (a.date < c.date ? -1 : a.date > c.date ? 1 : 0)); for (const t of l) t.balance = b += t.amount; return l; };
  const M = window.Money, one = (name, list) => M.account(name, M.statement({ list, sure: true }));
  return [one('Current account', run(cur, 184000)), one('Savings', run(sav, 520000))];
};
