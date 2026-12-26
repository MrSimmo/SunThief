import { KEY, Store } from './core/profile.js';
import { Run } from './core/run.js';
import { REVIVE_COST } from './core/config.js';
import { GOAL_SETS, bankRun, multiplierFor, newlyMet } from './core/goals.js';
import { Sound } from './audio/audio.js';
import { UI, POWER_LOOK } from './ui/ui.js';
import { listen } from './ui/input.js';
import { Stage } from './gfx/stage.js';
import { TIERS } from './gfx/quality.js';

const params = new URLSearchParams(location.search);
let disk = null; try { disk = localStorage; } catch { /* storage blocked: play without saving */ }
const store = new Store(disk), data = store.data, canvas = document.getElementById('view');
const sound = new Sound(), stage = new Stage(canvas), still = matchMedia('(prefers-reduced-motion: reduce)');
const calm = () => data.settings.calm ?? still.matches;

let state = 'loading', run = null, view = {}, clock = 0, last = 0, slow = 0, freeze = 0, met = new Set(), beaten = false, wasPaused = null, deadAt = 0, building = false, held = false, heavy = false, seed = params.has('seed') ? Number(params.get('seed')) : null;
const isNight = () => data.mode === 'gritty';
const newSeed = () => seed ?? (Math.random() * 2 ** 32) >>> 0;
const buzz = (ms) => { if (data.settings.haptics) navigator.vibrate?.(ms); };

// ---- interface events ----
const ui = new UI(store, {
  tap: () => { sound.unlock(); sound.play('tap'); },
  run: () => { sound.unlock(); if (state === 'menu' && !building) begin(true); },
  pause: () => pause(), resume: () => resume(), burst: () => act('burst'),
  again: () => begin(false), menu: () => toMenu(), quit: () => { bank(); toMenu(); },
  settings: () => { ui.paused.close(); ui.open('settings'); }, closed: () => { if (state === 'paused' && !building) ui.openPaused(); },
  // A browser may close a dialog by itself (repeated Escape, the Android back gesture). Never leave an empty screen.
  overClosed: () => { if (state === 'over') toMenu(); }, pausedClosed: () => { if (state === 'paused' && !building && !ui.sheet.open) resume(); },
  revive: () => { if (data.shards < REVIVE_COST || !run.revive()) return; data.shards -= REVIVE_COST; store.save(); state = 'play'; ui.closeAll(); view = {}; stage.cut('chase'); stage.runner.play('run'); ui.show('play'); sound.play('charged'); sound.want = 0.6; },
  drag: (t) => { sound.unlock(); stage.nightGoal = t; stage.night = t; },
  mode: (m, quiet) => { const changed = data.mode !== m; data.mode = m; stage.nightGoal = isNight() ? 1 : 0; sound.mode = m; sound.volumes({}); if (changed) { store.save(); fresh(); if (!quiet) { sound.unlock(); sound.play(m === 'gritty' ? 'thunder' : 'charged'); } } },
  buy: (ok) => sound.play(ok ? 'buy' : 'deny'), outfit: (id) => stage.runner.dress(id), volume: (s) => sound.volumes(s), calm, setCalm: (v) => { stage.calm = v; document.documentElement.dataset.calm = v; },
  quality: () => { rebuild(); ui.sheet.close(); }, wipe: () => { store.erase(); location.reload(); },
  gpuNote: () => `${stage.webgpu ? 'WebGPU' : 'WebGL 2'}, running at ${stage.tier}`,
});

function fresh() { stage.world?.clear(); run = new Run({ seed: newSeed(), mode: data.mode, levels: data.levels, multiplier: multiplierFor(data), coach: !data.coached }); }

function toMenu() {
  state = 'menu'; ui.closeAll(); fresh(); view = { snap: true }; clock = 0; stage.cut('menu'); stage.runner.play('idle'); ui.show('menu'); sound.start(data.mode, 0.1); sound.want = 0.1; if (heavy) { heavy = false; rebuild(); }
}

function begin(withIntro) {
  state = 'starting'; ui.closeAll(); fresh(); stage.roared = false; met = new Set(); beaten = false; clock = 0; slow = 0; freeze = 0; sound.start(data.mode, 0.4); sound.want = 0.55; ui.show('play');
  if (withIntro && !calm()) { state = 'intro'; stage.cut('intro'); stage.runner.play('look'); view = { snap: true }; sound.play('grind'); sound.dip(0.15, 0.9); }
  else { state = 'play'; stage.cut('chase'); stage.runner.play('run'); view = { snap: true }; stage.gap = 6; sound.play('roar'); }
}

function pause() { if (state !== 'play' && state !== 'intro') return; wasPaused = state; state = 'paused'; ui.openPaused(); sound.want = 0.05; sound.sleep(); }
function resume() { if (state !== 'paused' || building) return; state = wasPaused; if (ui.paused.open) ui.paused.close(); document.activeElement?.blur(); last = performance.now(); slow = Math.max(slow, 0.35); sound.wake(); sound.want = 0.6; }

function act(a) {
  if (state === 'intro' && clock < 0.75) return;
  if (state !== 'play' && state !== 'intro') return;
  const c = run.coaching(); if (c?.hold && a !== ({ side: null, up: 'up', down: 'down', left: 'left' })[c.act] && !(c.act === 'side' && (a === 'left' || a === 'right'))) return; // while time is held, only the shown move counts
  run.input(a);
}

/** Save what the run has earned so far. Called at every loss and whenever the page may go away. */
function bank() { const r = run && bankRun(data, run, met); if (r) store.save(); return r ?? { done: [], set: false }; }

function finish() {
  state = 'over'; const best = run.score > data.best[run.mode], shards = run.shards, already = [...met].map((i) => GOAL_SETS[data.goalSet][i].text), res = bank();
  ui.show('over'); ui.openOver(run, { best: best && run.score > 0, shards, met: [...new Set([...already, ...res.done])], set: res.set, revive: !run.revived && data.shards >= REVIVE_COST }); sound.play(best ? 'best' : 'over');
}

// ---- what the rules report ----
function react() {
  const w = stage.at, fx = stage.fx;
  for (const e of run.drain()) {
    switch (e.type) {
      case 'jump': case 'lane': case 'slide': sound.play(e.type); break;
      case 'land': sound.play('land'); fx.puff(w, e.hard ? 9 : 5, { size: 0.5 }); if (e.hard) stage.shake(0.25); break;
      case 'turn': sound.play('turn'); fx.puff(w, 6, { size: 0.45, spread: 2 }); break;
      case 'shard': sound.play(e.big ? 'big' : 'shard'); fx.sparkle({ x: w.x, y: w.y + 1.1, z: w.z }, e.big ? 24 : 4, { up: 3, spread: e.big ? 4 : 1.8, size: e.big ? 0.2 : 0.11 }); break;
      case 'pickup': sound.play('pickup'); fx.sparkle({ x: w.x, y: w.y + 1.1, z: w.z }, 24, { up: 5, spread: 4 }); ui.toast(POWER_LOOK[e.power][0], 1100); buzz(20); break;
      case 'charged': sound.play('charged'); break;
      case 'burst': sound.play('burst'); sound.dip(0.4, 0.5); stage.shake(0.5); fx.sparkle({ x: w.x, y: 1, z: w.z }, 60, { up: 7, spread: 9, size: 0.22, life: 0.9 }); buzz([20, 30, 60]); break;
      case 'smash': { const f = { x: stage.camera.getWorldDirection(stage.tmp ??= stage.camera.position.clone()).x, z: stage.tmp.z }; fx.smash({ x: w.x + f.x, y: 0, z: w.z + f.z }, stage.tmp.clone().multiplyScalar(run.speed)); sound.play('smash'); stage.shake(0.45); freeze = calm() ? 0 : 0.035; buzz(35); break; }
      case 'wardBreak': sound.play('wardBreak'); ui.toast('Ward broken', 1100); break;
      case 'near': sound.play('near'); break;
      case 'stumble': sound.play('stumble'); stage.shake(0.7); buzz(70); break;
      case 'fall': stage.runner.play('fall'); sound.play('fall'); break;
      case 'die': run.hitKind = e.kind; deadAt = 0; state = 'dead'; ui.coach(null); stage.cut('dead'); view = { dead: true, deadGap: e.cause === 'caught' ? 2.4 : 3.8 }; sound.want = 0; sound.dip(0.05, 2.2); buzz([90, 40, 120]); if (e.cause !== 'fall') { stage.runner.play('slam'); sound.play('hit'); stage.shake(1); slow = calm() ? 0 : 0.45; fx.puff(w, 16, { size: 0.9, spread: 3 }); } sound.play('roar'); break;
      case 'coachDone': data.coached = true; store.save(); ui.toast('Now run. It is right behind you.'); break;
      default:
    }
  }
  if (state === 'dead') return;
  for (const i of newlyMet(data, run, met)) { ui.toast(`Goal met: ${GOAL_SETS[data.goalSet][i].text}`); sound.play('goal'); }
  if (!beaten && data.best[run.mode] > 0 && run.score > data.best[run.mode]) { beaten = true; ui.toast('New best'); sound.play('best'); }
}

// ---- frame ----
function frame(now) {
  requestAnimationFrame(frame); const raw = (now - last) / 1000; last = now;
  if (state === 'loading' || state === 'lost' || building || held || document.hidden) return;
  let dt = Math.min(raw, 0.05); if (dt <= 0) return;
  if (state === 'paused') return;
  if (stage.adapt(raw * 1000, 1000 / 60) && data.settings.quality === 'auto' && stage.tier !== 'low') { data.tuned = { tier: TIERS[TIERS.indexOf(stage.tier) - 1], key: tuneKey(), scale: 0.8 }; store.save(); heavy = true; }
  clock += dt; ui.tick(dt); step(dt); stage.render();
}

function step(dt) {
  let pace = 1; if (freeze > 0) { freeze -= dt; pace = 0.02; } else if (slow > 0) { slow -= dt; pace = 0.3; }
  if (state === 'intro') {
    // The guardian breaks out, the runner bolts, the camera swings round behind
    const t = clock; view = { ...(view.snap ? { snap: true } : {}), intro: 1, introScale: 0.85, introAct: t < 1.05 ? 'roar' : 'gallop', introAt: t < 0.9 ? 15.5 - 6 * Math.min(1, t / 0.6) : 9.5 - Math.max(0, t - 0.9) * 8.5 };
    if (t > 0.18 && !view.roared && !stage.roared) { stage.roared = true; sound.play('roar'); stage.shake(0.8); stage.fx.puff({ x: 0, y: 0, z: 10 }, 26, { size: 1.5, spread: 5, life: 1.2 }); }
    if (t > 0.72) { stage.runner.play('run'); run.advance(dt); react(); }
    if (t > 2.15 && state === 'intro') { state = 'play'; stage.roared = false; stage.gap = Math.max(3, view.introAt - stage.at.z); stage.guardian.group.scale.setScalar(0.64); view = {}; }
  } else if (state === 'play') { const c = run.coaching(); if (c?.hold) pace = Math.min(pace, 0.05); run.advance(dt * pace); react(); if (state === 'play') { ui.coach(run.coaching()); sound.want = 0.45 + 0.55 * Math.min(1, (run.speed - 10) / 14) + run.chase * 0.2; } }
  else if (state === 'dead') { deadAt += dt; if (deadAt > (run.cause === 'fall' ? 0.75 : 1.35)) finish(); }
  stage.update(dt * (state === 'play' || state === 'intro' ? Math.max(pace, 0.05) : pace), run, view); if (view.snap) view.snap = false;
  if (state !== 'menu' && stage.runner.step) sound.play('step');
  if (!ui.hud.hidden) ui.play(run);
  sound.tick(dt, { night: stage.night, speed: state === 'play' ? run.speed : 0, indoor: stage.indoor });
}

// ---- graphics quality ----
const tuneKey = () => `${stage.webgpu ? 'gpu' : 'gl'}|${screen.width}x${screen.height}@${devicePixelRatio}`;
async function choose(progress) {
  const want = params.get('tier') ?? data.settings.quality;
  if (TIERS.includes(want)) { stage.scale = 1; return stage.build(want, progress); }
  if (data.tuned?.key === tuneKey() && !data.trying) { stage.scale = data.tuned.scale; return stage.build(data.tuned.tier, progress); }
  // `trying` is still set only if the last attempt took the page down, so start below it this time.
  let i = TIERS.indexOf(Stage.guess()); if (data.trying) i = Math.max(0, Math.min(i, TIERS.indexOf(data.trying) - 1));
  for (;; i--) {
    data.trying = TIERS[i]; store.save(); stage.scale = 1; await stage.build(TIERS[i], progress); stage.resize(); stage.update(1 / 60, run, { snap: true });
    const ms = document.hidden ? 0 : await stage.measure();
    // A frame has 16.7 ms, and turns and Sunbursts cost more than the menu. A slightly softer picture beats losing the effects.
    if (ms <= 11.5 || i === 0) break; if (ms <= 17.5) { stage.scale = 0.8; stage.resize(); break; }
    ui.progress(0.2, 'Tuning the graphics');
  }
  data.trying = null; if (!document.hidden) data.tuned = { tier: TIERS[i], key: tuneKey(), scale: stage.scale }; store.save();
}
async function rebuild() {
  if (building) return; building = true; const wasNight = stage.night; ui.progress(0, 'Repainting the temple'); await new Promise((r) => setTimeout(r, 60));
  let made; do { made = data.settings.quality; stage.world.clear(); await choose((k) => ui.progress(k)); } while (made !== data.settings.quality); // it may have been changed again meanwhile
  dressUp(); stage.night = wasNight; building = false; last = performance.now();
  if (state === 'paused') { stage.update(1 / 60, run, { ...view, snap: true }); stage.render(); if (!ui.sheet.open && !ui.paused.open) ui.openPaused(); } ui.ready();
}
function dressUp() { stage.runner.dress(data.outfit); stage.runner.play(state === 'menu' || state === 'loading' ? 'idle' : 'run'); }

// ---- offline ----
async function keepOffline() {
  if (!('serviceWorker' in navigator) || !isSecureContext) return;
  try {
    await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }); // ask the host, not the HTTP cache, when looking for a new version
    await navigator.serviceWorker.ready; ui.setOffline(true);
    // Ask the browser not to clear the game when space runs low
    if (await navigator.storage?.persisted?.() === false) await navigator.storage.persist?.();
  } catch { /* no offline copy this time: the game still plays */ }
}
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ui.installer = e; });

// ---- start ----
addEventListener('resize', () => { if (state !== 'loading' && !building) { stage.resize(); if (state === 'paused') { stage.update(0.0001, run, view); stage.render(); } } });
document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); sound.sleep(); bank(); } else { last = performance.now(); if (state !== 'paused') sound.wake(); } });
// Leaving the page: keep the run's earnings, and do not mistake a reload during start-up for a crash.
addEventListener('pagehide', () => { bank(); if (data.trying) { data.trying = null; store.save(); } });
addEventListener('storage', (e) => { if (e.key === KEY && e.newValue) { store.adopt(e.newValue); if (state === 'menu') ui.refresh(); } });
addEventListener('blur', () => pause());
addEventListener('keydown', (e) => { if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat && (state === 'play' || state === 'intro')) { e.preventDefault(); pause(); } });
addEventListener('keydown', (e) => { if (state === 'menu' && (e.code === 'Enter' || e.code === 'Space') && !e.repeat && document.activeElement === document.body && !document.querySelector('dialog[open]')) { e.preventDefault(); sound.unlock(); if (!building) begin(true); } });
const unlock = () => { if (state !== 'paused') sound.unlock(); }; addEventListener('pointerdown', unlock, { capture: true }); addEventListener('keydown', unlock, { capture: true });
for (const ev of ['gesturestart', 'dblclick']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
listen([canvas, ui.hud], act, () => state === 'play' || state === 'intro');
still.addEventListener('change', () => { stage.calm = calm(); });

try {
  document.documentElement.dataset.calm = calm(); stage.calm = calm(); sound.volumes(data.settings); ui.theme(data.mode); ui.progress(0.04);
  await stage.init(params.get('gl') === '1');
  stage.onLost = () => { bank(); state = 'lost'; sound.sleep(); ui.closeAll(); ui.show('lost'); ui.fail('The graphics stopped. Your progress is saved.', 'Start again', () => location.reload()); };
  stage.onThunder = () => sound.play('thunder'); stage.onPound = (d) => sound.play('pound', d);
  fresh(); stage.night = stage.nightGoal = isNight() ? 1 : 0; await choose((k) => ui.progress(0.06 + k * 0.94)); dressUp();
  ui.setSun(isNight() ? 1 : 0); ui.pickMode(data.mode, true); toMenu(); last = performance.now(); requestAnimationFrame(frame); ui.ready(); keepOffline();
} catch (err) {
  console.error(err); ui.fail('This browser cannot draw the game. Try a newer version of Safari, Chrome, Edge or Firefox.', 'Try again', () => location.reload());
}
// Tests drive the game through this handle.
if (params.has('test')) globalThis.sunthief = { stage, store, sound, ui, get run() { return run; }, get state() { return state; }, step, act, begin, bank, hold: (v) => { held = v; } };
