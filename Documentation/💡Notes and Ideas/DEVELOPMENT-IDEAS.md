# TIME.DataLogger development ideas

These are ideas visible in the code and history. Planned work lives only in the root `roadmap.htm`.

- **One model, no DOM.** `js/model.js` holds series building, bands and lookups so node tests it against a captured answer (`test/model.test.js`). New drawing features can keep that split.
- **IFC beside CSV.** Every table offers IFC (ROAD-3598, `js/model.js:394`). The snapshot rows already map to `IfcPerformanceHistory`.
- **Puck on every graph.** ROAD-3698 made the SpaceMouse direction a setting; the page takes it from the shared `apk-graph-puck` copy and does not keep its own rule.
- **Time axis as a lens.** Log time and the flowing grid treat the axis as a way to look, not only a ruler. A further view can reuse the same mapping functions.
- **Fixtures from real answers.** The test fixture was captured from a live recorder. A new field in the recorder's answer should be captured the same way, not typed by hand.
