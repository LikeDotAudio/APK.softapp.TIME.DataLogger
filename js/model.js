// Part of the APK.audio project — http://APK.audio — made by Anthony Kuzub
// MIT Licence. Free, for everyone, for ever. Full text in LICENSE at the root.
/*
 * DATA LOGGER — the model. No DOM here: node --test reads this file as it is.
 *
 *   series   one value of one device over time: a reading (Reading/…) or a
 *            setting NAB ALL read (Nab/…), straight from /api/os/captures/peak.
 *            A number is `points` [[ts, mean, min, max]], held from one point
 *            to the next (the recorder keeps a setting again only when it
 *            changes), up to `until` — the device's newest captured rig.
 *            A word (SIN, TRIG, NORM) is `changes` [[ts, text]], held the same.
 *   band     the numbers that share a unit. Values with different units never
 *            share a y-scale: each unit is its own band with its own axis
 *            (or, normalised, each series 0…100 % of its own range in the band).
 *   readout  every series' value at one moment, with its unit — what the
 *            crosshair shows.
 *
 * window.DataLoggerModel in the page; module.exports under node.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DataLoggerModel = api;
}(typeof self !== 'undefined' ? self : this, () => {
  'use strict';

  const OVERLOAD = 9.9e37;                       // SCPI's own "overload" answer: drawn red, never scaled
  /* A bucket's mean that held one overload is not a reading either: (9.9e37 + x) / n is
     still far past anything a bench measures, so anything past 1e30 is read as OL. */
  const isOL = (v) => Math.abs(v) >= 1e30;
  const TRANSPORT = new Set(['Read', 'Write', 'Reply', 'SelfTest']);   // the wire and the test, not the device
  const NO_PREFIX = /^(°|%|dB|ppm|on\/off|—)/i;
  const UNITLESS = '—';
  const ON_OFF = 'on/off';

  // ------------------------------------------------------------- values
  function num(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v !== 'string') return null;
    const s = v.trim();
    if (s === 'true') return 1;
    if (s === 'false') return 0;
    return /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s) ? Number(s) : null;
  }

  /* One spelling per unit, so Ohm and Ω land on one axis. */
  function normUnit(u) {
    const s = String(u ?? '').trim();
    if (!s) return '';
    if (/^ohms?$/i.test(s)) return 'Ω';
    if (/^(deg|degrees?)$/i.test(s)) return '°';
    if (/^(pct|percent)$/i.test(s)) return '%';
    return s;
  }

  function fmt(v, unit) {
    if (v == null || Number.isNaN(v)) return '—';
    if (isOL(v)) return 'OL';
    if (!unit || NO_PREFIX.test(unit)) return `${+v.toPrecision(6)}`;
    const a = Math.abs(v);
    if (a === 0) return '0 ';
    for (const [m, p] of [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']]) {
      if (a >= m * 0.99995) return `${+(v / m).toPrecision(5)} ${p}`;
    }
    return `${v.toExponential(3)} `;
  }
  /* "1 kHz", "100 mV", "50 %", "0" — a value with its unit, as a person reads it. */
  function withUnit(v, unit) {
    const text = fmt(v, unit);
    if (text === '—' || text === 'OL') return text;
    if (unit === ON_OFF) return v ? 'on' : 'off';
    if (!unit || unit === UNITLESS) return text.trim();
    return text.includes(' ') ? `${text}${unit}` : `${text} ${unit}`;   // "1 k" + Hz, "50" + %
  }

  // ------------------------------------------------------------- names (the server's own: capture_setups.auto_name / auto_alias)
  function autoName(key) {
    const parts = String(key).split('/');
    if (parts.length >= 4) {
      const last = parts[parts.length - 1];
      return `${parts[1]} ${parts[2]} · ${last.startsWith('Dev') ? last.slice(3) : last}`;
    }
    return parts.slice(1).join('/') || key;
  }
  function autoAlias(leaf) {
    const parts = String(leaf).split('/');
    let tail = parts[parts.length - 1];
    if ((tail === 'value' || tail === 'Value') && parts.length >= 3) tail = `${parts[parts.length - 2]} ${tail}`;
    if (tail.startsWith('Get_')) tail = tail.slice(4);
    return tail.replace(/_/g, ' ').trim() || leaf;
  }

  /* A reading, a setting, or no series at all (the wire, traces, screens). Same
     rule as routes_capture_setups.describe; `settable` = NAB ALL's commands for the unit. */
  function roleOf(leaf, leaves, settable) {
    if (TRANSPORT.has(leaf)) return null;
    if (leaf.startsWith('Nab/')) return 'setting';
    if (!leaf.startsWith('Reading/')) return null;
    const command = leaf.slice('Reading/'.length);
    if (leaves && leaves.has(`Nab/${command}`)) return null;     // NAB ALL has it: said once
    if (settable && settable.size) return settable.has(command) ? 'setting' : 'reading';
    return /^(Get_|Read_IDN)/.test(command) ? 'setting' : 'reading';
  }

  const seriesId = (device, leaf) => `${device} › ${leaf}`;

  // ------------------------------------------------------------- building
  /* Units the recorder knows for a device beside what the record carries:
     /recording's describe() (the model's library), then a person's setup. */
  function unitsFor(device, recording, setups) {
    const out = {};
    const setup = setups && setups[device];
    if (setup && setup.units) for (const [leaf, u] of Object.entries(setup.units)) if (u) out[leaf] = u;
    const row = recording && (recording.devices || []).find((d) => d.device === device);
    if (row) {
      for (const [leaf, u] of Object.entries(row.units || {})) if (u) out[leaf] = out[leaf] || u;
      for (const r of [...(row.readings || []), ...(row.settings || [])]) if (r.unit) out[r.leaf] = out[r.leaf] || r.unit;
    }
    return out;
  }

  /**
   * Every series of every device, from /peak answers.
   *   peaks      { deviceKey: <GET /api/os/captures/peak?device=… body> }
   *   recording  <GET /api/os/captures/recording body> (units, aliases, NAB ALL's settable list)
   *   setups     { deviceKey: setup } (GET /api/os/captures/setups .setups)
   *   ticks      { deviceKey: [ts…] } (GET /api/os/captures/timeline .lanes): a value holds to the newest tick
   */
  function buildSeries(peaks, { recording = null, setups = {}, ticks = {} } = {}) {
    const out = [];
    for (const device of Object.keys(peaks || {}).sort()) {
      const body = peaks[device];
      const records = ((body && body.records) || []).map((r) => r.recording).filter((r) => r && r.device === device);
      const leaves = new Set(records.map((r) => r.leaf));
      const row = recording && (recording.devices || []).find((d) => d.device === device);
      const settable = new Set(((row && row.nab && row.nab.settings) || []));
      const units = unitsFor(device, recording, setups);
      const aliases = Object.assign({}, (row && row.aliases) || {}, (setups[device] && setups[device].aliases) || {});
      const lastTick = (ticks[device] || []).reduce((m, t) => Math.max(m, t), 0);
      const lastRecord = records.reduce((m, r) => Math.max(m, r.last_ts || 0), 0);
      for (const r of records) {
        const role = roleOf(r.leaf, leaves, settable);
        if (!role || r.kind === 'pictures') continue;
        const unit = normUnit(r.unit || units[r.leaf] || '');
        const numeric = r.kind === 'numeric' && (r.series || []).length > 0;
        const s = {
          id: seriesId(device, r.leaf), device, leaf: r.leaf, role, unit,
          alias: aliases[r.leaf] || autoAlias(r.leaf),
          kind: numeric ? 'numeric' : 'state',
          bucket: r.bucket_seconds || 0,
          points: [], changes: [],
          // THE GAP (owner 2026-11-12): the one stored NULL the recorder writes when a unit is
          // tombstoned. Nothing is held across it: a line, a word and a lookup all stop there.
          gaps: (r.changes || []).filter((c) => c[1] == null).map((c) => c[0]).sort((a, b) => a - b),
          first: r.first_ts, until: Math.max(r.last_ts || 0, lastTick, lastRecord),
          distinct: r.distinct || 0, now: r.now,
        };
        if (numeric) {
          s.points = r.series.map((p) => [p[0], p[1], p[2], p[3]]).sort((a, b) => a[0] - b[0]);
        } else {
          s.changes = (r.changes || []).filter((c) => c[1] != null).map((c) => [c[0], String(c[1])]).sort((a, b) => a[0] - b[0]);
          if (!s.changes.length && r.now != null) s.changes.push([r.first_ts ?? r.last_ts, String(r.now)]);
          if (!s.changes.length) continue;
        }
        out.push(s);
      }
    }
    return out;
  }

  /* What /recording says now, appended: a number as a new point, a word when it changed. */
  function applyLive(series, recording) {
    const byId = new Map(series.map((s) => [s.id, s]));
    let added = 0;
    for (const row of (recording && recording.devices) || []) {
      const ts = row.ts;
      if (!ts) continue;
      for (const r of [...(row.readings || []), ...(row.settings || [])]) {
        const s = byId.get(seriesId(row.device, r.leaf));
        if (!s) continue;
        if (!s.unit && r.unit) s.unit = normUnit(r.unit);
        if (s.kind === 'numeric') {
          const v = num(r.value);
          const tail = s.points[s.points.length - 1];
          if (v != null && (!tail || tail[0] < ts)) { s.points.push([ts, v, v, v]); added++; }
        } else {
          const tail = s.changes[s.changes.length - 1];
          if (!tail || (tail[0] < ts && tail[1] !== String(r.value))) { s.changes.push([ts, String(r.value)]); added++; }
        }
        s.until = Math.max(s.until || 0, ts);
      }
    }
    return added;
  }

  // ------------------------------------------------------------- reading a series at a moment
  /* The last entry at or before t (binary search), or -1. */
  function lastAtOrBefore(list, t) {
    let lo = 0, hi = list.length - 1, at = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid][0] <= t) { at = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return at;
  }

  /* The first gap after t (Infinity when none): where a value held from t stops. */
  function gapAfter(s, t) {
    for (const g of s.gaps || []) if (g > t) return g;
    return Infinity;
  }

  /* A series' value at t: held from the last point at or before it, up to `until`
     (plus a little slack for live points); null before it began or after it stopped. */
  function valueAt(s, t, slack = 0) {
    const list = s.kind === 'numeric' ? s.points : s.changes;
    if (!list.length) return null;
    if (t > Math.max(s.until || 0, list[list.length - 1][0]) + slack) return null;
    const i = lastAtOrBefore(list, t);
    if (i < 0) return null;
    if (gapAfter(s, list[i][0]) <= t) return null;      // in the gap: nothing is read
    const v = list[i][1];
    return s.kind === 'numeric' && (isOL(v) || isOL(list[i][3])) ? OVERLOAD : v;
  }

  /* A band's key: the unit; a number with no unit that only says 0/1 is on/off. */
  function isBinary(s) {
    return s.kind === 'numeric' && s.points.length > 0 && s.points.every((p) => (p[1] === 0 || p[1] === 1) && p[2] >= 0 && p[3] <= 1);
  }
  function unitKey(s) {
    if (s.kind !== 'numeric') return null;
    if (s.unit) return s.unit;
    return isBinary(s) ? ON_OFF : UNITLESS;
  }

  /* The range a series covers in [from, to]: the points inside, and the value held into `from`. */
  function rangeIn(s, from, to) {
    let lo = Infinity, hi = -Infinity, tiny = Infinity, overload = false;
    const take = (a, b) => {
      if (isOL(a) || isOL(b)) { overload = true; return; }
      lo = Math.min(lo, a); hi = Math.max(hi, b);
      for (const v of [a, b]) if (v !== 0) tiny = Math.min(tiny, Math.abs(v));
    };
    const i = lastAtOrBefore(s.points, from);
    if (i >= 0 && (s.until || 0) >= from) take(s.points[i][1], s.points[i][3]);
    for (let j = Math.max(0, i + 1); j < s.points.length; j++) {
      const p = s.points[j];
      if (p[0] > to) break;
      if (isOL(p[3]) || isOL(p[1])) { overload = true; if (!isOL(p[2])) take(p[2], p[2]); continue; }   // the band shows what was not OL
      take(Math.min(p[1], p[2]), Math.max(p[1], p[3]));
    }
    return { lo, hi, tiny, overload };
  }

  /* Pad a degenerate range so a flat line sits mid-band, never on an edge. */
  function padded(lo, hi) {
    if (!Number.isFinite(lo)) return [0, 1];
    if (hi === lo) { const pad = Math.abs(hi) * 0.1 || 1; return [lo - pad, hi + pad]; }
    const pad = (hi - lo) * 0.06;
    return [lo - pad, hi + pad];
  }

  /**
   * The numbers grouped by unit, each group one band with its own scale over [from, to].
   * Order: the unit with the most series first, unitless and on/off last; a tie by name.
   */
  function groupByUnit(series, from, to) {
    const groups = new Map();
    for (const s of series) {
      const key = unitKey(s);
      if (key == null) continue;
      let g = groups.get(key);
      if (!g) { g = { key, unit: key, series: [], lo: Infinity, hi: -Infinity, tiny: Infinity, overload: false }; groups.set(key, g); }
      g.series.push(s);
      const r = rangeIn(s, from, to);
      s.range = r;
      g.lo = Math.min(g.lo, r.lo); g.hi = Math.max(g.hi, r.hi); g.tiny = Math.min(g.tiny, r.tiny);
      g.overload = g.overload || r.overload;
    }
    const last = (k) => (k === ON_OFF ? 2 : k === UNITLESS ? 1 : 0);
    return [...groups.values()].map((g) => {
      // A band whose values span more than LOG_DECADES decades (100 mV beside 1 kV, a 5 MV/s
      // slew beside 60 V) is drawn symmetric-log: linear inside ±tiny, a decade a step past it,
      // so no one value flattens the rest. Hover still reads the real value.
      const span = Math.max(Math.abs(g.lo), Math.abs(g.hi)) / g.tiny;
      g.log = g.key !== ON_OFF && Number.isFinite(span) && Math.log10(span) > LOG_DECADES;
      if (g.log) {
        g.c = g.tiny;
        const pad = (symlog(g.hi, g.c) - symlog(g.lo, g.c)) * 0.06 || 1;
        g.flo = symlog(g.lo, g.c) - pad; g.fhi = symlog(g.hi, g.c) + pad;
        return g;
      }
      const [lo, hi] = g.key === ON_OFF ? [-0.15, 1.15] : padded(g.lo, g.hi);
      return Object.assign(g, { lo, hi });
    }).sort((a, b) => last(a.key) - last(b.key) || b.series.length - a.series.length || a.key.localeCompare(b.key));
  }

  const LOG_DECADES = 3;
  const symlog = (v, c) => Math.sign(v) * Math.log10(1 + Math.abs(v) / c);

  /* Where a value sits on a band's own axis, 0 (bottom) … 1 (top). */
  function scale(g, v) {
    if (g.log) return (symlog(v, g.c) - g.flo) / (g.fhi - g.flo);
    return (v - g.lo) / (g.hi - g.lo);
  }

  /* Where a value sits in its band, 0 (bottom) … 1 (top): on the band's shared
     scale, or — normalised — on the series' own range. */
  function position(g, s, v, normalised) {
    if (normalised && g.key !== ON_OFF) {
      const [lo, hi] = padded(s.range ? s.range.lo : g.lo, s.range ? s.range.hi : g.hi);
      return (v - lo) / (hi - lo);
    }
    return scale(g, v);
  }

  /* A band's axis: [{v, at}] — linear: nice round values; log: 0 and the decades
     (thinned to about `want`); on/off: 0 and 1. `at` is 0 (bottom) … 1 (top). */
  function axisTicks(g, want = 3) {
    let values;
    if (g.key === ON_OFF) values = [0, 1];
    else if (!g.log) values = niceTicks(g.lo, g.hi, want);
    else {
      const top = Math.max(Math.abs(g.lo), Math.abs(g.hi));
      const k0 = Math.ceil(Math.log10(g.c)), k1 = Math.floor(Math.log10(top));
      const every = Math.max(1, Math.ceil((k1 - k0 + 1) / Math.max(1, want)));
      const decades = [];
      for (let k = k1; k >= k0; k -= every) decades.push(10 ** k);
      values = [...decades.filter((d) => d <= g.hi).reverse(), ...(g.lo <= 0 && g.hi >= 0 ? [0] : []),
        ...decades.filter((d) => -d >= g.lo).map((d) => -d)];
    }
    return values.map((v) => ({ v, at: scale(g, v) })).filter((t) => t.at >= -1e-9 && t.at <= 1 + 1e-9);
  }

  /* Every series' value at t, with its unit: what the crosshair says. */
  function readout(series, t, slack = 0) {
    return series.map((s) => {
      const value = valueAt(s, t, slack);
      const key = unitKey(s);
      const n = s.kind === 'numeric' ? value : null;
      const text = value == null ? '—' : s.kind === 'numeric' ? withUnit(n, key) : String(value);
      return { id: s.id, device: s.device, leaf: s.leaf, alias: s.alias, unit: key || '', kind: s.kind, value, text };
    });
  }

  /* Nice round ticks for an axis from lo to hi, about `want` of them. */
  function niceTicks(lo, hi, want = 4) {
    if (!(hi > lo)) return [lo];
    const raw = (hi - lo) / Math.max(1, want);
    const mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || 10 * mag;
    const out = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : +v.toPrecision(12));
    return out;
  }

  // ------------------------------------------------------------- what shows
  /**
   * The series a person asked to see.
   *   match         text in the device key or name, the leaf, or the alias
   *   which         'all' | 'changed' (a setting that never changed is left out) | 'readings'
   *   hiddenDevices, hiddenSeries, soloDevices, soloSeries   Sets of device keys / series ids
   *   names         { deviceKey: name a person gave it }
   */
  function visible(series, opts = {}) {
    const m = String(opts.match || '').trim().toLowerCase();
    const hd = opts.hiddenDevices || new Set(), hs = opts.hiddenSeries || new Set();
    const sd = opts.soloDevices || new Set(), ss = opts.soloSeries || new Set();
    const names = opts.names || {};
    return series.filter((s) => {
      if (opts.which === 'readings' && s.role !== 'reading') return false;
      if (opts.which === 'changed' && s.role === 'setting' && changes(s) < 2) return false;
      if (sd.size || ss.size) { if (!sd.has(s.device) && !ss.has(s.id)) return false; }
      if (hd.has(s.device) || hs.has(s.id)) return false;
      if (!m) return true;
      return [s.device, names[s.device] || autoName(s.device), s.leaf, s.alias].some((x) => String(x).toLowerCase().includes(m));
    });
  }
  /* How many different values a series held: distinct from the recorder, or counted. */
  function changes(s) {
    if (s.kind === 'state') return Math.max(s.distinct || 0, new Set(s.changes.map((c) => c[1])).size);
    return Math.max(s.distinct || 0, new Set(s.points.map((p) => p[1])).size);
  }

  // ------------------------------------------------------------- the snapshot
  /* One rig (GET /api/os/captures/rig body) as table rows: readings first, then settings. */
  function snapshotRows(rig) {
    const v = (rig && rig.view) || {};
    const row = (kind) => (r) => ({ kind, alias: r.alias || autoAlias(r.leaf), name: r.name, leaf: r.leaf, value: String(r.value ?? ''), unit: normUnit(r.unit) });
    return [...(v.readings || []).map(row('reading')), ...(v.settings || []).map(row('setting'))];
  }

  /* The snapshot table's row→IFC mapping (ROAD-3598: every table offers IFC beside CSV). APKTable
     'data-logger-snapshot' takes it as opts.ifc: each row shown is one IfcPerformanceHistory (Name the
     alias, Identification the leaf, ObjectType reading | setting, LifeCyclePhase 'Operation') with
     APK_CaptureValue (Device, Leaf, Reads verbatim, Unit, Kind, CapturedAt). `picked()` gives the
     snapshot shown, { device, ts } (ts in seconds); the GlobalIds hang off it, so the same tick
     exports to the same file. */
  function snapshotIfc(picked) {
    const now = () => (typeof picked === 'function' ? picked() : picked) || {};
    const at = () => { const t = Number(now().ts); return Number.isFinite(t) ? new Date(t * 1000).toISOString().slice(0, 19) : null; };
    return {
      get file() { const p = now(); return `snapshot_${String(p.device || 'device').replace(/[^A-Za-z0-9_-]+/g, '_')}_${Math.floor(Number(p.ts) || 0)}`; },
      get project() { return `Snapshot ${now().device || ''}`.trim(); },
      get roles() { const p = now(); return ['data-logger', String(p.device || ''), String(Math.floor(Number(p.ts) * 1000) || 0)]; },
      row: (r) => ({
        entity: 'IfcPerformanceHistory',
        key: `${r.kind}/${r.leaf}`,
        name: r.alias || r.leaf || null,
        identification: r.leaf || null,
        objectType: r.kind || null,
        lifeCyclePhase: 'Operation',
        psets: {
          APK_CaptureValue: {
            Device: now().device ? { value: String(now().device), measure: 'IfcIdentifier' } : null,
            Leaf: r.leaf ? { value: r.leaf, measure: 'IfcIdentifier' } : null,
            Reads: r.value !== '' && r.value != null ? { value: String(r.value), measure: 'IfcText' } : null,
            Unit: r.unit || null,
            Kind: r.kind || null,
            CapturedAt: at() ? { value: at(), measure: 'IfcDateTime' } : null,
          },
        },
      }),
    };
  }

  /* The tick nearest t on a device's timeline (or null). */
  function nearestTick(ticks, t) {
    if (!ticks || !ticks.length) return null;
    const i = lastAtOrBefore(ticks.map((x) => [x]), t);
    const a = i >= 0 ? ticks[i] : null, b = i + 1 < ticks.length ? ticks[i + 1] : null;
    if (a == null) return b;
    if (b == null) return a;
    return t - a <= b - t ? a : b;
  }

  /* A stable colour slot per device: its place among all device keys, sorted. Slots
     1-8 are the categorical hues; past eight, the dash pattern carries the rest. */
  function deviceSlots(devices) {
    const out = {};
    [...new Set(devices)].sort().forEach((d, i) => { out[d] = { hue: i % 8, dash: Math.floor(i / 8) % 3 }; });
    return out;
  }

  return {
    OVERLOAD, isOL, UNITLESS, ON_OFF, num, normUnit, fmt, withUnit, autoName, autoAlias, roleOf, seriesId,
    unitsFor, buildSeries, applyLive, lastAtOrBefore, gapAfter, valueAt, isBinary, unitKey, rangeIn, padded,
    groupByUnit, scale, position, axisTicks, symlog, readout, niceTicks, visible, changes, snapshotRows, snapshotIfc, nearestTick, deviceSlots,
  };
}));
