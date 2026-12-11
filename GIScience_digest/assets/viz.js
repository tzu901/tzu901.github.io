/* GIScience Digest & PhD Watch: optional visuals and motion (window.Viz).
   viz.js loads its own libraries from the CDN, so page content never waits on them:
   Viz.ready() settles once d3 + topojson have loaded or failed (8 s cap), and Viz.motionReady()
   does the same for gsap + ScrollTrigger + lenis. Under prefers-reduced-motion the motion
   libraries are never requested and motionReady() is false at once.
   app.js renders plain HTML first, then hands the empty slots to hero / countdown / timeline /
   fieldMap, and the rendered view to motion(). Each returns a cleanup that app.js runs before the
   next render. Without d3 they draw nothing; without gsap there is no motion and nothing is hidden.
   Colours come only from CSS classes and tokens, so an appearance switch needs no redraw.
   UI words come from app.js vizLabels(); data text only ever goes in through textContent. */
(function () {
  "use strict";

  const V = (window.Viz = window.Viz || {});
  const noop = () => {};
  const has = () => !!window.d3;
  const list = (x) => (Array.isArray(x) ? x : []);
  const pad2 = (n) => String(n).padStart(2, "0");
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const call = (fn, arg) => (typeof fn === "function" ? fn(arg) : "");
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const day = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const addDays = (dt, n) => new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + n);
  const safeUrl = (u) => (typeof u === "string" && /^https?:\/\//i.test(u.trim()) ? u.trim() : "");

  /* ---------- library loader ---------- */
  const CDN = "https://cdn.jsdelivr.net/npm/";
  const LIB_TIMEOUT = 8000;
  const scripts = new Map(); // src -> Promise<boolean>, one <script> per URL
  function load(src, global) {
    if (window[global]) return Promise.resolve(true);
    if (!scripts.has(src)) {
      scripts.set(src, new Promise((resolve) => {
        try {
          const s = document.createElement("script");
          s.async = true;
          s.onload = () => resolve(!!window[global]);
          s.onerror = () => resolve(false);
          s.src = src;
          (document.head || document.documentElement).appendChild(s);
        } catch (err) { resolve(false); }
      }));
    }
    return scripts.get(src);
  }
  // Settles when every load has settled, or after LIB_TIMEOUT, so it never stays pending.
  function settle(loads, ok) {
    return new Promise((resolve) => {
      let timer = 0;
      const done = () => { clearTimeout(timer); resolve(ok()); };
      timer = setTimeout(done, LIB_TIMEOUT);
      Promise.all(loads).then(done, done);
    });
  }
  const vizLibs = settle([
    load(CDN + "d3@7.9.0/dist/d3.min.js", "d3"),
    load(CDN + "topojson-client@3.1.0/dist/topojson-client.min.js", "topojson"),
  ], () => has() && !!window.topojson);
  const REDUCE = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
  const reduced = () => !!(REDUCE && REDUCE.matches);
  const motionLibs = reduced() ? Promise.resolve(false) : settle([
    load(CDN + "gsap@3.13.0/dist/gsap.min.js", "gsap")
      .then((ok) => ok && load(CDN + "gsap@3.13.0/dist/ScrollTrigger.min.js", "ScrollTrigger")),
    load(CDN + "lenis@1.1.20/dist/lenis.min.js", "Lenis"),
  ], () => !!(window.gsap && window.ScrollTrigger && window.Lenis));
  V.ready = () => vizLibs;             // resolves true when d3 and topojson are both present
  V.motionReady = () => motionLibs;    // resolves true when gsap, ScrollTrigger and Lenis are present

  /* ---------- shared helpers ---------- */
  // A visual drew into the page after render (contours drawn, timeline drawn, map un-hidden).
  // The motion section listens: it refreshes ScrollTrigger and reveals visuals that drew late.
  function notify() {
    try { document.dispatchEvent(new CustomEvent("viz:layout")); } catch (err) { /* no CustomEvent */ }
  }

  // Calls fn once el's size has settled (150 ms debounce). Returns the cleanup.
  function onResize(el, fn) {
    let timer = 0;
    const later = () => { clearTimeout(timer); timer = setTimeout(fn, 150); };
    if (typeof ResizeObserver === "function") {
      const ro = new ResizeObserver(later);
      ro.observe(el);
      return () => { clearTimeout(timer); ro.disconnect(); };
    }
    window.addEventListener("resize", later);
    return () => { clearTimeout(timer); window.removeEventListener("resize", later); };
  }

  const NS = "http://www.w3.org/2000/svg";
  function svg(tag, attrs, parent) {
    const n = document.createElementNS(NS, tag);
    if (attrs) Object.keys(attrs).forEach((k) => { if (attrs[k] != null) n.setAttribute(k, attrs[k]); });
    if (parent) parent.appendChild(n);
    return n;
  }
  const html = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  /* ---------- hero: synthetic terrain, contours, crosshair readout ---------- */
  const NX = 150, NY = 90;
  // [x, y, spread, height] in unit coordinates
  const BUMPS = [[0.72, 0.32, 0.16, 1], [0.52, 0.58, 0.22, 0.8], [0.86, 0.72, 0.12, 0.55],
    [0.25, 0.3, 0.2, 0.45], [0.38, 0.82, 0.14, 0.35], [0.66, 0.12, 0.1, 0.5]];
  const LON = [119.3, 122.7], LAT = [21.7, 25.6]; // decorative readout extent, around Taiwan
  const SUMMIT_M = 3952;                            // the field's highest point reads as Yushan, Taiwan's summit
  let terrain = null; // the grid never changes, so the field and its contours are computed once

  function getTerrain() {
    if (terrain) return terrain;
    const field = new Float64Array(NX * NY);
    for (let j = 0; j < NY; j++) {
      for (let i = 0; i < NX; i++) {
        const x = i / NX, y = j / NY;
        let v = 0;
        for (const [cx, cy, s, h] of BUMPS) v += h * Math.exp(-((x - cx) ** 2 + ((y - cy) * 0.62) ** 2) / (2 * s * s));
        field[j * NX + i] = v + 0.05 * Math.sin(x * 23 + y * 7) + 0.035 * Math.cos(y * 29 - x * 11);
      }
    }
    const levels = d3.contours().size([NX, NY]).thresholds(d3.range(0.05, 1.25, 0.045))(field)
      .map((geom, i) => ({ geom, idx: i % 5 === 0 }))       // every 5th is an index contour
      .filter((c) => c.geom.coordinates.length);             // thresholds above the peak are empty
    return (terrain = { field, levels, peak: d3.max(field) });
  }

  // Field value at grid coordinates (gx, gy), bilinear. d3.contours places sample i at i + 0.5.
  function elevationAt(field, gx, gy) {
    const fx = clamp(gx - 0.5, 0, NX - 1), fy = clamp(gy - 0.5, 0, NY - 1);
    const i = Math.min(NX - 2, Math.floor(fx)), j = Math.min(NY - 2, Math.floor(fy));
    const u = fx - i, v = fy - j, at = (a, b) => field[b * NX + a];
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  }

  V.hero = function hero(svgEl, heroEl, labels) {
    if (!has() || !svgEl || !heroEl) return noop;
    const { field, levels, peak } = getTerrain();
    const paths = levels.map((c) => svg("path", { class: c.idx ? "idx" : null }));
    svgEl.replaceChildren(...paths);

    let w = 0, h = 0, k = 1;
    function draw() {
      const nw = heroEl.clientWidth, nh = heroEl.clientHeight;
      if (!nw || !nh || (nw === w && nh === h)) return;
      w = nw; h = nh;
      k = Math.max(w / (NX - 1), h / (NY - 1)); // one scale that covers the hero; the overflow is cropped
      svgEl.setAttribute("viewBox", `0 0 ${w} ${h}`);
      svgEl.setAttribute("preserveAspectRatio", "none");
      const path = d3.geoPath(d3.geoIdentity().scale(k));
      if (typeof path.digits === "function") path.digits(1);
      levels.forEach((c, i) => paths[i].setAttribute("d", path(c.geom) || ""));
    }
    draw();
    notify(); // first load: motion may be waiting to draw these contours in
    const stopResize = onResize(heroEl, draw);

    const parts = [".hair-x", ".hair-y", ".readout"].map((s) => heroEl.querySelector(s));
    const [hx, hy, ro] = parts;
    if (!hx || !hy || !ro || !matchMedia("(pointer: fine)").matches) return stopResize;

    // Crosshair: pointer devices only. One frame per paint, and transforms only, so no layout.
    const coords = html("div"), elev = html("div");
    ro.replaceChildren(coords, elev);
    parts.forEach((p) => p.removeAttribute("hidden"));
    let raf = 0, px = 0, py = 0;
    function paint() {
      raf = 0;
      const r = heroEl.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const x = clamp(px - r.left, 0, r.width), y = clamp(py - r.top, 0, r.height);
      hx.style.transform = `translateY(${y}px)`;
      hy.style.transform = `translateX(${x}px)`;
      const lon = LON[0] + (x / r.width) * (LON[1] - LON[0]);
      const lat = LAT[1] - (y / r.height) * (LAT[1] - LAT[0]);
      coords.textContent = `${lat.toFixed(4)}°N ${lon.toFixed(4)}°E`;
      // The elevation is read from the same grid the contours are drawn from.
      elev.textContent = call(labels && labels.elevation, Math.round(clamp(elevationAt(field, x / k, y / k) / peak, 0, 1) * SUMMIT_M));
      // Flip the readout to the other side of the pointer near the right and bottom edges.
      const left = x > r.width - 200, up = y > r.height - 64;
      ro.style.transform = `translate(${left ? `calc(${x - 14}px - 100%)` : `${x + 14}px`}, ${up ? `calc(${y - 14}px - 100%)` : `${y + 14}px`})`;
    }
    const move = (e) => {
      if (e.pointerType === "touch") return;
      px = e.clientX; py = e.clientY;
      if (!raf) raf = requestAnimationFrame(paint);
    };
    heroEl.addEventListener("pointermove", move, { passive: true });

    return () => {
      stopResize();
      heroEl.removeEventListener("pointermove", move);
      if (raf) cancelAnimationFrame(raf);
      parts.forEach((p) => p.setAttribute("hidden", ""));
    };
  };

  /* ---------- countdown ---------- */
  // Uses no library, so the clock also runs when the CDN is down (see report: decision).
  // onDone (optional) runs once, just after the deadline's date is over (also on return to a tab
  // that was hidden past it), so the caller can move on to the next deadline instead of 00 00 00 00.
  V.countdown = function countdown(el, deadline, labels, onDone) {
    if (!el || !deadline || !ISO.test(deadline.date)) return noop;
    const [y, m, d] = deadline.date.split("-").map(Number);
    const end = new Date(y, m - 1, d, 23, 59, 59).getTime(); // date + "T23:59:59", local time
    const units = (labels && (labels.units || labels)) || {};
    const cells = ["d", "h", "m", "s"].map((u) => [document.createTextNode(""), html("small", "", units[u] || "")]);
    el.replaceChildren(...cells.flat());
    let timer = 0;
    function tick() {
      clearTimeout(timer);
      timer = 0;
      const ms = Math.max(0, end - Date.now());
      [Math.floor(ms / 864e5), Math.floor(ms / 36e5) % 24, Math.floor(ms / 6e4) % 60, Math.floor(ms / 1e3) % 60]
        .forEach((n, i) => { cells[i][0].data = pad2(n); });
      // Ticks once a second, on the second; nothing runs while the tab is hidden.
      if (document.hidden) return;
      if (ms > 0) timer = setTimeout(tick, 1000 - (Date.now() % 1000) + 10);
      else if (typeof onDone === "function") timer = setTimeout(done, Math.max(0, end + 1100 - Date.now())); // past midnight
    }
    function done() {
      stop();
      onDone();
    }
    const onVisibility = () => (document.hidden ? clearTimeout(timer) : tick());
    function stop() {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    }
    document.addEventListener("visibilitychange", onVisibility);
    tick();
    return stop;
  };

  /* ---------- timeline: deadline transect ---------- */
  const TL = { h: 220, axis: 34, lift: 16, step: 17, r: 5.5, pad: 8 };
  const KIND_CLASS = { phd: "k-phd", cfp: "k-cfp", conference: "k-conference", funding: "k-funding" };

  V.timeline = function timeline(el, deadlines, today, labels) {
    if (!has() || !el) return noop;
    const L = labels || {};
    const t0 = today instanceof Date && !isNaN(today) ? today : new Date();
    const now = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate());
    const start = addDays(now, -14);
    const items = list(deadlines).filter((d) => d && ISO.test(d.date))
      .map((d) => ({ d, at: day(d.date), end: ISO.test(d.end_date || "") && d.end_date > d.date ? day(d.end_date) : null }))
      .filter((it) => (it.end || it.at) >= start)
      .sort((a, b) => a.at - b.at);
    const stack = Core.stackIndex(items.map((it) => it.d));
    const last = items.reduce((mx, it) => Math.max(mx, +(it.end || it.at)), +now);
    const domain = [start, addDays(new Date(last), 14)];
    const days = (it) => Core.daysUntil(it.d.date, now);
    const next = items.findIndex((it) => days(it) >= 0);
    const fmt = (s) => (typeof L.fmtDate === "function" ? L.fmtDate(s) : s);
    const locale = L.lang === "zh" ? "zh-Hant" : "en-US";

    const tip = html("div", "tip");
    tip.setAttribute("aria-hidden", "true");
    el.replaceChildren(tip);
    let chart = null, W = 0, dots = [], pinned = -1, lastType = "mouse";

    function hide() {
      pinned = -1;
      tip.classList.remove("on");
      dots.forEach((p) => p.g.classList.remove("on"));
    }
    function show(i, pin) {
      const it = items[i], p = dots[i];
      if (!it || !p) return;
      dots.forEach((q, j) => q.g.classList.toggle("on", j === i));
      pinned = pin ? i : -1;
      const n = days(it), url = safeUrl(it.d.link);
      const head = [L.kinds && L.kinds[it.d.kind] ? L.kinds[it.d.kind] : String(it.d.kind || "")];
      if (it.d.expected && L.expected) head.push(L.expected);
      tip.replaceChildren(
        html("b", "", fmt(it.d.date) + (it.end ? ` – ${fmt(it.d.end_date)}` : "")),
        ` · ${head.filter(Boolean).join(" · ")}`,
        html("span", "tip-label", Core.t(it.d.label, L.lang || "en")),
        html("span", "tip-meta", [n < 0 ? call(L.daysAgo, -n) : call(L.daysLeft, n), url && L.openLink ? `${L.openLink} ↗` : ""]
          .filter(Boolean).join(" · ")),
      );
      // Centre on the dot, but keep the whole tip inside the chart (and so inside a 375px viewport).
      tip.style.left = "0px";
      tip.style.top = `${p.cy}px`;
      const half = tip.offsetWidth / 2;
      const left = W < half * 2 ? W / 2 : clamp(p.cx, half, W - half);
      tip.style.left = `${left}px`;
      tip.style.setProperty("--dx", `${clamp(p.cx - left, 8 - half, half - 8)}px`);
      tip.classList.add("on");
    }

    function draw() {
      const nw = el.clientWidth;
      if (!nw || nw === W) return;
      W = nw;
      hide();
      // The hidden tip is still laid out (opacity 0). Park it at the left edge so a position
      // from a wider chart cannot push past the new width and scroll the page sideways.
      tip.style.left = "0px";
      const x = d3.scaleTime().domain(domain).range([TL.pad, W - TL.pad]).clamp(true);
      // Same-day deadlines stack (Core.stackIndex). A dot that would touch a neighbour from a
      // nearby day climbs until it is clear, so a dense week stays readable at 375px.
      const gap = 2 * TL.r + 2, rows = [];
      const level = items.map((it, i) => {
        const cx = x(it.at);
        let l = stack[i];
        while ((rows[l] || []).some((rx) => Math.abs(rx - cx) < gap)) l++;
        (rows[l] = rows[l] || []).push(cx);
        return l;
      });
      const top = Math.max(0, ...level);
      const H = Math.max(TL.h, Math.ceil(TL.axis + TL.lift + top * TL.step + TL.r + 26)); // 26: room for the today label
      const ay = H - TL.axis;
      const s = svg("svg", { viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true", focusable: "false" });
      s.style.height = H > TL.h ? `${H}px` : "";

      const axis = svg("g", { class: "axis" }, s);
      svg("line", { x1: TL.pad, x2: W - TL.pad, y1: ay, y2: ay }, axis);
      x.ticks(d3.timeMonth.every(W < 700 ? 3 : 1)).forEach((mo) => {
        const tx = x(mo), jan = mo.getMonth() === 0;
        svg("line", { x1: tx, x2: tx, y1: ay, y2: ay + 6 }, axis);
        svg("text", { x: tx, y: ay + 22, "text-anchor": "middle", class: jan ? "yr" : null }, axis).textContent =
          jan ? String(mo.getFullYear()) : mo.toLocaleDateString(locale, { month: "short" }).toLocaleUpperCase();
      });
      const tg = svg("g", { class: "today" }, s), tx0 = x(now);
      svg("line", { x1: tx0, x2: tx0, y1: 8, y2: ay }, tg);
      svg("text", { x: tx0 + 6, y: 16 }, tg).textContent = String(L.today || "").toLocaleUpperCase();

      // Stems, then range segments, then dots, so no line ever crosses a dot.
      const stems = svg("g", null, s), ranges = svg("g", null, s), marks = svg("g", null, s);
      dots = items.map((it, i) => {
        const cx = x(it.at), cy = ay - TL.lift - level[i] * TL.step;
        const kind = KIND_CLASS[it.d.kind] || "";
        svg("line", { class: "stem", x1: cx, x2: cx, y1: cy, y2: ay }, stems);
        if (it.end) svg("line", { class: `rng ${kind}`, x1: cx, x2: x(it.end), y1: cy, y2: cy }, ranges);
        const g = svg("g", { class: `dl ${kind}${safeUrl(it.d.link) ? " link" : ""}` }, marks);
        if (i === next) svg("circle", { class: "halo", cx, cy, r: TL.r + 4.5 }, g);
        svg("circle", { class: days(it) < 0 ? "pt past" : "pt", cx, cy, r: TL.r }, g);
        svg("circle", { class: "hit", cx, cy, r: TL.step / 2 }, g);
        // Mouse: hover shows the tip, click opens the link. Touch: tap shows it, a second tap opens.
        g.addEventListener("pointerenter", (e) => { if (e.pointerType !== "touch" && pinned < 0) show(i); });
        g.addEventListener("pointerleave", (e) => { if (e.pointerType !== "touch" && pinned < 0) hide(); });
        g.addEventListener("pointerdown", (e) => { lastType = e.pointerType || "mouse"; });
        g.addEventListener("click", () => {
          const url = safeUrl(it.d.link);
          if (lastType === "touch" && pinned !== i) show(i, true);
          else if (url) window.open(url, "_blank", "noopener");
          else if (pinned === i) hide();
        });
        return { g, cx, cy };
      });

      if (chart) chart.remove();
      el.insertBefore(s, tip);
      chart = s;
      notify();
    }

    const outside = (e) => {
      const g = e.target && e.target.closest ? e.target.closest(".dl") : null;
      if (pinned >= 0 && !(g && el.contains(g))) hide();
    };
    document.addEventListener("pointerdown", outside);
    draw();
    const stopResize = onResize(el, draw);
    return () => {
      stopResize();
      document.removeEventListener("pointerdown", outside);
      hide();
    };
  };

  /* ---------- field map: tracked advisors by campus ---------- */
  const ATLAS_URL = CDN + "us-atlas@3.0.1/states-10m.json";
  const MAP = { w: 975, h: 610, char: 9.6, cap: 11 }; // label metrics: 15px JetBrains Mono, .04em tracking
  let atlas = null;   // Promise of { states: [d], nation: d } | null; fetched once per page
  let albers = null;
  const projection = () => albers || (albers = d3.geoAlbersUsa().scale(1280).translate([487.5, 305]));

  function getAtlas() {
    if (!atlas) {
      atlas = d3.json(ATLAS_URL).then((us) => {
        const path = d3.geoPath(projection());
        if (typeof path.digits === "function") path.digits(1);
        return {
          states: topojson.feature(us, us.objects.states).features.map((f) => path(f)).filter(Boolean),
          nation: path(topojson.mesh(us, us.objects.nation)) || "",
        };
      }).catch((err) => {
        atlas = null; // a later render may retry
        console.warn("Field map: US atlas unavailable, so advisors are listed without the map.", err);
        return null;
      });
    }
    return atlas;
  }

  const box = (x0, y0, x1, y1) => ({ x0, y0, x1, y1 });
  const around = ([x, y], r) => box(x - r, y - r, x + r, y + r);
  const overlap = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  const FRAME = box(0, 0, MAP.w, MAP.h);

  // Greedy label placement: biggest campuses first, each label takes the clearest of six spots
  // around its pin, so the crowded Northeast corridor never prints one label over another.
  function placeLabels(pins) {
    const taken = [];
    const marks = pins.map((p) => ({ p, dot: around(p.xy, 7), ring: around(p.xy, 9 + 4 * p.n) }));
    pins.slice().sort((a, b) => b.n - a.n || a.xy[0] - b.xy[0]).forEach((p) => {
      const [x, y] = p.xy, r = 9 + 4 * p.n, w = p.text.length * MAP.char;
      const spots = [[10, -9, "start"], [r + 4, 4, "start"], [-10, -9, "end"], [10, 19, "start"], [-10, 19, "end"], [-r - 4, 4, "end"]];
      let best = null;
      spots.forEach(([dx, dy, anchor], i) => {
        const x0 = x + dx - (anchor === "end" ? w : 0);
        const b = box(x0, y + dy - MAP.cap, x0 + w, y + dy + 2);
        let cost = i + 10 * ((b.x1 - b.x0) * (b.y1 - b.y0) - overlap(b, FRAME));
        taken.forEach((t) => { cost += 3 * overlap(b, t); });
        marks.forEach((m) => { if (m.p !== p) cost += 3 * overlap(b, m.dot) + 0.3 * overlap(b, m.ring); });
        if (!best || cost < best.cost) best = { cost, b, dx, dy, anchor };
      });
      taken.push(best.b);
      p.node.label.setAttribute("x", best.dx);
      p.node.label.setAttribute("y", best.dy);
      p.node.label.setAttribute("text-anchor", best.anchor);
    });
  }

  V.fieldMap = function fieldMap(svgEl, advisors, places, onFocus) {
    const api = { focus: noop, update: noop, destroy: noop };
    if (!has() || !svgEl) return api;
    const P = places && typeof places === "object" ? places : {};
    const frame = svgEl.closest(".fieldmap") || svgEl.parentNode || svgEl;
    const tell = typeof onFocus === "function" ? onFocus : noop;
    const warned = new Set();
    const nodes = new Map(); // place key -> { g, ring, label }
    let current = list(advisors), layer = null, focused = null, dead = false;

    // Advisors grouped by campus. Keys are Core.matchPlace keys, the same as each row's data-key.
    // Advisors without a usable place stay in the list only, and are named in one warning per cause:
    // no entry in places.json, or a mapped campus that the AlbersUSA projection cannot place (outside the US).
    function campuses(advs) {
      const out = new Map(), unplaced = [], offMap = [];
      advs.forEach((a) => {
        if (!a) return;
        const m = Core.matchPlace(Core.t(a.institution, "en"), P);
        const ll = m && Array.isArray(m.lonlat) ? m.lonlat : null;
        const xy = ll ? projection()(ll) : null;
        if (!xy || !isFinite(xy[0]) || !isFinite(xy[1])) { (ll ? offMap : unplaced).push(a); return; }
        if (!out.has(m.key)) out.set(m.key, { key: m.key, short: String(m.short || m.key), xy, n: 0 });
        out.get(m.key).n++;
      });
      const warn = (group, why) => {
        const fresh = group.filter((a) => !warned.has(a));
        if (!fresh.length) return;
        fresh.forEach((a) => warned.add(a));
        console.warn(`Field map: ${fresh.length} advisor(s) ${why}, so they are listed without a pin:`,
          fresh.map((a) => `${Core.t(a.name, "en")} (${Core.t(a.institution, "en")})`));
      };
      warn(unplaced, "have no position in places.json");
      warn(offMap, "are at a campus outside the US map");
      return Array.from(out.values(), (p) => ({ ...p, text: p.short + (p.n > 1 ? ` ×${p.n}` : "") }));
    }

    function setFocus(key) {
      focused = key && nodes.has(key) ? key : null;
      frame.classList.toggle("focus", !!focused);
      nodes.forEach((node, k) => node.g.classList.toggle("on", k === focused));
      const g = focused && nodes.get(focused).g;
      if (g && layer.lastChild !== g) layer.appendChild(g); // raise, so no ring covers the focused pin
    }
    function hover(key) {
      if (dead || key === focused) return;
      setFocus(key);
      tell(focused);
    }

    function renderPins(pins) {
      const keep = new Set(pins.map((p) => p.key));
      nodes.forEach((node, key) => { if (!keep.has(key)) { node.g.remove(); nodes.delete(key); } });
      pins.forEach((p) => {
        let node = nodes.get(p.key);
        if (!node) {
          const g = svg("g", { class: "pin", transform: `translate(${p.xy[0].toFixed(1)},${p.xy[1].toFixed(1)})` }, layer);
          node = { g, ring: svg("circle", { class: "r" }, g), label: null };
          svg("circle", { class: "c", r: 4.5 }, g);
          node.label = svg("text", null, g);
          g.addEventListener("mouseenter", () => hover(p.key));
          g.addEventListener("mouseleave", () => hover(null));
          nodes.set(p.key, node);
        }
        node.ring.setAttribute("r", 9 + 4 * p.n);
        node.label.textContent = p.text;
        p.node = node;
      });
      placeLabels(pins);
      setFocus(null);
    }

    campuses(current); // warn now, before the atlas arrives
    // No places.json or no topojson: the list stays full width and the map stays [hidden].
    if (!Object.keys(P).length || !window.topojson) return api;

    getAtlas().then((geo) => {
      if (dead || !geo) return;
      const states = svg("g", { class: "states" });
      geo.states.forEach((d) => svg("path", { d }, states));
      layer = svg("g", { class: "pins" });
      svgEl.setAttribute("viewBox", `0 0 ${MAP.w} ${MAP.h}`); // the frame the projection is fitted to
      svgEl.replaceChildren(states, svg("path", { class: "nation", d: geo.nation }), layer);
      renderPins(campuses(current));
      svgEl.removeAttribute("hidden");
      notify();
    });

    return {
      focus(key) { if (layer && !dead) setFocus(key || null); },
      update(advs) {
        current = list(advs);
        const pins = campuses(current);
        if (layer && !dead) renderPins(pins);
      },
      destroy() {
        dead = true;
        frame.classList.remove("focus");
      },
    };
  };

  /* ---------- motion: GSAP + ScrollTrigger + Lenis (spec 7.5) ---------- */
  // CSS never pre-hides anything. A from-state is set only by a tween that starts at once, or by a
  // ScrollTrigger reveal for content below the fold, so without the libraries everything shows.
  const INTRO_MS = 1000; // content on screen longer than this is left alone: no intro, no reveal
  const clock = () => (window.performance && performance.now ? performance.now() : Date.now());
  let motionOn = false;  // libraries loaded and started
  let lenis = null, lenisRaf = null, refreshTimer = 0, firstIntro = true;
  const active = () => motionOn && !reduced() && !!window.gsap;

  // One Lenis for the page, driven by the gsap ticker and feeding ScrollTrigger.
  function startLenis() {
    if (lenis) return;
    lenis = new Lenis({ lerp: 0.1 });
    lenis.on("scroll", ScrollTrigger.update);
    lenisRaf = (time) => { if (lenis) lenis.raf(time * 1000); };
    gsap.ticker.add(lenisRaf);
    gsap.ticker.lagSmoothing(0);
  }
  function stopLenis() {
    if (!lenis) return;
    gsap.ticker.remove(lenisRaf);
    lenis.destroy();
    lenis = null;
  }
  // Trigger positions go stale when the layout moves; refresh once after a burst of changes.
  function refreshSoon() {
    if (!active()) return;
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => {
      try { ScrollTrigger.refresh(); } catch (err) { console.warn(err); }
    }, 100);
  }
  // Any change in the view's height moves the triggers below it: a list toggle, a filter, the
  // no-chart fallback, a font swap, a visual drawing. One observer for the page, on the view root.
  let layoutRO = null, watched = null;
  function watchLayout(el) {
    if (watched === el || typeof ResizeObserver !== "function") return;
    if (!layoutRO) layoutRO = new ResizeObserver(() => refreshSoon());
    if (watched) layoutRO.unobserve(watched);
    layoutRO.observe(el);
    watched = el;
  }
  function unwatchLayout() {
    if (layoutRO) layoutRO.disconnect();
    watched = null;
  }
  // Registered before app.js runs, so motion is started before any motion() callback below.
  motionLibs.then((ok) => {
    if (!ok || reduced()) return;
    try {
      gsap.registerPlugin(ScrollTrigger);
      startLenis();
      motionOn = true;
      document.addEventListener("viz:layout", refreshSoon);
    } catch (err) {
      console.warn("Motion libraries did not start; the page stays still.", err);
    }
  });
  if (REDUCE && typeof REDUCE.addEventListener === "function") {
    REDUCE.addEventListener("change", () => {
      try {
        if (reduced()) { stopLenis(); unwatchLayout(); } else if (motionOn) startLenis();
      } catch (err) { console.warn(err); }
    });
  }

  const tween = (els, from, to) => { if (els.length) gsap.fromTo(els, { ...from }, { ...to }); };

  // Plays a reveal on targets. On screen already: it plays now if the page was rendered moments
  // ago (fresh), otherwise it is left as it is, so nothing the reader can see blinks out. Below the
  // fold: a ScrollTrigger plays it once, at the scroll position revealAt() gives.
  function reveal(trigger, targets, from, to, pct, fresh) {
    const els = Array.from(targets || []);
    if (!trigger || !els.length) return;
    const top = trigger.getBoundingClientRect().top, vh = window.innerHeight || 0;
    if (top < vh && !fresh) return;
    const vars = { ...to };
    if (top >= vh) vars.scrollTrigger = { trigger, start: () => revealAt(trigger, pct), once: true };
    tween(els, from, vars);
  }
  // Start scroll position, worked out again on every ScrollTrigger refresh: where the trigger's top
  // reaches pct% of the viewport, but always reachable. It stays 1 px short of the page end, so a
  // section near the bottom still plays there. After the layout moved the trigger on screen (a
  // filter or a toggle shrank the page), it is just behind the current scroll, so it plays at once
  // (and never past the trigger's own top, so it stays before the default end, "bottom top").
  function revealAt(trigger, pct) {
    const y = window.pageYOffset || 0, vh = window.innerHeight || 0, top = trigger.getBoundingClientRect().top;
    if (top < vh) return y + Math.min(top, 0) - 1;
    const end = document.documentElement.scrollHeight - vh;
    return Math.min(top + y - (vh * pct) / 100, end - 1);
  }

  function heroIntro(hero) {
    tween(hero.querySelectorAll("h1 .ln"), { yPercent: 105 },
      { yPercent: 0, duration: 1.2, ease: "expo.out", stagger: 0.09, delay: 0.3, clearProps: "transform" });
    tween(hero.querySelectorAll(".eyebrow, .sub, .next"), { opacity: 0, y: 18 },
      { opacity: 1, y: 0, duration: 0.9, ease: "power1.out", stagger: 0.1, delay: 0.7, clearProps: "opacity,transform" });
  }

  function drawContours(paths) {
    const len = paths.map((p) => { try { return Math.ceil(p.getTotalLength()) + 1; } catch (err) { return 0; } });
    tween(paths, { strokeDasharray: (i) => len[i], strokeDashoffset: (i) => len[i] },
      { strokeDashoffset: 0, duration: 2.6, ease: "power2.inOut", stagger: 0.03, clearProps: "strokeDasharray,strokeDashoffset" });
  }

  // Entrance and reveal motion for one rendered view. opts.intro marks a route render (first load
  // or navigation): entrances play. A language or appearance re-render passes false and only
  // refreshes ScrollTrigger. Returns the cleanup app.js runs before the next render.
  V.motion = function motion(root, opts) {
    if (!root || reduced()) return noop;
    const intro = !!(opts && opts.intro);
    const first = intro && firstIntro; // the contour draw-in belongs to the page's first load only
    if (intro) firstIntro = false;
    const t0 = clock();
    const pending = []; // [selector, setup] for visuals that have not drawn yet
    let ctx = null, dead = false;

    // A visual drew after motion started: its marks were inserted just now and never painted.
    function onLayout() {
      if (dead || !ctx) return;
      for (let i = pending.length - 1; i >= 0; i--) {
        const els = Array.from(root.querySelectorAll(pending[i][0]));
        if (!els.length) continue;
        const setup = pending.splice(i, 1)[0][1];
        try { ctx.add(() => setup(els, true)); } catch (err) { console.warn(err); }
      }
      if (!pending.length) document.removeEventListener("viz:layout", onLayout);
    }

    motionLibs.then(() => {
      if (dead || !active()) return;
      try { watchLayout(root); } catch (err) { console.warn(err); }
      if (intro) {
        const fresh = clock() - t0 <= INTRO_MS;
        const need = (box, sel, setup) => {
          if (!box) return;
          const els = Array.from(root.querySelectorAll(sel));
          if (els.length) setup(els, fresh); else pending.push([sel, setup]);
        };
        try {
          ctx = gsap.context(() => {
            const hero = root.querySelector(".hero");
            if (hero && fresh) heroIntro(hero);
            if (first) need(hero, ".hero svg.topo path", (paths, ok) => { if (ok) drawContours(paths); });
            root.querySelectorAll(".s-head").forEach((head) => reveal(head, head.children, { opacity: 0, y: 26 },
              { opacity: 1, y: 0, duration: 0.8, ease: "power3.out", stagger: 0.08, clearProps: "opacity,transform" }, 85, fresh));
            root.querySelectorAll(".layers").forEach((box) => reveal(box, box.children, { opacity: 0, x: -20 },
              { opacity: 1, x: 0, duration: 0.6, ease: "power1.out", stagger: 0.05, clearProps: "opacity,transform" }, 85, fresh));
            const tl = root.querySelector("#tl");
            need(tl, "#tl .pt, #tl .halo", (dots, ok) => reveal(tl, dots, { scale: 0, transformOrigin: "50% 50%" },
              { scale: 1, duration: 0.5, ease: "back.out(2)", stagger: 0.04, clearProps: "transform" }, 80, ok));
            const fm = root.querySelector(".fieldmap");
            need(fm, "#fm-map .pin", (pins, ok) => reveal(fm, pins, { opacity: 0 },
              { opacity: 1, duration: 0.6, ease: "power2.out", stagger: 0.03, clearProps: "opacity" }, 80, ok));
          }, root);
        } catch (err) {
          console.warn("Motion skipped for this view.", err);
        }
        if (pending.length && ctx) document.addEventListener("viz:layout", onLayout);
      }
      refreshSoon();
    });

    return function stop() {
      dead = true;
      document.removeEventListener("viz:layout", onLayout);
      if (ctx) { try { ctx.revert(); } catch (err) { /* the old view is about to be replaced */ } }
      ctx = null;
    };
  };

  // Layer body expand/collapse (app.js setLayer). With motion, height and vertical padding tween
  // between 0 and their natural size (0.55 s), the content fades up on open, and a click mid-tween
  // reverses from where it is. Without motion it is a plain [hidden] toggle. Either way [hidden]
  // ends matching `open`.
  const FOLDED = { height: 0, paddingTop: 0, paddingBottom: 0 };
  const LAYOUT_PROPS = "height,paddingTop,paddingBottom,overflow";
  function boxOf(el) {
    const cs = getComputedStyle(el);
    return { height: el.getBoundingClientRect().height, paddingTop: parseFloat(cs.paddingTop) || 0, paddingBottom: parseFloat(cs.paddingBottom) || 0 };
  }
  V.expand = function expand(body, open) {
    if (!body) return false;
    if (!active()) { body.hidden = !open; return true; }
    try {
      const kids = Array.from(body.children);
      gsap.killTweensOf(body);
      if (kids.length) gsap.killTweensOf(kids);
      const from = body.hidden ? FOLDED : boxOf(body); // mid-tween: its current inline size
      body.hidden = false;
      gsap.set(body, { clearProps: LAYOUT_PROPS });     // natural size, measured for the open target
      if (kids.length) gsap.set(kids, { clearProps: "opacity,transform" });
      const to = open ? boxOf(body) : FOLDED;
      gsap.fromTo(body, { ...from, overflow: "hidden" }, {
        ...to, duration: 0.55, ease: "power3.inOut", clearProps: LAYOUT_PROPS,
        onComplete() { if (!open) body.hidden = true; refreshSoon(); },
      });
      if (open) {
        tween(kids, { opacity: 0, y: 12 },
          { opacity: 1, y: 0, duration: 0.5, ease: "power1.out", stagger: 0.05, delay: 0.12, clearProps: "opacity,transform" });
      }
    } catch (err) {
      body.hidden = !open;
      console.warn(err);
    }
    return true;
  };

  // Route changes jump to the top. Lenis keeps its own scroll target, so it makes the jump itself.
  V.scrollTop = function scrollTop() {
    if (lenis) lenis.scrollTo(0, { immediate: true, force: true });
    else window.scrollTo(0, 0);
    return true;
  };
  // The open mobile sheet holds the page still; the sheet scrolls natively ([data-lenis-prevent]).
  V.lockScroll = function lockScroll(locked) {
    if (!lenis) return;
    if (locked) lenis.stop(); else lenis.start();
  };
})();
