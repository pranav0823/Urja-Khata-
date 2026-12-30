// Checks public/js/engine.js (the browser engine for "My plant") against the Python engines.
// Run by tests/test_web_engine.py with a fixture the Python side writes; prints JSON results.
const fs = require("fs");
const path = require("path");
const E = require(path.join(__dirname, "..", "public", "js", "engine.js"));
const fx = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const out = {};

// 1. tariff: hourly effective rate for Gujarat
const setup = E.defaultSetup();
out.hourly = Array.from({ length: 24 }, (_, h) => +E.rateAt(setup.tariff, h + 0.01).toFixed(3));

// 2. heats from data/heats.csv, mapped to the heat-log format
const day0 = new Date(Date.UTC(2026, 8, 1));
const date = d => new Date(day0.getTime() + (d - 1) * 864e5).toISOString().slice(0, 10);
const t2 = m => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(Math.floor(m % 60)).padStart(2, "0")}`;
const heats = fx.heats.map(h => ({ date: date(h.day), heat_no: h.heat_no, start_time: t2(h.start_min), end_time: t2(h.end_min), charge_kg: h.charge_kg,
  furnace_kwh: h.furnace_kwh, hold_min: h.hold_min, tap_temp_c: h.superheat_c + setup.targetTapC, slag_pct: h.slag_pct, lid_open: h.lid_open, liquid_kg: h.liquid_t * 1000 }));
const P = E.prepare(heats, setup);
out.first_heat_match = P.rows.every((r, i) => r.first_heat === fx.heats[i].first_heat);

// 3. explainable model: train on days 1 to 57, as engine/ai_export.py does
const EX = E.explain(P, setup, { alarms: [{ date: date(58), until: "9999" }] });
out.ridge = { coef: Object.fromEntries(EX.feats.map(f => [f.key, f.coef])), typical: EX.typical, r2: EX.r2, cv_mae: EX.cvMae, flagged: EX.flagged, n_train: EX.nTrain };

// 4. IPMVP Option B with a 28-day baseline
const MV = E.verify(P, { ...setup, baselineDays: 28 });
out.mv = { saved: MV.saved, low: MV.low, high: MV.high, fsu: MV.fsu, n: MV.n, m: MV.m };

// 5. Time-of-Day planner on the Python heat profile
out.plans = {};
for (const n of [9, 10, 11]) { const p = E.planDay(n, fx.profile, setup); out.plans[n] = { cost: p.cost, starts: p.starts }; }

// 6. the drift alarm on the sample heat log (lining fault injected on day 58)
const S = E.parseCsv(fs.readFileSync(path.join(__dirname, "..", "public", "data", "sample-heat-log.csv"), "utf8"));
const A = E.analyse(S.rows, setup);
out.sample = { heats: S.rows.length, skipped: S.skipped.length, alarm: A.dr.alarm && A.dr.alarm.date, alarm_day: A.dr.alarm && (P.dates.indexOf(A.dr.alarm.date) + 1),
  explain_ok: A.E.ok, r2: A.E.r2, mv_ok: A.MV.ok, fc_ok: A.FC.ok, fc_mape: A.FC.mape, plan_annual: A.PL.annual, brief_acts: A.B.acts.length,
  text_en: E.briefingText(A.B, setup, "en"), text_hi: E.briefingText(A.B, setup, "hi") };
// 7. after the lining repair is recorded, the alarm clears and a new reference period starts
const A2 = E.analyse(S.rows, { ...setup, relines: [date(fx.reline_day + 1)] });
out.after_repair = { segs: A2.dr.segs.length, alarm_now: A2.dr.alarm, alarms: A2.dr.alarms.length, active: A2.dr.active, excluded: A2.E.excluded };
// 8. data entry checks
const bad = [{ date: "2026-12-01", start_time: "06:00", end_time: "07:00", charge_kg: 500, furnace_kwh: 9999 },
  { date: "31/12/2026", start_time: "6:00", end_time: "7:00", charge_kg: 500, furnace_kwh: 320, tap_temp_c: 1900 },
  { date: "nope", start_time: "06:00", end_time: "07:00", charge_kg: 500, furnace_kwh: 320 }].map(E.cleanHeat);
const good = E.cleanHeat({ date: "31/12/2026", start_time: "6:05", end_time: "7.00", charge_kg: "500", furnace_kwh: "320", lid_open: "20" });
const m = E.merge([good], [{ ...good, furnace_kwh: 330 }, { ...good, heat_no: 2 }]);
const alias = E.parseCsv("Date,Start,End,Charge,kWh\n01/12/2026,22:30,00:10,500,320\n");
const overnight = E.prepare(alias.rows, setup).rows[0];
out.entry = { errors: bad.map(b => !!b.error), good: [good.date, good.start_time, good.end_time, good.lid_open], merged: [m.heats.length, m.added, m.replaced],
  alias: alias.rows.length, overnight_hours: overnight.end - overnight.start };
console.log(JSON.stringify(out));
