---
id: ST-001
title: Build Sunthief, an offline 3D endless runner
status: in-progress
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
- [ ] AC1 — The launch screen offers Fun and Gritty by touch, mouse and keyboard. The choice changes the world, guardian, sound, interface and difficulty, and is remembered on the next launch.
- [ ] AC2 — The runner runs automatically; the player can change lane, jump, slide and take 90° turns (left, right, and both-way junctions) with swipes or keys. Gaps, low, high, full-height and moving obstacles all exist. A stumble brings the guardian close; a second stumble soon after ends the run.
- [ ] AC3 — No unfair tracks: a bot restricted to legal inputs survives at least 5 km on 40 different seeds in each mode.
- [ ] AC4 — Shards, three power-ups, the Sunburst ability, goals, upgrades, outfits and a best score per mode all work, and progress survives a reload.
- [ ] AC5 — First-run coaching, pause and resume, settings (quality, music, effects, vibration, reduced motion) and game over with one-tap retry all work.
- [ ] AC6 — After one online visit, the game loads and plays with the network off, makes no request to any other origin, and has no expiry or check-in.
- [ ] AC7 — It is installable (manifest, standard and maskable icons, Apple touch icon) and works from a sub-path such as `/repo/`, as on GitHub Pages.
- [ ] AC8 — WebGPU is used when present, WebGL2 otherwise, with quality tiers that are chosen automatically and can be overridden.
- [ ] AC9 — On this M4 Pro the top tier renders 2560×1440 in 16.6 ms or less per frame (measured GPU-complete), and the lowest tier renders 390×844 at 2× on WebGL2 in 8 ms or less.
- [ ] AC10 — At 320×568, 390×844, 844×390, 820×1180, 1366×1024 and 1920×1080 no control is clipped or overlapping, and touch targets are at least 44 px.
- [ ] AC11 — A two-minute bot run logs no console errors on Chromium WebGPU and Chromium WebGL2, and scene resources do not grow over time.
- [ ] AC12 — Gritty is dark without blood or gore, so it stays suitable from age 12.
- [ ] AC13 — A GitHub Pages workflow publishes only the `app/` folder, and the README says how to switch it on.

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
