(function (root) {
  "use strict";

  const pad = (n) => String(n).padStart(2, "0");
  const parseDate = (s) => {
    const [y, m, d] = s.split("-").map(Number);
    return new Date(y, m - 1, d);
  };
  const fmtDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const addDays = (s, n) => {
    const d = parseDate(s);
    d.setDate(d.getDate() + n);
    return fmtDate(d);
  };

  const Core = {
    t(obj, lang) {
      if (typeof obj === "string") return obj;
      if (!obj) return "";
      return obj[lang] || obj.en || "";
    },

    esc(s) {
      const map = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
      return String(s).replace(/[&<>"']/g, (c) => map[c]);
    },

    daysUntil(dateStr, today) {
      const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      return Math.round((parseDate(dateStr) - start) / 86400000);
    },

    latestOf(editions, kind) {
      let best = null;
      for (const e of editions) {
        if (e.kind === kind && (!best || e.date > best.date)) best = e;
      }
      return best;
    },

    issueNumbers(editions) {
      const out = {};
      const counts = {};
      const sorted = editions.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      for (const e of sorted) {
        counts[e.kind] = (counts[e.kind] || 0) + 1;
        out[`${e.kind}|${e.date}`] = counts[e.kind];
      }
      return out;
    },

    nextDeadline(deadlines, today) {
      let best = null;
      for (const d of deadlines) {
        if (Core.daysUntil(d.date, today) >= 0 && (!best || d.date < best.date)) best = d;
      }
      return best;
    },

    nextDigestDate(lastDate) {
      return addDays(lastDate, 3);
    },

    nextWeeklyDate(lastDate) {
      const dow = parseDate(lastDate).getDay(); // 0 = Sunday
      return addDays(lastDate, ((8 - dow) % 7) || 7);
    },

    parseRoute(hash) {
      const parts = String(hash || "").replace(/^#\/?/, "").split("/").filter(Boolean);
      switch (parts[0]) {
        case "digest": return { view: "digest" };
        case "phd": return { view: "phd" };
        case "archive": return { view: "archive" };
        case "issue":
          if (parts[1] && parts[2]) return { view: "issue", kind: parts[1], date: parts[2] };
          return { view: "overview" };
        default: return { view: "overview" };
      }
    },

    routeHash(route) {
      switch (route.view) {
        case "digest": return "#/digest";
        case "phd": return "#/phd";
        case "archive": return "#/archive";
        case "issue": return `#/issue/${route.kind}/${route.date}`;
        default: return "#/";
      }
    },

    matchPlace(institutionEn, places) {
      const hit = (key) => ({ key, lonlat: places[key].lonlat, short: places[key].short });
      if (places[institutionEn]) return hit(institutionEn);
      for (const key of Object.keys(places)) {
        const aliases = places[key].aliases || [];
        if (aliases.includes(institutionEn)) return hit(key);
      }
      const base = institutionEn.split(" (")[0];
      if (places[base]) return hit(base);
      for (const key of Object.keys(places)) {
        const aliases = places[key].aliases || [];
        if (aliases.includes(base)) return hit(key);
      }
      return null;
    },

    fundingStatus(statusEn) {
      const s = String(statusEn || "");
      if (/closed/i.test(s)) return "closed";
      // "Not yet confirmed", "not confirmed" and "unconfirmed" are pending, not confirmed.
      if (/\bconfirmed\b/i.test(s) && !/\b(?:not\s+(?:yet\s+)?|un)confirmed\b/i.test(s)) return "confirmed";
      if (/not applicable|low or no relevance/i.test(s)) return "low";
      if (/expected|not yet|tbd|not announced|unconfirmed|not confirmed/i.test(s)) return "pending";
      return null;
    },

    filterAdvisors(advisors, { query, area }, lang) {
      const q = String(query || "").trim().toLowerCase();
      const areaRe = area === "geoai" ? /geoai/i : area === "urban" ? /urban/i : null;
      return advisors.filter((a) => {
        if (areaRe && !areaRe.test(Core.t(a.area, "en"))) return false;
        if (!q) return true;
        const hay = [Core.t(a.name, lang), Core.t(a.institution, lang), Core.t(a.lab, lang), Core.t(a.notes, lang), Core.t(a.status, lang)]
          .join("\n")
          .toLowerCase();
        return hay.includes(q);
      });
    },

    filterHistory(editions, { kind, query }, lang) {
      const q = String(query || "").trim().toLowerCase();
      return editions
        .filter((e) => kind === "all" || !kind || e.kind === kind)
        .filter((e) => !q || Core.t(e.title, lang).toLowerCase().includes(q) || e.date.includes(q))
        .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    },

    stackIndex(sortedDeadlines) {
      let prev = null;
      let n = 0;
      return sortedDeadlines.map((d) => {
        n = d.date === prev ? n + 1 : 0;
        prev = d.date;
        return n;
      });
    },
  };

  if (typeof module === "object" && module.exports) module.exports = Core;
  else root.Core = Core;
})(this);
