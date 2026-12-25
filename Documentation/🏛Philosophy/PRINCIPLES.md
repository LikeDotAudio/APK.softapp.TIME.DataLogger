# TIME.DataLogger principles

- **A data recorder, drawn, all of it at once.** Every series is a value the capture recorder kept; the page logs nothing. The default is every value of every device on one time axis (owner, 2026-11-06). The legend, solo and filter only narrow it (`js/data-logger.js:89`-`117`).
- **One axis per unit, never two scales on one.** Different units are different bands (`groupByUnit`, `js/model.js:268`). Normalised mode gives each series its own range, and the crosshair still reads the real value with its unit (`readout`, `js/model.js:337`).
- **No value flattens the rest.** A band over three decades is symmetric-log (`js/model.js:299`). SCPI overload reads `OL` and stays out of the scale (`js/model.js:224`).
- **Held, not invented.** A value holds from one captured point to the next, and for at most 300 s past the device's last rig (`js/data-logger.js:30`). A stored `null` stops it (`js/model.js:153`).
- **The server's rules, not a copy of a list.** Reading versus setting comes from the recorder's description (`roleOf`, `js/model.js:96`). No device or leaf names are written into the page.
- **Colour follows the device.** A device keeps its slot, its place among the sorted keys (`deviceSlots`, `js/model.js:440`): eight hues, then a dash pattern, never a ninth generated hue.
