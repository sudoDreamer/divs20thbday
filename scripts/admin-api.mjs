import fs from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { VIDEO_EXTENSIONS, PHOTO_EXTENSIONS, validatePeople } from './media-lib.mjs';
import { hostingStatus, publishBirthday } from './hosting.mjs';

const ID = /^person-(0[1-9]|1\d|20)$/;
const KINDS = new Set(['videos', 'photos', 'artwork']);
const LIMIT = 2 * 1024 * 1024 * 1024;
const MIME = {
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
};
const EDITABLE = new Set([
  'contributorName',
  'movieTitle',
  'relationship',
  'synopsis',
  'tags',
  'aliases',
  'photoDurationSeconds',
]);

function problem(status, message) {
  return Object.assign(new Error(message), { status });
}
function json(response, status, value) {
  if (response.destroyed || response.headersSent) return;
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(JSON.stringify(value));
}
function localRequest(request) {
  const address = request.socket.remoteAddress || '';
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address)) return false;
  const host = request.headers.host || '';
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i.test(host)) return false;
  if (request.headers['sec-fetch-site'] === 'cross-site') return false;
  if (request.headers.origin) {
    try {
      const origin = new URL(request.headers.origin);
      if (
        !['http:', 'https:'].includes(origin.protocol) ||
        origin.host.toLowerCase() !== host.toLowerCase()
      )
        return false;
    } catch {
      return false;
    }
  }
  return true;
}
async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT' && fallback !== undefined) return fallback;
    throw error;
  }
}
async function atomicJson(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.admin-${crypto.randomUUID()}.tmp`;
  try {
    await fs.writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx' });
    await fs.rename(temporary, file);
  } finally {
    await fs.rm(temporary, { force: true }).catch(() => {});
  }
}
async function readBody(request) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > 1024 * 1024) throw problem(413, 'The form is too large.');
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error();
    return value;
  } catch {
    throw problem(400, 'Send a valid JSON form.');
  }
}
function metadataPatch(input) {
  for (const key of Object.keys(input))
    if (!EDITABLE.has(key)) throw problem(400, `The ${key} field cannot be changed here.`);
  const result = {};
  for (const [key, maximum] of [
    ['contributorName', 140],
    ['movieTitle', 200],
    ['relationship', 140],
    ['synopsis', 3000],
  ]) {
    if (!(key in input)) continue;
    if (typeof input[key] !== 'string' || input[key].length > maximum)
      throw problem(400, `${key} must be text up to ${maximum} characters.`);
    result[key] = input[key].trim();
    if (['contributorName', 'movieTitle'].includes(key) && !result[key])
      throw problem(400, 'A name and movie title are required.');
  }
  if ('tags' in input) {
    if (
      !Array.isArray(input.tags) ||
      input.tags.length > 2 ||
      input.tags.some((tag) => !['family', 'friends'].includes(tag))
    )
      throw problem(400, 'Choose Family, Friends, or both.');
    result.tags = [...new Set(input.tags)];
  }
  if ('aliases' in input) {
    if (
      !Array.isArray(input.aliases) ||
      input.aliases.length > 20 ||
      input.aliases.some((alias) => typeof alias !== 'string' || alias.length > 100)
    )
      throw problem(400, 'Nicknames must be a list of short names.');
    result.aliases = [...new Set(input.aliases.map((alias) => alias.trim()).filter(Boolean))];
  }
  if ('photoDurationSeconds' in input) {
    if (
      !Number.isFinite(input.photoDurationSeconds) ||
      input.photoDurationSeconds < 1 ||
      input.photoDurationSeconds > 60
    )
      throw problem(400, 'Photo duration must be between 1 and 60 seconds.');
    result.photoDurationSeconds = input.photoDurationSeconds;
  }
  return result;
}
function safeFilename(name, kind) {
  if (!name || name.length > 240 || /[\\/\x00-\x1f]/.test(name) || name === '.' || name === '..')
    throw problem(400, 'Choose a file with a normal filename.');
  const extension = path.extname(name).toLowerCase();
  const allowed = kind === 'videos' ? VIDEO_EXTENSIONS : PHOTO_EXTENSIONS;
  if (!allowed.has(extension))
    throw problem(
      415,
      kind === 'videos'
        ? 'Use a supported video file such as MP4 or MOV.'
        : 'Use a supported photo such as JPEG, PNG, or WebP.',
    );
  let stem = path
    .basename(name, path.extname(name))
    .replace(/^\d{2,}[-_ ]/, '')
    .replace(/[^a-zA-Z0-9 _-]/g, '-')
    .replace(/[ _-]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 100);
  if (!stem || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(stem)) stem = 'media';
  return { extension, stem };
}
function defaultPreparation({ projectRoot, personId, onLog, signal }) {
  return new Promise((resolve, reject) => {
    const script = fileURLToPath(new URL('./media-prepare.mjs', import.meta.url));
    const child = spawn(
      process.execPath,
      ['--env-file-if-exists=.env', script, '--person', personId],
      {
        cwd: projectRoot,
        env: { ...process.env, MEDIA_PROJECT_ROOT: projectRoot },
        windowsHide: true,
        shell: false,
        signal,
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    const log = (chunk) => String(chunk).split(/\r?\n/).filter(Boolean).forEach(onLog);
    child.stdout.on('data', log);
    child.stderr.on('data', log);
    child.once('error', reject);
    child.once('close', (code) =>
      code === 0
        ? resolve()
        : reject(
            new Error('Media preparation failed. Review the processing details and try again.'),
          ),
    );
  });
}

export function createAdminApi({ projectRoot, preparationRunner = defaultPreparation } = {}) {
  if (!projectRoot) throw new Error('Admin API needs the project root.');
  const root = path.resolve(projectRoot);
  const peopleFile = path.join(root, 'content/people.json');
  const catalogFile = path.join(root, 'src/generated/catalog.json');
  const token = crypto.randomBytes(32).toString('hex');
  const dirty = new Set();
  let job = null,
    closing = false,
    queue = Promise.resolve(),
    running = null;
  const abort = new AbortController();
  const serialize = (work) => {
    const result = queue.then(work, work);
    queue = result.catch(() => {});
    return result;
  };
  const assertIdle = () => {
    if (closing) throw problem(503, 'The local server is shutting down.');
    if (job?.status === 'running')
      throw problem(409, 'Wait for the current Studio job to finish before making changes.');
  };
  function startJob(personId, message, work) {
    const current = (job = {
      id: crypto.randomUUID(),
      personId,
      status: 'running',
      startedAt: Date.now(),
      log: [message],
    });
    const onLog = (line) => {
      current.log.push(String(line).slice(0, 2000));
      current.log = current.log.slice(-120);
    };
    running = Promise.resolve()
      .then(() => work(onLog))
      .then(() => {
        current.status = 'completed';
      })
      .catch((error) => {
        current.status = 'failed';
        current.error = error.message || 'The Studio job failed.';
        onLog(current.error);
      })
      .finally(() => {
        current.finishedAt = Date.now();
      });
    return current;
  }
  const loadPeople = async () => {
    const people = await readJson(peopleFile);
    if (validatePeople(people).length)
      throw problem(500, 'The contributor collection could not be loaded.');
    return people;
  };
  const getPerson = async (id) => {
    const people = await loadPeople();
    const person = people.find((entry) => entry.id === id);
    if (!person) throw problem(404, 'Contributor not found.');
    return { people, person };
  };
  const folder = (id, kind) => path.join(root, 'media-inbox/people', id, kind);
  const fileInfo = (id, kind, name, size) => ({
    name,
    size,
    url: `/api/admin/people/${id}/files/${kind}/${encodeURIComponent(name)}`,
  });

  async function personInfo(person, catalog) {
    const movie = catalog.movies?.find((entry) => entry.id === person.id);
    const files = { videos: [], photos: [], artwork: [] };
    let latestSource = 0;
    for (const kind of KINDS) {
      const extensions = kind === 'videos' ? VIDEO_EXTENSIONS : PHOTO_EXTENSIONS;
      const entries = await fs
        .readdir(folder(person.id, kind), { withFileTypes: true })
        .catch(() => []);
      for (const entry of entries
        .filter((entry) => entry.isFile() && extensions.has(path.extname(entry.name).toLowerCase()))
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) {
        const info = await fs.stat(path.join(folder(person.id, kind), entry.name));
        latestSource = Math.max(latestSource, info.mtimeMs);
        files[kind].push(fileInfo(person.id, kind, entry.name, info.size));
      }
    }
    const primary = movie?.sources?.['1080'] || movie?.sources?.['720'];
    let preparedTime = 0;
    if (primary?.startsWith('/media/'))
      preparedTime =
        (await fs.stat(path.join(root, 'public', primary)).catch(() => null))?.mtimeMs || 0;
    return {
      ...person,
      status: movie?.status || 'pending',
      files,
      needsPreparation:
        dirty.has(person.id) ||
        (latestSource > 0 && (!preparedTime || latestSource > preparedTime + 1000)),
    };
  }
  async function infoFor(id) {
    const { person } = await getPerson(id);
    return personInfo(person, await readJson(catalogFile, { movies: [] }));
  }
  async function syncMetadata(people) {
    const authored = new Map(people.map((person) => [person.id, person]));
    const catalog = await readJson(catalogFile, { movies: [] });
    const movies = catalog.movies.map((movie) => {
      const person = authored.get(movie.id);
      if (!person) return movie;
      return {
        ...movie,
        contributorName: person.contributorName,
        relationship: person.relationship || '',
        aliases: person.aliases || [],
        movieTitle: person.movieTitle,
        synopsis: person.synopsis || '',
        tags: person.tags || [],
        displayOrder: person.displayOrder,
      };
    });
    await atomicJson(peopleFile, people);
    await atomicJson(catalogFile, { ...catalog, movies });
  }

  async function upload(request, id, url) {
    const kind = url.searchParams.get('kind');
    if (!KINDS.has(kind)) throw problem(400, 'Choose videos, photos, or artwork.');
    const { extension, stem } = safeFilename(url.searchParams.get('name'), kind);
    const length = Number(request.headers['content-length']);
    if (Number.isFinite(length) && length > LIMIT)
      throw problem(413, 'Each file must be smaller than 2 GB.');
    if (request.headers['content-length'] === '0')
      throw problem(400, 'The selected file is empty.');
    await getPerson(id);
    const directory = folder(id, kind);
    await fs.mkdir(directory, { recursive: true });
    const realDirectory = await fs.realpath(directory);
    const realRoot = await fs.realpath(root);
    if (!realDirectory.startsWith(realRoot + path.sep))
      throw problem(403, 'This media folder is outside the project.');
    const temporary = path.join(directory, `.upload-${crypto.randomUUID()}.tmp`);
    let bytes = 0;
    try {
      await pipeline(
        request,
        new Transform({
          transform(chunk, encoding, callback) {
            bytes += chunk.length;
            callback(
              bytes > LIMIT ? problem(413, 'Each file must be smaller than 2 GB.') : null,
              chunk,
            );
          },
        }),
        createWriteStream(temporary, { flags: 'wx' }),
      );
      if (!bytes) throw problem(400, 'The selected file is empty.');
      let name;
      if (kind === 'artwork') {
        const originals = (await fs.readdir(directory)).filter((file) =>
          PHOTO_EXTENSIONS.has(path.extname(file).toLowerCase()),
        );
        if (originals.length) {
          const archive = path.join(root, '.admin-trash', crypto.randomUUID(), id, kind);
          await fs.mkdir(archive, { recursive: true });
          for (const original of originals)
            await fs.copyFile(path.join(directory, original), path.join(archive, original));
          for (const original of originals) await fs.unlink(path.join(directory, original));
        }
        name = `cover${extension}`;
      } else {
        const entries = await fs.readdir(directory);
        const maximum = entries.reduce(
          (value, file) => Math.max(value, Number(file.match(/^(\d+)[-_ ]/)?.[1]) || 0),
          0,
        );
        name = `${String(maximum + 1).padStart(2, '0')}-${stem}${extension}`;
      }
      await fs.rename(temporary, path.join(directory, name));
      dirty.add(id);
      return { file: fileInfo(id, kind, name, bytes), person: await infoFor(id) };
    } finally {
      await fs.rm(temporary, { force: true }).catch(() => {});
    }
  }

  async function preview(request, response, id, kind, name) {
    if (!KINDS.has(kind) || !name || /[\\/\x00-\x1f]/.test(name) || name.startsWith('.'))
      throw problem(400, 'Invalid media path.');
    const allowed = kind === 'videos' ? VIDEO_EXTENSIONS : PHOTO_EXTENSIONS;
    if (!allowed.has(path.extname(name).toLowerCase()))
      throw problem(415, 'Unsupported media type.');
    const filename = path.join(folder(id, kind), name);
    const info = await fs.stat(filename).catch(() => null);
    if (!info?.isFile()) throw problem(404, 'This file is no longer available.');
    if (!info.size) throw problem(422, 'This file is empty. Upload a replacement.');
    const [resolved, realRoot] = await Promise.all([fs.realpath(filename), fs.realpath(root)]);
    if (!resolved.startsWith(realRoot + path.sep))
      throw problem(403, 'This media file is outside the project.');
    let start = 0,
      end = info.size - 1,
      partial = false;
    if (request.headers.range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range);
      if (!match || (!match[1] && !match[2])) {
        response.writeHead(416, { 'Content-Range': `bytes */${info.size}` }).end();
        return;
      }
      start = match[1] ? Number(match[1]) : Math.max(0, info.size - Number(match[2]));
      end = match[1] && match[2] ? Math.min(Number(match[2]), end) : end;
      if (
        !Number.isSafeInteger(start) ||
        !Number.isSafeInteger(end) ||
        start < 0 ||
        start > end ||
        start >= info.size
      ) {
        response.writeHead(416, { 'Content-Range': `bytes */${info.size}` }).end();
        return;
      }
      partial = true;
    }
    const headers = {
      'Content-Type': MIME[path.extname(name).toLowerCase()] || 'application/octet-stream',
      'Content-Length': end - start + 1,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    };
    if (partial) headers['Content-Range'] = `bytes ${start}-${end}/${info.size}`;
    response.writeHead(partial ? 206 : 200, headers);
    if (request.method === 'HEAD') {
      response.end();
      return;
    }
    const stream = createReadStream(resolved, { start, end });
    stream.on('error', () => response.destroy());
    response.on('close', () => stream.destroy());
    stream.pipe(response);
  }

  async function handle(request, response) {
    const rawPath = (request.url || '/').split('?')[0];
    if (!rawPath.startsWith('/api/admin')) return false;
    try {
      if (!localRequest(request))
        throw problem(
          403,
          'Developer access is available only from this computer and this local site.',
        );
      const url = new URL(request.url, 'http://localhost');
      const pathname = decodeURIComponent(url.pathname);
      if (
        pathname.split('/').some((part) => part === '..' || part === '.') ||
        pathname.includes('\\') ||
        pathname.includes('\0')
      )
        throw problem(400, 'Invalid request path.');
      if (!['GET', 'HEAD'].includes(request.method)) {
        if (request.headers['x-admin-token'] !== token)
          throw problem(403, 'Reload the Developer page before saving changes.');
        if (
          !request.headers.origin ||
          new URL(request.headers.origin).host.toLowerCase() !== request.headers.host?.toLowerCase()
        )
          throw problem(403, 'Save changes from this local site.');
      }
      if (request.method === 'GET' && pathname === '/api/admin') {
        const [people, catalog, hosting] = await Promise.all([
          loadPeople(),
          readJson(catalogFile, { movies: [] }),
          hostingStatus(root),
        ]);
        json(response, 200, {
          enabled: true,
          token,
          people: await Promise.all(people.map((person) => personInfo(person, catalog))),
          job,
          hosting,
        });
        return true;
      }
      if (request.method === 'GET' && pathname === '/api/admin/jobs/current') {
        json(response, 200, { job });
        return true;
      }
      if (request.method === 'POST' && pathname === '/api/admin/publish') {
        const { mode } = await readBody(request);
        if (mode !== 'production') throw problem(400, 'Choose Publish to Vercel to continue.');
        const current = await serialize(async () => {
          assertIdle();
          const hosting = await hostingStatus(root);
          if (!hosting.configured) throw problem(409, hosting.message);
          const catalog = await readJson(catalogFile, { movies: [] });
          if (!catalog.movies.some((movie) => movie.status === 'ready'))
            throw problem(409, 'Prepare at least one movie before publishing.');
          return startJob(null, 'Publishing to Vercel…', async (onLog) => {
            job.deployment = await publishBirthday({
              projectRoot: root,
              onLog,
              signal: abort.signal,
            });
          });
        });
        json(response, 202, { job: current });
        return true;
      }
      const file =
        /^\/api\/admin\/people\/(person-\d{2})\/files\/(videos|photos|artwork)\/([^/]+)$/.exec(
          pathname,
        );
      if (file && ['GET', 'HEAD'].includes(request.method)) {
        if (!ID.test(file[1])) throw problem(404, 'Contributor not found.');
        await preview(request, response, file[1], file[2], file[3]);
        return true;
      }
      if (file && request.method === 'DELETE') {
        const [, personId, kind, name] = file;
        if (
          !ID.test(personId) ||
          name.startsWith('.') ||
          /[\\/\x00-\x1f]/.test(name) ||
          !(kind === 'videos' ? VIDEO_EXTENSIONS : PHOTO_EXTENSIONS).has(
            path.extname(name).toLowerCase(),
          )
        )
          throw problem(400, 'Choose an uploaded media file.');
        const person = await serialize(async () => {
          assertIdle();
          await getPerson(personId);
          const filename = path.join(folder(personId, kind), name);
          const info = await fs.stat(filename).catch(() => null);
          if (!info?.isFile()) throw problem(404, 'This file is no longer available.');
          const [resolved, realRoot] = await Promise.all([
            fs.realpath(filename),
            fs.realpath(root),
          ]);
          if (!resolved.startsWith(realRoot + path.sep))
            throw problem(403, 'This file is outside the project.');
          const archive = path.join(root, '.admin-trash', crypto.randomUUID(), personId, kind);
          await fs.mkdir(archive, { recursive: true });
          const realArchive = await fs.realpath(archive);
          if (!realArchive.startsWith(realRoot + path.sep))
            throw problem(403, 'The media archive is outside the project.');
          await fs.rename(filename, path.join(archive, name));
          dirty.add(personId);
          return infoFor(personId);
        });
        json(response, 200, { person });
        return true;
      }
      const match = /^\/api\/admin\/people\/(person-\d{2})(?:\/(files|prepare))?$/.exec(pathname);
      if (!match || !ID.test(match[1])) throw problem(404, 'Developer endpoint not found.');
      const [, id, action] = match;
      if (request.method === 'PATCH' && !action) {
        const patch = metadataPatch(await readBody(request));
        const person = await serialize(async () => {
          assertIdle();
          const { people, person } = await getPerson(id);
          if (
            patch.photoDurationSeconds !== undefined &&
            patch.photoDurationSeconds !== person.photoDurationSeconds
          )
            dirty.add(id);
          Object.assign(person, patch);
          const errors = validatePeople(people);
          if (errors.length) throw problem(400, errors.join(' '));
          await syncMetadata(people);
          return infoFor(id);
        });
        json(response, 200, { person });
        return true;
      }
      if (request.method === 'POST' && action === 'files') {
        const result = await serialize(async () => {
          assertIdle();
          return upload(request, id, url);
        });
        json(response, 201, result);
        return true;
      }
      if (request.method === 'POST' && action === 'prepare') {
        await serialize(async () => {
          assertIdle();
          const person = await infoFor(id);
          if (!person.files.videos.length)
            throw problem(400, 'Upload at least one video before preparing this movie.');
          startJob(id, 'Preparing movie…', async (onLog) => {
            await preparationRunner({
              projectRoot: root,
              personId: id,
              onLog,
              signal: abort.signal,
            });
            dirty.delete(id);
            onLog('Movie prepared. It is ready in the birthday collection.');
          });
        });
        json(response, 202, { job });
        return true;
      }
      throw problem(405, 'This action is not supported.');
    } catch (error) {
      const blocked = ['EPERM', 'EACCES', 'EBUSY'].includes(error.code);
      json(response, error.status || 500, {
        error: error.status
          ? error.message
          : blocked
            ? 'Windows blocked access to a project file. Close any app using the file and try again.'
            : 'The local server could not complete this action. Please try again.',
      });
      if (!request.complete) request.resume();
      return true;
    }
  }
  return {
    handle,
    async close() {
      closing = true;
      abort.abort();
      await Promise.allSettled([queue, running]);
    },
  };
}
