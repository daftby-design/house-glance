// Numbers, times, money and colours in the form people read them
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const pad = (n) => String(n).padStart(2, '0');
export const clock = (h) => {
  const m = ((Math.round(h * 60) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
};
export const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const degrees = (v, places) => (v == null ? '–' : `${v.toFixed(places ?? (Math.abs(v % 1) > 0.01 ? 1 : 0))}°`);
export const watts = (v) => (v == null ? '–' : Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(1)} kW` : `${Math.round(v)} W`);
export const kwh = (v) => (v == null ? '–' : `${v.toFixed(1)} kWh`);
export const minutes = (n) => (n < 60 ? `${n} min` : `${Math.floor(n / 60)} h${n % 60 ? ` ${n % 60} min` : ''}`);
export const capital = (t) => t.charAt(0).toUpperCase() + t.slice(1);
export function moneyIn(currency, language) {
  const f = new Intl.NumberFormat(language, { style: 'currency', currency });
  return (v) => (v == null || Number.isNaN(v) ? '–' : f.format(Math.abs(v) < 0.005 ? 0 : v));
}

// colour stops: [temperature in °C, [r, g, b]]
const AIR = [[13, [20, 72, 190]], [15.6, [30, 96, 214]], [16.6, [120, 92, 190]], [17.4, [214, 92, 30]], [18.5, [214, 72, 16]], [21, [190, 36, 16]]];
const WATER = [[25, [20, 72, 190]], [38, [36, 104, 216]], [46, [218, 100, 30]], [60, [196, 40, 18]]];
const ramp = (v, stops) => {
  let i = 0;
  while (i < stops.length - 2 && v > stops[i + 1][0]) i++;
  const [a, from] = stops[i];
  const [b, to] = stops[i + 1];
  const t = clamp((v - a) / (b - a), 0, 1);
  return from.map((x, k) => Math.round(mix(x, to[k], t)));
};
export const colourOf = (kind, celsius) =>
  kind === 'solar' ? [196, 118, 0] : kind === 'battery' ? [31, 138, 91] : celsius == null ? [150, 157, 168] : ramp(celsius, kind === 'water' ? WATER : AIR);
export const css = (c) => `rgb(${c.join(',')})`;

export const WATER_WORDS = ['Cold', 'Low', 'Enough for showers', 'Plenty'];
export const waterLevel = (levels, celsius) => levels.filter((x) => Math.round(celsius) >= x).length;
