/* "My plant": the working product for one foundry. The plant's setup and heat log are kept in
   this browser (localStorage) with a backup file; every result is computed here by
   js/engine.js. Loaded before app.js, which calls window.UK_PLANT(ctx, sub). */
(function () {
  "use strict";
  const E = window.UrjaEngine;
  const KEY = "urjakhata.plant.v1";
  const SUBS = [["today", "Today", "आज"], ["data", "Add data", "डेटा जोड़ें"], ["why", "Why", "क्यों"], ["plan", "Melt plan", "मेल्ट प्लान"],
    ["savings", "Savings", "बचत"], ["carbon", "Carbon", "कार्बन"], ["report", "Report", "रिपोर्ट"], ["setup", "Setup", "सेटअप"]];
  const LEVER = { hold_min: "Holding", superheat_c: "Superheat", slag_pct: "Slag", lid_open: "Lid open" };
  let ctx = null, sub = "today", A = null, dirty = true, mine = [], flash = "", flashBad = false, apiOn = null;
  const ui = { lang: "en", day: null, heat: null, planN: null, planned: null, whatif: {}, month: null, clear: false, skipped: [] };
  let st = load();

  /* ---------- storage ---------- */
  function fresh() { return { setup: E.defaultSetup(), heats: [], sample: false, savedAt: null }; }
  function load() {
    try {
      const j = JSON.parse(localStorage.getItem(KEY) || "null");
      if (j && j.setup && Array.isArray(j.heats)) {
        const d = E.defaultSetup();
        return { setup: { ...d, ...j.setup, limits: { ...d.limits, ...(j.setup.limits || {}) }, tariff: j.setup.tariff || d.tariff }, heats: j.heats, sample: !!j.sample, savedAt: j.savedAt || null };
      }
    } catch (e) { /* storage blocked: work in memory */ }
    return fresh();
  }
  function save(msg) {
    st.savedAt = new Date().toISOString(); dirty = true;
    try { localStorage.setItem(KEY, JSON.stringify(st)); if (msg) say(msg); return true; }
    catch (e) { say("This browser would not save the data (private window or storage full). It is kept until you close the tab: download a backup.", true); return false; }
  }
  function say(m, bad) { flash = m; flashBad = !!bad; }
  function analysis() {
    if (dirty) { A = st.heats.length ? E.analyse(st.heats, st.setup, ui.planned ? { planned: ui.planned } : undefined) : null; dirty = false; }
    return A;
  }
  function blob(name, text, type) {
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /* ---------- small view helpers ---------- */
  const L = (en, hi) => (ui.lang === "hi" ? hi : en);
  const r0 = n => Math.round(n).toLocaleString("en-IN");
  const rs = n => `Rs ${r0(n)}`;
  const d1 = (n, d = 1) => (isFinite(n) ? (+n).toFixed(d) : "n/a");
  const hid = r => `${r.date}${r.heat_no === null || r.heat_no === undefined ? ` ${r.start_time}` : ` #${r.heat_no}`}`;
  const delta = v => (isFinite(v) ? `<span class="delta ${v <= 0 ? "good" : "bad"}">${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}%</span>` : "");
  const el = id => document.getElementById(id);
  function mk(id, cfg) { const c = el(id); if (!c || !window.Chart) return null; const ch = new Chart(c, cfg); mine.push(ch); return ch; }
  function clean() { mine.splice(0).forEach(c => { try { c.destroy(); } catch (e) { /* already gone */ } }); }
  function tag() { return st.sample ? ctx.badge("sim") : `<span class="badge src">${L("Your data", "आपका डेटा")}</span>`; }

  /* ---------- page ---------- */
  function render() {
    clean();
    const { app, esc } = ctx, S = st.setup, a = analysis();
    const name = S.name || L("My plant", "मेरा प्लांट");
    const status = a ? `${tag()} ${r0(a.P.rows.length)} ${L("heats", "हीट")}, ${esc(a.P.dates[0])} ${L("to", "से")} ${esc(a.P.dates[a.P.dates.length - 1])}. ${L("Saved in this browser", "इस ब्राउज़र में सुरक्षित")}${st.savedAt ? ` ${new Date(st.savedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}` : ""}.`
      : L("No heats yet.", "अभी कोई हीट नहीं।");
    const needData = !a && !["setup", "data"].includes(sub);
    app.innerHTML = `
    <section class="view plant">
      <div class="phead"><div><h1>${esc(name)}</h1>
        <p class="lede">${L("The working ledger for your own foundry: enter each heat, and UrjaKhata prices it, explains it, plans tomorrow's melts and keeps the savings and carbon records. Everything is computed in this browser; nothing is uploaded.", "आपकी अपनी फ़ाउंड्री का खाता: हर हीट दर्ज करें, UrjaKhata उसका खर्च, कारण, कल का मेल्ट प्लान, बचत और कार्बन रिकॉर्ड बनाता है। सारी गणना इसी ब्राउज़र में होती है।")}</p></div>
        <div class="pctl"><span class="controls" role="group" aria-label="Language"><button class="btn" id="pen" type="button" aria-pressed="${ui.lang === "en"}">English</button><button class="btn" id="phi" type="button" aria-pressed="${ui.lang === "hi"}" lang="hi">हिन्दी</button></span></div></div>
      <p class="pstat">${status}</p>
      <nav class="subnav" aria-label="${L("My plant sections", "मेरा प्लांट")}">${SUBS.map(([k, en, hi]) => `<a href="#plant/${k}" aria-current="${k === sub ? "page" : "false"}">${L(en, hi)}</a>`).join("")}</nav>
      ${flash ? `<p class="toast${flashBad ? " bad" : ""}" role="status">${esc(flash)}</p>` : ""}
      <div id="pbody">${needData ? onboarding() : (V[sub] || V.today).html(a)}</div>
    </section>`;
    flash = "";
    el("pen").onclick = () => { ui.lang = "en"; render(); };
    el("phi").onclick = () => { ui.lang = "hi"; render(); };
    if (needData) { el("pSample").onclick = loadSample; return; }
    (V[sub] || V.today).wire(a);
  }

  function onboarding() {
    return `<div class="panel"><h2>${L("Start in three steps", "तीन कदम में शुरू करें")}</h2>
      <ol class="steps">
        <li><b>${L("Set up the plant", "प्लांट सेटअप")}</b>${L("Furnace, tariff from your electricity bill, shifts. Gujarat HT tariffs are filled in; other states are editable.", "भट्ठी, बिजली बिल से टैरिफ, शिफ्ट।")} <a href="#plant/setup">${L("Open Setup", "सेटअप खोलें")}</a></li>
        <li><b>${L("Add heats", "हीट जोड़ें")}</b>${L("Type each heat on a phone, import the supervisor's CSV, or the file the EasyLogic meter logger writes. Twenty heats start the ledger; thirty start the AI explanations.", "हर हीट फ़ोन पर लिखें, या CSV / मीटर लॉगर की फ़ाइल डालें।")} <a href="#plant/data">${L("Add data", "डेटा जोड़ें")}</a></li>
        <li><b>${L("Read the morning briefing", "सुबह की ब्रीफ़िंग पढ़ें")}</b>${L("Yesterday's energy per tonne and the three actions worth the most money, ready to send on WhatsApp.", "कल की खपत और सबसे ज़्यादा पैसे बचाने वाले तीन काम, WhatsApp पर भेजने के लिए तैयार।")}</li>
      </ol>
      <div class="tryrow"><button class="btn primary" id="pSample" type="button">${L("Load the sample foundry (90 days, simulated)", "नमूना फ़ाउंड्री लोड करें (90 दिन, सिम्युलेटेड)")}</button></div>
      <p class="note">${L("The sample is the simulated Rajkot plant from the rest of this site, as a supervisor would log it. It has a hidden lining fault from day 58, so you can see the drift alarm and record the repair.", "नमूना इसी साइट का सिम्युलेटेड राजकोट प्लांट है, जिसमें दिन 58 से लाइनिंग की खराबी छिपी है।")}</p></div>`;
  }

  function loadSample() {
    const csv = window.URJA_SAMPLE_CSV; if (!csv) { say("Sample data missing.", true); return render(); }
    const p = E.parseCsv(csv);
    st = { setup: { ...E.defaultSetup(), name: "Sample foundry (simulated)", place: "Rajkot, Gujarat" }, heats: p.rows, sample: true, savedAt: null };
    ui.day = null; ui.heat = null; ui.planned = null; ui.planN = null;
    save(`Loaded the sample foundry: ${p.rows.length} heats over 90 days.`);
    location.hash = "plant/today"; render();
  }

  /* ---------- Today ---------- */
  const V = {};
  V.today = {
    html(a) {
      const { esc, css } = ctx, S = st.setup, d = ui.day === null || ui.day >= a.P.dates.length ? a.P.dates.length - 1 : ui.day;
      const B = E.briefing(a.P, S, a.E.ok ? a.E : null, a.dr, d), dr = a.dr;
      const drState = !dr ? L("Needs 6 days", "6 दिन चाहिए") : !dr.active ? L("Collecting reference", "संदर्भ बन रहा है") : B.alarm ? L("Alarm", "चेतावनी") : L("Quiet", "सामान्य");
      const text = E.briefingText(B, S, ui.lang);
      return `
      <div class="tryrow small"><label>${L("Day", "दिन")} <select id="tDay" class="sel">${a.P.dates.map((x, i) => `<option value="${i}"${i === d ? " selected" : ""}>${esc(x)}</option>`).reverse().join("")}</select></label></div>
      <div class="kpis">
        <div class="kpi"><div class="lab">${L("Furnace energy per tonne", "प्रति टन बिजली")}</div><div class="val">${r0(B.S.sec)} <small>kWh/t</small></div>
          <div class="from">${isFinite(B.ref) ? `${L("Previous 14 days", "पिछले 14 दिन")}: ${r0(B.ref)} ${delta(100 * (B.S.sec / B.ref - 1))}` : L("First day of data", "पहला दिन")}</div><div class="band">${B.S.heats} ${L("heats", "हीट")}, ${d1(B.S.t)} t</div></div>
        <div class="kpi"><div class="lab">${L("Furnace power cost", "भट्ठी बिजली खर्च")}</div><div class="val">${rs(B.S.cost)}</div>
          <div class="from">${rs(B.S.rsPerT)} ${L("a tonne", "प्रति टन")}; Rs ${d1(B.S.rate, 2)} ${L("a unit", "प्रति यूनिट")}</div><div class="band">${r0(B.S.peakShare * 100)}% ${L("of units in peak hours", "यूनिट पीक समय में")}</div></div>
        <div class="kpi"><div class="lab">${L("Equipment drift alarm", "उपकरण चेतावनी")}</div><div class="val"${B.alarm ? ` style="color:${css("--bad")}"` : ""}>${drState}</div>
          <div class="from">${B.alarm ? `${L("Since", "से")} ${esc(B.alarm.date)}: ${d1(B.alarm.unexplained)} kWh/t ${L("more than the logged practice explains", "दर्ज तरीके से ज़्यादा")}` : dr && dr.active ? L("Energy per tonne matches the logged practice.", "खपत दर्ज तरीके के अनुसार है।") : L("Starts after the reference days.", "संदर्भ दिनों के बाद शुरू।")}</div>
          <div class="band">${dr ? `${L("Reference", "संदर्भ")}: ${dr.refDays} ${L("days", "दिन")}; h = ${dr.h}` : ""}</div></div>
      </div>
      <div class="grid g2">
        <div class="panel">${tag()}<h2>${L("Morning briefing", "सुबह की ब्रीफ़िंग")}</h2>
          <div class="msg bmsg"${ui.lang === "hi" ? ' lang="hi"' : ""}>${esc(text).replace(/\n/g, "<br>")}</div>
          <div class="tryrow"><button class="btn" id="tSpeak" type="button">${L("Listen", "सुनें")}</button>
            <a class="btn primary" id="tWa" href="https://wa.me/?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">${L("Send on WhatsApp", "WhatsApp पर भेजें")}</a>
            <button class="btn" id="tCopy" type="button">${L("Copy", "कॉपी")}</button></div>
          <p class="note">${L("Actions are priced at your tariff with your plant's own model (Why tab); peak-hour value uses the gap to your cheapest band.", "खर्च आपके टैरिफ और आपके प्लांट के मॉडल से।")}${ui.lang === "hi" ? " हिन्दी अनुवाद की समीक्षा अभी बाकी है।" : ""}</p></div>
        <div class="panel">${tag()}<h2>${L("Drift score", "ड्रिफ्ट स्कोर")}</h2>
          <div class="legend"><span><i style="background:${css("--accent")}"></i>${L("Energy the logged practice cannot explain, added up", "दर्ज तरीके से न समझी गई खपत, जोड़कर")}</span><span><i style="background:${css("--bad")}"></i>${L("Alarm threshold", "सीमा")}</span></div>
          <div class="chart short"><canvas id="tCus" role="img" aria-label="Drift score per heat"></canvas></div>
          ${dr && dr.alarm ? `<div class="alertbox"><b>${L("Inspect the furnace lining and coil.", "लाइनिंग और कॉइल की जाँच कराएँ।")}</b> ${L("When it is repaired or relined, record the date: the alarm clears and a new reference period starts.", "मरम्मत की तारीख दर्ज करें: चेतावनी हटेगी और नया संदर्भ शुरू होगा।")}
            <div class="tryrow small"><label>${L("Repaired on", "मरम्मत की तारीख")} <input type="date" id="tRel" value="${esc(dr.alarm.date)}" min="${esc(dr.alarm.date)}" max="${esc(a.P.dates[a.P.dates.length - 1])}"></label><button class="btn" id="tRelB" type="button">${L("Record repair", "दर्ज करें")}</button></div></div>` : ""}
          ${(st.setup.relines || []).length ? `<p class="note">${L("Repairs recorded", "दर्ज मरम्मत")}: ${st.setup.relines.map(esc).join(", ")}. <button class="linkbtn" id="tRelX" type="button">${L("Undo the last", "आख़िरी हटाएँ")}</button></p>` : ""}</div>
      </div>
      <div class="grid g2">
        <div class="panel">${tag()}<h2>${L("Energy per tonne, day by day", "प्रति टन बिजली, रोज़")}</h2><div class="chart short"><canvas id="tSec" role="img" aria-label="Furnace kWh per tonne by day"></canvas></div></div>
        <div class="panel" id="pAsk"><h2>${L("Ask UrjaKhata", "UrjaKhata से पूछें")}</h2>
          <div class="tryrow"><input class="askq" id="qIn" type="text" maxlength="300" placeholder="${L("Which heat wasted the most yesterday?", "कल किस हीट में सबसे ज़्यादा बर्बादी हुई?")}" aria-label="Question"><button class="btn primary" id="qGo" type="button">${L("Ask", "पूछें")}</button></div>
          <div class="tryrow">${[L("Costliest heat this week", "इस हफ़्ते सबसे महँगी हीट"), L("Peak hours", "पीक समय"), L("How much have we saved?", "कितनी बचत हुई?"), L("Lining alarm", "लाइनिंग चेतावनी"), L("Next week's bill", "अगले हफ़्ते का बिल"), L("Carbon", "कार्बन")].map(q => `<button class="chipq" type="button">${esc(q)}</button>`).join("")}</div>
          <div class="askout" id="qOut" aria-live="polite"></div></div>
      </div>`;
    },
    wire(a) {
      const { css } = ctx, S = st.setup;
      el("tDay").onchange = e => { ui.day = +e.target.value; render(); };
      const d = ui.day === null || ui.day >= a.P.dates.length ? a.P.dates.length - 1 : ui.day;
      const B = E.briefing(a.P, S, a.E.ok ? a.E : null, a.dr, d), text = E.briefingText(B, S, ui.lang);
      el("tSpeak").onclick = () => window.UK_SPEAK && window.UK_SPEAK(text.replace(/\n/g, ". "), ui.lang);
      el("tCopy").onclick = () => { (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => { el("tCopy").textContent = L("Copied", "कॉपी हुआ"); }, () => { el("tCopy").textContent = L("Copy failed", "नहीं हुआ"); }); };
      if (el("tRelB")) el("tRelB").onclick = () => { const v = el("tRel").value; if (!v) return; st.setup.relines = [...(st.setup.relines || []), v].sort(); save(L(`Repair recorded on ${v}. A new reference period starts.`, `मरम्मत ${v} दर्ज हुई।`)); render(); };
      if (el("tRelX")) el("tRelX").onclick = () => { st.setup.relines = (st.setup.relines || []).slice(0, -1); save(L("Last repair removed.", "आख़िरी मरम्मत हटाई।")); render(); };
      if (a.dr) {
        const rows = a.P.rows, lab = rows.map((r, i) => (i === 0 || r.dayIdx !== rows[i - 1].dayIdx) ? r.date.slice(5) : "");
        const step = Math.ceil(a.P.dates.length / 8);
        mk("tCus", { type: "line", data: { labels: lab, datasets: [
          { data: rows.map(r => +a.dr.score[r.i].cusum.toFixed(2)), borderColor: css("--accent"), borderWidth: 1.6, pointRadius: 0 },
          { data: rows.map(() => a.dr.h), borderColor: css("--bad"), borderDash: [5, 4], borderWidth: 1.2, pointRadius: 0 }] },
          options: { animation: false, plugins: { legend: { display: false }, tooltip: { filter: i => i.datasetIndex === 0, callbacks: { title: i => hid(rows[i[0].dataIndex]) } } },
            scales: { x: { grid: { display: false }, ticks: { autoSkip: false, maxRotation: 0, callback: (v, i) => (lab[i] && rows[i].dayIdx % step === 0 ? lab[i] : "") } }, y: { min: 0, title: { display: true, text: L("Drift score", "स्कोर") } } } } });
      }
      mk("tSec", { type: "line", data: { labels: a.Dl.map(x => x.date.slice(5)), datasets: [
        { data: a.Dl.map(x => +x.sec.toFixed(1)), borderColor: css("--base"), backgroundColor: css("--base"), borderWidth: 1.4, pointRadius: a.Dl.map((x, i) => (i === d ? 4 : 1.5)), pointBackgroundColor: a.Dl.map((x, i) => (i === d ? css("--accent") : css("--base"))) }] },
        options: { animation: false, plugins: { legend: { display: false } }, scales: { x: { grid: { display: false }, ticks: { maxTicksLimit: 8, maxRotation: 0 } }, y: { title: { display: true, text: "kWh/t" } } } } });
      wireAsk(a);
    },
  };

  /* ---------- Ask (built-in answers; optional language model via /api/ask) ---------- */
  function facts(a) {
    const S = st.setup, B = a.B, last7 = a.P.rows.filter(r => r.dayIdx >= a.P.dates.length - 7);
    const worst = a.E.ok ? last7.filter(r => a.E.heats[r.i].ok).sort((x, y) => a.E.heats[y.i].avoidRs - a.E.heats[x.i].avoidRs)[0] : null;
    const T = E.tariffSummary(S.tariff), r2 = n => Math.round(n * 100) / 100;
    return {
      plant: `${S.name || "Foundry"}, ${S.place || ""}; ${S.crucibleKg} kg, ${S.furnaceKw} kW induction furnace; data ${a.P.dates[0]} to ${a.P.dates[a.P.dates.length - 1]}${st.sample ? " (simulated sample)" : ""}`,
      tariff: `${S.tariff.name}; normal Rs ${r2(T.normal)}, cheapest Rs ${r2(T.min)}, dearest Rs ${r2(T.max)} per kWh`,
      peak_windows: (S.tariff.windows || []).filter(w => w.label === "peak").map(w => `${E.util.hhmm(w.start)} to ${E.util.hhmm(w.end)}`).join(", "),
      latest_day: { date: B.date, heats: B.S.heats, tonnes: r2(B.S.t), kwh_per_t: Math.round(B.S.sec), prev_14_days_kwh_per_t: Math.round(B.ref), furnace_cost_rs: Math.round(B.S.cost), peak_share_pct: Math.round(B.S.peakShare * 100) },
      latest_actions: B.acts.map(x => x.en),
      drift_alarm: a.dr && a.dr.alarm ? `since ${a.dr.alarm.date}, ${Math.round(a.dr.alarm.unexplained)} kWh/t unexplained; inspect lining and coil` : "no active alarm",
      model: a.E.ok ? { typical_kwh_per_t: Math.round(a.E.typical), r2: r2(a.E.r2), per_unit_kwh_per_t: Object.fromEntries(a.E.feats.map(f => [f.key, r2(f.coef)])) } : "not enough data",
      worst_heat_last_7_days: worst ? { heat: hid(worst), kwh_per_t: Math.round(worst.sec), avoidable_rs: Math.round(a.E.heats[worst.i].avoidRs) } : null,
      savings_ipmvp_b: a.MV.ok ? { baseline_to: a.MV.baselineEnd, saved_kwh: Math.round(a.MV.saved), band_kwh: [Math.round(a.MV.low), Math.round(a.MV.high)], saved_pct: r2(a.MV.pct * 100), saved_rs: Math.round(a.MV.rs) } : "needs more days",
      melt_plan: { typical_heats: a.PL.typicalN, plan_starts: a.PL.plan.feasible ? a.PL.plan.starts.map(E.util.hhmm) : [], recent_value_rs_per_year: Math.round(a.PL.annual) },
      forecast_next_7_days: a.FC.ok ? a.FC.days.map(x => ({ heats: x.n, furnace_kwh: Math.round(x.kwh), cost_rs: Math.round(x.cost) })) : "needs 21 days",
      carbon: { scope12_tco2_per_t: r2(a.C.scope12PerT), cbam_embedded_tco2_per_t: a.C.embedded === null ? "needs pig iron per heat" : r2(a.C.embedded), grid_ef: S.gridEf },
    };
  }
  function answer(a, q) {
    const s = q.toLowerCase(), S = st.setup, B = a.B, has = (...w) => w.some(x => s.includes(x));
    if (has("worst", "costliest", "waste", "most", "महँग", "बर्बाद", "सबसे")) {
      if (!a.E.ok) return L("The AI explanations need at least 30 heats with holding time, tap temperature or slag logged.", "AI को कम से कम 30 हीट चाहिए।");
      const last = a.P.rows.filter(r => r.dayIdx >= a.P.dates.length - 7 && a.E.heats[r.i].ok);
      const w = last.sort((x, y) => a.E.heats[y.i].avoidRs - a.E.heats[x.i].avoidRs)[0];
      if (!w) return L("No heats with complete logs in the last 7 days.", "पिछले 7 दिन में पूरी जानकारी वाली हीट नहीं।");
      ui.heat = w.i;
      return L("The heat with the most avoidable energy in the last 7 days. ", "पिछले 7 दिन में सबसे ज़्यादा बचाने योग्य खपत वाली हीट। ") + why(a, w) + " " + L(`About ${rs(a.E.heats[w.i].avoidRs)} of it was avoidable within your safe limits.`, `इसमें लगभग ${rs(a.E.heats[w.i].avoidRs)} बचाए जा सकते थे।`);
    }
    if (has("peak", "tariff", "time", "पीक", "समय")) {
      const p = a.PL.plan;
      return L(`${r0(B.S.peakShare * 100)}% of furnace units on ${B.date} were in peak hours. For ${a.PL.typicalN} heats the cheapest plan starts at ${p.feasible ? p.starts.map(E.util.hhmm).join(", ") : "n/a"} (Melt plan tab).`,
        `${B.date} को ${r0(B.S.peakShare * 100)}% यूनिट पीक समय में लगीं। ${a.PL.typicalN} हीट का सबसे सस्ता प्लान: ${p.feasible ? p.starts.map(E.util.hhmm).join(", ") : "n/a"}।`);
    }
    if (has("payback", "kit", "वापस")) {
      const pb = payback(a);
      return isFinite(pb.months) ? L(`At ${rs(pb.annual)} a year of measured savings, the ${rs(S.kitRs)} kit pays back in ${d1(pb.months)} months after the subscription.`, `${rs(pb.annual)} सालाना बचत पर ${rs(S.kitRs)} का किट ${d1(pb.months)} महीने में वसूल।`) : L("Payback needs a verified saving first (Savings tab).", "पहले बचत की पुष्टि चाहिए।");
    }
    if (has("save", "saving", "verif", "बचत")) {
      const M = a.MV; if (!M.ok) return M.reason;
      return L(`IPMVP Option B: after ${M.baselineEnd} the furnace used ${r0(M.saved)} kWh (${d1(M.pct * 100)}%) less than the baseline model predicts, 90% band ${r0(M.low)} to ${r0(M.high)} kWh, worth about ${rs(M.rs)}.`,
        `IPMVP Option B: ${M.baselineEnd} के बाद ${r0(M.saved)} kWh (${d1(M.pct * 100)}%) कम बिजली लगी, लगभग ${rs(M.rs)}।`);
    }
    if (has("lining", "drift", "alarm", "coil", "लाइनिंग", "चेतावनी")) {
      const dr = a.dr; if (!dr) return L("The drift alarm starts after 6 days of heats.", "6 दिन बाद शुरू होगा।");
      return dr.alarm ? L(`Alarm since ${dr.alarm.date}: ${d1(dr.alarm.unexplained)} kWh/t more than the logged practice explains, after ${dr.alarm.after} monitored heats. Inspect the lining and coil, then record the repair on the Today tab.`, `${dr.alarm.date} से चेतावनी: ${d1(dr.alarm.unexplained)} kWh/t ज़्यादा। लाइनिंग और कॉइल जाँचें।`)
        : L(`No alarm. ${dr.monitored} heats monitored since the reference period; normal spread ${d1(dr.sd)} kWh/t.`, `कोई चेतावनी नहीं। ${dr.monitored} हीट जाँची गईं।`);
    }
    if (has("forecast", "next", "tomorrow", "bill", "week", "अगले", "बिल", "कल का")) {
      const F = a.FC; if (!F.ok) return F.reason;
      return L(`Next 7 days at ${F.days.map(x => x.n).join(", ")} heats: about ${r0(sum(F.days, x => x.kwh))} furnace kWh and ${rs(sum(F.days, x => x.cost))}, 80% range ${r0(sum(F.days, x => x.lo))} to ${r0(sum(F.days, x => x.hi))} kWh. Back-test error ${d1(F.mape * 100)}%.`,
        `अगले 7 दिन: लगभग ${r0(sum(F.days, x => x.kwh))} kWh और ${rs(sum(F.days, x => x.cost))}।`);
    }
    if (has("carbon", "co2", "cbam", "कार्बन")) {
      const C = a.C;
      return L(`Scope 1 and 2: ${d1(C.scope12PerT, 3)} tCO2 a tonne of liquid metal (grid factor ${S.gridEf}). CBAM boundary: ${C.embedded === null ? "log pig iron per heat to compute it" : `${d1(C.embedded, 3)} tCO2 a tonne`}. Download the data sheets on the Carbon tab.`,
        `स्कोप 1 और 2: ${d1(C.scope12PerT, 3)} tCO2 प्रति टन। CBAM: ${C.embedded === null ? "पिग आयरन दर्ज करें" : d1(C.embedded, 3)}।`);
    }
    return L(`On ${B.date}: ${B.S.heats} heats, ${r0(B.S.sec)} kWh/t, ${rs(B.S.cost)} of furnace power. Ask about the costliest heat, peak hours, savings, payback, the lining alarm, next week's bill or carbon.`,
      `${B.date}: ${B.S.heats} हीट, ${r0(B.S.sec)} kWh/t, ${rs(B.S.cost)}। सबसे महँगी हीट, पीक समय, बचत, चेतावनी, अगले हफ़्ते का बिल या कार्बन पूछें।`);
  }
  const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
  function wireAsk(a) {
    const out = el("qOut"), esc = ctx.esc;
    const show = (t, how) => { out.innerHTML = `<p${ui.lang === "hi" ? ' lang="hi"' : ""}>${esc(t)}</p><p class="note">${esc(how)}</p>`; };
    async function go(q) {
      q = String(q || "").trim().slice(0, 300); if (!q) return;
      const base = answer(a, q);
      show(base, L("Built-in answer, computed from your ledger.", "आपके रिकॉर्ड से गणना किया गया जवाब।"));
      if (apiOn === null) { try { const r = await fetch("api/ask", { method: "GET" }); apiOn = r.ok && (await r.json()).enabled === true; } catch (e) { apiOn = false; } }
      if (!apiOn) return;
      try {
        const r = await fetch("api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: q, lang: ui.lang, facts: facts(a) }) });
        const j = await r.json();
        if (r.ok && j.answer) show(j.answer, L(`Written by an AI model (${j.model || "LLM"}) from your ledger's facts; every number was checked against them.`, `AI मॉडल (${j.model || "LLM"}) ने आपके रिकॉर्ड से लिखा; हर अंक जाँचा गया।`));
      } catch (e) { /* keep the built-in answer */ }
    }
    el("qGo").onclick = () => go(el("qIn").value);
    el("qIn").onkeydown = e => { if (e.key === "Enter") go(el("qIn").value); };
    document.querySelectorAll("#pAsk .chipq").forEach(b => b.onclick = () => { el("qIn").value = b.textContent; go(b.textContent); });
  }
  function why(a, r) {
    const h = a.E.heats[r.i], parts = a.E.feats.map((f, j) => ({ f, v: h.parts[j] })).filter(p => Math.abs(p.v) >= 1).sort((x, y) => Math.abs(y.v) - Math.abs(x.v));
    const gap = r.sec - a.E.typical;
    const list = parts.slice(0, 4).map(p => `${L(p.f.en, p.f.hi).toLowerCase()} ${p.v > 0 ? "+" : "−"}${Math.abs(p.v).toFixed(0)}`).join(", ");
    return L(`Heat ${hid(r)} used ${r0(r.sec)} kWh/t, ${Math.abs(gap).toFixed(0)} ${gap >= 0 ? "more" : "less"} than a typical heat (${r0(a.E.typical)}). ${list ? `Main reasons: ${list} kWh/t;` : ""} not explained by the log ${h.unexplained >= 0 ? "+" : "−"}${Math.abs(h.unexplained).toFixed(0)}.`,
      `हीट ${hid(r)} में ${r0(r.sec)} kWh/t लगे, सामान्य (${r0(a.E.typical)}) से ${Math.abs(gap).toFixed(0)} ${gap >= 0 ? "ज़्यादा" : "कम"}। ${list ? `मुख्य कारण: ${list} kWh/t;` : ""} लॉग से न समझा गया ${h.unexplained >= 0 ? "+" : "−"}${Math.abs(h.unexplained).toFixed(0)}।`);
  }

  /* ---------- Add data ---------- */
  V.data = {
    html(a) {
      const { esc } = ctx, last = a ? a.P.rows[a.P.rows.length - 1] : null;
      const today = new Date().toISOString().slice(0, 10), dflt = last ? last.date : today;
      const nextNo = last ? (last.date === dflt ? (last.heat_no || 0) + 1 : 1) : 1;
      const f = (id, lab, type, attrs, val) => `<label>${lab}<input id="${id}" type="${type}" ${attrs || ""} value="${val === undefined || val === null ? "" : esc(val)}"></label>`;
      const recent = a ? a.P.rows.slice(-30).reverse() : [];
      return `
      <div class="grid g2">
        <div class="panel"><h2>${L("Add one heat", "एक हीट जोड़ें")}</h2>
          <form id="hForm" class="form" autocomplete="off">
            ${f("hDate", L("Date", "तारीख"), "date", "required", dflt)}${f("hNo", L("Heat no.", "हीट नं."), "number", 'min="1" step="1"', nextNo)}
            ${f("hStart", L("Power on", "बिजली चालू"), "time", "required", last ? E.util.hhmm(last.end % 24 + 20 / 60) : "06:00")}${f("hEnd", L("Tapped", "टैप"), "time", "required", "")}
            ${f("hCharge", L("Charge, kg", "चार्ज, kg"), "number", 'required min="1" step="1" inputmode="numeric"', last ? last.charge_kg : st.setup.crucibleKg)}${f("hKwh", L("Furnace meter, kWh", "भट्ठी मीटर, kWh"), "number", 'required min="1" step="0.1" inputmode="decimal"', "")}
            ${f("hHold", L("Holding, min", "होल्डिंग, मिनट"), "number", 'min="0" step="1" inputmode="numeric"', "")}${f("hTap", L("Tap temperature, °C", "टैप तापमान, °C"), "number", 'min="1100" max="1750" step="1" inputmode="numeric"', "")}
            ${f("hSlag", L("Slag, %", "स्लैग, %"), "number", 'min="0" max="20" step="0.1" inputmode="decimal"', "")}${f("hLid", L("Lid open, % of melt", "ढक्कन खुला, %"), "number", 'min="0" max="100" step="5" inputmode="numeric"', "")}
            ${f("hPig", L("Pig iron, kg", "पिग आयरन, kg"), "number", 'min="0" step="1" inputmode="numeric"', "")}${f("hScrap", L("Steel scrap, kg", "स्टील स्क्रैप, kg"), "number", 'min="0" step="1" inputmode="numeric"', "")}
            <div class="formfoot"><button class="btn primary" type="submit">${L("Save heat", "हीट सेव करें")}</button><span class="note" style="margin:0">${L("Optional fields make the explanations and carbon figures possible.", "वैकल्पिक जानकारी से कारण और कार्बन निकलते हैं।")}</span></div>
          </form></div>
        <div class="panel"><h2>${L("Import a file", "फ़ाइल डालें")}</h2>
          <p>${L("One row per heat. Required: date, start_time, end_time, charge_kg, furnace_kwh. Optional: heat_no, hold_min, tap_temp_c, slag_pct, lid_open, pig_iron_kg, steel_scrap_kg, liquid_kg. Dates as YYYY-MM-DD or DD/MM/YYYY. Rows with the same date and heat number replace earlier ones.", "हर हीट की एक पंक्ति। ज़रूरी: date, start_time, end_time, charge_kg, furnace_kwh।")}</p>
          <div class="tryrow"><label class="btn primary" for="hFile">${L("Choose CSV file", "CSV फ़ाइल चुनें")}</label><input type="file" id="hFile" accept=".csv,text/csv,text/plain" hidden>
            <a class="btn" href="data/heat-log-template.csv" download="urjakhata-heat-log-template.csv">${L("Download the template", "टेम्पलेट डाउनलोड")}</a>
            ${a ? `<button class="btn" id="hExp" type="button">${L("Export all heats (CSV)", "सभी हीट (CSV)")}</button>` : ""}</div>
          ${ui.skipped.length ? `<div class="tryerr" role="alert">${L("Skipped", "छोड़ी गईं")} ${ui.skipped.length}: ${ui.skipped.slice(0, 6).map(esc).join("; ")}${ui.skipped.length > 6 ? "; ..." : ""}</div>` : ""}
          <h3>${L("From the meter", "मीटर से")}</h3>
          <p class="note">${L("With an EasyLogic PM2230 on the furnace feeder, edge/modbus_logger.py (in the repository) reads it over Modbus every second, cuts the power curve into heats and writes this same CSV. Import it here, then add tap temperature and slag from the supervisor's register.", "फ़र्नेस फ़ीडर पर EasyLogic PM2230 हो तो edge/modbus_logger.py यही CSV बनाता है।")}</p>
          ${a ? "" : `<div class="tryrow"><button class="btn" id="pSample2" type="button">${L("Or load the sample foundry", "या नमूना फ़ाउंड्री लोड करें")}</button></div>`}</div>
      </div>
      ${a ? `<div class="panel"><h2>${L("Latest heats", "हाल की हीट")}</h2><div class="tablewrap"><table class="wide"><thead><tr><th>${L("Heat", "हीट")}</th><th>${L("Time", "समय")}</th><th class="num">kg</th><th class="num">kWh</th><th class="num">kWh/t</th><th class="num">${L("Hold", "होल्ड")}</th><th class="num">°C</th><th class="num">${L("Slag", "स्लैग")}</th><th class="num">Rs</th><th></th></tr></thead><tbody>
        ${recent.map(r => `<tr><td>${esc(hid(r))}</td><td>${esc(r.start_time)} to ${esc(r.end_time)}</td><td class="num">${r0(r.charge_kg)}</td><td class="num">${d1(r.furnace_kwh)}</td><td class="num">${r0(r.sec)}</td><td class="num">${r.hold_min ?? ""}</td><td class="num">${r.tap_temp_c ?? ""}</td><td class="num">${r.slag_pct ?? ""}</td><td class="num">${r0(r.cost)}</td><td><button class="linkbtn" data-del="${r.i}" type="button" aria-label="Delete heat ${esc(hid(r))}">${L("Delete", "हटाएँ")}</button></td></tr>`).join("")}
      </tbody></table></div><p class="note">${L("Showing the last 30 of", "आख़िरी 30, कुल")} ${r0(a.P.rows.length)}. ${L("Rs is the furnace energy cost at your tariff, priced minute by minute.", "Rs आपके टैरिफ पर भट्ठी का खर्च है।")}</p></div>` : ""}`;
    },
    wire(a) {
      el("hForm").onsubmit = e => {
        e.preventDefault();
        const v = id => el(id).value, lid = v("hLid");
        const h = E.cleanHeat({ date: v("hDate"), heat_no: v("hNo"), start_time: v("hStart"), end_time: v("hEnd"), charge_kg: v("hCharge"), furnace_kwh: v("hKwh"),
          hold_min: v("hHold"), tap_temp_c: v("hTap"), slag_pct: v("hSlag"), lid_open: lid === "" ? "" : +lid / 100, pig_iron_kg: v("hPig"), steel_scrap_kg: v("hScrap") });
        if (h.error) { say(L(`Not saved: ${h.error}.`, `सेव नहीं हुआ: ${h.error}`), true); return render(); }
        const m = E.merge(st.heats, [h]); st.heats = m.heats;
        save(m.replaced ? L(`Heat ${hid(h)} updated.`, `हीट ${hid(h)} बदली गई।`) : L(`Heat ${hid(h)} saved.`, `हीट ${hid(h)} सेव हुई।`)); render();
      };
      el("hFile").onchange = e => {
        const file = e.target.files[0]; if (!file) return;
        const rd = new FileReader();
        rd.onload = () => {
          try {
            const p = E.parseCsv(String(rd.result)); ui.skipped = p.skipped;
            if (!p.rows.length) { say(L("No usable rows in that file.", "फ़ाइल में काम की पंक्ति नहीं।"), true); return render(); }
            const m = E.merge(st.sample ? [] : st.heats, p.rows);
            if (st.sample) { st.sample = false; st.setup.name = st.setup.name === "Sample foundry (simulated)" ? "" : st.setup.name; st.setup.relines = []; }
            st.heats = m.heats; ui.day = null;
            save(L(`${file.name}: ${m.added} heats added, ${m.replaced} replaced${p.skipped.length ? `, ${p.skipped.length} skipped` : ""}.`, `${file.name}: ${m.added} जोड़ी, ${m.replaced} बदली।`));
          } catch (err) { say(err.message, true); }
          render();
        };
        rd.readAsText(file);
      };
      if (el("hExp")) el("hExp").onclick = () => blob(`urjakhata-heats-${new Date().toISOString().slice(0, 10)}.csv`, E.toCsv(st.heats), "text/csv");
      if (el("pSample2")) el("pSample2").onclick = loadSample;
      document.querySelectorAll("[data-del]").forEach(b => b.onclick = () => {
        const r = a.P.rows[+b.dataset.del], k = `${r.date}|${r.heat_no}|${r.start_time}`;
        st.heats = st.heats.filter(h => `${h.date}|${h.heat_no}|${h.start_time}` !== k);
        save(L(`Heat ${hid(r)} deleted.`, `हीट ${hid(r)} हटाई।`)); render();
      });
    },
  };

  /* ---------- Why ---------- */
  V.why = {
    html(a) {
      const { esc, css } = ctx, X = a.E;
      if (!X.ok) return `<div class="panel"><h2>${L("Not enough data yet", "अभी डेटा कम है")}</h2><p>${esc(X.reason)} ${L("Log holding time, tap temperature and slag for each heat (Add data).", "हर हीट का होल्डिंग टाइम, तापमान और स्लैग लिखें।")}</p></div>`;
      const rows = a.P.rows, n = a.P.dates.length;
      const ok = r => X.heats[r.i].ok;
      const lastDay = rows.filter(r => r.dayIdx === n - 1 && ok(r));
      const top = rows.filter(r => r.dayIdx >= n - 14 && ok(r)).sort((x, y) => X.heats[y.i].avoidRs - X.heats[x.i].avoidRs).slice(0, 6);
      const flagged = rows.filter(r => ok(r) && X.heats[r.i].flag).slice(-8);
      if (ui.heat === null || !rows[ui.heat] || !ok(rows[ui.heat])) ui.heat = (top[0] || lastDay[0] || rows.find(ok)).i;
      const opt = r => `<option value="${r.i}"${r.i === ui.heat ? " selected" : ""}>${esc(hid(r))}: ${r0(r.sec)} kWh/t${X.heats[r.i].avoidRs > 1 ? `, ${rs(X.heats[r.i].avoidRs)} ${L("avoidable", "बचाने योग्य")}` : ""}</option>`;
      const tpd = a.all.t / a.all.days, annualT = tpd * st.setup.operatingDays;
      const ctrl = X.feats.filter(f => f.control && f.limit !== undefined);
      ctrl.forEach(f => { if (ui.whatif[f.key] === undefined) ui.whatif[f.key] = f.mean; });
      return `
      <div class="kpis">
        <div class="kpi"><div class="lab">${L("Model fit", "मॉडल फ़िट")}</div><div class="val">R² ${d1(X.r2, 3)}</div><div class="from">${L("Error on unseen days", "अनदेखे दिनों पर त्रुटि")}: ${d1(X.cvMae)} kWh/t</div><div class="band">${r0(X.nTrain)} ${L("heats learnt", "हीट से सीखा")}${X.excluded.length ? `; ${L("suspected wear excluded", "संदिग्ध घिसाव छोड़ा")}` : ""}</div></div>
        <div class="kpi"><div class="lab">${L("Typical heat", "सामान्य हीट")}</div><div class="val">${r0(X.typical)} <small>kWh/t</small></div><div class="from">${L("At your average practice", "आपके औसत तरीके पर")}</div><div class="band">${L("Ridge regression; attributions add up exactly", "रिज रिग्रेशन")}</div></div>
        <div class="kpi"><div class="lab">${L("Unusual heats", "असामान्य हीट")}</div><div class="val">${X.flagged}</div><div class="from">${L("Modified z-score above 3.5", "z-स्कोर 3.5 से ऊपर")}</div><div class="band">${L("of", "कुल")} ${r0(rows.length)}</div></div>
      </div>
      <div class="grid g2">
        <div class="panel">${tag()}<h2>${L("Explain any heat", "किसी भी हीट का कारण")}</h2>
          <select id="wHeat" class="sel" aria-label="Heat">
            <optgroup label="${L("Last 14 days: most avoidable", "पिछले 14 दिन: सबसे ज़्यादा बचाने योग्य")}">${top.map(opt).join("")}</optgroup>
            <optgroup label="${L("Latest day", "आख़िरी दिन")}">${lastDay.map(opt).join("")}</optgroup>
            ${flagged.length ? `<optgroup label="${L("Flagged as unusual", "असामान्य")}">${flagged.map(opt).join("")}</optgroup>` : ""}</select>
          <div class="chart short"><canvas id="wBar" role="img" aria-label="Contribution of each factor in kWh per tonne"></canvas></div>
          <p id="wTxt"${ui.lang === "hi" ? ' lang="hi"' : ""}>${esc(why(a, rows[ui.heat]))}</p>
          <button class="btn" id="wSpeak" type="button">${L("Listen", "सुनें")}</button></div>
        <div class="panel">${tag()}<h2>${L("What-if: your safe targets", "अगर ऐसा हो: सुरक्षित लक्ष्य")}</h2>
          ${ctrl.map(f => `<label class="wrow">${L(f.en, f.hi)}: <b id="wv_${f.key}"></b><input type="range" id="w_${f.key}" min="${f.limit}" max="${+Math.max(f.limit * 2, f.mean * 1.6).toFixed(2)}" step="${f.key === "lid_open" ? 0.05 : f.key === "slag_pct" ? 0.1 : 1}" value="${ui.whatif[f.key]}"><small>${L("Floor", "न्यूनतम")} ${f.key === "lid_open" ? `${r0(f.limit * 100)}%` : `${f.limit} ${f.unit}`} (Setup)</small></label>`).join("")}
          <div class="mini" id="wOut"></div>
          <div class="tryrow"><button class="btn primary" id="wBest" type="button">${L("Set every lever to its safe floor", "हर लीवर न्यूनतम पर")}</button><button class="btn" id="wAvg" type="button">${L("Back to your average", "औसत पर लौटें")}</button></div>
          <p class="note">${L(`Annual figures use your average ${d1(tpd)} t a day for ${st.setup.operatingDays} days and Rs ${d1(a.all.rate, 2)} a unit. Floors are set in Setup; the model does not choose them.`, `सालाना आँकड़े ${d1(tpd)} t प्रति दिन, ${st.setup.operatingDays} दिन पर।`)}</p></div>
      </div>
      <div class="panel"><h2>${L("What your plant's data says each habit costs", "आपके डेटा के अनुसार हर आदत की कीमत")}</h2><div class="tablewrap"><table><thead><tr><th>${L("Factor", "कारण")}</th><th class="num">${L("Learnt from your heats", "आपकी हीट से")}</th><th>${L("Published reference", "प्रकाशित संदर्भ")}</th><th>${L("Your average", "आपका औसत")}</th></tr></thead><tbody>
        ${X.feats.map(f => `<tr><td>${esc(L(f.en, f.hi))}</td><td class="num">${d1(f.coef, f.key === "charge_kg" ? 3 : 2)} kWh/t ${L("per", "प्रति")} ${esc(f.key === "lid_open" ? L("fully open", "पूरा खुला") : f.unit === "yes/no" ? L("cold start", "ठंडी शुरुआत") : f.unit)}</td><td>${f.bee === null ? "" : `${f.bee} kWh/t ${esc(f.beeNote)}`}</td><td>${f.key === "lid_open" ? `${r0(f.mean * 100)}%` : f.key === "first_heat" ? `${r0(f.mean * 100)}% ${L("of heats", "हीट")}` : `${d1(f.mean)} ${esc(f.unit)}`}</td></tr>`).join("")}
      </tbody></table></div><p class="note">${L("Associations in your own log, not proof of cause. If a learnt value is far from the reference, check the meter and the logging before acting on it. Refit happens automatically as heats are added.", "यह आपके लॉग का संबंध है, कारण का सबूत नहीं।")}</p></div>`;
    },
    wire(a) {
      const { css } = ctx, X = a.E;
      el("wHeat").onchange = e => { ui.heat = +e.target.value; render(); };
      el("wSpeak").onclick = () => window.UK_SPEAK && window.UK_SPEAK(el("wTxt").textContent, ui.lang);
      const h = X.heats[ui.heat], items = X.feats.map((f, j) => ({ lab: L(f.en, f.hi), v: h.parts[j] })).concat([{ lab: L("Not explained by the log", "लॉग से न समझा गया"), v: h.unexplained }]);
      mk("wBar", { type: "bar", data: { labels: items.map(x => x.lab), datasets: [{ data: items.map(x => +x.v.toFixed(1)), backgroundColor: items.map((x, i) => (i === items.length - 1 ? css("--base") : x.v > 0 ? css("--accent") : css("--good"))) }] },
        options: { indexAxis: "y", animation: false, plugins: { legend: { display: false } }, scales: { x: { title: { display: true, text: L("kWh/t versus a typical heat", "सामान्य हीट की तुलना में kWh/t") } }, y: { grid: { display: false } } } } });
      const ctrl = X.feats.filter(f => f.control && f.limit !== undefined);
      const tpd = a.all.t / a.all.days, annualT = tpd * st.setup.operatingDays;
      const out = () => {
        ctrl.forEach(f => { el("wv_" + f.key).textContent = f.key === "lid_open" ? `${r0(ui.whatif[f.key] * 100)}%` : `${d1(ui.whatif[f.key])} ${f.unit}`; });
        const k = E.whatIf(X, ui.whatif), raw = X.typical - k, gain = Math.abs(raw) < 0.05 ? 0 : raw, money = v => `${v < 0 ? "−" : ""}Rs ${r0(Math.abs(v))}`;
        el("wOut").innerHTML = `<div><b>${r0(k)} kWh/t</b>${L("predicted", "अनुमान")}</div><div><b>${gain > 0 ? "−" : gain < 0 ? "+" : ""}${d1(Math.abs(gain))} kWh/t</b>${L("versus your typical heat", "सामान्य से")}</div>
          <div><b>${money(gain * annualT * a.all.rate)}</b>${L("saved a year", "सालाना बचत")}</div><div><b>${d1(gain * annualT * st.setup.gridEf / 1000)} tCO2</b>${L("avoided a year", "सालाना कम")}</div>`;
      };
      ctrl.forEach(f => { el("w_" + f.key).oninput = e => { ui.whatif[f.key] = +e.target.value; out(); }; });
      el("wBest").onclick = () => { ctrl.forEach(f => { ui.whatif[f.key] = f.limit; el("w_" + f.key).value = f.limit; }); out(); };
      el("wAvg").onclick = () => { ctrl.forEach(f => { ui.whatif[f.key] = f.mean; el("w_" + f.key).value = f.mean; }); out(); };
      out();
    },
  };

  /* ---------- Melt plan ---------- */
  V.plan = {
    html(a) {
      const { esc, css } = ctx, S = st.setup, PL = a.PL;
      const n = ui.planN || PL.typicalN, p = PL.plan_for(n);
      const T = E.tariffSummary(S.tariff), blocks = p.feasible ? p.starts : [];
      const avgActual = PL.days.filter(x => x.heats === n);
      const strip = Array.from({ length: 24 }, (_, h) => { const b = E.bandAt(S.tariff, h + 0.5); return `<div class="b-${esc(b)}" style="left:${h / 24 * 100}%;width:${100 / 24}%" title="${E.util.hhmm(h)} Rs ${T.hourly[h].toFixed(2)}"></div>`; }).join("");
      const planned = ui.planned || (a.FC.ok ? a.FC.days.map(x => x.n) : Array(7).fill(PL.typicalN));
      return `
      <div class="grid g2">
        <div class="panel">${tag()}<h2>${L("Tomorrow's cheapest melt plan", "कल का सबसे सस्ता मेल्ट प्लान")}</h2>
          <div class="tryrow small"><label>${L("Heats tomorrow", "कल की हीट")} <input type="number" id="pN" min="1" max="20" step="1" value="${n}"></label>
            <span class="note" style="margin:0">${L(`Cycle ${PL.cycleMin} min (${r0(PL.onMin)} min power-on, ${r0(PL.gapMin)} min tap and recharge${S.rechargeMin > 0 ? "" : ", learnt from your log"}); ${r0(PL.kwhPerHeat)} kWh a heat; crew ${E.util.hhmm(S.crew[0])} to ${E.util.hhmm(S.crew[1])}; at most ${S.maxPerShift} heats a shift.`, `चक्र ${PL.cycleMin} मिनट; ${r0(PL.kwhPerHeat)} kWh प्रति हीट।`)}</span></div>
          ${p.feasible ? `<div class="pstrip" aria-hidden="true">${strip}${blocks.map(s => `<i style="left:${s / 24 * 100}%;width:${p.cycleMin / 60 / 24 * 100}%"></i>`).join("")}</div>
          <div class="hours">${[0, 3, 6, 9, 12, 15, 18, 21, 24].map(h => `<span style="left:${h / 24 * 100}%">${String(h).padStart(2, "0")}</span>`).join("")}</div>
          <div class="legend"><span><i style="background:var(--band-peak);border:1px solid ${css("--bad")}"></i>${L("Peak", "पीक")}</span><span><i style="background:var(--band-solar);border:1px solid ${css("--warn")}"></i>${L("Cheaper band", "सस्ता समय")}</span><span><i style="background:${css("--good")}"></i>${L("Planned heat", "योजना की हीट")}</span></div>
          <div class="tablewrap"><table><thead><tr><th>${L("Heat", "हीट")}</th><th>${L("Power on", "चालू")}</th><th>${L("Ready for next", "अगली के लिए तैयार")}</th><th>${L("Band", "समय")}</th></tr></thead><tbody>
            ${blocks.map((s, i) => `<tr><td>${i + 1}</td><td>${E.util.hhmm(s)}</td><td>${E.util.hhmm(s + p.cycleMin / 60)}</td><td>${esc(E.bandAt(S.tariff, s + PL.onMin / 120))}</td></tr>`).join("")}</tbody></table></div>
          <p>${L(`Furnace energy cost on this plan: about ${rs(p.cost)}`, `इस प्लान पर खर्च: लगभग ${rs(p.cost)}`)}${avgActual.length ? L(`; your last ${avgActual.length} days with ${n} heats averaged ${rs(sum(avgActual, x => x.actual) / avgActual.length)}.`, `; पिछले ${avgActual.length} दिन औसत ${rs(sum(avgActual, x => x.actual) / avgActual.length)}।`) : "."}</p>
          <div class="tryrow"><button class="btn" id="pCsv" type="button">${L("Download the plan (CSV)", "प्लान डाउनलोड")}</button></div>`
          : `<p class="tryerr">${esc(p.reason)}</p>`}
          <p class="note">${L("Exact optimum for one furnace on 5-minute slots, checked against the MILP solver used in the research model. Advice only: rush orders, power cuts and crew decide the day.", "एक भट्ठी के लिए सटीक सबसे सस्ता प्लान। सलाह मात्र।")}</p></div>
        <div class="panel">${tag()}<h2>${L("What timing is worth", "समय बदलने की कीमत")}</h2>
          <div class="mini"><div><b>${rs(PL.annual)}</b>${L(`a year still available, from your last 14 days (${esc(PL.from)} to ${esc(PL.to)})`, "प्रति वर्ष, पिछले 14 दिन से")}</div>
            ${a.PL0 ? `<div><b>${rs(a.PL0.annual)}</b>${L(`a year, had the plan been used in your first 14 days (${esc(a.PL0.from)} to ${esc(a.PL0.to)})`, "प्रति वर्ष, पहले 14 दिन पर")}</div>` : ""}</div>
          <div class="tablewrap"><table><thead><tr><th>${L("Day", "दिन")}</th><th class="num">${L("Heats", "हीट")}</th><th class="num">${L("Actual", "असल")}</th><th class="num">${L("On the plan", "प्लान पर")}</th><th class="num">${L("Gap", "अंतर")}</th></tr></thead><tbody>
            ${PL.days.slice().reverse().map(x => `<tr><td>${esc(x.date)}</td><td class="num">${x.heats}</td><td class="num">${r0(x.actual)}</td><td class="num">${isFinite(x.plan) ? r0(x.plan) : "n/a"}</td><td class="num">${r0(x.saving)}</td></tr>`).join("")}</tbody></table></div>
          <p class="note">${L(`Same heats and the same kWh, priced at the plan's hours. ${st.sample ? "The sample plant has followed the plan since 2026-10-13, so little is left; the first 14 days show the original habit." : ""}`, "वही हीट, वही kWh, प्लान के समय पर।")}</p></div>
      </div>
      <div class="panel">${tag()}<h2>${L("Next 7 days: furnace energy and bill", "अगले 7 दिन: बिजली और बिल")}</h2>
        ${a.FC.ok ? `<div class="tryrow small">${planned.map((v, i) => `<label>${L("Day", "दिन")} ${i + 1} <input type="number" class="fcn" data-i="${i}" min="0" max="20" step="1" value="${v}"></label>`).join("")}</div>
          <div class="chart short"><canvas id="pFc" role="img" aria-label="Forecast furnace kWh per day with 80% range"></canvas></div>
          <p>${L(`Total about ${r0(sum(a.FC.days, x => x.kwh))} kWh and ${rs(sum(a.FC.days, x => x.cost))} of furnace power; 80% range ${r0(sum(a.FC.days, x => x.lo))} to ${r0(sum(a.FC.days, x => x.hi))} kWh.`, `कुल लगभग ${r0(sum(a.FC.days, x => x.kwh))} kWh, ${rs(sum(a.FC.days, x => x.cost))}।`)}</p>
          <p class="note">${L(`Planned heats x ${r0(a.FC.kph)} kWh a heat (last 14 days) at Rs ${d1(a.FC.rpk, 2)} a unit. The range comes from ${a.FC.nBacktest} one-day-ahead back-tests on your own days (mean error ${d1(a.FC.mape * 100)}%).`, "योजना की हीट x पिछले 14 दिन की औसत खपत।")}</p>`
        : `<p>${esc(a.FC.reason)}</p>`}</div>`;
    },
    wire(a) {
      const { css } = ctx;
      el("pN").onchange = e => { ui.planN = Math.max(1, Math.min(20, +e.target.value || 1)); render(); };
      const n = ui.planN || a.PL.typicalN, p = a.PL.plan_for(n);
      if (el("pCsv")) el("pCsv").onclick = () => ctx.download(`urjakhata-melt-plan-${n}-heats.csv`, [["heat", "power_on", "ready_for_next", "band"], ...p.starts.map((s, i) => [i + 1, E.util.hhmm(s), E.util.hhmm(s + p.cycleMin / 60), E.bandAt(st.setup.tariff, s + a.PL.onMin / 120)])]);
      document.querySelectorAll(".fcn").forEach(inp => inp.onchange = () => { const arr = [...document.querySelectorAll(".fcn")].map(x => Math.max(0, +x.value || 0)); ui.planned = arr; dirty = true; render(); });
      if (a.FC.ok) {
        const hist = a.Dl.slice(-14), labs = [...hist.map(x => x.date.slice(5)), ...a.FC.days.map((_, i) => `+${i + 1}`)];
        mk("pFc", { type: "line", data: { labels: labs, datasets: [
          { label: L("Actual", "असल"), data: [...hist.map(x => Math.round(x.kwh)), ...a.FC.days.map(() => null)], borderColor: css("--base"), pointRadius: 2, borderWidth: 1.6 },
          { label: L("Forecast", "अनुमान"), data: [...hist.map(() => null), ...a.FC.days.map(x => Math.round(x.kwh))], borderColor: css("--accent"), pointRadius: 2, borderWidth: 1.8 },
          { label: L("80% range", "80% दायरा"), data: [...hist.map(() => null), ...a.FC.days.map(x => Math.round(x.hi))], borderColor: "transparent", backgroundColor: "rgba(200,80,30,.15)", pointRadius: 0, fill: "+1" },
          { label: "", data: [...hist.map(() => null), ...a.FC.days.map(x => Math.round(x.lo))], borderColor: "transparent", pointRadius: 0 }] },
          options: { animation: false, plugins: { legend: { labels: { filter: i => i.text } } }, scales: { x: { grid: { display: false }, ticks: { maxRotation: 0 } }, y: { title: { display: true, text: L("Furnace kWh a day", "प्रति दिन kWh") } } } } });
      }
    },
  };

  /* ---------- Savings ---------- */
  function payback(a) {
    const S = st.setup, M = a.MV; if (!M.ok || M.saved <= 0) return { months: NaN };
    const repDays = a.P.dates.length - M.baselineDays;
    const base = E.summary(a.P, 0, M.baselineDays - 1), rep = E.summary(a.P, M.baselineDays, a.P.dates.length - 1);
    const energy = M.rs * S.operatingDays / repDays;
    const timing = Math.max(0, (base.rate - rep.rate) * rep.kwh) * S.operatingDays / repDays;
    const annual = energy + timing, net = annual - S.subscriptionRsMonth * 12;
    return { energy, timing, annual, net, months: net > 0 ? S.kitRs / (net / 12) : NaN, base, rep, repDays };
  }
  V.savings = {
    html(a) {
      const { esc } = ctx, M = a.MV, S = st.setup;
      if (!M.ok) return `<div class="panel"><h2>${L("Savings need a baseline", "बचत के लिए आधार चाहिए")}</h2><p>${esc(M.reason)}</p></div>`;
      const pb = payback(a);
      return `
      <div class="kpis">
        <div class="kpi"><div class="lab">${L("Verified furnace saving", "प्रमाणित बचत")}</div><div class="val">${r0(M.saved)} <small>kWh</small></div><div class="from">${d1(M.pct * 100)}% ${L("of the adjusted baseline", "समायोजित आधार का")}</div><div class="band">90%: ${r0(M.low)} ${L("to", "से")} ${r0(M.high)} kWh</div></div>
        <div class="kpi"><div class="lab">${L("Worth", "मूल्य")}</div><div class="val">${rs(M.rs)}</div><div class="from">${L("at the reporting period's average rate", "रिपोर्टिंग अवधि की औसत दर पर")} Rs ${d1(M.rate, 2)}</div><div class="band">${M.m} ${L("heats after", "हीट, इसके बाद")} ${esc(M.baselineEnd)}</div></div>
        <div class="kpi"><div class="lab">${L("Payback of the kit", "किट की वसूली")}</div><div class="val">${isFinite(pb.months) ? `${d1(pb.months)} <small>${L("months", "महीने")}</small>` : "n/a"}</div><div class="from">${rs(S.kitRs)} ${L("kit", "किट")}, ${rs(S.subscriptionRsMonth)} ${L("a month", "प्रति माह")}</div><div class="band">${L("From measured savings only", "केवल मापी गई बचत से")}</div></div>
      </div>
      <div class="grid g2">
        <div class="panel">${tag()}<h2>${L("IPMVP Option B: furnace sub-meter", "IPMVP Option B")}</h2>
          <div class="tryrow small"><label>${L("Baseline: first days", "आधार: पहले दिन")} <input type="number" id="sB" min="7" max="${a.P.dates.length - 3}" step="1" value="${M.baselineDays}"></label><span class="note" style="margin:0">${L("Days before you started acting on UrjaKhata.", "UrjaKhata से पहले के दिन।")}</span></div>
          <dl class="kv"><dt>${L("Baseline model", "आधार मॉडल")}</dt><dd><code>${esc(M.model)}</code></dd>
            <dt>CV(RMSE)</dt><dd>${d1(M.cv * 100)}% ${L("on", "पर")} ${M.n} ${L("baseline heats", "आधार हीट")}</dd>
            <dt>${L("Fractional savings uncertainty (90%)", "अनिश्चितता (90%)")}</dt><dd>${d1(M.fsu * 100)}% ${M.ashraeOk ? `<span class="chip ok">${L("Meets ASHRAE Guideline 14 (below 50%)", "ASHRAE 14 ठीक")}</span>` : `<span class="chip warn">${L("Above 50%: need more data", "50% से ऊपर: और डेटा चाहिए")}</span>`}</dd></dl>
          <div class="chart short"><canvas id="sCh" role="img" aria-label="Daily furnace kWh against the adjusted baseline"></canvas></div>
          <p class="note">${L("The baseline model predicts each heat's kWh from its charge weight and whether it was a cold start, so output changes do not count as savings. Timing (Rs a unit) is reported separately below.", "आधार मॉडल हर हीट का kWh चार्ज और ठंडी शुरुआत से बताता है।")}</p></div>
        <div class="panel"><h2>${L("A year at this rate", "इस दर पर एक साल")}</h2><div class="tablewrap"><table><tbody>
          <tr><td>${L("Energy saving (Option B), annualised", "ऊर्जा बचत, सालाना")}</td><td class="num">${rs(pb.energy)}</td></tr>
          <tr><td>${L("Timing: lower average rate per unit than the baseline", "समय: आधार से कम औसत दर")} (Rs ${d1(pb.base.rate, 2)} → ${d1(pb.rep.rate, 2)})</td><td class="num">${rs(pb.timing)}</td></tr>
          <tr><td>${L("Subscription", "सब्सक्रिप्शन")}</td><td class="num">−${rs(S.subscriptionRsMonth * 12)}</td></tr>
          <tr><td><b>${L("Net a year", "शुद्ध सालाना")}</b></td><td class="num"><b>${rs(pb.net)}</b></td></tr>
          <tr><td>${L("Kit (meters, gateway, installation)", "किट")}</td><td class="num">${rs(S.kitRs)}</td></tr>
          <tr><td><b>${L("Simple payback", "वसूली")}</b></td><td class="num"><b>${isFinite(pb.months) ? `${d1(pb.months)} ${L("months", "महीने")}` : "n/a"}</b></td></tr></tbody></table></div>
          <p class="note">${L(`Annualised from ${pb.repDays} reporting days to ${S.operatingDays} operating days. Compressor and other auxiliary savings are not counted here. Use this report with ADEETIE or an ESCO; a real audit adds non-routine adjustments.`, `${pb.repDays} दिन से ${S.operatingDays} दिन पर।`)}</p>
          <div class="tryrow"><button class="btn" id="sCsv" type="button">${L("Download the M&V data (CSV)", "M&V डेटा डाउनलोड")}</button></div></div>
      </div>`;
    },
    wire(a) {
      const { css } = ctx, M = a.MV;
      el("sB").onchange = e => { st.setup.baselineDays = Math.max(7, +e.target.value || 28); save(); render(); };
      if (!M.ok) return;
      const pr = r => M.beta[0] + M.beta[1] * r.charge_kg + M.beta[2] * r.first_heat;
      const days = a.Dl.map(d => { const g = a.P.rows.filter(r => r.dayIdx === d.idx); return { date: d.date, act: d.kwh, adj: sum(g, pr), rep: d.idx >= M.baselineDays }; });
      mk("sCh", { type: "line", data: { labels: days.map(x => x.date.slice(5)), datasets: [
        { label: L("Metered", "मीटर"), data: days.map(x => Math.round(x.act)), borderColor: css("--good"), pointRadius: 0, borderWidth: 1.6 },
        { label: L("Adjusted baseline", "समायोजित आधार"), data: days.map(x => Math.round(x.adj)), borderColor: css("--base"), borderDash: [5, 4], pointRadius: 0, borderWidth: 1.4 }] },
        options: { animation: false, scales: { x: { grid: { display: false }, ticks: { maxTicksLimit: 8, maxRotation: 0 } }, y: { title: { display: true, text: L("Furnace kWh a day", "प्रति दिन kWh") } } } } });
      el("sCsv").onclick = () => ctx.download("urjakhata-ipmvp-option-b.csv", [["date", "period", "metered_kwh", "adjusted_baseline_kwh"], ...days.map(x => [x.date, x.rep ? "reporting" : "baseline", x.act.toFixed(1), x.adj.toFixed(1)]),
        [], ["model", M.model], ["cv_rmse", M.cv.toFixed(4)], ["savings_kwh", M.saved.toFixed(0)], ["fsu_90", M.fsu.toFixed(4)], ["band_kwh", `${M.low.toFixed(0)} to ${M.high.toFixed(0)}`]]);
    },
  };

  /* ---------- Carbon ---------- */
  V.carbon = {
    html(a) {
      const { esc } = ctx, C = a.C, S = st.setup, sup = E.supplierSheet(a.P, S);
      return `
      <div class="kpis">
        <div class="kpi"><div class="lab">${L("CBAM boundary", "CBAM सीमा")}</div><div class="val">${C.embedded === null ? "n/a" : d1(C.embedded, 3)} <small>tCO2/t</small></div><div class="from">${L("Direct fuel + pig iron precursor, per tonne of liquid metal", "ईंधन + पिग आयरन, प्रति टन")}</div><div class="band">${C.pig === null ? L("Log pig_iron_kg per heat", "हर हीट का पिग आयरन लिखें") : `${L("Pig iron", "पिग आयरन")} ${d1(C.pig / C.t * 100)}% ${L("of charge", "चार्ज का")}`}</div></div>
        <div class="kpi"><div class="lab">${L("Scope 1 and 2", "स्कोप 1 और 2")}</div><div class="val">${d1(C.scope12PerT, 3)} <small>tCO2/t</small></div><div class="from">${L("Furnace electricity at", "भट्ठी बिजली")} ${S.gridEf} tCO2/MWh + LPG</div><div class="band">${r0(C.indirect)} tCO2 ${L("from electricity, all data", "बिजली से, कुल")}</div></div>
        <div class="kpi"><div class="lab">${L("Melted", "पिघलाया")}</div><div class="val">${r0(C.t)} <small>t</small></div><div class="from">${r0(C.kwh / 1000)} MWh ${L("furnace electricity", "भट्ठी बिजली")}</div><div class="band">${esc(a.P.dates[0])} ${L("to", "से")} ${esc(a.P.dates[a.P.dates.length - 1])}</div></div>
      </div>
      <div class="grid g2">
        <div class="panel"><h2>${L("Monthly supplier data", "मासिक सप्लायर डेटा")}</h2><div class="tablewrap"><table><thead><tr><th>${L("Month", "माह")}</th><th class="num">t</th><th class="num">kWh/t</th><th class="num">tCO2 (2)</th><th class="num">kgCO2e/t</th></tr></thead><tbody>
          ${sup.slice(1).map(r => `<tr><td>${esc(r[1])}</td><td class="num">${esc(r[7])}</td><td class="num">${esc(r[8])}</td><td class="num">${esc(r[4])}</td><td class="num">${esc(r[9])}</td></tr>`).join("")}</tbody></table></div>
          <div class="tryrow"><button class="btn primary" id="cCbam" type="button">${L("CBAM-style data sheet (CSV)", "CBAM डेटा शीट (CSV)")}</button><button class="btn" id="cSup" type="button">${L("Supplier data for buyer portals (CSV)", "सप्लायर डेटा (CSV)")}</button></div></div>
        <div class="panel"><h2>${L("What this is, and is not", "यह क्या है, क्या नहीं")}</h2><ul class="plain">
          <li>${L("For iron and steel, the EU CBAM prices direct and precursor emissions; electricity is outside the priced boundary and shown separately.", "EU CBAM सीधा और पिग आयरन उत्सर्जन गिनता है; बिजली केवल रिपोर्ट होती है।")}</li>
          <li>${L("In CBAM today: CN 7326, 7318, 7307, 7303. Plain castings (7325) are not, but the EU provisionally agreed on 1 December 2026 to add 417 downstream goods from 1 January 2028; formal adoption is pending. Check the final list for your product.", "आज CBAM में: CN 7326, 7318, 7307, 7303। साधारण कास्टिंग (7325) नहीं।")}</li>
          <li>${L(`Pig iron at ${S.pigIronEf} tCO2/t and LPG at ${S.lpgKgT} kg a tonne are starting values in Setup (pig iron is the EU default for India): replace them with the supplier's value and your LPG bills.`, "पिग आयरन और LPG के मान सेटअप में बदलें।")}</li>
          <li>${L("Verification-ready data, not a verified declaration: the EU importer files, an accredited verifier checks.", "सत्यापन के लिए तैयार डेटा, सत्यापित घोषणा नहीं।")}</li></ul></div>
      </div>`;
    },
    wire(a) {
      el("cCbam").onclick = () => ctx.download("urjakhata-cbam-data-sheet.csv", E.cbamSheet(a.P, st.setup));
      el("cSup").onclick = () => ctx.download("urjakhata-supplier-data.csv", E.supplierSheet(a.P, st.setup));
    },
  };

  /* ---------- Report (printable) ---------- */
  V.report = {
    html(a) {
      const { esc } = ctx, S = st.setup, months = [...new Set(a.P.dates.map(d => d.slice(0, 7)))];
      const m = ui.month && months.includes(ui.month) ? ui.month : months[months.length - 1];
      const idx = a.P.dates.map((d, i) => [d, i]).filter(([d]) => d.startsWith(m)).map(x => x[1]);
      const from = idx[0], to = idx[idx.length - 1], R = E.summary(a.P, from, to);
      const pm = months.indexOf(m) > 0 ? months[months.indexOf(m) - 1] : null;
      const pidx = pm ? a.P.dates.map((d, i) => [d, i]).filter(([d]) => d.startsWith(pm)).map(x => x[1]) : [];
      const PR = pidx.length ? E.summary(a.P, pidx[0], pidx[pidx.length - 1]) : null;
      const C = E.carbon(a.P, S, from, to);
      const g = a.P.rows.filter(r => r.dayIdx >= from && r.dayIdx <= to);
      const levers = [];
      if (a.E.ok) a.E.feats.forEach((f, j) => { if (!f.control || f.limit === undefined || f.coef <= 0) return; const v = sum(g, r => { const h = a.E.heats[r.i]; return h.ok ? Math.max(0, f.coef * (h.x[j] - f.limit)) * r.t * r.rate : 0; }); if (v > 1) levers.push([L(f.en, f.hi), v]); });
      const T = E.tariffSummary(S.tariff), off = Math.min(...Object.values(T.bands).concat([T.normal]).filter(isFinite));
      const pk = sum(g, r => r.peak) * ((T.bands.peak || T.max) - off); if (pk > 1) levers.push([L("Melting in peak hours", "पीक समय में मेल्ट"), pk]);
      levers.sort((x, y) => y[1] - x[1]);
      const alarms = (a.dr ? a.dr.alarms : []).filter(x => x.date.startsWith(m));
      const rep = (S.relines || []).filter(x => x.startsWith(m));
      const chg = (v, p, lowGood) => { const c = 100 * (v / p - 1); if (!isFinite(c)) return ""; const good = lowGood ? c <= 0 : c >= 0; return `<span class="delta ${good ? "good" : "bad"}">${c > 0 ? "+" : c < 0 ? "−" : ""}${Math.abs(c).toFixed(1)}%</span>`; };
      const row = (lab, v, p, f, lowGood = true) => `<tr><td>${lab}</td><td class="num">${f(v)}</td><td class="num">${p === null ? "" : f(p)}</td><td class="num">${p === null ? "" : chg(v, p, lowGood)}</td></tr>`;
      return `
      <div class="tryrow noprint"><label>${L("Month", "माह")} <select id="rM" class="sel">${months.map(x => `<option${x === m ? " selected" : ""}>${x}</option>`).reverse().join("")}</select></label><button class="btn primary" id="rPrint" type="button">${L("Print or save as PDF", "प्रिंट या PDF")}</button></div>
      <article class="panel report" id="report">
        <header><h2>${esc(S.name || L("Foundry", "फ़ाउंड्री"))}: ${L("energy and carbon report", "ऊर्जा और कार्बन रिपोर्ट")}, ${m}</h2><p class="note">${esc(S.place || "")} · ${S.crucibleKg} kg, ${S.furnaceKw} kW · ${esc(S.tariff.name)} · ${idx.length} ${L("operating days", "दिन")}, ${R.heats} ${L("heats", "हीट")}${st.sample ? ` · ${L("simulated sample data", "सिम्युलेटेड डेटा")}` : ""}</p></header>
        <div class="tablewrap"><table><thead><tr><th></th><th class="num">${m}</th><th class="num">${pm || ""}</th><th class="num">${L("Change", "बदलाव")}</th></tr></thead><tbody>
          ${row(L("Liquid metal, t", "लिक्विड मेटल, t"), R.t, PR && PR.t, v => d1(v), false)}
          ${row(L("Furnace energy, kWh/t", "kWh/t"), R.sec, PR && PR.sec, r0)}
          ${row(L("Furnace power cost, Rs/t", "Rs/t"), R.rsPerT, PR && PR.rsPerT, r0)}
          ${row(L("Average rate, Rs/kWh", "औसत दर"), R.rate, PR && PR.rate, v => d1(v, 2))}
          ${row(L("Units in peak hours, %", "पीक में यूनिट, %"), R.peakShare * 100, PR && PR.peakShare * 100, v => d1(v))}
          ${row(L("Scope 1 and 2, tCO2/t", "tCO2/t"), C.scope12PerT, PR ? E.carbon(a.P, S, pidx[0], pidx[pidx.length - 1]).scope12PerT : null, v => d1(v, 3))}
        </tbody></table></div>
        <h3>${L("Money left on the table this month", "इस माह बचाया जा सकने वाला पैसा")}</h3>
        ${levers.length ? `<ol class="acts">${levers.slice(0, 5).map(([l, v]) => `<li><span>${esc(l)}</span><b>${rs(v)}</b></li>`).join("")}</ol>` : `<p>${L("Nothing material.", "कुछ ख़ास नहीं।")}</p>`}
        <p class="note">${L("Energy above your safe floors (Setup), priced at each heat's own rate; peak hours at the gap to your cheapest band.", "सुरक्षित सीमा से ऊपर की खपत, हर हीट की दर पर।")}</p>
        <h3>${L("Equipment", "उपकरण")}</h3>
        <p>${alarms.length ? alarms.map(x => L(`Drift alarm on ${x.date} (heat ${x.heat_no ?? ""}): ${d1(x.unexplained)} kWh/t unexplained.`, `${x.date} को चेतावनी: ${d1(x.unexplained)} kWh/t।`)).join(" ") : L("No drift alarm this month.", "इस माह कोई चेतावनी नहीं।")} ${rep.length ? L(`Repair recorded: ${rep.join(", ")}.`, `मरम्मत: ${rep.join(", ")}।`) : ""}</p>
        <h3>${L("Verified savings to date", "अब तक प्रमाणित बचत")}</h3>
        <p>${a.MV.ok ? L(`IPMVP Option B since ${a.MV.baselineEnd}: ${r0(a.MV.saved)} kWh (${d1(a.MV.pct * 100)}%), 90% band ${r0(a.MV.low)} to ${r0(a.MV.high)} kWh, about ${rs(a.MV.rs)}.`, `${a.MV.baselineEnd} से: ${r0(a.MV.saved)} kWh, लगभग ${rs(a.MV.rs)}।`) : esc(a.MV.reason)}</p>
        <p class="note">${L("Generated by UrjaKhata from the furnace meter and heat log. Grid factor CEA v22.0; method notes in the repository's model card.", "UrjaKhata द्वारा भट्ठी मीटर और हीट लॉग से।")} ${new Date().toISOString().slice(0, 10)}</p>
      </article>`;
    },
    wire() {
      el("rM").onchange = e => { ui.month = e.target.value; render(); };
      el("rPrint").onclick = () => window.print();
    },
  };

  /* ---------- Setup ---------- */
  V.setup = {
    html(a) {
      const { esc } = ctx, S = st.setup, T = S.tariff, TS = E.tariffSummary(T);
      const n = (id, lab, v, attrs, hint) => `<label>${lab}<input id="${id}" type="number" ${attrs || ""} value="${esc(v)}">${hint ? `<small>${hint}</small>` : ""}</label>`;
      const tx = (id, lab, v) => `<label>${lab}<input id="${id}" type="text" maxlength="80" value="${esc(v || "")}"></label>`;
      const preset = Object.values(E.TARIFFS).find(p => p.id === T.id) ? T.id : "custom";
      return `
      <div class="grid g2">
        <div class="panel"><h2>${L("Plant", "प्लांट")}</h2><div class="form">
          ${tx("sName", L("Foundry name", "फ़ाउंड्री का नाम"), S.name)}${tx("sPlace", L("Town, state", "शहर, राज्य"), S.place)}
          ${n("sKw", L("Furnace rating, kW", "भट्ठी, kW"), S.furnaceKw, 'min="50" max="20000" step="10"')}${n("sKg", L("Crucible, kg", "क्रूसिबल, kg"), S.crucibleKg, 'min="50" max="20000" step="10"')}
          ${n("sTap", L("Target tap temperature, °C", "लक्ष्य तापमान, °C"), S.targetTapC, 'min="1250" max="1700" step="5"')}${n("sDays", L("Operating days a year", "साल में काम के दिन"), S.operatingDays, 'min="50" max="365" step="1"')}
          ${n("sC0", L("Crew starts, hour", "क्रू शुरू, घंटा"), S.crew[0], 'min="0" max="23" step="0.5"')}${n("sC1", L("Crew ends, hour", "क्रू ख़त्म, घंटा"), S.crew[1], 'min="1" max="24" step="0.5"')}
          ${n("sSh", L("Shift change, hour", "शिफ्ट बदलना, घंटा"), S.shifts[0][1], 'min="1" max="23" step="0.5"')}${n("sMax", L("Max heats a shift", "प्रति शिफ्ट अधिकतम हीट"), S.maxPerShift, 'min="1" max="20" step="1"')}
          ${n("sGap", L("Tap and recharge, min", "टैप और चार्ज, मिनट"), S.rechargeMin, 'min="0" max="90" step="1"', L("0 = learn from the log", "0 = लॉग से"))}${n("sRef", L("Drift reference, days", "संदर्भ दिन"), S.refDays, 'min="3" max="60" step="1"')}
        </div></div>
        <div class="panel"><h2>${L("Electricity tariff", "बिजली टैरिफ")}</h2>
          <label class="full">${L("Start from", "शुरुआत")} <select id="sPre" class="sel">${Object.values(E.TARIFFS).map(p => `<option value="${p.id}"${p.id === preset ? " selected" : ""}>${esc(p.name)}</option>`).join("")}<option value="custom"${preset === "custom" ? " selected" : ""}>${L("Custom (from my bill)", "अपना (बिल से)")}</option></select></label>
          <p class="note">${esc(T.source || L("Entered by the user.", "उपयोगकर्ता द्वारा।"))} ${T.status === "illustrative" ? `<span class="chip warn">${L("Illustrative", "उदाहरण")}</span>` : T.status === "sourced" ? `<span class="chip ok">${L("Sourced", "स्रोत सहित")}</span>` : ""}</p>
          <div class="form">
            ${n("tE", L("Energy charge, Rs/kWh", "ऊर्जा शुल्क, Rs/kWh"), T.energy, 'min="0" max="30" step="0.01"')}${n("tF", L("Fuel surcharge (FPPAS), Rs/kWh", "FPPAS, Rs/kWh"), T.fuel, 'min="0" max="10" step="0.01"')}
            ${n("tFv", L("Extra FPPAS, %", "अतिरिक्त FPPAS, %"), +(T.fuelVar * 100).toFixed(2), 'min="0" max="50" step="0.01"')}${n("tD", L("Electricity duty, %", "बिजली शुल्क, %"), +(T.duty * 100).toFixed(2), 'min="0" max="50" step="0.5"')}
          </div>
          <div class="tablewrap"><table class="wtab"><thead><tr><th>${L("From", "से")}</th><th>${L("To", "तक")}</th><th>${L("Change", "बदलाव")}</th><th>${L("Type", "प्रकार")}</th><th>${L("Label", "नाम")}</th><th></th></tr></thead><tbody>
            ${T.windows.map((w, i) => `<tr><td><input type="number" class="wv" data-i="${i}" data-k="start" min="0" max="24" step="0.5" value="${w.start}"></td><td><input type="number" class="wv" data-i="${i}" data-k="end" min="0" max="24" step="0.5" value="${w.end}"></td>
              <td><input type="number" class="wv" data-i="${i}" data-k="value" step="0.01" value="${w.value}"></td><td><select class="wv sel" data-i="${i}" data-k="kind"><option value="abs"${w.kind === "abs" ? " selected" : ""}>Rs/kWh</option><option value="pct"${w.kind === "pct" ? " selected" : ""}>${L("share", "हिस्सा")}</option></select></td>
              <td><select class="wv sel" data-i="${i}" data-k="label">${["peak", "solar", "night", "offpeak"].map(l => `<option${w.label === l ? " selected" : ""}>${l}</option>`).join("")}</select></td><td><button class="linkbtn" data-wdel="${i}" type="button">${L("Remove", "हटाएँ")}</button></td></tr>`).join("")}</tbody></table></div>
          <div class="tryrow"><button class="btn" id="tAdd" type="button">${L("Add a time-of-day window", "समय खिड़की जोड़ें")}</button></div>
          <div class="hrates" role="table" aria-label="Effective rate by hour">${TS.hourly.map((v, h) => `<div class="b-${esc(E.bandAt(T, h + 0.5))}" role="cell"><span>${String(h).padStart(2, "0")}:00</span><b>${v.toFixed(2)}</b></div>`).join("")}</div>
          <p class="note">${L("Effective rate per kWh, hour by hour: ((energy × (1 + share) + FPPAS) × (1 + extra FPPAS %) + Rs/kWh change) × (1 + duty). Demand charges do not depend on melt timing and are left out.", "प्रति घंटा प्रभावी दर।")}</p></div>
      </div>
      <div class="grid g2">
        <div class="panel"><h2>${L("Safe floors for advice", "सलाह की सुरक्षित सीमा")}</h2><div class="form">
          ${n("lH", L("Holding, min", "होल्डिंग, मिनट"), S.limits.hold_min, 'min="0" max="30" step="1"')}${n("lS", L("Superheat above target, °C", "लक्ष्य से ऊपर, °C"), S.limits.superheat_c, 'min="0" max="60" step="1"')}
          ${n("lG", L("Slag, %", "स्लैग, %"), S.limits.slag_pct, 'min="0" max="10" step="0.1"')}${n("lL", L("Lid open, % of melt", "ढक्कन, %"), +(S.limits.lid_open * 100).toFixed(0), 'min="0" max="100" step="5"')}</div>
          <p class="note">${L("Advice never goes below these. Your metallurgist sets them for the grades you pour.", "सलाह इनसे नीचे नहीं जाती।")}</p></div>
        <div class="panel"><h2>${L("Carbon and money", "कार्बन और पैसा")}</h2><div class="form">
          ${n("cG", L("Grid factor, tCO2/MWh", "ग्रिड फ़ैक्टर"), S.gridEf, 'min="0" max="2" step="0.001"', "CEA v22.0: 0.675")}${n("cP", L("Pig iron, tCO2/t", "पिग आयरन, tCO2/t"), S.pigIronEf, 'min="0" max="5" step="0.01"', L("Supplier value or EU default", "सप्लायर मान"))}
          ${n("cL", L("LPG, kg per tonne", "LPG, kg/t"), S.lpgKgT, 'min="0" max="50" step="0.1"')}${n("cK", L("Kit cost, Rs", "किट, Rs"), S.kitRs, 'min="0" step="1000"')}
          ${n("cS", L("Subscription, Rs a month", "सब्सक्रिप्शन, Rs/माह"), S.subscriptionRsMonth, 'min="0" step="100"')}${n("cB", L("M&V baseline, days", "M&V आधार, दिन"), S.baselineDays, 'min="7" max="365" step="1"')}</div></div>
      </div>
      <div class="tryrow"><button class="btn primary" id="sSave" type="button">${L("Save setup", "सेटअप सेव करें")}</button></div>
      <div class="panel"><h2>${L("Your data", "आपका डेटा")}</h2>
        <p>${L("The setup and heat log are saved in this browser only. Download a backup to move them to another computer or phone, or to keep them safe.", "डेटा केवल इसी ब्राउज़र में है। बैकअप डाउनलोड करें।")}</p>
        <div class="tryrow"><button class="btn" id="bDown" type="button">${L("Download backup", "बैकअप डाउनलोड")}</button><label class="btn" for="bUp">${L("Restore a backup", "बैकअप वापस लाएँ")}</label><input type="file" id="bUp" accept=".json,application/json" hidden>
          <button class="btn" id="bSample" type="button">${L("Load the sample foundry", "नमूना फ़ाउंड्री")}</button>
          <button class="btn danger" id="bClear" type="button">${ui.clear ? L("Click again to delete everything", "सब हटाने के लिए फिर क्लिक करें") : L("Delete all data", "सारा डेटा हटाएँ")}</button></div></div>`;
    },
    wire() {
      const S = st.setup, v = id => el(id).value, nv = (id, d) => { const x = parseFloat(v(id)); return isFinite(x) ? x : d; };
      const collect = () => {
        S.name = v("sName").trim(); S.place = v("sPlace").trim();
        S.furnaceKw = nv("sKw", S.furnaceKw); S.crucibleKg = nv("sKg", S.crucibleKg); S.targetTapC = nv("sTap", S.targetTapC); S.operatingDays = nv("sDays", S.operatingDays);
        const c0 = nv("sC0", 6), c1 = nv("sC1", 23), sh = Math.min(c1, Math.max(c0, nv("sSh", 14)));
        S.crew = [c0, Math.max(c0 + 1, c1)]; S.shifts = [[S.crew[0], sh], [sh, S.crew[1]]]; S.maxPerShift = nv("sMax", 7); S.rechargeMin = nv("sGap", 0); S.refDays = nv("sRef", 15);
        S.tariff.energy = nv("tE", 0); S.tariff.fuel = nv("tF", 0); S.tariff.fuelVar = nv("tFv", 0) / 100; S.tariff.duty = nv("tD", 0) / 100;
        S.limits = { hold_min: nv("lH", 5), superheat_c: nv("lS", 10), slag_pct: nv("lG", 1.8), lid_open: nv("lL", 5) / 100 };
        S.gridEf = nv("cG", 0.675); S.pigIronEf = nv("cP", 2.53); S.lpgKgT = nv("cL", 3); S.kitRs = nv("cK", 155000); S.subscriptionRsMonth = nv("cS", 2000); S.baselineDays = nv("cB", 28);
      };
      const markCustom = () => { const p = E.TARIFFS[S.tariff.id]; if (p && JSON.stringify({ ...p }) !== JSON.stringify(S.tariff)) { S.tariff.id = "custom"; S.tariff.status = "user"; S.tariff.name = L("Custom tariff (from my bill)", "अपना टैरिफ"); S.tariff.source = ""; } };
      el("sPre").onchange = e => { collect(); if (E.TARIFFS[e.target.value]) S.tariff = JSON.parse(JSON.stringify(E.TARIFFS[e.target.value])); else markCustom(); save(); render(); };
      document.querySelectorAll(".wv").forEach(x => x.onchange = () => { collect(); const w = S.tariff.windows[+x.dataset.i]; w[x.dataset.k] = x.dataset.k === "kind" || x.dataset.k === "label" ? x.value : +x.value; markCustom(); save(); render(); });
      document.querySelectorAll("[data-wdel]").forEach(b => b.onclick = () => { collect(); S.tariff.windows.splice(+b.dataset.wdel, 1); markCustom(); save(); render(); });
      el("tAdd").onclick = () => { collect(); S.tariff.windows.push({ start: 18, end: 22, value: 0.5, kind: "abs", label: "peak" }); markCustom(); save(); render(); };
      ["tE", "tF", "tFv", "tD"].forEach(id => { el(id).onchange = () => { collect(); markCustom(); save(); render(); }; });
      el("sSave").onclick = () => { collect(); markCustom(); ui.whatif = {}; save(L("Setup saved. Every result has been recomputed.", "सेटअप सेव हुआ।")); render(); };
      el("bDown").onclick = () => blob(`urjakhata-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ app: "UrjaKhata", v: 1, ...st }, null, 1), "application/json");
      el("bUp").onchange = e => {
        const f = e.target.files[0]; if (!f) return; const rd = new FileReader();
        rd.onload = () => { try { const j = JSON.parse(String(rd.result)); if (j.app !== "UrjaKhata" || !j.setup || !Array.isArray(j.heats)) throw new Error("bad"); const d = E.defaultSetup();
          st = { setup: { ...d, ...j.setup, limits: { ...d.limits, ...(j.setup.limits || {}) } }, heats: j.heats.map(E.cleanHeat).filter(h => !h.error), sample: !!j.sample, savedAt: null }; ui.day = null; ui.heat = null;
          save(L(`Backup restored: ${st.heats.length} heats.`, `बैकअप वापस आया: ${st.heats.length} हीट।`)); } catch (err) { say(L("That file is not an UrjaKhata backup.", "यह UrjaKhata बैकअप नहीं है।"), true); } render(); };
        rd.readAsText(f);
      };
      el("bSample").onclick = loadSample;
      el("bClear").onclick = () => { if (!ui.clear) { ui.clear = true; render(); return; } ui.clear = false; st = fresh(); try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ } dirty = true; say(L("All data deleted from this browser.", "सारा डेटा हटाया गया।")); render(); };
    },
  };

  window.UK_PLANT = function (c, s) { ctx = c; sub = SUBS.some(x => x[0] === s) ? s : "today"; if (sub !== "setup") ui.clear = false; render(); };
  window.UK_PLANT_CLEAN = clean;
  window.UK_PLANT_SAMPLE = function () { if (!st.sample || !st.heats.length) loadSample(); else render(); };
})();
