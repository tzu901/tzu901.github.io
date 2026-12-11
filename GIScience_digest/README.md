# GIScience Digest & PhD Watch

This is a journal-style static site for the **GIScience Digest** and the **PhD Advisor & Scholarship Watch**, built in a dark cartographic style called "Contour".

**Live:** https://tzu901.github.io/GIScience_digest/

The old address `/src/GIScience_digest/` is now only a redirect stub (`site/src/GIScience_digest/index.html`). It forwards to the new URL and keeps the hash, so `/src/GIScience_digest/#/phd` lands on `/GIScience_digest/#/phd`.

The site has no build step: it is plain HTML, CSS and JavaScript.
- d3, topojson, the US atlas, GSAP and Lenis load from jsDelivr at pinned versions.
- Fonts load from Google Fonts.
- Content never waits for these. If the CDN is down, every edition still renders, just without the maps and motion.

## Content updates (automated routine)

**The update routine must write to `site/GIScience_digest/data/editions.json`.**

It used to write `site/src/GIScience_digest/data/editions.json`. That folder now holds only the redirect stub, so nothing reads a file written there.

The format of `editions.json` is unchanged (`data_format_version: 1`). It has two top-level arrays:
- `editions`: each one has a `kind` (`digest` | `phd-watch`), a `date`, a bilingual `title`, and its items.
- `deadlines`: the deadlines shown on the timeline and countdown.

**Keep the two languages apart.** The page shows one language at a time, so every text field is written as `{"en": "…", "zh": "…"}`:
- The `en` text has no Chinese in it. Write "MOE Government Scholarship", not "公費留考".
- The `zh` text is Chinese. Only proper names stay in English: people, journals, conferences, tools, labs with no Chinese name, GeoAI, GIScience.
- This includes `authors`, the `label` of each source, `lab` and the image `credit`. A plain string still works, but it shows the same text in both languages, so use one only for a bare name such as `Spatial-Agent`.

```json
"authors": {
  "en": "Jing Li, Manos Papagelis. arXiv:2612.04908, 3 December 2026",
  "zh": "Jing Li、Manos Papagelis。arXiv:2612.04908，2026 年 12 月 3 日"
}
```

To add an edition, append one object to `editions`, and add any new deadlines to `deadlines`. Issue numbers, the archive, the countdown and the next-issue dates update automatically.

## Update cadence

- **GIScience Digest** — every 3 days.
- **PhD Advisor & Scholarship Watch** — weekly on Mondays.

The page footer works out the next date of each from the latest edition.

Each new edition is pushed to this repository's `main` branch. The GitHub Action in `.github/workflows/deploy.yml` then publishes `./site` to the `gh-pages` branch of `tzu901/tzu901.github.io`, and GitHub Pages serves it.

## Adding a campus (`data/places.json`)

The advisor field map pins each advisor at their campus. When a new advisor's school appears, add one entry to `site/GIScience_digest/data/places.json`. Key it by the English institution text (`institution.en`):

```json
"Arizona State University": { "lonlat": [-111.928, 33.424], "short": "ASU", "aliases": ["ASU"] }
```

This is an example of a new campus; it is not in the file yet. Add it inside the existing top-level object, and never repeat a key that is already there.

- `lonlat` puts **longitude first**.
- `short` is the label on the map. Keep it short and uppercase, like the existing entries.
- `aliases` lists other spellings of the same campus.

`Core.matchPlace` in `assets/core.js` matches an advisor to a place in this order:
1. The exact key.
2. Any key's `aliases`.
3. The text before ` (`, tried against the keys and then the aliases.

For example, `University of Minnesota (PhD candidate, Chiang lab)` reaches `University of Minnesota, Twin Cities` through the alias `University of Minnesota`.

If an advisor matches no place:
- they still appear in the advisor list, but get no map pin;
- the page logs one `console.warn` that names them;
- `node --test` fails the test `live data: every advisor in every phd-watch edition resolves to a place`, and the failure message names each unmatched institution.

That failure means "add the campus to `places.json`". The page still works without it, so the test is a reminder, not a blocker.

The map uses the AlbersUSA projection, which covers only the United States. A campus outside the US can't be pinned even when `places.json` has it; the advisor still appears in the list, and the page logs a warning that the campus is outside the US map.

## Files

In `site/GIScience_digest/`:

| File | What it holds |
|---|---|
| `index.html` | The page shell: HUD, font links, script tags |
| `assets/app.css` | All styles, including the dark and light token sets |
| `assets/core.js` | Pure logic: dates, issue numbers, routes, filters, place matching, funding status |
| `assets/i18n.js` | English and Traditional Chinese UI strings |
| `assets/app.js` | Data loading, hash router, language and appearance controls, all views |
| `assets/viz.js` | Contour hero, countdown, deadline timeline, field map and motion; loads its own CDN libraries |
| `data/editions.json` | All edition content and deadlines |
| `data/places.json` | Campus coordinates for the field map |
| `DESIGN.md` | The design system |
| `README.md` | This file |

At the repo root, `tests/core.test.js` holds the unit tests for `core.js` and the checks on the live data, and `tests/fixtures/` holds the frozen data some tests read. Neither is deployed.

## Routes

| Hash | View |
|---|---|
| `#/` | Overview: contour hero with a live countdown, deadline timeline, latest digest, advisor field map |
| `#/digest` | The latest GIScience Digest |
| `#/phd` | The latest PhD Watch: headlines, advisors and map, funding, new hires, sources |
| `#/archive` | Every back issue, searchable and grouped by month |
| `#/issue/<kind>/<date>` | One edition, e.g. `#/issue/digest/2026-12-10` |

An unknown route shows the overview. The page remembers the language (EN / 中) and appearance (System / Light / Dark) in `localStorage` under `gdw-lang` and `gdw-appearance`.

The old four accent themes were removed. Light, dark and system appearance remain.

## Run locally

The page fetches its JSON, so it needs a server. From the repo root, run:

```
python -m http.server --directory site
```

Then open http://localhost:8000/GIScience_digest/.

## Tests

From the repo root, run:

```
node --test
```

All 23 tests should pass. Use plain `node --test`: Node 24 treats `node --test tests/` as a module path and fails.

Tests that check facts about one day's content, such as issue numbers and edition counts, read a frozen copy of the 2026-12-10 data in `tests/fixtures/editions-2026-12-10.json`. The live `data/editions.json` and `data/places.json` are checked only for rules that hold after every update: the format version, ISO dates, one edition per kind and date, valid campus coordinates, a place for every advisor, and no Chinese inside English text. So the routine can keep appending editions and deadlines without breaking the tests.

## Design

[DESIGN.md](DESIGN.md) describes the visual system:
- colour tokens for both appearances;
- type and components;
- layout;
- motion values;
- how the contour field, deadline transect and field map are drawn.

## Notes

- Every claim in the editions comes from a public source, linked in that edition. When a source did not state a detail, the edition marks it as unavailable rather than guessing.
- The site is built for a fully funded US PhD starting Fall 2028 in GeoAI, spatial data science, and urban data science.
