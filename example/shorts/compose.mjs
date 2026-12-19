// Local prototype. Feed timed RGBA frames and a sound plan to the film engine.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { hitsFilter } from '../../dist/effects.js';
import { mixFilm } from '../../dist/mix.js';
import { ensureEncodedPeak } from '../../dist/encoded-audio.js';

export async function compose({ frames, width, height, fps, total, hits, sound, scratch, output }) {
  const audio = join(scratch, 'soundtrack.wav');
  // The existing two-pass loudness meter uses shell interpolation for this path.
  if (/["`$\\\n\r]/.test(audio)) throw new Error('Use a plain local scratch path');
  const mix = mixFilm({ ...sound, out: audio, total, musicDir: scratch, loudness: -15 });
  const graph = hitsFilter({ flashes: [], shakes: hits, width, height, fps });
  const proc = spawn('ffmpeg', [
    '-nostdin', '-hide_banner', '-v', 'error', '-n', '-f', 'rawvideo',
    '-pixel_format', 'rgba', '-video_size', width + 'x' + height, '-framerate', String(fps), '-i', 'pipe:0',
    '-i', audio, ...(graph ? ['-filter_complex', graph, '-map', '[v]'] : ['-map', '0:v']),
    '-map', '1:a',
    '-c:v', 'libx264', '-crf', '16', '-preset', 'fast', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', output,
  ], { stdio: ['pipe', 'ignore', 'pipe'] });
  let message = '';
  proc.stderr.on('data', chunk => { message = (message + chunk).slice(-1200); });
  let count = 0;
  async function* checked() {
    for await (const pixels of frames) {
      if (pixels.length !== width * height * 4) throw new Error('Invalid frame shape');
      count++;
      yield pixels;
    }
  }
  const [exit, feed] = await Promise.allSettled([
    once(proc, 'close'), pipeline(Readable.from(checked(), { highWaterMark: 1 }), proc.stdin),
  ]);
  if (exit.status === 'rejected') throw exit.reason;
  if (feed.status === 'rejected' && feed.reason.code !== 'EPIPE') throw feed.reason;
  if (exit.value[0] !== 0) throw new Error('Encoder failed: ' + message);
  if (feed.status === 'rejected') throw feed.reason;
  if (count !== Math.round(total * fps)) throw new Error('Unexpected number of submitted frames');
  const finish = ensureEncodedPeak(output, '192k');
  return { count, mix: mix.loudness, finish, accents: mix.sfx.map(s => s.at) };
}
