import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.vtt': 'text/vtt; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

/** Single byte ranges, including open-ended and suffix forms. */
export function parseRange(header, size) {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (!match[1] && !match[2]) || size === 0) return false;
  let start;
  let end;
  if (!match[1]) {
    const suffix = Number(match[2]);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return false;
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Number(match[2]) : size - 1;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= size || start > end)
      return false;
    end = Math.min(end, size - 1);
  }
  return { start, end };
}

function within(root, target) {
  const relative = path.relative(root, target);
  return (
    relative === '' ||
    (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative))
  );
}

export function createLocalServer({
  root = fileURLToPath(new URL('../dist/', import.meta.url)),
} = {}) {
  const absoluteRoot = path.resolve(root);
  return createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Robots-Tag', 'noindex, nofollow');
    if (!['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end('Method not allowed');
      return;
    }
    let pathname;
    try {
      pathname = decodeURIComponent((request.url || '/').split('?')[0]);
    } catch {
      response.writeHead(400).end('Malformed path');
      return;
    }
    if (
      pathname.includes('\0') ||
      pathname.includes('\\') ||
      pathname.split('/').some((part) => part === '..' || part === '.')
    ) {
      response.writeHead(403).end('Forbidden');
      return;
    }
    let filename = path.resolve(absoluteRoot, `.${pathname === '/' ? '/index.html' : pathname}`);
    if (!within(absoluteRoot, filename)) {
      response.writeHead(403).end('Forbidden');
      return;
    }
    try {
      let info;
      try {
        info = await stat(filename);
        if (!info.isFile()) throw new Error('Not a file');
      } catch {
        // A missing asset is a real 404; only browser document routes receive the SPA.
        if (!path.extname(pathname) && request.headers.accept?.includes('text/html')) {
          filename = path.join(absoluteRoot, 'index.html');
          info = await stat(filename);
        } else {
          response.writeHead(404).end('File not found');
          return;
        }
      }
      const [realRoot, realFile] = await Promise.all([realpath(absoluteRoot), realpath(filename)]);
      if (!within(realRoot, realFile)) {
        response.writeHead(403).end('Forbidden');
        return;
      }
      const headers = {
        'Content-Type': MIME[path.extname(filename).toLowerCase()] || 'application/octet-stream',
        'Accept-Ranges': 'bytes',
        'Cache-Control': /(?:index\.html|catalog\.json)$/.test(filename)
          ? 'no-cache'
          : 'public, max-age=3600',
        'Content-Length': info.size,
        'Last-Modified': info.mtime.toUTCString(),
      };
      const range = request.method === 'GET' ? parseRange(request.headers.range, info.size) : null;
      if (range === false) {
        response
          .writeHead(416, {
            ...headers,
            'Content-Length': 0,
            'Content-Range': `bytes */${info.size}`,
          })
          .end();
        return;
      }
      if (range) {
        headers['Content-Range'] = `bytes ${range.start}-${range.end}/${info.size}`;
        headers['Content-Length'] = range.end - range.start + 1;
      }
      response.writeHead(range ? 206 : 200, headers);
      if (request.method === 'HEAD' || info.size === 0) {
        response.end();
        return;
      }
      const stream = createReadStream(realFile, range || undefined);
      stream.on('error', () => response.destroy());
      response.on('close', () => stream.destroy());
      stream.pipe(response);
    } catch (error) {
      if (!response.headersSent)
        response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end(
        error?.code === 'ENOENT'
          ? 'Build the website first with npm run build.'
          : 'Unable to serve this file.',
      );
    }
  });
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const port = Number(process.env.PORT || 4173);
  const host = process.env.HOST || '127.0.0.1';
  const server = createLocalServer();
  server.on('error', (error) => {
    console.error(`Local server: ${error.message}`);
    process.exitCode = 1;
  });
  server.listen(port, host, () =>
    console.log(
      `Birthday originals are ready at http://${host}:${port}\nKeep this terminal open. Press Ctrl+C to stop.`,
    ),
  );
}
