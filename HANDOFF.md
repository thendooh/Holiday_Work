# Handoff journal

Newest first.

## The grown-up redesign (28 December 2026)

**State:** done. The owner's review: "Looks grown up now". They did not mention the demo song.

**Next:** real phones (5.5), then Safari and Firefox (5.6). Confirm the footage licence before any public launch.

- The owner said the app "seems childish". The causes and the rules that prevent them are in `PROJECT.md`, under the design system.
- **Eight real clips** replace the drawn ones. They come from Netflix's openly licensed "Chimera". `src/demo/footage/CREDITS.md` has the terms, and a warning: other copies of the same film carry a stricter licence.
- **The opening film is a real export** from the app: the demo song and samples, trimmed around the drop. Remake it if the look of edits changes.
- **The demo song** is now `demoTrack.ts`: 128 bpm house, about -14.7 LUFS. Nobody has listened to it yet. It was judged by measurements and by the rhythm engine.
- Steps are now called Song, Clips, Edit, Export. "Moments" and "Magic sync" are gone.
- Sample moments are chosen by eye. People's own clips still go through `clipSense.ts`.
- **Size:** the samples and film make the first visit a download of roughly 10 MB, most of it in the background.
- **Safari 17.3 and older** may not play the samples (VP9). They show small still pictures instead. People's own clips are not affected.

## Afterglow listens to other tabs (28 December 2026)

**State:** built, all checks passing. **Not tried with Spotify or Apple Music:** that needs a person who is signed in.

- The owner asked for connectors to both. They are not possible within the invariants (see `PROJECT.md`), so they chose this instead.
- `liveFeel.ts` is pure and tested against songs whose every drum is known. On 8 random songs it was not tuned on, it felt at least 95% of kicks in 7 and about 85% in the other, where bass notes sit on top of the kicks. Bass notes and hats give a soft pulse by design.
- **A drop needs bass that went away and came back.** Bass arriving for the first time is not called a drop, because it sounds the same as drums simply joining in.
- `listen.spec.ts` shares a real tab. It needs the full browser and an unmuted one; the test file says why.
- The button appears only in Chrome and Edge on a computer. Hosted previews block it as well.
- Listening uses real time, not picture time, so slow machines still hear correctly.

## Milestones 3, 4 and 5, a new design, and Afterglow (23 December 2026)

**State:** built, all checks passing. The owner waived design reviews and asked for the work to be finished, then gave new direction: the visualizer is a separate task and needs far higher quality, and the editor's design language needed work. Both are done and **neither has been seen by the owner yet**.

### What shipped

- **Own clips:** videos and photos, any shape, with thumbnails, removal, undo and plain errors
- **Magic auto-edit:** long holds when calm, a held breath before the drop, quick cuts after it. "Try another cut" gives a different one.
- **Pin the moment:** scrub, pin, and it plays the landing
- **Export:** 1080 x 1920 by default, 30 or 60 fps, progress, cancel, direct save
- **Installable and offline**
- **A new design language:** neutral grey, color only for the music, and the cut strip
- **Afterglow** in `visualizer/`: `npm run dev:visualizer`

### Decisions worth knowing

- **Export builds frame by frame** and only falls back to live recording. The brief asked for live recording, but the finished file had cuts about 90 ms late. Details in `PROJECT.md`.
- **Video players report their arrival too early.** `videoDecks.ts` trusts `requestVideoFrameCallback`, which names the picture really on screen.
- **Real clips are judged from 6 to 18 tiny pictures,** so a very short burst of action can be missed. That is what pinning is for.
- **The service worker may call `fetch`,** only for the app's own files. Lint covers everything else.
- **The privacy journey uses ten seconds of song.** A full-length export with every effect took longer than three minutes on the build machine. `journey.spec.ts` still exports a full-length video.
- **Export tests wait up to three minutes** because motion blur is slow without a graphics chip. That is patience, not a looser target.
- **`rhythm.spec.ts` no longer checks visualizer scenes** because PulseCut has none. `afterglow.spec.ts` does it for Afterglow.

### Measured

- Playing video, with its speed changing: typically 11 to 23 ms from where it should be, and about 12 ms at the moment itself
- Exported cuts against beats heard in the exported file: within 15 ms, at 30 fps

### Known rough edges

- **No real phone footage, faces, phone, Safari, Firefox, MP3, M4A or HEVC has been tried.** This is the biggest risk by far.
- **Frame rate is unproven on a real graphics chip,** for both apps. Both lower their sharpness by themselves when slow.
- **Exported sound is AAC where the browser can write it.** The test browser cannot, so AAC export is untested. It wrote H.264 with Opus.
- **Undo keeps removed clips in memory** (not their links) until "Clear project".
- **Auto-edit transitions follow camera movement** measured once per clip, at its liveliest moment.

### Next task

The owner's reaction to both apps, then ticket **3.10**: retune on real phone footage.

## Milestone 2: motion and transitions (23 December 2026)

**State:** built, all checks passing. Waiting for the owner's design review (ticket 2.9).

### What shipped

- `describeFrame(edit, song, time)` turns any moment into a plain description of the picture, and `Renderer` paints it with WebGL 2. Preview and export will share both.
- Nine transitions, three feels, speed curves, beat effects with a "Keep it tasteful" cap
- Mirrored edges that melt into soft color, so mismatched shapes never show black bars
- Six animated sample clips and a rule-based edit that cuts them to **any** song, with a "Try a look" panel
- Break project: a nebula visualizer. The owner asked for space clouds, and no bars or ghost trails.

### Decisions worth knowing

- **A transition keeps one speed across the cut.** In `FEELS`, `power / out` must equal `brake / in`. A test enforces it.
- **The flash scales a color, never adds white.** The first version washed out light skin, and the skin test caught it.
- **Two permanent invariants** were added at the owner's request: real-life polish, and nothing leaves the device. See `PROJECT.md`.
- **Effects are about half as strong as first built.** Shake is at most about 10 pixels at full size.
- **The safe-zone guide uses cautious middle values** (220 top, 480 bottom, 140 right, 60 left). TikTok publishes no fixed numbers for ordinary posts, and other guides disagree.
- **Flashes happen only on drops,** to avoid strobing.
- **Pixel tests run on the development server** (port 4180), because they import source files directly.

### Known rough edges

- **Frame rate is unproven on real hardware.** The build machine paints in software at about 12 fps. The preview lowers its sharpness by itself when a device is slow, but never raises it again until reload.
- **The skin tests use flat colors,** not photographs. Real faces need checking in Milestone 3.
- **Real footage is untested.** Everything so far uses drawn clips. Video decoding arrives in Milestone 3.
- **`buildDemoEdit` is a stand-in** for the real auto-edit in Milestone 3.
- **Reduced motion** calms the visualizer but not the edit, which only moves after pressing Play.
- Safari, Firefox and real phones are still untested.

### Next task

The owner's reaction to the transitions, then ticket **3.1**.

## Milestone 1: the rhythm engine (23 December 2026)

**State:** done. The owner's review: "it's good". They asked for nebula visuals in place of bars and trails, and gave no notes on particular songs.

### What shipped

- The rhythm engine: tempo, beats, bars, kicks, snares, build-ups, drops, best parts
- A page to try it on any song, with a scrolling lane that shows each kind of hit as its own shape
- Break project: a visualizer with three scenes (Bars and caps, Slow tide, Kick bloom)

### Accuracy, measured against exactly known songs

`npm run accuracy` prints the full tables.

- **Timing:** beats are typically 3 to 6 ms from the truth. One video frame at 30 fps is 33 ms.
- **Hand-written hard cases (11):** correct tempo and every drop on its exact beat, no false drops.
- **Random songs (36):** correct tempo and exact drop on all of them. Seeds 2024, 900 and 77 informed tuning; seed 31337 did not, and scored 12 of 12.
- **One real song** (Kevin MacLeod, "Vibe Ace", checked by hand, not in the repo): 130.0 bpm, a sensible backbeat, no drop. One minute of audio takes about 0.35 s to analyze on the development machine.

### Known rough edges

- **Synthetic tests flatter us.** Only one real song has been tried. Vocals, heavy mastering and live drums may expose new problems. This is the biggest open risk.
- **Drops need a build-up.** A chorus that simply gets louder is not called a drop. It can still be a best part.
- **Off-beat bass is sometimes labelled a heavy hit** when it is about as strong as the kick (worst random case: 81% kick score).
- **Four beats to a bar is assumed.** Waltzes get wrong bar lines, though the beats should still be right.
- **One overall tempo per song.** Small drift is followed; a sudden change to a new tempo is not.
- **Drifting recordings with no drums at the start** can be up to 40 ms out until the drums arrive. The "barely drifting live take" fixture has a lower beat target (0.90, not 0.95) for this reason.
- **Half or double speed** is a judgement call. The cut-off for slow readings (below 80 bpm) leans on that one real song.
- **Browsers:** tested only in Chromium, at desktop and phone sizes. Safari, Firefox and real phones are untested. The automated upload test uses WAV; MP3 and M4A depend on the browser's own decoder and have not been tried.

### Next task

Collect the owner's reactions to real songs. For each one that is wrong, add a fixture that copies what tripped it up, then fix it. After that, ticket **2.1**.
