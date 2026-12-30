# UrjaKhata Phase 2: verification log, data analysis and expert-panel review

Last verified 14 November 2026. This note records what was checked, what changed and why, so judges and reviewers can trace every number.

## 1. Corrections applied after verification

### November 2026 re-verification

| # | Item | Before | Now | Source |
|---|---|---|---|---|
| 19 | Tariff formula | 3.99% fuel surcharge applied to everything, including Time-of-Use charges. Peak Rs 8.97, solar Rs 7.24 | The percentage applies to energy charge + base FPPAS only. **Normal Rs 7.95, peak Rs 8.93, solar Rs 7.26 per kWh** | GERC tariff orders: percentage is "not on ... ToU charges or other rebate/penalties" |
| 20 | Fuel surcharge source | Treated as a utility figure | **Press report of 23 October 2026**; official circular not located; no October to December figure published. Kept in one config line | Gujarat Samachar (English), 23 Oct 2026 |
| 21 | Time-of-Day saving | Rs 2.1 lakh a year | **Rs 2.05 lakh a year** on the corrected rates. Full-adoption total Rs 9.8 lakh becomes **Rs 9.7 lakh** | Re-run MILP |
| 22 | Hardware | Generic Class 1 meters and a 4G gateway, Rs 0.99 to 1.5 lakh | **1 x EasyLogic PM2230 (furnace), 2 x PM2220, EcoStruxure Panel Server; Rs 1.15 to 1.98 lakh**, dealer quotes pending. Payback 1.6 to 2.8 months at full adoption, 3.4 typical | Schneider eShop India, IndiaMART and Amazon.in listings, Nov 2026 |
| 23 | Edge buffering | "Gateway stores 7 days" | Cumulative kWh registers keep energy through an outage; on-site logging needs a Panel Server Advanced. No buffer claim for the Universal model | EasyLogic PM2200 manual; Panel Server catalogue |
| 24 | CBAM framing | "Carbon data an EU buyer can use" for castings in general | Scope stated: **CN 7326, 7318, 7307, 7303 are in Annex I; plain castings (7325) are not.** The EU importer files; under 50 t a year is exempt. The passport also serves buyer footprint requests and the proposed 2028 extension | Reg. (EU) 2023/956 as amended by 2025/2083; COM(2025)989; EPRS, Sep 2026 |
| 25 | India's CBAM support | "90% of cost, minister's statement of 23 Oct" | Two separate things: a June 2026 press report of a scheme under preparation (90%), and the Commerce Minister's 23 October statement that certification costs for micro and small firms would be covered under the Export Promotion Mission. **Neither is a notified CBAM scheme. Removed from the business case** | Business Standard, 30 Jun and 23 Oct 2026 |
| 26 | ADEETIE | Kit "eligible for ADEETIE financing" | Wrong: ADEETIE loans start above Rs 10 lakh. **UrjaKhata is the baseline and M&V record for the upgrades ADEETIE finances**; the kit is bought or leased | BEE ADEETIE scheme documents, Jul 2025 |
| 27 | Real-data claim | "Tested on real factory data" | "Machine split checked on a public industrial dataset (a feed factory, not a foundry)", with the IMDELD citation and published benchmarks for context | IEEE DataPort, DOI 10.21227/cg5v-dk02 |
| 28 | Other tariffs | Maharashtra and Tamil Nadu quoted as sensitivity cases | **Illustrative only**; not verified against FY 2026-27 orders. Removed from the deck and form | n/a |
| 29 | Prototype | Replay of precomputed results | **My plant** (replaces the earlier "Try your data" view): setup, heat entry and import, briefing, explanations, melt plan, savings, carbon and a monthly report on the plant's own data, checked against the Python engines | `public/js/engine.js`, `public/js/plant.js`, `tests/test_web_engine.py` |
| 30 | Hardware path | None | Bench-test logger for one EasyLogic meter (cycle detection unit-tested; meter read untested on hardware) | `edge/modbus_logger.py`, `docs/BENCH_DEMO.md` |

### October 2026

| # | Item | Before | Now | Source |
|---|---|---|---|---|
| 1 | Tariff | Flat Rs 8.00; solar 09:00 to 17:00 at −20%; peak 18:00 to 22:00 at 1.2x | PGVCL HTP-I FY 2026-27: Rs 4.20 energy; peak +0.85 from **07:00 to 11:00 and 18:00 to 22:00**; solar −0.60 from 11:00 to 17:00; duty 15% (formula corrected in row 19) | GERC tariff schedule w.e.f. 1 Apr 2026 |
| 3 | Grid factor | 0.710 (v21.0) | **0.675** (CEA v22.0, FY 2025-26) for reporting; **0.727** (FY 2023-24) is the CCTS baseline-year factor | CEA CO2 Baseline Database v22.0, Aug 2026 |
| 4 | CBAM boundary | Electricity treated as the passport's carbon | **Direct + precursor (pig iron) priced; electricity reported separately** | CBAM Reg. 2023/956 |
| 6 | Furnace physics | 350 kW, coil efficiency 0.85, own loss model | **550 kW, efficiency 0.72**. BEE rules: 0.5 kWh/t per °C superheat, 10 kWh/t per 1% slag, open lid up to 25 kWh/t, cold start +20% | BEE Best Operating Practices, Belgaum |
| 9 | Drift test | CUSUM on raw kWh/t | **CUSUM on residuals of a regression on logged practice**, plus 1.5% heat-to-heat noise | Feasibility review |
| 10 | M&V | Point estimates | **ASHRAE Guideline 14 fractional savings uncertainty.** Option B is the headline; Option C is indicative | IPMVP, ASHRAE 14 |
| 11 | Scheduler | Crew window only | Moulding-line window (06:00 to 23:00), at most 7 heats per shift, the same heats per day | Feasibility review |
| 14 | Savings figure | One full-adoption scenario | **Range from 1,000 runs** with partial adoption and parameter ranges | `engine/robustness.py` |
| 15 | Drift threshold | h = 6, never tested for false alarms | **h = 8**, chosen by a sweep on 400 plant-months per case: false-alarm months 19% to 3% | `engine/robustness.py` |
| 16 | Machine split | One render, trained on days 1 to 4 only | **One clamp-on re-label day when the schedule changes**; results are the median of 5 renders | `engine/robustness.py` |
| 17 | Machine split, real data | Simulated data only | Run on IMDELD: 6 of 8 machine estimates High confidence (1.2 to 4.0% weekly error); a contactor with an unlabelled identical twin fails and is flagged Low | `engine/realdata.py` |
| 18 | Energy-balance step | Assumed every machine in the leftover is labelled | **Explicit "other, unlabelled" bucket**. The old step put the exhaust fan 34.6% high; now 3.7% | `engine/realdata.py` |

### Late November 2026: explainable AI

| # | Item | Before | Now | Source |
|---|---|---|---|---|
| 31 | AI in the prototype | Load split, drift alarm and optimiser in Python only | **AI insights view**: per-heat attribution, anomaly flags, what-if with safe limits, 7-day forecast, Ask UrjaKhata; all in the browser, explainable | `engine/ai_export.py`, `public/js/ai.js` |
| 32 | Model check | n/a | Coefficients learnt from the log match BEE's published rules (superheat 0.55 vs 0.5; slag 10.9 vs 10; lid 24.7 vs up to 25) | BEE Best Operating Practices |
| 33 | Language model | None | Optional, off without a key; grounded on a facts file, answers with unknown numbers rejected; tested with mocks only | `api/ask.js` |
| 34 | AI disclosure | None | "AI use and provenance" panel on the AI view: which outputs are calculated and which are generated; Hindi labelled machine-assisted | Hackathon rule: no unauthorised AI-generated content |
| 35 | Deadline | End of December (tentative) | Organisers' mentorship webinar, 30 Nov 2026: the deadline is extended to about the end of December, exact date to follow by email and on the website; finale in January as published | Webinar with Schneider Electric and HackerEarth, 30 Nov 2026 |
| 36 | What "prototype" means | Fully functional, deployment ready and deployed | Same webinar: "your project should be fully functional. It should be deployment ready and also deployed." Mentors guide but do not build. Answer: the My plant workspace runs on any foundry's own data, works offline, and is deployed on Vercel | Webinar, 30 Nov 2026 |

## 2. Data analysis of the re-run

**Calibration** (all inside published ranges):
- Baseline furnace SEC is 650 kWh/t (BEE mapping: 600 to 750).
- Whole plant is 1,180 kWh per good tonne (SAMEEEKSHA: 1,000 to 1,200).
- Melt time is 32.8 min (BEE example: about 35 min at full power).

**Throughput and quality:**
- A fixed weekly heat pattern (mean 10 heats a day) is used in every period.
- Liquid metal moved from 4.98 to 5.02 t/day. Rejects stayed at 5.0%.

**Where the savings come from** (full adoption, a year):

| Lever | MWh | Rs lakh | Evidence |
|---|---|---|---|
| Melting practice | 60.4 | 4.84 | Holding 17.8 to 7.7 min, superheat 24.6 to 11.9 °C, slag 2.99 to 2.30%, lid open 35 to 10% |
| Compressed air | 30.2 | 2.42 | Leaks fixed and a timer fitted: 257 to 156 kWh a day |
| Other loads | 4.8 | 0.39 | Pump and fume extraction run less with shorter heats |
| Melt timing | | 2.05 | Same heats, moved by the optimiser; peak-hour share 41% to 14% |
| **Total** | **95.4** | **9.70** | |

**Arithmetic checks:**
- (650.1 − 609.8) × 1,500 t = 60.4 MWh.
- 95.4 MWh × Rs 8.02 = Rs 7.65 lakh; plus Rs 2.05 lakh timing = Rs 9.70 lakh.
- 95.4 MWh × 0.675 = 64.4 t.
- Tariff: (4.20 + 2.45) × 1.0399 = 6.915; × 1.15 = Rs 7.95. Peak: (6.915 + 0.85) × 1.15 = Rs 8.93. Solar: (6.915 − 0.60) × 1.15 = Rs 7.26.

**Rupees:** the simulated bill fell by the equivalent of Rs 11.2 lakh a year, which includes the interaction between shorter heats and the peaks. We quote the lower, separable Rs 9.70 lakh.

**Carbon:**
- On the CBAM boundary, embedded emissions are 0.776 tCO2 per tonne of castings, and pig iron is 98% of that. Electricity savings do not change this number. The charge mix does.
- The Scope 1+2 footprint fell 8% (0.810 to 0.745 at 0.675).

## 2a. Stress tests

**Savings range** (1,000 runs of a fast model that matches the full simulator within 0.2% on kWh/t):

| Input sampled | Range |
|---|---|
| Share of the practice advice operators follow | 25 to 100% |
| Share of the compressed-air saving realised | 25 to 100% |
| Days the melt plan is followed | 50 to 100% |
| Furnace efficiency | 65 to 75% (BEE) |
| Tariff level | 0.9 to 1.1x |
| Kit and subscription | Rs 1,15,000 to 1,98,000; Rs 1,500 to 2,500 a month |

- **Annual savings:** P10 Rs 4.5 lakh, P50 Rs 6.3 lakh, P90 Rs 8.1 lakh.
- **Payback:** P50 3.4 months, P90 4.9 months. 98% of runs pay back within 6 months and all within 12.
- **Every input at its worst:** Rs 2.7 lakh, payback 10.3 months.
- **No change in melting practice at all:** the compressed-air fix and melt timing still give Rs 3.0 lakh and a 7-month payback.
- **Main driver:** operator adherence (rank correlation 0.87). The furnace efficiency assumption barely matters (−0.06). So the product's job is to get operators to act, which is why it is built around a daily briefing.

**Drift alarm reliability** (400 simulated plant-months per case; 15 reference days; faults ramp in over 8 days):

| Threshold | Months with a false alarm | Blames equipment for operator slips | Heats to catch a 2%, 5%, 10% fault |
|---|---|---|---|
| 5 | 33% | 47% | 42, 23, 15 |
| 6 (first version) | 19% | 30% | 46, 25, 16 |
| 7 | 8% | 20% | 50, 27, 17 |
| **8 (used)** | **3%** | **14%** | **53, 29, 18** |
| 9 | 2% | 10% | 56, 30, 19 |

A plain CUSUM on raw kWh/t is as fast, but it blames the equipment in 100% of operator-slip cases.

**Machine split across 5 independent renders** (average energy error over six machines):

| Test | UrjaKhata | Simple share split | On/off F1, UrjaKhata vs simple |
|---|---|---|---|
| Days 5 to 7, same schedule | 1.2% | 1.5% | 0.96 vs 0.57 |
| Days 80 to 82, no re-label | 6.1% | 3.9% | 0.93 vs 0.56 |
| Days 80 to 82, one re-label day | 2.3% | 2.9% | 0.94 vs 0.55 |

On daily kWh the simple split is about as good, so the model earns its place through timing. A schedule change needs one clamp-on re-label day; this is part of the product.

## 3. Fit with the challenge and the published rubric

Only the Phase 1 rubric is published (yuvayodhatech.com/faq). We assume its weights carry into Phase 2.

| Criterion (weight) | Where the submission answers it |
|---|---|
| Impact and measurability (25%) | Baseline table, savings by lever, IPMVP Option B band, 1,000-run range, drift alarm false-alarm rate |
| Problem understanding and idea quality (20%) | SME foundries outside PAT; one monthly bill; three people asking for three numbers |
| Architecture and design (20%) | Architecture diagram with BUILT / SIM / NEXT tags; single-line diagram; data points and polling; model card |
| Feasibility and affordability (20%) | Schneider part numbers and Indian prices; payback range; bench-test path; risks table |
| Sustainability (15%) | 64 tCO2 a year per plant; two carbon boundaries; peak-to-solar shift; charge-mix lever |

The challenge names "data-driven energy management, predictive maintenance and process optimisation". The ledger, the drift alarm and the melt planner map to those three in that order.

## 4. Panel review

**Environmentalist.**
- *Critique:* an 8% cut on a coal-heavy grid is incremental, and mixing Scope 2 with CBAM misleads.
- *Response:* tCO2 is shown at two factors and the boundaries are separated. The charge-mix lever (pig iron versus scrap) is on the carbon view, and peak-to-solar shifting is measured.

**Chief Sustainability Officer.**
- *Critique:* an importer cannot use a passport with the wrong boundary, and most castings are not in CBAM at all.
- *Response:* the passport carries direct and precursor emissions, the charge mix, an evidence trail and a "verification-ready, not verified" status. It now states which CN codes are in scope, who files, and the 50-tonne exemption, and it is positioned for buyer footprint requests as well.

**Businessman.**
- *Critique:* the kit price was too low, the ADEETIE claim was wrong and the government support claim was loose.
- *Response:* the kit is priced from Schneider list and dealer prices at Rs 1.15 to 1.98 lakh. ADEETIE is reframed: UrjaKhata is the M&V record for the loan, not the thing financed. The unconfirmed support scheme is out of the business case. Payback is 1.6 to 2.8 months at full adoption, 3.4 typical and 10 at worst.

**AI expert.**
- *Critique:* testing on the same simulator is circular, and one public dataset is not a foundry.
- *Response:* out-of-schedule test, naive baselines, confidence tiers, 5-render medians and a run on IMDELD that exposed and fixed an energy-balance flaw. We say plainly that IMDELD checks the method on a feed factory, and we cite published benchmarks only as context.

**Feasibility engineer.**
- *Critique:* show CT positions, polling rates, what happens in an outage, and a path to hardware.
- *Response:* single-line diagram with the furnace metered on the 50 Hz side; polling table; honest outage behaviour (cumulative registers, no buffer claim); a bench-test logger and guide.

**Schneider Electric solution architect.**
- *Critique:* does this compete with EcoStruxure, and does it use our hardware correctly?
- *Response:* PM2230 on the furnace feeder for harmonics and Class 0.5S, PM2220 elsewhere, Panel Server as gateway. It targets plants below EcoStruxure's usual customer size and hands a metered history to Resource Advisor or Zeigo as the plant grows. Stated as a proposal, not an integration.

**Visuals critic.**
- *Critique:* lead with three KPIs showing baseline, new value and band; label simulated data everywhere; make it usable on a phone; let the judge touch it.
- *Response:* all implemented, plus the My plant workspace, where a judge can load a sample or type a heat and see every engine run on it.

## 5. Still open (labelled on the site)

- The 3.99% fuel surcharge is from a press report. The next quarter's figure is not published.
- PM2230, CT, router and installation prices are estimates; dealer quotes are pending.
- Yield, rejects, LPG use, leak share and the pig iron emission factor are assumptions. Several BEE process figures were taken from the guide but not re-checked page by page in November.
- How the Panel Server passes data to the ledger (its own publication or a small edge agent) will be settled in the bench test.
- The AI assistant has been tested with mocked responses only (now in `tests/api.test.mjs`); it needs one live check with a real key.
- My plant keeps data in one browser. Shared access for an owner and a supervisor on different phones needs a hosted database and sign-in; that is the next build step after the pilot, not in this prototype.
- Hindi is machine-assisted and not reviewed by a native speaker.
- The supplier-data export is a format proposal. It has not been tested against EcoStruxure Resource Advisor or Zeigo.
- All performance figures are simulated, including the stress tests. The machine split has been checked on one public dataset from a feed factory, not on a foundry. A pilot with clamp-on validation is the next step.

## Final corrections before submission (30 December 2026)

- **Pig iron factor:** 1.8 tCO2/t was an assumption below the EU default. Now 2.53 tCO2/t, the EU default for India (CN 7201, before mark-up), IR (EU) 2025/2621, read from a secondary table; check it against the amended annex (IR (EU) 2026/1740). CBAM-boundary figure: 0.556 becomes 0.776 tCO2 per tonne of castings. Energy, rupee and Scope 1 + 2 results do not change.
- **Peak charge:** 85 paise applies above 500 kVA billing demand (the simulated plant). The "up to 500 kVA" tariff in My plant now uses 45 paise.
- **Data path:** the Panel Server is the only RS-485 master in the plant kit and publishes CSV or JSON over HTTPS. The Python logger is for the bench only and is never on the same bus.
- **CBAM extension:** Council and Parliament reached a provisional deal on 1 December 2026 to add 417 downstream goods from 1 January 2028. Adoption is pending. CN 7325 was in the Commission's proposal; the final list must be checked.
- **Added:** the product website as the home page: a scroll-driven 3D film of the foundry, the box and the ledger, followed by the problem, method, specifications, test results, plan and sources. The working ledger is at `/app`; older links to its views still work.
- **Still open:** real meter data end to end; the live AI assistant call; the 3.99% fuel surcharge for the current quarter; demand charges, the HTP-IV night tariff and the power-factor rebate are not modelled.
