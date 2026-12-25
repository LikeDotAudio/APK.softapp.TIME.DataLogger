# TIME.DataLogger character

**What it cares about:** not lying about time. A line that stops means the recorder wrote a gap. A dash means nothing valid exists. Nothing is stretched to make the picture full.

## Voice

Comments carry the owner's words and date, then the consequence:

- "this should be its own app called Data logger … plot all those values on the time line … all at once" (`index.html` header, owner 2026-11-06).
- "LOG TIME (owner 2026-11-11: "time slows down like a doppler effect, it compresses log")" (`js/data-logger.js:169`).
- "THE GRID FLOWS WITH THE TIME" (`js/data-logger.js:208`).
- "THE GAP (owner 2026-11-12)" (`js/model.js:153`).
- "SCPI's own "overload" answer: drawn red, never scaled" (`js/data-logger.js:27`).

Error text is plain: "The recorder did not answer — …" (`js/data-logger.js:806`).

## Odd choices

- The default time scale is logarithmic. Recent minutes are wide and old hours are squeezed.
- The grid lines sit on wall-clock instants, so in log time they ride left and squeeze with the data (commit `49e06d9`).
- Requests to `/peak` run six at a time, because OsApi answers each one by reading the recorder's file (`js/data-logger.js:65`).
- `rig` is asked for `tick + 0.001` (`js/data-logger.js:692`).
- A SpaceMouse flies the time axis (owner, "anything with a graph", commit `2144f95`).

## Scars

The five-minute hold limit is a bench rule that the whole project uses for stale data. The gap rule came after a stopped unit kept a flat line that looked like a measurement (commit `76b84e9`).
