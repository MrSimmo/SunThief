// All sound is synthesised. One lookahead scheduler plays the score; effects are small voices.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mtof = (m) => 440 * 2 ** ((m - 69) / 12);

// Fun: D major pentatonic, kalimba over hand drums. Gritty: D phrygian, low strings and war drums.
const SCORE = {
  fun: {
    bpm: 116, chords: [[50, 57, 62, 66], [47, 54, 59, 62], [43, 50, 55, 59], [45, 52, 57, 61]],
    lead: [[74, 0, 78, 0, 81, 0, 78, 76, 0, 74, 0, 76, 78, 0, 74, 0], [71, 0, 74, 0, 78, 0, 74, 71, 0, 69, 0, 71, 74, 0, 76, 0], [79, 0, 78, 0, 74, 0, 71, 74, 0, 79, 0, 78, 74, 0, 71, 0], [76, 0, 73, 0, 76, 0, 81, 78, 0, 76, 0, 73, 69, 0, 73, 0]],
    bass: [1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0], low: [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0], hand: [0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 1, 1], shake: [1, 0.4, 0.7, 0.4, 1, 0.4, 0.7, 0.4, 1, 0.4, 0.7, 0.4, 1, 0.4, 0.7, 0.6],
  },
  gritty: {
    bpm: 132, chords: [[38, 45, 50, 53], [39, 46, 51, 55], [36, 43, 48, 51], [38, 45, 50, 57]],
    lead: [[62, 0, 0, 63, 0, 62, 0, 0, 57, 0, 0, 58, 0, 57, 0, 0], [63, 0, 0, 65, 0, 63, 0, 0, 58, 0, 0, 60, 0, 58, 0, 0], [60, 0, 0, 62, 0, 60, 0, 0, 55, 0, 0, 57, 0, 55, 0, 0], [62, 0, 63, 0, 65, 0, 63, 0, 62, 0, 0, 0, 57, 0, 58, 0]],
    bass: [1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 1], low: [1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0], hand: [0, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0, 1, 0, 0, 1, 1], shake: [0.5, 0, 0.8, 0, 0.5, 0, 0.8, 0.3, 0.5, 0, 0.8, 0, 0.5, 0.3, 0.8, 0.3],
  },
};

export class Sound {
  constructor() { this.ctx = null; this.mode = 'fun'; this.heat = 0; this.want = 0; this.vol = { music: 0.7, sound: 0.9 }; this.step = 0; this.next = 0; this.chain = 0; this.chainT = 0; this.playing = false; }

  /** Browsers only allow sound after a tap or key press, so this runs from the first input. */
  unlock() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); return; }
    const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext; if (!AC) return;
    let c; try { c = new AC({ latencyHint: 'interactive' }); } catch { return; }
    this.ctx = c;
    const comp = c.createDynamicsCompressor(); Object.assign(comp.threshold, { value: -14 }); comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.18; comp.connect(c.destination);
    this.master = c.createGain(); this.master.connect(comp);
    this.music = c.createGain(); this.fx = c.createGain(); this.duck = c.createGain(); this.music.connect(this.duck).connect(this.master); this.fx.connect(this.master);
    this.verb = c.createConvolver(); this.verb.buffer = this.#hall(2.6); const wet = c.createGain(); wet.gain.value = 0.34; this.verb.connect(wet).connect(this.master);
    this.sendM = c.createGain(); this.sendM.gain.value = 0.4; this.music.connect(this.sendM).connect(this.verb); this.sendF = c.createGain(); this.sendF.gain.value = 0.22; this.fx.connect(this.sendF).connect(this.verb);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.#ambience(); this.volumes(this.vol); c.resume?.().catch(() => {});
  }
  // The kalimba score is far quieter than strings and war drums, so Fun gets more gain.
  volumes(v) { this.vol = { ...this.vol, ...v }; if (!this.ctx) return; const t = this.ctx.currentTime; this.music.gain.setTargetAtTime(this.vol.music ** 1.5 * (this.mode === 'fun' ? 1.05 : 0.55), t, 0.05); this.fx.gain.setTargetAtTime(this.vol.sound ** 1.5 * 0.95, t, 0.05); }
  #hall(sec) { const c = this.ctx, n = c.sampleRate * sec, b = c.createBuffer(2, n, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let lp = 0; for (let i = 0; i < n; i++) { const k = i / n; lp += ((Math.random() * 2 - 1) - lp) * (0.75 - 0.6 * k); d[i] = lp * (1 - k) ** 3.2; } } return b; }
  #ambience() { // wind by day, rain and rumble by night
    const c = this.ctx, mk = (type, f, q) => { const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(b).connect(g).connect(this.fx); s.start(0, Math.random()); return { b, g }; };
    this.wind = mk('bandpass', 420, 0.7); this.rain = mk('highpass', 2600, 0.3); this.rumble = mk('lowpass', 70, 0.8);
  }

  // ---- voices ----
  #env(at, peak, a, d, out = this.fx) { const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), at + a); g.gain.exponentialRampToValueAtTime(0.0001, at + a + d); g.connect(out); return g; }
  tone(f, { at = this.ctx.currentTime, type = 'sine', a = 0.004, d = 0.3, v = 0.2, to = null, out = this.fx, det = 0 } = {}) { const o = this.ctx.createOscillator(); o.type = type; o.detune.value = det; o.frequency.setValueAtTime(f, at); if (to) o.frequency.exponentialRampToValueAtTime(to, at + a + d); o.connect(this.#env(at, v, a, d, out)); o.start(at); o.stop(at + a + d + 0.05); }
  hiss({ at = this.ctx.currentTime, type = 'bandpass', f = 1200, to = null, q = 1, a = 0.004, d = 0.2, v = 0.2, out = this.fx } = {}) { const s = this.ctx.createBufferSource(); s.buffer = this.noise; const b = this.ctx.createBiquadFilter(); b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, at); if (to) b.frequency.exponentialRampToValueAtTime(to, at + a + d); s.connect(b).connect(this.#env(at, v, a, d, out)); s.start(at, Math.random() * 1.5, a + d + 0.05); }
  drum(at, f, v, d = 0.28, out = this.music) { this.tone(f * 2.1, { at, d, v, to: f, out, a: 0.002 }); this.hiss({ at, f: f * 9, q: 0.7, d: 0.05, v: v * 0.45, out }); }
  kalimba(at, m, v) { const f = mtof(m), out = this.music; this.tone(f, { at, d: 0.75, v, out, a: 0.002 }); this.tone(f * 2.76, { at, d: 0.14, v: v * 0.26, out, a: 0.001 }); this.tone(f * 5.4, { at, d: 0.05, v: v * 0.12, out, a: 0.001 }); }
  string(at, m, v, len) { const c = this.ctx, lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(260, at); lp.frequency.linearRampToValueAtTime(700 + 1500 * this.heat, at + len * 0.4); lp.Q.value = 1.2; const g = c.createGain(); g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(v, at + 0.07); g.gain.setTargetAtTime(0.0001, at + len * 0.7, 0.09); lp.connect(g).connect(this.music); for (const det of [-9, 7]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det; o.connect(lp); o.start(at); o.stop(at + len + 0.4); } }

  // ---- score ----
  start(mode, heat = 0) { this.mode = mode; this.want = heat; this.volumes({}); if (!this.ctx || this.playing) return; this.playing = true; this.step = 0; this.next = this.ctx.currentTime + 0.08; }
  /** Call every frame. Heat runs from 0 (menu) to 1 (flat out) and adds layers. */
  tick(dt, { night = 0, speed = 0, indoor = 0 } = {}) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime;
    this.chainT -= dt; if (this.chainT < 0) this.chain = 0;
    this.heat += (this.want - this.heat) * Math.min(1, dt * 0.9);
    this.wind.g.gain.setTargetAtTime((0.035 + speed * 0.0035) * (1 - indoor * 0.6), t, 0.2); this.wind.b.frequency.setTargetAtTime(320 + speed * 22, t, 0.2); this.rain.g.gain.setTargetAtTime(night * 0.055 * (1 - indoor * 0.75), t, 0.3); this.rumble.g.gain.setTargetAtTime(night * (0.1 + indoor * 0.12), t, 0.4);
    if (!this.playing) return;
    if (this.next < t - 0.3) this.next = t + 0.05; // tab was asleep
    while (this.next < t + 0.14) { this.#beat(this.next); this.next += 60 / (SCORE[this.mode].bpm + this.heat * 14) / 4; this.step++; }
  }
  #beat(at) {
    const s = SCORE[this.mode], i = this.step % 16, bar = Math.floor(this.step / 16), ch = s.chords[bar % 4], h = this.heat, fill = bar % 8 === 7;
    if (this.mode === 'fun') {
      const m = s.lead[bar % 4][i]; if (m && (h > 0.12 || i % 4 === 0)) this.kalimba(at, m + (bar % 8 > 3 && i % 8 === 4 ? 12 : 0), 0.13); if (i % 4 === 2) this.kalimba(at, ch[(i >> 2) % 4] + 12, 0.055);
      if (s.bass[i] && h > 0.15) this.tone(mtof(ch[0] - 12), { at, type: 'triangle', d: 0.22, v: 0.24, out: this.music });
      if (i === 0) for (const n of ch) this.tone(mtof(n + 12), { at, type: 'sine', a: 0.35, d: 2.1, v: 0.03, out: this.music });
      if (h > 0.3) { if (s.low[i]) this.drum(at, 62, 0.42); if (s.hand[i] || (fill && i > 11)) this.drum(at, 190 + (i % 3) * 38, 0.15 * (0.6 + h * 0.5), 0.1); } if (h > 0.5) this.hiss({ at, type: 'highpass', f: 7000, d: 0.035, v: 0.055 * s.shake[i], out: this.music });
      if (h > 0.75 && i % 4 === 0) this.kalimba(at, ch[2] + 24, 0.05);
    } else {
      if (i === 0) { this.string(at, ch[0], 0.1, 1.6); this.string(at, ch[1], 0.06, 1.6); }
      if (s.bass[i] && h > 0.2) this.string(at, ch[0], 0.05 + h * 0.05, 0.1);
      if (s.low[i] && h > 0.1) this.drum(at, 46, 0.62, 0.42); if (h > 0.4 && (s.hand[i] || (fill && i > 9))) this.drum(at, 92 + (i % 2) * 26, 0.24 * (0.5 + h * 0.6), 0.16);
      if (h > 0.55 && i % 4 === 2) this.hiss({ at, f: 3300, q: 3, d: 0.06, v: 0.1, out: this.music }); if (h > 0.6) this.hiss({ at, type: 'highpass', f: 8200, d: 0.025, v: 0.045 * s.shake[i], out: this.music });
      const m = s.lead[bar % 4][i]; if (m && (h > 0.65 || (bar % 2 === 1 && h > 0.25))) { this.tone(mtof(m), { at, type: 'triangle', a: 0.02, d: 0.42, v: 0.085, out: this.music }); this.tone(mtof(m + 12), { at, type: 'sine', a: 0.02, d: 0.3, v: 0.03, out: this.music }); }
    }
  }

  /** One-shot effects by name. Silent until unlocked. */
  play(name, x = 0) {
    if (!this.ctx || this.ctx.state !== 'running') return; const c = this.ctx, t = c.currentTime, night = this.mode === 'gritty';
    const fx = {
      step: () => { this.hiss({ f: (night ? 900 : 1500) + Math.random() * 500, q: 0.8, d: 0.045, v: 0.055 }); this.tone(95 + Math.random() * 20, { d: 0.05, v: 0.06, to: 60 }); },
      lane: () => this.hiss({ f: 900, to: 2100, q: 1.4, a: 0.03, d: 0.11, v: 0.12 }),
      jump: () => { this.hiss({ f: 500, to: 2400, q: 1, a: 0.03, d: 0.22, v: 0.15 }); if (!night) this.tone(330, { type: 'triangle', to: 660, d: 0.13, v: 0.07 }); },
      land: () => { this.tone(130, { to: 48, d: 0.14, v: 0.26 }); this.hiss({ f: 700, q: 0.6, d: 0.1, v: 0.16 }); },
      slide: () => this.hiss({ f: 1700, to: 520, q: 0.8, a: 0.02, d: 0.5, v: 0.16 }),
      turn: () => { this.hiss({ f: 400, to: 1700, q: 1.6, a: 0.06, d: 0.24, v: 0.2 }); },
      shard: () => { this.chain = Math.min(14, this.chain + 1); this.chainT = 0.7; const sc = night ? [0, 1, 5, 7, 8] : [0, 2, 4, 7, 9], k = this.chain - 1, m = (night ? 74 : 79) + sc[k % 5] + 12 * Math.floor(k / 5); this.tone(mtof(m), { d: 0.2, v: 0.1 }); this.tone(mtof(m + 12), { d: 0.12, v: 0.045, at: t + 0.02 }); this.tone(mtof(m) * 2.76, { d: 0.05, v: 0.03 }); },
      big: () => [0, 4, 7, 12, 16].forEach((k, i) => this.tone(mtof(79 + k), { at: t + i * 0.045, d: 0.35, v: 0.1 })),
      pickup: () => { [0, 7, 12, 19].forEach((k, i) => this.tone(mtof(67 + k), { at: t + i * 0.055, type: 'triangle', d: 0.3, v: 0.13 })); this.hiss({ type: 'highpass', f: 4000, a: 0.1, d: 0.4, v: 0.05 }); },
      charged: () => [0, 5, 12].forEach((k, i) => this.tone(mtof(74 + k), { at: t + i * 0.09, type: 'triangle', d: 0.5, v: 0.12 })),
      burst: () => { this.tone(70, { to: 340, a: 0.02, d: 0.9, v: 0.4, type: 'sawtooth' }); this.hiss({ f: 260, to: 6200, q: 0.5, a: 0.1, d: 1.1, v: 0.5 }); [0, 7, 12, 16].forEach((k) => this.tone(mtof(62 + k), { at: t + 0.12, a: 0.05, d: 1.6, v: 0.09, type: 'triangle' })); },
      smash: () => { this.tone(160, { to: 36, d: 0.34, v: 0.55 }); this.hiss({ f: 900, to: 180, q: 0.5, d: 0.42, v: 0.5 }); for (let i = 0; i < 5; i++) this.hiss({ at: t + 0.05 + Math.random() * 0.28, f: 700 + Math.random() * 1800, q: 4, d: 0.04, v: 0.16 }); },
      wardBreak: () => { for (let i = 0; i < 7; i++) this.tone(1300 + Math.random() * 2600, { at: t + i * 0.022, d: 0.25, v: 0.06, type: 'triangle' }); fx.smash(); },
      near: () => this.hiss({ f: 2600, to: 700, q: 2.4, a: 0.015, d: 0.16, v: 0.22 }),
      stumble: () => { this.tone(120, { to: 52, d: 0.2, v: 0.42 }); this.hiss({ f: 500, q: 0.7, d: 0.24, v: 0.32 }); fx.roar(0.6); },
      pound: () => { const v = clamp(1 - x / 8, 0.05, 1); this.tone(74, { to: 30, d: 0.24, v: 0.5 * v }); this.hiss({ type: 'lowpass', f: 240, d: 0.16, v: 0.5 * v }); },
      roar: (k = 1) => { const g = this.#env(t, 0.34 * k, 0.09, 1.05), f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.6; f.frequency.setValueAtTime(260, t); f.frequency.linearRampToValueAtTime(620, t + 0.3); f.frequency.linearRampToValueAtTime(210, t + 1.1); f.connect(g); for (const [b, d] of [[58, 0], [62.4, 9], [87, -14]]) { const o = c.createOscillator(), lfo = c.createOscillator(), lg = c.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(b * 1.35, t); o.frequency.exponentialRampToValueAtTime(b * 0.7, t + 1.1); o.detune.value = d; lfo.frequency.value = 27 + Math.random() * 9; lg.gain.value = 13; lfo.connect(lg).connect(o.frequency); o.connect(f); o.start(t); lfo.start(t); o.stop(t + 1.25); lfo.stop(t + 1.25); } this.hiss({ type: 'lowpass', f: 700, to: 160, a: 0.08, d: 0.9, v: 0.42 * k }); },
      hit: () => { this.tone(180, { to: 28, d: 0.5, v: 0.75 }); this.hiss({ f: 420, to: 90, q: 0.4, d: 0.5, v: 0.6 }); },
      fall: () => { this.tone(night ? 300 : 620, { to: night ? 60 : 130, a: 0.03, d: 0.95, v: 0.15, type: 'triangle' }); this.hiss({ f: 1600, to: 260, q: 0.8, a: 0.2, d: 0.9, v: 0.24 }); },
      over: () => (night ? [50, 49, 45, 38] : [74, 71, 67, 62]).forEach((m, i) => this.tone(mtof(m), { at: t + 0.12 + i * 0.17, type: 'triangle', d: 0.7, v: 0.13 })),
      best: () => [62, 66, 69, 74, 78, 81].forEach((m, i) => this.tone(mtof(m + 12), { at: t + i * 0.075, type: 'triangle', d: 0.55, v: 0.12 })),
      goal: () => [74, 78, 81, 86].forEach((m, i) => this.tone(mtof(m), { at: t + i * 0.06, d: 0.35, v: 0.11 })),
      tap: () => this.tone(night ? 240 : 520, { to: night ? 170 : 700, d: 0.06, v: 0.12, type: 'triangle' }),
      buy: () => { fx.pickup(); this.tone(1980, { at: t + 0.2, d: 0.4, v: 0.06 }); }, deny: () => this.tone(150, { to: 110, d: 0.14, v: 0.2, type: 'square' }),
      thunder: () => { this.hiss({ type: 'lowpass', f: 1300, to: 80, a: 0.02, d: 2.4, v: 0.55, at: t + 0.15 }); this.tone(52, { to: 26, a: 0.05, d: 1.9, v: 0.32, at: t + 0.2 }); },
      grind: () => { this.hiss({ type: 'lowpass', f: 300, a: 0.2, d: 1.2, v: 0.6 }); this.tone(41, { a: 0.1, d: 1.1, v: 0.4, type: 'sawtooth' }); },
    }; fx[name]?.(x || undefined);
  }
  /** Drop the music for a beat, then bring it back. */
  dip(to = 0.25, back = 1.2) { if (!this.ctx) return; const g = this.duck.gain, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(to, t, 0.03); g.setTargetAtTime(1, t + back, 0.4); }
  sleep() { this.ctx?.suspend().catch(() => {}); }
  wake() { this.ctx?.resume().catch(() => {}); }
}
