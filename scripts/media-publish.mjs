import fs from 'node:fs/promises';
import path from 'node:path';
import { createReadStream } from 'node:fs';
import { ROOT, readJson, writeJson, collectMediaPaths, mapHostedContent } from './media-lib.mjs';

const dryRun = process.argv.includes('--dry-run');
const catalog = await readJson(path.join(ROOT, 'src/generated/catalog.json'));
const site = await readJson(path.join(ROOT, 'content/site.json'));
const profiles = await readJson(path.join(ROOT, 'content/profiles.json'));
const paths = collectMediaPaths(catalog, site, profiles);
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
const { put } = paths.size ? await import('@vercel/blob') : {};
const mappingsFile = path.join(ROOT, '.cache/blob-map.json');
const mappings = await readJson(mappingsFile, {});
for (const source of paths) {
  if (!source.startsWith('/media/')) continue;
  if (mappings[source]) {
    console.log(`Already published: ${source}`);
    continue;
  }
  const file = path.resolve(ROOT, 'public', `.${source}`);
  const publicRoot = path.resolve(ROOT, 'public') + path.sep;
  if (!file.startsWith(publicRoot)) throw new Error(`Unsafe media path: ${source}`);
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
    allowOverwrite: false,
    multipart: true,
  });
  mappings[source] = blob.url;
  await writeJson(mappingsFile, mappings);
  console.log(`Published: ${source}`);
}
const hosted = mapHostedContent(catalog, site, profiles, mappings);
for (const [kind, value] of Object.entries(hosted)) {
  await writeJson(path.join(ROOT, `src/generated/hosted-${kind}.json`), value);
  await writeJson(path.join(ROOT, `public/${kind}-hosted.json`), value);
}
console.log(
  `Hosted catalog, site, and profiles written (${paths.size} media paths). Set VITE_MEDIA_MODE=hosted for the Vercel frontend build. Local configuration and movies are unchanged.`,
);
