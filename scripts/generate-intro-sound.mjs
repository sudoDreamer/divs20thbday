import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';

// Original, procedurally composed two-hit brand cue. No Netflix recording,
// samples, commercial music, or third-party audio is included in this asset.
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sampleRate = 44100;
const seconds = 2.08;
const count = Math.round(sampleRate * seconds);
const left = new Float64Array(count);
const right = new Float64Array(count);
let randomState = 0x20d1b17;
const random = () => {
  randomState ^= randomState << 13;
  randomState ^= randomState >>> 17;
  randomState ^= randomState << 5;
  return (randomState >>> 0) / 0x100000000 * 2 - 1;
};
const attack = (time, length) => Math.min(1, Math.max(0, time / length));

for (let sample = 0; sample < count; sample++) {
  const time = sample / sampleRate;
  let mono = 0;
  for (const [start, strength, base] of [[0.035, 0.8, 56], [0.385, 1, 45]]) {
    const local = time - start;
    if (local < 0) continue;
    const envelope = attack(local, 0.003) * Math.exp(-local * 7.2);
    // A falling resonant body and short, filtered strike rather than a sample.
    const phase = 2 * Math.PI * (base * local + 3.8 * (1 - Math.exp(-local * 16)));
    mono += strength * envelope * (
      0.76 * Math.sin(phase) +
      0.19 * Math.sin(phase * 1.97 + 0.15) * Math.exp(-local * 4) +
      0.08 * Math.sin(phase * 3.11) * Math.exp(-local * 12)
    );
    mono += random() * strength * 0.085 * attack(local, 0.001) * Math.exp(-local * 63);
    mono += strength * 0.055 * Math.sin(2 * Math.PI * 812 * local) * Math.exp(-local * 41);
  }
  const tailTime = Math.max(0, time - 0.43);
  const tailEnvelope = attack(tailTime, 0.08) * Math.exp(-tailTime * 3.8);
  const tail = tailEnvelope * (
    Math.sin(2 * Math.PI * 196 * tailTime) * 0.045 +
    Math.sin(2 * Math.PI * 293.66 * tailTime + 0.6) * 0.026 +
    Math.sin(2 * Math.PI * 415.3 * tailTime + 1.2) * 0.014
  );
  const stereoAir = random() * 0.0025 * tailEnvelope;
  const fade = Math.min(1, (seconds - time) / 0.2);
  left[sample] = (mono + tail + stereoAir) * fade;
  right[sample] = (mono + tail * 0.94 - stereoAir) * fade;
}

let peak = 0;
for (let index = 0; index < count; index++) {
  peak = Math.max(peak, Math.abs(left[index]), Math.abs(right[index]));
}
const gain = 0.78 / peak; // Headroom also prevents MP3 reconstruction overshoots.
const wav = Buffer.alloc(44 + count * 4);
wav.write('RIFF', 0);
wav.writeUInt32LE(wav.length - 8, 4);
wav.write('WAVEfmt ', 8);
wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(2, 22);
wav.writeUInt32LE(sampleRate, 24);
wav.writeUInt32LE(sampleRate * 4, 28);
wav.writeUInt16LE(4, 32);
wav.writeUInt16LE(16, 34);
wav.write('data', 36);
wav.writeUInt32LE(count * 4, 40);
for (let index = 0; index < count; index++) {
  wav.writeInt16LE(Math.round(left[index] * gain * 32767), 44 + index * 4);
  wav.writeInt16LE(Math.round(right[index] * gain * 32767), 46 + index * 4);
}

const output = path.join(root, 'public/audio/intro.mp3');
const temporary = path.join(root, '.cache/original-intro-source.wav');
await fs.mkdir(path.dirname(output), { recursive: true });
await fs.mkdir(path.dirname(temporary), { recursive: true });
await fs.writeFile(temporary, wav);
try {
  execFileSync(require('ffmpeg-static'), [
    '-y', '-v', 'error', '-i', temporary,
    '-c:a', 'libmp3lame', '-b:a', '128k', '-ar', String(sampleRate),
    '-metadata', 'title=Birthday Original — two-hit opening cue',
    '-metadata', 'comment=Original procedural audio; not a Netflix recording.',
    output,
  ], { windowsHide: true });
} finally {
  await fs.rm(temporary, { force: true });
}
const decoded = execFileSync(require('ffmpeg-static'), [
  '-v', 'error', '-i', output, '-f', 'f32le', '-acodec', 'pcm_f32le', '-ac', '2', '-ar', String(sampleRate), 'pipe:1',
], { windowsHide: true, maxBuffer: 4 * 1024 * 1024 });
let decodedPeak = 0;
for (let index = 0; index < decoded.length; index += 4) decodedPeak = Math.max(decodedPeak, Math.abs(decoded.readFloatLE(index)));
const metadata = JSON.parse(execFileSync(require('ffprobe-static').path, [
  '-v', 'error', '-show_format', '-show_streams', '-of', 'json', output,
], { windowsHide: true, encoding: 'utf8' }));
console.log(JSON.stringify({
  output: '/audio/intro.mp3',
  duration: Number(metadata.format.duration),
  audibleDuration: seconds,
  peakDb: Number((20 * Math.log10(decodedPeak)).toFixed(2)),
  bytes: (await fs.stat(output)).size,
  provenance: 'Original procedural two-hit cinematic cue',
}, null, 2));
if (decodedPeak > 10 ** (-1 / 20)) throw new Error('Encoded cue exceeds the -1 dB peak ceiling.');
