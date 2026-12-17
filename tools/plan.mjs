// Top-down blueprint renderer. Emits a self-contained SVG per room.
import { CELL } from './geom.mjs';

const S = 30; // px per grid square
const PAD = { l: 36, r: 36, t: 118, b: 104 };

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

const r2 = (n) => Math.round(n * 100) / 100;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function propIcon(type, px, py, opts = {}, accent = '#e0a458') {
  const c = '#0a0d13';
  const circle = (r, fill, extra = '') =>
    `<circle cx="${r2(px)}" cy="${r2(py)}" r="${r2(r)}" fill="${fill}" ${extra}/>`;
  const dot = (dx, dy, r, fill, extra = '') =>
    `<circle cx="${r2(px + dx)}" cy="${r2(py + dy)}" r="${r2(r)}" fill="${fill}" ${extra}/>`;
  const ring = (r, stroke, w = 2.4, extra = '') =>
    `<circle cx="${r2(px)}" cy="${r2(py)}" r="${r2(r)}" fill="none" stroke="${stroke}" stroke-width="${w}" ${extra}/>`;

  switch (type) {
    case 'pillar':
      return circle(5, '#9aa3b1', `stroke="${c}" stroke-width="1.2"`);
    case 'brazier':
    case 'candle':
    case 'lantern':
      return `${circle(7.5, '#ff9a4a', 'opacity="0.16"')}${circle(3, '#ffb066', `stroke="${c}" stroke-width="1"`)}`;
    case 'crate':
    case 'crateStack':
    case 'barrel':
    case 'sacks': {
      const s = type === 'barrel' ? 4 : 4.5;
      return `<rect x="${r2(px - s)}" y="${r2(py - s)}" width="${s * 2}" height="${s * 2}" fill="#8a6338" stroke="${c}" stroke-width="1.2"/><path d="M${r2(px - s)} ${r2(py - s)} L${r2(px + s)} ${r2(py + s)} M${r2(px + s)} ${r2(py - s)} L${r2(px - s)} ${r2(py + s)}" stroke="#3a2817" stroke-width="1"/>`;
    }
    case 'table':
    case 'bench':
    case 'stool': {
      const w = (opts.w ?? 2.4) * S;
      const d = (type === 'bench' ? 0.42 : type === 'stool' ? 0.6 : (opts.d ?? 1.1)) * S;
      return `<rect x="${r2(px - w / 2)}" y="${r2(py - d / 2)}" width="${r2(w)}" height="${r2(d)}" rx="2" fill="#7d5734" stroke="${c}" stroke-width="1.2"/>`;
    }
    case 'bed':
      return `<rect x="${r2(px - 8)}" y="${r2(py - 15)}" width="16" height="30" rx="2" fill="#33506f" stroke="${c}" stroke-width="1.2"/><path d="M${r2(px - 8)} ${r2(py - 7)} H${r2(px + 8)}" stroke="#c7c0ac" stroke-width="1.4"/>`;
    case 'statue':
      return `<path d="M${r2(px)} ${r2(py - 7)} L${r2(px + 6)} ${r2(py)} L${r2(px)} ${r2(py + 7)} L${r2(px - 6)} ${r2(py)} Z" fill="#b9c2d0" stroke="${c}" stroke-width="1.1"/>`;
    case 'altar':
      return `<rect x="${r2(px - 13)}" y="${r2(py - 8)}" width="26" height="16" rx="2" fill="#4a525e" stroke="${accent}" stroke-width="1.6"/>`;
    case 'dais':
    case 'ring':
    case 'glowRing':
      return ring((opts.r ?? 2.5) * S, type === 'glowRing' ? accent : '#c9d4e4', type === 'glowRing' ? 1.6 : 2.6);
    case 'pool':
      return `${circle((opts.r ?? 2) * S, type === 'pool' && opts.mat === 'pit' ? '#05070b' : '#12718f', 'opacity="0.85"')}${ring((opts.r ?? 2) * S, '#8fa6b8', 1.4)}`;
    case 'grate':
      return `${circle(9, '#22272e', 'stroke="#5c636d" stroke-width="1.5"')}<path d="M${r2(px - 7)} ${r2(py)} H${r2(px + 7)} M${r2(px)} ${r2(py - 7)} V${r2(py + 7)}" stroke="#78808c" stroke-width="1.2"/>`;
    case 'stairs':
      return `<path d="M${r2(px - 10)} ${r2(py - 6)} H${r2(px + 10)} M${r2(px - 10)} ${r2(py)} H${r2(px + 10)} M${r2(px - 10)} ${r2(py + 6)} H${r2(px + 10)}" stroke="#8b93a1" stroke-width="2"/>`;
    case 'crystal':
      return `<path d="M${r2(px)} ${r2(py - 8)} L${r2(px + 5)} ${r2(py)} L${r2(px)} ${r2(py + 8)} L${r2(px - 5)} ${r2(py)} Z" fill="#3fd99a" stroke="${c}" stroke-width="1" opacity="0.9"/>`;
    case 'stalagmite':
      return `<path d="M${r2(px)} ${r2(py - 7)} L${r2(px + 5)} ${r2(py + 5)} L${r2(px - 5)} ${r2(py + 5)} Z" fill="#59616d" stroke="${c}" stroke-width="1"/>`;
    case 'rubble':
      return `${circle(4, '#4a525e')}${dot(6, 3, 3, '#5a6270')}${dot(-5, 4, 2.4, '#3f4650')}`;
    case 'stars':
      return [0, 1, 2, 3].map((i) => dot(-10 + i * 7, -6 + (i % 2) * 9, 1.6, '#dfe8ff')).join('');
    case 'tapestry':
    case 'banner':
      return `<rect x="${r2(px - 9)}" y="${r2(py - 4)}" width="18" height="8" rx="1" fill="${type === 'banner' ? '#2b4a6b' : '#8c2430'}" stroke="${c}" stroke-width="1"/>`;
    case 'chain':
      return `<path d="M${r2(px)} ${r2(py - 8)} V${r2(py + 8)}" stroke="#8b93a1" stroke-width="2" stroke-dasharray="2 3"/>`;
    case 'arch':
      return `<path d="M${r2(px - 9)} ${r2(py + 6)} V${r2(py)} A9 9 0 0 1 ${r2(px + 9)} ${r2(py)} V${r2(py + 6)}" fill="none" stroke="#c9d4e4" stroke-width="2.4"/>`;
    case 'block':
      return `<rect x="${r2(px - 7)}" y="${r2(py - 4.5)}" width="14" height="9" rx="1" transform="rotate(-12 ${r2(px)} ${r2(py)})" fill="#59616d" stroke="#0a0d13" stroke-width="1"/>`;
    default:
      return circle(3.5, '#9aa3b1');
  }
}

export function renderPlan(def, ctx) {
  const { index, total, cells, runs, doors, disc, ringWalls } = ctx;
  const W = def.grid.w;
  const H = def.grid.h;
  const width = Math.max(W * S + PAD.l + PAD.r, 520);
  const height = H * S + PAD.t + PAD.b;
  const ox = (width - W * S) / 2;
  const oy = PAD.t;
  const accent = def.accent ?? '#e0a458';
  const area = r2(ctx.cells.size * CELL * CELL);

  const g = [];
  g.push(`<rect width="${width}" height="${height}" fill="#0a0d13"/>`);
  // header
  g.push(`<text class="eyebrow" x="${PAD.l}" y="40">ROOM ${String(index).padStart(2, '0')} / ${String(total).padStart(2, '0')} · ${esc(def.category.toUpperCase())}</text>`);
  g.push(`<text class="title" x="${PAD.l}" y="76">${esc(def.name)}</text>`);
  g.push(`<text class="meta" x="${PAD.l}" y="98">GRID ${W} × ${H} · 1 SQ = ${CELL} M · ${area} M² · ${doors.length} ${doors.length === 1 ? 'DOOR' : 'DOORS'} · ${ctx.cells.size} SQUARES</text>`);
  g.push(`<circle cx="${width - PAD.r - 5}" cy="46" r="5" fill="${accent}"/>`);
  g.push(`<text class="meta" x="${width - PAD.r - 18}" y="50" text-anchor="end">${def.shape?.type === 'disc' ? 'ROUND' : 'RECTILINEAR'}</text>`);

  g.push(`<g transform="translate(${ox} ${oy})">`);

  // grid
  for (let x = 0; x <= W; x++) {
    g.push(`<line x1="${x * S}" y1="0" x2="${x * S}" y2="${H * S}" class="grid"/>`);
  }
  for (let z = 0; z <= H; z++) {
    g.push(`<line x1="0" y1="${z * S}" x2="${W * S}" y2="${z * S}" class="grid"/>`);
  }

  // floors
  for (const c of cells.values()) {
    const fill =
      c.kind === 'stone' ? STONE_SHADE[(c.x * 7 + c.z * 3) % 3] : KIND_FILL[c.kind] ?? KIND_FILL.stone;
    const opacity = c.kind === 'pit' ? 1 : 0.92;
    g.push(
      `<rect class="floor" x="${c.x * S + 1}" y="${c.z * S + 1}" width="${S - 2}" height="${S - 2}" rx="1.5" fill="${fill}" opacity="${opacity}"/>`,
    );
  }
  if (disc) {
    const cx = disc.cx * S;
    const cz = disc.cz * S;
    g.push(`<circle cx="${r2(cx)}" cy="${r2(cz)}" r="${r2(disc.r * S)}" fill="${KIND_FILL[def.kind] ?? KIND_FILL.stone}" opacity="0.95"/>`);
    g.push(`<circle cx="${r2(cx)}" cy="${r2(cz)}" r="${r2(disc.r * S - 5)}" fill="none" stroke="#1a212c" stroke-width="1.5"/>`);
  }

  // walls
  const wallPath = [];
  for (const run of runs) {
    if (run.o === 'h') {
      wallPath.push(`M${run.a * S} ${run.line * S} H${run.b * S}`);
    } else {
      wallPath.push(`M${run.line * S} ${run.a * S} V${run.b * S}`);
    }
  }
  if (disc) {
    const cx = disc.cx * S;
    const cz = disc.cz * S;
    const radius = disc.r * S;
    const gaps = (def.ringGaps ?? [])
      .map((gap) => ({
        a: (gap.angleDeg * Math.PI) / 180,
        half: gap.width / 2 / disc.r,
      }))
      .sort((p, q) => p.a - q.a);
    if (!gaps.length) {
      g.push(`<circle cx="${r2(cx)}" cy="${r2(cz)}" r="${r2(radius)}" fill="none" class="wallShadow" stroke-width="11"/>`);
      wallPath.push(`__circle__${r2(cx)},${r2(cz)},${r2(radius)}`);
    } else {
      for (let i = 0; i < gaps.length; i++) {
        const from = gaps[i].a + gaps[i].half;
        const next = gaps[(i + 1) % gaps.length];
        let to = next.a - next.half;
        if (i === gaps.length - 1) to += Math.PI * 2;
        const p0 = [cx + Math.cos(from) * radius, cz + Math.sin(from) * radius];
        const p1 = [cx + Math.cos(to) * radius, cz + Math.sin(to) * radius];
        const large = to - from > Math.PI ? 1 : 0;
        wallPath.push(`M${r2(p0[0])} ${r2(p0[1])} A${r2(radius)} ${r2(radius)} 0 ${large} 1 ${r2(p1[0])} ${r2(p1[1])}`);
      }
    }
  }
  for (const p of wallPath) {
    if (p.startsWith('__circle__')) {
      const [, rest] = p.split('__circle__');
      const [cx, cz, radius] = rest.split(',');
      g.push(`<circle cx="${cx}" cy="${cz}" r="${radius}" fill="none" stroke="#0a0d13" stroke-width="11"/>`);
      g.push(`<circle cx="${cx}" cy="${cz}" r="${radius}" fill="none" class="wall" stroke-width="6.5"/>`);
    } else {
      g.push(`<path d="${p}" fill="none" stroke="#0a0d13" stroke-width="11" stroke-linecap="butt"/>`);
    }
  }
  for (const p of wallPath.filter((p) => !p.startsWith('__circle__'))) {
    g.push(`<path d="${p}" fill="none" class="wall" stroke-width="6.5" stroke-linecap="butt"/>`);
  }

  // doors
  for (const d of doors) {
    const px = (d.position[0] / CELL) * S + (W * S) / 2;
    const pz = (d.position[2] / CELL) * S + (H * S) / 2;
    const halfPx = (d.width / CELL / 2) * S;
    const horizontal = d.normal[2] !== 0;
    const x1 = horizontal ? px - halfPx : px;
    const y1 = horizontal ? pz : pz - halfPx;
    const x2 = horizontal ? px + halfPx : px;
    const y2 = horizontal ? pz : pz + halfPx;
    g.push(`<line x1="${r2(x1)}" y1="${r2(y1)}" x2="${r2(x2)}" y2="${r2(y2)}" stroke="#f0b45a" stroke-width="3" stroke-dasharray="5 5" opacity="0.9"/>`);
    const nx = d.normal[0];
    const nz = d.normal[2];
    g.push(`<line x1="${r2(x1 - nz * 5)}" y1="${r2(y1 - nx * 5)}" x2="${r2(x1 + nz * 5)}" y2="${r2(y1 + nx * 5)}" stroke="#f0b45a" stroke-width="2.5"/>`);
    g.push(`<line x1="${r2(x2 - nz * 5)}" y1="${r2(y2 - nx * 5)}" x2="${r2(x2 + nz * 5)}" y2="${r2(y2 + nx * 5)}" stroke="#f0b45a" stroke-width="2.5"/>`);
  }

  // props
  for (const [type, gx, gz, opts] of def.props ?? []) {
    g.push(propIcon(type, gx * S, gz * S, opts ?? {}, accent));
  }

  // spawn marker
  const sx = def.spawn.x * S;
  const sz = def.spawn.z * S;
  const rot = def.spawn.facing ?? 0;
  g.push(`<g transform="translate(${r2(sx)} ${r2(sz)}) rotate(${rot})">`);
  g.push(`<circle r="12" fill="#e0a458" opacity="0.16"/>`);
  g.push(`<path d="M0 -10 L7 5 L0 1.5 L-7 5 Z" fill="#f3c076" stroke="#0a0d13" stroke-width="1.2"/>`);
  g.push('</g>');

  g.push('</g>'); // body

  // ---- footer ------------------------------------------------------------
  const kinds = new Set([...cells.values()].map((c) => c.kind));
  if (disc && def.kind) kinds.add(def.kind);
  const legend = [...kinds].map((k) => ({
    label: k.toUpperCase(),
    fill: KIND_FILL[k] ?? KIND_FILL.stone,
  }));
  let lx = PAD.l;
  const ly = height - 82;
  for (const item of legend) {
    g.push(`<rect x="${lx}" y="${ly - 9}" width="12" height="12" rx="2" fill="${item.fill}" stroke="#39424f"/>`);
    g.push(`<text class="legend" x="${lx + 18}" y="${ly + 1}">${item.label}</text>`);
    lx += 24 + item.label.length * 6.2;
  }
  g.push(`<text class="legend" x="${PAD.l}" y="${height - 58}">DASHED AMBER = DOORWAY · ARROW = SPAWN · WALLS 3 M</text>`);

  // scale bar
  const barY = height - 34;
  const barLen = 2 * S;
  g.push(`<line x1="${PAD.l}" y1="${barY}" x2="${PAD.l + barLen}" y2="${barY}" stroke="#8b97a8" stroke-width="1.5"/>`);
  for (const t of [0, 1, 2]) {
    g.push(`<line x1="${PAD.l + t * S}" y1="${barY - 4}" x2="${PAD.l + t * S}" y2="${barY + 4}" stroke="#8b97a8" stroke-width="1.5"/>`);
    g.push(`<text class="legend" x="${PAD.l + t * S}" y="${barY + 18}" text-anchor="middle">${(t * CELL).toFixed(1)}</text>`);
  }
  g.push(`<text class="legend" x="${PAD.l + barLen + 14}" y="${barY + 18}">M</text>`);

  // north arrow
  const nx2 = width - PAD.r - 12;
  g.push(`<g transform="translate(${nx2} ${barY - 16})">`);
  g.push(`<path d="M0 -14 L6 8 L0 3 L-6 8 Z" fill="#8b97a8"/>`);
  g.push(`<text class="legend" x="0" y="22" text-anchor="middle">N</text>`);
  g.push('</g>');


  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<style>
  .grid{stroke:#19202b;stroke-width:1}
  .floor{stroke:#0a0d13;stroke-width:1}
  .wall{stroke:#c9d4e4;stroke-linecap:butt}
  .eyebrow{fill:#7f8b9c;font:600 10px ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:2px}
  .title{fill:#e8eef8;font:600 25px Georgia,'Times New Roman',serif}
  .meta{fill:#8b97a8;font:500 10px ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:1.1px}
  .legend{fill:#7f8b9c;font:500 9px ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:0.8px}
</style>
${g.join('\n')}
</svg>
`;
}
