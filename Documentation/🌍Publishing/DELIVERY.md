# TIME.DataLogger delivery

- Lives at `PODS/POD.THIN/Softapps/TIME/TIME.DataLogger`, a submodule of the APK.audio root (`.gitmodules`); its GitHub repo is `LikeDotAudio/APK.softapp.TIME.DataLogger` (private, `main`).
- Served from the WEB.Frontend-Assets image (every softapp is baked there; Storage-Portal :8080 proxies it). After an edit: `up-stack.sh WEB.Frontend-Assets`.
- Opened in the OS through `OS/Data Logger/display.json` (Ingest & Capture ▸ Recordings), which `app`-points at this page, and from the Recording page's **Open in Data Logger** link. The OS is baked into WEB.OsApi and WEB.Frontend-Assets: after an OS edit, `up-stack.sh WEB.OsApi` and `up-stack.sh WEB.Frontend-Assets`.
- Reads WEB.OsApi's `/api/os/captures*`; a change there needs `up-stack.sh WEB.OsApi`.
- `npm test` needs nothing installed (node ≥ 18, `node --test`).
