import { FloatType, HalfFloatType, NearestFilter, NoToneMapping, RedFormat, RenderPipeline, SRGBColorSpace } from 'three/webgpu';
import {
  acesFilmicToneMapping, color, dot, float, interleavedGradientNoise, length, luminance, max, mix, neutralToneMapping, pass, pow, renderOutput, rtt, saturate, screenCoordinate, screenUV, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { godrays } from 'three/addons/tsl/display/GodraysNode.js';
import { U, dn, smoothstep } from './shared.js';

/** The film stock: occlusion, light shafts, bloom, then one grade that slides from Fun to Gritty. */
export class Post {
  constructor(renderer, scene, camera, sun, q) {
    this.renderer = renderer;
    this.hurt = uniform(0); this.zoom = uniform(0); this.fade = uniform(1); this.focus = uniform(0);
    this.pipeline = new RenderPipeline(renderer);
    const beauty = pass(scene, camera, { type: HalfFloatType, samples: q.msaa });
    this.beauty = beauty;
    const st = screenUV, mid = st.sub(0.5);
    let c;
    // Rushing: the edges stretch toward the vanishing point during a Sunburst
    if (q.rush) {
      const tex = beauty.getTextureNode('output'), pull = mid.mul(this.zoom).mul(dot(mid, mid)).mul(0.16);
      let s = vec3(0);
      const jit = interleavedGradientNoise(screenCoordinate.xy);
      for (let i = 0; i < 7; i++) s = s.add(tex.sample(st.sub(pull.mul(jit.add(i).div(7)))).rgb);
      c = s.div(7);
    } else c = beauty.rgb;

    // Occlusion and light shafts read depth many times per pixel. Reading the full-size multisampled buffer
    // cost 12 ms a frame at 1440p, so they share one half-size, single-sample copy instead.
    const depth = q.ao || q.shafts ? (this.depth = rtt(vec4(beauty.getTextureNode('depth').r, 0, 0, 1), null, null, { type: FloatType, format: RedFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false, resolutionScale: 0.5 })) : null;
    if (q.ao) {
      const g = ao(depth, null, camera);
      g.resolutionScale = q.ao; g.radius.value = 0.7; g.scale.value = 1.15; g.samples.value = q.aoSamples; g.distanceExponent.value = 1.2; g.thickness.value = 1.4;
      this.ao = g;
      const occ = g.getTextureNode().r, lum = luminance(c);
      // Bright pixels are lit directly, so occlusion mostly belongs to the shade
      c = c.mul(mix(mix(vec3(0.16, 0.12, 0.2), vec3(1), occ), vec3(1), smoothstep(0.55, 2.2, lum).mul(0.7)));
    }
    if (q.shafts) {
      const g = godrays(depth, camera, sun);
      g.raymarchSteps.value = q.shafts; g.density.value = 0.55; g.maxDensity.value = 0.42; g.distanceAttenuation.value = 1.6; g.resolutionScale = 0.5;
      this.shafts = g;
      c = c.add(U.sunColor.mul(g.getTextureNode().r).mul(dn(0.34, 0.2)));
    }
    const glow = bloom(vec4(max(c, 0), 1), 0.32, 0.62, 0.95);
    this.bloom = glow; if (q.bloomScale) glow.setResolutionScale?.(q.bloomScale);
    c = c.add(glow.rgb);

    const night = U.night;
    const expo = dn(1.02, 1.28);
    let x = c.mul(expo);
    x = mix(neutralToneMapping(x, float(1)), acesFilmicToneMapping(x, float(1)), mix(0.35, 0.8, night));
    // Grade: warm lift by day; at night cool shadows, ember highlights, less colour
    const l = luminance(x);
    x = mix(vec3(l), x, dn(1.16, 0.94).add(U.burst.mul(0.12)));
    x = mix(x, x.mul(vec3(0.86, 0.93, 1.16)), night.mul(smoothstep(0.35, 0, l)));
    x = mix(x, pow(max(x, 0), vec3(1.08)).mul(1.05), night);
    x = mix(x, x.mul(x).mul(sub3(x)), dn(0.18, 0.1));
    const vig = smoothstep(0.95, 0.28, length(mid.mul(vec2(1.05, 1))));
    x = x.mul(mix(dn(0.8, 0.5), 1, vig));
    // Guardian close: the edges close in
    x = mix(x, mix(color('#0B2F36'), color('#1A0503'), night), saturate(this.hurt.mul(vig.oneMinus()).mul(1.05)));
    x = x.add(color('#FFD98A').mul(U.burst).mul(vig.oneMinus()).mul(0.22));
    x = x.mul(this.fade);
    const grain = interleavedGradientNoise(screenCoordinate.xy.add(U.time.mul(61).fract().mul(97).floor())).sub(0.5);
    const out = renderOutput(vec4(x, 1), NoToneMapping, SRGBColorSpace).rgb.add(grain.mul(dn(1.2 / 255, 7 / 255)));
    this.pipeline.outputColorTransform = false;
    this.pipeline.outputNode = vec4(out, 1);
  }
  render() { this.pipeline.render(); }
  dispose() { this.beauty.dispose(); this.depth?.renderTarget.dispose(); this.ao?.dispose(); this.shafts?.dispose(); this.bloom.dispose(); this.pipeline.dispose(); }
}
const sub3 = (x) => float(3).sub(x.mul(2));   // completes the smoothstep contrast curve x²(3-2x)
