import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec,
  Mp4OutputFormat,
  Output,
  type AudioCodec,
  type VideoCodec,
} from 'mediabunny';
import { EditPainter, type Production } from './editPainter';
import { bitrateFor, FADE_OUT, type ExportedVideo, type ExportOptions } from './exportEdit';

const AUDIO_BITRATE = 192_000;
/** Longest to wait for one picture from a video before using the closest one there is. */
const PATIENCE_MS = 1500;

interface Encoders {
  video: VideoCodec;
  audio: AudioCodec;
  playEverywhere: boolean;
}

/** The best kinds of video and sound this browser can write, or nothing if it cannot. */
export async function bestEncoders({
  audio,
  width,
  height,
  fps,
}: Pick<ExportOptions, 'audio' | 'width' | 'height' | 'fps'>): Promise<Encoders | null> {
  if (typeof VideoEncoder === 'undefined' || typeof AudioEncoder === 'undefined') return null;
  const [videoCodec, audioCodec] = await Promise.all([
    getFirstEncodableVideoCodec(['avc', 'vp9', 'av1'], {
      width,
      height,
      bitrate: bitrateFor(width, height, fps),
    }),
    getFirstEncodableAudioCodec(['aac', 'opus'], {
      numberOfChannels: audio.numberOfChannels,
      sampleRate: audio.sampleRate,
      bitrate: AUDIO_BITRATE,
    }),
  ]);
  if (!videoCodec || !audioCodec) return null;
  return {
    video: videoCodec,
    audio: audioCodec,
    playEverywhere: videoCodec === 'avc' && audioCodec === 'aac',
  };
}

/**
 * Builds the video one frame at a time. Every picture is stamped with its exact place in the song,
 * so cuts land on the beat however slow the device is, and no picture is ever dropped.
 */
export async function buildEdit(
  production: Production,
  { audio, range, width, height, fps, signal, onProgress }: ExportOptions,
  encoders: Encoders,
): Promise<ExportedVideo> {
  const canvas = document.createElement('canvas');
  const painter = new EditPainter(canvas);
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  try {
    painter.renderer.resize(width, height);
    const pictures = new CanvasSource(canvas, {
      codec: encoders.video,
      bitrate: bitrateFor(width, height, fps),
    });
    const sound = new AudioBufferSource({ codec: encoders.audio, bitrate: AUDIO_BITRATE });
    output.addVideoTrack(pictures, { frameRate: fps });
    output.addAudioTrack(sound);
    await output.start();
    await sound.add(cutSong(audio, range));
    sound.close();

    const frames = Math.round((range.end - range.start) * fps);
    for (let i = 0; i < frames; i++) {
      signal.throwIfAborted();
      // The middle of a frame's time on screen, so that cuts are never more than half a frame off.
      const time = range.start + (i + 0.5) / fps;
      await settle(painter, production, time, signal);
      painter.paint(production, time);
      await pictures.add(i / fps, 1 / fps);
      onProgress((i + 1) / frames);
      // Without videos nothing above has to wait, so let the page breathe and Cancel work.
      if (i % 4 === 0) await new Promise((resolve) => setTimeout(resolve));
    }
    pictures.close();
    await output.finalize();
    signal.throwIfAborted();
    return {
      blob: new Blob([target.buffer!], { type: 'video/mp4' }),
      extension: 'mp4',
      playsEverywhere: encoders.playEverywhere,
      paintedFps: fps,
    };
  } catch (error) {
    if (output.state === 'started') await output.cancel();
    throw error;
  } finally {
    painter.clear();
    painter.renderer.dispose();
  }
}

/** Waits until every video shows the picture that belongs at this time. */
async function settle(
  { decks }: EditPainter,
  { edit, clips }: Production,
  time: number,
  signal: AbortSignal,
): Promise<void> {
  let patience = PATIENCE_MS;
  let last = performance.now();
  for (;;) {
    decks.update(edit.shots, clips, time, false);
    if (decks.isReady(edit.shots) || patience < 0) return;
    await Promise.race([decks.nextArrival(), new Promise((resolve) => setTimeout(resolve, 50))]);
    signal.throwIfAborted();
    const now = performance.now();
    // Browsers hold back pictures from pages nobody can see. Wait for as long as that lasts.
    if (!document.hidden) patience -= now - last;
    last = now;
  }
}

/** The chosen part of the song, fading out at the end. */
function cutSong(audio: AudioBuffer, range: { start: number; end: number }): AudioBuffer {
  const { sampleRate, numberOfChannels } = audio;
  const from = Math.round(range.start * sampleRate);
  const length = Math.min(audio.length, Math.round(range.end * sampleRate)) - from;
  const part = new AudioBuffer({ length, numberOfChannels, sampleRate });
  const fade = Math.round(FADE_OUT * sampleRate);
  for (let channel = 0; channel < numberOfChannels; channel++) {
    const samples = audio.getChannelData(channel).slice(from, from + length);
    for (let i = Math.max(0, length - fade); i < length; i++) samples[i] *= (length - i) / fade;
    part.copyToChannel(samples, channel);
  }
  return part;
}
