// One-step release: verify the kit, build the versioned zip, write SHA256SUMS.txt
// and, with --publish, upload both to the GitHub release for the package version.
//
//   node tools/release.mjs              # verify + zip + checksums (local)
//   node tools/release.mjs --publish    # also create/refresh the GitHub release (needs gh CLI)
//
// The zip needs bsdtar: Windows ships it as System32\tar.exe; macOS and most
// Linux images have `bsdtar` or `tar` (set TAR to override).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const tag = `v${pkg.version}`;
const zipName = `dungeon-room-kit-${tag}.zip`;
const zipPath = path.join(ROOT, zipName);
const ZIP_INPUTS = [
  'README.md',
  'LICENSE',
  'package.json',
  'package-lock.json',
  'index.html',
  'vite.config.js',
  'src',
  'tools',
  'rooms',
  'unity',
  'shots',
];
const CHECKSUMMED = ['README.md', 'LICENSE', 'rooms/rooms.json'];
const publish = process.argv.includes('--publish');

function run(cmd, args) {
  const r = spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit' });
  if (r.error) {
    console.error(`release: ${cmd} failed to start: ${r.error.message}`);
    process.exit(1);
  }
  if (r.status !== 0) process.exit(r.status ?? 1);
}

console.log('release: verifying the kit...');
run(process.execPath, [path.join(ROOT, 'tools', 'verify.mjs')]);

fs.rmSync(zipPath, { force: true });
const winTar = process.env.SystemRoot ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : '';
const tarCmd = process.env.TAR || (winTar && fs.existsSync(winTar) ? winTar : 'tar');
console.log(`release: zipping ${ZIP_INPUTS.length} paths -> ${zipName}`);
run(tarCmd, ['-a', '-c', '-f', zipPath, ...ZIP_INPUTS]);

const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const lines = [zipName, ...CHECKSUMMED].map((f) => `${sha256(path.join(ROOT, f))} *${f}`);
fs.writeFileSync(path.join(ROOT, 'SHA256SUMS.txt'), lines.join('\n') + '\n');
console.log(`release: ${zipName} is ${fs.statSync(zipPath).size} bytes`);
console.log(lines.join('\n'));

if (publish) {
  const remote = spawnSync('git', ['remote', 'get-url', 'origin'], { cwd: ROOT, encoding: 'utf8' });
  const url = (remote.stdout || '').trim().replace(/\.git$/, '');
  const m = /github\.com[:/]([^/]+\/[^/\s]+)$/.exec(url);
  if (!m) {
    console.error('release: cannot read the GitHub repository from "git remote get-url origin"');
    process.exit(1);
  }
  const repo = m[1];
  const assets = [zipPath, path.join(ROOT, 'SHA256SUMS.txt')];
  const existing = spawnSync('gh', ['release', 'view', tag, '-R', repo, '--json', 'tagName'], {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  if (existing.status === 0) {
    run('gh', ['release', 'upload', tag, ...assets, '--clobber', '-R', repo]);
  } else {
    run('gh', [
      'release',
      'create',
      tag,
      ...assets,
      '-R',
      repo,
      '--title',
      `${tag} — Dungeon Archive Room Kit`,
      '--notes',
      `Dungeon Archive — Room Kit ${tag}`,
    ]);
  }
  console.log(`release: published ${tag} at https://github.com/${repo}/releases/tag/${tag}`);
}
