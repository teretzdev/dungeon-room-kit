// One-step release: verify the kit, build the versioned zip, write SHA256SUMS.txt
// and, with --publish, upload both to the GitHub release for the package version and
// publish the built preview to the gh-pages branch. --site publishes only the preview.
//
//   node tools/release.mjs              # verify + zip + checksums (local)
//   node tools/release.mjs --publish    # also GitHub release + gh-pages preview (needs gh and git push)
//   node tools/release.mjs --site       # also gh-pages preview only
//
// After a publish, refresh the Google Drive copies (Folder "Dungeon Archive — Room Kit",
// id 1qnuE892_MXX0X70UomMGfQjPAesDK2HP): replace the zip, README.md and SHA256SUMS.txt.
//
// The zip needs bsdtar: Windows ships it as System32\tar.exe; macOS and most
// Linux images have `bsdtar` or `tar` (set TAR to override).
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const tag = `v${pkg.version}`;
const zipName = `dungeon-room-kit-${tag}.zip`;
const zipPath = path.join(ROOT, zipName);
const DRIVE_FOLDER_ID = '1qnuE892_MXX0X70UomMGfQjPAesDK2HP';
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
const site = publish || process.argv.includes('--site');

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit', ...opts });
  if (r.error) {
    console.error(`release: ${cmd} failed to start: ${r.error.message}`);
    process.exit(1);
  }
  if (r.status !== 0) process.exit(r.status ?? 1);
}

function git(args, opts = {}) {
  const r = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8', ...opts });
  if (r.error) {
    console.error(`release: git failed to start: ${r.error.message}`);
    process.exit(1);
  }
  if (r.status !== 0) {
    console.error(`release: git ${args.join(' ')} failed:\n${(r.stderr || r.stdout || '').trim()}`);
    process.exit(1);
  }
  return (r.stdout || '').trim();
}

function gitTry(args, opts = {}) {
  const r = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8', ...opts });
  return { status: r.status ?? 1, stdout: (r.stdout || '').trim(), stderr: (r.stderr || '').trim() };
}

function publishSite() {
  console.log('release: building the preview for gh-pages...');
  const viteBin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  run(process.execPath, [viteBin, 'build']);
  const dist = path.join(ROOT, 'dist');
  fs.writeFileSync(path.join(dist, '.nojekyll'), '');

  git(['fetch', 'origin', 'gh-pages']);
  const parent = gitTry(['rev-parse', '--verify', 'refs/remotes/origin/gh-pages']).stdout;
  // --absolute-git-dir works in a normal clone (.git folder) and in a linked worktree (.git file).
  const gitDir = git(['rev-parse', '--absolute-git-dir']);

  // Build a tree from dist/ in a temporary index, commit it on top of origin/gh-pages
  // and push. The work tree and index are not touched.
  const indexFile = path.join(os.tmpdir(), `dungeon-kit-gh-pages-${process.pid}.index`);
  fs.rmSync(indexFile, { force: true });
  const indexEnv = {
    ...process.env,
    GIT_DIR: gitDir,
    GIT_WORK_TREE: dist,
    GIT_INDEX_FILE: indexFile,
  };
  try {
    run('git', ['add', '-A', '.'], { cwd: dist, env: indexEnv, stdio: 'inherit' });
    const tree = git(['write-tree'], { env: indexEnv });
    if (parent && gitTry(['rev-parse', `${parent}^{tree}`]).stdout === tree) {
      console.log('release: gh-pages already matches this build; nothing to push.');
      return;
    }
    const name = gitTry(['config', 'user.name']).stdout || 'Dungeon Archive';
    const email = gitTry(['config', 'user.email']).stdout || 'noreply@example.com';
    const message = `Publish the built preview (${tag})`;
    const commit = git(['commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', message], {
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: name,
        GIT_AUTHOR_EMAIL: email,
        GIT_COMMITTER_NAME: name,
        GIT_COMMITTER_EMAIL: email,
      },
    });
    git(['push', 'origin', `${commit}:refs/heads/gh-pages`]);
    git(['update-ref', 'refs/heads/gh-pages', commit]);
    console.log(`release: published the preview to gh-pages at ${commit.slice(0, 7)}`);
  } finally {
    fs.rmSync(indexFile, { force: true });
  }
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

if (site) publishSite();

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
  console.log(`release: refresh the Google Drive copies in folder ${DRIVE_FOLDER_ID}:`);
  console.log(`  - upload https://github.com/${repo}/releases/download/${tag}/${zipName} (then remove the old zip)`);
  console.log('  - replace README.md and SHA256SUMS.txt with the files in the repo root');
}
