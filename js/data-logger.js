// Part of the APK.audio project — http://APK.audio — made by Anthony Kuzub
// MIT Licence. Free, for everyone, for ever. Full text in LICENSE at the root.
/*
 * DATA LOGGER — the page. The model (series, unit bands, hover lookup) is js/model.js.
 *
 * One canvas, one time axis, three parts:
 *   TIMELINES  one row per recorded device, a tick per captured rig, red where it turned dead
 *   NUMBERS    one band per unit, every numeric series of every device overlaid in it,
 *              the colour the device's (slots 1-8, then a dash pattern), held between points
 *   WORDS      one thin row per word value, a segment per value it held
 * An overlay canvas carries the crosshair: every series' value at that moment is in the
 * readout on the right, with its unit; the series under the pointer is lifted and named.
 *
 * Kept up like Capture Timeline: /recording every 3 s (values now, extends the drawing
 * while LIVE), the series again every 30 s, the axis scrolling with the clock.
 * Mouse: drag the ruler to zoom into a stretch, double-click it for the whole window;
 * Ctrl/⌘ + wheel zooms about the cursor; Shift + wheel pans. Click: the snapshot.
 */
(() => {
  'use strict';

  const M = window.DataLoggerModel;
  const API = '/api/os/captures';
  const $ = (id) => document.getElementById(id);
  // the categorical hues, stepped for a dark surface (dataviz reference palette, dark column)
  const HUES = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#2fa52f', '#9085e9', '#e66767'];
  const DASH = [[], [6, 3], [2, 2]];
  const LIVE_EVERY_MS = 3000;
  const SERIES_EVERY_MS = 30000;
  const TRUST_S = 300;                  // owner rule: nothing unverified for 5 minutes is trusted — a value holds that long past its last rig
  const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400, 172800];
  const ROW = { header: 20, device: 16, band: 120, word: 14, gap: 6 };
  const RIGHT = 10;

  const view = { span: 3600, from: 0, to: 0, follow: true };
  const S = {
    devices: [], ticks: {}, attention: {}, peaks: {}, recording: null, setups: {}, counts: null,
    series: [], shown: [], bands: [], words: [], timelines: [], slots: {}, layout: [], height: 0,
    hiddenDevices: new Set(remember('hiddenDevices', [])), hiddenSeries: new Set(remember('hiddenSeries', [])),
    soloDevices: new Set(), soloSeries: new Set(), open: new Set(remember('open', [])),
    which: remember('which', 'all'), normalised: remember('normalised', false), match: '',
    logTime: remember('logTime', true),
    hover: null, hot: null, picked: null, fetched: null,
  };

  // ------------------------------------------------------------- small helpers
  function remember(key, fallback) {
    try { return JSON.parse(localStorage.getItem(`data-logger.${key}`)) ?? fallback; } catch (_) { return fallback; }
  }
  function keep(key, value) {
    try { localStorage.setItem(`data-logger.${key}`, JSON.stringify(value)); } catch (_) { /* private window */ }
  }
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const now = () => Date.now() / 1000;
  const when = (ts) => { const d = new Date(ts * 1000); return `${d.toLocaleDateString()} ${d.toLocaleTimeString()}`; };
  const hue = (text) => { let h = 0; for (const c of String(text)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 360; };

  async function getJson(url) {
    const res = await fetch(url);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `${res.status} ${res.statusText}`);
    return body;
  }

  /* At most `n` asks in flight: OsApi answers each /peak by reading the recorder's file. */
  async function inTurn(items, n, ask) {
    const out = new Array(items.length);
    let next = 0;
    const worker = async () => { while (next < items.length) { const i = next++; out[i] = await ask(items[i]); } };
    await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
    return out;
  }

  function nameOf(device) {
    const setup = S.setups[device];
    if (setup && setup.name) return setup.name;
    const row = S.recording && (S.recording.devices || []).find((d) => d.device === device);
    return (row && row.name) || M.autoName(device);
  }
  const slot = (device) => S.slots[device] || { hue: 0, dash: 0 };
  const colour = (device) => HUES[slot(device).hue];
  const names = () => Object.fromEntries(S.devices.map((d) => [d, nameOf(d)]));

  // ------------------------------------------------------------- loading
  async function loadIndex() {
    const since = view.from - (view.to - view.from) * 0.25;
    const [summary, timeline, setups] = await Promise.all([
      getJson(API),
      getJson(`${API}/timeline?since=${since}&readings=1&limit=20000`),
      getJson(`${API}/setups`).catch(() => ({ setups: {} })),
    ]);
    S.setups = setups.setups || {};
    const keys = new Set(Object.keys(timeline.lanes || {}));
    for (const row of summary.devices || []) if (row.readings > 0 && row.last >= since) keys.add(row.device);
    S.devices = [...keys].sort();
    S.ticks = timeline.lanes || {};
    S.attention = timeline.attention || {};
    S.counts = summary.recorder && summary.recorder.counts;
    S.slots = M.deviceSlots(S.devices);
    for (const key of Object.keys(S.peaks)) if (!keys.has(key)) delete S.peaks[key];
  }

  async function loadSeries() {
    const width = Math.max(200, plotWidth());
    const points = Math.max(60, Math.min(1000, Math.round(width / 2)));
    const span = view.to - view.from;
    const from = view.from - span * 0.25;   // a margin either side: a small pan needs no fetch
    const to = view.follow ? null : view.to + span * 0.25;
    const q = (key) => `${API}/peak?device=${encodeURIComponent(key)}&since=${from}${to ? `&until=${to}` : ''}&points=${points}`;
    const answers = await inTurn(S.devices, 6, (key) => getJson(q(key)).then((b) => [key, b])
      .catch((err) => { console.warn(`Data Logger: ${key}'s series did not come — ${err.message}`); return [key, null]; }));
    for (const [key, body] of answers) if (body) S.peaks[key] = body;
    S.fetched = { from, to: to || Infinity };
  }

  async function loadLive() {
    S.recording = await getJson(`${API}/recording`);
    for (const row of S.recording.devices || []) {
      const ticks = S.ticks[row.device];
      if (ticks && row.ts && (!ticks.length || ticks[ticks.length - 1] < row.ts)) ticks.push(row.ts);
    }
    M.applyLive(S.series, S.recording);
  }

  function rebuild() {
    S.series = M.buildSeries(S.peaks, { recording: S.recording, setups: S.setups, ticks: S.ticks });
    if (S.recording) M.applyLive(S.series, S.recording);
  }

  // ------------------------------------------------------------- what shows, and where
  function choose() {
    const filter = { match: S.match, which: S.which, names: names() };
    S.listed = M.visible(S.series, filter);
    S.shown = M.visible(S.series, Object.assign({}, filter, {
      hiddenDevices: S.hiddenDevices, hiddenSeries: S.hiddenSeries, soloDevices: S.soloDevices, soloSeries: S.soloSeries,
    }));
    S.words = S.shown.filter((s) => s.kind === 'state')
      .sort((a, b) => a.device.localeCompare(b.device) || a.alias.localeCompare(b.alias));
    const showing = new Set(S.shown.map((s) => s.device));
    const m = S.match.trim().toLowerCase();
    S.timelines = S.devices.filter((d) => {
      if (S.hiddenDevices.has(d)) return false;
      if (S.soloDevices.size || S.soloSeries.size) return showing.has(d);
      return !m || showing.has(d) || d.toLowerCase().includes(m) || nameOf(d).toLowerCase().includes(m);
    });
  }

  function layout() {
    S.bands = M.groupByUnit(S.shown.filter((s) => s.kind === 'numeric'), view.from, view.to);
    const rows = [];
    let y = 0;
    const add = (row) => { row.y = y; rows.push(row); y += row.h; };
    add({ type: 'header', h: ROW.header, text: 'Timelines — one tick per captured rig' });
    for (const d of S.timelines) add({ type: 'device', h: ROW.device, device: d });
    if (!S.timelines.length) add({ type: 'note', h: ROW.header, text: S.devices.length ? 'No device matches.' : 'Nothing recorded in this window yet.' });
    add({ type: 'header', h: ROW.header + ROW.gap, text: `Numbers — every reading and setting · ${S.normalised ? 'each normalised to its own range' : 'one axis per unit'}` });
    for (const g of S.bands) { add({ type: 'band', h: ROW.band, band: g }); y += ROW.gap; }
    if (!S.bands.length) add({ type: 'note', h: ROW.header, text: 'No numeric value in this window.' });
    add({ type: 'header', h: ROW.header + ROW.gap, text: 'Words — states held over time' });
    for (const s of S.words) add({ type: 'word', h: ROW.word, series: s });
    if (!S.words.length) add({ type: 'note', h: ROW.header, text: 'No word value in this window.' });
    S.layout = rows;
    S.height = y + 8;
  }

  // ------------------------------------------------------------- geometry
  const gutter = () => (window.innerWidth < 700 ? 96 : 150);
  const plotWidth = () => Math.max(50, $('plot').clientWidth - gutter() - RIGHT);
  // LOG TIME (owner 2026-11-11: "time slows down like a doppler effect, it
  // compresses log"). The right edge is wide; the further back a moment is,
  // the tighter it packs, until it passes off the left. Age from the right edge
  // is warped by ln(1 + age/knee): the last span/200 is near-linear, the rest
  // shrinks. The warp is monotonic, so every drawing and hover path that goes
  // through X / timeAtX is unchanged.
  const knee = () => Math.max(1, (view.to - view.from) / 200);
  const warpU = (age) => Math.log1p(Math.max(0, age) / knee()) / Math.log1p((view.to - view.from) / knee());
  const X = (t) => (S.logTime
    ? gutter() + (1 - warpU(view.to - t)) * plotWidth()
    : gutter() + ((t - view.from) / (view.to - view.from)) * plotWidth());
  const timeAtX = (x) => {
    const f = (x - gutter()) / plotWidth();
    if (!S.logTime) return view.from + f * (view.to - view.from);
    const k = knee();
    return view.to - k * Math.expm1((1 - f) * Math.log1p((view.to - view.from) / k));
  };

  function sized(canvas, h) {
    const dpr = window.devicePixelRatio || 1;
    if (h != null && canvas.style.height !== `${h}px`) canvas.style.height = `${h}px`;
    const w = canvas.clientWidth, hh = h ?? canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(hh * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(hh * dpr);
    }
    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, hh);
    return [g, w, hh];
  }

  function niceStep() {
    const want = (view.to - view.from) / Math.max(1, plotWidth() / 110);
    return STEPS.find((s) => s >= want) || 86400 * Math.ceil(want / 86400);
  }
  // The time grid. Linear: a nice step of wall-clock times. Log: round ages
  // back from the right edge (now, -5 s ... -1 d) at least 70 px apart, and a
  // minor line at every 1..9 of each decade, so the grid thickens into the past.
  // THE GRID FLOWS WITH THE TIME (owner 2026-11-11: "the grid needs to go with
  // it and be drawn with it"). Lines sit on wall-clock instants, so they ride
  // left with the data and squeeze together as they age. The step widens
  // (0.5 s, 1 s, 5 s ... 1 w) wherever lines would crowd closer than `gap` px;
  // each step divides the next, so a coarser line is always on a finer one's
  // instant and nothing jumps when the step changes. major = on the next step.
  function flowGrid(to, from, xOf, gap) {
    const STEP = [0.5, 1, 5, 10, 30, 60, 300, 600, 1800, 3600, 21600, 86400, 604800];
    const lines = [];
    let k = 0;
    let t = Math.floor(to / STEP[0]) * STEP[0];
    while (t > from && lines.length < 4000) {
      while (k < STEP.length - 1 && Math.abs(xOf(t) - xOf(t - STEP[k])) < gap) { k += 1; t = Math.floor(t / STEP[k]) * STEP[k]; }
      if (t <= from) break;
      const next = STEP[k + 1];
      lines.push({ t, major: !next || Math.abs(t / next - Math.round(t / next)) < 1e-9 });
      t -= STEP[k];
    }
    return lines;
  }
  function grid() {
    if (!S.logTime) {
      const step = niceStep();
      const majors = [], minors = [];
      for (let t = Math.ceil(view.from / step) * step; t < view.to; t += step) majors.push({ t, text: label(t, step) });
      const minor = step / 5;
      for (let t = Math.ceil(view.from / minor) * minor; t < view.to; t += minor) minors.push(t);
      return { majors, minors };
    }
    const span = view.to - view.from;
    const ago = (a) => (a === 0 ? (view.follow ? 'now' : label(view.to, 1))
      : a >= 86400 ? `-${+(a / 86400).toFixed(1)}d`
      : a >= 3600 ? `-${+(a / 3600).toFixed(1)}h`
      : a >= 60 ? `-${+(a / 60).toFixed(1)}m` : `-${a}s`);
    const majors = [], minors = [];
    let lastX = Infinity;
    for (const a of [0].concat(STEPS, [259200, 604800, 1209600, 2592000])) {
      if (a > span) break;
      const t = view.to - a, x = X(t);
      if (a && lastX - x < 70) continue;
      majors.push({ t, text: ago(a) }); lastX = x;
    }
    const flow = flowGrid(view.to, view.from, X, 7);
    for (const l of flow) minors.push(l.t);
    return { majors, minors, flow };
  }
  function label(t, step) {
    const d = new Date(t * 1000);
    if (step >= 86400) return d.toLocaleDateString();
    if (step >= 60) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }
  function clip(g, text, max) {
    if (g.measureText(text).width <= max) return text;
    let lo = 0, hi = text.length;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (g.measureText(`${text.slice(0, mid)}…`).width <= max) lo = mid; else hi = mid - 1; }
    return `${text.slice(0, lo)}…`;
  }

  // ------------------------------------------------------------- drawing
  function drawRuler() {
    const canvas = $('ruler');
    const [g, w, h] = sized(canvas);
    const { majors, minors } = grid();
    g.fillStyle = '#777'; g.font = '10px ui-monospace, monospace'; g.textBaseline = 'top';
    g.fillText(`${view.follow ? 'LIVE' : 'paused'}${S.logTime ? ' · log t' : ''}`, 8, 8);
    g.strokeStyle = '#444'; g.fillStyle = '#aaa';
    g.beginPath();
    for (const m of majors) {
      const x = Math.round(X(m.t)) + 0.5;
      g.moveTo(x, h - 8); g.lineTo(x, h);
      // the right-edge label sits left of its tick, or it would fall off the plot
      g.textAlign = S.logTime && m.t >= view.to ? 'right' : 'left';
      g.fillText(m.text, S.logTime && m.t >= view.to ? x - 3 : x + 3, 4);
    }
    g.textAlign = 'left';
    for (const t of minors) {
      const x = Math.round(X(t)) + 0.5;
      g.moveTo(x, h - 3); g.lineTo(x, h);
    }
    g.stroke();
    const n = now();
    if (n >= view.from && n <= view.to) { g.fillStyle = '#e5484d'; g.fillRect(X(n) - 1, 0, 2, h); }
    if (S.hover) {
      const x = X(S.hover.t);
      const text = label(S.hover.t, 1);
      g.font = '10px ui-monospace, monospace';
      const tw = g.measureText(text).width + 8;
      g.fillStyle = '#e0e0e0'; g.fillRect(Math.min(x - tw / 2, w - tw), 3, tw, 16);
      g.fillStyle = '#111'; g.fillText(text, Math.min(x - tw / 2, w - tw) + 4, 6);
    }
  }

  const bandY = (row, s, v) => row.y + row.h - 6 - Math.max(0, Math.min(1, M.position(row.band, s, v, S.normalised))) * (row.h - 12);

  function seriesPath(g, row, s) {
    const pts = s.points;
    const i0 = Math.max(0, M.lastAtOrBefore(pts, view.from));
    const end = Math.min(Math.max(s.until || 0, pts.length ? pts[pts.length - 1][0] : 0), view.to);
    let started = false, prevY = 0, lastT = null;
    const ol = [];
    g.beginPath();
    for (let j = i0; j < pts.length; j++) {
      const p = pts[j];
      const t = Math.max(p[0], view.from);
      if (M.isOL(p[1]) || M.isOL(p[3])) {
        ol.push(t);
        if (started) g.lineTo(X(t), prevY);
        started = false;
        if (p[0] > view.to) break;
        continue;
      }
      const cut = started ? M.gapAfter(s, lastT) : Infinity;
      if (cut <= p[0]) { g.lineTo(X(Math.max(cut, view.from)), prevY); started = false; }   // the gap: held up to it, nothing across
      const x = X(t), y = bandY(row, s, p[1]);
      if (!started) { g.moveTo(x, y); started = true; } else { g.lineTo(x, prevY); g.lineTo(x, y); }
      prevY = y; lastT = t;
      if (p[0] > view.to) break;
    }
    const stopAt = lastT != null ? Math.min(end, M.gapAfter(s, lastT)) : end;
    if (started && lastT != null && stopAt > lastT) g.lineTo(X(stopAt), prevY);
    return { ol, lone: started && lastT != null && end <= lastT ? [X(lastT), prevY] : null };
  }

  function strokeSeries(g, row, s, width, alpha) {
    const c = colour(s.device);
    g.save();
    g.beginPath(); g.rect(gutter(), row.y, plotWidth(), row.h); g.clip();
    g.strokeStyle = c; g.globalAlpha = alpha; g.lineWidth = width; g.lineJoin = 'round';
    g.setLineDash(DASH[slot(s.device).dash]);
    const { ol, lone } = seriesPath(g, row, s);
    g.stroke();
    g.setLineDash([]);
    if (lone) { g.fillStyle = c; g.fillRect(lone[0] - 2, lone[1] - 2, 4, 4); }
    g.globalAlpha = 1;
    g.fillStyle = '#e5484d';
    for (const t of ol) g.fillRect(X(t) - 1, row.y + 1, 3, 4);
    g.restore();
  }

  function drawPlot() {
    const canvas = $('plot');
    const [g, w] = sized(canvas, S.height);
    sized($('over'), S.height);
    const G = gutter(), W = plotWidth();
    g.fillStyle = '#121212'; g.fillRect(0, 0, w, S.height);
    // the time grid, across everything
    const lines = grid();
    // log: the flowing grid (wall-clock lines riding left with the data); linear: the step lines, which flow already
    const strong = lines.flow ? lines.flow.filter((l) => l.major).map((l) => l.t) : lines.majors.map((m) => m.t);
    g.strokeStyle = 'rgba(255,255,255,.045)'; g.beginPath();
    for (const t of strong) { const x = Math.round(X(t)) + 0.5; g.moveTo(x, 0); g.lineTo(x, S.height); }
    g.stroke();
    if (lines.flow) {
      g.strokeStyle = 'rgba(255,255,255,.022)'; g.beginPath();
      for (const l of lines.flow) { if (l.major) continue; const x = Math.round(X(l.t)) + 0.5; g.moveTo(x, 0); g.lineTo(x, S.height); }
      g.stroke();
    }
    g.textBaseline = 'middle';
    for (const row of S.layout) {
      if (row.type === 'header' || row.type === 'note') {
        g.fillStyle = row.type === 'note' ? '#666' : '#8a8a8a';
        g.font = row.type === 'note' ? 'italic 11px sans-serif' : '600 10px sans-serif';
        g.fillText(row.type === 'note' ? row.text : row.text.toUpperCase(), 8, row.y + row.h - 9);
        continue;
      }
      if (row.type === 'device') {
        const d = row.device, c = colour(d);
        g.fillStyle = '#1a1a1a'; g.fillRect(G, row.y + 1, W, row.h - 2);
        g.fillStyle = c; g.fillRect(6, row.y + row.h / 2 - 2, 10, 4);
        g.fillStyle = '#c8c8c8'; g.font = '10px ui-monospace, monospace';
        g.fillText(clip(g, nameOf(d), G - 26), 20, row.y + row.h / 2);
        g.fillStyle = c;
        for (const t of S.ticks[d] || []) { if (t < view.from || t > view.to) continue; g.fillRect(X(t), row.y + 3, 2, row.h - 6); }
        if (S.picked && S.picked.device === d) { g.fillStyle = '#fff'; g.fillRect(X(S.picked.ts) - 1, row.y + 1, 3, row.h - 2); }
        g.fillStyle = '#e5484d';
        for (const a of S.attention[d] || []) {
          if (a.ts < view.from || a.ts > view.to) continue;
          g.beginPath(); g.arc(X(a.ts), row.y + row.h / 2, 4, 0, Math.PI * 2); g.fill();
        }
        continue;
      }
      if (row.type === 'band') {
        const b = row.band;
        g.fillStyle = '#161616'; g.fillRect(G, row.y, W, row.h);
        g.fillStyle = '#e0e0e0'; g.font = '700 13px sans-serif'; g.textBaseline = 'top';
        g.fillText(b.key, 8, row.y + 4);
        g.fillStyle = '#777'; g.font = '10px sans-serif';
        const devs = new Set(b.series.map((s) => s.device)).size;
        g.fillText(`${b.series.length} series`, 8, row.y + 21);
        g.fillText(`${devs} device${devs === 1 ? '' : 's'}`, 8, row.y + 33);
        if (b.overload) { g.fillStyle = '#e5484d'; g.fillText('OL in window', 8, row.y + 45); }
        g.textBaseline = 'middle'; g.textAlign = 'right'; g.font = '10px ui-monospace, monospace';
        const norm = S.normalised && b.key !== M.ON_OFF;
        const ticks = norm ? [0, 0.5, 1].map((at) => ({ v: at, at })) : M.axisTicks(b, 3);
        ticks.forEach(({ v, at }) => {
          const y = row.y + row.h - 6 - at * (row.h - 12);
          g.strokeStyle = 'rgba(255,255,255,.06)'; g.beginPath(); g.moveTo(G, Math.round(y) + 0.5); g.lineTo(G + W, Math.round(y) + 0.5); g.stroke();
          g.fillStyle = '#9a9a9a';
          g.fillText(norm ? `${v * 100}%` : M.withUnit(v, b.key), G - 6, Math.max(row.y + 6, Math.min(row.y + row.h - 6, y)));
        });
        if (b.log && !norm) { g.textAlign = 'left'; g.fillStyle = '#c98500'; g.fillText('log', 8, row.y + row.h - 10); }
        g.textAlign = 'left';
        for (const s of b.series) strokeSeries(g, row, s, 1.5, S.hot && S.hot !== s.id ? 0.35 : 0.9);
        continue;
      }
      if (row.type === 'word') {
        const s = row.series, c = colour(s.device);
        g.fillStyle = c; g.fillRect(6, row.y + row.h / 2 - 1, 6, 3);
        g.fillStyle = S.hot === s.id ? '#fff' : '#a8a8a8'; g.font = '10px sans-serif';
        g.fillText(clip(g, `${s.alias} · ${nameOf(s.device)}`, G - 22), 16, row.y + row.h / 2);
        const ch = s.changes;
        const stop = Math.max(s.until || 0, ch.length ? ch[ch.length - 1][0] : 0);
        g.font = '9px ui-monospace, monospace';
        for (let i = Math.max(0, M.lastAtOrBefore(ch, view.from)); i < ch.length; i++) {
          const t0 = ch[i][0], t1 = Math.min(i + 1 < ch.length ? ch[i + 1][0] : stop, M.gapAfter(s, t0));   // a word stops at the gap
          if (t0 > view.to) break;
          if (t1 < view.from) continue;
          const x0 = Math.max(G, X(t0)), x1 = Math.min(G + W, X(Math.max(t1, t0)));
          const hu = hue(ch[i][1]);
          g.fillStyle = `hsla(${hu},40%,42%,.6)`; g.fillRect(x0, row.y + 1, Math.max(2, x1 - x0 - 1), row.h - 2);
          g.fillStyle = `hsl(${hu},55%,68%)`; g.fillRect(x0, row.y + 1, 1, row.h - 2);
          if (x1 - x0 > 26) {
            g.save(); g.beginPath(); g.rect(x0, row.y, x1 - x0 - 3, row.h); g.clip();
            g.fillStyle = '#eee'; g.fillText(ch[i][1] === '' ? '(empty)' : ch[i][1], x0 + 4, row.y + row.h / 2 + 1);
            g.restore();
          }
        }
      }
    }
    const n = now();
    if (n >= view.from && n <= view.to) { g.fillStyle = 'rgba(229,72,77,.5)'; g.fillRect(X(n) - 0.5, 0, 1, S.height); }
    // the gutter's edge
    g.fillStyle = '#2c2c2c'; g.fillRect(G - 1, 0, 1, S.height);
  }

  function drawOver() {
    const [g] = sized($('over'), S.height);
    if (S.picked) {
      g.strokeStyle = 'rgba(244,144,44,.55)'; g.setLineDash([3, 3]); g.beginPath();
      g.moveTo(X(S.picked.ts) + 0.5, 0); g.lineTo(X(S.picked.ts) + 0.5, S.height); g.stroke(); g.setLineDash([]);
    }
    const t = S.hover && S.hover.t;
    for (const row of S.layout) {
      if (row.type === 'band') {
        const hot = S.hot && row.band.series.find((s) => s.id === S.hot);
        if (hot) strokeSeries(g, row, hot, 3, 1);
        if (t == null) continue;
        for (const s of row.band.series) {
          const v = M.valueAt(s, t, TRUST_S);
          if (v == null || M.isOL(v)) continue;
          const y = bandY(row, s, v);
          g.fillStyle = colour(s.device);
          g.beginPath(); g.arc(X(t), y, s.id === S.hot ? 4.5 : 2.5, 0, Math.PI * 2); g.fill();
          if (s.id === S.hot) { g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke(); }
        }
      } else if (row.type === 'word' && row.series.id === S.hot) {
        g.strokeStyle = '#fff'; g.lineWidth = 1; g.strokeRect(gutter() + 0.5, row.y + 0.5, plotWidth() - 1, row.h - 1);
      }
    }
    if (t != null) { g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(Math.round(X(t)), 0, 1, S.height); }
  }

  function draw() {
    layout();
    drawRuler();
    drawPlot();
    drawOver();
    writeReadout();
  }

  // ------------------------------------------------------------- the legend
  let legendSig = '';
  function buildLegend() {
    const by = new Map();
    for (const s of S.listed) { if (!by.has(s.device)) by.set(s.device, []); by.get(s.device).push(s); }
    const shownIds = new Set(S.shown.map((s) => s.id));
    const sig = [...by.entries()].map(([d, l]) => `${d}:${l.map((s) => s.id).join(',')}`).join('|')
      + [...S.hiddenDevices, '/', ...S.hiddenSeries, '/', ...S.soloDevices, '/', ...S.soloSeries, '/', ...S.open].join(',')
      + S.devices.map(nameOf).join(',');
    if (sig === legendSig) return;
    legendSig = sig;
    if (!by.size) { $('legend').innerHTML = `<div class="empty">${S.series.length ? 'Nothing matches.' : 'Nothing recorded in this window yet.'}</div>`; return; }
    $('legend').innerHTML = [...by.entries()].map(([d, list]) => {
      const sl = slot(d);
      const off = S.hiddenDevices.has(d);
      const n = list.filter((s) => shownIds.has(s.id)).length;
      list.sort((a, b) => (a.kind === b.kind ? (a.role === b.role ? a.alias.localeCompare(b.alias) : a.role === 'reading' ? -1 : 1) : a.kind === 'numeric' ? -1 : 1));
      return `<div class="dev${off ? ' off' : ''}${S.open.has(d) ? '' : ' folded'}" data-device="${esc(d)}" style="--tone:${HUES[sl.hue]}">
        <div class="dev-row" title="${esc(d)}">
          <button class="fold" title="Show / fold its values">${S.open.has(d) ? '▾' : '▸'}</button>
          <span class="sw dash${sl.dash}"></span>
          <span class="dev-name">${esc(nameOf(d))}</span>
          <span class="dev-n">${n}/${list.length}</span>
          <button class="mini solo${S.soloDevices.has(d) ? ' on' : ''}" title="Solo this device">S</button>
          <button class="mini hide${off ? ' on' : ''}" title="Hide this device">H</button>
        </div>
        <div class="vals">${list.map((s) => `<div class="val${S.hiddenSeries.has(s.id) ? ' off' : ''}" data-id="${esc(s.id)}" title="${esc(s.leaf)} — ${s.role}">
            <input type="checkbox"${S.hiddenSeries.has(s.id) ? '' : ' checked'} aria-label="Show ${esc(s.alias)}">
            <span class="val-name${s.kind === 'state' ? ' word' : ''}">${esc(s.alias)}</span>
            <span class="val-unit">${esc(s.kind === 'state' ? 'word' : M.unitKey(s))}</span>
            <button class="mini solo${S.soloSeries.has(s.id) ? ' on' : ''}" title="Solo this value">S</button>
          </div>`).join('')}</div>
      </div>`;
    }).join('');
  }

  function toggle(set, key, store) {
    if (set.has(key)) set.delete(key); else set.add(key);
    if (store) keep(store, [...set]);
  }

  $('legend').addEventListener('click', (e) => {
    const devEl = e.target.closest('.dev');
    if (!devEl) return;
    const d = devEl.dataset.device;
    const valEl = e.target.closest('.val');
    if (valEl) {
      const id = valEl.dataset.id;
      if (e.target.matches('input')) toggle(S.hiddenSeries, id, 'hiddenSeries');
      else if (e.target.classList.contains('solo')) toggle(S.soloSeries, id);
      else return;
    } else if (e.target.classList.contains('fold') || e.target.classList.contains('dev-name')) toggle(S.open, d, 'open');
    else if (e.target.classList.contains('solo')) toggle(S.soloDevices, d);
    else if (e.target.classList.contains('hide')) toggle(S.hiddenDevices, d, 'hiddenDevices');
    else return;
    update();
  });
  $('legend').addEventListener('mouseover', (e) => {
    const valEl = e.target.closest('.val');
    const id = valEl ? valEl.dataset.id : null;
    if (id !== S.hot) { S.hot = id; drawPlot(); drawOver(); markHot(); }
  });
  $('legend').addEventListener('mouseleave', () => { S.hot = null; drawPlot(); drawOver(); markHot(); });
  $('show-all').addEventListener('click', () => {
    S.hiddenDevices.clear(); S.hiddenSeries.clear(); S.soloDevices.clear(); S.soloSeries.clear();
    keep('hiddenDevices', []); keep('hiddenSeries', []);
    update();
  });
  $('expand-all').addEventListener('click', () => {
    const all = S.devices.every((d) => S.open.has(d));
    S.open = new Set(all ? [] : S.devices);
    keep('open', [...S.open]);
    update();
  });

  // ------------------------------------------------------------- the readout
  let readoutSig = '';
  const readoutCells = new Map();
  function buildReadout() {
    const groups = [...S.bands.map((b) => [b.key, b.series]), ...(S.words.length ? [['words', S.words]] : [])];
    const sig = groups.map(([k, l]) => `${k}:${l.map((s) => s.id).join(',')}`).join('|');
    if (sig === readoutSig) return;
    readoutSig = sig;
    readoutCells.clear();
    const list = $('readout');
    if (!groups.length) { list.innerHTML = '<div class="empty">Nothing plotted.</div>'; return; }
    list.innerHTML = groups.map(([k, l]) => `<div class="ro-group">${esc(k === 'words' ? 'Words' : k)} · ${l.length}</div>${
      [...l].sort((a, b) => a.device.localeCompare(b.device) || a.alias.localeCompare(b.alias)).map((s) => `<div class="ro" data-id="${esc(s.id)}" title="${esc(s.device)} › ${esc(s.leaf)}" style="--tone:${colour(s.device)}">
        <span class="sw dash${slot(s.device).dash}"></span><span class="ro-name">${esc(s.alias)} <small>${esc(nameOf(s.device))}</small></span><span class="ro-v">—</span></div>`).join('')}`).join('');
    list.querySelectorAll('.ro').forEach((el) => readoutCells.set(el.dataset.id, el.querySelector('.ro-v')));
  }
  function writeReadout() {
    buildReadout();
    const hovering = S.hover != null;
    const t = hovering ? S.hover.t : Math.min(view.to, now());
    $('readout-time').textContent = hovering ? when(t) : (view.follow ? 'now' : when(t));
    $('readout-note').textContent = hovering ? 'at the crosshair' : 'hover the plot';
    const rows = M.readout(S.shown, t, TRUST_S);   // a value holds past its last rig for the trust window, no longer
    for (const r of rows) {
      const el = readoutCells.get(r.id);
      if (!el) continue;
      el.textContent = r.text.length > 26 ? `${r.text.slice(0, 25)}…` : r.text;
      el.classList.toggle('none', r.value == null);
    }
  }
  function markHot() {
    document.querySelectorAll('.ro.hot, .val.hot').forEach((el) => el.classList.remove('hot'));
    if (!S.hot) return;
    const sel = `[data-id="${CSS.escape(S.hot)}"]`;
    document.querySelectorAll(`.ro${sel}, .val${sel}`).forEach((el) => el.classList.add('hot'));
    const ro = document.querySelector(`.ro${sel}`);
    if (ro && S.hover) ro.scrollIntoView({ block: 'nearest' });
  }
  $('readout').addEventListener('mouseover', (e) => {
    const el = e.target.closest('.ro');
    const id = el ? el.dataset.id : null;
    if (id !== S.hot && !S.hover) { S.hot = id; drawPlot(); drawOver(); markHot(); }
  });
  $('readout').addEventListener('mouseleave', () => { if (!S.hover) { S.hot = null; drawPlot(); drawOver(); markHot(); } });

  // ------------------------------------------------------------- hover and click on the plot
  function rowAt(y) { return S.layout.find((r) => y >= r.y && y < r.y + r.h) || null; }

  function nearestIn(row, t, y) {
    let best = null, dist = 12;
    for (const s of row.band.series) {
      const v = M.valueAt(s, t, TRUST_S);
      if (v == null || M.isOL(v)) continue;
      const d = Math.abs(bandY(row, s, v) - y);
      if (d < dist) { dist = d; best = s; }
    }
    return best;
  }

  let frame = 0;
  function onMove(e) {
    const box = $('plot').getBoundingClientRect();
    const x = e.clientX - box.left, y = e.clientY - box.top;
    if (x < gutter() || x > gutter() + plotWidth()) { clearHover(); return; }
    const t = timeAtX(x);
    const row = rowAt(y);
    let hot = null, tip = '';
    if (row && row.type === 'band') {
      const s = nearestIn(row, t, y);
      if (s) {
        hot = s.id;
        tip = `<b>${esc(M.withUnit(M.valueAt(s, t, TRUST_S), M.unitKey(s)))}</b> ${esc(s.alias)}<small>${esc(nameOf(s.device))} · ${esc(s.leaf)} · ${s.role}</small>`;
      } else tip = `<small>${esc(row.band.key)} band · ${row.band.series.length} series — every value is on the right</small>`;
    } else if (row && row.type === 'word') {
      const s = row.series;
      hot = s.id;
      const v = M.valueAt(s, t, TRUST_S);
      tip = `<b>${esc(v == null ? '—' : v)}</b> ${esc(s.alias)}<small>${esc(nameOf(s.device))} · ${esc(s.leaf)}</small>`;
    } else if (row && row.type === 'device') {
      const tick = M.nearestTick(S.ticks[row.device], t);
      tip = tick ? `<b>${esc(nameOf(row.device))}</b><small>rig at ${esc(when(tick))} · click for the snapshot</small>` : '';
    }
    S.hover = { t };
    S.hot = hot;
    const tipEl = $('tip');
    tipEl.hidden = !tip;
    if (tip) {
      tipEl.innerHTML = `${tip}<small>${esc(when(t))}</small>`;
      const wrap = $('scroll').parentElement.getBoundingClientRect();
      const left = e.clientX - wrap.left + 14, top = e.clientY - wrap.top + 14;
      tipEl.style.left = `${Math.min(left, wrap.width - tipEl.offsetWidth - 6)}px`;
      tipEl.style.top = `${Math.min(top, wrap.height - tipEl.offsetHeight - 6)}px`;
    }
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => { drawRuler(); drawOver(); writeReadout(); markHot(); });
  }
  function clearHover() {
    if (!S.hover && !S.hot) return;
    S.hover = null; S.hot = null; $('tip').hidden = true;
    drawRuler(); drawOver(); writeReadout(); markHot();
  }
  $('plot').addEventListener('mousemove', onMove);
  $('plot').addEventListener('mouseleave', clearHover);
  $('plot').addEventListener('click', (e) => {
    const box = $('plot').getBoundingClientRect();
    const x = e.clientX - box.left, y = e.clientY - box.top;
    if (x < gutter()) return;
    const t = timeAtX(x);
    const row = rowAt(y);
    let device = row && row.type === 'device' ? row.device : null;
    if (!device && S.hot) { const s = S.series.find((z) => z.id === S.hot); device = s && s.device; }
    if (!device && S.picked) device = S.picked.device;
    if (!device) return;
    const tick = M.nearestTick(S.ticks[device], t);
    if (tick != null) pick(device, tick);
  });

  // ------------------------------------------------------------- the snapshot
  const table = APKTable.create($('snap-table'), {
    id: 'data-logger-snapshot', editable: false, searchPlaceholder: 'Filter the snapshot',
    columns: [
      { key: 'kind', label: 'Kind' },
      { key: 'alias', label: 'Value' },
      { key: 'leaf', label: 'Leaf', mono: true },
      { key: 'value', label: 'Reads', mono: true },
      { key: 'unit', label: 'Unit' },
    ],
    rows: [],
    ifc: M.snapshotIfc(() => S.picked),   // IFC beside CSV: each row an IfcPerformanceHistory (model.js)
  });

  let picking = 0;
  async function pick(device, ts) {
    S.picked = { device, ts };
    drawPlot(); drawOver();
    const mine = ++picking;
    $('snap-title').innerHTML = `${esc(nameOf(device))} <small>· ${esc(when(ts))} · reading…</small>`;
    try {
      const rig = await getJson(`${API}/rig?device=${encodeURIComponent(device)}&ts=${ts + 0.001}`);
      if (mine !== picking) return;
      const v = rig.view || { name: device, purpose: '', readings: [], settings: [] };
      $('snap-title').innerHTML = `<b>${esc(v.name || nameOf(device))}</b>${v.purpose ? ` — ${esc(v.purpose)}` : ''} <small>· ${esc(device)} · ${esc(when(rig.ts))} · ${(v.readings || []).length} readings · ${(v.settings || []).length} settings</small>`;
      table.setRows(M.snapshotRows(rig));
    } catch (err) {
      if (mine !== picking) return;
      $('snap-title').innerHTML = `<span class="flag">Could not read that snapshot — ${esc(err.message)}</span>`;
      table.setRows([]);
    }
  }
  function stepTick(dir) {
    if (!S.picked) return;
    const ticks = S.ticks[S.picked.device] || [];
    const i = ticks.indexOf(S.picked.ts);
    const next = ticks[i + dir];
    if (next != null) pick(S.picked.device, next);
  }
  $('prev-tick').addEventListener('click', () => stepTick(-1));
  $('next-tick').addEventListener('click', () => stepTick(1));

  // ------------------------------------------------------------- moving through time
  let seriesTimer = null;
  function setView(from, to, follow) {
    const min = 10, max = 30 * 86400;
    const span = Math.min(max, Math.max(min, to - from));
    view.follow = !!follow;
    if (view.follow) { to = now(); from = to - span; }
    else if (to > now() + span * 0.05) { to = now() + span * 0.02; from = to - span; }
    view.from = from; view.to = to; view.span = span;
    $('follow').classList.toggle('on', view.follow);
    document.querySelectorAll('[data-span]').forEach((b) => b.classList.toggle('on', Math.abs(Number(b.dataset.span) - span) < 1));
    draw();
    const f = S.fetched;
    const finer = f && Number.isFinite(f.to) ? (f.to - f.from) / span > 3 : (now() - (f ? f.from : 0)) / span > 3;
    if (!f || from < f.from || (Number.isFinite(f.to) && to > f.to) || finer) {
      clearTimeout(seriesTimer);
      seriesTimer = setTimeout(() => refresh(true), 250);
    }
  }
  function zoom(factor, at) {
    if (view.follow && at == null) { setView(view.to - view.span * factor, view.to, true); return; }
    const t = at ?? (view.from + view.to) / 2;
    setView(t - (t - view.from) * factor, t + (view.to - t) * factor, view.follow && factor >= 1);
  }
  const timeAtClient = (clientX) => timeAtX(clientX - $('plot').getBoundingClientRect().left);

  $('scroll').addEventListener('wheel', (e) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      zoom(e.deltaY > 0 ? 1.25 : 0.8, timeAtClient(e.clientX));
    } else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      e.preventDefault();
      const dt = ((e.shiftKey ? e.deltaY : e.deltaX) / plotWidth()) * (view.to - view.from);
      setView(view.from + dt, view.to + dt, false);
    }
  }, { passive: false });

  let drag = null;
  const ruler = $('ruler');
  ruler.addEventListener('mousedown', (e) => { drag = { x: e.clientX, t: timeAtClient(e.clientX) }; });
  window.addEventListener('mouseup', (e) => {
    if (!drag) return;
    const t = timeAtClient(e.clientX);
    if (Math.abs(e.clientX - drag.x) >= 4) setView(Math.min(drag.t, t), Math.max(drag.t, t), false);
    drag = null;
  });
  ruler.addEventListener('dblclick', () => {
    const span = Number(document.querySelector('[data-span].on')?.dataset.span || 3600);
    setView(now() - span, now(), true);
  });

  // THE SPACEMOUSE FLIES THE TIME AXIS (vendor/apk-graph-puck, owner 2026-11-11:
  // "anything with a graph"): slide pans, push down zooms in about the pointer —
  // about now while LIVE, so the right edge stays now — and a button is the
  // double-click above. Panning back to now picks LIVE up again. No y range:
  // the bands are each their own scale.
  if (window.APKGraphPuck && window.APKGraphPuck.attach) {
    window.APKGraphPuck.attach({
      el: $('scroll').parentElement || $('scroll'),
      name: 'Data Logger',
      plotRect: () => {
        const b = $('plot').getBoundingClientRect();
        return { left: b.left + gutter(), top: b.top, width: plotWidth(), height: b.height };
      },
      getView: () => ({ x: [view.from, view.to], y: null }),
      // LIVE stays LIVE while the right edge holds (a zoom about now), and
      // comes back when the hand pans past now; panning back into the past leaves it.
      setView: (v) => setView(v.x[0], v.x[1], (view.follow && v.x[1] >= view.to) || v.x[1] >= now()),
      reset: () => {
        const span = Number(document.querySelector('[data-span].on')?.dataset.span || 3600);
        setView(now() - span, now(), true);
      },
      anchorX: () => (view.follow ? 1 : null),
    });
  }

  // ------------------------------------------------------------- refreshing
  let busy = false, again = null;
  async function refresh(series) {
    if (busy) { again = again || series; return; }
    busy = true;
    try {
      if (view.follow) { view.to = now(); view.from = view.to - view.span; }
      await loadIndex();
      await loadLive().catch(() => {});
      if (series || !S.fetched) { await loadSeries(); rebuild(); }
      update();
      if (!S.picked && S.timelines.length) {
        const d = S.timelines[0];
        const ticks = S.ticks[d] || [];
        if (ticks.length) pick(d, ticks[ticks.length - 1]);
      }
    } catch (err) {
      $('status').innerHTML = `<span class="flag">The recorder did not answer — ${esc(err.message)}</span>`;
    } finally {
      busy = false;
      if (again != null) { const s = again; again = null; refresh(s); }
    }
  }

  function update() {
    choose();
    buildLegend();
    draw();
    markHot();
    status();
  }

  function status() {
    const numbers = S.shown.filter((s) => s.kind === 'numeric').length;
    $('status').innerHTML = `<b>${S.timelines.length}</b> devices · <b>${numbers}</b> numbers in <b>${S.bands.length}</b> unit bands · <b>${S.words.length}</b> words`
      + (S.counts ? ` · <b>${S.counts.rigs.toLocaleString()}</b> snapshots since start` : '');
  }

  setInterval(() => {
    $('clock').textContent = new Date().toLocaleTimeString();
    if (view.follow) { view.to = now(); view.from = view.to - view.span; draw(); }
  }, 1000);
  setInterval(async () => {
    try { await loadLive(); if (!view.follow) { drawPlot(); drawOver(); writeReadout(); } } catch (_) { /* next time */ }
  }, LIVE_EVERY_MS);
  setInterval(() => refresh(view.follow), SERIES_EVERY_MS);

  // ------------------------------------------------------------- the transport
  document.querySelectorAll('[data-span]').forEach((b) => b.addEventListener('click', () => {
    const span = Number(b.dataset.span);
    S.fetched = null;
    setView(now() - span, now(), true);
  }));
  $('follow').addEventListener('click', () => setView(view.from, view.from + view.span, !view.follow));
  $('zoom-in').addEventListener('click', () => zoom(0.5));
  $('zoom-out').addEventListener('click', () => zoom(2));
  function setScale(normalised) {
    S.normalised = normalised;
    keep('normalised', normalised);
    $('scale-unit').classList.toggle('on', !normalised);
    $('scale-norm').classList.toggle('on', normalised);
    draw();
  }
  function setTimeAxis(log) {
    S.logTime = log;
    keep('logTime', log);
    $('time-log').classList.toggle('on', log);
    $('time-lin').classList.toggle('on', !log);
    draw();
  }
  $('time-log').addEventListener('click', () => setTimeAxis(true));
  $('time-lin').addEventListener('click', () => setTimeAxis(false));
  $('scale-unit').addEventListener('click', () => setScale(false));
  $('scale-norm').addEventListener('click', () => setScale(true));
  $('which').addEventListener('change', (e) => { S.which = e.target.value; keep('which', S.which); update(); });
  let typing = null;
  $('match').addEventListener('input', (e) => {
    clearTimeout(typing);
    typing = setTimeout(() => { S.match = e.target.value; update(); }, 200);
  });
  new ResizeObserver(() => draw()).observe($('scroll'));

  // ------------------------------------------------------------- start
  const params = new URLSearchParams(location.search);
  S.match = params.get('match') || '';
  $('match').value = S.match;
  if (params.get('device')) S.soloDevices.add(params.get('device'));
  if (params.has('normalised')) S.normalised = params.get('normalised') === '1';
  if (params.get('which')) S.which = params.get('which');
  $('which').value = S.which;
  $('scale-unit').classList.toggle('on', !S.normalised);
  $('scale-norm').classList.toggle('on', S.normalised);
  if (params.has('log')) S.logTime = params.get('log') !== '0';
  $('time-log').classList.toggle('on', S.logTime);
  $('time-lin').classList.toggle('on', !S.logTime);
  const span = Number(params.get('span')) || 3600;
  view.span = span; view.to = now(); view.from = view.to - span;
  document.querySelectorAll('[data-span]').forEach((b) => b.classList.toggle('on', Number(b.dataset.span) === span));
  window.DataLogger = { state: S, view, refresh };   // for a console, and the headless check
  refresh(true);
})();
