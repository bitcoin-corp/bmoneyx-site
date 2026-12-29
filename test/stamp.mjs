// Writes the version of the offline copy into app-sw.js. Run after changing any file the app uses: node test/stamp.mjs
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
const at = (f) => new URL('../' + f, import.meta.url), sw = readFileSync(at('app-sw.js'), 'utf8');
export const files = [...sw.match(/const FILES = \[(.*?)\];/s)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
export const written = sw.match(/const VERSION = '(.*?)';/)[1];
export function version() { const h = createHash('sha256').update(files.join('\n')); for (const f of files) h.update(readFileSync(at(f === '/app' ? 'app.html' : f.slice(1)))); return h.digest('hex').slice(0, 12); }
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) { writeFileSync(at('app-sw.js'), sw.replace(/const VERSION = '.*?';/, `const VERSION = '${version()}';`)); console.log(version()); }
