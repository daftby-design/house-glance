import test from 'node:test';
import assert from 'node:assert/strict';
import { readConfig } from '../dist/config.js';
import { Home } from '../dist/home.js';
import { moonNow, seasonOn, outsideNow, weatherNow } from '../dist/weather.js';

const house = (more = {}) => ({ buildings: [{ name: 'Home', size: [9, 7], areas: [{ name: 'All', rooms: [{ name: 'Room', temperature: 'sensor.room' }] }] }], ...more });
const homeWith = (states, config = { latitude: 51.5, longitude: 0, unit_system: { temperature: '°C' } }) => Object.assign(new Home(), { hass: { config, states: Object.fromEntries(Object.entries(states).map(([id, [state, attributes = {}]]) => [id, { state, attributes }])) } });
const near = (a, b, by) => assert.ok(Math.abs(a - b) <= by, `${a} isn't within ${by} of ${b}`);

test('the moon is new, full and half on the right days', () => {
  // from published tables: new 6 February, full 20 February and last quarter 28 February 2027
  const away = (p, q) => Math.abs(((p - q + 1.5) % 1) - 0.5);
  for (const [day, phase] of [['2027-02-06T15:56Z', 0], ['2027-02-20T23:24Z', 0.5], ['2027-02-28T05:17Z', 0.75]]) assert.ok(away(moonNow(new Date(day)).phase, phase) < 0.012, `${day} ${moonNow(new Date(day)).phase}`);
});
test('seasons follow the date, and turn round south of the equator', () => {
  const [spring, autumn] = [new Date(2027, 3, 20), new Date(2027, 9, 30)];
  assert.equal(seasonOn(spring, 51).name, 'spring');
  assert.equal(seasonOn(spring, -34).name, 'autumn');
  assert.ok(seasonOn(spring, 51).blossom > 0.9 && seasonOn(autumn, 51).blossom === 0);
  near(seasonOn(autumn, 51).fallen, seasonOn(new Date(2027, 4, 1), -34).fallen, 0.05);
  for (const d of [new Date(2028, 11, 31), new Date(2028, 0, 1)]) for (const l of [51, -34]) assert.ok(Number.isFinite(seasonOn(d, l).leaves));
});
test('cloud cover stays within what the condition allows', () => {
  const at = (condition, cloud_coverage) => weatherNow(homeWith({ 'weather.a': [condition, { cloud_coverage, wind_speed: 10, wind_speed_unit: 'mph' }] }), { weather: 'weather.a' });
  assert.equal(at('sunny', 90).cloud, 0.25);
  assert.equal(at('cloudy', 10).cloud, 0.8);
  assert.equal(at('partlycloudy').cloud, 0.5);
  near(at('clear-night', 0).wind, 16.09, 0.01);
  assert.equal(at('clear-night', 0).condition, 'sunny');
});
test('the temperature outside comes from the sensor, or else the weather, and works in °F', () => {
  const states = { 'weather.a': ['sunny', { temperature: 50 }], 'sensor.out': ['unavailable'], 'sun.sun': ['above_horizon', { elevation: 30, azimuth: 180, rising: false }] };
  const { outside } = readConfig(house({ weather: { entity: 'weather.a', temperature: 'sensor.out' } }));
  assert.equal(outsideNow(homeWith(states, { unit_system: { temperature: '°F' } }), outside).celsius, 10);
  states['sensor.out'] = ['68'];
  assert.equal(outsideNow(homeWith(states, { unit_system: { temperature: '°F' } }), outside).celsius, 20);
});
test('day, dusk and night come from the sun', () => {
  const at = (elevation, rising) => outsideNow(homeWith({ 'sun.sun': ['x', { elevation, azimuth: 250, rising }] }), readConfig(house()).outside);
  assert.deepEqual([at(30).part, at(0, false).part, at(0, true).part, at(-20).part], ['daylight', 'dusk', 'dawn', 'night']);
  assert.deepEqual([at(30).light, at(-20).light], [1, 0]);
});
test('weather can be one entity, a group, nothing or false', () => {
  const sky = (weather) => readConfig(house({ weather })).outside;
  assert.equal(sky('weather.home').weather, 'weather.home');
  assert.equal(sky({ entity: 'weather.a', cloud: 'weather.b' }).cloud, 'weather.b');
  assert.ok(sky(undefined).sky && !sky(false).sky);
  assert.ok(readConfig(house()).watch.has('sun.sun'));
});
test('a garden is optional, and its mistakes are named', () => {
  assert.equal(readConfig(house()).garden.paving.length, 1);
  assert.deepEqual(readConfig(house({ garden: { paving: [] } })).garden.paving, []);
  assert.throws(() => readConfig(house({ garden: { car: { at: [1, 2], colour: 'red' }, trees: [3], hedges: [{ from: [0, 0] }] } })), (e) => ['garden.car.colour', 'garden.trees[0]', 'garden.hedges[0].to'].every((w) => e.message.includes(w)));
});
test('a building without openings gets a door and windows, and one with an empty list gets none', () => {
  const { openings } = readConfig(house()).buildings[0];
  assert.equal(openings.filter((o) => o.type === 'door').length, 1);
  assert.ok(openings.filter((o) => o.type === 'window').length > 4 && openings.every((o) => o.along > 0 && o.along < 9));
  const c = house();
  c.buildings[0].openings = [];
  assert.equal(readConfig(c).buildings[0].openings.length, 0);
});
