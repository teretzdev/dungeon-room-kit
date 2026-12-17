// Re-renders the 15 room screenshots (1280x900) with headless Chrome.
// Starts its own Vite dev server on 127.0.0.1:3092, captures each room at
// http://127.0.0.1:3092/#<slug>, then exits. Uses software WebGL (SwiftShader).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'shots', 'rooms');
const PORT = 3092;
const WIDTH = 1280;
const HEIGHT = 900;

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p));
}

const chrome = findChrome();
if (!chrome) {
  console.error('No Chrome or Edge binary found. Set CHROME_PATH to the browser executable.');
  process.exit(1);
}

// Chrome must run as a child process without blocking the event loop, because the
// Vite server that feeds it lives in this same process.
function runChrome(args, timeoutMs) {
  return new Promise((resolve) => {
    const child = spawn(chrome, args, { stdio: 'ignore' });
    const timer = setTimeout(() => {
      child.kill();
      resolve('timeout');
    }, timeoutMs);
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve(code);
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve(err.message);
    });
  });
}

const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'rooms', 'rooms.json'), 'utf8'));
fs.mkdirSync(OUT, { recursive: true });

const server = await createServer({
  root: ROOT,
  logLevel: 'error',
  server: { host: '127.0.0.1', port: PORT, strictPort: true },
});
await server.listen();

let failed = 0;
try {
  for (const room of index.rooms) {
    const out = path.join(OUT, `${room.slug}.png`);
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dungeon-shot-'));
    fs.rmSync(out, { force: true });
    await runChrome(
      [
        '--headless=new',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--hide-scrollbars',
        '--no-first-run',
        '--no-default-browser-check',
        '--force-device-scale-factor=1',
        `--window-size=${WIDTH},${HEIGHT}`,
        '--virtual-time-budget=25000',
        `--user-data-dir=${profile}`,
        `--screenshot=${out}`,
        `http://127.0.0.1:${PORT}/#${room.slug}`,
      ],
      180000,
    );
    fs.rmSync(profile, { recursive: true, force: true });
    if (!fs.existsSync(out) || fs.statSync(out).size < 20000) {
      console.error(`  FAILED  ${room.slug}`);
      failed++;
    } else {
      console.log(`  shot    ${room.slug}.png  ${Math.round(fs.statSync(out).size / 1024)} KB`);
    }
  }
} finally {
  await server.close();
}

if (failed) {
  console.error(`shots: ${failed} room(s) failed`);
  process.exit(1);
}
console.log(`shots: wrote ${index.rooms.length} screenshots (${WIDTH}x${HEIGHT}) to shots/rooms/`);
