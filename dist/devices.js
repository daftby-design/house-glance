// The cards for devices. Each kind has:
//   say(d, h)   its state in a word or two       look(d, h)  { on, level, fault, moving } for the model
//   card(d, h)  the controls, as HTML            act         what each control does: act[name](d, h, value)
// h is the Home from home.js. Controls carry data-do (the name in act) and data-arg.
import { capital, clamp, clock, hhmm, minutes } from './format.js';
import { cheapPeriods } from './energy.js';
import { escape } from './words.js';

const btn = (label, act, arg = '', { main, off, on, aria } = {}) =>
  `<button type="button" data-do="${act}" data-arg="${escape(arg)}"${main ? ' class="on"' : ''}${off ? ' disabled' : ''}${on == null ? '' : ` aria-pressed="${on}"`}${aria ? ` aria-label="${escape(aria)}"` : ''}>${escape(label)}</button>`;
const row = (...b) => (b.flat().filter(Boolean).length ? `<div class="bs">${b.flat().filter(Boolean).join('')}</div>` : '');
const segment = (name, options, now, act) => (options?.length ? `<div class="seg" role="group" aria-label="${name}">${options.map((o) => btn(capital(String(o).replace(/_/g, ' ')), act, o, { on: o === now })).join('')}</div>` : '');
const pick = (label, act, arg, options, now, off) => `<label>${escape(label)}<select data-do="${act}" data-arg="${escape(arg)}"${off ? ' disabled' : ''}>${options.map(([v, n]) => `<option value="${escape(v)}"${v === now ? ' selected' : ''}>${escape(n)}</option>`).join('')}</select></label>`;
const picks = (list) => (list.length ? `<div class="pk">${list.join('')}</div>` : '');
// a level to drag. A gentle one only moves by as much as you drag, so one tap can never make it loud
const slider = (name, act, arg, v, words, { off, gentle } = {}) =>
  `<div class="sl${v ? ' on' : ''}" role="slider" tabindex="0" data-slide="${act}" data-arg="${escape(arg)}"${gentle ? ' data-gentle' : ''} aria-label="${escape(name)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${v}"${off ? ' aria-disabled="true"' : ''} style="--v:${v}%${gentle ? ';--k:#b9cdf0' : ''}"><i></i><b>${words}</b></div>`;
const hint = (t) => (t ? `<p>${escape(t)}</p>` : '');
const quiet = (d) => `${d.name} isn’t answering right now.`;
const sending = (d, h) => h.state(d.sentTo) === d.sentFrom && d.sentUntil > Date.now();
// remembers what was pressed, so the card can say Sending until the state moves on
const mark = (d, h, entity, ms = 15000) => Object.assign(d, { sentTo: entity, sentFrom: h.state(entity), sentUntil: Date.now() + ms });
const selects = (d, h, off) =>
  d.selects
    .map(({ entity: e, name }) => ({ e, name: name ?? h.name(e), options: h.attr(e, 'options') || [] }))
    .filter((x) => x.options.length > 1)
    .map(({ e, name, options }) => pick(name, 'select', e, options.map((o) => [o, capital(h.words(e, o))]), h.state(e), off));

const level = (h, e) => (h.isOn(e) ? Math.max(1, Math.round((h.attr(e, 'brightness') ?? 255) / 2.55)) : 0);
const dims = (h, e) => h.attr(e, 'supported_color_modes')?.some((m) => m !== 'onoff') ?? h.attr(e, 'brightness') != null;

const light = {
  say(d, h) {
    const on = d.lights.filter((l) => h.isOn(l.entity));
    if (d.lights.every((l) => h.state(l.entity) == null)) return 'Offline';
    return !on.length ? 'Off' : d.lights.length === 1 ? 'On' : on.length === d.lights.length ? 'All on' : on.length === 1 ? `${on[0].name} on` : `${on.length} on`;
  },
  look: (d, h) => ({ on: d.lights.some((l) => h.isOn(l.entity)) }),
  card(d, h) {
    const line = (name, arg, on, v, off, dim) =>
      `<div class="lr"${dim ? '' : ' style="grid-template-columns:1fr"'}><button type="button" role="switch" class="${on ? 'on' : ''}" data-do="toggle" data-arg="${escape(arg)}" aria-checked="${on}"${off ? ' disabled' : ''}>${escape(name)}<small>${off ? 'Offline' : on ? 'On' : 'Off'}</small></button>${dim ? slider(`${name}, brightness`, 'level', arg, v, v ? `${v}%` : 'Brightness', { off }) : ''}</div>`;
    const rows = d.lights.map((l) => line(l.name, l.entity, h.isOn(l.entity), level(h, l.entity), h.state(l.entity) == null, dims(h, l.entity)));
    if (d.lights.length > 1) rows.push(line('All', 'all', light.look(d, h).on, Math.max(...d.lights.map((l) => level(h, l.entity))), d.lights.every((l) => h.state(l.entity) == null), d.lights.some((l) => dims(h, l.entity))));
    return `<div class="lrs">${rows.join('')}</div>`;
  },
  act: {
    toggle(d, h, arg) {
      const which = arg === 'all' ? d.lights.map((l) => l.entity).filter((e) => h.state(e) != null) : [arg];
      const on = !which.some((e) => h.isOn(e));
      which.forEach((e) => h.hold(e, 'state', on ? 'on' : 'off'));
      h.call(`${on ? 'light.turn_on' : 'light.turn_off'}`, { entity_id: which });
    },
    level(d, h, arg, v) {
      const which = arg === 'all' ? d.lights.map((l) => l.entity).filter((e) => h.state(e) != null) : [arg];
      which.forEach((e) => {
        h.hold(e, 'state', v ? 'on' : 'off');
        if (v) h.hold(e, 'brightness', Math.round(v * 2.55));
      });
      h.call(v ? 'light.turn_on' : 'light.turn_off', { entity_id: which, ...(v ? { brightness_pct: v } : {}) });
    },
  },
};

const volume = (h, e) => {
  const v = h.attr(e, 'volume_level');
  return v == null ? null : Math.round(v * 100);
};
const volumeAct = {
  volume(d, h, e, v) {
    h.hold(e, 'volume_level', v / 100);
    h.call('media_player.volume_set', { entity_id: e, volume_level: v / 100 });
  },
  step(d, h, arg) {
    const [e, by] = arg.split(' ');
    const v = volume(h, e);
    if (v != null) volumeAct.volume(d, h, e, clamp(v + +by, 0, 100));
  },
  mute(d, h, e) {
    const m = !h.attr(e, 'is_volume_muted');
    h.hold(e, 'is_volume_muted', m);
    h.call('media_player.volume_mute', { entity_id: e, is_volume_muted: m });
  },
};
const volumeCard = (h, e) => {
  const v = volume(h, e);
  const m = h.attr(e, 'is_volume_muted');
  const off = v == null;
  return `${row(btn('Vol −', 'step', `${e} -2`, { off, aria: 'Volume down' }), btn(m ? 'Unmute' : 'Mute', 'mute', e, { off, main: m }), btn('Vol +', 'step', `${e} 2`, { off, aria: 'Volume up' }))}<div class="lrs">${slider('Volume', 'volume', e, v || 0, off ? '' : `${v}%`, { off, gentle: true })}</div>`;
};
const speaker = {
  say(d, h) {
    const v = volume(h, d.entity);
    return h.state(d.entity) == null ? 'Offline' : h.attr(d.entity, 'is_volume_muted') ? 'Muted' : v == null ? capital(h.words(d.entity, h.state(d.entity))) : `Volume ${v}%`;
  },
  look: (d, h) => ({ on: h.state(d.entity) === 'playing' }),
  card: (d, h) => (h.state(d.entity) == null ? '' : row(btn(h.state(d.entity) === 'playing' ? 'Pause' : 'Play', 'play', '', { main: true }))) + volumeCard(h, d.entity) + hint(h.state(d.entity) == null ? quiet(d) : h.attr(d.entity, 'media_title')),
  act: { ...volumeAct, play: (d, h) => h.call('media_player.media_play_pause', { entity_id: d.entity }) },
};

const tvOn = (d, h) => {
  const s = h.state(d.remote) ?? h.state(d.media_player);
  return s == null ? null : !/^(off|standby)$/.test(s);
};
const tv = {
  say: (d, h) => (sending(d, h) ? 'One moment…' : { true: 'On', false: 'Off', null: 'Offline' }[tvOn(d, h)]),
  look: (d, h) => ({ on: !!tvOn(d, h) }),
  card(d, h) {
    const on = tvOn(d, h);
    if (on == null) return hint(quiet(d));
    const wait = sending(d, h);
    const activities = h.attr(d.remote, 'activity_list') || [];
    const current = h.attr(d.remote, 'current_activity');
    const key = (k, label, aria) => btn(label, 'key', k, { aria, off: !d.keys[k] });
    const power = activities.length
      ? row(activities.map((a) => btn(a, 'activity', a, { main: on && a === current, off: wait })), on && btn('Turn off', 'power', 'off', { off: wait }))
      : row(btn(on ? 'Turn off' : 'Turn on', 'power', on ? 'off' : 'on', { main: !on, off: wait }));
    if (!on || wait) return power;
    if (d.showKeys)
      return `<div class="keys">${key('back', 'Back')}${key('up', '▲', 'Up')}${key('home', 'Home')}${key('left', '◀\uFE0E', 'Left')}${key('ok', 'OK')}${key('right', '▶\uFE0E', 'Right')}${key('play', 'Play')}${key('down', '▼', 'Down')}${key('pause', 'Pause')}</div>${row(btn('Done', 'keys', '', { main: true }))}`;
    const remote = d.remote && d.keys;
    const loud = d.media_player && volume(h, d.media_player) != null ? volumeCard(h, d.media_player) + (remote ? row(btn('Remote', 'keys')) : '') : remote ? row(key('volume_down', 'Vol −', 'Volume down'), key('mute', 'Mute'), key('volume_up', 'Vol +', 'Volume up'), btn('Remote', 'keys')) : '';
    const sources = h.attr(d.media_player, 'source_list') || [];
    return power + loud + picks([sources.length > 1 && pick('Source', 'source', '', sources.map((s) => [s, s]), h.attr(d.media_player, 'source')), d.commands.length && pick('Go to', 'command', '', [['', 'Choose'], ...d.commands.map((c) => [c.command, c.name])], '')].filter(Boolean));
  },
  act: {
    ...volumeAct,
    activity(d, h, a) {
      mark(d, h, d.remote, h.state(d.remote) === 'on' ? 4000 : 25000);
      h.hold(d.remote, 'current_activity', a);
      h.call('remote.turn_on', { entity_id: d.remote, activity: a });
    },
    power(d, h, way) {
      const e = d.remote || d.media_player;
      mark(d, h, e, 25000);
      h.call(`${e.split('.')[0]}.turn_${way}`, { entity_id: e });
    },
    keys: (d) => (d.showKeys = !d.showKeys),
    key: (d, h, k) => tv.act.command(d, h, '', d.keys[k]),
    command: (d, h, arg, c) => c && h.call('remote.send_command', { entity_id: d.remote, command: c, ...(d.remote_device ? { device: d.remote_device } : {}) }),
    source(d, h, arg, s) {
      h.hold(d.media_player, 'source', s);
      h.call('media_player.select_source', { entity_id: d.media_player, source: s });
    },
  },
};

const FEATURE = { pause: 4, stop: 8, home: 16, speed: 32, locate: 512, start: 8192 }; // Home Assistant's own numbers
const vacuum = {
  say(d, h) {
    const s = h.state(d.entity);
    const b = h.number(d.battery) ?? h.attr(d.entity, 'battery_level');
    const w = { cleaning: 'Cleaning', returning: 'Going home', paused: 'Paused', idle: 'Stopped', error: 'Needs help', docked: 'On its dock' }[s];
    return s == null ? 'Offline' : sending(d, h) ? 'Sending…' : (w || capital(s)) + (b == null ? '' : `, ${Math.round(b)}%`);
  },
  look: (d, h) => ({ on: h.state(d.entity) === 'cleaning', moving: h.state(d.entity) === 'cleaning', fault: h.state(d.entity) === 'error' }),
  card(d, h) {
    const s = h.state(d.entity);
    if (s == null) return hint(quiet(d));
    const has = h.attr(d.entity, 'supported_features') ?? 0xffff;
    const off = sending(d, h);
    const b = (k, label, action, main) => !!(has & FEATURE[k]) && btn(label, 'do', action, { main, off });
    const [pause, stop, home, find] = [b('pause', 'Pause', 'pause', true), b('stop', 'Stop', 'stop'), b('home', 'Send home', 'return_to_base'), b('locate', 'Find it', 'locate')];
    const start = (w) => b('start', w, 'start', true);
    const error = h.attr(d.entity, 'error');
    return (
      row({ cleaning: [pause, stop, home], returning: [pause, stop], paused: [start('Resume'), stop, home], idle: [start('Start'), home], error: [start('Start'), home] }[s] || [start('Clean')], find) +
      segment('Suction', has & FEATURE.speed ? h.attr(d.entity, 'fan_speed_list') : null, h.attr(d.entity, 'fan_speed'), 'speed') +
      hint([s === 'error' ? (error && error !== 'None' ? `${capital(String(error))}.` : 'It has stopped and needs a look.') : '', h.isOn(d.bin_full) ? 'The bin needs emptying.' : ''].join(' ').trim())
    );
  },
  act: {
    do(d, h, action) {
      if (action !== 'locate') mark(d, h, d.entity);
      h.call(`vacuum.${action}`, { entity_id: d.entity });
    },
    speed(d, h, v) {
      h.hold(d.entity, 'fan_speed', v);
      h.call('vacuum.set_fan_speed', { entity_id: d.entity, fan_speed: v });
    },
  },
};

const doing = (d, h) => {
  const s = h.state(d.status)?.toLowerCase();
  return s == null ? null : Object.keys(d.states).find((k) => d.states[k].includes(s)) || 'ready';
};
const appliance = {
  say(d, h) {
    const s = doing(d, h);
    const left = h.number(d.remaining);
    const more = left > 0 ? `, ${minutes(Math.round(left))} left` : '';
    return s == null ? 'Offline' : sending(d, h) ? 'Sending…' : { running: `Running${more}`, paused: `Paused${more}`, waiting: 'Waiting to start', problem: 'Needs help', ready: 'Ready' }[s];
  },
  look: (d, h) => ({ on: doing(d, h) === 'running', moving: doing(d, h) === 'running', fault: doing(d, h) === 'problem' }),
  card(d, h, { prices = [] } = {}) {
    const s = doing(d, h);
    if (s == null) return hint(quiet(d));
    const off = sending(d, h) || h.state(d.start) == null;
    const hold = sending(d, h) || h.state(d.pause) == null;
    const buttons = !d.start ? '' : row({ running: [d.pause && btn('Pause', 'pause', 'on', { main: true, off: hold }), btn('Stop', 'start', 'off', { off })], paused: [d.pause && btn('Resume', 'pause', 'off', { main: true, off: hold }), btn('Stop', 'start', 'off', { off })], waiting: [btn('Cancel', 'start', 'off', { main: true, off })] }[s] || [btn('Start', 'start', 'on', { main: true, off })]);
    const busy = /running|paused|waiting/.test(s);
    let delay = '';
    const v = h.number(d.delay);
    if (d.delay && v != null && !busy) {
      const max = Math.min(1440, h.attr(d.delay, 'max') || 1410);
      const now = Date.now();
      const cheap = cheapPeriods(prices, now, max / 60);
      const place = (t) => ((t - now) / (max * 6e4)) * 100;
      const start = now + v * 6e4;
      const good = cheap.some((c) => start >= c.from && start < c.to);
      delay = `<div class="dly"><div><span>Starts</span><b>${v ? `${hhmm(new Date(start))}, in ${minutes(v)}` : 'Straight away'}${good ? ' <em>cheap</em>' : ''}</b></div><div class="dl" role="slider" tabindex="0" data-slide="delay" data-arg="${d.delay}" data-max="${max}" data-step="${h.attr(d.delay, 'step') || 30}" aria-label="Start time" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${v}" aria-valuetext="${v ? `in ${minutes(v)}` : 'straight away'}" style="--v:${(v / max) * 100}%">${cheap.map((c) => `<i style="left:${place(c.from).toFixed(1)}%;width:${(place(c.to) - place(c.from)).toFixed(1)}%"></i>`).join('')}<u></u></div>${cheap.length ? `<div>Cheap: ${cheap.map((c) => `${clock(new Date(c.from).getHours() + new Date(c.from).getMinutes() / 60)} to ${hhmm(new Date(c.to))}`).join(', ')}</div>` : ''}</div>`;
    }
    const why = s === 'problem' ? 'It reports a fault. Check its display.' : h.isOn(d.door) && !busy ? 'The door is open. Close it before you start.' : d.start && h.state(d.start) == null ? 'Turn it on, with its remote control, to use it from here.' : d.remote_control && !h.isOn(d.remote_control) ? 'Turn on remote control at the machine to use it from here.' : '';
    return buttons + picks(selects(d, h, busy)) + delay + hint(why);
  },
  act: {
    start(d, h, way) {
      mark(d, h, d.status);
      h.call(`${d.start.split('.')[0]}.turn_${way}`, { entity_id: d.start });
    },
    pause(d, h, way) {
      mark(d, h, d.status);
      h.call(`${d.pause.split('.')[0]}.turn_${way}`, { entity_id: d.pause });
    },
    delay: (d, h, e, v) => h.set(e, String(v)),
  },
};

const onOff = {
  toggle(d, h) {
    const on = !h.isOn(d.entity);
    h.set(d.entity, on ? 'on' : 'off');
  },
};
const power = (d, h) => {
  const w = h.watts(d.power);
  return h.isOn(d.entity) && w >= 1 ? `, ${Math.round(w)} W` : '';
};
const toggle = (d, h) => {
  const s = h.state(d.entity);
  return btn(s === 'on' ? 'Turn off' : 'Turn on', 'toggle', '', { main: s !== 'on', off: s == null });
};
const plug = {
  say: (d, h) => (h.state(d.entity) == null ? 'Offline' : h.isOn(d.entity) ? `On${power(d, h)}` : 'Off'),
  look: (d, h) => ({ on: h.isOn(d.entity) }),
  card: (d, h) => row(toggle(d, h)) + picks(selects(d, h)) + hint(h.state(d.entity) == null ? quiet(d) : ''),
  act: onOff,
};
const humidifier = {
  say: (d, h) => (h.state(d.entity) == null ? 'Offline' : !h.isOn(d.entity) ? 'Off' : h.attr(d.entity, 'current_humidity') == null ? 'On' : `On, ${Math.round(h.attr(d.entity, 'current_humidity'))}%`),
  look: (d, h) => ({ on: h.isOn(d.entity), fault: h.isOn(d.problem) || h.isOn(d.tank) }),
  card(d, h) {
    const e = d.entity;
    const on = h.isOn(e);
    const target = h.attr(e, 'humidity');
    const list = [];
    if (on && target != null) {
      const step = h.attr(e, 'target_humidity_step') || 5;
      const all = new Set([target]);
      for (let v = h.attr(e, 'min_humidity') ?? 30; v <= (h.attr(e, 'max_humidity') ?? 80); v += step) all.add(v);
      list.push(pick('Aim for', 'aim', '', [...all].sort((a, b) => a - b).map((v) => [v, `${v}%`]), target));
    }
    return row(toggle(d, h)) + (on ? segment('Mode', h.attr(e, 'available_modes'), h.attr(e, 'mode'), 'mode') : '') + picks([...list, ...(on ? selects(d, h) : [])]) + hint(h.state(e) == null ? quiet(d) : h.isOn(d.tank) ? 'Its water tank needs a look.' : h.isOn(d.problem) ? 'It reports a fault. Check its display.' : '');
  },
  act: {
    ...onOff,
    mode(d, h, m) {
      h.hold(d.entity, 'mode', m);
      h.call('humidifier.set_mode', { entity_id: d.entity, mode: m });
    },
    aim(d, h, arg, v) {
      h.hold(d.entity, 'humidity', +v);
      h.call('humidifier.set_humidity', { entity_id: d.entity, humidity: +v });
    },
  },
};
const button = {
  say: (d) => (d.pressed > Date.now() ? 'Sent' : 'Ready'),
  look: (d) => ({ on: d.pressed > Date.now() }),
  card: (d, h) => row(btn(d.name, 'press', '', { main: true, off: d.pressed > Date.now() || h.raw(d.entity)?.state === 'unavailable' || !h.raw(d.entity) })),
  act: {
    press(d, h) {
      d.pressed = Date.now() + 6000;
      setTimeout(() => h.onchange(), 6100);
      h.press(d.entity);
    },
  },
};

const kinds = { light, speaker, tv, vacuum, appliance, plug, humidifier, button };
export const say = (d, h) => kinds[d.type].say(d, h);
export const look = (d, h) => kinds[d.type].look(d, h);
export const card = (d, h, more) => kinds[d.type].card(d, h, more) + row(d.buttons.map((b, i) => btn(b.name, 'extra', i))) + hint(d.note);
export function act(d, h, name, arg, value) {
  if (name === 'select') return h.set(arg, value);
  if (name === 'extra') {
    const b = d.buttons[+arg];
    return h.call(b.action, { ...(d.entity ? { entity_id: d.entity } : {}), ...b.data });
  }
  return kinds[d.type].act[name]?.(d, h, arg, value);
}
