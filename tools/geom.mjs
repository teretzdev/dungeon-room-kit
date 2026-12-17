// Geometry primitives, palette and low-level mesh builder.
// All room geometry is authored in a 1.5 m grid and built as flat-shaded triangles,
// so the exported glTF/OBJ needs no textures and imports cleanly anywhere.

export const CELL = 1.5;      // metres per grid square
export const WALL_H = 3.0;    // wall height
export const WALL_T = 0.32;   // wall thickness
export const FLOOR_T = 0.3;   // floor slab thickness

export function rotY(x, z, a) {
  const c = Math.cos(a), s = Math.sin(a);
  return [x * c + z * s, -x * s + z * c];
}

function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function hexToLinear(hex) {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  return [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b)];
}

// key -> material. `emissive` + `strength` become a glTF emissive material.
export const MATERIALS = {
  'floor.stone.a': { hex: '#4a505a', rough: 0.95, metal: 0.03 },
  'floor.stone.b': { hex: '#434952', rough: 0.95, metal: 0.03 },
  'floor.stone.c': { hex: '#525863', rough: 0.9, metal: 0.04 },
  'floor.wood': { hex: '#4e3520', rough: 0.86 },
  'floor.moss': { hex: '#36452f', rough: 0.98 },
  'floor.obsidian': { hex: '#191d25', rough: 0.32, metal: 0.22 },
  'floor.carpet': { hex: '#75202a', rough: 1 },
  water: { hex: '#06303f', emissive: '#20b6da', strength: 0.3, rough: 0.1, metal: 0.1 },
  pit: { hex: '#05070b', rough: 1 },
  'stone.dark': { hex: '#232830', rough: 0.96 },
  wall: { hex: '#5d6370', rough: 0.92 },
  'wall.trim': { hex: '#333841', rough: 0.9 },
  'wall.dark': { hex: '#20242b', rough: 0.95 },
  pillar: { hex: '#6e7581', rough: 0.85 },
  'pillar.dark': { hex: '#3f444d', rough: 0.9 },
  wood: { hex: '#6a4a2c', rough: 0.85 },
  'wood.dark': { hex: '#3a2817', rough: 0.9 },
  'wood.light': { hex: '#8a6338', rough: 0.8 },
  metal: { hex: '#5c636d', rough: 0.45, metal: 0.8 },
  'metal.dark': { hex: '#2b3037', rough: 0.5, metal: 0.7 },
  gold: { hex: '#b8902f', rough: 0.3, metal: 0.9 },
  ember: { hex: '#ff8b3d', emissive: '#ff5d10', strength: 1.1, rough: 0.6 },
  emerald: { hex: '#23c47a', emissive: '#1fbf74', strength: 0.5, rough: 0.2 },
  cyan: { hex: '#3fc8e8', emissive: '#2fd8ff', strength: 0.7, rough: 0.2 },
  crystal: { hex: '#4de2a0', emissive: '#2fd98a', strength: 0.62, rough: 0.15, metal: 0.1 },
  moss: { hex: '#4c6a3d', rough: 1 },
  bone: { hex: '#c7c0ac', rough: 0.8 },
  'cloth.red': { hex: '#8c2430', rough: 1 },
  'cloth.blue': { hex: '#2b4a6b', rough: 1 },
  star: { hex: '#dfe8ff', emissive: '#cfe0ff', strength: 0.7, rough: 0.3 },
};

export class Builder {
  constructor() {
    this.map = new Map();
  }

  bucket(mat) {
    if (!MATERIALS[mat]) throw new Error(`Unknown material "${mat}"`);
    let g = this.map.get(mat);
    if (!g) {
      g = { p: [], n: [], i: [] };
      this.map.set(mat, g);
    }
    return g;
  }

  tri(mat, a, b, c, n) {
    const g = this.bucket(mat);
    const base = g.p.length / 3;
    g.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let k = 0; k < 3; k++) g.n.push(n[0], n[1], n[2]);
    g.i.push(base, base + 1, base + 2);
  }

  quad(mat, a, b, c, d, n) {
    this.tri(mat, a, b, c, n);
    this.tri(mat, a, c, d, n);
  }

  box(mat, cx, cy, cz, sx, sy, sz, ry = 0) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const P = (dx, dy, dz) => {
      const [rx, rz] = rotY(dx * hx, dz * hz, ry);
      return [cx + rx, cy + dy * hy, cz + rz];
    };
    const N = (dx, dz) => {
      const [rx, rz] = rotY(dx, dz, ry);
      return [rx, 0, rz];
    };
    this.quad(mat, P(1, -1, 1), P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), N(1, 0));
    this.quad(mat, P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1), N(-1, 0));
    this.quad(mat, P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1), [0, 1, 0]);
    this.quad(mat, P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1), [0, -1, 0]);
    this.quad(mat, P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), N(0, 1));
    this.quad(mat, P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1), N(0, -1));
  }

  cyl(mat, cx, y0, cz, r, h, seg = 16) {
    const y1 = y0 + h;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2;
      const a1 = ((i + 1) / seg) * Math.PI * 2;
      const x0 = cx + Math.cos(a0) * r, z0 = cz + Math.sin(a0) * r;
      const x1 = cx + Math.cos(a1) * r, z1 = cz + Math.sin(a1) * r;
      const n0 = [Math.cos(a0), 0, Math.sin(a0)];
      const n1 = [Math.cos(a1), 0, Math.sin(a1)];
      const p0b = [x0, y0, z0], p0t = [x0, y1, z0];
      const p1b = [x1, y0, z1], p1t = [x1, y1, z1];
      const g = this.bucket(mat);
      const base = g.p.length / 3;
      g.p.push(...p0b, ...p0t, ...p1t, ...p1b);
      g.n.push(...n0, ...n0, ...n1, ...n1);
      g.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
      // caps
      this.tri(mat, [cx, y1, cz], p1t, p0t, [0, 1, 0]);
      this.tri(mat, [cx, y0, cz], p0b, p1b, [0, -1, 0]);
    }
  }

  cone(mat, cx, y0, cz, r, h, seg = 8) {
    const apex = [cx, y0 + h, cz];
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2;
      const a1 = ((i + 1) / seg) * Math.PI * 2;
      const p0 = [cx + Math.cos(a0) * r, y0, cz + Math.sin(a0) * r];
      const p1 = [cx + Math.cos(a1) * r, y0, cz + Math.sin(a1) * r];
      const am = (a0 + a1) / 2;
      // 45-degree slope normal: horizontal and vertical parts are both 1/sqrt(2).
      const k = Math.SQRT1_2;
      const n = [Math.cos(am) * k, k, Math.sin(am) * k];
      this.tri(mat, p0, p1, apex, n);
      this.tri(mat, [cx, y0, cz], p1, p0, [0, -1, 0]);
    }
  }

  stats() {
    let tris = 0, verts = 0;
    for (const g of this.map.values()) {
      tris += g.i.length / 3;
      verts += g.p.length / 3;
    }
    return { triangles: tris, vertices: verts, materials: this.map.size };
  }
}

// A continuous ring wall around a circle, optionally with door gaps.
// Built as an arc shell (outer face, inner face, top) so there are no slats or seams.
export function ringWall(b, cx, cz, r, h, thick, mat, opts = {}) {
  const seg = opts.segments ?? Math.max(32, Math.round((2 * Math.PI * r) / 0.55));
  const y0 = opts.y0 ?? 0;
  const y1 = y0 + h;
  const gaps = opts.gaps ?? [];
  const ro = r + thick / 2;
  const ri = r - thick / 2;
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2;
    const a1 = ((i + 1) / seg) * Math.PI * 2;
    const am = (a0 + a1) / 2;
    if (gaps.some((g) => Math.abs(angDiff(am, g.angle)) <= g.half)) continue;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    b.quad(mat,
      [cx + c0 * ro, y0, cz + s0 * ro],
      [cx + c0 * ro, y1, cz + s0 * ro],
      [cx + c1 * ro, y1, cz + s1 * ro],
      [cx + c1 * ro, y0, cz + s1 * ro],
      [Math.cos(am), 0, Math.sin(am)]);
    b.quad(mat,
      [cx + c1 * ri, y0, cz + s1 * ri],
      [cx + c1 * ri, y1, cz + s1 * ri],
      [cx + c0 * ri, y1, cz + s0 * ri],
      [cx + c0 * ri, y0, cz + s0 * ri],
      [-Math.cos(am), 0, -Math.sin(am)]);
    b.quad(mat,
      [cx + c0 * ri, y1, cz + s0 * ri],
      [cx + c1 * ri, y1, cz + s1 * ri],
      [cx + c1 * ro, y1, cz + s1 * ro],
      [cx + c0 * ro, y1, cz + s0 * ro],
      [0, 1, 0]);
  }
}

export function angDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
