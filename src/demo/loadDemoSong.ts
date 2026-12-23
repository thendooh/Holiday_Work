import { analyzeInBackground, type LoadedSong } from '../engine/audio/browser/loadSong';
import { DEMO_SONG } from './demoSong';
import { renderTrack } from './synthTrack';

/** Synthesizes the demo song on the spot. It goes through the same analysis as any upload. */
export async function loadDemoSong(context: BaseAudioContext): Promise<LoadedSong> {
  const { samples, sampleRate } = renderTrack(DEMO_SONG);
  const audio = context.createBuffer(1, samples.length, sampleRate);
  audio.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
  const analysis = await analyzeInBackground({ samples, sampleRate });
  return { name: 'Demo song', audio, analysis };
}
