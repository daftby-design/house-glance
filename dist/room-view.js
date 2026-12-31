// One room from inside: a cut-away with three walls. x runs -W to W, the open front is at z 0 and the back wall at z -D
import { THREE, material, COLOURS, add, box } from './scene-kit.js';
import { models, furniture, light } from './models.js';
import { clamp } from './format.js';

const HIGH = 2.6;
const WALLS = ['left', 'back', 'right'];

export class RoomView {
  constructor(room) {
    this.room = room;
    const { size, floor, openings, devices, furniture: things } = room.inside;
    this.W = size[0] / 2;
    this.D = size[1];
    this.scene = new THREE.Scene();
    this.hemi = new THREE.HemisphereLight(0xffffff, 0xd9dde4, 2);
    this.sun = new THREE.DirectionalLight(0xffffff, 1.7);
    this.sun.position.set(5, 9.5, 6);
    this.sun.target.position.set(-0.3, 0, -this.D / 2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const reach = Math.max(5, this.W + 2, this.D);
    Object.assign(this.sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, far: 40 });
    this.sun.shadow.radius = 6;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.hemi, this.sun, this.sun.target);
    // walls: a paint and a group each, faded together when seen from behind
    this.walls = WALLS.map(() => {
      const group = new THREE.Group();
      this.scene.add(group);
      return { group, paint: material(0xffffff, { transparent: true }), shown: 1, parts: [] };
    });
    this._shell(floor, openings);
    this.items = [];
    this.lights = [];
    this._fill(things, devices);
    // look from the side that shows the most
    const on = (w) => [...things, ...devices].filter((x) => x.wall === w).length;
    this.home = on('right') > on('left') ? -0.55 : 0.55;
    this.clear = this._clearWall(openings);
  }

  // the widest free stretch of the back wall at head height, where the temperature goes
  _clearWall(openings) {
    const taken = openings.filter((o) => o.wall === 'back').map((o) => [o.along - o.width / 2 - this.W, o.along + o.width / 2 - this.W]);
    for (const i of this.items)
      for (const z of i.zones) {
        const b = new THREE.Box3().setFromObject(z);
        if (b.max.y > 1.45 && b.min.z < -this.D + 1.2) taken.push([b.min.x, b.max.x]);
      }
    let at = -this.W;
    let best = [0, 0];
    for (const [a, b] of [...taken.sort((p, q) => p[0] - q[0]), [this.W, this.W]]) {
      if (a - at > best[1] - best[0]) best = [at, a];
      at = Math.max(at, b);
    }
    // nothing free that is wide enough: above everything instead
    const width = best[1] - best[0];
    return width < 0.9 ? { at: [0, 2.35, -this.D], width: 1 } : { at: [(best[0] + best[1]) / 2, 2.1, -this.D], width };
  }

  _shell(floor, openings) {
    const { W, D, walls, scene } = this;
    const tiles = floor === 'tiles';
    const line = material(tiles ? 0xc3ccd3 : 0xd3c4ab);
    box(scene, -W - 0.1, W + 0.1, -0.14, 0, -D - 0.1, 0.1, material(tiles ? 0xdfe6ea : 0xe6dac6), false);
    const n = Math.round((2 * W) / (tiles ? 0.44 : 0.314));
    for (let i = 1; i < n; i++) box(scene, -W + (i * 2 * W) / n - 0.005, -W + (i * 2 * W) / n + 0.005, 0, 0.003, -D, 0.1, line, false);
    if (tiles) for (let z = 0.44; z < D; z += 0.44) box(scene, -W, W, 0, 0.003, -z - 0.005, -z + 0.005, line, false);
    box(walls[0].group, -W - 0.1, -W, 0, HIGH, -D - 0.1, 0.1, walls[0].paint, false);
    box(walls[1].group, -W, W, 0, HIGH, -D - 0.1, -D, walls[1].paint, false);
    box(walls[2].group, W, W + 0.1, 0, HIGH, -D - 0.1, 0.1, walls[2].paint, false);
    WALLS.forEach((w, i) => {
      const g = this._onWall(w, 0, walls[i].group);
      const length = i === 1 ? 2 * W : D;
      const paint = (c, more) => this._fading(i, c, more);
      // skirting, with gaps for doors
      let from = 0;
      const doors = openings.filter((o) => o.wall === w && o.type !== 'window').sort((a, b) => a.along - b.along);
      for (const [a, b] of [...doors.map((o) => [o.along - o.width / 2, o.along + o.width / 2]), [length, length]]) {
        if (a > from) box(g, from, a, 0, 0.12, 0, 0.03, paint(0xffffff), false);
        from = b;
      }
      for (const o of openings.filter((q) => q.wall === w)) {
        const x0 = o.along - o.width / 2;
        const x1 = o.along + o.width / 2;
        const frame = paint(0xffffff);
        const glass = paint(0xcfe0ea, { roughness: 0.25 });
        if (o.type === 'window') {
          const c = o.along;
          box(g, x0, x1, 1.05, 2.1, 0, 0.05, frame, false);
          box(g, x0 + 0.08, c - 0.03, 1.13, 2.02, 0, 0.06, glass, false);
          box(g, c + 0.03, x1 - 0.08, 1.13, 2.02, 0, 0.06, glass, false);
          box(g, x0 - 0.05, x1 + 0.05, 1, 1.05, 0, 0.12, frame, false);
        } else {
          box(g, x0, x1, 0, 2.1, 0, 0.05, frame, false);
          const leaves = o.type === 'glass_door' ? Math.max(1, Math.round(o.width / 0.85)) : 0;
          for (let k = 0; k < leaves; k++) {
            const a = x0 + (k * o.width) / leaves;
            const b = a + o.width / leaves;
            box(g, a + 0.08, b - 0.08, 0.16, 2, 0.05, 0.06, glass, false);
            box(g, a + 0.08, b - 0.08, 1.02, 1.06, 0.05, 0.08, frame, false);
          }
          if (!leaves) for (const [y0, y1] of [[0.2, 0.95], [1.1, 1.95]]) box(g, x0 + 0.14, x1 - 0.14, y0, y1, 0.05, 0.065, paint(0xf0f2f4), false);
          box(g, x1 - 0.14, x1 - 0.1, 0.95, 1.13, 0.05, 0.11, paint(COLOURS.ink), false);
        }
      }
    });
  }

  _fading(i, colour, more = {}) {
    const m = material(colour, { transparent: true, ...more });
    this.walls[i].parts.push(m);
    return m;
  }

  // a group whose x runs along a wall from its left corner, as you face it, and whose z points into the room
  _onWall(wall, along, parent = this.scene) {
    const g = new THREE.Group();
    const { W, D } = this;
    if (wall === 'left') g.position.set(-W, 0, -along), (g.rotation.y = Math.PI / 2);
    else if (wall === 'right') g.position.set(W, 0, -D + along), (g.rotation.y = -Math.PI / 2);
    else g.position.set(-W + along, 0, -D);
    parent.add(g);
    return g;
  }

  _place(x, along) {
    let g;
    if (x.wall) g = this._onWall(x.wall, x.along ?? along ?? 1);
    else {
      g = new THREE.Group();
      g.position.set(-this.W + x.at[0], 0, -x.at[1]);
      this.scene.add(g);
    }
    g.rotation.y += (x.turn * Math.PI) / 180;
    return g;
  }

  _fill(things, devices) {
    // build everything first, so those without a place can be spread along their wall by width
    const ready = [];
    for (const f of things) {
      const g = new THREE.Group();
      ready.push({ x: f, g, width: furniture[f.type](g, f.length ?? undefined) });
    }
    for (const d of devices) {
      if (d.type === 'light') continue;
      const g = new THREE.Group();
      const m = models[d.model](g);
      ready.push({ x: d, g, m, width: m.width });
    }
    for (const wall of WALLS) {
      const loose = ready.filter((r) => r.x.wall === wall && r.x.along == null);
      const length = wall === 'back' ? 2 * this.W : this.D;
      const gap = (length - loose.reduce((a, r) => a + r.width, 0)) / (loose.length + 1);
      let at = 0;
      for (const r of loose) {
        r.along = at + gap + r.width / 2;
        at += gap + r.width;
      }
    }
    for (const { x, g, m, along } of ready) {
      const place = this._place(x, along);
      place.add(g);
      if (!m) continue;
      g.position.y = x.height ?? m.hang ?? 0;
      const target = m.follow || g;
      const low = !m.hang;
      this.items.push({
        id: x.id, device: x, live: m.live,
        zones: [this._zone(target, m.width, m.height, m.follow ? 0.9 : m.depth, m.follow ? 0 : m.depth / 2)],
        look: () => this._spot(target, 0, m.height / 2, m.depth / 2),
        top: () => this._spot(target, 0, m.height + 0.03, m.follow ? 0 : m.depth / 2),
        label: () => [...this._spot(target, 0, low ? 0 : m.height, m.follow ? 0.3 : m.depth), low ? 24 : -20],
        view: { left: 0.75, right: -0.75, back: 0.35 }[x.wall] ?? null,
        info: { width: 2 * this.W, depth: this.D, side: this._side(place) },
      });
    }
    for (const d of devices.filter((q) => q.type === 'light')) {
      const n = d.lights.length;
      const fits = d.lights.map((l, i) => {
        const free = !l.at && l.along == null;
        const spread = { ...l, wall: d.fixture === 'ceiling' && !l.at ? null : l.wall };
        if (d.fixture === 'ceiling' && !l.at) spread.at = [(2 * this.W * (i + 1)) / (n + 1), this.D * 0.45];
        const length = l.wall === 'back' ? 2 * this.W : this.D;
        const g = this._place(spread, free ? (length * (i + 1)) / (n + 1) : undefined);
        const f = light(g, d.fixture, HIGH);
        this.lights.push({ entity: l.entity, live: f.live });
        return { g, at: f.at };
      });
      const spot = (dy) => () => this._spot(fits[n - 1].g, fits[n - 1].at[0], fits[n - 1].at[1] + dy, fits[n - 1].at[2]);
      this.items.push({
        id: d.id, device: d, live: null,
        zones: fits.map(({ g, at }) => {
          const z = this._zone(g, 0.6, 0.6, 0.6, at[2]);
          z.position.y = at[1];
          return z;
        }),
        look: spot(0), top: spot(0.05), label: () => [...spot(-0.15)(), 24],
        view: { left: 0.6, right: -0.6 }[d.wall] ?? 0.4,
      });
    }
  }

  _side(place) {
    // which way is open floor, along the thing's own x
    const p = this._spot(place, 0, 0, 0);
    const q = this._spot(place, 1, 0, 0);
    return Math.hypot(q[0], q[2] + this.D / 2) < Math.hypot(p[0], p[2] + this.D / 2) ? 1 : -1;
  }
  _zone(g, w, h, d, z) {
    const o = add(g, new THREE.BoxGeometry(Math.max(0.4, w), Math.max(0.3, h), Math.max(0.3, d)), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }), 0, h / 2, z, false);
    o.receiveShadow = false;
    return o;
  }
  _spot(g, x, y, z) {
    return g.localToWorld(new THREE.Vector3(x, y, z)).toArray();
  }

  // camera: where it is now. paint: the wall colour. looks: what each device is doing. lit: a light entity's state
  live(t, k, { camera, paint, looks, lit, still }) {
    [camera.position.x > -this.W, true, camera.position.x < this.W].forEach((on, i) => {
      const w = this.walls[i];
      w.shown += ((on ? 1 : 0) - w.shown) * Math.min(1, k * 1.6);
      for (const m of [w.paint, ...w.parts]) m.opacity = w.shown;
      w.group.visible = w.shown > 0.02;
      w.paint.color.setRGB(paint[0] / 255, paint[1] / 255, paint[2] / 255, THREE.SRGBColorSpace);
    });
    let glow = 0;
    for (const l of this.lights) glow += l.live(lit(l.entity), t, k);
    glow = Math.min(glow, 2.5);
    this.hemi.intensity += (2 - glow * 0.28 - this.hemi.intensity) * k;
    this.sun.intensity += (1.7 - glow * 0.22 - this.sun.intensity) * k;
    for (const i of this.items) i.live?.(looks(i.device), still ? 0 : t, k, i.info);
  }

  static clampTurn = (a) => clamp(a, -1, 1);
}
