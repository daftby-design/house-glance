// Shared pieces for building the model: materials, boxes, roofs and windows
import * as THREE from './lib/three.module.min.js';
import { mix } from './format.js';

export { THREE };
export const material = (colour, more = {}) => new THREE.MeshStandardMaterial({ color: colour, roughness: 0.9, metalness: 0, ...more });
export const COLOURS = { wall: 0xf4f4f2, slate: 0x868d98, flat: 0xd3cdc2, dark: 0x1d2025, glass: 0xb9c4d0, brick: 0xb98a72, redbrick: 0xa8705e, clay: 0xa8604a, white: 0xffffff, ink: 0x23272e, grey: 0xc9ced6, mid: 0x565d68, wood: 0xd9cdb8 };

export function add(group, geometry, mat, x = 0, y = 0, z = 0, cast = true) {
  const o = new THREE.Mesh(geometry, mat);
  o.position.set(x, y, z);
  o.castShadow = cast;
  o.receiveShadow = true;
  group.add(o);
  return o;
}
export const box = (g, x0, x1, y0, y1, z0, z1, mat, cast = true) =>
  add(g, new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, cast);
export const tube = (g, top, bottom, height, mat, x, y, z, cast = true) => add(g, new THREE.CylinderGeometry(top, bottom, height, 32), mat, x, y, z, cast);

export function outline(points) {
  const s = new THREE.Shape();
  points.forEach((p, i) => (i ? s.lineTo(...p) : s.moveTo(...p)));
  return s;
}
export const extrude = (points, depth) => new THREE.ExtrudeGeometry(outline(points), { depth, bevelEnabled: false });

// a flat sheet with thickness, through three or four corners given in order
export function slab(group, corners, mat, thick = 0.16) {
  const n = corners.length;
  const at = [...corners, ...corners.map(([x, y, z]) => [x, y - thick, z])].flat();
  const index = [];
  for (let i = 1; i < n - 1; i++) index.push(0, i, i + 1, n, n + i + 1, n + i);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    index.push(i, n + i, n + j, i, n + j, j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  return add(group, flat, mat);
}

// A window on a wall facing +z. x0 to x1 along it, y0 to y1 up it
export function windowOn(g, x0, x1, y0, y1, m) {
  box(g, x0 - 0.09, x1 + 0.09, y0 - 0.09, y1 + 0.09, -0.03, 0.05, m.frame, false);
  box(g, x0, x1, y0, y1, 0, 0.07, m.glass, false);
  const bars = Math.max(1, Math.round((x1 - x0) / 0.9));
  for (let i = 1; i < bars; i++) {
    const x = mix(x0, x1, i / bars);
    box(g, x - 0.035, x + 0.035, y0, y1, 0, 0.1, m.frame, false);
  }
  const y = mix(y0, y1, 0.5);
  box(g, x0, x1, y - 0.04, y + 0.04, 0, 0.11, m.frame, false);
  box(g, x0 - 0.15, x1 + 0.15, y0 - 0.2, y0 - 0.09, 0, 0.16, m.frame, false);
}

export function doorOn(g, x0, x1, y0, m) {
  box(g, x0 - 0.09, x1 + 0.09, y0, y0 + 2.14, -0.03, 0.06, m.frame, false);
  box(g, x0, x1, y0, y0 + 2.05, 0.04, 0.1, m.dark, false);
  const half = (x1 - x0) / 2;
  for (const x of [x0, x0 + half]) {
    const [a, b] = x === x0 ? [x + 0.13, x + half - 0.05] : [x + 0.05, x + half - 0.13];
    box(g, a, b, y0 + 1.3, y0 + 1.86, 0.1, 0.115, m.glass, false);
    for (const [low, high] of [[0.18, 0.66], [0.76, 1.18]]) box(g, a, b, y0 + low, y0 + high, 0.1, 0.116, m.panel, false);
  }
  box(g, x1 - 0.12, x1 - 0.07, y0 + 0.98, y0 + 1.12, 0.1, 0.15, m.brass, false);
  box(g, x0 - 0.25, x1 + 0.25, y0, y0 + 0.07, 0, 0.42, m.step);
}

// a small lantern on a wall facing +z
export function lampOn(g, x, y, m) {
  box(g, x - 0.03, x + 0.03, y - 0.08, y + 0.08, 0, 0.13, m.dark, false);
  tube(g, 0.08, 0.055, 0.2, m.lantern, x, y + 0.13, 0.13, false);
  tube(g, 0.01, 0.11, 0.08, m.dark, x, y + 0.27, 0.13, false);
}

// A roof over a w by d block whose top is at y. The block runs from x 0 to w and z 0 to -d
export function roofOver(parent, w, d, y, roof, m) {
  const { type, height: h, overhang: o } = roof;
  if (type === 'none') return;
  if (type === 'flat') {
    box(parent, -0.1, w + 0.1, y, y + 0.16, -d - 0.1, 0.1, m.flat);
    for (const q of [[-0.13, w + 0.13, 0.02, 0.15], [-0.13, w + 0.13, -d - 0.15, -d - 0.02]]) box(parent, q[0], q[1], y, y + 0.3, q[2], q[3], m.frame);
    for (const q of [[-0.13, 0], [w, w + 0.13]]) box(parent, q[0], q[1], y, y + 0.3, -d - 0.02, 0.02, m.frame);
    return;
  }
  // built with the ridge running left to right, then turned if it runs front to back
  const g = new THREE.Group();
  parent.add(g);
  let [L, S] = [w, d];
  if (roof.ridge === 'back') {
    [L, S] = [d, w];
    g.rotation.y = Math.PI / 2;
    g.position.set(w, 0, 0);
    // after the turn, local x runs to the back and local -z runs to the left
  }
  const drop = (h * o) / (S / 2);
  const low = y - drop;
  const top = y + h;
  if (type === 'hip') {
    const r = Math.min(S / 2, L / 2 - 0.01);
    const a = [-o, low, o], b = [L + o, low, o], c = [L + o, low, -S - o], e = [-o, low, -S - o];
    const p = [r, top, -S / 2], q = [L - r, top, -S / 2];
    slab(g, [a, b, q, p], m.slate);
    slab(g, [c, e, p, q], m.slate);
    slab(g, [e, a, p], m.slate);
    slab(g, [b, c, q], m.slate);
    return;
  }
  const wall = add(g, extrude([[-S, y - 0.02], [0, y - 0.02], [-S / 2, top - 0.15]], L - 0.06), m.wall);
  wall.rotation.y = -Math.PI / 2;
  wall.position.x = L - 0.03;
  slab(g, [[-o, top, -S / 2], [-o, low, o], [L + o, low, o], [L + o, top, -S / 2]], m.slate);
  slab(g, [[L + o, top, -S / 2], [L + o, low, -S - o], [-o, low, -S - o], [-o, top, -S / 2]], m.slate);
  tube(g, 0.1, 0.1, L + 2 * o + 0.1, m.ridge, L / 2, top + 0.02, -S / 2).rotation.z = Math.PI / 2;
  // gutters
  for (const z of [o + 0.05, -S - o - 0.05]) box(g, -o, L + o, low - 0.14, low - 0.02, z - 0.06, z + 0.06, m.dark);
  for (const x of [-o - 0.06, L + o - 0.06])
    for (const s of [1, -1]) {
      const [z0, z1] = s > 0 ? [o + 0.04, -S / 2] : [-S - o - 0.04, -S / 2];
      const len = Math.hypot(z1 - z0, top - low);
      const b = add(g, new THREE.BoxGeometry(0.12, 0.3, len), m.dark, x + 0.06, (low + top) / 2 - 0.05, (z0 + z1) / 2);
      b.rotation.x = Math.atan2(top - low, Math.abs(z1 - z0)) * s;
    }
}

// Roof slates, brickwork and a little shade at the foot of a wall, worked out for each point rather than kept as pictures
const PATTERNS = {
  plain: 'diffuseColor.rgb *= mix(0.8, 1.0, smoothstep(-0.1, 1.5, vPlace.y));',
  tiles: `{
    vec3 n = abs(normalize(vFacing));
    float v = vPlace.y / 0.19, r = floor(v), u = (n.x > n.z ? vPlace.z : vPlace.x) / 0.44 + mod(r, 2.0) * 0.5;
    float shade = fract(sin(dot(vec2(floor(u), r), vec2(12.99, 78.23))) * 43758.5), a = fwidth(v);
    float line = smoothstep(0.0, 0.1 + a, fract(v)) * mix(1.0, smoothstep(0.0, 0.04 + fwidth(u), fract(u)), 0.6);
    diffuseColor.rgb *= mix(1.0, (0.9 + 0.2 * shade) * mix(0.6, 1.0, line), n.y > 0.98 ? 0.0 : clamp(1.35 - a * 1.3, 0.0, 1.0));
  }`,
  painted: `{
    vec3 n = abs(normalize(vFacing));
    float v = vPlace.y / 0.13, r = floor(v), u = (n.x > n.z ? vPlace.z : vPlace.x) / 0.4 + mod(r, 2.0) * 0.5;
    float shade = fract(sin(dot(vec2(floor(u), r), vec2(12.99, 78.23))) * 43758.5), a = fwidth(v);
    float line = smoothstep(0.0, 0.16 + a, fract(v)) * mix(1.0, smoothstep(0.0, 0.05 + fwidth(u), fract(u)), 0.7);
    diffuseColor.rgb *= mix(0.84, 1.0, smoothstep(-0.1, 1.5, vPlace.y)) * mix(1.0, (0.965 + 0.05 * shade) * mix(0.84, 1.0, line), n.y > 0.6 ? 0.0 : clamp(1.25 - a * 1.5, 0.0, 1.0));
  }`,
  stone: `{
    vec3 n = abs(normalize(vFacing));
    vec2 p = (n.y > 0.6 ? vPlace.xz : n.x > n.z ? vPlace.zy : vPlace.xy) / 0.2, i = floor(p), f = fract(p);
    float d = 9.0, c = 0.0;
    for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) {
      vec2 g = vec2(x, y), q = i + g, o = fract(sin(vec2(dot(q, vec2(127.1, 311.7)), dot(q, vec2(269.5, 183.3)))) * 43758.5);
      float e = length((g + 0.5 + 0.5 * (o - 0.5) - f) * vec2(1.0, 1.25));
      if (e < d) { d = e; c = o.x; }
    }
    diffuseColor.rgb *= mix(0.86, mix(1.06, 0.68 + 0.34 * c, smoothstep(0.5, 0.4, d)), clamp(1.3 - fwidth(p.x) * 1.4, 0.0, 1.0));
  }`,
  bricks: `{
    vec3 n = abs(normalize(vFacing));
    float v = vPlace.y / 0.15, r = floor(v), u = (n.x > n.z ? vPlace.z : vPlace.x) / 0.34 + mod(r, 2.0) * 0.5;
    float shade = fract(sin(dot(vec2(floor(u), r), vec2(12.99, 78.23))) * 43758.5), a = fwidth(v);
    float line = smoothstep(0.0, 0.14 + a, fract(v)) * smoothstep(0.0, 0.08 + fwidth(u), fract(u));
    diffuseColor.rgb *= mix(1.0, mix(1.35, 1.0, line) * (0.88 + 0.24 * shade), clamp(1.3 - a * 1.3, 0.0, 1.0));
  }`,
};
export function patterned(m, name) {
  m.onBeforeCompile = (s) => {
    const both = '#include <common>\nvarying vec3 vPlace, vFacing;';
    s.vertexShader = s.vertexShader.replace('#include <common>', both).replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlace = (modelMatrix * vec4(position, 1.0)).xyz; vFacing = mat3(modelMatrix) * normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', both).replace('#include <color_fragment>', `#include <color_fragment>\n${PATTERNS[name]}`);
  };
  m.customProgramCacheKey = () => name;
  return m;
}
// see-through in the middle and darker at the rim, for a tank
export const clearGlass = () =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: 'varying float rim; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); rim = 1.0 - abs(dot(normalize(normalMatrix * normal), normalize(-p.xyz))); gl_Position = projectionMatrix * p; }',
    fragmentShader: 'varying float rim; void main() { gl_FragColor = vec4(mix(vec3(0.93, 0.95, 0.98), vec3(0.42, 0.48, 0.58), rim * rim), mix(0.12, 0.8, rim * rim)); }',
  });

const picture = (size, draw) => {
  const c = Object.assign(document.createElement('canvas'), { width: size, height: size });
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};
// a lit window: brighter low down, with curtains drawn back at the sides
const litPane = () =>
  picture(64, (g) => {
    const q = g.createLinearGradient(0, 0, 0, 64);
    [[0, '#a9a9a9'], [0.6, '#f4f4f4'], [1, '#fff']].forEach((s) => q.addColorStop(...s));
    g.fillStyle = q;
    g.fillRect(0, 0, 64, 64);
    for (const [x, d] of [[0, 1], [64, -1]]) {
      const c = g.createLinearGradient(x, 0, x + d * 13, 0);
      [[0, 0.5], [0.8, 0.28], [1, 0]].forEach(([a, o]) => c.addColorStop(a, `rgba(0,0,0,${o})`));
      g.fillStyle = c;
      g.fillRect(0, 0, 64, 64);
    }
  });
// the light it throws on the wall around it
const softEdge = () =>
  picture(128, (g) => {
    const d = g.createImageData(128, 128);
    const edge = (c) => {
      const f = Math.min(1, Math.max(0, (Math.abs(c - 63.5) / 64 - 0.45) / 0.55));
      return 1 - f * f * (3 - 2 * f);
    };
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) d.data.set([255, 255, 255, 255 * edge(x) * edge(y)], (y * 128 + x) * 4);
    g.putImageData(d, 0, 0);
  });
export class Lamp {
  constructor() {
    this.glass = material(0x1b2433, { roughness: 0.22, emissive: 0, emissiveMap: litPane() });
    this.spill = new THREE.MeshBasicMaterial({ map: softEdge(), transparent: true, opacity: 0, depthWrite: false });
    this.on = null;
  }
  // put the spill behind a window on a wall facing +z
  around(g, x0, x1, y0, y1) {
    const more = x1 - x0 > 1.4 ? 0.7 : x1 - x0 > 1 ? 0.34 : 0.2;
    const o = add(g, new THREE.PlaneGeometry(x1 - x0 + 2 * more, y1 - y0 + 2 * Math.min(0.6, more * 1.3)), this.spill, (x0 + x1) / 2, (y0 + y1) / 2, 0.012, false);
    o.receiveShadow = false;
    o.renderOrder = 3;
  }
}

// frees everything a group holds
export function dispose(root) {
  root.traverse((o) => {
    o.geometry?.dispose();
    for (const m of [].concat(o.material || [])) {
      m.map?.dispose();
      m.emissiveMap?.dispose();
      m.dispose();
    }
  });
}
