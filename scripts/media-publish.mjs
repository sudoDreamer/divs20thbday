import fs from 'node:fs/promises';
import path from 'node:path';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { ROOT, readJson, writeJson, collectMediaPaths, mapHostedContent } from './media-lib.mjs';

const dryRun = process.argv.includes('--dry-run');
const catalog = await readJson(path.join(ROOT, 'src/generated/catalog.json'));
const ready = catalog.movies.filter((movie) => movie.status === 'ready');
if (process.argv.includes('--require-ready') && !ready.length)
  throw new Error('Prepare at least one movie before publishing.');
const site = await readJson(path.join(ROOT, 'content/site.json'));
const profiles = await readJson(path.join(ROOT, 'content/profiles.json'));
const paths = collectMediaPaths(catalog, site, profiles);
const multipartThreshold = 100 * 1024 * 1024;
if (dryRun) {
  let total = 0;
  for (const source of paths)
    if (source.startsWith('/media/'))
      total += (await fs.stat(path.join(ROOT, 'public', source))).size;
  console.log(
    `Would publish ${paths.size} media objects (${(total / 1024 / 1024).toFixed(1)} MiB). Local files and catalog remain unchanged.`,
  );
  process.exit(0);
}
const hasWriteToken = Boolean(process.env.BLOB_READ_WRITE_TOKEN);
const hasOidcCredentials = Boolean(process.env.VERCEL_OIDC_TOKEN && process.env.BLOB_STORE_ID);
if (paths.size && !hasWriteToken && !hasOidcCredentials)
  throw new Error(
    'Set BLOB_READ_WRITE_TOKEN in the terminal environment, or provide VERCEL_OIDC_TOKEN together with BLOB_STORE_ID. Never put storage credentials in VITE_ variables. Use --dry-run to inspect first.',
  );
const { head, put } = paths.size ? await import('@vercel/blob') : {};
const mappingsFile = path.join(ROOT, '.cache/blob-map.json');
const storeKey =
  process.env.BLOB_STORE_ID ||
  createHash('sha256')
    .update(process.env.BLOB_READ_WRITE_TOKEN || '')
    .digest('hex');
const saved = await readJson(mappingsFile, {});
const mappings = saved.storeKey === storeKey ? saved.mappings : {};
for (const source of paths) {
  if (!source.startsWith('/media/')) continue;
  const file = path.resolve(ROOT, 'public', `.${source}`);
  const publicRoot = path.resolve(ROOT, 'public') + path.sep;
  if (!file.startsWith(publicRoot)) throw new Error(`Unsafe media path: ${source}`);
  const { size } = await fs.stat(file);
  if (mappings[source]) {
    try {
      if ((await head(mappings[source])).size === size) continue;
    } catch (error) {
      if (error.name !== 'BlobNotFoundError') throw error;
    }
  }
  const mime = {
    '.mp4': 'video/mp4',
    '.webp': 'image/webp',
    '.vtt': 'text/vtt',
    '.mp3': 'audio/mpeg',
    '.m4a': 'audio/mp4',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.jpg': 'image/jpeg',
    '.png': 'image/png',
  }[path.extname(file).toLowerCase()];
  const blob = await put(`birthday${source}`, createReadStream(file), {
    access: 'public',
    addRandomSuffix: false,
    contentType: mime,
    // A revision path identifies immutable bytes. Replaying a completed upload is safe.
    allowOverwrite: true,
    // Multipart adds a start and completion request to every upload, including tiny images.
    multipart: size > multipartThreshold,
  });
  mappings[source] = blob.url;
  await writeJson(mappingsFile, { storeKey, mappings });
  console.log(`Published: ${source}`);
}
const hosted = mapHostedContent(catalog, site, profiles, mappings);
const testOrigin = 'https://divs20thbday.vercel.app';
for (const movie of hosted.catalog.movies.filter((movie) => movie.status === 'ready')) {
  for (const url of Object.values(movie.sources)) {
    const response = await fetch(url, {
      headers: { Range: 'bytes=0-1', Origin: testOrigin },
      signal: AbortSignal.timeout(20_000),
    });
    await response.body?.cancel();
    if (response.status !== 206 || !response.headers.get('content-range')?.startsWith('bytes 0-1/'))
      throw new Error(`${movie.id}: Blob did not return seekable video bytes.`);
    if (!['*', testOrigin].includes(response.headers.get('access-control-allow-origin')))
      throw new Error(`${movie.id}: Blob did not allow cross-origin playback.`);
  }
}
for (const [kind, value] of Object.entries(hosted)) {
  await writeJson(path.join(ROOT, `src/generated/hosted-${kind}.json`), value);
  await writeJson(path.join(ROOT, `public/${kind}-hosted.json`), value);
}
console.log(`Hosted catalog, site, and profiles written (${paths.size} media paths).`);
