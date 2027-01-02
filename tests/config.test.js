import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import yaml from 'js-yaml';
import { readConfig, findEntities } from '../dist/config.js';

const file = (n) => new URL(`../examples/${n}`, import.meta.url);
const simple = () => yaml.load(readFileSync(file('simple.yaml'), 'utf8'));

for (const n of readdirSync(file(''))) test(`examples/${n} can be read`, () => assert.ok(readConfig(yaml.load(readFileSync(file(n), 'utf8'))).buildings.length));

test('lists every problem at once, and where it is', () => {
  const c = simple();
  c.buildings[0].areas[0].rooms[0].temperature = 'bedroom';
  c.buildings[0].areas[1].storey = 5;
  c.buildings[0].size = 'big';
  c.battery = { charge: 'sensor.b' };
  assert.throws(() => readConfig(c), (e) => {
    for (const w of ['buildings[0].areas[0].rooms[0].temperature', 'there is no storey 5', 'buildings[0].size', 'battery.at']) assert.ok(e.message.includes(w), w);
    return true;
  });
});
test('copes with nothing, or with the wrong kind of thing', () => {
  for (const c of [undefined, null, {}, { buildings: 3 }, { buildings: [null] }, { buildings: [{ areas: [{ rooms: 'x' }] }] }]) assert.throws(() => readConfig(c), /can't use these settings/);
});
test('names a device kind that doesn’t exist', () => {
  const c = simple();
  c.buildings[0].areas[0].rooms[0].inside = { devices: [{ type: 'toaster', entity: 'switch.t' }] };
  assert.throws(() => readConfig(c), /"toaster" isn't one of: light, tv/);
});
test('watches entities named inside sentences', () => {
  const c = simple();
  c.settings = [{ text: 'Now {?input_boolean.away}away{/}, {input_number.low}' }];
  const w = readConfig(c).watch;
  assert.ok(w.has('input_boolean.away') && w.has('input_number.low') && w.has('climate.bedroom'));
});
test('finds nothing in an empty card', () => assert.equal(findEntities({}).size, 0));
test('page.html puts the version on every file', () => {
  const page = readFileSync(new URL('../dist/page.html', import.meta.url), 'utf8');
  const listed = /files = '([^']+)'/.exec(page)[1].split(' ');
  const all = readdirSync(new URL('../dist', import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => f.slice(0, -3)).filter((f) => !['app', 'house-glance-card'].includes(f));
  assert.deepEqual(listed.filter((f) => !f.startsWith('lib/')).sort(), all.sort());
});
test('walls are plain unless the settings say otherwise', () => {
  const c = simple();
  assert.equal(readConfig(c).buildings[0].walls, 'render');
  c.buildings[0].walls = 'brick';
  c.garden = { walls: [{ from: [0, -4], to: [4, -4], material: 'stone' }], pots: [[1, -1]] };
  const r = readConfig(c);
  assert.deepEqual([r.buildings[0].walls, r.garden.walls[0].material, r.garden.pots], ['brick', 'stone', [[1, -1]]]);
  c.buildings[0].walls = 'straw';
  assert.throws(() => readConfig(c), /"straw" isn't one of: render, painted_brick, brick/);
});
