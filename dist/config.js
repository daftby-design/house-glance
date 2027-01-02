// Reads the card's settings, fills in what was left out, and gives every part an id.
// Problems are collected and reported together, in words, with the place they are in.
import { parse } from './words.js';

const ENTITY = /^[a-z0-9_]+\.[a-z0-9_]+$/;
const SIDES = ['front', 'back', 'left', 'right'];
export const DEVICE_TYPES = ['light', 'tv', 'speaker', 'vacuum', 'appliance', 'humidifier', 'plug', 'button'];
export const MODELS = ['tv', 'speaker', 'vacuum', 'dryer', 'dehumidifier', 'fridge', 'fly_zapper', 'air_freshener', 'blanket', 'computer', 'plug'];
export const FURNITURE = ['units', 'bed', 'sofa', 'table', 'bath', 'basin', 'rug', 'stairs'];
const MODEL_FOR = { tv: 'tv', speaker: 'speaker', vacuum: 'vacuum', appliance: 'dryer', humidifier: 'dehumidifier', plug: 'plug', button: 'computer' };

// a front door and a few windows, for a building whose settings don't mention any
function plainOpenings(b, storeys) {
  const wide = Array.isArray(b.size) && b.size[0] > 0 ? b.size[0] : 0;
  const n = Math.max(1, Math.round(wide / 3));
  return storeys.flatMap((_, storey) => ['front', 'back'].flatMap((side) => Array.from({ length: n }, (x, i) => ({ type: 'window', side, storey, along: ((i + 0.5) * wide) / n, width: Math.min(1.5, (wide / n) * 0.55) })).map((o, i) => (side === 'front' && !storey && i === n >> 1 && n > 1 ? { ...o, type: 'door', width: 0.95 } : o))));
}

export function readConfig(raw) {
  const bad = [];
  const say = (where, what) => bad.push(`${where}: ${what}`);
  const obj = (v, where) => {
    if (v == null) return null;
    if (typeof v === 'object' && !Array.isArray(v)) return v;
    say(where, 'should be a group of settings');
    return null;
  };
  const list = (v, where) => {
    if (v == null) return [];
    if (Array.isArray(v)) return v;
    say(where, 'should be a list');
    return [];
  };
  const entity = (v, where, must) => {
    if (v == null) {
      if (must) say(where, 'is missing');
      return null;
    }
    if (typeof v === 'string' && ENTITY.test(v)) return v;
    say(where, `"${v}" isn't an entity id, such as sensor.kitchen_temperature`);
    return null;
  };
  const entities = (v, where) => (v == null ? [] : (Array.isArray(v) ? v : [v]).map((e, i) => entity(e, `${where}[${i}]`)).filter(Boolean));
  const num = (v, or, where) => {
    if (v == null) return or;
    if (Number.isFinite(+v) && v !== '') return +v;
    say(where, `"${v}" isn't a number`);
    return or;
  };
  const pair = (v, or, where, positive) => {
    if (v == null) {
      if (!or) say(where, 'is missing. It needs two numbers, such as [4, 3]');
      return or || [1, 1];
    }
    if (Array.isArray(v) && v.length === 2 && v.every((x) => Number.isFinite(x) && (!positive || x > 0))) return v;
    say(where, `needs two ${positive ? 'numbers above 0' : 'numbers'}, such as [4, 3]`);
    return or || [1, 1];
  };
  const oneOf = (v, options, or, where) => {
    if (v == null) return or;
    if (options.includes(v)) return v;
    say(where, `"${v}" isn't one of: ${options.join(', ')}`);
    return or;
  };
  const words = (v, where) =>
    (v == null ? [] : Array.isArray(v) ? v : [v]).flatMap((t, i) => {
      try {
        return [parse(String(t))];
      } catch (e) {
        say(`${where}[${i}]`, e.message);
        return [];
      }
    });

  const c = obj(raw, 'card') || {};
  const items = new Map(); // everything that can be tapped, by id
  const rooms = new Map();
  const item = (id, x) => {
    items.set(id, x);
    x.id = id;
    return x;
  };

  const roofOf = (r, where) => {
    const o = typeof r === 'string' ? { type: r } : obj(r, where) || {};
    return {
      type: oneOf(o.type, ['gable', 'hip', 'flat', 'none'], 'gable', `${where}.type`),
      height: num(o.height, 2.4, `${where}.height`),
      ridge: oneOf(o.ridge, ['across', 'back'], 'across', `${where}.ridge`),
      overhang: num(o.overhang, 0.35, `${where}.overhang`),
    };
  };

  const areaRooms = (a, where, building, area) => {
    const all = list(a.rooms, `${where}.rooms`);
    if (!all.length) say(`${where}.rooms`, 'needs at least one room');
    return all.map((r0, i) => {
      const w = `${where}.rooms[${i}]`;
      const r = obj(r0, w) || {};
      const room = {
        id: `${area.id}r${i}`,
        name: String(r.name ?? `Room ${i + 1}`),
        temperature: entity(r.temperature, `${w}.temperature`),
        climate: entity(r.climate, `${w}.climate`),
        at: r.at == null ? null : pair(r.at, null, `${w}.at`),
        size: r.at == null ? null : pair(r.size, null, `${w}.size`, true),
        building,
        area,
        inside: null,
      };
      if (r.inside != null) room.inside = insideOf(obj(r.inside, `${w}.inside`) || {}, `${w}.inside`, room);
      rooms.set(room.id, room);
      return room;
    });
  };

  const placed = (o, w) => ({
    wall: oneOf(o.wall, ['back', 'left', 'right'], o.at ? null : 'back', `${w}.wall`),
    at: o.at == null ? null : pair(o.at, null, `${w}.at`),
    along: o.along == null ? null : num(o.along, 0, `${w}.along`),
    height: o.height == null ? null : num(o.height, 0, `${w}.height`),
    turn: num(o.turn, 0, `${w}.turn`),
  });

  const insideOf = (o, where, room) => ({
    size: pair(o.size, [4.4, 4], `${where}.size`, true),
    floor: oneOf(o.floor, ['wood', 'tiles'], 'wood', `${where}.floor`),
    openings: list(o.openings, `${where}.openings`).map((p0, i) => {
      const w = `${where}.openings[${i}]`;
      const p = obj(p0, w) || {};
      return {
        type: oneOf(p.type, ['door', 'window', 'glass_door'], 'window', `${w}.type`),
        wall: oneOf(p.wall, ['back', 'left', 'right'], 'back', `${w}.wall`),
        along: num(p.along, 1, `${w}.along`),
        width: num(p.width, 0.95, `${w}.width`),
      };
    }),
    furniture: list(o.furniture, `${where}.furniture`).map((f0, i) => {
      const w = `${where}.furniture[${i}]`;
      const f = typeof f0 === 'string' ? { type: f0 } : obj(f0, w) || {};
      return { type: oneOf(f.type, FURNITURE, 'table', `${w}.type`), length: num(f.length, null, `${w}.length`), ...placed(f, w) };
    }),
    devices: list(o.devices, `${where}.devices`).map((d0, i) => deviceOf(obj(d0, `${where}.devices[${i}]`) || {}, `${where}.devices[${i}]`, room, i)),
  });

  const deviceOf = (d, w, room, i) => {
    const type = d.type == null ? (say(`${w}.type`, `is missing. It can be: ${DEVICE_TYPES.join(', ')}`), 'plug') : oneOf(d.type, DEVICE_TYPES, 'plug', `${w}.type`);
    const x = {
      kind: 'device',
      type,
      room,
      name: String(d.name ?? type),
      model: oneOf(d.model, MODELS, MODEL_FOR[type], `${w}.model`),
      note: d.note == null ? '' : String(d.note),
      buttons: list(d.buttons, `${w}.buttons`).map((b0, n) => {
        const b = obj(b0, `${w}.buttons[${n}]`) || {};
        if (!ENTITY.test(b.action || '')) say(`${w}.buttons[${n}].action`, 'should be an action, such as vacuum.send_command');
        return { name: String(b.name ?? 'Run'), action: String(b.action ?? ''), data: obj(b.data, `${w}.buttons[${n}].data`) || {} };
      }),
      selects: list(d.selects, `${w}.selects`).map((s0, n) => {
        const s = typeof s0 === 'string' ? { entity: s0 } : obj(s0, `${w}.selects[${n}]`) || {};
        return { entity: entity(s.entity, `${w}.selects[${n}].entity`, true), name: s.name == null ? null : String(s.name) };
      }),
      ...placed(d, w),
    };
    const ent = (k, must) => (x[k] = entity(d[k], `${w}.${k}`, must));
    if (type === 'light') {
      x.fixture = oneOf(d.fixture, ['wall', 'ceiling', 'floor'], 'ceiling', `${w}.fixture`);
      const all = list(d.lights ?? (d.entity ? [{ entity: d.entity, name: x.name }] : null), `${w}.lights`);
      if (!all.length) say(w, 'needs "entity", or a list called "lights"');
      x.lights = all.map((l0, n) => {
        const l = typeof l0 === 'string' ? { entity: l0 } : obj(l0, `${w}.lights[${n}]`) || {};
        return { entity: entity(l.entity, `${w}.lights[${n}].entity`, true), name: String(l.name ?? `Light ${n + 1}`), ...placed({ wall: d.wall, ...l }, `${w}.lights[${n}]`) };
      });
    } else if (type === 'tv') {
      ent('media_player');
      ent('remote');
      if (!x.media_player && !x.remote) say(w, 'needs "media_player", "remote" or both');
      x.remote_device = d.remote_device == null ? null : String(d.remote_device);
      x.keys = d.keys === false ? null : { up: 'DirectionUp', down: 'DirectionDown', left: 'DirectionLeft', right: 'DirectionRight', ok: 'OK', back: 'Back', home: 'Home', play: 'Play', pause: 'Pause', volume_up: 'VolumeUp', volume_down: 'VolumeDown', mute: 'Mute', ...obj(d.keys, `${w}.keys`) };
      x.commands = list(d.commands, `${w}.commands`).map((q, n) => ({ name: String(q?.name ?? q?.command ?? ''), command: q?.command == null ? (say(`${w}.commands[${n}].command`, 'is missing'), '') : String(q.command) }));
    } else {
      ent('entity', type !== 'appliance');
      if (type === 'plug') ent('power');
      if (type === 'vacuum') ['battery', 'bin_full'].forEach((k) => ent(k));
      if (type === 'humidifier') ['problem', 'tank'].forEach((k) => ent(k));
      if (type === 'appliance') {
        ent('status', true);
        ['start', 'pause', 'remaining', 'door', 'remote_control', 'delay'].forEach((k) => ent(k));
        const s = obj(d.states, `${w}.states`) || {};
        x.states = Object.fromEntries(
          Object.entries({ running: ['running', 'run', 'on', 'ending'], paused: ['pause', 'paused'], waiting: ['scheduled', 'delayedstart', 'delay'], problem: ['error', 'fault'] }).map(([k, v]) => [k, (s[k] == null ? v : [].concat(s[k])).map((q) => String(q).toLowerCase())]),
        );
      }
    }
    return item(`${room.id}d${i}`, x);
  };

  const people = (g0, w) => {
    const g = obj(g0, w);
    if (!g) return null;
    return {
      staying: entity(g.staying, `${w}.staying`, true),
      out: entity(g.out, `${w}.out`),
      arrived: entity(g.arrived, `${w}.arrived`),
      next_arrival: entity(g.next_arrival, `${w}.next_arrival`),
      note: g.note == null ? '' : String(g.note),
    };
  };

  const amount = (v, w) => {
    const o = typeof v === 'string' ? { add: [v] } : obj(v, w) || {};
    return { add: entities(o.add, `${w}.add`), subtract: entities(o.subtract, `${w}.subtract`) };
  };

  const buildings = list(c.buildings, 'buildings').map((b0, i) => {
    const w = `buildings[${i}]`;
    const b = obj(b0, w) || {};
    const storeys = b.storeys == null ? [2.8, 2.7] : list(b.storeys, `${w}.storeys`).map((h, n) => num(h, 2.7, `${w}.storeys[${n}]`));
    const id = `b${i}`;
    const out = {
      id,
      name: String(b.name ?? `Building ${i + 1}`),
      at: pair(b.at, i ? null : [0, 0], `${w}.at`),
      size: pair(b.size, null, `${w}.size`, true),
      storeys,
      height: storeys.reduce((a, h) => a + h, 0),
      walls: oneOf(b.walls, ['render', 'painted_brick', 'brick'], 'render', `${w}.walls`),
      roof: roofOf(b.roof, `${w}.roof`),
      parts: list(b.parts, `${w}.parts`).map((p0, n) => {
        const q = `${w}.parts[${n}]`;
        const p = obj(p0, q) || {};
        return { shape: oneOf(p.shape, ['box', 'bay', 'glass'], 'box', `${q}.shape`), at: pair(p.at, null, `${q}.at`), size: pair(p.size, null, `${q}.size`, true), height: num(p.height, storeys[0], `${q}.height`), roof: roofOf(p.roof ?? 'flat', `${q}.roof`) };
      }),
      openings: (b.openings == null ? plainOpenings(b, storeys) : list(b.openings, `${w}.openings`)).map((o0, n) => {
        const q = `${w}.openings[${n}]`;
        const o = obj(o0, q) || {};
        const type = oneOf(o.type, ['window', 'door'], 'window', `${q}.type`);
        const storey = num(o.storey, 0, `${q}.storey`);
        if (!(storey in storeys)) say(`${q}.storey`, `there is no storey ${storey}. The ground floor is 0`);
        return { type, side: oneOf(o.side, SIDES, 'front', `${q}.side`), storey: storey in storeys ? storey : 0, along: num(o.along, 1, `${q}.along`), width: num(o.width, type === 'door' ? 0.95 : 1.2, `${q}.width`), out: num(o.out, 0, `${q}.out`) };
      }),
      chimneys: list(b.chimneys, `${w}.chimneys`).map((p, n) => pair(p, null, `${w}.chimneys[${n}]`)),
      people: entities(b.people, `${w}.people`),
      guests: people(b.guests, `${w}.guests`),
      off_when: null,
      areas: [],
      hot_water: null,
      solar: null,
      costs: [],
    };
    const off = obj(b.off_when, `${w}.off_when`);
    if (off) out.off_when = { entity: entity(off.entity, `${w}.off_when.entity`, true), text: String(off.text ?? 'Off for summer') };
    const areas = list(b.areas, `${w}.areas`);
    if (!areas.length) say(`${w}.areas`, 'needs at least one area, such as Upstairs');
    out.areas = areas.map((a0, n) => {
      const q = `${w}.areas[${n}]`;
      const a = obj(a0, q) || {};
      const storey = num(a.storey, 0, `${q}.storey`);
      if (!(storey in storeys)) say(`${q}.storey`, `there is no storey ${storey}. The ground floor is 0`);
      const area = item(`${id}a${n}`, { kind: 'area', building: out, name: String(a.name ?? `Area ${n + 1}`), storey: storey in storeys ? storey : 0, at: pair(a.at, [0, 0], `${q}.at`), size: pair(a.size, a.at ? null : out.size, `${q}.size`, true), text: words(a.text, `${q}.text`), arrival: a.arrival == null ? null : typeof a.arrival === 'number' ? a.arrival : entity(a.arrival, `${q}.arrival`), schedule: null, rooms: [] });
      const s = obj(a.schedule, `${q}.schedule`);
      if (s)
        area.schedule = {
          target: entity(s.target, `${q}.schedule.target`, true),
          starts_early: num(s.starts_early, 0, `${q}.schedule.starts_early`) / 60,
          periods: list(s.periods, `${q}.schedule.periods`).map((p, m) => ({ on: entity(p?.on, `${q}.schedule.periods[${m}].on`), from: entity(p?.from, `${q}.schedule.periods[${m}].from`, true), to: entity(p?.to, `${q}.schedule.periods[${m}].to`, true) })),
        };
      area.rooms = areaRooms(a, q, out, area);
      return area;
    });
    const h = obj(b.hot_water, `${w}.hot_water`);
    if (h) {
      const levels = h.levels ?? [35, 45, 55];
      if (!Array.isArray(levels) || levels.length !== 3 || !levels.every((x, n) => Number.isFinite(x) && (!n || x > levels[n - 1]))) say(`${w}.hot_water.levels`, 'needs three rising temperatures: where Low, Enough and Plenty begin');
      out.hot_water = item(`${id}hw`, { kind: 'water', building: out, name: String(h.name ?? 'Hot water'), temperature: entity(h.temperature, `${w}.hot_water.temperature`, true), at: pair(h.at, [out.size[0] / 2, out.size[1] / 2], `${w}.hot_water.at`), storey: num(h.storey, 0, `${w}.hot_water.storey`), levels, full_at: num(h.full_at, 60, `${w}.hot_water.full_at`), heating: entities(h.heating, `${w}.hot_water.heating`), text: words(h.text, `${w}.hot_water.text`), arrival: h.arrival == null ? null : typeof h.arrival === 'number' ? h.arrival : entity(h.arrival, `${w}.hot_water.arrival`) });
    }
    const s = obj(b.solar, `${w}.solar`);
    if (s) {
      const [rows, columns] = pair(s.panels, [2, 4], `${w}.solar.panels`, true);
      out.solar = item(`${id}pv`, { kind: 'solar', building: out, name: String(s.name ?? 'Solar'), power: entity(s.power, `${w}.solar.power`, true), energy_today: entity(s.energy_today, `${w}.solar.energy_today`), energy_total: entity(s.energy_total, `${w}.solar.energy_total`), rows: Math.min(8, Math.round(rows)), columns: Math.min(20, Math.round(columns)), at: s.at == null ? null : pair(s.at, null, `${w}.solar.at`), slope: oneOf(s.slope, ['front', 'back'], 'front', `${w}.solar.slope`) });
    }
    out.costs = list(b.costs, `${w}.costs`).map((k0, n) => {
      const q = `${w}.costs[${n}]`;
      const k = obj(k0, q) || {};
      const line = (t0, at) => {
        const t = obj(t0, at) || {};
        const v = amount(t.value, `${at}.value`);
        if (!v.add.length) say(`${at}.value`, 'needs an entity, or "add" with a list of them');
        return { name: String(t.name ?? ''), value: v, note: String(t.note ?? ''), money: t.money !== false };
      };
      return { title: String(k.title ?? 'Costs'), tiles: list(k.tiles, `${q}.tiles`).map((t, m) => line(t, `${q}.tiles[${m}]`)), rows: list(k.rows, `${q}.rows`).map((t, m) => line(t, `${q}.rows[${m}]`)), stays: entity(k.stays, `${q}.stays`), note: String(k.note ?? '') };
    });
    return out;
  });
  if (!buildings.length) say('buildings', 'needs at least one building');

  const e = obj(c.energy, 'energy') || {};
  const energy = { import_price: entity(e.import_price, 'energy.import_price'), export_price: entity(e.export_price, 'energy.export_price'), price_scale: num(e.price_scale, 1, 'energy.price_scale'), price_events: entities(e.price_events, 'energy.price_events'), year_starts: num(e.year_starts, 1, 'energy.year_starts') };
  if (energy.year_starts < 1 || energy.year_starts > 12) say('energy.year_starts', 'should be a month from 1 to 12');

  const bt = obj(c.battery, 'battery');
  let battery = null;
  if (bt) {
    const g = (k, must) => entity(bt[k], `battery.${k}`, must);
    const t = obj(bt.totals, 'battery.totals');
    battery = item('battery', { kind: 'battery', name: String(bt.name ?? 'Battery'), at: pair(bt.at, null, 'battery.at'), charge: g('charge', true), power: g('power'), charge_power: g('charge_power'), discharge_power: g('discharge_power'), home_power: g('home_power'), full_at: g('full_at'), totals: null });
    if (t) battery.totals = Object.fromEntries(['charged', 'discharged', 'solar', 'home', 'exported', 'charged_from_grid'].map((k) => [k, entity(t[k], `battery.totals.${k}`, true)]));
  }

  const v = obj(c.ev_charger, 'ev_charger');
  let ev = null;
  if (v) {
    const s = obj(v.states, 'ev_charger.states') || {};
    ev = item('ev', { kind: 'ev', name: String(v.name ?? 'EV'), at: pair(v.at, null, 'ev_charger.at'), status: entity(v.status, 'ev_charger.status', true), power: entity(v.power, 'ev_charger.power'), session: entity(v.session, 'ev_charger.session'), total: entity(v.total, 'ev_charger.total'), paid_this_month: entity(v.paid_this_month, 'ev_charger.paid_this_month'), paid_this_year: entity(v.paid_this_year, 'ev_charger.paid_this_year') });
    ev.states = Object.fromEntries(Object.entries({ ready: ['idle', 'ready', 'available', 'disconnected', 'awaiting_start'], connected: ['connected', 'awaiting_authorization', 'preparing'], charging: ['charging'], finished: ['finished', 'completed'], error: ['error', 'fault', 'faulted'] }).map(([k, d]) => [k, (s[k] == null ? d : [].concat(s[k])).map((q) => String(q).toLowerCase())]));
  }

  const cameras = list(c.cameras, 'cameras').map((k0, i) => {
    const w = `cameras[${i}]`;
    const k = obj(k0, w) || {};
    return item(`cam${i}`, { kind: 'camera', name: String(k.name ?? `Camera ${i + 1}`), entity: entity(k.entity, `${w}.entity`, true), at: pair(k.at, null, `${w}.at`), height: num(k.height, 2.6, `${w}.height`), facing: num(k.facing, 0, `${w}.facing`), post: !!k.post });
  });

  // the sky. Without any settings it follows the sun; weather: false leaves the page white
  const wx = typeof c.weather === 'string' ? { entity: c.weather } : c.weather === false ? {} : obj(c.weather, 'weather') || {};
  const outside = { sky: c.weather !== false, weather: entity(wx.entity, 'weather.entity'), cloud: entity(wx.cloud, 'weather.cloud'), temperature: entity(wx.temperature, 'weather.temperature') };

  const gd = obj(c.garden, 'garden') || {};
  const line = (x0, w, height) => {
    const x = obj(x0, w) || {};
    return { from: pair(x.from, null, `${w}.from`), to: pair(x.to, null, `${w}.to`), height: num(x.height, height, `${w}.height`) };
  };
  const patch = (x0, w) => {
    const x = obj(x0, w) || {};
    return { at: pair(x.at, null, `${w}.at`), size: pair(x.size, null, `${w}.size`, true) };
  };
  const each = (k, f) => list(gd[k], `garden.${k}`).map((x, i) => f(x, `garden.${k}[${i}]`));
  const garden = {
    paving: gd.paving == null ? frontDrive(buildings) : each('paving', patch),
    road: gd.road == null ? null : num(gd.road, 7, 'garden.road'),
    walls: each('walls', (x, w) => ({ ...line(x, w, 0.6), material: oneOf(x?.material, ['render', 'brick', 'stone'], 'render', `${w}.material`) })),
    hedges: each('hedges', (x, w) => line(x, w, 1)),
    flowers: each('flowers', (x, w) => line(x, w, 0)),
    pots: each('pots', (x, w) => pair(x, null, w)),
    shrubs: each('shrubs', (x, w) => pair(x, null, w)),
    trees: each('trees', (x, w) => pair(x, null, w)),
    sheds: each('sheds', patch),
    seasons: gd.seasons !== false,
    car: null,
  };
  if (garden.trees.length > 5) say('garden.trees', 'can have up to 5 trees, so that phones can keep up');
  const cr = obj(gd.car, 'garden.car');
  if (cr) {
    garden.car = { at: pair(cr.at, null, 'garden.car.at'), turn: num(cr.turn, 0, 'garden.car.turn'), colour: String(cr.colour ?? '#3f6f8c') };
    if (!/^#[0-9a-f]{6}$/i.test(garden.car.colour)) say('garden.car.colour', `"${garden.car.colour}" should look like "#3f6f8c"`);
  }

  const settings = list(c.settings, 'settings').map((s0, i) => {
    const w = `settings[${i}]`;
    const s = obj(s0, w) || {};
    return { title: String(s.title ?? ''), text: words(s.text, `${w}.text`), more: !!s.more, note: String(s.note ?? ''), alerts: list(s.alerts, `${w}.alerts`).map((a, n) => ({ entity: entity(a?.entity, `${w}.alerts[${n}].entity`, true), name: String(a?.name ?? a?.entity ?? '') })) };
  });
  const warnings = list(c.warnings, 'warnings').map((x0, i) => {
    const w = `warnings[${i}]`;
    const x = obj(x0, w) || {};
    const k = Array.isArray(x.when) && x.when.length === 3 ? x.when : (say(`${w}.when`, 'should look like [input_number.low, ">=", input_number.high]'), ['', '>', '']);
    const side = (q, n) => (typeof q === 'number' ? q : entity(q, `${w}.when[${n}]`, true));
    return { left: side(k[0], 0), test: oneOf(k[1], ['>', '>=', '<', '<=', '='], '>', `${w}.when[1]`), right: side(k[2], 2), only_if: entity(x.only_if, `${w}.only_if`), text: words(x.text, `${w}.text`) };
  });

  if (bad.length) throw new Error(`House at a glance can't use these settings:\n${bad.map((b) => `• ${b}`).join('\n')}`);
  return { title: String(c.title ?? 'Home'), buildings, battery, ev, cameras, energy, outside, garden, settings, warnings, items, rooms, watch: findEntities(raw).add('sun.sun') };
}

// paving along the front of every building, for a garden that doesn't say where it is
const frontDrive = (buildings) => {
  if (!buildings.length) return [];
  const x0 = Math.min(...buildings.map((b) => b.at[0])) - 1.2;
  const x1 = Math.max(...buildings.map((b) => b.at[0] + b.size[0])) + 1.2;
  const front = Math.min(...buildings.map((b) => b.at[1]));
  const back = Math.max(...buildings.map((b) => b.at[1]));
  return [{ at: [x0, front - 5], size: [x1 - x0, back - front + 5.1] }];
};

// every entity id mentioned anywhere in the settings, so the page knows which changes matter to it
export function findEntities(raw, found = new Set()) {
  if (typeof raw === 'string') for (const m of raw.matchAll(/[a-z0-9_]+\.[a-z0-9_]+/g)) found.add(m[0]);
  else if (raw && typeof raw === 'object') for (const v of Object.values(raw)) findEntities(v, found);
  return found;
}
