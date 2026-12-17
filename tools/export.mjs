// Minimal, dependency-free glTF 2.0 (.glb) and Wavefront (.obj/.mtl) writers.
// Flat-shaded triangles only, no textures, so the result imports anywhere.

import fs from 'node:fs';
import path from 'node:path';
import { MATERIALS, hexToLinear } from './geom.mjs';

const pad4 = (n) => (4 - (n % 4)) % 4;

function gltfMaterial(key, m) {
  const base = hexToLinear(m.hex);
  const mat = {
    name: key,
    pbrMetallicRoughness: {
      baseColorFactor: [...base, 1],
      metallicFactor: m.metal ?? 0,
      roughnessFactor: m.rough ?? 0.9,
    },
    doubleSided: false,
  };
  if (m.emissive) {
    mat.emissiveFactor = hexToLinear(m.emissive);
    if ((m.strength ?? 1) > 1) {
      mat.extensions = { KHR_materials_emissive_strength: { emissiveStrength: m.strength } };
    }
  }
  return mat;
}

export function writeGLB(builder, file, name) {
  const parts = [];
  let binLen = 0;
  const bufferViews = [];
  const accessors = [];
  const materials = [];
  const primitives = [];
  const matIds = new Map();
  let usesEmissiveStrength = false;

  const pushView = (buf, target) => {
    const byteOffset = binLen;
    parts.push(buf);
    binLen += buf.length;
    const p = pad4(binLen);
    if (p) {
      parts.push(Buffer.alloc(p));
      binLen += p;
    }
    bufferViews.push({ buffer: 0, byteOffset, byteLength: buf.length, target });
    return bufferViews.length - 1;
  };

  for (const [key, g] of builder.map) {
    if (!g.i.length) continue;
    const pos = new Float32Array(g.p);
    // glTF requires unit-length normals, so normalise before writing.
    const nrm = new Float32Array(g.n.length);
    for (let i = 0; i < g.n.length; i += 3) {
      const len = Math.hypot(g.n[i], g.n[i + 1], g.n[i + 2]) || 1;
      nrm[i] = g.n[i] / len;
      nrm[i + 1] = g.n[i + 1] / len;
      nrm[i + 2] = g.n[i + 2] / len;
    }
    const idx = new Uint32Array(g.i);

    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        if (pos[i + k] < min[k]) min[k] = pos[i + k];
        if (pos[i + k] > max[k]) max[k] = pos[i + k];
      }
    }

    const pa = accessors.push({
      bufferView: pushView(Buffer.from(pos.buffer, pos.byteOffset, pos.byteLength), 34962),
      componentType: 5126,
      count: pos.length / 3,
      type: 'VEC3',
      min,
      max,
    }) - 1;
    const na = accessors.push({
      bufferView: pushView(Buffer.from(nrm.buffer, nrm.byteOffset, nrm.byteLength), 34962),
      componentType: 5126,
      count: nrm.length / 3,
      type: 'VEC3',
    }) - 1;
    const ia = accessors.push({
      bufferView: pushView(Buffer.from(idx.buffer, idx.byteOffset, idx.byteLength), 34963),
      componentType: 5125,
      count: idx.length,
      type: 'SCALAR',
    }) - 1;

    let mi = matIds.get(key);
    if (mi === undefined) {
      const m = MATERIALS[key];
      if (!m) throw new Error(`Unknown material "${key}"`);
      const gm = gltfMaterial(key, m);
      if (gm.extensions) usesEmissiveStrength = true;
      mi = materials.push(gm) - 1;
      matIds.set(key, mi);
    }

    primitives.push({
      attributes: { POSITION: pa, NORMAL: na },
      indices: ia,
      material: mi,
      mode: 4,
    });
  }

  const gltf = {
    asset: { version: '2.0', generator: 'Dungeon Archive Room Kit' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name }],
    meshes: [{ name, primitives }],
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: binLen }],
  };
  if (usesEmissiveStrength) gltf.extensionsUsed = ['KHR_materials_emissive_strength'];

  let json = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = pad4(json.length);
  if (jsonPad) json = Buffer.concat([json, Buffer.alloc(jsonPad, 0x20)]);

  const bin = Buffer.concat(parts);
  const total = 12 + 8 + json.length + 8 + bin.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(total, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(json.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4);

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(bin.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);

  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.concat([header, jsonHeader, json, binHeader, bin]));
  return { bytes: total, triangles: builder.stats().triangles };
}

export function writeOBJ(builder, objFile, mtlFile, name) {
  const lines = [`# ${name} — Dungeon Archive Room Kit`, '# 1 unit = 1 metre, floor plane at y = 0', ''];
  const mtl = ['# Dungeon Archive Room Kit materials', ''];
  let vOffset = 1;
  let nOffset = 1;

  const mats = [...builder.map.keys()].filter((k) => builder.map.get(k).i.length);
  for (const key of mats) {
    const m = MATERIALS[key];
    const [r, g, b] = hexToLinear(m.hex).map((c) => Math.pow(c, 1 / 2.2).toFixed(3));
    const [er, eg, eb] = m.emissive ? hexToLinear(m.emissive).map((c) => Math.pow(c, 1 / 2.2).toFixed(3)) : [0, 0, 0];
    mtl.push(`newmtl ${key}`);
    mtl.push(`Kd ${r} ${g} ${b}`);
    mtl.push(`Ka 0 0 0`);
    mtl.push(`Ks ${(m.metal ?? 0).toFixed(3)} ${(m.metal ?? 0).toFixed(3)} ${(m.metal ?? 0).toFixed(3)}`);
    mtl.push(`Ns ${Math.round((1 - (m.rough ?? 0.9)) * 200)}`);
    mtl.push(`Ke ${er} ${eg} ${eb}`);
    mtl.push('d 1');
    mtl.push('illum 2');
    mtl.push('');
  }

  lines.push(`mtllib ${path.basename(mtlFile)}`);
  for (const key of mats) {
    const g = builder.map.get(key);
    const count = g.i.length;
    lines.push(`o ${name}_${key.replace(/\./g, '_')}`);
    lines.push(`usemtl ${key}`);
    for (let i = 0; i < g.p.length; i += 3) {
      lines.push(`v ${g.p[i].toFixed(4)} ${g.p[i + 1].toFixed(4)} ${g.p[i + 2].toFixed(4)}`);
    }
    for (let i = 0; i < g.n.length; i += 3) {
      const len = Math.hypot(g.n[i], g.n[i + 1], g.n[i + 2]) || 1;
      lines.push(`vn ${(g.n[i] / len).toFixed(3)} ${(g.n[i + 1] / len).toFixed(3)} ${(g.n[i + 2] / len).toFixed(3)}`);
    }
    for (let i = 0; i < count; i += 3) {
      const a = g.i[i] + vOffset;
      const b = g.i[i + 1] + vOffset;
      const c = g.i[i + 2] + vOffset;
      const na = g.i[i] + nOffset;
      const nb = g.i[i + 1] + nOffset;
      const nc = g.i[i + 2] + nOffset;
      lines.push(`f ${a}//${na} ${b}//${nb} ${c}//${nc}`);
    }
    vOffset += g.p.length / 3;
    nOffset += g.n.length / 3;
  }

  fs.mkdirSync(path.dirname(objFile), { recursive: true });
  fs.writeFileSync(objFile, lines.join('\n') + '\n');
  fs.writeFileSync(mtlFile, mtl.join('\n') + '\n');
  return { bytes: Buffer.byteLength(lines.join('\n')) };
}
