import { AdditiveBlending, Color, DoubleSide, MeshBasicNodeMaterial, MeshStandardNodeMaterial, Vector4 } from 'three/webgpu';
import {
  Fn, abs, attribute, cameraPosition, clamp, color, cos, dot, float, floor, fract, length, max, min, mix, normalMap, normalView, normalWorld, normalize, oneMinus, positionLocal, positionViewDirection, positionWorld, pow, saturate, select, sin, step, texture, transformNormalToView, uniform, uniformArray, uv, varying, vec2, vec3, vec4, vertexStage,
} from 'three/tsl';
import { U, bend, bentPosition, dn, hash12, hash22, smoothstep } from './shared.js';
import { P } from './palette.js';
import { air } from './sky.js';

const col = (hex) => new Color(hex);
const pair = (p) => dn(p[0], p[1]);

/** Day-only props sink away at night and night-only props rise. `mode` is 0 by day, 0.5 always, 1 by night. */
const present = (mode) => select(mode.lessThan(0.25), U.night, select(mode.greaterThan(0.75), U.night.oneMinus(), float(0)));

/** Expanding rings where rain lands. Returns a small xz slope. */
const ripples = Fn(([p]) => {
  let s = vec2(0);
  for (let i = 0; i < 2; i++) {
    const q = p.mul(1.7 + i * 0.9).add(i * 13.7), c = floor(q), rnd = hash22(c.add(i * 7));
    const t = fract(U.time.mul(0.9).add(rnd.x)), d = fract(q).sub(rnd.mul(0.5).add(0.25)), r = length(d);
    const wave = sin(r.sub(t.mul(0.42)).mul(46)).mul(smoothstep(0.1, 0, abs(r.sub(t.mul(0.42))))).mul(t.oneMinus());
    s = s.add(normalize(d.add(1e-4)).mul(wave));
  }
  return s;
});

/** One material for all carved, built and natural surfaces. Vertex data picks the texture layer. */
export function stoneMaterial(surf, noise, q, mirror = null) {
  const m = new MeshStandardNodeMaterial();
  const tone = attribute('color', 'vec4'), data = attribute('data', 'vec4');      // tint.rgb + occlusion; layer, moss, glow, mode
  const layer = varying(floor(data.x.mul(255).add(0.5)));
  const hide = present(data.w);
  const local = vec3(positionLocal.x, positionLocal.y.sub(hide.mul(hide).mul(4.5)), positionLocal.z).mul(step(hide, 0.999));
  m.positionNode = bend(local);

  const l = floor(layer.add(0.5)).toInt();
  const st = uv();
  const alb = texture(surf.albedo, st).depth(l), nr = texture(surf.normal, st).depth(l);
  const day = uniformArray(P.tint.map((t) => new Vector4(...col(t[0]).toArray(), 1)));
  const night = uniformArray(P.tint.map((t) => new Vector4(...col(t[1]).toArray(), 1)));
  const tint = mix(day.element(l).xyz, night.element(l).xyz, U.night);
  const isGold = step(5.5, layer).mul(step(layer, 6.5)), isPolish = step(6.5, layer), isRelief = step(1.5, layer).mul(step(layer, 2.5)), isSoil = step(3.5, layer).mul(step(layer, 4.5));

  const wide = texture(noise, positionWorld.xz.mul(0.031).add(positionWorld.y.mul(0.05)));
  const near = texture(noise, positionWorld.xz.mul(0.31).add(positionWorld.y.mul(0.27)));
  let base = alb.rgb.mul(tint).mul(tone.rgb).mul(mix(0.78, 1.16, wide.r));

  // Old paint left in the carvings
  const pig = mix(pair(P.pigment), pair(P.pigment2), step(0.5, hash12(floor(st.mul(3)).add(8.8))));
  base = mix(base, pig.mul(mix(0.6, 1, near.g)), alb.a.mul(isRelief).mul(dn(0.62, 0.75)));
  const metal = max(isGold, alb.a.mul(isPolish));

  // Growth settles on ledges and in seams
  const up = normalWorld.y;
  const growAt = data.y.mul(1.5).add(near.g.sub(0.5).mul(1.1)).add(wide.g.sub(0.5).mul(0.6)).add(up.mul(0.22)).add(nr.w.oneMinus().mul(0.5)).sub(0.86);
  const grow = smoothstep(0.0, 0.16, growAt).mul(step(0.01, data.y)).mul(metal.oneMinus());
  const mossTone = mix(pair(P.moss), pair(P.moss2), smoothstep(0.3, 0.7, wide.b.add(near.r).mul(0.5))).mul(near.b.mul(1.1).add(0.28));
  base = mix(base, mossTone, grow.mul(0.93));

  // Rain-wet stone at night, with standing water on flat ground
  const flat = smoothstep(0.75, 0.97, up);
  const wet = U.night.mul(isSoil.mul(0.6).oneMinus()).mul(grow.mul(0.7).oneMinus());
  const pool = q.wet ? smoothstep(0.5, 0.62, wide.g.mul(0.55).add(near.r.mul(0.5)).add(nr.w.oneMinus().mul(0.2))).mul(flat).mul(wet) : float(0);
  base = base.mul(mix(1, 0.72, wet)).mul(mix(1, 0.6, pool));

  m.colorNode = vec4(base.mul(mix(0.62, 1, tone.a)), 1);
  const rough = clamp(mix(mix(mix(nr.z, 0.95, grow), nr.z.mul(0.62), wet), 0.05, pool), 0.05, 1);
  m.roughnessNode = rough;
  m.metalnessNode = metal;
  m.aoNode = mix(1, nr.w, 0.85).mul(tone.a);
  let slope = vec2(0);
  if (q.normals) {
    slope = nr.xy.mul(2).sub(1).mul(mix(1, 0.35, grow)).mul(pool.mul(0.92).oneMinus());
    if (q.wet) slope = slope.add(ripples(positionWorld.xz).mul(0.22).mul(pool));
    const z = max(0.05, oneMinus(dot(slope, slope))).sqrt();
    m.normalNode = normalMap(vec3(slope, z).mul(0.5).add(0.5));
  }

  // Firelight baked per vertex, and carvings that wake as the sun goes by
  const flick = sin(U.time.mul(11).add(positionWorld.x)).mul(0.07).add(sin(U.time.mul(17.3).add(positionWorld.z)).mul(0.05)).add(0.92);
  const fire = base.mul(color(P.torch)).mul(data.z.mul(data.z)).mul(dn(0.3, 5.2)).mul(flick);
  const sign = smoothstep(0.96, 0.99, data.z).mul(color('#FFB01F')).mul(dn(1.5, 2.6)).mul(sin(U.time.mul(5)).mul(0.22).add(1));
  const toSun = positionWorld.sub(U.runner).length();
  const awake = alb.a.mul(isRelief).mul(smoothstep(13, 2.5, toSun)).mul(dn(0.25, 2.1).add(U.burst.mul(4)));
  let light = fire.mul(smoothstep(0.99, 0.96, data.z)).add(sign).add(color(P.relic).mul(awake).mul(near.g.add(0.3)));
  if (mirror) {
    // True reflections on level floor that is wet or polished. Rougher stone reads a blurrier mip.
    const ahead = max(dot(positionWorld.xz.sub(U.runner.xz), U.fwd.xz), 0), y = positionWorld.y.add(ahead.mul(ahead).mul(U.hill));
    const level = flat.mul(smoothstep(0.16, 0.06, abs(y))), gloss = max(wet, isPolish), sharp = smoothstep(0.92, 0.25, rough);
    const face = saturate(dot(normalWorld, cameraPosition.sub(positionWorld).normalize())), fresnel = pow(face.oneMinus(), 3).mul(0.72).add(0.2); // stronger than real stone, on purpose
    const image = mirror.sample(mirror.uvNode.add(slope.mul(vec2(0.05, 0.03)))).level(rough.mul(4.2));
    light = light.add(min(image.rgb, vec3(6)).mul(fresnel).mul(sharp).mul(level).mul(gloss).mul(nr.w));
  }
  m.emissiveNode = light;
  return m;
}

/** Leaves, grass, flowers and vines. Each leaf turns and withers about its own stem. */
export function leafMaterial(q) {
  const m = new MeshStandardNodeMaterial({ side: DoubleSide });
  const tone = attribute('color', 'vec4'), data = attribute('data', 'vec4');       // hue, tip, shade, thin; phase, sway, kind, vigour
  const stem = attribute('stem', 'vec3');
  // kind: 0 leaf, 0.5 always there (vines, twigs), 1 flower
  const kind = data.z, flower = step(0.75, kind), tough = step(0.25, kind).mul(step(kind, 0.75));
  // vigour 1 survives the night; the rest withers one leaf at a time as the light goes
  const hold = max(smoothstep(data.w.mul(0.8), data.w.mul(0.8).add(0.2), U.night).oneMinus(), max(tough, step(0.95, data.w)));
  const phase = data.x.mul(6.283);
  const gust = sin(U.time.mul(1.7).add(stem.x.mul(0.35)).add(stem.z.mul(0.27))).mul(0.5).add(0.6);
  const amp = data.y.mul(dn(0.16, 0.3)).mul(gust);
  const off = positionLocal.sub(stem).mul(hold);
  const flutter = vec3(sin(U.time.mul(2.3).add(phase)), sin(U.time.mul(3.7).add(phase.mul(1.7))).mul(0.5), cos(U.time.mul(1.9).add(phase))).mul(amp);
  m.positionNode = bend(stem.add(off).add(flutter.mul(length(off).mul(1.2).min(1.4))));

  const leaf = mix(mix(pair(P.leaf2), pair(P.leaf), tone.x), pair(P.leafTip), tone.y.mul(0.6));
  const bloom = mix(mix(pair(P.bloom), pair(P.bloom2), step(0.36, tone.x)), pair(P.bloom3), step(0.7, tone.x));
  const base = mix(leaf, bloom.mul(mix(1.1, 0.75, tone.y)), flower).mul(mix(0.35, 1, tone.z));
  m.colorNode = vec4(base, 1);
  m.roughnessNode = dn(0.62, 0.5);
  m.metalnessNode = float(0);
  m.aoNode = tone.z;
  // Sun shining through thin leaves toward the camera
  const through = pow(saturate(dot(positionWorld.sub(cameraPosition).normalize(), U.sunDir)), 3).mul(0.9).add(0.16);
  m.emissiveNode = base.mul(U.sunColor).mul(through).mul(tone.w).mul(tone.z).mul(dn(0.6, 0.12));
  // Shade both sides as if facing up a little: soft, painterly foliage
  m.normalNode = transformNormalToView(normalize(attribute('normal', 'vec3')));
  return m;
}

const PAINT_N = 8;
/** The runner. Paint channels come from the sculpt, colours from the outfit. */
export function runnerMaterial() {
  const m = new MeshStandardNodeMaterial();
  const a = attribute('paintA', 'vec4'), b = attribute('paintB', 'vec4'), tone = attribute('tone', 'vec4');
  const day = uniformArray(Array.from({ length: PAINT_N }, () => new Vector4())), night = uniformArray(Array.from({ length: PAINT_N }, () => new Vector4()));
  const sum = (arr) => { let s = vec4(0); ['x', 'y', 'z', 'w'].forEach((c, i) => { s = s.add(arr.element(i).mul(a[c])).add(arr.element(i + 4).mul(b[c])); }); return s; };
  const paint = mix(sum(day), sum(night), U.night);
  const metal = b.z, cloth = a.z.add(a.w).add(b.x), hair = a.y;
  const weave = tone.y.sub(0.5);
  m.colorNode = vec4(paint.rgb.mul(mix(0.45, 1, tone.x)).mul(float(1).add(weave.mul(0.22))), 1);
  m.roughnessNode = clamp(mix(mix(float(0.72), 0.88, cloth), 0.32, metal).sub(hair.mul(0.2)).sub(U.night.mul(0.18)), 0.1, 1);
  m.metalnessNode = metal;
  m.aoNode = tone.x;
  const rim = pow(oneMinus(saturate(dot(normalView, positionViewDirection))), 2.6).mul(normalWorld.y.mul(0.4).add(0.6));
  m.emissiveNode = rim.mul(mix(color('#CDEBFF').mul(0.42), color('#8E9CFF').mul(0.5), U.night)).mul(tone.x).add(color(P.relic).mul(U.burst).mul(rim.mul(2.4).add(0.12)));
  const nearSun = attribute('position', 'vec3').sub(vec3(0, 1.23, 0.24)).length();
  m.emissiveNode = m.emissiveNode.add(paint.rgb.mul(color(P.relic)).mul(smoothstep(0.75, 0.05, nearSun)).mul(dn(0.25, 1.5).add(U.burst.mul(2))).mul(tone.x));
  m.userData.outfit = (o) => o.forEach((pairs, i) => { for (const [arr, hex] of [[day, pairs[0]], [night, pairs[1]]]) { const c = col(hex); arr.array[i].set(c.r, c.g, c.b, 1); } });
  return m;
}

/** Carved stone figures: guardian, idols, boulders, skulls. tone = occlusion, crack, growth, eye. */
export function figureMaterial(noise, { molten = 0, eyes = 0, instanced = true, bone = false } = {}) {
  const m = new MeshStandardNodeMaterial();
  const tone = attribute('tone', 'vec4');
  const anger = uniform(0);
  if (instanced) m.positionNode = bentPosition;
  const p = attribute('position', 'vec3');
  const near = texture(noise, p.xy.mul(0.9).add(p.z.mul(0.7))), wide = texture(noise, p.yz.mul(0.23).add(p.x.mul(0.19)));
  let base = (bone ? dn('#EFE3C8', '#B9AE9A') : dn('#D8B988', '#2B2C36')).mul(near.r.mul(0.45).add(0.72)).mul(mix(0.8, 1.15, wide.g)).mul(oneMinus(tone.y.mul(0.5)));
  const grow = smoothstep(0.22, 0.42, tone.z.add(near.g.sub(0.5).mul(0.6))).mul(dn(1, 0.25));
  base = mix(base, mix(pair(P.moss), pair(P.moss2), near.b), grow.mul(0.9));
  m.colorNode = vec4(base.mul(mix(0.3, 1, tone.x)), 1);
  m.roughnessNode = dn(0.86, 0.42).add(near.r.sub(0.5).mul(0.3));
  m.metalnessNode = float(0);
  m.aoNode = tone.x;
  let glow = vec3(0);
  if (molten) {
    const beat = sin(U.time.mul(5).add(p.y.mul(2.2))).mul(0.25).add(0.8);
    const hot = smoothstep(0.45, 1, tone.y).mul(wide.r.mul(1.6)).mul(beat);
    glow = glow.add(mix(color('#FF4A0A'), color('#FFC04A'), hot).mul(hot).mul(U.night).mul(molten).mul(anger.mul(1.4).add(1)));
  }
  if (eyes) glow = glow.add(mix(color('#36F2DC').mul(2.2), color('#FFB347').mul(7), U.night).mul(tone.w).mul(eyes).mul(anger.mul(0.8).add(1)));
  m.emissiveNode = glow;
  m.userData.anger = anger;
  return m;
}

/** Sun shards and anything else made of solid light and gold. */
export function shardMaterial() {
  const m = new MeshStandardNodeMaterial({ flatShading: true });
  m.positionNode = bentPosition;
  m.colorNode = color('#FFC21A'); m.metalnessNode = float(0.55); m.roughnessNode = float(0.18);
  const rim = pow(oneMinus(saturate(dot(normalView, positionViewDirection))), 1.5);
  const glint = pow(saturate(sin(positionWorld.x.add(positionWorld.z).mul(0.55).sub(U.time.mul(5)))), 18);
  m.emissiveNode = color('#FF9A08').mul(dn(0.55, 0.62)).add(color('#FFDf90').mul(rim.mul(dn(0.8, 0.35)).add(glint.mul(1.4))));
  return m;
}
export function relicMaterial() {
  const m = new MeshStandardNodeMaterial();
  const tone = attribute('tone', 'vec4');
  m.colorNode = color('#FFC043').mul(mix(0.4, 1, tone.x)); m.metalnessNode = float(1); m.roughnessNode = float(0.24);
  const charge = uniform(0);
  const beat = sin(U.time.mul(3)).mul(0.08).add(1);
  m.emissiveNode = color('#FFB52E').mul(tone.w).mul(dn(1.8, 5.5).add(charge.mul(3)).add(U.burst.mul(14))).mul(beat).add(color('#FF9A1A').mul(charge.mul(0.25).add(U.burst).add(U.night.mul(0.18))));
  m.userData.charge = charge;
  return m;
}

/** Torch and brazier flames: camera-facing cards with rising noise. */
export function flameMaterial(noise) {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide });
  const st = uv(), seed = vertexStage(fract(positionWorld.x.mul(0.37).add(positionWorld.z.mul(0.73)))); // steady per torch
  m.positionNode = bentPosition;
  const y = st.y, rise = texture(noise, vec2(st.x.mul(0.22).add(seed), y.mul(0.28).sub(U.time.mul(0.62)))).r.sub(0.5);
  const x = st.x.sub(0.5).mul(2).add(rise.mul(y).mul(1.7));
  const body = smoothstep(1, 0, abs(x).div(mix(0.72, 0.08, pow(y, 0.8)))).mul(smoothstep(0, 0.12, y)).mul(smoothstep(1, 0.55, y.add(rise.mul(0.7))));
  const heat = body.mul(body);
  m.colorNode = mix(color('#FF3D08'), color('#FFD27A'), heat).mul(body).mul(dn(1.5, 3.4));
  m.opacityNode = body;
  m.fog = true;
  return m;
}

/** The sea of cloud (or burning smoke) under the causeway, and the channels in the sanctum. */
export function seaMaterial(noise) {
  const m = new MeshBasicNodeMaterial();
  const p = positionLocal.xz;
  const flow = vec2(U.time.mul(0.35), U.time.mul(0.2));
  const n1 = (q, k) => texture(noise, q.mul(k)).level(1);
  const wp = p.add(U.runner.xz);
  const h = n1(wp.add(flow.mul(4)), 0.0042).b.mul(0.65).add(n1(wp.sub(flow.mul(7)), 0.0125).b.mul(0.35));
  m.positionNode = vec3(positionLocal.x, positionLocal.y.add(h.mul(15)), positionLocal.z);
  const f = (o) => { const q = positionWorld.xz.add(o); return texture(noise, q.add(flow.mul(4)).mul(0.0042)).b.mul(0.65).add(texture(noise, q.sub(flow.mul(7)).mul(0.0125)).b.mul(0.35)).add(texture(noise, q.mul(0.045).add(flow.mul(0.1))).g.mul(0.12)); };
  m.fog = false; // the sea does its own, so the billows keep their shape
  const c = f(vec2(0)), lit = c.sub(f(U.sunDir.xz.mul(11)));
  const puff = saturate(c.sub(0.5).mul(2.1).add(0.42).add(lit.mul(3.4)));
  const hot = smoothstep(0.52, 0.3, c);
  const v = positionWorld.sub(cameraPosition), far = length(v), d = v.div(far);
  const body = mix(pair(P.cloudShade), pair(P.cloud).mul(dn(1.1, 1)), puff).add(color('#FF5A18').mul(hot.mul(hot)).mul(U.night).mul(3.2)).add(color('#C9CCFF').mul(U.flash).mul(puff).mul(0.5));
  m.colorNode = mix(body, air(normalize(vec3(d.x, 0.012, d.z)), U.night), smoothstep(40, 560, far).pow(0.75));
  return m;
}

export function channelMaterial(noise) {
  const m = new MeshStandardNodeMaterial();
  m.positionNode = bentPosition;
  const p = positionWorld.xz;
  const a = texture(noise, p.mul(0.09).add(vec2(U.time.mul(0.02), U.time.mul(0.035)))), b = texture(noise, p.mul(0.16).sub(vec2(U.time.mul(0.03), 0)));
  const crust = smoothstep(0.42, 0.62, a.r.add(b.g).mul(0.5));
  m.colorNode = mix(mix(color('#0E7F86'), color('#5FE0CF'), a.g.mul(b.r).mul(1.6)), color('#120A0C'), U.night);
  m.roughnessNode = mix(0.06, crust.mul(0.6).add(0.3), U.night); m.metalnessNode = float(0);
  m.normalNode = normalMap(vec3(a.r.add(b.b).mul(0.35).add(0.15), a.g.add(b.r).mul(0.35).add(0.15), 1));
  m.emissiveNode = mix(color('#FF3A06'), color('#FFB03A'), crust.oneMinus().mul(b.r)).mul(crust.oneMinus()).mul(U.night).mul(4.5);
  return m;
}

/** Falling water on the far spires. */
export function fallMaterial(noise) {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
  m.positionNode = bentPosition;
  const st = uv(), s = texture(noise, vec2(st.x.mul(0.8), st.y.mul(1.1).add(U.time.mul(0.32)))).r, s2 = texture(noise, vec2(st.x.mul(2.1), st.y.mul(2.6).add(U.time.mul(0.6)))).g;
  m.colorNode = mix(dn('#9BD6EA', '#FF5A1A'), dn('#FFFFFF', '#FFC46A'), smoothstep(0.35, 0.7, s.add(s2).mul(0.5))).mul(dn(1, 1.6));
  m.opacityNode = smoothstep(0, 0.16, min(st.x, st.x.oneMinus())).mul(smoothstep(0, 0.1, st.y)).mul(s.mul(0.5).add(0.55)).mul(0.9);
  return m;
}
