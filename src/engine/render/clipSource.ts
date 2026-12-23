/** Something with pictures in it: a video, a photo, or an animated demo clip. */
export interface ClipSource {
  readonly width: number;
  readonly height: number;
  readonly isPhoto: boolean;
  /** Seconds. 0 for photos. */
  readonly duration: number;
  /** The best instant in the footage, in seconds. */
  readonly moment: number;
  /** The picture at a footage time. Valid until the next call. */
  frameAt(time: number): TexImageSource;
}
