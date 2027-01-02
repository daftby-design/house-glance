// What it is like outside: the weather, where the sun and moon are, and the time of year.
// Everything here is worked out from what Home Assistant already holds. Nothing is fetched.
import { clamp, mix } from './format.js';

// a smooth step from 0 at a to 1 at b
export const ease = (a, b, x) => {
  const f = clamp((x - a) / (b - a), 0, 1);
  return f * f * (3 - 2 * f);
};
export const blend = (a, b, f) => a.map((x, i) => mix(x, b[i], f));
export const rgb = (hex) => [hex >> 16, (hex >> 8) & 255, hex & 255];
// the same "random" number each time, so that nothing jumps about when it is drawn again
export const chance = (i, k = 1) => {
  const x = Math.sin(i * 127.1 * k + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

// how much of the sky each condition can have covered, from 0 to 1
const COVER = {
  sunny: [0, 0.25], partlycloudy: [0.3, 0.7], cloudy: [0.8, 1], rainy: [0.8, 1], pouring: [0.95, 1], snowy: [0.85, 1], 'snowy-rainy': [0.85, 1],
  hail: [0.9, 1], lightning: [0.85, 1], 'lightning-rainy': [0.95, 1], fog: [0.5, 0.9],
};
const WORDS = {
  sunny: 'Clear', partlycloudy: 'Some cloud', cloudy: 'Cloudy', rainy: 'Rain', pouring: 'Heavy rain', snowy: 'Snow', 'snowy-rainy': 'Sleet',
  hail: 'Hail', lightning: 'Thunder', 'lightning-rainy': 'Thunder and rain', fog: 'Fog',
};
const KMH = { mph: 1.609, 'm/s': 3.6, kn: 1.852, 'ft/s': 1.097 };

export function weatherNow(home, { weather, cloud }) {
  const state = home.state(weather);
  if (state == null) return null;
  const condition = state === 'clear-night' || /^windy$|exceptional/.test(state) ? 'sunny' : state === 'windy-variant' ? 'partlycloudy' : state;
  const range = COVER[condition] || [0, 1];
  const said = parseFloat(home.attr(cloud || weather, 'cloud_coverage'));
  const wind = parseFloat(home.attr(weather, 'wind_speed'));
  return {
    condition,
    // the percentage, kept within what the condition allows, as two services rarely agree
    cloud: clamp(Number.isFinite(said) ? said / 100 : (range[0] + range[1]) / 2, ...range),
    wind: Number.isFinite(wind) ? wind * (KMH[home.attr(weather, 'wind_speed_unit')] || 1) : 8,
    words: WORDS[condition] || 'Weather',
  };
}

// the temperature outside, as Home Assistant gives it
export const outdoorReading = (home, { weather, temperature }) => home.number(temperature) ?? (Number.isFinite(parseFloat(home.attr(weather, 'temperature'))) ? parseFloat(home.attr(weather, 'temperature')) : null);

// height above the horizon and compass direction in degrees. Without the sun entity, a plain day from 6 to 18
export function sunNow(home, now) {
  const up = parseFloat(home.attr('sun.sun', 'elevation'));
  if (Number.isFinite(up)) return { height: up, side: home.attr('sun.sun', 'azimuth') ?? 180, rising: !!home.attr('sun.sun', 'rising') };
  const h = now.getHours() + now.getMinutes() / 60;
  return { height: Math.sin(((h - 6) / 12) * Math.PI) * 25, side: h * 15, rising: h < 12 };
}

// The moon from a short formula, good to about a degree. phase: 0 new, 0.5 full
export function moonNow(now, latitude = 51, longitude = 0) {
  const q = Math.PI / 180;
  const { sin, cos, tan, asin, atan2 } = Math;
  const d = +now / 864e5 - 10957.5; // days since noon on 1 January 2000
  const lat = latitude * q;
  const tilt = 23.4397 * q;
  const along = (218.316 + 13.176396 * d) * q + 6.289 * q * sin((134.963 + 13.064993 * d) * q);
  const above = 5.128 * q * sin((93.272 + 13.22935 * d) * q);
  const ra = atan2(sin(along) * cos(tilt) - tan(above) * sin(tilt), cos(along));
  const dec = asin(sin(above) * cos(tilt) + cos(above) * sin(tilt) * sin(along));
  const hour = (280.16 + 360.9856235 * d + longitude) * q - ra;
  const m = (357.5291 + 0.98560028 * d) * q;
  const sun = m + (1.9148 * sin(m) + 0.02 * sin(2 * m) + 102.9372 + 180) * q;
  return {
    height: asin(sin(lat) * sin(dec) + cos(lat) * cos(dec) * cos(hour)) / q,
    side: (atan2(sin(hour), cos(hour) * sin(lat) - tan(dec) * cos(lat)) / q + 540) % 360,
    phase: ((((along - sun) / (2 * Math.PI)) % 1) + 1) % 1,
  };
}

// The garden through the year, for a mild northern climate.
// Day of the year, leaves, blossom, leaf colour, lawn colour, fallen leaves, spring flowers, summer flowers
const YEAR = [
  [1, 0, 0, 0xa9572a, 0xb9c5a8, 0, 0, 0],
  [46, 0, 0, 0xa9cf6a, 0xb9c6a6, 0, 0, 0],
  [69, 0, 0, 0xa9cf6a, 0xb7cea0, 0, 0.8, 0],
  [91, 0.12, 0.55, 0xa9cf6a, 0xaecf92, 0, 1, 0],
  [110, 0.5, 1, 0xa8d068, 0xa4cd85, 0, 0.7, 0],
  [130, 0.9, 0.1, 0x8fc45a, 0x9fca7d, 0, 0, 0.2],
  [161, 1, 0, 0x6fac4b, 0xa3c87c, 0, 0, 1],
  [232, 1, 0, 0x5f9a45, 0xb2c47f, 0, 0, 1],
  [263, 0.97, 0, 0x8fa548, 0xaac284, 0.1, 0, 0.5],
  [285, 0.8, 0, 0xd39a35, 0xa9bf87, 0.5, 0, 0],
  [305, 0.45, 0, 0xc8692b, 0xadbf8d, 1, 0, 0],
  [322, 0.15, 0, 0xa9572a, 0xb1c094, 0.8, 0, 0],
  [339, 0, 0, 0xa9572a, 0xb7c4a4, 0.2, 0, 0],
  [367, 0, 0, 0xa9572a, 0xb9c5a8, 0, 0, 0],
];
export function seasonOn(now, latitude = 51) {
  const day = Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(now.getFullYear(), 0, 0)) / 864e5);
  const south = latitude < 0;
  const n = south ? ((day + 181) % 365) + 1 : day; // half a year on, south of the equator
  const i = Math.max(1, YEAR.findIndex((r) => r[0] >= n));
  const [a, b] = [YEAR[i - 1], YEAR[i]];
  const f = (n - a[0]) / (b[0] - a[0]);
  const part = (k) => mix(a[k], b[k], f);
  const colour = (k) => blend(rgb(a[k]), rgb(b[k]), f);
  const quarter = Math.floor(((now.getMonth() + 1) % 12) / 3);
  return { day, name: ['winter', 'spring', 'summer', 'autumn'][(quarter + (south ? 2 : 0)) % 4], leaves: part(1), blossom: part(2), leaf: colour(3), lawn: colour(4), fallen: part(5), spring: part(6), summer: part(7) };
}

// the lot, for the sky and the garden
export function outsideNow(home, settings, now = new Date()) {
  const { latitude, longitude } = home.hass?.config || {};
  const w = weatherNow(home, settings) || { condition: null, cloud: 0, wind: 8, words: '' };
  const sun = settings.sky ? sunNow(home, now) : { height: 40, side: 180, rising: false };
  const day = ease(-1, 7, sun.height);
  const night = 1 - ease(-9, -3, sun.height);
  const grey = w.condition === 'fog' ? 0.95 : ease(0.55, 0.95, w.cloud);
  return {
    ...w, sun, day, night, grey,
    moon: moonNow(now, latitude, longitude),
    south: latitude < 0,
    light: ease(-7, 4, sun.height), // 0 in the dark, 1 in full day
    glow: (1 - day) * (1 - night) * (1 - grey), // the low sun's warm light
    part: night > 0.5 ? 'night' : day > 0.5 ? 'daylight' : sun.rising ? 'dawn' : 'dusk',
    celsius: home.celsius(outdoorReading(home, settings)),
    season: seasonOn(now, latitude),
  };
}
