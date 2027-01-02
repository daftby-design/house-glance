// A pretend Home Assistant for the demo and the tests. It makes up a state for every entity in the settings,
// and answers the presses the card makes. Everything here is invented.
import { findEntities } from '../dist/config.js';

const HOUR = 36e5;
const pad = (n) => String(n).padStart(2, '0');
const iso = (t) => new Date(t).toISOString();

// where the sun is, near enough, for the sky in the demo
const PLACE = { latitude: 51.5, longitude: 0 };
function sunOn(now) {
  const q = Math.PI / 180;
  const n = (now - Date.UTC(now.getUTCFullYear(), 0, 1)) / (24 * HOUR);
  const dec = -23.44 * q * Math.cos(((n + 10) / 365.25) * 2 * Math.PI);
  const turn = (((now / HOUR) % 24) - 12) * 15 * q;
  const lat = PLACE.latitude * q;
  const side = Math.atan2(Math.sin(turn), Math.cos(turn) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat)) / q + 180;
  return { elevation: +(Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(turn)) / q).toFixed(2), azimuth: +side.toFixed(2), rising: side < 180 };
}

// readings that shouldn't be left to chance
function known(now) {
  const next = new Date(+now + 3 * 24 * HOUR);
  const times = { upstairs_morning_start: '06:30', upstairs_morning_end: '08:30', upstairs_evening_start: '21:00', upstairs_evening_end: '23:00', downstairs_evening_start: '17:00', downstairs_evening_end: '22:00' };
  const numbers = { upstairs_warm: 19, downstairs_warm: 20.5, background: 16, studio_arrival: 19 };
  const s = {};
  for (const [k, v] of Object.entries(times)) s[`input_datetime.${k}`] = [`${v}:00`, { has_time: true, has_date: false }];
  for (const [k, v] of Object.entries(numbers)) s[`input_number.${k}`] = [v, { min: 5, max: 25, step: 0.5, unit_of_measurement: '°C' }];
  const plain = {
    'input_number.hand_change_lasts': [2, { min: 0.5, max: 12, step: 0.5, unit_of_measurement: 'h' }],
    'input_number.studio_cost_stay': [4.2, {}],
    'input_number.studio_cost_year': [96.4, {}],
    'input_datetime.next_arrival': [`${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())} 15:00:00`, { has_time: true, has_date: true }],
    'weather.home': ['partlycloudy', { temperature: 6.4, temperature_unit: '°C', cloud_coverage: 45, wind_speed: 14, wind_speed_unit: 'km/h' }],
    'sensor.outdoor_temperature': [6.4, { unit_of_measurement: '°C' }],
    'sensor.study_temperature': [18.6, { unit_of_measurement: '°C' }],
    'sensor.bathroom_temperature': [18.1, { unit_of_measurement: '°C' }],
    'sensor.bedroom_temperature': [17.6, { unit_of_measurement: '°C' }],
    'sensor.hall_temperature': [17.2, { unit_of_measurement: '°C' }],
    'sensor.kitchen_temperature': [18.3, { unit_of_measurement: '°C' }],
    'sensor.living_room_temperature': [20.4, { unit_of_measurement: '°C' }],
    'sensor.studio_front_temperature': [16.2, { unit_of_measurement: '°C' }],
    'sensor.studio_back_temperature': [15.4, { unit_of_measurement: '°C' }],
    'sensor.studio_living_temperature': [14.1, { unit_of_measurement: '°C' }],
    'sensor.house_tank_temperature': [51, { unit_of_measurement: '°C' }],
    'sensor.studio_tank_temperature': [38, { unit_of_measurement: '°C' }],
    'sensor.solar_power': [1840, { unit_of_measurement: 'W' }],
    'sensor.solar_energy_today': [13.2, { unit_of_measurement: 'kWh' }],
    'sensor.battery_charge': [72, { unit_of_measurement: '%' }],
    'sensor.battery_power': [950, { unit_of_measurement: 'W' }],
    'sensor.home_power': [420, { unit_of_measurement: 'W' }],
    'sensor.import_price': [0.24, { unit_of_measurement: 'GBP/kWh' }],
    'sensor.export_price': [0.12, { unit_of_measurement: 'GBP/kWh' }],
    'sensor.car_charger_status': ['charging', {}],
    'sensor.car_charger_power': [7.2, { unit_of_measurement: 'kW' }],
    'sensor.car_charger_session_energy': [11.6, { unit_of_measurement: 'kWh' }],
    'sensor.car_charger_energy_total': [640.5, { unit_of_measurement: 'kWh' }],
    'sensor.electricity_cost_today': [1.84, {}],
    'sensor.gas_cost_today': [2.31, {}],
    'sensor.studio_cost_today': [0.62, {}],
    'sensor.energy_cost_yesterday': [5.07, {}],
    'sensor.dryer_status': ['ready', {}],
    'sensor.dryer_time_left': [0, { unit_of_measurement: 'min' }],
    'sensor.robot_battery': [88, { unit_of_measurement: '%' }],
    'sensor.fridge_power': [41, { unit_of_measurement: 'W' }],
    'sensor.bedroom_blanket_power': [0, { unit_of_measurement: 'W' }],
    'number.dryer_delay': [0, { min: 0, max: 1410, step: 30, unit_of_measurement: 'min' }],
    'select.dryer_programme': ['cotton', { options: ['cotton', 'delicates', 'quick_30', 'towels'] }],
    'select.bathroom_dehumidifier_timer': ['off', { options: ['off', '2h', '4h'] }],
    'remote.living_room': ['on', { activity_list: ['Watch TV', 'Play games'], current_activity: 'Watch TV' }],
    'media_player.living_room': ['playing', { volume_level: 0.18, is_volume_muted: false, media_title: 'An afternoon mix' }],
    'vacuum.robot': ['docked', { supported_features: 13116, fan_speed_list: ['quiet', 'normal', 'strong'], fan_speed: 'normal' }],
    'humidifier.bathroom_dehumidifier': ['on', { humidity: 55, current_humidity: 63, min_humidity: 35, max_humidity: 80, target_humidity_step: 5, available_modes: ['auto', 'boost', 'laundry'], mode: 'auto' }],
    'light.living_room_left': ['on', { brightness: 180, supported_color_modes: ['brightness'] }],
    'light.living_room_right': ['off', { supported_color_modes: ['brightness'] }],
    'light.studio_ceiling': ['off', { supported_color_modes: ['onoff'] }],
    'todo.studio_stays': [2, {}],
  };
  return { ...s, ...plain };
}
const ON = /summer|out$|arrived|staying|bin_full|tank$|door$|alert_lock|blanket|immersion|heater|pause|dryer$/; // these start off

export function pretendHome(config, push, now = new Date()) {
  const states = {};
  const put = (id, state, attributes = {}) => (states[id] = { entity_id: id, state: String(state), attributes, last_updated: iso(now) });
  const facts = known(now);
  for (const id of findEntities(config)) {
    const [domain, name] = id.split('.');
    const label = name.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
    const starts = { climate: ['heat', { temperature: 19, hvac_action: /kitchen|living/.test(name) ? 'heating' : 'idle', current_temperature: 18 }], person: ['home'], camera: ['unavailable'], button: ['unknown'], script: ['off'], input_number: [18, { min: 0, max: 30, step: 0.5 }], input_datetime: ['07:00:00'], event: ['x'], sensor: ['unknown'] };
    const [s, a = {}] = facts[id] || starts[domain] || (/^(input_boolean|switch|automation|binary_sensor|light|fan)$/.test(domain) ? [ON.test(name) || domain === 'binary_sensor' ? 'off' : 'on'] : []);
    if (s != null) put(id, s, { friendly_name: label, ...a });
  }
  const sun = () => ({ 'sun.sun': [sunOn(new Date()).elevation > 0 ? 'above_horizon' : 'below_horizon', sunOn(new Date())] });
  put('sun.sun', ...sun()['sun.sun']);
  setInterval(() => send(sun()), 6e4).unref?.();
  // half-hour prices: cheap overnight and in the early afternoon
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  for (const [i, id] of ['event.prices_today', 'event.prices_tomorrow'].entries())
    if (states[id]) states[id].attributes.rates = Array.from({ length: 48 }, (_, n) => ({ start: iso(midnight + (i * 48 + n) * HOUR / 2), end: iso(midnight + (i * 48 + n + 1) * HOUR / 2), value_inc_vat: n < 10 || (n > 25 && n < 32) ? 0.12 : n > 31 && n < 38 ? 0.38 : 0.26 }));

  let hass;
  const home = { calls: [], fail: false, states, send };
  function send(changes = {}) {
    for (const [id, [s, a]] of Object.entries(changes)) states[id] = { ...states[id], state: s == null ? states[id].state : String(s), attributes: { ...states[id].attributes, ...a } };
    hass = { ...hass, states: { ...states } };
    push(hass);
  }
  async function callService(domain, service, data) {
    home.calls.push([`${domain}.${service}`, data]);
    if (home.fail) throw new Error('refused');
    const changes = {};
    for (const id of [].concat(data.entity_id || [])) {
      const word = { turn_on: 'on', turn_off: 'off', start: 'cleaning', stop: 'idle', pause: 'paused', return_to_base: 'returning' }[service];
      const attributes = {};
      if (data.brightness_pct) attributes.brightness = Math.round(data.brightness_pct * 2.55);
      for (const k of ['fan_speed', 'volume_level', 'is_volume_muted', 'mode', 'humidity', 'source']) if (k in data) attributes[k] = data[k];
      if (domain === 'remote') attributes.current_activity = data.activity || (word === 'off' ? 'PowerOff' : states[id].attributes.current_activity);
      const media = service === 'media_play_pause' ? (states[id].state === 'playing' ? 'paused' : 'playing') : null;
      changes[id] = [media ?? word ?? data.value ?? data.time ?? data.option, attributes];
      if (id === 'switch.dryer') changes['sensor.dryer_status'] = [word === 'on' ? 'running' : 'ready'], (changes['sensor.dryer_time_left'] = [word === 'on' ? 95 : 0]);
      if (id === 'switch.dryer_pause') changes['sensor.dryer_status'] = [word === 'on' ? 'paused' : 'running'];
    }
    setTimeout(() => send(changes), 250);
  }
  const wave = (id, t) => {
    const v = parseFloat(states[id]?.state);
    if (Number.isNaN(v)) return null;
    const h = new Date(t).getHours();
    if (/solar_power/.test(id)) return Math.max(0, Math.sin(((h - 7) / 11) * Math.PI)) * 2600;
    if (/battery_charge$/.test(id)) return 45 + 35 * Math.sin((h - 9) / 3.8);
    return v + 1.4 * Math.sin((h - 9) / 3.8 + id.length);
  };
  const used = (id, t) => {
    const h = new Date(t).getHours();
    const sun = Math.max(0, Math.sin(((h - 7) / 11) * Math.PI)) * 2;
    if (/grid_charge/.test(id)) return h < 4 ? 1 : 0;
    if (/battery_charged/.test(id)) return (h < 4 ? 1 : 0) + sun * 0.4;
    if (/discharged/.test(id)) return h > 15 && h < 23 ? 1.25 : 0;
    if (/solar/.test(id)) return sun;
    if (/export/.test(id)) return sun * 0.3;
    if (/home/.test(id)) return 0.5;
    if (/car_charger/.test(id)) return h === 2 && new Date(t).getDate() % 6 === 0 ? 7 : 0;
    return 0;
  };
  const price = (h) => (h < 5 || (h > 12 && h < 16) ? 0.12 : h > 15 && h < 19 ? 0.38 : 0.26);
  async function callWS(m) {
    if (m.type === 'recorder/statistics_during_period') {
      const step = m.period === 'day' ? 24 * HOUR : HOUR;
      const end = Math.min(+now, m.end_time ? +new Date(m.end_time) : Infinity);
      const out = {};
      for (const id of m.statistic_ids) {
        out[id] = [];
        for (let t = +new Date(m.start_time); t + step <= end; t += step) {
          let change = 0;
          if (m.types.includes('change')) for (let u = t; u < t + step; u += HOUR) change += used(id, u);
          out[id].push({ start: t, end: t + step, mean: /import_price/.test(id) ? price(new Date(t).getHours()) : /price/.test(id) ? 0.12 : wave(id, t), change, state: parseFloat(states[id]?.state) });
        }
      }
      return out;
    }
    if (m.type === 'todo/item/list') {
      const day = (n) => iso(+now - n * 24 * HOUR).slice(0, 10);
      return { items: [{ summary: `${day(9)} to ${day(5)} · £18.40` }, { summary: `${day(16)} to ${day(13)} · £11.75` }] };
    }
    throw new Error(`the demo doesn't answer ${m.type}`);
  }
  hass = { states, callService, callWS, config: { ...PLACE, currency: 'GBP', unit_system: { temperature: '°C' } }, locale: { language: 'en-GB' }, user: { is_admin: true } };
  send();
  return home;
}
