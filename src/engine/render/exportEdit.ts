import { bestEncoders, buildEdit } from './buildEdit';
import type { Production } from './editPainter';
import { recordEdit, recordingFormat } from './recordEdit';

export interface ExportOptions {
  audio: AudioBuffer;
  range: { start: number; end: number };
  width: number;
  height: number;
  fps: 30 | 60;
  signal: AbortSignal;
  onProgress: (share: number) => void;
}
export interface ExportedVideo {
  blob: Blob;
  extension: 'mp4' | 'webm';
  /** True for H.264 and AAC in MP4, the one kind of video that every phone and app accepts. */
  playsEverywhere: boolean;
  /** Pictures painted per second. Well under the target means a choppy video. */
  paintedFps: number;
}
export type ExportProblem = 'unsupported' | 'hidden' | 'failed';
export class ExportError extends Error {
  constructor(readonly problem: ExportProblem) {
    super(problem);
  }
}

/** Seconds for the song to fade away at the end. */
export const FADE_OUT = 0.5;
/** Bits per pixel per frame. Fast cuts and blur need plenty, and TikTok compresses again. */
const RICHNESS = 0.19;
export const bitrateFor = (width: number, height: number, fps: number): number =>
  Math.round(width * height * fps * RICHNESS);

/**
 * Makes the finished video. Only painted pictures and the song go in, so nothing about the original
 * files can come out: no places, no cameras, no names.
 */
export async function exportEdit(
  production: Production,
  options: ExportOptions,
): Promise<ExportedVideo> {
  const encoders = await bestEncoders(options);
  if (encoders?.playEverywhere) return buildEdit(production, options, encoders);
  // Some browsers can only make the universal kind of video by recording.
  if (recordingFormat()?.includes('avc')) return recordEdit(production, options);
  if (encoders) return buildEdit(production, options, encoders);
  return recordEdit(production, options);
}
