/* Scroll > film time, captions, the monitor's screens, the bill chart and the closing shot. */
(function () {
  "use strict";
  const $ = id => document.getElementById(id), cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), sm = (v, a, b) => { const k = cl((v - a) / (b - a)); return k * k * (3 - 2 * k); }, mix = (a, b, k) => a + (b - a) * k;
  const T = window.Film ? Film.T : { end: 15, screen: 8.9, chap: 9.1, chapLen: .75, box: 5.1 };

  /* ---------- content ---------- */
  const CAPS = [
    [-1, .75, "The energy and carbon ledger for small foundries", "An iron foundry melts all day and gets one power bill a month."],
    [1.15, 2.2, "Nobody can say <em>which melt</em> cost what", "Walk in with the night shift."],
    [2.6, 3.75, "Each heat takes about 300 kWh", "Half a tonne of iron, melted and poured. This foundry does ten a day."],
    [3.95, 4.85, "So <em>follow the power</em>", "The furnace cable runs along the wall to one grey box."],
    [5.05, 6.6, "UrjaKhata Box", "Three Schneider Electric meters and one gateway in a 500 × 400 mm panel. It only reads; it never switches the plant. Concept design."],
    [7.3, 8.55, "By morning, <em>the night is a ledger</em>", "The readings reach the office before the owner does."]];
  const PLACES = [[0, "The gate"], [2.1, "Melt floor"], [4.3, "Panel wall"], [7.6, "Office"]];
  const CH = [
    ["today", "Morning briefing", "Yesterday's energy per tonne and the three actions worth the most money, in English or Hindi, ready for WhatsApp.", "Rs 1,001 found in one day"],
    ["why", "Why a heat cost more", "Every heat is split into holding time, superheat, slag, lid and cold start. The parts add up to the total.", "901 heats explained"],
    ["plan", "Tomorrow's melt plan", "The cheapest start times inside the crew's hours, on the Time-of-Day tariff.", "Rs 1.89 lakh a year from timing"],
    ["savings", "Savings a banker accepts", "Measured on the furnace meter with IPMVP Option B, uncertainty included.", "11,606 kWh in 62 days"],
    ["carbon", "Carbon data for buyers", "Scope 1 and 2 for each tonne melted, with a supplier file and a CBAM-style data sheet.", "0.430 tCO2 a tonne"],
    ["report", "The monthly report", "Energy, cost, peak hours and the money still on the table, on one page.", "Peak-hour units down 48.5%"]];
  const SPEC = [
    ["Furnace meter", "EasyLogic PM2230", "Class 0.5S, harmonics to the 31st, on the 415 V feed ahead of the converter"],
    ["Incomer and compressor", "2 × EasyLogic PM2220", "Class 1, harmonics to the 15th"],
    ["Current transformers", "9, with shorting terminals", "1000/5 A on the furnace, which draws about 800 A at full power"],
    ["Gateway", "Panel Server PAS600", "Reads the meters over RS-485 Modbus and publishes CSV or JSON over HTTPS"],
    ["Uplink", "4G router", "Outbound only, no open ports, external antenna for steel sheds"],
    ["Enclosure", "500 × 400 × 200 mm", "Powder-coated sheet steel, RAL 7035, IP54 target, cables enter from below"],
    ["Known limit", "24-pulse IGBT furnaces", "Some harmonics sit above the 31st: energy stays valid, distortion is indicative"]];
  const TITLE = $("headline").innerHTML;

  $("cap").innerHTML = CAPS.map(c => `<div><h2>${c[2]}</h2><p>${c[3]}</p></div>`).join("");
  const LOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path class="sh" d="M8 11V7.5a4 4 0 0 1 8 0V11"/><rect x="5" y="11" width="14" height="10" rx="2" fill="currentColor"/></svg>';
  $("locks").innerHTML = CH.map(c => `<li>${LOCK}<span>${c[1]}</span></li>`).join("");
  $("chapText").innerHTML = CH.map(c => `<p>${c[2]}<b>${c[3]}</b></p>`).join("");
  $("reel").innerHTML = CH.map((c, i) => `<img src="tour/img/${c[0]}.jpg" alt="" style="top:${i * 800}px" decoding="async">`).join("") + `<div class="pg" style="top:4800px"><div class="headline" style="position:static;transform:none">${TITLE.replace(/ id="[^"]*"/g, "")}</div></div>`;
  $("rows").innerHTML = SPEC.map(r => `<div><b>${r[0]}</b><strong>${r[1]}</strong><span>${r[2]}</span></div>`).join("");
  $("static").innerHTML = [["still-gate", CAPS[0]], ["still-melt", CAPS[2]], ["still-box", CAPS[4]], ["still-office", CAPS[5]]].map(([f, c]) => `<figure><img src="tour/img/${f}.jpg" alt="" loading="lazy"><h2>${c[2]}</h2><p>${c[3]}</p></figure>`).join("") + CH.map(c => `<figure><img src="tour/img/${c[0]}.jpg" alt="${c[1]} screen" loading="lazy"><h2>${c[1]}</h2><p>${c[2]} ${c[3]}.</p></figure>`).join("");

  const caps = [...$("cap").children], locks = [...$("locks").children], texts = [...$("chapText").children], reel = $("reel"), scr = $("screen"), head = $("headline"), wire0 = $("wire0"), numbers = $("numbers"), after = $("after"), rail = $("rail").firstElementChild;

  /* ---------- the bill chart: every bar is one heat and keeps its identity throughout ---------- */
  const NOV = HEATS.nov, DAY = HEATS.daily, N = NOV.length, cvs = $("chart"), g = cvs.getContext("2d");
  const STEPS = [
    [.95, 1.5, "November's furnace power: <b>Rs 6.79 lakh</b>. One number, no reasons."],
    [1.85, 2.5, "UrjaKhata sees <b>290 heats</b> in it, and the energy each tonne took."],
    [2.8, 3.45, "<b>29 heats</b> started in peak hours, when a unit costs the most."],
    [3.75, 4.35, "The tall ones are cold starts: the first heat of the day takes <b>about 110 kWh a tonne more</b>."],
    [4.75, 7, "Act on it, and energy per tonne falls from <b>650 to about 610 kWh</b>."]];
  $("steps").innerHTML = STEPS.map(s => `<p>${s[2]}</p>`).join(""); const stepEls = [...$("steps").children];
  let W, H, VH, w2, h2, cdpr, area = {};
  const rgb = (a, b, k) => `rgb(${a.map((v, i) => Math.round(mix(v, b[i], k))).join(",")})`, OR = [242, 89, 13], GY = [176, 183, 178], INK = [48, 56, 60];
  function chart(q) {
    g.setTransform(cdpr, 0, 0, cdpr, 0, 0); g.clearRect(0, 0, W, H); if (q < .3) return;
    const { x0, x1, y0, y1 } = area, bw = (x1 - x0) / N, hb = (y1 - y0) * .62;
    const wr = area.wire, a = sm(q, .3, 1.05), split = sm(q, 1.45, 2.05), pk = sm(q, 2.5, 2.9) * (1 - sm(q, 3.35, 3.75)), cold = sm(q, 3.4, 3.8) * (1 - sm(q, 4.2, 4.6)), day = sm(q, 4.25, 5.05);
    // bill block grows out of the orange line under the title
    const bx = mix(wr.x, x0, a), bwid = mix(wr.w, x1 - x0, a), by = mix(wr.y, y1 - hb, a), bh = mix(wr.h, hb, a);
    const Y = v => mix(y1, y0, v / 760), dy = v => mix(y1, y0, (v - 570) / 120);
    if (split <= 0) { g.fillStyle = rgb(OR, OR, 0); g.fillRect(bx, by, bwid, bh); if (a > .75) { g.globalAlpha = sm(a, .75, 1); g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = `750 ${Math.min(130, W * .11)}px Archivo, Arial`; g.fillText("Rs 6.79 lakh", W / 2, by + bh / 2); g.globalAlpha = 1; } return; }
    const gap = bw * .28 * split;
    for (let i = 0; i < N; i++) {
      const [v, b, first] = NOV[i], loc = sm(split, (i / N) * .45, (i / N) * .45 + .55), top = mix(y1 - hb, Y(v), loc);
      let c = [mix(OR[0], GY[0], loc), mix(OR[1], GY[1], loc), mix(OR[2], GY[2], loc)]; const hot = Math.max(pk * (b === 1 ? 1 : 0), cold * first); c = c.map((k, j) => mix(k, OR[j], hot));
      let x = x0 + i * bw, w = Math.max(.7, bw - gap), t = top, h = y1 - top;
      if (day > 0) { const di = Math.floor(i / N * 90), px = mix(x0, x1, di / 89), py = dy(DAY[di]), r = Math.max(2, Math.min(4, W / 400)); x = mix(x, px - r, day); w = mix(w, 2 * r, day); t = mix(t, py - r, day); h = mix(h, 2 * r, day); c = c.map((k, j) => mix(k, INK[j], day)); }
      g.fillStyle = `rgb(${c.map(Math.round).join(",")})`; g.fillRect(x, t, w, h);
    }
    if (split < .5) { g.globalAlpha = 1 - split * 2; g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = `750 ${Math.min(130, W * .11)}px Archivo, Arial`; g.fillText("Rs 6.79 lakh", W / 2, y1 - hb / 2); g.globalAlpha = 1; }
    const lab = (s, x, y, al, c = "#5d6468", wt = 500) => { g.fillStyle = c; g.textAlign = al; g.textBaseline = "alphabetic"; g.font = `${wt} ${W < 700 ? 13 : 15}px Archivo, Arial`; g.fillText(s, x, y); };
    const ba = split * (1 - day); if (ba > .02) { g.globalAlpha = ba; g.fillStyle = "#15181a"; g.fillRect(x0, y1, x1 - x0, 1.5); lab("1 November", x0, y1 + 22, "left"); lab("29 November", x1, y1 + 22, "right"); if (cold > .1) { g.globalAlpha = cold; lab("Cold starts: 713 kWh a tonne", x0, Y(748) - 8, "left", "#c8430a", 650); lab("Other heats: 600", x1, Y(748) - 8, "right", "#15181a", 650); } g.globalAlpha = 1; }
    if (day > .55) {
      const k = sm(q, 4.75, 5.35), n = k * 89; g.globalAlpha = sm(day, .55, 1); g.setLineDash([5, 6]); g.strokeStyle = "#8b9296"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x0, dy(650)); g.lineTo(x1, dy(650)); g.stroke(); g.setLineDash([]);
      lab("Before: 650 kWh a tonne", x1, dy(650) - 10, "right"); lab("1 September", x0, y1 + 22, "left"); lab("29 November", x1, y1 + 22, "right");
      g.strokeStyle = "#f2590d"; g.lineWidth = W < 700 ? 2.5 : 3.5; g.lineJoin = "round"; g.beginPath(); let lx = 0, ly = 0;
      // seven-day average, so the trend reads through the daily noise
      const avg = i => { let s = 0, c = 0; for (let j = Math.max(0, i - 3); j <= Math.min(89, i + 3); j++) { s += DAY[j]; c++; } return s / c; };
      for (let i = 0; i <= n; i += .5) { const f = Math.floor(i), v = mix(avg(f), avg(Math.min(89, f + 1)), i - f); lx = mix(x0, x1, i / 89); ly = dy(v); i ? g.lineTo(lx, ly) : g.moveTo(lx, ly); } const down = sm(q, 5.3, 5.5); if (down > 0) { g.lineTo(x1, ly); g.lineTo(x1, mix(ly, H, down)); } g.stroke();
      if (k > .35) { g.globalAlpha = sm(k, .35, .5); const ax = mix(x0, x1, 28 / 89); g.fillStyle = "#15181a"; g.fillRect(ax, dy(684), 1.5, dy(655) - dy(684)); lab("Owner starts acting", ax + 8, dy(684) + 12, "left", "#15181a", 650); if (k > .72) { g.globalAlpha = sm(k, .72, .85); lab(W < 700 ? "Wear flagged" : "Furnace wear flagged, then repaired", mix(x0, x1, 60 / 89), dy(662), "center", "#15181a", 650); } }
      g.globalAlpha = 1;
    }
  }

  /* ---------- layout ---------- */
  function size(force) {
    if (!force && innerWidth === W && Math.abs(innerHeight - H) < 120) return; // ignore a phone's address bar sliding away
    W = innerWidth; H = innerHeight; VH = H; document.documentElement.style.setProperty("--vh", H / 100 + "px");
    const ts = Math.min(92, W * (W < 700 ? .098 : .066)), tw = Math.min(W - 36, ts * 11.5), k = Math.max(W, H * 1.6) * 1.03 / 1280, rs = document.documentElement.style;
    const ps = Math.max(17, ts * .32); rs.setProperty("--ps", ps + "px"); reel.style.setProperty("--ps", ps / k + "px"); rs.setProperty("--ts", ts + "px"); rs.setProperty("--tw", tw + "px"); reel.style.setProperty("--ts", ts / k + "px"); reel.style.setProperty("--tw", tw / k + "px");
    const gut = Math.max(W * .05, 18), topY = 84, ks = W < 700 ? .72 : .56; area = { x0: gut, x1: W - gut, y0: H * (W < 700 ? .42 : .36), y1: H - (W < 700 ? 108 : 78) };
    head.style.transform = "translate(-50%,-50%)"; const r = wire0.getBoundingClientRect(), p = $("pin").getBoundingClientRect(); area.wire = { x: r.left, y: r.top - p.top, w: r.width, h: r.height }; const hr = head.getBoundingClientRect(); area.hTop = hr.top - p.top; area.ks = ks; area.topY = topY;
    const h2h = head.querySelector("h2").offsetHeight; rs.setProperty("--sy", topY + h2h * ks + 18 + "px");
    cdpr = Math.min(devicePixelRatio || 1, 2); cvs.width = W * cdpr; cvs.height = H * cdpr;
    if (ok) Film.resize();
    $("box").style.top = 6.12 * VH + "px"; $("ledger").style.top = (T.chap + .3) * VH + "px";
  }

  /* ---------- labels on the open box ---------- */
  let labEls = [];
  function makeLabels() { labEls = Film.labels().map(l => { const d = document.createElement("div"); d.innerHTML = `<i></i><u></u><p><b>${l.t}</b><span>${l.s}</span></p>`; $("labels").append(d); return { d, l, i: d.children[0], p: d.children[2] }; }); }
  function placeLabels(e) {
    const k = sm(e, .55, 1); labEls.forEach(({ d, l, i, p }, n) => {
      const a = sm(k, n * .08, .6 + n * .08); d.style.opacity = a; if (a <= 0) return; const [x, y] = Film.labelPos(l), len = (W < 700 ? 26 : 88) * a, dx = l.sx * len, dy = l.sy * len * (W < 700 ? 1.2 : .6);
      d.style.transform = `translate(${x}px,${y}px)`; i.style.width = Math.hypot(dx, dy) + "px"; i.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`; p.style.top = dy + (l.sy < 0 ? -30 : l.sy ? -8 : -10) + "px"; p.style.left = l.sx > 0 ? dx + 8 + "px" : "auto"; p.style.right = l.sx > 0 ? "auto" : -dx + 8 + "px"; p.style.textAlign = l.sx > 0 ? "left" : "right"; const pw = p.offsetWidth, edge = l.sx > 0 ? x + dx + 8 + pw - (W - 8) : 8 - (x + dx - 8 - pw); p.style.transform = edge > 0 ? `translateX(${-l.sx * edge}px)` : "";
    });
  }

  /* ---------- one frame ---------- */
  let last = -1, lastDay = null, shown = {};
  const set = (el, k, v) => { const id = (el.id || el.dataset.n || (el.dataset.n = Math.random())) + k; if (shown[id] !== v) { shown[id] = v; el.style[k] = v; } };
  function film(t, now, outro) {
    Film.render(t, now, outro); const vis = !outro;
    caps.forEach((c, i) => { const [a, b] = CAPS[i], o = vis ? sm(t, a, a + .3) * (1 - sm(t, b, b + .25)) : 0; set(c, "opacity", o.toFixed(3)); set(c, "transform", `translateY(${((1 - sm(t, a, a + .3)) * 34 - sm(t, b, b + .25) * 34).toFixed(1)}px)`); });
    set($("cue"), "opacity", vis ? (1 - sm(t, .1, .5)).toFixed(2) : "0"); set($("clock"), "opacity", vis ? (1 - sm(t, 8.5, 8.9)).toFixed(2) : "0");
    const min = Math.round(cl(t / 8.4) * 540 / 5) * 5, h = (22 + Math.floor(min / 60)) % 24, tx = `${String(h).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`; if ($("ctime").textContent !== tx) $("ctime").textContent = tx;
    let pl = PLACES[0][1]; PLACES.forEach(p => { if (t >= p[0]) pl = p[1]; }); if ($("cplace").textContent !== pl) $("cplace").textContent = pl;
    $("hud").style.setProperty("--shade", vis ? (W < 860 ? 1 - sm(t, 13.6, 13.9) : 1 - sm(t, 8.5, 8.9)).toFixed(2) : 0);
    placeLabels(vis ? Film.explode() : 0);
    // the monitor
    const on = vis && t >= T.screen; set(scr, "visibility", on ? "visible" : "hidden");
    const ca = vis ? sm(t, 8.85, 9.15) * (1 - sm(t, 13.55, 13.8)) : 0; set($("chap"), "opacity", ca.toFixed(3));
    if (on) {
      const r = Film.rect(); scr.style.transform = `translate(${r.x}px,${r.y}px) scale(${r.w / 1280})`;
      const c = Math.max(0, (t - T.chap - .15) / T.chapLen), i = Math.min(5, Math.floor(c)), pos = Math.min(6, i + sm(c - i, .68, 1)); reel.style.transform = `translate3d(0,${-pos * 800}px,0)`;
      const act = Math.min(5, Math.round(pos)); locks.forEach((l, n) => { const cn = n < act ? "done" : n === act ? "on" : ""; if (l.className !== cn) l.className = cn; }); texts.forEach((p, n) => { const d = n === 5 ? Math.min(0, pos - 5) : pos - n; set(p, "opacity", cl(1 - Math.abs(d) * 2.4).toFixed(3)); set(p, "transform", `translateY(${(-d * 26).toFixed(1)}px)`); });
    }
  }
  function page(y) {
    const s0 = ok ? T.end * VH : numbers.offsetTop, q = ok ? (y - s0) / VH : 5.5; numbers.classList.toggle("in", !ok || y >= s0 - 1);
    if (q >= 0 && q < 7) {
      const k = sm(q, .25, 1), sc = mix(1, area.ks, k); head.style.transform = `translate(-50%,${mix(area.hTop, area.topY, k) - H / 2}px) scale(${sc})`; wire0.style.opacity = q < .3 ? 1 : 0; const sub = head.querySelector("p"); sub.style.opacity = 1 - sm(q, .2, .55);
      stepEls.forEach((p, i) => { const [a, b] = STEPS[i], o = sm(q, a, a + .22) * (1 - sm(q, b, b + .2)); p.style.opacity = o; p.style.transform = `translate(-50%,${(1 - sm(q, a, a + .22)) * 18 - sm(q, b, b + .2) * 18}px)`; }); chart(q);
    }
    const ar = after.getBoundingClientRect(); if (ar.top < H && ar.bottom > 0) rail.style.transform = `scaleY(${ok ? cl((H * .72 - ar.top + 0) / ar.height + sm(ar.bottom, H * 1.2, H * .75) * .3) : 1})`;
    if (ar.top < H && ar.top > H * .7 && ok) rail.style.transform = `scaleY(${cl((H - ar.top) / ar.height)})`;
    const o = $("outro").getBoundingClientRect(), light = (y >= s0 - (ok ? .5 * VH : 60) && o.top > 50); const st = light ? "day" : ok && o.top <= 50 ? "ink" : ""; if (st !== lastDay) { lastDay = st; $("nav").className = "top " + st; } const fade = ok && !light && y < s0 ? 1 - sm(y / VH, 13.65, 13.9) : 1; set($("nav"), "opacity", fade.toFixed(2)); set($("nav"), "visibility", fade > .02 ? "visible" : "hidden"); $("hud").style.setProperty("--top", fade.toFixed(2));
    return { s0, o };
  }
  // drop resolution before dropping frames
  let ema = 12, cnt = 0, q0 = 0;
  function guard(dt) { if (dt > 200) return; ema += (dt - ema) * .06; if (++cnt < 50) return; if (ema > 21) { const n = Film.quality((q0 || Film.quality(9)) * .82); if (n !== q0) { q0 = n; cnt = 0; ema = 14; } } }

  let ok = !!window.Film && !matchMedia("(prefers-reduced-motion: reduce)").matches && !/[?&]still/.test(location.search), lenis = null, prev = 0;
  if (ok) { try { Film.init($("gl")); } catch (e) { ok = false; console.warn("3D unavailable, showing stills", e); } }
  if (!ok) { document.documentElement.classList.add("still"); $("static").hidden = false; }
  function frame(now) {
    if (lenis) lenis.raf(now); const y = scrollY, dt = now - prev; prev = now; const { s0, o } = page(y);
    if (ok) {
      const inFilm = y < s0 - 1, inEnd = o.top < H; set($("hud"), "visibility", inFilm ? "visible" : "hidden");
      if (inFilm) { film(cl(y / VH, 0, T.end), now, 0); guard(dt); } else if (inEnd) film(0, now, cl(.02 + (H - o.top) / (o.height))); else if (last !== 2) { last = 2; }
    }
    requestAnimationFrame(frame);
  }
  const start = () => {
    size(true); addEventListener("resize", () => size());
    if (ok) { makeLabels(); Film.warm(); if (window.Lenis) { lenis = new Lenis({ lerp: .085, wheelMultiplier: .9, anchors: false }); document.querySelectorAll('a[href^="#"]').forEach(a => a.addEventListener("click", e => { const d = document.querySelector(a.getAttribute("href")); if (d) { e.preventDefault(); lenis.scrollTo(d, { duration: 2.2, offset: a.hash === "#specs" ? -10 : 0 }); } })); } film(cl(scrollY / VH, 0, T.end), performance.now(), 0); $("gl").classList.add("on"); }
    window.UK_READY = true; requestAnimationFrame(frame);
  };
  (document.fonts ? Promise.race([Promise.all([document.fonts.load('800 40px Archivo'), document.fonts.load('italic 400 40px "Instrument Serif"')]), new Promise(r => setTimeout(r, 2500))]) : Promise.resolve()).then(start, start);
})();
