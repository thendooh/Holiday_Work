# Handoff journal

Newest first.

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
