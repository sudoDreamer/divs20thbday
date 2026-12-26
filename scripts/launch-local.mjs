import { spawn } from 'node:child_process';
import { createLocalServer } from './serve-local.mjs';

const port = Number(process.env.PORT || 5173);
const url = `http://127.0.0.1:${port}/`;
const openBrowser = () => {
  if (process.platform === 'win32') {
    const child = spawn('cmd.exe', ['/d', '/c', 'start', '', url], {
      windowsHide: true,
      stdio: 'ignore',
    });
    child.on('error', () => console.log(`Open ${url} in your browser.`));
  } else console.log(`Open ${url} in your browser.`);
};
const server = createLocalServer();
server.once('error', async (error) => {
  if (error.code === 'EADDRINUSE') {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/admin`, {
        signal: AbortSignal.timeout(2000),
      });
      if (response.ok && (await response.json()).enabled) {
        openBrowser();
        return;
      }
    } catch {
      /* Another service is using this port. */
    }
    console.error(
      `Port ${port} is in use. Close the old birthday server and open StartBirthday.bat again.`,
    );
  } else console.error(error.message);
  process.exitCode = 1;
});
server.listen(port, '127.0.0.1', () => {
  console.log(
    `Birthday website: ${url}\nKeep this window open while using the website.\nSelect Developer to upload and edit your collection.`,
  );
  openBrowser();
});
const shutdown = () => {
  server.closeAllConnections();
  server.close();
};
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
