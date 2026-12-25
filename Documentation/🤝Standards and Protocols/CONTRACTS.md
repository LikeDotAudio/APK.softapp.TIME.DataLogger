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
| 9.9E+37 is overload: shown `OL`, never scaled | `js/data-logger.js:27`, `js/model.js:224` |
| A band over 3 decades is symmetric-log | `js/model.js:283`-`299` |
| A stored `null` is a gap that stops a value | `js/model.js:153` |
| A value holds at most 300 s past the device's last rig | `js/data-logger.js:30` |

## Export formats

The snapshot table (`APKTable`, id `data-logger-snapshot`) offers Copy, CSV and IFC (`js/data-logger.js:672`-`682`). Each row is one `IfcPerformanceHistory` with property set `APK_CaptureValue` (Device, Leaf, Reads, Unit, Kind, CapturedAt) (`js/model.js:394`-`420`).

## Other shared code

- SpaceMouse input through `APKGraphPuck.attach` (`js/data-logger.js:769`, vendored in `vendor/apk-graph-puck`).
- Design tokens from `vendor/apk-contracts`, the table from `vendor/apk-table`; both are copies, never edited here.
