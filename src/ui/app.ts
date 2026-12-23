import { Visualizer } from '../breakroom/visualizer';
import { loadDemoSong } from '../demo/loadDemoSong';
import { loadSong, UnreadableAudioError, type LoadedSong } from '../engine/audio/browser/loadSong';
import type { Highlight, SongAnalysis } from '../engine/audio/types';
import { feelAt, type Feel } from '../engine/timeline/beatClock';
import { EditView } from './editView';
import { Player } from './player';
import { drawRhythmLane } from './rhythmLane';

const STILL: Feel = {
  beatIndex: -1,
  beatPhase: 0,
  energy: 0,
  kick: 0,
  snare: 0,
  drop: 0,
  tension: 0,
};

export function startApp(): void {
  const find = <T extends HTMLElement>(name: string): T =>
    document.querySelector<T>(`[data-${name}]`)!;
  const welcome = find('welcome');
  const status = find('status');
  const lane = find<HTMLCanvasElement>('lane');
  const playButton = find<HTMLButtonElement>('play');
  const demoButton = find<HTMLButtonElement>('demo');
  const seek = find<HTMLInputElement>('seek');
  const clock = find('clock');
  const highlights = find('highlights');
  const viewButton = find<HTMLButtonElement>('view');
  const editCanvas = find<HTMLCanvasElement>('edit');
  const lookForm = find<HTMLFormElement>('look');
  const sceneButton = find<HTMLButtonElement>('scene');
  const stage = document.querySelector<HTMLElement>('.stage')!;
  const songParts = document.querySelectorAll<HTMLElement>('[data-song-loaded]');
  const fileInputs = document.querySelectorAll<HTMLInputElement>('[data-file]');

  const visualizerCanvas = find<HTMLCanvasElement>('visualizer');
  const player = new Player(() => (playButton.textContent = player.playing ? 'Pause' : 'Play'));
  const visualizer = new Visualizer(visualizerCanvas, player.analyser);
  let editView: EditView | null = null;
  let showsEdit = false;
  let song: SongAnalysis | null = null;
  let stopAt = Infinity;
  /** Counts requests, so a slow song cannot replace one chosen after it. */
  let latest = 0;

  const showParts = (visible: boolean): void =>
    songParts.forEach((part) => (part.hidden = !visible));
  showParts(false);

  const showEdit = (wanted: boolean): void => {
    showsEdit = wanted && editView !== null;
    editCanvas.hidden = !showsEdit;
    sceneButton.hidden = showsEdit;
    viewButton.hidden = editView === null;
    viewButton.textContent = showsEdit ? 'Show visualizer' : 'Show edit';
  };

  async function open(label: string, load: () => Promise<LoadedSong>): Promise<void> {
    const request = ++latest;
    status.textContent = `Listening to ${label}`;
    try {
      const loaded = await load();
      if (request !== latest) return;
      song = loaded.analysis;
      player.load(loaded.audio);
      stopAt = Infinity;
      seek.max = String(loaded.audio.duration);
      status.textContent = summarize(loaded);
      highlights.replaceChildren(...song.highlights.map(highlightButton));
      welcome.hidden = true;
      visualizerCanvas.hidden = false;
      showParts(true);
      editView ??= createEditView();
      editView?.setSong(song);
      showEdit(true);
    } catch (error) {
      if (request !== latest) return;
      status.textContent =
        error instanceof UnreadableAudioError
          ? 'This browser can’t read that file. Try an MP3, WAV or M4A.'
          : 'Something went wrong while listening to that song. Try it again, or try another one.';
    }
  }

  function createEditView(): EditView | null {
    try {
      return new EditView(editCanvas, stage, lookForm);
    } catch {
      // Without WebGL 2 the rhythm tools and the visualizer still work.
      status.textContent += ' This browser can’t show the edit preview, so here is the visualizer.';
      lookForm.parentElement!.remove();
      return null;
    }
  }

  function highlightButton(part: Highlight): HTMLLIElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button quiet';
    button.dataset.start = String(part.start);
    if (part.dropTime !== null) button.dataset.drop = String(part.dropTime);
    const reason = document.createElement('span');
    reason.textContent = describePart(part);
    button.append(`Play ${formatTime(part.start)} to ${formatTime(part.end)}`, reason);
    button.addEventListener('click', () => {
      stopAt = part.end;
      void player.play(part.start);
    });
    const item = document.createElement('li');
    item.append(button);
    return item;
  }

  for (const input of fileInputs) {
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (file) void open(file.name, () => loadSong(player.context, file));
      input.value = ''; // Lets the same file be chosen again.
    });
  }
  find('clear').addEventListener('click', () => {
    latest++; // A song still loading must not come back.
    song = null;
    player.unload();
    editView?.clear();
    highlights.replaceChildren();
    seek.value = '0';
    showParts(false);
    welcome.hidden = false;
    visualizerCanvas.hidden = true;
    status.textContent = 'Project cleared. Nothing was kept on this device or anywhere else.';
    demoButton.focus();
  });
  demoButton.addEventListener('click', () => {
    void open('the demo song', () => loadDemoSong(player.context));
  });
  playButton.addEventListener('click', () => {
    stopAt = Infinity;
    if (player.playing) player.pause();
    else void player.play();
  });
  seek.addEventListener('input', () => {
    stopAt = Infinity;
    player.seek(Number(seek.value));
  });
  viewButton.addEventListener('click', () => showEdit(!showsEdit));
  sceneButton.addEventListener('click', () => {
    visualizer.nextScene();
    sceneButton.textContent = `Scene: ${visualizer.sceneName}`;
  });
  const fullscreen = find<HTMLButtonElement>('fullscreen');
  // iPhones only allow video elements to go full screen, so hide a button that would do nothing.
  if (!document.fullscreenEnabled) fullscreen.remove();
  fullscreen.addEventListener('click', () => {
    void (document.fullscreenElement ? document.exitFullscreen() : stage.requestFullscreen());
  });

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const drawFrame = (): void => {
    const { time } = player;
    if (time >= stopAt) {
      player.pause();
      stopAt = Infinity;
    }
    if (song) {
      if (showsEdit) editView?.draw(time, player.playing);
      else visualizer.draw(player.playing && !calm.matches ? feelAt(song, time) : STILL);
      drawRhythmLane(lane, song, time);
      seek.value = String(time);
      seek.setAttribute('aria-valuetext', formatTime(time));
      clock.textContent = formatTime(time);
    }
    requestAnimationFrame(drawFrame);
  };
  requestAnimationFrame(drawFrame);
}

function summarize({ name, analysis }: LoadedSong): string {
  if (!analysis.bpm) return `${name} has no beat we can follow. Try a song with drums.`;
  const drops = analysis.drops.length;
  const found = drops === 0 ? 'no big drop' : drops === 1 ? 'one big drop' : `${drops} big drops`;
  const unsure = analysis.confidence < 0.35 ? ' The beat is faint, so this is a best guess.' : '';
  return `${name} runs at ${Math.round(analysis.bpm)} beats a minute, with ${found}.${unsure}`;
}

function describePart({ dropTime, score }: Highlight): string {
  if (dropTime !== null) return `Builds up, then drops at ${formatTime(dropTime)}`;
  return score > 0.3 ? 'High energy all the way' : 'A calmer stretch';
}

function formatTime(seconds: number): string {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}
