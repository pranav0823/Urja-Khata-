/* AI insights: explainable model, anomaly flags, what-if optimiser, forecast and a
   grounded question box. Everything here runs in the browser from window.URJA_AI
   (public/data/ai.js). The optional /api/ask function only rephrases facts from
   public/data/facts.json; if it is not configured, built-in answers are used. */
(function () {
  "use strict";
  let ctx = null, lang = "en", sel = null, apiOn = null;
  const what = {};
  const L = (en, hi) => (lang === "hi" ? hi : en);

  /* helpers */
  const fmtDay = d => `Day ${d}`;
  const hm = m => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(Math.floor(m % 60)).padStart(2, "0")}`;
  function explain(M, h) {
    const contrib = M.features.map((f, j) => ({ f, kwh_t: f.coef * (h.x[j] - f.mean) }));
    contrib.forEach(c => { c.kwh = c.kwh_t * h.t; c.rs = c.kwh * h.rate; });
    const unexplained = h.kwh_t - h.pred;
    return { contrib: contrib.sort((a, b) => Math.abs(b.kwh_t) - Math.abs(a.kwh_t)), unexplained, uKwh: unexplained * h.t, uRs: unexplained * h.t * h.rate };
  }
  const CONTROL = ["hold_min", "superheat_c", "slag_pct", "lid_open"];
  // energy above best safe practice: each controllable lever measured from its safe limit, not from the average
  const avoidable = (M, h) => M.features.reduce((s, f, j) => s + (CONTROL.includes(f.key) && f.whatif ? Math.max(0, f.coef * (h.x[j] - f.whatif.min)) : 0), 0);
  function sentence(M, h, e) {
    const top = e.contrib.filter(c => c.kwh_t > 3).slice(0, 2);
    const fmtc = c => `${lang === "hi" ? c.f.hi : c.f.en.toLowerCase()} (+${c.kwh_t.toFixed(0)} kWh/t, Rs ${Math.round(c.rs)})`;
    const diff = h.kwh_t - M.typical;
    let s = lang === "hi"
      ? `हीट ${h.id} में ${h.kwh_t.toFixed(0)} यूनिट प्रति टन लगे, आम हीट से ${Math.abs(diff).toFixed(0)} ${diff >= 0 ? "ज़्यादा" : "कम"}।`
      : `Heat ${h.id} used ${h.kwh_t.toFixed(0)} kWh a tonne, ${Math.abs(diff).toFixed(0)} ${diff >= 0 ? "more" : "less"} than a typical heat.`;
    if (top.length) s += lang === "hi" ? ` सबसे बड़े कारण: ${top.map(fmtc).join(", ")}।` : ` Biggest causes: ${top.map(fmtc).join(" and ")}.`;
    else s += lang === "hi" ? " आम हीट की तुलना में कोई एक बड़ा कारण नहीं।" : " Compared with a typical heat, no single cause stands out.";
    const av = avoidable(M, h);
    if (av > 3) s += lang === "hi" ? ` सबसे अच्छे सुरक्षित तरीके से ${av.toFixed(0)} यूनिट/टन (इस हीट में Rs ${Math.round(av * h.t * h.rate)}) बच सकते थे।` : ` Best safe practice would have saved ${av.toFixed(0)} kWh a tonne (Rs ${Math.round(av * h.t * h.rate)} on this heat).`;
    if (Math.abs(e.unexplained) > 2.5 * M.resid_sd)
      s += lang === "hi" ? ` ${e.unexplained.toFixed(0)} यूनिट/टन लॉग से समझ नहीं आते: लाइनिंग या कॉइल जाँचें।` : ` ${e.unexplained.toFixed(0)} kWh a tonne is not explained by the log: check the lining and coil.`;
    return s;
  }
  function speak(text) {
    if (!("speechSynthesis" in window)) return false;
    const u = new SpeechSynthesisUtterance(text.replace(/kWh\/t/g, lang === "hi" ? "यूनिट प्रति टन" : "kilowatt hours a tonne").replace(/Rs /g, lang === "hi" ? "रुपये " : "rupees "));
    u.lang = lang === "hi" ? "hi-IN" : "en-IN";
    const v = speechSynthesis.getVoices().find(x => x.lang.toLowerCase().startsWith(lang === "hi" ? "hi" : "en-in")) || speechSynthesis.getVoices().find(x => x.lang.toLowerCase().startsWith(lang));
    if (v) u.voice = v;
    u.rate = 0.95; speechSynthesis.cancel(); speechSynthesis.speak(u); return true;
  }
  window.UK_SPEAK = (text, l) => { const o = lang; lang = l || lang; const ok = speak(text); lang = o; return ok; };

  /* built-in answers: deterministic, from the same JSON the page shows */
  function answer(q) {
    const D = ctx.D, A = window.URJA_AI, H = D.headline, B0 = H.baseline, S1 = H.steady_state, RB = D.robustness.savings, inr = ctx.inr;
    const t = q.toLowerCase();
    const idm = /d\s*0?(\d{1,2})\s*[- ]?\s*h\s*0?(\d{1,2})/i.exec(q);
    const has = (...w) => w.some(x => t.includes(x));
    const last7 = A.heats.filter(h => h.day > D.config.days - 7);
    if (idm) {
      const id = `D${idm[1].padStart(2, "0")}-H${idm[2].padStart(2, "0")}`, h = A.heats.find(x => x.id === id);
      if (h) return { text: sentence(A.model, h, explain(A.model, h)), heat: h.id };
    }
    if (has("worst", "highest", "costliest", "wasted", "waste", "सबसे", "खराब", "why", "क्यों")) {
      const h = last7.slice().sort((a, b) => avoidable(A.model, b) - avoidable(A.model, a))[0];
      return { text: L(`The heat with the most avoidable energy in the last 7 days: `, `पिछले 7 दिनों में सबसे ज़्यादा बचाई जा सकने वाली खपत वाली हीट: `) + sentence(A.model, h, explain(A.model, h)), heat: h.id };
    }
    if (has("peak", "पीक", "time of day", "timing", "solar", "सोलर"))
      return { text: L(`Melting in peak hours (7 to 11 am, 6 to 10 pm) fell from ${Math.round(B0.peak_share * 100)}% to ${Math.round(S1.peak_share * 100)}% of plant energy. A unit costs Rs ${D.tariffs.GJ.bands.find(b => b.label === "peak").rate.toFixed(2)} in peak hours and Rs ${D.tariffs.GJ.bands.find(b => b.label === "solar").rate.toFixed(2)} from 11 am to 5 pm. Timing alone is worth Rs ${(H.tod_isolated_annual_rs / 1e5).toFixed(2)} lakh a year.`,
        `पीक आवर्स (सुबह 7 से 11, शाम 6 से 10) में पिघलाव ${Math.round(B0.peak_share * 100)}% से घटकर ${Math.round(S1.peak_share * 100)}% हुआ। पीक में यूनिट Rs ${D.tariffs.GJ.bands.find(b => b.label === "peak").rate.toFixed(2)} और 11 से 5 बजे Rs ${D.tariffs.GJ.bands.find(b => b.label === "solar").rate.toFixed(2)} की है। सिर्फ़ समय बदलने से साल में Rs ${(H.tod_isolated_annual_rs / 1e5).toFixed(2)} लाख बचते हैं।`) };
    if (has("payback", "पेबैक", "kit", "cost of", "लागत", "price"))
      return { text: L(`The Schneider-based kit costs Rs ${(H.kit_rs[0] / 1e5).toFixed(2)} to ${(H.kit_rs[1] / 1e5).toFixed(2)} lakh. Typical payback is ${RB.percentiles.payback_months.p50.toFixed(1)} months; with every input at its worst it is ${RB.stress_case.payback_months.toFixed(0)} months.`,
        `श्नाइडर मीटर वाली किट Rs ${(H.kit_rs[0] / 1e5).toFixed(2)} से ${(H.kit_rs[1] / 1e5).toFixed(2)} लाख की है। आम तौर पर पैसा ${RB.percentiles.payback_months.p50.toFixed(1)} महीने में वापस; सबसे खराब हालत में ${RB.stress_case.payback_months.toFixed(0)} महीने।`) };
    if (has("saving", "save", "बचत", "lakh", "लाख", "money"))
      return { text: L(`At full adoption the simulated plant saves Rs ${(H.annual_rs_headline / 1e5).toFixed(1)} lakh and ${inr(H.annual_mwh_saved)} MWh a year. Across 1,000 runs with partial adoption the typical saving is Rs ${(RB.percentiles.rs.p50 / 1e5).toFixed(1)} lakh (P10 to P90: ${(RB.percentiles.rs.p10 / 1e5).toFixed(1)} to ${(RB.percentiles.rs.p90 / 1e5).toFixed(1)}).`,
        `पूरी सलाह मानने पर सिम्युलेटेड प्लांट साल में Rs ${(H.annual_rs_headline / 1e5).toFixed(1)} लाख और ${inr(H.annual_mwh_saved)} MWh बचाता है। आधी-अधूरी सलाह के 1,000 रन में आम बचत Rs ${(RB.percentiles.rs.p50 / 1e5).toFixed(1)} लाख है।`) };
    if (has("carbon", "co2", "कार्बन", "cbam", "emission"))
      return { text: L(`On the CBAM boundary the castings carry ${D.carbon.current.cbam_embedded_tco2_per_t.toFixed(3)} tCO2 a tonne, almost all from pig iron. Scope 1 + 2 fell from ${D.carbon.baseline.scope12_tco2_per_t.toFixed(3)} to ${D.carbon.current.scope12_tco2_per_t.toFixed(3)} tCO2 per good tonne. CN 7326, 7318, 7307 and 7303 are in CBAM today; plain castings (7325) are not.`,
        `CBAM सीमा पर कास्टिंग में ${D.carbon.current.cbam_embedded_tco2_per_t.toFixed(3)} tCO2 प्रति टन है, लगभग सब पिग आयरन से। Scope 1 + 2 ${D.carbon.baseline.scope12_tco2_per_t.toFixed(3)} से घटकर ${D.carbon.current.scope12_tco2_per_t.toFixed(3)} हुआ। CN 7326, 7318, 7307, 7303 अभी CBAM में हैं; सादी कास्टिंग (7325) नहीं।`) };
    if (has("drift", "alarm", "lining", "लाइनिंग", "अलार्म", "fault", "maintenance"))
      return { text: L(`The drift alarm fired on heat ${H.drift_alert.heat_id}, ${H.drift_heats_after_onset} heats after hidden lining wear began on day ${D.config.wear_start}. Early relining avoided ${inr(H.drift_avoided_kwh_to_day90)} kWh. Tested on 400 simulated plant-months, it raises a false alarm in ${Math.round(D.robustness.drift.scenarios.no_fault.residual.alarm_share * 100)}% of months.`,
        `ड्रिफ्ट अलार्म हीट ${H.drift_alert.heat_id} पर बजा, लाइनिंग घिसने के ${H.drift_heats_after_onset} हीट बाद। जल्दी लाइनिंग बदलने से ${inr(H.drift_avoided_kwh_to_day90)} यूनिट बचे। गलत अलार्म ${Math.round(D.robustness.drift.scenarios.no_fault.residual.alarm_share * 100)}% महीनों में।`) };
    if (has("forecast", "tomorrow", "next", "कल", "अगले", "अनुमान"))
      { const f = A.forecast.days[0], w = A.forecast.days.reduce((s, x) => s + x.plant_cost_rs, 0);
        return { text: L(`Tomorrow (${f.heats} heats): about ${inr(f.furnace_kwh)} furnace kWh (80% range ${inr(f.lo)} to ${inr(f.hi)}) and Rs ${inr(f.plant_cost_rs)} for the whole plant. Next 7 days: about Rs ${inr(w)}.`,
          `कल (${f.heats} हीट): लगभग ${inr(f.furnace_kwh)} फर्नेस यूनिट (80% दायरा ${inr(f.lo)} से ${inr(f.hi)}) और पूरे प्लांट का Rs ${inr(f.plant_cost_rs)}। अगले 7 दिन: लगभग Rs ${inr(w)}।`) }; }
    if (has("compressor", "कंप्रेसर", "air", "हवा", "leak"))
      return { text: L(`The compressor used ${inr(B0.compressor_kwh_per_day)} kWh a day before and ${inr(S1.compressor_kwh_per_day)} now, after fixing leaks and fitting a shutdown timer. That is about Rs ${(H.annual_compressor_kwh_saved * B0.avg_rate / 1e5).toFixed(2)} lakh a year.`,
        `कंप्रेसर पहले ${inr(B0.compressor_kwh_per_day)} यूनिट रोज़ लेता था, अब ${inr(S1.compressor_kwh_per_day)}, लीकेज ठीक करने और टाइमर लगाने के बाद। साल में लगभग Rs ${(H.annual_compressor_kwh_saved * B0.avg_rate / 1e5).toFixed(2)} लाख।`) };
    if (has("tonne", "per ton", "टन", "energy", "units", "यूनिट"))
      return { text: L(`Furnace energy fell from ${inr(B0.sec_liquid)} to ${inr(S1.sec_liquid)} kWh per liquid tonne, and the plant from ${inr(B0.sec_good_plant)} to ${inr(S1.sec_good_plant)} kWh per good tonne, with output and rejects unchanged.`,
        `फर्नेस की खपत ${inr(B0.sec_liquid)} से घटकर ${inr(S1.sec_liquid)} यूनिट प्रति टन, और पूरे प्लांट की ${inr(B0.sec_good_plant)} से ${inr(S1.sec_good_plant)} यूनिट प्रति अच्छे टन; उत्पादन और रिजेक्ट वही।`) };
    return { text: L("I can answer from this plant's ledger: the costliest heat, why a heat (for example D88-H03) used more, peak hours, savings, payback, carbon and CBAM, the drift alarm, the compressor, or tomorrow's forecast.",
      "मैं इस प्लांट के रिकॉर्ड से बता सकता हूँ: सबसे महँगी हीट, कोई हीट (जैसे D88-H03) ज़्यादा क्यों लगी, पीक आवर्स, बचत, पेबैक, कार्बन और CBAM, ड्रिफ्ट अलार्म, कंप्रेसर, या कल का अनुमान।"), none: true };
  }
  async function ask(q, auto) {
    const out = document.getElementById("aiOut"), base = answer(q);
    if (base.heat && !auto) { sel = base.heat; const s = document.getElementById("aiHeat"); if (s && ![...s.options].some(o => o.value === sel)) s.insertAdjacentHTML("beforeend", `<option value="${sel}">${sel}</option>`); if (s) s.value = sel; renderExplain(); }
    const show = (text, tag) => { out.innerHTML = `<p>${ctx.esc(text)}</p><p class="note" style="margin:6px 0 0">${tag}</p>`; out.dataset.text = text; };
    show(base.text, L("Built-in answer, computed from the ledger.", "रिकॉर्ड से गणना किया गया जवाब।"));
    if (!apiOn) return;
    try {
      out.insertAdjacentHTML("beforeend", `<p class="note" id="aiWait">${L("Asking the AI assistant...", "AI सहायक से पूछ रहे हैं...")}</p>`);
      const r = await fetch("api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: q, lang }), signal: AbortSignal.timeout ? AbortSignal.timeout(25000) : undefined });
      const j = await r.json();
      if (r.ok && j.answer) show(j.answer, L(`Generated by an AI model (${j.model || "LLM"}) from this ledger's facts. Every number was checked against the facts file; still, verify against the tables.`, `AI मॉडल (${j.model || "LLM"}) ने इस रिकॉर्ड के तथ्यों से लिखा। हर अंक तथ्य-फ़ाइल से जाँचा गया; फिर भी तालिकाओं से मिलाएँ।`));
      else { const w = document.getElementById("aiWait"); if (w) w.remove(); }
    } catch (e) { const w = document.getElementById("aiWait"); if (w) w.remove(); }
  }

  /* rendering */
  function renderExplain() {
    const A = window.URJA_AI, M = A.model, h = A.heats.find(x => x.id === sel) || A.heats[0];
    const e = explain(M, h), box = document.getElementById("aiExplain");
    if (!box) return;
    const rows = [...e.contrib.map(c => [lang === "hi" ? c.f.hi : c.f.en, c.kwh_t, c.rs]), [L("Not explained by the log", "लॉग से समझ नहीं आया"), e.unexplained, e.uRs]];
    box.querySelector(".aiSum").innerHTML = `<b>${ctx.esc(h.id)}</b>, ${hm(h.start)} ${L("to", "से")} ${hm(h.end)}: ${h.kwh_t.toFixed(0)} kWh/t ${L("against a typical", "बनाम आम")} ${M.typical.toFixed(0)}. ${L("Rate", "दर")} Rs ${h.rate.toFixed(2)}/kWh. ${Math.abs(h.z) > 3.5 ? `<span class="chip bad">${L("Unusual heat", "असामान्य हीट")}</span>` : ""}`;
    box.querySelector(".aiSay").textContent = sentence(M, h, e);
    const old = window.Chart && Chart.getChart(document.getElementById("aiW")); if (old) old.destroy();
    ctx.mk("aiW", { type: "bar", data: { labels: rows.map(r => r[0]), datasets: [{ data: rows.map(r => +r[1].toFixed(1)),
        backgroundColor: rows.map((r, i) => i === rows.length - 1 ? ctx.css("--muted") : r[1] > 0 ? ctx.css("--accent") : ctx.css("--good")), borderRadius: 3 }] },
      options: { indexAxis: "y", plugins: { legend: { display: false }, tooltip: { callbacks: { label: i => `${i.raw > 0 ? "+" : ""}${i.raw} kWh/t, Rs ${Math.round(rows[i.dataIndex][2])} ${L("this heat", "इस हीट में")}` } } },
        scales: { x: { title: { display: true, text: L("kWh per tonne versus a typical heat", "आम हीट की तुलना में यूनिट प्रति टन") } }, y: { grid: { display: false } } } } });
  }

  function render() {
    const { app, esc, inr, badge, css, mk, D } = ctx, A = window.URJA_AI;
    if (!A) { app.innerHTML = `<section class="view"><h1>AI insights</h1><p class="tryerr">ai.js data missing: run python -m engine.ai_export.</p></section>`; return; }
    const M = A.model, F = A.forecast, H = D.headline, annualT = H.annual_liquid_t;
    const last = A.heats.filter(h => h.day > D.config.days - 14);
    const before = A.heats.filter(h => h.day <= D.config.baseline_days);
    if (!sel) sel = before.slice().sort((a, b) => avoidable(M, b) - avoidable(M, a))[0].id;
    const avg = M.features.map((f, j) => last.reduce((s, h) => s + h.x[j], 0) / last.length);
    M.features.forEach((f, j) => { if (f.whatif && what[f.key] === undefined) what[f.key] = +avg[j].toFixed(f.key === "lid_open" ? 2 : 1); });
    const flagged = A.heats.filter(h => Math.abs(h.z) > 3.5);
    const top = (arr, n) => arr.slice().sort((a, b) => avoidable(M, b) - avoidable(M, a)).slice(0, n);
    const groups = [[L("Before UrjaKhata (days 1 to 28): most avoidable", "UrjaKhata से पहले (दिन 1 से 28)"), top(before, 4)], [L("Last 14 days: most avoidable", "पिछले 14 दिन"), top(last, 4)], [L("Flagged as unusual", "असामान्य"), flagged]];
    const avgRate = H.baseline.avg_rate;
    const tr = k => ({ hold_min: L("Holding time, min", "होल्डिंग टाइम, मिनट"), superheat_c: L("Superheat above target, °C", "सुपरहीट, °C"), lid_open: L("Lid open, share of melt", "ढक्कन खुला, हिस्सा"), slag_pct: L("Slag, %", "स्लैग, %") }[k]);
    app.innerHTML = `
    <section class="view">
      <div style="display:flex;gap:12px;align-items:flex-start;flex-wrap:wrap"><div style="flex:1;min-width:260px"><h1>${L("AI insights: why, what next, and what if", "AI इनसाइट: क्यों, आगे क्या, और अगर")}</h1>
      <p class="lede">${L("Small, explainable models that run in your browser. Each one says why a number moved, in kWh and rupees, and how sure it is. Nothing here replaces the meters: every figure traces back to a meter reading or a heat-log line.", "छोटे, समझ में आने वाले मॉडल जो ब्राउज़र में चलते हैं। हर मॉडल बताता है कि आँकड़ा क्यों बदला, यूनिट और रुपये में, और वह कितना पक्का है।")}</p></div>
      <span class="controls" role="group" aria-label="Language"><button class="btn" id="aen" type="button" aria-pressed="${lang === "en"}">English</button><button class="btn" id="ahi" type="button" aria-pressed="${lang === "hi"}" lang="hi">हिन्दी</button></span></div>
      ${lang === "hi" ? `<p class="note">हिन्दी मशीन की मदद से लिखी गई है और किसी हिन्दी भाषी इंजीनियर ने अभी नहीं जाँची।</p>` : ""}
      <div class="kpis">
        <div class="kpi"><div class="lab">${L("How well the model explains each heat", "मॉडल हर हीट को कितना समझाता है")}</div><div class="val">${(M.r2 * 100).toFixed(1)}% <small>${L("of the variation", "बदलाव")}</small></div>
          <div class="from">${L("Typical error on days it never saw", "अनदेखे दिनों पर आम गलती")}: ${M.cv_mae.toFixed(1)} kWh/t (${(100 * M.cv_mae / M.typical).toFixed(1)}%)</div><div class="band">${L(`Ridge regression, ${inr(M.n_train)} heats, days ${M.train_days[0]} to ${M.train_days[1]}, 5-fold cross-validation`, `${inr(M.n_train)} हीट पर, 5 हिस्सों में जाँचा गया`)}</div></div>
        <div class="kpi"><div class="lab">${L("Unusual heats flagged", "असामान्य हीट")}</div><div class="val">${A.anomaly.n_flagged} <small>${L(`of ${inr(A.heats.length)}`, `${inr(A.heats.length)} में से`)}</small></div>
          <div class="from">${L(`${A.anomaly.n_flagged_wear} during the hidden lining wear; ${A.anomaly.n_flagged_outside} in ${inr(A.anomaly.n_outside)} normal heats`, `${A.anomaly.n_flagged_wear} लाइनिंग घिसने के दौरान; बाकी ${inr(A.anomaly.n_outside)} में ${A.anomaly.n_flagged_outside}`)}</div><div class="band">${L("Robust z-score on the model's leftover, above 3.5", "मॉडल के बचे हिस्से पर robust z-score, 3.5 से ऊपर")}</div></div>
        <div class="kpi"><div class="lab">${L("Tomorrow's furnace energy", "कल की फर्नेस खपत")}</div><div class="val">${inr(F.days[0].furnace_kwh)} <small>kWh</small></div>
          <div class="from">${L("80% range", "80% दायरा")} ${inr(F.days[0].lo)} ${L("to", "से")} ${inr(F.days[0].hi)}; ${L("plant cost about", "प्लांट खर्च लगभग")} Rs ${inr(F.days[0].plant_cost_rs)}</div><div class="band">${L(`Back-tested error ${F.backtest_mape}% a day`, `पिछले दिनों पर जाँची गलती ${F.backtest_mape}% रोज़`)}</div></div>
      </div>

      <div class="grid g2">
        <div class="panel" id="aiExplain">${badge("sim")}<h2>${L("Why did this heat use more?", "इस हीट में ज़्यादा बिजली क्यों लगी?")}</h2>
          <div class="tryrow"><label for="aiHeat" class="note" style="margin:0">${L("Heat", "हीट")}</label>
            <select id="aiHeat" class="sel">${groups.map(([g, hs]) => `<optgroup label="${esc(g)}">${hs.map(h => `<option value="${h.id}" ${h.id === sel ? "selected" : ""}>${h.id}: ${h.kwh_t.toFixed(0)} kWh/t${Math.abs(h.z) > 3.5 ? L(" (unusual)", " (असामान्य)") : h.x[5] ? L(" (cold start)", " (ठंडी भट्ठी)") : ""}</option>`).join("")}</optgroup>`).join("")}</select>
            <button class="btn" id="aiSpeak" type="button">${L("Listen", "सुनें")}</button></div>
          <p class="note aiSum"></p>
          <div class="chart short"><canvas id="aiW" role="img" aria-label="Contribution of each logged cause to this heat's energy per tonne"></canvas></div>
          <p class="aiSay" style="font-size:15px;margin:10px 0 0"></p>
          <p class="note">${L("Each bar is the model's coefficient times how far this heat was from the average, so the bars add up to the gap from a typical heat. These are associations learnt from the data, not proof of cause; the drift alarm and an inspection confirm equipment problems.", "हर पट्टी = मॉडल का गुणांक × यह हीट औसत से कितनी अलग थी। ये डेटा से सीखे संबंध हैं, कारण का सबूत नहीं।")}</p></div>
        <div class="panel">${badge("sim")}<h2>${L("The model learnt the physics on its own", "मॉडल ने भौतिकी खुद सीखी")}</h2>
          <div class="tablewrap"><table class="wraphead"><thead><tr><th>${L("Cause", "कारण")}</th><th class="num">${L("Model learnt", "मॉडल ने सीखा")}</th><th class="num">${L("Published rule", "प्रकाशित नियम")}</th></tr></thead><tbody>
            <tr><td>${L("Superheat, per °C", "सुपरहीट, प्रति °C")}</td><td class="num">${M.features.find(f => f.key === "superheat_c").coef.toFixed(2)} kWh/t</td><td class="num">0.5 kWh/t (BEE)</td></tr>
            <tr><td>${L("Slag, per 1%", "स्लैग, प्रति 1%")}</td><td class="num">${M.features.find(f => f.key === "slag_pct").coef.toFixed(1)} kWh/t</td><td class="num">10 kWh/t (BEE)</td></tr>
            <tr><td>${L("Lid fully open", "ढक्कन पूरा खुला")}</td><td class="num">${M.features.find(f => f.key === "lid_open").coef.toFixed(1)} kWh/t</td><td class="num">${L("up to", "तक")} 25 kWh/t (BEE)</td></tr>
            <tr><td>${L("Holding, per minute", "होल्डिंग, प्रति मिनट")}</td><td class="num">${M.features.find(f => f.key === "hold_min").coef.toFixed(2)} kWh/t</td><td class="num">${(M.bee_check.hold_kwh_per_min / 0.5).toFixed(2)} kWh/t ${L("(60 kW bath)", "(60 kW)")}</td></tr>
            <tr><td>${L("Cold start", "ठंडी भट्ठी")}</td><td class="num">+${M.features.find(f => f.key === "first_heat").coef.toFixed(0)} kWh/t</td><td class="num">+20% ${L("of melting", "पिघलाव का")}</td></tr>
          </tbody></table></div>
          <p class="note">${L("Fitted only on the heat log and the furnace meter. Matching BEE's foundry rules is the sanity check a judge or an energy auditor can do in a minute. On this simulated plant the match is expected, because the twin is built on the same rules; on a real plant the coefficients will be this plant's own.", "केवल हीट लॉग और फर्नेस मीटर से सीखा। BEE के नियमों से मेल खाना एक मिनट की जाँच है। असली प्लांट पर ये गुणांक उसी प्लांट के अपने होंगे।")}</p></div>
      </div>

      <div class="grid g2">
        <div class="panel" id="aiWhat">${badge("sim")}<h2>${L("What if the shift changes its practice?", "अगर शिफ्ट अपना तरीका बदले तो?")}</h2>
          <p class="note" style="margin-top:0">${L("Start from the last 14 days' averages and move the sliders. The limits keep you inside safe metallurgical practice.", "पिछले 14 दिनों के औसत से शुरू करें और स्लाइडर हिलाएँ। सीमाएँ सुरक्षित धातुकर्म के अंदर रखती हैं।")}</p>
          ${M.features.filter(f => f.whatif).map(f => `<div class="wrow"><label for="w_${f.key}">${tr(f.key)} <b id="wv_${f.key}"></b></label>
            <input type="range" id="w_${f.key}" min="${f.whatif.min}" max="${f.whatif.max}" step="${f.whatif.step}" value="${what[f.key]}"><small>${L("Now", "अभी")} ${avg[M.features.indexOf(f)].toFixed(f.key === "lid_open" ? 2 : 1)}. ${esc(f.whatif.note)}</small></div>`).join("")}
          <div class="mini" id="wOut" style="margin-top:12px"></div>
          <div class="tryrow" style="margin-top:10px"><button class="btn primary" id="wBest" type="button">${L("Suggest the best safe targets", "सबसे अच्छे सुरक्षित लक्ष्य बताएँ")}</button><button class="btn" id="wReset" type="button">${L("Reset", "रीसेट")}</button></div>
          <p class="note">${L("Predicted from the model, not measured. After the shift adopts a target, the IPMVP Option B report on the Savings proof view verifies the real saving within two weeks.", "यह मॉडल का अनुमान है, मापा नहीं गया। अपनाने के बाद IPMVP Option B रिपोर्ट दो हफ़्ते में असली बचत जाँचती है।")}</p></div>
        <div class="panel" id="aiFc">${badge("sim")}<h2>${L("Next 7 days: energy and cost forecast", "अगले 7 दिन: खपत और खर्च का अनुमान")}</h2>
          <div class="legend"><span><i style="background:${css("--base")}"></i>${L("Actual", "असली")}</span><span><i style="background:${css("--good")}"></i>${L("Forecast", "अनुमान")}</span><span><i style="background:${css("--line")}"></i>${L("80% range", "80% दायरा")}</span></div>
          <div class="chart short"><canvas id="aiF" role="img" aria-label="Daily furnace energy, actual for 21 days and forecast for 7 days with an 80% range"></canvas></div>
          <p class="note">${esc(F.method)}. ${esc(F.interval)}. ${L(`Next 7 days: about Rs ${inr(F.days.reduce((s, x) => s + x.plant_cost_rs, 0))} for the whole plant.`, `अगले 7 दिन: पूरे प्लांट का लगभग Rs ${inr(F.days.reduce((s, x) => s + x.plant_cost_rs, 0))}।`)}</p></div>
      </div>

      <div class="panel" id="aiAsk"><h2>${L("Ask UrjaKhata", "UrjaKhata से पूछें")}</h2>
        <div class="tryrow"><input id="aiQ" class="askq" type="text" maxlength="300" placeholder="${L("For example: why did heat D88-H03 use more?", "जैसे: हीट D88-H03 में ज़्यादा क्यों लगी?")}" aria-label="${L("Your question", "आपका सवाल")}"><button class="btn primary" id="aiGo" type="button">${L("Ask", "पूछें")}</button><button class="btn" id="aiMic" type="button" hidden>${L("Speak", "बोलें")}</button><button class="btn" id="aiSay2" type="button">${L("Listen", "सुनें")}</button></div>
        <div class="tryrow small">${(lang === "hi" ? ["सबसे खराब हीट कौन सी?", "पीक आवर्स", "कितनी बचत?", "पेबैक", "कल का अनुमान", "कार्बन और CBAM"] : ["Which heat wasted the most?", "Peak hours", "How much do we save?", "Payback", "Tomorrow's forecast", "Carbon and CBAM"]).map(x => `<button class="btn chipq" type="button">${x}</button>`).join("")}</div>
        <div id="aiOut" class="askout"></div>
        <p class="note" id="aiMode"></p></div>

      <div class="panel" id="aiUse"><h2>${L("AI use and provenance", "AI का उपयोग और स्रोत")}</h2><div class="tablewrap"><table class="wraphead"><thead><tr><th>${L("Feature", "फ़ीचर")}</th><th>${L("Method", "तरीका")}</th><th>${L("Where it runs", "कहाँ चलता है")}</th><th>${L("Generated text?", "मशीन-लिखित?")}</th></tr></thead><tbody>
        <tr><td>${L("Why a heat used more", "हीट क्यों ज़्यादा")}</td><td>${L("Ridge regression; exact additive attribution (the SHAP value of a linear model)", "Ridge regression; जोड़ने योग्य हिस्सेदारी")}</td><td>${L("Fitted in Python, applied in the browser", "Python में सीखा, ब्राउज़र में लागू")}</td><td>${L("No: sentence templates", "नहीं: तय वाक्य")}</td></tr>
        <tr><td>${L("Unusual heats", "असामान्य हीट")}</td><td>${L("Modified z-score on residuals, threshold 3.5 (Iglewicz and Hoaglin)", "Residual पर modified z-score, 3.5")}</td><td>${L("Browser", "ब्राउज़र")}</td><td>${L("No", "नहीं")}</td></tr>
        <tr><td>${L("Drift alarm", "ड्रिफ्ट अलार्म")}</td><td>${L("CUSUM on regression residuals, threshold chosen by simulation", "Residual पर CUSUM")}</td><td>Python</td><td>${L("No", "नहीं")}</td></tr>
        <tr><td>${L("What-if and targets", "अगर-तो और लक्ष्य")}</td><td>${L("Same model, searched inside fixed safe limits", "वही मॉडल, सुरक्षित सीमाओं में")}</td><td>${L("Browser", "ब्राउज़र")}</td><td>${L("No", "नहीं")}</td></tr>
        <tr><td>${L("Forecast", "अनुमान")}</td><td>${L("Planned heats times recent kWh per heat; interval from back-tested errors", "योजना × हाल की खपत; जाँची गलती से दायरा")}</td><td>Python</td><td>${L("No", "नहीं")}</td></tr>
        <tr><td>${L("Machine split", "मशीनों में बँटवारा")}</td><td>${L("Gradient boosting with physics rules and confidence tiers", "Gradient boosting + भौतिकी नियम")}</td><td>Python</td><td>${L("No", "नहीं")}</td></tr>
        <tr><td>${L("Ask UrjaKhata", "UrjaKhata से पूछें")}</td><td>${L("Built-in answers; if switched on, a language model rephrases a fixed facts file and any answer with a number not in that file is rejected", "तय जवाब; चालू होने पर भाषा मॉडल तथ्य-फ़ाइल से लिखता है")}</td><td>${L("Browser; optional server function", "ब्राउज़र; वैकल्पिक सर्वर")}</td><td>${L("Only when the AI badge shows", "केवल जब AI बैज दिखे")}</td></tr>
        <tr><td>${L("Hindi text", "हिन्दी पाठ")}</td><td>${L("Machine-assisted translation", "मशीन की मदद से अनुवाद")}</td><td>${L("Fixed in the code", "कोड में तय")}</td><td>${L("Yes, not yet reviewed by a native speaker", "हाँ, अभी जाँचा नहीं")}</td></tr>
      </tbody></table></div>
      <p class="note">${L("UrjaKhata's AI follows the principles Schneider Electric publishes for responsible AI: transparent and explainable outputs, humans responsible for decisions, and frugal models (a few kilobytes, no neural network download). Every recommendation is advice for the owner and supervisor to accept or reject. UrjaKhata is a student prototype and is not affiliated with, integrated into, or endorsed by Schneider Electric.", "UrjaKhata का AI श्नाइडर इलेक्ट्रिक के जिम्मेदार AI सिद्धांतों के अनुसार है: पारदर्शी और समझाने योग्य, फ़ैसले इंसानों के, और छोटे मॉडल। यह एक छात्र प्रोटोटाइप है और श्नाइडर इलेक्ट्रिक से जुड़ा या समर्थित नहीं है।")}</p></div>
    </section>`;

    const $ = id => document.getElementById(id);
    $("aen").onclick = () => { lang = "en"; render(); };
    $("ahi").onclick = () => { lang = "hi"; render(); };
    $("aiHeat").onchange = e => { sel = e.target.value; renderExplain(); };
    $("aiSpeak").onclick = () => { if (!speak(document.querySelector("#aiExplain .aiSay").textContent)) $("aiSpeak").disabled = true; };
    renderExplain();

    // what-if
    const W = M.features.filter(f => f.whatif);
    const upd = () => {
      let dKwhT = 0;
      W.forEach(f => { const j = M.features.indexOf(f); dKwhT += f.coef * (what[f.key] - avg[j]); $(`wv_${f.key}`).textContent = (+what[f.key]).toFixed(f.key === "lid_open" ? 2 : f.key === "slag_pct" ? 1 : 0); });
      const now = M.intercept + M.features.reduce((s, f, j) => s + f.coef * avg[j], 0), nw = now + dKwhT;
      const rs = -dKwhT * annualT * avgRate, band = 1.2816 * M.cv_mae;
      $("wOut").innerHTML = `<div><b>${nw.toFixed(0)} kWh/t</b>${L(`predicted, from ${now.toFixed(0)} now`, `अनुमान, अभी ${now.toFixed(0)}`)}</div><div><b>${rs >= 0 ? "" : "−"}Rs ${(Math.abs(rs) / 1e5).toFixed(2)} ${L("lakh", "लाख")}</b>${rs >= 0 ? L("a year saved on furnace energy", "साल में फर्नेस बिजली की बचत") : L("a year extra cost", "साल में ज़्यादा खर्च")}${L(` (any single heat ±${band.toFixed(0)} kWh/t)`, ` (एक हीट ±${band.toFixed(0)} यूनिट/टन)`)}</div>`;
    };
    W.forEach(f => { $(`w_${f.key}`).oninput = e => { what[f.key] = +e.target.value; upd(); }; });
    $("wBest").onclick = () => { // linear model with positive coefficients: the best safe point is each limit; report which lever is worth most
      const gains = W.map(f => { const j = M.features.indexOf(f); const tgt = f.coef > 0 ? f.whatif.min : f.whatif.max; return { f, tgt, rs: f.coef * (avg[j] - tgt) * annualT * avgRate }; }).sort((a, b) => b.rs - a.rs);
      gains.forEach(g => { what[g.f.key] = g.tgt; $(`w_${g.f.key}`).value = g.tgt; });
      upd();
      $("wOut").insertAdjacentHTML("beforeend", `<div style="grid-column:1/-1"><b style="font-size:14px">${L("Worth most first", "सबसे फ़ायदेमंद पहले")}:</b> ${gains.map(g => `${tr(g.f.key)} → ${g.tgt} (Rs ${(g.rs / 1e5).toFixed(2)} ${L("lakh", "लाख")})`).join("; ")}. ${L("Each target sits on a safety limit; the limit, not the model, decides how far to go.", "हर लक्ष्य सुरक्षा सीमा पर है; कितनी दूर जाना है यह सीमा तय करती है।")}</div>`);
    };
    $("wReset").onclick = () => { W.forEach(f => { const j = M.features.indexOf(f); what[f.key] = +avg[j].toFixed(f.key === "lid_open" ? 2 : 1); $(`w_${f.key}`).value = what[f.key]; }); upd(); };
    upd();

    // forecast chart
    const hist = F.history, fd = F.days, labs = [...hist.map(x => fmtDay(x.day)), ...fd.map(x => fmtDay(x.day))], n = hist.length, pad = a => Array(n).fill(null).concat(a);
    mk("aiF", { type: "line", data: { labels: labs, datasets: [
        { data: pad(fd.map(x => x.hi)), borderWidth: 0, pointRadius: 0, fill: "+1", backgroundColor: css("--line"), order: 4 },
        { data: pad(fd.map(x => x.lo)), borderWidth: 0, pointRadius: 0, fill: false, order: 3 },
        { data: [...hist.map(x => x.furnace_kwh), ...Array(fd.length).fill(null)], borderColor: css("--base"), pointRadius: 2, borderWidth: 1.5, order: 1 },
        { data: [...Array(n - 1).fill(null), hist[n - 1].furnace_kwh, ...fd.map(x => x.furnace_kwh)], borderColor: css("--good"), borderDash: [5, 3], pointRadius: 2, borderWidth: 2, order: 2 }] },
      options: { plugins: { legend: { display: false }, tooltip: { filter: i => i.datasetIndex >= 2 && i.raw !== null } },
        scales: { x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 8 } }, y: { title: { display: true, text: L("Furnace kWh a day", "रोज़ की फर्नेस यूनिट") } } } } });

    // ask
    const go = () => { const q = $("aiQ").value.trim(); if (q) ask(q); };
    $("aiGo").onclick = go; $("aiQ").onkeydown = e => { if (e.key === "Enter") go(); };
    document.querySelectorAll(".chipq").forEach(b => { b.onclick = () => { $("aiQ").value = b.textContent; go(); }; });
    $("aiSay2").onclick = () => { const t = $("aiOut").dataset.text; if (t) speak(t); };
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SR) { const mic = $("aiMic"); mic.hidden = false; mic.onclick = () => { const r = new SR(); r.lang = lang === "hi" ? "hi-IN" : "en-IN"; r.interimResults = false;
      r.onresult = e => { $("aiQ").value = e.results[0][0].transcript; go(); }; r.onerror = () => { mic.textContent = L("Mic not available", "माइक नहीं मिला"); }; r.start(); }; }
    const mode = () => { $("aiMode").textContent = apiOn ? L("AI assistant switched on: a language model may rephrase answers, using only this ledger's facts. Demo data only; never send real plant data to a free AI tier.", "AI सहायक चालू: भाषा मॉडल केवल इस रिकॉर्ड के तथ्यों से जवाब लिख सकता है। केवल डेमो डेटा।")
      : L("Built-in answers, computed from the ledger in your browser. The optional language-model assistant is off (no API key set on this deployment).", "तय जवाब, ब्राउज़र में रिकॉर्ड से। वैकल्पिक भाषा मॉडल बंद है।"); };
    mode();
    if (apiOn === null && location.protocol.startsWith("http")) fetch("api/ask").then(r => r.ok ? r.json() : { enabled: false }).then(j => { apiOn = !!j.enabled; mode(); }).catch(() => { apiOn = false; mode(); });
    if (!$("aiOut").dataset.text) ask(lang === "hi" ? "सबसे खराब हीट कौन सी?" : "Which heat wasted the most?", true);
  }

  window.UK_AI = function (c) { ctx = c; render(); };
})();
