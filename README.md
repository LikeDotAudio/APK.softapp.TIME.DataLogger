# 📈 Data Logger

Every value the capture recorder (the CAPTURE.Recorder agent, read through WEB.OsApi's `/api/os/captures*`) keeps, **plotted at once on one time axis**. The owner, 2026-11-06, looking at the Recording page's timelines and snapshot: *"this should be its own app called Data logger … plot all those values on the time line … all at once"*.

| part | what it shows |
| --- | --- |
| **Timelines** | one row per recorded device, one tick per captured rig (as Recording draws them); red where it turned dead. Click a tick: its snapshot |
| **Numbers** | every numeric reading and setting of every device, overlaid. Values with different units never share a y-scale: **one band per unit**, each with its own axis (V, s, A, Ω, Hz, %, unitless, on/off). A band whose values span more than three decades is drawn symmetric-log so one 5 MV/s slew does not flatten 100 mV. **Normalised** puts each series 0…100 % of its own range instead |
| **Words** | SIN, TRIG, NORM, FRES … as state segments on the same axis, one thin row each |
| **Crosshair** | hover anywhere: the right column gives **every** plotted series' value at that moment, with its unit, grouped by band; the series under the pointer is lifted and named in a tooltip |
| **Snapshot** | the whole rig as it was at the picked tick (`/rig`): readings, then settings, with units — filter, Copy, CSV (THE ONE TABLE, `apk-table`). ‹ › step rig by rig |

A value is held from one captured point to the next (the recorder keeps a setting again only when it changes) up to the device's newest rig, and for at most five minutes past it: nothing unverified for five minutes is trusted.

**Legend** (left): every device with its colour (eight categorical hues, then a dash pattern), **S** solo and **H** hide per device, and per value a checkbox and **S** solo; hovering a value lifts it in the plot. **Transport**: 10m · 1h · 6h · 24h · 7d, ● LIVE (the right edge is now, values keep arriving every 3 s), zoom; drag on the ruler to zoom into a stretch, double-click for the whole window, Ctrl/⌘ + wheel zooms about the cursor, Shift + wheel pans. **Filter** matches device, name, leaf or alias; **Every value / Settings that changed / Readings only**.

URL: `?span=<seconds>` `?match=<text>` `?device=<key>` (solo) `?normalised=1` `?which=changed|readings`.

Reads only `/api/os/captures*` — `timeline`, `peak`, `recording`, `setups`, `rig`. No server of its own. Opened in the OS as **Ingest & Capture ▸ Recordings ▸ Data Logger** (`OS/Data Logger/display.json`), and from Recording's **Open in Data Logger**. Baked into WEB.Frontend-Assets: after an edit, `up-stack.sh WEB.Frontend-Assets`.

`npm test` — node unit tests of the model (`js/model.js`: series building, unit bands, the log axis, hover lookup, live merge, filter/solo/hide, snapshot rows) against answers captured from the live recorder (`test/fixtures/captures.json`).

**Documentation:** [Manual](Documentation/%F0%9F%A7%A9Manual%20and%20Artifacts/MANUAL.md) · [Contracts](Documentation/%F0%9F%A4%9DStandards%20and%20Protocols/CONTRACTS.md) · [Character](Documentation/%F0%9F%8F%9BPhilosophy/CHARACTER.md) · [Ideas](Documentation/%F0%9F%92%A1Notes%20and%20Ideas/DEVELOPMENT-IDEAS.md)

<!-- wiki:smoke -->
**Smoke test** — ✅ PASS 3/3 since 2026-11-12 00:40 EST — [results](Documentation/%F0%9F%A7%A9Manual%20and%20Artifacts/SMOKE.md)
<!-- /wiki:smoke -->
