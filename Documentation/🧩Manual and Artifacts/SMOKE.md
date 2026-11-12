# Smoke test — TIME.DataLogger

Is `TIME.DataLogger` deployed? Written by `.apk.scripts/smoke.py` from the module's own shape; what each check means is in that script's header.

← [Wiki home](../README.md)

**✅ PASS** — 3/3 checks, since 2026-11-12 00:40 EST

| Check | Target | Result | Detail |
|---|---|---|---|
| pushed | [APK.softapp.TIME.DataLogger](https://github.com/LikeDotAudio/APK.softapp.TIME.DataLogger.git) | ✅ | HEAD is on origin |
| web | [index.html](https://apk.audio/APK%3ASoftapps/TIME/TIME.DataLogger/index.html) | ✅ | HTTP 200 |
| app | `OS/Data Logger` → `PODS/POD.THIN/Softapps/TIME/TIME.DataLogger/index.html` | ✅ | present |

Re-run: `python3 .apk.scripts/smoke.py PODS/POD.THIN/Softapps/TIME/TIME.DataLogger`

<!-- smoke:sig 670eef68e9b0 since 2026-11-12 00:40 EST -->
