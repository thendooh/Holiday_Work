# PulseCut: project guide

## Vision

Anime edits have a kick that home videos don't: cuts that land on the beat, whip transitions, speed ramps that melt into a hit. PulseCut brings that to real-life clips and photos.

It is for someone who is **new to editing and does not feel rhythm naturally**. So the product is not a timeline with better tools. It is software that hears the music, does the timing, and shows its work.

**It succeeds if** a first-time user drops in a song and some phone clips and gets an edit they are proud to post, without learning a single editing term.

**It fails if** it needs a tutorial, if cuts land even slightly off the beat, if effects make real people look bad, or if anyone's footage leaves their device.

## Invariants

The owner set these on 23 December 2026. They are permanent. No feature, deadline or refactor may weaken them, and only the owner can change them.

### 1. Real-life polish, never cartoonish

Edits are made for TikTok from real phone footage. They must look clean, cinematic and modern.

- **Restrained by default.** Shake, flash, zoom and mirrored edges are felt more than seen. The color split is off until chosen, and default edits never spin. The exact limits are in `impact.ts`, and `frame.test.ts` enforces them.
- **Everything on screen is real footage.** The samples and the opening film are camera footage of real people and places. No drawn scenes, mascots, toy shapes or bleeps. Tune every effect for real camera footage.
- **Skin stays natural.** No effect may bleach, muddy, tint or flatten a face. `picture.spec.ts` checks all ten Monk Skin Tone shades, in light and shade, beside a dark or bright background, with "Keep it tasteful" on and off.
- **TikTok first.** 9:16 at 1080 × 1920 is the default. The safe-zone guide lies over the preview as a separate element and is never painted into a frame, so it cannot be exported.

### 2. Private, and provably so

People add videos, photos and music from their own lives.

- **Nothing leaves the device.** No backend, telemetry, CDN, remote font or external script.
- **The browser enforces it.** Production builds carry a strict Content Security Policy (`vite.config.ts`) with `connect-src 'none'`.
- **The code may not even try.** Lint rejects `fetch`, sockets, beacons and WebRTC in `src/` and `visualizer/`. This matters because a policy cannot block WebRTC in today's browsers.
- **Tests prove it.** `privacy.spec.ts` records all traffic through the whole journey, and tries nine ways to reach a real outside server. Every new way to add, edit or export media must join that journey.
- **Nothing lingers.** "Clear project" wipes everything in one click. Object URLs are revoked as soon as a clip is removed or replaced. Nothing is stored unless the person asks.
- **Exports carry no history.** An exported file contains no location, device, date or file name from the originals. The file does record when the export itself was made, as nearly all video files do.

**What this cannot cover:** browser extensions, the device itself, and what TikTok does after a video is posted. Whoever hosts the app can see that a page was opened, but never what was made with it.

## The four steps

1. **Pick the vibe.** Choose a song. PulseCut suggests the best 15 to 30 seconds.
2. **Your clips.** Clips and photos, any shape.
3. **The edit.** Built for them the moment there is a song. "Pin the moment" puts the laugh, jump or splash right on the beat.
4. **Export.** A finished video, made on the device.

## Architecture

Data flows one way: song and clips → analysis → timeline → frames → screen or file.

- `src/engine/audio/`: hears the music. Pure functions from samples to a `SongAnalysis`.
  - `features.ts` turns sound into curves (attacks per frequency band, power, tone color)
  - `tempo.ts` finds the beat
  - `hits.ts` tells kicks from snares
  - `structure.ts` finds build-ups, drops and bar lines
  - `highlights.ts` picks the best parts
  - `analyzeSong.ts` runs them in order
  - `browser/` is the only part that touches Web Audio and workers
- `src/engine/timeline/`: decides what happens when. Pure.
  - `beatClock.ts` gives the feel of the music at any instant
  - `autoEdit.ts` plans the shots, casts the clips and picks transitions
  - `landing.ts` is the pin math: where to start a clip, and how its speed bends, so a moment lands on its beat
  - `clipSense.ts` finds lively moments and camera direction in tiny grey pictures of a clip
  - `frame.ts` describes one finished frame; `history.ts` is undo
- `src/engine/render/`: draws it. `renderer.ts` is the only file that touches the graphics chip for edits.
  - `clipLibrary.ts` owns every file and private link
  - `videoDecks.ts` keeps three video players in step with the song
  - `editPainter.ts` joins the two. Preview and export each have one
  - `exportEdit.ts` picks `buildEdit.ts` (frame by frame) or `recordEdit.ts` (live recording, the fallback)
- `src/ui/`: the app around the engine.
- `src/demo/`: the demo song and sample clips.
  - `synthTrack.ts` is a plain drum machine whose every hit is known: the ground truth for tests
  - `demoTrack.ts` is the song people hear, produced on the same bars
  - `footage/` holds the clips. **Read `footage/CREDITS.md` before adding or replacing any**
- `src/serviceWorker.js`: keeps a copy of the app itself for offline use, and nothing else.
- `visualizer/`: **Afterglow, a separate product** with its own page, build and design. It borrows the rhythm engine. PulseCut never imports from it.

Dependencies point inward: `ui` → `render` → `timeline` → `audio`. The pure parts are compiled **without DOM types** (`tsconfig.pure.json`), so breaking this rule is a compile error.

## How the rhythm engine thinks

1. **Attacks.** Each frame (11.6 ms) is compared with the one just before it, in log loudness, in three bands: kick, snare and hat range. Everything is relative to the song's own level, so mastering volume does not matter.
2. **Tempo.** The song is compared with itself, shifted. Beats, half-bars and bars that repeat reveal the tempo. A mild preference for about 118 bpm settles ties.
3. **Grid.** A flexible tracker follows the beat. If one fixed tempo explains the song nearly as well, the fixed grid wins, because it is exact. If attacks drift around it, the beats bend to follow the drummer.
4. **Drums decide the "one-and".** Loud bass and hats often play between beats. Recognized kicks and snares settle which pulse is the real beat, and whether the speed was read double or half.
5. **Kick or snare.** A snare still rings 35 ms after it starts; a hat does not. That one fact separates them.
6. **Drop.** Three things together: bass steps up sharply, stays up, and tension rose beforehand.

## Technical decisions

| Decision                                          | Why                                                                                           |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Analyze the same decoded buffer that is played    | MP3 encoders pad the start of a file. Decoding twice in different ways could shift every cut. |
| The audio clock is the only clock                 | Timers drift. Visual state is a pure function of `AudioContext` time, less the output delay.  |
| `feelAt(song, time)` keeps no state               | Preview, seeking and export get identical frames.                                             |
| Analysis runs in a worker at 22,050 Hz mono       | The page stays smooth, and all the drums are still there.                                     |
| Song analysis is plain JSON                       | It can be saved with a project and compared in tests.                                         |
| Two bundled dependencies: a font and `mediabunny` | Mediabunny writes MP4 files in plain JavaScript, with no network use and no WebAssembly.      |
| TypeScript 6, not 7                               | typescript-eslint does not support 7 yet.                                                     |

### Export: frame by frame first, live recording second

The brief asked for `captureStream()` and `MediaRecorder`. Measured on a finished file, that path put every cut about 90 ms late, dropped pictures on a slow machine, and opened with a moment of silence. The delay comes from inside the browser and differs between devices, so it cannot be tuned away.

`buildEdit.ts` uses WebCodecs instead. Each picture is stamped with its exact time in the song: cuts measured within 15 ms, which is half a frame at 30 fps, and no picture is ever dropped. Live recording remains for browsers that can only make H.264 with AAC that way.

## Design system: PulseCut

**The footage is the design.** The app is a grading room: dim, neutral and quiet, so that people's own pictures are the brightest and most colorful thing on screen. It should feel like a professional's tool that happens to be easy, never like a toy. The memorable thing is the **cut strip**: every shot as a strip of film, exactly as wide as it is long, under the music it was cut to.

The owner's review on 28 December 2026 was that the first version "seems childish". What caused it, and must not come back: drawn scenes as samples, a bleepy demo tune, coral, sky blue and yellow markings, shapes like flags and diamonds, round "?" buttons, wide heavy headings, and words like "magic".

| Token                            | Value                           | Use                                                 |
| -------------------------------- | ------------------------------- | --------------------------------------------------- |
| `--room`, `--well`               | `#1c1d1e`, `#111212`            | Page, and the dark surround of the picture          |
| `--panel`, `--control`, `--edge` | `#252628`, `#313335`, `#484b4e` | Lists, quiet buttons, pressed states                |
| `--ink`, `--ink-soft`            | `#f1f1ef`, `#a4a7aa`            | Text; ink also fills the one main action per screen |
| `--kick`, `--snare`, `--pulse`   | `#dededb`, `#85898d`, `#5c6064` | Heavy hit, snap, steady beat: **tall, short, tick** |
| `--drop`                         | `#e0b050`                       | The drop, and nothing else. The only accent         |

- **The first screen is a finished edit**, made in PulseCut. It shows what the product does before a word is read. People can pause it, and it waits for them if their device asks for less movement.
- **Type:** Archivo, bundled, at its normal width. Medium weight for the one big headline, small headings everywhere else. Sentence case.
- **Shape:** 3 px corners on controls. No cards, shadows, badges or decorative gradients. The only gradient keeps words readable over the film on phones.
- **Never color alone:** every kind of hit has its own height.
- **Settings explain themselves** in one visible sentence. No help buttons.
- **Words:** say "heavy hit", "snap" and "drop", not "transient", "onset" or "downbeat". Every hint is one sentence.
- **Touch targets:** at least 44 px.

## Design system: Afterglow

**Your music, as light and gas.** The picture is everything; controls are plain words that vanish when left alone.

- **Nebula:** real volume, lit from inside, with dust that casts shadows. Mostly dark, with a hot heart. Every scene sets two hues against each other, taken from real emission nebulas.
- **Ribbons:** the waveform line old media players had, woven from 64 strands, each a slightly older moment. Never bars. Never ghost copies of earlier frames.
- **Scenes melt.** Every property blends, so one place flies into the next, ideally on a drop.
- **Listening to a tab** (`liveFeel.ts`, `tabSound.ts`) follows music from another browser tab as it plays. It feels drums, fullness and drops, but cannot see a drop coming. The browser only offers sound together with a picture, so the picture is thrown away at once. Nothing is recorded, stored or sent.
- **No Spotify or Apple Music connector.** Neither gives apps the sound itself, Spotify forbids syncing its songs to video, and signing in would break invariant 2. Decided with the owner in December 2026.
- **Everything eases.** Light swells and sinks; it never strobes. "Reduce motion" removes the pulses.
