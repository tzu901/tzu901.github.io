/* GIScience Digest: app shell and views.
   State, data boot, hash router, language and appearance controls, mobile menu, and the
   view renderers. Views render into <main id="view"> through VIEWS[route.view](el, route).
   Content is always plain HTML first. Visuals are optional: whenViz() hands the empty slots
   (svg#topo, div#tl, svg#fm-map) to window.Viz (viz.js) once its libraries are ready. Motion is
   optional too: Viz.motion() animates a rendered view, and does nothing without GSAP. */
(function () {
  "use strict";

  /* ---------- preferences (localStorage keys gdw-lang, gdw-appearance) ---------- */
  const store = {
    get(key) {
      try { return localStorage.getItem("gdw-" + key); } catch (e) { return null; }
    },
    set(key, value) {
      try { localStorage.setItem("gdw-" + key, value); } catch (e) { /* storage blocked: keep in memory */ }
    },
  };
  const APPEARANCES = ["system", "light", "dark"];
  const savedAppearance = store.get("appearance");

  const state = {
    lang: store.get("lang") === "zh" ? "zh" : "en",
    appearance: APPEARANCES.includes(savedAppearance) ? savedAppearance : "dark",
    route: Core.parseRoute(location.hash),
    advisorQuery: "",
    advisorArea: "all",
    historyKind: "all",
    historyQuery: "",
  };
  // View-local UI state that should also survive a language/appearance re-render.
  // dlAuto: the full deadline list was opened once because the timeline could not draw.
  const ui = { dlAll: false, dlAuto: false, layers: new Map() }; // layers: "<kind>|<date>" -> Set of open item indices
  let DATA = null;
  let loadFailed = false;

  /* ---------- helpers ---------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const L = () => I18N[state.lang];
  const t = (obj) => Core.t(obj, state.lang);
  const esc = (s) => Core.esc(s == null ? "" : s);
  const pad2 = (n) => String(n).padStart(2, "0");
  const pad3 = (n) => String(n).padStart(3, "0");
  const list = (x) => (Array.isArray(x) ? x : []);
  const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const ORIGIN = "25.0330°N 121.5654°E"; // Taipei, where the digest is compiled
  let uid = 0;

  function fmtDate(ds) {
    const [y, m, d] = String(ds).split("-").map(Number);
    if (!y || !m || !d) return String(ds);
    if (state.lang === "zh") return `${y} 年 ${m} 月 ${d} 日`;
    return new Date(y, m - 1, d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  }

  function fmtMonth(key) { // "2026-12"
    const [y, m] = String(key).split("-").map(Number);
    if (!y || !m) return String(key);
    if (state.lang === "zh") return `${y} 年 ${m} 月`;
    return new Date(y, m - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  }

  // Only http(s) links from the data become hrefs.
  function safeUrl(u) {
    return typeof u === "string" && /^https?:\/\//i.test(u.trim()) ? u.trim() : "";
  }
  // `html` must already be escaped. No usable URL: the HTML alone.
  function extLink(url, html, cls) {
    const u = safeUrl(url);
    return u ? `<a${cls ? ` class="${cls}"` : ""} href="${esc(u)}" target="_blank" rel="noopener">${html}</a>` : html;
  }
  const srcLink = (url) => (safeUrl(url)
    ? `<p class="go">${extLink(url, `${esc(L().readMore)} <span aria-hidden="true">↗</span>`, "lnk mono")}</p>` : "");

  function h(html) { // one element from markup
    const tpl = document.createElement("template");
    tpl.innerHTML = html.trim();
    return tpl.content.firstElementChild;
  }
  function frag(html) {
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    return tpl.content;
  }

  const editions = () => (DATA ? list(DATA.editions).filter((e) => e && typeof e.date === "string") : []);
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const deadlines = () => (DATA ? list(DATA.deadlines).filter((d) => d && ISO.test(d.date)) : []);
  const issueHash = (e) => Core.routeHash({ view: "issue", kind: e.kind, date: e.date });
  const isLatest = (e) => { const l = Core.latestOf(editions(), e.kind); return !!l && l.date === e.date; };

  const KINDS = { phd: "kindPhd", cfp: "kindCfp", conference: "kindConf", funding: "kindFunding" };
  const kindLabel = (k) => (KINDS[k] ? L()[KINDS[k]] : String(k || ""));
  const kindClass = (k) => (KINDS[k] ? `k-${k}` : "");
  const edKindName = (k) => (k === "digest" ? L().digestKind : k === "phd-watch" ? L().phdKind : String(k || ""));
  const edKindClass = (k) => (k === "digest" ? "k-digest" : k === "phd-watch" ? "k-phd-watch" : "");
  const STATUS_KEYS = { confirmed: "stConfirmed", pending: "stPending", closed: "stClosed", low: "stLow" };

  /* ---------- Viz hand-off (viz.js is optional) ---------- */
  // Every Viz call may return a cleanup: a function, or an object with destroy().
  // Cleanups run before the next view render, so intervals and listeners never pile up.
  let renderGen = 0;
  let renderedDay = ""; // local date of the last view render; the overview's day counts depend on it
  let cleanups = [];
  function own(x) {
    if (typeof x === "function") cleanups.push(x);
    else if (x && typeof x.destroy === "function") cleanups.push(() => x.destroy());
    return x;
  }
  function teardown() {
    cleanups.splice(0).forEach((fn) => {
      try { fn(); } catch (err) { console.error(err); }
    });
  }
  // Runs fn(Viz) after Viz.ready() settles (resolved or not: each Viz function guards for
  // missing libraries itself), unless the view was re-rendered meanwhile.
  function whenViz(fn) {
    const V = window.Viz;
    if (!V) return;
    const gen = renderGen;
    Promise.resolve()
      .then(() => (typeof V.ready === "function" ? V.ready() : null))
      .catch(() => null)
      .then(() => {
        if (gen !== renderGen) return;
        try { fn(V); } catch (err) { console.error(err); }
      });
  }
  // Calls an optional Viz function now. undefined when viz.js is missing or the call throws.
  function viz(name, ...args) {
    const V = window.Viz;
    if (!V || typeof V[name] !== "function") return undefined;
    try { return V[name](...args); } catch (err) { console.error(err); return undefined; }
  }
  function vizLabels() {
    const dict = L();
    return {
      ...dict.cdUnits, // d, h, m, s
      units: dict.cdUnits,
      lang: state.lang,
      today: dict.today,
      expected: dict.expected,
      passed: dict.passed,
      openLink: dict.openLink,
      kinds: { phd: dict.kindPhd, cfp: dict.kindCfp, conference: dict.kindConf, funding: dict.kindFunding },
      daysLeft: dict.daysLeft,
      daysAgo: dict.daysAgo,
      elevation: dict.elevation, // hero crosshair readout
      fmtDate,
    };
  }

  /* ---------- appearance ---------- */
  const darkScheme = matchMedia("(prefers-color-scheme: dark)");

  function applyAppearance() {
    const mode = state.appearance === "system" ? (darkScheme.matches ? "dark" : "light") : state.appearance;
    document.documentElement.setAttribute("data-appearance", mode);
  }

  /* ---------- HUD + footer ---------- */
  function coordsText() {
    const editions = (DATA && DATA.editions) || [];
    const latest = Core.latestOf(editions, "digest");
    if (!latest) return ORIGIN;
    const n = Core.issueNumbers(editions)[`digest|${latest.date}`];
    return `${ORIGIN} · ${L().hudIssue(String(n).padStart(3, "0"))} · ${latest.date}`;
  }

  function renderHud() {
    const dict = L();
    $$("[data-i18n]").forEach((el) => { el.textContent = dict[el.dataset.i18n]; });
    $$("[data-i18n-label]").forEach((el) => el.setAttribute("aria-label", dict[el.dataset.i18nLabel]));
    $$("[data-i18n-title]").forEach((el) => el.setAttribute("title", dict[el.dataset.i18nTitle]));

    // An issue page belongs to the Archive section, so Archive is marked current (not "page").
    const isIssue = state.route.view === "issue";
    const section = isIssue ? "archive" : state.route.view;
    $$("#hud a[data-view]").forEach((a) => {
      if (a.dataset.view === section) a.setAttribute("aria-current", isIssue ? "true" : "page");
      else a.removeAttribute("aria-current");
    });
    $$("[data-set-lang]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.setLang === state.lang)));
    $$("[data-set-appearance]").forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.setAppearance === state.appearance)));
    $$("[data-coords]").forEach((el) => { el.textContent = coordsText(); });
    $("#menu-btn .t").textContent = dict[menuOpen() ? "menuClose" : "menu"];
  }

  function renderFooter() {
    const dict = L();
    const editions = (DATA && DATA.editions) || [];
    const digest = Core.latestOf(editions, "digest");
    const phd = Core.latestOf(editions, "phd-watch");
    const next = [];
    if (digest) next.push(`<span>${esc(dict.nextDigest)}: <b>${esc(fmtDate(Core.nextDigestDate(digest.date)))}</b></span>`);
    if (phd) next.push(`<span>${esc(dict.nextPhd)}: <b>${esc(fmtDate(Core.nextWeeklyDate(phd.date)))}</b></span>`);
    $("#foot").innerHTML = `<div class="wrap">
      <p class="foot-mark mono"><span class="pulse" aria-hidden="true"></span>${esc(dict.siteName)}<span class="coords">${ORIGIN}</span></p>
      <p class="foot-note">${esc(dict.footer)}</p>
      ${next.length ? `<p class="foot-next mono">${next.join('<span class="sep" aria-hidden="true">·</span>')}</p>` : ""}
    </div>`;
  }

  /* ---------- building blocks ---------- */
  // <section class="sec"> with the s-head row. Titles show the selected language only.
  function section(id, no, key, aside, parts, tag = "h2") {
    const s = h(`<section class="sec" aria-labelledby="${id}"><div class="wrap"><div class="s-head">
      <span class="no mono">${esc(no)}</span>
      <${tag} id="${id}">${esc(L()[key])}</${tag}>
      <span class="aside mono">${esc(aside || "")}</span>
    </div></div></section>`);
    const wrap = s.firstElementChild;
    parts.forEach((p) => { if (p) wrap.append(typeof p === "string" ? frag(p) : p); });
    return s;
  }
  const counter = () => { let n = 0; return (label) => `${pad2(++n)} / ${label}`; };
  const blk = (tag, title, body) =>
    `<div class="blk"><h3 class="blk-h">${tag ? `<span class="mono">${esc(tag)}</span>` : ""}${esc(title)}</h3>${body}</div>`;
  const lede = (text) => `<p class="lede">${esc(text)}</p>`;
  const sourcesBlk = (srcs) => blk(pad2(srcs.length), L().sources, `<ol class="sources">${srcs.map((s) => {
    const label = t(s.label) || s.link;
    return `<li>${safeUrl(s.link) ? extLink(s.link, esc(label)) : `<span>${esc(label)}</span>`}</li>`;
  }).join("")}</ol>`);

  function editionHeader(ed, nums, opts = {}) {
    const dict = L();
    const n = nums[`${ed.kind}|${ed.date}`];
    const latest = isLatest(ed);
    const facts = [[dict.published, esc(fmtDate(ed.date))]];
    if (latest) {
      const next = ed.kind === "digest" ? Core.nextDigestDate(ed.date) : Core.nextWeeklyDate(ed.date);
      facts.push([dict.nextIssue, esc(fmtDate(next))]);
    } else {
      // A back issue links to the issue that actually followed it.
      const following = editions().filter((e) => e.kind === ed.kind && e.date > ed.date).sort(byDate)[0];
      if (following) facts.push([dict.nextIssue, `<a class="lnk" href="${esc(issueHash(following))}">${esc(fmtDate(following.date))}</a>`]);
    }
    const cadence = DATA.site && DATA.site.cadence && DATA.site.cadence[ed.kind === "digest" ? "digest" : "phd_watch"];
    if (t(cadence)) facts.push([dict.cadenceLabel, esc(t(cadence))]);
    return `<header class="masthead"><div class="wrap">
      ${opts.back ? `<a class="back mono" href="#/archive">${esc(dict.back)}</a>` : ""}
      <div class="badges">
        <span class="chip dot ink ${edKindClass(ed.kind)}">${esc(edKindName(ed.kind))}</span>
        ${n ? `<span class="chip ink">${esc(dict.hudIssue(pad3(n)))}</span>` : ""}
        ${latest ? `<span class="chip solid">${esc(dict.latestBadge)}</span>` : ""}
      </div>
      <h1>${esc(t(ed.title))}</h1>
      ${t(ed.summary) ? `<p class="summary">${esc(t(ed.summary))}</p>` : ""}
      <dl class="facts mono">${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join("")}</dl>
    </div></header>`;
  }

  /* ---------- deadlines ---------- */
  function upCell(d, now) {
    const dict = L();
    const days = Core.daysUntil(d.date, now);
    const url = safeUrl(d.link);
    const tag = url ? "a" : "div";
    const attrs = url ? ` href="${esc(url)}" target="_blank" rel="noopener"` : "";
    return `<${tag} class="${days <= 7 ? "hot" : ""}"${attrs}>
      <div class="d">${days === 0 ? esc(dict.today) : `${pad2(days)}<small>${esc(dict.days)}</small>`}</div>
      <div class="l">${esc(t(d.label))}</div>
      <div class="m"><span class="sw ${kindClass(d.kind)}"></span>${esc(kindLabel(d.kind))} · ${esc(fmtDate(d.date))}${d.expected ? ` · ${esc(dict.expected)}` : ""}</div>
    </${tag}>`;
  }

  function dlRow(d, now) {
    const dict = L();
    const days = Core.daysUntil(d.date, now);
    const cls = days < 0 ? " past" : days <= 7 ? " hot" : "";
    const when = fmtDate(d.date) + (d.end_date ? ` – ${fmtDate(d.end_date)}` : "");
    return `<li class="dl-row${cls}">
      <span class="dt mono">${esc(when)}</span>
      <span class="kind"><span class="chip dot ${kindClass(d.kind)}">${esc(kindLabel(d.kind))}</span></span>
      <span class="what">${extLink(d.link, esc(t(d.label)))}${d.expected ? ` <span class="chip">${esc(dict.expected)}</span>` : ""}</span>
      <span class="left mono">${esc(days < 0 ? dict.daysAgo(-days) : dict.daysLeft(days))}</span>
    </li>`;
  }

  // Timeline slot (#tl, filled by Viz.timeline) + legend + next four as cards + full list behind a toggle.
  function deadlineBlock(dls) {
    const dict = L();
    const now = new Date();
    const sorted = list(dls).slice().sort(byDate);
    const upcoming = sorted.filter((d) => Core.daysUntil(d.date, now) >= 0);
    // Only the kinds that have a deadline get a legend swatch.
    const legend = ["phd", "cfp", "conference", "funding"]
      .filter((k) => sorted.some((d) => d.kind === k))
      .map((k) => `<span><span class="sw k-${k}"></span>${esc(kindLabel(k))}</span>`).join("");
    const box = h(`<div class="dl-block">
      ${sorted.length ? `<div class="tl" id="tl"></div><div class="legend mono">${legend}</div>` : ""}
      ${upcoming.length
        ? `<div class="upnext mono">${upcoming.slice(0, 4).map((d) => upCell(d, now)).join("")}</div>`
        : `<p class="empty">${esc(dict.noUpcoming)}</p>`}
      ${sorted.length ? `<button type="button" class="btn dl-toggle" aria-expanded="false" aria-controls="dl-all"></button>
      <ul class="dl-list" id="dl-all" hidden>${sorted.map((d) => dlRow(d, now)).join("")}</ul>` : ""}
    </div>`);

    const btn = $(".dl-toggle", box);
    let set = null;
    if (btn) {
      const all = $(".dl-list", box);
      set = (open) => {
        ui.dlAll = open;
        all.hidden = !open;
        btn.setAttribute("aria-expanded", String(open));
        btn.textContent = open ? dict.showLess : `${dict.showAll} (${sorted.length})`;
      };
      set(ui.dlAll);
      btn.addEventListener("click", () => set(!ui.dlAll));
    }
    const tl = $(".tl", box);
    // No d3 (spec 7.6): the empty chart slot and its legend go, and the full list opens once, so
    // the timeline area reads as a plain list. After that the reader's own toggle wins.
    const noChart = () => {
      tl.hidden = true;
      $(".legend", box).hidden = true;
      if (set && !ui.dlAuto) { ui.dlAuto = true; set(true); }
    };
    if (tl && !window.Viz) noChart();
    else if (tl) {
      whenViz((V) => {
        if (V.timeline) own(V.timeline(tl, sorted, now, vizLabels()));
        if (!window.d3 || !V.timeline) noChart();
      });
    }
    return box;
  }

  /* ---------- digest layers ---------- */
  const COLS = [["rq", "gap", "method"], ["result", "why"]];

  // Viz.expand tweens the height when motion is on; otherwise (and without viz.js) [hidden] toggles.
  function setLayer(layer, open) {
    const body = $(".body", layer);
    layer.classList.toggle("open", open);
    $("button", layer).setAttribute("aria-expanded", String(open));
    if (!viz("expand", body, open)) body.hidden = !open;
  }

  function layerList(ed, opts = {}) {
    const dict = L();
    const items = list(ed && ed.items);
    const key = `${ed.kind}|${ed.date}`;
    if (!ui.layers.has(key)) ui.layers.set(key, new Set(opts.openFirst && items.length ? [0] : []));
    const open = ui.layers.get(key);
    const base = `ly${++uid}`;
    const col = (fields, it) => {
      const fs = fields.filter((f) => t(it[f]));
      return fs.length
        ? `<div class="col">${fs.map((f) => `<div class="f"><b>${esc(dict[f])}</b><p>${esc(t(it[f]))}</p></div>`).join("")}</div>`
        : "";
    };
    // Optional figure: only when the item carries an image with a usable http(s) URL.
    const fig = (it) => {
      const img = it && it.image;
      const u = img && safeUrl(img.url);
      if (!u) return "";
      const alt = img.alt ? esc(t(img.alt)) : "";
      const credit = img.credit ? `<figcaption>${esc(t(img.credit))}</figcaption>` : "";
      return `<figure class="fig"><img src="${esc(u)}" alt="${alt}" loading="lazy">${credit}</figure>`;
    };
    const box = h(`<div class="layers">${items.map((it, i) => {
      const on = open.has(i);
      return `<div class="layer${on ? " open" : ""}" data-i="${i}">
        <button type="button" aria-expanded="${on}" aria-controls="${base}-${i}">
          <span class="lid mono">L${pad2(i + 1)}</span><span class="ti">${esc(t(it.title))}</span>
          <span class="src mono">${esc(t(it.authors))}</span><span class="pm" aria-hidden="true"></span>
        </button>
        <div class="body" id="${base}-${i}"${on ? "" : " hidden"}>${fig(it)}${col(COLS[0], it)}${col(COLS[1], it)}${srcLink(it.link)}</div>
      </div>`;
    }).join("")}</div>`);

    $$(".layer", box).forEach((layer) => {
      const i = Number(layer.dataset.i);
      $("button", layer).addEventListener("click", () => {
        const next = !layer.classList.contains("open");
        if (next) open.add(i); else open.delete(i);
        setLayer(layer, next);
      });
    });
    return box;
  }

  /* ---------- advisors ---------- */
  // Search matches either language, so "madison" still finds UW-Madison while the UI is in Chinese.
  function searchAdvisors(advisors) {
    const f = { query: state.advisorQuery, area: state.advisorArea };
    const hit = new Set([...Core.filterAdvisors(advisors, f, "en"), ...Core.filterAdvisors(advisors, f, "zh")]);
    return advisors.filter((a) => hit.has(a));
  }
  const placeKey = (a) => {
    const m = Core.matchPlace(Core.t(a.institution, "en"), (DATA && DATA.places) || {});
    return m ? m.key : "";
  };

  // Search + area filter + field map slot (#fm-map, filled by Viz.fieldMap) + list (#alist).
  // opts.full (PhD page): rows add notes and a link; the list grows with the page beside a sticky map.
  function advisorBlock(ed, opts = {}) {
    const dict = L();
    const advisors = list(ed && ed.advisors);
    const keys = new Map(advisors.map((a) => [a, placeKey(a)]));
    const areas = [["all", dict.areaAll], ["geoai", dict.areaGeoAI], ["urban", dict.areaUrban]];
    // svg#fm-map starts [hidden] so a missing map leaves no blank box; Viz.fieldMap removes the attribute once drawn.
    // The capped list (overview) scrolls itself, so smooth page scrolling (Lenis) leaves it alone.
    const box = h(`<div class="adv">
      <div class="toolbar">
        <input type="search" class="search" id="adv-q" value="${esc(state.advisorQuery)}" placeholder="${esc(dict.advisorSearch)}" aria-label="${esc(dict.advisorSearch)}" autocomplete="off" spellcheck="false">
        <div class="seg" role="group" aria-label="${esc(dict.areaFilter)}">${areas.map(([v, label]) =>
          `<button type="button" data-area="${v}" aria-pressed="${state.advisorArea === v}">${esc(label)}</button>`).join("")}</div>
        <span class="count mono" aria-live="polite"></span>
      </div>
      <div class="fieldmap${opts.full ? " full" : ""}" id="fm">
        <svg id="fm-map" viewBox="0 0 975 610" role="img" aria-label="${esc(dict.fieldMap)}" hidden></svg>
        <div class="alist" id="alist"${opts.full ? "" : " data-lenis-prevent"}></div>
      </div>
    </div>`);
    const input = $(".search", box);
    const alist = $(".alist", box);
    const count = $(".count", box);
    let map = null;
    let current = null;

    const row = (a) => {
      const meta = [t(a.institution), t(a.lab)].filter(Boolean).join(" · ");
      return `<div class="a mono" data-key="${esc(keys.get(a))}">
        <b>${esc(t(a.name))}</b><span class="tag">${esc(t(a.area))}</span>
        <span class="i">${esc(meta)}</span>
        ${t(a.status) ? `<p>${esc(t(a.status))}</p>` : ""}
        ${opts.full && t(a.notes) ? `<p class="note">${esc(t(a.notes))}</p>` : ""}
        ${opts.full ? srcLink(a.link) : ""}
      </div>`;
    };
    const highlight = (key) => {
      current = key;
      $$(".a", alist).forEach((r) => r.classList.toggle("on", !!key && r.dataset.key === key));
    };
    const draw = () => {
      const rows = searchAdvisors(advisors);
      alist.innerHTML = rows.length ? rows.map(row).join("") : `<p class="empty">${esc(dict.noAdvisors)}</p>`;
      count.textContent = dict.advisorCount(rows.length, advisors.length);
      current = null;
      return rows;
    };
    // Only the list is redrawn while filtering, so the search box keeps focus and caret.
    const update = () => {
      const rows = draw();
      if (map && typeof map.update === "function") map.update(rows);
    };

    // Row -> pin.
    const hover = (key) => {
      if (key === current) return;
      highlight(key);
      if (map && typeof map.focus === "function") map.focus(key);
    };
    alist.addEventListener("mouseover", (e) => { const r = e.target.closest(".a"); if (r) hover(r.dataset.key || null); });
    alist.addEventListener("mouseleave", () => hover(null));
    alist.addEventListener("focusin", (e) => { const r = e.target.closest(".a"); if (r) hover(r.dataset.key || null); });
    alist.addEventListener("focusout", (e) => { if (!alist.contains(e.relatedTarget)) hover(null); });
    // Pin -> rows. A capped list (overview) scrolls itself, never the page.
    const onFocus = (key) => {
      highlight(key || null);
      if (!key || alist.scrollHeight <= alist.clientHeight + 1) return;
      const first = $$(".a", alist).find((r) => r.dataset.key === key);
      if (first) {
        const top = alist.scrollTop + first.getBoundingClientRect().top - alist.getBoundingClientRect().top;
        alist.scrollTo({ top, behavior: reducedMotion.matches ? "auto" : "smooth" });
      }
    };

    input.addEventListener("input", () => { state.advisorQuery = input.value; update(); });
    $$("[data-area]", box).forEach((b) => b.addEventListener("click", () => {
      state.advisorArea = b.dataset.area;
      $$("[data-area]", box).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      update();
    }));

    draw();
    const svg = $("#fm-map", box);
    whenViz((V) => { // filter again: the user may have typed before the libraries arrived
      if (V.fieldMap) map = own(V.fieldMap(svg, searchAdvisors(advisors), (DATA && DATA.places) || {}, onFocus)) || null;
    });
    return box;
  }
  const campusCount = (ed) => new Set(list(ed.advisors).map(placeKey).filter(Boolean)).size;

  /* ---------- edition pieces ---------- */
  const noteCard = (n) => `<article class="card">
      <h4>${extLink(n.link, `${esc(t(n.title))}${safeUrl(n.link) ? ' <span class="arr" aria-hidden="true">↗</span>' : ""}`)}</h4>
      ${t(n.summary) ? `<p>${esc(t(n.summary))}</p>` : ""}
    </article>`;

  function fundingCard(f) {
    const dict = L();
    const st = Core.fundingStatus(Core.t(f.status, "en"));
    return `<article class="card">
      ${st ? `<span class="chip dot st-${st}">${esc(dict[STATUS_KEYS[st]])}</span>` : ""}
      <h3>${esc(t(f.name))}</h3>
      ${t(f.status) ? `<p class="status">${esc(t(f.status))}</p>` : ""}
      ${t(f.details) ? `<p>${esc(t(f.details))}</p>` : ""}
      ${srcLink(f.link)}
    </article>`;
  }

  function fundingSummary(funds) {
    const n = {};
    funds.forEach((f) => { const st = Core.fundingStatus(Core.t(f.status, "en")); if (st) n[st] = (n[st] || 0) + 1; });
    return Object.keys(STATUS_KEYS).filter((st) => n[st]).map((st) => `${n[st]} ${L()[STATUS_KEYS[st]]}`).join(" · ");
  }

  const headlineList = (heads) => `<ol class="hl-list">${heads.map((hd) => {
    const text = t(hd && hd.text) || t(hd);
    return `<li><div><p>${esc(text)}</p>${srcLink(hd && hd.link)}</div></li>`;
  }).join("")}</ol>`;

  function newHires(nh) {
    if (!nh || typeof nh !== "object") return "";
    const status = t(nh.status), context = t(nh.context);
    if (!status && !context) return "";
    return blk("", L().newHires, `<div class="card nh ticked">
      ${status ? `<p class="status">${esc(status)}</p>` : ""}${context ? `<p>${esc(context)}</p>` : ""}
    </div>`);
  }

  /* ---------- pages ---------- */
  function emptyPage(el) {
    el.innerHTML = `<section class="sec"><div class="wrap"><p class="empty">${esc(L().noResults)}</p></div></section>`;
  }

  function digestPage(el, ed, back) {
    const dict = L();
    const items = list(ed.items), notes = list(ed.notes), srcs = list(ed.sources);
    const parts = [lede(dict.digestSub), layerList(ed, { openFirst: true })];
    if (notes.length) parts.push(blk(pad2(notes.length), dict.alsoNoting, `<div class="cards">${notes.map(noteCard).join("")}</div>`));
    if (srcs.length) parts.push(sourcesBlk(srcs));
    el.replaceChildren(
      h(editionHeader(ed, Core.issueNumbers(editions()), { back })),
      section("h-layers", `01 / ${dict.tagLayers}`, "secDigest", items.length ? `L01–L${pad2(items.length)}` : "", parts),
    );
  }

  function phdPage(el, ed, back) {
    const dict = L();
    const heads = list(ed.headlines), funds = list(ed.funding), unv = list(ed.unverified), srcs = list(ed.sources);
    const idx = counter();
    const secs = [];
    if (heads.length) {
      secs.push(section("h-hl", idx(dict.tagHeadlines), "headlines", `H01–H${pad2(heads.length)}`, [headlineList(heads)]));
    }
    const campuses = campusCount(ed);
    const cadence = DATA.site && DATA.site.cadence && t(DATA.site.cadence.phd_watch);
    // No advisors in this edition: no empty map and no search over nothing.
    secs.push(section("h-adv", idx(dict.tagAdvisors), "secPhd",
      [campuses ? dict.campusCount(campuses) : "", cadence].filter(Boolean).join(" · "),
      [lede(dict.phdSub), list(ed.advisors).length ? advisorBlock(ed, { full: true }) : "", newHires(ed.new_hires)]));
    if (funds.length) {
      secs.push(section("h-fund", idx(dict.kindFunding), "funding", fundingSummary(funds),
        [`<div class="cards">${funds.map(fundingCard).join("")}</div>`]));
    }
    // Loose ends close whichever section came last.
    const tail = [];
    if (unv.length) tail.push(blk(pad2(unv.length), dict.unverified, `<ul class="bullets">${unv.map((u) => `<li>${esc(t(u))}</li>`).join("")}</ul>`));
    if (srcs.length) tail.push(sourcesBlk(srcs));
    if (tail.length) secs[secs.length - 1].firstElementChild.append(frag(tail.join("")));
    el.replaceChildren(h(editionHeader(ed, Core.issueNumbers(editions()), { back })), ...secs);
  }

  // .line clips; the inner .ln is what Viz.motion slides up into it.
  function heroTitle() {
    return list(L().heroTitle).map((line) =>
      `<span class="line"><span class="ln">${esc(line).replace(/\*([^*]+)\*/g, '<span class="o">$1</span>')}</span></span>`).join("");
  }

  // Static "N days" first; Viz.countdown(.clock) upgrades it to a live D/H/M/S clock.
  function nextCard(nd, now) {
    const dict = L();
    if (!nd) {
      return `<div class="next ticked"><div class="k mono">${esc(dict.nextDeadline)}</div><p class="none">${esc(dict.noUpcoming)}</p></div>`;
    }
    const days = Core.daysUntil(nd.date, now);
    const url = safeUrl(nd.link);
    const tag = url ? "a" : "div";
    const meta = [fmtDate(nd.date)].concat(nd.expected ? [dict.expected] : []).join(" · ");
    return `<${tag} class="next ticked"${url ? ` href="${esc(url)}" target="_blank" rel="noopener"` : ""}>
      <div class="k mono"><span aria-hidden="true">◉ </span>${esc(dict.nextDeadline)} · ${esc(kindLabel(nd.kind))}</div>
      <div class="clock" aria-hidden="true">${pad2(days)}<small>${esc(dict.days)}</small></div>
      <span class="sr-only">${esc(dict.daysLeft(days))}</span>
      <div class="lbl">${esc(t(nd.label))}</div>
      <div class="meta mono">${esc(meta)}${url ? ` · ${esc(dict.openLink)} <span aria-hidden="true">↗</span>` : ""}</div>
    </${tag}>`;
  }

  const VIEWS = {
    overview(el) {
      const dict = L();
      const now = new Date();
      const dls = deadlines();
      const nd = Core.nextDeadline(dls, now);
      const eds = editions();
      const digest = Core.latestOf(eds, "digest");
      const phd = Core.latestOf(eds, "phd-watch");
      // Crosshair parts start [hidden]; Viz.hero un-hides them on pointer devices.
      const hero = h(`<div class="hero">
        <div class="graticule" aria-hidden="true"></div>
        <svg class="topo" id="topo" aria-hidden="true" focusable="false"></svg>
        <div class="hair-x" aria-hidden="true" hidden></div><div class="hair-y" aria-hidden="true" hidden></div>
        <div class="readout" aria-hidden="true" hidden></div>
        <div class="hero-copy"><div class="wrap">
          <div>
            <div class="eyebrow mono">${esc(dict.heroEyebrow)}</div>
            <h1>${heroTitle()}</h1>
            <p class="sub">${esc(dict.heroSub)}</p>
          </div>
          ${nextCard(nd, now)}
        </div></div>
      </div>`);

      const idx = counter();
      const open = dls.filter((d) => Core.daysUntil(d.date, now) >= 0).length;
      const secs = [section("h-dl", idx(dict.deadlines), "secDeadlines", dict.dlCount(open, dls.length - open), [deadlineBlock(dls)])];
      if (digest) {
        const n = Core.issueNumbers(eds)[`digest|${digest.date}`];
        const aside = `${dict.hudIssue(pad3(n))} · ${fmtDate(digest.date)} · ${dict.nextIssue} ${fmtDate(Core.nextDigestDate(digest.date))}`;
        secs.push(section("h-dg", idx(dict.navDigest), "secDigest", aside,
          [layerList(digest, { openFirst: true }), `<a class="more mono" href="#/digest">${esc(dict.openEdition)}</a>`]));
      }
      if (phd) {
        const campuses = campusCount(phd);
        const cadence = DATA.site && DATA.site.cadence && t(DATA.site.cadence.phd_watch);
        secs.push(section("h-pw", idx(dict.navPhd), "secPhd",
          [campuses ? dict.campusCount(campuses) : "", cadence].filter(Boolean).join(" · "),
          [list(phd.advisors).length ? advisorBlock(phd) : "", `<a class="more mono" href="#/phd">${esc(dict.openEdition)}</a>`]));
      }
      el.replaceChildren(hero, ...secs);

      const topo = $(".topo", hero);
      const clock = $(".clock", hero);
      whenViz((V) => {
        if (V.hero) own(V.hero(topo, hero, vizLabels()));
        // Once the deadline's date is over, re-render: the card moves on to the next deadline (or noUpcoming).
        if (nd && clock && V.countdown) own(V.countdown(clock, nd, vizLabels(), () => render()));
      });
    },

    digest(el) {
      const ed = Core.latestOf(editions(), "digest");
      if (ed) digestPage(el, ed, false); else emptyPage(el);
    },

    phd(el) {
      const ed = Core.latestOf(editions(), "phd-watch");
      if (ed) return phdPage(el, ed, false);
      // No PhD watch editions are published: send #/phd to the overview, as issue() does for unknown editions.
      history.replaceState(null, "", "#/");
      state.route = { view: "overview" };
      renderHud();
      return VIEWS.overview(el);
    },

    archive(el) {
      const dict = L();
      const eds = editions();
      const nums = Core.issueNumbers(eds);
      const kinds = [["all", dict.all], ["digest", dict.digestKind]];
      if (eds.some((e) => e.kind === "phd-watch")) kinds.push(["phd-watch", dict.phdKind]);
      const s = section("h-arch", dict.navArchive, "historyTitle", "", [
        lede(dict.historySub),
        `<div class="toolbar">
          <input type="search" class="search" id="arch-q" value="${esc(state.historyQuery)}" placeholder="${esc(dict.historySearch)}" aria-label="${esc(dict.historySearch)}" autocomplete="off" spellcheck="false">
          <div class="seg" role="group" aria-label="${esc(dict.kindFilter)}">${kinds.map(([v, label]) =>
            `<button type="button" data-hkind="${v}" aria-pressed="${state.historyKind === v}">${esc(label)}</button>`).join("")}</div>
          <span class="count mono" aria-live="polite"></span>
        </div>
        <div class="arch-list"></div>`,
      ], "h1");
      const input = $("#arch-q", s);
      const out = $(".arch-list", s);
      const count = $(".count", s);

      const row = (e) => `<a class="issue-row" href="${esc(issueHash(e))}">
          <span class="no mono">${esc(dict.hudIssue(pad3(nums[`${e.kind}|${e.date}`])))}</span>
          <span class="kind"><span class="chip dot ${edKindClass(e.kind)}">${esc(edKindName(e.kind))}</span></span>
          <span class="ti">${esc(t(e.title))}${isLatest(e) ? ` <span class="chip solid">${esc(dict.latestBadge)}</span>` : ""}</span>
          <span class="dt mono">${esc(fmtDate(e.date))}</span>
        </a>`;
      // Search matches either language, like the advisor search.
      const draw = () => {
        const f = { kind: state.historyKind, query: state.historyQuery };
        const hit = new Set([...Core.filterHistory(eds, f, "en"), ...Core.filterHistory(eds, f, "zh")]);
        const rows = Core.filterHistory(eds, { kind: state.historyKind, query: "" }, state.lang).filter((e) => hit.has(e));
        count.textContent = dict.issueCount(rows.length, eds.length);
        if (!rows.length) { out.innerHTML = `<p class="empty">${esc(dict.noResults)}</p>`; return; }
        const months = new Map();
        rows.forEach((e) => {
          const m = e.date.slice(0, 7);
          if (!months.has(m)) months.set(m, []);
          months.get(m).push(e);
        });
        out.innerHTML = Array.from(months, ([m, es]) =>
          `<div class="month"><h2 class="month-h mono">${esc(fmtMonth(m))}</h2>${es.map(row).join("")}</div>`).join("");
      };
      input.addEventListener("input", () => { state.historyQuery = input.value; draw(); });
      $$("[data-hkind]", s).forEach((b) => b.addEventListener("click", () => {
        state.historyKind = b.dataset.hkind;
        $$("[data-hkind]", s).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
        draw();
      }));
      draw();
      el.replaceChildren(s);
    },

    issue(el, route) {
      const ed = editions().find((e) => e.kind === route.kind && e.date === route.date);
      const page = ed && { digest: digestPage, "phd-watch": phdPage }[ed.kind];
      if (!page) {
        // Unknown edition: show the overview, and make the URL and the nav agree with it.
        history.replaceState(null, "", "#/");
        state.route = { view: "overview" };
        renderHud();
        return VIEWS.overview(el);
      }
      return page(el, ed, true);
    },
  };

  function renderView(intro) {
    const el = $("#view");
    // A full re-render (language, appearance, system scheme) keeps focus and caret in a search box.
    const active = document.activeElement;
    const keep = active && active.id && active.tagName === "INPUT" && el.contains(active)
      ? { id: active.id, start: active.selectionStart, end: active.selectionEnd } : null;
    renderGen++;
    renderedDay = new Date().toDateString();
    teardown();
    if (loadFailed) {
      el.innerHTML = `<p class="state error" role="alert">${esc(L().loadError)}</p>`;
    } else if (!DATA) {
      el.innerHTML = `<p class="state loading">${esc(L().loading)}</p>`;
    } else {
      (VIEWS[state.route.view] || VIEWS.overview)(el, state.route);
      own(viz("motion", el, { intro }));
    }
    const again = keep && document.getElementById(keep.id);
    if (again) {
      again.focus({ preventScroll: true });
      try { again.setSelectionRange(keep.start, keep.end); } catch (e) { /* no selection API */ }
    }
  }

  // intro: a route render (first load or navigation), so entrance motion plays. Language and
  // appearance re-renders leave it out, so the page does not replay its entrances.
  function render(intro) {
    document.documentElement.lang = state.lang === "zh" ? "zh-Hant" : "en";
    document.title = L().siteName;
    applyAppearance();
    renderHud();
    renderFooter();
    renderView(!!intro);
  }

  function go(route) {
    location.hash = Core.routeHash(route);
  }

  /* ---------- mobile menu ---------- */
  const mobile = matchMedia("(max-width: 900px)");
  const menuOpen = () => $("#hud").classList.contains("open");

  function setMenu(open) {
    $("#hud").classList.toggle("open", open);
    document.body.classList.toggle("menu-open", open);
    $("#menu-btn").setAttribute("aria-expanded", String(open));
    $("#menu-btn .t").textContent = L()[open ? "menuClose" : "menu"];
    viz("lockScroll", open);
  }

  /* ---------- events ---------- */
  function bind() {
    addEventListener("hashchange", () => {
      state.route = Core.parseRoute(location.hash);
      setMenu(false);
      render(true);
      if (!viz("scrollTop")) scrollTo(0, 0); // through Lenis when it runs
      $("#view").focus({ preventScroll: true });
    });

    $$("[data-set-lang]").forEach((b) => b.addEventListener("click", () => {
      state.lang = b.dataset.setLang;
      store.set("lang", state.lang);
      render();
    }));
    $$("[data-set-appearance]").forEach((b) => b.addEventListener("click", () => {
      state.appearance = b.dataset.setAppearance;
      store.set("appearance", state.appearance);
      render();
    }));
    darkScheme.addEventListener("change", () => {
      if (state.appearance === "system") render();
    });
    // Back on the tab on a later day: redraw the overview so days left, "hot" and up next are current.
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && DATA && state.route.view === "overview" && new Date().toDateString() !== renderedDay) render();
    });

    $("#menu-btn").addEventListener("click", () => setMenu(!menuOpen()));
    $$("#sheet a").forEach((a) => a.addEventListener("click", () => setMenu(false)));
    document.addEventListener("click", (e) => {
      if (menuOpen() && !e.target.closest("#hud")) setMenu(false);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && menuOpen()) {
        setMenu(false);
        $("#menu-btn").focus();
      }
    });
    mobile.addEventListener("change", (e) => {
      if (!e.matches) setMenu(false);
    });

    $(".skip").addEventListener("click", (e) => {
      e.preventDefault(); // "#view" is not a route; move focus instead of changing the hash
      $("#view").focus();
    });
  }

  /* ---------- boot ---------- */
  async function loadJSON(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    return res.json();
  }

  function start(data) {
    DATA = data;
    loadFailed = false;
    render(true);
  }

  async function boot() {
    bind();
    render();
    // places.json only feeds map pins, so its absence degrades the map instead of failing the page.
    const places = loadJSON("data/places.json").catch((err) => {
      console.warn("places.json unavailable; advisors will be listed without map pins.", err);
      return {};
    });
    try {
      const editions = await loadJSON("data/editions.json");
      start({ ...editions, places: await places });
    } catch (err) {
      console.error(err);
      loadFailed = true;
      render();
    }
  }

  window.App = { start };
  boot();
})();
