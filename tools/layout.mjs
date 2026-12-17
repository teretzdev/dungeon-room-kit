// Sample multi-room layout: three rooms joined through their 3 m doorways.
// buildSampleLayout() checks the joints and returns the layout manifest;
// renderSampleLayoutSvg() draws the placed rooms as one top-down blueprint.
import { CELL } from './geom.mjs';

export const SAMPLE_LAYOUT = {
  schema: 'dungeon-archive.layout/1',
  name: 'Crossroads, Ember Bath & Crimson Descent',
  description:
    'Three rooms joined through their 3 m doorways: the Ember Bath opens into the west gate of the Crossroads Chamber, and the Crimson Descent runs north from the north gate.',
  placements: [
    { slug: 'crossroads', offset: [0, 0], rotation: 0 },
    {
      slug: 'ember-bath',
      offset: [-18.75, -0.75],
      rotation: 180,
      join: { door: 'W2', to: { slug: 'crossroads', door: 'W3' } },
    },
    {
      slug: 'crimson-descent',
      offset: [0, -17.25],
      rotation: 0,
      join: { door: 'S2', to: { slug: 'crossroads', door: 'N1' } },
    },
  ],
};

const r2 = (n) => Math.round(n * 100) / 100;
const r4 = (n) => Math.round(n * 10000) / 10000;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function rotate(x, z, deg) {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [x * c - z * s, x * s + z * c];
}

function toWorld(placement, x, z) {
  const [rx, rz] = rotate(x, z, placement.rotation);
  return [rx + placement.offset[0], rz + placement.offset[1]];
}

function doorWorld(placement, door) {
  const p = toWorld(placement, door.position[0], door.position[2]);
  const n = rotate(door.normal[0], door.normal[2], placement.rotation);
  return { p, n };
}

function roomBounds(placement, meta) {
  const hw = meta.footprint.width / 2;
  const hd = meta.footprint.depth / 2;
  const pts = [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ].map(([x, z]) => toWorld(placement, x, z));
  return {
    minX: Math.min(...pts.map((q) => q[0])),
    maxX: Math.max(...pts.map((q) => q[0])),
    minZ: Math.min(...pts.map((q) => q[1])),
    maxZ: Math.max(...pts.map((q) => q[1])),
  };
}

export function buildSampleLayout(definition, built) {
  const placed = new Map();
  const rooms = [];
  const links = [];

  for (const placement of definition.placements) {
    const data = built.get(placement.slug);
    if (!data) throw new Error(`layout: unknown room "${placement.slug}"`);
    const bounds = roomBounds(placement, data.meta);
    placed.set(placement.slug, { placement, data });
    rooms.push({
      slug: placement.slug,
      offset: placement.offset,
      rotation: placement.rotation,
      bounds: {
        minX: r2(bounds.minX),
        maxX: r2(bounds.maxX),
        minZ: r2(bounds.minZ),
        maxZ: r2(bounds.maxZ),
      },
    });
  }

  for (const placement of definition.placements) {
    const join = placement.join;
    if (!join) continue;
    const from = placed.get(placement.slug);
    const to = placed.get(join.to.slug);
    const a = from.data.doors.find((d) => d.id === join.door);
    const b = to.data.doors.find((d) => d.id === join.to.door);
    if (!a) throw new Error(`layout: ${placement.slug} has no door "${join.door}"`);
    if (!b) throw new Error(`layout: ${join.to.slug} has no door "${join.to.door}"`);
    const da = doorWorld(from.placement, a);
    const db = doorWorld(to.placement, b);
    const gap = Math.hypot(da.p[0] - db.p[0], da.p[1] - db.p[1]);
    const facing = da.n[0] * db.n[0] + da.n[1] * db.n[1];
    if (gap > 0.001) {
      throw new Error(`layout: ${placement.slug}/${a.id} and ${join.to.slug}/${b.id} are ${gap.toFixed(3)} m apart`);
    }
    if (facing > -0.999) throw new Error(`layout: ${placement.slug}/${a.id} and ${join.to.slug}/${b.id} do not face each other`);
    if (a.width !== b.width) {
      throw new Error(`layout: ${placement.slug}/${a.id} is ${a.width} m but ${join.to.slug}/${b.id} is ${b.width} m`);
    }
    links.push({
      a: { slug: placement.slug, door: a.id },
      b: { slug: join.to.slug, door: b.id },
      position: [r2((da.p[0] + db.p[0]) / 2), 0, r2((da.p[1] + db.p[1]) / 2)],
      width: a.width,
    });
  }

  return {
    schema: definition.schema,
    name: definition.name,
    description: definition.description,
    units: 'metres',
    cell: CELL,
    rotation: 'degrees clockwise when seen from above',
    bounds: {
      minX: r2(Math.min(...rooms.map((r) => r.bounds.minX))),
      maxX: r2(Math.max(...rooms.map((r) => r.bounds.maxX))),
      minZ: r2(Math.min(...rooms.map((r) => r.bounds.minZ))),
      maxZ: r2(Math.max(...rooms.map((r) => r.bounds.maxZ))),
    },
    rooms,
    links,
  };
}

const KIND_FILL = {
  stone: '#2f3743',
  wood: '#463122',
  moss: '#33442e',
  obsidian: '#191e26',
  water: '#0d5570',
  carpet: '#71202a',
  pit: '#05070b',
};
const STONE_SHADE = ['#2f3743', '#343c48', '#2b323d'];

function wrapText(text, maxChars) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    if (line && (line + ' ' + word).length > maxChars) {
      lines.push(line);
      line = word;
    } else {
      line = line ? line + ' ' + word : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function renderSampleLayoutSvg(layout, built) {
  const px = 16; // pixels per metre
  const pad = { l: 48, r: 48, t: 150, b: 128 };
  const bodyW = (layout.bounds.maxX - layout.bounds.minX) * px;
  const bodyH = (layout.bounds.maxZ - layout.bounds.minZ) * px;
  const width = Math.max(Math.round(bodyW + pad.l + pad.r), 760);
  const height = Math.round(bodyH + pad.t + pad.b);
  const ox = pad.l + (width - pad.l - pad.r - bodyW) / 2;
  const oy = pad.t;
  const X = (wx) => ox + (wx - layout.bounds.minX) * px;
  const Y = (wz) => oy + (wz - layout.bounds.minZ) * px;

  const g = [];
  g.push(`<rect width="${width}" height="${height}" fill="#0a0d13"/>`);
  g.push(
    `<text class="eyebrow" x="${pad.l}" y="42">SAMPLE LAYOUT · ${layout.rooms.length} ROOMS · ${layout.links.length} JOINTS</text>`,
  );
  g.push(`<text class="title" x="${pad.l}" y="80">${esc(layout.name)}</text>`);
  wrapText(layout.description, 96).forEach((line, i) => {
    g.push(`<text class="meta" x="${pad.l}" y="${104 + i * 16}">${esc(line)}</text>`);
  });
  g.push(`<circle cx="${width - pad.r - 5}" cy="44" r="5" fill="#6fe3a0"/>`);
  g.push(`<text class="meta" x="${width - pad.r - 18}" y="48" text-anchor="end">JOINED DOORWAYS</text>`);

  const joinedByRoom = new Map();
  for (const link of layout.links) {
    for (const end of [link.a, link.b]) {
      if (!joinedByRoom.has(end.slug)) joinedByRoom.set(end.slug, new Set());
      joinedByRoom.get(end.slug).add(end.door);
    }
  }

  layout.rooms.forEach((room, roomIndex) => {
    const { def, cells, runs, doors, disc, ringWalls } = built.get(room.slug);
    const placement = { offset: room.offset, rotation: room.rotation };
    const W = def.grid.w;
    const H = def.grid.h;
    const gridM = (gx, gz) => [(gx - W / 2) * CELL, (gz - H / 2) * CELL];
    const accent = def.accent ?? '#e0a458';
    const joined = joinedByRoom.get(room.slug) ?? new Set();

    // floors
    if (!disc) {
      for (const c of cells.values()) {
        const pts = [
          [c.x, c.z],
          [c.x + 1, c.z],
          [c.x, c.z + 1],
          [c.x + 1, c.z + 1],
        ].map(([gx, gz]) => {
          const [lx, lz] = gridM(gx, gz);
          const [wx, wz] = toWorld(placement, lx, lz);
          return [X(wx), Y(wz)];
        });
        const xs = pts.map((p) => p[0]);
        const ys = pts.map((p) => p[1]);
        const x0 = Math.min(...xs);
        const y0 = Math.min(...ys);
        const fill = c.kind === 'stone' ? STONE_SHADE[(c.x * 7 + c.z * 3) % 3] : KIND_FILL[c.kind] ?? KIND_FILL.stone;
        g.push(
          `<rect x="${r2(x0 + 0.5)}" y="${r2(y0 + 0.5)}" width="${r2(Math.max(...xs) - x0 - 1)}" height="${r2(
            Math.max(...ys) - y0 - 1,
          )}" fill="${fill}" opacity="${c.kind === 'pit' ? 1 : 0.95}"/>`,
        );
      }
    } else {
      const [lx, lz] = [(disc.cx - W / 2) * CELL, (disc.cz - H / 2) * CELL];
      const [wx, wz] = toWorld(placement, lx, lz);
      g.push(
        `<circle cx="${r2(X(wx))}" cy="${r2(Y(wz))}" r="${r2(disc.r * CELL * px)}" fill="${
          KIND_FILL[def.kind] ?? KIND_FILL.stone
        }" opacity="0.95"/>`,
      );
    }

    // walls
    for (const run of runs) {
      const [ax, az] = run.o === 'h' ? gridM(run.a, run.line) : gridM(run.line, run.a);
      const [bx, bz] = run.o === 'h' ? gridM(run.b, run.line) : gridM(run.line, run.b);
      const [wax, waz] = toWorld(placement, ax, az);
      const [wbx, wbz] = toWorld(placement, bx, bz);
      const seg = `M${r2(X(wax))} ${r2(Y(waz))} L${r2(X(wbx))} ${r2(Y(wbz))}`;
      g.push(`<path d="${seg}" fill="none" stroke="#0a0d13" stroke-width="9"/>`);
      g.push(`<path d="${seg}" fill="none" stroke="#c9d4e4" stroke-width="5"/>`);
    }
    for (const rw of ringWalls ?? []) {
      const [wx, wz] = toWorld(placement, rw.cx, rw.cz);
      const cx = X(wx);
      const cy = Y(wz);
      const rad = rw.r * px;
      if (!rw.gaps.length) {
        g.push(`<circle cx="${r2(cx)}" cy="${r2(cy)}" r="${r2(rad)}" fill="none" stroke="#0a0d13" stroke-width="9"/>`);
        g.push(`<circle cx="${r2(cx)}" cy="${r2(cy)}" r="${r2(rad)}" fill="none" stroke="#c9d4e4" stroke-width="5"/>`);
        continue;
      }
      const rotRad = (placement.rotation * Math.PI) / 180;
      const gaps = rw.gaps.map((gp) => ({ a: gp.angle + rotRad, half: gp.half })).sort((p, q) => p.a - q.a);
      for (let i = 0; i < gaps.length; i++) {
        const from = gaps[i].a + gaps[i].half;
        const next = gaps[(i + 1) % gaps.length];
        let to = next.a - next.half;
        if (i === gaps.length - 1) to += Math.PI * 2;
        const p0 = [cx + Math.cos(from) * rad, cy + Math.sin(from) * rad];
        const p1 = [cx + Math.cos(to) * rad, cy + Math.sin(to) * rad];
        const large = to - from > Math.PI ? 1 : 0;
        const d = `M${r2(p0[0])} ${r2(p0[1])} A${r2(rad)} ${r2(rad)} 0 ${large} 1 ${r2(p1[0])} ${r2(p1[1])}`;
        g.push(`<path d="${d}" fill="none" stroke="#0a0d13" stroke-width="9"/>`);
        g.push(`<path d="${d}" fill="none" stroke="#c9d4e4" stroke-width="5"/>`);
      }
    }

    // doorways
    for (const d of doors) {
      const dw = doorWorld(placement, d);
      const half = d.width / 2;
      const perp = [-dw.n[1], dw.n[0]];
      const e1 = [dw.p[0] + perp[0] * half, dw.p[1] + perp[1] * half];
      const e2 = [dw.p[0] - perp[0] * half, dw.p[1] - perp[1] * half];
      const color = joined.has(d.id) ? '#6fe3a0' : '#f0b45a';
      g.push(
        `<line x1="${r2(X(e1[0]))}" y1="${r2(Y(e1[1]))}" x2="${r2(X(e2[0]))}" y2="${r2(Y(e2[1]))}" stroke="${color}" stroke-width="${
          joined.has(d.id) ? 4.5 : 3
        }" stroke-dasharray="5 4"/>`,
      );
    }

    // spawn arrow
    const sp = def.spawn;
    const [sx, sz] = toWorld(placement, sp.x, sp.z);
    const fdeg = ((sp.facing ?? 0) * Math.PI) / 180;
    const [dx, dz] = rotate(Math.sin(fdeg), -Math.cos(fdeg), placement.rotation);
    const tip = [X(sx) + dx * 9, Y(sz) + dz * 9];
    const back = [X(sx) - dx * 3, Y(sz) - dz * 3];
    const side = [-dz * 4.2, dx * 4.2];
    g.push(
      `<path d="M${r2(tip[0])} ${r2(tip[1])} L${r2(back[0] + side[0])} ${r2(back[1] + side[1])} L${r2(back[0] - side[0])} ${r2(
        back[1] - side[1],
      )} Z" fill="#f3c076" stroke="#0a0d13" stroke-width="1"/>`,
    );

    // numbered badge in the room's top-left corner
    const bx = X(room.bounds.minX) + 18;
    const by = Y(room.bounds.minZ) + 18;
    g.push(`<circle cx="${r2(bx)}" cy="${r2(by)}" r="11" fill="#0a0d13" stroke="${accent}" stroke-width="1.6"/>`);
    g.push(
      `<text x="${r2(bx)}" y="${r2(by + 4)}" text-anchor="middle" fill="${accent}" class="badge">${roomIndex + 1}</text>`,
    );
  });

  // join markers
  for (const link of layout.links) {
    const cx = X(link.position[0]);
    const cy = Y(link.position[2]);
    g.push(`<circle cx="${r2(cx)}" cy="${r2(cy)}" r="6.5" fill="#0a0d13" stroke="#6fe3a0" stroke-width="2.4"/>`);
    g.push(`<circle cx="${r2(cx)}" cy="${r2(cy)}" r="2" fill="#6fe3a0"/>`);
  }

  // ---- footer ------------------------------------------------------------
  let lx = pad.l;
  const ly = oy + bodyH + 34;
  layout.rooms.forEach((room, i) => {
    const meta = built.get(room.slug).meta;
    const accent = built.get(room.slug).def.accent ?? '#e0a458';
    g.push(`<text class="legend" x="${lx}" y="${ly}" fill="${accent}">${i + 1}</text>`);
    const label = `${meta.name} · ${meta.footprint.width} × ${meta.footprint.depth} m`;
    g.push(`<text class="legend" x="${lx + 14}" y="${ly}">${esc(label)}</text>`);
    lx += 14 + label.length * 6.05 + 28;
  });
  g.push(
    `<text class="legend" x="${pad.l}" y="${ly + 22}">GREEN RING = JOINED DOORWAY (SAME CENTRE, OPPOSITE NORMALS) · DASHED AMBER = OPEN DOORWAY · ARROW = SPAWN</text>`,
  );

  // scale bar
  const barY = height - 30;
  const barLen = 3 * px; // 3 m
  g.push(`<line x1="${pad.l}" y1="${barY}" x2="${pad.l + barLen}" y2="${barY}" stroke="#8b97a8" stroke-width="1.5"/>`);
  for (const t of [0, 1, 2, 3]) {
    g.push(`<line x1="${pad.l + t * px}" y1="${barY - 4}" x2="${pad.l + t * px}" y2="${barY + 4}" stroke="#8b97a8" stroke-width="1.5"/>`);
    g.push(`<text class="legend" x="${pad.l + t * px}" y="${barY + 17}" text-anchor="middle">${t}</text>`);
  }
  g.push(`<text class="legend" x="${pad.l + barLen + 12}" y="${barY + 17}">M</text>`);

  // north arrow
  const nx = width - pad.r - 10;
  g.push(`<g transform="translate(${nx} ${barY - 6})">`);
  g.push(`<path d="M0 -14 L6 8 L0 3 L-6 8 Z" fill="#8b97a8"/>`);
  g.push(`<text class="legend" x="0" y="22" text-anchor="middle">N</text>`);
  g.push('</g>');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<style>
  .eyebrow{fill:#7f8b9c;font:600 10px ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:2px}
  .title{fill:#e8eef8;font:600 25px Georgia,'Times New Roman',serif}
  .meta{fill:#8b97a8;font:500 10px ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:0.6px}
  .legend{fill:#7f8b9c;font:500 9px ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:0.6px}
  .badge{font:700 11px ui-monospace,SFMono-Regular,Menlo,monospace}
</style>
${g.join('\n')}
</svg>
`;
}
