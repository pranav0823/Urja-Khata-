/* UrjaKhata engine for any foundry's own data. Pure functions, no page access, so the
   same file runs in the browser and in Node (tests/parity.mjs checks it against the
   Python engines). Every number the "My plant" workspace shows comes from here.

   Methods (same as the Python engines; see docs/MODEL_CARD.md):
     tariff      effective rate = ((energy x (1 + pct windows) + base FPPAS) x (1 + FPPAS %) + abs windows) x (1 + duty)
     drift       OLS on logged practice over the reference days, one-sided CUSUM on standardised residuals (k 0.5, h 8)
     explain     ridge regression (lambda 1, standardised features), exact additive attribution, modified z-score flags
     plan        exact dynamic programme for one furnace on 5-minute slots (same optimum as the MILP in engine/tod.py)
     verify      IPMVP Option B per heat with ASHRAE Guideline 14 fractional savings uncertainty at 90%
     forecast    planned heats x recent kWh per heat, 80% interval from one-day-ahead back-test errors
     carbon      CBAM boundary (direct fuel + pig iron precursor) and reported-only indirect electricity */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.UrjaEngine = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* ---------- reference values (sources in engine/config.py) ---------- */
  const BEE = { superheat: 0.5, slag: 10, lid: 25, holdKw: 60 };   // kWh/t per °C, per 1% slag, fully open lid; kW to hold a 500 kg bath
  const CUSUM_K = 0.5, CUSUM_H = 8;
  const SLOT = 5, SLOTS = 288;

  const TARIFFS = {
    GJ: { id: "GJ", name: "Gujarat: DGVCL, MGVCL, PGVCL, UGVCL HTP-I, above 500 kVA (FY 2026-27)", energy: 4.20, fuel: 2.45, fuelVar: 0.0399, duty: 0.15,
      windows: [{ start: 7, end: 11, value: 0.85, kind: "abs", label: "peak" }, { start: 11, end: 17, value: -0.60, kind: "abs", label: "solar" }, { start: 18, end: 22, value: 0.85, kind: "abs", label: "peak" }],
      status: "sourced", source: "GERC tariff schedule w.e.f. 1 Apr 2026; base FPPAS Rs 2.45; FPPAS 3.99% from a press report (23 Oct 2026); duty 15%. Check your latest bill." },
    GJ500: { id: "GJ500", name: "Gujarat: HTP-I, up to 500 kVA (FY 2026-27)", energy: 4.00, fuel: 2.45, fuelVar: 0.0399, duty: 0.15,
      windows: [{ start: 7, end: 11, value: 0.45, kind: "abs", label: "peak" }, { start: 11, end: 17, value: -0.60, kind: "abs", label: "solar" }, { start: 18, end: 22, value: 0.45, kind: "abs", label: "peak" }],
      status: "sourced", source: "As above with the 400 paise energy charge and the 45 paise peak charge for billing demand up to 500 kVA." },
    MH: { id: "MH", name: "Maharashtra: MSEDCL HT I(A) (illustrative)", energy: 7.11, fuel: 0, fuelVar: 0, duty: 0,
      windows: [{ start: 9, end: 17, value: -0.25, kind: "pct", label: "solar" }, { start: 17, end: 24, value: 0.25, kind: "pct", label: "peak" }],
      status: "illustrative", source: "Illustrative structure only, not verified against the MERC FY 2026-27 order. Enter your own bill's rates." },
    TN: { id: "TN", name: "Tamil Nadu: TNPDCL HT I-A (illustrative)", energy: 7.50, fuel: 0, fuelVar: 0, duty: 0.05,
      windows: [{ start: 6, end: 10, value: 0.25, kind: "pct", label: "peak" }, { start: 18, end: 22, value: 0.25, kind: "pct", label: "peak" }, { start: 22, end: 24, value: -0.05, kind: "pct", label: "night" }, { start: 0, end: 5, value: -0.05, kind: "pct", label: "night" }],
      status: "illustrative", source: "Illustrative structure only, not verified against the TNERC FY 2026-27 order. Enter your own bill's rates." },
  };

  function defaultSetup() {
    return {
      name: "", place: "", furnaceKw: 550, crucibleKg: 500, targetTapC: 1450,
      tariff: JSON.parse(JSON.stringify(TARIFFS.GJ)),
      gridEf: 0.675, pigIronEf: 2.53, lpgKgT: 3.0, lpgEf: 2.983,
      crew: [6, 23], shifts: [[6, 14], [14, 23]], maxPerShift: 7, rechargeMin: 0, relines: [],
      operatingDays: 300, refDays: 15, baselineDays: 28,
      kitRs: 155000, subscriptionRsMonth: 2000,
      limits: { hold_min: 5, superheat_c: 10, slag_pct: 1.8, lid_open: 0.05 },
    };
  }

  /* ---------- small helpers ---------- */
  const sum = (a, f) => a.reduce((s, r) => s + (f ? f(r) : r), 0);
  const mean = a => (a.length ? sum(a) / a.length : NaN);
  const median = a => { if (!a.length) return NaN; const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const quantile = (a, q) => { const s = a.slice().sort((x, y) => x - y); if (!s.length) return NaN; const p = (s.length - 1) * q, lo = Math.floor(p), hi = Math.ceil(p); return s[lo] + (s[hi] - s[lo]) * (p - lo); };
  const num = v => (v === undefined || v === null || v === "" ? NaN : +v);
  const hm = s => { if (typeof s === "number") return s; const m = /^(\d{1,2})[:.](\d{2})/.exec(String(s || "").trim()); return m ? +m[1] + +m[2] / 60 : NaN; };
  const hhmm = h => { const m = Math.round(h * 60); return `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(((m % 60) + 60) % 60).padStart(2, "0")}`; };

  function solve(A, b) {             // Gaussian elimination with partial pivoting; A is square
    const n = A.length, M = A.map((r, i) => [...r, b[i]]);
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      [M[c], M[p]] = [M[p], M[c]];
      if (Math.abs(M[c][c]) < 1e-12) M[c][c] = 1e-12;
      for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
    }
    return M.map((r, i) => r[n] / r[i]);
  }
  function ols(X, y) {               // intercept + slopes, plain least squares; returns beta and rmse with n - p dof
    const Z = X.map(r => [1, ...r]), p = Z[0].length;
    const A = Array.from({ length: p }, (_, a) => Array.from({ length: p }, (_, b) => sum(Z, r => r[a] * r[b])));
    const c = Array.from({ length: p }, (_, a) => sum(Z.map((r, i) => r[a] * y[i])));
    for (let a = 1; a < p; a++) A[a][a] += 1e-9 * Z.length;
    const beta = solve(A, c);
    const pred = Z.map(r => sum(r.map((v, j) => v * beta[j])));
    const rmse = Math.sqrt(sum(y.map((v, i) => (v - pred[i]) ** 2)) / Math.max(1, y.length - p));
    return { beta, rmse, p, predict: r => beta[0] + sum(r.map((v, j) => v * beta[j + 1])) };
  }
  function ridge(X, y, lam) {        // same as engine/ai_export.py: standardise, solve, refit in raw units
    const n = X.length, p = X[0].length;
    const mu = Array.from({ length: p }, (_, j) => sum(X, r => r[j]) / n);
    const sd = Array.from({ length: p }, (_, j) => Math.sqrt(sum(X, r => (r[j] - mu[j]) ** 2) / n) || 1);
    const Z = X.map(r => r.map((v, j) => (v - mu[j]) / sd[j])), ym = mean(y);
    const A = Array.from({ length: p }, (_, a) => Array.from({ length: p }, (_, b) => sum(Z, r => r[a] * r[b]) + (a === b ? lam : 0)));
    const c = Array.from({ length: p }, (_, a) => sum(Z.map((r, i) => r[a] * (y[i] - ym))));
    const bz = solve(A, c), coef = bz.map((v, j) => v / sd[j]);
    const intercept = ym - sum(coef.map((v, j) => v * mu[j]));
    return { coef, intercept, mu, predict: r => intercept + sum(r.map((v, j) => v * coef[j])) };
  }

  /* ---------- tariff ---------- */
  function rateAt(t, hour) {
    const h = ((hour % 24) + 24) % 24; let abs = 0, pct = 0;
    (t.windows || []).forEach(w => { if (w.start <= h && h < w.end) { if (w.kind === "pct") pct += +w.value; else abs += +w.value; } });
    return ((+t.energy * (1 + pct) + +t.fuel) * (1 + +t.fuelVar) + abs) * (1 + +t.duty);
  }
  function bandAt(t, hour) { const h = ((hour % 24) + 24) % 24; const w = (t.windows || []).find(x => x.start <= h && h < x.end); return w ? w.label : "normal"; }
  function slotRates(t) { return Array.from({ length: 2 * SLOTS }, (_, s) => rateAt(t, ((s % SLOTS) + 0.5) * SLOT / 60)); }
  function tariffSummary(t) {
    const hourly = Array.from({ length: 24 }, (_, h) => rateAt(t, h + 0.01));
    const labels = [...new Set((t.windows || []).map(w => w.label))];
    const by = {}; labels.forEach(l => { const w = t.windows.find(x => x.label === l); by[l] = rateAt(t, (w.start + w.end) / 2); });
    const normalH = Array.from({ length: 24 }, (_, h) => h).find(h => bandAt(t, h + 0.5) === "normal");
    return { hourly, normal: normalH === undefined ? NaN : rateAt(t, normalH + 0.5), bands: by, min: Math.min(...hourly), max: Math.max(...hourly) };
  }

  /* ---------- data in ---------- */
  const COLS = ["date", "heat_no", "start_time", "end_time", "charge_kg", "furnace_kwh", "hold_min", "tap_temp_c", "slag_pct", "lid_open", "pig_iron_kg", "steel_scrap_kg", "liquid_kg"];
  const REQUIRED = ["date", "start_time", "end_time", "charge_kg", "furnace_kwh"];
  const ALIASES = { start: "start_time", end: "end_time", kwh: "furnace_kwh", energy_kwh: "furnace_kwh", charge: "charge_kg", tap_temp: "tap_temp_c", temp_c: "tap_temp_c", slag: "slag_pct", hold: "hold_min", heat: "heat_no", lid_open_share: "lid_open" };
  function normDate(s) {
    s = String(s || "").trim(); let m;
    if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
    if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s))) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;   // Indian order: day/month/year
    return "";
  }
  function parseCsv(text) {
    const lines = String(text).replace(/^﻿/, "").split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (lines.length < 2) throw new Error("The file has no data rows.");
    const sep = lines[0].includes(";") && !lines[0].includes(",") ? ";" : lines[0].includes("\t") && !lines[0].includes(",") ? "\t" : ",";
    const head = lines[0].split(sep).map(h => { const k = h.trim().toLowerCase().replace(/[^a-z0-9_]/g, ""); return ALIASES[k] || k; });
    const missing = REQUIRED.filter(c => !head.includes(c));
    if (missing.length) throw new Error(`Missing column${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}. Keep the header row of the template.`);
    const rows = [], skipped = [];
    lines.slice(1).forEach((l, n) => {
      const c = l.split(sep), r = {};
      head.forEach((h, i) => { r[h] = (c[i] || "").trim(); });
      const o = cleanHeat(r);
      if (o.error) skipped.push(`line ${n + 2}: ${o.error}`); else rows.push(o);
    });
    return { rows, skipped };
  }
  function cleanHeat(r) {
    const o = { date: normDate(r.date), start_time: "", end_time: "" };
    const s = hm(r.start_time), e = hm(r.end_time);
    if (!o.date) return { error: "date not understood (use YYYY-MM-DD or DD/MM/YYYY)" };
    if (isNaN(s) || isNaN(e)) return { error: "start or end time not understood (use HH:MM)" };
    o.start_time = hhmm(s); o.end_time = hhmm(e);
    ["heat_no", "charge_kg", "furnace_kwh", "hold_min", "tap_temp_c", "slag_pct", "lid_open", "pig_iron_kg", "steel_scrap_kg", "liquid_kg"].forEach(k => { const v = num(r[k]); o[k] = isNaN(v) ? null : v; });
    if (o.lid_open !== null && o.lid_open > 1) o.lid_open = o.lid_open / 100;     // accept a percentage
    if (!(o.charge_kg > 0)) return { error: "charge_kg must be above 0" };
    if (!(o.furnace_kwh > 0)) return { error: "furnace_kwh must be above 0" };
    if (o.furnace_kwh / o.charge_kg > 3) return { error: `${(o.furnace_kwh / o.charge_kg * 1000).toFixed(0)} kWh a tonne is not plausible; check the units` };
    if (o.tap_temp_c !== null && (o.tap_temp_c < 1100 || o.tap_temp_c > 1750)) return { error: "tap temperature outside 1,100 to 1,750 °C" };
    if (o.slag_pct !== null && (o.slag_pct < 0 || o.slag_pct > 20)) return { error: "slag % outside 0 to 20" };
    if (o.hold_min !== null && (o.hold_min < 0 || o.hold_min > 240)) return { error: "holding time outside 0 to 240 min" };
    return o;
  }
  const heatKey = h => `${h.date}|${h.heat_no === null || h.heat_no === undefined ? h.start_time : h.heat_no}`;
  function merge(existing, incoming) {    // new rows replace rows with the same date and heat number
    const m = new Map(existing.map(h => [heatKey(h), h])); let added = 0, replaced = 0;
    incoming.forEach(h => { const k = heatKey(h); if (m.has(k)) replaced++; else added++; m.set(k, h); });
    return { heats: sortHeats([...m.values()]), added, replaced };
  }
  function sortHeats(a) { return a.slice().sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : hm(x.start_time) - hm(y.start_time))); }
  function toCsv(heats) { return [COLS.join(","), ...sortHeats(heats).map(h => COLS.map(c => (h[c] === null || h[c] === undefined ? "" : h[c])).join(","))].join("\n"); }

  /* ---------- the ledger ---------- */
  function prepare(heats, setup) {
    const rows = sortHeats(heats).map((h, i) => {
      const start = hm(h.start_time); let end = hm(h.end_time); if (end <= start) end += 24;
      const t = (h.liquid_kg > 0 ? h.liquid_kg : h.charge_kg) / 1000;
      return { ...h, i, start, end, t, sec: h.furnace_kwh / t,
        superheat_c: h.tap_temp_c === null || h.tap_temp_c === undefined ? null : h.tap_temp_c - setup.targetTapC };
    });
    const dates = [...new Set(rows.map(r => r.date))];
    const di = new Map(dates.map((d, i) => [d, i]));
    let prev = null;
    rows.forEach(r => { r.dayIdx = di.get(r.date); r.first_heat = r.date !== prev ? 1 : 0; prev = r.date; });
    const T = setup.tariff;
    rows.forEach(r => {              // spread each heat's kWh evenly over its minutes and price them minute by minute
      const mins = Math.max(1, Math.round((r.end - r.start) * 60)), per = r.furnace_kwh / mins;
      r.cost = 0; r.peak = 0; r.offpeak = 0;
      for (let m = 0; m < mins; m++) { const h = r.start + (m + 0.5) / 60; r.cost += per * rateAt(T, h); const b = bandAt(T, h); if (b === "peak") r.peak += per; else if (b !== "normal") r.offpeak += per; }
      r.rate = r.cost / r.furnace_kwh;
    });
    return { rows, dates };
  }
  function daily(P) {
    return P.dates.map((d, i) => {
      const g = P.rows.filter(r => r.dayIdx === i), kwh = sum(g, r => r.furnace_kwh), t = sum(g, r => r.t);
      return { date: d, idx: i, heats: g.length, t, kwh, cost: sum(g, r => r.cost), peak: sum(g, r => r.peak), sec: kwh / t };
    });
  }
  function summary(P, from, to) {
    const g = P.rows.filter(r => r.dayIdx >= from && r.dayIdx <= to);
    const kwh = sum(g, r => r.furnace_kwh), t = sum(g, r => r.t), cost = sum(g, r => r.cost);
    return { heats: g.length, days: to - from + 1, kwh, t, cost, sec: kwh / t, rsPerT: cost / t, rate: cost / kwh, peakShare: sum(g, r => r.peak) / kwh, offShare: sum(g, r => r.offpeak) / kwh };
  }

  /* ---------- drift alarm ---------- */
  function drift(P, setup) {          // one reference period per lining campaign: a repair date restarts it
    const { rows, dates } = P;
    const relines = (setup.relines || []).slice().sort();
    const cuts = [0, ...relines.map(d => dates.findIndex(x => x >= d)).filter(i => i > 0), dates.length].filter((v, i, a) => a.indexOf(v) === i).sort((x, y) => x - y);
    const score = new Array(rows.length), segs = [];
    for (let s = 0; s < cuts.length - 1; s++) {
      const d0 = cuts[s], d1 = cuts[s + 1], nd = d1 - d0;
      const seg = rows.filter(r => r.dayIdx >= d0 && r.dayIdx < d1);
      const refDays = Math.max(3, Math.min(setup.refDays, Math.floor(nd / 2)));
      const ref = seg.filter(r => r.dayIdx < d0 + refDays);
      const info = { from: dates[d0], to: dates[d1 - 1], refDays, refEnd: dates[Math.min(d1, d0 + refDays) - 1], alarm: null, vars: [], sd: NaN, active: nd >= 6 && ref.length >= 12 };
      segs.push(info);
      if (!info.active) { seg.forEach(r => { score[r.i] = { i: r.i, resid: NaN, cusum: 0, seg: s }; }); continue; }
      const has = k => ref.every(r => r[k] !== null && r[k] !== undefined) && new Set(ref.map(r => r[k])).size > 2;
      const vars = ["superheat_c", "slag_pct", "lid_open", "charge_kg", "hold_min"].filter(has).filter((_, j, a) => j < Math.max(1, Math.floor(ref.length / 8)));
      const xrow = r => [...vars.map(k => (r[k] === null || r[k] === undefined ? NaN : r[k])), r.first_heat];
      const fit = ols(ref.map(xrow), ref.map(r => r.sec));
      const sd = fit.rmse || 1; info.vars = vars; info.sd = sd;
      let c = 0;
      seg.forEach(r => {
        let resid = r.sec - fit.predict(xrow(r)); if (isNaN(resid)) resid = 0;
        if (r.dayIdx < d0 + refDays) { score[r.i] = { i: r.i, resid, cusum: 0, seg: s, ref: true }; return; }
        c = Math.max(0, c + resid / sd - CUSUM_K); score[r.i] = { i: r.i, resid, cusum: c, seg: s };
        if (!info.alarm && c > CUSUM_H) info.alarm = { i: r.i, date: r.date, heat_no: r.heat_no, after: seg.filter(x => x.dayIdx >= d0 + refDays && x.i <= r.i).length };
      });
      if (info.alarm) info.alarm.unexplained = mean(seg.filter(r => r.date === info.alarm.date).map(r => score[r.i].resid));
    }
    const cur = segs[segs.length - 1];
    return { segs, score, alarm: cur.alarm, alarms: segs.filter(x => x.alarm).map(x => ({ ...x.alarm, until: x === cur ? null : x.to })),
      refDays: cur.refDays, vars: cur.vars, sd: cur.sd, active: cur.active, monitored: rows.filter(r => score[r.i].seg === segs.length - 1 && !score[r.i].ref).length, h: CUSUM_H, k: CUSUM_K };
  }

  /* ---------- explainable model ---------- */
  const FEATS = [
    { key: "hold_min", en: "Holding time after melt-down", hi: "होल्डिंग टाइम", unit: "min", bee: BEE.holdKw / 60, beeNote: "per minute, at 60 kW holding (assumption)", control: true },
    { key: "superheat_c", en: "Superheat above your target", hi: "लक्ष्य से ज़्यादा तापमान", unit: "°C", bee: BEE.superheat, beeNote: "per °C (BEE)", control: true },
    { key: "slag_pct", en: "Slag", hi: "स्लैग (मैल)", unit: "%", bee: BEE.slag, beeNote: "per 1% slag (BEE)", control: true },
    { key: "lid_open", en: "Lid left open", hi: "ढक्कन खुला रहा", unit: "share", bee: BEE.lid, beeNote: "fully open (BEE, 500 kg)", control: true },
    { key: "charge_kg", en: "Charge weight", hi: "चार्ज वज़न", unit: "kg", bee: null, control: false },
    { key: "first_heat", en: "Cold start (first heat of the day)", hi: "ठंडी भट्ठी (पहली हीट)", unit: "yes/no", bee: null, control: false },
  ];
  function explain(P, setup, dr) {
    const { rows } = P;
    // keep suspected wear out of "normal": drop heats from each drift alarm until the next repair
    const wear = ((dr && dr.alarms) || []).map(a => [a.date, a.until || "9999"]);
    const inWear = r => wear.some(([a, b]) => r.date >= a && r.date <= b);
    const train0 = rows.filter(r => !inWear(r));
    const avail = FEATS.filter(f => { const v = train0.filter(r => r[f.key] !== null && r[f.key] !== undefined).map(r => r[f.key]); return v.length >= 0.9 * train0.length && new Set(v).size >= 2; });
    const usable = r => avail.every(f => r[f.key] !== null && r[f.key] !== undefined);
    const train = train0.filter(usable);
    if (train.length < 30 || avail.length < 2) return { ok: false, reason: `Needs at least 30 complete heats with two or more logged factors (have ${train.length}).` };
    const xr = r => avail.map(f => r[f.key]);
    const X = train.map(xr), y = train.map(r => r.sec);
    const days = [...new Set(train.map(r => r.dayIdx))];
    const k = Math.min(5, days.length), folds = Array.from({ length: k }, (_, i) => days.slice(Math.floor(i * days.length / k), Math.floor((i + 1) * days.length / k)));
    const errs = [];
    if (k >= 3) folds.forEach(f => {
      const te = new Set(f), tri = train.filter(r => !te.has(r.dayIdx)), tst = train.filter(r => te.has(r.dayIdx));
      const m = ridge(tri.map(xr), tri.map(r => r.sec), 1); tst.forEach(r => errs.push(Math.abs(m.predict(xr(r)) - r.sec)));
    });
    const M = ridge(X, y, 1), predTr = X.map(M.predict), ym = mean(y);
    const r2 = 1 - sum(y.map((v, i) => (v - predTr[i]) ** 2)) / sum(y.map(v => (v - ym) ** 2));
    const rTr = y.map((v, i) => v - predTr[i]), med = median(rTr), mad = median(rTr.map(v => Math.abs(v - med))) || 1e-9;
    const typical = M.predict(M.mu);
    const lim = setup.limits || {};
    const feats = avail.map((f, j) => ({ ...f, coef: M.coef[j], mean: M.mu[j], limit: f.control ? lim[f.key] : undefined }));
    const heats = rows.map(r => {
      if (!usable(r)) return { i: r.i, ok: false };
      const x = xr(r), pred = M.predict(x), z = 0.6745 * (r.sec - pred - med) / mad;
      const parts = feats.map((f, j) => f.coef * (x[j] - f.mean));
      const avoid = feats.reduce((s, f, j) => s + (f.control && f.limit !== undefined ? Math.max(0, f.coef * (x[j] - f.limit)) : 0), 0);
      return { i: r.i, ok: true, x, pred, z, parts, unexplained: r.sec - pred, avoidKwhT: avoid, avoidKwh: avoid * r.t, avoidRs: avoid * r.t * r.rate, flag: Math.abs(z) > 3.5 };
    });
    return { ok: true, feats, intercept: M.intercept, typical, r2, cvMae: errs.length ? mean(errs) : NaN, nTrain: train.length, excluded: wear, heats,
      flagged: heats.filter(h => h.ok && h.flag).length, predict: M.predict };
  }
  function whatIf(E, values) {       // kWh/t for a heat at the given lever values, others at the average
    return E.predict(E.feats.map(f => (values[f.key] !== undefined ? values[f.key] : f.mean)));
  }

  /* ---------- Time-of-Day melt planner ---------- */
  function heatProfile(onMin, kwh, gapMin) {   // kWh per 5-minute slot: energy spread over the on-time, then the recharge gap at zero
    const n = Math.ceil((onMin + gapMin) / SLOT), prof = new Array(n).fill(0);
    for (let i = 0; i < n; i++) { const a = i * SLOT, b = a + SLOT; prof[i] = kwh * Math.max(0, Math.min(b, onMin) - a) / onMin; }
    return prof;
  }
  function planDay(n, prof, setup) {         // exact: minimum-cost placement of n identical heats on one furnace
    const r = slotRates(setup.tariff), D = prof.length;
    const first = Math.round(setup.crew[0] * 60 / SLOT), lastStart = Math.round(setup.crew[1] * 60 / SLOT) - D;
    if (lastStart < first) return { feasible: false, reason: "The heat cycle is longer than the crew window." };
    const shiftOf = s => { const h = s * SLOT / 60; return setup.shifts.findIndex(([a, b]) => h >= a && h < b); };
    const cap = s => (shiftOf(s) < 0 ? Infinity : setup.maxPerShift);
    const cost = s => { let c = 0; for (let i = 0; i < D; i++) c += prof[i] * r[s + i]; return c; };
    const C = new Map(); for (let s = first; s <= lastStart; s++) C.set(s, cost(s));
    const memo = new Map();
    function f(s, k, c) {                     // min cost to place k more heats with starts at or after slot s; c = heats already started in s's shift
      if (k === 0) return 0;
      if (s > lastStart) return Infinity;
      const key = s * 1e4 + k * 100 + c; if (memo.has(key)) return memo.get(key);
      const nx = s + 1, cs = shiftOf(nx) === shiftOf(s) ? c : 0;
      let best = f(nx, k, cs);
      if (c < cap(s)) { const e = s + D, ce = shiftOf(e) === shiftOf(s) ? c + 1 : 0; const v = C.get(s) + f(e, k - 1, ce); if (v < best) best = v; }
      memo.set(key, best); return best;
    }
    const total = f(first, n, 0);
    if (!isFinite(total)) return { feasible: false, reason: `${n} heats do not fit the crew window and shift limits.` };
    const starts = []; let s = first, k = n, c = 0;
    while (k > 0) {
      const nx = s + 1, cs = shiftOf(nx) === shiftOf(s) ? c : 0;
      if (c < cap(s)) { const e = s + D, ce = shiftOf(e) === shiftOf(s) ? c + 1 : 0; if (Math.abs(C.get(s) + f(e, k - 1, ce) - f(s, k, c)) < 1e-9) { starts.push(s * SLOT / 60); s = e; c = ce; k--; continue; } }
      s = nx; c = cs;
    }
    return { feasible: true, cost: total, starts, cycleMin: D * SLOT };
  }
  function planner(P, setup, days, fromIdx) {
    const lastN = Math.min(days || 14, P.dates.length), from = fromIdx === undefined ? P.dates.length - lastN : fromIdx, to = Math.min(P.dates.length, from + lastN);
    const recent = P.rows.filter(r => r.dayIdx >= from && r.dayIdx < to);
    const onMin = median(recent.map(r => (r.end - r.start) * 60)), kwh = mean(recent.map(r => r.furnace_kwh));
    const gaps = []; P.rows.forEach((r, i) => { const nx = P.rows[i + 1]; if (nx && nx.dayIdx === r.dayIdx) gaps.push((nx.start - r.end) * 60); });
    const seen = gaps.filter(g => g >= 0 && g < 90);
    const gapMin = setup.rechargeMin > 0 ? +setup.rechargeMin : Math.min(60, Math.max(5, seen.length >= 10 ? quantile(seen, 0.1) : 20));   // 0 = learn the turnaround from the log
    const prof = heatProfile(onMin, kwh, gapMin);
    const out = []; const cache = {};
    for (let d = from; d < to; d++) {
      const g = P.rows.filter(r => r.dayIdx === d), n = g.length;
      const actual = sum(g, r => r.cost), dayKwh = sum(g, r => r.furnace_kwh);
      if (!cache[n]) cache[n] = planDay(n, prof, setup);
      const pl = cache[n];
      const plan = pl.feasible ? pl.cost * dayKwh / (kwh * n) : NaN;   // same day's kWh, priced at the plan's average rate
      out.push({ date: P.dates[d], heats: n, actual, plan, saving: Math.max(0, actual - plan), starts: g.map(r => r.start) });
    }
    const ok = out.filter(o => isFinite(o.plan));
    const perDay = mean(ok.map(o => o.saving));
    const typicalN = Math.round(median(out.map(o => o.heats)));
    return { from: P.dates[from], to: P.dates[to - 1], onMin, gapMin, kwhPerHeat: kwh, cycleMin: prof.length * SLOT, days: out, perDay, annual: perDay * setup.operatingDays,
      typicalN, plan: cache[typicalN] || planDay(typicalN, prof, setup), profile: prof, plan_for: n => planDay(n, prof, setup) };
  }

  /* ---------- savings verification, IPMVP Option B ---------- */
  function verify(P, setup) {
    const nb = Math.min(setup.baselineDays, P.dates.length - 3);
    if (nb < 7 || P.dates.length - nb < 3) return { ok: false, reason: `Needs at least 7 baseline days and 3 reporting days (have ${P.dates.length} days).` };
    const base = P.rows.filter(r => r.dayIdx < nb), rep = P.rows.filter(r => r.dayIdx >= nb);
    const xr = r => [r.charge_kg, r.first_heat];
    const m = ols(base.map(xr), base.map(r => r.furnace_kwh));
    const adj = sum(rep, r => m.predict(xr(r))), act = sum(rep, r => r.furnace_kwh), saved = adj - act, F = saved / adj;
    const cv = m.rmse / mean(base.map(r => r.furnace_kwh)), n = base.length, M = rep.length;
    const fsu = F > 0 ? 1.645 * 1.26 * cv * Math.sqrt((1 + 2 / n) / M) / F : NaN;
    const rate = sum(rep, r => r.cost) / act;
    return { ok: true, baselineDays: nb, baselineEnd: P.dates[nb - 1], n, m: M, beta: m.beta, cv, adjusted: adj, actual: act, saved, pct: F, fsu,
      low: saved * (1 - fsu), high: saved * (1 + fsu), rs: saved * rate, rate, ashraeOk: fsu < 0.5,
      model: `kWh per heat = ${m.beta[0].toFixed(1)} + ${m.beta[1].toFixed(3)} x charge kg + ${m.beta[2].toFixed(1)} x first heat of day` };
  }

  /* ---------- forecast ---------- */
  function forecast(P, planned) {
    const Dl = daily(P); if (Dl.length < 21) return { ok: false, reason: `Needs 21 days of heats (have ${Dl.length}).` };
    const rule = d => { const past = Dl.slice(Math.max(0, d - 14), d); return { kph: sum(past, x => x.kwh) / sum(past, x => x.heats), rpk: sum(past, x => x.cost) / sum(past, x => x.kwh) }; };
    const bt = []; for (let d = 14; d < Dl.length; d++) bt.push(Dl[d].kwh / (rule(d).kph * Dl[d].heats) - 1);
    const lo = quantile(bt, 0.1), hi = quantile(bt, 0.9), { kph, rpk } = rule(Dl.length);
    const days = planned.map((n, i) => ({ n, kwh: kph * n, lo: kph * n * (1 + lo), hi: kph * n * (1 + hi), cost: kph * n * rpk }));
    return { ok: true, kph, rpk, mape: mean(bt.map(Math.abs)), lo, hi, days, nBacktest: bt.length };
  }

  /* ---------- carbon ---------- */
  function carbon(P, setup, from, to) {
    const g = P.rows.filter(r => r.dayIdx >= (from || 0) && r.dayIdx <= (to === undefined ? Infinity : to));
    const t = sum(g, r => r.t), kwh = sum(g, r => r.furnace_kwh);
    const hasPig = g.length && g.every(r => r.pig_iron_kg !== null && r.pig_iron_kg !== undefined);
    const pig = hasPig ? sum(g, r => r.pig_iron_kg) / 1000 : null;
    const scrap = g.every(r => r.steel_scrap_kg !== null && r.steel_scrap_kg !== undefined) ? sum(g, r => r.steel_scrap_kg) / 1000 : null;
    const lpg = setup.lpgKgT * t * setup.lpgEf / 1000, precursor = pig === null ? null : pig * setup.pigIronEf, indirect = kwh / 1000 * setup.gridEf;
    return { t, kwh, pig, scrap, lpg, precursor, indirect, embedded: precursor === null ? null : (precursor + lpg) / t, scope12PerT: (lpg + indirect) / t };
  }
  function cbamSheet(P, setup) {
    const c = carbon(P, setup), f = (v, d = 3) => (v === null || v === undefined || isNaN(v) ? "" : (+v).toFixed(d));
    return [["field", "value", "unit", "note"],
      ["installation", setup.name || "[foundry name]", "", setup.place || "Fill in the address"],
      ["reporting_period", `${P.dates[0]} to ${P.dates[P.dates.length - 1]}`, "", `${P.rows.length} heats`],
      ["production_route", "Electric induction furnace melting of steel scrap, pig iron and returns; sand casting", "", ""],
      ["goods_cn_code", "[classify per product]", "", "In CBAM Annex I today: 7326, 7318, 7307, 7303. Plain castings (7325) are not, yet; 417 downstream goods join from 2028 under a provisional deal of 1 Dec 2026, adoption pending"],
      ["activity_level_liquid_metal", f(c.t, 2), "t", "From the heat log"],
      ["precursor_pig_iron", f(c.pig, 2), "t", "From the heat log"],
      ["precursor_pig_iron_embedded_emissions", f(setup.pigIronEf, 2), "tCO2/t", "EU default for India, CN 7201, before mark-up (IR (EU) 2025/2621); replace with the supplier's actual value"],
      ["precursor_steel_scrap", f(c.scrap, 2), "t", "Scrap carries zero embedded emissions under current rules"],
      ["direct_emissions_fuel", f(c.lpg, 3), "tCO2", `${setup.lpgKgT} kg LPG per tonne for ladle preheating; replace with LPG bills`],
      ["precursor_emissions", f(c.precursor, 3), "tCO2", ""],
      ["specific_embedded_emissions_cbam_boundary", f(c.embedded, 3), "tCO2/t liquid metal", "Direct + precursor. Convert to per tonne of goods with your yield"],
      ["electricity_consumed_furnace", f(c.kwh / 1000, 2), "MWh", "Furnace meter only"],
      ["grid_emission_factor", f(setup.gridEf, 3), "tCO2/MWh", "CEA CO2 Baseline Database v22.0, FY 2025-26"],
      ["indirect_emissions_reported_not_priced", f(c.indirect, 2), "tCO2", "For iron and steel, CBAM prices direct emissions only"],
      ["status", "Verification-ready data, not verified", "", "The EU importer files the declaration; an accredited verifier must verify actual values"]];
  }
  function supplierSheet(P, setup) {
    const out = [["site", "period", "furnace_electricity_kwh", "grid_ef_tco2_per_mwh", "scope2_tco2", "scope1_fuel", "scope1_tco2", "production_t_liquid_metal", "kwh_per_t", "kgco2e_per_t_scope1_2", "data_quality"]];
    const months = [...new Set(P.dates.map(d => d.slice(0, 7)))];
    months.forEach(m => {
      const g = P.rows.filter(r => r.date.startsWith(m)), kwh = sum(g, r => r.furnace_kwh), t = sum(g, r => r.t);
      const s2 = kwh / 1000 * setup.gridEf, s1 = setup.lpgKgT * t * setup.lpgEf / 1000;
      out.push([setup.name || "[foundry]", m, kwh.toFixed(0), setup.gridEf, s2.toFixed(2), `LPG, ${setup.lpgKgT} kg/t`, s1.toFixed(3), t.toFixed(2), (kwh / t).toFixed(1), ((s1 + s2) * 1000 / t).toFixed(1), "metered furnace energy; fuel assumed"]);
    });
    return out;
  }

  /* ---------- the morning briefing ---------- */
  function briefing(P, setup, E, dr, dayIdx) {
    const d = dayIdx === undefined ? P.dates.length - 1 : dayIdx;
    const g = P.rows.filter(r => r.dayIdx === d); if (!g.length) return null;
    const prevFrom = Math.max(0, d - 14), prev = P.rows.filter(r => r.dayIdx >= prevFrom && r.dayIdx < d);
    const S = summary(P, d, d), ref = prev.length ? sum(prev, r => r.furnace_kwh) / sum(prev, r => r.t) : NaN;
    const T = tariffSummary(setup.tariff), offRate = Math.min(...Object.values(T.bands).concat([T.normal]).filter(isFinite)), acts = [];
    const peakKwh = sum(g, r => r.peak);
    if (peakKwh > 1) {
      const rs = peakKwh * ((T.bands.peak || T.max) - offRate);
      acts.push({ key: "peak", rs, en: `${g.filter(r => r.peak > 1).length} heats ran in peak hours (${Math.round(peakKwh).toLocaleString("en-IN")} kWh). Moving them to the cheapest hours saves about Rs ${Math.round(rs).toLocaleString("en-IN")}.`,
        hi: `${g.filter(r => r.peak > 1).length} हीट पीक समय में चलीं (${Math.round(peakKwh)} kWh)। इन्हें सस्ते समय में चलाने से लगभग Rs ${Math.round(rs)} बचेंगे।` });
    }
    const lever = (key, en, hi) => {
      if (!E || !E.ok) return; const j = E.feats.findIndex(f => f.key === key); if (j < 0 || E.feats[j].coef <= 0) return;
      const f = E.feats[j]; let kwh = 0, cnt = 0, worst = -Infinity;
      g.forEach(r => { const h = E.heats[r.i]; if (!h.ok) return; const ex = h.x[j] - f.limit; if (ex > 0) { kwh += f.coef * ex * r.t; cnt++; worst = Math.max(worst, h.x[j]); } });
      if (cnt && kwh > 1) acts.push({ key, rs: kwh * S.rate, en: en(cnt, worst, kwh * S.rate), hi: hi(cnt, worst, kwh * S.rate) });
    };
    const lim = setup.limits;
    lever("hold_min", (c, w, rs) => `${c} heats were held more than ${lim.hold_min} minutes after melt-down (longest ${Math.round(w)} min). Tapping on time would have saved about Rs ${Math.round(rs)}.`,
      (c, w, rs) => `${c} हीट मेल्ट के बाद ${lim.hold_min} मिनट से ज़्यादा रोकी गईं (सबसे लंबी ${Math.round(w)} मिनट)। समय पर टैप करने से लगभग Rs ${Math.round(rs)} बचते।`);
    lever("superheat_c", (c, w, rs) => `${c} heats were tapped more than ${lim.superheat_c} °C above the ${setup.targetTapC} °C target (up to ${Math.round(w + setup.targetTapC)} °C). Check the pyrometer: about Rs ${Math.round(rs)}.`,
      (c, w, rs) => `${c} हीट ${setup.targetTapC} °C लक्ष्य से ${lim.superheat_c} °C से ज़्यादा गरम निकलीं (अधिकतम ${Math.round(w + setup.targetTapC)} °C)। पायरोमीटर जाँचें: लगभग Rs ${Math.round(rs)}।`);
    lever("slag_pct", (c, w, rs) => `${c} heats had slag above ${lim.slag_pct}% (up to ${w.toFixed(1)}%). Cleaner, drier charge: about Rs ${Math.round(rs)}.`,
      (c, w, rs) => `${c} हीट में स्लैग ${lim.slag_pct}% से ज़्यादा था (अधिकतम ${w.toFixed(1)}%)। साफ़ और सूखा चार्ज: लगभग Rs ${Math.round(rs)}।`);
    lever("lid_open", (c, w, rs) => `The lid stayed open on ${c} heats (up to ${Math.round(w * 100)}% of the melt). Keep it closed: about Rs ${Math.round(rs)}.`,
      (c, w, rs) => `${c} हीट में ढक्कन खुला रहा (पिघलने के ${Math.round(w * 100)}% समय तक)। ढक्कन बंद रखें: लगभग Rs ${Math.round(rs)}।`);
    acts.sort((a, b) => b.rs - a.rs);
    const alarm = dr && dr.alarm && dr.alarm.date <= P.dates[d] ? dr.alarm : null;
    return { date: P.dates[d], dayIdx: d, S, ref, acts: acts.slice(0, 3), alarm };
  }
  function briefingText(B, setup, lang) {
    const hi = lang === "hi", r = Math.round;
    const head = hi
      ? `UrjaKhata, ${B.date}${setup.name ? `, ${setup.name}` : ""}\n${B.S.heats} हीट, ${B.S.t.toFixed(1)} t, ${r(B.S.sec)} kWh/t${isFinite(B.ref) ? ` (पिछले 14 दिन ${r(B.ref)})` : ""}, बिजली खर्च Rs ${r(B.S.cost).toLocaleString("en-IN")}, पीक में ${r(B.S.peakShare * 100)}%।`
      : `UrjaKhata, ${B.date}${setup.name ? `, ${setup.name}` : ""}\n${B.S.heats} heats, ${B.S.t.toFixed(1)} t, ${r(B.S.sec)} kWh/t${isFinite(B.ref) ? ` (last 14 days ${r(B.ref)})` : ""}, furnace power Rs ${r(B.S.cost).toLocaleString("en-IN")}, ${r(B.S.peakShare * 100)}% in peak hours.`;
    const acts = B.acts.map((a, i) => `${i + 1}. ${hi ? a.hi : a.en}`).join("\n");
    const al = B.alarm ? (hi ? `\nचेतावनी: ${B.alarm.date} से पिघलाने में दर्ज तरीके से ज़्यादा बिजली लग रही है। लाइनिंग और कॉइल की जाँच कराएँ।` : `\nAlert: since ${B.alarm.date}, melting uses more energy than the logged practice explains. Inspect the lining and coil.`) : "";
    return `${head}\n${acts || (hi ? "कोई बड़ी गड़बड़ी नहीं।" : "No costly issues.")}${al}`;
  }

  /* ---------- one call for everything ---------- */
  function analyse(heats, setup, opts) {
    const P = prepare(heats, setup);
    if (P.rows.length < 1) return { P, empty: true };
    const n = P.dates.length;
    const all = summary(P, 0, n - 1);
    const dr = n >= 6 && P.rows.length >= 20 ? drift(P, setup) : null;
    const E = P.rows.length >= 30 ? explain(P, setup, dr) : { ok: false, reason: "Needs at least 30 heats." };
    const PL = planner(P, setup, 14), PL0 = n >= 28 ? planner(P, setup, 14, 0) : null;
    const MV = verify(P, setup);
    const Dl = daily(P);
    const planned = (opts && opts.planned) || Array(7).fill(Math.round(median(Dl.slice(-14).map(x => x.heats))));
    const FC = forecast(P, planned);
    return { P, Dl, all, dr, E, PL, PL0, MV, FC, C: carbon(P, setup), B: briefing(P, setup, E.ok ? E : null, dr) };
  }

  return { TARIFFS, BEE, CUSUM_H, CUSUM_K, COLS, REQUIRED, defaultSetup, rateAt, bandAt, tariffSummary, parseCsv, cleanHeat, merge, sortHeats, toCsv, normDate,
    prepare, daily, summary, drift, explain, whatIf, heatProfile, planDay, planner, verify, forecast, carbon, cbamSheet, supplierSheet, briefing, briefingText, analyse,
    util: { ols, ridge, mean, median, quantile, hm, hhmm } };
});
