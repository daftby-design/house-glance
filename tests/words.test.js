import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, render } from '../dist/words.js';

const home = (on = [], gone = []) => ({ isOn: (e) => on.includes(e), say: () => '19°', name: (e) => e, missing: (e) => gone.includes(e) });
const text = (h) => h.replace(/<[^>]+>/g, '');

test('shows the words for on and for off', () => {
  const t = parse('Upstairs {input_boolean.up|warms up|stays off}.');
  assert.equal(text(render(t, home(['input_boolean.up']))), 'Upstairs warms up.');
  assert.equal(text(render(t, home())), 'Upstairs stays off.');
});
test('shows a part only while something is on, or only while it is off, also one inside another', () => {
  const t = parse('A{?switch.a} on{!switch.b} and not b{/}{/}{!switch.a} off{/}.');
  assert.equal(render(t, home(['switch.a'])), 'A on and not b.');
  assert.equal(render(t, home(['switch.a', 'switch.b'])), 'A on.');
  assert.equal(render(t, home(['switch.b'])), 'A off.');
});
test('only offers to change what can be changed', () => {
  assert.match(render(parse('{input_number.a}'), home()), /data-value="input_number&#46;a"|data-value="input_number.a"/);
  assert.equal(render(parse('{sensor.a}'), home()), '<b>19°</b>');
  assert.match(render(parse('{script.a|Go}'), home()), /data-press.*Go/);
});
test('says when an entity is gone', () => assert.match(render(parse('{sensor.a}'), home([], ['sensor.a'])), /not available/));
test('never lets words become page code', () => {
  const h = render(parse('<img src=x> {switch.a|<b>on</b>|"off"}'), home(['switch.a']));
  assert.doesNotMatch(h, /<img|<b>/);
});
test('explains a sentence it can’t read', () => {
  assert.throws(() => parse('{hello}'), /doesn't name an entity/);
  assert.throws(() => parse('{?switch.a}open'), /never closed/);
  assert.throws(() => parse('shut{/}'), /nothing to close/);
});
