import { estimateDrift, findMoments } from '../timeline/clipSense';
import type { ClipSource } from './clipSource';

/** The browser could not open the file as a video or a picture. */
export class UnreadableClipError extends Error {}

const LONGEST_PHOTO_SIDE = 2400;
const THUMB_HEIGHT = 160;
/** Clips are judged from pictures this many pixels square: enough to see movement, and quick. */
const SENSE = 32;
/** Phones take a moment per jump through a video, so look at just enough of them. */
const FEWEST_LOOKS = 6;
const MOST_LOOKS = 18;
/** Seconds between two pictures when judging which way things move. */
const DRIFT_STEP = 0.12;
const PATIENCE_MS = 8000;

interface Entry {
  clip: ClipSource;
  /** Kept so that undo can bring a removed clip back. */
  file: File;
  bitmaps: ImageBitmap[];
}

/**
 * Owns every photo and video in the project. Files are read straight from the device into this
 * page's memory. Each video gets one private link, which is withdrawn the moment the clip leaves
 * the project.
 */
export class ClipLibrary {
  #entries = new Map<string, Entry>();
  #nextId = 1;

  /** Opens a file and studies it. Rejects with `UnreadableClipError` if the browser cannot. */
  async add(file: File): Promise<ClipSource> {
    const id = `clip-${this.#nextId++}`;
    const isPhoto =
      file.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|gif)$/i.test(file.name);
    const entry = await (isPhoto ? openPhoto(id, file) : openVideo(id, file));
    this.#entries.set(id, entry);
    return entry.clip;
  }

  get(id: string): ClipSource | undefined {
    return this.#entries.get(id)?.clip;
  }

  /** Withdraws the links of clips no longer in use, and restores those that undo brought back. */
  keepOnly(ids: ReadonlySet<string>): void {
    for (const [id, entry] of this.#entries) {
      const { clip } = entry;
      if (clip.isPhoto) continue;
      if (ids.has(id) && !clip.url) {
        entry.clip = { ...clip, url: URL.createObjectURL(entry.file) };
      } else if (!ids.has(id) && clip.url) {
        URL.revokeObjectURL(clip.url);
        const { url: _, ...rest } = clip;
        entry.clip = rest;
      }
    }
  }

  /** Forgets one clip for good. */
  remove(id: string): void {
    const entry = this.#entries.get(id);
    if (entry?.clip.url) URL.revokeObjectURL(entry.clip.url);
    entry?.bitmaps.forEach((bitmap) => bitmap.close());
    this.#entries.delete(id);
  }

  /** Forgets everything at once, pictures included. */
  clear(): void {
    for (const id of [...this.#entries.keys()]) this.remove(id);
  }
}

async function openPhoto(id: string, file: File): Promise<Entry> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch (cause) {
    throw new UnreadableClipError(file.name, { cause });
  }
  const scale = Math.min(1, LONGEST_PHOTO_SIDE / Math.max(bitmap.width, bitmap.height));
  if (scale < 1) {
    const smaller = await createImageBitmap(bitmap, {
      resizeWidth: Math.round(bitmap.width * scale),
      resizeHeight: Math.round(bitmap.height * scale),
      resizeQuality: 'high',
    });
    bitmap.close();
    bitmap = smaller;
  }
  const { width, height } = bitmap;
  const clip: ClipSource = {
    id,
    name: file.name,
    isPhoto: true,
    width,
    height,
    duration: 0,
    moments: [],
    drift: { x: 0, y: 0 },
    frameAt: () => bitmap,
  };
  return { clip, file, bitmaps: [bitmap] };
}

async function openVideo(id: string, file: File): Promise<Entry> {
  const url = URL.createObjectURL(file);
  const video = createVideo();
  const bitmaps: ImageBitmap[] = [];
  try {
    const loaded = until(video, 'loadeddata');
    video.src = url;
    await loaded;
    if (!Number.isFinite(video.duration)) await findLength(video);
    const { videoWidth: width, videoHeight: height, duration } = video;
    if (!width || !Number.isFinite(duration)) throw new Error('No picture');

    const looks = Math.round(Math.min(MOST_LOOKS, Math.max(FEWEST_LOOKS, duration * 2)));
    const times = Array.from({ length: looks }, (_, i) => ((i + 0.5) / looks) * duration);
    const look = createLookout();
    const motion: number[] = [];
    let previous: Float32Array | null = null;
    for (const time of times) {
      await seek(video, time);
      const seen = look(video);
      motion.push(previous ? difference(previous, seen) : 0);
      previous = seen;
      bitmaps.push(
        await createImageBitmap(video, {
          resizeWidth: Math.max(1, Math.round((THUMB_HEIGHT * width) / height)),
          resizeHeight: THUMB_HEIGHT,
        }),
      );
    }
    // Whatever changed between two looks happened, at best guess, halfway between them.
    const between = times.map((time, i) => (i ? (time + times[i - 1]) / 2 : time));
    const moments = findMoments(between, motion, duration);
    const at = Math.max(0, Math.min(moments[0], duration - 2 * DRIFT_STEP));
    await seek(video, at);
    const before = look(video);
    await seek(video, at + DRIFT_STEP);
    const drift = estimateDrift(before, look(video), SENSE);

    const clip: ClipSource = {
      id,
      name: file.name,
      isPhoto: false,
      url,
      width,
      height,
      duration,
      moments,
      drift,
      frameAt: (time) =>
        bitmaps[Math.min(looks - 1, Math.max(0, Math.floor((time / duration) * looks)))],
    };
    return { clip, file, bitmaps };
  } catch (cause) {
    URL.revokeObjectURL(url);
    bitmaps.forEach((bitmap) => bitmap.close());
    throw new UnreadableClipError(file.name, { cause });
  } finally {
    release(video);
  }
}

/** A silent player that works without being on the page. */
export function createVideo(): HTMLVideoElement {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.disableRemotePlayback = true;
  return video;
}

/** Makes a player let go of its file. */
export function release(video: HTMLVideoElement): void {
  video.pause();
  video.removeAttribute('src');
  video.load();
}

function until(video: HTMLVideoElement, event: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const finish = (settle: () => void) => () => {
      clearTimeout(timer);
      video.removeEventListener(event, done);
      video.removeEventListener('error', failed);
      settle();
    };
    const done = finish(resolve);
    const failed = finish(() => reject(new Error(video.error?.message ?? `No ${event}`)));
    const timer = setTimeout(failed, PATIENCE_MS);
    video.addEventListener(event, done);
    video.addEventListener('error', failed);
  });
}

async function seek(video: HTMLVideoElement, time: number): Promise<void> {
  const arrived = until(video, 'seeked');
  video.currentTime = time;
  await arrived;
}

/** Videos recorded in a browser do not state their length. Jumping past the end reveals it. */
async function findLength(video: HTMLVideoElement): Promise<void> {
  const known = until(video, 'durationchange');
  video.currentTime = 1e7;
  await known;
}

/** Returns a function that shrinks what a video shows to a small square of brightness values. */
function createLookout(): (video: HTMLVideoElement) => Float32Array {
  const canvas = new OffscreenCanvas(SENSE, SENSE);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  return (video) => {
    ctx.drawImage(video, 0, 0, SENSE, SENSE);
    const { data } = ctx.getImageData(0, 0, SENSE, SENSE);
    return Float32Array.from(
      { length: SENSE * SENSE },
      (_, i) => (data[4 * i] * 0.3 + data[4 * i + 1] * 0.59 + data[4 * i + 2] * 0.11) / 255,
    );
  };
}

const difference = (a: Float32Array, b: Float32Array): number =>
  a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / a.length;
