// Two small figures who show whether guests are in or out. In, they stand about or dance; out, they walk to the front of the house.
import { THREE, add } from './scene-kit.js';
import { clamp } from './format.js';

const { sin, cos, PI, floor, abs, max } = Math;
const DOWN = new THREE.Vector3(0, -1, 0);
// A pose is 22 numbers: hips x y z, lean forward, turn, lean sideways, left hand xyz, right hand xyz,
// left foot xyz, right foot xyz, foot turn left and right, knee out left and right
const DANCES = {
  arms: {
    length: 9600,
    at(t) {
      const n = t / 600;
      const k = floor(n);
      const f = n - k;
      const hand = (d) => {
        const c = k - (d > 0 ? 0 : 1);
        if (c < 0) return [d * 0.2, -0.06, 0.06];
        if (c < 2) return [d * 0.14, 0.47, 0.55];
        if (c < 4) return [d * 0.24, 0.66, 0.5];
        if (c < 6) return [-d * 0.15, 0.5, 0.15];
        if (c < 8) return [d * 0.19, 0.86, -0.04];
        if (c < 10) return [-d * 0.14, 0.02, 0.15];
        return [d * 0.15, 0.03, -0.1];
      };
      const sway = k >= 12 && k < 15 ? sin(f * PI * 2) : 0;
      const jump = k === 15 ? sin(f * PI) : 0;
      const b = sin(n * PI);
      return [b * 0.025 + sway * 0.11, 0.73 - abs(b) * 0.02 + jump * 0.22, 0, 0, 0.45 + (k === 15 ? f * 1.57 : 0), -sway * 0.16, ...hand(-1), ...hand(1), -0.13, 0.06 + jump * 0.2, 0, 0.13, 0.06 + jump * 0.2, 0, -0.25, 0.25, 0.2, 0.2];
    },
  },
  running: {
    length: 7200,
    at(t) {
      const u = t / 800;
      const leg = (o) => {
        const a = ((u + o) % 1) * 2;
        return a < 1 ? [0.06 + sin(a * PI) * 0.4, -0.28 + sin((a * PI) / 2) * 0.5] : [0.06, 0.22 - (a - 1) * 0.5];
      };
      const [ly, lz] = leg(0);
      const [ry, rz] = leg(0.5);
      const a = sin(u * PI * 2);
      return [0, 0.725 + abs(a) * 0.03, 0, 0.06, 1.1, 0, -0.12, 0.22 - a * 0.14, 0.3 - a * 0.16, 0.12, 0.22 + a * 0.14, 0.3 + a * 0.16, -0.07, ly, lz, 0.07, ry, rz, 0, 0, 0, 0];
    },
  },
};
const standing = (t, i, still) => {
  const c = still ? 0 : sin(t / 900 + i * 2);
  return [c * 0.03, 0.765, 0, 0, 0, c * 0.03, -0.17, -0.08 + c * 0.01, 0.05, 0.17, -0.08 - c * 0.01, 0.05, -0.11, 0.06, 0, 0.11, 0.06, 0, -0.3, 0.3, 0.1, 0.1];
};
const walking = (t, i, dir) => {
  const a = t / 150 + i * 2;
  const s = sin(a);
  const c = cos(a);
  return [0, 0.74 + abs(c) * 0.02, 0, 0.04, dir > 0 ? 0 : PI, 0, -0.1, 0.02, -s * 0.26, 0.1, 0.02, s * 0.26, -0.06, 0.06 + max(0, c) * 0.12, s * 0.26, 0.06, 0.06 + max(0, -c) * 0.12, -s * 0.26, 0, 0, 0, 0];
};

export class People {
  group = new THREE.Group();
  constructor() {
    this.figures = [0, 1].map((i) => this._figure(i));
    this.dance = null;
    this.rest = 0;
    this.last = 0;
  }

  _figure(i) {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, transparent: true });
    const p = new THREE.Group();
    const R = 0.06;
    const bone = (o, length, dir) => add(o, new THREE.CapsuleGeometry(R, length, 4, 10), m, 0, (dir * length) / 2, 0);
    const limb = (o, x, y, a, b) => {
      const upper = new THREE.Group();
      const lower = new THREE.Group();
      upper.position.set(x, y, 0);
      lower.position.y = -a;
      o.add(upper);
      upper.add(lower);
      bone(upper, a, -1);
      bone(lower, b, -1);
      return { upper, lower, a, b };
    };
    const hip = new THREE.Group();
    p.add(hip);
    bone(hip, 0.56, 1);
    add(hip, new THREE.SphereGeometry(0.19, 20, 14), m, 0, 0.8, 0);
    const arms = [-1, 1].map((d) => limb(hip, d * 0.05, 0.48, 0.3, 0.28));
    const legs = [-1, 1].map((d) => limb(p, d * 0.05, 0, 0.38, 0.36));
    const feet = [0, 1].map(() => {
      const f = new THREE.Group();
      p.add(f);
      add(f, new THREE.CapsuleGeometry(R, 0.13, 4, 10), m, 0, 0, 0.065).rotation.x = PI / 2;
      return f;
    });
    p.scale.setScalar(i ? 1.05 : 1.2);
    p.position.x = i * 1.05;
    p.traverse((o) => (o.renderOrder = 7));
    this.group.add(p);
    return { p, m, hip, arms, legs, feet, now: null };
  }

  // two-bone reach: point the limb at a target, bending toward a hint
  _reach(l, x, y, z, hx, hy, hz) {
    const d = new THREE.Vector3(x, y, z).sub(l.upper.position);
    const L = clamp(d.length(), 0.06, l.a + l.b - 0.004);
    d.normalize();
    const hint = new THREE.Vector3(hx, hy, hz);
    hint.addScaledVector(d, -hint.dot(d)).normalize();
    const c = clamp((l.a * l.a + L * L - l.b * l.b) / (2 * l.a * L), -1, 1);
    const u = d.clone().multiplyScalar(c).addScaledVector(hint, Math.sqrt(1 - c * c));
    l.upper.quaternion.setFromUnitVectors(DOWN, u);
    d.multiplyScalar(L).addScaledVector(u, -l.a).normalize();
    l.lower.quaternion.copy(l.upper.quaternion).invert().multiply(new THREE.Quaternion().setFromUnitVectors(DOWN, d));
  }

  startDance(now = performance.now()) {
    const names = Object.keys(DANCES);
    this.dance = { name: names[(names.indexOf(this.dance?.name) + 1) % names.length], since: now };
  }

  // walk: 1 toward the road, -1 back in, 0 standing. facing: the way to the viewer. outside: 0 in, 1 out
  live(t, { walk, facing, outside, opacity, still }) {
    const ease = 1 - Math.exp(-Math.min(80, t - this.last) / 48);
    this.last = t;
    if (walk) {
      this.dance = null;
      this.rest = t + 250;
    } else if (this.dance && t - this.dance.since > DANCES[this.dance.name].length) {
      this.dance = null;
      this.rest = t + 9000;
    } else if (!this.dance && !still && !outside && t > this.rest) this.startDance(t);
    const dancing = this.dance && !still;
    this.figures.forEach((f, i) => {
      const g = walk ? walking(t, i, walk) : dancing ? DANCES[this.dance.name].at(max(0, t - this.dance.since)) : standing(t, i, still);
      if (!walk) g[4] += facing;
      const n = (f.now = f.now ? f.now.map((o, x) => o + (g[x] - o) * ease) : g);
      f.p.rotation.y = n[4];
      f.hip.position.set(n[0], n[1], n[2]);
      f.hip.rotation.set(n[3], 0, n[5]);
      f.arms.forEach((l, x) => this._reach(l, n[6 + x * 3], n[7 + x * 3], n[8 + x * 3], (x ? 1 : -1) * 0.9, -0.45, -0.25));
      f.legs.forEach((l, x) => {
        const s = x ? 1 : -1;
        const o = 12 + x * 3;
        l.upper.position.set(n[0] + s * 0.05, n[1], n[2]);
        this._reach(l, n[o], n[o + 1], n[o + 2], s * n[20 + x], 0, 0.8);
        f.feet[x].position.set(n[o], n[o + 1], n[o + 2]);
        f.feet[x].rotation.y = n[18 + x];
      });
      f.m.color.setRGB(1 - outside * 0.92, 1 - outside * 0.91, 1 - outside * 0.89, THREE.SRGBColorSpace);
      f.m.emissive.setScalar(0.5 * (1 - outside));
      f.m.depthTest = outside > 0.5;
      f.m.opacity = opacity;
    });
  }
}
