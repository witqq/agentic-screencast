/** Offline video composition with a moving source and canvas overlays. */
import { spawn, type ChildProcess } from "node:child_process";
import { constants, existsSync } from "node:fs";
import { copyFile, mkdtemp, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { hitsFilter, type FilmHit } from "./effects.js";
import { ensureEncodedPeak } from "./encoded-audio.js";
import { mixFilm } from "./mix.js";
import type { poseAt } from "./subject-camera.js";
import { FFMPEG } from "./voice/audio.js";

export { followSubject, poseAt, type CameraKey, type SubjectPoint } from "./subject-camera.js";

interface VideoFormat {
  width: number;
  height: number;
  fps: number;
}

export interface FrameRange extends VideoFormat {
  /** Half-open source range, seconds relative to the first video picture. */
  from: number;
  to: number;
  /** Offset of the first video picture from the start of the container, in seconds. */
  videoOffset?: number;
  /** Output duration and corresponding nearest whole number of frames. */
  seconds: number;
  count: number;
  /** Trusted FFmpeg colour filters applied at the output frame rate. */
  filter?: string;
}

function frameSize({ width, height, fps }: VideoFormat): number {
  if (![width, height].every(n => Number.isSafeInteger(n) && n > 0) || !Number.isFinite(fps) || fps <= 0)
    throw new RangeError("Invalid frame dimensions or rate");
  return width * height * 4;
}

// Settle even on launch failure. A producer or consumer can still be working
// when FFmpeg exits, so defer throwing until its stream has closed too.
function completion(proc: ChildProcess): Promise<Error | undefined> {
  let message = "";
  proc.stderr!.on("data", chunk => { message = (message + chunk).slice(-1200); });
  return new Promise(done => {
    proc.once("error", done);
    proc.once("close", (code, signal) => done(code === 0 ? undefined :
      new Error(`FFmpeg exited with ${code ?? signal}: ${message.trim()}`)));
  });
}

/** Decode a local shot as independent, tightly packed RGBA buffers. */
export async function* readFrames(input: string, shot: FrameRange): AsyncGenerator<Buffer> {
  const bytes = frameSize(shot);
  const { width, height, fps, from, to, videoOffset = 0, seconds, count, filter } = shot;
  if (![from, to, videoOffset, seconds].every(Number.isFinite) || from < 0 || to <= from ||
      !Number.isSafeInteger(count) || count < 1 || count !== Math.round(seconds * fps))
    throw new RangeError("Invalid shot interval or frame count");

  const duration = to - from;
  // Keep pre-roll until fps can select the picture already on screen at
  // the cut. Rounding up prevents the next picture appearing too early.
  // Sample at the requested density on the source clock. This keeps variable
  // picture durations and EOF on the same clock, including the final picture.
  // The caller presents the resulting raw buffers at the output fps.
  const retime = Math.abs(seconds - duration) * fps > 0.5;
  const sampleRate = retime ? fps * seconds / duration : fps;
  const graph = [`trim=end=${duration.toFixed(6)}`,
    `fps=${sampleRate}:start_time=0:round=up`, filter, `scale=${width}:${height}`, "format=rgba"].filter(Boolean).join(",");
  const proc = spawn(FFMPEG, ["-nostdin", "-v", "error", "-xerror",
    "-noaccurate_seek", "-ss", (from + videoOffset).toFixed(6), "-protocol_whitelist", "file", "-i", resolve(input),
    "-map", "0:v:0", "-vf", graph, "-frames:v", String(count), "-f", "rawvideo", "pipe:1"],
    { stdio: ["ignore", "pipe", "pipe"] });
  const closed = completion(proc);
  let frame = Buffer.allocUnsafe(bytes);
  let cursor = 0, received = 0;
  try {
    for await (const chunk of proc.stdout) {
      for (let offset = 0; offset < chunk.length;) {
        const n = chunk.copy(frame, cursor, offset);
        cursor += n;
        offset += n;
        if (cursor === bytes) {
          received++;
          yield frame;
          frame = Buffer.allocUnsafe(bytes);
          cursor = 0;
        }
      }
    }
    const error = await closed;
    if (error) throw error;
    if (cursor || received !== count) throw new Error(`Incomplete shot at ${from}s: received ${received} of ${count} frames`);
  } finally {
    if (proc.exitCode === null) proc.kill();
    await closed;
  }
}

interface FrameCanvas<Image> {
  save(): void;
  restore(): void;
  beginPath(): void;
  fillStyle: unknown;
  fillRect(x: number, y: number, width: number, height: number): void;
  drawImage(image: Image, x: number, y: number, width: number, height: number): void;
}

/** Source rectangle and the projected focus point, in the caller's drawing units. */
export interface FrameGeometry {
  readonly x: number;
  readonly y: number;
  readonly left: number;
  readonly top: number;
  readonly w: number;
  readonly h: number;
}

// Keep a shorter axis inside the view and a longer axis covering it.
function offset(view: number, size: number, centre: number): number {
  const desired = view / 2 - size * centre;
  return size < view ? Math.min(view - size, Math.max(0, desired)) : Math.max(view - size, Math.min(0, desired));
}

/**
 * Draw a fitted source at the camera pose. Paint synchronous overlays in order
 * in the original coordinate system, so only the video moves with the camera.
 */
export function paintFrame<Image extends { width: number; height: number }, Context extends FrameCanvas<Image>>(
  ctx: Context, image: Image, pose: ReturnType<typeof poseAt>,
  view: { width: number; height: number; background: string },
  layers: readonly ((ctx: Context, geometry: FrameGeometry) => void)[],
): void {
  const { width, height, background } = view;
  if (![width, height, image.width, image.height, pose.zoom].every(n => Number.isFinite(n) && n > 0) ||
      ![pose.x, pose.y].every(n => Number.isFinite(n) && n >= 0 && n <= 1))
    throw new RangeError("Invalid frame geometry or camera pose");
  const w = Math.min(width, height * image.width / image.height) * pose.zoom;
  const h = w * image.height / image.width;
  const left = offset(width, w, pose.x), top = offset(height, h, pose.y);
  const geometry = Object.freeze({ x: left + pose.x * w, y: top + pose.y * h, left, top, w, h });

  ctx.save();
  try {
    if (w < width || h < height) {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.drawImage(image, left, top, w, h);
  } finally {
    ctx.restore();
  }
  for (const paint of layers) {
    ctx.save();
    try {
      // Canvas save/restore excludes the current path.
      ctx.beginPath();
      paint(ctx, geometry);
    } finally {
      ctx.restore();
    }
  }
}

export interface Composition extends VideoFormat {
  frames: AsyncIterable<Uint8Array> | Iterable<Uint8Array>;
  total: number;
  hits?: FilmHit[];
  sound: Omit<Parameters<typeof mixFilm>[0], "out" | "total" | "musicDir" | "loudness">;
  /** Existing private working directory. */
  scratch: string;
  /** New MP4 file. An existing file is never replaced. */
  output: string;
}

/** Mix and encode a single constant-rate stream, then measure the finished AAC. */
export async function compose(options: Composition) {
  const bytes = frameSize(options);
  const { frames, width, height, fps, total, hits = [], sound, scratch, output } = options;
  const expected = Math.round(total * fps);
  if (width % 2 || height % 2 || !Number.isSafeInteger(expected) || expected < 1)
    throw new RangeError("Expected even MP4 dimensions and a positive duration");
  if (existsSync(output)) throw new Error(`Output already exists: ${output}`);

  let count = 0;
  async function* checked() {
    for await (const pixels of frames) {
      if (!(pixels instanceof Uint8Array) || pixels.byteLength !== bytes) throw new Error("Invalid frame shape");
      if (++count > expected) throw new Error("Unexpected number of submitted frames");
      yield pixels;
    }
    if (count !== expected) throw new Error("Unexpected number of submitted frames");
  }

  const graph = hitsFilter({ flashes: [], shakes: hits, width, height, fps });
  const dir = await mkdtemp(resolve(scratch, "composition-"));
  try {
    const audio = join(dir, "soundtrack.wav"), movie = join(dir, "movie.mp4");
    const mix = mixFilm({ ...sound, out: audio, total, musicDir: scratch, loudness: -15 });
    const proc = spawn(FFMPEG, [
      "-nostdin", "-hide_banner", "-v", "error", "-n", "-f", "rawvideo",
      "-pixel_format", "rgba", "-video_size", `${width}x${height}`, "-framerate", String(fps), "-i", "pipe:0",
      "-i", audio, ...(graph ? ["-filter_complex", graph, "-map", "[v]"] : ["-map", "0:v"]),
      "-map", "1:a", "-c:v", "libx264", "-crf", "16", "-preset", "fast", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", movie,
    ], { stdio: ["pipe", "ignore", "pipe"] });
    const closed = completion(proc);
    try {
      await pipeline(checked(), proc.stdin);
    } catch (error) {
      const exit = await closed;
      if (exit && (error as NodeJS.ErrnoException).code === "EPIPE") throw exit;
      throw error;
    }
    const error = await closed;
    if (error) throw error;
    const finish = ensureEncodedPeak(movie, "192k");
    await copyFile(movie, output, constants.COPYFILE_EXCL);
    return { count, mix: mix.loudness, finish, accents: mix.sfx.map(s => s.at) };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
