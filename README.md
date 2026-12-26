# Sunthief

You stole the sun. Now run.

An endless temple runner for phones, tablets and desktop browsers. It installs like an app and plays offline for good.

- **Fun**: broad daylight, forgiving, for younger players.
- **Gritty**: the same world after the sun is gone. Rain, fire, faster, one mistake from the end. Dark, but no blood or gore.

Pick one on the title screen by pulling the sun up or down.

## Play

| Move | Touch | Keys |
|---|---|---|
| Change lane, or turn at a junction | Swipe left or right | Left and Right, or A and D |
| Jump | Swipe up | Up, W or Space |
| Slide | Swipe down | Down or S |
| Sunburst, when the sun meter is full | Double tap, or tap the meter | Shift, E or Enter |
| Pause | Pause button | Escape or P |

## Run it locally

Needs Node 22 or newer. There is nothing to install and nothing to build.

```
node tools/serve.mjs
```

Open http://localhost:4173. WebGPU and offline play need `localhost` or HTTPS.

## Try it on a phone or tablet

Browsers allow WebGPU and offline play only over HTTPS, so this needs a certificate. With [mkcert](https://github.com/FiloSottile/mkcert) installed, once:

```
mkdir -p .certs && cd .certs
mkcert -cert-file cert.pem -key-file key.pem <this computer's address> localhost
cp "$(mkcert -CAROOT)/rootCA.pem" root.pem
```

Then, from the project folder:

```
node tools/serve.mjs --lan
```

It prints the addresses to open. A device that does not know your mkcert root shows a warning. The game plays if you continue past it, but offline play stays off until the device trusts the root: open `/trust` on the same address to download it. On iPhone and iPad, then install the profile in Settings, and switch it on under General, About, Certificate Trust Settings. Remove the profile when you have finished testing.

`.certs/` is ignored by git. The server offers `app/` and the public root certificate, nothing else.

## Put it on GitHub Pages

1. Push this repository to GitHub, with `main` as the default branch.
2. In the repository, open Settings, then Pages, and set Source to **GitHub Actions**.
3. Push to `main`, or run "Publish to GitHub Pages" from the Actions tab.

The workflow publishes only the `app/` folder. The game works from any sub-path, so a project site such as `https://<ANON_HANDLE>.github.io/sunthief/` is fine. `app/` is a plain static site, so any other static host works too.

After changing anything in `app/`, run `node tools/build-precache.mjs` before you commit. It updates the list of files saved for offline play, and the workflow stops if it is out of date.

## Offline

After the first visit the whole game (about 10 MB) is stored on the device. From then on it starts from that copy, with no expiry, no account and no check-in. If a newer version has been published, the browser fetches it quietly the next time it is online, and it is used from the launch after that.

On iPhone and iPad, add it to the Home Screen: Share, then Add to Home Screen. Safari may clear a site it has only seen in a tab after seven days without a visit; a Home Screen app is not subject to that. On other devices, installing it, or just playing now and then, has the same effect. A person can always delete it by clearing their browser data.

## Graphics

The game draws with WebGPU where the browser has it, and WebGL 2 where it does not. On first launch it times the graphics chip and picks one of four levels, then trims resolution to hold 60 frames a second. You can choose a level in Settings.

| Level | For | Adds |
|---|---|---|
| Low | Older phones | The full game at a modest resolution |
| Medium | Phones | Smoothed edges, foliage shadows, torch light, rain pools |
| High | Tablets, laptops | Mirror floors, ambient occlusion, denser growth |
| Ultra | M4-class Macs and iPads | 4K shadows, sharper stone, light shafts, more of everything |

Every model, texture, animation, sound and note of music is made by code. The only assets not made here are three.js and three fonts.

## Develop

| Path | Holds |
|---|---|
| `app/` | The site that is published |
| `app/src/core/` | Rules, tracks, goals, saving. No graphics code, so tests run it headless |
| `app/src/gfx/` | Rendering, materials, characters, world building |
| `app/src/audio/`, `app/src/ui/` | Sound and interface |
| `tools/` | Server, offline list, model baking, icons, performance check |
| `tests/` | Unit tests and browser tests |

```
npm test                          rules, 80 fairness runs, saved data
npm run test:e2e                  browser tests (needs Playwright, see ticket ST-001 D3)
node tools/bake-sculpts.mjs       after editing tools/sculpt/
node tools/vendor.mjs             after changing the three.js version
node tools/perf.mjs               frame cost, with a server on port 4180
```

## Licences

three.js is MIT (`app/vendor/three/LICENSE`). Rammetto One, Grenze Gotisch and Atkinson Hyperlegible Next are under the SIL Open Font Licence (`app/fonts/OFL-*.txt`).
