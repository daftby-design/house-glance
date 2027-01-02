// The page: what is being looked at, the readings and controls beside the model, and the settings.
import { readConfig } from './config.js';
import { Home } from './home.js';
import { render, escape } from './words.js';
import * as devices from './devices.js';
import { play } from './camera.js';
import { clamp, clock, hhmm, degrees, watts, kwh, moneyIn, colourOf, css, WATER_WORDS, waterLevel } from './format.js';
import { outsideNow, outdoorReading } from './weather.js';
import { Sky } from './sky.js';
import { fetchBattery, fetchCar, carSince, saved, yearStart, dayStart } from './energy.js';

const $ = (q) => document.querySelector(q);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const wide = () => innerWidth >= 860;
const home = new Home();
const panel = $('#panel');
let config = null;
let view = null; // the 3D model, or null where the browser can't draw it
let page = null; // a building, 'settings' or 'more'
let building = null; // the building last looked at
let selected = null; // an item from config.items
let inside = null; // the room being looked into
let detail = null; // which of the fly-out readings the chart follows
let at = null; // the hour picked on the chart, 0 to 23
let arrival = false; // showing arrival-day targets rather than now
let showQuiet = false; // the alerts that are off are listed
let history = {}; // hourly readings by id
let historyFrom = 0;
let bank = null; // solar and battery money
let car = null;
const carMonths = {};
let stays = {};
let undo = null;
let money = (v) => String(v);
let language = 'en-GB';

// ---- readings
const air = (r) => home.number(r.temperature) ?? home.attr(r.climate, 'current_temperature');
const mean = (list) => {
  const ok = list.filter((v) => v != null);
  return ok.length ? ok.reduce((a, v) => a + v, 0) / ok.length : null;
};
const goalOf = (x) => (typeof x === 'number' ? x : home.number(x));
// a room, area, tank, panel or battery reading, in its own unit
function reading(item) {
  if (at != null) {
    const h = item.kind === 'area' ? mean(item.rooms.map((r) => history[r.id]?.[at])) : history[item.id]?.[at];
    return h ?? null;
  }
  const area = item.kind === 'area' ? item : item.area;
  if (arrival && area?.building === building && area.arrival != null) return goalOf(area.arrival) ?? null;
  if (arrival && item.kind === 'water' && item.arrival != null) return goalOf(item.arrival);
  if (item.kind === 'area') return mean(item.rooms.map(air));
  if (item.kind === 'water') return home.number(item.temperature);
  if (item.kind === 'solar') return home.watts(item.power);
  if (item.kind === 'battery') return home.number(item.charge);
  return air(item);
}
const warmth = (item) => home.celsius(reading(item));
const isWarmth = (item) => !['solar', 'battery'].includes(item.kind);
const show = (item, v = reading(item)) => (v == null ? '–' : item.kind === 'solar' ? watts(v) : item.kind === 'battery' ? `${Math.round(v)}%` : degrees(v, item.kind === 'water' ? 0 : 1));
const find = (id) => config.items.get(id) || config.rooms.get(id);
const waterWords = (hw) => {
  const c = warmth(hw);
  return c == null ? '–' : WATER_WORDS[waterLevel(hw.levels, c)];
};

const flow = () => {
  const b = config.battery;
  if (!b) return null;
  if (b.power) return home.watts(b.power);
  const [i, o] = [home.watts(b.charge_power), home.watts(b.discharge_power)];
  return i == null && o == null ? null : (i || 0) - (o || 0);
};
const flowWords = () => {
  const f = flow();
  return f == null ? '–' : f > 30 ? 'Charging' : f < -30 ? 'Giving power' : 'Resting';
};
const carState = () => {
  const s = home.state(config.ev?.status)?.toLowerCase();
  return s == null ? null : Object.keys(config.ev.states).find((k) => config.ev.states[k].includes(s)) || 'waiting';
};
const carWords = () => {
  const w = home.watts(config.ev.power);
  return { ready: 'Ready', connected: 'Plugged in', charging: w ? watts(w) : 'Charging', finished: 'Finished', error: 'Fault', waiting: 'Waiting' }[carState()] || 'Offline';
};
const price = (e) => {
  const v = home.number(e);
  return v == null ? null : v * config.energy.price_scale;
};
const carUse = (from) => carSince(car, from, home.kwh(config.ev.total), price(config.energy.import_price));

// ---- outside
let sky = null;
let weather = null; // what it is like outside, worked out again every second
let weatherAt = -1e4;
function outside(t, dt) {
  if (t - weatherAt > 1000) {
    weatherAt = t;
    weather = outsideNow(home, config.outside);
    const el = $('#wx');
    const v = outdoorReading(home, config.outside);
    el.hidden = v == null;
    if (v != null) {
      const words = degrees(v, 1).replace(/^-0\.0/, '0.0').replace('-', '−');
      el.firstChild.textContent = words;
      el.setAttribute('aria-label', `${words} outside. ${[weather.words, `${weather.season.name} ${weather.part}`].filter(Boolean).join(', ')}`);
    }
  }
  if (sky) sky.draw(t, dt, weather, { show: !inside && (isPlace(page) || wide()), still: calm.matches });
  return weather;
}

// ---- heating in words
const hourNow = () => new Date().getHours() + new Date().getMinutes() / 60;
function nextWarm(area) {
  const { schedule: s, building: b, rooms } = area;
  if (b.off_when && home.isOn(b.off_when.entity)) return b.off_when.text;
  if (!s) {
    const thermostats = rooms.filter((r) => home.state(r.climate));
    if (!thermostats.length) return '';
    const on = thermostats.filter((r) => home.state(r.climate) !== 'off');
    if (!on.length) return 'Heating off';
    const v = mean(on.map((r) => home.attr(r.climate, 'temperature')));
    const now = on.some((r) => home.attr(r.climate, 'hvac_action') === 'heating');
    return v == null ? (now ? 'Heating' : 'On') : `${now ? 'Heating to' : 'Set to'} ${degrees(v)}`;
  }
  const h = hourNow();
  const goal = degrees(home.number(s.target));
  const all = s.periods.filter((p) => !p.on || home.isOn(p.on)).map((p) => ({ from: home.hours(p.from), to: home.hours(p.to) })).filter((p) => p.from != null && p.to != null).map((p) => ({ ...p, to: p.to <= p.from ? p.to + 24 : p.to })).filter((p) => p.to - p.from < 24);
  if (!all.length) return 'No warm-up set';
  const begin = (p) => p.from - s.starts_early;
  const now = all.find((p) => (h >= begin(p) && h < p.to) || (h + 24 >= begin(p) && h + 24 < p.to));
  if (now) return `${goal} until ${clock(now.to)}`;
  const next = [...all].sort((a, b) => a.from - b.from);
  return `${goal} from ${clock((next.find((p) => begin(p) > h) || next[0]).from)}`;
}
const thermostat = (r) => {
  const s = home.state(r.climate);
  const v = home.attr(r.climate, 'temperature');
  return s === 'off' ? 'Off' : v == null ? '–' : degrees(v);
};
const isWarming = (b) => {
  const all = b.areas.flatMap((a) => a.rooms).filter((r) => home.state(r.climate));
  if (!all.length) return null;
  return all.some((r) => (home.attr(r.climate, 'hvac_action') ?? home.state(r.climate)) === 'heating' || home.attr(r.climate, 'hvac_action') === 'preheating');
};

// ---- guests
const guestState = (b) => (!b.guests || !home.isOn(b.guests.staying) ? null : home.isOn(b.guests.out) ? 'out' : 'in');
function due(b) {
  const s = home.state(b.guests?.next_arrival);
  if (!s) return null;
  const d = new Date(/^\d{4}-\d\d-\d\d \d/.test(s) ? s.replace(' ', 'T') : s);
  if (Number.isNaN(+d) || d < new Date()) return null;
  const days = Math.round((dayStart(d) - dayStart()) / 864e5);
  return `${days === 0 ? 'today' : days === 1 ? 'tomorrow' : days < 7 ? d.toLocaleDateString(language, { weekday: 'long' }) : `on ${d.toLocaleDateString(language, { day: 'numeric', month: 'long' })}`} at ${hhmm(d)}`;
}

// ---- moving about
const setHTML = (el, h) => {
  if (el && el.dataset.h !== h) {
    el.dataset.h = h;
    el.innerHTML = h;
  }
};
const isPlace = (p) => p && typeof p === 'object';
function go(to) {
  const swap = isPlace(page) && isPlace(to) && to !== page;
  const forward = swap && config.buildings.indexOf(to) > config.buildings.indexOf(page);
  if (isPlace(to)) building = to;
  page = to;
  selected = inside = detail = at = null;
  arrival = false;
  closeSheet(false);
  $('#undo').hidden = true;
  $('#app').scrollTop = panel.scrollTop = 0;
  draw();
  panel.classList.remove('swap');
  if (swap) {
    panel.style.setProperty('--from', forward ? '24px' : '-24px');
    void panel.offsetWidth;
    panel.classList.add('swap');
  }
  view?.look(null);
}
function enter(room) {
  inside = room;
  selected = detail = at = null;
  arrival = false;
  $('#undo').hidden = true;
  $('#app').scrollTop = panel.scrollTop = 0;
  draw();
}
function leave() {
  inside = selected = null;
  $('#app').scrollTop = panel.scrollTop = 0;
  draw();
}
function pick(id) {
  const item = config.items.get(id);
  // a tank or panel on another building opens that building first
  if (item.building && item.building !== building) go(item.building);
  selected = selected === item ? null : item;
  at = null;
  detail = selected?.kind === 'area' ? selected.rooms[0] : selected;
  draw();
  view?.look(selected);
  if (!wide() && !inside && !['area', 'solar', 'battery'].includes(selected?.kind)) $('#app').scrollTop = 0;
  if (selected && ['area', 'solar', 'battery'].includes(selected.kind)) setTimeout(() => selected && $('#chart')?.scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' }), 450);
}

// ---- the page as a whole
const chartHTML = '<div class="ch" id="chart" hidden><p><span></span><b></b></p><svg role="img" aria-label="Last 24 hours"></svg></div>';
const lines = (list) => list.map(([a, b]) => `<div class="kv"><span>${escape(a)}</span><b>${escape(b)}</b></div>`).join('');
const tile = (item) => `<button type="button" data-pick="${item.id}" aria-pressed="false"><em>${escape(item.name)}</em><strong></strong><i></i><small></small></button>`;

function draw() {
  const settings = !isPlace(page);
  document.body.classList.toggle('set', settings);
  document.body.classList.toggle('inr', !!inside);
  document.body.classList.toggle('picked', !!selected);
  $('#stage').hidden = settings;
  $('h1').textContent = settings ? (page === 'more' ? 'More' : 'Settings') : (inside?.name ?? building.name);
  const back = $('#back');
  back.hidden = !inside && page !== 'more';
  back.textContent = inside ? building.name : 'Settings';
  const pages = [...config.buildings.map((b, i) => [`b${i}`, b.name, building === b && !settings]), ...(config.settings.length ? [['settings', 'Settings', settings]] : [])];
  $('nav').hidden = pages.length < 2;
  setHTML($('nav'), pages.map(([id, n, on]) => `<button type="button" data-go="${id}"${on ? ' aria-current="page"' : ''}>${escape(n)}</button>`).join(''));
  let h;
  if (settings) h = '<div id="settings"></div>';
  else if (inside) {
    const list = inside.inside.devices;
    h = `<div class="row s dvs n${Math.min(list.length, 6)}">${list.map((d) => `<button type="button" data-pick="${d.id}" aria-pressed="false"><em>${escape(d.name)}</em><small></small></button>`).join('')}</div>${view ? '' : '<div id="plaincard"></div>'}<h2>Heating</h2><div id="heat"></div>`;
  } else {
    const n = building.areas.length;
    h = `<div class="row"${n === 2 ? ' style="grid-template-columns:1fr 1fr"' : ''}>${building.areas.map(tile).join('')}</div>${building.hot_water ? `<div class="row s one" style="margin-top:8px">${tile(building.hot_water)}</div>` : ''}${view ? '' : `<div class="row s dvs n3" style="margin-top:8px">${[building.solar, config.battery, config.ev, ...config.cameras].filter(Boolean).map((i) => `<button type="button" data-pick="${i.id}" aria-pressed="false"><em>${escape(i.name)}</em><small></small></button>`).join('')}</div><div id="plaincard"></div>`}<div id="about" class="say" hidden></div>${chartHTML}<div id="rooms"></div><div id="costs"></div>`;
  }
  panel.innerHTML = h;
  fly();
  refresh();
}

function refresh() {
  if (!config || !home.hass) return;
  const settings = !isPlace(page);
  header(settings);
  if (settings) return drawSettings();
  panel.querySelectorAll('[data-pick]').forEach((b) => {
    const item = config.items.get(b.dataset.pick);
    b.setAttribute('aria-pressed', selected === item);
    const small = b.querySelector('small');
    if (item.kind === 'device') return void (small.textContent = devices.say(item, home));
    if (!b.querySelector('strong')) return void (small.textContent = item.kind === 'ev' ? carWords() : item.kind === 'camera' ? 'Camera' : show(item));
    b.querySelector('strong').textContent = show(item);
    const c = css(colourOf(item.kind === 'water' ? 'water' : 'air', warmth(item)));
    if (item.kind === 'water') {
      const n = warmth(item) == null ? -1 : waterLevel(item.levels, warmth(item));
      b.querySelector('i').style.background = `linear-gradient(90deg,${[0, 1, 2, 3].map((i) => `${i <= n ? c : 'rgba(130,140,155,.32)'} ${i * 25}% calc(${(i + 1) * 25}% - ${i < 3 ? 3 : 0}px),transparent 0 ${(i + 1) * 25}%`).join(',')})`;
      small.textContent = at != null ? `At ${hourAt(at)}` : waterWords(item) + (!arrival && item.heating.some((e) => home.isOn(e)) ? ', heating now' : '');
    } else {
      b.querySelector('i').style.background = c;
      small.textContent = at != null ? `At ${hourAt(at)}` : arrival && item.arrival != null ? 'Ready for guests' : nextWarm(item);
    }
  });
  if (selected) document.querySelectorAll('#fly [data-detail]').forEach((b) => {
    b.setAttribute('aria-pressed', detail?.id === b.dataset.detail);
    b.lastChild.textContent = flyValue(b.dataset.detail);
  });
  if (inside) setHTML($('#heat'), lines([['Now', show(inside)], ...(inside.climate ? [['Set to', thermostat(inside)]] : []), ...(nextWarm(inside.area) ? [[`${inside.area.name}`, nextWarm(inside.area)]] : [])]));
  deviceCard();
  about();
  chart();
  if (!inside) {
    const rooms = selected?.kind === 'area' ? selected.rooms.filter((r) => r.inside) : [];
    setHTML($('#rooms'), rooms.map((r) => `<button type="button" class="next" data-enter="${r.id}"><span>${escape(r.name)}<small>${r.inside.devices.map((d) => escape(d.name)).join(', ')}</small></span></button>`).join(''));
    costs();
  }
}

function header(settings) {
  const g = !settings && !inside && building.guests;
  const sub = $('#sub');
  const who = $('#who');
  const targets = g && (building.areas.some((a) => a.arrival != null) || building.hot_water?.arrival != null);
  $('#guests').hidden = !targets;
  $('#now').setAttribute('aria-pressed', !arrival);
  $('#arrival').setAttribute('aria-pressed', arrival);
  who.hidden = !g || at != null;
  sub.hidden = !who.hidden;
  if (settings) return void (sub.textContent = 'Changes save straight away.');
  if (inside) return void (sub.textContent = '');
  const off = building.off_when && home.isOn(building.off_when.entity);
  const w = isWarming(building);
  const heat = off ? building.off_when.text.toLowerCase() : w == null ? '' : w ? 'heating on' : 'heating resting';
  if (at != null) sub.textContent = `${historyFrom + at < 24 ? 'Yesterday' : 'Today'}, ${hourAt(at)}`;
  else if (g) {
    const s = guestState(building);
    who.className = s || '';
    who.lastChild.textContent = arrival ? (g.arrived && home.isOn(g.arrived) ? 'Guests arrived' : due(building) ? `Due ${due(building)}` : 'No one booked') : [{ in: 'Guests in', out: 'Guests out' }[s] || 'Empty', heat].filter(Boolean).join(', ');
  } else {
    const n = building.people.filter((p) => home.state(p) === 'home').length;
    const t = [building.people.length ? (n === building.people.length ? (n > 1 ? 'Everyone home' : 'Someone home') : n ? 'Someone home' : 'Nobody home') : '', heat].filter(Boolean).join(', ');
    sub.textContent = t && t[0].toUpperCase() + t.slice(1);
  }
}

// ---- the readings that fly out of the model
function flyList(item) {
  if (item.kind === 'area') {
    if (item.rooms.length > 1) return item.rooms.slice(0, 4).map((r) => [r.id, r.name]);
    return [[item.rooms[0].id, 'Now'], ...(item.arrival != null ? [['goal', 'Arrival day']] : item.rooms[0].climate ? [['set', 'Set to']] : [])];
  }
  return {
    water: [[item.id, 'Water'], ['level', 'Hot water']],
    solar: [[item.id, 'Making now'], ...(item.energy_today ? [['made', 'Today']] : []), ...(item.energy_today && bank ? [['worth', 'Worth today']] : [])],
    battery: [[item.id, 'Charge'], ['doing', 'Status'], ...(item.home_power ? [['using', 'Home is using']] : []), ...(item.totals ? [['saved', 'Saved today']] : [])],
    ev: [['car', 'Now'], ...(item.total ? [['used', 'Used this year']] : []), ...(item.total && config.energy.import_price ? [['cost', 'Electricity cost']] : []), ...(item.paid_this_year ? [['paid', 'Drivers paid']] : [])],
  }[item.kind];
}
function flyValue(k) {
  const own = find(k);
  if (own) return show(own);
  const year = () => carUse(yearStart(config.energy.year_starts));
  return {
    set: () => thermostat(selected.rooms[0]),
    goal: () => degrees(goalOf(selected.arrival)),
    level: () => waterWords(selected),
    made: () => kwh(home.kwh(selected.energy_today)),
    worth: () => money(bank?.today.solarWorth),
    using: () => watts(home.watts(config.battery.home_power)),
    doing: flowWords,
    saved: () => (bank && today() ? money(saved(bank.today, bank.perUnit)) : '–'),
    car: carWords,
    used: () => kwh(year().kwh),
    cost: () => money(year().cost),
    paid: () => money(home.number(config.ev.paid_this_year)),
  }[k]();
}
const today = () => bank && bank.day === +dayStart();
const LINE = '<line stroke="#14171c" stroke-width="1.5"/><circle r="3.5" fill="#14171c"/>';
let stopCamera = () => {};
function fly() {
  big(false);
  stopCamera();
  stopCamera = () => {};
  const f = view ? $('#fly') : $('#plaincard');
  if (!f) return;
  f.innerHTML = '';
  if (!selected || (view && (view.inRoom?.room || null) !== inside)) return;
  if (selected.kind === 'device') {
    f.innerHTML = `<svg aria-hidden="true">${LINE}</svg><div class="cv ap"><div class="apc" role="group" aria-label="${escape(selected.name)}"><header><b>${escape(selected.name)}</b><span></span></header><div class="body"></div></div></div>`;
    deviceCard();
  } else if (selected.kind === 'camera') {
    const n = escape(selected.name);
    f.innerHTML = `<svg aria-hidden="true">${LINE}</svg><div class="cv"><button type="button" data-big aria-label="${n} camera, show full screen"><span class="pic"></span><span class="cap"><span>${n}</span><i></i></span></button></div>`;
    stopCamera = play(home, selected, f.querySelector('.pic'), f.querySelector('.cap i'));
  } else if (view) {
    const list = flyList(selected);
    const around = selected.kind === 'battery' || selected.kind === 'ev';
    f.innerHTML = `<svg aria-hidden="true">${LINE.repeat(list.length)}</svg>${list.map(([k, n], i) => `<div class="fo${around ? ' dn' : ''}"><button type="button"${k === 'level' ? ' class="wd"' : ''} data-detail="${k}"${selected.kind === 'area' && find(k) && list.length > 1 ? '' : ' disabled'} style="animation-delay:${0.18 + i * 0.09}s">${escape(n)}<b></b></button></div>`).join('')}`;
  }
}
// each frame the model says where its end of the lines is
function placeFly(item, anchors) {
  const f = $('#fly');
  if (!item || !f.firstChild) return;
  const w = $('#stage').clientWidth;
  const h = $('#stage').clientHeight;
  const line = f.querySelectorAll('line');
  const dot = f.querySelectorAll('circle');
  const draw1 = (i, x1, y1, x2, y2) => {
    if (!line[i]) return;
    for (const [k, v] of Object.entries({ x1, y1, x2, y2 })) line[i].setAttribute(k, v.toFixed(1));
    dot[i].setAttribute('cx', x2.toFixed(1));
    dot[i].setAttribute('cy', y2.toFixed(1));
  };
  const card = f.querySelector('.cv');
  if (card) {
    const [x, y] = anchors(item, 1)[0];
    const [cw, ch] = [card.offsetWidth, card.offsetHeight];
    const top = cardTop(h, ch);
    const left = (w - cw) / 2;
    card.style.transform = `translate(${left.toFixed(1)}px,${top.toFixed(1)}px)`;
    card.style.setProperty('--ox', `${(x - left).toFixed(0)}px`);
    card.style.setProperty('--oy', `${(y - top).toFixed(0)}px`);
    draw1(0, clamp(x, left + 30, left + cw - 30), top + ch - 4, x, Math.max(y, top + ch));
    return;
  }
  const boxes = [...f.querySelectorAll('.fo')];
  const points = anchors(item, boxes.length);
  if (item.kind === 'battery' || item.kind === 'ev') {
    // either side of the thing, so it stays in view
    const out = Math.min(w / 2 - 62, 190);
    const n = boxes.length;
    boxes.forEach((e, i) => {
      const d = item.kind === 'ev' ? [-1, 1, 1, -1][i] : i % 2 ? 1 : -1;
      const row = item.kind === 'ev' ? [0, 0, 1, 1][i] : i >> 1;
      const x = clamp(w / 2 + d * out, e.offsetWidth / 2 + 8, w - e.offsetWidth / 2 - 8);
      const y = Math.max(118, h * 0.36) + row * Math.min(110, h * 0.32) * (n > 2 ? 1 : 0);
      e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`;
      draw1(i, x - d * 40, y, ...points[i]);
    });
    return;
  }
  const n = boxes.length;
  // in a row over the roof, or close above the thing if that is low in the picture
  const highest = Math.min(...points.map((p) => p[1]));
  const top = Math.max(108, Math.min(highest - 60, item.kind === 'area' || item.kind === 'water' ? h * 0.24 : h));
  const gap = clamp(w / n - 8, 100, 170);
  const middle = clamp(points.reduce((a, p) => a + p[0], 0) / n, (gap * n) / 2 + 4, Math.max((gap * n) / 2 + 4, w - (gap * n) / 2 - 4));
  boxes.forEach((e, i) => {
    const half = e.offsetWidth / 2 + 8;
    const x = clamp(middle + (i - (n - 1) / 2) * gap, half, Math.max(half, w - half));
    e.style.transform = `translate(${x.toFixed(1)}px,${top.toFixed(1)}px) translate(-50%,-50%)`;
    draw1(i, x, top + 26, ...points[i]);
  });
}
const cardTop = (h, card) => (inside && !wide() ? Math.max(8, Math.min(86, h - card - 8)) : Math.max(8, Math.min(wide() ? h * 0.12 : 92, h - card - 60)));

function big(on) {
  const b = $('#big');
  const full = b.querySelector('.pic');
  const small = $('.cv .pic');
  if (on && small) {
    full.replaceChildren(...small.childNodes);
    b.hidden = false;
    $('#small').focus();
  } else if (!on && !b.hidden) {
    b.hidden = true;
    if (small) small.replaceChildren(...full.childNodes);
    else full.replaceChildren();
  }
  document.querySelectorAll('.pic video').forEach((v) => v.play().catch(() => {}));
}

// ---- device cards. Left alone while a list is open in one or a level is being dragged
let dragging = null;
const prices = () => config.energy.price_events.flatMap((e) => home.attr(e, 'rates') || []);
function deviceCard() {
  const c = $('.apc');
  if (!c || selected?.kind !== 'device') return;
  c.querySelector('header span').textContent = devices.say(selected, home);
  const body = c.querySelector('.body');
  const busy = body.contains(document.activeElement) && document.activeElement;
  if (dragging || busy?.dataset?.open) return;
  const focus = busy && [busy.dataset.do, busy.dataset.slide, busy.dataset.arg];
  const h = devices.card(selected, home, { prices: prices() });
  if (body.dataset.h === h) return;
  setHTML(body, h);
  if (focus) [...body.querySelectorAll('[data-do],[data-slide]')].find((e) => e.dataset.do === focus[0] && e.dataset.slide === focus[1] && e.dataset.arg === focus[2])?.focus({ preventScroll: true });
}
const press = (el, value) => {
  devices.act(selected, home, el.dataset.do || el.dataset.slide, el.dataset.arg, value);
  refresh();
};
const showLevel = (el, v) => {
  const max = +(el.dataset.max || 100);
  el.style.setProperty('--v', `${(v / max) * 100}%`);
  el.setAttribute('aria-valuenow', v);
  el.classList.toggle('on', v > 0);
  if (el.dataset.max) {
    const b = el.parentNode.querySelector('b');
    b.textContent = v ? `${hhmm(new Date(Date.now() + v * 6e4))}` : 'Straight away';
  } else el.querySelector('b').textContent = `${v}%`;
};
document.addEventListener('pointerdown', (e) => {
  const el = e.target.closest?.('[data-slide]');
  if (!el || !e.isPrimary || el.getAttribute('aria-disabled')) return;
  const r = el.getBoundingClientRect();
  const max = +(el.dataset.max || 100);
  const step = +(el.dataset.step || 1);
  const from = +el.getAttribute('aria-valuenow');
  dragging = { el, from, v: from, gentle: el.dataset.gentle != null, value: (x) => clamp(Math.round((dragging.gentle ? from + ((x - e.clientX) / r.width) * max : ((x - r.left) / r.width) * max) / step) * step, 0, max) };
  el.setPointerCapture(e.pointerId);
  if (!dragging.gentle) showLevel(el, (dragging.v = dragging.value(e.clientX)));
});
document.addEventListener('pointermove', (e) => dragging && showLevel(dragging.el, (dragging.v = dragging.value(e.clientX))));
for (const n of ['pointerup', 'pointercancel'])
  document.addEventListener(n, () => {
    if (!dragging) return;
    const d = dragging;
    dragging = null;
    if (n === 'pointerup' && d.v !== d.from) press(d.el, d.v);
    else refresh();
  });

// ---- what's picked, in words
function about() {
  const el = $('#about');
  if (!el) return;
  const s = selected;
  let h = '';
  const words = (list) => list.map((t) => `<p>${render(t, home, home.preview?.entity)}</p>`).join('');
  if (s?.kind === 'area' || s?.kind === 'water') h = words(s.text);
  else if (s?.kind === 'solar') {
    const y = bank?.yesterday;
    h = `<p>The panels ${s.energy_today ? `have made ${kwh(home.kwh(s.energy_today))} today${today() ? `, worth about ${money(bank.today.solarWorth)}` : ''}` : `are making ${show(s)}`}.${y?.hours > 20 && today() ? ` Yesterday it was ${kwh(y.solar)}, worth ${money(y.solarWorth)}.` : ''}</p>${bank ? '<p class="foot">Worth is an estimate: each hour’s solar at that hour’s export price. Your home uses some of it, so it isn’t what you’re paid.</p>' : ''}`;
  } else if (s?.kind === 'battery') {
    const f = flow();
    const full = new Date(home.state(s.full_at) ?? NaN);
    const t = today() && bank;
    const last = t && t.yesterday.hours > 20 ? saved(t.yesterday, t.perUnit) : null;
    h = `<p>The battery is ${f > 30 ? `charging at ${watts(f)}${full > new Date() ? ` and should be full about ${hhmm(full)}` : ''}` : f < -30 ? `giving ${watts(-f)}` : 'resting'}.${last == null ? '' : ` Yesterday it ${last < 0 ? 'cost' : 'saved'} about ${money(Math.abs(last))}.`}</p>`;
    if (t && t.perUnit != null) h += `<div class="sm">${lines([['Bills avoided today', money(t.today.home)], ['Sold to the grid today', money(t.today.sold)], ['Cost of that charge', money(-t.today.out * t.perUnit)], ['Saved today, about', money(saved(t.today, t.perUnit))]])}</div><p class="foot">An estimate, not a meter reading, up to the last full hour. Each unit used from the battery counts at the price at that hour, less the ${money(t.perUnit)} or so it cost to store over the past week.</p>`;
  } else if (s?.kind === 'ev') {
    const now = carState();
    const session = home.kwh(s.session);
    const m = carUse(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
    const paid = home.number(s.paid_this_month);
    h = `<p>${{ ready: 'The charger is ready. No car is plugged in.', connected: 'A car is plugged in but not charging.', charging: `A car is charging${session == null ? '' : ` and has taken ${kwh(session)} so far`}.`, finished: `The car has finished charging${session == null ? '' : `. It took ${kwh(session)}`}.`, error: 'The charger reports a fault.', waiting: 'The charger is waiting.' }[now] || 'The charger is offline, so these figures may be behind.'}</p>`;
    if (s.total) h += `<p>This month: ${kwh(m.kwh)} used${m.cost == null ? '' : `, ${money(m.cost)} of electricity`}${paid == null ? '' : `, ${money(paid)} from drivers`}.</p>${config.energy.import_price ? '<p class="foot">Electricity is priced at the import price each hour.</p>' : ''}`;
  }
  el.hidden = !h;
  setHTML(el, h);
}

// ---- the last 24 hours
const hourAt = (i) => `${String((historyFrom + i) % 24).padStart(2, '0')}:00`;
function chart() {
  const m = $('#chart');
  if (!m) return;
  const data = detail && ['area', 'water', 'solar', 'battery'].includes(selected?.kind) ? history[detail.id] : null;
  m.hidden = !data;
  if (!data) return;
  const s = m.querySelector('svg');
  if (!s.onpointerdown) {
    const to = (e) => {
      const r = s.getBoundingClientRect();
      arrival = false;
      at = clamp(Math.round(((e.clientX - r.left) / r.width) * 23), 0, 23);
      refresh();
    };
    s.onpointerdown = (e) => (s.setPointerCapture(e.pointerId), to(e));
    s.onpointermove = (e) => e.buttons && to(e);
    s.onpointerup = s.onpointercancel = () => ((at = null), refresh());
  }
  const W = s.clientWidth || 350;
  const H = s.clientHeight || 108;
  const top = Math.max(...data);
  const pad = detail.kind === 'solar' ? 50 : detail.kind === 'battery' ? 5 : 1;
  const lo = Math.min(...data) - pad;
  const hi = top + Math.max(pad, (top - lo) * 0.3);
  const X = (i) => 4 + (i * (W - 8)) / 23;
  const Y = (v) => 6 + ((hi - v) / (hi - lo)) * (H - 30);
  const colour = (v) => css(colourOf(isWarmth(detail) ? (detail.kind === 'water' ? 'water' : 'air') : detail.kind, isWarmth(detail) ? home.celsius(v) : v));
  m.querySelector('span').textContent = detail.name;
  m.querySelector('b').textContent = at != null ? `${hourAt(at)}, ${show(detail, data[at])}` : selected.kind === 'area' ? nextWarm(selected) : selected.kind === 'battery' ? flowWords() : '';
  let g = '';
  for (let i = 0; i < 23; i++) g += `<line x1="${X(i)}" y1="${Y(data[i])}" x2="${X(i + 1)}" y2="${Y(data[i + 1])}" stroke="${colour((data[i] + data[i + 1]) / 2)}" stroke-width="4" stroke-linecap="round"/>`;
  if (at == null) {
    const p = data.indexOf(top);
    g += `<text x="${clamp(X(p), 22, W - 22)}" y="${Y(top) - 8}" text-anchor="middle" font-size="14" font-weight="600" fill="#14171c">${show(detail, top)}</text>`;
  } else g += `<line x1="${X(at)}" x2="${X(at)}" y1="2" y2="${H - 20}" stroke="#14171c" stroke-width="1.5"/><circle cx="${X(at)}" cy="${Y(data[at])}" r="6" fill="#14171c" stroke="#fff" stroke-width="2"/>`;
  g += [[0, hourAt(0), 'start'], [6, hourAt(6), 'middle'], [12, hourAt(12), 'middle'], [18, hourAt(18), 'middle'], [23, 'Now', 'end']].map(([i, t, a]) => `<text x="${X(i)}" y="${H - 3}" text-anchor="${a}" font-size="13" fill="#5b626d">${t}</text>`).join('');
  s.setAttribute('viewBox', `0 0 ${W} ${H}`);
  setHTML(s, g);
}

// ---- costs
function costs() {
  const amount = (v, asMoney) => {
    const a = home.sum(v.add);
    const b = home.sum(v.subtract);
    if (a == null || b == null) return '–';
    return asMoney ? money(a - b) : v.add.length === 1 && !v.subtract.length ? home.say(v.add[0]) : String(+(a - b).toFixed(2));
  };
  setHTML(
    $('#costs'),
    building.costs
      .map((c) => {
        const last = stays[c.stays] || [];
        const most = Math.max(1, ...last.map((x) => x.cost));
        const day = (d) => d.toLocaleDateString(language, { day: 'numeric', month: 'short' });
        return `<h2>${escape(c.title)}</h2>${c.tiles.length ? `<div class="sum" style="grid-template-columns:repeat(${c.tiles.length},1fr)">${c.tiles.map((t) => `<div><span>${escape(t.name)}</span><b>${escape(amount(t.value, t.money))}</b><small>${escape(t.note)}</small></div>`).join('')}</div>` : ''}${lines(c.rows.map((r) => [r.name, amount(r.value, r.money)]))}${last.length ? `<h2>Last ${last.length > 1 ? 'two stays' : 'stay'}</h2>${last.map((x) => `<div class="stay"><span>${escape(`${day(x.from)} to ${day(x.to)}`)}</span><u style="width:${Math.round((x.cost / most) * 100)}%"></u><span style="text-align:right"><b>${money(x.cost)}</b><small>${money(x.cost / x.nights)} a night</small></span></div>`).join('')}` : ''}${c.note ? `<p class="note">${escape(c.note)}</p>` : ''}`;
      })
      .join(''),
  );
}

// ---- settings, in words
function drawSettings() {
  const el = $('#settings');
  if (!el) return;
  const more = page === 'more';
  const list = (all) => all.map((a, i) => `${i && i === all.length - 1 ? ' and ' : i ? ', ' : ''}<button type="button" class="w al${home.isOn(a.entity) ? '' : ' off'}" data-switch="${a.entity}" role="switch" aria-checked="${home.isOn(a.entity)}">${escape(a.name)}</button>`).join('');
  const section = (s) => {
    const on = s.alerts.filter((a) => home.isOn(a.entity));
    const off = s.alerts.filter((a) => !home.isOn(a.entity));
    return `${s.title ? `<h2>${escape(s.title)}</h2>` : ''}${s.text.map((t) => `<p>${render(t, home, home.preview?.entity)}</p>`).join('')}${s.alerts.length ? `<p>${on.length ? `Your phone hears about ${list(on)}.` : 'Your phone stays quiet.'}</p>${off.length ? `<p class="q">It stays quiet about ${showQuiet ? `${list(off)}. <button type="button" class="w" data-quiet>Show fewer</button>` : `<button type="button" class="w" data-quiet>${off.length} other thing${off.length > 1 ? 's' : ''}</button>.`}</p>` : ''}` : ''}${s.note ? `<p class="foot">${escape(s.note)}</p>` : ''}`;
  };
  const compare = { '>': (a, b) => a > b, '>=': (a, b) => a >= b, '<': (a, b) => a < b, '<=': (a, b) => a <= b, '=': (a, b) => a === b };
  const clash = config.warnings.filter((w) => {
    const [a, b] = [home.value(w.left), home.value(w.right)];
    return a != null && b != null && (!w.only_if || home.isOn(w.only_if)) && compare[w.test](a, b);
  });
  const focus = el.contains(document.activeElement) && document.activeElement;
  const key = focus && [focus.dataset.switch, focus.dataset.value];
  setHTML(
    el,
    `<div class="say">${more ? '' : `<p class="foot">Tap anything blue to change it. Words with a dot are switches.</p>${clash.length ? `<div id="clash" role="status"><b>${clash.length > 1 ? 'These settings clash' : 'Two settings clash'}</b>${clash.map((w) => `<span>${w.text.map((t) => render(t, home, null)).join(' ')}</span>`).join('')}</div>` : ''}`}${config.settings.filter((s) => s.more === more).map(section).join('')}${more ? '' : `${config.settings.some((s) => s.more) ? '<button type="button" class="next" data-go="more"><span>More</span></button>' : ''}<button type="button" class="next" data-menu><span>Home Assistant menu<small>Your other dashboards</small></span></button>`}</div>`,
  );
  if (key) [...el.querySelectorAll('.w')].find((b) => b.dataset.switch === key[0] && b.dataset.value === key[1])?.focus({ preventScroll: true });
}

// a change, with a way back
function change(entity, value) {
  const before = home.state(entity);
  if (before === value || before == null) return;
  const time = /^(input_datetime|time)\./.test(entity);
  undo = { entity, value: time ? before.slice(0, 5) : before };
  home.set(entity, value);
  const words = /^(on|off)$/.test(value) ? `${home.name(entity)}: ${value}` : `${home.name(entity)}: ${home.say(entity, before)} to ${home.say(entity, value)}`;
  toast(words, true);
  refresh();
}
let hide;
function toast(words, canUndo) {
  const u = $('#undo');
  u.firstChild.textContent = words;
  u.lastChild.hidden = !canUndo;
  u.hidden = false;
  clearTimeout(hide);
  hide = setTimeout(() => (u.hidden = true), 6000);
}

let opener = null;
function openWheel(entity) {
  const all = home.choices(entity);
  if (!all.length) return;
  const now = home.state(entity);
  const time = /^(input_datetime|time)\./.test(entity);
  const near = time ? all.findIndex((v) => v === clock(Math.round(home.hours(entity) * 4) / 4)) : all.indexOf(now) >= 0 ? all.indexOf(now) : all.reduce((b, v, i) => (Math.abs(v - now) < Math.abs(all[b] - now) ? i : b), 0);
  home.preview = { entity, value: time ? now.slice(0, 5) : now };
  opener = entity;
  $('.wh').hidden = false;
  $('#gs').hidden = true;
  $('#undo').hidden = true;
  const sheet = $('#sheet');
  sheet.querySelector('.top span').textContent = home.name(entity);
  const wheel = $('#wheel');
  wheel.onscroll = null;
  wheel.setAttribute('aria-label', home.name(entity));
  wheel.innerHTML = all.map((v, i) => `<button type="button" tabindex="-1" data-row="${i}">${escape(home.say(entity, v))}</button>`).join('');
  sheet.hidden = false;
  wheel.scrollTop = near * 42;
  refresh();
  requestAnimationFrame(() => {
    let last = near;
    wheel.onscroll = () => {
      const i = clamp(Math.round(wheel.scrollTop / 42), 0, all.length - 1);
      if (i === last || !home.preview) return;
      last = i;
      home.preview.value = all[i];
      refresh();
    };
  });
  const word = document.querySelector(`[data-value="${entity}"]`)?.getBoundingClientRect();
  if (word && word.bottom > innerHeight - 330) {
    panel.style.paddingBottom = '330px';
    (wide() ? panel : $('#app')).scrollBy({ top: word.bottom - innerHeight + 360, behavior: calm.matches ? 'auto' : 'smooth' });
  }
}
function openGuests() {
  opener = 'guests';
  $('.wh').hidden = true;
  $('#gs').hidden = false;
  $('#sheet .top span').textContent = 'Guests';
  $('#sheet').hidden = false;
  drawGuests();
}
function drawGuests() {
  const g = building.guests;
  const sw = (e, on, off) => `<button type="button" class="w v${home.isOn(e) ? '' : ' off'}" data-switch="${e}" role="switch" aria-checked="${home.isOn(e)}">${home.isOn(e) ? on : off}</button>`;
  const s = home.isOn(g.staying);
  setHTML($('#gs'), `<p>${escape(building.name)} is ${sw(g.staying, 'let to guests', 'empty')}.${s && g.out ? ` Right now they’re ${sw(g.out, 'out', 'in')}.` : ''}${!s && g.next_arrival ? (due(building) ? ` The next guests arrive ${escape(due(building))}.` : ' No one is booked.') : ''}</p>${s && g.arrived ? `<p>On arrival day, they ${sw(g.arrived, 'have arrived', 'haven’t arrived yet')}.</p>` : ''}${g.note ? `<p class="foot">${escape(g.note)}</p>` : ''}`);
}
function closeSheet(save) {
  const p = home.preview;
  home.preview = null;
  $('#sheet').hidden = true;
  panel.style.paddingBottom = '';
  if (save && p) change(p.entity, p.value);
  if (opener && opener !== 'guests') document.querySelector(`[data-value="${opener}"]`)?.focus({ preventScroll: true });
  opener = null;
}

// ---- presses
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || !config) return;
  const d = b.dataset;
  if (d.go) go(d.go === 'settings' || d.go === 'more' ? d.go : config.buildings[+d.go.slice(1)]);
  else if (b.id === 'back') inside ? leave() : go('settings');
  else if (d.pick) pick(d.pick);
  else if (d.enter) enter(config.rooms.get(d.enter));
  else if (d.detail) (detail = find(d.detail)), refresh();
  else if (d.do && b.closest('.apc')) press(b);
  else if (d.switch) {
    change(d.switch, home.isOn(d.switch) ? 'off' : 'on');
    if (!$('#gs').hidden && opener === 'guests') drawGuests();
  } else if (d.value) openWheel(d.value);
  else if (d.press) home.press(d.press).then((ok) => ok && toast(`${home.name(d.press)}: sent`));
  else if (d.quiet != null) (showQuiet = !showQuiet), refresh();
  else if (d.menu != null) window.onHouseMenu?.();
  else if (d.big != null) big(true);
  else if (b.id === 'small') big(false);
  else if (d.row) $('#wheel').scrollTo({ top: +d.row * 42, behavior: calm.matches ? 'auto' : 'smooth' });
  else if (b.id === 'cancel' || b.id === 'done') closeSheet(b.id === 'done'), refresh();
  else if (b.id === 'who') openGuests();
  else if (b.id === 'now' || b.id === 'arrival') (arrival = b.id === 'arrival'), (at = null), refresh();
  else if (b.closest('#undo') && undo) {
    home.set(undo.entity, undo.value);
    undo = null;
    $('#undo').hidden = true;
    refresh();
  }
});
document.addEventListener('change', (e) => {
  const s = e.target;
  if (s.tagName !== 'SELECT' || !s.dataset.do) return;
  delete s.dataset.open;
  s.blur();
  press(s, s.value);
});
// a list that is open must not be redrawn under the finger
document.addEventListener('focusin', (e) => e.target.tagName === 'SELECT' && (e.target.dataset.open = 1));
document.addEventListener('focusout', (e) => e.target.tagName === 'SELECT' && delete e.target.dataset.open);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!$('#big').hidden) big(false);
    else if (!$('#sheet').hidden) closeSheet(false), refresh();
    else if (selected) pick(selected.id);
    return;
  }
  const way = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
  const el = e.target.closest?.('[data-slide]');
  if (way && el && !el.getAttribute('aria-disabled')) {
    e.preventDefault();
    press(el, clamp(+el.getAttribute('aria-valuenow') + way * +(el.dataset.step || (el.dataset.gentle != null ? 2 : 5)), 0, +(el.dataset.max || 100)));
  } else if (e.target.id === 'wheel' && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
    e.preventDefault();
    $('#wheel').scrollTop += e.key === 'ArrowDown' ? 42 : -42;
  } else if (e.target.id === 'wheel' && e.key === 'Enter') closeSheet(true), refresh();
});
document.addEventListener('selectstart', (e) => e.preventDefault());
document.addEventListener('visibilitychange', () => {
  if (selected?.kind !== 'camera') return;
  if (document.hidden) stopCamera();
  else fly();
});
addEventListener('resize', () => config && refresh());

// ---- history and money, every ten minutes
async function load() {
  const { hass } = home;
  const now = new Date();
  now.setMinutes(0, 0, 0);
  const start = new Date(+now - 864e5);
  const wanted = new Map();
  for (const r of config.rooms.values()) if (r.temperature) wanted.set(r.id, r.temperature);
  for (const i of config.items.values()) {
    const e = { water: i.temperature, solar: i.power, battery: i.charge }[i.kind];
    if (e) wanted.set(i.id, e);
  }
  const quiet = (what) => (e) => console.warn(`House at a glance: no ${what}`, e);
  const past = hass
    .callWS({ type: 'recorder/statistics_during_period', start_time: start.toISOString(), end_time: now.toISOString(), statistic_ids: [...new Set(wanted.values())], period: 'hour', types: ['mean'] })
    .then((d) => {
      const out = {};
      for (const [id, e] of wanted) {
        const a = Array(24).fill(null);
        for (const p of d[e] || []) {
          const i = Math.round((+new Date(p.start) - start) / 36e5);
          if (i >= 0 && i < 24 && p.mean != null) a[i] = p.mean * (config.items.get(id)?.kind === 'solar' && home.raw(e)?.attributes.unit_of_measurement === 'kW' ? 1000 : 1);
        }
        let last = a.find((v) => v != null);
        if (last != null) out[id] = a.map((v) => (last = v ?? last));
      }
      history = out;
      historyFrom = start.getHours();
    })
    .catch(quiet('history'));
  const sums = fetchBattery(hass, config).then((b) => (bank = b)).catch(quiet('battery money'));
  const charger = fetchCar(hass, config, carMonths).then((c) => (car = c)).catch(quiet('charger history'));
  await Promise.all([past, sums, charger]);
  refresh();
}
// stays kept in a to-do list, one item each: "2026-08-01 to 2026-08-04 · 28.50"
const stayListSeen = {};
async function loadStays() {
  for (const e of new Set(config.buildings.flatMap((b) => b.costs.map((c) => c.stays)).filter(Boolean))) {
    const stamp = home.raw(e)?.last_updated;
    if (!stamp || stamp === stayListSeen[e]) continue;
    stayListSeen[e] = stamp;
    try {
      const d = await home.hass.callWS({ type: 'todo/item/list', entity_id: e });
      stays[e] = d.items
        .map((i) => /(\d{4}-\d\d-\d\d) to (\d{4}-\d\d-\d\d) · \D*([\d.]+)/.exec(i.summary))
        .filter(Boolean)
        .map((m) => ({ from: new Date(`${m[1]}T12:00`), to: new Date(`${m[2]}T12:00`), cost: +m[3] }))
        .map((s) => ({ ...s, nights: Math.max(1, Math.round((s.to - s.from) / 864e5)) }))
        .sort((a, b) => b.to - a.to)
        .slice(0, 2);
    } catch (x) {
      console.warn('House at a glance: no stays', x);
    }
  }
  refresh();
}

// ---- what the model asks for
const ui = {
  get building() { return building; },
  get selected() { return selected; },
  get inside() { return inside; },
  readings() {
    const out = {};
    for (const i of config.items.values()) if (['area', 'water', 'solar', 'battery'].includes(i.kind)) out[i.id] = isWarmth(i) ? warmth(i) : reading(i);
    for (const r of config.rooms.values()) out[r.id] = warmth(r);
    return out;
  },
  says: (id) => (config.items.get(id)?.kind === 'ev' ? carWords() : show(find(id))),
  looks: (d) => devices.look(d, home),
  lit: (e) => ({ on: home.isOn(e), level: (home.attr(e, 'brightness') ?? 255) / 255 }),
  guests: guestState,
  sky: outside,
  batteryFlow: () => flow() ?? 0,
  charger: carState,
  cardTop,
  pick,
  enter,
  leave,
  open: go,
  arrived: () => (fly(), refresh()),
};

// ---- from the card
let seen = {};
let due1 = 0;
let timer;
function start() {
  if (!config || !home.hass) return;
  language = home.hass.locale?.language || 'en-GB';
  money = moneyIn(home.hass.config?.currency || 'GBP', language);
  go(building || config.buildings[0]);
  load();
  loadStays();
  clearInterval(timer);
  let n = 0;
  timer = setInterval(() => (++n % 10 ? refresh() : load()), 6e4);
  import('./house-view.js')
    .then(({ HouseView }) => {
      view?.destroy();
      $('#wait')?.remove();
      sky = config.outside.sky ? new Sky($('#sky'), $('#app'), $('#stage')) : null;
      view = new HouseView($('#cv'), $('#stage'), config, ui);
      view.fly = placeFly;
      view.look(null);
      view.turn = view.goTurn;
      draw();
    })
    .catch((e) => {
      console.error(e);
      view = null;
      sky?.clear();
      const w = $('#wait') || $('#stage').appendChild(Object.assign(document.createElement('div'), { id: 'wait' }));
      document.body.classList.add('plain');
      w.textContent = 'This browser can’t draw the 3D house. The readings are all here.';
      draw();
    });
}
home.onfail = () => {
  toast('That didn’t save. Check the connection and try again.');
  refresh();
};
home.onchange = () => refresh();
window.houseGlance = {
  setConfig(raw) {
    // a canvas can only be given to one renderer, so a changed model starts the page afresh
    if (view) return void location.reload();
    config = readConfig(raw);
    building = null;
    start();
  },
  setHass(hass) {
    const first = !home.hass;
    home.hass = hass;
    if (first) start();
    if (!config) return;
    const changed = [...config.watch].some((e) => hass.states[e] !== seen[e]);
    if (!changed) return;
    seen = Object.fromEntries([...config.watch].map((e) => [e, hass.states[e]]));
    if (!due1)
      due1 = setTimeout(() => {
        due1 = 0;
        refresh();
        loadStays();
      }, 200);
  },
};
