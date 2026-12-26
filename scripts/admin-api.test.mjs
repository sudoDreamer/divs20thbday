import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { createServer, request as httpRequest } from 'node:http';
import { once } from 'node:events';
import { createAdminApi } from './admin-api.mjs';

async function fixture(preparationRunner) {
  const projectRoot = await fs.mkdtemp(path.join(tmpdir(), 'birthday-admin-'));
  const people = Array.from({ length: 20 }, (_, index) => ({
    id: `person-${String(index + 1).padStart(2, '0')}`,
    contributorName: `Person ${index + 1}`,
    movieTitle: `Original ${index + 1}`,
    relationship: '',
    synopsis: '',
    aliases: [],
    tags: [],
    displayOrder: index + 1,
    photoDurationSeconds: 5,
  }));
  const movies = people.map((person) => ({
    ...person,
    status: 'pending',
    revision: 'placeholder',
    sources: {},
    poster: '/artwork/placeholder.svg',
    backdrop: '/artwork/placeholder.svg',
    tallPoster: '/artwork/placeholder.svg',
    duration: 0,
    photos: [],
    chapters: [],
  }));
  for (const directory of ['content', 'public', 'src/generated'])
    await fs.mkdir(path.join(projectRoot, directory), { recursive: true });
  await fs.writeFile(path.join(projectRoot, 'content/people.json'), JSON.stringify(people));
  await fs.writeFile(
    path.join(projectRoot, 'src/generated/catalog.json'),
    JSON.stringify({ movies }),
  );
  const api = createAdminApi({ projectRoot, preparationRunner });
  const server = createServer((request, response) => {
    api
      .handle(request, response)
      .then((handled) => {
        if (!handled) response.writeHead(404).end();
      })
      .catch((error) => {
        response.writeHead(500).end(error.message);
      });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const bootstrapResponse = await fetch(`${base}/api/admin`);
  assert.equal(bootstrapResponse.status, 200);
  const bootstrap = await bootstrapResponse.json();
  const mutate = (route, options = {}) =>
    fetch(`${base}/api/admin${route}`, {
      method: 'POST',
      ...options,
      headers: { Origin: base, 'X-Admin-Token': bootstrap.token, ...options.headers },
    });
  const cleanup = async () => {
    await api.close();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    assert.equal(path.dirname(path.resolve(projectRoot)), path.resolve(tmpdir()));
    assert.ok(path.basename(projectRoot).startsWith('birthday-admin-'));
    await fs.rm(projectRoot, { recursive: true, force: true });
  };
  return { projectRoot, server, api, base, bootstrap, mutate, cleanup };
}

test('developer bootstrap lists twenty contributors and rejects foreign origins, hosts, and missing tokens', async () => {
  const f = await fixture();
  try {
    assert.equal(f.bootstrap.enabled, true);
    assert.equal(f.bootstrap.people.length, 20);
    assert.match(f.bootstrap.token, /^[a-f0-9]{64}$/);
    assert.deepEqual(f.bootstrap.people[0].files, { videos: [], photos: [], artwork: [] });
    assert.equal(
      (await fetch(`${f.base}/api/admin`, { headers: { Origin: 'https://elsewhere.example' } }))
        .status,
      403,
    );
    const foreignHostStatus = await new Promise((resolve, reject) => {
      const request = httpRequest(
        `${f.base}/api/admin`,
        { headers: { Host: 'attacker.example' } },
        (response) => {
          response.resume();
          resolve(response.statusCode);
        },
      );
      request.on('error', reject);
      request.end();
    });
    assert.equal(foreignHostStatus, 403);
    assert.equal(
      (await fetch(`${f.base}/api/admin`, { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status,
      403,
    );
    assert.equal(
      (
        await fetch(`${f.base}/api/admin/people/person-01`, {
          method: 'PATCH',
          headers: { Origin: f.base, 'Content-Type': 'application/json' },
          body: JSON.stringify({ contributorName: 'Mum' }),
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await f.mutate('/people/person-01', {
          method: 'PATCH',
          headers: { Origin: 'https://elsewhere.example', 'Content-Type': 'application/json' },
          body: JSON.stringify({ contributorName: 'Mum' }),
        })
      ).status,
      403,
    );
  } finally {
    await f.cleanup();
  }
});

test('saving names and movie titles updates the live catalog even if the legacy path cannot be replaced', async () => {
  const f = await fixture();
  try {
    await fs.mkdir(path.join(f.projectRoot, 'public/catalog.json'));
    const response = await f.mutate('/people/person-01', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contributorName: 'Mum',
        movieTitle: 'From Mum',
        relationship: 'Mother',
        tags: ['family'],
        photoDurationSeconds: 7,
      }),
    });
    assert.equal(response.status, 200);
    const { person } = await response.json();
    assert.equal(person.movieTitle, 'From Mum');
    const people = JSON.parse(
      await fs.readFile(path.join(f.projectRoot, 'content/people.json'), 'utf8'),
    );
    assert.equal(people.length, 20);
    assert.equal(new Set(people.map((entry) => entry.id)).size, 20);
    assert.equal(people[0].contributorName, 'Mum');
    assert.equal(people[0].displayOrder, 1);
    const catalog = JSON.parse(
      await fs.readFile(path.join(f.projectRoot, 'src/generated/catalog.json'), 'utf8'),
    );
    assert.equal(catalog.movies[0].movieTitle, 'From Mum');
    assert.equal(catalog.movies[0].revision, 'placeholder');
    for (const invalid of [
      { id: 'person-20' },
      { contributorName: '' },
      { tags: ['strangers'] },
      { photoDurationSeconds: 0 },
      { aliases: [42] },
    ]) {
      assert.equal(
        (
          await f.mutate('/people/person-01', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(invalid),
          })
        ).status,
        400,
      );
    }
    await Promise.all([
      f.mutate('/people/person-02', {
        method: 'PATCH',
        body: JSON.stringify({ contributorName: 'Dad' }),
      }),
      f.mutate('/people/person-03', {
        method: 'PATCH',
        body: JSON.stringify({ contributorName: 'Friend' }),
      }),
    ]);
    const current = JSON.parse(
      await fs.readFile(path.join(f.projectRoot, 'content/people.json'), 'utf8'),
    );
    assert.equal(current[1].contributorName, 'Dad');
    assert.equal(current[2].contributorName, 'Friend');
  } finally {
    await f.cleanup();
  }
});

test('raw uploads receive safe numeric ordering and can be previewed with byte ranges', async () => {
  const f = await fixture();
  try {
    const first = await f.mutate('/people/person-01/files?kind=videos&name=hello.mov', {
      body: Buffer.from('0123456789'),
      headers: { 'Content-Type': 'application/octet-stream' },
    });
    assert.equal(first.status, 201);
    const firstFile = (await first.json()).file;
    assert.equal(firstFile.name, '01-hello.mov');
    assert.equal(firstFile.size, 10);
    const second = await f.mutate('/people/person-01/files?kind=videos&name=01-hello.mov', {
      body: Buffer.from('second'),
    });
    assert.equal((await second.json()).file.name, '02-hello.mov');
    const photo = await f.mutate('/people/person-01/files?kind=photos&name=photo.jpg', {
      body: Buffer.from('jpegfixture'),
    });
    assert.equal((await photo.json()).file.name, '01-photo.jpg');
    const ranged = await fetch(`${f.base}${firstFile.url}`, { headers: { Range: 'bytes=2-5' } });
    assert.equal(ranged.status, 206);
    assert.equal(await ranged.text(), '2345');
    assert.equal(ranged.headers.get('content-type'), 'video/quicktime');
    const state = await fetch(`${f.base}/api/admin`).then((response) => response.json());
    assert.equal(state.people[0].files.videos.length, 2);
    assert.equal(state.people[0].needsPreparation, true);
    for (const [name, kind, expected] of [
      ['../escape.mp4', 'videos', 400],
      ['bad.exe', 'videos', 415],
      ['photo.svg', 'photos', 415],
      ['fine.mp4', 'unknown', 400],
    ]) {
      const response = await f.mutate(
        `/people/person-01/files?kind=${kind}&name=${encodeURIComponent(name)}`,
        { body: 'notempty' },
      );
      assert.equal(response.status, expected);
    }
    assert.equal(
      (await f.mutate('/people/person-01/files?kind=videos&name=empty.mp4', { body: '' })).status,
      400,
    );
    assert.equal(
      (await fs.readdir(path.join(f.projectRoot, 'media-inbox/people/person-01/videos'))).some(
        (name) => name.startsWith('.upload'),
      ),
      false,
    );
  } finally {
    await f.cleanup();
  }
});

test('replacing cover artwork preserves the previous original and leaves one active cover', async () => {
  const f = await fixture();
  try {
    await f.mutate('/people/person-01/files?kind=artwork&name=first.jpg', { body: 'first-cover' });
    await f.mutate('/people/person-01/files?kind=artwork&name=second.png', {
      body: 'second-cover',
    });
    const active = await fs.readdir(
      path.join(f.projectRoot, 'media-inbox/people/person-01/artwork'),
    );
    assert.deepEqual(active, ['cover.png']);
    const archived = await fs.readdir(path.join(f.projectRoot, '.admin-trash'), {
      recursive: true,
    });
    const oldCover = archived.find((name) => name.endsWith('cover.jpg'));
    assert.ok(oldCover);
    assert.equal(
      await fs.readFile(path.join(f.projectRoot, '.admin-trash', oldCover), 'utf8'),
      'first-cover',
    );
  } finally {
    await f.cleanup();
  }
});

test('preparation runs in the background, exposes logs, and blocks conflicting edits until completion', async () => {
  let finish;
  const f = await fixture(({ personId, onLog }) => {
    assert.equal(personId, 'person-01');
    onLog('Encoding clips');
    return new Promise((resolve) => {
      finish = resolve;
    });
  });
  try {
    assert.equal((await f.mutate('/people/person-01/prepare')).status, 400);
    await f.mutate('/people/person-01/files?kind=videos&name=wish.mp4', { body: 'video-fixture' });
    const started = await f.mutate('/people/person-01/prepare');
    assert.equal(started.status, 202);
    const { job } = await started.json();
    assert.equal(job.status, 'running');
    assert.equal((await f.mutate('/people/person-02/prepare')).status, 409);
    assert.equal(
      (
        await f.mutate('/people/person-01', {
          method: 'PATCH',
          body: JSON.stringify({ contributorName: 'Changed during encode' }),
        })
      ).status,
      409,
    );
    assert.equal(
      (await f.mutate('/people/person-01/files?kind=photos&name=next.jpg', { body: 'later-photo' }))
        .status,
      409,
    );
    const running = await fetch(`${f.base}/api/admin/jobs/current`).then((response) =>
      response.json(),
    );
    assert.ok(running.job.log.includes('Encoding clips'));
    finish();
    await new Promise((resolve) => setTimeout(resolve, 5));
    const completed = await fetch(`${f.base}/api/admin/jobs/current`).then((response) =>
      response.json(),
    );
    assert.equal(completed.job.status, 'completed');
    assert.ok(completed.job.finishedAt >= completed.job.startedAt);
    assert.equal(
      (
        await f.mutate('/people/person-01', {
          method: 'PATCH',
          body: JSON.stringify({ movieTitle: 'After encoding' }),
        })
      ).status,
      200,
    );
  } finally {
    finish?.();
    await f.cleanup();
  }
});

test('failed processing exposes an actionable job error without deleting uploaded originals', async () => {
  const f = await fixture(async ({ onLog }) => {
    onLog('Decoder could not read the clip');
    throw new Error('Choose a readable MP4 and try again.');
  });
  try {
    const uploaded = await f
      .mutate('/people/person-01/files?kind=videos&name=wish.mp4', { body: 'original-fixture' })
      .then((response) => response.json());
    await f.mutate('/people/person-01/prepare');
    await new Promise((resolve) => setTimeout(resolve, 5));
    const { job } = await fetch(`${f.base}/api/admin/jobs/current`).then((response) =>
      response.json(),
    );
    assert.equal(job.status, 'failed');
    assert.equal(job.error, 'Choose a readable MP4 and try again.');
    assert.equal(
      await fs.readFile(
        path.join(f.projectRoot, 'media-inbox/people/person-01/videos', uploaded.file.name),
        'utf8',
      ),
      'original-fixture',
    );
  } finally {
    await f.cleanup();
  }
});

test('announced oversized uploads are rejected before any media file is created', async () => {
  const f = await fixture();
  try {
    const status = await new Promise((resolve, reject) => {
      const url = new URL(`${f.base}/api/admin/people/person-01/files?kind=videos&name=large.mp4`);
      const request = httpRequest(
        url,
        {
          method: 'POST',
          headers: {
            Origin: f.base,
            'X-Admin-Token': f.bootstrap.token,
            'Content-Length': String(2 * 1024 * 1024 * 1024 + 1),
            Connection: 'close',
          },
        },
        (response) => {
          response.resume();
          resolve(response.statusCode);
        },
      );
      request.on('error', reject);
      request.end();
    });
    assert.equal(status, 413);
  } finally {
    await f.cleanup();
  }
});

test('removing an uploaded file archives its original and marks the movie for preparation', async () => {
  const f = await fixture();
  try {
    const uploaded = await f
      .mutate('/people/person-01/files?kind=photos&name=memory.jpg', { body: 'keep-this-original' })
      .then((response) => response.json());
    const removed = await f.mutate(uploaded.file.url.replace('/api/admin', ''), {
      method: 'DELETE',
    });
    assert.equal(removed.status, 200);
    const { person } = await removed.json();
    assert.equal(person.files.photos.length, 0);
    assert.equal(person.needsPreparation, true);
    assert.equal((await fetch(`${f.base}${uploaded.file.url}`)).status, 404);
    const archived = await fs.readdir(path.join(f.projectRoot, '.admin-trash'), {
      recursive: true,
    });
    const original = archived.find((name) => name.endsWith(uploaded.file.name));
    assert.ok(original);
    assert.equal(
      await fs.readFile(path.join(f.projectRoot, '.admin-trash', original), 'utf8'),
      'keep-this-original',
    );
    assert.equal(
      (await f.mutate('/people/person-01/files/photos/ADD-PHOTOS-HERE.md', { method: 'DELETE' }))
        .status,
      400,
    );
  } finally {
    await f.cleanup();
  }
});

test('an interrupted upload cleans its partial file and releases the mutation lock for a retry', async () => {
  const f = await fixture();
  try {
    const request = httpRequest(
      `${f.base}/api/admin/people/person-01/files?kind=videos&name=interrupted.mp4`,
      {
        method: 'POST',
        headers: { Origin: f.base, 'X-Admin-Token': f.bootstrap.token, 'Content-Length': 100000 },
      },
    );
    request.on('error', () => {});
    request.write(Buffer.alloc(1000, 1));
    const directory = path.join(f.projectRoot, 'media-inbox/people/person-01/videos');
    for (let attempt = 0; attempt < 100; attempt++) {
      if ((await fs.readdir(directory).catch(() => [])).some((name) => name.startsWith('.upload-')))
        break;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    request.destroy();
    for (let attempt = 0; attempt < 100; attempt++) {
      if (
        !(await fs.readdir(directory).catch(() => [])).some((name) => name.startsWith('.upload-'))
      )
        break;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    assert.deepEqual(await fs.readdir(directory), []);
    const retry = await f.mutate('/people/person-01/files?kind=videos&name=retry.mp4', {
      body: 'complete-original',
    });
    assert.equal(retry.status, 201);
    assert.equal((await retry.json()).file.name, '01-retry.mp4');
  } finally {
    await f.cleanup();
  }
});
