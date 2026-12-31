import test from 'node:test';
import assert from 'node:assert/strict';
import { Home } from '../dist/home.js';

function make(states, refuse) {
  const h = new Home();
  const calls = [];
  h.hass = { states: Object.fromEntries(Object.entries(states).map(([e, [state, attributes = {}]]) => [e, { entity_id: e, state, attributes }])), config: {}, callService: async (...a) => { calls.push(a); if (refuse) throw new Error('no'); } };
  h.hold = function (e, n, value) { this.held.set(`${e}/${n}`, { value, until: Date.now() + 8000 }); }; // no timers in tests
  return { h, calls };
}
test('a change shows at once, and gives way when Home Assistant agrees', () => {
  const { h, calls } = make({ 'input_boolean.a': ['off'] });
  h.set('input_boolean.a', 'on');
  assert.ok(h.isOn('input_boolean.a'));
  assert.deepEqual(calls[0], ['input_boolean', 'turn_on', { entity_id: 'input_boolean.a' }]);
  h.hass.states['input_boolean.a'].state = 'on';
  h.isOn('input_boolean.a');
  assert.equal(h.held.size, 0);
});
test('a refused change goes back, and says so', async () => {
  const { h } = make({ 'input_number.a': ['18'] }, true);
  let said = 0;
  h.onfail = () => said++;
  const warn = console.warn;
  console.warn = () => {};
  await h.set('input_number.a', '20');
  console.warn = warn;
  assert.equal(h.number('input_number.a'), 18);
  assert.equal(said, 1);
});
test('times, numbers and lists are sent in the form each needs', () => {
  const { h, calls } = make({ 'input_datetime.a': ['06:00:00'], 'number.a': ['1'], 'select.a': ['x'], 'time.a': ['01:00:00'] });
  h.set('input_datetime.a', '07:15');
  h.set('number.a', '2.5');
  h.set('select.a', 'y');
  h.set('time.a', '02:00');
  assert.deepEqual(calls.map((c) => [c[0], c[1], c[2].time ?? c[2].value ?? c[2].option]), [['input_datetime', 'set_datetime', '07:15:00'], ['number', 'set_value', 2.5], ['select', 'select_option', 'y'], ['time', 'set_value', '02:00:00']]);
  assert.equal(h.hours('input_datetime.a'), 7.25);
});
test('reads kilowatts and Fahrenheit', () => {
  const { h } = make({ 'sensor.p': ['1.5', { unit_of_measurement: 'kW' }], 'sensor.e': ['500', { unit_of_measurement: 'Wh' }] });
  assert.equal(h.watts('sensor.p'), 1500);
  assert.equal(h.kwh('sensor.e'), 0.5);
  h.hass.config.unit_system = { temperature: '°F' };
  assert.equal(h.celsius(68), 20);
});
test('unavailable is not a value', () => {
  const { h } = make({ 'sensor.a': ['unavailable', { unit_of_measurement: 'W' }] });
  assert.equal(h.watts('sensor.a'), null);
  assert.equal(h.say('sensor.a'), '–');
  assert.ok(h.missing('sensor.a') && h.missing('sensor.none'));
});
test('the wheel offers the steps the helper allows', () => {
  const { h } = make({ 'input_number.a': ['1', { min: 0, max: 1, step: 0.1 }], 'time.a': ['01:00:00'] });
  assert.equal(h.choices('input_number.a').length, 11);
  assert.equal(h.choices('input_number.a')[3], '0.3');
  assert.equal(h.choices('time.a').length, 96);
});
