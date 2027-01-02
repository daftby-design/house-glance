// The ground and what stands on it: lawn, paving, road, walls, hedges, shrubs, trees, flowers, a shed and a car.
// Everything but the lawn comes from the settings. The plants follow the time of year, and frost and snow follow the weather.
import { THREE, material, patterned, add, box, tube, extrude } from './scene-kit.js';
import { clamp, mix } from './format.js';
import { ease, blend, rgb, chance } from './weather.js';

const SNOW = [246, 249, 253];
const WHITE = [255, 255, 255];
const PIXELS = 2048;
const spot = new THREE.Object3D();
const shade = new THREE.Color();
export const tint = (m, c) => m.color.setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace);
function put(mesh, i, colour) {
  spot.updateMatrix();
  mesh.setMatrixAt(i, spot.matrix);
  if (colour) mesh.setColorAt(i, shade.setRGB(colour[0] / 255, colour[1] / 255, colour[2] / 255, THREE.SRGBColorSpace));
}
function many(parent, geometry, mat, n, shadows = true) {
  const o = new THREE.InstancedMesh(geometry, mat, n);
  o.castShadow = shadows;
  o.receiveShadow = true;
  o.frustumCulled = false;
  parent.add(o);
  return o;
}
const fresh = (...meshes) =>
  meshes.forEach((m) => {
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });
// points along a line in the settings, in the model's own directions
const along = ({ from, to }, f) => [mix(from[0], to[0], f), -mix(from[1], to[1], f)];
const length = ({ from, to }) => Math.hypot(to[0] - from[0], to[1] - from[1]);

export class Garden {
  constructor(scene, plot, settings, buildings) {
    Object.assign(this, { scene, plot, settings, buildings, key: '' });
    this.group = new THREE.Group();
    scene.add(this.group);
    this._ground();
    this.capping = material(0xe4dccd);
    this.brick = patterned(material(0xb5705a), 'bricks');
    this.stone = patterned(material(0xc4c0b6), 'stone');
    for (const w of settings.walls) this._wall(w);
    this.shedRoof = material(0x8fa3b6, { side: 2 });
    for (const s of settings.sheds) this._shed(s);
    this._bushes();
    this.trees = settings.trees.map((p, i) => new Tree(this.group, p, i));
    this._flowers();
    this.pots = settings.pots.map((at, i) => this._pot(at, i));
    if (settings.car) this._car(settings.car);
  }

  _ground() {
    this.size = clamp(this.plot.r * 4.6, 46, 160);
    const c = Object.assign(document.createElement('canvas'), { width: PIXELS, height: PIXELS });
    this.g = c.getContext('2d');
    this.picture = new THREE.CanvasTexture(c);
    this.picture.colorSpace = THREE.SRGBColorSpace;
    this.picture.anisotropy = 8;
    this.earth = new THREE.MeshStandardMaterial({ map: this.picture, roughness: 1, transparent: true });
    const o = add(this.group, new THREE.PlaneGeometry(this.size, this.size), this.earth, this.plot.cx, -0.02, this.plot.cz, false);
    o.rotation.x = -Math.PI / 2;
    o.renderOrder = -10;
  }

  // one painted sheet that melts away at the edges. snow: 0 to 1, icy: turns a colour white by that much
  _paint(lawn, snow, icy) {
    const { g, size, plot, settings } = this;
    const u = PIXELS / size;
    const X = (x) => (x - plot.cx + size / 2) * u;
    const Y = (y) => (-y - plot.cz + size / 2) * u;
    const fill = (c, [x, y], [w, d], r = 0.3) => {
      g.fillStyle = `rgb(${c.map(Math.round)})`;
      g.beginPath();
      g.roundRect(X(x), Y(y + d), w * u, d * u, r * u);
      g.fill();
    };
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = `rgb(${lawn.map(Math.round)})`;
    g.fillRect(0, 0, PIXELS, PIXELS);
    const stone = icy(0xe6dcc8);
    const joint = `rgba(${blend(stone, [120, 105, 85], 0.45).map(Math.round)},${0.5 * (1 - 0.8 * snow)})`;
    for (const { from, to } of settings.flowers) {
      const [a, b] = [[Math.min(from[0], to[0]) - 0.3, Math.min(from[1], to[1]) - 0.3], [Math.abs(from[0] - to[0]) + 0.6, Math.abs(from[1] - to[1]) + 0.6]];
      fill(blend(icy(0xa9977a), lawn, 0.3), a, b, 0.3);
    }
    for (const { at, size: [w, d] } of settings.paving) {
      fill(stone, at, [w, d]);
      // slabs in slightly different shades
      const shades = [0xc4b296, 0xb0a696, 0xcebea0, 0xbea08e];
      for (let r = 0; r * 0.9 < d; r++) {
        const top = at[1] + d - r * 0.9;
        const low = Math.max(at[1], top - 0.9);
        for (let n = 0, x = at[0] - 1.36 + 0.5 + (r % 2) * 0.68; x < at[0] + w; x += 1.36, n++) {
          const [x0, x1] = [Math.max(at[0], x), Math.min(at[0] + w, x + 1.36)];
          if (x1 <= x0) continue;
          g.globalAlpha = (0.12 + 0.34 * chance(r * 31 + n, 97)) * (1 - 0.85 * snow);
          g.fillStyle = `rgb(${icy(shades[Math.floor(chance(r * 17 + n, 98) * 4)]).map(Math.round)})`;
          g.fillRect(X(x0), Y(top), (x1 - x0) * u, (top - low) * u);
        }
      }
      g.globalAlpha = 1;
      g.strokeStyle = joint;
      g.lineWidth = 1.6;
      g.beginPath();
      for (let r = 0; r * 0.9 + 0.1 < d; r++) {
        const y = at[1] + d - r * 0.9;
        if (r) g.moveTo(X(at[0]), Y(y)), g.lineTo(X(at[0] + w), Y(y));
        for (let x = at[0] + 0.5 + (r % 2) * 0.68; x < at[0] + w - 0.1; x += 1.36) g.moveTo(X(x), Y(y)), g.lineTo(X(x), Y(Math.max(at[1], y - 0.9)));
      }
      g.stroke();
    }
    if (settings.road != null) {
      const y = -plot.z1 - settings.road; // the pavement starts here, and the road a little nearer to you
      const road = icy(0xc4c3c6);
      fill(blend(road, WHITE, 0.3), [plot.cx - size, y - 1.3], [2 * size, 1.3], 0);
      fill(blend(road, [90, 96, 110], 0.3 * (1 - snow * 0.7)), [plot.cx - size, y - 1.3 - size], [2 * size, size], 0);
    }
    // a soft shade where the buildings meet the ground
    g.save();
    g.shadowColor = `rgba(40,42,55,${0.34 * (1 - 0.5 * snow)})`;
    g.shadowBlur = 0.9 * u;
    g.shadowOffsetX = PIXELS * 2;
    for (const b of this.buildings) for (const p of [{ at: [0, 0], size: b.size }, ...b.parts]) g.fillRect(X(b.at[0] + p.at[0]) - PIXELS * 2, Y(b.at[1] + p.at[1] + p.size[1]), p.size[0] * u, p.size[1] * u);
    g.restore();
    g.globalCompositeOperation = 'destination-in';
    const q = g.createRadialGradient(PIXELS / 2, PIXELS / 2, PIXELS * 0.235, PIXELS / 2, PIXELS / 2, PIXELS * 0.455);
    [[0, 1], [0.35, 0.86], [0.7, 0.3], [1, 0]].forEach(([a, o]) => q.addColorStop(a, `rgba(0,0,0,${o})`));
    g.fillStyle = q;
    g.fillRect(0, 0, PIXELS, PIXELS);
    this.picture.needsUpdate = true;
  }

  _wall(w) {
    const n = length(w);
    const g = new THREE.Group();
    g.position.set(w.from[0], 0, -w.from[1]);
    g.rotation.y = Math.atan2(w.to[1] - w.from[1], w.to[0] - w.from[0]);
    this.group.add(g);
    const body = { render: this.capping, brick: this.brick, stone: this.stone }[w.material];
    const ends = w.material === 'stone' ? this.brick : body;
    box(g, 0, n, 0, w.height, -0.11, 0.11, body);
    if (body !== this.capping) box(g, 0, n, w.height, w.height + 0.07, -0.14, 0.14, w.material === 'stone' ? this.brick : this.capping);
    for (const x of [0, n]) {
      box(g, x - 0.2, x + 0.2, 0, w.height + 0.2, -0.2, 0.2, ends);
      if (body !== this.capping) box(g, x - 0.24, x + 0.24, w.height + 0.2, w.height + 0.27, -0.24, 0.24, this.capping);
    }
  }

  // a clipped bush on a stem, in a pot
  _pot([x, y], i) {
    const g = new THREE.Group();
    g.position.set(x, 0, -y);
    this.group.add(g);
    tube(g, 0.24, 0.18, 0.34, (this.glaze ??= material(0x5d7f78, { roughness: 0.35 })), 0, 0.17, 0);
    tube(g, 0.03, 0.04, 0.6, (this.stem ??= material(0x7a6a55)), 0, 0.6, 0);
    this.topiary ??= new THREE.MeshStandardMaterial({ color: 0x5f8a4c, roughness: 1, flatShading: true });
    for (let n = 0; n < 14; n++) {
      const a = chance(n + i * 20, 71) * 6.283;
      const h = chance(n + i * 20, 72) * 2 - 1;
      const r = Math.sqrt(1 - h * h) * 0.2;
      add(g, (this.leafBall ??= new THREE.IcosahedronGeometry(0.19, 1)), this.topiary, Math.cos(a) * r, 1.02 + h * 0.17, Math.sin(a) * r).rotation.set(n, n * 2, 0);
    }
    return { g, at: [x, y], y: 0.5 };
  }

  _shed({ at: [x, y], size: [w, d] }) {
    const g = new THREE.Group();
    g.position.set(x, 0, -y);
    this.group.add(g);
    box(g, 0, w, 0, 1.9, -d, 0, material(0xb3a78f));
    box(g, w / 2 - 0.45, w / 2 + 0.45, 0, 1.75, 0, 0.05, material(0x8d8069), false);
    const roof = add(g, extrude([[-0.2, 1.82], [w / 2, 2.6], [w + 0.2, 1.82]], d + 0.4), this.shedRoof, 0, 0, -d - 0.2);
    roof.receiveShadow = true;
  }

  // hedges and shrubs are clumps. kind: 0 stays green, 1 turns in autumn
  _bushes() {
    this.leafy = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true });
    const list = [];
    for (const [j, h] of this.settings.hedges.entries()) {
      const wide = clamp(h.height * 0.7, 0.45, 0.9);
      const n = Math.max(2, Math.round((length(h) / wide) * 1.7));
      for (let i = 0; i < n; i++) {
        const [x, z] = along(h, i / (n - 1));
        const r = (k) => chance(i + j * 50, k);
        list.push({ x: x + (r(61) - 0.5) * 0.2, z: z + (r(62) - 0.5) * 0.2, h: h.height * (0.85 + 0.3 * r(63)), w: wide * (0.85 + 0.35 * r(64)), kind: 0, r: r(65) });
      }
    }
    for (const [j, [x, y]] of this.settings.shrubs.entries())
      for (let i = 0; i < 3; i++) {
        const r = (k) => chance(i + j * 7 + 900, k);
        list.push({ x: x + (r(61) - 0.5) * 1.1, z: -y + (r(62) - 0.5) * 1.1, h: 0.75 + 0.6 * r(63), w: 0.6 + 0.4 * r(64), kind: 1, r: r(65) });
      }
    this.clumps = list;
    if (list.length) this.bushes = many(this.group, new THREE.IcosahedronGeometry(1, 1), this.leafy, list.length);
  }

  _flowers() {
    const beds = this.settings.flowers;
    const total = beds.reduce((a, f) => a + length(f), 0);
    this.blooms = [];
    for (const [j, f] of beds.entries()) {
      const n = Math.round(Math.min(7, 260 / total) * length(f));
      for (let i = 0; i < n; i++) {
        const [x, z] = along(f, (i + chance(i + j * 90, 40)) / n);
        this.blooms.push([x + (chance(i + j * 90, 43) - 0.5) * 0.34, z + (chance(i + j * 90, 47) - 0.5) * 0.34]);
      }
    }
    if (!this.blooms.length) return;
    this.petal = material(0xffffff);
    this.heads = many(this.group, new THREE.IcosahedronGeometry(0.085, 0), this.petal, this.blooms.length);
    this.stems = many(this.group, new THREE.CylinderGeometry(0.012, 0.012, 1, 4), material(0x7fae5c), this.blooms.length, false);
  }

  // a plain small hatchback. at is the middle of the car
  _car({ at, turn, colour }) {
    const g = new THREE.Group();
    g.position.set(at[0], 0, -at[1]);
    g.rotation.y = (turn * Math.PI) / 180;
    this.group.add(g);
    const c = new THREE.Group();
    c.position.x = -1.95;
    g.add(c);
    const paint = material(colour, { roughness: 0.35 });
    const glass = material(0x27313f, { roughness: 0.2 });
    const dark = material(0x22252a);
    const side = (points, deep, bevel, m) => {
      const s = new THREE.Shape();
      s.moveTo(...points[0]);
      s.splineThru(points.slice(1).map((p) => new THREE.Vector2(...p)));
      s.closePath();
      add(c, new THREE.ExtrudeGeometry(s, { depth: deep, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 22 }), m, 0, 0, -deep / 2);
    };
    side([[0.06, 0.32], [0.0, 0.62], [0.08, 0.9], [0.4, 0.97], [1.6, 0.95], [2.9, 0.92], [3.55, 0.82], [3.86, 0.64], [3.9, 0.45], [3.84, 0.32]], 1.44, 0.1, paint);
    side([[0.16, 0.9], [0.3, 1.2], [0.62, 1.38], [1.3, 1.42], [1.95, 1.36], [2.45, 1.12], [2.8, 0.9]], 1.18, 0.07, glass);
    side([[0.42, 1.36], [0.75, 1.46], [1.3, 1.5], [1.92, 1.43], [1.3, 1.44], [0.78, 1.41]], 1.1, 0.04, paint);
    for (const x of [0.72, 3.16])
      for (const z of [-0.78, 0.78]) {
        tube(c, 0.31, 0.31, 0.2, dark, x, 0.31, z).rotation.x = Math.PI / 2;
        tube(c, 0.19, 0.19, 0.03, material(0xc9ced6, { roughness: 0.4 }), x, 0.31, z + Math.sign(z) * 0.1, false).rotation.x = Math.PI / 2;
      }
    for (const z of [-0.56, 0.56]) {
      box(c, 3.78, 3.95, 0.66, 0.77, z - 0.2, z + 0.2, material(0xf3f7fb, { emissive: 0xffffff, emissiveIntensity: 0.15 }), false);
      box(c, -0.08, 0.06, 0.66, 0.86, z - 0.16, z + 0.16, material(0x8d1119), false);
    }
    for (const z of [-0.84, 0.84]) box(c, 2.3, 2.48, 0.92, 1.04, z - 0.08, z + 0.08, paint, false);
    this.car = { g, scale: 1 };
  }

  // what the time of year and the weather do to it. Only redone when one of them has changed
  dress(o) {
    const s = this.settings.seasons ? o.season : { ...o.season, day: 0, leaves: 1, blossom: 0, leaf: rgb(0x6fac4b), lawn: rgb(0xaccb8e), fallen: 0, spring: 0, summer: 1 };
    const wet = /rain|pour|hail|light/.test(o.condition);
    const snow = o.condition === 'snowy' ? 1 : o.condition === 'snowy-rainy' ? 0.35 : 0;
    const frost = wet || o.celsius == null ? 0 : (1 - ease(-1.5, 2, o.celsius)) * 0.5;
    const key = [s.day, snow, frost.toFixed(1)].join();
    if (key === this.key) return false;
    this.key = key;
    const ice = (c) => blend(blend(c, [232, 240, 246], frost), SNOW, snow * 0.95);
    // a colour with snow or frost on it. a and b: how much of each stays on
    this.cold = (hex, a = 0.9, b = 0.3) => blend(rgb(hex), SNOW, Math.max(snow * a, frost * b));
    this._paint(ice(s.lawn), snow, this.cold);
    tint(this.capping, this.cold(0xe4dccd));
    tint(this.brick, this.cold(0xb5705a, 0.3, 0.2));
    tint(this.stone, this.cold(0xc4c0b6, 0.3, 0.2));
    if (this.topiary) tint(this.topiary, this.cold(0x5f8a4c, 0.7, 0.4));
    tint(this.shedRoof, this.cold(0x8fa3b6));
    const green = blend(rgb(0x7d9a5c), rgb(0x6c8354), 1 - s.leaves);
    this.clumps.forEach((b, i) => {
      const full = b.kind ? 0.62 + 0.38 * s.leaves : 1;
      const c = b.kind ? blend(blend([148, 136, 112], s.leaf, Math.min(1, s.leaves * 1.4)), green, 0.45) : green;
      spot.position.set(b.x, b.h * 0.42 * full, b.z);
      spot.rotation.set(0, b.r * 6, 0);
      spot.scale.set(b.w * 0.8 * full, b.h * 0.62 * full, b.w * 0.8 * full);
      put(this.bushes, i, blend(ice(blend(c, [40, 60, 40], 0.16 * b.r)), SNOW, snow * 0.25));
    });
    if (this.bushes) fresh(this.bushes);
    for (const t of this.trees) t.dress(s, snow, ice, this.cold);
    if (this.heads) {
      const spring = s.spring > 0.02;
      const much = Math.max(s.spring, s.summer) * (1 - snow);
      const colours = [[232, 112, 150], [150, 112, 205], WHITE, [246, 170, 92]];
      this.blooms.forEach(([x, z], i) => {
        const on = chance(i, 41) < much;
        const h = (spring ? 0.3 : 0.34) + 0.16 * chance(i, 42);
        spot.rotation.set(0, chance(i, 44) * 6, 0);
        spot.position.set(x, h / 2, z);
        spot.scale.set(on ? 1 : 0, on ? h : 0, on ? 1 : 0);
        put(this.stems, i);
        spot.position.y = h;
        spot.scale.setScalar(on ? 0.9 + 0.6 * chance(i, 45) : 0);
        put(this.heads, i, spring ? (chance(i, 46) < 0.75 ? [255, 210, 58] : [255, 250, 232]) : colours[Math.floor(chance(i, 46) * 4)]);
      });
      this.heads.visible = this.stems.visible = much > 0.01;
      fresh(this.heads, this.stems);
    }
    return true;
  }

  // the light on it, the wind in it, and the car out of the way when something needs its place
  live(t, k, o, { still, clear }) {
    const dark = 1 - o.light;
    this.earth.color.setRGB(1 - 0.34 * dark, 1 - 0.42 * dark, 1 - 0.5 * dark);
    this.leafy.color.setRGB(1 - 0.4 * dark, 1 - 0.34 * dark, 1 - 0.2 * dark);
    for (const x of this.trees) x.sway(t, clamp(o.wind, 2, 60), still);
    if (!this.car) return;
    this.car.scale += ((clear ? 0 : 1) - this.car.scale) * k;
    this.car.g.scale.setScalar(Math.max(0.001, this.car.scale));
    this.car.g.visible = this.car.scale > 0.02;
  }
}

const LEAVES = 620;
const LITTER = 110;
const FLYING = 9;
class Tree {
  constructor(parent, [x, y], seed) {
    Object.assign(this, { x, z: -y, seed: seed * 700, gusts: 1 });
    this.group = new THREE.Group();
    this.group.position.set(x, 0, -y);
    this.group.rotation.y = seed * 2.1;
    parent.add(this.group);
    this.crown = new THREE.Group();
    this.group.add(this.crown);
    this.bark = material(0x8a7768);
    const parts = [];
    const tips = [];
    const up = new THREE.Vector3(0, 1, 0);
    const grow = (p, d, long, thick, n, k) => {
      const q = p.clone().addScaledVector(d, long);
      parts.push(new THREE.Matrix4().compose(p.clone().add(q).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(up, d), new THREE.Vector3(thick, long, thick)));
      if (n < 3) tips.push([q, n]);
      if (!n) return;
      const c = n > 3 ? 4 : 3;
      for (let i = 0; i < c; i++) {
        const a = (i / c) * 6.283 + chance(k + i, 2) * 1.3 + n;
        const s = 0.5 + 0.38 * chance(k + i, 3);
        const e = d.clone().multiplyScalar(0.95).add(new THREE.Vector3(Math.cos(a) * s, 0.22, Math.sin(a) * s)).normalize();
        grow(q, e, long * (0.68 + 0.14 * chance(k + i, 4)), thick * 0.6, n - 1, k * 4 + i + 1);
      }
    };
    grow(new THREE.Vector3(0, -0.05, 0), new THREE.Vector3(0.03, 1, 0.02).normalize(), 1.75, 0.17, 4, 1 + seed * 3);
    const wood = many(this.crown, new THREE.CylinderGeometry(0.72, 1, 1, 7), this.bark, parts.length);
    parts.forEach((m, i) => wood.setMatrixAt(i, m));
    const r = (i, k) => chance(i + this.seed, k);
    this.places = Array.from({ length: LEAVES }, (_, i) => {
      const [p, n] = tips[Math.floor(r(i, 11) * tips.length)];
      const w = 0.5 + 0.1 * n;
      return p.clone().add(new THREE.Vector3((r(i, 12) - 0.5) * w * 1.7, (r(i, 13) - 0.45) * w * 1.3, (r(i, 14) - 0.5) * w * 1.7));
    });
    this.leaves = many(this.crown, new THREE.IcosahedronGeometry(0.17, 0), material(0xffffff), LEAVES);
    const flat = new THREE.PlaneGeometry(0.2, 0.15);
    const both = material(0xffffff, { side: 2 });
    this.litter = many(this.group, flat, both, LITTER, false);
    this.flying = many(this.group, flat, both, FLYING, false);
  }

  dress(s, snow, ice, cold) {
    const r = (i, k) => chance(i + this.seed, k);
    tint(this.bark, cold(0x8a7768, 0.5, 0.35));
    this.places.forEach((p, i) => {
      const flower = r(i, 21) < s.blossom * 0.72;
      const leaf = r(i, 22) < s.leaves;
      const size = flower ? 0.62 + 0.3 * r(i, 23) : leaf ? 0.8 + 0.75 * r(i, 23) : 0;
      spot.position.copy(p);
      spot.rotation.set(r(i, 24) * 6, r(i, 25) * 6, 0);
      spot.scale.set(size, size * 0.8, size);
      put(this.leaves, i, flower ? blend([250, 222, 228], [255, 252, 252], r(i, 26)) : blend(ice(s.leaf), r(i, 26) < 0.5 ? [255, 236, 150] : [60, 92, 50], 0.22 * r(i, 27)));
    });
    for (let i = 0; i < LITTER; i++) {
      const a = r(i, 31) * 6.283;
      const away = 0.4 + Math.sqrt(r(i, 32)) * 3.3;
      spot.position.set(Math.cos(a) * away, 0.012 + i * 0.0002, Math.sin(a) * away);
      spot.rotation.set(-Math.PI / 2 + (r(i, 35) - 0.5) * 0.5, 0, r(i, 36) * 6);
      spot.scale.setScalar(r(i, 33) < s.fallen * (1 - snow) ? 0.8 + 0.6 * r(i, 34) : 0);
      put(this.litter, i, blend(s.leaf, r(i, 37) < 0.5 ? [226, 176, 72] : [122, 70, 42], 0.5 * r(i, 38)));
    }
    const petals = s.blossom > 0.3;
    this.falling = petals || (s.fallen > 0.25 && s.leaves > 0.08);
    this.flake = petals ? 0.55 : 1;
    for (let i = 0; i < FLYING; i++) {
      spot.scale.setScalar(0);
      put(this.flying, i, petals ? [254, 236, 240] : blend(s.leaf, [226, 176, 72], r(i, 51) * 0.5));
    }
    this.leaves.visible = s.leaves + s.blossom > 0.01;
    this.litter.visible = s.fallen > 0.01;
    fresh(this.leaves, this.litter, this.flying);
  }

  // it moves with the real wind, and drops a leaf or a petal now and then
  sway(t, wind, still) {
    this.flying.visible = !!this.falling && !still;
    if (still) return void this.crown.rotation.set(0, 0, 0);
    this.crown.rotation.z = -0.0011 * wind * (0.5 + 0.5 * Math.sin(t / 1700 + this.seed)) - 0.0006 * wind * Math.sin(t / 610);
    this.crown.rotation.x = 0.0005 * wind * Math.sin(t / 830);
    if (!this.falling) return;
    for (let i = 0; i < FLYING; i++) {
      const c = t / (9000 + 4000 * chance(i, 52)) + chance(i, 53);
      const n = Math.floor(c);
      const f = c - n;
      const a = chance(n * FLYING + i, 54) * 6.283;
      const r = 0.4 + 1.5 * chance(n * FLYING + i, 55);
      spot.position.set(Math.cos(a) * r + f * (1.6 + wind * 0.05) + 0.25 * Math.sin(t / 420 + i), 4.3 - 4.25 * f, Math.sin(a) * r + 0.25 * Math.cos(t / 520 + i));
      spot.rotation.set(t / 500 + i, t / 800 + i * 2, t / 650);
      spot.scale.setScalar(this.flake * Math.min(1, f * 8, (1 - f) * 10));
      put(this.flying, i);
    }
    this.flying.instanceMatrix.needsUpdate = true;
  }
}
