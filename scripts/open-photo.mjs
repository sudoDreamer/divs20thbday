import { readFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

export async function openPhoto(file) {
  if (!/\.hei[cf]$/i.test(file)) return sharp(file);

  try {
    const { default: decode } = await import('heic-decode');
    const { data, width, height } = await decode({ buffer: await readFile(file) });
    return sharp(data, { raw: { width, height, channels: 4 } });
  } catch (cause) {
    throw new Error(`Could not decode ${path.basename(file)}. Try a fresh copy or a JPEG export.`, {
      cause,
    });
  }
}
