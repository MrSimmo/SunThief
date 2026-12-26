import { Color, Vector3 } from 'three/webgpu';
import { Fn, color, dot, float, fract, max, mix, positionLocal, saturate, uniform, vec2, vec3 } from 'three/tsl';

// The built-in smoothstep is undefined when its edges run high to low, and GPUs disagree about it.
// This one is defined both ways, so fades can be written in either direction.
export const smoothstep = (a, b, x) => { const t = saturate(float(x).sub(a).div(float(b).sub(a))); return t.mul(t).mul(float(3).sub(t.mul(2))); };

// Values every shader reads. `night` is 0 in Fun and 1 in Gritty, and glides between them live.
export const U = {
  night: uniform(0),
  time: uniform(0),
  runner: uniform(new Vector3()),
  fwd: uniform(new Vector3(0, 0, -1)),
  hill: uniform(0.0007),
  sway: uniform(0),
  sunDir: uniform(new Vector3(0.4, 0.5, -0.7)),
  sunColor: uniform(new Color(1, 1, 1)),
  flash: uniform(0),
  burst: uniform(0),
  calm: uniform(0),
};

/** Blend a daylight value into its night counterpart. Accepts colours or numbers. */
export const dn = (day, night) => (typeof day === 'number' ? mix(float(day), float(night), U.night) : mix(color(day), color(night), U.night));

// The world curves gently away from the runner. It hides the edge of the built track and makes hills.
// Meshes that use it have no rotation of their own, so local and world offsets are the same.
export const bend = Fn(([p]) => {
  const rel = p.xz.sub(U.runner.xz);
  const ahead = max(dot(rel, U.fwd.xz), 0);
  const side = vec2(U.fwd.z.negate(), U.fwd.x);
  const a2 = ahead.mul(ahead);
  const x = side.mul(a2.mul(U.sway));
  return vec3(p.x.add(x.x), p.y.sub(a2.mul(U.hill)), p.z.add(x.y));
});
export const bentPosition = bend(positionLocal);

export const hash12 = Fn(([p]) => {
  const q = fract(vec3(p.x, p.y, p.x).mul(0.1031)).toVar();
  q.addAssign(dot(q, q.yzx.add(33.33)));
  return fract(q.x.add(q.y).mul(q.z));
}).setLayout({ name: 'hash12', type: 'float', inputs: [{ name: 'p', type: 'vec2' }] });

export const hash22 = Fn(([p]) => {
  const q = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.103, 0.0973))).toVar();
  q.addAssign(dot(q, q.yzx.add(33.33)));
  return fract(q.xx.add(q.yz).mul(q.zy));
}).setLayout({ name: 'hash22', type: 'vec2', inputs: [{ name: 'p', type: 'vec2' }] });

export const pulse = (x, lo, hi, soft = 0.02) => smoothstep(lo - soft, lo + soft, x).mul(smoothstep(hi + soft, hi - soft, x));
