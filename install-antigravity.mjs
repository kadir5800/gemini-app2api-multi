#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const REPO_ROOT = path.dirname(__filename);
const SRC_PLUGIN_DIR = path.join(REPO_ROOT, 'extensions', 'antigravity');
const CLI_ENTRY = path.join(REPO_ROOT, 'extensions', 'mcp', 'cli.js');
const DEST_PLUGIN_DIR = path.join(os.homedir(), '.gemini', 'config', 'plugins', 'agy-gemini-app');

const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run');
const addPath = args.has('--add-agy-to-path');
const profileArgIdx = process.argv.indexOf('--profile');
const profile = profileArgIdx !== -1 && process.argv[profileArgIdx + 1]
  ? process.argv[profileArgIdx + 1]
  : 'antigravity';

function fail(msg) {
  process.stderr.write(`ERROR: ${msg}\n`);
  process.exit(1);
}

// 1. Check Node.js version >= 22
const major = Number.parseInt(process.versions.node.split('.')[0], 10);
if (!Number.isFinite(major) || major < 22) {
  fail(`Node.js >= 22 is required (detected: v${process.versions.node}).`);
}

if (!fs.existsSync(SRC_PLUGIN_DIR) || !fs.existsSync(CLI_ENTRY)) {
  fail(`Missing plugin or MCP CLI files under ${REPO_ROOT}`);
}

// 2. Locate agy CLI (optional but helpful for validation & PATH setup)
function findAgyBinary() {
  const candidates = [];
  if (process.platform === 'win32') {
    candidates.push(path.join(os.homedir(), '.gemini', 'bin', 'agy.exe'));
  } else {
    candidates.push(path.join(os.homedir(), '.gemini', 'bin', 'agy'));
    candidates.push('/usr/local/bin/agy');
  }
  const probe = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['agy'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  if (probe.status === 0 && probe.stdout) {
    const first = probe.stdout.split(/\r?\n/).map((s) => s.trim()).find(Boolean);
    if (first) candidates.unshift(first);
  }
  return candidates.find((p) => fs.existsSync(p)) || null;
}

const agyBin = findAgyBinary();

// 3. Build machine-specific mcp_config.json using forward slashes for cross-platform safety
const normalizedCliPath = CLI_ENTRY.replace(/\\/g, '/');
const generatedMcpConfig = {
  mcpServers: {
    mcp: {
      command: 'node',
      args: [normalizedCliPath, '--profile', profile],
    },
  },
};

process.stdout.write(`Repository : ${REPO_ROOT}\n`);
process.stdout.write(`Node.js    : v${process.versions.node}\n`);
process.stdout.write(`agy CLI    : ${agyBin || 'not found (manual install fallback)'}\n`);
process.stdout.write(`Plugin dir : ${DEST_PLUGIN_DIR}\n`);
process.stdout.write(`MCP entry  : ${normalizedCliPath} (--profile ${profile})\n\n`);

if (dryRun) {
  process.stdout.write('Dry run - would write mcp_config.json:\n');
  process.stdout.write(JSON.stringify(generatedMcpConfig, null, 2) + '\n');
  process.exit(0);
}

// 4. Copy plugin files cleanly into ~/.gemini/config/plugins/agy-gemini-app
fs.mkdirSync(path.dirname(DEST_PLUGIN_DIR), { recursive: true });
fs.rmSync(DEST_PLUGIN_DIR, { recursive: true, force: true });
fs.cpSync(SRC_PLUGIN_DIR, DEST_PLUGIN_DIR, { recursive: true });

// 5. Write machine-local mcp_config.json into the installed plugin copy
const destMcpConfig = path.join(DEST_PLUGIN_DIR, 'mcp_config.json');
fs.writeFileSync(destMcpConfig, JSON.stringify(generatedMcpConfig, null, 2) + '\n', 'utf8');

process.stdout.write(`Installed plugin to ${DEST_PLUGIN_DIR}\n`);
process.stdout.write(`Configured local multi-account MCP server in ${destMcpConfig}\n`);

// 6. Validate if agy is available
if (agyBin) {
  const val = spawnSync(agyBin, ['plugin', 'validate', '--strict', DEST_PLUGIN_DIR], {
    stdio: 'inherit',
  });
  if (val.status !== 0) {
    process.stderr.write('Warning: agy plugin validation reported an issue.\n');
  }
}

// 7. Optional Windows PATH hint / helper
if (addPath && process.platform === 'win32' && agyBin) {
  const binDir = path.dirname(agyBin);
  const psScript = [
    `$binPath = '${binDir.replace(/'/g, "''")}'`,
    `$userPath = [Environment]::GetEnvironmentVariable("Path", "User")`,
    `$paths = @(); if ($userPath) { $paths = $userPath -split ';' | Where-Object { $_.Trim() -ne '' } }`,
    `if ($paths -notcontains $binPath) { [Environment]::SetEnvironmentVariable("Path", (($paths + $binPath) -join ';'), "User"); Write-Host "Added to User PATH: $binPath" } else { Write-Host "Already in User PATH: $binPath" }`,
  ].join('; ');
  spawnSync('powershell', ['-NoProfile', '-Command', psScript], { stdio: 'inherit' });
}

process.stdout.write('\nSetup complete!\n');
process.stdout.write('Next steps:\n');
process.stdout.write('  1. Restart or reload Antigravity and open the "Gemini App" panel.\n');
process.stdout.write('  2. Open "Hesaplar / Accounts" tab to connect multiple Google accounts.\n');
process.stdout.write('  3. Open "Sohbet / Studio" tab to chat/search/generate media with NO intermediary model.\n');
process.stdout.write(`  (Or add accounts via terminal: node "${normalizedCliPath}" accounts add)\n`);
