# Working on PulseCut

This repository holds two products: **PulseCut**, the editor (`src/`), and **Afterglow**, the visualizer (`visualizer/`). Treat them as separate tasks.

Start every session by reading `HANDOFF.md`, then the next open ticket in `TASKS.md`. Read `PROJECT.md` before changing how something works.

## Commands

| Command                  | What it does                                                                             |
| ------------------------ | ---------------------------------------------------------------------------------------- |
| `npm run dev`            | Run the app locally                                                                      |
| `npm run dev:visualizer` | Run Afterglow, the separate visualizer                                                   |
| `npm run test`           | Unit and accuracy tests                                                                  |
| `npm run accuracy`       | The same accuracy checks, with a table of results per song                               |
| `npm run test:e2e`       | Desktop and phone browser tests, against the production build                            |
| `npm run verify`         | Everything: types, lint, tests, build, browser tests. **Must pass before every commit.** |
| `npm run format`         | Tidy formatting                                                                          |

On a new machine, run `npx playwright install chromium` once.

## Invariants (never weaken these)

The owner's two non-negotiables. Details are in `PROJECT.md`. If a task seems to need an exception, stop and ask the owner.

1. **Real-life polish, never cartoonish.** Subtle defaults tuned for phone footage. Skin tones stay natural from light to deep. 9:16 first.
2. **Nothing leaves the device.** No network calls, no loosening the Content Security Policy, no disabling the lint rule or `privacy.spec.ts`. New media features join the privacy journey test in the same commit.

## Rules

- **Test first.** Write the test, watch it fail for the right reason, then make it pass.
- **Never loosen a test to get green.** If a target is truly unfair, change it in the open: say why next to it, and list it in `HANDOFF.md`.
- **Tune on data, check on strangers.** After changing a threshold, run a random seed nobody has tuned on. Then try a real song.
- **Keep the engine pure.** No DOM, Web Audio, clocks or randomness in `src/engine/audio/*.ts` or `src/engine/timeline/`.
- **Time is in seconds**, as `number`, and comes from the audio clock.
- **Explain why, not what.** Any threshold gets a comment giving its reason.
- **Small commits** that each pass `npm run verify`.

## Rhythm of work

1. Build one milestone, ticket by ticket.
2. **Self-review.** Take desktop and phone screenshots, use the feature as a beginner would, and list what is wrong before anyone else can. Fix it.
3. **Design review with the owner.** Show the result, say what is rough, and ask for a reaction. **Do not start the next milestone until they answer.**
4. Update `TASKS.md` and `HANDOFF.md`, and commit.
5. **Take a break.** Between milestones, spend a little time on something playful. Keep it small, never let it block a milestone, and hold it to the same `verify`.

## Roles

One agent can wear several hats, but should wear one at a time. Whoever owns a folder has the last word on it.

### Project Coordinator

Owns the four documents and the milestone order. Runs design reviews and calls the breaks.

### DSP and Rhythm Agent

- **Owns:** `src/engine/audio/`, `src/engine/timeline/`, `src/demo/synthTrack.ts`
- **Cares about:** beats within a video frame, drops on the exact beat, auto-edit choices, pin math
- **Done when:** `npm run accuracy` shows no regressions, and a fresh random seed agrees

### Motion and Graphics Agent

- **Owns:** `src/engine/render/`
- **Cares about:** 60 fps, no black edges ever, natural skin tones, transitions that flow into each other, export
- **Done when:** a frame depends only on (project, time), and mid-transition screenshots look right

### UX and Craft Agent

- **Owns:** `src/ui/`, `index.html`, Demo Mode
- **Cares about:** a beginner never feeling lost, plain words, phones first, keyboard and screen reader use
- **Done when:** a first-timer could finish the flow without help, at 390 px wide

### QA and Harness Agent

- **Owns:** `tests/`, configuration, `npm run verify`
- **Cares about:** tests that can fail, zero console errors, fast feedback
- **Done when:** breaking the feature on purpose turns a test red
