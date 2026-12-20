import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile, mkdir, writeFile, rename } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(fileURLToPath(new URL('./public/', import.meta.url)));
const dataDir = process.env.DATA_DIR || fileURLToPath(new URL('./data/', import.meta.url));
await mkdir(dataDir, { recursive: true });
const dbPath = path.join(dataDir, 'party.json');
let entries;
try { entries = JSON.parse(await readFile(dbPath, 'utf8')); }
catch (error) { if (error.code !== 'ENOENT') throw error; entries = []; }
let queue = Promise.resolve();
const mimes = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };

function send(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}
function clean(value, max) { return typeof value === 'string' ? value.trim().slice(0, max) : ''; }
async function body(req) {
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (Buffer.byteLength(text) > 8192) throw Object.assign(new Error('Слишком длинная запись'), { status: 413 });
  }
  try { return JSON.parse(text); } catch { throw Object.assign(new Error('Не удалось прочитать запись'), { status: 400 }); }
}
async function persist(next) {
  await writeFile(dbPath + '.tmp', JSON.stringify(next, null, 2));
  await rename(dbPath + '.tmp', dbPath);
  entries = next;
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    if (url.pathname.startsWith('/api/')) {
      const cookie = (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith('party_guest='))?.slice(12);
      const owner = /^[a-f0-9-]{36}$/.test(cookie || '') ? cookie : randomUUID();
      if (owner !== cookie) res.setHeader('Set-Cookie', `party_guest=${owner}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000${process.env.COOKIE_SECURE === '1' ? '; Secure' : ''}`);
      if (req.method === 'GET' && url.pathname === '/api/entries') {
        return send(res, 200, entries.map(({ owner: recordOwner, ...entry }) => ({ ...entry, mine: recordOwner === owner })));
      }
      if (!['POST', 'DELETE'].includes(req.method) || url.pathname !== '/api/entries') return send(res, 404, { error: 'Не найдено' });
      if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) return send(res, 403, { error: 'Недопустимый источник запроса' });
      if (!(req.headers['content-type'] || '').startsWith('application/json')) return send(res, 415, { error: 'Нужен JSON' });
      const payload = await body(req);
      const operation = async () => {
        const existing = payload.id ? entries.find(e => e.id === payload.id) : null;
        if (payload.id && !existing) return send(res, 404, { error: 'Запись уже удалена' });
        if (existing && existing.owner !== owner) return send(res, 403, { error: 'Изменять можно только свои записи' });
        if (req.method === 'DELETE') {
          if (!existing) return send(res, 400, { error: 'Выбери запись' });
          await persist(entries.filter(e => e.id !== existing.id));
          return send(res, 200, { ok: true });
        }
        const name = clean(payload.name, 50), title = clean(payload.title, 100), kind = payload.kind;
        if (!name || !title || !['salad', 'drink', 'activity'].includes(kind)) return send(res, 400, { error: 'Заполни имя и название' });
        if (existing && existing.kind !== kind) return send(res, 400, { error: 'Нельзя менять раздел записи' });
        const canonical = value => value.toLocaleLowerCase('ru').replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
        if (kind === 'drink' && ['водка', 'бехеровка', 'becherovka'].includes(canonical(title))) return send(res, 409, { error: 'Это уже принесут Настя и Катя. Выбери другой напиток!' });
        if (entries.some(e => e.kind === kind && canonical(e.title) === canonical(title) && e.id !== existing?.id && !(kind === 'salad' && e.owner === owner))) return send(res, 409, { error: { salad: 'Этот салат уже забили. Выбери другой!', drink: 'Этот напиток уже забили. Выбери другой!', activity: 'Такой движ уже есть. Придумай ещё один!' }[kind] });
        if (entries.length >= 100 && !existing) return send(res, 409, { error: 'Стол уже полон! Удали лишнюю запись.' });
        let next = entries.filter(e => e.id !== existing?.id && !(kind === 'salad' && e.kind === kind && e.owner === owner));
        next.push({ id: existing?.id || randomUUID(), owner, kind, name, title, note: clean(payload.note, 300) });
        await persist(next);
        return send(res, 200, { ok: true });
      };
      const pending = queue.then(operation);
      queue = pending.catch(() => {});
      return await pending;
    }
    if (!['GET', 'HEAD'].includes(req.method)) return send(res, 405, { error: 'Метод не поддерживается' });
    const target = path.resolve(root, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    if (!target.startsWith(root + path.sep) && target !== root) return send(res, 403, { error: 'Нет доступа' });
    try {
      const file = await readFile(target);
      res.writeHead(200, { 'Content-Type': mimes[path.extname(target)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(req.method === 'HEAD' ? undefined : file);
    } catch (error) { if (['ENOENT', 'EISDIR'].includes(error.code)) return send(res, 404, { error: 'Не найдено' }); throw error; }
  } catch (error) { console.error(error.message); if (!res.headersSent) send(res, error.status || 500, { error: error.status ? error.message : 'Не получилось сохранить. Попробуй ещё раз.' }); else res.end(); }
});
server.listen(Number(process.env.PORT || 3010), process.env.HOST || '127.0.0.1', () => console.log(`Приглашение: http://${process.env.HOST || '127.0.0.1'}:${server.address().port}`));
