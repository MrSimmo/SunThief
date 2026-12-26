import { Color, DirectionalLight, HemisphereLight, MeshStandardNodeMaterial, NoToneMapping, PCFShadowMap, PerspectiveCamera, SRGBColorSpace, Scene, Vector3, WebGPURenderer } from 'three/webgpu';
import { float, mix, positionWorld, texture } from 'three/tsl';
import { bakeNoise, bakeSurfaces } from './textures.js';
import { SUN_DAY, SUN_NIGHT, Sky, lerpPair, skyFog } from './sky.js';
import { Guardian } from './guardian.js';
import { Particles } from './particles.js';
import { Post } from './post.js';
import { P } from './palette.js';
import { QUALITY, TIERS } from './quality.js';
import { Runner } from './runner.js';
import { U, dn } from './shared.js';
import { World } from './world.js';
import { unpack } from './figures.js';
import { FWD, RIGHT } from '../core/track.js';

const YAW = { 0: 0, 1: -Math.PI / 2, 3: Math.PI / 2 };
const sat = (x) => Math.min(1, Math.max(0, x)), lerp = (a, b, t) => a + (b - a) * t, ease = (t) => t * t * (3 - 2 * t), damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const RING = new Vector3(0, 17.6, 20);     // the empty sun ring on the temple
/** Wait for the next animation frame, or give up: hidden tabs do not get any. */
const nextFrame = () => new Promise((r) => { const t = setTimeout(r, 120); requestAnimationFrame(() => { clearTimeout(t); r(); }); });
const within = (ms, promise) => Promise.race([promise, new Promise((r) => setTimeout(r, ms, null))]);
const v = new Vector3(), v2 = new Vector3(), look = new Vector3(), c1 = new Color();

export class Stage {
  constructor(canvas) {
    this.canvas = canvas; this.scale = 1; this.night = 0; this.nightGoal = 0; this.time = 0; this.trauma = 0; this.calm = false; this.shot = 'menu'; this.shotT = 0;
    this.camYaw = 0; this.camOff = new Vector3(); this.at = { x: 0, y: 0, z: 0 }; this.lift = 0; this.pull = 0; this.fov = 60; this.indoor = 0; this.flashT = 4; this.burst = 0; this.slow = [];
  }

  async init(forceWebGL = false) {
    const opts = { canvas: this.canvas, antialias: false, alpha: false, powerPreference: 'high-performance', forceWebGL };
    this.renderer = new WebGPURenderer(opts);
    await this.renderer.init();
    this.webgpu = this.renderer.backend.isWebGPUBackend === true;
    Object.assign(this.renderer, { toneMapping: NoToneMapping, outputColorSpace: SRGBColorSpace });
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.onDeviceLost = (info) => this.onLost?.(info);
    this.sculpts = unpack(await (await fetch(new URL('../../assets/sculpts.bin', import.meta.url))).arrayBuffer());
  }

  /** Build every GPU resource for one quality tier. Safe to call again with another tier. */
  async build(tier, progress = () => {}) {
    this.tier = tier; const q = (this.q = { ...QUALITY[tier] }), r = this.renderer;
    if (navigator.maxTouchPoints > 1) q.tex = Math.min(q.tex, 1024); // a quarter of the memory, and no visible difference on a tablet's screen
    this.dispose();
    this.resize();
    if (!this.noise) this.noise = await bakeNoise(r);
    progress(0.1);
    if (this.texSize !== q.tex) { this.surfaces?.albedo.dispose(); this.surfaces?.normal.dispose(); this.surfaces = await bakeSurfaces(r, q.tex, q.aniso, (k) => progress(0.1 + k * 0.35)); this.texSize = q.tex; }
    const scene = (this.scene = new Scene());
    this.camera = new PerspectiveCamera(60, 1, 0.12, q.view * 6);
    this.sky = new Sky(this.noise, q); scene.add(this.sky.mesh);
    scene.environmentNode = await this.sky.bakeEnvironment(r);
    scene.fogNode = skyFog(q);
    this.sun = new DirectionalLight('#fff', 3); const sh = this.sun.shadow; this.sun.castShadow = true; sh.mapSize.set(q.shadow, q.shadow);
    Object.assign(sh.camera, { left: -q.reach, right: q.reach, top: q.reach, bottom: -q.reach, near: 1, far: 150 }); sh.bias = -0.0004; sh.normalBias = 0.045; sh.radius = 2.2;
    this.hemi = new HemisphereLight('#fff', '#888', 0.4); scene.add(this.sun, this.sun.target, this.hemi);
    progress(0.5);
    const all = this.sculpts.meshes, meshes = q.lite ? Object.fromEntries(Object.keys(all).map((k) => [k, all[`${k}Lite`] ?? all[k]])) : all, sculpts = { ...this.sculpts, meshes };
    this.world = new World({ scene, surfaces: this.surfaces, noise: this.noise, figures: meshes, q });
    this.runner = new Runner(scene, sculpts, q); this.guardian = new Guardian(scene, sculpts, this.noise);
    const rubble = new MeshStandardNodeMaterial(), n = texture(this.noise, positionWorld.xy.mul(0.4)); rubble.colorNode = dn('#DDBE8E', '#4C5162').mul(n.r.mul(0.5).add(0.7)); rubble.roughnessNode = mix(float(0.9), 0.5, U.night); rubble.flatShading = true;
    this.fx = new Particles(scene, this.noise, q, rubble);
    this.post = new Post(r, scene, this.camera, this.sun, q);
    this.resize(); progress(0.7);
    this.#light(1);
    this.#place(new Vector3(2, 1.6, -5), new Vector3(0, 1.4, 0), 50);
    // Compile and upload everything once, behind the loading screen.
    const undo = this.world.warm(new Vector3(0, 0, 0)); this.guardian.group.visible = true; this.guardian.group.position.set(0, 0, 4);
    this.fx.sparkle({ x: 0, y: 1, z: 0 }, 4); this.fx.puff({ x: 0, y: 0, z: 0 }, 4);
    await r.compileAsync(scene, this.camera); progress(0.9);
    // three.js draws a pass once per animation frame, so each of these needs a frame of its own.
    for (const k of [0, 1]) { U.night.value = k; await nextFrame(); this.post.render(); await this.#settled(); }
    // Both texture arrays are on the GPU now. Their CPU copies are 268 MB on the top tier.
    for (const t of Object.values(this.surfaces)) t.image.data = null;
    undo(); this.guardian.group.visible = false; U.night.value = this.night; progress(1);
  }
  async #settled() { if (this.webgpu) await within(4000, this.renderer.backend.device.queue.onSubmittedWorkDone()); }

  /**
   * Milliseconds per frame with the GPU kept busy. Infinity when frames stall.
   * Single timed frames mislead: a GPU that idles between them drops its clock and looks twice as slow.
   */
  async measure(frames = 30, before = null) {
    const r = this.renderer, done = [], t0 = performance.now(), gl = this.webgpu ? null : r.backend.gl, px = new Uint8Array(4);
    r.frameAutoUpdate = false; // three.js otherwise draws a pass only once per animation frame
    try {
      let last = null;
      for (let i = 0; i < frames; i++) {
        before?.(i); r.updateFrame(); this.post.render();
        if (gl) { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); done.push(performance.now()); } // the read waits for the GPU
        else {
          const p = r.backend.device.queue.onSubmittedWorkDone().then(() => done.push(performance.now()));
          if (last && await within(1200, last.then(() => 1)) === null) return Infinity; // two frames in flight, as in play
          last = p;
        }
        if (done.length > 5 && performance.now() - t0 > 900) break; // slow device: enough to judge by
      }
      if (last) await within(1200, last);
    } finally { r.frameAutoUpdate = true; }
    const gaps = done.slice(1).map((x, i) => x - done[i]); this.gaps = gaps.slice(Math.min(8, gaps.length >> 2));
    return this.gaps.length ? this.gaps.reduce((x, y) => x + y, 0) / this.gaps.length : Infinity;
  }

  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight; if (!w || !h) return;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, this.q.dpr) * this.scale); this.renderer.setSize(w, h, false);
    if (this.camera) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
    this.tall = sat((1.25 - w / h) / 0.75);        // 1 on a phone held upright
  }

  /**
   * Hold the frame rate by trading resolution. `ms` is the last frame interval.
   * True when even the lowest resolution is too slow, so the tier itself is too much.
   */
  adapt(ms, budget) {
    this.slow.push(ms); if (this.slow.length < 50) return false;
    const s = this.slow.sort((a, b) => a - b), mid = s[25], p90 = s[45], was = this.scale; this.slow = [];
    if (this.trial) { // did the last drop help? If not, the display is capped (as in Low Power Mode) and the picture was softened for nothing
      const { from, mid: before } = this.trial; this.trial = null;
      if (mid > before * 0.93) { this.scale = from; this.cap = before; this.resize(); return false; }
    }
    if (this.cap && mid < this.cap * 0.8) this.cap = 0; const limit = Math.max(budget, this.cap ?? 0);
    if (mid > limit * 1.18 && this.scale > 0.5) { const from = this.scale; this.scale = Math.max(0.5, from * 0.72); if (this.scale < from * 0.85) this.trial = { from, mid }; // a smaller step proves nothing either way
      this.good = 0; this.wait = (this.wait ?? 8) * 2; } // each drop doubles the wait before trying more again
    else if (p90 < budget * 1.06 && this.scale < 1) { this.good = (this.good ?? 0) + 1; if (this.good > (this.wait ?? 8)) { this.scale = Math.min(1, this.scale / 0.85); this.good = 0; } } else this.good = 0;
    if (was !== this.scale) this.resize();
    return !this.trial && this.scale <= 0.5 && mid > limit * 1.3;
  }

  cut(shot) { this.shot = shot; this.shotT = 0; }
  shake(x) { if (!this.calm) this.trauma = Math.min(1, this.trauma + x); }

  /** Advance everything visual by dt from the state of `run`. */
  update(dt, run, view = {}) {
    this.time += dt; this.shotT += dt; U.time.value = this.time % 3600; U.calm.value = this.calm ? 1 : 0;
    this.night = this.calm ? damp(this.night, this.nightGoal, 5, dt) : damp(this.night, this.nightGoal, 3.2, dt); if (Math.abs(this.night - this.nightGoal) < 0.002) this.night = this.nightGoal; U.night.value = this.night;
    this.burst = damp(this.burst, run.burst > 0 ? 1 : 0, run.burst > 0 ? 9 : 2.6, dt); U.burst.value = this.burst;

    const seg = run.seg, f = FWD[seg.heading], rt = RIGHT[seg.heading], w = run.world(this.at);
    const playing = this.shot !== 'menu';
    let goal = YAW[seg.heading]; const turn = Math.atan2(Math.sin(goal - this.camYaw), Math.cos(goal - this.camYaw));
    if (view.snap) { this.camYaw = goal; this.camOff.set(0, 0, 0); this.lift = this.pull = 0; this.bodyYaw = goal; } else this.camYaw += turn * (1 - Math.exp(-dt * 9.5));
    const by = Math.atan2(Math.sin(goal - (this.bodyYaw ?? goal)), Math.cos(goal - (this.bodyYaw ?? goal))); this.bodyYaw = (this.bodyYaw ?? goal) + by * (1 - Math.exp(-dt * 17));
    U.fwd.value.set(-Math.sin(this.camYaw), 0, -Math.cos(this.camYaw)); U.runner.value.set(w.x, w.y, w.z);
    // The land rolls slowly as the metres go by
    const roll = playing ? 1 : 0; U.hill.value = damp(U.hill.value, (0.00055 + 0.00062 * Math.sin(run.dist * 0.0085)) * roll + 0.00012, 1.4, dt); U.sway.value = damp(U.sway.value, 0.00042 * Math.sin(run.dist * 0.0061 + 1) * roll * sat((run.toEnd - 26) / 60), 1.6, dt);
    this.indoor = damp(this.indoor, seg.biomeName === 'sanctum' && run.s > 4 ? 1 : 0, 2.2, dt);

    const side = run.laneT < 1 ? (run.lane - run.laneFrom / 2.1) * 6 * Math.sin(Math.PI * run.laneT) : 0; this.sideSpeed = damp(this.sideSpeed ?? 0, side, 20, dt);
    this.runner.update(dt, this.time, { x: w.x, y: w.y, z: w.z, yaw: view.yaw ?? this.bodyYaw, speed: run.speed, slide: run.slide, grounded: run.grounded, stumble: run.stumble > 0, stumbleFor: run.rules.chaseTime - run.stumble, sideSpeed: this.sideSpeed, ward: run.power.ward, charge: run.burst > 0 ? 1 : run.charge >= 1 ? 0.75 + 0.25 * Math.sin(this.time * 8) : run.charge * 0.4 });
    if (this.runner.step && this.shot !== 'menu') { this.fx.puff(w, 2, { size: 0.3, life: 0.4, spread: 0.7, drift: v.set(-f[0] * 1.5, 0, -f[1] * 1.5) }); }
    if (run.burst > 0) { for (let i = 0; i < 3; i++) this.fx.sparkle({ x: w.x + rt[0] * (Math.random() - 0.5), y: w.y + 0.4 + Math.random() * 1.3, z: w.z + rt[1] * (Math.random() - 0.5) }, 1, { up: 1, spread: 1.4, size: 0.2, life: 0.7 }); }
    this.world.wide = this.shot === 'menu' || this.shot === 'intro'; this.runner.dim = this.shot === 'menu' ? 0.3 : 1;
    this.world.update(run, dt, this.time, w);
    this.#guardian(dt, run, w, f, rt, view);
    this.fx.update(dt, run.phase === 'running' && playing ? run.speed : 0, this.indoor > 0.5);
    this.#camera(dt, run, w, view);
    this.#light(dt); this.sky.follow(this.camera);
    const P2 = this.post; P2.hurt.value = damp(P2.hurt.value, run.phase === 'running' && playing ? run.chase * 0.95 : view.dead ? 0.8 : 0, 4, dt); P2.zoom.value = this.calm ? 0 : this.burst * 5 + sat((run.speed - 18) / 14) * 1.2;
  }

  #guardian(dt, run, w, f, rt, view) {
    const g = this.guardian, near = view.intro ?? (run.phase === 'running' ? run.chase : view.dead ? 1 : 0), show = this.shot !== 'menu' && (near > 0.06 || view.dead);
    g.group.visible = show; if (!show) { this.gap = 11; return; }
    if (view.introAt != null) { g.play(view.introAct); g.group.scale.setScalar(view.introScale); g.update(dt, this.time, { x: 0, y: 0, z: view.introAt, yaw: 0, speed: 15, anger: 1 }); if (g.pound) this.shake(0.22); return; }
    const goal = view.dead ? view.deadGap ?? 2.4 : lerp(10.5, 2.75, sat(near)); this.gap = damp(this.gap ?? 9, goal, view.dead ? 3 : 4, dt);
    const d = this.gap, swing = Math.max(0, d - 3.2) * 0.62 * (this.gSide ??= 1), sway = Math.sin(this.time * 2.2) * 0.35;
    g.group.scale.setScalar(0.64); g.play(view.dead ? (this.gap < 3.4 ? 'roar' : 'gallop') : near > 0.93 && run.stumble > run.rules.chaseTime - 0.7 ? 'grab' : 'gallop');
    // It keeps to the runner's own path, so walls and corners never swallow it
    const back = Math.max(-d, -run.s + 0.5); g.update(dt, this.time, { x: w.x + f[0] * (view.dead ? -d : back) + rt[0] * (swing + sway - run.x * 0.25), z: w.z + f[1] * (view.dead ? -d : back) + rt[1] * (swing + sway - run.x * 0.25), yaw: this.bodyYaw, speed: run.speed, anger: near });
    if (g.pound && d < 6.5) { this.shake(0.14 * sat((8 - d) / 5)); this.fx.puff({ x: g.group.position.x, y: 0, z: g.group.position.z }, 5, { size: 0.9, spread: 2.4 }); this.onPound?.(d); }
  }

  #place(pos, at, fov) { this.camera.position.copy(pos); this.camera.up.set(0, 1, 0); this.camera.lookAt(at); if (Math.abs(this.camera.fov - fov) > 0.01) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); } }

  #chase(run, w, out, at) {
    const tall = this.tall, sinY = Math.sin(this.camYaw), cosY = Math.cos(this.camYaw), back = lerp(4.9, 6.0, tall) + this.pull * 2.5 + this.burst * 0.9, up = lerp(2.75, 3.5, tall) + this.pull * 1.55 + this.lift * 0.45;
    const x = w.x + this.camOff.x, z = w.z + this.camOff.z;
    out.set(x + sinY * back, up, z + cosY * back); at.set(x - sinY * 7.5, 1.15 + this.lift * 0.34 - this.pull * 0.5, z - cosY * 7.5);
    return lerp(60, 72, tall) + (this.calm ? 0 : sat((run.speed - 11) / 16) * 7 + this.burst * 13);
  }

  #camera(dt, run, w, view) {
    const rt = RIGHT[run.seg.heading], k = 1 - Math.exp(-dt * 8.5), falling = run.falling;
    this.camOff.x += (-rt[0] * run.x * 0.34 - this.camOff.x) * k; this.camOff.z += (-rt[1] * run.x * 0.34 - this.camOff.z) * k;
    this.lift = damp(this.lift, falling ? 0 : Math.max(0, w.y), 9, dt); this.pull = damp(this.pull, run.phase === 'running' ? sat(run.chase * 1.1) : view.dead ? 1 : 0, 3.2, dt);
    let fov;
    if (this.shot === 'menu') {
      const t = this.time * 0.16, tall = this.tall; // hero framing: runner low, temple and ring above
      v.set(lerp(1.35, 0.5, tall) + Math.sin(t) * 0.22 + (view.px ?? 0) * 0.35, 0.86 + Math.sin(t * 1.7) * 0.05 + (view.py ?? 0) * 0.15, lerp(-4.9, -7.6, tall)); look.set(lerp(1.75, 0.05, tall), lerp(3.35, 2.55, tall), 6); fov = lerp(56, 68, tall);
    } else if (this.shot === 'intro') {
      const a = ease(sat(this.shotT / 2.1)), cf = this.#chase(run, w, v2, look), ang = lerp(Math.PI * 0.89, 0, a), rad = lerp(4.6, Math.hypot(v2.x - w.x, v2.z - w.z), a), h = lerp(1.05, v2.y, a) + Math.sin(a * Math.PI) * 1.7;
      v.set(w.x + Math.sin(ang) * rad, h, w.z + Math.cos(ang) * rad); look.set(lerp(0, look.x, a), lerp(2.2, look.y, a), lerp(3, look.z, a)); fov = lerp(lerp(56, 68, this.tall), cf, a); if (a >= 1) this.cut('chase');
    } else if (view.dead) { // drift back and up, and let the guardian fill the frame
      const cf = this.#chase(run, w, v, look), t = Math.min(1.6, this.shotT), o = ease(sat(t / 1.6)) * (this.calm ? 0.5 : 1.15); v2.set(v.x - w.x, 0, v.z - w.z).applyAxisAngle(this.camera.up.set(0, 1, 0), o); v.set(w.x + v2.x * 1.05, v.y * (falling ? 1.25 : 0.95), w.z + v2.z * 1.05); look.lerp(v2.set(w.x, Math.max(-2, w.y) + 0.9, w.z), ease(sat(t))); fov = cf - 6 * ease(sat(t));
    } else fov = this.#chase(run, w, v, look);
    this.fov = view.snap || this.shot !== 'chase' ? fov : damp(this.fov, fov, 6, dt);
    this.trauma = Math.max(0, this.trauma - dt * 1.5); const s = this.trauma * this.trauma * 0.34, t = this.time * 31;
    v.x += Math.sin(t * 1.1) * s; v.y += Math.sin(t * 1.37 + 2) * s; look.x += Math.sin(t * 0.9 + 4) * s * 1.6; look.y += Math.sin(t * 1.21 + 1) * s * 1.6;
    this.#place(v, look, this.fov);
    if (this.shot !== 'menu') this.camera.rotateZ(this.sideSpeed * -0.0042 + s * 0.12 * Math.sin(t));
  }

  /** Sun, eclipse, lightning and ambient light, all read from one night value. */
  #light(dt) {
    const n = this.night, dir = U.sunDir.value; v.copy(SUN_DAY).lerp(SUN_NIGHT, n).normalize();
    if (this.shot === 'menu' || this.shot === 'intro') { const a = this.shot === 'intro' ? ease(sat(this.shotT / 2.1)) : 0; v2.copy(RING).sub(this.camera.position).normalize(); dir.copy(v2).lerp(v, a).normalize(); this.keyDir ??= new Vector3(); this.keyDir.set(-0.62, 0.52, -0.42).lerp(v, a).normalize(); } else { dir.copy(v); this.keyDir = (this.keyDir ?? new Vector3()).copy(v); }
    this.flashT -= dt * n; if (this.flashT < 0) { this.flashT = 5 + Math.random() * 11; this.bolt = 1; this.onThunder?.(); } // storm
    this.bolt = Math.max(0, (this.bolt ?? 0) - dt * 2.4); const flash = this.calm ? this.bolt * 0.25 : this.bolt * (0.6 + 0.4 * Math.sin(this.time * 70)); U.flash.value = flash * n;
    const inn = this.indoor, warm = this.burst;
    lerpPair(P.sun, n, U.sunColor.value); this.sun.color.copy(U.sunColor.value); this.sun.intensity = lerp(3.7, 1.35, n) + flash * n * 5 + warm * 1.6; if (warm > 0.01) this.sun.color.lerp(c1.set('#FFD48A'), warm * 0.8 * n);
    lerpPair(P.ambientSky, n, this.hemi.color); lerpPair(P.ambientGround, n, this.hemi.groundColor); this.hemi.intensity = lerp(0.55, 0.62, n) * (1 - inn * 0.5) + flash * n * 1.4 + warm * n * 1.2;
    this.scene.environmentIntensity = lerp(0.62, 0.72, n) * (1 - inn * 0.42);
    // Snap the shadow camera to whole texels so shadows do not crawl
    const q = this.q, f = U.fwd.value, w = this.at, ahead = this.shot === 'menu' ? -6 : q.reach * 0.62; v.set(w.x + f.x * ahead, 0, w.z + f.z * ahead);
    const texel = (q.reach * 2) / q.shadow, right = v2.set(0, 1, 0).cross(this.keyDir).normalize(), rx = right.x, rz = right.z, a = Math.round((v.x * rx + v.z * rz) / texel) * texel - (v.x * rx + v.z * rz); v.x += rx * a; v.z += rz * a; const ux = this.keyDir.x, uz = this.keyDir.z, ul = Math.hypot(ux, uz) || 1, along = (v.x * ux + v.z * uz) / ul, st = texel / this.keyDir.y, b = Math.round(along / st) * st - along; v.x += (ux / ul) * b; v.z += (uz / ul) * b;
    this.sun.target.position.copy(v); this.sun.position.copy(v).addScaledVector(this.keyDir, 75); this.sun.target.updateMatrixWorld();
  }

  render() { this.post.render(); }
  dispose() {
    if (!this.scene) return;
    this.world.mirror?.dispose(); this.sky.dispose(); this.scene.environmentNode = this.scene.fogNode = null; this.post.dispose(); this.sun.shadow.dispose?.(); this.sun.dispose();
    this.scene.traverse((o) => { if (o.isMesh) { if (!Object.values(this.sculpts.meshes).includes(o.geometry)) o.geometry.dispose(); o.material.dispose(); if (o.isInstancedMesh) o.dispose(); } });
    this.scene.clear(); this.scene = null; // emptied, so nothing that remembers the old scene keeps its models
  }
  static guess() {
    const touch = navigator.maxTouchPoints > 1, cores = navigator.hardwareConcurrency ?? 4, small = Math.min(screen.width, screen.height) < 600;
    if (!navigator.gpu) return touch ? 'low' : 'medium';
    return small ? 'medium' : touch || cores >= 8 ? 'ultra' : 'high'; // tablets start high too: the timing decides
  }
}
export { TIERS };
