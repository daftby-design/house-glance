# Settings

A place is `[how far right, how far back]` in metres, as on a plan seen from above with the road at the bottom. A size is `[wide, deep]`. Only the parts marked **needed** must be there.

- [The card](#the-card)
- [Buildings](#buildings)
- [Areas and rooms](#areas-and-rooms)
- [Inside a room](#inside-a-room)
- [Devices](#devices)
- [Hot water and solar](#hot-water-and-solar)
- [Guests and costs](#guests-and-costs)
- [Battery, car charger and cameras](#battery-car-charger-and-cameras)
- [Weather](#weather)
- [Garden](#garden)
- [Prices](#prices)
- [Settings in words](#settings-in-words)

## The card

| Setting | What it is |
| --- | --- |
| `buildings` | **Needed.** A list, see below. The first one opens first |
| `battery`, `ev_charger`, `cameras`, `weather`, `garden`, `energy`, `settings`, `warnings` | See below |
| `full_screen` | `false` makes it an ordinary card instead of filling the page |
| `height` | Its height in pixels when it isn't full screen. 640 if left out |

## Buildings

| Setting | What it is |
| --- | --- |
| `name` | Shown as the title |
| `at` | Its front left corner. **Needed** from the second building on |
| `size` | **Needed.** `[wide, deep]` |
| `storeys` | The height of each floor, from the ground up. `[2.8, 2.7]` if left out |
| `walls` | `render` (plain, the one used if left out), `painted_brick` or `brick` |
| `roof` | `type`: `gable`, `hip`, `flat` or `none`. `height`, `overhang`. `ridge`: `across` (left to right) or `back` (front to back) |
| `openings` | Windows and doors. `type`: `window` or `door`. `side`: `front`, `back`, `left` or `right`. `storey`: 0 is the ground floor. `along`: metres to its middle, from the left corner as you stand outside facing that side. `width`. `out`: how far it stands out, for a window on a bay. A window is lit by the area or room behind it. Without any `openings` the building gets a front door and a few windows |
| `parts` | Extensions. `shape`: `box`, `bay` (its front corners cut off) or `glass` (a conservatory, lit by an area that stands in it). `at` from the building's front left corner, `size`, `height`, `roof` |
| `chimneys` | A list of places |
| `people` | `person` entities, for "Everyone home" |
| `off_when` | `entity`, and the `text` to show while it is on, such as a summer switch |
| `areas` | **Needed.** See below |

## Areas and rooms

An area is a part you can tap, usually a floor. Its reading is the average of its rooms. When you tap it, it slides out a little on the side with most of its windows, with the doors, bays and porches on that side. An area without a window on an outside wall stays where it is.

| Setting | What it is |
| --- | --- |
| `name`, `storey` | |
| `at`, `size` | Where it is in the building. The whole floor if left out |
| `rooms` | **Needed.** Each has `name`, `temperature` (a sensor), `climate` (a thermostat) and `inside`. If you give rooms `at` and `size`, each gets its own windows and its own temperature on the model |
| `schedule` | For "20° until 22:00". `target`: a number. `periods`: a list with `from` and `to` (time helpers) and `on` (a switch). `starts_early`: minutes. Without it, the card shows what the thermostats are doing |
| `arrival` | The temperature for arriving guests: a number or an entity |
| `text` | Sentences shown when it is picked, see [Settings in words](#settings-in-words) |

## Inside a room

Give a room `inside`, and it can be opened by a double tap or from the list under the chart. You see three walls: `left`, `back` and `right`.

| Setting | What it is |
| --- | --- |
| `size` | `[wide, deep]`. `[4.4, 4]` if left out |
| `floor` | `wood` or `tiles` |
| `openings` | `type`: `door`, `glass_door` or `window`. `wall`, `along`, `width` |
| `furniture` | For looks only. `type`: `units`, `bed`, `sofa`, `table`, `bath`, `basin`, `rug` or `stairs`. `length` for units |
| `devices` | See below |

Furniture and devices are placed in one of two ways:

- `wall`, and `along`: metres from that wall's left corner as you face it. Without `along` they are spread out evenly.
- `at`: a place on the floor from the front left corner, with `turn` in degrees.

`height` moves something up the wall.

## Devices

Every device has a `type` and a `name`. All can have a `note` (a line of words) and `buttons`, a list of extra buttons with `name`, `action` and `data`. `model` changes what it looks like: `tv`, `speaker`, `vacuum`, `dryer`, `dehumidifier`, `fridge`, `fly_zapper`, `air_freshener`, `blanket`, `computer` or `plug`.

| `type` | Its settings |
| --- | --- |
| `light` | `entity`, or `lights`: a list with `entity`, `name` and a place. `fixture`: `ceiling`, `wall` or `floor` |
| `plug` | `entity`: a switch. `power`: its reading in watts |
| `speaker` | `entity`: a media player |
| `tv` | `media_player`, `remote` or both. For a remote: `remote_device`, `commands` (a list with `name` and `command`), and `keys` to rename the arrow and volume commands, or `keys: false` for none |
| `vacuum` | `entity`, `battery`, `bin_full` |
| `appliance` | A dryer or washer. `status` is **needed**. `start`, `pause`: switches. `remaining`: minutes. `door`, `remote_control`: binary sensors. `delay`: a number in minutes, shown as a slider with the cheap hours in green. `states`: which words mean `running`, `paused`, `waiting` and `problem` on yours |
| `humidifier` | `entity`, `tank`, `problem` |
| `button` | `entity`: a button or script to press, such as one that wakes a computer |

`plug`, `appliance` and `humidifier` can also have `selects`: `select` entities to show as lists. Each is an entity id, or `entity` and `name`.

## Hot water and solar

These belong to a building.

`hot_water`: `temperature` (**needed**), `name`, `at`, `storey`, `heating` (switches that are on while it heats), `text` and `arrival`. `levels` are the three temperatures, in °C, where Low, Enough for showers and Plenty begin. `full_at` is the temperature that fills the picture.

`solar`: `power` (**needed**), `energy_today`, `panels` as `[rows, columns]`, `at`, and `slope`: `front` or `back`. If the ridge runs front to back, `front` is the left side.

## Guests and costs

`guests`, on a building that is let: `staying` (**needed**), `out` and `arrived` are switches. `next_arrival` is a date and time. `note` is a line of words. If any area has `arrival`, you can switch between now and arrival day.

`costs`, on any building, is a list of sections. Each has a `title`, `tiles` and `rows`, a `note`, and `stays`. A tile or row has a `name`, a `note` and a `value`: one entity, or `add` and `subtract` with lists of them. Put `money: false` for anything that isn't money.

`stays` is a to-do list with one item for each stay, written like this: `2026-08-01 to 2026-08-04 · £28.50`. The card shows the last two.

## Battery, car charger and cameras

`battery`: `at` and `charge` are **needed**. `power` in watts is above 0 while charging. If yours has two sensors, use `charge_power` and `discharge_power` instead. Also `home_power` and `full_at` (a time).

For what it saves, add `totals`: `charged`, `discharged`, `solar`, `home`, `exported` and `charged_from_grid`. All six are needed, in kWh, from meters that only go up.

`ev_charger`: `at` and `status` are **needed**. Also `power`, `session` (this charge), `total` (a kWh meter), `paid_this_month` and `paid_this_year` if drivers pay you. `states` says which words mean `ready`, `connected`, `charging`, `finished` and `error` on yours.

`cameras`: each has `name`, `entity`, `at`, `height` and `facing` in degrees: 0 looks at the road, 90 to the right, 180 to the back. `post: true` stands it on a pole.

## Weather

The sky behind the model. Without any settings it follows the sun. All of these are optional.

| Setting | What it is |
| --- | --- |
| `entity` | A weather entity, for clouds, rain, snow, fog, thunder and wind |
| `cloud` | Another weather entity to take the cloud cover from, if yours doesn't have `cloud_coverage` |
| `temperature` | A sensor outside. Without it, the weather entity's temperature is shown |

`weather: weather.home` is a short way to give only the entity. `weather: false` leaves the page white, without a sky.

The sun's place comes from `sun.sun`. The moon is worked out from the date and your home location.

## Garden

What stands around the buildings. Leave out what you don't have.

| Setting | What it is |
| --- | --- |
| `paving` | A list with `at` (the front left corner) and `size`, for drives, paths and patios. One across the front if left out, and `[]` for none |
| `road` | How many metres from the front of the buildings the road begins. No road if left out |
| `walls`, `hedges` | Lists with `from`, `to` and `height`. A wall can also have a `material`: `render`, `brick` or `stone` |
| `flowers` | A list of beds with `from` and `to`. Spring flowers in March and April, others in summer |
| `pots` | A list of places for clipped bushes in pots, such as either side of a door |
| `shrubs`, `trees` | Lists of places. Up to 5 trees |
| `sheds` | A list with `at` and `size` |
| `car` | `at` is the middle of it. `turn` in degrees: 0 faces right, 90 to the back. `colour`, such as `"#3f6f8c"`. It is always there, whether or not your car is |
| `seasons` | `false` keeps it summer all year |

The seasons go by the date, for a mild northern climate, and turn round south of the equator. Frost shows below about 2 °C, and snow lies while the weather is snowy.

## Prices

`energy`:

| Setting | What it is |
| --- | --- |
| `import_price`, `export_price` | The price per kWh right now |
| `price_scale` | 0.01 if your prices are in pence or cents |
| `price_events` | Entities with a list called `rates`, each with `start`, `end` and `value_inc_vat`, as the Octopus Energy integration makes. Used for the green hours |
| `year_starts` | The month your year starts, 1 to 12 |

All sums are estimates. Solar counts at that hour's export price. Each unit from the battery counts at that hour's import price, or the export price if it was sold, less the average cost of storing it over the past week.

## Settings in words

`settings` is a list of sections with a `title`, `text` (sentences) and a `note`. `more: true` puts a section on a second page. A sentence can hold:

| Write | You get |
| --- | --- |
| `{input_number.target}` | A value to tap and change. Works for number, time and list helpers |
| `{input_boolean.morning\|warms up\|stays off}` | A switch, with the words for on and for off |
| `{script.copy\|Copy it now}` | Something to press |
| `{sensor.price}` | A reading |
| `{?input_boolean.morning}from 06:30{/}` | Words shown only while it is on |
| `{!input_boolean.morning}not today{/}` | Words shown only while it is off |

```yaml
settings:
  - title: Heating
    text:
      - "In the morning upstairs {input_boolean.morning|warms up|stays off}{?input_boolean.morning} to {input_number.target} from {input_datetime.start}{/}."
```

A section can have `alerts` instead: a list with `entity` (the switch for that alert) and `name`, written to follow "Your phone hears about".

`warnings` point out settings that work against each other. `when` compares two numbers or times, `only_if` is a switch that must be on, and `text` is a sentence:

```yaml
warnings:
  - when: [input_number.background, ">=", input_number.target]
    text: "The house is kept at {input_number.background} all day, so warming to {input_number.target} does nothing."
```
