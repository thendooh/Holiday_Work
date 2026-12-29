# Roadmap

Each milestone ends with a passing `npm run verify`, a self-review, and a **design review with the owner** before the next one starts. On 23 December 2026 the owner waived the reviews for Milestones 2 to 5 and asked for the work to be finished.

## Milestone 1: The rhythm engine

- [x] 1.1 Project scaffold, strict types, lint, `verify`
- [x] 1.2 Synth that renders songs with exactly known timing
- [x] 1.3 Spectral features
- [x] 1.4 Tempo and beat tracking, including loose drummers
- [x] 1.5 Kick, snare and pulse labels
- [x] 1.6 Build-ups, drops and bar lines
- [x] 1.7 Best-parts finder
- [x] 1.8 Accuracy suite: 11 hard cases and 36 random songs
- [x] 1.9 Browser decoding and background analysis
- [x] 1.10 Rhythm view: see the beats scroll by while the song plays
- [x] 1.11 **Design review:** try three or more songs you love. Do the markers match what you hear? (owner: \"it's good\")

**Break:** [x] Media-player visualizer with three scenes

## Milestone 2: Motion and transitions

- [x] 2.1 Renderer where a frame depends only on (project, time)
- [x] 2.2 Mirror tile with feathered edges. Test: no empty pixel at any zoom, pan, spin or shake
- [x] 2.3 Motion feels: Snappy, Silky flow, Punchy bounce
- [x] 2.4 Transitions: hard cut, whip zoom, whip pan, spin, cross-zoom, with directional blur
- [x] 2.5 Speed curves that keep clip time continuous and never run backwards
- [x] 2.6 Impact effects: shake, warm flash, zoom pump, RGB pop, all under one "Keep it tasteful" limit
- [x] 2.7 Animated demo clips with a lifestyle feel
- [x] 2.8 Demo edit plays in sync with the demo song
- [ ] 2.8b Confirm 60 fps on a real computer and a real phone (the build machine has no graphics chip)
- [x] 2.10 Restrained defaults, with limits enforced by tests
- [x] 2.11 Skin protection across all ten Monk Skin Tone shades
- [x] 2.12 TikTok safe-zone guide, never part of the picture
- [x] 2.13 Content Security Policy, lint rule and zero-traffic tests
- [x] 2.14 "Clear project" button
- [x] 2.9 (waived by the owner) **Design review:** which transitions feel right on real life, and what is too much?

**Break:** [x] Nebula visualizer, replacing the bars and trails at the owner's request

## Milestone 3: Magic auto-edit and Pin the moment

- [x] 3.1 Project model and store, with undo
- [x] 3.2 Auto-edit: long holds when calm, quick cuts on the drop
- [x] 3.3 Transitions chosen so motion carries from one clip to the next
- [x] 3.4 Pin math: the chosen moment lands within one frame of its beat, for any clip length
- [x] 3.5 Slow down into the moment, then whip out
- [x] 3.6 Video playback locked to the audio clock, with a drift test
- [x] 3.8 Clip library that owns every object URL: revoked on remove, replace and clear, with a test that counts them
- [x] 3.9 Real video and photo upload joins the privacy journey test
- [ ] 3.10 Retune every effect on real phone footage, including faces in low light
- [x] 3.11 Auto-edit stays restrained: no spin or color split unless chosen
- [x] 3.7 (waived by the owner) **Design review:** is the first automatic edit something you would post?

**Break:** [x] Afterglow grew into its own product (below)

## Milestone 4: The four-step app

- [x] 4.1 The flow: vibe, moments, sync, export
- [x] 4.2 Clip and photo import, with thumbnails and clear errors
- [x] 4.3 Portrait and landscape together, in 9:16, 4:5 and 16:9
- [x] 4.4 Gentle 3D drift for photos
- [x] 4.5 Pin control: scrub, tap, done
- [x] 4.6 One-sentence hints
- [x] 4.7 Phone polish, keyboard and screen reader pass
- [x] 4.9 Safe-zone guide in the framing step, checked against TikTok's current app
- [x] 4.10 "Clear project" reachable from every step, and it removes clips and thumbnails
- [ ] 4.8 **Design review:** hand your phone to a friend and say nothing

**Break:** skipped, by the owner's wish to finish

## Milestone 5: Export and ship

- [x] 5.1 Decided: WebCodecs first, `MediaRecorder` as the fallback (see PROJECT.md)
- [x] 5.2 Export at 30 or 60 fps, MP4 where supported and WebM otherwise, with progress and cancel
- [x] 5.3 Test that the exported file's cuts land on the beat
- [x] 5.4 Installable and offline: manifest and service worker
- [ ] 5.5 Speed and memory profiling on a mid-range phone
- [ ] 5.6 Safari and Firefox pass
- [x] 5.8 Export joins the privacy journey test
- [x] 5.9 Test that an export made from a GPS-tagged photo and video contains no location, device, date or file name
- [x] 5.10 Test that the safe-zone guide never appears in an export
- [x] 5.11 The service worker keeps the same lockdown and caches only the app's own files
- [x] 5.12 Export at 1080 x 1920 by default
- [ ] 5.7 **Final design review**

## Milestone 6: Grown up

From the owner's review: "at the moment it just seems childish".

- [x] 6.1 Real camera footage for the samples, with its licence checked and credited
- [x] 6.2 An opening film made in PulseCut, in place of the diagram
- [x] 6.3 A properly produced demo song on the same exactly known bars
- [x] 6.4 One accent, film frames on the timeline, quieter type and controls, plainer words
- [x] 6.5 Videos play from the offline copy in browsers that ask for them in pieces
- [x] 6.6 **Design review with the owner:** "Looks grown up now"
- [ ] 6.7 Hear what the owner thinks of the demo song (they have not mentioned it)

## Afterglow: the visualizer

A separate product since 23 December 2026, by the owner's direction.

- [x] A.1 Its own page, build and tests in `visualizer/`
- [x] A.2 Volumetric nebula, lit from inside
- [x] A.3 Waveform ribbons in 3D: silk, halo, knot, spiral
- [x] A.4 High-dynamic-range light, glow and film response
- [x] A.5 Scenes that melt into each other on the drop
- [x] A.8 Listen to a tab: live drums, fullness and drops from another browser tab
- [ ] A.9 Try A.8 with Spotify and Apple Music on a real computer
- [ ] A.6 Check speed on a real laptop and phone
- [ ] A.7 **Design review with the owner**
