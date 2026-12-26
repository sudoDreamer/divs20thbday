import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { cp, mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAdminApi } from './scripts/admin-api.mjs';

const projectRoot = fileURLToPath(new URL('./', import.meta.url));
const catalogFile = join(projectRoot, 'src/generated/catalog.json');
const hostedPublicAssets = [
  'artwork',
  'audio',
  'favicon.svg',
  'share-card.svg',
  'catalog-hosted.json',
  'profiles-hosted.json',
  'site-hosted.json',
];

export default defineConfig(({ mode }) => {
  const hosted = mode === 'hosted';
  return {
    publicDir: hosted ? false : 'public',
    plugins: [
      react(),
      hosted
        ? {
            name: 'birthday-hosted-assets',
            async writeBundle({ dir }) {
              if (!dir) throw new Error('The hosted build requires an output directory.');
              await mkdir(dir, { recursive: true });
              await Promise.all(
                hostedPublicAssets.map((asset) =>
                  cp(join(projectRoot, 'public', asset), join(dir, asset), { recursive: true }),
                ),
              );
            },
          }
        : {
            name: 'birthday-local-studio',
            async writeBundle({ dir }) {
              if (dir) await cp(catalogFile, join(dir, 'catalog.json'));
            },
            configureServer(server) {
              const api = createAdminApi({ projectRoot });
              server.middlewares.use((request, response, next) => {
                if (
                  request.url?.split('?')[0] === '/catalog.json' &&
                  ['GET', 'HEAD'].includes(request.method || '')
                ) {
                  void readFile(catalogFile)
                    .then((catalog) => {
                      response.writeHead(200, {
                        'Content-Type': 'application/json; charset=utf-8',
                        'Cache-Control': 'no-store',
                      });
                      response.end(request.method === 'HEAD' ? undefined : catalog);
                    })
                    .catch(next);
                  return;
                }
                if (!request.url?.startsWith('/api/admin')) return next();
                void api
                  .handle(request, response)
                  .then((handled) => {
                    if (!handled) next();
                  })
                  .catch(next);
              });
              server.httpServer?.once('close', () => {
                void api.close();
              });
            },
          },
    ],
    test: {
      environment: 'jsdom',
      include: ['src/**/*.test.{ts,tsx}'],
      setupFiles: ['./src/test-setup.ts'],
    },
    build: { outDir: hosted ? 'dist-hosted' : 'dist', chunkSizeWarningLimit: 500 },
  };
});
