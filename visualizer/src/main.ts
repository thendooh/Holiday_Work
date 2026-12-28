import '@fontsource-variable/archivo/wdth.css';
import './style.css';
import { loadDemoSong } from '../../src/demo/loadDemoSong';
import {
  loadSong,
  UnreadableAudioError,
  type LoadedSong,
} from '../../src/engine/audio/browser/loadSong';
import { feelAt } from '../../src/engine/timeline/beatClock';
import { find } from '../../src/ui/format';
import { Player } from '../../src/ui/player';
import { blendScenes, Glow, toBlended, type BlendedScene, type Mood } from './glow';
import { LiveFeel } from './liveFeel';
import { SCENES } from './scenes';
import { canHearTabs, hearTab, TabSoundError } from './tabSound';
import { WaveHistory } from './waveHistory';

const MELT_SECONDS = 5;
/** Without a drop to do it, the scene moves on by itself after this many beats. */
const BEATS_PER_SCENE = 64;
const REST_AFTER_MS = 2600;
/** The same for live music, where nobody counts the beats. */
const SECONDS_PER_LIVE_SCENE = 32;
/** A pause between songs is normal. Silence longer than this needs explaining. */
const SILENCE_NEEDS_WORDS = 6;

const canvas = find<HTMLCanvasElement>('sky');
const intro = find('intro');
const status = find('status');
const playButton = find<HTMLButtonElement>('play');
const listenButton = find<HTMLButtonElement>('listen');
const sceneButton = find('scene');
const say = (message: string): void => void (status.textContent = message);

let analyser!: AnalyserNode;
const player = new Player(
  () => (playButton.textContent = player.playing ? 'Pause' : 'Play'),
  (context) => {
    analyser = new AnalyserNode(context, { fftSize: 2048, smoothingTimeConstant: 0.5 });
    analyser.connect(context.destination);
    return analyser;
  },
);
const sound = new Float32Array(analyser.fftSize);
const pitches = new Float32Array(analyser.frequencyBinCount);
const wave = new WaveHistory();
const mood: Mood = { beat: 0, sparkle: 0, drop: 0, tension: 0, energy: 0 };

/** Hears another tab. It leads nowhere, because that tab already plays through the speakers. */
interface Listening {
  stream: MediaStream;
  source: MediaStreamAudioSourceNode;
  /** Quick and unsmoothed, for noticing drums. */
  ear: AnalyserNode;
  spectrum: Float32Array<ArrayBuffer>;
  /** The full waveform, for the ribbons. */
  view: AnalyserNode;
  feel: LiveFeel;
  silentFor: number;
  sceneFor: number;
}
let listening: Listening | null = null;

let song: LoadedSong | null = null;
let latest = 0;
let current = 0;
let from: BlendedScene = toBlended(SCENES[0]);
let melted = 1;
let sceneBeat = 0;
let lastDrop = -1;

function nextScene(): void {
  from = blended();
  current = (current + 1) % SCENES.length;
  melted = 0;
}
const blended = (): BlendedScene =>
  blendScenes(from, toBlended(SCENES[current]), melted * melted * (3 - 2 * melted));

async function open(label: string, load: () => Promise<LoadedSong>): Promise<void> {
  const request = ++latest;
  stopListening();
  say(`Listening to ${label}`);
  try {
    const loaded = await load();
    if (request !== latest) return;
    song = loaded;
    player.load(loaded.audio);
    sceneBeat = 0;
    lastDrop = -1;
    intro.hidden = true;
    playButton.hidden = false;
    await player.play(0);
    say(loaded.name);
  } catch (error) {
    if (request !== latest) return;
    say(
      error instanceof UnreadableAudioError
        ? 'This browser can’t read that file. Try an MP3, WAV or M4A.'
        : 'Something went wrong while listening to that song. Try it again, or try another one.',
    );
  }
}

async function listenToTab(): Promise<void> {
  const request = ++latest;
  void player.context.resume();
  try {
    const stream = await hearTab();
    if (request !== latest) return stream.getTracks().forEach((track) => track.stop());
    player.pause();
    const { context } = player;
    const source = context.createMediaStreamSource(stream);
    const ear = new AnalyserNode(context, { fftSize: 1024, smoothingTimeConstant: 0 });
    const view = new AnalyserNode(context, { fftSize: sound.length });
    source.connect(ear);
    source.connect(view);
    listening = {
      stream,
      source,
      ear,
      spectrum: new Float32Array(ear.frequencyBinCount),
      view,
      feel: new LiveFeel(),
      silentFor: 0,
      sceneFor: 0,
    };
    stream.getAudioTracks()[0].addEventListener('ended', () => {
      if (listening?.stream !== stream) return;
      stopListening();
      say('That tab stopped sharing its sound.');
    });
    intro.hidden = true;
    playButton.hidden = true;
    listenButton.textContent = 'Stop listening';
    say('Listening to your tab');
  } catch (error) {
    if (request !== latest) return;
    const hadNoSound = error instanceof TabSoundError && error.problem === 'no-sound';
    say(
      hadNoSound
        ? 'That came without sound. Choose a tab, and switch on sharing its audio.'
        : 'No tab was shared.',
    );
  }
}

function stopListening(): void {
  if (!listening) return;
  listening.source.disconnect();
  listening.stream.getTracks().forEach((track) => track.stop());
  listening = null;
  listenButton.textContent = 'Listen to a tab';
  playButton.hidden = !song;
  say('');
}

listenButton.hidden = !canHearTabs();
listenButton.addEventListener('click', () => {
  if (listening) stopListening();
  else void listenToTab();
});

const file = find<HTMLInputElement>('file');
file.addEventListener('change', () => {
  const chosen = file.files?.[0];
  if (chosen) void open(chosen.name, () => loadSong(player.context, chosen));
  file.value = '';
});
find('demo').addEventListener('click', () => {
  void open('the demo song', () => loadDemoSong(player.context));
});
playButton.addEventListener('click', () => {
  if (player.playing) player.pause();
  else void player.play();
});
sceneButton.addEventListener('click', () => {
  nextScene();
  say(SCENES[current].name);
});
const fullscreen = find('fullscreen');
if (!document.fullscreenEnabled) fullscreen.remove();
fullscreen.addEventListener('click', () => {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen();
});

let restTimer = 0;
function wake(): void {
  document.body.classList.remove('resting');
  clearTimeout(restTimer);
  restTimer = window.setTimeout(() => {
    if (player.playing || listening) document.body.classList.add('resting');
    else wake();
  }, REST_AFTER_MS);
}
for (const event of ['pointermove', 'pointerdown', 'keydown'] as const) {
  addEventListener(event, wake);
}
wake();

/** With no music, a slow swell keeps the ribbons alive. */
function dream(seconds: number): void {
  for (let i = 0; i < sound.length; i++) {
    const u = i / sound.length;
    sound[i] =
      0.1 * Math.sin(u * 19 + seconds * 0.9) * (0.6 + 0.4 * Math.sin(seconds * 0.4)) +
      0.05 * Math.sin(u * 41 - seconds * 1.3) +
      0.02 * Math.sin(u * 97 + seconds * 2.1);
  }
}

/** Average loudness between two pitches, 0..1. */
function loudness(fromHz: number, toHz: number): number {
  const binHz = analyser.context.sampleRate / analyser.fftSize;
  const low = Math.floor(fromHz / binHz);
  const high = Math.ceil(toHz / binHz);
  let sum = 0;
  // The analyser reports silence as -Infinity.
  for (let bin = low; bin <= high; bin++) sum += Math.max(-100, pitches[bin]);
  return Math.min(1, Math.max(0, (sum / (high - low + 1) + 85) / 60));
}

/** Rises quickly and sinks slowly, like something with weight. */
const ease = (now: number, target: number, dt: number, rise = 0.06, fall = 0.42): number =>
  now + (target - now) * (1 - Math.exp(-dt / (target > now ? rise : fall)));

/** Moves the picture to the sound of another tab. Returns false while there is none. */
function followTab(tab: Listening, dt: number, elapsed: number): boolean {
  tab.ear.getFloatFrequencyData(tab.spectrum);
  tab.view.getFloatTimeDomainData(sound);
  const binHz = tab.ear.context.sampleRate / tab.ear.fftSize;
  const feel = tab.feel.hear(tab.spectrum, binHz, elapsed);
  const wasQuiet = tab.silentFor > SILENCE_NEEDS_WORDS;
  tab.silentFor = feel.isSilent ? tab.silentFor + elapsed : 0;
  const isQuiet = tab.silentFor > SILENCE_NEEDS_WORDS;
  if (isQuiet && !wasQuiet) {
    say('That tab is silent. Press play there. If it is playing, its sound is protected.');
    wake();
  } else if (wasQuiet && !isQuiet) say('Listening to your tab');
  if (feel.isSilent) return false;

  mood.beat = ease(mood.beat, Math.min(1, 0.95 * feel.kick + 0.15 * feel.energy), dt);
  mood.sparkle = ease(mood.sparkle, Math.min(1, 0.7 * feel.snare + 0.3 * feel.energy), dt);
  mood.energy = ease(mood.energy, feel.energy, dt, 0.5, 1);
  mood.tension = ease(mood.tension, 0, dt);
  mood.drop = ease(mood.drop, feel.drop, dt, 0.05, 0.9);
  tab.sceneFor += elapsed;
  if (feel.drop === 1 || tab.sceneFor > SECONDS_PER_LIVE_SCENE) {
    nextScene();
    tab.sceneFor = 0;
  }
  return true;
}

let glow: Glow | null = null;
try {
  glow = new Glow(canvas);
} catch {
  say('Afterglow needs a newer browser or graphics chip than this one.');
}

/** People who ask their device for less motion get a slow drift, without the pulses. */
const lessMotion = matchMedia('(prefers-reduced-motion: reduce)');

let last = performance.now();
function drawFrame(now: number): void {
  requestAnimationFrame(drawFrame);
  const elapsed = Math.max(0.001, (now - last) / 1000);
  // The picture never leaps, even after a pause. Live music does not wait, so it gets real time.
  const dt = Math.min(0.05, elapsed);
  last = now;
  if (listening && followTab(listening, dt, Math.min(1, elapsed))) {
    // The tab moved the picture.
  } else if (song && player.playing) {
    analyser.getFloatTimeDomainData(sound);
    analyser.getFloatFrequencyData(pitches);
    const feel = feelAt(song.analysis, player.time);
    mood.beat = ease(mood.beat, 0.6 * feel.kick + 0.45 * loudness(35, 160), dt);
    mood.sparkle = ease(mood.sparkle, 0.6 * loudness(5000, 11000) + 0.5 * feel.snare, dt);
    mood.energy = ease(mood.energy, feel.energy, dt, 0.5, 1);
    mood.tension = ease(mood.tension, feel.tension, dt, 0.3, 0.12);
    mood.drop = ease(mood.drop, feel.drop, dt, 0.05, 0.9);
    // The best moment for a new world is the drop itself.
    const dropped = song.analysis.drops.findLast(({ time }) => time <= player.time)?.time ?? -1;
    if (dropped > lastDrop || feel.beatIndex - sceneBeat >= BEATS_PER_SCENE) {
      nextScene();
      sceneBeat = feel.beatIndex;
    }
    lastDrop = dropped;
  } else {
    dream(now / 1000);
    mood.beat = ease(mood.beat, 0.18 + 0.1 * Math.sin(now / 1900), dt, 0.8, 0.8);
    mood.sparkle = ease(mood.sparkle, 0.2, dt);
    mood.energy = ease(mood.energy, 0.25, dt, 1, 1);
    mood.tension = ease(mood.tension, 0, dt);
    mood.drop = ease(mood.drop, 0, dt);
  }
  wave.push(sound, dt);
  melted = Math.min(1, melted + dt / MELT_SECONDS);
  const calm = { ...mood, beat: 0.2, sparkle: 0.2, drop: 0, tension: 0 };
  glow?.draw(blended(), wave, lessMotion.matches ? calm : mood, dt);
}
requestAnimationFrame(drawFrame);
