import { createDemoClips } from '../demo/demoClips';
import { loadDemoSong } from '../demo/loadDemoSong';
import { loadSong, UnreadableAudioError, type LoadedSong } from '../engine/audio/browser/loadSong';
import type { Highlight } from '../engine/audio/types';
import { ClipLibrary } from '../engine/render/clipLibrary';
import type { ClipSource } from '../engine/render/clipSource';
import type { Production } from '../engine/render/editPainter';
import { History } from '../engine/timeline/history';
import { FEELS } from '../engine/timeline/motionFeel';
import { SHAPES } from '../engine/timeline/shapes';
import { TRANSITION_KINDS, TRANSITION_LABELS } from '../engine/timeline/transitions';
import { showClips } from './clipList';
import { drawCutStrip } from './cutStrip';
import { EditView } from './editView';
import { ExportPanel } from './exportPanel';
import { find, formatTime } from './format';
import { addHints } from './hints';
import { drawOverture } from './overture';
import { PinEditor } from './pinEditor';
import { Player } from './player';
import { firstPart, NEW_PROJECT, produce, type Look, type Project } from './project';
import { drawRhythmLane } from './rhythmLane';

/** How much of the edit to play around a freshly pinned moment. */
const BEFORE_PIN = 1.6;
const AFTER_PIN = 1.4;

export function startApp(): void {
  const welcome = find('welcome');
  const status = find('status');
  const stage = document.querySelector<HTMLElement>('.stage')!;
  const strip = find<HTMLCanvasElement>('strip');
  const lane = find<HTMLCanvasElement>('lane');
  const seek = find<HTMLInputElement>('seek');
  const playhead = find('playhead');
  const playButton = find<HTMLButtonElement>('play');
  const undoButton = find<HTMLButtonElement>('undo');
  const redoButton = find<HTMLButtonElement>('redo');
  const lookForm = find<HTMLFormElement>('look');
  const songParts = document.querySelectorAll<HTMLElement>('[data-song-loaded]');
  const panels = document.querySelectorAll<HTMLElement>('[data-panel]');

  const say = (message: string): void => void (status.textContent = message);
  const player = new Player(() => (playButton.textContent = player.playing ? 'Pause' : 'Play'));
  const library = new ClipLibrary();
  const samples = createDemoClips();
  const history = new History<Project>(NEW_PROJECT);
  let loaded: LoadedSong | null = null;
  let production: Production | null = null;
  let stopAt = Infinity;
  /** Counts songs asked for and clears, so slow work cannot come back from the dead. */
  let latest = 0;
  let stripWidth = 0;

  let view: EditView | null = null;
  try {
    view = new EditView(find<HTMLCanvasElement>('edit'), stage.querySelector('svg')!, stage);
  } catch {
    say('PulseCut needs WebGL 2 to show video, and this browser has it switched off.');
  }
  const pinEditor = new PinEditor(choosePin);
  const exporter = new ExportPanel(
    () => {
      if (!loaded || !production) return null;
      const { range, look } = history.present;
      return { production, audio: loaded.audio, range, shape: look.shape };
    },
    (busy) => {
      if (busy) {
        player.pause();
        view?.rest();
      }
    },
    say,
  );
  addHints();
  const named = (name: string) => lookForm.elements.namedItem(name) as HTMLSelectElement;
  named('transition').append(
    ...TRANSITION_KINDS.map((kind) => new Option(TRANSITION_LABELS[kind], kind)),
  );
  named('feel').append(...Object.entries(FEELS).map(([key, { label }]) => new Option(label, key)));

  const showParts = (visible: boolean): void => {
    songParts.forEach((part) => (part.hidden = !visible));
    welcome.hidden = visible;
  };
  showParts(false);

  function goTo(step: string): void {
    panels.forEach((panel) => (panel.hidden = panel.dataset.panel !== step));
    document.querySelectorAll<HTMLElement>('[data-step]').forEach((button) => {
      if (button.dataset.step === step) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    });
  }

  /** Records a decision, so it can be undone, and shows the result. */
  function change(changes: Partial<Project>): void {
    history.change({ ...history.present, ...changes });
    refresh();
  }

  /** Brings everything on screen in line with the project. */
  function refresh(): void {
    const project = history.present;
    const { clipIds, pins, range, look } = project;
    library.keepOnly(new Set(clipIds));
    const own = clipIds.map((id) => library.get(id)).filter((clip) => clip !== undefined);
    const clips = own.length ? own : samples;
    undoButton.disabled = !history.canUndo;
    redoButton.disabled = !history.canRedo;
    showLook(look);
    showClips(find('clip-list'), clips, {
      pins,
      canRemove: own.length > 0,
      onPin: openPin,
      onRemove: removeClip,
    });
    find('moments-note').textContent = own.length
      ? 'Pin the split second that matters, or leave it to PulseCut.'
      : 'These samples hold your place. They step aside when you add your own.';
    exporter.reset();
    if (!loaded) return;
    production = produce(project, loaded.analysis, clips);
    view?.show(production, SHAPES[look.shape]);
    seek.min = String(range.start);
    seek.max = String(range.end);
    if (player.time < range.start || player.time > range.end) player.seek(range.start);
    if (stopAt > range.end) stopAt = range.end;
    document.querySelectorAll<HTMLElement>('[data-start]').forEach((button) => {
      button.setAttribute('aria-pressed', String(Number(button.dataset.start) === range.start));
    });
    paintStrip();
  }

  function paintStrip(): void {
    if (!production) return;
    stripWidth = strip.clientWidth;
    const { pins, range } = history.present;
    drawCutStrip(strip, production, range, ({ clip, lands }) => {
      const pin = pins[production!.clips[clip].id];
      return lands !== null && lands.source === pin;
    });
  }

  function showLook(look: Look): void {
    for (const [name, value] of Object.entries(look)) {
      const field = lookForm.elements.namedItem(name) as HTMLInputElement | RadioNodeList;
      if (field instanceof HTMLInputElement) field.checked = value === true;
      else field.value = String(value);
    }
    showGuide();
  }
  function showGuide(): void {
    const wanted = new FormData(lookForm).has('guide') && history.present.look.shape === 'tall';
    stage.querySelector('svg')!.toggleAttribute('hidden', !wanted);
  }

  async function openSong(label: string, load: () => Promise<LoadedSong>): Promise<void> {
    const request = ++latest;
    say(`Listening to ${label}`);
    try {
      const song = await load();
      if (request !== latest) return;
      loaded = song;
      player.load(song.audio);
      find('highlights').replaceChildren(...song.analysis.highlights.map(partButton));
      showParts(true);
      goTo('song');
      history.reset({ ...history.present, range: firstPart(song.analysis) });
      refresh();
      player.seek(history.present.range.start);
      stopAt = history.present.range.end;
      say(summarize(song));
    } catch (error) {
      if (request !== latest) return;
      say(
        error instanceof UnreadableAudioError
          ? 'This browser can’t read that file. Try an MP3, WAV or M4A.'
          : 'Something went wrong while listening to that song. Try it again, or try another one.',
      );
    }
  }

  function partButton(part: Highlight): HTMLLIElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.start = String(part.start);
    if (part.dropTime !== null) button.dataset.drop = String(part.dropTime);
    const reason = document.createElement('span');
    reason.textContent = describePart(part);
    const when = document.createElement('strong');
    when.textContent = `${formatTime(part.start)} to ${formatTime(part.end)}`;
    button.append(when, reason);
    button.addEventListener('click', () => {
      player.pause();
      if (history.present.range.start !== part.start) {
        change({ range: { start: part.start, end: part.end } });
      }
      void playFrom(part.start);
    });
    const item = document.createElement('li');
    item.append(button);
    return item;
  }

  async function addClips(files: readonly File[]): Promise<void> {
    const project = latest;
    const added: string[] = [];
    const refused: string[] = [];
    for (const [i, file] of files.entries()) {
      say(`Looking through ${file.name} (${i + 1} of ${files.length})`);
      try {
        const { id } = await library.add(file);
        if (project !== latest) return library.remove(id);
        added.push(id);
      } catch {
        refused.push(file.name);
      }
    }
    if (project !== latest) return;
    if (added.length) change({ clipIds: [...history.present.clipIds, ...added] });
    const good = added.length === 1 ? '1 moment added.' : `${added.length} moments added.`;
    const bad = `This browser can’t open ${refused.join(', ')}. On an iPhone, choose Settings, Camera, Formats, Most Compatible, or open PulseCut in Safari.`;
    say([added.length ? good : '', refused.length ? bad : ''].filter(Boolean).join(' '));
  }

  function removeClip({ id, name }: ClipSource): void {
    const { [id]: _, ...pins } = history.present.pins;
    change({ clipIds: history.present.clipIds.filter((other) => other !== id), pins });
    say(`${name} removed. Undo brings it back.`);
    find('clips').focus();
  }

  function openPin(clip: ClipSource): void {
    player.pause();
    pinEditor.open(clip, history.present.pins[clip.id] ?? clip.moments[0] ?? 0);
  }

  function choosePin(clip: ClipSource, moment: number | null): void {
    const { [clip.id]: _, ...others } = history.present.pins;
    change({ pins: moment === null ? others : { ...others, [clip.id]: moment } });
    if (moment === null || !production) return;
    const shot = production.edit.shots.find(
      ({ clip: index, lands }) =>
        production!.clips[index].id === clip.id && lands?.source === moment,
    );
    if (!shot?.lands) return;
    say(`Pinned. It lands on the beat at ${formatTime(shot.lands.at)}. Watch.`);
    const { range } = history.present;
    void playFrom(
      Math.max(range.start, shot.lands.at - BEFORE_PIN),
      Math.min(range.end, shot.lands.at + AFTER_PIN),
    );
  }

  async function playFrom(time: number, until = history.present.range.end): Promise<void> {
    if (exporter.isBusy) return;
    const { range } = history.present;
    stopAt = until;
    await player.play(time >= range.end - 0.05 ? range.start : time);
  }

  for (const input of document.querySelectorAll<HTMLInputElement>('[data-file]')) {
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (file) void openSong(file.name, () => loadSong(player.context, file));
      input.value = ''; // Lets the same file be chosen again.
    });
  }
  const clipInput = find<HTMLInputElement>('clips');
  clipInput.addEventListener('change', () => {
    void addClips([...(clipInput.files ?? [])]);
    clipInput.value = '';
  });
  const demoButton = find('demo');
  demoButton.addEventListener('click', () => {
    void openSong('the demo song', () => loadDemoSong(player.context));
  });
  find('clear').addEventListener('click', () => {
    latest++; // Anything still loading must not come back.
    loaded = null;
    production = null;
    player.unload();
    pinEditor.close();
    exporter.reset();
    view?.clear();
    history.reset(NEW_PROJECT);
    library.clear();
    refresh();
    find('highlights').replaceChildren();
    for (const canvas of [strip, lane]) canvas.width = 0;
    showParts(false);
    say('Project cleared. Nothing was kept on this device or anywhere else.');
    demoButton.focus();
  });
  for (const button of document.querySelectorAll<HTMLElement>('[data-step], [data-go]')) {
    button.addEventListener('click', () => goTo((button.dataset.step ?? button.dataset.go)!));
  }
  playButton.addEventListener('click', () => {
    if (player.playing) player.pause();
    else void playFrom(player.time);
  });
  seek.addEventListener('input', () => {
    stopAt = history.present.range.end;
    player.seek(Number(seek.value));
  });
  find('another').addEventListener('click', () => {
    player.pause();
    change({ variation: history.present.variation + 1 });
    void playFrom(history.present.range.start);
  });
  undoButton.addEventListener('click', () => {
    history.undo();
    refresh();
  });
  redoButton.addEventListener('click', () => {
    history.redo();
    refresh();
  });
  lookForm.addEventListener('submit', (event) => event.preventDefault());
  lookForm.addEventListener('change', ({ target }) => {
    if ((target as HTMLInputElement).name === 'guide') return showGuide();
    const form = new FormData(lookForm);
    change({
      look: {
        shape: form.get('shape') as Look['shape'],
        transition: form.get('transition') as Look['transition'],
        feel: form.get('feel') as Look['feel'],
        impact: form.has('impact'),
        rgb: form.has('rgb'),
        keepTasteful: form.has('keepTasteful'),
      },
    });
  });
  addEventListener('keydown', (event) => {
    if (!loaded || document.querySelector('dialog[open]')) return;
    const isUndo = event.key.toLowerCase() === 'z' && (event.ctrlKey || event.metaKey);
    if (isUndo) {
      event.preventDefault();
      if (event.shiftKey) history.redo();
      else history.undo();
      refresh();
    } else if (event.key === ' ' && event.target === document.body) {
      event.preventDefault();
      playButton.click();
    }
  });
  const fullscreen = find<HTMLButtonElement>('fullscreen');
  // iPhones only allow video elements to go full screen, so hide a button that would do nothing.
  if (!document.fullscreenEnabled) fullscreen.remove();
  fullscreen.addEventListener('click', () => void stage.requestFullscreen());

  const clock = find('clock');
  const overture = find<HTMLCanvasElement>('overture');
  let overtureWidth = 0;
  const drawFrame = (): void => {
    requestAnimationFrame(drawFrame);
    if (!loaded) {
      if (overture.clientWidth !== overtureWidth) {
        overtureWidth = overture.clientWidth;
        drawOverture(overture);
      }
      return;
    }
    if (exporter.isBusy) return;
    const { start, end } = history.present.range;
    if (player.playing && player.time >= stopAt) {
      const isEnd = stopAt >= end;
      player.pause();
      if (isEnd) player.seek(start);
      stopAt = end;
    }
    const { time } = player;
    view?.draw(time, player.playing);
    if (lane.clientWidth) drawRhythmLane(lane, loaded.analysis, time);
    if (strip.clientWidth !== stripWidth) paintStrip();
    playhead.style.transform = `translateX(${((time - start) / (end - start)) * stripWidth}px)`;
    seek.value = String(time);
    const words = `${formatTime(time - start)} of ${formatTime(end - start)}`;
    if (clock.textContent !== words) {
      clock.textContent = words;
      seek.setAttribute('aria-valuetext', words);
    }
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
