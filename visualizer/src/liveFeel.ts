/** What live music feels like right now. Everything is 0..1. */
export interface LiveMoment {
  /** These jump up on a hit and then ring out. */
  kick: number;
  snare: number;
  drop: number;
  energy: number;
  isSilent: boolean;
}

const LOW = [35, 150] as const; // kick, bass
const SNAP = [1500, 6000] as const; // snare, clap
/** Seconds for a hit to fade to about a third. The same as for songs heard in advance. */
const DECAY = { kick: 0.16, snare: 0.11, drop: 0.9 };

/** A whole signal quieter than this, in dB, is silence. Even a tab at 1% volume is louder. */
const SILENCE = -90;
/** Seconds between listens, at least. Just under one frame of a 60 Hz screen. */
const LISTEN_EVERY = 0.0155;
/** An attack is measured against the sound this many seconds ago. */
const ATTACK = 0.035;
/**
 * An attack must be this strong next to the usual drum of its kind. Low enough that no drum is
 * missed. Bass notes and hats slip through too, but `hear` gives them only a soft pulse.
 */
const SHARE_OF_USUAL = 0.5;
/** And this strong next to the loudest its band has been, so stray notes in quiet parts pass by. */
const SHARE_OF_LOUDEST = 0.2;
/** A hit takes this many seconds to arrive in full. It shows at once, then grows to its size. */
const ARRIVAL = 0.05;
/** No drummer needs the same drum again sooner. */
const REST = 0.16;
/** Unless it is this much stronger: a kick right after a bass note must still land. */
const BREAKS_THROUGH = 1.2;

/** At a drop the bass goes away and comes back, this many dB above the seconds before. */
const DROP_JUMP = 9;
/** Long enough to tell a groove arriving from one stray thump. The price is a slightly late drop. */
const DROP_PROOF = 0.3;
/** Drops are special. Anything sooner is the same one still going. */
const DROP_REST = 12;
/** Bass this many dB louder than any before it is arriving for the first time, not coming back. */
const FIRST_TIME = 9;

/** Full-sounding music has about this much less in each band than in the whole, in dB. */
const FULLNESS = [
  { band: LOW, below: 6, weight: 0.4 },
  { band: SNAP, below: 25, weight: 0.35 },
  { band: [6000, 12000] as const, below: 25, weight: 0.25 },
];
/** A band this many dB under its loudest adds nothing to the energy. */
const RANGE = 20;
/** Loudest levels are forgotten at this many dB a second, so a new song gets a fresh start. */
const FORGET = 0.1;

/** Loudness of one band over the last few seconds, however fast frames arrive. */
class Trail {
  #points: { age: number; power: number; dt: number }[] = [];

  add(power: number, dt: number, keep: number): void {
    for (const point of this.#points) point.age += dt;
    this.#points.push({ age: 0, power, dt });
    while (this.#points[0].age > keep) this.#points.shift();
  }

  /** Average loudness in dB between two ages, in seconds. */
  level(from: number, to: number): number {
    let sum = 0;
    let time = 0;
    for (const { age, power, dt } of this.#points) {
      if (age < from || age > to) continue;
      sum += power * dt;
      time += dt;
    }
    return time ? toDecibels(sum / time) : SILENCE;
  }
}
const toDecibels = (power: number): number => Math.max(SILENCE, 10 * Math.log10(power));

/** Notices one kind of drum. */
class Drum {
  value = 0;
  #usual = 0;
  #loudest = 0;
  #rest = 0;
  /** Seconds left in which the current hit may still get louder. */
  #arriving = 0;
  #peak = 0;
  #past: { age: number; bins: Float32Array }[] = [];

  constructor(
    private readonly band: readonly [number, number],
    private readonly decay: number,
    /** How many neighbouring pitches to hear as one. */
    private readonly grain: number,
  ) {}

  hear(spectrum: Float32Array, binHz: number, dt: number): void {
    const [from, to] = this.band;
    const first = Math.max(1, Math.floor(from / binHz));
    const groups = Math.ceil((Math.ceil(to / binHz) + 1 - first) / this.grain);
    const bins = Float32Array.from({ length: groups }, (_, i) =>
      Math.sqrt(sumOf(spectrum, first + i * this.grain, first + (i + 1) * this.grain) / this.grain),
    );
    for (const moment of this.#past) moment.age += dt;
    while (this.#past.length > 1 && this.#past[1].age >= ATTACK) this.#past.shift();
    const old = this.#past[0]?.bins ?? bins;
    this.#past.push({ age: 0, bins });

    let rise = 0;
    let level = 0;
    for (let i = 0; i < bins.length; i++) {
      // Comparing with the loudest neighbour stops slides and vibrato looking like attacks.
      const before = Math.max(old[i], old[i - 1] ?? 0, old[i + 1] ?? 0);
      rise += Math.max(0, bins[i] - before);
      level += bins[i];
    }
    this.value *= Math.exp(-dt / this.decay);
    this.#rest -= dt;
    this.#usual *= Math.exp(-dt / 8);
    this.#loudest = Math.max(level, this.#loudest * Math.exp(-dt / 30));
    if (this.#arriving > 0) {
      this.#peak = Math.max(this.#peak, rise);
      this.#arriving -= dt;
    } else {
      const enough = Math.max(this.#usual * SHARE_OF_USUAL, this.#loudest * SHARE_OF_LOUDEST);
      const isBlocked = this.#rest > 0 && rise < this.#peak * BREAKS_THROUGH;
      if (isBlocked || rise <= enough || rise < 10 ** (SILENCE / 20)) return;
      this.#rest = REST;
      this.#arriving = ARRIVAL;
      this.#peak = rise;
    }
    // Steeper than a straight line, so a drum hits and a bass note only nudges.
    const strength = Math.min(1, 0.9 * (this.#peak / Math.max(this.#usual, 1e-9)) ** 2);
    this.value = Math.max(this.value, strength);
    // Strong hits set the standard. Weaker ones lower it only slowly, or bass notes would creep in.
    if (this.#arriving <= 0) {
      this.#usual += (this.#peak - this.#usual) * (this.#peak > this.#usual ? 0.5 : 0.15);
    }
  }
}

/**
 * Feels music as it plays, with no idea what comes next. It can follow drums and loudness, and
 * notice a drop once it has landed. It cannot see one coming, the way `analyzeSong` can.
 */
export class LiveFeel {
  readonly #kick = new Drum(LOW, DECAY.kick, 1);
  /** A snare is noise. Its single pitches flicker at random, but broad groups of them hold still. */
  readonly #snare = new Drum(SNAP, DECAY.snare, 26);
  readonly #bass = new Trail();
  readonly #bands = FULLNESS.map(() => ({ power: 0, loudest: SILENCE }));
  #drop = 0;
  #dropRest = 0;
  /** The fullest bass so far. */
  #groove = SILENCE;
  #loudest = SILENCE;

  #waited = 0;
  #moment: LiveMoment = { kick: 0, snare: 0, drop: 0, energy: 0, isSilent: true };

  /** `spectrum` is in dB, as an AnalyserNode without smoothing gives it. */
  hear(spectrum: Float32Array, binHz: number, dt: number): LiveMoment {
    this.#waited += dt;
    // The same on every screen: listening more often only hears more flicker.
    if (this.#waited < LISTEN_EVERY) return this.#moment;
    this.#moment = this.#listen(spectrum, binHz, this.#waited);
    this.#waited = 0;
    return this.#moment;
  }

  #listen(spectrum: Float32Array, binHz: number, dt: number): LiveMoment {
    this.#kick.hear(spectrum, binHz, dt);
    this.#snare.hear(spectrum, binHz, dt);
    const loudness = toDecibels(powerOf(spectrum, binHz, [30, 12000]));
    const isSilent = loudness <= SILENCE;
    this.#listenForDrop(powerOf(spectrum, binHz, LOW), dt);
    return {
      kick: this.#kick.value,
      snare: this.#snare.value,
      drop: this.#drop,
      energy: isSilent ? 0 : this.#energy(spectrum, binHz, loudness, dt),
      isSilent,
    };
  }

  #listenForDrop(power: number, dt: number): void {
    this.#bass.add(power, dt, 4);
    this.#drop *= Math.exp(-dt / DECAY.drop);
    this.#dropRest -= dt;
    this.#groove = Math.max(this.#bass.level(1, 3), this.#groove - FORGET * dt);
    const bass = this.#bass.level(0, DROP_PROOF);
    const isBack = bass - this.#bass.level(DROP_PROOF + 0.1, 3) > DROP_JUMP;
    if (!isBack || this.#dropRest > 0) return;
    const isFirstTime = bass - this.#groove > FIRST_TIME;
    if (!isFirstTime) this.#drop = 1;
    this.#dropRest = isFirstTime ? 4 : DROP_REST;
  }

  /** How full the music sounds, next to the fullest it has been. Volume makes no difference. */
  #energy(spectrum: Float32Array, binHz: number, loudness: number, dt: number): number {
    const slowly = 1 - Math.exp(-dt / 0.6);
    this.#loudest = Math.max(loudness, this.#loudest - FORGET * dt);
    return FULLNESS.reduce((energy, { band, below, weight }, i) => {
      const heard = this.#bands[i];
      heard.power += (powerOf(spectrum, binHz, band) - heard.power) * slowly;
      const now = toDecibels(heard.power);
      heard.loudest = Math.max(now, heard.loudest - FORGET * dt, this.#loudest - below - 10);
      const share = 1 + (now - heard.loudest) / RANGE;
      return energy + weight * Math.min(1, Math.max(0, share));
    }, 0);
  }
}

function powerOf(
  spectrum: Float32Array,
  binHz: number,
  [from, to]: readonly [number, number],
): number {
  return sumOf(spectrum, Math.floor(from / binHz), Math.ceil(to / binHz) + 1);
}

/** Power in some bins of a spectrum in dB, up to but not including `end`. */
function sumOf(spectrum: Float32Array, start: number, end: number): number {
  let sum = 0;
  for (let i = start; i < Math.min(end, spectrum.length); i++) sum += 10 ** (spectrum[i] / 10);
  return sum;
}
