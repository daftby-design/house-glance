// What solar, the battery and the car charger are worth. All estimates, worked out hour by hour from Home Assistant's own history.
const HOUR = 36e5;
export const dayStart = (now = new Date()) => new Date(now.getFullYear(), now.getMonth(), now.getDate());
export const yearStart = (month, now = new Date()) => new Date(now.getFullYear() - (now.getMonth() + 1 < month ? 1 : 0), month - 1, 1);
const blank = () => ({ solar: 0, solarWorth: 0, out: 0, home: 0, sold: 0, hours: 0 });
const LIMIT = 100; // kWh in an hour: anything above is a meter glitch, not energy

// rows: { [hour start]: { solar, home, exported, charged, discharged, charged_from_grid, buy, sell } }
// Solar counts at that hour's export price. Each unit out of the battery counts at that hour's import price, or the export
// price if it was sold, less the average cost of putting a unit in. Hours with a missing price or a broken reading are left out.
export function batteryMoney(rows, today) {
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const r = { today: blank(), yesterday: blank(), day: +today, perUnit: null };
  let cost = 0;
  let out = 0;
  for (const t in rows) {
    const h = rows[t];
    if (h.buy == null || h.sell == null) continue;
    const v = (k) => h[k] ?? 0;
    if (['solar', 'home', 'exported', 'charged', 'discharged', 'charged_from_grid'].some((k) => v(k) < 0 || v(k) > LIMIT)) continue;
    const spare = Math.max(0, v('solar') - v('home'));
    const sold = Math.min(v('discharged'), Math.max(0, v('exported') - spare));
    const grid = Math.min(v('charged'), v('charged_from_grid'));
    if (+t < +today) {
      cost += grid * h.buy + (v('charged') - grid) * h.sell;
      out += v('discharged');
    }
    const o = +t >= +today ? r.today : +t >= +yesterday ? r.yesterday : null;
    if (!o) continue;
    o.hours++;
    o.solar += v('solar');
    o.solarWorth += v('solar') * h.sell;
    o.out += v('discharged');
    o.home += (v('discharged') - sold) * h.buy;
    o.sold += sold * h.sell;
  }
  if (out > 5) r.perUnit = cost / out;
  return r;
}
export const saved = (day, perUnit) => (perUnit == null ? null : day.home + day.sold - day.out * perUnit);

const ask = (hass, start, ids, period, types, end) =>
  hass.callWS({ type: 'recorder/statistics_during_period', start_time: new Date(start).toISOString(), ...(end ? { end_time: new Date(end).toISOString() } : {}), statistic_ids: ids, period, types });

export async function fetchBattery(hass, config) {
  const { battery, energy } = config;
  if (!battery?.totals || !energy.import_price || !energy.export_price) return null;
  const today = dayStart();
  const start = new Date(today);
  start.setDate(start.getDate() - 8);
  const ids = { ...battery.totals, buy: energy.import_price, sell: energy.export_price };
  const data = await ask(hass, start, Object.values(ids), 'hour', ['mean', 'change']);
  const rows = {};
  for (const k in ids) {
    const price = k === 'buy' || k === 'sell';
    for (const p of data[ids[k]] || []) (rows[+new Date(p.start)] ??= {})[k] = price ? (p.mean == null ? null : p.mean * energy.price_scale) : p.change;
  }
  return batteryMoney(rows, today);
}

// kWh and cost since a date. days: finished days or hours from the charger's own meter; extra: what it has added since
export async function fetchCar(hass, config, finished) {
  const { ev, energy } = config;
  if (!ev?.total) return null;
  const from = yearStart(energy.year_starts);
  const days = ((await ask(hass, from, [ev.total], 'day', ['change', 'state']))[ev.total] || []).map((p) => ({ at: +new Date(p.start), kwh: Math.max(0, p.change || 0), meter: p.state }));
  const months = [...new Set(days.filter((d) => d.kwh > 0.005).map((d) => +new Date(new Date(d.at).getFullYear(), new Date(d.at).getMonth(), 1)))];
  const costs = [];
  for (const m of energy.import_price ? months : []) {
    if (!finished[m]) {
      const end = new Date(m);
      end.setMonth(end.getMonth() + 1);
      const data = await ask(hass, m, [ev.total, energy.import_price], 'hour', ['change', 'mean'], end);
      const month = carCost(data[ev.total] || [], data[energy.import_price] || [], energy.price_scale);
      if (+end > Date.now() - 2 * HOUR) {
        costs.push({ at: m, cost: month });
        continue;
      }
      finished[m] = { at: m, cost: month };
    }
    costs.push(finished[m]);
  }
  return { days, costs, priced: !!energy.import_price };
}

export function carCost(energy, prices, scale = 1) {
  const at = new Map(prices.filter((p) => p.mean != null).map((p) => [+new Date(p.start), p.mean * scale]));
  const usual = at.size ? [...at.values()].reduce((a, b) => a + b, 0) / at.size : null;
  let cost = 0;
  for (const p of energy) {
    if (!(p.change > 0)) continue;
    const price = at.get(+new Date(p.start)) ?? usual;
    if (price == null) return null;
    cost += p.change * price;
  }
  return cost;
}

export function carSince(car, from, meter, price) {
  if (!car) return { kwh: null, cost: null };
  const last = car.days.at(-1);
  const extra = last && meter != null && last.meter != null ? Math.max(0, meter - last.meter) : 0;
  const kwh = car.days.reduce((a, d) => (d.at >= +from ? a + d.kwh : a), extra);
  const known = car.priced && car.costs.every((c) => c.cost != null) && (extra < 0.005 || price != null);
  return { kwh, cost: known ? car.costs.reduce((a, c) => (c.at >= +from ? a + c.cost : a), extra * (price || 0)) : null };
}

// Half-hour or hourly prices published ahead of time, joined into the cheap stretches between now and the limit.
// Cheap: under three quarters of the middle price of the periods on show
export function cheapPeriods(rates, now, hours) {
  const end = now + hours * HOUR;
  const seen = new Set();
  const all = rates
    .map((r) => ({ from: +new Date(r.start), to: +new Date(r.end), price: +(r.value_inc_vat ?? r.value ?? r.price) }))
    .filter((r) => Number.isFinite(r.price) && r.to > r.from && !seen.has(r.from) && seen.add(r.from))
    .sort((a, b) => a.from - b.from);
  if (!all.length) return [];
  const sorted = all.map((r) => r.price).sort((a, b) => a - b);
  const middle = sorted[Math.floor(sorted.length / 2)];
  const out = [];
  for (const r of all) {
    if (r.price >= middle * 0.75 || r.to <= now || r.from >= end) continue;
    const from = Math.max(now, r.from);
    const to = Math.min(end, r.to);
    if (out.length && from - out.at(-1).to < 6e4) out.at(-1).to = to;
    else out.push({ from, to });
  }
  return out;
}
