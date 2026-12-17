// Prop library: every piece of room furniture is a small set of primitives.
// Positions are world-space metres; rotations are radians about +Y.

import { CELL, rotY, ringWall, rng } from './geom.mjs';

export const PROPS = {
  pillar(b, x, z, o = {}) {
    const h = o.h ?? 3.2;
    const mat = o.mat ?? 'pillar';
    b.box('pillar.dark', x, 0.09, z, 1.04, 0.18, 1.04);
    b.box('pillar.dark', x, 0.24, z, 0.86, 0.12, 0.86);
    b.cyl(mat, x, 0.3, z, 0.33, h - 0.62, 18);
    b.box('pillar.dark', x, h - 0.32, z, 0.86, 0.14, 0.86);
    b.box('pillar.dark', x, h - 0.17, z, 1.04, 0.14, 1.04);
  },

  brazier(b, x, z, o = {}) {
    const s = o.scale ?? 1;
    b.cyl('metal.dark', x, 0, z, 0.38 * s, 0.08, 12);
    b.cyl('metal.dark', x, 0.08, z, 0.1 * s, 0.8 * s, 8);
    b.cyl('metal', x, 0.86 * s, z, 0.36 * s, 0.14, 16);
    b.cyl('metal', x, 1.0 * s, z, 0.3 * s, 0.14, 16);
    b.cyl('ember', x, 1.12 * s, z, 0.25 * s, 0.05, 12);
    b.cone('ember', x, 1.14 * s, z, 0.15 * s, 0.4 * s, 7);
  },

  crate(b, x, z, o = {}) {
    const s = o.s ?? 0.95;
    const r = o.rot ?? 0;
    const y = o.y ?? 0;
    b.box('wood', x, y + s / 2, z, s, s, s, r);
    b.box('wood.dark', x, y + s * 0.97, z, s * 1.03, 0.08, s * 1.03, r);
    b.box('wood.dark', x, y + 0.05, z, s * 1.03, 0.08, s * 1.03, r);
  },

  crateStack(b, x, z, o = {}) {
    const r = rng(o.seed ?? 7);
    const n = o.n ?? 3;
    const base = o.rot ?? 0;
    for (let i = 0; i < n; i++) {
      const a = base + r() * 0.7;
      const dx = (r() - 0.5) * 0.9;
      const dz = (r() - 0.5) * 0.9;
      const s = 0.62 + r() * 0.3;
      const [ox, oz] = rotY(dx, dz, base);
      PROPS.crate(b, x + ox, z + oz, { s, rot: a });
      if (r() > 0.55) PROPS.crate(b, x + ox * 0.6, z + oz * 0.6, { s: s * 0.8, rot: a + 0.4, y: s });
    }
  },

  barrel(b, x, z, o = {}) {
    const s = o.scale ?? 1;
    b.cyl('wood', x, 0, z, 0.33 * s, 0.92 * s, 14);
    b.cyl('metal.dark', x, 0.1 * s, z, 0.345 * s, 0.07, 14);
    b.cyl('metal.dark', x, 0.74 * s, z, 0.345 * s, 0.07, 14);
    b.cyl('wood.dark', x, 0.92 * s, z, 0.29 * s, 0.05, 14);
  },

  table(b, x, z, o = {}) {
    const w = o.w ?? 2.4, d = o.d ?? 1.1, h = o.h ?? 0.78, r = o.rot ?? 0;
    b.box('wood.light', x, h, z, w, 0.12, d, r);
    b.box('wood.dark', x, h - 0.12, z, w * 0.9, 0.06, d * 0.9, r);
    for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const [ox, oz] = rotY(lx * (w / 2 - 0.14), lz * (d / 2 - 0.14), r);
      b.box('wood.dark', x + ox, h / 2, z + oz, 0.1, h, 0.1, r);
    }
    if (o.candle) PROPS.candle(b, x, z, { y: h + 0.12 });
  },

  bench(b, x, z, o = {}) {
    const w = o.w ?? 2.2, r = o.rot ?? 0;
    b.box('wood.light', x, 0.46, z, w, 0.1, 0.42, r);
    for (const lx of [-1, 1]) {
      const [ox, oz] = rotY(lx * (w / 2 - 0.18), 0, r);
      b.box('wood.dark', x + ox, 0.21, z + oz, 0.12, 0.42, 0.36, r);
    }
  },

  stool(b, x, z) {
    b.cyl('wood.dark', x, 0, z, 0.26, 0.44, 10);
    b.cyl('wood', x, 0.44, z, 0.3, 0.08, 10);
  },

  bed(b, x, z, o = {}) {
    const w = 1.15, d = 2.3, r = o.rot ?? 0;
    b.box('wood.dark', x, 0.16, z, w, 0.32, d, r);
    b.box('cloth.blue', x, 0.37, z, w - 0.14, 0.14, d - 0.16, r);
    const [px, pz] = rotY(0, -d / 2 + 0.34, r);
    b.box('bone', x + px, 0.47, z + pz, w - 0.24, 0.12, 0.52, r);
    const [fx, fz] = rotY(0, -d / 2 + 0.76, r);
    b.box('cloth.red', x + fx, 0.45, z + fz, w - 0.14, 0.06, 0.34, r);
  },

  statue(b, x, z, o = {}) {
    const r = o.rot ?? 0;
    b.box('stone.dark', x, 0.16, z, 1.1, 0.32, 1.1, r);
    b.box('pillar.dark', x, 0.4, z, 0.9, 0.16, 0.9, r);
    b.cyl('pillar', x, 0.48, z, 0.3, 1.0, 12);
    b.box('pillar', x, 1.74, z, 0.62, 0.6, 0.44, r);
    b.cyl('pillar', x, 2.34, z, 0.19, 0.3, 12);
    const [sx, sz] = rotY(0.3, 0, r);
    b.box('gold', x + sx, 1.6, z + sz, 0.07, 1.0, 0.07, r);
    b.box('gold', x + sx, 2.12, z + sz, 0.34, 0.07, 0.07, r);
  },

  altar(b, x, z, o = {}) {
    const r = o.rot ?? 0;
    const glow = o.glow ?? 'emerald';
    b.box('stone.dark', x, 0.18, z, 1.9, 0.36, 1.2, r);
    b.box('wall', x, 0.56, z, 1.55, 0.42, 0.92, r);
    b.box('gold', x, 0.79, z, 1.62, 0.05, 0.99, r);
    b.box(glow, x, 0.84, z, 0.52, 0.06, 0.42, r);
  },

  rubble(b, x, z, o = {}) {
    const r = rng(o.seed ?? 11);
    const radius = (o.radius ?? 1.1) * CELL;
    const n = o.n ?? 10;
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * radius;
      const s = 0.22 + r() * 0.5;
      const mat = r() > 0.4 ? 'stone.dark' : 'floor.stone.b';
      b.box(mat, x + Math.cos(a) * d, s * 0.3, z + Math.sin(a) * d, s, s * 0.7, s, r() * Math.PI);
    }
  },

  crystal(b, x, z, o = {}) {
    const r = rng(o.seed ?? 5);
    const n = o.n ?? 4;
    const mat = o.mat ?? 'crystal';
    b.cyl('moss', x, 0, z, (o.r ?? 0.7) * CELL, 0.1, 12);
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2;
      const d = r() * 0.42;
      const h = 0.5 + r() * 1.0;
      b.cone(mat, x + Math.cos(a) * d, 0.08, z + Math.sin(a) * d, 0.13 + r() * 0.1, h, 6);
    }
  },

  stalagmite(b, x, z, o = {}) {
    const h = o.h ?? 1.6;
    b.cone('floor.stone.b', x, 0, z, o.r ?? 0.4, h, 7);
    b.cone('stone.dark', x, h * 0.55, z, (o.r ?? 0.4) * 0.5, h * 0.45, 6);
  },

  pool(b, x, z, o = {}) {
    const rad = (o.r ?? 2) * CELL;
    const mat = o.mat ?? 'water';
    ringWall(b, x, z, rad + 0.22, 0.28, 0.34, 'stone.dark', { segments: 56 });
    b.cyl(mat, x, -0.14, z, rad, 0.26, 56);
    if (o.ring) {
      ringWall(b, x, z, rad + 0.7, 0.06, 0.18, o.ring, { segments: 64, y0: 0.01 });
    }
  },

  ring(b, x, z, o = {}) {
    ringWall(b, x, z, (o.r ?? 2.6) * CELL, o.h ?? 0.32, o.thick ?? 0.42, o.mat ?? 'pillar', {
      segments: o.segments ?? 64,
    });
  },

  glowRing(b, x, z, o = {}) {
    ringWall(b, x, z, (o.r ?? 2.9) * CELL, 0.05, 0.14, o.mat ?? 'emerald', {
      segments: o.segments ?? 64,
      y0: o.y0 ?? 0.01,
    });
  },

  grate(b, x, z, o = {}) {
    const rad = (o.r ?? 0.95) * CELL;
    b.cyl('metal.dark', x, -0.02, z, rad, 0.1, 32);
    for (let i = -2; i <= 2; i++) {
      b.box('metal', x, 0.07, z + i * (rad * 0.38), rad * 1.7, 0.05, 0.07);
    }
    for (let i = -2; i <= 2; i++) {
      b.box('metal', x + i * (rad * 0.38), 0.08, z, 0.07, 0.05, rad * 1.7);
    }
  },

  stairs(b, x, z, o = {}) {
    const dir = o.dir ?? 'N';
    const width = (o.width ?? 3) * 0.75 * CELL;
    const steps = o.steps ?? 5;
    const rise = o.rise ?? 0.16;
    const run = o.run ?? 0.55;
    const mat = o.mat ?? 'floor.stone.c';
    const v = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[dir];
    const horizontal = dir === 'E' || dir === 'W';
    const sx = horizontal ? run : width;
    const sz = horizontal ? width : run;
    for (let i = 0; i < steps; i++) {
      const dist = (i + 0.5) * run;
      const top = (i + 1) * rise;
      b.box(mat, x + v[0] * dist, top / 2, z + v[1] * dist, sx, top, sz, 0);
      b.box('wall.trim', x + v[0] * dist, top + 0.01, z + v[1] * dist, sx * 0.12, 0.03, sz, 0);
    }
  },

  dais(b, x, z, o = {}) {
    const r = (o.r ?? 4) * CELL;
    b.cyl(o.mat ?? 'floor.obsidian', x, -0.02, z, r, o.h ?? 0.22, o.segments ?? 64);
    if (o.trim) {
      ringWall(b, x, z, r - 0.12, 0.05, 0.18, o.trim, { segments: 64, y0: (o.h ?? 0.22) - 0.04 });
    }
  },

  stars(b, x, z, o = {}) {
    const r = rng(o.seed ?? 3);
    const mat = o.mat ?? 'star';
    const n = o.n ?? 14;
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2;
      const d = 0.8 + r() * (o.radius ?? 3.2) * CELL;
      const s = 0.09 + r() * 0.1;
      b.cyl(mat, x + Math.cos(a) * d, 0.2, z + Math.sin(a) * d, s, 0.03, 8);
    }
  },

  candle(b, x, z, o = {}) {
    const y = o.y ?? 0;
    b.cyl('bone', x, y, z, 0.055, 0.24, 8);
    b.cone('ember', x, y + 0.24, z, 0.05, 0.14, 6);
  },

  lantern(b, x, z, o = {}) {
    const y = o.y ?? 2.2;
    b.box('metal.dark', x, y, z, 0.34, 0.06, 0.34);
    b.box('ember', x, y + 0.18, z, 0.26, 0.34, 0.26);
    b.box('metal.dark', x, y + 0.38, z, 0.34, 0.06, 0.34);
    b.box('metal.dark', x, y + 0.42, z, 0.04, 0.6, 0.04);
  },

  tapestry(b, x, z, o = {}) {
    const r = o.rot ?? 0;
    b.box('cloth.red', x, 1.85, z, 0.06, 1.9, 1.15, r);
    b.box('gold', x, 2.84, z, 0.1, 0.08, 1.25, r);
    b.box('gold', x, 2.2, z, 0.08, 0.1, 0.9, r);
  },

  sacks(b, x, z, o = {}) {
    const r = rng(o.seed ?? 21);
    for (let i = 0; i < (o.n ?? 3); i++) {
      const a = r() * Math.PI * 2;
      const d = r() * 0.7;
      b.cyl('bone', x + Math.cos(a) * d, 0, z + Math.sin(a) * d, 0.24, 0.46 + r() * 0.2, 9);
    }
  },

  banner(b, x, z, o = {}) {
    const r = o.rot ?? 0;
    b.box('cloth.blue', x, 1.7, z, 0.05, 2.0, 1.0, r);
    b.box('gold', x, 2.72, z, 0.09, 0.08, 1.1, r);
  },

  block(b, x, z, o = {}) {
    const s = o.s ?? 1.2, h = o.h ?? 0.55, d = o.d ?? 1;
    b.box(o.mat ?? 'floor.stone.b', x, h / 2, z, s, h, s * d, o.rot ?? 0);
    b.box('stone.dark', x, h + 0.01, z, s * 0.92, 0.06, s * d * 0.92, o.rot ?? 0);
  },

  arch(b, x, z, o = {}) {
    const w = o.w ?? 2.8;
    const h = o.h ?? 2.6;
    const r = o.rot ?? 0;
    const half = w / 2;
    const [lx, lz] = rotY(-half, 0, r);
    const [rx, rz] = rotY(half, 0, r);
    b.box('wall', x + lx, h / 2, z + lz, 0.36, h, 0.52, r);
    b.box('wall', x + rx, h / 2, z + rz, 0.36, h, 0.52, r);
    for (let i = 0; i < 3; i++) {
      b.box('wall', x, h + 0.09 + i * 0.14, z, w - 0.5 - i * 0.55, 0.14, 0.46, r);
    }
    b.box('wall.trim', x, h + 0.48, z, w + 0.2, 0.2, 0.56, r);
    if (o.glow) b.box(o.glow, x, h - 0.06, z, w - 0.9, 0.1, 0.4, r);
  },

  chain(b, x, z, o = {}) {
    const h = o.h ?? 2.6;
    for (let i = 0; i < Math.floor(h / 0.22); i++) {
      b.box('metal.dark', x, 0.1 + i * 0.22, z, 0.06, 0.16, 0.06, i % 2 ? 0.5 : 0);
    }
  },
};
