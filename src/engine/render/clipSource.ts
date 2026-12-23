import type { ClipFacts } from '../timeline/autoEdit';

/** A clip in the project: a video, a photo, or an animated sample. */
export interface ClipSource extends ClipFacts {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  /** Where a video plays from. Photos and samples have none. */
  readonly url?: string;
  /**
   * The picture at a footage time, valid until the next call. For a video this is only a small
   * stand-in to show while the real one loads.
   */
  frameAt(time: number): TexImageSource;
}

/** One picture, ready to paint. */
export interface Picture {
  /** Pictures with the same key share graphics memory, each replacing the last. */
  key: object;
  image: TexImageSource;
  width: number;
  height: number;
  /** True if the picture never changes, so it is only sent to the graphics chip once. */
  isStill: boolean;
}

export const pictureOf = (clip: ClipSource, time: number): Picture => ({
  key: clip,
  image: clip.frameAt(time),
  width: clip.width,
  height: clip.height,
  isStill: clip.isPhoto,
});
