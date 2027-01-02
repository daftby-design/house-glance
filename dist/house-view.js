// The 3D model: the buildings, what stands around them, the labels on top, and what happens when you touch it.
// The buildings are solid. The temperature of a room is the colour of the light in its windows.
// The part you pick slides out a little way like a drawer, and shows its colour inside.
// In the settings, a place is [x, y] as on a plan with the road at the bottom. In here x is the same and z is minus y.
import { THREE, material, patterned, clearGlass, Lamp, COLOURS, add, box, tube, extrude, roofOver, windowOn, doorOn, lampOn, dispose } from './scene-kit.js';
import { Garden, tint } from './garden.js';
import { RoomView } from './room-view.js';
import { People } from './people.js';
import { blend } from './weather.js';
import { colourOf, clamp, mix, css } from './format.js';

const SPREAD = Math.tan((13 * Math.PI) / 180); // half the camera's view angle
const SLIDE = 1.3; // how far a picked floor comes out, in metres
const still = matchMedia('(prefers-reduced-motion: reduce)');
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
    this.renderer.localClippingEnabled = true; // for the people seen through a window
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
    this._paints();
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
    this.garden = new Garden(this.scene, this.plot, config.garden, config.buildings);
    this._riders();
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
    const g = this.config.garden;
    const around = [...g.trees, ...g.shrubs, ...[...g.walls, ...g.hedges].flatMap((w) => [w.from, w.to])].map(([x, y]) => Math.hypot(x - this.plot.cx, -y - this.plot.cz) + 2);
    const r = Math.min(40, Math.max(this.plot.r + 5, ...around));
    // how far the garden goes on behind the buildings
    const far = [...g.trees, ...g.shrubs, ...g.pots, ...[...g.walls, ...g.hedges, ...g.flowers].flatMap((w) => [w.from, w.to]), ...g.sheds.map((q) => [q.at[0], q.at[1] + q.size[1]])];
    this.plot.behind = clamp(Math.max(0, ...far.map(([, y]) => y + z0)), 0, 18);
    this.soft = new THREE.HemisphereLight(0xffffff, 0xd9dde4, 2.1);
    const sun = (this.sun = new THREE.DirectionalLight(0xffffff, 2));
    sun.position.set(this.plot.cx - r * 0.8, r * 1.6, this.plot.cz + r * 1.3);
    sun.target.position.set(this.plot.cx, 0, this.plot.cz);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, far: r * 5 });
    sun.shadow.radius = 6;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
    this.scene.add(this.soft, sun, sun.target);
  }

  _paints() {
    const white = { emissive: 0xc4d2f2 }; // white paint keeps a little light of its own, so that it stays white at night
    this.paint = {
      frame: material(COLOURS.white, white),
      slate: patterned(material(COLOURS.slate, { side: 2 }), 'tiles'),
      flat: material(COLOURS.flat),
      dark: material(COLOURS.dark),
      brick: patterned(material(COLOURS.brick), 'bricks'),
      glass: material(0x2c394f, { roughness: 0.22 }),
      ridge: material(COLOURS.clay),
      panel: material(0x343a45),
      brass: material(0xc9a85c, { roughness: 0.4 }),
      step: material(0xc3c0b8),
      lantern: material(0xfff3d6, { emissive: 0xffd58a, emissiveIntensity: 0.25 }),
      pane: material(0xdfe8ee, { transparent: true, opacity: 0.42, depthWrite: false, roughness: 0.2 }),
    };
    // what the walls are made of. Each has a second one with two sides, for bays
    const kinds = { render: [COLOURS.wall, white, 'plain'], painted_brick: [COLOURS.wall, white, 'painted'], brick: [COLOURS.redbrick, { emissive: COLOURS.redbrick }, 'bricks'] };
    this.walls = Object.fromEntries(Object.entries(kinds).map(([k, [colour, more, pattern]]) => [k, { wall: patterned(material(colour, more), pattern), bay: patterned(material(colour, { ...more, side: 2 }), pattern) }]));
  }

  _building(b) {
    const g = new THREE.Group();
    g.position.set(b.at[0], 0, -b.at[1]);
    this.scene.add(g);
    const [w, d] = b.size;
    const h = b.height;
    const m = { ...this.paint, ...this.walls[b.walls] };
    const house = { b, g, volumes: [], panes: [], drawers: [], centre: [b.at[0] + w / 2, -b.at[1] - d / 2] };
    for (const a of b.areas) {
      const own = a.rooms.filter((r) => r.at);
      for (const r of own.length ? own : [null]) house.volumes.push(this._volume(house, a, r));
    }
    box(g, 0, w, 0, h, -d, 0, m.wall);
    let up = 0;
    for (const s of b.storeys.slice(0, -1)) {
      up += s;
      box(g, -0.04, w + 0.04, up - 0.07, up + 0.07, -d - 0.04, 0.04, m.frame);
    }
    roofOver(g, w, d, h, b.roof, m);
    const side = { front: [0, 0, 0], back: [w, -d, Math.PI], right: [w, 0, Math.PI / 2], left: [0, -d, -Math.PI / 2] };
    const base = (storey) => b.storeys.slice(0, storey).reduce((a, v) => a + v, 0);
    // the room behind an opening lights it
    const behind = (o) => {
      const from = { front: [o.along, 0], back: [w - o.along, d], right: [w, o.along], left: [0, d - o.along] }[o.side];
      const gap = (v) => Math.hypot(Math.max(v.x - from[0], 0, from[0] - v.x - v.w), Math.max(v.y - from[1], 0, from[1] - v.y - v.d));
      return house.volumes.filter((v) => v.area.storey === o.storey && gap(v) < 1.2).sort((p, q) => gap(p) - gap(q))[0];
    };
    const openings = b.openings.map((o) => ({ ...o, room: behind(o) }));
    for (const a of b.areas) this._drawer(house, a, openings, side, base, m);
    for (const p of b.parts) {
      const q = new THREE.Group();
      q.position.set(p.at[0], 0, -p.at[1]);
      const [pw, pd] = p.size;
      // it moves with the floor it stands against. One that is several floors high is cut at each of them
      const cuts = p.shape === 'glass' ? [] : b.storeys.slice(0, -1).map((_, i) => base(i + 1)).filter((y) => y < p.height - 0.6);
      const floors = [0, ...cuts].map((low, i) => {
        const moving = house.drawers.find((x) => x.storey === i && this._against(b, p, x));
        const top = cuts[i] ?? p.height;
        if (!cuts.length || !moving) return { low, top, in: !cuts.length && moving ? moving.move : g };
        return { low, top, in: moving.move };
      });
      floors[0].in.add(q);
      for (const f of floors) f.q = f === floors[0] ? q : f.in.add(q.clone(false)).children.at(-1);
      const roof = cuts.length ? g.add(q.clone(false)).children.at(-1) : q;
      if (p.shape === 'bay') {
        // at is its front left corner, and it reaches back by its depth. The front corners are cut off
        const cut = Math.min(pw * 0.2, pd);
        for (const f of floors) {
          const o = add(f.q, extrude([[0, -pd], [cut, 0], [pw - cut, 0], [pw, -pd]], f.top - f.low), m.bay, 0, f.low);
          o.rotation.x = -Math.PI / 2;
          o.scale.y = -1;
        }
        roofOver(roof, pw, pd, p.height, p.roof, m);
      } else if (p.shape === 'glass') {
        // it takes the colour of the area that stands in it, if there is one
        const own = house.volumes.find((v) => v.x + v.w / 2 > p.at[0] && v.x + v.w / 2 < p.at[0] + pw && v.y + v.d / 2 > p.at[1] && v.y + v.d / 2 < p.at[1] + pd);
        const pane = own ? m.pane.clone() : m.pane;
        if (own) house.panes.push({ pane, lamp: own.lamp });
        box(q, 0, pw, 0, p.height, -pd, 0, pane, false);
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
        for (const f of floors) box(f.q, 0, pw, f.low, f.top, -pd, 0, m.wall);
        roofOver(roof, pw, pd, p.height, p.roof, m);
      }
    }
    // openings: along is measured from the left corner as you stand outside facing that side
    const spot = (s, along, y, wide, out) => {
      const [x, z, turn] = side[s];
      const [c, n] = [Math.cos(turn), Math.sin(turn)];
      return { side: s, turn, n: [n, c], wide, p: [b.at[0] + x + along * c + out * n, y, -b.at[1] + z - along * n + out * c] };
    };
    for (const o of openings) {
      const q = new THREE.Group();
      const [x, z, turn] = side[o.side];
      q.position.set(x, 0, z);
      q.rotation.y = turn;
      const { room } = o;
      const moving = house.drawers.find((x) => x.area === room?.area && x.side === o.side);
      (moving?.move || g).add(q);
      const face = new THREE.Group();
      face.position.z = o.out;
      q.add(face);
      const y = base(o.storey);
      const [a, c] = [o.along - o.width / 2, o.along + o.width / 2];
      const lit = room ? { ...m, glass: room.lamp.glass } : m;
      if (o.type === 'door') {
        doorOn(face, a, c, y, lit);
        if (!o.storey) lampOn(face, c + 0.34, y + 1.75, lit);
        continue;
      }
      const [low, high] = [y + b.storeys[o.storey] * 0.34, y + b.storeys[o.storey] * 0.86];
      windowOn(face, a, c, low, high, lit);
      if (room) {
        room.lamp.around(face, a, c, low, high);
        room.spots.push(spot(o.side, o.along, high, o.width, o.out));
      }
      if (o.side === 'front' && !o.storey && !(house.pane?.width >= o.width)) house.pane = { x: b.at[0] + o.along, z: -b.at[1] + o.out, width: o.width, low, high, drawer: moving };
    }
    // where the label of a room without a window goes: on its outside walls
    for (const v of house.volumes)
      if (!v.spots.length) {
        const y = v.low + v.h * 0.7;
        const walls = [v.y < 0.3 && ['front', v.x + v.w / 2, v.w], v.x + v.w > w - 0.3 && ['right', v.y + v.d / 2, v.d], v.y + v.d > d - 0.3 && ['back', w - v.x - v.w / 2, v.w], v.x < 0.3 && ['left', d - v.y - v.d / 2, v.d]].filter(Boolean);
        v.spots = walls.map(([side, along, wide]) => spot(side, along, y, wide * 0.6, 0));
        if (!walls.length) v.spots = ['front', 'right', 'back', 'left'].map((q) => ({ ...spot(q, 0, y, 1, 0), p: [b.at[0] + v.x + v.w / 2, y, -b.at[1] - v.y - v.d / 2] }));
      }
    const top = h + (/gable|hip/.test(b.roof.type) ? b.roof.height : 0);
    for (const [x, y] of b.chimneys) {
      box(g, x - 0.42, x + 0.42, top - 1.2, top + 0.9, -y - 0.35, -y + 0.35, m.brick);
      box(g, x - 0.47, x + 0.47, top + 0.55, top + 0.66, -y - 0.4, -y + 0.4, m.brick);
      box(g, x - 0.5, x + 0.5, top + 0.88, top + 1, -y - 0.43, -y + 0.43, m.brick);
      for (const q of [-0.2, 0.2]) tube(g, 0.12, 0.16, 0.42, m.ridge, x + q, top + 1.2, -y);
    }
    const zone = this._zone(g, 0, w, 0, top, -d, 0, `building:${b.id}`);
    const extra = b.parts.map((p) => this._zone(g, p.at[0], p.at[0] + p.size[0], 0, p.height, -p.at[1] - p.size[1], -p.at[1], `building:${b.id}`));

    house.top = top;
    house.zone = [zone, ...extra];
    if (b.hot_water) house.tank = this._tank(house, b.hot_water);
    if (b.solar) this._panels(house, b.solar);
    return house;
  }

  // whether a part stands against the wall that a floor slides out of
  _against(b, p, { side, from, to }) {
    const [w, d] = b.size;
    const [[x, y], [pw, pd]] = [p.at, p.size];
    const near = (v) => Math.abs(v) < 0.12;
    const [touches, middle] = { front: [near(y + pd), x + pw / 2], back: [near(y - d), w - x - pw / 2], left: [near(x + pw), d - y - pd / 2], right: [near(x - w), y + pd / 2] }[side];
    return touches && middle > from && middle < to;
  }

  // What slides out when an area is picked: a shallow open tray in front of the wall, with the windows, doors and bays of that side.
  // The walls and the roof of the building stay where they are. An area with no outside wall has none
  _drawer(house, area, openings, side, base, m) {
    const { b, g } = house;
    const [w, d] = b.size;
    const mine = house.volumes.filter((v) => v.area === area);
    const reach = { front: (v) => v.y < 0.3 && [v.x, v.x + v.w], back: (v) => Math.abs(v.y + v.d - d) < 0.3 && [w - v.x - v.w, w - v.x], left: (v) => v.x < 0.3 && [d - v.y - v.d, d - v.y], right: (v) => Math.abs(v.x + v.w - w) < 0.3 && [v.y, v.y + v.d] };
    const glass = (s) => openings.filter((o) => o.side === s && o.room?.area === area);
    const wide = (s) => glass(s).reduce((n, o) => n + (o.type === 'window' ? o.width * (s === 'front' ? 1.6 : 1) : 0.01), 0);
    const best = Object.keys(side).sort((p, q) => wide(q) - wide(p))[0];
    const spans = mine.map(reach[best]).filter(Boolean);
    if (!wide(best) || !spans.length) return;
    const own = glass(best);
    const from = Math.max(0, Math.min(...spans.map((s) => s[0]), ...own.map((o) => o.along - o.width / 2 - 0.2)));
    const to = Math.min(reach[best] && /front|back/.test(best) ? w : d, Math.max(...spans.map((s) => s[1]), ...own.map((o) => o.along + o.width / 2 + 0.2)));
    const one = { area, side: best, storey: area.storey, from, to, out: 0, shell: [], volumes: mine };
    // a conservatory with readings of its own stays put, so the floor behind it does too
    const apart = (p) => p.shape === 'glass' && house.volumes.some((v) => v.x + v.w / 2 > p.at[0] && v.x + v.w / 2 < p.at[0] + p.size[0] && v.y + v.d / 2 > p.at[1] && v.y + v.d / 2 < p.at[1] + p.size[1]);
    if (!area.storey && b.parts.some((p) => apart(p) && this._against(b, p, one))) return;
    const [x, z, turn] = side[best];
    one.n = [Math.sin(turn), Math.cos(turn)];
    one.move = new THREE.Group();
    g.add(one.move);
    const q = new THREE.Group();
    q.position.set(x, 0, z);
    q.rotation.y = turn;
    one.move.add(q);
    const tall = b.storeys[area.storey];
    const low = base(area.storey) + (area.storey ? 0.08 : 0);
    let top = base(area.storey) + tall - 0.08;
    if (area.storey === b.storeys.length - 1 && /gable|hip/.test(b.roof.type)) {
      // keep it under the eaves, but above its windows
      const eaves = b.roof.type === 'hip' || /front|back/.test(best) === (b.roof.ridge !== 'back');
      if (eaves) top -= (b.roof.height * b.roof.overhang) / ((b.roof.ridge === 'back' ? w : d) / 2) + 0.1;
      top = Math.max(top, base(area.storey) + tall * 0.86 + 0.16);
    }
    Object.assign(one, { low, top });
    one.inside = new THREE.MeshStandardMaterial({ side: THREE.BackSide, roughness: 1 });
    const t = 0.13;
    const put = (...a) => one.shell.push(box(q, ...a));
    put(from, to, low, top, -t, -0.004, m.wall);
    put(from, from + t, low, top, -SLIDE, -t, m.wall);
    put(to - t, to, low, top, -SLIDE, -t, m.wall);
    put(from + t, to - t, low, low + 0.1, -SLIDE, -t, m.wall);
    put(from + t, to - t, top - 0.5, top, -SLIDE + 0.02, -t, one.inside, false);
    one.shell.forEach((o) => (o.visible = false));
    house.drawers.push(one);
  }

  // things that stand or hang just in front of a floor move out of its way with it
  _riders() {
    const things = [this.battery && { g: this.battery.g, at: this.config.battery.at, y: 1 }, this.charger && { g: this.charger.g, at: this.config.ev.at, y: 1 }, ...this.cams.map(({ g, c }) => ({ g, at: c.at, y: c.height })), ...this.garden.pots].filter(Boolean);
    for (const { g, at, y } of things)
      for (const h of this.buildings) {
        const [w, d] = h.b.size;
        const [px, py] = [at[0] - h.b.at[0], at[1] - h.b.at[1]];
        const seen = { front: [-py, px], back: [py - d, w - px], left: [-px, d - py], right: [px - w, py] };
        const one = h.drawers.find((x) => y > x.low && y < x.top && seen[x.side][0] > -0.2 && seen[x.side][0] < SLIDE + 1.2 && seen[x.side][1] > x.from && seen[x.side][1] < x.to);
        if (!one) continue;
        this.scene.updateMatrixWorld(true);
        one.move.attach(g);
        break;
      }
  }

  _slide(sel, k) {
    for (const h of this.buildings)
      for (const x of h.drawers) {
        const was = x.out;
        const goal = sel === x.area ? SLIDE : 0;
        x.out = Math.abs(goal - was) < 0.002 ? goal : was + (goal - was) * k;
        if (x.out === was) continue;
        const [nx, nz] = x.n;
        x.move.position.set(nx * x.out, 0, nz * x.out);
        x.shell.forEach((o) => (o.visible = x.out > 0.01));
        for (const v of x.volumes) v.mesh.position.set(v.home.x + nx * x.out, v.home.y, v.home.z + nz * x.out);
      }
  }

  // the space an area takes up, or one of its rooms if the rooms have places of their own. It is there to be tapped, and isn't drawn
  _volume(house, area, room) {
    const { b, g } = house;
    const [x, y] = room ? room.at : area.at;
    const [w, d] = room ? room.size : area.size;
    const low = b.storeys.slice(0, area.storey).reduce((a, v) => a + v, 0);
    const h = b.storeys[area.storey];
    const mesh = this._zone(g, x, x + w, low, low + h, -y - d, -y, null);
    this.zones.push({ id: area.id, mesh, house, area, room });
    const el = this._tag('tp', '', null);
    const plug = document.createElement('i');
    plug.className = 'pg';
    plug.innerHTML = icon('plug');
    const inside = (room ? [room] : area.rooms).filter((r) => r.inside);
    if (inside.length) el.append(plug);
    return { house, area, room, x, y, w, d, h, low, mesh, home: mesh.position.clone(), el, plug, inside, lamp: new Lamp(), spots: [] };
  }

  _tank(house, hw) {
    const g = new THREE.Group();
    house.g.add(g);
    const water = tube(g, 0.41, 0.41, 1, new THREE.MeshStandardMaterial({ color: 0x2670e2, roughness: 0.6, emissiveIntensity: 0.25 }), 0, 0.5, 0, false);
    tube(g, 0.46, 0.46, 1.5, clearGlass(), 0, 0.75, 0, false).renderOrder = 4;
    for (const y of [0.02, 1.5]) add(g, new THREE.TorusGeometry(0.46, 0.035, 10, 60), material(COLOURS.dark), 0, y, 0, false).rotation.x = Math.PI / 2;
    const el = this._tag('pill hw', hw.name, `Show ${hw.name.toLowerCase()}`, () => this.ui.pick(hw.id));
    el.prepend(document.createElement('u'));
    this.zones.push({ id: hw.id, mesh: this._zone(g, -0.6, 0.6, 0, 1.6, -0.6, 0.6, null), house });
    return { hw, g, water, out: 0, el };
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
    house.solar = { s, cells, at };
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
    const shell = material(COLOURS.ink, { roughness: 0.45 }); // dark, to stand out from a white wall
    add(head, new THREE.CapsuleGeometry(0.17, 0.42, 6, 18), shell, 0, 0, 0.05).rotation.x = Math.PI / 2;
    box(head, -0.2, 0.2, 0.13, 0.19, -0.3, 0.5, shell);
    tube(head, 0.12, 0.12, 0.06, material(0xdfe6ee, { roughness: 0.3 }), 0, 0, 0.44, false).rotation.x = Math.PI / 2;
    if (c.post) tube(g, 0.05, 0.05, c.height, material(COLOURS.dark), 0, -c.height / 2, 0);
    const beam = new THREE.MeshBasicMaterial({ color: 0x2f7cf6, transparent: true, opacity: 0, depthWrite: false, side: 2 });
    const cone = add(head, new THREE.ConeGeometry(1.5, 4, 40, 1, true), beam, 0, -0.5, 2.4, false);
    cone.rotation.x = -Math.PI / 2 + 0.2;
    this.zones.push({ id: c.id, mesh: this._zone(g, -0.65, 0.65, -0.65, 0.65, -0.65, 0.65, null), thing: true });
    const el = this._tag('quiet go cam ico seen', c.name, `Show the ${c.name.toLowerCase()} camera`, () => this.ui.pick(c.id));
    el.insertAdjacentHTML('afterbegin', icon('camera'));
    return { c, g, head, beam, face, el };
  }

  _zone(g, x0, x1, y0, y1, z0, z1, id) {
    const o = box(g, x0, x1, y0, y1, z0, z1, NOTHING, false);
    o.visible = false; // a tap still finds it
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
      if (!from) return; // the press began on a label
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
    const block = first(this.zones.filter((z) => z.area && z.house === here && (sel?.kind !== 'area' || z.id === sel.id)));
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
      this.goTurn = { battery: 0.12, ev: 0.12, solar: item?.slope === 'back' ? Math.PI - 0.4 : -0.45, area: this._side(item) - 0.35, water: -0.3 }[item?.kind] ?? (this.ui.building === this.config.buildings[0] ? -0.5 : -0.35);
      this.goTilt = { battery: 0.14, ev: 0.14, solar: 0.5, area: 0.36, water: 0.16 }[item?.kind] ?? 0.24;
    }
    // the short way round
    this.goTurn += Math.round((this.turn - this.goTurn) / (2 * Math.PI)) * 2 * Math.PI;
  }

  // the side of the building that shows most of an area's windows, as a turn of the camera
  _side(area) {
    if (area?.kind !== 'area') return 0;
    const wide = {};
    for (const v of this.buildings.flatMap((h) => h.volumes)) if (v.area === area) for (const s of v.spots) wide[s.turn] = (wide[s.turn] || 0) + s.wide * (s.side === 'front' ? 1.6 : 1);
    return +(Object.keys(wide).sort((p, q) => wide[q] - wide[p])[0] ?? 0);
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
    const dt = clamp((t - this.last) / 1000, 0, 0.05);
    this.last = t;
    const outside = this.ui.sky(t, dt);
    if (!this.stage.clientHeight) return;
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
    else this._frameHouse(t, k, outside);
    this.first = false;
  }

  _ease(goal, k) {
    for (const q in goal) this.eye[q] = (this.eye[q] ?? goal[q]) + (goal[q] - (this.eye[q] ?? goal[q])) * k;
    return this.eye;
  }

  _frameHouse(t, k, o) {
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
      const x0 = Math.min(...mine.map((v) => v.x));
      const x1 = Math.max(...mine.map((v) => v.x + v.w));
      const y0 = Math.min(...mine.map((v) => v.y));
      const y1 = Math.max(...mine.map((v) => v.y + v.d));
      goal = { x: b.at[0] + (x0 + x1) / 2, y: mine[0].low + mine[0].h / 2 + (stage.clientWidth > 600 ? 0.7 : 1.5), z: -b.at[1] - (y0 + y1) / 2, d: fit(Math.hypot(x1 - x0, y1 - y0) / 2 + 1.1, 9.4) };
    } else if (sel?.kind === 'water') goal = { x: b.at[0] + w / 2, y: 2.7, z: -b.at[1] + 2, d: fit(4.8, 10.5) };
        else if (sel?.kind === 'solar') {
      const at = this.buildings.find((h) => h.solar?.s === sel).solar.at.getWorldPosition(new THREE.Vector3());
      goal = { x: at.x, y: at.y + 0.6, z: at.z, d: fit(sel.columns * 0.55 + 2, 10) };
    } else if (sel?.kind === 'camera') goal = { x: sel.at[0], y: sel.height + 2.4, z: -sel.at[1], d: fit(4.6, 9) };
    else if (sel) goal = { x: sel.at[0], y: 2, z: -sel.at[1], d: fit(4.4, 9) };
    else {
      const r = Math.hypot(w, d) / 2;
      const wide = r * 1.22 + Math.max(0, plot.r - r) * 0.2 + 0.5;
      goal = { x: mix(here.centre[0], plot.cx, 0.22), y: here.top * 0.5, z: here.centre[1] * 0.7 + plot.cz * 0.3, d: fit(wide, here.top + 4.6) };
      // turned round to the back, step away from the house and take in the garden
      const back = clamp((-Math.cos(this.turn) - 0.05) / 0.7, 0, 1) * plot.behind;
      goal.x = mix(goal.x, plot.cx, back / 18);
      goal.z -= back * 0.5;
      goal.y -= back * 0.09;
      goal.d += back * 0.85;
    }
    const eye = this._ease(goal, k);
    const a = this.turn + (still.matches ? 0 : Math.sin(t / 2600) * 0.05);
    const el = this.tilt;
    camera.position.set(eye.x + Math.sin(a) * Math.cos(el) * eye.d, eye.y + Math.sin(el) * eye.d, eye.z + Math.cos(a) * Math.cos(el) * eye.d);
    camera.lookAt(eye.x, eye.y, eye.z);
    camera.updateMatrixWorld();

    this._slide(sel, k);
    this._light(o, here, sel, k);
    for (const h of this.buildings) {
      if (h.tank) {
        // the tank stands indoors, and comes out to the front when it's picked
        const { hw, g, water } = h.tank;
        const was = h.tank.out;
        const out = (h.tank.out += ((sel === hw ? 1 : 0) - was) * k);
        g.visible = out > 0.02;
        g.scale.setScalar(2.1 * out);
        g.position.set(h.b.size[0] / 2, 0.1, 2.9);
        const c = this.cur[hw.id];
        const full = Math.max(0.015, clamp(((c ?? 15) - 15) / (hw.full_at - 15), 0, 1)) * 1.44;
        water.scale.y = full;
        water.position.y = 0.03 + full / 2;
        tint(water.material, colourOf('water', c));
        water.material.emissive.copy(water.material.color);
      }
      h.solar?.cells.forEach((q, i) => (q.material.emissiveIntensity = !(this.cur[h.solar.s.id] > 10) ? 0 : still.matches ? 0.1 : 0.05 + 0.55 * Math.pow(Math.max(0, Math.sin(t / 900 - (i % h.solar.s.columns) * 0.5 - Math.floor(i / h.solar.s.columns) * 0.8)), 8)));
    }
    this.garden.live(t, k, o, { still: still.matches, clear: sel?.kind === 'water' });
    this._things(t, k, sel);
    this._guests(t, k, here, a, !sel);
    this.renderer.render(this.scene, camera);
    this._labels(a, here, sel, eye.d);
    this.fly?.(sel, (kind, n) => this._anchors(kind, n, here));
  }

  // daylight or moonlight on the model, and the light in the windows
  _light(o, here, sel, k) {
    const dark = 1 - o.light;
    const slow = k === 1 ? 1 : 0.05;
    const to = (v, goal) => v + (goal - v) * slow;
    const { soft, sun, paint } = this;
    soft.intensity = to(soft.intensity, 1.25 + 0.85 * o.light);
    soft.color.setRGB(1 - 0.3 * dark, 1 - 0.18 * dark, 1);
    soft.groundColor.setRGB(mix(0.7, 0.16, dark), mix(0.73, 0.2, dark), mix(0.78, 0.36, dark));
    sun.intensity = to(sun.intensity, 1.75 * dark * (1 - o.glow) + 1.1 * o.glow + o.light * (1 - o.glow) * (2 - 0.9 * o.grey));
    sun.color.setRGB(1 - 0.16 * dark * (1 - o.glow), 1 - 0.08 * dark * (1 - o.glow) - 0.2 * o.glow, 1 - 0.42 * o.glow);
    for (const m of [paint.frame, ...Object.values(this.walls).flatMap((x) => [x.wall, x.bay])]) m.emissiveIntensity = 0.08 + 0.09 * dark;
    if (this.garden.dress(o)) for (const q of ['slate', 'flat', 'ridge']) tint(paint[q], this.garden.cold(COLOURS[q === 'ridge' ? 'clay' : q], 0.92, 0.45));
    const unlit = blend([44, 57, 79], [46, 60, 98], dark);
    tint(paint.glass, unlit);
    paint.lantern.emissiveIntensity = 0.1 + 1.1 * dark;
    for (const h of this.buildings) {
      for (const v of h.volumes) {
        // only the building you're looking at is lit, and only what was picked in it
        const want = h !== here ? 0 : !sel ? 1 : sel.kind === 'area' ? +(v.area === sel) : sel.kind === 'water' ? +(v.area.storey === sel.storey) : 0;
        const { lamp } = v;
        lamp.on = lamp.on == null ? want : lamp.on + (want - lamp.on) * k;
        const c = colourOf('air', this.cur[v.room ? v.room.id : v.area.id]);
        tint(lamp.glass, unlit);
        lamp.glass.emissive.setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace);
        lamp.glass.emissiveIntensity = lamp.on * (1.05 + 0.25 * dark);
        tint(lamp.spill, c.map((x) => Math.min(255, x + 20)));
        lamp.spill.opacity = lamp.on * (0.3 + 0.3 * dark);
      }
      for (const x of h.drawers) {
        if (x.out < 0.01) continue;
        const list = x.volumes.map((v) => this.cur[v.room ? v.room.id : v.area.id]).filter((n) => n != null);
        const c = colourOf('air', list.length ? list.reduce((a, n) => a + n, 0) / list.length : null).map((n) => mix(n, 255, 0.25));
        tint(x.inside, c);
        x.inside.emissive.copy(x.inside.color);
        x.inside.emissiveIntensity = 0.35 + 0.3 * dark;
      }
      for (const { pane, lamp } of h.panes) {
        pane.emissive.copy(lamp.glass.emissive);
        pane.emissiveIntensity = lamp.on * (0.5 + 0.3 * dark);
      }
    }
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

  // guests: in, they are dark figures in the widest window downstairs. Out, they stand at the front
  _guests(t, k, h, a, show) {
    if (!this.people) return;
    const p = this.people;
    const g = show ? this.ui.guests(h.b) : null;
    const want = g === 'out' ? 'out' : g && h.pane ? 'in' : null;
    if (this.host !== h) Object.assign(this, { host: h, place: want, seen: 0 });
    // fade out where they were before they turn up somewhere else
    this.seen += ((want && want === this.place ? 1 : 0) - this.seen) * k;
    if (want !== this.place && this.seen < 0.03) this.place = want;
    p.group.visible = !!this.place && this.seen > 0.02;
    if (!p.group.visible) return;
    const away = this.place === 'out';
    if (away) {
      const [x, z] = [h.b.at[0], -h.b.at[1] + 2.3];
      const car = this.config.garden.car?.at;
      const spot = [0.45, 0.15, 0.8].map((f) => x + h.b.size[0] * f).sort((q, r) => (car ? Math.min(3.5, Math.hypot(r - car[0], z + car[1])) - Math.min(3.5, Math.hypot(q - car[0], z + car[1])) : 0))[0];
      p.group.position.set(spot, 0, z);
      p.group.scale.set(1, 1, 1);
    } else {
      const { x, z, width, low, high } = h.pane;
      const wide = clamp(width / 2, 0.75, 1.1);
      p.group.position.set(x - 0.52 * wide, 0, z + 0.085 + (h.pane.drawer?.out || 0));
      p.group.scale.set(wide, (high - 0.1) / 2.1, 0.03);
      const edge = (nx, ny, c) => new THREE.Plane(new THREE.Vector3(nx, ny, 0), c);
      this.edges ??= new Map();
      if (!this.edges.has(h)) this.edges.set(h, [edge(1, 0, width / 2 - x), edge(-1, 0, width / 2 + x), edge(0, 1, -low), edge(0, -1, high)]);
    }
    p.live(t, { facing: away ? a : 0, outside: away, opacity: this.seen * 0.96, still: still.matches, edges: away ? null : this.edges.get(h) });
  }

  _labels(a, here, sel, far) {
    const { ui, camera, stage } = this;
    const px = stage.clientHeight / (2 * SPREAD * far);
    const size = clamp(px * 0.66, 15, 26);
    const clear = !sel;
    const chips = []; // the first ones get the best places
    // each temperature is just above a window of its own, on the side that faces you most
    for (const h of this.buildings)
      for (const v of h.volumes) {
        let show = h === here && clear && this.tilt < 0.9;
        let at = [0, 0];
        if (show) {
          const s = this._best(v, a);
          show = s.faces > 0.25;
          const [x, y, z] = s.p;
          at = this._screen(x, y + 0.34, z);
          const to = new THREE.Vector3(x, y, z).sub(camera.position);
          const long = to.length();
          this.ray.set(camera.position, to.normalize());
          if (this._far(...this.buildings.filter((q) => q !== h).flatMap((q) => q.zone)) < long - 0.05) show = false;
          const id = v.room ? v.room.id : v.area.id;
          v.el.style.setProperty('--s', `${size.toFixed(1)}px`);
          v.el.style.setProperty('--bg', css(colourOf('air', this.cur[id])));
          v.el.firstChild.textContent = ui.says(id);
          v.plug.classList.toggle('on', v.inside.some((r) => r.inside.devices.some((q) => ui.looks(q).on)));
        }
        chips.push({ el: v.el, at, show, up: true });
      }
    const front = Math.cos(a) > -0.2;
    const pills = [];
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
    this._apart([...chips, ...water, ...pills]);
  }

  // the window of a room that faces the viewer best. It keeps to the last one unless another is clearly better
  _best(v, a) {
    const list = v.spots.map((s) => ({ ...s, faces: s.n[0] * Math.sin(a) + s.n[1] * Math.cos(a) }));
    const score = (s) => s.faces * Math.min(3, s.wide + 1) * (s.side === v.last ? 1.2 : 1);
    const best = list.sort((p, q) => score(q) - score(p))[0];
    v.last = best.side;
    return best;
  }

  // labels that would touch move to the nearest free place
  _apart(pills) {
    const placed = [];
    const { clientWidth: w, clientHeight: h } = this.stage;
    const low = innerWidth < 860 ? 24 : 4; // on a phone the readings below overlap the picture a little
    for (const p of pills) {
      if (p.show) {
        const [hw, hh] = [p.el.offsetWidth / 2, p.el.offsetHeight / 2];
        const keep = (x, y) => [clamp(x, hw + 10, Math.max(hw + 10, w - hw - 10)), clamp(y, hh + 4, h - hh - low)];
        const free = ([x, y]) => placed.every((q) => Math.abs(q.x - x) >= q.hw + hw + 6 || Math.abs(q.y - y) >= q.hh + hh + 6);
        let best = keep(...p.at);
        if (!free(best)) {
          const options = [];
          for (const q of placed) {
            for (const x of [q.x - q.hw - hw - 6, q.x + q.hw + hw + 6]) options.push(keep(x, best[1]), keep(x, q.y));
            for (const y of [q.y - q.hh - hh - 6, q.y + q.hh + hh + 6]) options.push(keep(best[0], y), keep(q.x, y));
          }
          const from = best;
          // sideways reads best, and a label shouldn't cover what it names
          const far = ([x, y]) => Math.hypot(x - from[0], (y - from[1]) * (y < from[1] === !!p.up ? 1 : 3));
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
      const each = own.length === n;
      // over the windows that face you, or along one of them
      points = Array.from({ length: n }, (_, i) => {
        const v = each ? own[i] : own[0];
        const best = this._best(v, this.turn);
        const all = v.spots.filter((s) => s.side === best.side).sort((p, q) => (p.p[0] - q.p[0]) * best.n[1] - (p.p[2] - q.p[2]) * best.n[0]);
        const u = each ? 0.5 : spread(i) * all.length;
        const s = each ? best : all[Math.floor(u)];
        const along = each ? 0 : ((u % 1) - 0.5) * s.wide * 0.8;
        const out = here.drawers.find((x) => x.area === item && x.side === s.side)?.out || 0;
        return [s.p[0] + along * s.n[1] + s.n[0] * out, s.p[1] - 0.3, s.p[2] - along * s.n[0] + s.n[1] * out];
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
