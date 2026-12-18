import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const SIDE_NAME = { N: 'north', S: 'south', E: 'east', W: 'west' };
const LIGHT_GAIN = 3.6;

const canvas = document.getElementById('view');
const stage = document.getElementById('stage');
const loading = document.getElementById('loading');
const loadingText = document.getElementById('loading-text');
const toast = document.getElementById('toast');
const planImage = document.getElementById('plan-image');
const search = document.getElementById('search');

const state = {
  index: null,
  active: null,
  manifest: null,
  isLayout: false,
  model: null,
  roomLights: [],
  gizmos: null,
  portal: null,
  wireframe: false,
  gizmosOn: true,
  view: 'model',
  token: 0,
};

window.__roomkit = state;

/* ---------------------------------------------------------------- renderer */
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(46, 1, 0.08, 400);
camera.position.set(14, 16, 20);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.maxPolarAngle = Math.PI * 0.495;
controls.minDistance = 3;
controls.maxDistance = 120;
controls.zoomSpeed = 0.8;

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;

scene.add(new THREE.HemisphereLight(0x9fb8dd, 0x12151c, 0.4));

const keyLight = new THREE.DirectionalLight(0xffe7c6, 0.8);
keyLight.position.set(16, 26, 12);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.bias = -0.0005;
keyLight.shadow.normalBias = 0.02;
const shadowCam = keyLight.shadow.camera;
shadowCam.left = -28;
shadowCam.right = 28;
shadowCam.top = 28;
shadowCam.bottom = -28;
shadowCam.near = 0.5;
shadowCam.far = 90;
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0x7f9cd8, 0.25);
fillLight.position.set(-18, 12, -14);
scene.add(fillLight);

const loader = new GLTFLoader();

/* ------------------------------------------------------------------- utils */
function setLoading(on, text = 'Loading room…') {
  loading.hidden = !on;
  loadingText.textContent = text;
}

function showToast(message) {
  toast.textContent = message;
  toast.hidden = false;
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => {
    toast.hidden = true;
  }, 5000);
}

function facingDir(deg) {
  const rad = (deg * Math.PI) / 180;
  return new THREE.Vector3(Math.sin(rad), 0, -Math.cos(rad));
}

function compass(deg) {
  return COMPASS[Math.round(((deg % 360) + 360) / 45) % 8];
}

function disposeObject(root) {
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((m) => m.dispose());
    }
  });
}

/* ------------------------------------------------------------------ chrome */
function renderList(index) {
  const nav = document.getElementById('room-list');
  nav.innerHTML = '';

  // Sample layout entry sits above the room groups.
  const layoutGroup = document.createElement('div');
  layoutGroup.className = 'group';
  const layoutLabel = document.createElement('p');
  layoutLabel.className = 'group-label';
  layoutLabel.textContent = 'Sample layout';
  layoutGroup.appendChild(layoutLabel);
  const layoutBtn = document.createElement('button');
  layoutBtn.className = 'room-item';
  layoutBtn.dataset.slug = '__layout';
  layoutBtn.dataset.search =
    'sample layout three rooms joined crossroads ember bath crimson descent doorways';
  layoutBtn.style.setProperty('--swatch', '#6fe3a0');
  layoutBtn.innerHTML = `<span class="idx">JOIN</span><span class="rname">Three joined rooms</span><span class="swatch"></span>`;
  layoutBtn.addEventListener('click', () => selectLayout());
  layoutGroup.appendChild(layoutBtn);
  nav.appendChild(layoutGroup);

  const categories = [...new Set(index.rooms.map((r) => r.category))];

  categories.forEach((category) => {
    const group = document.createElement('div');
    group.className = 'group';
    const label = document.createElement('p');
    label.className = 'group-label';
    label.textContent = category;
    group.appendChild(label);

    index.rooms
      .filter((room) => room.category === category)
      .forEach((room) => {
        const number = index.rooms.indexOf(room) + 1;
        const btn = document.createElement('button');
        btn.className = 'room-item';
        btn.dataset.slug = room.slug;
        btn.dataset.search = `${room.name} ${room.category} ${room.blurb}`.toLowerCase();
        btn.style.setProperty('--swatch', room.accent);
        btn.innerHTML = `<span class="idx">${String(number).padStart(2, '0')}</span><span class="rname">${room.name}</span><span class="swatch"></span>`;
        btn.addEventListener('click', () => selectRoom(room.slug));
        group.appendChild(btn);
      });

    nav.appendChild(group);
  });
}

function markActive(slug) {
  document.querySelectorAll('.room-item').forEach((el) => {
    el.classList.toggle('is-active', el.dataset.slug === slug);
  });
}

// Keep the plan panel below the title block, which is taller when the title wraps.
function syncPlanTop() {
  const rect = stage.getBoundingClientRect();
  const topbar = document.querySelector('.topbar');
  const bottom = Math.max(...[...topbar.children].map((el) => el.getBoundingClientRect().bottom));
  stage.style.setProperty('--plan-top', `${Math.max(60, Math.round(bottom - rect.top + 14))}px`);
}

function updateChrome(entry) {
  const number = state.index.rooms.indexOf(entry) + 1;
  document.getElementById('room-index').textContent =
    `Room ${String(number).padStart(2, '0')} / ${String(state.index.rooms.length).padStart(2, '0')} · ${entry.category}`;
  document.getElementById('room-name').textContent = entry.name;
  document.getElementById('room-blurb').textContent = entry.blurb;
  document.title = `${entry.name} · Dungeon Archive`;
  syncPlanTop();
}

function updateInspector(m, entry) {
  const f = m.footprint;
  document.getElementById('shape-tag').textContent = m.shape === 'round' ? 'ROUND' : 'GRID';
  document.getElementById('st-size').textContent = `${f.width} × ${f.depth} m`;
  document.getElementById('st-area').textContent = `${f.squareMetres} m²`;
  document.getElementById('st-grid').textContent = `${m.grid.w} × ${m.grid.h} @ ${m.grid.cell} m`;
  document.getElementById('st-doors').textContent = String(m.doors.length);
  document.getElementById('st-tris').textContent = (m.mesh?.triangles ?? entry.mesh.triangles).toLocaleString('en-US');

  const list = document.getElementById('door-list');
  list.innerHTML = '';
  for (const d of m.doors) {
    const li = document.createElement('li');
    li.innerHTML = `<span><span class="side">${d.id}</span> · ${SIDE_NAME[d.side]}</span><span class="w">${d.width.toFixed(1)} m</span>`;
    list.appendChild(li);
  }

  const spawn = m.spawn;
  document.getElementById('spawn-info').textContent =
    `x ${spawn.x.toFixed(1)} · z ${spawn.z.toFixed(1)} · facing ${compass(spawn.facing)}`;

  const links = {
    'dl-glb': entry.files.glb,
    'dl-obj': entry.files.obj,
    'dl-json': entry.files.json,
    'dl-plan': entry.files.plan,
  };
  for (const [id, file] of Object.entries(links)) {
    const a = document.getElementById(id);
    a.href = `./${file}`;
    a.setAttribute('download', file.split('/').pop());
  }

  document.getElementById('spawn-section').hidden = false;
  document.getElementById('layout-rooms').hidden = true;
  document.getElementById('room-downloads').hidden = false;
  document.getElementById('layout-downloads').hidden = true;

  planImage.src = `./${entry.files.plan}`;
  planImage.alt = `${entry.name} floor plan`;
}

function updateChromeLayout(layout) {
  document.getElementById('room-index').textContent =
    `Sample layout · ${layout.rooms.length} rooms · ${layout.links.length} joined doorways`;
  document.getElementById('room-name').textContent = layout.name;
  document.getElementById('room-blurb').textContent = layout.description;
  document.title = `${layout.name} · Dungeon Archive`;
  syncPlanTop();
}

function updateInspectorLayout(layout, loaded) {
  const entries = new Map(loaded.map((item) => [item.pl.slug, item.entry]));
  const spanX = layout.bounds.maxX - layout.bounds.minX;
  const spanZ = layout.bounds.maxZ - layout.bounds.minZ;
  let area = 0;
  let tris = 0;
  for (const item of loaded) {
    area += item.entry.footprint.squareMetres;
    tris += item.entry.mesh.triangles;
  }

  document.getElementById('shape-tag').textContent = 'LAYOUT';
  document.getElementById('st-size').textContent = `${spanX.toFixed(1)} × ${spanZ.toFixed(1)} m`;
  document.getElementById('st-area').textContent = `${Number(area.toFixed(1)).toLocaleString('en-US')} m²`;
  document.getElementById('st-grid').textContent = `${loaded.length} rooms`;
  document.getElementById('st-doors').textContent = String(layout.links.length);
  document.getElementById('st-tris').textContent = tris.toLocaleString('en-US');

  const list = document.getElementById('door-list');
  list.innerHTML = '';
  for (const link of layout.links) {
    const a = entries.get(link.a.slug);
    const b = entries.get(link.b.slug);
    const li = document.createElement('li');
    li.innerHTML = `<span><span class="side">${link.a.door} ↔ ${link.b.door}</span> · ${a?.name ?? link.a.slug} ↔ ${b?.name ?? link.b.slug}</span><span class="w">${link.width.toFixed(1)} m</span>`;
    list.appendChild(li);
  }

  const roomList = document.getElementById('layout-room-list');
  roomList.innerHTML = '';
  for (const { pl, entry } of loaded) {
    const li = document.createElement('li');
    li.innerHTML = `<span><span class="side">${entry.name}</span></span><span class="w">${pl.offset[0].toFixed(1)}, ${pl.offset[1].toFixed(1)} m · ${pl.rotation}°</span>`;
    roomList.appendChild(li);
  }

  document.getElementById('spawn-section').hidden = true;
  document.getElementById('layout-rooms').hidden = false;
  document.getElementById('room-downloads').hidden = true;
  document.getElementById('layout-downloads').hidden = false;

  const layoutHref = `./${state.index.layout ?? 'sample-layout.json'}`;
  const jsonLink = document.getElementById('dl-layout-json');
  jsonLink.href = layoutHref;
  jsonLink.setAttribute('download', layoutHref.split('/').pop());
  const svgLink = document.getElementById('dl-layout-svg');
  svgLink.href = './sample-layout.svg';
  svgLink.setAttribute('download', 'sample-layout.svg');

  planImage.src = './sample-layout.svg';
  planImage.alt = `${layout.name} floor plan`;
}

function setView(view) {
  state.view = view;
  stage.classList.toggle('plan-mode', view === 'plan');
  document.querySelectorAll('.tab').forEach((tab) => {
    tab.classList.toggle('is-active', tab.dataset.view === view);
  });
}

/* ------------------------------------------------------------------ scene */
function addRoomLights(manifest) {
  for (const l of manifest.lights) {
    const light = new THREE.PointLight(new THREE.Color(l.color), l.intensity * LIGHT_GAIN, l.distance, 1.9);
    light.position.set(l.position[0], l.position[1], l.position[2]);
    scene.add(light);
    state.roomLights.push(light);
  }
}

function addGizmos(manifest) {
  const group = new THREE.Group();
  group.name = 'gizmos';

  const ringGeo = new THREE.RingGeometry(0.5, 0.72, 28);
  ringGeo.rotateX(-Math.PI / 2);
  const doorMat = new THREE.MeshBasicMaterial({
    color: 0x6fe3a0,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  for (const door of manifest.doors) {
    const ring = new THREE.Mesh(ringGeo, doorMat);
    ring.position.set(door.position[0], 0.03, door.position[2]);
    group.add(ring);
    const arrow = new THREE.ArrowHelper(
      new THREE.Vector3(door.normal[0], 0, door.normal[2]).normalize(),
      new THREE.Vector3(door.position[0], 0.06, door.position[2]),
      1.5,
      0x6fe3a0,
      0.45,
      0.26,
    );
    group.add(arrow);
  }

  const spawnArrow = new THREE.ArrowHelper(
    facingDir(manifest.spawn.facing),
    new THREE.Vector3(manifest.spawn.x, 0.08, manifest.spawn.z),
    2.1,
    0xf3c076,
    0.62,
    0.38,
  );
  group.add(spawnArrow);

  group.visible = state.gizmosOn;
  scene.add(group);
  state.gizmos = group;
}

function layoutRotate(x, z, deg) {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [x * c - z * s, x * s + z * c];
}

// Gizmos for the joined sample layout: green rings on joined doorways, amber rings on
// the open ones, and each room's spawn arrow placed in layout space.
function addLayoutGizmos(layout, loaded) {
  const group = new THREE.Group();
  group.name = 'layout-gizmos';

  const ringGeo = new THREE.RingGeometry(0.5, 0.72, 28);
  ringGeo.rotateX(-Math.PI / 2);
  const greenMat = new THREE.MeshBasicMaterial({
    color: 0x6fe3a0,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const amberMat = new THREE.MeshBasicMaterial({
    color: 0xf0b45a,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const joined = new Set();
  for (const link of layout.links) {
    joined.add(`${link.a.slug}/${link.a.door}`);
    joined.add(`${link.b.slug}/${link.b.door}`);
  }

  for (const { pl, manifest } of loaded) {
    const toWorld = (x, z) => {
      const [rx, rz] = layoutRotate(x, z, pl.rotation);
      return [rx + pl.offset[0], rz + pl.offset[1]];
    };

    for (const door of manifest.doors) {
      if (joined.has(`${pl.slug}/${door.id}`)) continue;
      const [wx, wz] = toWorld(door.position[0], door.position[2]);
      const ring = new THREE.Mesh(ringGeo, amberMat);
      ring.position.set(wx, 0.03, wz);
      group.add(ring);
      const [nx, nz] = layoutRotate(door.normal[0], door.normal[2], pl.rotation);
      group.add(
        new THREE.ArrowHelper(
          new THREE.Vector3(nx, 0, nz).normalize(),
          new THREE.Vector3(wx, 0.06, wz),
          1.5,
          0xf0b45a,
          0.45,
          0.26,
        ),
      );
    }

    const [sx, sz] = toWorld(manifest.spawn.x, manifest.spawn.z);
    group.add(
      new THREE.ArrowHelper(
        facingDir(manifest.spawn.facing + pl.rotation),
        new THREE.Vector3(sx, 0.08, sz),
        2.1,
        0xf3c076,
        0.62,
        0.38,
      ),
    );
  }

  for (const link of layout.links) {
    const ring = new THREE.Mesh(ringGeo, greenMat);
    ring.scale.setScalar(1.25);
    ring.position.set(link.position[0], 0.04, link.position[2]);
    group.add(ring);
  }

  group.visible = state.gizmosOn;
  scene.add(group);
  state.gizmos = group;
}

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const DEFAULT_VIEW = new THREE.Vector3(0.52, 0.66, 0.78);

// Margins in canvas pixels around the room. The bottom guard clears the fixed
// hint line; the top guard is measured because the title block's height depends
// on the room name and blurb.
const FRAME_SIDE = 26;
const FRAME_BOTTOM = 46;
const FRAME_GAP = 20;

function frameLimits() {
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(rect.width, 1);
  const h = Math.max(rect.height, 1);

  // The title block and toolbar sit over the canvas; use their lowest edge so
  // a wrapped blurb cannot push into the room.
  const topbar = document.querySelector('.topbar');
  const top =
    Math.max(...[...topbar.children].map((el) => el.getBoundingClientRect().bottom)) -
    rect.top +
    FRAME_GAP;

  return {
    xMin: -1 + (2 * FRAME_SIDE) / w,
    xMax: 1 - (2 * FRAME_SIDE) / w,
    yMin: -1 + (2 * FRAME_BOTTOM) / h,
    yMax: 1 - (2 * top) / h,
  };
}

/**
 * Place the camera along `dir` so the whole room sits inside the guarded frame.
 *
 * Every mesh vertex is used rather than a bounding box or sphere: rooms such
 * as the collapsed passage are V- or L-shaped, and their box corners sit far
 * off the actual floor, which would leave a small room floating in margin.
 *
 * For a given distance the frame gives a feasible window for the camera's
 * lateral offset (both ends of the room must land inside the frame), so the
 * smallest distance with a non-empty window is found by bisection and the
 * camera is centred in that window. That also cancels the perspective skew
 * which otherwise pushes diagonal rooms off to one side.
 */
function fitCamera(dir) {
  if (!state.model) return;

  const zAxis = dir.clone().normalize();
  const xAxis = new THREE.Vector3().crossVectors(WORLD_UP, zAxis).normalize();
  const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();

  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5);
  const tanH = tanV * camera.aspect;
  const lim = frameLimits();

  state.model.updateMatrixWorld(true);

  // Stable origin for the camera-basis projections.
  const base = new THREE.Box3().setFromObject(state.model).getCenter(new THREE.Vector3());
  const v = new THREE.Vector3();
  const px = [];
  const py = [];
  const pz = [];

  state.model.traverse((o) => {
    const attr = o.isMesh ? o.geometry?.attributes?.position : null;
    if (!attr) return;
    for (let i = 0; i < attr.count; i++) {
      v.fromBufferAttribute(attr, i).applyMatrix4(o.matrixWorld).sub(base);
      px.push(v.dot(xAxis));
      py.push(v.dot(yAxis));
      pz.push(v.dot(zAxis));
    }
  });
  if (!pz.length) return;

  // Camera sits at base + xAxis*sx + yAxis*sy + zAxis*d, so a vertex projects
  // to ((p - s) / ((d - pz) * tan)) on each axis. Invert that per vertex to get
  // the allowed window for sx and sy at distance d; empty means too close.
  const windowAt = (d) => {
    let loX = -Infinity;
    let hiX = Infinity;
    let loY = -Infinity;
    let hiY = Infinity;
    for (let i = 0; i < pz.length; i++) {
      const depth = d - pz[i];
      if (depth < 0.25) return null;
      const kx = depth * tanH;
      const ky = depth * tanV;
      const x0 = px[i] - lim.xMax * kx;
      const x1 = px[i] - lim.xMin * kx;
      const y0 = py[i] - lim.yMax * ky;
      const y1 = py[i] - lim.yMin * ky;
      if (x0 > loX) loX = x0;
      if (x1 < hiX) hiX = x1;
      if (y0 > loY) loY = y0;
      if (y1 < hiY) hiY = y1;
    }
    if (loX > hiX || loY > hiY) return null;
    return { loX, hiX, loY, hiY };
  };

  let maxPz = -Infinity;
  for (let i = 0; i < pz.length; i++) if (pz[i] > maxPz) maxPz = pz[i];

  let near = maxPz + 0.25;
  let far = near + 1;
  for (let i = 0; i < 60 && !windowAt(far); i++) far = near + (far - near) * 2;
  for (let i = 0; i < 26; i++) {
    const mid = (near + far) / 2;
    if (windowAt(mid)) far = mid;
    else near = mid;
  }

  const win = windowAt(far);
  if (!win) return;

  const center = base
    .clone()
    .addScaledVector(xAxis, (win.loX + win.hiX) / 2)
    .addScaledVector(yAxis, (win.loY + win.hiY) / 2);
  camera.position.copy(center).addScaledVector(zAxis, far);
  controls.target.copy(center);
  controls.minDistance = Math.min(4, far * 0.35);
  controls.maxDistance = far * 3;
  controls.update();
}

function topView() {
  fitCamera(new THREE.Vector3(0, 1, 0.0015));
}

function applyWireframe() {
  if (!state.model) return;
  state.model.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m) => {
      if ('wireframe' in m) m.wireframe = state.wireframe;
    });
  });
}

function clearRoom() {
  if (state.model) {
    scene.remove(state.model);
    disposeObject(state.model);
    state.model = null;
  }
  if (state.gizmos) {
    scene.remove(state.gizmos);
    disposeObject(state.gizmos);
    state.gizmos = null;
  }
  state.roomLights.forEach((l) => scene.remove(l));
  state.roomLights = [];
}

/* ------------------------------------------------------------------ loading */
let layoutData = null;

async function loadLayoutData() {
  if (layoutData) return layoutData;
  const url = `./${state.index?.layout ?? 'sample-layout.json'}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`sample layout ${res.status}`);
  layoutData = await res.json();
  return layoutData;
}

async function selectLayout() {
  const token = ++state.token;
  state.active = null;
  state.isLayout = true;
  markActive('__layout');
  setView('model');
  setLoading(true, 'Loading sample layout…');
  toast.hidden = true;

  try {
    const layout = await loadLayoutData();
    const loaded = await Promise.all(
      layout.rooms.map(async (pl) => {
        const entry = state.index.rooms.find((r) => r.slug === pl.slug);
        if (!entry) throw new Error(`unknown room ${pl.slug}`);
        const [gltf, manifest] = await Promise.all([
          loader.loadAsync(`./${entry.files.glb}`),
          fetch(`./${entry.files.json}`).then((r) => {
            if (!r.ok) throw new Error(`manifest ${r.status}`);
            return r.json();
          }),
        ]);
        return { pl, entry, gltf, manifest };
      }),
    );

    if (token !== state.token) {
      loaded.forEach((item) => disposeObject(item.gltf.scene));
      return;
    }

    clearRoom();
    state.manifest = null;

    const root = new THREE.Group();
    root.name = layout.name;
    for (const { pl, entry, gltf, manifest } of loaded) {
      gltf.scene.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.receiveShadow = true;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach((m) => {
          if (m) m.envMapIntensity = 0.75;
        });
      });

      const room = new THREE.Group();
      room.name = entry.slug;
      room.position.set(pl.offset[0], 0, pl.offset[1]);
      room.rotation.y = -THREE.MathUtils.degToRad(pl.rotation);
      room.add(gltf.scene);
      root.add(room);

      // The lights live in world space, so rotate each one by its room's placement.
      for (const l of manifest.lights) {
        const pos = new THREE.Vector3(l.position[0], l.position[1], l.position[2])
          .applyAxisAngle(WORLD_UP, room.rotation.y)
          .add(room.position);
        const light = new THREE.PointLight(new THREE.Color(l.color), l.intensity * LIGHT_GAIN, l.distance, 1.9);
        light.position.copy(pos);
        scene.add(light);
        state.roomLights.push(light);
      }
    }

    scene.add(root);
    state.model = root;

    addLayoutGizmos(layout, loaded);
    applyWireframe();
    fitCamera(DEFAULT_VIEW);
    updateChromeLayout(layout);
    updateInspectorLayout(layout, loaded);
    setLoading(false);
  } catch (err) {
    console.error(err);
    setLoading(false);
    showToast('Could not load the sample layout. Run "npm run build" and reload.');
  }
}

async function selectRoom(slug) {
  const entry = state.index.rooms.find((r) => r.slug === slug);
  if (!entry) return;

  const token = ++state.token;
  state.active = entry;
  state.isLayout = false;
  markActive(slug);
  updateChrome(entry);
  setView('model');
  setLoading(true, `Loading ${entry.name}…`);
  toast.hidden = true;

  try {
    const [gltf, manifest] = await Promise.all([
      loader.loadAsync(`./${entry.files.glb}`),
      fetch(`./${entry.files.json}`).then((r) => {
        if (!r.ok) throw new Error(`manifest ${r.status}`);
        return r.json();
      }),
    ]);

    if (token !== state.token) {
      disposeObject(gltf.scene);
      return;
    }

    clearRoom();
    state.manifest = manifest;

    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((m) => {
        if (!m) return;
        m.envMapIntensity = 0.75;
      });
    });

    const root = new THREE.Group();
    root.name = entry.name;
    root.add(gltf.scene);
    scene.add(root);
    state.model = root;

    addRoomLights(manifest);
    addGizmos(manifest);
    applyWireframe();
    fitCamera(DEFAULT_VIEW);
    updateInspector(manifest, entry);
    setLoading(false);
  } catch (err) {
    console.error(err);
    setLoading(false);
    showToast(`Could not load ${entry.name}. Run "npm run build" and reload.`);
  }
}

/* --------------------------------------------------------------------- ui */
document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => setView(tab.dataset.view));
});

document.getElementById('btn-reset').addEventListener('click', () => fitCamera(DEFAULT_VIEW));
document.getElementById('btn-top').addEventListener('click', topView);

document.getElementById('btn-gizmos').addEventListener('click', (e) => {
  state.gizmosOn = !state.gizmosOn;
  e.currentTarget.classList.toggle('is-on', state.gizmosOn);
  if (state.gizmos) state.gizmos.visible = state.gizmosOn;
});

document.getElementById('btn-wire').addEventListener('click', (e) => {
  state.wireframe = !state.wireframe;
  e.currentTarget.classList.toggle('is-on', state.wireframe);
  applyWireframe();
});

search.addEventListener('input', () => {
  const query = search.value.trim().toLowerCase();
  document.querySelectorAll('.room-item').forEach((item) => {
    item.style.display = item.dataset.search.includes(query) ? '' : 'none';
  });
  document.querySelectorAll('.group').forEach((group) => {
    const visible = [...group.querySelectorAll('.room-item')].some((item) => item.style.display !== 'none');
    group.style.display = visible ? '' : 'none';
  });
});

/* -------------------------------------------------------------------- loop */
function resize() {
  const width = stage.clientWidth;
  const height = stage.clientHeight;
  renderer.setSize(width, height, false);
  camera.aspect = width / Math.max(height, 1);
  camera.updateProjectionMatrix();
  syncPlanTop();
}

new ResizeObserver(resize).observe(stage);
resize();

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}
animate();

/* -------------------------------------------------------------------- boot */
try {
  const index = await fetch('./rooms.json').then((r) => {
    if (!r.ok) throw new Error(`rooms.json ${r.status}`);
    return r.json();
  });
  state.index = index;
  document.getElementById('room-count').textContent = String(index.rooms.length);
  renderList(index);

  const fromHash = window.location.hash.replace('#', '');
  if (fromHash === '__layout') {
    await selectLayout();
  } else {
    const first = index.rooms.find((r) => r.slug === fromHash) ?? index.rooms[0];
    await selectRoom(first.slug);
  }
} catch (err) {
  console.error(err);
  setLoading(false);
  showToast('No room index found. Run "npm run build" first.');
}
