#!/usr/bin/env node
/**
 * Build standalone Windows executable GeminiCodingStudio.exe using esbuild + Node.js native --build-sea.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(__filename), '..');
const STUDIO_DIR = path.join(REPO_ROOT, 'studio-app');
const DIST_DIR = path.join(STUDIO_DIR, 'dist');
const BUNDLE_FILE = path.join(DIST_DIR, 'studio-bundle.cjs');
const SEA_CONFIG_FILE = path.join(DIST_DIR, 'sea-config.json');
const EXE_OUTPUT = path.join(DIST_DIR, process.platform === 'win32' ? 'GeminiCodingStudio.exe' : 'GeminiCodingStudio');

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, {
    stdio: 'inherit',
    cwd: opts.cwd || REPO_ROOT,
    shell: process.platform === 'win32' && /\.(cmd|bat)$/i.test(cmd),
  });
  if (res.status !== 0) {
    process.stderr.write(`Command failed (${res.status}): ${cmd} ${args.join(' ')}\n`);
    process.exit(res.status || 1);
  }
}

fs.mkdirSync(DIST_DIR, { recursive: true });

// 1. Bundle server + all local modules into a single CommonJS file
process.stdout.write('[1/3] Bundling studio-app/server.mjs with esbuild...\n');
const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
run(npxCmd, [
  '--yes',
  'esbuild',
  'studio-app/server.mjs',
  '--bundle',
  '--platform=node',
  '--format=cjs',
  '--target=node22',
  '--external:node:sea',
  `--outfile=${BUNDLE_FILE}`,
]);

// 2. Write Node.js SEA config using relative paths (avoids embedding local user directory path in binary)
process.stdout.write('[2/3] Writing SEA config...\n');
const seaConfig = {
  main: 'studio-bundle.cjs',
  output: path.basename(EXE_OUTPUT),
  disableExperimentalSEAWarning: true,
  useCodeCache: false,
  assets: {
    'index.html': '../public/index.html',
    'app.css': '../public/app.css',
    'app.js': '../public/app.js',
  },
};
fs.writeFileSync(SEA_CONFIG_FILE, JSON.stringify(seaConfig, null, 2) + '\n', 'utf8');

// 3. Build single executable using Node.js built-in --build-sea
process.stdout.write('[3/3] Building standalone executable with node --build-sea...\n');
run(process.execPath, ['--build-sea', 'sea-config.json'], { cwd: DIST_DIR });

// Clean up intermediate build files
try { fs.unlinkSync(BUNDLE_FILE); } catch {}
try { fs.unlinkSync(SEA_CONFIG_FILE); } catch {}

const stat = fs.statSync(EXE_OUTPUT);
const sizeMb = (stat.size / (1024 * 1024)).toFixed(1);
process.stdout.write(`\n✔ Built standalone executable: ${EXE_OUTPUT} (${sizeMb} MB)\n`);
