# TIME.DataLogger architecture

One static page, no build and no server of its own: `index.html`, `css/data-logger.css`, `js/model.js` (no DOM; `npm test` runs it), `js/data-logger.js` (the page), and vendored copies of `apk-contracts` (tokens), `apk-table` (the one table) and `apk-graph-puck` (SpaceMouse). The vendored copies are checked against their sources by `.apk.scripts/vendor_contract_web.py --check` and `vendor_shared_web.py --check`.

Same-origin calls to WEB.OsApi through the portal:

| call | gives | when |
| --- | --- | --- |
| `GET /api/os/captures` | devices kept, counts | every refresh |
| `GET /api/os/captures/timeline?since=&readings=1` | rig ticks and attention per device | every refresh |
| `GET /api/os/captures/peak` | each leaf's `series` or word `changes` with unit; six devices in flight | load, pan or zoom out of range, every 30 s while LIVE |
| `GET /api/os/captures/recording` | every reading and setting now | every 3 s |
| `GET /api/os/captures/setups` | name, aliases, units | every refresh |
| `GET /api/os/captures/rig` | one rig as it was | on a pick |

## The model (`js/model.js`)

| function | does |
| --- | --- |
| `buildSeries(peaks, {recording, setups, ticks})` | one series per (device, leaf) that is a reading or setting; a stored null becomes a gap |
| `applyLive(series, recording)` | appends what `/recording` says now |
| `groupByUnit(series, from, to)` | one band per unit, symmetric-log past three decades |
| `position` / `axisTicks` | where a value sits in its band, and the band's axis |
| `valueAt` / `readout` | the held value at a time; every series' value with its unit |
| `visible(series, opts)` | filter, which, solo and hide |
| `snapshotRows` / `snapshotIfc` / `nearestTick` | the snapshot table, its IFC mapping, a click to a tick |

## Drawing

One canvas holds the timelines, bands and word rows on one x mapping, linear or log time. A second canvas carries the crosshair and lifted series, so a mouse move never redraws the data. The readout rows are built when the plotted set changes; only their values are written on a move.
