# UrjaKhata model card

One page per model: what it is for, what it was tested on, how well it did and where it fails. Results come from simulated plants (see `engine/sim.py`), except the machine split, which was also checked on a public industrial dataset (IMDELD, a feed factory, not a foundry; `engine/realdata.py`). Last verified 14 November 2026. The robustness code is in `engine/robustness.py`, and `python -m engine.pipeline` reproduces all of it.

## 1. Machine split (hybrid NILM)

| | |
|---|---|
| **Purpose** | Split the leftover load (mains minus the furnace and compressor sub-meters) into six auxiliary machines, so the briefing can say which machine ran when. |
| **Model** | One scikit-learn `HistGradientBoostingRegressor` per machine. Inputs are a window of leftover load, time of day and furnace state. Two physics rules from commissioning: the cooling pump runs only while the furnace is energised or for 20 min after; fume extraction runs only while melting. Estimates are rescaled so they add up to the measured leftover load. |
| **Training data** | 4 commissioning days with portable clamp meters on each machine (days 1 to 4). One more clamp-on day whenever the melt schedule changes (day 43, when the Time-of-Day plan starts). |
| **Test data** | Unseen days 5 to 7 (same schedule as training) and 80 to 82 (Time-of-Day schedule). Repeated over 5 independent simulated renders. |
| **Results (median of 5 runs)** | Days 5 to 7: average energy error 1.2%, worst machine 2.6%. Days 80 to 82 with the one-day re-label: 2.3% average, worst about 8%. Without the re-label: 6.1% average, worst up to 17%. On/off F1 0.94 to 0.96. |
| **Simple alternative** | A fixed share of the leftover load gets daily energy about as close (1.5% and 2.9%), but its on/off F1 is only 0.55 to 0.57. **Conclusion:** the model earns its place through timing, not daily kWh. |
| **Public industrial dataset (IMDELD)** | Martins and others, IEEE DataPort, 2018, DOI 10.21227/cg5v-dk02. Poultry-feed factory in Brazil (pelletizers, fans, mills, so a check of the method, not of foundry loads), 1 Hz, 4 labelled days, weekly error on up to 33 unseen days. 6 of 8 machine estimates were High confidence, with 1.2 to 4.0% weekly energy error. On unmetered circuits the model was slightly better than a simple share split (2.2% vs 2.8%, and 3.2% vs 4.0%). A small contactor whose identical twin was unlabelled failed (21 to 57%; the simple split also failed) and was flagged Low. On these circuits machines start and stop together, so the simple split's timing was as good (F1 0.96 or better). Code: `engine/realdata.py`. |
| **Fix found by real data** | The energy-balance step assumed every machine in the leftover was labelled; with two unlabelled machines the exhaust fan came out 34.6% high. An explicit "other, unlabelled" bucket brought it to 3.7%. In the simulation every machine is labelled, so the bucket is empty. |
| **Known failure modes** | Schedule changes without a re-label; new or replaced machines; look-alike machines where only one is labelled; very small loads (under about 1 kW) next to large ones. |
| **Safeguards** | Confidence tier (High, Medium, Low) per machine on every report; Low machines are shown as part of "other", not as a number. An "other, unlabelled" bucket. A one-day clamp-on re-label after any schedule change. Commissioning rule: clamp every machine in the leftover, or report look-alikes as one group. The two biggest loads are metered directly, never estimated. |
| **Published context** | Deep-learning models on IMDELD report on/off F1 of about 96% (WaveNet, 2018) and a normalised error of 0.076 (2023). Their splits differ from ours, so these are context, not a ranking. Ours is a small gradient-boosting model meant to run at the edge. |
| **Field target** | Plus or minus 10 to 15% per auxiliary. Next check: pilot clamp-on data from Rajkot foundries. |

## 2. Drift alarm (regression-residual CUSUM)

| | |
|---|---|
| **Purpose** | Flag equipment wear (furnace lining or coil) that raises melting energy, without blaming operators for practice they logged. |
| **Model** | Linear regression of melting kWh/t on logged superheat, slag % and charge weight, fitted on 15 reference days. A one-sided CUSUM runs on the standardised residuals, with slack k = 0.5 and threshold h = 8. |
| **In an energy auditor's terms** | ISO 50006: the energy performance indicator (EnPI) is melting kWh per tonne; the energy baseline (EnB) is a regression on the relevant variables; the alarm is a CUSUM of the residuals from that baseline. |
| **Threshold choice** | Swept h from 5 to 9 on 400 simulated plant-months per case. Raising h from 6 to 8 cut false-alarm months from 19% to 3%, and added 2 to 7 heats of delay. |
| **Results at h = 8** | Months with a false alarm: 3%. Faults of 2%, 5% and 10% (ramping in over 8 days) were caught in 100% of runs, after a median of 53, 29 and 18 heats. In the 90-day scenario, a lining fault (about 7%) was caught 22 heats after onset. |
| **Simple alternative** | The same CUSUM on raw kWh/t is as fast. But when operators slip back (superheat 12 to 22 °C, slag 2.3 to 2.8%), it blames the equipment in 100% of cases; ours does so in 14%. |
| **Known failure modes** | Wear that starts during the reference period; unlogged practice changes (lid left open); a wrong pyrometer. |
| **Safeguards** | An alarm sends an inspection request, not a shutdown. The reference period is refreshed after each relining. Practice slips go to the briefing as rupee actions instead. |

## 3. Time-of-Day melt planner (MILP)

| | |
|---|---|
| **Purpose** | Place each day's heats in the cheapest tariff hours without changing output. |
| **Model** | Mixed-integer program (SciPy HiGHS) on 5-minute slots. Constraints: one furnace with no overlapping heats; the 06:00 to 23:00 moulding-line window; at most 7 heats per shift; and the same number of heats each day. |
| **Inputs** | Effective tariff and the heat energy profile. PGVCL HTP-I FY 2026-27: Rs 7.95 normal, Rs 8.93 peak (07:00 to 11:00, 18:00 to 22:00), Rs 7.26 solar hours (11:00 to 17:00) per kWh, including base FPPAS, a 3.99% surcharge on energy plus FPPAS (press report, unconfirmed) and 15% duty. Two other states in the planner are illustrative only. |
| **Results** | Rs 2.05 lakh a year on PGVCL from timing alone (same heats). Plant energy in peak hours falls from 41% to 14%. Every plan passes the shift check. |
| **Simple alternative** | The habitual 08:00 back-to-back start. |
| **Known failure modes** | Tariff revisions; rush orders; power cuts; crew availability. |
| **Safeguards** | The plan is advice, re-solved daily. Value is reported separately from energy savings and scaled by the share of days followed (50 to 100% in the robustness runs). |

## 4. Savings verification (IPMVP Options B and C)

| | |
|---|---|
| **Purpose** | Verified savings for lenders, ADEETIE and ESCOs. |
| **Model** | Option B: kWh per heat against charge weight and first heat of the day (furnace sub-meter). Option C: kWh per day against liquid tonnes (main meter). Both use a 28-day baseline and ASHRAE Guideline 14 fractional savings uncertainty at 90% confidence. |
| **Results** | Option B: 11,613 kWh (5.7%), 90% band 11,203 to 12,023 kWh. Option C: 18,062 kWh (7.4%), indicative only. |
| **Known failure modes** | Bands are narrow because simulated noise is modest; real sites will be wider. Non-routine changes (a new furnace, a product mix shift) need adjustments. |

## 5. Explainable heat model (AI insights)

| | |
|---|---|
| **Purpose** | Tell the owner why a heat used more energy, in kWh and rupees, and what a practice change would save. |
| **Model** | Ridge regression (lambda 1 on standardised features, refitted in raw units) of furnace kWh per liquid tonne on holding time, superheat, slag, lid opening, charge weight and cold start. Attribution per heat: coefficient times the heat's distance from the average, which is the exact SHAP value of a linear model; the parts add up to the gap from a typical heat. |
| **Training data** | 570 heats, days 1 to 57 (before the injected lining fault); 5-fold cross-validation by day. |
| **Results** | R² 0.955; error on unseen days 7.4 kWh/t (1.2%). Learnt 0.55 kWh/t per °C superheat (BEE 0.5), 10.9 per 1% slag (BEE 10), 24.7 for a fully open lid (BEE up to 25), 1.98 per minute of holding (60 kW bath: 2.0), +119 for a cold start. |
| **Anomaly flags** | Modified z-score (Iglewicz and Hoaglin) on residuals, threshold 3.5: 7 of 901 heats, 5 of them during lining wear. Single-heat flags catch spikes; slow wear is the drift alarm's job. |
| **What-if** | The same coefficients, searched inside fixed safe limits (holding at least 5 min, superheat at least 10 °C, lid at least 5% open, slag at least 1.8%). With positive coefficients the best point is each limit, so the limit, not the model, decides the target. |
| **Forecast** | Planned heats times furnace kWh per heat over the last 14 days; 80% interval from one-day-ahead back-test errors on days 64 to 90 (mean error 1.0%). |
| **Known failure modes** | Associations, not causes. On the simulated plant the match with BEE is expected because the twin uses the same rules. Unlogged changes (a new lining, a different alloy) shift the baseline; refit after each relining. Small plants with under about 60 heats give wide intervals. |
| **Safeguards** | "Not explained by the log" is always shown; recommendations stay inside stated limits and are verified afterwards with IPMVP Option B. |

## 6. Ask UrjaKhata (built-in answers and optional language model)

| | |
|---|---|
| **Built-in** | About ten question types answered from the ledger by fixed templates, in English and Hindi. No model, no network. |
| **Optional language model** | Vercel function `api/ask.js`, on only if `GEMINI_API_KEY` or `GROQ_API_KEY` is set. Default `gemini-3.1-flash-lite`, Groq `llama-3.3-70b-versatile` as fallback. The model sees only `public/data/facts.json` and the question; temperature 0.2; JSON output. |
| **Grounding check** | Every number in the answer must appear in the facts file, or the answer is rejected and the built-in answer is shown. Questions are capped at 300 characters; 8 a minute per address (best effort). |
| **Tested** | With a mocked model response (grounded answer passes, invented number rejected, other origins refused, no key returns "off"). Not yet run against the live APIs by the author. |
| **Data** | Demo data only. Free tiers may use prompts to improve the provider's products. |

## 7. Savings range (Monte Carlo)

| | |
|---|---|
| **Purpose** | Replace the single full-adoption figure with a range. |
| **Method** | 1,000 runs of a fast vectorised model, which matches the full simulator within 0.2% on kWh/t. Inputs sampled uniformly: practice adherence 25 to 100%; compressed-air saving realised 25 to 100%; melt plan followed 50 to 100% of days; furnace efficiency 65 to 75%; tariff 0.9 to 1.1x; kit (Rs 1.15 to 1.98 lakh) and subscription across their price ranges. |
| **Results** | Annual savings: P10 Rs 4.5 lakh, P50 Rs 6.3 lakh, P90 Rs 8.1 lakh. Payback: P50 3.4 months, P90 4.9 months; 98% of runs are under 6 months and all are under 12. Stress case (every input at its worst): Rs 2.7 lakh and 10.3 months. With no practice change at all: Rs 3.0 lakh and 7 months. |
| **Main driver** | Operator adherence (rank correlation 0.87). The furnace efficiency assumption barely matters (−0.06). |

## 8. My plant: the same engines on a plant's own data (`public/js/engine.js`)

| | |
|---|---|
| **Purpose** | Run the ledger on any foundry's heat log in the browser, with no server. |
| **What is the same** | Tariff formula; ridge model, attribution, modified z-score and safe-floor what-if; IPMVP Option B and ASHRAE fractional savings uncertainty; forecast rule and back-test interval; CBAM boundary. |
| **What differs** | Drift alarm: reference period = first 15 days of each lining campaign (restarted by a recorded repair), regression on whichever of superheat, slag, lid, charge and holding are logged, CUSUM k 0.5, h 8. Melt planner: exact dynamic programme instead of a MILP; heat length and turnaround are learnt from the log. The model's "normal" excludes heats from a drift alarm until the recorded repair. |
| **Checked** | Against the Python outputs on the 901 simulated heats: coefficients within 0.002 kWh/t per unit, R² and cross-validated error equal, the same 7 heats flagged, Option B savings and uncertainty equal to 1 part in a million, planner cost at or below the MILP's (HiGHS stops within a 0.01% gap). Lining fault flagged on day 60 (onset day 58). |
| **Minimum data** | Ledger and briefing: 1 heat. Drift alarm: 6 days and 12 reference heats. Explanations: 30 complete heats with two logged factors. Savings: 7 baseline and 3 reporting days. Forecast: 21 days. Each screen says what is missing. |
| **Known limits** | One furnace per plant; auxiliary machines and the compressor need the meters and are not in My plant yet; browser storage can be cleared by the user, so the backup file matters. |
