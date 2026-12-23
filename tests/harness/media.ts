/** Runs inside the browser: opens real files with the real library and plays them on real decks. */
import { ClipLibrary } from '../../src/engine/render/clipLibrary';
import { VideoDecks } from '../../src/engine/render/videoDecks';
import { sourceTimeAt, type Shot } from '../../src/engine/timeline/frame';
import { landMoment } from '../../src/engine/timeline/landing';

const FPS = 30;

async function load(name: string): Promise<File> {
  const blob = await (await fetch(`/tests/media/${name}`)).blob();
  return new File([blob], name, { type: blob.type });
}

/** Reads the frame number that the test video spells out along its top edge. */
function createReader(): (image: CanvasImageSource) => number {
  const ctx = new OffscreenCanvas(160, 288).getContext('2d', { willReadFrequently: true })!;
  return (image) => {
    ctx.drawImage(image, 0, 0, 160, 288);
    const { data } = ctx.getImageData(0, 20, 160, 1);
    let number = 0;
    for (let bit = 0; bit < 8; bit++) if (data[(bit * 20 + 10) * 4] > 128) number |= 1 << bit;
    return number;
  };
}

export async function openClip(name: string) {
  const library = new ClipLibrary();
  const { width, height, duration, isPhoto, moments } = await library.add(await load(name));
  library.clear();
  return { width, height, duration, isPhoto, moments };
}

export async function openBroken(): Promise<string> {
  const library = new ClipLibrary();
  return library.add(new File(['not a video'], 'x.mp4', { type: 'video/mp4' })).then(
    () => 'opened',
    (error: Error) => error.constructor.name,
  );
}

/** Plays three quick shots, comparing the frame on screen with the one that belongs there. */
export async function playInTime(name: string) {
  const library = new ClipLibrary();
  const clip = await library.add(await load(name));
  const shot = (start: number, moment: number, length: number): Shot => ({
    clip: 0,
    start,
    end: start + length,
    transition: { kind: 'cut', feel: 'snappy' },
    isPhoto: false,
    lands: { at: start + length / 2, source: moment },
    ...landMoment({ duration: clip.duration, moment, length, landsAt: length / 2, style: 'ramp' }),
  });
  const shots = [shot(0, 1.2, 1), shot(1, 4, 1), shot(2, 2.5, 1.2)];
  const decks = new VideoDecks();
  const read = createReader();
  const frame = () => new Promise(requestAnimationFrame);

  // Paused, every instant must show exactly the right frame.
  const pausedErrors: number[] = [];
  for (const time of [0, 0.5, 1.5, 2.6, 0.2]) {
    do {
      decks.update(shots, [clip], time, false);
      await frame();
    } while (!decks.isReady(shots));
    await frame();
    const index = shots.findIndex((s) => time < s.end);
    const picture = decks.pictureFor(
      { clip: 0, shot: index, sourceTime: 0 } as Parameters<typeof decks.pictureFor>[0],
      shots,
    )!;
    const wanted = sourceTimeAt(shots[index], time) * FPS;
    pausedErrors.push(Math.abs(read(picture.image as CanvasImageSource) + 0.5 - wanted));
  }

  do {
    decks.update(shots, [clip], 0, false);
    await frame();
  } while (!decks.isReady(shots));
  const errors: number[] = [];
  const landing: number[] = [];
  let missing = 0;
  const began = performance.now();
  for (;;) {
    const time = (performance.now() - began) / 1000;
    if (time >= 3.1) break;
    decks.update(shots, [clip], time, true);
    const index = shots.findIndex((s) => time < s.end);
    const picture = decks.pictureFor(
      { clip: 0, shot: index, sourceTime: 0 } as Parameters<typeof decks.pictureFor>[0],
      shots,
    );
    if (picture) {
      // In frames of footage. Half a frame off is perfect: a frame lasts a while.
      const wanted = sourceTimeAt(shots[index], time) * FPS;
      const error = Math.abs(read(picture.image as CanvasImageSource) + 0.5 - wanted) / FPS;
      errors.push(error);
      if (Math.abs(time - shots[index].lands!.at) < 0.08) landing.push(error);
    } else missing++;
    await frame();
  }
  decks.clear();
  library.clear();
  const middle = (list: number[]) => list.sort((a, b) => a - b)[Math.floor(list.length / 2)];
  return {
    pausedFrames: Math.max(...pausedErrors),
    frames: errors.length,
    missing,
    typical: middle(errors),
    onTheBeat: middle(landing),
  };
}

/** Counts links to private files that are still open after each step. */
export async function linksOpen(): Promise<number[]> {
  const open = new Set<string>();
  const { createObjectURL, revokeObjectURL } = URL;
  URL.createObjectURL = (blob) => {
    const url = createObjectURL.call(URL, blob);
    open.add(url);
    return url;
  };
  URL.revokeObjectURL = (url) => {
    open.delete(url);
    revokeObjectURL.call(URL, url);
  };
  const library = new ClipLibrary();
  const counts: number[] = [];
  const note = () => counts.push(open.size);
  const first = await library.add(await load('counter.mp4'));
  const second = await library.add(await load('counter.webm'));
  await library.add(await load('sideways.jpg'));
  note();
  library.keepOnly(new Set([first.id]));
  note();
  library.keepOnly(new Set([first.id, second.id])); // Undo.
  note();
  await library.add(new File(['x'], 'x.mp4')).catch(() => undefined);
  note();
  library.clear();
  note();
  return counts;
}

/** The longest wait, in ms, when one clip keeps coming back with exactly the same instant. */
export async function sameInstantAgain(): Promise<number> {
  const library = new ClipLibrary();
  const clip = await library.add(await load('counter.mp4'));
  const shots = Array.from({ length: 8 }, (_, start): Shot => ({
    clip: 0,
    start,
    end: start + 1,
    transition: { kind: 'cut', feel: 'snappy' },
    isPhoto: false,
    lands: { at: start + 0.5, source: 3 },
    ...landMoment({ duration: clip.duration, moment: 3, length: 1, landsAt: 0.5, style: 'ramp' }),
  }));
  const decks = new VideoDecks();
  let longest = 0;
  for (let start = 0; start < 8; start++) {
    const began = performance.now();
    do {
      decks.update(shots, [clip], start + 0.01, false);
      await new Promise(requestAnimationFrame);
    } while (!decks.isReady(shots) && performance.now() - began < 1500);
    longest = Math.max(longest, performance.now() - began);
  }
  decks.clear();
  library.clear();
  return longest;
}
