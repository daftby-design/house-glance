# House at a glance

A Home Assistant card that shows your home as a 3D model. The light in the windows is the colour of the temperature inside.

![The example house on a wide screen](docs/wide.png)

- Turn the model with a finger. Tap a floor and it slides out a little to show its rooms. Turn it to the back to see the garden.
- The sky is your sky: your weather, daylight and dusk, the sun and moon where they really are, and the temperature outside.
- The garden follows the seasons, with blossom, autumn leaves, frost and snow.
- Look inside a room and tap the lights, TV, speaker, vacuum, dryer or plugs to control them.
- See solar, a home battery, a car charger and live cameras where they stand, with estimates of what they save or cost.
- Change your settings by tapping words in plain sentences: "Upstairs **warms up** to **19°** from **06:30** until **08:30**".
- For homes that take guests: who is in, who is due next, and what each stay costs.

Your home is described in the card's settings. There is no code to change.

![The same house in spring, at dusk in summer, in autumn and in snow](docs/seasons.png)

<p>
<img src="docs/phone.png" width="240" alt="The example house on a phone">
<img src="docs/room.png" width="240" alt="Inside a room, with the controls for the lights">
<img src="docs/words.png" width="240" alt="Settings written as sentences">
</p>

## Try it first

You need [Node.js](https://nodejs.org) 22 or newer. This runs the example house with a pretend Home Assistant:

```
npm install
npm run demo
```

Add `?weather=snowy&outside=-2` to the address to try another day. Any [weather condition](https://www.home-assistant.io/integrations/weather/) works.

## Put it in Home Assistant

1. Copy the `dist` folder to `config/www/house-glance`.
2. In **Settings → Dashboards**, open the three-dot menu, choose **Resources**, and add `/local/house-glance/house-glance-card.js?v=1` as a **JavaScript module**. If you don't see Resources, turn on advanced mode in your user profile.
3. Make a new dashboard with one view of the type **Panel (single card)**, and add a **Manual** card.
4. Paste in [`examples/simple.yaml`](examples/simple.yaml) and change the entity ids to yours. When that works, add more from [`examples/full.yaml`](examples/full.yaml).

If a setting is wrong, the card lists every problem and where it is. After you update the files, raise the number after `?v=` so that phones fetch them again.

Every setting is explained in [docs/settings.md](docs/settings.md).

## Good to know

- **Files in `config/www` can be opened without signing in.** Your settings are kept in the dashboard, not in those files, so keep it that way: don't put addresses, codes or entity ids in `dist`.
- The card can only do what the signed-in user may do. It has no passwords or keys, and sends nothing outside Home Assistant.
- The sky uses your weather entity, Home Assistant's own sun, and the home location set in Home Assistant. The location is read when the page opens and is never written down or sent anywhere.
- It doesn't run your heating. It shows and changes the helpers and automations you already have.
- History and money come from Home Assistant's long-term statistics, so a sensor needs a `state_class` to have a chart.
- The words are in English. Temperatures can be °C or °F, and money follows your Home Assistant currency.
- By default the card fills the whole page. Set `full_screen: false` to use it as an ordinary card.

## New in 0.3

- A floor you tap slides out gently, and the roof stays where it is.
- Walls can be `painted_brick` or `brick`, garden walls `brick` or `stone`, and there can be `pots` by the door. See [docs/settings.md](docs/settings.md).
- Better doors, chimneys, ridge tiles, gutters, lanterns and paving.
- Cameras are dark, so that they stand out from a white wall. Chimneys no longer fade on wide, short screens.
- From the back, the view steps away to take in the garden.

Your settings still work as they are. Raise the number after `?v=` when you copy the files over.

## New in 0.2

- Solid buildings with lit windows, in place of see-through ones.
- The sky, the temperature outside, the garden and the seasons. Raise the number after `?v=` when you copy the files over. Your settings from 0.1 still work, and get a sky that follows the sun and a plain garden. `weather: false` keeps the page white.
- A building without any `openings` gets a front door and a few windows.

## Work on it

Everything in `dist` is written by hand and runs as it is. There is no build step. `npm test` checks the settings reader, the sentences, the money sums, and the moon and seasons.

| File | What it does |
| --- | --- |
| `house-glance-card.js` | The card. Shows the page in a frame and passes it the settings |
| `config.js` | Reads and checks the settings |
| `app.js` | The pages, readings, charts and settings |
| `words.js` | Sentences with controls in them |
| `home.js` | Reads and changes Home Assistant |
| `devices.js`, `camera.js` | The controls for each kind of device, and live pictures |
| `energy.js` | What solar, the battery and car charging are worth |
| `house-view.js`, `room-view.js` | The model from outside and inside |
| `weather.js`, `sky.js` | What it is like outside, and the sky behind the model |
| `garden.js` | The ground and everything that stands on it |
| `models.js`, `people.js`, `scene-kit.js` | The things in the rooms, the guests, and shared shapes |

It uses [three.js](https://threejs.org) 0.160.1, included in `dist/lib` under its MIT licence.

## Licence

Copyright © 2026 the House at a glance authors. [GNU General Public License, version 3](LICENSE): you may use, change and share this, and if you pass on your version you must share its code under the same terms. It comes with no warranty.

three.js, in `dist/lib`, keeps its own [MIT licence](dist/lib/three-LICENSE.txt).
