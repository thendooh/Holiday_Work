import type { SongAnalysis } from '../audio/types';
import { describeFrame, type Edit } from '../timeline/frame';
import { pictureOf, type ClipSource } from './clipSource';
import { Renderer } from './renderer';
import { VideoDecks } from './videoDecks';

/** Everything needed to show an edit at any moment. */
export interface Production {
  song: SongAnalysis;
  edit: Edit;
  clips: readonly ClipSource[];
}

/** Paints an edit onto a canvas. The preview and the exporter each have one. */
export class EditPainter {
  readonly renderer: Renderer;
  readonly decks = new VideoDecks();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new Renderer(canvas);
  }

  paint({ song, edit, clips }: Production, time: number): void {
    this.renderer.render(describeFrame(edit, song, time), (layer) => {
      const clip = clips[layer.clip];
      // Until its video is ready, a clip shows its nearest small still. Soft beats black.
      return (
        this.decks.pictureFor(layer, edit.shots) ?? (clip && pictureOf(clip, layer.sourceTime))
      );
    });
  }

  /** Lets go of files and graphics memory, and leaves the canvas black. */
  clear(): void {
    this.decks.clear();
    this.renderer.forgetClips();
    this.renderer.render({ layers: [], flash: 0, rgb: 0 }, () => undefined);
  }
}
