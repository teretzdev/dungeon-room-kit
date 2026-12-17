// Builds unity/DungeonArchiveImporter.unitypackage from the C# source.
// A .unitypackage is a gzipped tar with one folder per asset GUID, holding
// `asset`, `asset.meta` and `pathname` (the Assets/... path Unity restores to).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'unity', 'Editor', 'DungeonArchiveImporter.cs');
const OUT = path.join(ROOT, 'unity', 'DungeonArchiveImporter.unitypackage');
const ASSET_PATH = 'Assets/Dungeon Archive/Editor/DungeonArchiveImporter.cs';

const source = fs.readFileSync(SRC);
const guid = crypto.createHash('md5').update('dungeon-archive/DungeonArchiveImporter.cs').digest('hex');

const meta = `fileFormatVersion: 2
guid: ${guid}
MonoImporter:
  externalObjects: {}
  serializedVersion: 2
  defaultReferences: []
  executionOrder: 0
  icon: {instanceID: 0}
  userData: 
  assetBundleName: 
  assetBundleVariant: 
`;

function octal(n, len) {
  return n.toString(8).padStart(len - 1, '0') + '\0';
}

function tarHeader(name, size, mode = 0o644) {
  const h = Buffer.alloc(512, 0);
  h.write(name, 0, 100, 'utf8');
  h.write(octal(mode, 8), 100, 8, 'ascii');
  h.write(octal(0, 8), 108, 8, 'ascii'); // uid
  h.write(octal(0, 8), 116, 8, 'ascii'); // gid
  h.write(octal(size, 12), 124, 12, 'ascii');
  h.write(octal(0, 12), 136, 12, 'ascii'); // mtime
  h.write('        ', 148, 8, 'ascii'); // checksum placeholder
  h.write('0', 156, 1, 'ascii'); // regular file
  h.write('ustar\0', 257, 6, 'ascii');
  h.write('00', 263, 2, 'ascii');
  let sum = 0;
  for (let i = 0; i < 512; i++) sum += h[i];
  h.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8, 'ascii');
  return h;
}

function tarEntry(name, data) {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8');
  const pad = Buffer.alloc((512 - (buf.length % 512)) % 512, 0);
  return Buffer.concat([tarHeader(name, buf.length), buf, pad]);
}

const tar = Buffer.concat([
  tarEntry(`${guid}/asset`, source),
  tarEntry(`${guid}/asset.meta`, meta),
  tarEntry(`${guid}/pathname`, ASSET_PATH),
  Buffer.alloc(1024, 0),
]);
fs.writeFileSync(OUT, zlib.gzipSync(tar, { level: 9 }));
console.log(`unity: wrote ${path.relative(ROOT, OUT)} (${fs.statSync(OUT).size} bytes, guid ${guid})`);
