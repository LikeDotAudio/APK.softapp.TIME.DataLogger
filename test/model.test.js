// Part of the APK.audio project — http://APK.audio — made by Anthony Kuzub
// MIT Licence. Free, for everyone, for ever. Full text in LICENSE at the root.
// The Data Logger's model against answers captured from the live recorder
// (test/fixtures/captures.json: /peak, /recording, /setups, /timeline, /rig).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const M = require('../js/model.js');

const F = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'captures.json'), 'utf8'));
const GEN = 'visa/Generator/33210A/DevMY48000299';
const DMM = 'visa/DMM/34401A/DevttyUSB0';
const PWR = 'visa/Power/66102A/Dev730-1';
const build = () => M.buildSeries(F.peak, { recording: F.recording, setups: F.setups.setups, ticks: F.timeline.lanes });
const find = (all, device, leaf) => all.find((s) => s.device === device && s.leaf === leaf);

test('every reading and setting of every device is a series; the wire is not', () => {
  const all = build();
  assert.deepEqual([...new Set(all.map((s) => s.device))].sort(), [DMM, GEN, PWR]);
  for (const s of all) {
    assert.ok(!['Read', 'Write', 'Reply', 'SelfTest'].includes(s.leaf), `${s.leaf} is the wire, not a value`);
    assert.ok(s.leaf.startsWith('Reading/') || s.leaf.startsWith('Nab/'));
    assert.ok(s.kind === 'numeric' ? s.points.length > 0 : s.changes.length > 0);
  }
  // the generator's settings, as the snapshot shows them
  const freq = find(all, GEN, 'Reading/generator_settings/frequency');
  assert.equal(freq.kind, 'numeric');
  assert.equal(freq.unit, 'Hz');
  assert.equal(freq.points[0][1], 1000);
  assert.equal(find(all, GEN, 'Reading/burst_settings/period').unit, 's');
  assert.equal(find(all, GEN, 'Reading/shape_settings/output_load').unit, 'Ω', 'Ohm is spelled Ω');
  assert.equal(find(all, GEN, 'Reading/burst_settings/phase').unit, '°');
  // words are states
  for (const [leaf, word] of [['Reading/generator_settings/function', 'SIN'], ['Reading/burst_settings/mode', 'TRIG'], ['Reading/shape_settings/output_polarity', 'NORM']]) {
    const s = find(all, GEN, leaf);
    assert.equal(s.kind, 'state', leaf);
    assert.equal(s.changes[s.changes.length - 1][1], word);
  }
});

test('a NAB ALL setting is said once: Reading/<cmd> is dropped when Nab/<cmd> exists', () => {
  const leaves = new Set(['Nab/Get_Func', 'Reading/Get_Func', 'Reading/meter_reading/value']);
  assert.equal(M.roleOf('Reading/Get_Func', leaves), null);
  assert.equal(M.roleOf('Nab/Get_Func', leaves), 'setting');
  assert.equal(M.roleOf('Reading/meter_reading/value', leaves), 'reading');
  assert.equal(M.roleOf('Reading/Get_Ese', new Set(), new Set(['Get_Ese'])), 'setting');
  assert.equal(M.roleOf('Write', leaves), null);
});

test('a value holds to the device\'s newest tick: a setting kept once still reads across the window', () => {
  const all = build();
  const freq = find(all, GEN, 'Reading/generator_settings/frequency');
  const ticks = F.timeline.lanes[GEN];
  assert.equal(freq.until, Math.max(...ticks, freq.until));
  assert.ok(freq.until >= ticks[ticks.length - 1]);
  const mid = (freq.points[0][0] + freq.until) / 2;
  assert.equal(M.valueAt(freq, mid), 1000);
  assert.equal(M.valueAt(freq, freq.points[0][0] - 1), null, 'nothing before it began');
  assert.equal(M.valueAt(freq, freq.until + 3600), null, 'nothing after it stopped');
});

test('values are grouped by unit: one band per unit, unitless and on/off last', () => {
  const all = build();
  const [from, to] = F.peak[DMM].span;
  const bands = M.groupByUnit(all, from, to);
  const keys = bands.map((b) => b.key);
  assert.equal(new Set(keys).size, keys.length, 'one band per unit');
  for (const u of ['Hz', 'V', 'A', 's', 'Ω', '%']) assert.ok(keys.includes(u), `a ${u} band`);
  assert.deepEqual(keys.slice(-2).filter((k) => k === M.UNITLESS || k === M.ON_OFF).length > 0, true);
  const rank = (k) => (k === M.ON_OFF ? 2 : k === M.UNITLESS ? 1 : 0);
  for (let i = 1; i < keys.length; i++) assert.ok(rank(keys[i - 1]) <= rank(keys[i]), `${keys[i - 1]} before ${keys[i]}`);
  for (const b of bands) {
    for (const s of b.series) assert.equal(M.unitKey(s), b.key);
    assert.ok(b.hi > b.lo, `${b.key} has a range`);
  }
  // the Hz band holds the generator's 1 kHz and the meter's measured frequency on one scale
  const hz = bands.find((b) => b.key === 'Hz');
  assert.ok(hz.series.some((s) => s.device === GEN) && hz.series.some((s) => s.device === DMM));
  assert.ok(hz.lo <= 100 && hz.hi >= 1000);
  // no state rides a numeric band
  assert.ok(bands.every((b) => b.series.every((s) => s.kind === 'numeric')));
});

test('a 0/1 value with no unit is on/off; positions sit inside the band, normalised or not', () => {
  const all = build();
  const out = find(all, GEN, 'Reading/generator_settings/output');
  assert.equal(M.unitKey(out), M.ON_OFF);
  assert.equal(M.withUnit(0, M.ON_OFF), 'off');
  const [from, to] = F.peak[DMM].span;
  const bands = M.groupByUnit(all, from, to);
  for (const b of bands) {
    for (const s of b.series) {
      const v = M.valueAt(s, s.points[s.points.length - 1][0]);
      if (v == null || M.isOL(v)) continue;
      for (const normalised of [false, true]) {
        const y = M.position(b, s, v, normalised);
        assert.ok(y >= 0 && y <= 1, `${s.id} at ${y} (${normalised ? 'normalised' : 'shared'})`);
      }
    }
  }
});

test('hover: the readout gives every series its value at that time, with its unit', () => {
  const all = build();
  const dmm = find(all, DMM, 'Reading/RoundRobin/FREQ');
  assert.equal(dmm.unit, 'Hz');
  const [t, mean] = dmm.points[Math.floor(dmm.points.length / 2)];
  const rows = M.readout(all, t);
  assert.equal(rows.length, all.length, 'one row per series');
  const row = rows.find((r) => r.id === dmm.id);
  assert.equal(row.value, mean);
  assert.match(row.text, /Hz$/);
  const gen = rows.find((r) => r.leaf === 'Reading/generator_settings/frequency');
  if (gen.value != null) assert.equal(gen.text, '1 kHz');
  const fn = rows.find((r) => r.leaf === 'Reading/generator_settings/function');
  if (fn.value != null) assert.equal(fn.text, 'SIN');
  // just after a point, the point's value holds
  assert.equal(M.valueAt(dmm, t + 1e-3), mean);
});

test('hover lookup is a binary search: the last entry at or before t', () => {
  const list = [[10, 'a'], [20, 'b'], [30, 'c']];
  assert.equal(M.lastAtOrBefore(list, 5), -1);
  assert.equal(M.lastAtOrBefore(list, 10), 0);
  assert.equal(M.lastAtOrBefore(list, 29.9), 1);
  assert.equal(M.lastAtOrBefore(list, 99), 2);
  const s = { kind: 'state', changes: list, until: 40 };
  assert.equal(M.valueAt(s, 25), 'b');
  assert.equal(M.valueAt(s, 41), null);
  assert.equal(M.valueAt(s, 41, 5), 'c');
  assert.equal(M.nearestTick([10, 20, 30], 24), 20);
  assert.equal(M.nearestTick([10, 20, 30], 26), 30);
  assert.equal(M.nearestTick([10, 20, 30], 1), 10);
});

test('live values from /recording extend the series', () => {
  const all = build();
  const freq = find(all, GEN, 'Reading/generator_settings/frequency');
  const fn = find(all, GEN, 'Reading/generator_settings/function');
  const later = Math.max(freq.until, fn.until) + 30;
  const n = M.applyLive(all, { devices: [{ device: GEN, ts: later, readings: [
    { leaf: 'Reading/generator_settings/frequency', value: '+2.0E+03', unit: 'Hz' },
    { leaf: 'Reading/generator_settings/function', value: 'SQU', unit: '' },
  ], settings: [] }] });
  assert.equal(n, 2);
  assert.equal(M.valueAt(freq, later), 2000);
  assert.equal(M.valueAt(fn, later), 'SQU');
  assert.equal(freq.until, later);
});

test('the filter, solo and hide pick what is plotted', () => {
  const all = build();
  assert.equal(M.visible(all, {}).length, all.length);
  const onlyGen = M.visible(all, { soloDevices: new Set([GEN]) });
  assert.ok(onlyGen.length > 0 && onlyGen.every((s) => s.device === GEN));
  const noGen = M.visible(all, { hiddenDevices: new Set([GEN]) });
  assert.ok(noGen.every((s) => s.device !== GEN));
  assert.equal(noGen.length + onlyGen.length, all.length);
  const freq = find(all, GEN, 'Reading/generator_settings/frequency');
  assert.deepEqual(M.visible(all, { soloSeries: new Set([freq.id]) }).map((s) => s.id), [freq.id]);
  assert.ok(!M.visible(all, { hiddenSeries: new Set([freq.id]) }).includes(freq));
  const matched = M.visible(all, { match: 'frequency' });
  assert.ok(matched.length && matched.every((s) => /frequency/i.test(s.leaf + s.alias + s.device)));
  assert.ok(M.visible(all, { which: 'readings' }).every((s) => s.role === 'reading'));
  const changed = M.visible(all, { which: 'changed' });
  assert.ok(changed.every((s) => s.role !== 'setting' || M.changes(s) >= 2));
});

test('the snapshot table rows come from the rig view, readings then settings, with units', () => {
  const rows = M.snapshotRows(F.rig);
  assert.equal(rows.length, F.rig.view.readings.length + F.rig.view.settings.length);
  const i = rows.findIndex((r) => r.kind === 'setting');
  assert.ok(rows.slice(0, i).every((r) => r.kind === 'reading'));
  const freq = rows.find((r) => r.leaf === 'Reading/generator_settings/frequency');
  assert.equal(freq.unit, 'Hz');
  assert.equal(M.num(freq.value), 1000);
});

test('formatting: SI prefixes, units, overload, ticks', () => {
  assert.equal(M.withUnit(1000, 'Hz'), '1 kHz');
  assert.equal(M.withUnit(0.01, 's'), '10 ms');
  assert.equal(M.withUnit(50, '%'), '50 %');
  assert.equal(M.withUnit(9.9e37, 'V'), 'OL');
  assert.equal(M.withUnit(12, M.UNITLESS), '12');
  assert.equal(M.num('+1.0000000000000E+03'), 1000);
  assert.equal(M.num('false'), 0);
  assert.equal(M.num('SIN'), null);
  assert.deepEqual(M.niceTicks(0, 1, 4), [0, 0.25, 0.5, 0.75, 1]);
  assert.equal(M.autoName(GEN), 'Generator 33210A · MY48000299');
  assert.equal(M.autoAlias('Reading/meter_reading/value'), 'meter reading value');
  const slots = M.deviceSlots([PWR, GEN, DMM]);
  assert.deepEqual(slots[DMM], { hue: 0, dash: 0 });
});

test('a band spanning more than three decades is drawn symmetric-log, and every tick sits inside it', () => {
  const mk = (id, v) => ({ id, device: 'd', leaf: id, kind: 'numeric', unit: 'V', points: [[0, v, v, v]], until: 100 });
  const [b] = M.groupByUnit([mk('a', 0.1), mk('b', 60), mk('c', 5e6), mk('d', -3e-3)], 0, 100);
  assert.equal(b.log, true);
  const at = (v) => M.position(b, null, v, false);
  assert.ok(at(-3e-3) < at(0.1) && at(0.1) < at(60) && at(60) < at(5e6), 'order kept');
  assert.ok(at(60) - at(0.1) > 0.2, 'the small values are not flattened by the 5 MV one');
  const ticks = M.axisTicks(b, 3);
  assert.ok(ticks.some((t) => t.v === 0));
  assert.ok(ticks.every((t) => t.at >= 0 && t.at <= 1));
  const [lin] = M.groupByUnit([mk('a', 1), mk('b', 60)], 0, 100);
  assert.equal(lin.log, false);
  // on the live fixture every band's axis stays inside it
  const all = build();
  for (const g of M.groupByUnit(all, ...F.peak[DMM].span)) for (const t of M.axisTicks(g)) assert.ok(t.at >= 0 && t.at <= 1, g.key);
});

test('a bucket whose mean holds an overload reads OL, never a huge number', () => {
  const s = { kind: 'numeric', points: [[0, 1, 1, 1], [10, 4.95e37, 2, 9.9e37], [20, 3, 3, 3]], until: 30 };
  assert.equal(M.valueAt(s, 12), M.OVERLOAD);
  assert.equal(M.withUnit(M.valueAt(s, 12), 'V'), 'OL');
  assert.equal(M.valueAt(s, 25), 3);
  const r = M.rangeIn(s, 0, 30);
  assert.equal(r.overload, true);
  assert.ok(r.hi <= 3 && r.lo >= 1);
});

test('the gap: a stored NULL stops a value — no line, no word, no lookup across it (owner 2026-11-12)', () => {
  const peaks = { 'visa/Load/6060B/Dev722': { records: [
    { recording: { device: 'visa/Load/6060B/Dev722', leaf: 'Reading/Measure_All/voltage', kind: 'numeric', unit: 'V', bucket_seconds: 10,
      series: [[0, 5, 5, 5], [10, 5.1, 5.1, 5.1]], changes: [[20, null]], first_ts: 0, last_ts: 20 } },
    { recording: { device: 'visa/Load/6060B/Dev722', leaf: 'Reading/Measure_All/mode', kind: 'text',
      changes: [[0, 'CURR'], [20, null]], first_ts: 0, last_ts: 20, now: null } },
  ] } };
  const series = M.buildSeries(peaks, { ticks: { 'visa/Load/6060B/Dev722': [0, 10, 100] } });
  const volt = series.find((x) => x.leaf.endsWith('voltage'));
  const mode = series.find((x) => x.leaf.endsWith('mode'));
  assert.deepEqual(volt.gaps, [20]);
  assert.equal(M.valueAt(volt, 15), 5.1, 'held before the gap');
  assert.equal(M.valueAt(volt, 50), null, 'nothing read inside the gap');
  assert.deepEqual(mode.changes, [[0, 'CURR']], 'a NULL is never the word "null"');
  assert.equal(M.valueAt(mode, 50), null);
  assert.equal(M.gapAfter(volt, 10), 20);
  assert.equal(M.gapAfter(volt, 20), Infinity);
});
