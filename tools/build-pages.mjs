import { cp, mkdir, readdir, readFile, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(fileURLToPath(new URL('../', import.meta.url)));
const source = path.join(root, 'public');
const destination = path.join(root, '_site');
const rawBase = process.env.PAGES_BASE_PATH || '/pati-na-hate';
const base = rawBase === '/' ? '' : '/' + rawBase.replace(/^\/+|\/+$/g, '');
if (!/^\/[a-zA-Z0-9/_-]*$/.test(base || '/')) throw new Error('Invalid Pages base path');
if (path.dirname(destination) !== root || path.basename(destination) !== '_site') throw new Error('Unsafe build output path');
await rm(destination, { recursive: true, force: true });
await mkdir(destination, { recursive: true });
await cp(source, destination, { recursive: true });
async function rewrite(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) await rewrite(file);
    else if (/\.(html|css|js)$/.test(entry.name)) {
      const original = await readFile(file, 'utf8');
      const result = original.replace(/(["'(`])\/(?=assets\/|(?:style|hero-v2|typography)\.css|(?:app|site-config)\.js)/g, `$1${base}/`);
      await writeFile(file, result);
    }
  }
}
await rewrite(destination);
const production = JSON.parse(await readFile(path.join(source, 'production-config.json'), 'utf8'));
const apiBase = process.env.PARTY_API_URL || production.apiBase || '';
const apiKey = process.env.PARTY_API_KEY || production.apiKey || '';
if (apiBase && !apiBase.startsWith('https://')) throw new Error('Published API must use HTTPS');
await writeFile(path.join(destination, 'site-config.js'), `window.PARTY_CONFIG = ${JSON.stringify({ apiBase: apiBase.replace(/\/$/, ''), apiKey, bookingsEnabled: !!apiBase }, null, 2)};\n`);
await writeFile(path.join(destination, '.nojekyll'), '');
console.log(`Built Pages site at ${base || '/'}; shared bookings ${apiBase ? 'enabled' : 'await backend connection'}`);
