# TIME.DataLogger contracts

## HTTP (read only, same origin, WEB.OsApi)

| Request | Use | Kept at |
| --- | --- | --- |
| `GET /api/os/captures` | devices kept, counts | `js/data-logger.js:23` (`API`) |
| `GET /api/os/captures/timeline?since=&readings=1&limit=20000` | rig ticks and attention per device | `js/data-logger.js:89` |
| `GET /api/os/captures/setups` | device name, aliases, units; a failure is treated as empty | `js/data-logger.js:90` |
| `GET /api/os/captures/peak?device=&since=&until=&points=` | `series` rows `[ts, mean, min, max]` or word `changes` `[ts, text]` | `js/data-logger.js:109` |
| `GET /api/os/captures/recording` | every reading and setting now | `js/data-logger.js:117` |
| `GET /api/os/captures/rig?device=&ts=` | the whole rig; `ts` is sent as tick + 0.001 | `js/data-logger.js:692` |

The display manifest declares `requires.api: /api/os/captures` and `feeds: APK:OS/Recording` (`display.json`).

## URL parameters

`span`, `match`, `device`, `normalised`, `which`, `log` (`js/data-logger.js:872`-`884`). Default span: 3600 s.

## Browser storage

`localStorage` keys `data-logger.<name>` for `hiddenDevices`, `hiddenSeries`, `open`, `which`, `normalised`, `logTime` (`js/data-logger.js:48`-`51`).

## Page globals

- `window.DataLogger = { state, view, refresh }`, for a console and the headless check (`js/data-logger.js:887`).
- `window.DataLoggerModel` in the page, `module.exports` under node (`js/model.js:18`, export list at `js/model.js:447`).

## Model rules

| Rule | Kept at |
| --- | --- |
| `Read`, `Write`, `Reply`, `SelfTest` leaves are never series | `js/model.js:31` |
| A reading or setting is decided by `roleOf` from the recorder's description | `js/model.js:96` |
| 9.9E+37 is overload; any magnitude of 1e30 or more reads as overload: shown `OL`, never scaled | `js/model.js:27`-`30`, `:224` |
| A band over 3 decades is symmetric-log | `js/model.js:283`-`299` |
| A stored `null` is a gap that stops a value | `js/model.js:153` |
| A value holds at most 300 s past the device's last rig | `js/data-logger.js:30` |

## Export formats

The snapshot table (`APKTable`, id `data-logger-snapshot`) offers Copy, CSV and IFC (`js/data-logger.js:672`-`682`). Each row is one `IfcPerformanceHistory` with property set `APK_CaptureValue` (Device, Leaf, Reads, Unit, Kind, CapturedAt) (`js/model.js:394`-`425`).

## Other shared code

- SpaceMouse input through `APKGraphPuck.attach` (`js/data-logger.js:769`, vendored in `vendor/apk-graph-puck`).
- Design tokens from `vendor/apk-contracts`, the table from `vendor/apk-table`; both are copies, never edited here.

## Response fields the page reads

| Route | Fields | Kept at |
| --- | --- | --- |
| `GET /api/os/captures` | `devices[]` `{device, readings, last}`, `recorder.counts.rigs` | `js/data-logger.js:94`, `:98`, `:824` |
| `/timeline` | `lanes {device: [ts]}`, `attention {device: [{ts}]}` | `js/data-logger.js:93`-`97`, `:384` |
| `/setups` | `setups {device: {name, units {leaf}, aliases {leaf}}}` | `js/data-logger.js:92`, `js/model.js:113`, `:139` |
| `/peak` | `records[].recording` `{device, leaf, kind, unit, bucket_seconds, series [[ts, mean, min, max]], changes [[ts, value or null]], first_ts, last_ts, distinct, now}`; kind `pictures` is not plotted | `js/model.js:134`-`165` |
| `/recording` | `devices[]` `{device, ts, name, units {leaf}, aliases {leaf}, nab.settings [command], readings[], settings[]}`; an entry is `{leaf, value, unit}` | `js/data-logger.js:118`-`121`, `js/model.js:115`-`139`, `:176`-`189` |
| `/rig` | `ts`, `view {name, purpose, readings[], settings[]}`; an entry is `{leaf, alias, name, value, unit}` | `js/data-logger.js:694`-`696`, `js/model.js:388`-`392` |

An error reply's `error` field is the message shown (`js/data-logger.js:61`). The page asks at most 6 `/peak` at once (`js/data-logger.js:110`) and `points` is 60 to 1000 (`:105`).

## Names and leaves

| Contract | Kept at |
| --- | --- |
| Device keys have the shape `visa/<Family>/<Model>/Dev<serial>`; the default name is "Family Model · serial" | `js/model.js:78`-`84` |
| Leaf prefixes: `Nab/` is a setting; `Reading/` is a reading or a setting; `Get_` and `Read_IDN` commands are settings when the recorder gives no settable list | `js/model.js:96`-`103` |
| Unit spellings `ohm`, `deg`, `pct` become `Ω`, `°`, `%`; a unitless 0/1 series is `on/off` | `js/model.js:48`-`55`, `:228`-`235` |

## Exported API of `js/model.js`

`OVERLOAD, isOL, UNITLESS, ON_OFF, num, normUnit, fmt, withUnit, autoName, autoAlias, roleOf, seriesId, unitsFor, buildSeries, applyLive, lastAtOrBefore, gapAfter, valueAt, isBinary, unitKey, rangeIn, padded, groupByUnit, scale, position, axisTicks, symlog, readout, niceTicks, visible, changes, snapshotRows, snapshotIfc, nearestTick, deviceSlots` (`js/model.js:446`-`449`). A series id is `<device> › <leaf>` (`js/model.js:106`).

## Embedding, input and manifest

- In a frame the page adds the class `apk-embedded` to `<html>` and hides its title (`index.html:25`, `css/data-logger.css:20`).
- Mouse: drag on the ruler zooms, double-click restores; Ctrl or Meta + wheel zooms (window 10 s to 30 days); Shift + wheel or horizontal wheel pans (`js/data-logger.js:715`-`761`).
- SpaceMouse options: `el, name, plotRect(), getView() -> {x: [from, to], y: null}, setView(view), reset(), anchorX()` (`js/data-logger.js:770`-`786`).
- `display.json`: `id` `TIME-DATA-LOGGER`, `entry` `index.html`, `tech` and `kind` `web`, `group` `Artifacts`, `subGroup` `Captured`, `class` `artifact`.

## Tools and test environment

| Contract | Kept at |
| --- | --- |
| `npm test` runs `node --test test/*.test.js`; there is no build | `package.json:6` |
| `DATALOGGER_IFC_OUT=<dir>` makes the IFC test write `snapshot.ifc` there | `test/snapshotIfc.test.js:28`-`30` |
| Test input `test/fixtures/captures.json` holds recorded `/peak`, `/recording`, `/setups`, `/timeline`, `/rig` answers | `test/model.test.js:13` |

## Audit coverage

Line-by-line audit. Read: `.gitignore`, `display.json`, `index.html`, `package.json`, `js/data-logger.js`, `js/model.js`, `test/model.test.js`, `test/snapshotIfc.test.js`, `css/data-logger.css`, `README.md`. Sample only: `test/fixtures/captures.json` (bulk data, the first 700 bytes). Not read: `vendor/` (copies), and the server that answers the routes (WEB.OsApi, another repository).
