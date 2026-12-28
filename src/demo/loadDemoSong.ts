import { loadBuffer, type LoadedSong } from '../engine/audio/browser/loadSong';
import type { StereoTrack } from './demoTrack';

/** Makes the demo song on the spot. It then goes through the same analysis as any upload. */
export async function loadDemoSong(context: BaseAudioContext): Promise<LoadedSong> {
  const { left, right, sampleRate } = await produceInBackground();
  const audio = context.createBuffer(2, left.length, sampleRate);
  audio.copyToChannel(left as Float32Array<ArrayBuffer>, 0);
  audio.copyToChannel(right as Float32Array<ArrayBuffer>, 1);
  return loadBuffer('Demo song', audio);
}

/** It takes a second or two, so it runs on another thread and the page stays responsive. */
function produceInBackground(): Promise<StereoTrack> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./demo.worker.ts', import.meta.url), { type: 'module' });
    const finish = (settle: () => void): void => {
      worker.terminate();
      settle();
    };
    worker.onmessage = ({ data }: MessageEvent<StereoTrack>) => finish(() => resolve(data));
    worker.onerror = (event) => finish(() => reject(new Error(event.message)));
  });
}
