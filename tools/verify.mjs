// Rebuilds the kit and checks every generated file against its manifest.
// Usage: npm run verify   (exit code 0 = all checks passed)
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import validator from 'gltf-validator';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOMS = path.join(ROOT, 'rooms');
const failures = [];
const fail = (msg) => failures.push(msg);
const approx = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function walk(dir, base = dir, out = new Map()) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, base, out);
    else {
      const rel = path.relative(base, p).replaceAll('\\', '/');
      out.set(rel, crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'));
    }
  }
  return out;
}

function diffMaps(a, b) {
  const diffs = [];
  for (const [k, v] of a) {
    if (!b.has(k)) diffs.push(`removed ${k}`);
    else if (b.get(k) !== v) diffs.push(`changed ${k}`);
  }
  for (const k of b.keys()) if (!a.has(k)) diffs.push(`added ${k}`);
  return diffs;
}

function readGLB(file) {
  const buf = fs.readFileSync(file);
  if (buf.length < 20 || buf.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB (bad magic)');
  if (buf.readUInt32LE(4) !== 2) throw new Error('GLB container version is not 2');
  if (buf.readUInt32LE(8) !== buf.length) throw new Error(`GLB header length ${buf.readUInt32LE(8)} != file size ${buf.length}`);
  let off = 12;
  let json = null;
  let bin = null;
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32LE(off);
    const type = buf.readUInt32LE(off + 4);
    if (len % 4 !== 0) throw new Error('chunk length is not 4-byte aligned');
    if (off + 8 + len > buf.length) throw new Error('chunk runs past end of file');
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(data.toString('utf8'));
    else if (type === 0x004e4942) bin = data;
    off += 8 + len;
  }
  if (off !== buf.length) throw new Error('trailing bytes after last chunk');
  if (!json) throw new Error('GLB has no JSON chunk');
  if (!bin) throw new Error('GLB has no BIN chunk');
  return { buf, json, bin };
}

async function main() {
  if (!fs.existsSync(path.join(ROOMS, 'rooms.json'))) {
    console.error('rooms/rooms.json is missing. Run "npm run build" first.');
    process.exit(1);
  }

  // ---- deterministic rebuild ---------------------------------------------
  const before = walk(ROOMS);
  const build = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'build.mjs')], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 300000,
  });
  if (build.status !== 0) {
    console.error('build failed:\n' + build.stdout + build.stderr);
    process.exit(1);
  }
  const warningLines = (build.stdout + build.stderr)
    .split(/\r?\n/)
    .filter((l) => /warning/i.test(l));
  if (warningLines.length) fail('build reported warnings:\n  ' + warningLines.join('\n  '));
  const after = walk(ROOMS);
  const diffs = diffMaps(before, after);
  if (diffs.length) {
    fail(
      'rooms/ changed after a rebuild (files were stale, or the build is not deterministic). Run "npm run build" and review the diff:\n  ' +
        diffs.slice(0, 12).join('\n  ') +
        (diffs.length > 12 ? `\n  ... and ${diffs.length - 12} more` : ''),
    );
  }

  // ---- index + per-room checks -------------------------------------------
  const index = JSON.parse(fs.readFileSync(path.join(ROOMS, 'rooms.json'), 'utf8'));
  if (index.schema !== 'dungeon-archive.index/2') fail(`index schema is ${index.schema}, expected dungeon-archive.index/2`);
  if (!Array.isArray(index.rooms) || index.rooms.length !== 15) fail(`expected 15 rooms in the index, found ${index.rooms?.length}`);
  const indexSlugs = new Set(index.rooms.map((r) => r.slug));
  for (const dir of fs.readdirSync(ROOMS, { withFileTypes: true })) {
    if (dir.isDirectory() && !indexSlugs.has(dir.name)) fail(`folder rooms/${dir.name} is not in the index`);
  }

  let totalTris = 0;
  let glbWarn = 0;
  let glbErr = 0;

  for (const entry of index.rooms) {
    const slug = entry.slug;
    const tag = `${slug}:`;
    const dir = path.join(ROOMS, slug);
    let meta;
    try {
      meta = JSON.parse(fs.readFileSync(path.join(dir, `${slug}.json`), 'utf8'));
    } catch (e) {
      fail(`${tag} manifest unreadable (${e.message})`);
      continue;
    }

    if (meta.slug !== slug) fail(`${tag} manifest slug is ${meta.slug}`);
    if (meta.name !== entry.name) fail(`${tag} name differs between index and manifest`);
    if (meta.category !== entry.category) fail(`${tag} category differs between index and manifest`);
    if (!same(meta.grid, entry.grid)) fail(`${tag} grid differs between index and manifest`);
    if (!same(meta.footprint, entry.footprint)) fail(`${tag} footprint differs between index and manifest`);
    if (!same(meta.spawn, entry.spawn)) fail(`${tag} spawn differs between index and manifest`);
    if (!same(meta.doors, entry.doorways)) fail(`${tag} doorways in the index differ from manifest doors[]`);
    if (entry.doors !== meta.doors.length) fail(`${tag} door count ${entry.doors} != ${meta.doors.length}`);

    for (const key of ['glb', 'obj', 'mtl', 'json', 'plan']) {
      if (entry.files?.[key] !== `${slug}/${meta.files?.[key]}`) fail(`${tag} files.${key} differs between index and manifest`);
      const p = path.join(dir, meta.files?.[key] ?? '');
      if (!fs.existsSync(p) || fs.statSync(p).size === 0) fail(`${tag} ${meta.files?.[key]} is missing or empty`);
    }

    // ---- GLB -------------------------------------------------------------
    const glbPath = path.join(dir, meta.files.glb);
    if (fs.existsSync(glbPath)) {
      const size = fs.statSync(glbPath).size;
      if (size !== meta.mesh?.glbBytes) fail(`${tag} GLB size ${size} != manifest glbBytes ${meta.mesh?.glbBytes}`);
      if (size !== entry.mesh?.glbBytes) fail(`${tag} GLB size ${size} != index glbBytes ${entry.mesh?.glbBytes}`);
      try {
        const glb = readGLB(glbPath);
        const g = glb.json;
        if (g.asset?.version !== '2.0') fail(`${tag} GLB asset.version is ${g.asset?.version}`);
        if ((g.meshes?.length ?? 0) !== 1) fail(`${tag} GLB has ${g.meshes?.length} meshes, expected 1`);
        const prims = g.meshes?.[0]?.primitives ?? [];
        if ((g.materials?.length ?? 0) !== prims.length) fail(`${tag} GLB has ${g.materials?.length} materials for ${prims.length} primitives`);
        let tris = 0;
        const min = [Infinity, Infinity, Infinity];
        const max = [-Infinity, -Infinity, -Infinity];
        for (const prim of prims) {
          if (prim.mode !== 4) fail(`${tag} primitive mode ${prim.mode} is not TRIANGLES`);
          const idx = g.accessors?.[prim.indices];
          if (!idx || idx.type !== 'SCALAR') fail(`${tag} primitive has no scalar index accessor`);
          else tris += idx.count / 3;
          if (prim.attributes?.POSITION === undefined || prim.attributes?.NORMAL === undefined) fail(`${tag} primitive is missing POSITION or NORMAL`);
          const pos = g.accessors?.[prim.attributes?.POSITION];
          if (!pos || !Array.isArray(pos.min) || !Array.isArray(pos.max)) fail(`${tag} POSITION accessor has no min/max`);
          else {
            for (let k = 0; k < 3; k++) {
              min[k] = Math.min(min[k], pos.min[k]);
              max[k] = Math.max(max[k], pos.max[k]);
            }
          }
        }
        if (tris !== meta.mesh.triangles) fail(`${tag} GLB has ${tris} triangles, manifest says ${meta.mesh.triangles}`);
        if (tris !== entry.mesh.triangles) fail(`${tag} index mesh.triangles ${entry.mesh.triangles} != GLB ${tris}`);
        totalTris += tris;
        const halfW = meta.footprint.width / 2 + 0.8;
        const halfD = meta.footprint.depth / 2 + 0.8;
        if (min[0] < -halfW || max[0] > halfW) fail(`${tag} GLB x extent [${min[0].toFixed(2)}, ${max[0].toFixed(2)}] is outside the footprint ${meta.footprint.width} m`);
        if (min[2] < -halfD || max[2] > halfD) fail(`${tag} GLB z extent [${min[2].toFixed(2)}, ${max[2].toFixed(2)}] is outside the footprint ${meta.footprint.depth} m`);
        if (max[1] > meta.units.wallHeight + 0.5) fail(`${tag} GLB top at y=${max[1].toFixed(2)} is above the ${meta.units.wallHeight} m wall height`);
        if (min[1] < -3.6) fail(`${tag} GLB bottom at y=${min[1].toFixed(2)} is too deep`);

        try {
          const report = await validator.validateBytes(new Uint8Array(glb.buf.buffer, glb.buf.byteOffset, glb.buf.byteLength), {
            uri: meta.files.glb,
            maxIssues: 100,
          });
          glbErr += report.issues.numErrors;
          glbWarn += report.issues.numWarnings;
          for (const m of report.issues.messages.filter((x) => x.severity === 0).slice(0, 3)) {
            fail(`${tag} gltf-validator: ${m.code} ${m.message} (${m.pointer})`);
          }
        } catch (e) {
          fail(`${tag} gltf-validator crashed: ${e.message}`);
        }
      } catch (e) {
        fail(`${tag} GLB: ${e.message}`);
      }
    }

    // ---- OBJ / MTL -------------------------------------------------------
    const objPath = path.join(dir, meta.files.obj);
    const mtlPath = path.join(dir, meta.files.mtl);
    if (fs.existsSync(objPath) && fs.existsSync(mtlPath)) {
      const lines = fs.readFileSync(objPath, 'utf8').split(/\r?\n/);
      const faces = lines.filter((l) => l.startsWith('f ')).length;
      if (faces !== meta.mesh.triangles) fail(`${tag} OBJ has ${faces} faces, manifest says ${meta.mesh.triangles}`);
      const mtllib = lines.find((l) => l.startsWith('mtllib '));
      if (!mtllib || mtllib.slice(7).trim() !== meta.files.mtl) fail(`${tag} OBJ mtllib is "${mtllib ?? 'missing'}"`);
      const used = new Set(lines.filter((l) => l.startsWith('usemtl ')).map((l) => l.slice(7).trim()));
      if (used.size === 0) fail(`${tag} OBJ has no usemtl groups`);
      const mtlNames = new Set(
        fs
          .readFileSync(mtlPath, 'utf8')
          .split(/\r?\n/)
          .filter((l) => l.startsWith('newmtl '))
          .map((l) => l.slice(7).trim()),
      );
      for (const u of used) if (!mtlNames.has(u)) fail(`${tag} OBJ uses material "${u}" which is not defined in ${meta.files.mtl}`);
      for (const v of lines.filter((l) => l.startsWith('v '))) {
        const parts = v.split(/\s+/).slice(1).map(Number);
        if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
          fail(`${tag} OBJ has a malformed vertex line: ${v}`);
          break;
        }
      }
    }

    // ---- plan --------------------------------------------------------------
    const planPath = path.join(dir, meta.files.plan);
    if (fs.existsSync(planPath)) {
      const svg = fs.readFileSync(planPath, 'utf8');
      if (!svg.startsWith('<svg') || !svg.trimEnd().endsWith('</svg>')) fail(`${tag} floor plan is not a complete SVG`);
    }

    // ---- metadata geometry -------------------------------------------------
    for (const d of meta.doors) {
      const [x, , z] = d.position;
      // Doors sit on a wall, which for L-shaped rooms can be inside the bounding grid.
      if (Math.abs(x) > meta.footprint.width / 2 + 0.011 || Math.abs(z) > meta.footprint.depth / 2 + 0.011) {
        fail(`${tag} door ${d.id} centre (${x}, ${z}) is outside the footprint`);
      }
      if (approx(Math.hypot(d.normal[0], d.normal[2]), 1, 1e-6) === false) fail(`${tag} door ${d.id} normal is not a horizontal unit vector`);
      if (!(d.width > 0)) fail(`${tag} door ${d.id} has width ${d.width}`);
    }
    const sp = meta.spawn;
    if (Math.abs(sp.x) > meta.footprint.width / 2 + 0.001 || Math.abs(sp.z) > meta.footprint.depth / 2 + 0.001) {
      fail(`${tag} spawn (${sp.x}, ${sp.z}) is outside the footprint`);
    }
    for (const l of meta.lights) {
      const [x, y, z] = l.position;
      if (Math.abs(x) > meta.footprint.width / 2 || Math.abs(z) > meta.footprint.depth / 2) fail(`${tag} light ${l.id} is outside the footprint`);
      // Lights may hang low over a pit (for example the void shaft glow), but not below the lowest geometry.
      if (y < -3 || y > meta.units.wallHeight) fail(`${tag} light ${l.id} height ${y} is outside the room`);
      if (!(l.intensity > 0) || !(l.distance > 0)) fail(`${tag} light ${l.id} has a non-positive intensity or distance`);
      if (!/^#[0-9a-fA-F]{6}$/.test(l.color)) fail(`${tag} light ${l.id} colour "${l.color}" is not a hex colour`);
    }
  }

  // ---- sample layout -------------------------------------------------------
  const layoutPath = path.join(ROOMS, 'sample-layout.json');
  const layoutSvgPath = path.join(ROOMS, 'sample-layout.svg');
  if (index.layout !== 'sample-layout.json') fail(`index.layout is ${index.layout}`);
  if (!fs.existsSync(layoutPath) || !fs.existsSync(layoutSvgPath)) {
    fail('sample-layout.json or sample-layout.svg is missing');
  } else {
    const layout = JSON.parse(fs.readFileSync(layoutPath, 'utf8'));
    if (layout.schema !== 'dungeon-archive.layout/1') fail(`layout schema is ${layout.schema}`);
    const bySlug = new Map(index.rooms.map((r) => [r.slug, r]));
    const place = new Map(layout.rooms.map((r) => [r.slug, r]));
    const rot = (x, z, deg) => {
      const a = (deg * Math.PI) / 180;
      const c = Math.cos(a);
      const s = Math.sin(a);
      return [x * c - z * s, x * s + z * c];
    };
    const doorWorld = (slug, doorId) => {
      const pl = place.get(slug);
      const door = bySlug.get(slug)?.doorways?.find((d) => d.id === doorId);
      if (!pl || !door) return null;
      const p = rot(door.position[0], door.position[2], pl.rotation);
      const n = rot(door.normal[0], door.normal[2], pl.rotation);
      return { p: [p[0] + pl.offset[0], p[1] + pl.offset[1]], n, width: door.width };
    };
    for (const slug of place.keys()) if (!bySlug.has(slug)) fail(`layout uses unknown room "${slug}"`);
    if (!Array.isArray(layout.links) || layout.links.length === 0) fail('layout has no joined doorways');
    for (const link of layout.links) {
      const a = doorWorld(link.a.slug, link.a.door);
      const b = doorWorld(link.b.slug, link.b.door);
      if (!a || !b) {
        fail(`layout link ${link.a.slug}/${link.a.door} -> ${link.b.slug}/${link.b.door} refers to a missing room or door`);
        continue;
      }
      const gap = Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]);
      if (gap > 0.011) fail(`layout link ${link.a.slug}/${link.a.door} -> ${link.b.slug}/${link.b.door} leaves a ${gap.toFixed(2)} m gap`);
      if (a.n[0] * b.n[0] + a.n[1] * b.n[1] > -0.99) fail(`layout link ${link.a.slug}/${link.a.door} -> ${link.b.slug}/${link.b.door}: doors do not face each other`);
      if (a.width !== b.width) fail(`layout link ${link.a.slug}/${link.a.door} -> ${link.b.slug}/${link.b.door}: door widths differ (${a.width} vs ${b.width})`);
      const mp = [a.p[0] + (b.p[0] - a.p[0]) / 2, a.p[1] + (b.p[1] - a.p[1]) / 2];
      if (Math.hypot(mp[0] - link.position[0], mp[1] - link.position[2]) > 0.011) fail(`layout link ${link.a.slug}/${link.a.door} -> ${link.b.slug}/${link.b.door}: recorded position is off`);
    }
    const svg = fs.readFileSync(layoutSvgPath, 'utf8');
    if (!svg.startsWith('<svg') || !svg.trimEnd().endsWith('</svg>')) fail('sample-layout.svg is not a complete SVG');
  }

  // ---- summary -------------------------------------------------------------
  if (failures.length === 0) {
    console.log(`verify: ${index.rooms.length} rooms, ${after.size} files, ${totalTris} triangles — deterministic rebuild OK`);
    console.log(`verify: glTF validator: 0 errors, ${glbWarn} warnings`);
    console.log(`verify: sample layout OK (${JSON.parse(fs.readFileSync(layoutPath, 'utf8')).links.length} joined doorways)`);
    console.log('verify: all checks passed');
  } else {
    console.error(`verify: ${failures.length} check(s) failed`);
    for (const f of failures) console.error(' - ' + f);
    process.exitCode = 1;
  }
}

await main();
