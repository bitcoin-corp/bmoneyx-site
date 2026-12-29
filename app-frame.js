/* The suite's frame round bMoneyX: nine dots, Install, light or dark, the wallet button, and the side column on phones. It never sees a statement. */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id), root = document.documentElement, body = document.body;
  let timer = 0;
  const say = (text) => { const t = $('toast'); t.textContent = text; t.classList.add('on'); clearTimeout(timer); timer = setTimeout(() => t.classList.remove('on'), 7000); };

  // ---------- the side column, on phones ----------
  const menu = $('menu'), side = $('side');
  const slide = (open, back) => { body.classList.toggle('side-open', open); menu.setAttribute('aria-expanded', String(open)); if (open) side.querySelector('button:not(:disabled)').focus({ focusVisible: false }); else if (back) menu.focus({ focusVisible: false }); };
  menu.addEventListener('click', () => slide(!body.classList.contains('side-open')));
  $('shade').addEventListener('click', () => slide(false, true));
  side.addEventListener('click', (e) => { if (e.target.closest('button, a')) slide(false); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && body.classList.contains('side-open')) slide(false, true); });

  const narrow = matchMedia('(max-width: 860px)'), short = () => { $('find').placeholder = narrow.matches ? 'Find' : 'Find a payment'; };
  short(); narrow.addEventListener('change', short);

  // ---------- light or dark ----------
  const flip = () => { const light = root.classList.toggle('light'); try { localStorage.setItem('bmoneyx-theme', light ? 'light' : 'dark'); } catch { /* this visit only */ } };
  $('theme').addEventListener('click', flip); $('themeSide').addEventListener('click', flip);

  // ---------- Install, and opening with no internet ----------
  const isApp = () => !!window.installed || matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  /** Null when the browser took care of it; otherwise how to do it by hand. */
  async function install() {
    const offer = window.installOffer;
    if (offer) { window.installOffer = null; await offer.prompt(); await offer.userChoice; return null; } // an offer works once
    const ua = navigator.userAgent;
    if (/iPhone|iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'Tap Share, then Add to Home Screen.';
    if (/Android/.test(ua)) return 'Open the browser’s menu, then choose Install app or Add to Home screen.';
    if (/Firefox/.test(ua)) return 'Firefox can’t install web apps on every computer. Open this page in Chrome or Edge to install it.';
    if (/Edg\//.test(ua)) return 'Open the browser’s menu, then Apps, then Install this site as an app.';
    if (/Chrome\//.test(ua)) return 'Open Chrome’s menu (⋮), then Cast, Save and Share, then Install page as app. If bMoneyX is already installed, open it from your apps.';
    return 'In Safari, open the File menu, then choose Add to Dock.';
  }
  const installs = [$('install'), $('installSide')], gone = () => { for (const b of installs) b.hidden = isApp(); };
  for (const b of installs) b.addEventListener('click', async () => { const how = await install().catch(() => null); if (how) say(how); });
  gone(); addEventListener('app-installed', gone);
  navigator.serviceWorker?.register('/app-sw.js', { scope: '/app', updateViaCache: 'none' }).catch(() => {});

  /** The first time it opens as an app: a wide, low window. After that the browser remembers whatever size you choose. */
  try {
    if (isApp() && !localStorage.getItem('bmoneyx-sized') && screen.availWidth >= 1100) {
      localStorage.setItem('bmoneyx-sized', '1');
      const w = Math.min(1500, screen.availWidth - 40), h = Math.min(780, screen.availHeight - 40);
      resizeTo(w, h); moveTo((screen.availLeft ?? 0) + (screen.availWidth - w) / 2, (screen.availTop ?? 0) + (screen.availHeight - h) / 2);
    }
  } catch { /* the browser decides */ }

  // ---------- your wallet beside the app: only where it is an extension that can open itself, and it may load after this page ----------
  // Pressed again, it closes (wallets up to 5.2.82 only open), so nothing here says which it did.
  const opener = $('wallet'), can = () => typeof window.CWI?.openWallet === 'function', look = () => { opener.hidden = !can(); };
  opener.addEventListener('click', async () => { try { await window.CWI.openWallet({ toggle: true }); } catch (e) { say(/just opened/i.test(e?.message ?? '') ? 'Give your wallet a moment, then press again.' : 'That didn’t work from here. Use your wallet’s button in Chrome’s toolbar.'); } });
  look(); for (const ms of [300, 1500]) setTimeout(look, ms); addEventListener('focus', look);

  window.officeMenu?.($('top'), 'bMoneyX');
})();
