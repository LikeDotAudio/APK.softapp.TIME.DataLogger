# /peak drops a leaf's rig history once a live read covers it

Measured 2026-11-06 against the live recorder, 24 h window.

`capture_peak.build` (WEB.OsApi) takes a leaf's values from the `reads` table, and from the rigs **only for leaves no read covers** (`if known is not None and key not in rig_only: continue`). A setting that the rigs carried all day and that got **one** live read (a panel opened, a NAB ALL pass) therefore loses every rig value before that read: `Reading/Get_Voltage_Offset` of the 33220A answered `count 1, series [[17:25:40, …]]` for a window that began at 11:26, where the minute before it had answered the rig history.

What the Data Logger does about it: nothing it can do honestly — before a series' first point it reads `—`, never a guessed value. The fix belongs in `capture_peak.build` (fold the rig rows of a read-covered leaf in where no read is near them); it is WEB.OsApi's, not this page's.
