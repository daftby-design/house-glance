import test from 'node:test';
import assert from 'node:assert/strict';
import { batteryMoney, saved, carCost, carSince, cheapPeriods, yearStart } from '../dist/energy.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
const today = new Date(2026, 5, 10);
const hour = (d, h) => +new Date(2026, 5, d, h);

test('a battery filled cheaply and used at a dear time saves the difference', () => {
  const r = batteryMoney(
    {
      [hour(9, 2)]: { charged: 10, discharged: 0, charged_from_grid: 10, home: 1, solar: 0, exported: 0, buy: 0.1, sell: 0.05 },
      [hour(9, 18)]: { charged: 0, discharged: 8, charged_from_grid: 0, home: 8, solar: 0, exported: 0, buy: 0.4, sell: 0.05 },
      [hour(10, 18)]: { charged: 0, discharged: 2, charged_from_grid: 0, home: 1, solar: 0, exported: 1, buy: 0.4, sell: 0.2 },
    },
    today,
  );
  near(r.perUnit, 1 / 8);
  near(saved(r.yesterday, r.perUnit), 3.2 - 1);
  near(r.today.home, 0.4); // one unit used at home
  near(r.today.sold, 0.2); // one unit sold
});
test('exported solar isn’t counted as sold from the battery', () => {
  const r = batteryMoney({ [hour(10, 12)]: { solar: 5, home: 1, exported: 4, discharged: 1, buy: 0.3, sell: 0.1 } }, today);
  near(r.today.sold, 0);
  near(r.today.solarWorth, 0.5);
});
test('leaves out hours without a price or with a broken meter', () => {
  const r = batteryMoney({ [hour(10, 1)]: { solar: 5, buy: null, sell: 0.1 }, [hour(10, 2)]: { solar: -3, buy: 0.1, sell: 0.1 }, [hour(10, 3)]: { solar: 90000, buy: 0.1, sell: 0.1 } }, today);
  assert.equal(r.today.hours, 0);
  assert.equal(saved(r.today, r.perUnit), null);
});
test('car charging is priced hour by hour, and at the usual price where one is missing', () => {
  const p = [{ start: 0, mean: 0.1 }, { start: 36e5, mean: 0.3 }];
  near(carCost([{ start: 0, change: 7 }, { start: 72e5, change: 1 }], p), 0.7 + 0.2);
  assert.equal(carCost([{ start: 0, change: 7 }], []), null);
});
test('adds what the car took since the last finished day', () => {
  const car = { priced: true, days: [{ at: 1, kwh: 5, meter: 100 }, { at: 3, kwh: 2, meter: 102 }], costs: [{ at: 1, cost: 1 }] };
  assert.deepEqual(carSince(car, 2, 104, 0.25), { kwh: 4, cost: 0.5 });
  assert.equal(carSince(car, 2, 104, null).cost, null);
});
test('joins cheap half hours, from now to the limit', () => {
  const at = (h) => +new Date(2026, 5, 10, 0) + h * 36e5;
  const rates = Array.from({ length: 48 }, (_, i) => ({ start: at(i / 2), end: at((i + 1) / 2), value_inc_vat: i < 8 || i > 43 ? 0.1 : 0.3 }));
  assert.deepEqual(cheapPeriods([...rates, ...rates], at(1), 22), [{ from: at(1), to: at(4) }, { from: at(22), to: at(23) }]);
  assert.deepEqual(cheapPeriods([], at(1), 22), []);
});
test('the year can start in any month', () => {
  assert.equal(+yearStart(4, new Date(2026, 1, 5)), +new Date(2025, 3, 1));
  assert.equal(+yearStart(4, new Date(2026, 3, 1)), +new Date(2026, 3, 1));
});
