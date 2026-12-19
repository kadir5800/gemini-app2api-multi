import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { isProtectedSecretPath } from '../cli/readonly-tools.js';

export const AGENT_MODE_OFF = 'off';
export const AGENT_MODE_READONLY = 'readonly';
export const AGENT_MODE_FULL = 'full';
export const ALLOWED_AGENT_MODES = Object.freeze([AGENT_MODE_OFF, AGENT_MODE_READONLY, AGENT_MODE_FULL]);

export const READONLY_AGENT_TOOLS = Object.freeze(['ls', 'read', 'find', 'grep']);
export const FULL_AGENT_TOOLS = Object.freeze([
  'ls',
  'read',
  'find',
  'grep',
  'write_file',
  'edit_file',
  'run_command',
]);

const DEFAULT_READ_LIMIT = 250;
const MAX_READ_LIMIT = 600;
const MAX_READ_FILE_BYTES = 512 * 1024;
const MAX_WRITE_FILE_BYTES = 2 * 1024 * 1024;
const MAX_TOOL_OUTPUT_BYTES = 32 * 1024;
const MAX_TOTAL_TOOL_OUTPUT_BYTES = 512 * 1024;
const MAX_TOOL_CALLS_PER_TURN = 24;
const MAX_LS_LIMIT = 200;
const MAX_FIND_RESULTS = 200;
const MAX_GREP_MATCHES = 100;
const MAX_GREP_SCAN_BYTES = 16 * 1024 * 1024;
const MAX_WALK_ENTRIES = 6_000;
const MAX_GREP_LINE_CHARS = 300;
const MAX_CMD_TIMEOUT_MS = 120_000;
const DEFAULT_CMD_TIMEOUT_MS = 30_000;
const CALL_ID_RE = /^[A-Za-z0-9_-]{1,256}$/;
const SKIPPED_WALK_DIRS = new Set(['.git', 'node_modules', '.next', 'dist', 'build', '__pycache__', '.venv']);

export function resolveDefaultWorkspaceRoot(env = process.env) {
  const fromEnv = typeof env?.GEMINI_STUDIO_WORKSPACE === 'string' ? env.GEMINI_STUDIO_WORKSPACE.trim() : '';
  const candidate = fromEnv || process.cwd() || os.homedir();
  try {
    const resolved = path.resolve(candidate);
    if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
      return resolved;
    }
  } catch {
    // fallback below
  }
  return os.homedir();
}

function clampInt(raw, fallback, min, max) {
  if (raw === undefined || raw === null) return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function truncateUtf8(text, maxBytes, suffix = '') {
  const str = typeof text === 'string' ? text : String(text ?? '');
  if (maxBytes <= 0) return { text: '', truncated: str.length > 0 };
  if (Buffer.byteLength(str, 'utf8') <= maxBytes) return { text: str, truncated: false };
  const suffixBytes = suffix ? Buffer.byteLength(suffix, 'utf8') : 0;
  const bodyBudget = Math.max(0, maxBytes - suffixBytes);
  const buf = Buffer.from(str, 'utf8').subarray(0, bodyBudget);
  const sliced = new TextDecoder('utf-8', { fatal: false }).decode(buf).replace(/\uFFFD$/, '');
  const combined = suffixBytes <= maxBytes ? `${sliced}${suffix}` : sliced;
  return { text: combined, truncated: true };
}

function isBinaryBuffer(buf) {
  const limit = Math.min(buf.length, 8192);
  for (let i = 0; i < limit; i++) {
    if (buf[i] === 0) return true;
  }
  return false;
}

function isProtectedOAuthCredentialPath(absPath) {
  const norm = absPath.replace(/\\/g, '/').toLowerCase();
  if (norm.includes('/.gemini-app2api')) {
    const base = path.basename(norm);
    if (base === 'accounts.json' || base === 'auth.json' || base === 'control.private.json') {
      return true;
    }
  }
  return false;
}

function isInsideRoot(rootReal, targetPath) {
  const rel = path.relative(rootReal, targetPath);
  if (!rel) return true;
  if (path.isAbsolute(rel)) return false;
  return rel !== '..' && !rel.startsWith(`..${path.sep}`);
}

function resolveWorkspacePath(rootReal, rawPath, { allowMissing = false } = {}) {
  const input = typeof rawPath === 'string' && rawPath.trim() ? rawPath.trim() : '.';
  if (input.includes('\0')) {
    throw new Error('Invalid path (contains null byte).');
  }
  const candidate = path.isAbsolute(input) ? path.resolve(input) : path.resolve(rootReal, input);
  if (!isInsideRoot(rootReal, candidate)) {
    throw new Error(`Path escapes workspace root: ${input}`);
  }
  if (isProtectedOAuthCredentialPath(candidate)) {
    throw new Error('Access to local OAuth credential store is blocked.');
  }
  const relForSecretCheck = path.relative(rootReal, candidate).replace(/\\/g, '/');
  if (relForSecretCheck && isProtectedSecretPath(relForSecretCheck)) {
    throw new Error(`Access to protected secret file is blocked: ${relForSecretCheck}`);
  }
  if (fs.existsSync(candidate)) {
    const real = fs.realpathSync(candidate);
    if (!isInsideRoot(rootReal, real)) {
      throw new Error(`Symlink escapes workspace root: ${input}`);
    }
    if (isProtectedOAuthCredentialPath(real)) {
      throw new Error('Access to local OAuth credential store is blocked.');
    }
    return { absPath: real, relPath: path.relative(rootReal, real).replace(/\\/g, '/') || '.' };
  }
  if (!allowMissing) {
    throw new Error(`Path does not exist: ${input}`);
  }
  // Walk up to nearest existing ancestor and verify realpath stays inside rootReal
  let ancestor = path.dirname(candidate);
  while (ancestor && ancestor !== path.dirname(ancestor) && !fs.existsSync(ancestor)) {
    ancestor = path.dirname(ancestor);
  }
  if (fs.existsSync(ancestor)) {
    const ancestorReal = fs.realpathSync(ancestor);
    if (!isInsideRoot(rootReal, ancestorReal)) {
      throw new Error(`Parent directory escapes workspace root: ${input}`);
    }
  }
  return { absPath: candidate, relPath: path.relative(rootReal, candidate).replace(/\\/g, '/') || '.' };
}

function globToRegExp(pattern) {
  const raw = typeof pattern === 'string' && pattern.trim() ? pattern.trim() : '*';
  const normalized = raw.replace(/\\/g, '/');
  let re = '^';
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (ch === '*') {
      if (normalized[i + 1] === '*') {
        re += '.*';
        i++;
        if (normalized[i + 1] === '/') i++;
      } else {
        re += '[^/]*';
      }
    } else if (ch === '?') {
      re += '[^/]';
    } else if (/[.+^${}()|[\]\\]/.test(ch)) {
      re += `\\${ch}`;
    } else {
      re += ch;
    }
  }
  re += '$';
  return new RegExp(re, 'i');
}

function walkWorkspaceFiles(rootReal, startAbs, { maxEntries = MAX_WALK_ENTRIES } = {}) {
  const files = [];
  const stack = [startAbs];
  let visited = 0;
  let truncated = false;
  while (stack.length > 0) {
    const dir = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (visited >= maxEntries) {
        truncated = true;
        break;
      }
      visited++;
      const full = path.join(dir, entry.name);
      const rel = path.relative(rootReal, full).replace(/\\/g, '/');
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (SKIPPED_WALK_DIRS.has(entry.name)) continue;
        stack.push(full);
      } else if (entry.isFile()) {
        if (isProtectedSecretPath(rel) || isProtectedOAuthCredentialPath(full)) continue;
        files.push({ absPath: full, relPath: rel });
      }
    }
    if (truncated) break;
  }
  return { files, truncated };
}

export function buildStudioAgentToolDefinitions(agentMode) {
  const allowWrite = agentMode === AGENT_MODE_FULL;
  const defs = [
    {
      type: 'function',
      function: {
        name: 'ls',
        description: 'List files and subdirectories in a directory inside the workspace.',
        parameters: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'Directory path relative to workspace root (default: ".")' },
            limit: { type: 'integer', description: 'Max entries to return (default: 100, max: 200)' },
          },
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'read',
        description: 'Read a text file with 1-based line numbers.',
        parameters: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'File path relative to workspace root' },
            offset: { type: 'integer', description: '1-based start line (default: 1)' },
            limit: { type: 'integer', description: 'Max lines to read (default: 250, max: 600)' },
          },
          required: ['path'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'find',
        description: 'Find files by name or glob pattern (e.g. "*.js", "src/**/*.ts").',
        parameters: {
          type: 'object',
          properties: {
            pattern: { type: 'string', description: 'Glob or substring pattern (default: "*")' },
            path: { type: 'string', description: 'Subdirectory to search in (default: ".")' },
            limit: { type: 'integer', description: 'Max matches (default: 100, max: 200)' },
          },
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'grep',
        description: 'Search text or regex across files in the workspace.',
        parameters: {
          type: 'object',
          properties: {
            pattern: { type: 'string', description: 'Text or regular expression to search for' },
            path: { type: 'string', description: 'File or subdirectory to search in (default: ".")' },
            glob: { type: 'string', description: 'Optional filename glob filter (e.g. "*.js")' },
            ignoreCase: { type: 'boolean', description: 'Case-insensitive search (default: false)' },
            limit: { type: 'integer', description: 'Max matching lines (default: 50, max: 100)' },
          },
          required: ['pattern'],
        },
      },
    },
  ];
  if (allowWrite) {
    defs.push(
      {
        type: 'function',
        function: {
          name: 'write_file',
          description: 'Create a new file or completely overwrite an existing file inside the workspace.',
          parameters: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'File path relative to workspace root' },
              content: { type: 'string', description: 'Full UTF-8 text content to write' },
            },
            required: ['path', 'content'],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'edit_file',
          description: 'Replace an exact text snippet inside an existing workspace file.',
          parameters: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'File path relative to workspace root' },
              old_text: { type: 'string', description: 'Exact existing text to locate and replace' },
              new_text: { type: 'string', description: 'Replacement text' },
              replace_all: { type: 'boolean', description: 'Replace all occurrences instead of requiring a unique match (default: false)' },
            },
            required: ['path', 'old_text', 'new_text'],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'run_command',
          description: 'Run a shell command in the workspace root (PowerShell on Windows, sh on Unix) and return exit code, stdout, and stderr.',
          parameters: {
            type: 'object',
            properties: {
              command: { type: 'string', description: 'Shell command to execute' },
              timeout_ms: { type: 'integer', description: 'Timeout in milliseconds (default: 30000, max: 120000)' },
            },
            required: ['command'],
          },
        },
      },
    );
  }
  return defs;
}

function runShellCommand(command, cwd, { timeoutMs = DEFAULT_CMD_TIMEOUT_MS, signal } = {}) {
  return new Promise((resolve) => {
    const isWin = process.platform === 'win32';
    const exe = isWin ? 'powershell.exe' : '/bin/sh';
    const args = isWin
      ? ['-NoProfile', '-NonInteractive', '-Command', command]
      : ['-c', command];
    const child = spawn(exe, args, {
      cwd,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: process.env,
    });

    let stdoutChunks = [];
    let stderrChunks = [];
    let stdoutBytes = 0;
    let stderrBytes = 0;
    const capBytes = MAX_TOOL_OUTPUT_BYTES;
    let timedOut = false;
    let aborted = false;
    let settled = false;

    const killChild = () => {
      try {
        if (isWin && child.pid) {
          spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
        } else {
          child.kill('SIGKILL');
        }
      } catch {
        // ignore
      }
    };

    const timer = setTimeout(() => {
      timedOut = true;
      killChild();
    }, timeoutMs);
    timer.unref?.();

    const onAbort = () => {
      aborted = true;
      killChild();
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    child.stdout?.on('data', (chunk) => {
      if (stdoutBytes >= capBytes) return;
      const slice = chunk.subarray(0, capBytes - stdoutBytes);
      stdoutChunks.push(slice);
      stdoutBytes += slice.length;
    });
    child.stderr?.on('data', (chunk) => {
      if (stderrBytes >= capBytes) return;
      const slice = chunk.subarray(0, capBytes - stderrBytes);
      stderrChunks.push(slice);
      stderrBytes += slice.length;
    });

    const finish = (code, errMsg = null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      const out = Buffer.concat(stdoutChunks).toString('utf8');
      const err = Buffer.concat(stderrChunks).toString('utf8');
      const parts = [];
      if (errMsg) parts.push(`Error: ${errMsg}`);
      if (timedOut) parts.push(`Command timed out after ${timeoutMs}ms.`);
      if (aborted) parts.push('Command cancelled.');
      parts.push(`exit_code: ${code === null ? 'null' : code}`);
      if (out.trim()) parts.push(`stdout:\n${out.trimEnd()}`);
      if (err.trim()) parts.push(`stderr:\n${err.trimEnd()}`);
      const ok = !errMsg && !timedOut && !aborted && code === 0;
      const bounded = truncateUtf8(parts.join('\n'), MAX_TOOL_OUTPUT_BYTES, '\n... [output truncated]');
      resolve({ ok, output: bounded.text });
    };

    child.on('error', (e) => finish(null, e.message));
    child.on('close', (code) => finish(code));
  });
}

export function createStudioAgentExecutor(workspaceDir, agentMode = AGENT_MODE_FULL) {
  const resolved = path.resolve(workspaceDir || resolveDefaultWorkspaceRoot());
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    throw Object.assign(new Error(`Workspace directory does not exist: ${resolved}`), {
      code: 'INVALID_WORKSPACE_DIR',
    });
  }
  const rootReal = fs.realpathSync(resolved);
  const allowed = new Set(agentMode === AGENT_MODE_FULL ? FULL_AGENT_TOOLS : READONLY_AGENT_TOOLS);

  async function execute(name, rawArgs, { signal } = {}) {
    if (!allowed.has(name)) {
      return { ok: false, output: `Error: tool "${name}" is not enabled in ${agentMode} mode.` };
    }
    let args;
    try {
      args = typeof rawArgs === 'string' && rawArgs.trim() ? JSON.parse(rawArgs) : (rawArgs || {});
      if (!args || typeof args !== 'object' || Array.isArray(args)) {
        return { ok: false, output: 'Error: tool arguments must be a JSON object.' };
      }
    } catch {
      return { ok: false, output: 'Error: invalid JSON arguments.' };
    }

    try {
      if (name === 'ls') {
        const { absPath, relPath } = resolveWorkspacePath(rootReal, args.path || '.');
        const st = fs.statSync(absPath);
        if (!st.isDirectory()) return { ok: false, output: `Error: not a directory: ${relPath}` };
        const limit = clampInt(args.limit, 100, 1, MAX_LS_LIMIT);
        const entries = fs.readdirSync(absPath, { withFileTypes: true })
          .filter((e) => !isProtectedSecretPath(path.posix.join(relPath === '.' ? '' : relPath, e.name)))
          .sort((a, b) => {
            if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
            return a.name.localeCompare(b.name);
          });
        const shown = entries.slice(0, limit).map((e) => (e.isDirectory() ? `${e.name}/` : e.name));
        const suffix = entries.length > limit ? `\n... (${entries.length - limit} more entries)` : '';
        return { ok: true, output: `Directory: ${relPath}\n${shown.join('\n') || '(empty)'}${suffix}` };
      }

      if (name === 'read') {
        if (typeof args.path !== 'string' || !args.path.trim()) {
          return { ok: false, output: 'Error: "path" is required.' };
        }
        const { absPath, relPath } = resolveWorkspacePath(rootReal, args.path);
        const st = fs.statSync(absPath);
        if (!st.isFile()) return { ok: false, output: `Error: not a regular file: ${relPath}` };
        if (st.size > MAX_READ_FILE_BYTES) {
          return { ok: false, output: `Error: file exceeds ${MAX_READ_FILE_BYTES} bytes (${st.size} bytes). Use grep or read smaller files.` };
        }
        const buf = fs.readFileSync(absPath);
        if (isBinaryBuffer(buf)) return { ok: false, output: `Error: binary file cannot be read as text: ${relPath}` };
        const lines = buf.toString('utf8').split(/\r?\n/);
        const offset = clampInt(args.offset, 1, 1, Math.max(1, lines.length));
        const limit = clampInt(args.limit, DEFAULT_READ_LIMIT, 1, MAX_READ_LIMIT);
        const slice = lines.slice(offset - 1, offset - 1 + limit);
        const numbered = slice.map((line, i) => `${offset + i}: ${line}`).join('\n');
        const header = `File: ${relPath} (lines ${offset}-${offset + slice.length - 1} of ${lines.length})\n`;
        const bounded = truncateUtf8(header + numbered, MAX_TOOL_OUTPUT_BYTES, '\n... [truncated]');
        return { ok: true, output: bounded.text };
      }

      if (name === 'find') {
        const { absPath } = resolveWorkspacePath(rootReal, args.path || '.');
        const st = fs.statSync(absPath);
        if (!st.isDirectory()) return { ok: false, output: 'Error: search path is not a directory.' };
        const limit = clampInt(args.limit, 100, 1, MAX_FIND_RESULTS);
        const pattern = typeof args.pattern === 'string' && args.pattern.trim() ? args.pattern.trim() : '*';
        const isGlob = /[*?]/.test(pattern);
        const re = isGlob ? globToRegExp(pattern) : null;
        const needle = pattern.toLowerCase();
        const { files, truncated } = walkWorkspaceFiles(rootReal, absPath);
        const matches = [];
        for (const f of files) {
          const base = path.posix.basename(f.relPath);
          const hit = re
            ? (pattern.includes('/') ? re.test(f.relPath) : re.test(base) || re.test(f.relPath))
            : f.relPath.toLowerCase().includes(needle);
          if (hit) {
            matches.push(f.relPath);
            if (matches.length >= limit) break;
          }
        }
        const note = truncated ? '\n... [workspace walk limit reached]' : '';
        return { ok: true, output: matches.length ? `${matches.join('\n')}${note}` : '(no matching files)' };
      }

      if (name === 'grep') {
        if (typeof args.pattern !== 'string' || !args.pattern) {
          return { ok: false, output: 'Error: "pattern" is required.' };
        }
        const { absPath, relPath } = resolveWorkspacePath(rootReal, args.path || '.');
        const limit = clampInt(args.limit, 50, 1, MAX_GREP_MATCHES);
        const ignoreCase = args.ignoreCase === true;
        let regex;
        try {
          regex = new RegExp(args.pattern, ignoreCase ? 'i' : '');
        } catch {
          const escaped = args.pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          regex = new RegExp(escaped, ignoreCase ? 'i' : '');
        }
        const globRe = typeof args.glob === 'string' && args.glob.trim() ? globToRegExp(args.glob.trim()) : null;
        const st = fs.statSync(absPath);
        const files = st.isFile()
          ? [{ absPath, relPath }]
          : walkWorkspaceFiles(rootReal, absPath).files;
        const matches = [];
        let scannedBytes = 0;
        for (const f of files) {
          if (globRe && !globRe.test(path.posix.basename(f.relPath)) && !globRe.test(f.relPath)) continue;
          if (scannedBytes >= MAX_GREP_SCAN_BYTES) break;
          let fstat;
          try { fstat = fs.statSync(f.absPath); } catch { continue; }
          if (fstat.size > MAX_READ_FILE_BYTES) continue;
          let buf;
          try { buf = fs.readFileSync(f.absPath); } catch { continue; }
          scannedBytes += buf.length;
          if (isBinaryBuffer(buf)) continue;
          const lines = buf.toString('utf8').split(/\r?\n/);
          for (let i = 0; i < lines.length; i++) {
            if (regex.test(lines[i])) {
              const snippet = lines[i].length > MAX_GREP_LINE_CHARS
                ? `${lines[i].slice(0, MAX_GREP_LINE_CHARS)}…`
                : lines[i];
              matches.push(`${f.relPath}:${i + 1}: ${snippet}`);
              if (matches.length >= limit) break;
            }
          }
          if (matches.length >= limit) break;
        }
        const bounded = truncateUtf8(matches.length ? matches.join('\n') : '(no matches)', MAX_TOOL_OUTPUT_BYTES, '\n... [truncated]');
        return { ok: true, output: bounded.text };
      }

      if (name === 'write_file') {
        if (typeof args.path !== 'string' || !args.path.trim()) {
          return { ok: false, output: 'Error: "path" is required.' };
        }
        if (typeof args.content !== 'string') {
          return { ok: false, output: 'Error: "content" must be a string.' };
        }
        const byteLen = Buffer.byteLength(args.content, 'utf8');
        if (byteLen > MAX_WRITE_FILE_BYTES) {
          return { ok: false, output: `Error: content exceeds ${MAX_WRITE_FILE_BYTES} bytes.` };
        }
        const { absPath, relPath } = resolveWorkspacePath(rootReal, args.path, { allowMissing: true });
        fs.mkdirSync(path.dirname(absPath), { recursive: true });
        fs.writeFileSync(absPath, args.content, 'utf8');
        return { ok: true, output: `Wrote ${relPath} (${byteLen} bytes).` };
      }

      if (name === 'edit_file') {
        if (typeof args.path !== 'string' || !args.path.trim()) {
          return { ok: false, output: 'Error: "path" is required.' };
        }
        if (typeof args.old_text !== 'string' || !args.old_text.length) {
          return { ok: false, output: 'Error: non-empty "old_text" is required.' };
        }
        if (typeof args.new_text !== 'string') {
          return { ok: false, output: 'Error: "new_text" must be a string.' };
        }
        const { absPath, relPath } = resolveWorkspacePath(rootReal, args.path);
        const st = fs.statSync(absPath);
        if (!st.isFile()) return { ok: false, output: `Error: not a file: ${relPath}` };
        const original = fs.readFileSync(absPath, 'utf8');
        const replaceAll = args.replace_all === true;
        // Support CRLF/LF transparent match if exact match fails
        let searchNeedle = args.old_text;
        let replaceWith = args.new_text;
        let firstIdx = original.indexOf(searchNeedle);
        if (firstIdx === -1 && original.includes('\r\n') && !searchNeedle.includes('\r\n')) {
          const crlfNeedle = searchNeedle.replace(/\n/g, '\r\n');
          if (original.includes(crlfNeedle)) {
            searchNeedle = crlfNeedle;
            replaceWith = replaceWith.replace(/\r?\n/g, '\r\n');
            firstIdx = original.indexOf(searchNeedle);
          }
        }
        if (firstIdx === -1) {
          return { ok: false, output: `Error: old_text not found in ${relPath}. Read the file first to copy exact lines.` };
        }
        const secondIdx = original.indexOf(searchNeedle, firstIdx + searchNeedle.length);
        if (!replaceAll && secondIdx !== -1) {
          return { ok: false, output: `Error: old_text matched multiple places in ${relPath}. Provide more surrounding context or set replace_all: true.` };
        }
        const updated = replaceAll
          ? original.split(searchNeedle).join(replaceWith)
          : original.slice(0, firstIdx) + replaceWith + original.slice(firstIdx + searchNeedle.length);
        fs.writeFileSync(absPath, updated, 'utf8');
        const count = replaceAll ? original.split(searchNeedle).length - 1 : 1;
        return { ok: true, output: `Edited ${relPath} (${count} replacement${count === 1 ? '' : 's'}).` };
      }

      if (name === 'run_command') {
        if (typeof args.command !== 'string' || !args.command.trim()) {
          return { ok: false, output: 'Error: non-empty "command" is required.' };
        }
        const timeoutMs = clampInt(args.timeout_ms, DEFAULT_CMD_TIMEOUT_MS, 1000, MAX_CMD_TIMEOUT_MS);
        return await runShellCommand(args.command, rootReal, { timeoutMs, signal });
      }

      return { ok: false, output: `Error: unknown tool "${name}".` };
    } catch (err) {
      return { ok: false, output: `Error: ${err?.message || String(err)}` };
    }
  }

  return {
    rootReal,
    agentMode,
    execute,
  };
}

function normalizeToolCallBatch(rawCalls, turn, seenIds) {
  if (!Array.isArray(rawCalls) || rawCalls.length === 0) return [];
  const normalized = [];
  for (let i = 0; i < Math.min(rawCalls.length, MAX_TOOL_CALLS_PER_TURN); i++) {
    const call = rawCalls[i];
    const fnName = typeof call?.function?.name === 'string' ? call.function.name.trim() : '';
    if (!fnName) continue;
    let id = typeof call.id === 'string' && CALL_ID_RE.test(call.id) ? call.id : '';
    if (!id || seenIds.has(id)) {
      id = `studio_t${turn}_c${i + 1}`;
      while (seenIds.has(id)) id += '_x';
    }
    seenIds.add(id);
    let argsStr;
    if (typeof call.function.arguments === 'string') {
      try {
        const parsed = call.function.arguments.trim() ? JSON.parse(call.function.arguments) : {};
        argsStr = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? JSON.stringify(parsed) : '{}';
      } catch {
        argsStr = '{}';
      }
    } else {
      argsStr = JSON.stringify(
        call.function.arguments && typeof call.function.arguments === 'object' && !Array.isArray(call.function.arguments)
          ? call.function.arguments
          : {},
      );
    }
    normalized.push({
      id,
      type: 'function',
      function: { name: fnName, arguments: argsStr },
    });
  }
  return normalized;
}

function summarizeToolCall(name, args) {
  const obj = args && typeof args === 'object' ? args : {};
  if (name === 'ls') return `ls(${obj.path || '.'})`;
  if (name === 'read') return `read(${obj.path || ''}${obj.offset ? `:${obj.offset}` : ''})`;
  if (name === 'find') return `find(${obj.pattern || '*'} in ${obj.path || '.'})`;
  if (name === 'grep') return `grep(${JSON.stringify(obj.pattern || '')} in ${obj.path || '.'})`;
  if (name === 'write_file') return `write_file(${obj.path || ''})`;
  if (name === 'edit_file') return `edit_file(${obj.path || ''})`;
  if (name === 'run_command') {
    const cmd = String(obj.command || '').replace(/\s+/g, ' ').trim();
    return `run_command(${cmd.length > 72 ? `${cmd.slice(0, 72)}…` : cmd})`;
  }
  return `${name}(...)`;
}

function addUsage(acc, next) {
  if (!next || typeof next !== 'object') return acc;
  const base = acc ?? { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };
  return {
    prompt_tokens: base.prompt_tokens + (Number(next.prompt_tokens) || 0),
    completion_tokens: base.completion_tokens + (Number(next.completion_tokens) || 0),
    total_tokens: base.total_tokens + (Number(next.total_tokens) || 0),
  };
}

export async function runStudioAgentLoop({
  runChatTurn,
  model = 'gemini-neon',
  modelExplicit = false,
  allowAutoFallback = false,
  thinkingLevel,
  system,
  messages: inputMessages,
  agentMode = AGENT_MODE_FULL,
  workspaceDir,
  maxTurns = 16,
  imageCache,
  preferredAccountId = null,
  onProgress = null,
  signal,
  timeoutMs = 240_000,
}) {
  const mode = agentMode === AGENT_MODE_READONLY ? AGENT_MODE_READONLY : AGENT_MODE_FULL;
  const effectiveMaxTurns = clampInt(maxTurns, 16, 1, 32);
  const executor = createStudioAgentExecutor(workspaceDir, mode);
  const tools = buildStudioAgentToolDefinitions(mode);

  const shellLabel = process.platform === 'win32' ? 'Windows PowerShell' : 'Unix sh';
  const harnessInstruction = mode === AGENT_MODE_FULL
    ? [
        'You are running inside a workspace coding assistant.',
        `Workspace root: ${executor.rootReal} (${process.platform}, ${shellLabel}).`,
        'Available tools: ls, read, find, grep, write_file, edit_file, run_command. All file paths are relative to the workspace root.',
        'For large files, prefer targeted edit_file calls or keep each write_file call concise (under ~150 lines per call) so tool calls never truncate.',
        'Use the available tools to read files, edit files, and run commands as needed, then answer concisely using the observed tool results.',
      ].join('\n')
    : [
        'You are running inside a read-only workspace assistant.',
        `Workspace root: ${executor.rootReal}.`,
        'Available read-only tools: ls, read, find, grep. All file paths are relative to the workspace root.',
        'Use the available tools to inspect code/files as needed, then answer concisely using the observed tool results.',
      ].join('\n');

  const combinedSystem = system && system.trim()
    ? `${system.trim()}\n\n${harnessInstruction}`
    : harnessInstruction;

  const messages = [{ role: 'system', content: combinedSystem }];
  for (const m of inputMessages || []) {
    if (!m || typeof m !== 'object') continue;
    if (m.role === 'system') continue;
    messages.push(m);
  }

  const toolTrace = [];
  const seenCallIds = new Set();
  const deadlineAt = timeoutMs > 0 ? Date.now() + timeoutMs : null;
  let totalUsage = null;
  let totalToolBytes = 0;
  let activeModel = model;
  let activeModelExplicit = modelExplicit;
  let lastModel = model;
  let lastAccount = null;
  let lastFailoverFrom = null;
  let lastModelFallbackFrom = null;

  for (let turn = 1; turn <= effectiveMaxTurns; turn++) {
    if (signal?.aborted) {
      throw Object.assign(new Error('Request cancelled.'), { code: 'REQUEST_CANCELLED', status: 499 });
    }
    let remainingMs = timeoutMs;
    if (deadlineAt !== null) {
      remainingMs = deadlineAt - Date.now();
      if (remainingMs <= 0) {
        throw Object.assign(new Error('Agent timed out before completing all steps.'), {
          code: 'REQUEST_TIMEOUT',
          turns: turn - 1,
          toolCalls: toolTrace,
        });
      }
    }

    const payload = {
      model: activeModel,
      messages,
      tools,
      tool_choice: 'auto',
      ...(thinkingLevel !== undefined && activeModel !== 'gemini-auto' && activeModel !== 'gemini-flash-lite'
        ? { thinking_level: Number(thinkingLevel) }
        : {}),
    };

    if (typeof onProgress === 'function') {
      try { onProgress({ type: 'turn_start', turn, model: activeModel }); } catch {}
    }

    let result;
    const RECOVERABLE_TOOL_CODES = new Set([
      'TRUNCATED_TOOL_CALL',
      'INVALID_TOOL_JSON',
      'MALFORMED_TOOL_CALL',
      'INVALID_TOOL_CALL',
      'INVALID_TOOL_ARGUMENTS',
      'TOOL_SIZE_LIMIT',
    ]);
    for (let retry = 0; retry < 2; retry++) {
      try {
        result = await runChatTurn(payload, {
          signal,
          timeoutMs: remainingMs,
          imageCache: turn === 1 && retry === 0 ? imageCache : undefined,
          modelExplicit: activeModelExplicit,
          allowAutoFallback,
          preferredAccountId,
        });
        break;
      } catch (err) {
        if (retry === 0 && RECOVERABLE_TOOL_CODES.has(err?.code) && !signal?.aborted) {
          if (typeof onProgress === 'function') {
            try {
              onProgress({
                type: 'tool_done',
                turn,
                name: 'recovery',
                summary: `Yeniden deneniyor (${err.code})`,
                ok: false,
                outputPreview: 'Araç çağrısı yarım kaldı; daha küçük adımla tekrar deneniyor…',
              });
            } catch {}
          }
          payload.messages = [
            ...messages,
            {
              role: 'user',
              content: 'The previous tool call was cut off or malformed. Please retry with a smaller, complete tool call (split large file edits into smaller pieces) or answer directly.',
            },
          ];
          continue;
        }
        throw err;
      }
    }

    lastModel = result.model || lastModel;
    if (result.modelFallbackFrom && !lastModelFallbackFrom) {
      lastModelFallbackFrom = result.modelFallbackFrom;
    }
    if (result.model === 'gemini-auto' && activeModel !== 'gemini-auto') {
      activeModel = 'gemini-auto';
      activeModelExplicit = true;
    }
    if (result.account) lastAccount = result.account;
    if (result.failoverFrom && !lastFailoverFrom) lastFailoverFrom = result.failoverFrom;
    totalUsage = addUsage(totalUsage, result.usage);

    if (result.incomplete) {
      return {
        ...result,
        model: lastModel,
        ...(lastModelFallbackFrom ? { modelFallbackFrom: lastModelFallbackFrom } : {}),
        account: lastAccount,
        failoverFrom: lastFailoverFrom,
        usage: totalUsage,
        turns: turn,
        toolCalls: toolTrace,
        workspaceDir: executor.rootReal,
        agentMode: mode,
      };
    }

    const calls = normalizeToolCallBatch(result.toolCalls, turn, seenCallIds);
    if (calls.length === 0) {
      return {
        content: typeof result.content === 'string' ? result.content : '',
        model: lastModel,
        ...(lastModelFallbackFrom ? { modelFallbackFrom: lastModelFallbackFrom } : {}),
        account: lastAccount,
        failoverFrom: lastFailoverFrom,
        annotations: Array.isArray(result.annotations) ? result.annotations : [],
        usage: totalUsage,
        incomplete: false,
        incompleteReason: null,
        turns: turn,
        toolCalls: toolTrace,
        workspaceDir: executor.rootReal,
        agentMode: mode,
      };
    }

    if (turn === effectiveMaxTurns) {
      return {
        content: (result.content ? `${result.content}\n\n` : '') +
          `[Ajan ${effectiveMaxTurns} adım sınırına ulaştı. Devam etmek için tekrar mesaj gönderin.]`,
        model: lastModel,
        ...(lastModelFallbackFrom ? { modelFallbackFrom: lastModelFallbackFrom } : {}),
        account: lastAccount,
        failoverFrom: lastFailoverFrom,
        annotations: [],
        usage: totalUsage,
        incomplete: true,
        incompleteReason: 'MAX_TURNS_EXCEEDED',
        turns: turn,
        toolCalls: toolTrace,
        workspaceDir: executor.rootReal,
        agentMode: mode,
      };
    }

    messages.push({
      role: 'assistant',
      content: result.content ? result.content : null,
      tool_calls: calls,
    });

    const budgetExhaustedNotice = 'Error: cumulative tool output budget reached; summarize findings and finish.';
    const budgetSuffix = '\n... [cumulative tool output budget reached]';
    const minBudgetNeeded = Buffer.byteLength(budgetSuffix, 'utf8') + 1;

    for (const call of calls) {
      if (signal?.aborted) {
        throw Object.assign(new Error('Request cancelled.'), { code: 'REQUEST_CANCELLED', status: 499 });
      }
      const fnName = call.function.name;
      const rawArgs = call.function.arguments;
      let parsedArgs = {};
      try {
        parsedArgs = rawArgs.trim() ? JSON.parse(rawArgs) : {};
      } catch {
        parsedArgs = {};
      }

      const summary = summarizeToolCall(fnName, parsedArgs);
      if (typeof onProgress === 'function') {
        try { onProgress({ type: 'tool_start', turn, name: fnName, summary }); } catch {}
      }

      const remainingBudget = Math.max(0, MAX_TOTAL_TOOL_OUTPUT_BYTES - totalToolBytes);
      let outcome;
      let toolOutput;
      if (remainingBudget < minBudgetNeeded) {
        totalToolBytes = MAX_TOTAL_TOOL_OUTPUT_BYTES;
        outcome = { ok: false, output: '' };
        toolOutput = budgetExhaustedNotice;
      } else {
        outcome = await executor.execute(fnName, rawArgs, { signal });
        const bounded = truncateUtf8(outcome.output, remainingBudget, budgetSuffix);
        toolOutput = bounded.text;
        totalToolBytes = bounded.truncated
          ? MAX_TOTAL_TOOL_OUTPUT_BYTES
          : totalToolBytes + Buffer.byteLength(toolOutput, 'utf8');
      }

      const previewLine = String(toolOutput || '').split(/\r?\n/).find((l) => l.trim()) || '';
      const traceEntry = {
        turn,
        name: fnName,
        summary,
        ok: outcome.ok,
        outputPreview: previewLine.length > 140 ? `${previewLine.slice(0, 140)}…` : previewLine,
      };
      toolTrace.push(traceEntry);
      if (typeof onProgress === 'function') {
        try { onProgress({ type: 'tool_done', ...traceEntry }); } catch {}
      }

      messages.push({
        role: 'tool',
        tool_call_id: call.id,
        name: fnName,
        content: toolOutput,
      });
    }
  }

  return {
    content: '',
    model: lastModel,
    account: lastAccount,
    failoverFrom: lastFailoverFrom,
    annotations: [],
    usage: totalUsage,
    incomplete: true,
    incompleteReason: 'MAX_TURNS_EXCEEDED',
    turns: effectiveMaxTurns,
    toolCalls: toolTrace,
    workspaceDir: executor.rootReal,
    agentMode: mode,
  };
}
