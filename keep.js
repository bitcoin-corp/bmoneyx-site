/*
 * Keeps statements on this device, locked. A fresh AES key encrypts them, and only the person's bWalletX can open that key (BRC-100 encrypt, to
 * themselves). The copy lives in this browser's own storage: nothing is sent anywhere, and without the wallet it can't be read.
 */
(function (root) {
  'use strict';
  const PROTOCOL = { protocolID: [2, 'bmoneyx statements'], keyID: '1', counterparty: 'self' }, V = 1;
  const db = () => new Promise((ok, no) => { const r = indexedDB.open('bmoneyx', 1); r.onupgradeneeded = () => r.result.createObjectStore('kept', { keyPath: 'who' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  /** One transaction. `fn(store, set)` calls set() with the answer; it resolves only once the browser says it is written. */
  const tx = async (mode, fn) => { const d = await db(); try { return await new Promise((ok, no) => { const t = d.transaction('kept', mode); let out; fn(t.objectStore('kept'), (v) => { out = v; }, t); t.oncomplete = () => ok(out); t.onabort = t.onerror = () => no(t.error || new Error('CHANGED')); }); } finally { d.close(); } };
  const row = (who) => tx('readonly', (s, set) => { const r = s.get(who); r.onsuccess = () => set(r.result || null); });
  const aad = (who) => new TextEncoder().encode(`bmoneyx|${V}|${who}`);
  const aes = (raw) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);

  /** The lock for one wallet: `who` is its public ID. */
  function lock(wallet, who) {
    let key = null, wrapped = null, rev = 0, line = Promise.resolve();
    async function open() {
      const r = await row(who); if (!r) return null;
      const { plaintext } = await wallet.decrypt({ ...PROTOCOL, ciphertext: r.wrapped }), k = await aes(new Uint8Array(plaintext));
      const text = new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: r.iv, additionalData: aad(who) }, k, r.data));
      key = k; wrapped = r.wrapped; rev = r.rev; return JSON.parse(text);
    }
    async function start() {
      const raw = crypto.getRandomValues(new Uint8Array(32)), { ciphertext } = await wallet.encrypt({ ...PROTOCOL, plaintext: [...raw] });
      // Before anything is trusted to it: does the wallet really give the key back?
      const back = await wallet.decrypt({ ...PROTOCOL, ciphertext }); if (back.plaintext.length !== 32 || back.plaintext.some((b, i) => b !== raw[i])) throw new Error('The wallet didn’t give the key back.');
      key = await aes(raw); wrapped = ciphertext; rev = 0; raw.fill(0);
      try { await navigator.storage?.persist?.(); } catch {}
    }
    /** Saves in turn. Another tab that saved since is never written over: that throws CHANGED. */
    const save = (value) => { const text = JSON.stringify(value); return (line = line.catch(() => {}).then(async () => {
      const iv = crypto.getRandomValues(new Uint8Array(12)), data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(who) }, key, new TextEncoder().encode(text));
      await tx('readwrite', (s, set, t) => { const g = s.get(who); g.onsuccess = () => { if ((g.result ? g.result.rev : 0) !== rev) return t.abort(); s.put({ who, wrapped, iv, data, rev: rev + 1 }); }; });
      rev++;
    })); };
    const drop = () => (line = line.catch(() => {}).then(() => tx('readwrite', (s) => { s.delete(who); })).then(() => { key = null; rev = 0; }));
    return { who, open, start, save, drop, on: () => !!key };
  }
  root.Keep = { lock, has: async (who) => !!(await row(who)) };
})(typeof globalThis !== 'undefined' ? globalThis : this);
