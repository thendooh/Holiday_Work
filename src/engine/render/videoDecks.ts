import { sourceTimeAt, type Layer, type Shot } from '../timeline/frame';
import { createVideo, release } from './clipLibrary';
import type { ClipSource, Picture } from './clipSource';

/** One playing, one ready, one getting ready. Phones allow only a few video players at once. */
const DECKS = 3;
/** Start a little before the cut, so the video is already rolling when it appears. */
const RUN_UP = 0.3;
/** Being further off than this is quicker to fix with a jump than by changing speed. */
const JUMP_BEYOND = 0.35;
/** How firmly speed corrects small errors: an error of 0.1 s changes speed by 0.4. */
const PULL = 4;
const SLOWEST = 0.0625;
const FASTEST = 6;
/** While paused, half a frame of a 60 fps video is close enough. */
const CLOSE_ENOUGH = 1 / 120;
/** A picture stays up this long at most, in even the slowest videos. */
const LONGEST_FRAME = 0.15;
/** The last sliver of a video often has no picture. */
const TAIL = 0.04;

interface Deck {
  video: HTMLVideoElement;
  shot: Shot | null;
  url: string;
  /** Where in the footage it should be now. */
  target: number;
  /** Footage time of the picture really on screen. It can trail behind where the video says it is. */
  shown: number;
  /** False until it has shown a picture from its current shot. */
  isReady: boolean;
}

/**
 * Plays the videos of an edit, each one following the song's clock. Videos cannot be trusted to
 * keep time by themselves, so every frame compares where a video is with where it should be, and
 * nudges its speed. This is also how speed ramps play.
 */
export class VideoDecks {
  /** Goes up whenever a new picture arrives, so a paused preview knows to repaint. */
  version = 0;
  readonly #decks: Deck[];
  #waiting: (() => void)[] = [];

  constructor() {
    this.#decks = Array.from({ length: DECKS }, () => {
      const deck: Deck = {
        video: createVideo(),
        shot: null,
        url: '',
        target: 0,
        shown: -1,
        isReady: false,
      };
      const arrived = (): void => {
        if (deck.video.seeking || !deck.shot) return;
        // It may have arrived somewhere it is no longer wanted.
        if (Math.abs(deck.video.currentTime - deck.target) < JUMP_BEYOND) deck.isReady = true;
        this.#arrive();
      };
      deck.video.addEventListener('seeked', arrived);
      deck.video.addEventListener('loadeddata', arrived);
      const presented = (_: number, { mediaTime }: VideoFrameCallbackMetadata): void => {
        deck.shown = mediaTime;
        this.#arrive();
        deck.video.requestVideoFrameCallback(presented);
      };
      deck.video.requestVideoFrameCallback(presented);
      return deck;
    });
  }

  /** Call once per frame, before painting. */
  update(
    shots: readonly Shot[],
    clips: readonly ClipSource[],
    time: number,
    playing: boolean,
  ): void {
    let current = 0;
    while (current + 1 < shots.length && shots[current + 1].start <= time) current++;
    // The shot before may still be dissolving away. Otherwise prepare the ones ahead.
    const justCut = current > 0 && time - shots[current].start < 0.25;
    const wanted = [current, justCut ? current - 1 : current + 2, current + 1]
      .map((i) => shots[i])
      .filter((shot) => shot && clips[shot.clip]?.url);

    for (const shot of wanted) {
      if (this.#decks.some((deck) => deck.shot === shot)) continue;
      const free = this.#decks.filter((deck) => !deck.shot || !wanted.includes(deck.shot));
      const { url } = clips[shot.clip];
      // A player that already holds this file only has to jump.
      const deck = free.find((d) => d.url === url) ?? free[0];
      if (!deck || !url) continue;
      deck.shot = shot;
      deck.isReady = false;
      if (deck.url !== url) {
        deck.url = url;
        deck.shown = -1;
        deck.video.src = url;
      }
    }

    for (const deck of this.#decks) {
      const { video, shot } = deck;
      const clip = shot && clips[shot.clip];
      if (!shot || !clip) continue;
      const sourceAt = (at: number): number =>
        Math.min(sourceTimeAt(shot, at), Math.max(0, clip.duration - TAIL));
      const isLive = time >= shot.start - RUN_UP && time < shot.end + 0.25;
      const shown =
        playing && isLive ? time : Math.min(shot.end, Math.max(shot.start - RUN_UP, time));
      deck.target = sourceAt(shown);
      if (video.readyState < 1) continue;
      if (playing && isLive) follow(video, deck.target, sourceAt(time + 0.05));
      else park(video, deck.target);
    }
  }

  /** The live picture for a layer, or nothing if its video has not arrived yet. */
  pictureFor(layer: Layer, shots: readonly Shot[]): Picture | undefined {
    const deck = this.#decks.find(({ shot }) => shot === shots[layer.shot]);
    if (!deck?.isReady || deck.video.readyState < 2) return undefined;
    const { video } = deck;
    return {
      key: video,
      image: video,
      width: video.videoWidth,
      height: video.videoHeight,
      isStill: false,
    };
  }

  /** Resolves when the next picture arrives. */
  nextArrival(): Promise<void> {
    return new Promise((resolve) => this.#waiting.push(resolve));
  }

  #arrive(): void {
    this.version++;
    const waiting = this.#waiting;
    this.#waiting = [];
    waiting.forEach((resolve) => resolve());
  }

  /** True once every video needed at this moment is showing the right picture. */
  isReady(shots: readonly Shot[]): boolean {
    return this.#decks.every(
      ({ shot, isReady, video, target, shown }) =>
        !shot ||
        !shots.includes(shot) ||
        (isReady &&
          !video.seeking &&
          Math.abs(video.currentTime - target) <= CLOSE_ENOUGH &&
          Math.abs(shown - target) < LONGEST_FRAME),
    );
  }

  /** Lets go of every file. */
  clear(): void {
    for (const deck of this.#decks) {
      if (deck.url) release(deck.video);
      Object.assign(deck, { shot: null, url: '', shown: -1, isReady: false });
    }
  }
}

function follow(video: HTMLVideoElement, target: number, soon: number): void {
  if (video.seeking) return;
  const error = target - video.currentTime;
  if (Math.abs(error) > JUMP_BEYOND) {
    video.currentTime = target;
    return;
  }
  const speed = (soon - target) / 0.05 + PULL * error;
  video.playbackRate = Math.min(FASTEST, Math.max(SLOWEST, speed));
  // Refused only if the video was let go in the meantime, which needs no action.
  if (video.paused) void video.play().catch(() => undefined);
}

function park(video: HTMLVideoElement, target: number): void {
  if (!video.paused) video.pause();
  if (!video.seeking && Math.abs(video.currentTime - target) > CLOSE_ENOUGH) {
    video.currentTime = target;
  }
}
