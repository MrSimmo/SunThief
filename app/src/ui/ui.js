import { MAX_LEVEL, POWERS, BURST, REVIVE_COST } from '../core/config.js';
import { GOAL_SETS, goalsFor, multiplierFor } from '../core/goals.js';
import { OUTFITS, UPGRADE_COST } from '../core/profile.js';
import { LOOKS } from '../gfx/runner.js';
import { touchFirst } from './input.js';

const $ = (s, r = document) => r.querySelector(s), nf = new Intl.NumberFormat('en');
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const gem = () => el('i', { className: 'gem', ariaHidden: 'true' });
export const num = (n) => nf.format(Math.floor(n));

const UPGRADES = [
  ['magnet', 'Magnet', 'Pulls shards in from every lane', (l) => `${POWERS.magnet.base + POWERS.magnet.per * l} seconds`],
  ['ward', 'Ward', 'Takes one hit for you', (l) => `${POWERS.ward.base + POWERS.ward.per * l} seconds`],
  ['double', 'Double', 'Doubles your score', (l) => `${POWERS.double.base + POWERS.double.per * l} seconds`],
  ['burst', 'Sunburst', 'Run through anything', (l) => `Charges with ${BURST.need - BURST.needPer * l} shards, lasts ${(BURST.time + BURST.timePer * l).toFixed(1)} seconds`],
];
export const POWER_LOOK = { magnet: ['Magnet', '#FF5A4D'], ward: ['Ward', '#46C8FF'], double: ['Double', '#FFC21A'] };
const CAUSES = { wall: 'You missed the turn.', caught: 'The guardian caught you.' };
const FELL = { causeway: 'You fell into the clouds.', jungle: 'You fell into a pit.', sanctum: 'You fell into the channel.' };
const HIT = { hurdle: 'You tripped on a low wall. Jump those.', beam: 'You ran into a beam. Slide under those.', pillar: 'You ran into a pillar.', swing: 'The pendulum got you.', roller: 'A boulder flattened you.' };
const COACH = { side: ['M22 60H98M74 34l26 26-26 26', 'translateX(12px)'], up: ['M60 98V22M34 46l26-26 26 26', 'translateY(-12px)'], down: ['M60 22V98M34 74l26 26 26-26', 'translateY(12px)'], left: ['M88 96V52H26M48 28L22 52l26 26', 'translateX(-12px)'] };

export class UI {
  constructor(store, on) {
    this.store = store; this.on = on; this.last = {}; this.sheetName = null; this.installer = null; this.offline = false;
    this.menu = $('#menu'); this.hud = $('#hud'); this.sheet = $('#sheet'); this.paused = $('#paused'); this.over = $('#over');
    $('#run').onclick = () => on.run(); $('#pause').onclick = () => on.pause(); $('#burst').onclick = () => on.burst();
    for (const b of document.querySelectorAll('[data-sheet]')) b.onclick = () => { on.tap(); this.open(b.dataset.sheet); };
    for (const d of [this.paused, this.over]) d.addEventListener('click', (e) => { const a = e.target.closest('[data-act]')?.dataset.act; if (a && performance.now() > (this.guard ?? 0)) on[a](); });
    this.paused.addEventListener('cancel', (e) => { e.preventDefault(); on.resume(); }); this.over.addEventListener('cancel', (e) => { e.preventDefault(); if (performance.now() > this.guard) on.menu(); });
    this.over.addEventListener('close', () => on.overClosed()); this.paused.addEventListener('close', () => on.pausedClosed());
    this.sheet.addEventListener('close', () => { this.sheetName = null; on.closed(); }); this.sheet.addEventListener('click', (e) => { if (e.target === this.sheet) this.sheet.close(); });
    $('#burst .rays').innerHTML = Array.from({ length: 12 }, (_, i) => `<path d="M46 -9L50 -20L54 -9Z" transform="rotate(${i * 30} 50 50)"/>`).join('');
    $('#burst-hint').textContent = touchFirst() ? 'Double tap' : 'Press Shift';
    this.#modeSwitch();
  }

  // ---- loading ----
  progress(k, text) { $('#dawn').setAttribute('cy', 128 - 66 * k); if (text) $('#veil-text').textContent = text; $('#veil').classList.remove('gone'); }
  ready() { $('#veil').classList.add('gone'); }
  fail(title, action, fn) { const v = $('#veil'); v.classList.remove('gone'); $('#veil-text').textContent = title; v.querySelector('button')?.remove(); if (action) { const b = el('button', { className: 'btn primary', textContent: action, onclick: fn }); v.append(b); b.focus(); } }

  // ---- mode switch ----
  #modeSwitch() {
    const arc = $('#arc'), sun = $('#sun'), radios = [...document.querySelectorAll('[name=mode]')]; let drag = false, moved = false;
    const place = (t) => { // the same curve the track is drawn with
      const b = (p0, p1, p2, p3) => (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t * t * p2 + t ** 3 * p3; sun.style.left = `${(b(18, 84, 84, 18) / 90) * 100}%`; sun.style.top = `${(b(14, 70, 170, 226) / 240) * 100}%`;
    };
    this.sunAt = 0; this.setSun = (t) => { this.sunAt = t; place(t); };
    const at = (e) => { const r = arc.getBoundingClientRect(); return Math.min(1, Math.max(0, ((e.clientY - r.top) / r.height - 14 / 240) / (212 / 240))); };
    const slide = (e) => { const t = at(e); moved = true; this.goal = t; this.setSun(t); // the glide in tick() must not pull against the finger
      this.on.drag(t); this.theme(t > 0.5 ? 'gritty' : 'fun'); };
    arc.addEventListener('pointerdown', (e) => { drag = true; moved = false; arc.setPointerCapture(e.pointerId); });
    arc.addEventListener('pointermove', (e) => { if (drag) slide(e); });
    const end = (e) => { if (!drag) return; drag = false; const next = moved ? (this.sunAt > 0.5 ? 'gritty' : 'fun') : at(e) > 0.5 ? 'gritty' : 'fun'; this.pickMode(next); };
    arc.addEventListener('pointerup', end); arc.addEventListener('pointercancel', end);
    for (const r of radios) r.addEventListener('change', () => this.pickMode(r.value));
    this.pickMode = (m, quiet = false) => { radios.find((r) => r.value === m).checked = true; this.goal = m === 'gritty' ? 1 : 0; this.theme(m); this.on.mode(m, quiet); this.#best(); };
  }
  theme(m) { if (document.documentElement.dataset.mode !== m) document.documentElement.dataset.mode = m; $('meta[name=theme-color]').content = m === 'gritty' ? '#12101F' : '#0E3A4A'; }
  /** The thumb glides to its pole, so tapping and arrow keys move the sun too. */
  tick(dt) { if (this.goal === undefined || this.menu.hidden) return; const d = this.goal - this.sunAt; if (Math.abs(d) > 0.001) this.setSun(Math.abs(d) < 0.004 ? this.goal : this.sunAt + d * Math.min(1, dt * 7)); }

  #best() { const d = this.store.data, b = d.best[d.mode]; $('#best').textContent = b ? `Best ${num(b)}` : ''; }
  show(name) { this.menu.hidden = name !== 'menu'; this.hud.hidden = name !== 'play'; if (name === 'menu') { this.#best(); } if (name !== 'play') this.coach(null); }

  // ---- in play ----
  set(id, v) { if (this.last[id] === v) return; this.last[id] = v; $('#' + id).textContent = v; }
  play(run) {
    this.set('score', num(run.score)); this.set('shards', num(run.shards)); const m = run.multiplier * (run.power.double > 0 ? 2 : 1); this.set('mult', m > 1 ? `×${m}` : '');
    const c = run.burst > 0 ? run.burst / (BURST.time + BURST.timePer * run.levels.burst) : run.charge, k = Math.round(c * 100); if (this.last.charge !== k) { this.last.charge = k; $('#burst').style.setProperty('--charge', k); }
    const full = run.charge >= 1; if (this.last.full !== full) { this.last.full = full; $('#burst').classList.toggle('full', full); }
    const live = Object.keys(run.power).filter((p) => run.power[p] > 0), key = live.join(); const box = $('#powers');
    if (this.last.powers !== key) { this.last.powers = key; box.replaceChildren(...live.map((p) => { const li = el('li', {}, POWER_LOOK[p][0], el('i')); li.dataset.p = p; li.lastChild.style.setProperty('--tone', POWER_LOOK[p][1]); return li; })); }
    for (const li of box.children) { const p = li.dataset.p, cfg = POWERS[p]; li.lastChild.style.setProperty('--left', `${Math.min(100, (run.power[p] / (cfg.base + cfg.per * run.levels[p])) * 100)}%`); }
  }
  coach(c) {
    const box = $('#coach'), key = c ? c.act + c.done : null; if (this.last.coach === key) return; this.last.coach = key; box.hidden = !c || c.done; if (!c || c.done) return;
    const touch = touchFirst(), words = { side: touch ? 'Swipe to dodge' : 'Left or right to dodge', up: touch ? 'Swipe up to jump' : 'Up to jump', down: touch ? 'Swipe down to slide' : 'Down to slide', left: touch ? 'Swipe left to turn' : 'Left to turn' };
    $('#coach-path').setAttribute('d', COACH[c.act][0]); box.style.setProperty('--push', COACH[c.act][1]); box.classList.add('push'); $('#coach p').textContent = words[c.act];
  }
  refresh() { this.#best(); if (this.sheet.open) this.render(); }
  toast(text, ms = 2600) { const p = el('p', { textContent: text }); const box = $('#toasts'); box.append(p); while (box.children.length > 3) box.firstChild.remove(); setTimeout(() => p.remove(), ms); }

  // ---- panels ----
  openPaused() { this.paused.showModal(); $('[data-act=resume]').focus(); }
  openOver(run, { best, shards, met, set, revive }) {
    const o = this.over; this.guard = performance.now() + 550; // a last-moment jump must not press a button
    $('#over-title').textContent = best ? 'New best' : 'Run over'; o.classList.toggle('best', best); $('#over-score').textContent = num(run.score);
    const why = run.cause === 'fall' ? FELL[run.seg.biomeName] : run.cause === 'hit' ? HIT[run.hitKind] ?? CAUSES.caught : CAUSES[run.cause] ?? 'You stopped.'; $('#over-line').textContent = `${why} ${num(run.dist)} m, ${num(shards)} shards.`;
    $('#over-goals').replaceChildren(...met.map((g) => el('li', { textContent: `Goal met: ${g}` })), ...(set ? [el('li', { textContent: `All three done. Your score is now ×${multiplierFor(this.store.data)} for good.` })] : []));
    const r = $('[data-act=revive]'); r.hidden = !revive; r.replaceChildren(el('span', { className: 'cost' }, 'Keep running for ', gem(), String(REVIVE_COST)));
    if (!o.open) o.showModal(); $('[data-act=again]').focus();
  }
  closeAll() { for (const d of [this.sheet, this.paused, this.over]) if (d.open) d.close(); }

  open(name) { this.sheetName = name; this.render(); if (!this.sheet.open) this.sheet.showModal(); $('.body', this.sheet).scrollTop = 0; }
  render() {
    const d = this.store.data, body = $('.body', this.sheet), T = { upgrades: 'Upgrades', runners: 'Runners', goals: 'Goals', settings: 'Settings' };
    const kept = document.activeElement?.dataset?.key; $('h2', this.sheet).textContent = T[this.sheetName]; $('.purse', this.sheet).hidden = this.sheetName === 'settings'; $('.purse span', this.sheet).textContent = num(d.shards); body.replaceChildren(...this[`_${this.sheetName}`](d)); if (kept) $(`[data-key="${kept}"]`, body)?.focus(); // keep the player's place after a purchase
  }
  /** `off` buttons stay focusable, so keyboard and screen-reader users can still find them. */
  #button(label, { key, off = false, ...props }) { const b = el('button', { type: 'button', className: 'btn', ...props }, ...[].concat(label)); if (key) b.dataset.key = key; if (off) b.setAttribute('aria-disabled', 'true'); return b; }
  _upgrades(d) {
    return UPGRADES.map(([k, name, what, now]) => { const l = d.levels[k], max = l >= MAX_LEVEL, cost = UPGRADE_COST[l];
      return el('div', { className: 'row' }, el('b', { textContent: name }), el('p', { textContent: `${what}. ${now(l)}.` }), el('div', { className: 'pips', role: 'img', ariaLabel: `Level ${l} of ${MAX_LEVEL}` }, ...Array.from({ length: MAX_LEVEL }, (_, i) => el('i', { className: i < l ? 'on' : '' }))),
        this.#button(max ? 'Full' : el('span', { className: 'cost' }, gem(), num(cost)), { key: k, off: max || d.shards < cost, ariaLabel: max ? `${name} is full` : `Upgrade ${name} for ${cost} shards`, onclick: () => { this.on.buy(this.store.buyLevel(k)); this.render(); } })); });
  }
  _runners(d) {
    return OUTFITS.map((o) => { const own = d.owned.includes(o.id), worn = d.outfit === o.id, sw = el('div', { className: 'swatches', ariaHidden: 'true' }, ...[3, 2, 4, 5, 6].map((i) => { const s = el('i'); s.style.background = LOOKS[o.id][i][d.mode === 'gritty' ? 1 : 0]; return s; }));
      const b = this.#button(worn ? 'Running' : own ? 'Choose' : el('span', { className: 'cost' }, gem(), num(o.cost)), { key: o.id, off: !own && d.shards < o.cost, onclick: () => { const ok = this.store.pickOutfit(o.id); this.on.buy(ok); if (ok) this.on.outfit(o.id); this.render(); } }); b.setAttribute('aria-pressed', worn); b.setAttribute('aria-label', worn ? `${o.name}, running now` : own ? `Choose ${o.name}` : `Buy ${o.name} for ${o.cost} shards`);
      return el('div', { className: 'row' }, el('b', { textContent: o.name }), el('p', { textContent: o.note }), sw, b); });
  }
  _goals(d) {
    const list = goalsFor(d); if (!list.length) return [el('p', { className: 'note', textContent: `Every goal is done. Your score is ×${multiplierFor(d)} for good.` })];
    return [el('p', { className: 'note', textContent: `Finish all three to raise your score from ×${multiplierFor(d)} to ×${multiplierFor(d) + 1} for good. Set ${d.goalSet + 1} of ${GOAL_SETS.length}.` }), ...list.map((g) => { const bar = el('div', { className: 'meter' }, el('i')); bar.firstChild.style.width = `${(g.have / g.n) * 100}%`; return el('div', { className: 'row' }, el('b', { textContent: g.text }), el('span', { textContent: g.done ? 'Done' : `${num(g.have)} of ${num(g.n)}` }), bar); })];
  }
  _settings(d) {
    const s = d.settings, row = (name, note, ctl) => el('label', { className: 'row' }, el('b', { textContent: name }), ...(note ? [el('p', { textContent: note })] : []), ctl);
    const range = (k) => { const i = el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: s[k], className: 'ctl' }); i.oninput = () => { s[k] = Number(i.value); this.on.volume(s); }; i.onchange = () => this.store.save(); return i; };
    const flip = (on, fn) => { const i = el('input', { type: 'checkbox', checked: on }); i.setAttribute('role', 'switch'); i.onchange = () => { fn(i.checked); this.store.save(); }; return el('span', { className: 'switch ctl' }, i, el('i')); };
    const q = el('select', { className: 'ctl' }, ...[['auto', 'Automatic'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']].map(([v, t]) => el('option', { value: v, textContent: t, selected: s.quality === v }))); q.onchange = () => { s.quality = q.value; this.store.save(); this.on.quality(); };
    const out = [row('Graphics', this.on.gpuNote(), q), row('Music', '', range('music')), row('Effects', '', range('sound'))];
    if ('vibrate' in navigator && touchFirst()) out.push(row('Vibration', '', flip(s.haptics, (v) => { s.haptics = v; })));
    out.push(row('Reduce motion', 'No camera shake, blur or speed zoom', flip(this.on.calm(), (v) => { s.calm = v; this.on.setCalm(v); })));
    out.push(el('p', { className: 'note', id: 'offline-note', textContent: this.offlineText() }));
    if (this.installer) out.push(this.#button('Install Sunthief', { onclick: async (e) => { const p = this.installer; this.installer = null; e.target.disabled = true; await p.prompt(); } }));
    const coach = this.#button('Show the moves on the next run', { onclick: (e) => { d.coached = false; this.store.save(); e.target.disabled = true; e.target.textContent = 'The next run shows the moves'; } });
    let armed = false; const wipe = this.#button('Erase all progress', { className: 'btn danger', onclick: (e) => { if (!armed) { armed = true; e.target.textContent = 'Tap again to erase everything'; return; } this.on.wipe(); } });
    out.push(el('div', { className: 'stack' }, coach, wipe)); return out;
  }
  offlineText() {
    const home = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true, apple = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (!this.offline) return 'Saving the game for offline play. Stay online for a moment.';
    if (home) return 'Saved on this device. It plays with no connection, for as long as you keep it.';
    return apple ? 'Saved for offline play. To keep it for good, tap Share, then Add to Home Screen.' : 'Saved for offline play. Install it to keep it for good.';
  }
  setOffline(v) { this.offline = v; const n = $('#offline-note'); if (n) n.textContent = this.offlineText(); }
}
