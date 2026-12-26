import { Euler, Group } from 'three/webgpu';
import { rig } from './figures.js';
import { figureMaterial } from './materials.js';

const D = Math.PI / 180, TAU = Math.PI * 2, e = new Euler(), lerp = (a, b, t) => a + (b - a) * t;

/** The keeper of the temple. Gallops on its fists behind the runner. */
export class Guardian {
  constructor(scene, sculpts, noise) {
    this.mat = figureMaterial(noise, { molten: 2.3, eyes: 1, instanced: false });
    const { mesh, by } = rig(sculpts.meshes.guardian, this.mat, sculpts.bones.guardian);
    this.group = new Group(); this.group.add(mesh); this.b = by; this.group.visible = false; scene.add(this.group);
    this.phase = 0; this.pound = false; this.act = 'gallop'; this.actT = 0;
    this.v = { hipY: 0, pitch: 0, chest: 0, head: 0, headY: 0, jaw: 0, aL: 0, aR: 0, oL: 0, oR: 0, eL: 0, eR: 0, tL: 0, tR: 0, kL: 0, kR: 0, roll: 0, twist: 0 };
  }
  play(act) { if (act !== this.act) { this.act = act; this.actT = 0; } }
  update(dt, t, { x, y = 0, z, yaw, speed = 12, anger = 0 }) {
    this.actT += dt; const prev = this.phase; this.phase += dt * lerp(1.35, 1.95, Math.min(1, speed / 26)); const u = this.phase, s = Math.sin(u * TAU), c = Math.cos(u * TAU), T = this.actT;
    let g, k = 10;
    if (this.act === 'gallop') g = { hipY: 0.24 * Math.max(0, s) - 0.05, pitch: -14 + 13 * c, chest: -10 - 9 * c, head: 20 - 6 * c, headY: 5 * Math.sin(t * 2), jaw: 9 + 6 * s, aL: 20 + 44 * Math.sin(u * TAU + 0.5), aR: 20 + 44 * Math.sin(u * TAU - 0.2), oL: 0, oR: 0, eL: 18 + 26 * Math.max(0, c), eR: 18 + 26 * Math.max(0, Math.cos(u * TAU - 0.6)), tL: 14 - 46 * s, tR: 14 - 46 * Math.sin(u * TAU - 0.5), kL: 40 + 30 * c, kR: 40 + 30 * Math.cos(u * TAU - 0.5), roll: 3 * Math.sin(u * TAU * 0.5), twist: 0 };
    else if (this.act === 'roar') { const r = Math.min(1, T * 3.2), sh = Math.sin(t * 46) * 2.2 * r; g = { hipY: 0.18 * r, pitch: 16 * r, chest: 14 * r, head: -26 * r + sh, headY: sh * 1.5, jaw: 38 * r, aL: -18, aR: -18, oL: 52 * r, oR: 52 * r, eL: 34, eR: 34, tL: 6, tR: 6, kL: 14, kR: 14, roll: 0, twist: sh }; k = 12; }
    else if (this.act === 'grab') { const r = Math.min(1, T * 2.6); g = { hipY: -0.1, pitch: -22 * r, chest: -18 * r, head: 14, headY: 0, jaw: 30, aL: 84 * r, aR: 84 * r, oL: 8 - 26 * r, oR: 8 - 26 * r, eL: 30 * r, eR: 30 * r, tL: 24, tR: -10, kL: 30, kR: 30, roll: 0, twist: 0 }; k = 13; }
    else { const b = Math.sin(t * 1.4); g = { hipY: 0.03 * b, pitch: 0, chest: 2 * b, head: 6 + 3 * b, headY: 8 * Math.sin(t * 0.6), jaw: 3, aL: 4, aR: 4, oL: 2, oR: 2, eL: 6, eR: 6, tL: 0, tR: 0, kL: 0, kR: 0, roll: 0, twist: 0 }; k = 4; }
    const v = this.v, m = 1 - Math.exp(-dt * k); for (const n in v) v[n] = lerp(v[n], g[n], m);
    this.pound = this.act === 'gallop' && Math.floor(prev) !== Math.floor(this.phase);
    const b = this.b, rot = (bone, rx, ry = 0, rz = 0) => bone.quaternion.setFromEuler(e.set(rx * D, ry * D, rz * D, 'YXZ'));
    b.hips.position.y = b.hips.userData.rest.y + v.hipY; rot(b.hips, v.pitch, 0, v.roll); rot(b.chest, v.chest, v.twist); rot(b.head, v.head, v.headY); rot(b.jaw, -v.jaw);
    for (const [L, sg] of [['L', -1], ['R', 1]]) { rot(b['arm' + L], v['a' + L], 0, sg * v['o' + L]); rot(b['fore' + L], v['e' + L]); rot(b['hand' + L], -v['e' + L] * 0.4); rot(b['thigh' + L], v['t' + L]); rot(b['shin' + L], -v['k' + L]); rot(b['foot' + L], v['k' + L] * 0.4); }
    this.group.position.set(x, y, z); this.group.rotation.set(0, yaw, 0); this.mat.userData.anger.value = lerp(this.mat.userData.anger.value, anger, Math.min(1, dt * 5));
  }
}
