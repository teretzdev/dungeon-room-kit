// Turns room definitions into geometry + metadata + floor plans.
import fs from 'node:fs';
import path from 'node:path';
import { Builder, CELL, WALL_H, WALL_T, FLOOR_T, ringWall } from './geom.mjs';
import { PROPS } from './props.mjs';
import { writeGLB, writeOBJ } from './export.mjs';
import { renderPlan } from './plan.mjs';
import { ROOMS } from './rooms.mjs';
import { SAMPLE_LAYOUT, buildSampleLayout, renderSampleLayoutSvg } from './layout.mjs';

const ROOT = path.resolve(process.cwd(), 'rooms');

const cellKey = (x, z) => `${x},${z}`;

function resolveCells(def) {
  const { w: W, h: H } = def.grid;
  const cells = new Map();
  const disc = def.shape?.type === 'disc' ? def.shape : null;

  if (disc) {
    for (let z = 0; z < H; z++) {
      for (let x = 0; x < W; x++) {
        const dx = x + 0.5 - disc.cx;
        const dz = z + 0.5 - disc.cz;
        if (dx * dx + dz * dz <= disc.r * disc.r) {
          cells.set(cellKey(x, z), { x, z, kind: def.kind ?? 'stone', disc: true });
        }
      }
    }
  }

  for (const r of def.floor ?? []) {
    for (let z = r.z; z < r.z + r.h; z++) {
      for (let x = r.x; x < r.x + r.w; x++) {
        const prev = cells.get(cellKey(x, z));
        cells.set(cellKey(x, z), {
          x,
          z,
          kind: r.kind ?? def.kind ?? 'stone',
          disc: prev?.disc ?? false,
        });
      }
    }
  }

  for (const o of def.overlays ?? []) {
    for (let z = o.z; z < o.z + o.h; z++) {
      for (let x = o.x; x < o.x + o.w; x++) {
        const prev = cells.get(cellKey(x, z));
        cells.set(cellKey(x, z), {
          x,
          z,
          kind: o.kind,
          disc: prev?.disc ?? false,
        });
      }
    }
  }

  return { cells, disc };
}

function mergeRuns(edges) {
  const groups = new Map();
  for (const e of edges) {
    const [o, line, i] = e.split(':');
    const k = `${o}:${line}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(Number(i));
  }
  const runs = [];
  for (const [k, arr] of groups) {
    arr.sort((a, b) => a - b);
    const [o, line] = k.split(':');
    let start = arr[0];
    let prev = arr[0];
    for (let i = 1; i <= arr.length; i++) {
      const cur = arr[i];
      if (cur !== prev + 1) {
        runs.push({ o, line: Number(line), a: start, b: prev + 1 });
        start = cur;
      }
      prev = cur;
    }
  }
  return runs;
}

const floorMat = (kind, x, z) => {
  switch (kind) {
    case 'wood':
      return 'floor.wood';
    case 'moss':
      return 'floor.moss';
    case 'obsidian':
      return 'floor.obsidian';
    case 'water':
    case 'carpet':
    case 'pit':
      return 'floor.stone.a';
    default:
      return ['floor.stone.a', 'floor.stone.b', 'floor.stone.c'][(x * 7 + z * 3) % 3];
  }
};

const DOOR_NORMAL = { N: [0, 0, -1], S: [0, 0, 1], W: [-1, 0, 0], E: [1, 0, 0] };

// Rough half-extent of a prop in metres, used to catch props pushed into walls.
// Wall-hung or decorative pieces return 0 and are skipped.
function propRadius(type, o) {
  switch (type) {
    case 'pool':
      return (o.r ?? 2) * CELL + 0.6;
    case 'ring':
      return (o.r ?? 2.6) * CELL + 0.55;
    case 'glowRing':
      return (o.r ?? 2.9) * CELL + 0.25;
    case 'dais':
      return (o.r ?? 4) * CELL + 0.1;
    case 'grate':
      return (o.r ?? 0.95) * CELL + 0.1;
    case 'block':
      return (o.s ?? 1.2) * 0.8;
    case 'stairs':
      return 1.2;
    case 'table':
      return Math.max(o.w ?? 2.4, (o.d ?? 1.1) * 2) / 2 + 0.25;
    case 'bench':
      return 0.5;
    case 'bed':
      return 1.25;
    case 'statue':
      return 0.62;
    case 'altar':
      return 1.05;
    case 'pillar':
      return 0.56;
    case 'brazier':
      return 0.46;
    case 'crate':
      return (o.s ?? 0.95) * 0.8;
    case 'crateStack':
      return 0.95;
    case 'barrel':
      return 0.4;
    case 'rubble':
      return (o.radius ?? 1.1) * CELL * 0.75;
    case 'crystal':
      return 0.9;
    case 'stalagmite':
      return 0.55;
    case 'sacks':
      return 0.85;
    case 'candle':
      return 0.12;
    case 'lantern':
      return 0.2;
    default:
      return 0;
  }
}

export function buildRoom(def) {
  const { w: W, h: H } = def.grid;
  const wx = (g) => g * CELL - (W * CELL) / 2;
  const wz = (g) => g * CELL - (H * CELL) / 2;
  const { cells, disc } = resolveCells(def);
  const warnings = [];

  // ---- doors -------------------------------------------------------------
  const doorEdges = new Set();
  const doors = [];
  (def.doors ?? []).forEach((d, i) => {
    const width = d.width ?? 1;
    for (let k = 0; k < width; k++) {
      const e =
        d.dir === 'N'
          ? `h:${d.z}:${d.x + k}`
          : d.dir === 'S'
            ? `h:${d.z + 1}:${d.x + k}`
            : d.dir === 'W'
              ? `v:${d.x}:${d.z + k}`
              : `v:${d.x + 1}:${d.z + k}`;
      doorEdges.add(e);
    }
    const horizontal = d.dir === 'N' || d.dir === 'S';
    const line = horizontal ? (d.dir === 'N' ? d.z : d.z + 1) : d.dir === 'W' ? d.x : d.x + 1;
    const start = horizontal ? d.x : d.z;
    const mid = horizontal
      ? [wx(d.x + width / 2), 0, wz(line)]
      : [wx(line), 0, wz(d.z + width / 2)];
    doors.push({
      id: `${d.dir}${i + 1}`,
      side: d.dir,
      width: +(width * CELL).toFixed(2),
      cells: width,
      position: mid.map((v) => +v.toFixed(2)),
      normal: DOOR_NORMAL[d.dir],
      _axis: { horizontal, line, start, width },
    });
  });

  // ---- walls -------------------------------------------------------------
  const boundary = new Set();
  for (const c of cells.values()) {
    if (c.disc) continue;
    if (!cells.has(cellKey(c.x, c.z - 1))) boundary.add(`h:${c.z}:${c.x}`);
    if (!cells.has(cellKey(c.x, c.z + 1))) boundary.add(`h:${c.z + 1}:${c.x}`);
    if (!cells.has(cellKey(c.x - 1, c.z))) boundary.add(`v:${c.x}:${c.z}`);
    if (!cells.has(cellKey(c.x + 1, c.z))) boundary.add(`v:${c.x + 1}:${c.z}`);
  }
  for (const e of doorEdges) {
    if (!boundary.has(e)) warnings.push(`door edge ${e} is not on a wall (check room data)`);
  }

  const wallEdges = [...boundary].filter((e) => !doorEdges.has(e));
  const runs = mergeRuns(wallEdges);
  const b = new Builder();

  for (const run of runs) {
    const len = (run.b - run.a) * CELL + WALL_T;
    if (run.o === 'h') {
      const cx = wx((run.a + run.b) / 2);
      const cz = wz(run.line);
      b.box('wall.trim', cx, 0.18, cz, len, 0.36, WALL_T + 0.14);
      b.box('wall', cx, 0.36 + (WALL_H - 0.48) / 2, cz, len, WALL_H - 0.48, WALL_T);
      b.box('wall.trim', cx, WALL_H - 0.06, cz, len, 0.12, WALL_T + 0.12);
    } else {
      const cx = wx(run.line);
      const cz = wz((run.a + run.b) / 2);
      b.box('wall.trim', cx, 0.18, cz, WALL_T + 0.14, 0.36, len);
      b.box('wall', cx, 0.36 + (WALL_H - 0.48) / 2, cz, WALL_T, WALL_H - 0.48, len);
      b.box('wall.trim', cx, WALL_H - 0.06, cz, WALL_T + 0.12, 0.12, len);
    }
  }

  // ---- round rooms -------------------------------------------------------
  let ringWalls = [];
  if (disc) {
    const cx = wx(disc.cx);
    const cz = wz(disc.cz);
    const r = disc.r * CELL;
    const gaps = (def.ringGaps ?? []).map((g) => ({
      angle: (g.angleDeg * Math.PI) / 180,
      half: g.width / 2 / disc.r,
    }));
    ringWall(b, cx, cz, r, 0.36, WALL_T + 0.14, 'wall.trim', { gaps, y0: 0 });
    ringWall(b, cx, cz, r, WALL_H - 0.48, WALL_T, 'wall', { gaps, y0: 0.36 });
    ringWall(b, cx, cz, r, 0.12, WALL_T + 0.12, 'wall.trim', { gaps, y0: WALL_H - 0.12 });
    ringWalls = [{ cx, cz, r, gaps }];

    // jamb posts either side of each ring opening
    for (const g of gaps) {
      for (const s of [-1, 1]) {
        const a = g.angle + s * g.half;
        b.box('wall.trim', cx + Math.cos(a) * r, 1.27, cz + Math.sin(a) * r, 0.36, 2.54, 0.36, a + Math.PI / 2);
      }
    }
  }

  // ---- door frames -------------------------------------------------------
  for (const d of doors) {
    const { horizontal, line, start, width } = d._axis;
    const gapStart = horizontal ? wx(start) : wz(start);
    const gapEnd = horizontal ? wx(start + width) : wz(start + width);
    const at = horizontal ? wz(line) : wx(line);
    const put = (u, y, height, len, thick, mat) => {
      if (horizontal) b.box(mat, u, y, at, len, height, thick);
      else b.box(mat, at, y, u, thick, height, len);
    };
    put(gapStart + 0.17, 1.27, 2.54, 0.34, WALL_T * 1.15, 'wall.trim');
    put(gapEnd - 0.17, 1.27, 2.54, 0.34, WALL_T * 1.15, 'wall.trim');
    put((gapStart + gapEnd) / 2, 2.66, 0.28, gapEnd - gapStart, WALL_T * 1.15, 'wall.trim');
    put((gapStart + gapEnd) / 2, 2.88, 0.24, gapEnd - gapStart, WALL_T, 'wall');
    void gapEnd;
  }

  // ---- floors ------------------------------------------------------------
  const inset = CELL - 0.08;
  for (const c of cells.values()) {
    if (c.disc) continue;
    const cx = wx(c.x + 0.5);
    const cz = wz(c.z + 0.5);
    if (c.kind !== 'pit') b.box('stone.dark', cx, -FLOOR_T - 0.04, cz, CELL, 0.12, CELL);
    if (c.kind === 'pit') {
      b.box('pit', cx, -2.4, cz, CELL, 0.5, CELL);
      for (const [ox, oz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const n = cells.get(cellKey(c.x + ox, c.z + oz));
        if (!n || n.kind === 'pit') continue;
        b.box('wall.trim', cx + ox * (CELL / 2 - 0.1), -0.05, cz + oz * (CELL / 2 - 0.1), ox ? 0.2 : CELL, 0.14, oz ? 0.2 : CELL);
      }
    } else if (c.kind === 'water') {
      b.box('stone.dark', cx, -0.24, cz, CELL, 0.2, CELL);
      b.box('water', cx, -0.16, cz, CELL + 0.01, 0.1, CELL + 0.01);
    } else if (c.kind === 'carpet') {
      b.box(floorMat('stone', c.x, c.z), cx, -FLOOR_T / 2, cz, inset, FLOOR_T, inset);
      b.box('floor.carpet', cx, 0.02, cz, CELL, 0.05, CELL);
    } else {
      b.box(floorMat(c.kind, c.x, c.z), cx, -FLOOR_T / 2, cz, inset, FLOOR_T, inset);
    }
  }

  if (disc) {
    b.cyl(def.kind === 'obsidian' ? 'floor.obsidian' : 'floor.stone.a', wx(disc.cx), -FLOOR_T, wz(disc.cz), disc.r * CELL, FLOOR_T, 80);
    ringWall(b, wx(disc.cx), wz(disc.cz), disc.r * CELL - 0.22, 0.02, 0.16, 'wall.trim', { segments: 80, y0: 0.002 });
  }

  // ---- props -------------------------------------------------------------
  const propMeta = [];
  for (const [type, gx, gz, opts] of def.props ?? []) {
    const fn = PROPS[type];
    if (!fn) throw new Error(`${def.slug}: unknown prop "${type}"`);
    if (gx < 0 || gx > W || gz < 0 || gz > H) warnings.push(`prop ${type} at ${gx},${gz} is outside the grid`);
    if (type !== 'chain' && !cells.has(cellKey(Math.floor(gx), Math.floor(gz)))) {
      warnings.push(`prop ${type} at ${gx},${gz} is not standing on a floor cell`);
    }
    const insideFloor = (sx, sz) => {
      if (disc) {
        const dx = sx - disc.cx;
        const dz = sz - disc.cz;
        if (dx * dx + dz * dz <= disc.r * disc.r) return true;
      }
      return cells.has(cellKey(Math.floor(sx), Math.floor(sz)));
    };
    const reach = propRadius(type, opts ?? {});
    if (reach > 0) {
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        const sx = gx + (Math.cos(a) * reach) / CELL;
        const sz = gz + (Math.sin(a) * reach) / CELL;
        if (!insideFloor(sx, sz)) {
          warnings.push(
            `prop ${type} at ${gx},${gz} reaches ${reach.toFixed(2)} m into a wall or off the floor`,
          );
          break;
        }
      }
    }
    fn(b, wx(gx), wz(gz), opts ?? {});
    propMeta.push({
      type,
      grid: { x: gx, z: gz },
      position: [+wx(gx).toFixed(2), 0, +wz(gz).toFixed(2)],
      options: opts ?? {},
    });
  }

  // ---- metadata ----------------------------------------------------------
  const cleanDoors = doors.map(({ _axis, ...d }) => d);
  const meta = {
    schema: 'dungeon-archive.room/1',
    slug: def.slug,
    name: def.name,
    category: def.category,
    description: def.blurb,
    units: { grid: CELL, wallHeight: WALL_H, floorThickness: FLOOR_T, wallThickness: WALL_T },
    grid: { w: W, h: H, cell: CELL },
    footprint: {
      width: +(W * CELL).toFixed(2),
      depth: +(H * CELL).toFixed(2),
      height: WALL_H,
      squares: cells.size,
      squareMetres: +(cells.size * CELL * CELL).toFixed(1),
    },
    shape: disc ? 'round' : 'rectilinear',
    spawn: { x: +(wx(def.spawn.x)).toFixed(2), y: 0, z: +(wz(def.spawn.z)).toFixed(2), facing: def.spawn.facing ?? 0 },
    doors: cleanDoors,
    lights: (def.lights ?? []).map((l, i) => ({
      id: `L${i + 1}`,
      color: l.color,
      intensity: l.intensity,
      distance: l.distance,
      position: [+wx(l.x).toFixed(2), l.y, +wz(l.z).toFixed(2)],
    })),
    props: propMeta,
    files: {
      glb: `${def.slug}.glb`,
      obj: `${def.slug}.obj`,
      mtl: `${def.slug}.mtl`,
      json: `${def.slug}.json`,
      plan: `${def.slug}-plan.svg`,
    },
    unity: {
      importFormat: 'glTF 2.0 binary (.glb) or Wavefront (.obj)',
      recommendedScale: 1,
      notes: [
        '1 Unity unit = 1 metre; one grid square = 1.5 m; floor surface sits at y = 0.',
        'For GLB use glTFast (com.unity.cloud.gltfast) or UnityGLTF; OBJ+MTL imports natively.',
        'Light intensities are tuned for the three.js preview: multiply by 0.3 for Unity Built-in or URP (unitless), or use x3.6 candela (x45 lumen) for physical light units and HDRP.',
        'Lights are listed in this manifest rather than baked into the mesh — the Unity importer adds them, or place Point lights at the given positions yourself.',
        'Door entries give the opening centre, clear width and the facing normal — useful for triggers, NavMesh links or doorway prefabs.',
        'Importers that mirror X (Unity OBJ, glTFast 4+, UnityGLTF) need the points, normals and sample-layout offsets mirrored in X: (x, z) becomes (-x, z).',
      ],
    },
  };

  return { meta, builder: b, cells, runs, doors: cleanDoors, disc, ringWalls, warnings };
}

function main() {
  fs.mkdirSync(ROOT, { recursive: true });
  const index = {
    schema: 'dungeon-archive.index/2',
    cell: CELL,
    wallHeight: WALL_H,
    layout: 'sample-layout.json',
    rooms: [],
  };
  const summary = [];
  const built = new Map();

  ROOMS.forEach((def, i) => {
    const { meta, builder, cells, runs, doors, disc, ringWalls, warnings } = buildRoom(def);
    built.set(def.slug, { def, meta, cells, runs, doors, disc, ringWalls });
    const dir = path.join(ROOT, def.slug);
    fs.mkdirSync(dir, { recursive: true });

    const glb = writeGLB(builder, path.join(dir, meta.files.glb), def.name);
    writeOBJ(builder, path.join(dir, meta.files.obj), path.join(dir, meta.files.mtl), def.name);
    const plan = renderPlan(def, {
      index: i + 1,
      total: ROOMS.length,
      cells,
      runs,
      doors,
      disc,
      ringWalls,
    });
    fs.writeFileSync(path.join(dir, meta.files.plan), plan);
    meta.mesh = { triangles: glb.triangles, glbBytes: glb.bytes };
    fs.writeFileSync(path.join(dir, meta.files.json), JSON.stringify(meta, null, 2) + '\n');

    index.rooms.push({
      slug: def.slug,
      name: def.name,
      category: def.category,
      accent: def.accent ?? '#e0a458',
      blurb: def.blurb,
      grid: meta.grid,
      footprint: meta.footprint,
      shape: meta.shape,
      doors: doors.length,
      doorways: doors,
      props: meta.props.length,
      lights: meta.lights.length,
      spawn: meta.spawn,
      files: {
        glb: `${def.slug}/${meta.files.glb}`,
        obj: `${def.slug}/${meta.files.obj}`,
        mtl: `${def.slug}/${meta.files.mtl}`,
        json: `${def.slug}/${meta.files.json}`,
        plan: `${def.slug}/${meta.files.plan}`,
      },
      mesh: meta.mesh,
    });

    summary.push({
      slug: def.slug,
      cells: cells.size,
      tris: glb.triangles,
      glbKB: Math.round(glb.bytes / 1024),
      doors: doors.length,
      warnings,
    });
  });

  const sample = buildSampleLayout(SAMPLE_LAYOUT, built);
  fs.writeFileSync(path.join(ROOT, 'sample-layout.json'), JSON.stringify(sample, null, 2) + '\n');
  fs.writeFileSync(path.join(ROOT, 'sample-layout.svg'), renderSampleLayoutSvg(sample, built));

  fs.writeFileSync(path.join(ROOT, 'rooms.json'), JSON.stringify(index, null, 2) + '\n');
  console.table(summary.map(({ warnings, ...s }) => s));
  const warn = summary.flatMap((s) => s.warnings.map((w) => `${s.slug}: ${w}`));
  if (warn.length) console.warn('\nWarnings:\n' + warn.join('\n'));
  console.log(`\nWrote ${ROOMS.length} rooms to ${path.relative(process.cwd(), ROOT)}/`);
  console.log(`Wrote sample layout: ${sample.rooms.length} rooms, ${sample.links.length} joined doorways`);
}

if (process.argv[1] && process.argv[1].endsWith('build.mjs')) main();
