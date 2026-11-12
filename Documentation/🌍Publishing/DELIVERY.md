# TIME.DataLogger delivery

- Lives at `PODS/POD.THIN/Softapps/TIME/TIME.DataLogger`, a submodule of the APK.audio root (`.gitmodules`); its GitHub repo is `LikeDotAudio/APK.softapp.TIME.DataLogger` (private, `main`).
- Served from the WEB.Frontend-Assets image (every softapp is baked there; Storage-Portal :8080 proxies it). After an edit: `up-stack.sh WEB.Frontend-Assets`.
- Opened in the OS through `OS/Data Logger/display.json` (Ingest & Capture ▸ Recordings), which `app`-points at this page, and from the Recording page's **Open in Data Logger** link. The OS is baked into WEB.OsApi and WEB.Frontend-Assets: after an OS edit, `up-stack.sh WEB.OsApi` and `up-stack.sh WEB.Frontend-Assets`.
- Reads WEB.OsApi's `/api/os/captures*`; a change there needs `up-stack.sh WEB.OsApi`.
- `npm test` needs nothing installed (node ≥ 18, `node --test`).

## Delivered 2026-11-11 – 2026-11-12

From this repository's own commits (the commit message is the record):

- vendor: apk-contracts web bundle refreshed from contracts/generated/web (report.ts: LogLine + ProblemRecord, System/Problems family) (`7df4e26`)
- Data Logger: SpaceMouse flies the time axis (vendor/apk-graph-puck, owner 2026-11-11: "anything with a graph") (`2144f95`)
- vendor/apk-graph-puck: re-vendored from WEB.Frontend-Assets (ROAD-3698: the rock's direction is a SpaceMouse setting, consumers.graphs_rock; a shell surface takes the puck buttons) (`64822ad`)
- vendor: apk-contracts web bundle refreshed from contracts/generated/web (five report codes, ROAD-3695; unit-gate, ROAD-3684) (`f06568e`)
- re-vendor apk-contracts web bundle: contracts 2.4.0 retires APK.audio/Tests/{suite} (ROAD-3729) (`ec4f9d5`)
- Data Logger: log time axis (default, remembered, ?log=0) — now wide, the past compresses; decade minor grid (`403eb2c`)
- Data Logger: the log-time grid flows — lines on wall-clock instants ride left and squeeze with the data (`49e06d9`)
