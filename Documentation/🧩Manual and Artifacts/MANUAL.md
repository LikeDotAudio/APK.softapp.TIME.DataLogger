# Data Logger manual

This manual uses ASD-STE100 Simplified Technical English.

## Purpose

The Data Logger shows the values that the capture recorder keeps. It draws all values on one time axis. It does not record data itself.

## Before you start

- The capture recorder (CAPTURE.Recorder) must have recorded data.
- WEB.OsApi must answer on `/api/os/captures`.
- Use a current web browser.

## Start the app

1. Open the operating system shell.
2. Open **Ingest & Capture**, then **Recordings**, then **Data Logger**.

You can also press **Open in Data Logger** on the Recording page.

## The screen

![The Data Logger with no recorded data](../%F0%9F%93%B8Shots/data-logger-empty.png)

This picture shows the app with an empty recorder. It shows no live data.

| Area | Content |
| --- | --- |
| Top bar | Time span, LIVE, zoom, time scale, axis mode, value selection, filter |
| Legend (left) | One entry for each device and each value |
| Plot (centre) | Timelines, numeric bands and word rows |
| Readout (right) | The value of each series at the cursor time |
| Snapshot (bottom) | All values of one device at one picked time |

## Operate the app

### Select the time window

1. Press **10m**, **1h**, **6h**, **24h** or **7d**.
2. Press **−** or **+** to zoom.
3. Press **LIVE** to move the right edge to the present time.

### Use the mouse

1. Drag on the time ruler to zoom into one part.
2. Double-click the ruler to see the whole window again.
3. Hold **Ctrl** and turn the wheel to zoom at the cursor.
4. Hold **Shift** and turn the wheel to move along the time axis.

A SpaceMouse also moves the time axis, when the bench has one.

### Set the scales

- **Log t** draws the recent time wide and the old time narrow. This is the default.
- **Linear t** draws all time at the same width.
- **Axis per unit** gives each unit its own band and axis.
- **Normalised** draws each series from 0 % to 100 % of its own range.

### Find one value

1. Type a device name, value name or alias in the filter box.
2. Press **S** to show one device or value only.
3. Press **H** to hide a device.
4. Press **Show all** to remove these selections.

Use the value selection box to see all values, changed settings, or readings only.

### Read a snapshot

1. Click a tick on a timeline, or click the plot.
2. Read the table at the bottom of the screen.
3. Press **‹** or **›** to go to the adjacent snapshot.
4. Press **CSV** or **IFC** to save the table.

## Address parameters

| Parameter | Effect |
| --- | --- |
| `span=<seconds>` | Sets the time window |
| `match=<text>` | Sets the filter |
| `device=<key>` | Shows one device only |
| `normalised=1` | Starts in the normalised mode |
| `which=changed` or `which=readings` | Sets the value selection |
| `log=0` | Starts with linear time |

## Troubleshooting

| Problem | Cause | Action |
| --- | --- | --- |
| "The recorder did not answer" | WEB.OsApi does not reply | Make sure that WEB.OsApi runs |
| "Nothing recorded in this window yet." | No data in the time window | Select a longer window |
| "Could not read that snapshot" | The request for the rig failed | Click a different tick |
| A line stops | The recorder stored a gap, or the data is too old | Check the device on the bench |
| A value reads `—` | No value is valid at that time | Move the cursor to a recorded time |
| A value reads `OL` | The instrument reported an overload | Check the input of the instrument |

## Limits

- The app holds a value for a maximum of 300 seconds after the last record of the device.
- The app keeps your selections in this browser only.
- The app reads data. It does not change instruments.
