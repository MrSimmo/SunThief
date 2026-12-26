// Quality tiers. `auto` starts from a guess and is settled by timing the GPU (stage.js).
export const TIERS = ['low', 'medium', 'high', 'ultra'];
export const QUALITY = {
  low: { lite: true, mirror: 0, dpr: 1, msaa: 0, shadow: 1024, reach: 24, leafShadow: false, lights: 0, ao: 0, aoSamples: 0, shafts: 0, rush: false, wet: false, normals: true, tex: 512, aniso: 2, detail: 0.5, view: 105, richSky: false, rain: 500, air: 160, sparks: 300, bloomScale: 0.25 },
  medium: { lite: true, mirror: 0, dpr: 1.5, msaa: 4, shadow: 1536, reach: 28, leafShadow: true, lights: 2, ao: 0, aoSamples: 0, shafts: 0, rush: true, wet: true, normals: true, tex: 1024, aniso: 4, detail: 0.85, view: 130, richSky: true, rain: 1400, air: 400, sparks: 600, bloomScale: 0.5 },
  high: { lite: false, mirror: 0.35, dpr: 2, msaa: 4, shadow: 2048, reach: 34, leafShadow: true, lights: 3, ao: 0.5, aoSamples: 8, shafts: 0, rush: true, wet: true, normals: true, tex: 1024, aniso: 8, detail: 1.25, view: 160, richSky: true, rain: 3000, air: 900, sparks: 1000, bloomScale: 0.5 },
  ultra: { lite: false, mirror: 0.5, dpr: 2, msaa: 4, shadow: 4096, reach: 42, leafShadow: true, lights: 5, ao: 0.5, aoSamples: 16, shafts: 28, rush: true, wet: true, normals: true, tex: 2048, aniso: 16, detail: 2, view: 220, richSky: true, rain: 7000, air: 2200, sparks: 1600, bloomScale: 0.5 },
};
