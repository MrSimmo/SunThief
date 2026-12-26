import { Bone, BufferAttribute, BufferGeometry, Skeleton, SkinnedMesh, Vector3 } from 'three/webgpu';

const TYPES = { Float32Array, Int8Array, Uint8Array, Uint16Array, Uint32Array };

/** Unpack app/assets/sculpts.bin (written by tools/bake-sculpts.mjs). */
export function unpack(buffer) {
  const len = new DataView(buffer).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, len))), base = 4 + len;
  const get = (d) => new TYPES[d.t](buffer, base + d.off, d.n), out = {};
  for (const [name, d] of Object.entries(head.meshes)) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(get(d.pos), 3)); g.setAttribute('normal', new BufferAttribute(get(d.nrm), 4, true)); g.setAttribute('tone', new BufferAttribute(get(d.tone), 4, true));
    if (d.skinIdx) { g.setAttribute('skinIndex', new BufferAttribute(get(d.skinIdx), 4)); g.setAttribute('skinWeight', new BufferAttribute(get(d.skinWt), 4, true)); }
    if (d.paint) { const p = get(d.paint), n = p.length / 8, a = new Uint8Array(n * 4), b = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { a.set(p.subarray(i * 8, i * 8 + 4), i * 4); b.set(p.subarray(i * 8 + 4, i * 8 + 8), i * 4); } g.setAttribute('paintA', new BufferAttribute(a, 4, true)); g.setAttribute('paintB', new BufferAttribute(b, 4, true)); }
    g.setIndex(new BufferAttribute(get(d.idx), 1)); out[name] = g;
  }
  return { meshes: out, bones: head.bones };
}

/** Build a skinned mesh whose bones rest unrotated, so poses are plain rotations. */
export function rig(geometry, material, spec) {
  const by = {}, bones = spec.map(([name, , at]) => { const b = new Bone(); b.name = name; b.userData.at = new Vector3(...at); by[name] = b; return b; });
  spec.forEach(([name, parent, at]) => { const b = by[name]; if (parent) { b.position.subVectors(b.userData.at, by[parent].userData.at); by[parent].add(b); } else b.position.set(...at); b.userData.rest = b.position.clone(); });
  const mesh = new SkinnedMesh(geometry, material), root = by[spec[0][0]];
  mesh.add(root); mesh.updateMatrixWorld(true); mesh.bind(new Skeleton(bones)); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true;
  return { mesh, by, root };
}
