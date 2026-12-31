// The things that stand in a room. Each has its feet at y 0 and its back at z 0, and faces +z.
// draw(kit) builds it and returns { height, reach, live(state, time, ease) }. state: { on, level, fault, moving }
import { THREE, material, COLOURS, add, box, tube } from './scene-kit.js';
import { clamp } from './format.js';

const { white, ink, grey, mid, wood } = COLOURS;
const LAMP = { on: 0x3fb57f, off: 0x8a9099, fault: 0xd0342c };
const glowing = (c, glow) => new THREE.MeshStandardMaterial({ color: c, emissive: glow, emissiveIntensity: 0, roughness: 0.5 });
const lamp = () => new THREE.MeshStandardMaterial({ color: LAMP.off, emissive: LAMP.off, emissiveIntensity: 0.5 });
const setLamp = (m, s) => {
  const c = s.fault ? LAMP.fault : s.on ? LAMP.on : LAMP.off;
  m.color.setHex(c);
  m.emissive.setHex(c);
};
const flat = (o) => ((o.rotation.x = Math.PI / 2), o);

function picture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 72;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 128, 72);
  for (const [colour, at] of [['#1b3fae', 0], ['#2f7cf6', 0.4], ['#8a5cf0', 0.72], ['#f08a5c', 1]]) g.addColorStop(at, colour);
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 72);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export const models = {
  // hangs on the wall, so its height is where its bottom edge is
  tv(g) {
    const screen = new THREE.MeshBasicMaterial({ map: picture(), transparent: true, opacity: 0 });
    box(g, -0.86, 0.86, 0, 0.98, 0, 0.05, material(COLOURS.dark));
    box(g, -0.84, 0.84, 0.02, 0.96, 0.05, 0.056, material(0x2b303a));
    add(g, new THREE.PlaneGeometry(1.66, 0.92), screen, 0, 0.49, 0.062, false);
    return { hang: 1.05, height: 0.98, width: 1.8, depth: 0.2, live: (s, t, k) => (screen.opacity += ((s.on ? 1 : 0) - screen.opacity) * k) };
  },
  speaker(g) {
    const led = lamp();
    box(g, -0.58, 0.58, 0, 0.1, 0.02, 0.16, material(ink));
    box(g, -0.56, 0.56, 0.015, 0.085, 0.16, 0.166, material(0x3a3f49), false);
    box(g, -0.03, 0.03, 0.04, 0.06, 0.166, 0.17, led, false);
    return { hang: 0.86, height: 0.1, width: 1.2, depth: 0.25, live: (s) => setLamp(led, s) };
  },
  computer(g) {
    const led = lamp();
    box(g, -0.12, 0.12, 0, 0.4, 0.05, 0.4, material(ink));
    box(g, -0.08, 0.08, 0.05, 0.11, 0.4, 0.406, material(mid), false);
    box(g, -0.02, 0.02, 0.28, 0.32, 0.4, 0.41, led, false);
    return { height: 0.4, width: 0.35, depth: 0.45, live: (s) => setLamp(led, s) };
  },
  vacuum(g) {
    const led = lamp();
    const robot = new THREE.Group();
    box(g, -0.31, 0.31, 0, 0.55, 0.02, 0.2, material(ink));
    box(g, -0.26, 0.26, 0, 0.04, 0.2, 0.45, material(mid), false);
    g.add(robot);
    tube(robot, 0.39, 0.4, 0.13, material(ink), 0, 0.1, 0);
    tube(robot, 0.37, 0.39, 0.025, material(mid), 0, 0.18, 0, false);
    tube(robot, 0.22, 0.22, 0.025, material(ink), 0, 0.197, 0, false);
    tube(robot, 0.067, 0.067, 0.025, led, 0, 0.215, 0, false);
    const dock = 0.68;
    robot.position.z = dock;
    let run = 0;
    return {
      height: 0.25, width: 0.9, depth: 1, follow: robot,
      live(s, t, k, room) {
        setLamp(led, { ...s, on: true });
        run += ((s.moving ? 1 : 0) - run) * k;
        const u = t / 2600;
        const x = room.side * clamp(room.width * 0.4, 0.3, 1.7) * 0.5 * (1 - Math.cos(u)) * run;
        const z = dock + (0.25 + clamp(room.depth * 0.25, 0.2, 1) * (1 + Math.sin(u * 2 - Math.PI / 2))) * run;
        const dx = x - robot.position.x;
        const dz = z - robot.position.z;
        robot.position.set(x, 0, z);
        if (s.moving && Math.hypot(dx, dz) > 1e-4) {
          const turn = Math.atan2(dx, dz) + Math.PI - robot.rotation.y;
          robot.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, k * 2);
        } else if (!s.moving) robot.rotation.y *= 1 - k;
      },
    };
  },
  dryer(g) {
    const led = lamp();
    const drum = new THREE.Group();
    box(g, -0.36, 0.36, 0, 1, 0.02, 0.72, material(white));
    box(g, -0.36, 0.36, 1, 1.04, 0.01, 0.74, material(grey), false);
    box(g, -0.32, 0.32, 0.83, 0.96, 0.72, 0.735, material(ink), false);
    flat(tube(g, 0.04, 0.04, 0.03, material(grey), -0.22, 0.895, 0.745, false));
    flat(tube(g, 0.022, 0.022, 0.03, led, 0.25, 0.895, 0.745, false));
    add(g, new THREE.TorusGeometry(0.24, 0.04, 12, 48), material(grey), 0, 0.47, 0.73, false);
    flat(tube(g, 0.225, 0.225, 0.02, material(ink), 0, 0.47, 0.725, false));
    drum.position.set(0, 0.47, 0.745);
    g.add(drum);
    for (const [x, y, c] of [[0.1, 0.02, 0x7fb0e6], [-0.07, 0.09, 0xf0b36a], [-0.03, -0.1, 0xe9edf2]]) add(drum, new THREE.SphereGeometry(0.07, 16, 10), material(c), x, y, 0, false).scale.z = 0.3;
    return { height: 1.04, width: 0.8, depth: 0.8, live(s, t) { setLamp(led, s); if (s.moving) drum.rotation.z = -t / 260; } };
  },
  dehumidifier(g) {
    const led = lamp();
    box(g, -0.25, 0.25, 0.05, 0.8, 0.02, 0.38, material(white));
    box(g, -0.25, 0.25, 0.8, 0.85, 0.02, 0.38, material(grey), false);
    box(g, -0.19, 0.19, 0.52, 0.72, 0.38, 0.39, material(ink), false);
    for (const y of [0.15, 0.23, 0.31, 0.39]) box(g, -0.19, 0.19, y, y + 0.03, 0.38, 0.39, material(grey), false);
    box(g, 0.11, 0.16, 0.59, 0.64, 0.39, 0.4, led, false);
    box(g, -0.22, 0.22, 0, 0.05, 0.06, 0.34, material(ink));
    return { height: 0.85, width: 0.55, depth: 0.45, live: (s) => setLamp(led, s) };
  },
  fridge(g) {
    const led = lamp();
    box(g, -0.32, 0.32, 0.05, 1.7, 0.02, 0.58, material(white));
    box(g, -0.315, 0.315, 0.08, 0.98, 0.59, 0.63, material(0xf0f2f4), false);
    box(g, -0.315, 0.315, 1.01, 1.69, 0.59, 0.63, material(0xf0f2f4), false);
    for (const [a, b] of [[0.6, 0.94], [1.06, 1.35]]) box(g, -0.28, -0.25, a, b, 0.63, 0.67, material(mid), false);
    box(g, 0.21, 0.25, 1.58, 1.62, 0.63, 0.64, led, false);
    box(g, -0.29, 0.29, 0, 0.05, 0.06, 0.54, material(ink));
    return { height: 1.7, width: 0.7, depth: 0.7, live: (s) => setLamp(led, s) };
  },
  fly_zapper(g) {
    const led = lamp();
    const k = material(ink);
    const uv = glowing(0xc9c2ff, 0x7a5cff);
    box(g, -0.39, 0.39, 0, 0.47, 0, 0.05, k);
    for (const q of [[-0.39, 0.39, 0, 0.04], [-0.39, 0.39, 0.43, 0.47], [-0.39, -0.35, 0, 0.47], [0.35, 0.39, 0, 0.47]]) box(g, q[0], q[1], q[2], q[3], 0.05, 0.16, k);
    for (const y of [0.16, 0.31]) tube(g, 0.028, 0.028, 0.65, uv, 0, y, 0.09, false).rotation.z = Math.PI / 2;
    for (let i = -4; i < 5; i++) box(g, i * 0.07 - 0.005, i * 0.07 + 0.005, 0.04, 0.43, 0.14, 0.15, material(0x8a9099), false);
    box(g, 0.31, 0.34, -0.04, 0, 0.06, 0.1, led, false);
    return { hang: 1.65, height: 0.47, width: 0.8, depth: 0.2, live(s, t, k2) { setLamp(led, s); uv.emissiveIntensity += ((s.on ? 1.5 : 0) - uv.emissiveIntensity) * k2; } };
  },
  air_freshener(g) {
    const led = lamp();
    for (const x of [-0.24, 0.24]) for (const z of [0.05, 0.4]) box(g, x - 0.015, x + 0.015, 0, 0.5, z - 0.015, z + 0.015, material(ink), false);
    box(g, -0.27, 0.27, 0.5, 0.54, 0.02, 0.43, material(wood));
    tube(g, 0.11, 0.135, 0.32, material(white), 0, 0.7, 0.22);
    tube(g, 0.06, 0.11, 0.06, material(grey), 0, 0.89, 0.22);
    box(g, -0.025, 0.025, 0.66, 0.71, 0.34, 0.36, led, false);
    const puffs = [0, 1, 2].map(() => add(g, new THREE.SphereGeometry(0.06, 16, 12), new THREE.MeshBasicMaterial({ color: 0x7fb0e6, transparent: true, opacity: 0, depthWrite: false }), 0, 1, 0.22, false));
    return {
      height: 0.95, width: 0.6, depth: 0.5,
      live(s, t) {
        setLamp(led, s);
        puffs.forEach((o, i) => {
          const p = (t / 3200 + i / 3) % 1;
          o.position.set(Math.sin(p * 5 + i) * 0.06, 0.95 + p * 0.5, 0.22);
          o.scale.setScalar(0.5 + p * 1.2);
          o.material.opacity = s.on ? Math.sin(p * Math.PI) * 0.4 : 0;
        });
      },
    };
  },
  // a bed with a heated blanket
  blanket(g) {
    const warm = new THREE.MeshStandardMaterial({ color: 0xaeb5bf, emissive: 0xe0532f, emissiveIntensity: 0, roughness: 0.95 });
    const led = lamp();
    bed(g, warm);
    box(g, 0.94, 1.01, 0.36, 0.43, 1.5, 1.64, led, false);
    return { height: 0.66, width: 1.95, depth: 2.4, live(s, t, k) { setLamp(led, s); warm.emissiveIntensity += ((s.on ? 0.55 : 0) - warm.emissiveIntensity) * k; } };
  },
  plug(g) {
    const led = lamp();
    box(g, -0.13, 0.13, 0, 0.2, 0, 0.03, material(grey));
    box(g, -0.12, 0.12, 0.01, 0.19, 0.03, 0.05, material(white), false);
    box(g, -0.07, 0.07, 0.03, 0.17, 0.05, 0.15, material(white));
    box(g, -0.02, 0.02, 0.12, 0.15, 0.15, 0.16, led, false);
    return { hang: 0.35, height: 0.2, width: 0.45, depth: 0.3, live: (s) => setLamp(led, s) };
  },
};

function bed(g, cover) {
  const w = material(white);
  box(g, -0.92, 0.92, 0.12, 0.36, 0.1, 2.36, material(grey));
  box(g, -0.9, 0.9, 0.36, 0.59, 0.12, 2.34, w);
  box(g, -0.97, 0.97, 0, 1, 0, 0.1, material(0xb9a78f));
  for (const x of [-0.45, 0.45]) box(g, x - 0.36, x + 0.36, 0.59, 0.73, 0.18, 0.62, w);
  box(g, -0.94, 0.94, 0.52, 0.65, 0.9, 2.37, cover);
  for (const x of [-0.65, -0.24, 0.18, 0.6]) box(g, x, x + 0.024, 0.65, 0.657, 0.9, 2.37, w, false);
}

// One light fitting. shade glows, halo is the soft edge around it, height is where the light comes from
export const fittings = {
  ceiling(g, top) {
    tube(g, 0.012, 0.012, 0.5, material(ink), 0, top - 0.25, 0, false);
    return [0, top - 0.66, 0];
  },
  wall(g) {
    box(g, -0.05, 0.05, 1.45, 1.72, 0, 0.03, material(grey), false);
    box(g, -0.015, 0.015, 1.56, 1.59, 0.03, 0.17, material(ink), false);
    return [0, 1.62, 0.19];
  },
  floor(g) {
    tube(g, 0.16, 0.17, 0.03, material(ink), 0, 0.015, 0.25);
    tube(g, 0.014, 0.014, 1.4, material(ink), 0, 0.7, 0.25, false);
    return [0, 1.5, 0.25];
  },
};
export function light(g, fixture, top) {
  const at = fittings[fixture](g, top);
  const shade = glowing(0xf3f1ec, 0xffb52e);
  const halo = new THREE.MeshBasicMaterial({ color: 0xffc94d, transparent: true, opacity: 0, depthWrite: false });
  if (fixture === 'ceiling') add(g, new THREE.SphereGeometry(0.17, 28, 20), shade, ...at, false);
  else tube(g, 0.09, 0.14, 0.24, shade, ...at, false);
  add(g, new THREE.SphereGeometry(0.34, 28, 20), halo, ...at, false).renderOrder = 30;
  const bulb = new THREE.PointLight(0xffc26a, 0, 7, 1.6);
  bulb.position.set(at[0], at[1] - (fixture === 'ceiling' ? 0.14 : 0), at[2] + (fixture === 'ceiling' ? 0 : 0.15));
  g.add(bulb);
  return {
    at,
    live(s, t, k) {
      const q = s.on ? 0.35 + 0.65 * (s.level ?? 1) : 0;
      bulb.intensity += (q * 6 - bulb.intensity) * k;
      shade.emissiveIntensity += (q * 1.5 - shade.emissiveIntensity) * k;
      halo.opacity += (q * 0.3 - halo.opacity) * k;
      return q;
    },
  };
}

// Decoration. Returns how wide it is, for spacing along a wall. length only matters for units
export const furniture = {
  units(g, length = 2.4) {
    const h = length / 2;
    box(g, -h, h, 0.1, 0.86, 0, 0.56, material(white));
    box(g, -h, h, 0, 0.1, 0, 0.5, material(0xb9c0c9), false);
    box(g, -h, h, 0.86, 0.91, 0, 0.6, material(wood));
    const n = Math.max(1, Math.round(length / 0.6));
    for (let i = 0; i < n; i++) {
      const a = -h + (i * length) / n;
      const b = a + length / n;
      box(g, a + 0.02, b - 0.02, 0.13, 0.83, 0.56, 0.565, material(0xd9dde3), false);
      box(g, a + 0.16, b - 0.16, 0.74, 0.76, 0.565, 0.58, material(0x8a9099), false);
    }
    return length;
  },
  bed: (g) => (bed(g, material(0xaeb5bf)), 2),
  sofa(g) {
    const m = material(0xb7c0cb);
    box(g, -0.95, 0.95, 0.12, 0.45, 0.05, 0.9, m);
    box(g, -0.95, 0.95, 0.45, 0.88, 0.05, 0.3, m);
    for (const x of [-1.05, 0.87]) box(g, x, x + 0.18, 0.1, 0.62, 0.05, 0.9, m);
    for (const x of [-0.47, 0.47]) box(g, x - 0.4, x + 0.4, 0.45, 0.55, 0.32, 0.88, material(0xcbd2da));
    return 2.2;
  },
  table(g) {
    box(g, -0.6, 0.6, 0.7, 0.75, 0.1, 0.9, material(wood));
    for (const x of [-0.54, 0.54]) for (const z of [0.16, 0.84]) box(g, x - 0.025, x + 0.025, 0, 0.7, z - 0.025, z + 0.025, material(ink), false);
    return 1.3;
  },
  bath(g) {
    box(g, -0.9, 0.9, 0, 0.5, 0, 0.75, material(white));
    box(g, -0.9, 0.9, 0.5, 0.55, 0, 0.78, material(white));
    box(g, -0.81, 0.81, 0.551, 0.556, 0.09, 0.69, material(0xe3ebf0), false);
    tube(g, 0.018, 0.018, 0.3, material(0x8a9099), 0.7, 0.7, 0.06, false);
    return 1.9;
  },
  basin(g) {
    box(g, -0.25, 0.25, 0.72, 0.86, 0, 0.42, material(white));
    box(g, -0.19, 0.19, 0.861, 0.866, 0.08, 0.36, material(0xe3ebf0), false);
    box(g, -0.1, 0.1, 0, 0.72, 0, 0.24, material(white));
    tube(g, 0.014, 0.014, 0.16, material(0x8a9099), 0, 0.94, 0.06, false);
    return 0.6;
  },
  rug: (g) => (box(g, -1.1, 1.1, 0.004, 0.02, 0.1, 1.7, material(0xe9edf2), false), 2.3),
  stairs(g) {
    for (let i = 0; i < 13; i++) box(g, 1.5 - i * 0.24, 1.8 - i * 0.24, 0.14 + i * 0.19, 0.2 + i * 0.19, 0, 0.9, material(white));
    const o = box(g, -1.92, 1.92, -0.11, 0.11, 0.88, 0.94, material(white));
    o.position.y = 1.24;
    o.rotation.z = -Math.atan2(2.28, 2.88);
    return 3.6;
  },
};
