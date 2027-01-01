'use strict';
// Trees of Taipei. Every surveyed tree of two districts, standing where it grows and as tall as it was measured.
// MapLibre draws the city, deck.gl the trees; everything on the paper around them is plain HTML.

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const D = window.TREE_DATA;
const EN = window.EN_NAMES;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = () => innerWidth <= 820;
const fmt = (n, d = 0) => n.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
const count = (n, one, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;
const areaName = (a) => EN.districts[a] || a;
const placeName = (p) => EN.places[D.places.indexOf(p)] || p;
const speciesName = (sp) => EN.species[sp];

/* ---------- the survey ---------- */

const H_MAX = 35; // meters; anything above is taken for a recording error
const GIRTH_MAX = 800; // centimeters

// What a species looks like in 3D. The first match wins.
const FORM_RULES = [
  ['dead', /枯木/],
  ['palm', /椰|棕櫚|海棗|蒲葵|旅人蕉|林投|白鳥蕉/],
  ['round', /竹柏|羅漢松|垂榕/],
  ['cone', /松|杉|柏|木麻黃|肖楠/],
  ['tier', /欖仁|木棉|黑板樹/],
  ['broad', /榕|菩提樹|鳳凰木|茄苳|樟|盾柱木|橡膠樹|紫檀|合歡|欒樹/],
  ['round', /./],
];
// Crown width as a share of height. The survey does not have it, so this is for looks only.
const CROWN = { palm: 0.5, cone: 0.36, tier: 0.62, broad: 0.85, round: 0.58 };
const RAIN = D.species.indexOf('臺灣欒樹');
const formOf = D.species.map((s) => FORM_RULES.find((r) => r[1].test(s))[0]);

const trees = D.rows.map(([x, y, h, girth, sp, pl, park, daan, co2], i) => {
  const hOk = h > 0 && h <= H_MAX;
  const gOk = girth > 0 && girth <= GIRTH_MAX;
  const dbh = gOk ? girth / Math.PI : null; // centimeters
  const H = hOk ? h : 10;
  const form = formOf[sp];
  const w = form === 'dead' ? 0 : Math.max(1.6, Math.min(18, H * CROWN[form]));
  return {
    id: i + 1, pos: [x, y], h, hOk, gOk, girth, dbh, sp, pl, park, co2, form, H, w,
    // The sun stands in the northwest, so shade falls to the southeast.
    shade: [x + (H * 0.2) / 101000, y - (H * 0.14) / 110600],
    area: daan ? '大安區' : '萬華區',
    carbon: hOk && gOk ? D.k[sp] * (dbh / 100) ** 2 * 0.79 * h : null,
    r: (dbh ?? 15) / 200,
    rnd: (i * 0.618034) % 1,
  };
});

const byArea = Object.fromEntries(['大安區', '萬華區'].map((area) => [area, trees.filter((t) => t.area === area)]));
const totalCity = D.districts.features.reduce((v, { properties: p }) => ({ street: v.street + p.street, park: v.park + p.park }), { street: 0, park: 0 });

/* ---------- tree shapes, one unit tall, standing on z = 0 ---------- */

/** `round` says how much the light treats the crown as one soft body (1) or as its single faces (0). */
function meshFrom(tris, shade, round = 0) {
  const P = [];
  const N = [];
  const C = [];
  for (const t of tris) {
    const [a, b, c] = t;
    const u = b.map((v, i) => v - a[i]);
    const v = c.map((q, i) => q - a[i]);
    const flat = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const fl = Math.hypot(...flat) || 1;
    for (const p of t) {
      const out = [p[0], p[1], (p[2] - 0.52) * 1.1];
      const ol = Math.hypot(...out) || 1;
      const n = flat.map((q, i) => (q / fl) * (1 - round) + (out[i] / ol) * round);
      const l = Math.hypot(...n) || 1;
      P.push(...p);
      N.push(n[0] / l, n[1] / l, n[2] / l);
      const s = shade(p[2]);
      C.push(s, s, s);
    }
  }
  const at = (a, size) => ({ value: new Float32Array(a), size });
  return { topology: 'triangle-list', attributes: { positions: at(P, 3), normals: at(N, 3), colors: at(C, 3), texCoords: at(new Array((P.length / 3) * 2).fill(0), 2) } };
}
/** A turned body: profile = [[radius, z], …] from the ground up. `wob` keeps the outline from being perfect. */
function lathe(profile, seg, wob = 0, seed = 1) {
  const pt = (j, i) => {
    const [r, z] = profile[j];
    const a = ((i % seg) / seg) * 2 * Math.PI + j * 0.35;
    const n = 1 + wob * Math.sin((i % seg) * 2.4 * seed + j * 1.9);
    return [r * n * Math.cos(a), r * n * Math.sin(a), z];
  };
  const T = [];
  for (let j = 0; j < profile.length - 1; j++) {
    for (let i = 0; i < seg; i++) {
      const [a, b, c, d] = [pt(j, i), pt(j, i + 1), pt(j + 1, i + 1), pt(j + 1, i)];
      if (profile[j][0] > 0) T.push([a, b, c]);
      if (profile[j + 1][0] > 0) T.push([a, c, d]);
    }
  }
  return T;
}
const ball = (x, y, z, r, rz, seed) => lathe([[0, -1], [0.75, -0.66], [1, 0], [0.72, 0.66], [0, 1]], 7, 0.12, seed).map((t) => t.map((p) => [p[0] * r + x, p[1] * r + y, p[2] * rz + z]));
/** Darker underneath, where the crown shades itself. */
const dim = (z0, z1) => (z) => 0.58 + 0.42 * Math.max(0, Math.min(1, (z - z0) / (z1 - z0)));

const CROWN_MESH = {
  broad: meshFrom([...ball(0, 0, 0.7, 0.34, 0.3, 1), ...ball(0.26, 0.06, 0.6, 0.24, 0.2, 2), ...ball(-0.2, 0.22, 0.58, 0.25, 0.2, 3), ...ball(-0.12, -0.27, 0.6, 0.23, 0.2, 4)], dim(0.38, 0.9), 0.72),
  round: meshFrom([...ball(0, 0, 0.58, 0.42, 0.28, 1), ...ball(0.12, -0.08, 0.78, 0.3, 0.22, 2)], dim(0.3, 0.88), 0.72),
  cone: meshFrom(lathe([[0, 0.14], [0.5, 0.18], [0.3, 0.44], [0.38, 0.45], [0.2, 0.7], [0.25, 0.71], [0, 1]], 8, 0.07), dim(0.12, 0.85), 0.4),
  tier: meshFrom([[0.3, 0.5], [0.52, 0.42], [0.7, 0.31], [0.87, 0.19]].flatMap(([z, r], k) => lathe([[0, z], [r, z + 0.02], [r * 0.5, z + 0.1], [0, z + 0.15]], 8, 0.12, k + 1)), dim(0.25, 0.9), 0.3),
  palm: meshFrom(Array.from({ length: 9 }, (_, i) => {
    const a = (i / 9) * 2 * Math.PI;
    const at = (r, z, o) => [r * Math.cos(a) - o * Math.sin(a), r * Math.sin(a) + o * Math.cos(a), z];
    const [c, l, r, m, e] = [[0, 0, 0.9], at(0.26, 0.97, 0.075), at(0.26, 0.97, -0.075), at(0.26, 1, 0), at(0.5, 0.78, 0)];
    return [[c, m, l], [c, r, m], [m, e, l], [m, r, e], [c, l, r], [l, e, r]];
  }).flat(), dim(0.75, 1)),
};
const TRUNK_MESH = meshFrom(lathe([[1.25, 0], [1, 0.12], [0.6, 1]], 6), () => 1);
const TRUNK_H = { palm: 0.92, cone: 0.5, tier: 0.88, broad: 0.55, round: 0.5, dead: 0.85 };

/* ---------- color ---------- */

const GREY = [168, 159, 142];
const GOLD = [217, 162, 58];
const FORM_COLOR = { broad: [92, 115, 84], round: [128, 144, 104], cone: [64, 94, 86], tier: [152, 158, 118], palm: [118, 146, 120], dead: GREY };
const FORMS = { broad: 'Spreading', round: 'Rounded', cone: 'Conical', tier: 'Tiered', palm: 'Palm', dead: 'Dead' };
const RAMP = [[219, 214, 176], [184, 192, 138], [139, 158, 104], [90, 122, 88], [46, 82, 73]];
const DENSITY = [[222, 214, 178], [199, 199, 148], [160, 174, 114], [115, 143, 93], [74, 110, 82], [40, 74, 66]];
const CLASSES = {
  height: { get: (t) => (t.hOk ? t.h : null), cuts: [6, 9, 12, 16], unit: 'Height in meters' },
  dbh: { get: (t) => t.dbh, cuts: [15, 30, 45, 60], unit: 'Trunk diameter in centimeters' },
  carbon: { get: (t) => t.carbon, cuts: [0.03, 0.1, 0.25, 0.6], unit: 'Estimated carbon in tonnes' },
};
const css = (c) => `rgb(${c.map(Math.round).join(' ')})`;

function colorOf(t) {
  if (S.color === 'natural') {
    if (t.sp === RAIN) return GOLD.map((v) => Math.min(255, v * (0.92 + t.rnd * 0.16)));
    if (t.form === 'dead') return GREY;
    return FORM_COLOR[t.form].map((v) => Math.min(255, v * (0.88 + t.rnd * 0.24)));
  }
  const c = CLASSES[S.color];
  const v = c.get(t);
  return v == null ? GREY : RAMP[c.cuts.filter((q) => v >= q).length];
}

/** A tree in outline, the size of a letter. */
const GLYPH = {
  broad: 'M9 17V9.6M9 12.4L6.4 10M9 11.4L11.8 9M1.6 9.2C1 6.6 3 5.4 4 5.3 4.4 3 6.6 1.6 8.8 2 10.8.8 13.4 2 13.6 4.3 15.8 4.5 17.2 6.4 16.4 8.6 15.8 10.6 13 11 11.8 10.2 9.6 11 6.6 11 5.6 10.4 4 11 2.2 10.6 1.6 9.2Z',
  round: 'M9 17V9.4M9 1.8C12.4 1.8 14.2 4.4 14.2 7.2 14.2 10.2 12 12 9 12S3.8 10.2 3.8 7.2C3.8 4.4 5.6 1.8 9 1.8Z',
  cone: 'M9 17V14M9 1.4C10.4 5.8 12 10.4 13.8 14H4.2C6 10.4 7.6 5.8 9 1.4Z',
  tier: 'M9 17V2M3 12.2C5 10.6 13 10.6 15 12.2ZM4.4 8.2C6 6.8 12 6.8 13.6 8.2ZM6.2 4.4C7 3.2 11 3.2 11.8 4.4Z',
  palm: 'M8.6 17C9.4 13 9.4 9 9 5.6M9 5.6C6.6 3.2 3.4 3.6 1.8 6.2M9 5.6C5.8 5.4 4 7.2 3.8 10M9 5.6C9 3 10.6 1.4 12.8 1.4M9 5.6C11.8 3.6 15 4.4 16.2 7M9 5.6C12 6 13.6 7.8 13.6 10.4',
  dead: 'M9 17V3M9 11L4.6 6.6M9 8.4L13 4.4M6.6 8.6L6.4 5.6',
};
function glyph(form, color) {
  const line = form === 'palm' || form === 'dead';
  return `<svg class="tree" viewBox="0 0 18 18" aria-hidden="true"><path d="${GLYPH[form]}" fill="${line ? 'none' : color}" stroke="${line ? color : 'color-mix(in srgb, ' + color + ', #231F1A 35%)'}" stroke-width="${line ? 1.5 : 1}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

/* ---------- state ---------- */

const S = { area: '大安區', metric: 'total', mode: 'trees', color: 'natural', hMin: 0, hMax: H_MAX, species: new Set(), picked: null, hexRadius: 100, near: true, ready: false, place: '大安森林公園' };
const NEAR_ZOOM = 15;
const SPOTS = { 大安區: ['大安森林公園', '仁愛路三段', '敦化南路二段', '辛亥路一段', '敦安公園'], 萬華區: ['青年公園', '艋舺公園', '艋舺大道', '環河南路三段', '糖廍文化園區'] };
let shown = [];
let byForm = {};
let map;
let overlay;
let turning = false;
/** 0 to 1: how far the trees have grown since they were last planted. */
let grown = calm ? 1 : 0;

const isCity = () => S.area === 'city';
const median = (a) => {
  if (!a.length) return null;
  a.sort((x, y) => x - y);
  const i = a.length >> 1;
  return a.length % 2 ? a[i] : (a[i - 1] + a[i]) / 2;
};
const press = (group, button) => $$(`${group} button`).forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
const passSource = (t) => (t.park ? $('#srcPark').checked : $('#srcStreet').checked);
const passHeight = (t) => (S.hMin === 0 && S.hMax === H_MAX) || (t.hOk && t.h >= S.hMin && t.h <= S.hMax);
const passSpecies = (t) => !S.species.size || S.species.has(t.sp);
const cityValue = (p) => (S.metric === 'total' ? p.street + p.park : p[S.metric]);

function say(message) {
  $('#notice').textContent = message;
  $('#notice').hidden = !message;
  $('#notice').removeAttribute('data-busy');
}

/** The map can be seen. A page that shows it in a frame waits for this word. */
function drawn() {
  if (parent !== window) parent.postMessage('drawn', '*');
}

/* ---------- drawing the trees ---------- */

function drawTrees() {
  if (!overlay) return;
  if (isCity()) return overlay.setProps({ layers: [] });
  const { SimpleMeshLayer, ScatterplotLayer, HexagonLayer } = deck;
  const common = {
    pickable: true, autoHighlight: true, highlightColor: [226, 150, 40, 150], getPosition: (t) => t.pos,
    material: { ambient: 0.62, diffuse: 0.62, shininess: 4, specularColor: [24, 22, 16] },
  };
  let layers;
  if (S.mode === 'density') {
    layers = [new HexagonLayer({
      id: 'density', data: shown, pickable: true, autoHighlight: true, highlightColor: [226, 170, 60, 170], getPosition: (t) => t.pos,
      radius: S.hexRadius, coverage: 0.84, extruded: true, elevationScale: Math.max(0.001, grown), elevationRange: [0, 145], colorRange: DENSITY, opacity: 0.94, gpuAggregation: false,
      getColorWeight: () => 1, getElevationWeight: () => 1, colorAggregation: 'SUM', elevationAggregation: 'SUM', material: { ambient: 0.56, diffuse: 0.42, shininess: 1, specularColor: [0, 0, 0] },
    })];
  } else if (S.mode === 'trees' && S.near) {
    const size = Math.max(0.001, grown);
    layers = [
      // A wash of ink under every crown keeps the trees on the ground.
      new ScatterplotLayer({ id: 'shade', data: shown, getPosition: (t) => t.shade, getRadius: (t) => t.w * 0.56, radiusScale: size, getFillColor: [62, 56, 40, 46], stroked: false, parameters: { depthWriteEnabled: false } }),
      new SimpleMeshLayer({ ...common, id: 'trunk', data: shown, mesh: TRUNK_MESH, sizeScale: size, getColor: [116, 98, 74], getScale: (t) => [t.r, t.r, t.H * TRUNK_H[t.form]] }),
      ...Object.keys(CROWN_MESH).map((form) => new SimpleMeshLayer({
        ...common, id: `crown-${form}`, data: byForm[form] || [], mesh: CROWN_MESH[form], sizeScale: size, getColor: colorOf,
        getOrientation: (t) => [0, t.rnd * 360, 0], getScale: (t) => [t.w, t.w, t.H], updateTriggers: { getColor: S.color },
      })),
    ];
  } else {
    layers = [new ScatterplotLayer({
      ...common, id: 'points', data: shown, getRadius: (t) => Math.max(1.1, t.w / 2), radiusMinPixels: S.mode === 'points' ? 2.4 : 1.7, radiusMaxPixels: 9,
      getFillColor: colorOf, stroked: true, getLineColor: [35, 31, 26, 90], lineWidthMinPixels: 0.5, updateTriggers: { getFillColor: S.color },
    })];
  }
  if (S.picked && S.mode !== 'density') {
    const t = S.picked;
    if (S.mode === 'trees' && S.near && CROWN_MESH[t.form]) {
      layers.push(new SimpleMeshLayer({ ...common, id: 'picked', data: [t], mesh: CROWN_MESH[t.form], pickable: false, getColor: [190, 74, 48], getOrientation: (d) => [0, d.rnd * 360, 0], getScale: (d) => [d.w * 1.03, d.w * 1.03, d.H * 1.02] }));
    }
    layers.push(new ScatterplotLayer({ id: 'ring', data: [t], getPosition: (d) => [...d.pos, 0.15], getRadius: (d) => Math.max(d.w * 0.7, 2), radiusMinPixels: 9, filled: false, stroked: true, getLineColor: [169, 58, 40], lineWidthUnits: 'pixels', getLineWidth: 2, parameters: { depthCompare: 'always' } }));
  }
  overlay.setProps({ layers });
}

let growing = 0;
/** The trees come up out of the ground. */
function grow() {
  cancelAnimationFrame(growing);
  if (calm) {
    grown = 1;
    return drawTrees();
  }
  const from = performance.now();
  const step = (now) => {
    const t = Math.min(1, Math.max(0, (now - from) / 1500));
    grown = 1 - (1 - t) ** 3.4;
    drawTrees();
    if (t < 1) growing = requestAnimationFrame(step);
  };
  growing = requestAnimationFrame(step);
}

/* ---------- the sheet ---------- */

function refresh() {
  if (isCity()) {
    renderCount();
    renderRanking();
    return;
  }
  const base = byArea[S.area];
  shown = base.filter((t) => passSource(t) && passHeight(t) && passSpecies(t));
  byForm = {};
  for (const t of shown) (byForm[t.form] ??= []).push(t);
  if (S.picked && !shown.includes(S.picked)) pick(null, false);
  drawTrees();
  renderCount();
  renderHist(base.filter((t) => passSource(t) && passSpecies(t)));
  renderSpecies();
  renderLegend();
  $('#empty').hidden = shown.length !== 0;
}
let queued = 0;
const refreshSoon = () => {
  queued ||= requestAnimationFrame(() => {
    queued = 0;
    refresh();
  });
};

function renderCount() {
  const p = $('#count');
  if (isCity()) {
    p.textContent = `Taipei counts ${fmt(totalCity.street)} trees on its streets and ${fmt(totalCity.park)} in its parks. In Daan and Wanhua each one is on the map.`;
    return;
  }
  const all = byArea[S.area].length;
  const kinds = new Set(shown.map((t) => t.sp));
  const half = median(shown.filter((t) => t.hOk).map((t) => t.h));
  const who = kinds.size === 1 ? speciesName([...kinds][0]) : `${count(kinds.size, 'species', 'species')}`;
  p.textContent = shown.length === all
    ? `${fmt(all)} trees of ${who}. Half of them stand taller than ${fmt(half, 1)} m.`
    : `${fmt(shown.length)} of ${fmt(all)} trees${kinds.size ? `, ${who}` : ''}.${half == null ? '' : ` Half of them stand taller than ${fmt(half, 1)} m.`}`;
  const rest = byArea[S.area].filter((t) => passHeight(t) && passSpecies(t));
  $('#streetCount').textContent = fmt(rest.filter((t) => !t.park).length);
  $('#parkCount').textContent = fmt(rest.filter((t) => t.park).length);
}

function renderHist(list) {
  const bins = new Array(H_MAX).fill(0);
  for (const t of list) if (t.hOk) bins[Math.min(H_MAX - 1, Math.floor(t.h))]++;
  const top = Math.max(...bins, 1);
  $('#hist svg').innerHTML = bins.map((n, i) => {
    const h = n ? Math.max(1, (n / top) * 50) : 0;
    const on = i + 1 > S.hMin && i < S.hMax;
    const fill = !on ? '#DDD5C1' : S.color === 'height' ? css(RAMP[CLASSES.height.cuts.filter((q) => i >= q).length]) : '#7B8C67';
    return `<rect x="${i * 10 + 0.7}" y="${52 - h}" width="8.6" height="${h}" fill="${fill}"/>`;
  }).join('');
  $('#hLabel').textContent = S.hMin === 0 && S.hMax === H_MAX ? 'any' : S.hMax === H_MAX ? `${S.hMin} m or more` : `${S.hMin} to ${S.hMax} m`;
  $('#hist').style.setProperty('--lo', S.hMin / H_MAX);
  $('#hist').style.setProperty('--hi', S.hMax / H_MAX);
}

function renderSpecies() {
  const n = new Map();
  for (const t of byArea[S.area]) if (passSource(t) && passHeight(t)) n.set(t.sp, (n.get(t.sp) || 0) + 1);
  for (const sp of S.species) if (!n.has(sp)) n.set(sp, 0);
  const q = $('#q').value.trim().toLowerCase();
  const rows = [...n].sort((a, b) => b[1] - a[1]);
  const top = rows[0]?.[1] || 1;
  const list = rows.filter(([sp]) => speciesName(sp).toLowerCase().includes(q) || D.species[sp].includes(q));
  const items = list.map(([sp, c]) => {
    const b = el('button', { type: 'button' });
    b.dataset.sp = sp;
    b.style.setProperty('--w', (c / top).toFixed(4));
    b.setAttribute('aria-pressed', String(S.species.has(sp)));
    b.innerHTML = glyph(formOf[sp], sp === RAIN ? css(GOLD) : css(FORM_COLOR[formOf[sp]]));
    b.append(el('span', { className: 'name', textContent: speciesName(sp) }), el('b', { textContent: fmt(c) }));
    return el('li', {}, b);
  });
  $('#species').replaceChildren(...(items.length ? items : [el('li', { className: 'none', textContent: 'No species by that name.' })]));
  $('#clearSp').hidden = !S.species.size;
}

const ramp = (colors, labels, unit) => `<div class="ramp">${colors.map((c, i) => `<span><i style="background:${css(c)}"></i>${labels[i] ?? ''}</span>`).join('')}</div>${unit}`;
function renderLegend() {
  const box = $('#legend');
  $$('#colors button').forEach((b) => (b.disabled = S.mode === 'density'));
  if (S.mode === 'density') {
    box.innerHTML = ramp(DENSITY, ['few', '', '', '', '', 'many'], 'Trees in each cell');
    return;
  }
  if (S.color === 'natural') {
    box.innerHTML = `<div class="forms">${Object.entries(FORMS).map(([k, name]) => `<span>${glyph(k, css(FORM_COLOR[k]))}${name}</span>`).join('')}<span class="rain">${glyph('broad', css(GOLD))}Taiwan golden-rain tree, in flower</span></div>`;
    return;
  }
  const { cuts, unit } = CLASSES[S.color];
  box.innerHTML = ramp(RAMP, [`under ${cuts[0]}`, ...cuts.map((c) => `${c}+`)], unit);
}

function renderRanking() {
  const data = D.districts.features.map((f) => f.properties).sort((a, b) => cityValue(b) - cityValue(a));
  const top = Math.max(...data.map(cityValue));
  $('#ranking').replaceChildren(...data.map((p) => {
    const b = el('button', { type: 'button', onclick: () => (byArea[p.name] ? setArea(p.name) : focusDistrict(p.name)) }, el('span', { className: 'name', textContent: areaName(p.name) }), el('b', { textContent: fmt(cityValue(p)) }));
    b.style.setProperty('--w', (cityValue(p) / top).toFixed(4));
    return el('li', {}, b);
  }));
}

/* ---------- one tree ---------- */

function pick(t, redraw = true) {
  S.picked = t;
  const tag = $('#tag');
  tag.hidden = !t;
  if (t) {
    // Restart the little drop onto the page.
    tag.style.animation = 'none';
    void tag.offsetWidth;
    tag.style.animation = '';
    $('#treeId').textContent = `No. ${fmt(t.id)}`;
    tag.querySelector('h2').textContent = speciesName(t.sp);
    tag.querySelector('.where').textContent = `${t.park ? 'In' : 'On'} ${EN.places[t.pl]}, ${areaName(t.area)}`;
    const rows = [
      ['Height', t.hOk ? `${fmt(t.h, 1)} m` : `${fmt(t.h, 1)} m?`],
      ['Girth', t.gOk ? `${fmt(t.girth)} cm` : `${fmt(t.girth)} cm?`],
      ['Trunk', t.dbh == null ? 'not known' : `${fmt(t.dbh)} cm across`],
      ['Carbon', t.carbon == null ? 'not known' : `about ${fmt(t.carbon, t.carbon < 0.1 ? 3 : 2)} t`],
    ];
    tag.querySelector('dl').replaceChildren(...rows.flatMap(([a, b]) => [el('dt', { textContent: a }), el('dd', { textContent: b })]));
    const odd = [!t.hOk && 'The recorded height cannot be right.', !t.gOk && 'The recorded girth cannot be right.', !D.kKnown[t.sp] && 'Carbon uses the default coefficient.'].filter(Boolean);
    const flag = tag.querySelector('.flag');
    flag.hidden = !odd.length;
    flag.textContent = odd.join(' ');
    $('#onlyThis').hidden = S.species.size === 1 && S.species.has(t.sp);
    drawPortrait(t, tag.querySelector('svg'));
  }
  if (redraw) drawTrees();
}

/** The tree in side view next to a person, at one scale. */
function drawPortrait(t, svg) {
  const g = 122;
  const k = 108 / Math.max(t.H, 5);
  const [h, w, r] = [t.H * k, Math.min(150, t.w * k), Math.max(0.9, t.r * k)];
  const c = 104;
  const leaf = t.form === 'dead' ? 'none' : css(t.sp === RAIN && S.color === 'natural' ? GOLD : colorOf(t));
  const blob = (x, y, rx, ry) => `<ellipse cx="${c + x * w}" cy="${g - y * h}" rx="${rx * w}" ry="${ry * h}"/>`;
  const crown = {
    broad: blob(0, 0.72, 0.36, 0.25) + blob(0.27, 0.6, 0.24, 0.18) + blob(-0.27, 0.6, 0.24, 0.18) + blob(0.02, 0.55, 0.3, 0.14),
    round: blob(0, 0.6, 0.46, 0.27) + blob(0.06, 0.8, 0.3, 0.19),
    cone: `<path d="M${c} ${g - h}Q${c + w * 0.2} ${g - h * 0.5} ${c + w / 2} ${g - h * 0.16}H${c - w / 2}Q${c - w * 0.2} ${g - h * 0.5} ${c} ${g - h}Z"/>`,
    tier: [[0.3, 0.5], [0.52, 0.42], [0.7, 0.31], [0.87, 0.19]].map(([z, q]) => blob(0, z + 0.06, q, 0.055)).join(''),
    palm: `<g fill="none" stroke="${leaf}" stroke-width="2.6" stroke-linecap="round">${[-1, -0.6, 0.6, 1].map((d) => `<path d="M${c} ${g - h * 0.91}q${d * w * 0.28} ${-h * 0.12} ${d * w * 0.5} ${h * 0.1}"/>`).join('')}<path d="M${c} ${g - h * 0.91}v${-h * 0.09}"/></g>`,
  }[t.form] ?? '';
  const p = 1.7 * k;
  const px = Math.min(226, c + Math.max(w / 2, 12) + 20);
  const lx = Math.max(6, c - w / 2 - 16);
  svg.setAttribute('aria-label', `Drawn next to a person 1.7 m tall, the tree is ${t.H} m tall`);
  svg.innerHTML = `<path d="M0 ${g + 0.5}H240" stroke="#B9AB8B"/>
    <path d="M${lx - 3} ${g - h}H${lx + 3}M${lx} ${g - h}V${g}M${lx - 3} ${g}H${lx + 3}" stroke="#8C8067" fill="none" stroke-width=".9"/>
    <path d="M${c - r * 1.3} ${g}L${c - r * 0.7} ${g - h * TRUNK_H[t.form]}H${c + r * 0.7}L${c + r * 1.3} ${g}Z" fill="#75634B"/>
    <g fill="${leaf}">${crown}</g>
    <g fill="#231F1A"><circle cx="${px}" cy="${g - p * 0.91}" r="${p * 0.085}"/><path d="M${px - p * 0.12} ${g - p * 0.78}Q${px} ${g - p * 0.85} ${px + p * 0.12} ${g - p * 0.78}L${px + p * 0.09} ${g - p * 0.42}L${px + p * 0.07} ${g}H${px - p * 0.07}L${px - p * 0.09} ${g - p * 0.42}Z"/></g>`;
}

/* ---------- moving about ---------- */

/** Keeps what matters in the part of the map that no sheet covers. */
const room = () => (small() ? { left: 0, right: 0, top: 60, bottom: Math.min(260, $('#sheet').offsetHeight) } : { left: $('#sheet').offsetWidth - 70, right: 0, top: 0, bottom: 0 });
function stopTurning() {
  turning = false;
  $('.view [data-v="orbit"]').setAttribute('aria-pressed', 'false');
}
function go(options) {
  if (!map) return;
  stopTurning();
  map[calm ? 'jumpTo' : 'flyTo']({ duration: 2100, curve: 1.3, essential: false, padding: room(), easing: (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2), ...options });
}
function spotCenter(name, area) {
  const i = D.places.indexOf(name);
  const list = byArea[area].filter((t) => t.pl === i);
  return [median(list.map((t) => t.pos[0])), median(list.map((t) => t.pos[1]))];
}
const spotView = (name, area) => ({ center: spotCenter(name, area), zoom: small() ? 15.3 : 16.05, pitch: 56, bearing: /[路道]/.test(name) ? 72 : -24 });

function visit(name, area) {
  S.place = name;
  showPlace();
  const view = spotView(name, area);
  if (S.mode === 'points') Object.assign(view, { pitch: 0, bearing: 0 });
  if (S.mode === 'density') Object.assign(view, { pitch: 55, zoom: 15.2 });
  go(view);
}
function districtView(area) {
  const list = byArea[area];
  // A few trees stand far out on the hills; the view is for the rest.
  const [w, e, n, s] = [[0, 0.01], [0, 0.99], [1, 0.99], [1, 0.03]].map(([k, share]) => list.map((t) => t.pos[k]).sort((a, b) => a - b)[Math.floor(share * (list.length - 1))]);
  const view = map.cameraForBounds([[w, s], [e, n]], { padding: 30, maxZoom: 14.4 });
  return { center: view?.center, pitch: 48, bearing: -16, zoom: Math.max(11.8, Math.min((view?.zoom ?? 13.5) + 0.15, 14.2)) };
}
function focusDistrict(name) {
  const r = D.districts.features.find((x) => x.properties.name === name).geometry.coordinates[0];
  S.place = areaName(name);
  showPlace();
  go({ center: [0, 1].map((i) => r.reduce((sum, p) => sum + p[i], 0) / r.length), zoom: 11.9, pitch: 48, bearing: -12 });
}

/** The caption under the map: a list of places to go to, or the name of what is shown. */
function showPlace() {
  const spots = SPOTS[S.area];
  const listed = !isCity() && spots.includes(S.place);
  $('#spotWrap').hidden = isCity();
  $('#placeName').hidden = !isCity();
  $('#placeName').textContent = S.place;
  if (!isCity()) {
    $('#spotSelect').replaceChildren(...(listed ? [] : [new Option(`Around ${areaName(S.area)}`, '')]), ...spots.map((name) => new Option(placeName(name), name)));
    $('#spotSelect').value = listed ? S.place : '';
  }
  $('#title').textContent = isCity() ? 'Trees of Taipei' : `Trees of ${areaName(S.area)}`;
}

function resetFilters(redraw = true) {
  S.species.clear();
  S.hMin = 0;
  S.hMax = H_MAX;
  $('#hMin').value = 0;
  $('#hMax').value = H_MAX;
  $('#srcStreet').checked = $('#srcPark').checked = true;
  $('#q').value = '';
  if (redraw) refresh();
}

function setArea(area) {
  if (!S.ready || S.area === area) return;
  S.area = area;
  resetFilters(false);
  pick(null, false);
  hideTip();
  press('#areas', $(`#areas [data-area="${area}"]`));
  $('#cityView').hidden = !isCity();
  $('#treeView').hidden = $('#modes').hidden = isCity();
  $('.view [data-v="walk"]').hidden = isCity();
  $('#empty').hidden = true;
  const seen = isCity() ? 'visible' : 'none';
  map.setLayoutProperty('prisms', 'visibility', seen);
  map.setLayoutProperty('district-labels', 'visibility', seen);
  map.setFilter('border', ['==', ['get', 'name'], isCity() ? '' : area]);
  if (isCity()) {
    S.place = 'Twelve districts';
    drawTrees();
    drawPrisms();
    refresh();
    showPlace();
    go({ center: [121.555, 25.085], zoom: small() ? 9.7 : 10.75, pitch: 44, bearing: -12 });
    return;
  }
  S.mode = 'trees';
  S.near = true;
  press('#modes', $('#modes [data-mode="trees"]'));
  $('#radiusLabel').hidden = true;
  grown = calm ? 1 : 0;
  refresh();
  visit(SPOTS[area][0], area);
  setTimeout(grow, calm ? 0 : 1100);
}

function setMode(mode) {
  if (!S.ready || isCity() || S.mode === mode) return;
  S.mode = mode;
  pick(null, false);
  press('#modes', $(`#modes [data-mode="${mode}"]`));
  $('#radiusLabel').hidden = mode !== 'density';
  if (mode === 'density') {
    S.place = '';
    showPlace();
    go(districtView(S.area));
  } else if (mode === 'points') {
    S.place = '';
    showPlace();
    go({ pitch: 0, bearing: 0, center: map.getCenter(), zoom: Math.max(map.getZoom(), 14.6) });
  } else {
    S.near = true;
    visit(SPOTS[S.area][0], S.area);
  }
  grow();
  renderLegend();
}

/* ---------- the paper map ---------- */

const known = new Set(window.TILES);
let liveTiles;
async function unzip(bytes) {
  if (bytes[0] === 31 && bytes[1] === 139) return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}
async function read(url, signal) {
  const res = await fetch(url, { signal });
  if (!res.ok) throw Error(`${res.status} ${url}`);
  return unzip(new Uint8Array(await res.arrayBuffer()));
}
/** Tiles of the two districts lie next to this page. The rest of the world comes from OpenFreeMap. */
async function tile(key, signal) {
  if (known.has(key)) {
    try {
      return await read(key.startsWith('glyphs/') ? `${key}.pbf` : `tiles/${key}.pbf`, signal);
    } catch (e) {
      if (signal?.aborted) throw e;
    }
  }
  try {
    if (key.startsWith('glyphs/')) return await read(`https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/${key.split('/').at(-1)}.pbf`, signal);
    liveTiles ??= fetch('https://tiles.openfreemap.org/planet').then((r) => r.json()).then((d) => d.tiles[0]);
    const [z, x, y] = key.split('/');
    return await read((await liveTiles).replace('{z}', z).replace('{x}', x).replace('{y}', y), signal);
  } catch (e) {
    if (signal?.aborted) throw e;
    return new ArrayBuffer(0);
  }
}

function paperStyle() {
  const layers = [{ id: 'background', type: 'background', paint: { 'background-color': '#ECE5D5' } }];
  const layer = (id, type, from, paint, options = {}) => layers.push({ id, type, source: 'base', 'source-layer': from, paint, ...options });
  const wide = (z, stops) => ['interpolate', ['exponential', 1.45], ['zoom'], ...stops.flat()];
  const major = ['match', ['get', 'class'], ['primary', 'secondary', 'tertiary', 'trunk', 'motorway'], true, false];
  const round = { 'line-cap': 'round', 'line-join': 'round' };
  layer('landcover', 'fill', 'landcover', { 'fill-color': ['match', ['get', 'class'], 'wood', '#D3D4B6', 'grass', '#DEDDC2', '#E3DEC8'], 'fill-opacity': 0.85 });
  layer('parks', 'fill', 'park', { 'fill-color': '#D5D7B8', 'fill-opacity': 0.75 });
  layer('water', 'fill', 'water', { 'fill-color': '#C3CDC8' });
  layer('streams', 'line', 'waterway', { 'line-color': '#B7C4BE', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.5, 16, 3] });
  layer('footprints', 'fill', 'building', { 'fill-color': '#E2D9C5', 'fill-outline-color': '#D3C8B0' }, { minzoom: 12 });
  layer('lanes', 'line', 'transportation', { 'line-color': '#F7F2E6', 'line-width': wide('z', [[11, 0.2], [14, 1.3], [18, 9]]) }, { minzoom: 11, filter: ['match', ['get', 'class'], ['minor', 'service', 'track'], true, false], layout: round });
  layer('paths', 'line', 'transportation', { 'line-color': '#F7F2E6', 'line-opacity': 0.8, 'line-width': ['interpolate', ['linear'], ['zoom'], 14, 0.6, 18, 2.6] }, { minzoom: 13, filter: ['==', ['get', 'class'], 'path'], layout: round });
  layer('roads-edge', 'line', 'transportation', { 'line-color': '#D2C6AC', 'line-width': wide('z', [[10, 0.9], [14, 3.4], [18, 19]]) }, { filter: major, layout: round });
  layer('roads', 'line', 'transportation', { 'line-color': '#FBF7EC', 'line-width': wide('z', [[10, 0.5], [14, 2.3], [18, 16.5]]) }, { filter: major, layout: round });
  layer('rail', 'line', 'transportation', { 'line-color': '#B8AA8C', 'line-opacity': 0.5, 'line-width': 1.1, 'line-dasharray': [4, 3] }, { minzoom: 13, filter: ['==', ['get', 'class'], 'rail'] });
  layer('buildings', 'fill-extrusion', 'building', {
    'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 6], 0, '#EEE7D8', 40, '#F3EDE0', 120, '#F8F4EA'],
    'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 6],
    'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
    'fill-extrusion-opacity': 0.94, 'fill-extrusion-vertical-gradient': true,
  }, { minzoom: 14.5, filter: ['!=', ['get', 'hide_3d'], true] });
  const text = ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ''];
  const ink = { 'text-color': '#6A604F', 'text-halo-color': '#F6F1E5', 'text-halo-width': 1.4 };
  layer('road-names', 'symbol', 'transportation_name', ink, { minzoom: 14, layout: { 'symbol-placement': 'line', 'text-field': text, 'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 14, 10, 18, 13], 'text-max-angle': 40, 'text-padding': 24, 'symbol-spacing': 420 } });
  layer('place-names', 'symbol', 'place', { ...ink, 'text-color': '#4E483E' }, { maxzoom: 15, layout: { 'text-field': text, 'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 9, 11, 14, 14], 'text-max-width': 8, 'text-padding': 12 }, filter: ['match', ['get', 'class'], ['city', 'town', 'village', 'suburb', 'quarter'], true, false] });
  return { version: 8, glyphs: 'paper://glyphs/{fontstack}/{range}.pbf', sources: { base: { type: 'vector', tiles: ['paper://tiles/{z}/{x}/{y}.pbf'], minzoom: 9, maxzoom: 14 } }, layers };
}

function drawPrisms() {
  if (!map?.getLayer('prisms')) return;
  const v = S.metric === 'total' ? ['+', ['get', 'street'], ['get', 'park']] : ['get', S.metric];
  map.setPaintProperty('prisms', 'fill-extrusion-height', ['*', v, 0.13]);
  map.setPaintProperty('prisms', 'fill-extrusion-color', ['interpolate', ['linear'], v, ...[500, 3500, 8000, 13000, 18000, 23000].flatMap((n, i) => [n, css(DENSITY[i])])]);
}

/* ---------- a few words beside the pointer ---------- */

const tip = el('div', { className: 'tip' });
document.body.append(tip);
function showTip(x, y, main, more) {
  tip.replaceChildren(main, ...(more ? [el('span', { textContent: more })] : []));
  const w = tip.offsetWidth;
  tip.style.transform = `translate(${Math.min(innerWidth - w - 8, x + 16)}px, ${Math.max(6, y - tip.offsetHeight - 12)}px)`;
  tip.dataset.on = '';
}
function hideTip() {
  delete tip.dataset.on;
}

function start() {
  showPlace();
  shown = byArea[S.area];
  refresh();
  maplibregl.addProtocol('paper', async ({ url }, abort) => {
    const path = url.replace('paper://', '').replace(/\.pbf.*$/, '');
    return { data: await tile(path.startsWith('glyphs/') ? `glyphs/${path.split('/').at(-1)}` : path.replace('tiles/', ''), abort.signal) };
  });
  const first = spotView(S.place, S.area);
  map = new maplibregl.Map({
    container: 'map', style: paperStyle(), ...first, zoom: first.zoom - (calm ? 0 : 0.7), pitch: calm ? first.pitch : 34, bearing: first.bearing - (calm ? 0 : 16),
    maxPitch: 80, minZoom: 9, maxZoom: 20, localIdeographFontFamily: 'sans-serif', canvasContextAttributes: { antialias: true }, attributionControl: false,
  });
  map.jumpTo({ padding: room() });
  map.once('style.load', () => {
    map.setLight({ anchor: 'map', position: [1.3, 312, 44], color: '#FFFAF0', intensity: 0.17 });
    map.addSource('districts', { type: 'geojson', data: D.districts });
    map.addLayer({ id: 'border', type: 'line', source: 'districts', filter: ['==', ['get', 'name'], S.area], paint: { 'line-color': '#A93A28', 'line-width': 1.2, 'line-dasharray': [2, 4], 'line-opacity': 0.55 } }, 'buildings');
    map.addLayer({ id: 'prisms', type: 'fill-extrusion', source: 'districts', layout: { visibility: 'none' }, paint: { 'fill-extrusion-opacity': 0.92, 'fill-extrusion-base': 0 } });
    drawPrisms();
    const centers = D.districts.features.map((f) => {
      const r = f.geometry.coordinates[0];
      return { type: 'Feature', properties: { name: areaName(f.properties.name) }, geometry: { type: 'Point', coordinates: [0, 1].map((i) => r.reduce((sum, p) => sum + p[i], 0) / r.length) } };
    });
    map.addSource('centers', { type: 'geojson', data: { type: 'FeatureCollection', features: centers } });
    map.addLayer({ id: 'district-labels', type: 'symbol', source: 'centers', layout: { visibility: 'none', 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 13, 'text-allow-overlap': true }, paint: { 'text-color': '#231F1A', 'text-halo-color': '#F6F1E5', 'text-halo-width': 1.6 } });
    overlay = new deck.MapboxOverlay({
      interleaved: true, layers: [],
      effects: [new deck.LightingEffect({ ambient: new deck.AmbientLight({ color: [255, 248, 232], intensity: 1.05 }), sun: new deck.DirectionalLight({ color: [255, 246, 228], intensity: 1.05, direction: [2.2, -1.6, -3.4] }) })],
      onHover: ({ object: o, layer, x, y }) => {
        $('#map').classList.toggle('over', !!o);
        if (!o) return hideTip();
        if (layer.id === 'density') return showTip(x, y, count(o.elevationValue ?? o.count ?? o.points?.length ?? 0, 'tree'));
        showTip(x, y, speciesName(o.sp), `${o.hOk ? `${fmt(o.h, 1)} m` : 'Height unknown'}, ${EN.places[o.pl]}`);
      },
      onClick: ({ object }) => {
        if (!isCity() && S.mode !== 'density') pick(object?.pos ? object : null);
      },
    });
    map.addControl(overlay);
    S.ready = true;
    map.on('mousemove', 'prisms', (e) => {
      const p = e.features[0].properties;
      $('#map').classList.toggle('over', true);
      showTip(e.point.x, e.point.y, areaName(p.name), `${count(cityValue(p), 'tree')}${byArea[p.name] ? '. Open to see each one' : ''}`);
    });
    map.on('mouseleave', 'prisms', () => {
      $('#map').classList.remove('over');
      hideTip();
    });
    map.on('click', 'prisms', (e) => {
      const { name } = e.features[0].properties;
      if (byArea[name]) setArea(name);
      else focusDistrict(name);
    });
    map.on('zoom', () => {
      const near = map.getZoom() >= NEAR_ZOOM;
      if (near === S.near) return;
      S.near = near;
      if (S.mode === 'trees' && !isCity()) drawTrees();
    });
    ['mousedown', 'touchstart', 'wheel'].forEach((name) => map.on(name, stopTurning));
    refresh();
    // The trees come up while the view settles. The sheet is not left empty until then: the note stays.
    const plant = () => {
      if (planted) return;
      planted = true;
      say('');
      grow();
      drawn();
    };
    let planted = false;
    // The map only comes to rest after its opening flight, so look for the streets and buildings on every frame instead.
    const look = () => {
      if (!map.areTilesLoaded()) return;
      map.off('render', look);
      plant();
    };
    map.on('render', look);
    setTimeout(plant, 6000);
    if (!calm) go({ ...first, duration: 3200 });
  });
  map.on('error', (e) => console.warn('Map:', e.error?.message || e));
  new ResizeObserver(() => map.resize()).observe($('#map'));
  new ResizeObserver(() => document.body.style.setProperty('--sheet', `${$('#sheet').offsetHeight}px`)).observe($('#sheet'));

  let last = 0;
  const turn = (now) => {
    if (turning) {
      map.setBearing(map.getBearing() + Math.min(now - last, 40) * 0.006);
      requestAnimationFrame(turn);
    }
    last = now;
  };
  $('.view').onclick = (e) => {
    const v = e.target.closest('button')?.dataset.v;
    if (!v || !S.ready) return;
    const center = S.picked?.pos || map.getCenter();
    if (v === 'orbit') {
      if (turning) return stopTurning();
      turning = true;
      e.target.setAttribute('aria-pressed', 'true');
      last = performance.now();
      return requestAnimationFrame(turn);
    }
    stopTurning();
    if (v === 'in') map.zoomIn();
    if (v === 'out') map.zoomOut();
    if (v === 'top') go({ pitch: map.getPitch() < 5 ? 56 : 0, center, duration: 1300, zoom: map.getZoom() });
    if (v === 'walk') go({ pitch: 78, zoom: 18.8, center });
    if (v === 'reset') {
      pick(null);
      if (isCity()) go({ center: [121.555, 25.085], zoom: small() ? 9.7 : 10.75, pitch: 44, bearing: -12 });
      else if (S.mode === 'density') go(districtView(S.area));
      else visit(SPOTS[S.area].includes(S.place) ? S.place : SPOTS[S.area][0], S.area);
    }
  };
}

function exportCSV() {
  const quote = (v) => `"${String(v ?? '').replaceAll('"', '""')}"`;
  const [name, rows] = isCity()
    ? ['taipei-tree-districts.csv', [['district', 'street_tree_count', 'park_tree_count', 'total_count'], ...D.districts.features.map(({ properties: p }) => [areaName(p.name), p.street, p.park, p.street + p.park])]]
    : [`taipei-trees-${areaName(S.area).toLowerCase()}.csv`, [
        ['record_id', 'longitude', 'latitude', 'district', 'species', 'location', 'source', 'height_m', 'height_valid', 'girth_cm', 'girth_valid', 'dbh_cm', 'estimated_carbon_t_assumed', 'species_coefficient_known', 'original_carbon_value'],
        ...shown.map((t) => [t.id, ...t.pos, areaName(t.area), speciesName(t.sp), EN.places[t.pl], t.park ? 'Park tree' : 'Street tree', t.h, t.hOk, t.girth, t.gOk, t.dbh?.toFixed(3), t.carbon?.toFixed(5), Boolean(D.kKnown[t.sp]), t.co2]),
      ]];
  const url = URL.createObjectURL(new Blob([`\uFEFF${rows.map((r) => r.map(quote).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' }));
  el('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function bind() {
  const group = (id, f) => ($(id).onclick = (e) => {
    const b = e.target.closest('button');
    if (b) f(b);
  });
  group('#areas', (b) => setArea(b.dataset.area));
  group('#modes', (b) => setMode(b.dataset.mode));
  group('#metric', (b) => {
    S.metric = b.dataset.m;
    press('#metric', b);
    drawPrisms();
    refresh();
  });
  group('#colors', (b) => {
    S.color = b.dataset.c;
    press('#colors', b);
    refresh();
  });
  $('#srcStreet').onchange = $('#srcPark').onchange = refresh;
  $('#hMin').oninput = (e) => {
    S.hMin = Math.min(+e.target.value, S.hMax - 1);
    e.target.value = S.hMin;
    refreshSoon();
  };
  $('#hMax').oninput = (e) => {
    S.hMax = Math.max(+e.target.value, S.hMin + 1);
    e.target.value = S.hMax;
    refreshSoon();
  };
  $('#q').oninput = renderSpecies;
  $('#species').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const sp = +b.dataset.sp;
    if (!S.species.delete(sp)) S.species.add(sp);
    refresh();
    $(`#species [data-sp="${sp}"]`)?.focus({ preventScroll: true });
  };
  $('#clearSp').onclick = () => {
    S.species.clear();
    refresh();
  };
  $('#emptyReset').onclick = () => resetFilters();
  $('#hexRadius').onchange = (e) => {
    S.hexRadius = +e.target.value;
    drawTrees();
  };
  $('#spotSelect').onchange = (e) => e.target.value && visit(e.target.value, S.area);
  $('#onlyThis').onclick = () => {
    if (!S.picked) return;
    S.species = new Set([S.picked.sp]);
    refresh();
    pick(S.picked);
  };
  $('#focusTree').onclick = () => S.picked && go({ center: S.picked.pos, zoom: 18.9, pitch: 72 });
  $('#closeTag').onclick = () => pick(null);
  $('#fold').onclick = () => {
    const open = $('#sheet').toggleAttribute('data-open');
    $('#fold').setAttribute('aria-expanded', String(open));
    $('#fold').textContent = open ? 'Back to the map' : 'Find trees';
  };
  const about = $('#about');
  $('#aboutBtn').onclick = () => about.showModal();
  $('#closeAbout').onclick = () => about.close();
  about.onclick = (e) => e.target === about && about.close();
  // An address that ends in #about opens on how the data was handled.
  const asked = () => location.hash === '#about' && !about.open && about.showModal();
  asked();
  addEventListener('hashchange', asked);
  $('#exportBtn').onclick = exportCSV;
  $('#map').addEventListener('pointerleave', hideTip);
  addEventListener('keydown', (e) => e.key === 'Escape' && !about.open && pick(null));
}

try {
  bind();
  start();
} catch (e) {
  console.error(e);
  say('This map needs WebGL2, which this browser does not have.');
  drawn();
}
