# TIME.DataLogger architecture

One static page, no build, no server of its own: `index.html`, `css/data-logger.css`, `js/model.js` (no DOM — the model `npm test` exercises), `js/data-logger.js` (the page), and vendored copies of `apk-contracts` (tokens) and `apk-table` (THE ONE TABLE), held to their sources by `.apk.scripts/vendor_contract_web.py --check` and `vendor_shared_web.py --check`.

Same-origin calls to WEB.OsApi through the portal (`/api/os/` is forwarded):

| call | gives | when |
| --- | --- | --- |
| `GET /api/os/captures` | devices kept, counts | every refresh |
| `GET /api/os/captures/timeline?since=&readings=1` | rig ticks + attention per device (the timeline rows; a value holds to the newest tick) | every refresh |
| `GET /api/os/captures/peak?device=&since=&until=&points=` | each leaf's `series` `[ts, mean, min, max]` or word `changes` `[ts, text]`, with its unit (`capture_peak.py`) — six devices in flight at a time | on load, on zoom/pan out of the fetched range, every 30 s while LIVE |
| `GET /api/os/captures/recording` | every reading and setting now, with units, aliases and NAB ALL's settable list (`routes_capture_setups.describe`) | every 3 s |
| `GET /api/os/captures/setups` | each device's newest setup: name, aliases, units | every refresh |
| `GET /api/os/captures/rig?device=&ts=` | the whole rig as it was (`view.readings`, `view.settings`) — the snapshot table | on a pick |

## The model (`js/model.js`)

| function | does |
| --- | --- |
| `buildSeries(peaks, {recording, setups, ticks})` | one series per (device, leaf) that is a reading or setting: `kind` numeric (`points`) or state (`changes`), `unit` (the record's, else describe()'s, else the setup's; Ohm → Ω, deg → °), `until` = the device's newest tick |
| `applyLive(series, recording)` | appends what `/recording` says now |
| `groupByUnit(series, from, to)` | one band per unit (`unitKey`: the unit, `on/off` for a unitless 0/1, `—` for unitless), its range in the window; symmetric-log past three decades |
| `position(band, s, v, normalised)` / `axisTicks(band)` | where a value sits in its band, 0…1; the band's axis |
| `valueAt(s, t, slack)` / `readout(series, t, slack)` | the held value at t (binary search, `lastAtOrBefore`); every series' value with its unit |
| `visible(series, opts)` | filter, which, solo and hide |
| `snapshotRows(rig)` / `nearestTick` | the snapshot table; a click to a tick |

## Drawing

One canvas holds the timelines, the bands and the word rows on one x mapping (a 150 px gutter carries names and axes); a second canvas over it carries the crosshair, the dots at each series' value and the lifted series, so a mouse move never redraws the data. The readout column's rows are built when the plotted set changes and only their values are written on a move.
