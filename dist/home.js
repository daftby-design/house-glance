// The link to Home Assistant: reading states, and changing them.
// A change shows at once. It is held for a few seconds, until Home Assistant reports the same thing or the time runs out.
import { clock, degrees } from './format.js';
import { domain } from './words.js';

const GONE = /^(unknown|unavailable)$/;

export class Home {
  hass = null;
  held = new Map();
  onfail = () => {};
  onchange = () => {};
  preview = null; // { entity, value }: a value being tried on the wheel, not saved yet

  raw(entity) {
    return entity ? this.hass?.states[entity] : undefined;
  }
  // the state in words, or null if there isn't a usable one
  state(entity) {
    const o = this.raw(entity);
    if (!o || GONE.test(o.state)) return null;
    return this._held(entity, 'state', o.state);
  }
  attr(entity, name) {
    const o = this.raw(entity);
    if (!o || GONE.test(o.state)) return null;
    return this._held(entity, name, o.attributes[name] ?? null);
  }
  _held(entity, name, now) {
    const key = `${entity}/${name}`;
    const h = this.held.get(key);
    if (!h) return now;
    if (h.until < Date.now() || h.value === now) {
      this.held.delete(key);
      return now;
    }
    return h.value;
  }
  hold(entity, name, value, ms = 8000) {
    this.held.set(`${entity}/${name}`, { value, until: Date.now() + ms });
    setTimeout(() => this.onchange(), ms + 100);
  }

  missing(entity) {
    const o = this.raw(entity);
    return !o || (GONE.test(o.state) && !['script', 'button', 'input_button', 'scene'].includes(domain(entity)));
  }
  isOn(entity) {
    return this.state(entity) === 'on';
  }
  number(entity) {
    const v = parseFloat(this.state(entity));
    return Number.isFinite(v) ? v : null;
  }
  sum(entities) {
    let t = 0;
    for (const e of entities) {
      const v = this.number(e);
      if (v == null) return null;
      t += v;
    }
    return t;
  }
  // power in watts and energy in kWh, whichever unit the sensor uses
  watts(entity) {
    const v = this.number(entity);
    const unit = this.raw(entity)?.attributes.unit_of_measurement;
    return v == null ? null : unit === 'kW' ? v * 1000 : unit === 'MW' ? v * 1e6 : v;
  }
  kwh(entity) {
    const v = this.number(entity);
    const unit = this.raw(entity)?.attributes.unit_of_measurement;
    return v == null ? null : unit === 'Wh' ? v / 1000 : unit === 'MWh' ? v * 1000 : v;
  }
  // colours and levels work in °C
  celsius(v) {
    return v == null ? null : this.hass?.config?.unit_system?.temperature === '°F' ? ((v - 32) * 5) / 9 : v;
  }
  // a time helper as hours since midnight
  hours(entity) {
    const m = /(\d\d):(\d\d)/.exec(this.preview?.entity === entity ? this.preview.value : this.state(entity) || '');
    return m ? +m[1] + m[2] / 60 : null;
  }
  // a value to compare: a time in hours, or a number
  value(x) {
    return typeof x === 'number' ? x : /^(input_datetime|time)\./.test(x) ? this.hours(x) : this.number(x);
  }
  name(entity) {
    return this.raw(entity)?.attributes.friendly_name || entity;
  }

  say(entity, value = this.preview?.entity === entity ? this.preview.value : this.state(entity)) {
    if (value == null) return '–';
    const d = domain(entity);
    if (d === 'input_datetime' || d === 'time') {
      const m = /(\d\d):(\d\d)/.exec(value);
      return m ? clock(+m[1] + m[2] / 60) : String(value);
    }
    if (d === 'input_select' || d === 'select') return this.words(entity, value);
    const v = parseFloat(value);
    const unit = this.raw(entity)?.attributes.unit_of_measurement || '';
    if (Number.isFinite(v) && String(value).trim() !== '' && !Number.isNaN(+value)) {
      const n = +v.toFixed(2);
      if (/^°/.test(unit)) return degrees(v);
      if (unit === '%') return `${n}%`;
      if (unit === 'h') return v === 0.5 ? '30 minutes' : v === 1 ? '1 hour' : `${n} hours`;
      if (unit === 'min') return v === 1 ? '1 minute' : `${n} minutes`;
      return unit ? `${n} ${unit}` : String(n);
    }
    return this.words(entity, value);
  }
  words(entity, value) {
    const o = this.raw(entity);
    return (o && this.hass?.formatEntityState?.(o, value)) || String(value).replace(/_/g, ' ');
  }
  // the choices for the wheel, as raw values
  choices(entity) {
    const o = this.raw(entity);
    const a = o?.attributes || {};
    const d = domain(entity);
    if (d === 'input_datetime' || d === 'time') return Array.from({ length: 96 }, (_, i) => clock(i / 4));
    if (d === 'input_select' || d === 'select') return a.options || [];
    const min = a.min ?? 0;
    const max = a.max ?? 100;
    let step = a.step || 1;
    while ((max - min) / step > 500) step *= 10;
    return Array.from({ length: Math.floor((max - min) / step + 1e-6) + 1 }, (_, i) => String(+(min + i * step).toFixed(4)));
  }

  async call(action, data) {
    const [d, s] = action.split('.');
    try {
      await this.hass.callService(d, s, data);
      return true;
    } catch (e) {
      console.warn('House at a glance:', action, e);
      this.held.clear();
      this.onfail();
      return false;
    }
  }
  // sets a helper, number, time, list or switch to a value given as its state would be written
  set(entity, value) {
    const d = domain(entity);
    const time = d === 'input_datetime' || d === 'time';
    this.hold(entity, 'state', time ? `${value}:00` : String(value));
    const p =
      d === 'input_number' || d === 'number' ? this.call(`${d}.set_value`, { entity_id: entity, value: +value })
      : d === 'input_datetime' ? this.call('input_datetime.set_datetime', { entity_id: entity, time: `${value}:00` })
      : d === 'time' ? this.call('time.set_value', { entity_id: entity, time: `${value}:00` })
      : d === 'input_select' || d === 'select' ? this.call(`${d}.select_option`, { entity_id: entity, option: value })
      : this.call(`${d}.turn_${value}`, { entity_id: entity });
    this.onchange();
    return p;
  }
  press(entity) {
    const d = domain(entity);
    return this.call(d === 'button' || d === 'input_button' ? `${d}.press` : `${d}.turn_on`, { entity_id: entity });
  }
}
