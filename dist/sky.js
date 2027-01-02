// The sky behind the model, drawn on a flat canvas: time of day, sun, moon, stars, clouds, rain, snow, fog and thunder.
import { clamp, mix } from './format.js';
import { ease, blend, rgb, chance } from './weather.js';

const PALETTES = Object.fromEntries(
  // top, middle and bottom
  Object.entries({ night: [0x0b1434, 0x1d2c5c, 0x53669a], dawn: [0x6a83c4, 0xf1b9ae, 0xffe6c9], day: [0x5aa9ef, 0xa8d5f9, 0xe9f6ff], dusk: [0x37458a, 0xa9699c, 0xffb585], greyNight: [0x1a2134, 0x2b3550, 0x5d6a86], greyDay: [0xa3b1bf, 0xc2ccd5, 0xe6ebef] }).map(([k, v]) => [k, v.map(rgb)]),
);
const ink = (c, a = 1) => `rgba(${c.map(Math.round)},${a})`;
const light = (c) => {
  const f = (x) => ((x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
};

export function skyColours(o) {
  const edge = PALETTES[o.sun.rising ? 'dawn' : 'dusk'];
  const wet = /rain|pour|light|hail/.test(o.condition) ? 0.9 : 1;
  return edge.map((c, i) => {
    const clear = blend(blend(c, PALETTES.night[i], o.night), PALETTES.day[i], o.day);
    const grey = blend(PALETTES.greyNight[i], PALETTES.greyDay[i], ease(-7, 3, o.sun.height));
    return blend(clear, grey, o.grey * (0.86 - 0.3 * (1 - o.day) * (1 - o.night))).map((x) => x * wet);
  });
}

// soft clouds, drawn once for each colour and then moved
function puffs(high, low) {
  return [0, 1, 2, 3].map((n) => {
    const c = Object.assign(document.createElement('canvas'), { width: 360, height: 170 });
    const g = c.getContext('2d');
    for (const [colour, down, a] of [[low, 11, 0.6], [high, 0, 0.7]])
      for (let i = 0; i < 22; i++) {
        const u = chance(i + n * 40, 1);
        const x = 46 + u * 268;
        const r = 20 + chance(i + n * 40, 2) * 34 * Math.sin(Math.PI * clamp(u, 0.12, 0.88));
        const y = 112 - r * 0.55 - chance(i + n * 40, 3) * 30 * Math.sin(Math.PI * u) + down;
        const q = g.createRadialGradient(x, y, 0, x, y, r);
        q.addColorStop(0, ink(colour, a));
        q.addColorStop(0.62, ink(colour, a * 0.72));
        q.addColorStop(1, ink(colour, 0));
        g.fillStyle = q;
        g.fillRect(x - r, y - r, 2 * r, 2 * r);
      }
    return c;
  });
}

export class Sky {
  constructor(canvas, app, stage) {
    Object.assign(this, { canvas, app, stage, g: canvas.getContext('2d'), flash: 0, nextFlash: 0 });
  }

  clear() {
    this.canvas.classList.add('off');
    this.app.classList.remove('sk', 'nt');
  }

  // o: what it is like outside. show: false while a room is open. still: no movement
  draw(t, dt, o, { show, still }) {
    this.canvas.classList.toggle('off', !show);
    this.app.classList.toggle('sk', show);
    const want = skyColours(o);
    const k = still || !this.now ? 1 : 1 - Math.exp(-dt * 1.6);
    this.now = want.map((c, i) => blend(this.now?.[i] || c, c, k));
    const dark = light(blend(this.now[0], this.now[1], 0.35)) < 0.18;
    this.app.classList.toggle('nt', show && dark);
    // every other frame is plenty for clouds
    this.skip = !this.skip;
    if (!show || (this.skip && !still)) return;

    const w = this.stage.clientWidth;
    const h = this.stage.offsetTop + this.stage.offsetHeight;
    const sharp = Math.min(1.5, devicePixelRatio);
    if (w !== this.w || h !== this.h) {
      Object.assign(this, { w, h });
      this.canvas.width = w * sharp;
      this.canvas.height = h * sharp;
      this.canvas.style.width = `${w}px`;
      this.canvas.style.height = `${h}px`;
    }
    this.g.setTransform(sharp, 0, 0, sharp, 0, 0);
    const time = still ? 4e5 : t;
    const size = w > 600 ? 1.5 : 1;
    const wind = clamp(o.wind, 2, 70);
    const see = { o, w, h, time, size, wind, still, more: Math.max(1, (w / 390) * 0.85) };
    this._air(see);
    this._stars(see);
    this._moon(see);
    this._sun(see);
    this._clouds(see);
    if (o.condition === 'fog') this._fog(see);
    if (/rainy|pour|hail/.test(o.condition)) this._rain(see);
    if (/snow/.test(o.condition)) this._snow(see);
    if (/light/.test(o.condition) && !still) this._thunder(see, t);
  }

  // where something in the real sky stands in the picture, as seen by someone who looks toward the midday sun.
  // On a phone it keeps to the clear strip under the title, and everywhere to the right of the outside temperature
  _spot({ o, w, h }, { height, side }) {
    const head = this.app.querySelector('header');
    const words = this.stage.querySelector('#wx');
    const under = innerWidth < 860 ? head.offsetTop + head.offsetHeight : 0;
    const from = (words?.offsetWidth ? words.offsetLeft + words.offsetWidth : 60) + 30;
    const to = under ? w * 0.8 : w * 0.94;
    const across = o.south ? ((side + 180) % 360) - 90 : side - 90;
    const [low, high] = under ? [under + 36, under + 20] : [Math.max(104, h * 0.2), 30];
    return [clamp(mix(from, to, across / 180), from, to), mix(low, high, clamp(Math.sin((Math.max(0, height) * Math.PI) / 180) / 0.88, 0, 1))];
  }
  _glow(x, y, from, to, stops) {
    const { g } = this;
    const q = g.createRadialGradient(x, y, from, x, y, to);
    stops.forEach(([at, c]) => q.addColorStop(at, c));
    g.fillStyle = q;
    g.fillRect(x - to, y - to, 2 * to, 2 * to);
  }
  _dot(x, y, r, fill) {
    const { g } = this;
    g.fillStyle = fill;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  }

  _air({ w, h }) {
    const q = this.g.createLinearGradient(0, 0, 0, h * 0.9);
    [0, 0.42, 1].forEach((at, i) => q.addColorStop(at, ink(this.now[i])));
    this.g.fillStyle = q;
    this.g.fillRect(0, 0, w, h);
  }

  _stars({ o, w, h, time, still }) {
    const clear = 1 - ease(0.3, 0.95, o.cloud);
    if (o.night < 0.02 || clear < 0.02) return;
    for (let i = 0; i < (w > 600 ? 130 : 60); i++) {
      const a = o.night * clear * (0.35 + 0.65 * chance(i, 4)) * (still ? 1 : 0.72 + 0.28 * Math.sin(time / 900 + i * 2.1));
      this._dot(chance(i, 1) * w, chance(i, 2) ** 1.25 * h * 0.6, 0.5 + chance(i, 5) * 0.9, `rgba(255,255,255,${a.toFixed(3)})`);
    }
  }

  _moon(see) {
    const { o, size } = see;
    if (o.moon.height <= 0 || o.day > 0.9) return;
    const { g } = this;
    const [x, y] = this._spot(see, o.moon);
    const r = 13 * size;
    const a = (1 - o.day) * (1 - 0.75 * ease(0.55, 1, o.cloud));
    const bulge = Math.cos(2 * Math.PI * o.moon.phase);
    this._glow(x, y, r * 0.6, r * 5, [[0, `rgba(220,230,255,${0.34 * a * ((1 - bulge) / 2)})`], [1, 'rgba(220,230,255,0)']]);
    g.save();
    g.translate(x, y);
    // the bright side faces the real sun
    const q = Math.PI / 180;
    const [round, sun, moon] = [(o.sun.side - o.moon.side) * q, o.sun.height * q, o.moon.height * q];
    g.rotate(-Math.atan2(Math.sin(sun) * Math.cos(moon) - Math.cos(sun) * Math.sin(moon) * Math.cos(round), Math.cos(sun) * Math.sin(round)));
    this._dot(0, 0, r, `rgba(255,255,255,${0.07 * a})`);
    g.fillStyle = `rgba(247,246,236,${a})`;
    g.beginPath();
    g.arc(0, 0, r, -Math.PI / 2, Math.PI / 2);
    g.ellipse(0, 0, r * Math.abs(bulge), r, 0, Math.PI / 2, -Math.PI / 2, bulge > 0);
    g.fill();
    g.restore();
  }

  _sun(see) {
    const { o, size } = see;
    if (o.sun.height <= -2) return;
    const [x, y] = this._spot(see, o.sun);
    const r = 15 * size;
    const a = (1 - 0.9 * ease(0.55, 1, o.cloud)) * ease(-2, 0, o.sun.height);
    const halo = [255, mix(196, 232, o.day), mix(130, 150, o.day)];
    this._glow(x, y, r * 0.5, r * 7, [[0, ink([255, 244, 214], 0.75 * a)], [0.3, ink(halo, 0.28 * a)], [1, ink(halo, 0)]]);
    this._dot(x, y, r, ink([255, mix(214, 240, o.day), mix(150, 176, o.day)], a));
  }

  // as many as the cover says, faster when it's windy
  _clouds({ o, w, h, time, size, wind }) {
    const white = blend([80, 95, 140], [255, 255, 255], o.light);
    const high = blend(blend(white, o.sun.rising ? [255, 206, 190] : [196, 128, 150], o.glow * 0.85), blend([84, 96, 126], [228, 233, 239], o.light), o.grey);
    const low = blend(high, blend([34, 42, 74], [150, 166, 186], o.light), 0.5 + 0.2 * o.grey);
    const key = [high, low].flat().map((x) => x >> 3).join();
    if (key !== this.key) Object.assign(this, { key, puffs: puffs(high, low) });
    const n = o.cloud < 0.04 ? 0 : Math.round(17 * o.cloud * Math.max(1, (w / 390) * 0.8));
    const span = w + 380 * size;
    for (let i = 0; i < n; i++) {
      const near = 0.55 + 0.45 * chance(i, 7);
      const s = size * (0.5 + 0.55 * chance(i, 8)) * (1 + 0.35 * o.grey);
      const x = ((chance(i, 6) * span + (time / 1000) * (1.2 + wind * 0.28) * near) % span) - 340 * size;
      const y = (chance(i, 9) * 0.24 + (o.grey > 0.5 ? -0.06 : -0.02)) * h;
      this.g.globalAlpha = clamp(0.5 + 0.45 * near, 0, 1) * (o.condition === 'fog' ? 0.5 : 1);
      this.g.drawImage(this.puffs[i % 4], x, y, 360 * s, 170 * s);
    }
    this.g.globalAlpha = 1;
  }

  _fog({ o, w, h, time }) {
    const c = blend([96, 106, 130], [244, 247, 249], o.light);
    for (let i = 0; i < 5; i++) {
      const y = h * (0.12 + i * 0.15) + Math.sin(time / 5200 + i * 1.7) * 14;
      const x = Math.sin(time / 9000 + i * 2.4) * w * 0.16;
      const q = this.g.createLinearGradient(0, y - 46, 0, y + 46);
      [[0, 0], [0.5, 0.75], [1, 0]].forEach(([at, a]) => q.addColorStop(at, ink(c, a)));
      this.g.fillStyle = q;
      this.g.fillRect(x - w * 0.3, y - 46, w * 1.6, 92);
    }
  }

  _rain({ o, w, h, time, wind, more }) {
    const { g } = this;
    const hard = /pour|hail/.test(o.condition);
    const lean = clamp(wind / 70, 0.04, 0.6);
    const wide = w + h * lean;
    g.lineCap = 'round';
    g.strokeStyle = ink(blend([176, 196, 236], [92, 120, 156], o.light), hard ? 0.7 : 0.62);
    g.lineWidth = hard ? 1.5 : 1.2;
    g.beginPath();
    for (let i = 0; i < Math.round((hard ? 150 : 70) * more * (o.condition === 'snowy-rainy' ? 0.6 : 1)); i++) {
      const speed = (hard ? 0.62 : 0.46) * (0.75 + 0.5 * chance(i, 3));
      const long = (hard ? 17 : 12) * (0.7 + 0.6 * chance(i, 5));
      const y = ((chance(i, 2) * (h + 40) + time * speed) % (h + 40)) - 20;
      const x = ((chance(i, 1) * wide + y * lean) % wide) - 20;
      g.moveTo(x, y);
      g.lineTo(x + long * lean, y + long);
    }
    g.stroke();
  }

  _snow({ o, w, h, time, wind, more }) {
    const fill = o.light > 0.5 ? 'rgba(255,255,255,.95)' : 'rgba(235,241,255,.85)';
    for (let i = 0; i < Math.round((o.condition === 'snowy' ? 80 : 40) * more); i++) {
      const y = ((chance(i, 2) * (h + 20) + time * (0.022 + 0.03 * chance(i, 3))) % (h + 20)) - 10;
      const x = ((((chance(i, 1) * w + (time / 1000) * wind * 0.5 + Math.sin(time / 1400 + i) * 9) % (w + 20)) + w + 20) % (w + 20)) - 10;
      this._dot(x, y, 1.1 + chance(i, 4) * 1.9, fill);
    }
  }

  // one soft flash and a distant bolt now and then
  _thunder({ w, h }, t) {
    const { g } = this;
    if (t > this.nextFlash) {
      if (this.nextFlash) this.flash = 1;
      this.nextFlash = t + 8000 + chance(Math.floor(t), 1) * 9000;
    }
    if (this.flash < 0.01) return;
    g.fillStyle = `rgba(236,240,255,${0.28 * this.flash})`;
    g.fillRect(0, 0, w, h);
    if (this.flash > 0.3) {
      const seed = Math.floor(this.nextFlash) % 97;
      let x = w * (0.1 + 0.8 * chance(seed, 2));
      let y = h * 0.05;
      g.strokeStyle = `rgba(255,250,222,${this.flash})`;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x, y);
      for (let i = 0; i < 6; i++) {
        x += (chance(seed + i, 3) - 0.5) * 34;
        y += h * 0.05;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    this.flash *= 0.93;
  }
}
