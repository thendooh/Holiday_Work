import { analyzeSong } from '../analyzeSong';
import type { MonoAudio, SongAnalysis } from '../types';

export type WorkerReply = { ok: true; song: SongAnalysis } | { ok: false; message: string };

addEventListener('message', ({ data }: MessageEvent<MonoAudio>) => {
  let reply: WorkerReply;
  try {
    reply = { ok: true, song: analyzeSong(data) };
  } catch (error) {
    reply = { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
  postMessage(reply);
});
