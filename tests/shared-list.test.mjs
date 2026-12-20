import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

test('shared bookings: permissions, conflicts, edits, persistence and validation', async () => {
  const testRoot = path.resolve(fileURLToPath(new URL('../test-results/', import.meta.url)));
  await mkdir(testRoot, { recursive: true });
  const data = await mkdtemp(path.join(testRoot, 'party-test-'));
  let proc, base;
  async function start() {
    proc = spawn(process.execPath, ['server.mjs'], { cwd: new URL('../', import.meta.url), env: { ...process.env, HOST: '127.0.0.1', PORT: '0', DATA_DIR: data }, stdio: ['ignore', 'pipe', 'pipe'] });
    base = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Server did not start')), 10000);
      proc.stdout.on('data', chunk => { const match = chunk.toString().match(/http:\/\/[^\s]+/); if (match) { clearTimeout(timeout); resolve(match[0]); } });
      proc.once('error', reject); proc.stderr.on('data', data => process.stderr.write(data));
    });
  }
  async function stop() { if (proc && proc.exitCode === null) await new Promise(resolve => { proc.once('exit', resolve); proc.kill(); }); }
  function guest() {
    let cookie;
    return async (method = 'GET', payload, origin) => {
      const response = await fetch(base + '/api/entries', { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(payload ? { 'Content-Type': 'application/json' } : {}), ...(origin ? { Origin: origin } : {}) }, body: payload ? JSON.stringify(payload) : undefined });
      const set = response.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
      return { status: response.status, data: await response.json() };
    };
  }
  try {
    await start();
    assert.equal((await fetch(base)).status, 200);
    for (const asset of ['/app.js', '/style.css', '/assets/tree.svg', '/assets/salad-1.svg', '/assets/photo-8.png']) assert.equal((await fetch(base + asset)).status, 200, asset);
    const anna = guest(), boris = guest();
    await anna(); await boris();
    const reservation = { kind: 'salad', title: 'Оливье', name: 'Анна' };
    const race = await Promise.all([anna('POST', reservation), boris('POST', { ...reservation, name: 'Борис' })]);
    assert.deepEqual(race.map(r => r.status).sort(), [200, 409]);
    const owner = race[0].status === 200 ? anna : boris;
    const other = race[0].status === 200 ? boris : anna;
    const records = (await owner()).data;
    assert.equal(records.length, 1); assert.equal(records[0].mine, true); assert.equal('owner' in records[0], false);
    const id = records[0].id;
    assert.equal((await other()).data[0].mine, false);
    assert.equal((await other('POST', { ...reservation, id, name: 'Чужой' })).status, 403);
    assert.equal((await other('DELETE', { id })).status, 403);
    assert.equal((await other('POST', { ...reservation, title: ' оЛИВЬЕ ' })).status, 409);
    assert.equal((await owner('POST', { ...reservation, id, title: 'Крабовый' })).status, 200);
    assert.equal((await other('POST', reservation)).status, 200);
    assert.equal((await owner('POST', { ...reservation, title: 'Фирменный' })).status, 200);
    assert.equal((await owner()).data.filter(e => e.mine && e.kind === 'salad').length, 1);
    const drink = { kind: 'drink', title: 'Сок', name: 'Анна', note: '2 литра' };
    assert.equal((await owner('POST', drink)).status, 200);
    assert.equal((await other('POST', drink)).status, 409);
    assert.equal((await other('POST', { ...drink, title: 'Водка' })).status, 409);
    assert.equal((await other('POST', { ...drink, title: 'Бехеровка' })).status, 409);
    assert.equal((await other('POST', { ...drink, title: 'Вино' })).status, 200);
    const activity = { kind: 'activity', title: 'Лото', name: 'Анна' };
    assert.equal((await owner('POST', activity)).status, 200);
    assert.equal((await other('POST', { ...activity, title: 'ЛОТО' })).status, 409);
    assert.equal((await owner('POST', { ...activity, name: '  ' })).status, 400);
    assert.equal((await owner('POST', drink, 'https://other.example')).status, 403);
    const toDelete = (await owner()).data.find(e => e.mine && e.kind === 'activity');
    assert.equal((await owner('DELETE', { id: toDelete.id })).status, 200);
    const before = (await owner()).data;
    await stop(); await start();
    assert.deepEqual((await owner()).data, before);
  } finally { await stop(); if (!path.resolve(data).startsWith(testRoot + path.sep)) throw new Error('Unsafe test cleanup'); await rm(data, { recursive: true, force: true }); }
});
