import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { parseEnv, stripVTControlCharacters } from 'node:util';
import { readJson, writeJson } from './media-lib.mjs';

const statusFile = '.cache/vercel-deployment.json';

async function configuration(root) {
  const readEnv = (name) =>
    fs.readFile(path.join(root, name), 'utf8').catch((error) => {
      if (error.code !== 'ENOENT') throw error;
      return '';
    });
  const [project, dotenv, localEnv, lastDeployment] = await Promise.all([
    readJson(path.join(root, '.vercel/project.json'), null),
    readEnv('.env'),
    readEnv('.env.local'),
    readJson(path.join(root, statusFile), null),
  ]);
  const env = { ...parseEnv(dotenv), ...parseEnv(localEnv), ...process.env };
  return { project, env, lastDeployment };
}

function missingSetup({ project, env }) {
  if (!project?.orgId || !project?.projectId)
    return 'Link this folder to your Vercel project first.';
  if (!env.BLOB_READ_WRITE_TOKEN)
    return 'Pull local environment variables from the linked Vercel Blob store.';
  return '';
}

export async function hostingStatus(root) {
  const settings = await configuration(root);
  const message = missingSetup(settings);
  return { configured: !message, message, lastDeployment: settings.lastDeployment };
}

function run(command, args, { cwd, env, signal, onLog, label, capture = false }) {
  return new Promise((resolve, reject) => {
    const npmOnWindows = process.platform === 'win32' && command === 'npm';
    // Windows needs a command interpreter to launch npm.cmd. npm arguments here are fixed.
    const child = spawn(
      npmOnWindows ? 'cmd.exe' : command,
      npmOnWindows ? ['/d', '/c', 'npm.cmd', ...args] : args,
      { cwd, env, signal, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    let stdout = '';
    const log = (chunk) => {
      let safe = stripVTControlCharacters(String(chunk));
      for (const secret of [env.BLOB_READ_WRITE_TOKEN, env.VERCEL_TOKEN].filter(Boolean))
        safe = safe.replaceAll(secret, '[credential]');
      safe.split(/\r?\n/).filter(Boolean).forEach(onLog);
    };
    child.stdout.on('data', (chunk) => {
      if (capture) stdout += chunk;
      else log(chunk);
    });
    child.stderr.on('data', log);
    child.once('error', reject);
    child.once('close', (code) => {
      if (code === 0) resolve(stdout);
      else {
        if (stdout) log(stdout);
        reject(new Error(label));
      }
    });
  });
}

export async function publishBirthday({ projectRoot, signal, onLog }) {
  const settings = await configuration(projectRoot);
  const missing = missingSetup(settings);
  if (missing) throw new Error(missing);
  const { env, project } = settings;
  const cli = ['exec', '--yes', '--package=vercel', '--', 'vercel'];
  const options = { cwd: projectRoot, env, signal, onLog };
  onLog('Checking the Vercel sign-in…');
  await run('npm', [...cli, 'whoami'], {
    ...options,
    label: 'Sign in to the Vercel CLI on this computer and try again.',
  });
  await run(process.execPath, ['scripts/media-publish.mjs', '--require-ready'], {
    ...options,
    label: 'Media publishing failed. Check the publishing details and retry.',
  });
  await run('npm', ['run', 'build:hosted'], {
    ...options,
    env: { ...env, NODE_ENV: 'production' },
    label: 'The hosted website build failed.',
  });

  const cache = path.join(projectRoot, '.cache');
  await fs.mkdir(cache, { recursive: true });
  const staging = await fs.mkdtemp(path.join(cache, 'vercel-build-'));
  try {
    const output = path.join(staging, '.vercel/output');
    const config = await readJson(path.join(projectRoot, 'vercel.json'));
    const headers = Object.fromEntries(
      config.headers[0].headers.map(({ key, value }) => [key, value]),
    );
    await fs.cp(path.join(projectRoot, 'dist-hosted'), path.join(output, 'static'), {
      recursive: true,
    });
    await writeJson(path.join(output, 'config.json'), {
      version: 3,
      routes: [
        { src: '/.*', headers, continue: true },
        { src: '/api/admin(?:/.*)?', status: 404 },
        { handle: 'filesystem' },
        { src: '/[^.]*', dest: '/index.html' },
      ],
    });
    await writeJson(path.join(staging, '.vercel/project.json'), project);
    const { BLOB_READ_WRITE_TOKEN: _blob, ...deploymentEnv } = env;
    onLog('Deploying the hosted site to Vercel…');
    await run('npm', [...cli, 'deploy', '--prebuilt', '--prod', '--yes', '--json'], {
      ...options,
      cwd: staging,
      env: { ...deploymentEnv, VERCEL_ORG_ID: project.orgId, VERCEL_PROJECT_ID: project.projectId },
      label: 'Vercel could not publish the website. Check the publishing details and retry.',
      capture: true,
    });
    const projects = await run('npm', [...cli, 'project', 'list', '--json'], {
      ...options,
      capture: true,
      label: 'The deployment finished, but Vercel could not look up the production link.',
    });
    const url = JSON.parse(projects).projects.find(({ id }) => id === project.projectId)?.latestProductionUrl;
    if (!url?.startsWith('https://'))
      throw new Error('Vercel did not return a production domain for the linked project.');
    const deployed = await fetch(`${url}/catalog-hosted.json`, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
      cache: 'no-store',
    });
    const expected = await readJson(path.join(output, 'static/catalog-hosted.json'));
    if (!deployed.ok || JSON.stringify(await deployed.json()) !== JSON.stringify(expected))
      throw new Error(
        `The production link did not serve the new collection. Check ${url} and its Vercel protection settings.`,
      );
    const deployment = { url, at: new Date().toISOString() };
    await writeJson(path.join(projectRoot, statusFile), deployment);
    onLog('The live site serves the new collection.');
    return deployment;
  } finally {
    const resolvedStaging = await fs.realpath(staging).catch(() => '');
    if (resolvedStaging && path.dirname(resolvedStaging) === path.resolve(cache))
      await fs.rm(resolvedStaging, { recursive: true, force: true }).catch(() => {});
  }
}
