import type { ClipSource } from '../engine/render/clipSource';
import { makeButton } from './format';

export interface ClipActions {
  pins: Readonly<Record<string, number>>;
  /** Samples cannot be removed. They step aside once real clips arrive. */
  canRemove: boolean;
  onPin: (clip: ClipSource) => void;
  onRemove: (clip: ClipSource) => void;
}

const THUMB = { width: 63, height: 112 };

export function showClips(
  list: HTMLElement,
  clips: readonly ClipSource[],
  { pins, canRemove, onPin, onRemove }: ClipActions,
): void {
  list.replaceChildren(
    ...clips.map((clip) => {
      const pin = pins[clip.id] as number | undefined;
      const picture = document.createElement('canvas');
      Object.assign(picture, { width: THUMB.width * 2, height: THUMB.height * 2 });
      const scale = Math.max(picture.width / clip.width, picture.height / clip.height);
      const [w, h] = [clip.width * scale, clip.height * scale];
      picture
        .getContext('2d')!
        .drawImage(
          clip.frameAt(pin ?? clip.moments[0] ?? 0) as CanvasImageSource,
          (picture.width - w) / 2,
          (picture.height - h) / 2,
          w,
          h,
        );
      const name = document.createElement('strong');
      name.textContent = clip.name;
      const about = document.createElement('span');
      about.textContent = clip.isPhoto
        ? 'Photo'
        : pin === undefined
          ? `Best moment at ${(clip.moments[0] ?? 0).toFixed(1)} s`
          : `Pinned at ${pin.toFixed(1)} s`;
      const actions = document.createElement('div');
      if (!clip.isPhoto) {
        const button = makeButton(pin === undefined ? 'Pin a moment' : 'Move pin', () =>
          onPin(clip),
        );
        button.setAttribute('aria-label', `${button.textContent} in ${clip.name}`);
        actions.append(button);
      }
      if (canRemove) {
        const button = makeButton('Remove', () => onRemove(clip));
        button.setAttribute('aria-label', `Remove ${clip.name}`);
        actions.append(button);
      }
      const words = document.createElement('div');
      words.append(name, about, actions);
      const item = document.createElement('li');
      item.append(picture, words);
      return item;
    }),
  );
}
