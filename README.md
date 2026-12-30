# UrjaKhata: the energy and carbon ledger for MSME foundries

[![tests](https://github.com/YOUR-GITHUB-USERNAME/urjakhata/actions/workflows/tests.yml/badge.svg)](https://github.com/YOUR-GITHUB-USERNAME/urjakhata/actions/workflows/tests.yml)

Prototype for the Schneider Electric **Yuva Yodha Energy Tech Hackathon 2026, Challenge 4: Smart Manufacturing (Industrial Energy and Process Efficiency)**.

> Metered savings an owner sees in rupees every morning, and carbon data a buyer can check.

- **Live demo:** https://urjakhata-new-1.vercel.app/ opens the product website: a scroll-driven 3D tour, then the problem, how it works, specifications, test results, plan and sources. **Open the app** (`/app`) starts the working ledger. There, open **My plant** to use it on a foundry's own data (or load the sample), click **Play demo** for a guided 12-step tour of the 90-day simulation, or open **AI insights** to see why each heat used more. Health check: `/api/health`.
- **Demo video:** `link in the submission form`

![Architecture](docs/architecture.png)

## The problem it answers

The challenge asks how to decarbonise the factory floor without hurting competitiveness, for the SME plants that sit outside the PAT scheme. A small induction-furnace foundry sees one electricity bill a month. Nothing is measured per heat or per machine, so the owner cannot see which practice costs money, a buyer cannot get carbon data, and a lender cannot see a baseline.

## What it does

Three Schneider Electric meters (incomer, induction furnace, compressor) and a WhatsApp heat log feed one ledger. The ledger produces three outputs:

1. **For the owner:** energy per tonne for every heat, an equipment drift alarm, and a 7:30 am briefing with the top three actions priced in rupees, in English or Hindi.
2. **For the buyer:** a carbon passport per shipment on the **EU CBAM boundary** (direct emissions plus pig-iron precursor emissions), with electricity emissions reported separately, and two CSV exports.
3. **For the lender:** IPMVP Option B and Option C savings reports with ASHRAE Guideline 14 uncertainty bands. This is the baseline and M&V record that ADEETIE and SIDBI 4E loans for bigger upgrades require.

## My plant: the working product (`public/js/engine.js`, `public/js/plant.js`)

The rest of the site shows a 90-day simulated plant. **My plant** is the tool a foundry uses on its own data:

| Section | What it does |
|---|---|
| Setup | Furnace, crew window and shifts, safe floors for advice, kit cost. Tariff: Gujarat HT presets (sourced) or any state's tariff typed from the bill, with Time-of-Day windows. |
| Add data | Type a heat on a phone, or import the supervisor's CSV or the file `edge/modbus_logger.py` writes from an EasyLogic meter. Bad rows are listed with the reason (implausible kWh per tonne, tap temperature out of range, unreadable date). Same date and heat number replaces. |
| Today | Energy per tonne, cost and peak share for any day; the morning briefing in English or Hindi, read aloud or sent with one tap on WhatsApp; the drift alarm, with a "repaired on" date that clears it and starts a new reference period; Ask UrjaKhata. |
| Why | The plant's own explainable model (ridge regression; parts add up exactly), unusual-heat flags, what each habit costs compared with BEE, and what-if sliders limited by the safe floors. |
| Melt plan | Tomorrow's cheapest start times for one furnace (exact optimum on 5-minute slots), the value of timing over the last 14 days and the first 14, and a 7-day energy and bill forecast with an 80% range from back-tests. |
| Savings | IPMVP Option B on the furnace sub-meter with ASHRAE Guideline 14 uncertainty, timing savings from the average rate, and payback. |
| Carbon | CBAM-boundary and Scope 1+2 intensity, monthly supplier table, CBAM-style data sheet and supplier CSV. |
| Report | A monthly one-page report, printable or saved as PDF from the browser. |

Data stays in the browser (localStorage) with a backup file to move or restore it; nothing is uploaded unless the optional assistant is switched on, which then receives a short summary of the plant (no heat log). The site installs as an app and works offline after the first visit (`public/sw.js`), so a shop floor with a weak connection can still log heats.

**Checked against the Python engines** (`tests/test_web_engine.py` runs `tests/parity.cjs` in Node): the hourly tariff matches exactly; the explainable model reproduces `engine/ai_export.py` (coefficients within 0.002, R², cross-validated error, 7 flagged heats); IPMVP Option B matches `engine/mv.py` to 1 part in a million; the melt planner is never costlier than the MILP and within its 0.01% solver gap, while meeting the window, overlap and shift limits. On the sample log it flags the hidden lining fault 2 days after onset, and recording the repair clears the alarm.

## Results from the 90-day simulation (all simulated)

The baseline is days 1 to 28. The steady state is days 40 to 90, leaving out the injected lining-wear days 58 to 63. This run assumes operators adopt all the advice; the stress tests below relax that.

| Metric | Baseline | With UrjaKhata | Change |
|---|---|---|---|
| Furnace energy, kWh per liquid tonne | 650 | 610 | −6.2% |
| Plant energy, kWh per good tonne | 1,180 | 1,084 | −8.1% |
| Energy cost, Rs per good tonne | 9,460 | 8,342 | −11.8% |
| Scope 1 + 2, tCO2 per good tonne (CEA 0.675) | 0.810 | 0.745 | −8.0% |
| Share of energy in peak hours (Gujarat ToU) | 41% | 14% | |
| Liquid metal, t/day | 4.98 | 5.02 | output held |
| Casting rejects | 5.0% | 5.0% | quality held |

**Where the rupees come from** (1,500 t liquid a year, about 1,000 t good castings):

| Lever | MWh a year | Rs lakh a year |
|---|---|---|
| Melting practice: shorter holding, less superheat, closed lid, cleaner charge | 60.4 | 4.84 |
| Compressed air: leaks fixed, shutdown timer | 30.2 | 2.42 |
| Other loads | 4.8 | 0.39 |
| Melt timing on the PGVCL Time-of-Use tariff (same heats, cheaper hours) | | 2.05 |
| **Total at full adoption** | **95.4** | **9.70** |

- **Carbon:** 64.4 tCO2 a year at CEA 0.675 (69.4 t at the 0.727 CCTS baseline-year factor).
- **Verified savings, days 29 to 90:** Option B (furnace sub-meter) 11,613 kWh (5.7%), 90% band 11,203 to 12,023 kWh. Option C (whole plant) 18,062 kWh (7.4%).
- **Drift alarm:** a hidden lining fault was flagged on heat D60-H02, 22 heats after it began. The early repair avoided 5,797 kWh.

## Explainable AI (`engine/ai_export.py`, `public/js/ai.js`, "AI insights" view)

Small models that run in the browser and say why, in kWh and rupees. No neural-network download; every figure traces back to a meter reading or a heat-log line.

| Feature | Method | Result on the simulated plant |
|---|---|---|
| Why a heat used more | Ridge regression of furnace kWh per tonne on the heat log; exact additive attribution (the SHAP value of a linear model) | Explains 95.5% of heat-to-heat variation; error on unseen days 7.4 kWh/t (1.2%). It learnt 0.55 kWh/t per °C of superheat, 10.9 per 1% slag and 24.7 for a fully open lid, against BEE's 0.5, 10 and up to 25 |
| Unusual heats | Modified z-score on the model's residuals, threshold 3.5 | 7 of 901 heats flagged: 5 during the hidden lining wear, 2 in 841 normal heats. Slow wear is left to the CUSUM drift alarm |
| What if, and safe targets | The same model, searched inside fixed metallurgical limits | Ranks levers by rupees; each target sits on a stated safety limit |
| Forecast | Planned heats times recent kWh per heat; 80% interval from back-tested errors | Back-tested error 1.0% a day |
| Ask UrjaKhata | Built-in answers computed from the ledger, in English or Hindi; optional language model (below) | Works with no key |
| Voice | Browser text-to-speech reads the briefing and answers aloud; voice questions where the browser supports it | Depends on the browser's installed voices |

These are associations learnt from the data, not proof of cause. On this simulated plant the match with BEE is expected, because the twin is built on the same rules; on a real plant the coefficients will be that plant's own.

### Optional AI assistant (Vercel function `api/ask.js`)

Off by default. To switch it on:
1. Get a free API key from Google AI Studio (Gemini). A Groq key also works, as a fallback.
2. In Vercel: **Project > Settings > Environment Variables**, add `GEMINI_API_KEY` (optionally `GEMINI_MODEL`, default `gemini-3.1-flash-lite`; `GROQ_API_KEY`, `GROQ_MODEL`) for Production.
3. **Redeploy**. Environment variables only apply to new deployments.

The model may only rephrase facts from `public/data/facts.json`. Any answer containing a number not in that file is rejected and the site shows its built-in answer. The key never reaches the browser. Use demo data only: free AI tiers may use prompts to improve their products. The function has been tested with a mocked model response; check it once with your own key after deploying.

## Stress tests (`engine/robustness.py`, "Stress tests" view)

| Question | Test | Result |
|---|---|---|
| What if operators follow only part of the advice? | 1,000 runs: adherence 25 to 100%, compressed-air saving 25 to 100%, melt plan 50 to 100% of days, furnace efficiency 65 to 75%, tariff ±10%, kit price range | Rs 4.5 / **6.3** / 8.1 lakh a year (P10 / P50 / P90). Payback P50 3.4 months; 98% of runs under 6 months, all under 12. Every input at its worst: Rs 2.7 lakh, 10 months |
| How often does the drift alarm cry wolf? | 400 simulated plant-months per case, threshold swept from 5 to 9 | 3% of months at the chosen threshold (19% at the first one). 2%, 5% and 10% faults caught in every run, median 53, 29 and 18 heats |
| Does it blame equipment for operator slips? | Superheat and slag drift back up, no equipment fault | Ours alarms in 14% of cases; a plain kWh/t CUSUM in 100% |
| Is one machine-split number trustworthy? | 5 independent renders, retrained each time | After a schedule change with a one-day re-label: 2.3% average energy error (simple share split 2.9%); on/off F1 0.94 against 0.55 |

**Machine split checked on a public industrial dataset.** The model was also run on IMDELD (Martins and others, IEEE DataPort, 2018, DOI 10.21227/cg5v-dk02), a 1 Hz dataset from a poultry-feed factory in Brazil. The machines are pelletizers, fans and mills, so this checks the method, not foundry loads. Same model and protocol: learn from 4 labelled days, then measure the weekly energy error on up to 33 unseen days.

| Test | Machines | UrjaKhata, weekly energy error | Simple share split |
|---|---|---|---|
| A. Pelletizers metered (the UrjaKhata design), leftover split | Exhaust fan II; contactor II | 3.7% (High); 56.8% (Low) | 2.4%; 33.5% |
| B. Same circuit, nothing metered | 2 pelletizers, exhaust fan, contactor | 2.2% energy-weighted; 3 of 4 High | 2.8% |
| C. Two near-identical milling machines, nothing metered | Milling machines I and II | 3.2%; both High | 4.0% |

- 6 of 8 machine estimates were High confidence (1.2 to 4.0% weekly error).
- The test exposed a flaw the simulation could not: the energy-balance step assumed every machine in the leftover was labelled. With two unlabelled machines, the exhaust fan came out 34.6% high. An explicit "other, unlabelled" bucket fixed it (3.7%).
- The contactor fails because its identical twin is in the same leftover unlabelled; the tier flags it Low. Commissioning rule: clamp every machine in the leftover, or report look-alikes as one group.
- On these circuits machines start and stop together, so the simple split's timing is as good (F1 0.96 or better). The simulation's timing advantage did not carry over.
- Published deep-learning models on IMDELD report on/off F1 of about 96% and a normalised error of 0.076. Their train and test splits differ from ours, so those figures are context, not a ranking.

To reproduce: download the IMDELD CSVs from IEEE DataPort, then run `python -m engine.realdata /path/to/csvs` (about 7 minutes; writes `public/data/realdata.js`). The raw data is not redistributed here.

## Hardware: built on Schneider Electric parts

| Item | Rs |
|---|---|
| Furnace feeder: 1 x EasyLogic PM2230 (Class 0.5S, harmonics to the 31st) | 25,000 to 40,000 (estimate) |
| Incomer and compressor: 2 x EasyLogic PM2220 (Class 1, RS-485 Modbus) | 36,000 to 62,000 |
| 9 current transformers | 12,000 to 20,000 (estimate) |
| Gateway: EcoStruxure Panel Server Universal (PAS600) | 22,000 to 43,000 |
| 4G router where the shop floor has no internet | 4,000 to 8,000 (estimate) |
| Enclosure, cabling, surge protection, installation | 16,000 to 25,000 (estimate) |
| **Kit** | **1.15 to 1.98 lakh** |

Prices are Indian list and dealer prices seen in November 2026 plus estimates; dealer quotes are pending. With the subscription, year one costs Rs 1.3 to 2.3 lakh. Payback is 1.6 to 2.8 months at full adoption and 3.4 months in the typical case.

The hardware has been specified, not built. `docs/BENCH_DEMO.md` and `edge/modbus_logger.py` give a one-meter bench test that feeds the website's upload view.

**How it fits Schneider Electric.** UrjaKhata is an on-ramp for a 20 to 200 person foundry that would not buy an enterprise energy system. It runs on EasyLogic meters and a Panel Server, recommends Altivar drives where the compressor data supports one, and exports a metered history that EcoStruxure Resource Advisor or Zeigo could take when the plant or its buyer scales up. This is the team's positioning proposal; nothing here is endorsed by or integrated with Schneider Electric.

## Carbon passport: scope stated honestly

- **In CBAM Annex I today:** finished or machined iron and steel articles (CN 7326), fasteners (7318), tube fittings (7307), cast-iron pipes (7303).
- **Not in CBAM yet:** plain grey and ductile iron castings (CN 7325). They were in the Commission's downstream proposal (COM(2025)989). On 1 December 2026 Council and Parliament provisionally agreed to add 417 downstream goods from 1 January 2028; it still needs formal adoption, so check the final list for each product.
- **Who files:** the EU importer, as authorised declarant. The foundry supplies data. Importers under 50 tonnes a year are exempt.
- **Why it still matters to a castings foundry:** buyer carbon-footprint requests, and readiness if the extension passes.

## What is real, what is simulated, what is unconfirmed

- **Sourced:** the furnace energy rules (BEE), the FY 2026-27 PGVCL tariff structure and duty, CEA grid factors, CBAM rules and dates, ADEETIE terms, Schneider meter and gateway prices.
- **Real data:** the machine-split test on IMDELD (a feed factory, not a foundry).
- **Simulated:** the foundry and its data. Every saving and every other accuracy figure comes from the simulation.
- **Reported, not confirmed:** the 3.99% fuel surcharge (FPPAS) percentage comes from a press report of 23 October 2026. The Maharashtra and Tamil Nadu tariffs in the melt planner are illustrative only.
- **Assumptions:** yield, rejects, LPG use, compressed-air leaks and the pig iron emission factor. All are labelled on the Sources view.

## Repository layout

```
public/            the website Vercel serves (static: HTML, CSS, JS, precomputed data)
  index.html  css/style.css  js/app.js  js/ai.js  js/story.js  js/vendor/ (Chart.js 4.4.1, MIT)  data/  img/
  js/engine.js     the engines for a plant's own data (browser and Node), checked against engine/
  js/plant.js      the My plant workspace
  sw.js  manifest.webmanifest   offline use and install as an app
engine/            Python engines that generate public/data
  config.py        every parameter, with source or "assumption" label
  tariff.py        effective Time-of-Use rates (PGVCL; two illustrative states)
  sim.py           BEE-calibrated foundry digital twin (10 s data, 90 days)
  nilm.py          hybrid NILM: gradient boosting plus physics rules, naive baseline, confidence tiers
  sec.py           energy per tonne, regression-residual CUSUM drift, rupee action cards
  tod.py           Time-of-Day melt scheduler (MILP, SciPy HiGHS) with shift constraints
  carbon.py        CBAM-boundary passport and Scope 1+2 footprint
  mv.py            IPMVP Option B and C with ASHRAE 14 uncertainty
  robustness.py    savings Monte Carlo, drift alarm reliability, multi-seed NILM check
  ai_export.py     explainable model, anomaly scores, forecast and the facts file for the assistant
  realdata.py      machine-split test on the public IMDELD dataset
  pipeline.py      runs everything and writes public/data
api/               ask.js: optional AI assistant (off without an API key); health.js: GET /api/health
edge/              modbus_logger.py: reads one EasyLogic meter over Modbus RTU and writes a heat-log CSV (bench test)
tests/             25 checks (BEE ranges, tariff maths, MILP constraints, CBAM boundary, NILM, robustness, edge logger, AI layer, browser engine parity, data entry, API functions)
docs/              architecture diagram, model card, review notes, bench-demo guide, screenshots
data/              CSV outputs (heats, daily, NILM evaluation)
.github/workflows/ runs the tests on every push
vercel.json        static deployment settings
```

## Run locally

```bash
pip install -r requirements.txt
python -m engine.pipeline          # about 4 minutes; regenerates public/data
python -m pytest -q tests          # 25 tests, about 30 s (the browser-engine and API tests need Node 18+)
python -m http.server 8000 -d public   # open http://localhost:8000
```

Opening `public/index.html` (website) or `public/app.html` (ledger) directly in a browser also works, because the data loads as scripts.

## Deploy on Vercel

1. Push this repository to GitHub, with the folders exactly as they are. In the badge link at the top of this file, replace `YOUR-GITHUB-USERNAME` with your GitHub username.
2. In Vercel, choose **Add New > Project**, import the repository and click **Deploy**. Leave **Root Directory** as `/`.
3. `vercel.json` sets `framework: null`, so Vercel does not try to build Python. It also sets no install or build command, and `outputDirectory: public`.
4. Confirm the **Framework Preset** shows **Other**.

5. After the first deploy, open `https://<your-project>.vercel.app/api/health`: it should return `{"ok": true, ...}`. Then open `/app`, go to **My plant**, load the sample, and check that Today, Melt plan and Report show figures.

No build step and no secrets are needed. The optional AI assistant needs one environment variable; see above. To update the site, run the pipeline, commit `public/data`, and push.

## Key sources (checked 14 November 2026)

- **Challenge statement:** yuvayodhatech.com/challenges, Challenge 4.
- **BEE, Best Operating Practices Guide, foundry (Belgaum cluster):** 396 kWh/t theoretical at about 1,500 °C, 10 kWh/t per 1% slag, 25 kWh/t per 50 °C superheat, up to 25 kWh/t open-lid loss, a 500 kg / 550 kW example, 65 to 75% efficiency.
- **BEE Foundry Sector Energy Mapping:** 600 to 750 kWh/t for induction melting.
- **SAMEEEKSHA Rajkot cluster profile:** 1,000 to 1,200 kWh per tonne of good castings.
- **GERC tariff schedule for DGVCL, MGVCL, PGVCL and UGVCL, effective 1 April 2026 (HTP-I):** 420 paise for billing demand above 500 kVA, Time-of-Use charge +85 paise from 07:00 to 11:00 and 18:00 to 22:00, solar-hours discount 60 paise from 11:00 to 17:00. The fuel surcharge percentage applies to energy charge plus base FPPAS, not to Time-of-Use charges.
- **FPPAS:** base Rs 2.45/kWh plus 3.99% (press report, 23 October 2026; official circular not located). Electricity duty for HT industry is 15%.
- **CEA CO2 Baseline Database v22.0 (August 2026):** 0.675 tCO2/MWh for FY 2025-26; 0.727 for FY 2023-24, the CCTS baseline year.
- **EU CBAM:** Regulation (EU) 2023/956 as amended by (EU) 2025/2083; default values in IR (EU) 2025/2621, corrected by IR (EU) 2026/1740, with mark-ups of 10%, 20% and 30% for 2026, 2027 and 2028 onward; downstream extension proposal COM(2025)989.
- **ADEETIE (Ministry of Power / BEE, launched 15 July 2025):** 5% interest subvention for micro and small units and 3% for medium, on loans above Rs 10 lakh, with an investment-grade audit and post-implementation M&V.
- **Schneider Electric:** EasyLogic PM2200 series user manual; EcoStruxure Panel Server catalogue pages; Schneider eShop India and dealer listings for prices.
- **IMDELD:** Martins and others, IEEE DataPort, 2018, DOI 10.21227/cg5v-dk02.

See `docs/MODEL_CARD.md` for each model's tests and limits, and `docs/REVIEW.md` for the full verification log and the expert-panel critique.

## License

MIT
