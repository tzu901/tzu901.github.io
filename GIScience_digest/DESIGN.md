# Design System: GIScience Digest & PhD Watch
**Style name:** Contour · **Source of truth:** `assets/app.css` (tokens, components, breakpoints) and `assets/viz.js` (charts, motion). Every value below is copied from those two files.

## 1. Visual Theme & Atmosphere

Contour looks like a surveyor's instrument left running at night. A green-black field carries the faint contour lines of a synthetic terrain. A 120 px graticule fades out from the centre. A fixed HUD bar prints the station's coordinates (25.0330°N 121.5654°E, Taipei) beside the issue number and date. One hot colour, **Survey Orange**, marks whatever needs attention: the next deadline, today on the timeline, campus pins, focus rings. A cool mint handles the quiet labelling.

The mood is **precise, nocturnal and editorial**. The outside is an instrument panel and the inside is a well-set journal. Chrome is monospaced and uppercase. Reading text is a calm sans with generous line height. Light mode is a second material rather than an inversion: **survey paper**, meaning warm off-white stock, green-ink contours and a deeper vermilion accent.

**Key characteristics**
- Hairlines instead of boxes. 1 px rules and shared-border grids separate everything, and there are almost no shadows.
- Cartographic forms throughout: a decorative contour hero, a deadline transect and an advisor field map.
- Coordinates, issue numbers and countdowns are set in mono with tabular figures.
- One accent colour. The old four accent themes are gone; appearance is System, Light or Dark.
- Two languages, one at a time. The page shows either English or Traditional Chinese, never both. Only proper names (people, journals, labs, GeoAI) stay in English in the Chinese version.
- Content comes first. Nothing waits on JavaScript to become visible; maps and motion are extras.

## 2. Color Palette & Roles

Two token sets live on `:root[data-appearance="dark" | "light"]`, and dark is the default. A small inline script in `index.html` sets the saved appearance before the stylesheet loads, so the page never flashes the wrong theme. "System" follows `prefers-color-scheme` live.

### Dark: "night survey" (default)

**Foundation**
- **Night Moss Black** (#0A0F0D) – `--bg`. The page background. It is also the fill of hollow (past) timeline dots and the halo around map pins and labels.
- **Raised Moss** (#0F1613) – `--bg2`. The secondary surface: standalone cards, search fields, hover fill in hairline grids, the active advisor row.
- **Pine Hairline** (#1E2A25) – `--line`. Section rules, list dividers, hairline-grid seams, graticule lines and the nav hover fill.
- **Strong Pine Hairline** (#2A3A33) – `--line2`. Control borders (segmented controls, buttons, chips), timeline stems and axis, and the US outline.

**Text**
- **Mist White** (#E4ECE8) – `--text`. Headlines and primary text. It is also the fill of pressed toggles and tooltips, which are inverted UI.
- **Soft Mist** (#C9D4CF) – `--text-2`. Long-form body copy: digest fields, card paragraphs, summaries.
- **Lichen Gray** (#7C8C85) – `--muted`. Metadata, ledes, axis labels, inactive nav, the Closed status dot and the search field border (at least 3:1 on `--bg2`).

**Accent & signal**
- **Survey Orange** (#FF6A3D) – `--accent`, and `--accent-ink` in dark. The only signal colour. It covers the focus ring, text selection, today marker, campus pins and rings, crosshair and readout, the Latest chip, the pulse dot, deadlines within 7 days and open digest layers.
- **Phosphor Mint** (#8EF0C4) – `--mint`, and `--mint-ink` in dark. Quiet labelling: the hero eyebrow, digest field labels, advisor area tags, the Digest edition kind and the Confirmed status. It also tints the hero with a 5% glow.
- **Burnt Umber Ink** (#120804) – `--on-accent`. Text on orange fills: the Latest chip, readout, skip link and selection. It is the same in both appearances.

**Deadline kinds** (`.k-<kind>` sets `--c`, and every mark reads `--c`)
- **Survey Orange** (#FF6A3D) – `--k-phd`, an alias of `--accent`. PhD application deadlines, and the PhD Watch edition kind.
- **Phosphor Mint** (#8EF0C4) – `--k-cfp`, an alias of `--mint`. Calls for papers.
- **Periwinkle Signal** (#8AA8FF) – `--k-conf`. Conferences.
- **Survey Gold** (#F2C94C) – `--k-fund`. Funding, and the Pending status dot.

**Translucent & cartographic**
- **Faint Mint Contour** (rgba(140, 220, 190, .16)) – `--contour`. Ordinary hero contours.
- **Index Contour Mint** (rgba(140, 220, 190, .42)) – `--contour-hi`. Every fifth contour, the index contour.
- **Orange Halo** (rgba(255, 106, 61, .18)) – `--accent-glow`. The ring that breathes around the pulse dot.
- **Smoked Glass** (rgba(10, 15, 13, .72)) – `--hud-bg`. The HUD fill, under a 10 px backdrop blur.
- **Moss Glass Panel** (rgba(15, 22, 19, .8)) – `--panel`. The countdown card fill, under an 8 px backdrop blur.
- **Night Scrim** (rgba(10, 15, 13, .94)) – `--scrim`. A bottom-up gradient that lifts the hero copy off the contours.
- **Dark Landmass** (#0F1714) – `--land`. US state fills on the field map.
- **State Line Green** (#24332C) – `--land-edge`. State borders.

### Light: "survey paper"

The roles are the same as in dark; only the values change. Kind colours are darkened for paper, and each one reaches at least 3:1 on `--bg`. The two `-ink` tokens split off from their base colours so that small text keeps at least 4.5:1 on both `--bg` and `--bg2`.

**Foundation**
- **Survey Paper** (#F2F1EC) – `--bg`. The page background, hollow dots and label halos.
- **Folded Paper** (#E9E8E1) – `--bg2`. Cards, search fields, hover fills and the active advisor row.
- **Pencil Rule** (#D9DBD3) – `--line`. Hairlines, grid seams and the graticule.
- **Graphite Rule** (#C3C8BE) – `--line2`. Control borders, stems, axis and the US outline.

**Text**
- **Field Ink** (#16201B) – `--text`. Headlines, primary text and inverted fills.
- **Soft Field Ink** (#2B3731) – `--text-2`. Long-form body copy.
- **Slate Moss** (#5E6B65) – `--muted`. Metadata, secondary labels and the search field border.

**Accent & signal**
- **Vermilion Survey Orange** (#E5521F) – `--accent`. Fills, strokes, pins, focus ring and selection.
- **Deep Rust Ink** (#B93D0B) – `--accent-ink`. The accent wherever it is small text: section numbers, links, hot countdowns, open layer titles.
- **Surveyor Green** (#0F8A66) – `--mint`. CFP marks, the Confirmed and Digest dots, and the hero glow.
- **Deep Jade Ink** (#0B6E51) – `--mint-ink`. Mint as small text: the eyebrow, field labels and area tags.
- **Burnt Umber Ink** (#120804) – `--on-accent`. Unchanged from dark.

**Deadline kinds**
- **Vermilion Survey Orange** (#E5521F) – `--k-phd`. PhD.
- **Surveyor Green** (#0F8A66) – `--k-cfp`. CFP.
- **Cobalt Signal** (#4A6FE0) – `--k-conf`. Conferences.
- **Ochre** (#9C7200) – `--k-fund`. Funding, and Pending.

**Translucent & cartographic**
- **Faint Green-Ink Contour** (rgba(20, 90, 70, .16)) – `--contour`. Ordinary hero contours.
- **Index Green-Ink Contour** (rgba(20, 90, 70, .42)) – `--contour-hi`. Every fifth contour.
- **Vermilion Halo** (rgba(229, 82, 31, .18)) – `--accent-glow`. The pulse ring.
- **Paper Glass** (rgba(242, 241, 236, .78)) – `--hud-bg`. The HUD fill under blur.
- **Paper Glass Panel** (rgba(242, 241, 236, .86)) – `--panel`. The countdown card fill.
- **Paper Scrim** (rgba(242, 241, 236, .94)) – `--scrim`. The gradient behind the hero copy.
- **Pale Landmass** (#E6E5DE) – `--land`. US state fills.
- **State Line Gray** (#C9CCC2) – `--land-edge`. State borders.

## 3. Typography Rules

**Families** (Google Fonts, `display=swap`)
- **Space Grotesk** (400 / 500 / 600) – `--display`. A grotesque with engineered quirks, used for headlines, titles and the brand. It is always set tight.
- **Inter** (400 / 500 / 600) – `--sans`. Body copy and inputs.
- **JetBrains Mono** (400 / 500) – `--mono`. All chrome: HUD, labels, chips, buttons, axis text, coordinates, counters.
- **Noto Sans TC** (400 / 500 / 700) – second in every stack, so Traditional Chinese falls through to it in all three roles.

**Hierarchy**

| Role | Family | Size | Weight | Line height | Tracking |
|---|---|---|---|---|---|
| Hero title | Space Grotesk | clamp(46px, 7.4vw, 112px) | 500 | .92 | -.045em |
| Edition masthead | Space Grotesk | clamp(36px, 5.4vw, 76px), max 22ch | 500 | 1 | -.04em |
| Section title | Space Grotesk | clamp(32px, 4vw, 54px) | 500 | 1 | -.035em |
| Block title | Space Grotesk | clamp(22px, 2.4vw, 28px) | 500 | 1.2 | -.02em |
| Menu sheet item | Space Grotesk | 28px | 500 | 1.1 | -.02em |
| Layer title | Space Grotesk | 21px | 500 | 1.25 | -.015em |
| Archive row title | Space Grotesk | 20px | 500 | 1.3 | -.015em |
| Card title | Space Grotesk | 19px | 500 | 1.3 | -.01em |
| Advisor name | Space Grotesk | 17px | 500 | — | -.01em |
| Brand | Space Grotesk | 14px | 600 | — | .01em |
| Body | Inter | 16px | 400 | 1.6 (1.75 in Chinese) | 0 |
| Masthead summary | Inter | 17px | 400 | 1.7 | 0 |
| Digest field text | Inter | 15.5px | 400 | 1.7 | 0 |
| Card text | Inter | 14.5px | 400 | 1.65 | 0 |
| Chrome label (`.mono`) | JetBrains Mono | 11px | 400 | — | .06em, uppercase |
| Chip / field label | JetBrains Mono | 10px | 400 | 1 (chip) | .08em / .1em, uppercase |
| Countdown clock | JetBrains Mono | clamp(34px, 4vw, 52px) | 500 | 1 | -.02em, tabular |
| Up-next days | JetBrains Mono | 30px | 500 | 1.2 | -.02em, tabular |

**Rules**
- Headlines are always weight 500, never bold; only the brand uses 600. The bigger the size, the tighter the tracking.
- One word of the hero title ("frontier" / 「前沿」) is drawn as an outline: transparent fill with a 1 px `--text` stroke.
- In Chinese, headings relax to -.01em tracking and a line height of 1.08–1.15, and body text opens to 1.75.
- Mono is always uppercase and tracked (.06em; chips .08em, field labels .1em). Numbers use tabular figures.
- Headings use `text-wrap: balance`. Reading measures are capped at 65ch for digest columns, 68ch for ledes and summaries, 72ch for headlines, 76ch for the footer note and 80ch for bullets.

## 4. Component Stylings

**Shape.** Almost square. Cards and the countdown card get a 4 px radius (`--radius`). Controls get 6 px: segmented controls, buttons, search, nav links and the menu button. Chips and tooltips get 3 px. Dots, pins and the expand toggle are full circles.

**Depth.** Flat. Separation comes from 1 px hairlines and changes in fill, not from shadows. The only depth effects are:
- the backdrop blur on the HUD (10 px, saturate 1.2) and on the countdown card (8 px);
- the soft drop under the mobile menu sheet (`0 32px 48px -32px rgba(0, 0, 0, .45)`);
- the pulse ring.

* **HUD bar.** Fixed, 48 px tall, Smoked Glass with blur and a 1 px Pine Hairline below. From left to right it holds:
  - the brand (pulse dot + "GIScience Digest" / 「GIScience 速報」);
  - the nav, in mono 11 px uppercase and muted. Hover and the current item get `--text` on a `--line` fill with a 6 px radius;
  - the coordinates, issue and date, muted with tabular figures and hidden under 1100 px;
  - the EN / 中 toggle;
  - the System / Light / Dark icon toggle.
* **Mobile menu (≤ 900 px).** The nav and the appearance toggle move into a full-height sheet under the HUD, and the HUD turns opaque while the sheet is open. The two-line burger crosses into an X. Sheet items are 28 px Space Grotesk with mono numbers 01–04 and a trailing →, and the current item turns accent.
* **Pulse dot.** An 8 px accent circle with a 4 px halo that breathes out to 7 px and fades on a 2.4 s loop. It is static in the footer.
* **Segmented control.** A 1 px `--line2` outline with hairline dividers and a 6 px radius. Labels are mono 11 px uppercase, muted. The pressed state is inverted (`--text` fill, `--bg` text). Heights are 26 px in the HUD, 36 px in the menu sheet and 40 px in toolbars.
* **Buttons.** 36 px tall with 14 px side padding, transparent with a `--line2` border, mono 11 px uppercase. On hover the border turns accent and the text turns accent ink. The pressed state is inverted.
* **Search input.** 40 px tall, `--bg2` fill, `--muted` border (at least 3:1 on `--bg2`, so the field stays visible), 6 px radius, Inter 15 px. The border turns `--text` on hover and accent on focus.
* **Focus.** A 2 px solid accent outline with a 2 px offset everywhere. Inside segmented controls it is inset (-3 px).
* **Links.** Accent ink with a 1 px underline at 40% of the text colour, offset 3 px. The underline goes to full strength on hover. "Read full edition" links are mono, with an arrow that slides 4 px right.
* **Chips.** 22 px tall with a 3 px radius and a `--line2` border, in mono 10 px uppercase at .08em, muted. Variants:
  - `dot` adds a 6 px dot in the kind or status colour;
  - `solid` is an accent fill with `--on-accent` text, used for the Latest badge;
  - `ink` uses the text colour.

  Funding status chips use these dots: Confirmed is mint, Pending is gold, Closed is muted. Low relevance has a dashed border and a hollow dot.
* **Cards.** 22 / 24 / 24 px padding, `--bg2` with a 1 px `--line` border and a 4 px radius. Inside a card grid they drop the border and radius and become cells of a **hairline grid**:
  - 1 px gaps over `--line` box-shadows;
  - cells on `--bg`, turning `--bg2` on hover;
  - columns that auto-fill from 340 px.
* **Survey corner ticks.** 10 px L-shaped accent corners at the top left and bottom right, like registration marks. They appear on the countdown card and the new-hires card.
* **Countdown card.** `--panel` with an 8 px blur, a `--line2` border, 20 × 22 px padding and ticked corners. The kind label is in accent ink. The D / H / M / S clock is large mono with small muted unit letters.
* **Up-next cells.** Four hairline-grid cells, which become 2 under 900 px and 1 under 600 px. Days remaining are 30 px mono and turn accent ink within 7 days.
* **Deadline list.** Rows of date | kind chip | label | countdown on 1 px rules, with columns of 120 / 150 / fluid / 130 px. Past rows mute their label, and hot rows colour their countdown.
* **Digest layers.** An accordion of rules. Each row holds:
  - a mono id (L01…);
  - a 21 px title;
  - the authors in mono, hidden under 900 px;
  - a 22 px circular ± toggle whose vertical bar rotates flat when the layer opens.

  An open row colours its id and title in accent ink, and hover nudges the row 10 px right. The open body is a two-column reading layout: Question / Gap / Method on the left, Result / Why it matters on the right. The columns are at most 65ch wide with a 56 px gap, and they indent 90 px to sit under the title. Field labels are mono 10 px in mint ink. Under 900 px the body is a single column.
* **Advisor list.** Mono rows on hairlines. The name is 17 px Space Grotesk, the area tag is mint ink, and the institution and lab are muted. The active row (from map hover) gets `--bg2` and a 2 px accent bar on the left. On the overview the list is capped at 520 px above 900 px and scrolls itself; on the PhD page it runs full length.
* **Numbered lists.** Sources are numbered 01, 02… in muted mono. Headlines are numbered H01, H02… in accent ink. Unverified items are bullets marked by a 10 px accent dash, on dashed rules.
* **Tooltip.** Inverted (`--text` fill, `--bg` text), 3 px radius, Inter 12.5 px, at most 280 px wide. Its 5 px arrow stays on the dot when the tip is clamped to the chart edge.
* **Edition masthead.** Padded clear of the HUD (+80 px), with a 120 px graticule that fades out from the top right. It holds a back link, chips (kind, issue number, Latest), a title of up to 76 px, a summary and a mono facts row (published, next issue, cadence).
* **Archive rows.** Issue number (accent ink, tabular) | kind chip | title | date, grouped under muted mono month headings. Hover nudges the row 10 px and colours the title.
* **States.** The loading state is a centred pulse dot, and errors use accent ink.

## 5. Layout Principles

- **Frame.** The content column is at most 1280 px wide (`--wrap`), with 32 px gutters (`--gutter`) that drop to 16 px under 600 px.
- **HUD offset.** The HUD is 48 px (`--hud-h`). The first section or masthead pads itself below it: +72 px for a section and +80 px for a masthead (+48 px for both under 600 px). The hero runs under the translucent HUD on purpose. Anchor targets land HUD + 16 px from the top.
- **Section rhythm.** Sections have 96 px of padding top and bottom (72 px under 900 px, 56 px under 600 px), and each one closes with a hairline. Blocks inside a section sit 72 px apart (56 px under 600 px).
- **Section head.** A three-column grid with 32 px gaps, bottom-aligned, 40 px above the content:
  - a 200 px index column ("01 / Deadlines" in accent-ink mono);
  - the title;
  - a right-aligned muted aside (counts, issue, cadence).

  The lede indents 232 px so it lines up with the title. Under 900 px the head stacks.
- **Hero.** min(100svh, 860px) tall, and at least 600 px (680 px under 600 px). The copy is anchored bottom left over the scrim, and the countdown card sits bottom right in a 1.5fr / 1fr split with a 48 px gap. It stacks under 900 px.
- **Field map.** The map and list split 1.6fr / 1fr with a 40 px gap. On the PhD page the map sticks at HUD + 24 px beside the full list. When the map is missing, the list spreads into auto-fill columns of 340 px.
- **Breakpoints.**
  - 1100 px: the HUD coordinates disappear.
  - 900 px: the menu sheet appears. Section heads, hero, map and layer bodies go to one column, and up-next goes to two.
  - 600 px: gutters drop to 16 px, everything is single column, and only the focused map pin shows its label.
- **No sideways scroll at 375 px.** Grid tracks use `minmax(0, 1fr)`, long URLs wrap anywhere, and the timeline tooltip is clamped inside the chart.

## 6. Motion

**Principles**
- CSS never pre-hides content. A from-state is set only by a tween that starts at once, or by a ScrollTrigger reveal for content below the fold. With no motion, everything is simply there.
- Entrances play on route renders: first load and navigation. Switching language or appearance re-renders the view without replaying them.
- Content that has been on screen for longer than 1000 ms is left alone: no intro and no reveal. Reveals play once.

**Libraries.** GSAP 3.13.0 + ScrollTrigger and Lenis 1.1.20. `viz.js` loads them from jsDelivr asynchronously, and the wait is capped at 8 s.

**Smooth scroll.** There is one Lenis instance with `lerp: 0.1`, driven by the GSAP ticker with lag smoothing off, and it feeds ScrollTrigger.
- Lenis stops while the mobile sheet is open; the sheet and the capped advisor list scroll natively.
- Route changes jump to the top immediately.
- ScrollTrigger positions refresh 100 ms after the view's size changes.

| Moment | Targets | From | Duration | Ease | Stagger | Start |
|---|---|---|---|---|---|---|
| Contour draw-in (first page load only) | every hero contour | dash offset = path length | 2.6s | power2.inOut | 0.03s | at once |
| Headline reveal | each title line, rising inside a clipping box | yPercent 105 | 1.2s | expo.out | 0.09s | 0.3s delay |
| Hero support | eyebrow, subtitle, countdown card | opacity 0, y 18px | 0.9s | power1.out | 0.1s | 0.7s delay |
| Section heads | the head's children | opacity 0, y 26px | 0.8s | power3.out | 0.08s | top at 85% of viewport |
| Digest layers | layer rows | opacity 0, x -20px | 0.6s | power1.out | 0.05s | 85% |
| Timeline | dots and halo | scale 0, centred | 0.5s | back.out(2) | 0.04s | 80% |
| Field map | campus pins | opacity 0 | 0.6s | power2.out | 0.03s | 80% |
| Layer expand / collapse | body height and vertical padding, 0 ↔ natural | — | 0.55s | power3.inOut | — | on click; a click mid-tween reverses from the current size |
| Layer content, on open | body children | opacity 0, y 12px | 0.5s | power1.out | 0.05s | 0.12s delay |

**CSS micro-motion** uses `--ease: cubic-bezier(.2, .7, .2, 1)`:
- colour and fill changes: .2s;
- the layer row nudge and the ± toggle: .3s;
- the archive row nudge, the burger and the "Read full edition" arrow: .25s;
- the menu sheet, which drops in 6 px over .3s;
- tooltip fade: .15s; crosshair fade: .2s;
- the pulse: a 2.4s loop.

**Live elements**
- The countdown ticks once a second, on the second, and stops while the tab is hidden. Once the deadline's date is over (or on return to a tab hidden past it), the overview re-renders, so the card moves on to the next deadline or to "No upcoming deadlines" and never rests at zero. Returning to the tab on a later day also redraws the overview's day counts.
- The crosshair works on fine pointers only. It paints once per animation frame and moves by transforms only. The readout sits 14 px from the pointer and flips sides within 200 px of the right edge or 64 px of the bottom.

**Reduced motion** (`prefers-reduced-motion: reduce`)
- GSAP, ScrollTrigger and Lenis are never requested. `Viz.motionReady()` resolves `false` at once, and `Viz.motion()` does nothing.
- CSS removes every animation and transition.
- Layers open and close instantly, and the advisor list jumps rather than scrolls to a pin's rows.
- Turning reduced motion on during a visit stops Lenis.

**No-CDN fallback**
- Without GSAP or Lenis, there is no motion and native scroll, and nothing is hidden.
- Without d3, the hero keeps its graticule and glow but has no contours or crosshair. The timeline slot and legend are removed, and the full deadline list opens once in their place.
- Without d3, topojson, the US atlas or `places.json`, the map stays hidden and the advisor list takes the full width. A failed atlas fetch logs a warning, and a later render retries it.
- The countdown needs no library, so it still ticks.
- The Google Fonts stylesheet loads without blocking render, so a hung font host never blanks the page; text shows in the fallback fonts until it arrives.
- When printing, every motion target prints in its end state.

## 7. Data Visualization

**Colour follows tokens.** No colour is written into the SVG. Every fill and stroke comes from a CSS class that reads tokens:
- contours read `--contour` and `--contour-hi`;
- deadline marks read `--c`, which `.k-*` classes set from `--k-*`;
- land reads `--land` and `--land-edge`;
- pins read `--accent` and `--bg`.

Flipping `data-appearance` therefore restyles every drawn mark, so a light/dark switch needs no redraw and the drawing code has no theme logic.

### Contour field (hero)
- **Terrain.** A synthetic field on a **150 × 90 grid**: the sum of six Gaussian bumps plus a low sine/cosine ripple (amplitudes 0.05 and 0.035). The tallest bump sits at (0.72, 0.32) in unit coordinates, and vertical distances are scaled by 0.62.
- **Levels.** `d3.contours` draws **thresholds from 0.05 to 1.25 in steps of 0.045** and drops any level above the peak. **Every 5th level is an index contour**, drawn 1.2 px in the index colour. The others are 1 px in the faint contour colour. Nothing is filled.
- **Fit.** The field is computed once per page. One uniform scale covers the hero and the overflow is cropped. Paths are redrawn on resize (150 ms debounce) at one-decimal precision.
- **Underlay.**
  - The graticule is 120 px squares in `--line` at 35% opacity, radially masked: opaque to 30%, clear by 80%, centred at 50% 45%.
  - A 5% mint glow sits in a 70% × 60% ellipse at 70% 30%.
- **Crosshair** (fine pointers only). 1 px accent hairlines at 50% opacity and an accent readout.
  - The readout shows latitude and longitude to 4 decimals across a decorative extent around Taiwan: 119.3–122.7°E, 21.7–25.6°N.
  - It also shows an elevation, read bilinearly from the same grid and scaled so that the peak reads 3952 m (Yushan).

### Deadline transect (timeline)
- **Domain.** A clamped `d3.scaleTime` that runs from **14 days before today to 14 days after the last deadline or range end**, with 8 px side padding. Deadlines that ended before the window are dropped.
- **Geometry.** 220 px tall, with a 34 px axis band at the bottom. Dots have a 5.5 px radius and sit 16 px above the axis.
- **Stacking.** Same-day deadlines stack (`Core.stackIndex`) at 17 px per level. A dot that would come within 13 px (2r + 2) of another dot on its level climbs until it is clear. The chart grows taller if the stack needs the room.
- **Axis.** A 6 px tick for every month, or every third month when the chart is narrower than 700 px. Labels are mono 10 px uppercase short month names, and January shows the year in `--text`.
- **Today.** A dashed (2 / 3) accent line, labelled TODAY in accent ink.
- **Marks.** They are drawn as stems, then ranges, then dots, so no line ever crosses a dot.
  - Stems run in `--line2` from each dot down to the axis.
  - **Range segments** (`end_date`) are 3 px round-capped bars in the kind colour.
  - Dots are filled with the kind colour and have a 1.5 px stroke in the same colour.
  - **Past deadlines are hollow**, with a `--bg` fill.
  - The next upcoming deadline gets a halo ring (r + 4.5, 45% opacity).
  - Hovering or pinning a dot grows it to r 8.
- **Interaction.** Hit circles are 17 px across.
  - With a mouse, hover shows the tooltip (date, kind, label, days left or ago) and a click opens the source.
  - On touch, the first tap pins the tooltip and the second opens the source.
- **Legend.** Mono swatches for PhD / CFP / Conference / Funding.

### Field map (advisors)
- **Projection.** `d3.geoAlbersUsa().scale(1280).translate([487.5, 305])` in a 975 × 610 viewBox. The states come from `us-atlas@3.0.1/states-10m.json`.
- **Base.** States are filled with `--land` and stroked 0.7 px in `--land-edge`. The national outline is 1 px `--line2` with round joins.
- **Pins.** There is one pin per campus; advisors are grouped through `places.json`. Each pin is a 4.5 px accent dot with a 1.5 px `--bg` stroke, plus an unfilled accent ring at 45% opacity with **radius 9 + 4n** for n advisors.
- **Labels.** The campus `short` name, with "×n" added when n > 1, in mono 15 px at .04em, haloed by a 3 px `--bg` stroke. Placement is greedy:
  - the biggest campuses are placed first;
  - each label takes the cheapest of six spots around its pin;
  - the cost penalises overlap with placed labels, other dots and rings, and running off the frame.
- **Linking.** Hovering a list row focuses its pin: the other pins drop to 25% opacity and the focused pin is raised. Hovering a pin highlights its rows and scrolls the capped list to them. Under 600 px only the focused pin shows its label.
- **Unmatched advisors** stay in the list without a pin, and are named once in a console warning.
