import { ANALYSIS_SAMPLE_RATE } from '../analyzeSong';
import type { MonoAudio, SongAnalysis } from '../types';
import type { WorkerReply } from './analysis.worker';

export interface LoadedSong {
  name: string;
  /** Full quality, for listening and export. */
  audio: AudioBuffer;
  analysis: SongAnalysis;
}

/** The browser could not read the file as audio. */
export class UnreadableAudioError extends Error {}

/** Decodes a music file and analyzes it. Nothing leaves the device. */
export async function loadSong(context: BaseAudioContext, file: File): Promise<LoadedSong> {
  let audio: AudioBuffer;
  try {
    audio = await context.decodeAudioData(await file.arrayBuffer());
  } catch (cause) {
    throw new UnreadableAudioError(`Could not decode ${file.name}`, { cause });
  }
  return loadBuffer(file.name.replace(/\.[^.]+$/, ''), audio);
}

/** Analyzes sound that is already decoded. */
export async function loadBuffer(name: string, audio: AudioBuffer): Promise<LoadedSong> {
  return { name, audio, analysis: await analyzeInBackground(await toMono(audio)) };
}

/**
 * Mixes down to the analysis format. This starts from the very buffer that will be played, so beat
 * times match playback exactly, whatever padding the MP3 encoder added to the front.
 */
async function toMono(audio: AudioBuffer): Promise<MonoAudio> {
  const length = Math.max(1, Math.ceil(audio.duration * ANALYSIS_SAMPLE_RATE));
  const offline = new OfflineAudioContext(1, length, ANALYSIS_SAMPLE_RATE);
  const source = offline.createBufferSource();
  source.buffer = audio;
  source.connect(offline.destination);
  source.start();
  const mixed = await offline.startRendering();
  return { samples: mixed.getChannelData(0), sampleRate: ANALYSIS_SAMPLE_RATE };
}

/** Runs the analysis on another thread, so the page stays smooth. Takes over `samples`. */
function analyzeInBackground({ samples, sampleRate }: MonoAudio): Promise<SongAnalysis> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      worker.terminate();
      if (data.ok) resolve(data.song);
      else reject(new Error(data.message));
    };
    worker.onerror = (event) => {
      worker.terminate();
      reject(new Error(event.message || 'The analysis stopped unexpectedly'));
    };
    worker.postMessage({ samples, sampleRate }, [samples.buffer]);
  });
}
