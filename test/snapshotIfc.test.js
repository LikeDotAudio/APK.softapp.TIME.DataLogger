// Part of the APK.audio project — http://APK.audio — made by Anthony Kuzub
// MIT Licence. Free, for everyone, for ever. Full text in LICENSE at the root.
// ROAD-3598: the snapshot table exports IFC beside CSV — each row an IfcPerformanceHistory with
// APK_CaptureValue (model.js snapshotIfc), written by THE ONE TABLE's writer (vendor/apk-table).
// DATALOGGER_IFC_OUT=<dir> writes the file there, for IfcOpenShell.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const M = require('../js/model.js');
const T = require('../vendor/apk-table/apk-table.js');

const F = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'captures.json'), 'utf8'));

test('a snapshot exports as one IfcPerformanceHistory per row, the same tick to the same file', () => {
  const rows = M.snapshotRows(F.rig);
  assert.ok(rows.length > 0);
  const picked = { device: 'visa/DMM/34401A/DevttyUSB0', ts: 1762430400.25 };
  const map = M.snapshotIfc(() => picked);
  const ifc = T.rowsToIfc(rows, map, { timestamp: '2026-11-06T12:00:00' });
  assert.equal(T.rowsToIfc(rows, map, { timestamp: '2026-11-06T12:00:00' }), ifc);
  assert.equal((ifc.match(/=IFCPERFORMANCEHISTORY\(/g) || []).length, rows.length);
  assert.match(ifc, /'Device',\$,IFCIDENTIFIER\('visa\/DMM\/34401A\/DevttyUSB0'\)/);
  assert.match(ifc, /'CapturedAt',\$,IFCDATETIME\('2025-11-06T12:00:00'\)/);
  assert.match(map.file, /^snapshot_visa_DMM_34401A_DevttyUSB0_1762430400$/);
  if (process.env.DATALOGGER_IFC_OUT) {
    fs.mkdirSync(process.env.DATALOGGER_IFC_OUT, { recursive: true });
    fs.writeFileSync(path.join(process.env.DATALOGGER_IFC_OUT, 'snapshot.ifc'), ifc);
  }
});
