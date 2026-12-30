// The app's frame: what the page may load, and what the offline copy may hold. Run: node --test test/
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { files, version, written } from './stamp.mjs';
const at = (f) => new URL('../' + f, import.meta.url), text = (f) => readFileSync(at(f), 'utf8'), page = text('app.html'), sw = text('app-sw.js');
const named = [...page.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]), rules = JSON.parse(text('vercel.json')).headers;
const policy = (h) => Object.fromEntries(h.headers.find((x) => x.key === 'Content-Security-Policy').value.split('; ').map((d) => [d.split(' ')[0], d.split(' ').slice(1).join(' ')]));

test('the offline copy is up to date: run node test/stamp.mjs', () => assert.equal(written, version()));
test('the offline copy has everything the page loads, and the page loads only from its own address', () => {
  const loads = [...page.matchAll(/<(?:script|link)[^>]+(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(loads.length > 12); for (const f of loads) { assert.match(f, /^\/[^/]/, f); assert.ok(files.includes(f), f); }
  for (const f of text('app.css').matchAll(/url\((\/[^)]+)\)/g)) assert.ok(files.includes(f[1]), f[1]);
  for (const i of JSON.parse(text('app.webmanifest')).icons) assert.ok(files.includes(i.src), i.src);
  for (const f of files) assert.ok(existsSync(at(f === '/app' ? 'app.html' : f.slice(1))), f);
});
test('the offline copy never holds what it is given: it writes its own list once, and nothing after', () => {
  assert.equal(sw.match(/\.addAll\(/g).length, 1); assert.doesNotMatch(sw, /\.put\(|\.add\(|indexedDB|\.formData|\.text\(|postMessage|addEventListener\('(message|push|sync)/);
  for (const f of ['app.js', 'keep.js', 'money.js', 'app-frame.js', 'to-sheets.js']) assert.doesNotMatch(text(f), /\bcaches\b|\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket/, f);
});
test('the page rules: its own scripts only, and nowhere to send anything but the wallet’s own two addresses', () => {
  const all = rules.find((h) => h.source === '/((?!app-sw\\.js).*)'), meta = policy({ headers: [{ key: 'Content-Security-Policy', value: page.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1] }] });
  for (const p of [policy(all), meta]) { assert.equal(p['default-src'], "'none'"); assert.equal(p['script-src'], "'self'"); assert.equal(p['connect-src'], 'https://pay.bwallet.space wss://relay.bwallet.space'); assert.equal(p['form-action'], "'none'"); assert.equal(p['base-uri'], "'none'"); }
  assert.equal(meta['style-src'], "'self' 'unsafe-inline'"); assert.equal(meta['font-src'], "'self'");
  assert.deepEqual(policy(rules.find((h) => h.source === '/app-sw.js')), { 'default-src': "'none'", 'connect-src': "'self'" });
  assert.doesNotMatch(page, /<script(?![^>]*src=)|\son\w+=/);
});
test('an app of its own, and only at /app', () => { const m = JSON.parse(text('app.webmanifest')); assert.deepEqual([m.id, m.start_url, m.scope, m.display], ['/app', '/app', '/app', 'standalone']); assert.ok(named.includes('/app.webmanifest')); });
test('the wallet button opens and closes the wallet, and says neither', () => {
  const f = text('app-frame.js'), line = f.split('\n').find((l) => l.includes("opener.addEventListener('click'")); assert.match(line, /openWallet\(\{ toggle: true \}\)/); assert.equal(f.match(/\.openWallet\(/g).length, 1);
  assert.match(line, /Give your wallet a moment, then press again\./); assert.doesNotMatch(line, /is opening|couldn.t open|is closed/i);
});
