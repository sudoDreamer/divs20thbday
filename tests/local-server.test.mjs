import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { once } from 'node:events';
import { createLocalServer, parseRange } from '../scripts/serve-local.mjs';

test('range parser handles seek, tail, open-ended, and invalid ranges', () => {
  assert.deepEqual(parseRange('bytes=2-5', 10), { start: 2, end: 5 });
  assert.deepEqual(parseRange('bytes=7-', 10), { start: 7, end: 9 });
  assert.deepEqual(parseRange('bytes=-3', 10), { start: 7, end: 9 });
  assert.deepEqual(parseRange('bytes=0-999', 10), { start: 0, end: 9 });
  assert.deepEqual(parseRange('bytes=-99', 10), { start: 0, end: 9 });
  for (const bad of [
    'bytes=10-',
    'bytes=5-2',
    'bytes=-0',
    'bytes=-',
    'bytes=0-1,4-5',
    'bytes=0-9007199254740992',
  ])
    assert.equal(parseRange(bad, 10), false);
  assert.equal(parseRange('bytes=0-', 0), false);
  assert.equal(parseRange(undefined, 10), null);
});

test('local HTTP server provides correct media seeking and route fallback', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'birthday-server-'));
  const server = createLocalServer({ root, projectRoot: root });
  try {
    await writeFile(path.join(root, 'index.html'), '<html>birthday</html>');
    await writeFile(path.join(root, 'sample.mp4'), '0123456789');
    await mkdir(path.join(root, 'public'));
    await mkdir(path.join(root, 'src/generated'), { recursive: true });
    await writeFile(path.join(root, 'public/catalog.json'), '{"source":"old"}');
    await writeFile(path.join(root, 'src/generated/catalog.json'), '{"source":"live"}');
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}`;
    const catalog = await fetch(`${base}/catalog.json`);
    assert.equal(catalog.status, 200);
    assert.deepEqual(await catalog.json(), { source: 'live' });
    const range = await fetch(`${base}/sample.mp4`, { headers: { Range: 'bytes=3-6' } });
    assert.equal(range.status, 206);
    assert.equal(range.headers.get('content-range'), 'bytes 3-6/10');
    assert.equal(range.headers.get('content-type'), 'video/mp4');
    assert.equal(await range.text(), '3456');
    const tail = await fetch(`${base}/sample.mp4`, { headers: { Range: 'bytes=-2' } });
    assert.equal(await tail.text(), '89');
    const head = await fetch(`${base}/sample.mp4`, { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(head.headers.get('content-length'), '10');
    assert.equal(await head.text(), '');
    const invalid = await fetch(`${base}/sample.mp4`, { headers: { Range: 'bytes=99-' } });
    assert.equal(invalid.status, 416);
    assert.equal(invalid.headers.get('content-range'), 'bytes */10');
    const route = await fetch(`${base}/title/person-01`, { headers: { Accept: 'text/html' } });
    assert.match(await route.text(), /birthday/);
    assert.equal(
      (await fetch(`${base}/missing.mp4`, { headers: { Accept: 'text/html' } })).status,
      404,
    );
    assert.equal((await fetch(`${base}/sample.mp4`, { method: 'POST' })).status, 405);
    const traversal = await new Promise((resolve) => {
      http.get(`${base}/%2e%2e%2fsecret`, (response) => {
        response.resume();
        resolve(response.statusCode);
      });
    });
    assert.equal(traversal, 403);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    const resolvedTemp = path.resolve(root);
    assert.equal(path.dirname(resolvedTemp), path.resolve(tmpdir()));
    assert.ok(path.basename(resolvedTemp).startsWith('birthday-server-'));
    await rm(resolvedTemp, { recursive: true, force: true });
  }
});
