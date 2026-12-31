// Shared pieces for building the model: materials, boxes, roofs and windows
import * as THREE from './lib/three.module.min.js';
import { mix } from './format.js';

export { THREE };
export const material = (colour, more = {}) => new THREE.MeshStandardMaterial({ color: colour, roughness: 0.9, metalness: 0, ...more });
export const COLOURS = { wall: 0xf4f4f2, slate: 0x868d98, flat: 0xd3cdc2, dark: 0x1d2025, glass: 0xb9c4d0, brick: 0xb98a72, white: 0xffffff, ink: 0x23272e, grey: 0xc9ced6, mid: 0x565d68, wood: 0xd9cdb8 };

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
  box(g, x0, x1, y - 0.035, y + 0.035, 0, 0.1, m.frame, false);
  box(g, x0 - 0.15, x1 + 0.15, y0 - 0.2, y0 - 0.09, 0, 0.14, m.wall, false);
}

export function doorOn(g, x0, x1, y0, m) {
  box(g, x0 - 0.09, x1 + 0.09, y0, y0 + 2.14, -0.03, 0.06, m.frame, false);
  box(g, x0, x1, y0, y0 + 2.05, 0.04, 0.1, m.dark, false);
  box(g, x0 + 0.16, x1 - 0.16, y0 + 1.25, y0 + 1.85, 0.1, 0.115, m.glass, false);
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
  box(g, -o - 0.05, L + o + 0.05, top - 0.06, top + 0.1, -S / 2 - 0.1, -S / 2 + 0.1, m.dark);
  for (const x of [-o - 0.06, L + o - 0.06])
    for (const s of [1, -1]) {
      const [z0, z1] = s > 0 ? [o + 0.04, -S / 2] : [-S - o - 0.04, -S / 2];
      const len = Math.hypot(z1 - z0, top - low);
      const b = add(g, new THREE.BoxGeometry(0.12, 0.3, len), m.dark, x + 0.06, (low + top) / 2 - 0.05, (z0 + z1) / 2);
      b.rotation.x = Math.atan2(top - low, Math.abs(z1 - z0)) * s;
    }
}

// two people-high line drawings use this too: frees everything a group holds
export function dispose(root) {
  root.traverse((o) => {
    o.geometry?.dispose();
    for (const m of [].concat(o.material || [])) {
      m.map?.dispose();
      m.dispose();
    }
  });
}
