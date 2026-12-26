import { MAX_LEVEL } from './config.js';
import { GOAL_SETS } from './goals.js';

export const KEY = 'sunthief.profile';
export const UPGRADE_COST = [100, 250, 600, 1400, 3000];
export const OUTFITS = [
  { id: 'dawn', name: 'Wren', cost: 0, note: 'Teal scarf, quick feet' },
  { id: 'ember', name: 'Cinder', cost: 500, note: 'Coal coat, copper boots' },
  { id: 'jade', name: 'Moss', cost: 1500, note: 'Leaf green, sun-bleached hair' },
  { id: 'royal', name: 'Regent', cost: 4000, note: 'Violet and gold' },
];

const fresh = () => ({
  v: 1, mode: 'fun', shards: 0, coached: false, runs: 0, metres: 0,
  best: { fun: 0, gritty: 0 }, levels: { magnet: 0, ward: 0, double: 0, burst: 0 },
  outfit: 'dawn', owned: ['dawn'], goalSet: 0, goalHave: [0, 0, 0],
  settings: { quality: 'auto', music: 0.7, sound: 0.9, haptics: true, calm: null },
  tuned: null, trying: null,
});

const num = (v, lo, hi, d) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const int = (v, lo, hi, d) => Math.floor(num(v, lo, hi, d));

/** Accept only values that make sense, so a damaged or edited save can never break the game. */
export function clean(raw) {
  const p = fresh();
  if (!raw || typeof raw !== 'object') return p;
  const big = 1e12;
  p.mode = raw.mode === 'gritty' ? 'gritty' : 'fun';
  p.shards = int(raw.shards, 0, big, 0); p.runs = int(raw.runs, 0, big, 0); p.metres = int(raw.metres, 0, big, 0);
  p.coached = raw.coached === true;
  for (const m of ['fun', 'gritty']) p.best[m] = int(raw.best?.[m], 0, big, 0);
  for (const k in p.levels) p.levels[k] = int(raw.levels?.[k], 0, MAX_LEVEL, 0);
  if (Array.isArray(raw.owned)) p.owned = OUTFITS.filter((o) => o.cost === 0 || raw.owned.includes(o.id)).map((o) => o.id);
  if (p.owned.includes(raw.outfit)) p.outfit = raw.outfit;
  p.goalSet = int(raw.goalSet, 0, GOAL_SETS.length, 0);
  if (Array.isArray(raw.goalHave)) p.goalHave = [0, 1, 2].map((i) => int(raw.goalHave[i], 0, big, 0));
  const s = raw.settings ?? {};
  if (['auto', 'low', 'medium', 'high', 'ultra'].includes(s.quality)) p.settings.quality = s.quality;
  p.settings.music = num(s.music, 0, 1, 0.7); p.settings.sound = num(s.sound, 0, 1, 0.9);
  p.settings.haptics = s.haptics !== false; p.settings.calm = typeof s.calm === 'boolean' ? s.calm : null;
  if (raw.tuned && typeof raw.tuned.key === 'string' && ['low', 'medium', 'high', 'ultra'].includes(raw.tuned.tier)) p.tuned = { tier: raw.tuned.tier, key: raw.tuned.key.slice(0, 200), scale: num(raw.tuned.scale, 0.5, 1, 1) };
  if (['low', 'medium', 'high', 'ultra'].includes(raw.trying)) p.trying = raw.trying;
  return p;
}

/** Load and save. Storage may be blocked (private windows), so failures only cost persistence. */
export class Store {
  constructor(storage) { this.storage = storage; this.data = clean(this.#read()); }
  #read() { try { return JSON.parse(this.storage.getItem(KEY)); } catch { return null; } }
  save() { if (this.erased) return false; try { this.storage.setItem(KEY, JSON.stringify(this.data)); return true; } catch { return false; } }

  /** Remove this game's data only: other sites can share the origin, as on GitHub Pages. */
  erase() { this.erased = true; try { this.storage.removeItem(KEY); } catch { /* storage blocked */ } }
  /** Take on what another tab has saved. The object stays the same, since the whole game holds it. */
  adopt(text) { try { Object.assign(this.data, clean(JSON.parse(text))); } catch { /* not ours to repair */ } }

  buyLevel(k) {
    const d = this.data;
    if (!Object.hasOwn(d.levels, k)) return false;
    const lvl = d.levels[k];
    if (lvl >= MAX_LEVEL || d.shards < UPGRADE_COST[lvl]) return false;
    d.shards -= UPGRADE_COST[lvl]; d.levels[k]++; this.save(); return true;
  }
  pickOutfit(id) {
    const d = this.data, o = OUTFITS.find((x) => x.id === id);
    if (!o) return false;
    if (!d.owned.includes(id)) { if (d.shards < o.cost) return false; d.shards -= o.cost; d.owned.push(id); }
    d.outfit = id; this.save(); return true;
  }
}
