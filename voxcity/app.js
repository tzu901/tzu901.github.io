import {
  ACESFilmicToneMapping, Box3, BufferAttribute, BufferGeometry, Color, DataTexture,
  DirectionalLight, Group, HemisphereLight, MathUtils, Mesh, MeshStandardMaterial,
  OrthographicCamera, PCFShadowMap, PlaneGeometry, RedFormat, Scene, ShadowMaterial,
  Vector2, Vector3, WebGLRenderer, OrbitControls, Line2, LineGeometry, LineMaterial
} from './vendor/three.js';
import { gsap } from './vendor/gsap.js';

const $ = (selector) => document.querySelector(selector);
const stage = $('#stage');
const status = $('#status');
const i18n = window.voxI18n; // i18n.js runs before this module
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

/* Two ends of the colour range for each kind of voxel. The legend blocks in
 * index.html use the same hues, so change both together. */
const VOXEL_COLORS = {
  1: ['#7f8a63', '#b3a67c'], // ground
  2: ['#dcdedb', '#f7f6f1'], // buildings
  3: ['#2f5a37', '#6d8f45']  // canopy
};
const OVERLAY_COLORS = {
  roadSurfaceColor: '#34393d',
  roadEdgeColor: '#a9aeab',
  roadTraceColor: '#efeadb',
  waterAreaColor: '#1592b8',
  waterLineColor: '#5cc6df',
  waterEdgeColor: '#17566d'
};
const BOUNDARY_COLOR = '#e0301e';

const gridVisible = { value: 1 };
const roadsVisible = { value: 1 };
const waterVisible = { value: 1 };

/* ---------- data ---------- */

async function gunzip(blob) {
  return new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

async function fetchBytes(url, onProgress) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  if (!onProgress || !response.body) return response.blob();
  const chunks = [];
  let received = 0;
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    onProgress(received);
  }
  return new Blob(chunks);
}

async function loadOverlay(url, width, height) {
  const bytes = new Uint8Array(await gunzip(await fetchBytes(url)));
  if (bytes.length !== width * height) throw new Error(`${url} does not match the model extent`);
  const texture = new DataTexture(bytes, width, height, RedFormat);
  texture.needsUpdate = true;
  return texture;
}

/* ---------- voxel surfaces ---------- */

const PLANE_AXES = [[1, 2], [0, 2], [0, 1]];
const FRONT = [0, 1, 2, 0, 2, 3];
const BACK = [0, 2, 1, 0, 3, 2];

function voxelMaterial(role, scene, roads, water) {
  const { width, depth, voxelSize } = scene;
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      gridVisible, roadsVisible, waterVisible,
      voxelSize: { value: voxelSize },
      latticeOrigin: { value: new Vector3(width / 2, 0, depth / 2) },
      roadTexture: { value: roads },
      waterTexture: { value: water },
      overlayUvScale: { value: new Vector2(voxelSize / width, voxelSize / depth) },
      voxelRole: { value: role }
    });
    for (const [name, value] of Object.entries(OVERLAY_COLORS)) {
      shader.uniforms[name] = { value: new Color(value) };
    }
    shader.vertexShader = `
      uniform float voxelSize;
      uniform vec3 latticeOrigin;
      varying vec3 vLattice;
      varying vec3 vVoxelNormal;
    ` + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vLattice = (position + latticeOrigin) / voxelSize;
      vVoxelNormal = normal;
    `);
    shader.fragmentShader = `
      uniform float gridVisible;
      uniform float roadsVisible;
      uniform float waterVisible;
      uniform sampler2D roadTexture;
      uniform sampler2D waterTexture;
      uniform vec2 overlayUvScale;
      uniform float voxelRole;
      ${Object.keys(OVERLAY_COLORS).map((name) => `uniform vec3 ${name};`).join('\n')}
      varying vec3 vLattice;
      varying vec3 vVoxelNormal;
      bool hasFlag(float code, float bit) {
        return mod(floor(code / bit), 2.0) > 0.5;
      }
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec3 cellRate = max(fwidth(vLattice), vec3(0.0001));
      float gridStrength = voxelRole == 2.0 ? 0.34 : 0.46;
      if (vVoxelNormal.y > 0.5 && voxelRole != 2.0) {
        vec2 uv = vLattice.xz * overlayUvScale;
        float water = 0.0;
        if (waterVisible > 0.5) {
          water = floor(texture2D(waterTexture, uv).r * 255.0 + 0.5);
        }
        if (water > 0.5) {
          diffuseColor.rgb = hasFlag(water, 1.0) ? waterAreaColor
            : (hasFlag(water, 2.0) ? waterLineColor : waterEdgeColor);
          gridStrength = 0.3;
        } else if (roadsVisible > 0.5) {
          float road = floor(texture2D(roadTexture, uv).r * 255.0 + 0.5);
          if (voxelRole == 1.0 && hasFlag(road, 1.0)) {
            diffuseColor.rgb = hasFlag(road, 8.0)
              ? mix(roadSurfaceColor, roadEdgeColor, 0.6) : roadSurfaceColor;
          } else if (hasFlag(road, 4.0)) {
            // Keep the road alignment visible where the canopy covers the surface.
            // Seen from far away the trace is thinner than a pixel, so let it fade
            // into the canopy instead of breaking up into dots.
            float near = 1.0 - smoothstep(0.35, 0.95, max(cellRate.x, cellRate.z));
            vec3 trace = hasFlag(road, 2.0) ? roadTraceColor : roadSurfaceColor;
            diffuseColor.rgb = mix(mix(diffuseColor.rgb, roadTraceColor, 0.3), trace, near);
          }
        }
      }
      vec3 nearestEdge = abs(fract(vLattice + 0.5) - 0.5);
      vec3 line = 1.0 - smoothstep(vec3(0.25), vec3(1.1), nearestEdge / cellRate);
      vec3 readable = 1.0 - smoothstep(vec3(0.32), vec3(0.82), cellRate);
      vec3 face = line * readable * (1.0 - abs(vVoxelNormal));
      float grid = max(face.x, max(face.y, face.z));
      diffuseColor.rgb *= 1.0 - gridStrength * grid * gridVisible;
    `);
  };
  return material;
}

/* Each face is eight 16-bit values: role, axis, facing, slice, u0, v0, u1, v1. */
function buildMeshes(faces, scene, roads, water) {
  const { width, depth, voxelSize } = scene;
  const counts = [0, 0, 0, 0];
  for (let i = 0; i < faces.length; i += 8) counts[faces[i]]++;
  const parts = counts.map((n) => ({
    positions: new Float32Array(n * 12),
    normals: new Int8Array(n * 12),
    colors: new Uint8Array(n * 12),
    indices: new Uint32Array(n * 6),
    filled: 0
  }));
  const ranges = Object.fromEntries(
    Object.entries(VOXEL_COLORS).map(([role, pair]) => [role, pair.map((hex) => new Color(hex))])
  );
  const origin = [width / 2, 0, depth / 2];
  const color = new Color();

  for (let i = 0; i < faces.length; i += 8) {
    const role = faces[i], axis = faces[i + 1], positive = faces[i + 2] === 1, slice = faces[i + 3];
    const u0 = faces[i + 4], v0 = faces[i + 5], u1 = faces[i + 6], v1 = faces[i + 7];
    const [uAxis, vAxis] = PLANE_AXES[axis];
    const part = parts[role];
    const face = part.filled++;
    const wave = Math.sin((u0 + u1 + slice) * 0.042) + Math.cos((v0 + v1 - slice) * 0.039);
    color.copy(ranges[role][0]).lerp(ranges[role][1], 0.5 + 0.14 * wave);
    for (let corner = 0; corner < 4; corner++) {
      const at = face * 12 + corner * 3;
      part.positions[at + axis] = slice * voxelSize - origin[axis];
      part.positions[at + uAxis] = (corner === 0 || corner === 3 ? u0 : u1) * voxelSize - origin[uAxis];
      part.positions[at + vAxis] = (corner < 2 ? v0 : v1) * voxelSize - origin[vAxis];
      part.normals[at + axis] = positive ? 127 : -127;
      part.colors[at] = Math.round(color.r * 255);
      part.colors[at + 1] = Math.round(color.g * 255);
      part.colors[at + 2] = Math.round(color.b * 255);
    }
    const order = positive === (axis !== 1) ? FRONT : BACK;
    for (let k = 0; k < 6; k++) part.indices[face * 6 + k] = face * 4 + order[k];
  }

  return parts.slice(1).map((part, index) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(part.positions, 3));
    geometry.setAttribute('normal', new BufferAttribute(part.normals, 3, true));
    geometry.setAttribute('color', new BufferAttribute(part.colors, 3, true));
    geometry.setIndex(new BufferAttribute(part.indices, 1));
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    const mesh = new Mesh(geometry, voxelMaterial(index + 1, scene, roads, water));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  });
}

/* ---------- app ---------- */

async function start() {
  stage.setAttribute('aria-busy', 'true');
  const scene = await (await fetch('data/scene.json')).json();
  const { width, depth, voxelSize, boundary, facesBytes } = scene;

  const [facesBlob, roads, water] = await Promise.all([
    fetchBytes('data/faces.bin', (received) => {
      status.textContent = `${i18n.t('loading')} ${Math.min(99, Math.floor((received / facesBytes) * 100))}%`;
    }),
    loadOverlay('data/roads.bin', width, depth),
    loadOverlay('data/water.bin', width, depth)
  ]);
  const faces = new Uint16Array(await gunzip(facesBlob));
  if (!faces.length || faces.length % 8) throw new Error('Invalid voxel face data');

  const renderer = new WebGLRenderer({ alpha: true, antialias: true });
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.dataset.i18nLabel = 'canvas';
  canvas.setAttribute('aria-label', i18n.t('canvas'));
  const handheld = matchMedia('(pointer: coarse)').matches;
  renderer.setPixelRatio(Math.min(devicePixelRatio, handheld ? 1.75 : 2));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  stage.append(canvas);

  const world = new Scene();
  const radius = Math.hypot(width, depth) / 2;
  const camera = new OrthographicCamera(-1, 1, 1, -1, 1, radius * 12);
  const controls = new OrbitControls(camera, canvas);
  controls.minPolarAngle = 0.09;
  controls.maxPolarAngle = Math.PI * 0.48;
  controls.minZoom = 0.6;
  controls.maxZoom = 8;
  controls.zoomToCursor = true;
  controls.listenToKeyEvents(canvas);

  const sky = new HemisphereLight('#eef3ff', '#b0a893', 2.1);
  const sun = new DirectionalLight('#fff1dc', 2.35);
  sun.position.set(-radius * 0.85, radius * 2.35, radius * 0.72);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(handheld ? 2048 : 4096);
  const reach = radius * 1.05;
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 5, far: radius * 5 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = 1.7;
  sun.shadow.bias = -18e-5;
  world.add(sky, sun);

  const floor = new Mesh(new PlaneGeometry(radius * 12, radius * 12), new ShadowMaterial({ opacity: 0.2 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.5;
  floor.receiveShadow = true;
  world.add(floor);

  const [ground, buildings, canopy] = buildMeshes(faces, scene, roads, water);
  world.add(ground, buildings, canopy);

  // The boundary follows the smoothed ground (see scene.json), never roofs or
  // treetops, so it keeps its shape from every angle. It is painted after the
  // ground and canopy but before the buildings: a building standing in front
  // covers it, and a faint copy on top shows where it continues.
  buildings.renderOrder = 2;
  const outline = new LineGeometry().setPositions(boundary.flat());
  const campus = new Group();
  for (const [color, linewidth, renderOrder, opacity] of [
    ['#fff7ee', 5.5, 1, 1], [BOUNDARY_COLOR, 3, 1.5, 1], [BOUNDARY_COLOR, 2, 3, 0.45]
  ]) {
    const line = new Line2(outline, new LineMaterial({
      color, linewidth, opacity, transparent: opacity < 1, alphaToCoverage: opacity === 1,
      depthTest: false, depthWrite: false, toneMapped: false
    }));
    line.renderOrder = renderOrder;
    campus.add(line);
  }
  world.add(campus);

  /* ---------- camera ---------- */

  const box = new Box3().setFromPoints(boundary.map(([x, y, z]) => new Vector3(x, y, z)));
  const size = box.getSize(new Vector3());
  const center = box.getCenter(new Vector3());
  const diagonal = Math.hypot(size.x, size.z);
  const views = {
    overview: { target: new Vector3(0, 105, 0), span: radius * 1.18, width: radius * 1.5 },
    campus: { target: center, span: diagonal * 0.7, width: diagonal * 1.06 },
    close: { target: center.clone().add(new Vector3(size.x * 0.19, -7, size.z * 0.07)), span: diagonal * 0.23, width: diagonal * 0.255 }
  };
  const HOME = new Vector3(1.36, 1.38, 1.57).multiplyScalar(radius);
  const homeDistance = HOME.length();
  const homePolar = Math.acos(HOME.y / homeDistance);
  const homeAzimuth = Math.atan2(HOME.x, HOME.z);

  let current = 'overview';
  const pose = { x: 0, y: 0, z: 0, polar: homePolar, azimuth: homeAzimuth, height: 1 };
  let flight = null;
  const stopFlight = () => { flight?.kill(); flight = null; };

  const aspect = () => stage.clientWidth / Math.max(1, stage.clientHeight);
  const fitHeight = (name) => Math.max(views[name].span, views[name].width / aspect());

  function setFrustum(height) {
    const half = height / 2;
    camera.left = -half * aspect();
    camera.right = half * aspect();
    camera.top = half;
    camera.bottom = -half;
    camera.updateProjectionMatrix();
  }

  function applyPose() {
    const flat = Math.sin(pose.polar) * homeDistance;
    controls.target.set(pose.x, pose.y, pose.z);
    camera.position.set(
      pose.x + flat * Math.sin(pose.azimuth),
      pose.y + Math.cos(pose.polar) * homeDistance,
      pose.z + flat * Math.cos(pose.azimuth)
    );
    camera.zoom = 1;
    setFrustum(pose.height);
    controls.update();
    render();
  }

  function readPose() {
    const { x, y, z } = controls.target;
    let azimuth = controls.getAzimuthalAngle();
    // Turn the short way round.
    if (azimuth - homeAzimuth > Math.PI) azimuth -= Math.PI * 2;
    if (azimuth - homeAzimuth < -Math.PI) azimuth += Math.PI * 2;
    Object.assign(pose, { x, y, z, azimuth, polar: controls.getPolarAngle(), height: (camera.top - camera.bottom) / camera.zoom });
  }

  function flyTo(name, instant = false) {
    current = name;
    const { x, y, z } = views[name].target;
    const goal = { x, y, z, polar: homePolar, azimuth: homeAzimuth, height: fitHeight(name) };
    stopFlight();
    if (instant || reducedMotion.matches) {
      Object.assign(pose, goal);
      applyPose();
      return;
    }
    readPose();
    flight = gsap.to(pose, { ...goal, duration: 0.9, ease: 'power3.inOut', onUpdate: applyPose, onComplete: () => { flight = null; } });
  }

  function zoomBy(factor) {
    stopFlight();
    const from = { zoom: camera.zoom };
    const zoom = MathUtils.clamp(camera.zoom * factor, controls.minZoom, controls.maxZoom);
    const apply = () => { camera.zoom = from.zoom; camera.updateProjectionMatrix(); render(); };
    if (reducedMotion.matches) { from.zoom = zoom; apply(); return; }
    flight = gsap.to(from, { zoom, duration: 0.25, ease: 'power2.out', onUpdate: apply, onComplete: () => { flight = null; } });
  }

  /* ---------- drawing on demand ---------- */

  const needle = $('#needle');
  const north = $('#north');
  const scaleBar = $('#scale-bar');
  const scaleText = $('#scale-text');
  const LENGTHS = [3, 6, 15, 30, 60, 90, 150, 300, 600, 900];
  const right = new Vector3(), up = new Vector3();
  let queued = 0, shadowsStale = true, shownScale = '';

  function drawFurniture() {
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    up.setFromMatrixColumn(camera.matrixWorld, 1);
    const bearing = MathUtils.radToDeg(Math.atan2(-right.z, -up.z));
    needle.setAttribute('transform', `rotate(${bearing} 32 32)`);
    north.setAttribute('transform', `rotate(${-bearing} 32 9)`); // keep the character upright
    // Screen-horizontal distances are true ground distances in this projection.
    const metresPerPixel = (camera.right - camera.left) / camera.zoom / stage.clientWidth;
    const longest = stage.clientWidth < 350 ? 40 : stage.clientWidth < 600 ? 72 : 150;
    const length = LENGTHS.findLast((m) => m / metresPerPixel <= longest) ?? LENGTHS[0];
    const key = `${i18n.lang}:${length}:${(length / metresPerPixel).toFixed(1)}`;
    if (key === shownScale) return;
    shownScale = key;
    scaleBar.style.width = `${length / metresPerPixel}px`;
    scaleText.textContent = i18n.t('metres', length);
  }

  function render() {
    queued ||= requestAnimationFrame(() => {
      queued = 0;
      if (shadowsStale) { renderer.shadowMap.needsUpdate = true; shadowsStale = false; }
      renderer.render(world, camera);
      drawFurniture();
    });
  }

  /* ---------- layers ---------- */

  // Solid layers go up and down through the ground one voxel at a time.
  const solids = { buildings, canopy };
  const depthOf = { buildings: 48 * voxelSize, canopy: 12 * voxelSize };
  const shown = { buildings: true, canopy: true };
  const sunk = { buildings: 0, canopy: 0 };

  function settle(name) {
    const mesh = solids[name];
    const y = -Math.round(sunk[name] / voxelSize) * voxelSize;
    const visible = y > -depthOf[name];
    if (mesh.position.y === y && mesh.visible === visible) return;
    mesh.position.y = y;
    mesh.visible = visible;
    shadowsStale = true;
    render();
  }

  function moveSolid(name, visible, duration = 0.5, delay = 0) {
    shown[name] = visible;
    gsap.killTweensOf(sunk, name);
    const goal = visible ? 0 : depthOf[name];
    if (reducedMotion.matches) { sunk[name] = goal; settle(name); return; }
    gsap.to(sunk, { [name]: goal, duration, delay, ease: visible ? 'power3.out' : 'power2.in', onUpdate: () => settle(name) });
  }

  const toggles = {
    buildings: () => { moveSolid('buildings', !shown.buildings); return shown.buildings; },
    canopy: () => { moveSolid('canopy', !shown.canopy); return shown.canopy; },
    campus: () => { campus.visible = !campus.visible; render(); return campus.visible; },
    roads: () => { roadsVisible.value = 1 - roadsVisible.value; render(); return roadsVisible.value === 1; },
    water: () => { waterVisible.value = 1 - waterVisible.value; render(); return waterVisible.value === 1; },
    grid: () => { gridVisible.value = 1 - gridVisible.value; render(); return gridVisible.value === 1; }
  };
  for (const button of document.querySelectorAll('[data-layer]')) {
    button.addEventListener('click', () => {
      button.setAttribute('aria-pressed', String(toggles[button.dataset.layer]()));
    });
  }

  const viewButtons = [...document.querySelectorAll('[data-view]')];
  for (const button of viewButtons) {
    button.addEventListener('click', () => {
      for (const other of viewButtons) other.setAttribute('aria-pressed', String(other === button));
      flyTo(button.dataset.view);
    });
  }
  $('#reset').addEventListener('click', () => flyTo(current));
  $('#zoom-in').addEventListener('click', () => zoomBy(1.4));
  $('#zoom-out').addEventListener('click', () => zoomBy(1 / 1.4));

  controls.addEventListener('start', stopFlight);
  controls.addEventListener('change', render);
  document.addEventListener('voxcity:language', render); // redraws the scale label

  let sizedFor = 0;
  function resize() {
    if (!stage.clientWidth || !stage.clientHeight) return;
    renderer.setSize(stage.clientWidth, stage.clientHeight, false);
    // Keep what the visitor is looking at; only refit the framing.
    const height = fitHeight(current);
    if (sizedFor && flight === null) setFrustum(height);
    sizedFor = height;
    render();
  }
  new ResizeObserver(resize).observe(stage);

  /* ---------- first frame ---------- */

  resize();
  flyTo(current, true);
  if (!reducedMotion.matches) {
    for (const name of ['canopy', 'buildings']) { sunk[name] = depthOf[name]; settle(name); }
    moveSolid('canopy', true, 0.6, 0.25);
    moveSolid('buildings', true, 1.1, 0.55);
  }
  requestAnimationFrame(() => {
    status.hidden = true;
    stage.setAttribute('aria-busy', 'false');
    // A page that shows the model in a frame waits for this word.
    if (parent !== window) parent.postMessage('drawn', '*');
  });
}

gsap.ticker.lagSmoothing(0);
start().catch((error) => {
  stage.setAttribute('aria-busy', 'false');
  delete status.dataset.i18n;
  status.textContent = i18n.t('failed');
  if (parent !== window) parent.postMessage('drawn', '*');
  console.error(error);
});
