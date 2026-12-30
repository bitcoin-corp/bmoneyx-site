# bMoneyX.com

**Licence: [Open BSV License version 4](LICENSE)**, © The Bitcoin Corporation Ltd. (GitHub labels it "Other" because it is not on GitHub's standard licence list.)

The website for **bMoneyX**, bmoneyx.com: all your money, one place. Part of the bWalletX family, by The Bitcoin Corporation Ltd (company no. 16735102).

Live at https://bmoneyx.com. Deploys from `main` on Vercel.

## The app, at /app

`app.html`, in the bOfficeX suite's frame (`bofficex-menu/STANDARD.md`). It stays at this address: the statements people keep live in the browser under bmoneyx.com.

- `money.js` reads statements, `keep.js` locks the ones people keep, `to-sheets.js` hands a list to bSheetsX in another tab, `app.js` draws the screens, `app-frame.js` is the frame round them.
- `app-sw.js` opens it with no internet. It holds the app's own files and never a statement. **After changing any of those files run `node test/stamp.mjs`.**
- `node --test test/` runs every test. No build step and no packages.
- The colour is the three lines at the top of `app.css`, the bMoneyX line in `office-menu.js`, and the tile in `media-src/app-tile`.
- A new section is one button in `#places` (`app.html`) and one function in `SCREENS` (`app.js`).
