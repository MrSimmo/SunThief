---
id: ST-001
title: Build Sunthief, an offline 3D endless runner
status: for-review
priority: P1
created: 2026-12-26
updated: 2026-12-26
depends_on: []
spec: –
adrs: [ADR-0001]
---

## Summary
A polished temple-run-style 3D runner for phone, tablet and desktop browsers. The player has stolen the sun from a temple and escapes with it on their back while a stone guardian chases. It installs as a PWA, runs offline forever, deploys to GitHub Pages, and scales its visuals up to WebGPU on M4-class hardware. At launch the player picks Fun (daylight, forgiving, bright) or Gritty (eclipse, storm, harder, darker).

## Context
Operator request, 2026-12-26: "design and build me a fantastic top notch polished web app temple run style game that will run on mobile, tablet and desktop browsers. Consider using something like three.js … same quality as a professional game studio … users will be 12 years old and above. My only ask is that it has a pwa that can run offline for an unlimited time period and doesnt need to check in with the server. Being able to deploy to github pages would be useful … super high quality (think pushing webgpu for m4 macs or m4 ipad pros) if the device supports it … A nice touch would be a mode switcher at launch between Fun and Gritty - Fun is more aimed at younger players and Gritty makes the game darker and more suitable for adults."

"Temple Run" is a trademark, so the game has its own name, world and characters.

## Acceptance criteria
- [x] AC1 — The launch screen offers Fun and Gritty by touch, mouse and keyboard. The choice changes the world, guardian, sound, interface and difficulty, and is remembered on the next launch.
- [x] AC2 — The runner runs automatically; the player can change lane, jump, slide and take 90° turns (left, right, and both-way junctions) with swipes or keys. Gaps, low, high, full-height and moving obstacles all exist. A stumble brings the guardian close; a second stumble soon after ends the run.
- [x] AC3 — No unfair tracks: a bot restricted to legal inputs survives at least 5 km on 40 different seeds in each mode.
- [x] AC4 — Shards, three power-ups, the Sunburst ability, goals, upgrades, outfits and a best score per mode all work, and progress survives a reload.
- [x] AC5 — First-run coaching, pause and resume, settings (quality, music, effects, vibration, reduced motion) and game over with one-tap retry all work.
- [x] AC6 — After one online visit, the game loads and plays with the network off, makes no request to any other origin, and has no expiry or check-in.
- [x] AC7 — It is installable (manifest, standard and maskable icons, Apple touch icon) and works from a sub-path such as `/repo/`, as on GitHub Pages.
- [x] AC8 — WebGPU is used when present, WebGL2 otherwise, with quality tiers that are chosen automatically and can be overridden.
- [x] AC9 — On this M4 Pro the top tier renders 2560×1440 in 16.6 ms or less per frame (measured GPU-complete), and the lowest tier renders 390×844 at 2× on WebGL2 in 8 ms or less.
- [x] AC10 — At 320×568, 390×844, 844×390, 820×1180, 1366×1024 and 1920×1080 no control is clipped or overlapping, and touch targets are at least 44 px.
- [x] AC11 — A two-minute bot run logs no console errors on Chromium WebGPU and Chromium WebGL2, and scene resources do not grow over time.
- [x] AC12 — Gritty is dark without blood or gore, so it stays suitable from age 12.
- [x] AC13 — A GitHub Pages workflow publishes only the `app/` folder, and the README says how to switch it on.

## Constraints
- No real names or email addresses in any file (operator CLAUDE.md §4). No remotes, no pushes.
- three.js is the only added dependency. Anything else needs operator approval first.
- Nothing in `app/` may reference another origin at runtime.

## Implementation notes
- Layout: `app/` is the deployable site, `tools/` holds Node scripts, `tests/unit` runs with `node --test`, `tests/e2e` with Playwright.
- Game rules live in `app/src/core/` with no three.js import, so Node can run them headless for AC3.

## Verification
- AC2–AC4: `node --test tests/unit`.
- AC1, AC4–AC8, AC10, AC11: Playwright against `tools/serve.mjs`, WebGPU and WebGL2.
- AC9: `tools/perf.mjs`, timing GPU-complete frames.
- Look and feel: screenshots read back against `DESIGN.md`.

## Adversarial checks
- Swipe spam, simultaneous keys, input while paused, input during the start sequence and after death.
- Tab hidden mid-run, resize and rotate mid-run, very long frame (resume after sleep).
- Corrupt, missing, future-version or blocked saved data.
- Service worker update with an old version cached; storage blocked.
- WebGPU adapter refused, WebGPU device lost.

## Out of scope
- Accounts, online leaderboards, adverts, purchases, multiplayer.

## Open questions
- Frame rate on real phones and iPads. This machine has none attached, so it needs the operator's devices.

## Activity

### 2026-12-26 09:35 — Opus 5.6 — Started
Plan: pure rules and a bot first, then the renderer, characters, interface, sound, offline support, tests, attack pass.
Assumptions: the prompt asks for a finished game, so this stays one ticket and is built in one run.
Base branch: main → `ticket/ST-001-build-sunthief`

### 2026-12-26 09:35 — Opus 5.6 — Decision
**ST-001 D1:** The folder was not a git repository, so I ran `git init` and made the first commit on `main`. That commit holds the scaffold and the first version of the rules in `app/src/core/`. **Rejected:** no version control (the workflow needs branches). **Reverse by:** deleting `.git`. **Review:** none

### 2026-12-26 09:35 — Opus 5.6 — Decision
**ST-001 D2:** Static site with vendored three.js and no bundler, see ADR-0001. **Rejected:** Vite and TypeScript (new dependencies need approval, and a build step sits between repo and site). **Deciding factor:** the prompt names three.js only. **Reverse by:** adding a bundler that reads `app/index.html`. **Review:** flagged

### 2026-12-26 09:40 — Opus 5.6 — Decision
**ST-001 D3:** Playwright is not declared in `package.json`. Tests use the copy already installed in the parent folder. **Rejected:** adding `@playwright/test` as a dev dependency without approval. **Reverse by:** `npm i -D @playwright/test`, needed before running the browser tests on another machine. **Review:** flagged

### 2026-12-26 09:45 — Opus 5.6 — Decision
**ST-001 D4:** Three SIL OFL fonts are vendored in `app/fonts/` with their licence files. The licence text names its projects, which OFL requires to stay. **Reverse by:** swapping `--font-display` and `--font-body`. **Review:** none

### 2026-12-26 10:05 — Opus 5.6 — Finding
Fairness check: 1,200 bot runs of 5 km (600 seeds per mode, no Sunburst, no ward) ended with 0 deaths. The unit suite keeps 40 seeds per mode.

### 2026-12-26 11:00 — Opus 5.6 — Finding
Top tier at 2560×1440 on this M4 Pro: 11.8 ms GPU on the causeway in Gritty, 9.7 ms in the jungle in Fun (`GPUTimer`, median of 12 frames).

### 2026-12-26 10:24 — Opus 5.6 — Decision
**ST-001 D5:** Missing a turn is a wall hit in the jungle and sanctum, and a fall on the causeway. Both-way junctions, left and right all use one sign: a carved face with lit chevrons on a dark slab. **Rejected:** different signs per place (harder to learn). **Reverse by:** `stele()` in `app/src/gfx/prefabs.js`. **Review:** none

### 2026-12-26 10:24 — Opus 5.6 — Decision
**ST-001 D6:** Reflections, not screen-space effects, get the spare time on the top tiers: level floors draw a true mirror image when wet or polished. **Rejected:** three.js SSR (needs an extra normal buffer with multisampling, and smears at speed). **Deciding factor:** floors are flat, so a mirror is exact and costs about 1.3 ms at 1440p. **Reverse by:** `mirror: 0` in `app/src/gfx/quality.js`. **Review:** none

### 2026-12-26 10:24 — Opus 5.6 — Decision
**ST-001 D7:** Automatic quality starts high on tablets and desktops and steps down by timing the GPU. A tier that needs up to 17.5 ms is kept at 80% resolution before dropping a tier. If a tier crashes the page, the next launch starts one lower. **Rejected:** a device list (goes stale). **Reverse by:** `choose()` in `app/src/main.js`. **Review:** none

### 2026-12-26 10:24 — Opus 5.6 — Finding
Ambient occlusion read the full-size multisampled depth buffer and cost about 12 ms a frame in the jungle at 1440p. Occlusion and light shafts now share a half-size single-sample copy.

### 2026-12-26 10:24 — Opus 5.6 — Finding
Timing single frames misleads: a GPU that idles between them lowers its clock and reads twice as slow. The first performance figures in this log (11.8 and 9.7 ms) were taken that way and are superseded. `Stage.measure()` and `tools/perf.mjs` keep the GPU busy with two frames in flight.

### 2026-12-26 10:24 — Opus 5.6 — Finding
three.js r188 draws a pass once per animation frame. A test that stubs `requestAnimationFrame` looks fast and draws nothing. The soak test counts drawn frames to guard against this.

### 2026-12-26 10:24 — Opus 5.6 — Finding
`smoothstep` with its edges reversed is undefined in GLSL and WGSL and gave a different eclipse on WebGL 2. `app/src/gfx/shared.js` has a version that is defined both ways; use that one.

### 2026-12-26 10:52 — Opus 5.6 — Finding
Attack pass by a fresh reviewer: 23 confirmed defects, none a blocker, all fixed and covered by `tests/e2e/attack.spec.mjs` or the unit tests. The worst: "Erase all progress" did not erase and cleared other sites' data on the same origin; closing the page at game over lost the run; repeated Escape at game over left an empty screen; losing the graphics lost the run; a stale tab overwrote newer progress. Its unproven suspicions that I also closed: safety ending over a gap, early turn swipes being dropped, and a stale file entering the offline copy (every file is now checked by hash).

### 2026-12-26 10:52 — Opus 5.6 — Finding
Found while fixing: holding the sun switch still before letting go returned to the old mode; a stutter could turn one swipe into two; the top tier kept 268 MB of texture data in memory after upload; the menu switch slid under Run at phone heights with browser toolbars showing. All fixed. The first three have tests or measurements, the last is in the AC10 sizes.

### 2026-12-26 10:52 — Opus 5.6 — Test evidence
Unit: `node --test 'tests/unit/*.test.mjs'`, also run in a fresh clone.
```
ℹ pass 27
ℹ fail 0
```
Browser: `playwright test`, Chromium, served under `/sunthief/`, four groups in parallel.
```
game.spec (AC8)          4 passed (39.6s)
game.spec (the rest)    31 passed (53.8s)
soak.spec                2 passed (45.8s)
attack.spec             15 passed (58.8s)
```
Performance (AC9): `node tools/perf.mjs`, M4 Pro, GPU kept busy, 90 s of track each.
```
ultra 2560x1440 WebGPU gritty    median 7.0 ms  p95 8.3  worst 11.3  (1025 frames)
ultra 2560x1440 WebGPU fun       median 7.5 ms  p95 9.2  worst 12.0  (1025 frames)
low 390x844@2 WebGL2 gritty      median 7.3 ms  p95 7.9  worst 8.8  (1025 frames)
```
Real-time pacing, ultra 2560×1440, 25 s: 1,500 frames, 60 fps, worst gap 27 ms.
WebKit 26.5 (Safari's engine): starts and plays on WebGPU (high) and WebGL 2 (low), no errors.
Privacy: no email address, account name or home path in the 67 project files outside third-party licences.

| Case | Expected | Actual | Result |
|---|---|---|---|
| Network off, sub-path, reload and play | Plays, one origin only | Same | Pass |
| Network off, clock ten years ahead | Starts | Same | Pass |
| One file changed on the host during install | Install refused, repaired next visit | Same | Pass |
| WebGPU missing or refused | WebGL 2 | Same | Pass |
| Graphics lost mid-run | Run saved, way to restart | Same | Pass |
| Damaged, hostile or blocked saved data | Safe defaults | Same | Pass |
| Keys mashed through every state | No errors, no stuck screen | Same | Pass |

### 2026-12-26 10:52 — Opus 5.6 — What shipped
Behaviour: a complete offline 3D endless runner with Fun and Gritty modes, three places, five hazard types plus gaps and ledges, three power-ups, the Sunburst, ten sets of goals, upgrades, four runners, first-run coaching and four graphics levels.
Files: `app/` (the site), `tools/`, `tests/`, `docs/adr/0001`, `DESIGN.md`, `README.md`, `.github/workflows/pages.yml`.
Commits: `ticket/ST-001-build-sunthief`, from c055ace.
Verified by: the evidence above, and screenshots read back against `DESIGN.md`.
Known limits: not run on a real phone, tablet or in the Safari app; frame rates there are untested. Music and effects were checked for level, clipping and errors, not by ear. Firefox is untested. The Pages workflow has not run on GitHub; its steps pass locally. If a player clears their browser data, their progress and the offline copy go too.
Follow-ups: none open.

### 2026-12-26 14:34 — operator — Decision
**ST-001 D8:** Merge to `main`: "Please commit all and merge to main so i can push to github and deploy to pages." The operator pushes. **Review:** none
