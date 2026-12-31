// Settings written as sentences. A sentence holds pieces in curly brackets:
//   {input_number.target}                     a value you can tap to change
//   {input_boolean.away|stays off|warms up}   a switch, with the words for on and for off
//   {script.copy|Copy it now}                 something to press
//   {sensor.price}                            a reading, not changeable
//   {?input_boolean.away}only when on{/}      words shown only while something is on
//   {!input_boolean.away}only when off{/}     words shown only while it is off

const SWITCHES = ['input_boolean', 'switch', 'automation', 'light', 'fan', 'humidifier', 'siren'];
const VALUES = ['input_number', 'number', 'input_datetime', 'time', 'input_select', 'select'];
const PRESSES = ['script', 'button', 'input_button', 'scene'];
const ENTITY = /^[a-z0-9_]+\.[a-z0-9_]+$/;

export const domain = (entity) => entity.split('.')[0];

export function parse(text) {
  const root = [];
  const stack = [root];
  const put = (node) => stack.at(-1).push(node);
  let from = 0;
  for (const m of String(text).matchAll(/\{([^{}]*)\}/g)) {
    if (m.index > from) put({ is: 'text', text: text.slice(from, m.index) });
    from = m.index + m[0].length;
    const body = m[1].trim();
    if (body === '/') {
      if (stack.length === 1) throw new Error(`"{/}" has nothing to close in: ${text}`);
      stack.pop();
      continue;
    }
    const only = /^[?!]/.exec(body)?.[0];
    const [entity, ...words] = (only ? body.slice(1) : body).split('|').map((x) => x.trim());
    if (!ENTITY.test(entity)) throw new Error(`"${m[0]}" doesn't name an entity in: ${text}`);
    if (only) {
      const node = { is: 'if', entity, on: only === '?', inside: [] };
      put(node);
      stack.push(node.inside);
      continue;
    }
    const d = domain(entity);
    if (SWITCHES.includes(d)) put({ is: 'switch', entity, on: words[0] || 'on', off: words[1] || 'off' });
    else if (PRESSES.includes(d)) put({ is: 'press', entity, words: words[0] || 'Run it' });
    else put({ is: VALUES.includes(d) ? 'value' : 'reading', entity });
  }
  if (from < text.length) put({ is: 'text', text: text.slice(from) });
  if (stack.length > 1) throw new Error(`A "{?…}" or "{!…}" is never closed with "{/}" in: ${text}`);
  return root;
}

export const escape = (x) =>
  String(x ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// home: { isOn(entity), say(entity), name(entity), missing(entity) }. open: the entity whose value is being changed now
export function render(nodes, home, open) {
  return nodes
    .map((n) => {
      if (n.is === 'text') return escape(n.text);
      if (n.is === 'if') return home.isOn(n.entity) === n.on ? render(n.inside, home, open) : '';
      const e = escape(n.entity);
      const name = escape(home.name(n.entity));
      if (home.missing(n.entity)) return `<span class="gone" title="${e}">not available</span>`;
      if (n.is === 'reading') return `<b>${escape(home.say(n.entity))}</b>`;
      if (n.is === 'press') return `<button type="button" class="w" data-press="${e}">${escape(n.words)}</button>`;
      if (n.is === 'switch') {
        const on = home.isOn(n.entity);
        return `<button type="button" class="w v${on ? '' : ' off'}" data-switch="${e}" role="switch" aria-checked="${on}" aria-label="${name}">${escape(on ? n.on : n.off)}</button>`;
      }
      const v = escape(home.say(n.entity));
      return `<button type="button" class="w" data-value="${e}" aria-pressed="${open === n.entity}" aria-label="${name}, ${v}">${v}</button>`;
    })
    .join('');
}
