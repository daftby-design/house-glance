// The 3D model: the buildings, what stands around them, the labels on top, and what happens when you touch it.
// In the settings, a place is [x, y] as on a plan with the road at the bottom. In here x is the same and z is minus y.
import { THREE, material, COLOURS, add, box, tube, extrude, roofOver, windowOn, doorOn, dispose } from './scene-kit.js';
import { RoomView } from './room-view.js';
import { People } from './people.js';
import { colourOf, clamp, mix, css } from './format.js';

const SPREAD = Math.tan((13 * Math.PI) / 180); // half the camera's view angle
const still = matchMedia('(prefers-reduced-motion: reduce)');
const SEE = { shell: 0.12, slate: 0.55 }; // how solid the building you're looking at is
const S1 = 'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';
const ICONS = {
  light: `<path d="M9 18.2h6M10 21h4M12 3a6.3 6.3 0 0 0-3.9 11.2c.6.5.9 1.1.9 1.8h6c0-.7.3-1.3.9-1.8A6.3 6.3 0 0 0 12 3z" ${S1}/>`,
  tv: `<path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM8.5 20.5h7" ${S1}/>`,
  button: `<path d="M12 3v8M7 6.2a7.5 7.500 0 1 0 10 0" ${S1}/>`,
  speaker: `<path d="M4 9.500v5h3.400L12 18.600V5.400L7.400 9.500zM15.500 9.200a4 4 0 0 1 0 5.600M18.200 6.600a7.600 7.600 0 0 1 0 10.800" ${S1}/>`,
  vacuum: `<circle cx="12" cy="12" r="8.6" ${S1}/><circle cx="12" cy="10" r="2.3" fill="currentColor"/><path d="M5.600 16.200q6.400 3 12.800 0" ${S1}/>`,
  appliance: `<path d="M6.600 3h10.800A2.600 2.600 0 0 1 20 5.600v12.800a2.600 2.600 0 0 1-2.600 2.600H6.600A2.600 2.600 0 0 1 4 18.400V5.600A2.600 2.600 0 0 1 6.600 3zM7.200 6.400h3" ${S1}/><circle cx="12" cy="13.2" r="4.3" ${S1}/>`,
  humidifier: `<path d="M12 3.400c3.400 4 5.800 7 5.800 10.600a5.800 5.800 0 0 1-11.600 0C6.200 10.400 8.600 7.400 12 3.400z" ${S1}/>`,
  plug: `<path d="M9 3v5M15 3v5M6.500 8h11v3.500a5.500 5.500 0 0 1-11 0zM12 17v4" ${S1}/>`,
  camera: `<path d="M3 7.500l13-3.200 1.800 6.600-13 3.400zM18.200 7l2.600-.700 1 3.800-2.600.700M8.500 13.800V18H3.400" ${S1}/>`,
  ev: '<path d="M13.2 2.500L5 13.600h5.600L9.600 21.500 19 10.200h-6.200z" fill="currentColor"/>',
  solar: `<circle cx="12" cy="12" r="4" ${S1}/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600l1.400 1.400M17 17l1.400 1.400M18.400 5.600L17 7M7 17l-1.400 1.400" ${S1}/>`,
};
const icon = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg>`;
const NOTHING = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });

export class HouseView {
  constructor(canvas, stage, config, ui) {
    Object.assign(this, { canvas, stage, config, ui });
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(26, 1, 1, 300);
    this.roomCamera = new THREE.PerspectiveCamera(26, 1, 1, 80);
    this.cur = {}; // readings, eased
    this.rooms = new Map();
    this.zones = [];
    this.tags = [];
    this.turn = -0.62;
    this.tilt = 0.3;
    this.spin = 0;
    this.eye = {};
    this.inRoom = null;
    this.asked = null;
    this.ray = new THREE.Raycaster();
    this._plot();
    this.buildings = config.buildings.map((b) => this._building(b));
    if (config.battery) this._battery(config.battery);
    if (config.ev) this._charger(config.ev);
    this.cams = config.cameras.map((c) => this._camera(c));
    if (config.buildings.some((b) => b.guests)) {
      this.people = new People();
      this.people.group.visible = false;
      this.scene.add(this.people.group);
      this.peopleZone = this._zone(this.people.group, -0.6, 1.7, 0, 1.9, -0.6, 0.6, 'people');
    }
    this._motes();
    this._touch();
    this.watch = new ResizeObserver(() => this._size());
    this.watch.observe(stage);
    this._size();
    this.last = performance.now();
    this.running = true;
    const loop = (t) => {
      if (!this.running) return;
      requestAnimationFrame(loop);
      this._frame(t);
    };
    requestAnimationFrame(loop);
  }

  destroy() {
    this.running = false;
    this.watch.disconnect();
    this.off.abort();
    this.tags.forEach((t) => t.el.remove());
    dispose(this.scene);
    this.rooms.forEach((r) => dispose(r.view.scene));
    this.renderer.dispose();
  }

  // ---- building the model
  _plot() {
    const { buildings, battery, ev, cameras } = this.config;
    const xs = [];
    const zs = [];
    for (const b of buildings)
      for (const p of [{ at: [0, 0], size: b.size }, ...b.parts]) {
        xs.push(b.at[0] + p.at[0], b.at[0] + p.at[0] + p.size[0]);
        zs.push(-b.at[1] - p.at[1], -b.at[1] - p.at[1] - p.size[1]);
      }
    for (const o of [battery, ev, ...cameras].filter(Boolean)) {
      xs.push(o.at[0]);
      zs.push(-o.at[1]);
    }
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    this.plot = { x0, x1, z0, z1, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, r: Math.hypot(x1 - x0, z1 - z0) / 2 };
    const s = this.scene;
    s.add(new THREE.HemisphereLight(0xffffff, 0xd9dde4, 2.1));
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    const r = this.plot.r + 5;
    sun.position.set(this.plot.cx - r * 0.8, r * 1.6, this.plot.cz + r * 1.3);
    sun.target.position.set(this.plot.cx, 0, this.plot.cz);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, far: r * 5 });
    sun.shadow.radius = 6;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
    s.add(sun, sun.target);
    const ground = add(s, new THREE.CircleGeometry(r * 5, 64), new THREE.ShadowMaterial({ opacity: 0.13 }), 0, 0, 0, false);
    ground.rotation.x = -Math.PI / 2;
    const patch = (za, zb, c) => {
      const o = add(s, new THREE.PlaneGeometry(x1 - x0 + 2.4, zb - za), material(c), (x0 + x1) / 2, -0.02, (za + zb) / 2, false);
      o.rotation.x = -Math.PI / 2;
    };
    patch(z1 - 0.01, z1 + 4.6, 0xe9e3d8);
    patch(z0 - 1.6, z1, 0xcbdcb9);
  }

  _building(b) {
    const g = new THREE.Group();
    const inner = new THREE.Group();
    g.position.set(b.at[0], 0, -b.at[1]);
    this.scene.add(g);
    g.add(inner);
    const shell = new THREE.Group();
    g.add(shell);
    const [w, d] = b.size;
    const h = b.height;
    const see = (c, kind, more) => {
      const m = material(c, { transparent: true, ...more });
      m.userData.kind = kind;
      return m;
    };
    const m = {
      wall: see(COLOURS.wall, 'shell'), frame: see(COLOURS.white, 'shell'), glass: see(COLOURS.glass, 'shell', { roughness: 0.3 }),
      slate: see(COLOURS.slate, 'slate', { side: 2 }), flat: see(COLOURS.flat, 'slate'), dark: see(COLOURS.dark, 'slate'), brick: see(COLOURS.brick, 'slate'),
      pane: see(0xdfe8ee, 'pane', { depthWrite: false }),
    };
    box(shell, 0, w, 0, h, -d, 0, m.wall);
    let up = 0;
    for (const s of b.storeys.slice(0, -1)) {
      up += s;
      box(shell, -0.03, w + 0.03, up - 0.08, up + 0.08, -d - 0.03, 0.03, m.frame);
    }
    roofOver(shell, w, d, h, b.roof, m);
    for (const p of b.parts) {
      const q = new THREE.Group();
      q.position.set(p.at[0], 0, -p.at[1]);
      shell.add(q);
      const [pw, pd] = p.size;
      if (p.shape === 'bay') {
        // at is its front left corner, and it reaches back by its depth. The front corners are cut off
        const cut = Math.min(pw * 0.2, pd);
        const o = add(q, extrude([[0, -pd], [cut, 0], [pw - cut, 0], [pw, -pd]], p.height), see(COLOURS.wall, 'shell', { side: 2 }));
        o.rotation.x = -Math.PI / 2;
        o.scale.y = -1;
        roofOver(q, pw, pd, p.height, p.roof, m);
      } else if (p.shape === 'glass') {
        box(q, 0, pw, 0, p.height, -pd, 0, m.pane, false);
        for (const x of [0, pw / 2 - 0.04, pw - 0.09]) for (const z of [-pd, -0.09]) box(q, x, x + 0.09, 0, p.height, z, z + 0.09, m.frame);
        for (const z of [-pd, -0.09]) box(q, 0, pw, p.height - 0.05, p.height + 0.07, z, z + 0.09, m.frame);
        for (const x of [0, pw - 0.09]) box(q, x, x + 0.09, p.height - 0.05, p.height + 0.07, -pd, 0, m.frame);
        const peak = [pw / 2, p.height + 0.9, -pd / 2];
        for (const [x, z] of [[0.05, -0.05], [pw - 0.05, -0.05], [0.05, -pd + 0.05], [pw - 0.05, -pd + 0.05]]) {
          const a = new THREE.Vector3(x, p.height, z);
          const c = new THREE.Vector3(...peak);
          const o = tube(q, 0.05, 0.05, a.distanceTo(c), m.frame, 0, 0, 0);
          o.position.copy(a).add(c).multiplyScalar(0.5);
          o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), c.sub(a).normalize());
        }
      } else {
        box(q, 0, pw, 0, p.height, -pd, 0, m.wall);
        roofOver(q, pw, pd, p.height, p.roof, m);
      }
    }
    // openings: along is measured from the left corner as you stand outside facing that side
    const side = { front: [0, 0, 0], back: [w, -d, Math.PI], right: [w, 0, Math.PI / 2], left: [0, -d, -Math.PI / 2] };
    for (const o of b.openings) {
      const q = new THREE.Group();
      const [x, z, turn] = side[o.side];
      q.position.set(x, 0, z);
      q.rotation.y = turn;
      shell.add(q);
      const face = new THREE.Group();
      face.position.z = o.out;
      q.add(face);
      const y = b.storeys.slice(0, o.storey).reduce((a, v) => a + v, 0);
      const [a, c] = [o.along - o.width / 2, o.along + o.width / 2];
      if (o.type === 'door') doorOn(face, a, c, y, m);
      else windowOn(face, a, c, y + b.storeys[o.storey] * 0.34, y + b.storeys[o.storey] * 0.86, m);
    }
    const top = h + (/gable|hip/.test(b.roof.type) ? b.roof.height : 0);
    for (const [x, y] of b.chimneys) {
      box(shell, x - 0.42, x + 0.42, top - 1.2, top + 0.9, -y - 0.35, -y + 0.35, m.brick);
      box(shell, x - 0.5, x + 0.5, top + 0.88, top + 1, -y - 0.43, -y + 0.43, m.dark);
      for (const q of [-0.2, 0.2]) tube(shell, 0.13, 0.16, 0.42, m.brick, x + q, top + 1.2, -y);
    }
    // While you look into the building, a first pass that only marks depth keeps its far walls from showing through its near ones
    const mark = new THREE.MeshBasicMaterial({ colorWrite: false, side: 2 });
    mark.transparent = true;
    const meshes = [];
    shell.traverse((o) => o.isMesh && meshes.push(o));
    for (const o of meshes) {
      o.renderOrder = 2;
      if (o.material === m.pane) continue;
      const p = new THREE.Mesh(o.geometry, mark);
      p.position.copy(o.position);
      p.quaternion.copy(o.quaternion);
      p.scale.copy(o.scale);
      p.renderOrder = 1;
      o.parent.add(p);
    }
    const paints = new Set(meshes.map((o) => o.material));
    const zone = this._zone(g, 0, w, 0, top, -d, 0, `building:${b.id}`);
    const extra = b.parts.map((p) => this._zone(g, p.at[0], p.at[0] + p.size[0], 0, p.height, -p.at[1] - p.size[1], -p.at[1], `building:${b.id}`));

    const out = { b, g, inner, shell, meshes, paints, top, zone: [zone, ...extra], v: { shell: 1, slate: 1, in: 0 }, volumes: [], centre: [b.at[0] + w / 2, -b.at[1] - d / 2] };
    for (const a of b.areas) {
      const own = a.rooms.some((r) => r.at);
      for (const r of own ? a.rooms.filter((x) => x.at) : [null]) out.volumes.push(this._volume(out, a, r));
    }
    if (b.hot_water) out.tank = this._tank(out, b.hot_water);
    if (b.solar) this._panels(out, b.solar);
    return out;
  }

  // the coloured block that stands for an area, or for one of its rooms if the rooms have places of their own
  _volume(house, area, room) {
    const { b, inner } = house;
    const [x, y] = room ? room.at : area.at;
    const [w, d] = room ? room.size : area.size;
    const low = b.storeys.slice(0, area.storey).reduce((a, v) => a + v, 0) + 0.16;
    const high = low + b.storeys[area.storey] - 0.3;
    const m = new THREE.MeshStandardMaterial({ color: 0x969da8, roughness: 1, emissiveIntensity: 0.22, transparent: true });
    const o = box(inner, x + 0.13, x + w - 0.13, low, high, -y - d + 0.13, -y - 0.13, m, false);
    o.receiveShadow = false;
    const line = new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 }));
    o.add(line);
    this.zones.push({ id: area.id, mesh: o, house, area, room });
    const el = this._tag('', '', null);
    const plug = document.createElement('i');
    plug.className = 'pg';
    plug.innerHTML = icon('plug');
    const inside = (room ? [room] : area.rooms).filter((r) => r.inside);
    if (inside.length) el.append(plug);
    return { house, area, room, mesh: o, line, rest: o.position.clone(), w: w - 0.26, d: d - 0.26, h: high - low, v: { y: 0, z: 0, o: 0 }, el, plug, inside, label: el };
  }

  _tank(house, hw) {
    const { b, inner } = house;
    const g = new THREE.Group();
    const low = b.storeys.slice(0, hw.storey).reduce((a, v) => a + v, 0);
    g.position.set(hw.at[0], low + 0.2, -hw.at[1]);
    inner.add(g);
    const water = tube(g, 0.41, 0.41, 1, new THREE.MeshStandardMaterial({ color: 0x2670e2, roughness: 0.6, emissiveIntensity: 0.25 }), 0, 0.5, 0, false);
    tube(g, 0.46, 0.46, 1.5, new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, roughness: 0.1, depthWrite: false }), 0, 0.75, 0, false).renderOrder = 3;
    for (const y of [0.02, 1.5]) add(g, new THREE.TorusGeometry(0.46, 0.035, 10, 60), material(COLOURS.dark), 0, y, 0, false).rotation.x = Math.PI / 2;
    const el = this._tag('pill hw', hw.name, `Show ${hw.name.toLowerCase()}`, () => this.ui.pick(hw.id));
    el.prepend(document.createElement('u'));
    this.zones.push({ id: hw.id, mesh: this._zone(g, -0.6, 0.6, 0, 1.6, -0.6, 0.6, null), house });
    return { hw, g, water, rest: g.position.clone(), v: { p: 0 }, el };
  }

  _panels(house, s) {
    const { b, g } = house;
    const [w, d] = b.size;
    const host = new THREE.Group();
    g.add(host);
    const flat = !/gable|hip/.test(b.roof.type);
    let [L, S] = [w, d];
    if (!flat && b.roof.ridge === 'back') {
      [L, S] = [d, w];
      host.rotation.y = Math.PI / 2;
      host.position.x = w;
    }
    const cells = [];
    const [pw, ph] = [1, 1.6];
    const row = (parent, z, tilt) => {
      const r = new THREE.Group();
      r.position.z = z;
      r.rotation.x = tilt;
      parent.add(r);
      for (let i = 0; i < s.columns; i++) {
        const x = (i - s.columns / 2) * (pw + 0.06);
        const m = material(0x16223d, { roughness: 0.25, metalness: 0.3, emissive: 0x3f7cff, emissiveIntensity: 0 });
        box(r, x, x + pw + 0.03, 0.08, 0.12, -ph / 2, ph / 2, material(0xd9dee5));
        cells.push(box(r, x + 0.05, x + pw - 0.02, 0.11, 0.15, -ph / 2 + 0.05, ph / 2 - 0.05, m));
        for (const q of [0.33, 0.66]) box(r, x + 0.05 + q * 0.93 - 0.008, x + 0.05 + q * 0.93 + 0.008, 0.15, 0.156, -ph / 2 + 0.05, ph / 2 - 0.05, material(0x55647f), false);
        for (const q of [-0.3, 0.2]) box(r, x + 0.05, x + pw - 0.02, 0.15, 0.156, q - 0.008, q + 0.008, material(0x55647f), false);
      }
    };
    const at = new THREE.Group();
    host.add(at);
    if (flat) {
      const [x, y] = s.at || [w / 2, d / 2];
      at.position.set(x, b.height + 0.25, -y);
      for (let j = 0; j < s.rows; j++) row(at, ((s.rows - 1) / 2 - j) * 2.3, 0.24);
    } else {
      const slope = Math.atan2(b.roof.height, S / 2);
      const back = s.slope === 'back';
      const [x, y] = s.at ? (b.roof.ridge === 'back' ? [s.at[1], w - s.at[0]] : s.at) : [L / 2, back ? S * 0.75 : S * 0.25];
      const up = (b.roof.height * (back ? S - y : y)) / (S / 2);
      at.position.set(x, b.height + up, -y);
      at.rotation.x = back ? -slope : slope;
      for (let j = 0; j < s.rows; j++) row(at, ((s.rows - 1) / 2 - j) * (ph + 0.06), 0);
    }
    const reach = (s.rows * (flat ? 2.3 : ph)) / 2;
    const zone = this._zone(at, (-s.columns * 1.06) / 2, (s.columns * 1.06) / 2, -0.1, 0.9, -reach, reach, null);
    this.zones.push({ id: s.id, mesh: zone, house, solar: true });
    const paints = new Set();
    host.traverse((o) => o.isMesh && o.material !== NOTHING && paints.add(o.material));
    paints.forEach((m) => (m.transparent = true));
    at.traverse((o) => o.isMesh && (o.renderOrder = 4));
    house.solar = { s, cells, at, paints };
    const el = this._tag('quiet go cam gh', s.name, `Show ${s.name.toLowerCase()}`, () => this.ui.pick(s.id));
    el.insertAdjacentHTML('afterbegin', icon('solar'));
    house.solar.el = el;
  }

  _battery(c) {
    const g = new THREE.Group();
    g.position.set(c.at[0], 0, -c.at[1]);
    this.scene.add(g);
    const fill = new THREE.MeshStandardMaterial({ color: 0x1f8a5b, roughness: 0.5, emissive: 0x1f8a5b, emissiveIntensity: 0.25 });
    const white = material(0xffffff);
    box(g, -0.46, 0.46, 0, 0.1, -0.3, 0.3, material(COLOURS.dark));
    box(g, -0.42, 0.42, 0.1, 1.72, -0.26, -0.06, white);
    box(g, -0.46, 0.46, 1.72, 1.8, -0.3, 0.3, white);
    const level = box(g, -0.36, 0.36, 0, 1, -0.04, 0.18, fill, false);
    const glass = box(g, -0.42, 0.42, 0.1, 1.72, -0.06, 0.24, new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, roughness: 0.1, depthWrite: false }), false);
    glass.renderOrder = 3;
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(glass.geometry), new THREE.LineBasicMaterial({ color: 0x14171c, transparent: true, opacity: 0.65 }));
    edge.renderOrder = 4;
    glass.add(edge);
    // beads run from the nearest building while it charges, and back while it gives power
    let near = [0, 0];
    let best = Infinity;
    for (const b of this.config.buildings) {
      const x = clamp(c.at[0], b.at[0], b.at[0] + b.size[0]);
      const y = clamp(c.at[1], b.at[1], b.at[1] + b.size[1]);
      const away = Math.hypot(x - c.at[0], y - c.at[1]);
      if (away < best) [best, near] = [away, [x - c.at[0], -(y - c.at[1])]];
    }
    const beads = [0, 1, 2, 3, 4].map(() => add(g, new THREE.SphereGeometry(0.075, 14, 10), new THREE.MeshBasicMaterial({ color: 0x1f8a5b, transparent: true }), 0, 0, 0, false));
    const zone = this._zone(g, -0.75, 0.75, 0, 2.3, -0.6, 0.6, null);
    this.zones.push({ id: c.id, mesh: zone, thing: true });
    const el = this._tag('pill bt', c.name, `Show the ${c.name.toLowerCase()}`, () => this.ui.pick(c.id));
    el.prepend(document.createElement('u'));
    el.style.setProperty('--c', '#3fb57f');
    this.battery = { c, g, fill, level, beads, near, el, scale: 1 };
  }

  _charger(c) {
    const g = new THREE.Group();
    g.position.set(c.at[0], 0, -c.at[1]);
    this.scene.add(g);
    const led = new THREE.MeshStandardMaterial({ color: 0x3fb57f, emissive: 0x3fb57f, emissiveIntensity: 0.5 });
    box(g, -0.06, 0.06, 0, 1, -0.05, 0.05, material(COLOURS.mid));
    box(g, -0.17, 0.17, 0.95, 1.5, -0.08, 0.1, material(COLOURS.ink));
    box(g, -0.13, 0.13, 1.18, 1.45, 0.1, 0.115, material(COLOURS.white), false);
    box(g, -0.08, 0.08, 1.05, 1.08, 0.1, 0.115, led, false);
    add(g, new THREE.TorusGeometry(0.2, 0.028, 10, 40), material(COLOURS.dark), 0, 0.75, 0.13);
    this.zones.push({ id: c.id, mesh: this._zone(g, -0.5, 0.5, 0, 1.8, -0.4, 0.5, null), thing: true });
    const el = this._tag('quiet go cam', c.name, `Show the ${c.name} charger`, () => this.ui.pick(c.id));
    el.insertAdjacentHTML('afterbegin', icon('ev'));
    this.charger = { c, g, led, el, scale: 1 };
  }

  _camera(c) {
    const g = new THREE.Group();
    const head = new THREE.Group();
    const face = (c.facing * Math.PI) / 180;
    g.position.set(c.at[0], c.height, -c.at[1]);
    this.scene.add(g);
    g.add(head);
    head.rotation.y = face;
    const white = material(0xffffff);
    add(head, new THREE.CapsuleGeometry(0.17, 0.42, 6, 18), white, 0, 0, 0.05).rotation.x = Math.PI / 2;
    box(head, -0.2, 0.2, 0.13, 0.19, -0.3, 0.5, white);
    tube(head, 0.12, 0.12, 0.06, material(COLOURS.dark), 0, 0, 0.44, false).rotation.x = Math.PI / 2;
    if (c.post) tube(g, 0.05, 0.05, c.height, material(COLOURS.dark), 0, -c.height / 2, 0);
    const beam = new THREE.MeshBasicMaterial({ color: 0x2f7cf6, transparent: true, opacity: 0, depthWrite: false, side: 2 });
    const cone = add(head, new THREE.ConeGeometry(1.5, 4, 40, 1, true), beam, 0, -0.5, 2.4, false);
    cone.rotation.x = -Math.PI / 2 + 0.2;
    this.zones.push({ id: c.id, mesh: this._zone(g, -0.65, 0.65, -0.65, 0.65, -0.65, 0.65, null), thing: true });
    const el = this._tag('quiet go cam ico', c.name, `Show the ${c.name.toLowerCase()} camera`, () => this.ui.pick(c.id));
    el.insertAdjacentHTML('afterbegin', icon('camera'));
    return { c, g, head, beam, face, el };
  }

  // specks that drift up inside the rooms, faster when it's warmer
  _motes() {
    const n = 110;
    this.seeds = Array.from({ length: n }, () => ({ x: Math.random(), y: Math.random(), z: Math.random() }));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.motes = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 0.085, transparent: true, opacity: 0.5, depthTest: false }));
    this.motes.renderOrder = 8;
    this.motes.frustumCulled = false;
    this.scene.add(this.motes);
  }

  _zone(g, x0, x1, y0, y1, z0, z1, id) {
    const o = box(g, x0, x1, y0, y1, z0, z1, NOTHING, false);
    o.receiveShadow = false;
    o.userData.id = id;
    return o;
  }

  // ---- labels
  _tag(cls, words, aria, press) {
    const el = document.createElement('div');
    el.className = `tag ${cls}`;
    el.append(document.createElement('b'), document.createElement('span'));
    el.lastChild.textContent = words;
    el.style.opacity = 0;
    if (press) {
      el.setAttribute('role', 'button');
      el.setAttribute('aria-label', aria);
      el.onclick = press;
      el.onkeydown = (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        press();
      };
    } else el.setAttribute('aria-hidden', 'true');
    this.stage.append(el);
    this.tags.push({ el, press });
    this._reachable(el, false);
    return el;
  }
  _reachable(el, on) {
    if (el.dataset.on === String(on)) return;
    el.dataset.on = on;
    el.style.opacity = on ? 1 : 0;
    if (!el.hasAttribute('role')) return;
    el.style.pointerEvents = on ? 'auto' : 'none';
    el.tabIndex = on ? 0 : -1;
    el.setAttribute('aria-hidden', !on);
  }
  _screen(x, y, z, camera = this.camera) {
    const p = new THREE.Vector3(x, y, z).project(camera);
    return [((p.x + 1) / 2) * this.stage.clientWidth, ((1 - p.y) / 2) * this.stage.clientHeight];
  }
  _put(el, x, y, show) {
    this._reachable(el, show);
    if (show && el.hasAttribute('role')) {
      const [w, h] = [el.offsetWidth / 2, el.offsetHeight / 2];
      x = clamp(x, w + 10, Math.max(w + 10, this.stage.clientWidth - w - 10));
      y = clamp(y, h + 8, this.stage.clientHeight - h - 8);
    }
    el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`;
  }

  // ---- touch
  _touch() {
    this.off = new AbortController();
    const on = (o, n, f, more) => o.addEventListener(n, f, { signal: this.off.signal, ...more });
    let from = null;
    let moved = 0;
    let lastTap = null;
    let tapAt = -1e4;
    on(this.canvas, 'pointerdown', (e) => {
      this.canvas.setPointerCapture(e.pointerId);
      from = [e.clientX, e.clientY];
      moved = 0;
      this.spin = 0;
      this.goTurn = null;
      this.dragging = true;
    });
    on(this.canvas, 'pointermove', (e) => {
      if (!from) return;
      const dx = e.clientX - from[0];
      const dy = e.clientY - from[1];
      moved += Math.abs(dx) + Math.abs(dy);
      from = [e.clientX, e.clientY];
      this.spin = -dx * 0.0075;
      this.turn += this.spin;
      if (e.pointerType === 'mouse' && !this.inRoom) this.tilt = clamp(this.tilt + dy * 0.005, 0.08, 1.05);
    });
    const end = (e) => {
      from = null;
      this.dragging = false;
      if (moved >= 7 || e.type !== 'pointerup') return;
      tapAt = performance.now();
      const near = lastTap && e.timeStamp - lastTap.at < 350 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30;
      if (near && lastTap.double) {
        const go = lastTap.double;
        lastTap = null;
        go();
        return;
      }
      lastTap = { at: e.timeStamp, x: e.clientX, y: e.clientY, double: this.inRoom ? this._tapRoom(e) : this._tapHouse(e) };
    };
    on(this.canvas, 'pointerup', end);
    on(this.canvas, 'pointercancel', end);
    // one tap does one thing: ignore the click that follows a tap on the model if a label has moved under the finger
    on(document, 'click', (e) => {
      if (performance.now() - tapAt > 500 || !e.detail || e.target === this.canvas || !this.stage.contains(e.target)) return;
      e.stopPropagation();
      e.preventDefault();
    }, { capture: true });
  }

  _aim(e, camera) {
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
  }
  _far(...meshes) {
    return this.ray.intersectObjects(meshes, false)[0]?.distance ?? Infinity;
  }

  // does what a tap means, and returns what a second tap in the same place would do
  _tapHouse(e) {
    this._aim(e, this.camera);
    const { ui } = this;
    const here = this.buildings.find((h) => h.b === ui.building);
    const others = this.buildings.filter((h) => h !== here).map((h) => ({ h, far: this._far(...h.zone) })).sort((a, b) => a.far - b.far)[0];
    const wall = others?.far ?? Infinity;
    const first = (list) => list.map((z) => ({ z, far: this._far(z.mesh) })).filter((x) => x.far < 1e8).sort((a, b) => a.far - b.far)[0];
    // the small things first, unless another building stands in front of them
    const thing = first(this.zones.filter((z) => z.thing));
    if (thing && thing.far < wall + 0.6) return void ui.pick(thing.z.id);
    if (this.people?.group.visible && this._far(this.peopleZone) < 1e8) return void this.people.startDance();
    const sel = ui.selected;
    const solar = first(this.zones.filter((z) => z.solar));
    const block = first(this.zones.filter((z) => z.area && z.house === here && z.mesh.material.opacity > 0.3 && (sel?.kind !== 'area' || z.id === sel.id)));
    if (solar && solar.far < Math.min(block?.far ?? Infinity, solar.z.house === here ? Infinity : wall + 0.6) && solar.far <= wall + 1) return void ui.pick(solar.z.id);
    if (sel && sel.kind !== 'area') return void ui.pick(sel.id);
    if (!sel && others && wall < (block?.far ?? this._far(...here.zone))) return void ui.open(others.h.b);
    if (block) {
      const { area, room, mesh } = block.z;
      const x = this.ray.intersectObject(mesh, false)[0].point.x - mesh.getWorldPosition(new THREE.Vector3()).x;
      const width = mesh.geometry.parameters.width;
      const rooms = area.rooms;
      const at = room || rooms[clamp(Math.floor((x / width + 0.5) * rooms.length), 0, rooms.length - 1)];
      const inside = at.inside ? at : rooms.filter((r) => r.inside).length === 1 && !room ? rooms.find((r) => r.inside) : null;
      ui.pick(area.id);
      return inside && (() => ui.enter(inside));
    }
    if (sel) ui.pick(sel.id);
    return null;
  }

  _tapRoom(e) {
    this._aim(e, this.roomCamera);
    const r = this.canvas.getBoundingClientRect();
    const { items } = this.inRoom.view;
    const near = (miss) => {
      let best = null;
      let least = Infinity;
      for (const i of items)
        for (const z of i.zones) {
          const [x, y] = this._screen(...z.getWorldPosition(new THREE.Vector3()).toArray(), this.roomCamera);
          const away = Math.hypot(r.left + x - e.clientX, r.top + y - e.clientY);
          if ((this._far(z) < 1e8 || away < miss) && away < least) [least, best] = [away, i];
        }
      return best;
    };
    const hit = near(0) || near(28);
    const sel = this.ui.selected;
    if (hit && (!sel || sel.id === hit.id)) return void this.ui.pick(hit.id);
    if (sel) this.ui.pick(sel.id);
    return hit ? null : () => this.ui.leave();
  }

  // turn to show what was picked
  look(item) {
    if (this.ui.inside) {
      this.goTurn = this._room(this.ui.inside).view.items.find((i) => i.id === item?.id)?.view ?? this._room(this.ui.inside).view.home;
      return;
    }
    const cam = item?.kind === 'camera' && this.cams.find((c) => c.c === item);
    if (cam) {
      // from the side of the way it faces
      this.goTurn = cam.face + 0.6;
      this.goTilt = 0.24;
    } else {
      this.goTurn = { battery: 0.12, ev: 0.12, solar: item?.slope === 'back' ? Math.PI - 0.4 : -0.45, area: -0.4, water: -0.35 }[item?.kind] ?? (this.ui.building === this.config.buildings[0] ? -0.5 : -0.35);
      this.goTilt = { battery: 0.14, ev: 0.14, solar: 0.5, area: 0.42, water: 0.4 }[item?.kind] ?? 0.3;
    }
    // the short way round
    this.goTurn += Math.round((this.turn - this.goTurn) / (2 * Math.PI)) * 2 * Math.PI;
  }

  _room(room) {
    if (!this.rooms.has(room.id)) {
      const view = new RoomView(room);
      const tags = view.items.map((i) => {
        const el = this._tag('quiet go cam', i.device.name, `Show the ${i.device.name}`, () => this.ui.pick(i.id));
        el.insertAdjacentHTML('afterbegin', icon(i.device.type));
        return el;
      });
      this.rooms.set(room.id, { view, tags, room, reading: this._tag('rt', '', null) });
    }
    return this.rooms.get(room.id);
  }

  _size() {
    const w = this.stage.clientWidth;
    const h = this.stage.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    for (const c of [this.camera, this.roomCamera]) {
      c.aspect = w / h;
      c.updateProjectionMatrix();
    }
  }

  // ---- every frame
  _frame(t) {
    if (!this.stage.clientHeight) return;
    const dt = clamp((t - this.last) / 1000, 0, 0.05);
    this.last = t;
    const quick = still.matches || this.first !== false;
    const k = quick ? 1 : 1 - Math.exp(-dt * 5);
    for (const [id, v] of Object.entries(this.ui.readings())) this.cur[id] = v == null ? null : this.cur[id] == null ? v : this.cur[id] + (v - this.cur[id]) * (quick ? 1 : 1 - Math.exp(-dt * 2.6));
    // the picture fades across on the way into a room and out again
    const want = this.ui.inside;
    if (want !== this.asked) {
      this.asked = want;
      this.fadeAt = t;
      this.stage.classList.add('sw');
    }
    const now = this.inRoom?.room || null;
    if (want !== now && (still.matches || t - this.fadeAt > 240)) {
      this.tags.forEach((x) => this._reachable(x.el, false));
      const back = this.inRoom && !want;
      this.inRoom = want ? this._room(want) : null;
      this.spin = 0;
      this.eye = {};
      this.first = true;
      if (want) this.turn = this.inRoom.view.home;
      else if (back) this.look(null), (this.turn = this.goTurn), (this.tilt = this.goTilt);
      if (want) this.goTurn = null;
      this.ui.arrived();
      this.last = t;
      return;
    }
    if (want === now && this.stage.classList.contains('sw') && t - this.fadeAt > 300) this.stage.classList.remove('sw');
    if (!this.dragging && Math.abs(this.spin) > 0.0002 && !still.matches) {
      this.turn += this.spin;
      this.spin *= 0.94;
    }
    if (this.goTurn != null && !this.dragging) {
      this.turn += (this.goTurn - this.turn) * k;
      if (!this.inRoom) this.tilt += (this.goTilt - this.tilt) * k;
      if (Math.abs(this.goTurn - this.turn) < 0.003) this.goTurn = null;
    }
    if (this.inRoom) this._frameRoom(t, dt, k);
    else this._frameHouse(t, dt, k);
    this.first = false;
  }

  _ease(goal, k) {
    for (const q in goal) this.eye[q] = (this.eye[q] ?? goal[q]) + (goal[q] - (this.eye[q] ?? goal[q])) * k;
    return this.eye;
  }

  _frameHouse(t, dt, k) {
    const { ui, plot, camera, stage } = this;
    const aspect = stage.clientWidth / Math.max(1, stage.clientHeight);
    const sel = ui.selected;
    const here = this.buildings.find((h) => h.b === ui.building);
    const b = here.b;
    const [w, d] = b.size;
    // ---- where to look, and from how far. half: how much must fit either side
    const fit = (half, tall) => Math.max(half / (SPREAD * Math.min(aspect, 1.5)), tall / 2 / SPREAD);
    let goal;
    if (sel?.kind === 'area') {
      const mine = here.volumes.filter((v) => v.area === sel);
      const p = mine[0].mesh.position;
      const x0 = Math.min(...mine.map((v) => v.rest.x - v.w / 2));
      const x1 = Math.max(...mine.map((v) => v.rest.x + v.w / 2));
      const deep = Math.max(...mine.map((v) => v.d));
      goal = { x: b.at[0] + (x0 + x1) / 2, y: p.y + 1.1, z: -b.at[1] + this._out(here, sel) - deep / 2 - sel.at[1], d: fit(Math.hypot(x1 - x0, deep) / 2 + 1.2, 9) };
    } else if (sel?.kind === 'water') goal = { x: b.at[0] + w / 2, y: 3.4, z: -b.at[1] + 2, d: fit(4.6, 10) };
    else if (sel?.kind === 'solar') {
      const at = this.buildings.find((h) => h.solar?.s === sel).solar.at.getWorldPosition(new THREE.Vector3());
      goal = { x: at.x, y: at.y + 0.6, z: at.z, d: fit(sel.columns * 0.55 + 2, 10) };
    } else if (sel?.kind === 'camera') goal = { x: sel.at[0], y: sel.height + 2.4, z: -sel.at[1], d: fit(4.6, 9) };
    else if (sel) goal = { x: sel.at[0], y: 2, z: -sel.at[1], d: fit(4.4, 9) };
    else {
      const r = Math.hypot(w, d) / 2;
      const wide = r * 1.22 + Math.max(0, plot.r - r) * 0.28 + 0.6;
      goal = { x: mix(here.centre[0], plot.cx, 0.3), y: here.top * 0.47, z: here.centre[1] * 0.7 + plot.cz * 0.3, d: fit(wide, here.top + 5.5) };
    }
    const eye = this._ease(goal, k);
    const a = this.turn + (still.matches ? 0 : Math.sin(t / 2600) * 0.05);
    const el = this.tilt;
    camera.position.set(eye.x + Math.sin(a) * Math.cos(el) * eye.d, eye.y + Math.sin(el) * eye.d, eye.z + Math.cos(a) * Math.cos(el) * eye.d);
    camera.lookAt(eye.x, eye.y, eye.z);
    camera.updateMatrixWorld();

    // ---- buildings: solid, except the one you're looking into
    for (const h of this.buildings) {
      const mine = h === here;
      const outside = sel && !['area', 'water'].includes(sel.kind);
      const want = !mine ? (sel && sel.kind !== 'solar' ? { shell: 0.28, slate: 0.28, in: 0 } : { shell: 1, slate: 1, in: 0 }) : !sel ? { ...SEE, in: 1 } : outside ? (sel.kind === 'solar' ? { ...SEE, slate: 0.85, in: 0.9 } : { shell: 0.1, slate: 0.12, in: 0.2 }) : { shell: 0.06, slate: 0.09, in: 1 };
      for (const q in want) h.v[q] += (want[q] - h.v[q]) * k;
      for (const m of h.paints) m.opacity = h.v[m.userData.kind === 'slate' ? 'slate' : 'shell'] * (m.userData.kind === 'pane' ? 0.45 : 1);
      const solid = h.v.shell > 0.6;
      if (h.solid !== solid) {
        h.solid = solid;
        h.meshes.forEach((o) => (o.castShadow = solid && o.material.userData.kind !== 'pane'));
      }
      h.inner.visible = h.v.in > 0.03;
      for (const v of h.volumes) {
        const picked = sel?.kind === 'area' && v.area === sel;
        const dim = sel?.kind === 'area' ? (picked ? 0.95 : 0.14) : sel?.kind === 'water' ? 0.18 : 0.93;
        const out = picked ? this._out(h, sel) : 0;
        const lift = sel?.kind === 'area' && !picked && v.area.storey > sel.storey ? 2.4 : 0;
        v.v.o += (dim - v.v.o) * k;
        v.v.y += (lift - v.v.y) * k;
        v.v.z += (out - v.v.z) * k;
        v.mesh.position.set(v.rest.x, v.rest.y + v.v.y, v.rest.z + v.v.z);
        v.mesh.material.opacity = v.v.o * h.v.in;
        v.line.material.opacity = 0.7 * v.v.o * h.v.in;
        this._paint(v.mesh.material, colourOf('air', this.cur[v.room ? v.room.id : v.area.id]));
      }
      if (h.tank) {
        const { g, hw, water, rest, v } = h.tank;
        const picked = sel === hw;
        v.p += ((picked ? 1 : 0) - v.p) * k;
        g.visible = v.p > 0.02;
        g.scale.setScalar(mix(1, 2.2, v.p));
        g.position.set(mix(rest.x, h.b.size[0] / 2, v.p), mix(rest.y, 0.3, v.p), mix(rest.z, 2.6, v.p));
        const c = this.cur[hw.id];
        const full = Math.max(0.015, clamp(((c ?? 15) - 15) / (hw.full_at - 15), 0, 1)) * 1.44;
        water.scale.y = full;
        water.position.y = 0.03 + full / 2;
        this._paint(water.material, colourOf('water', c));
      }
      if (h.solar) {
        // the panels fade with the roof they stand on
        const o = clamp((h.v.slate - 0.12) / 0.35, 0, 1);
        h.solar.at.visible = o > 0.02;
        h.solar.paints.forEach((m) => (m.opacity = o));
      }
      h.solar?.cells.forEach((o, i) => (o.material.emissiveIntensity = !(this.cur[h.solar.s.id] > 10) ? 0 : still.matches ? 0.1 : 0.05 + 0.55 * Math.pow(Math.max(0, Math.sin(t / 900 - (i % h.solar.s.columns) * 0.5 - Math.floor(i / h.solar.s.columns) * 0.8)), 8)));
    }
    this._things(t, k, sel);
    this._drift(t, dt, here, !sel);
    this._guests(t, k, here, a, !sel);
    this.renderer.render(this.scene, camera);
    this._labels(a, here, sel, eye.d);
    this.fly?.(sel, (kind, n) => this._anchors(kind, n, here));
  }

  // how far a picked area slides toward the road, so nothing stands in front of it
  _out(h, area) {
    return area.at[1] + 2.2;
  }

  _paint(m, c) {
    m.color.setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace);
    m.emissive.copy(m.color);
  }

  _things(t, k, sel) {
    const grow = (o, item) => {
      o.scale += ((sel === item ? 1.9 : 1) - o.scale) * k;
      o.g.scale.setScalar(o.scale);
    };
    if (this.battery) {
      const { c, level, fill, beads, near } = this.battery;
      grow(this.battery, c);
      const n = clamp((this.cur[c.id] ?? 0) / 100, 0.02, 1) * 1.56;
      level.scale.y = n;
      level.position.y = 0.13 + n / 2;
      const flow = this.ui.batteryFlow();
      const dir = flow > 30 ? 1 : flow < -30 ? -1 : 0;
      fill.emissiveIntensity = dir && !still.matches ? 0.3 + 0.22 * Math.sin(t / 420) : 0.25;
      const len = Math.hypot(...near) || 1;
      const reach = Math.max(0.75, len);
      beads.forEach((o, i) => {
        o.visible = !!dir;
        const p = still.matches ? i / 5 : ((((t / 2600) * (dir || 1) + i / 5) % 1) + 1) % 1;
        o.position.set((near[0] / len) * reach * (1 - p), 1.9 + Math.sin(p * Math.PI) * 0.35, (near[1] / len) * reach * (1 - p));
        o.material.opacity = Math.sin(p * Math.PI);
      });
    }
    if (this.charger) {
      const { c, led } = this.charger;
      grow(this.charger, c);
      const s = this.ui.charger();
      const colour = s === 'error' ? 0xd0342c : s == null ? 0x8a9099 : 0x3fb57f;
      led.color.setHex(colour);
      led.emissive.setHex(colour);
      led.emissiveIntensity = s === 'charging' && !still.matches ? 0.7 + 0.5 * Math.sin(t / 420) : 0.5;
    }
    this.cams.forEach((c, i) => {
      c.beam.opacity += ((sel === c.c ? 0.2 : 0) - c.beam.opacity) * k;
      c.head.rotation.y = c.face + (still.matches ? 0 : Math.sin(t / 2100 + i) * 0.28);
    });
  }

  _drift(t, dt, h, show) {
    this.motes.visible = show && h.v.in > 0.8;
    if (!this.motes.visible) return;
    const at = this.motes.geometry.attributes.position;
    this.seeds.forEach((s, i) => {
      const v = h.volumes[i % h.volumes.length];
      const c = this.cur[v.room ? v.room.id : v.area.id] ?? 15;
      if (!still.matches) s.y = (s.y + dt * clamp((c - 13) * 0.035, 0.02, 0.4)) % 1;
      const o = v.mesh.getWorldPosition(new THREE.Vector3());
      at.setXYZ(i, o.x + (s.x - 0.5) * (v.w - 0.3) + Math.sin(t / 900 + i) * 0.06, o.y + (s.y - 0.5) * (v.h - 0.2), o.z + (s.z - 0.5) * (v.d - 0.3));
    });
    at.needsUpdate = true;
  }

  _guests(t, k, h, a, show) {
    if (!this.people) return;
    const g = this.ui.guests(h.b);
    const p = this.people;
    if (this.host !== h) {
      this.host = h;
      this.walk = null;
      this.seen = 0;
    }
    this.seen += ((g && show ? 1 : 0) - this.seen) * k;
    p.group.visible = this.seen > 0.02;
    const want = g === 'out' ? 1 : 0;
    this.walk ??= want;
    const before = this.walk;
    this.walk += (want - this.walk) * k * 0.5;
    if (Math.abs(want - this.walk) < 0.02) this.walk = want;
    const [w] = h.b.size;
    p.group.position.set(h.b.at[0] + w * mix(0.2, 0.45, this.walk), 0.14 * (1 - this.walk), -h.b.at[1] + mix(-1.7, 2.7, this.walk));
    if (p.group.visible) p.live(t, { walk: Math.sign(this.walk - before) * (this.walk !== want ? 1 : 0), facing: a, outside: this.walk, opacity: this.seen * 0.96, still: still.matches });
  }

  _labels(a, here, sel, far) {
    const { ui, camera, stage } = this;
    const px = stage.clientHeight / (2 * SPREAD * far);
    const size = clamp(px * 1.35, 21, 56);
    const clear = !sel;
    const readings = [];
    // each reading sits on the side of its block that faces you most, unless another block is in the way
    const sides = [[0, 1], [1, 0], [0, -1], [-1, 0]].map(([x, z]) => ({ x, z, faces: x * Math.sin(a) + z * Math.cos(a) }));
    for (const h of this.buildings)
      for (const v of h.volumes) {
        const picked = v.area === sel;
        let show = h === here && (clear || picked) && this.tilt < 0.9;
        let at = [0, 0];
        if (show) {
          const p = v.mesh.position;
          const c = [h.b.at[0] + p.x, p.y, -h.b.at[1] + p.z];
          // wide sides are easier to read on
          const side = sides.map((s) => ({ ...s, score: s.faces * Math.min(4, s.x ? v.d : v.w) })).sort((q, r) => r.score - q.score)[0];
          const spot = [c[0] + (side.x * v.w) / 2, c[1], c[2] + (side.z * v.d) / 2];
          at = this._screen(...spot);
          const to = new THREE.Vector3(...spot).sub(camera.position);
          const long = to.length();
          this.ray.set(camera.position, to.normalize());
          const mesh = h.volumes.filter((q) => q !== v && q.mesh.material.opacity > 0.3).map((q) => q.mesh);
          for (const o of this.buildings) if (o !== h && o.v.shell > 0.5) mesh.push(...o.zone);
          if (this._far(...mesh) < long - 0.05) show = false;
          v.el.style.setProperty('--s', `${Math.min(size, ((side.x ? v.d : v.w) * side.faces * px) / 2.6).toFixed(1)}px`);
          v.el.firstChild.textContent = ui.says(v.room ? v.room.id : v.area.id);
          v.plug.classList.toggle('on', v.inside.some((r) => r.inside.devices.some((q) => ui.looks(q).on)));
        }
        this._put(v.el, ...at, show);
        if (show) readings.push({ x: at[0], y: at[1], hw: v.el.offsetWidth / 2, hh: v.el.offsetHeight / 2 });
      }
    const front = Math.cos(a) > -0.2;
    const pills = []; // the first ones get the best places
    const water = [];
    for (const h of this.buildings) {
      if (h.tank) {
        const { hw, el } = h.tank;
        const show = h === here && clear;
        const c = this.cur[hw.id];
        el.querySelector('b').textContent = ui.says(hw.id);
        el.style.setProperty('--p', `${Math.round(clamp(((c ?? 15) - 15) / (hw.full_at - 15), 0, 1) * 100)}%`);
        el.style.setProperty('--c', css(colourOf('water', c).map((x) => Math.min(255, x + 50))));
        water.push({ el, show, at: this._screen(h.centre[0], -1.2, h.centre[1] + (front ? 1 : -1) * (h.b.size[1] / 2 + 1.2)) });
      }
      if (h.solar) this._put(h.solar.el, ...this._screen(...h.solar.at.getWorldPosition(new THREE.Vector3()).toArray()), h === here && clear);
    }
    if (this.battery) {
      const { c, el } = this.battery;
      el.querySelector('b').textContent = ui.says(c.id);
      el.style.setProperty('--p', `${Math.round(this.cur[c.id] ?? 0)}%`);
      pills.push({ el, show: clear, at: this._screen(c.at[0], -0.9, -c.at[1] + (front ? 0.8 : -0.8)) });
    }
    if (this.charger) {
      // a word only while a car is charging
      const { c, el } = this.charger;
      const charging = ui.charger() === 'charging';
      el.lastChild.textContent = charging ? ui.says(c.id) : c.name;
      el.classList.toggle('gh', !charging);
      pills.push({ el, show: clear, at: this._screen(c.at[0], -0.35, -c.at[1] + 0.5) });
    }
    for (const c of this.cams) pills.push({ el: c.el, at: this._screen(c.c.at[0], c.c.height + 1.1, -c.c.at[1]), show: clear });
    this._apart([...pills, ...water], readings);
  }

  // labels that would touch move to the nearest free place
  _apart(pills, taken) {
    const placed = [...taken];
    const { clientWidth: w, clientHeight: h } = this.stage;
    for (const p of pills) {
      if (p.show) {
        const [hw, hh] = [p.el.offsetWidth / 2, p.el.offsetHeight / 2];
        const keep = (x, y) => [clamp(x, hw + 10, Math.max(hw + 10, w - hw - 10)), clamp(y, hh + 4, h - hh - 4)];
        const free = ([x, y]) => placed.every((q) => Math.abs(q.x - x) >= q.hw + hw + 6 || Math.abs(q.y - y) >= q.hh + hh + 6);
        let best = keep(...p.at);
        if (!free(best)) {
          const options = [];
          for (const q of placed) {
            for (const x of [q.x - q.hw - hw - 6, q.x + q.hw + hw + 6]) options.push(keep(x, best[1]), keep(x, q.y));
            for (const y of [q.y - q.hh - hh - 6, q.y + q.hh + hh + 6]) options.push(keep(best[0], y), keep(q.x, y));
          }
          const from = best;
          // sideways or down reads better than up, away from the thing it names
          const far = ([x, y]) => Math.hypot(x - from[0], (y - from[1]) * (y < from[1] ? 3 : 1));
          best = options.filter(free).sort((a, b) => far(a) - far(b))[0] || from;
        }
        p.at = best;
        placed.push({ x: best[0], y: best[1], hw, hh });
      }
      this._put(p.el, ...p.at, p.show);
    }
  }

  // where the lines of the fly-out readings end, on the thing itself
  _anchors(item, n, here) {
    const spread = (i) => (i + 0.5) / n;
    let points;
    if (item.kind === 'area') {
      const own = here.volumes.filter((v) => v.area === item);
      const b = here.b.at;
      points = Array.from({ length: n }, (_, i) => {
        const v = own.length === n ? own[i] : own[0];
        const x = own.length === n ? 0 : (spread(i) - 0.5) * v.w;
        return [b[0] + v.mesh.position.x + x, v.mesh.position.y + v.h / 2, -b[1] + v.mesh.position.z];
      });
    } else if (item.kind === 'water') {
      const g = here.tank.g;
      points = Array.from({ length: n }, (_, i) => g.localToWorld(new THREE.Vector3((spread(i) - 0.5) * 0.9, 1.5, 0)).toArray());
    } else if (item.kind === 'solar') {
      const at = this.buildings.find((h) => h.solar?.s === item).solar.at;
      points = Array.from({ length: n }, (_, i) => at.localToWorld(new THREE.Vector3((spread(i) - 0.5) * item.columns, 0.2, 0)).toArray());
    } else if (item.kind === 'camera') points = [[item.at[0], item.height, -item.at[1]]];
    else {
      const g = item.kind === 'battery' ? this.battery.g : this.charger.g;
      const spots = item.kind === 'battery' ? [[-0.42, 1.35], [0.42, 1.35], [-0.42, 0.6], [0.42, 0.6]] : [[-0.17, 1.4], [0.17, 1.4], [0.17, 1.05], [-0.17, 1.05]];
      points = Array.from({ length: n }, (_, i) => g.localToWorld(new THREE.Vector3(...spots[i], 0.1)).toArray());
    }
    return points.map((p) => this._screen(...p));
  }

  _frameRoom(t, dt, k) {
    const { ui, stage, roomCamera: cam } = this;
    const { view, tags, reading, room } = this.inRoom;
    const sel = ui.selected;
    const at = view.items.find((i) => i.id === sel?.id);
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    this.turn = RoomView.clampTurn(this.turn);
    const a = this.turn + (still.matches || sel ? 0 : Math.sin(t / 2600) * 0.035);
    const el = 0.42;
    const wide = 2 * view.W * Math.cos(a) + view.D * Math.abs(Math.sin(a));
    const phone = innerWidth < 860;
    const fit = Math.max(((wide / 2 + 0.3) / (SPREAD * cam.aspect)) * 1.1, 3.15 / SPREAD) + 1.2;
    let goal = { x: 0, y: phone ? 1.35 : 1.15, z: -view.D / 2, d: fit };
    if (at) {
      // closer, and low enough for the card to sit above it
      const card = document.querySelector('.cv')?.offsetHeight || 0;
      const py = clamp((ui.cardTop(h, card) + card + h) / 2 + 6, h * 0.55, h - 46);
      const d = Math.max(7.2, fit * 0.62);
      const p = at.look();
      goal = { x: p[0] * 0.9, y: p[1] + (SPREAD * d * ((2 * py) / h - 1)) / Math.cos(el), z: p[2], d };
    }
    const eye = this._ease(goal, k);
    cam.position.set(eye.x + Math.sin(a) * Math.cos(el) * eye.d, eye.y + Math.sin(el) * eye.d, eye.z + Math.cos(a) * Math.cos(el) * eye.d);
    cam.lookAt(eye.x, eye.y, eye.z);
    cam.updateMatrixWorld();
    const c = this.cur[room.id];
    const paint = c == null ? [214, 224, 231] : colourOf('air', c).map((x) => mix(x, 255, 0.2));
    view.live(t, k, { camera: cam, paint, looks: (d) => ui.looks(d), lit: (e) => ui.lit(e), still: still.matches });
    this.renderer.render(view.scene, cam);
    const small = w < 850 && view.items.length > 2;
    view.items.forEach((i, n) => {
      const [x, y, z, down] = i.label();
      const p = this._screen(x, y, z, cam);
      tags[n].classList.toggle('ico', small);
      this._put(tags[n], p[0], p[1] + down, !sel);
    });
    // the temperature, on a clear patch of wall
    const p = this._screen(...view.clear.at, cam);
    const metre = h / (2 * SPREAD * eye.d);
    reading.firstChild.textContent = ui.says(room.id);
    reading.style.setProperty('--s', `${clamp(metre * Math.min(0.58, (view.clear.width * Math.cos(a)) / 2.5), 20, 54)}px`);
    this._put(reading, ...p, !sel && c != null);
    this.fly?.(at ? sel : null, () => [this._screen(...at.top(), cam)]);
  }
}
