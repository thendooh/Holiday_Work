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
- **The drawn demo clips are only stand-ins.** Tune every effect for real camera footage.
- **Skin stays natural.** No effect may bleach, muddy, tint or flatten a face. `picture.spec.ts` checks all ten Monk Skin Tone shades, in light and shade, beside a dark or bright background, with "Keep it tasteful" on and off.
- **TikTok first.** 9:16 at 1080 × 1920 is the default. The safe-zone guide lies over the preview as a separate element and is never painted into a frame, so it cannot be exported.

### 2. Private, and provably so

People add videos, photos and music from their own lives.

- **Nothing leaves the device.** No backend, telemetry, CDN, remote font or external script.
- **The browser enforces it.** Production builds carry a strict Content Security Policy (`vite.config.ts`) with `connect-src 'none'`.
- **The code may not even try.** Lint rejects `fetch`, sockets, beacons and WebRTC in `src/`. This matters because a policy cannot block WebRTC in today's browsers.
- **Tests prove it.** `privacy.spec.ts` records all traffic through the whole journey, and tries nine ways to reach a real outside server. Every new way to add, edit or export media must join that journey.
- **Nothing lingers.** "Clear project" wipes everything in one click. Object URLs are revoked as soon as a clip is removed or replaced. Nothing is stored unless the person asks.
- **Exports carry no history.** An exported file contains no location, device, date or file name from the originals.

**What this cannot cover:** browser extensions, the device itself, and what TikTok does after a video is posted. Whoever hosts the app can see that a page was opened, but never what was made with it.

## The four steps

1. **Pick the vibe.** Choose a song. PulseCut suggests the best 15 to 30 seconds.
2. **Add your moments.** Clips and photos, any shape.
3. **Magic sync.** One tap builds the edit. "Pin the moment" puts the laugh, jump or splash right on the beat.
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
- `src/engine/timeline/`: decides what happens when. Pure. Today: `beatClock.ts`, the feel of the music at any instant. Later: auto-edit, pin math, project state.
- `src/engine/render/`: draws it. `renderer.ts` is the only file that touches the graphics chip for edits.
- `src/ui/`: the app around the engine.
- `src/demo/`: a small synth. It is both the demo soundtrack and the ground truth for tests.
- `src/breakroom/`: side projects made during breaks. Nothing outside may depend on them except the page that shows them.

Dependencies point inward: `ui` → `render` → `timeline` → `audio`. The pure parts are compiled **without DOM types** (`tsconfig.pure.json`), so breaking this rule is a compile error.

## How the rhythm engine thinks

1. **Attacks.** Each frame (11.6 ms) is compared with the one just before it, in log loudness, in three bands: kick, snare and hat range. Everything is relative to the song's own level, so mastering volume does not matter.
2. **Tempo.** The song is compared with itself, shifted. Beats, half-bars and bars that repeat reveal the tempo. A mild preference for about 118 bpm settles ties.
3. **Grid.** A flexible tracker follows the beat. If one fixed tempo explains the song nearly as well, the fixed grid wins, because it is exact. If attacks drift around it, the beats bend to follow the drummer.
4. **Drums decide the "one-and".** Loud bass and hats often play between beats. Recognized kicks and snares settle which pulse is the real beat, and whether the speed was read double or half.
5. **Kick or snare.** A snare still rings 35 ms after it starts; a hat does not. That one fact separates them.
6. **Drop.** Three things together: bass steps up sharply, stays up, and tension rose beforehand.

## Technical decisions

| Decision                                        | Why                                                                                           |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Analyze the same decoded buffer that is played  | MP3 encoders pad the start of a file. Decoding twice in different ways could shift every cut. |
| The audio clock is the only clock               | Timers drift. Visual state is a pure function of `AudioContext` time, less the output delay.  |
| `feelAt(song, time)` keeps no state             | Preview, seeking and export get identical frames.                                             |
| Analysis runs in a worker at 22,050 Hz mono     | The page stays smooth, and all the drums are still there.                                     |
| Song analysis is plain JSON                     | It can be saved with a project and compared in tests.                                         |
| No runtime dependencies beyond one bundled font | Works offline, and nothing to break in five years.                                            |
| TypeScript 6, not 7                             | typescript-eslint does not support 7 yet.                                                     |

### Open question for Milestone 5

`MediaRecorder` records in real time: a 30-second edit takes 30 seconds to export, and a slow phone may drop frames. WebCodecs can export frame by frame without that risk where browsers support it. Because frames are a pure function of time, we can choose late. Decide at the Milestone 5 design review.

## Design system

Home movies at dusk, not a nightclub. Calm surroundings; the music and the footage bring the color.

| Token                  | Value                 | Use                                                                       |
| ---------------------- | --------------------- | ------------------------------------------------------------------------- |
| `--dusk`               | `#1b1a2e`             | Page                                                                      |
| `--dusk-raised`        | `#2a2842`             | Quiet buttons                                                             |
| `--ink` / `--ink-soft` | `#f4f1fb` / `#b9b4d3` | Text / supporting text                                                    |
| `--kick`               | `#ff9166`             | Heavy hit, drawn as a **tall bar**                                        |
| `--snare`              | `#74d3ea`             | Snap, drawn as a **diamond**                                              |
| `--pulse`              | `#9d97c0`             | Steady beat, drawn as a **dot**                                           |
| `--drop`               | `#ffdf7e`             | Drops, drawn as an opening **wedge**; also the one main action per screen |

- **Type:** Gabarito, bundled. Sentence case everywhere.
- **Never color alone:** every kind of hit has its own shape.
- **Words:** say "heavy hit", "snap" and "drop", not "transient", "onset" or "downbeat". Every hint is one sentence.
- **Touch targets:** at least 44 px.
- **Motion:** respects "reduce motion". No full-screen strobing: beats change size and shape, not the brightness of the whole screen.
