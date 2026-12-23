import { EditPainter, type Production } from './editPainter';
import {
  bitrateFor,
  ExportError,
  FADE_OUT,
  type ExportedVideo,
  type ExportOptions,
} from './exportEdit';

/** Best first. H.264 in MP4 plays everywhere, TikTok included. */
const FORMATS = [
  'video/mp4;codecs=avc1.64002A,mp4a.40.2',
  'video/mp4;codecs=avc1.640028,mp4a.40.2',
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];
const PRELOAD_PATIENCE_MS = 6000;

export const recordingFormat = (): string | undefined =>
  typeof MediaRecorder === 'undefined'
    ? undefined
    : FORMATS.find((format) => MediaRecorder.isTypeSupported(format));

/**
 * The fallback for browsers that cannot encode one frame at a time: plays the edit once, in real
 * time, and records the canvas. Slow devices drop pictures here, and the browser adds a small delay
 * of its own, so `buildEdit` is preferred wherever it works.
 */
export async function recordEdit(
  production: Production,
  { audio, range, width, height, fps, signal, onProgress }: ExportOptions,
): Promise<ExportedVideo> {
  const mimeType = recordingFormat();
  if (!mimeType) throw new ExportError('unsupported');
  const { shots } = production.edit;
  const canvas = document.createElement('canvas');
  const painter = new EditPainter(canvas);
  const context = new AudioContext();
  try {
    painter.renderer.resize(width, height);
    await context.resume();
    const patienceEnds = performance.now() + PRELOAD_PATIENCE_MS;
    do {
      signal.throwIfAborted();
      painter.decks.update(shots, production.clips, range.start, false);
      await nextFrame();
    } while (!painter.decks.isReady(shots) && performance.now() < patienceEnds);
    painter.paint(production, range.start);

    const speakers = context.createMediaStreamDestination();
    const volume = context.createGain();
    const source = context.createBufferSource();
    source.buffer = audio;
    source.connect(volume).connect(speakers);
    const stream = canvas.captureStream(fps);
    stream.addTrack(speakers.stream.getAudioTracks()[0]);
    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: bitrateFor(width, height, fps),
      audioBitsPerSecond: 192_000,
    });
    const pieces: Blob[] = [];
    recorder.ondataavailable = ({ data }) => pieces.push(data);
    const finished = new Promise<void>((resolve, reject) => {
      recorder.onstop = () => resolve();
      recorder.onerror = () => reject(new ExportError('failed'));
    });
    const started = new Promise((resolve) => (recorder.onstart = resolve));
    recorder.start(1000);
    await Promise.race([started, finished]);
    recorder.pause(); // Otherwise the video would open with a moment of silence.

    const length = range.end - range.start;
    const startsAt = context.currentTime + 0.05;
    source.start(startsAt, range.start, length);
    volume.gain.setValueAtTime(1, startsAt + length - FADE_OUT);
    volume.gain.linearRampToValueAtTime(0, startsAt + length);
    let painted = 0;
    let lead = 0;
    let previous = 0;
    for (;;) {
      if (signal.aborted) break;
      // Browsers stop painting pages nobody can see, which would leave a frozen video.
      if (document.hidden) throw new ExportError('hidden');
      const elapsed = context.currentTime - startsAt;
      if (elapsed >= length) break;
      if (elapsed >= 0 && recorder.state === 'paused') recorder.resume();
      const time = Math.min(range.end - 1e-3, range.start + Math.max(0, elapsed + lead));
      painter.decks.update(shots, production.clips, time, true);
      painter.paint(production, time);
      painter.renderer.finish();
      // A picture is stamped when it is finished, and then stays up until the next one. Aiming for
      // the middle of that stretch keeps cuts on the beat, even on a slow device.
      const now = context.currentTime - startsAt;
      const late = Math.min(0.15, now - elapsed + (elapsed - previous) / 2);
      if (painted++ && elapsed > 0) lead += (late - lead) * 0.2;
      previous = elapsed;
      onProgress(Math.max(0, elapsed) / length);
      await nextFrame();
    }
    recorder.stop();
    await finished;
    signal.throwIfAborted();
    return {
      blob: new Blob(pieces, { type: mimeType.split(';')[0] }),
      extension: mimeType.startsWith('video/mp4') ? 'mp4' : 'webm',
      // The browser fills in what it really used once it has started.
      playsEverywhere: /mp4.*avc/.test(recorder.mimeType),
      paintedFps: painted / length,
    };
  } finally {
    painter.clear();
    painter.renderer.dispose();
    void context.close();
  }
}

/** The next repaint, or a moment later if the page is hidden and repaints have stopped. */
const nextFrame = (): Promise<void> =>
  new Promise((resolve) => {
    const timer = setTimeout(done, 250);
    const frame = requestAnimationFrame(done);
    function done(): void {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      resolve();
    }
  });
