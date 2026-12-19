#!/usr/bin/env node
/**
 * Gemini Coding Studio — Standalone Zero-Dependency Desktop Web App Server.
 * Shares the same multi-account OAuth pool (~/.gemini-app2api-mcp/accounts.json),
 * native HTTP/2 transport, coding agent tools, and media generation engines.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import sea from 'node:sea';
import { createMcpAuthManager } from '../extensions/mcp/auth.js';
import { createMcpAccountPool, resolvePoolFilePath } from '../extensions/mcp/account-pool.js';
import { createMcpFeatureSettingsStore } from '../extensions/mcp/settings.js';
import { createMcpToolHandlers } from '../extensions/mcp/tools.js';
import {
  AGENT_MODE_FULL,
  AGENT_MODE_OFF,
  AGENT_MODE_READONLY,
  ALLOWED_AGENT_MODES,
  createStudioAgentExecutor,
  resolveDefaultWorkspaceRoot,
  runStudioAgentLoop,
} from '../extensions/mcp/studio-agent.js';

const isSeaApp = typeof sea?.isSea === 'function' && sea.isSea();
const __filename = isSeaApp ? process.execPath : fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, 'public');

function readStaticAsset(relName) {
  if (isSeaApp) {
    try {
      return sea.getAsset(relName, 'utf8');
    } catch {
      return null;
    }
  }
  const filePath = path.join(PUBLIC_DIR, relName);
  if (!fs.existsSync(filePath)) return null;
  return fs.readFileSync(filePath, 'utf8');
}

const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_PORT = Number.parseInt(process.env.STUDIO_PORT || '18995', 10) || 18995;
const MAX_JSON_BODY_BYTES = 48 * 1024 * 1024;
const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
});

function resolveSessionsPath() {
  const poolPath = resolvePoolFilePath(process.env);
  return path.join(path.dirname(poolPath), 'studio-sessions.json');
}

function resolvePrefsPath() {
  const poolPath = resolvePoolFilePath(process.env);
  return path.join(path.dirname(poolPath), 'studio-prefs.json');
}

function readPrefs() {
  const filePath = resolvePrefsPath();
  try {
    if (!fs.existsSync(filePath)) return {};
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function savePrefs(patch = {}) {
  const filePath = resolvePrefsPath();
  const current = readPrefs();
  const next = { ...current };
  if (typeof patch.workspaceDir === 'string' && patch.workspaceDir.trim()) {
    const resolved = path.resolve(patch.workspaceDir.trim());
    if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
      next.workspaceDir = resolved;
      const prevRecent = Array.isArray(current.recentWorkspaces) ? current.recentWorkspaces : [];
      next.recentWorkspaces = [resolved, ...prevRecent.filter((p) => p !== resolved)].slice(0, 8);
    }
  }
  if (typeof patch.model === 'string' && patch.model.trim()) next.model = patch.model.trim();
  if (typeof patch.agentMode === 'string' && ALLOWED_AGENT_MODES.includes(patch.agentMode)) next.agentMode = patch.agentMode;
  if (patch.thinkingLevel !== undefined && ['0', '1', '2'].includes(String(patch.thinkingLevel))) {
    next.thinkingLevel = String(patch.thinkingLevel);
  }
  next.updatedAt = new Date().toISOString();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, filePath);
  return next;
}

function readSessions() {
  const filePath = resolveSessionsPath();
  try {
    if (!fs.existsSync(filePath)) return [];
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return Array.isArray(parsed) ? parsed.slice(0, 60) : [];
  } catch {
    return [];
  }
}

function writeSessions(sessions) {
  const filePath = resolveSessionsPath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const trimmed = Array.isArray(sessions) ? sessions.slice(0, 60) : [];
  const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(trimmed, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, filePath);
}

function sendJson(res, status, data) {
  if (res.writableEnded) return;
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = MAX_JSON_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(Object.assign(new Error('Request body too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error('Invalid JSON body'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function isAllowedOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const u = new URL(origin);
    return u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.hostname === '::1';
  } catch {
    return false;
  }
}

function pickFolderNative(initialDir) {
  return new Promise((resolve, reject) => {
    if (process.platform === 'win32') {
      const safeInit = String(initialDir || '').replace(/'/g, "''");
      const ps = [
        'Add-Type -AssemblyName System.Windows.Forms',
        '$dlg = New-Object System.Windows.Forms.FolderBrowserDialog',
        '$dlg.Description = "Proje klasörünü seçin"',
        '$dlg.ShowNewFolderButton = $true',
        safeInit ? `if (Test-Path '${safeInit}') { $dlg.SelectedPath = '${safeInit}' }` : '',
        '$top = New-Object System.Windows.Forms.Form',
        '$top.TopMost = $true',
        'if ($dlg.ShowDialog($top) -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $dlg.SelectedPath }',
      ].filter(Boolean).join('; ');
      const child = spawn('powershell.exe', ['-NoProfile', '-STA', '-Command', ps], {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let out = '';
      child.stdout.on('data', (c) => { out += c.toString('utf8'); });
      child.on('error', reject);
      child.on('close', () => resolve(out.trim() || null));
      return;
    }
    if (process.platform === 'darwin') {
      const child = spawn('osascript', ['-e', 'POSIX path of (choose folder with prompt "Select project folder")'], {
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      let out = '';
      child.stdout.on('data', (c) => { out += c.toString('utf8'); });
      child.on('error', () => resolve(null));
      child.on('close', () => resolve(out.trim() || null));
      return;
    }
    resolve(null);
  });
}

function openStandaloneWindow(url) {
  if (process.platform === 'win32') {
    const candidates = [
      path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    ];
    const browser = candidates.find((p) => fs.existsSync(p));
    if (browser) {
      const child = spawn(browser, [`--app=${url}`, '--window-size=1320,860'], {
        detached: true,
        stdio: 'ignore',
      });
      child.unref();
      return;
    }
    const fallback = spawn('cmd.exe', ['/c', 'start', '', url], {
      detached: true,
      windowsHide: true,
      stdio: 'ignore',
    });
    fallback.unref();
    return;
  }
  const cmd = process.platform === 'darwin' ? 'open' : 'xdg-open';
  const child = spawn(cmd, [url], { detached: true, stdio: 'ignore' });
  child.unref();
}

export function createStudioAppServer({
  host = DEFAULT_HOST,
  port = DEFAULT_PORT,
  defaultWorkspace = resolveDefaultWorkspaceRoot(),
} = {}) {
  const authManager = createMcpAuthManager();
  const accountPool = createMcpAccountPool();
  const settingsStore = createMcpFeatureSettingsStore({ profile: 'antigravity' });
  const handlers = createMcpToolHandlers({ authManager, settingsStore, accountPool });
  const uiCtx = { clientSupportsMcpApps: true };

  function getEffectiveDefaultWorkspace() {
    const prefs = readPrefs();
    if (typeof prefs.workspaceDir === 'string' && prefs.workspaceDir.trim()) {
      try {
        const resolved = path.resolve(prefs.workspaceDir.trim());
        if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) return resolved;
      } catch {}
    }
    return defaultWorkspace;
  }

  function buildFullState() {
    const prefs = readPrefs();
    const effectiveWorkspace = getEffectiveDefaultWorkspace();
    return {
      defaultWorkspace: effectiveWorkspace,
      prefs: {
        workspaceDir: effectiveWorkspace,
        recentWorkspaces: Array.isArray(prefs.recentWorkspaces) ? prefs.recentWorkspaces : [],
        model: typeof prefs.model === 'string' ? prefs.model : 'auto',
        agentMode: typeof prefs.agentMode === 'string' ? prefs.agentMode : AGENT_MODE_FULL,
        thinkingLevel: typeof prefs.thinkingLevel === 'string' ? prefs.thinkingLevel : '1',
      },
      platform: process.platform,
      nodeVersion: process.versions.node,
      pool: accountPool.getPoolStatus({ includeLoginUrl: true }),
      sessions: readSessions().map((s) => ({
        id: s.id,
        title: s.title,
        updatedAt: s.updatedAt,
        workspaceDir: s.workspaceDir || effectiveWorkspace,
        messageCount: Array.isArray(s.messages) ? s.messages.length : 0,
      })),
    };
  }

  async function handleUiAction(args, signal) {
    const res = await handlers.callTool('gemini_account_ui_action', args, { ...uiCtx, signal });
    if (res?.isError) {
      const text = res?.content?.[0]?.text || 'Request failed.';
      throw Object.assign(new Error(text), { status: 400 });
    }
    return res?.structuredContent || { text: res?.content?.[0]?.text || '' };
  }

  const server = http.createServer(async (req, res) => {
    try {
      if (!isAllowedOrigin(req)) {
        sendJson(res, 403, { error: 'Forbidden origin' });
        return;
      }

      const url = new URL(req.url || '/', `http://${host}:${port}`);
      const pathname = url.pathname;

      // ── Static files ──────────────────────────────────────────────────────────
      if (req.method === 'GET' && (pathname === '/' || pathname === '/app.css' || pathname === '/app.js')) {
        const rel = pathname === '/' ? 'index.html' : pathname.slice(1);
        const content = readStaticAsset(rel);
        if (content === null) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const ext = path.extname(rel);
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Cache-Control': 'no-store',
        });
        res.end(content);
        return;
      }

      // ── State & Health ────────────────────────────────────────────────────────
      if (req.method === 'GET' && pathname === '/api/state') {
        sendJson(res, 200, buildFullState());
        return;
      }

      if (req.method === 'POST' && pathname === '/api/prefs') {
        const body = await readJsonBody(req);
        const prefs = savePrefs(body);
        sendJson(res, 200, { prefs });
        return;
      }

      // ── Workspace File Explorer ───────────────────────────────────────────────
      if (req.method === 'GET' && pathname === '/api/files') {
        const dir = url.searchParams.get('dir') || getEffectiveDefaultWorkspace();
        const sub = url.searchParams.get('sub') || '.';
        const exec = createStudioAgentExecutor(dir, AGENT_MODE_READONLY);
        try { savePrefs({ workspaceDir: exec.rootReal }); } catch {}
        const targetAbs = path.resolve(exec.rootReal, sub);
        const relCheck = path.relative(exec.rootReal, targetAbs);
        if (relCheck.startsWith('..') || path.isAbsolute(relCheck)) {
          sendJson(res, 400, { error: 'Path escapes workspace root' });
          return;
        }
        const entries = fs.readdirSync(targetAbs, { withFileTypes: true })
          .filter((e) => e.name !== '.git' && e.name !== 'node_modules')
          .sort((a, b) => {
            if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
            return a.name.localeCompare(b.name);
          })
          .slice(0, 250)
          .map((e) => ({
            name: e.name,
            relPath: path.posix.join(sub === '.' ? '' : sub.replace(/\\/g, '/'), e.name),
            isDir: e.isDirectory(),
          }));
        sendJson(res, 200, { workspaceDir: exec.rootReal, sub, entries });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/file') {
        const dir = url.searchParams.get('dir') || defaultWorkspace;
        const rel = url.searchParams.get('path') || '';
        const exec = createStudioAgentExecutor(dir, AGENT_MODE_READONLY);
        const result = await exec.execute('read', { path: rel, offset: 1, limit: 400 });
        sendJson(res, result.ok ? 200 : 400, result);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/pick-folder') {
        const body = await readJsonBody(req);
        const picked = await pickFolderNative(body.initialDir || getEffectiveDefaultWorkspace());
        let prefs = null;
        if (picked) {
          try { prefs = savePrefs({ workspaceDir: picked }); } catch {}
        }
        sendJson(res, 200, { path: picked, prefs });
        return;
      }

      // ── Chat Sessions Persistence ─────────────────────────────────────────────
      if (req.method === 'GET' && pathname === '/api/sessions') {
        sendJson(res, 200, { sessions: readSessions() });
        return;
      }

      if (req.method === 'GET' && pathname.startsWith('/api/sessions/')) {
        const id = decodeURIComponent(pathname.slice('/api/sessions/'.length));
        const found = readSessions().find((s) => s.id === id);
        if (!found) {
          sendJson(res, 404, { error: 'Session not found' });
          return;
        }
        sendJson(res, 200, { session: found });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/sessions') {
        const body = await readJsonBody(req);
        const sessions = readSessions();
        const id = typeof body.id === 'string' && body.id.trim()
          ? body.id.trim()
          : `chat_${crypto.randomBytes(6).toString('hex')}`;
        const next = {
          id,
          title: typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 80) : 'Yeni Sohbet',
          workspaceDir: typeof body.workspaceDir === 'string' && body.workspaceDir.trim() ? body.workspaceDir.trim() : defaultWorkspace,
          messages: Array.isArray(body.messages) ? body.messages.slice(-80) : [],
          updatedAt: new Date().toISOString(),
        };
        const idx = sessions.findIndex((s) => s.id === id);
        if (idx >= 0) sessions.splice(idx, 1);
        sessions.unshift(next);
        writeSessions(sessions);
        sendJson(res, 200, { session: next });
        return;
      }

      if (req.method === 'DELETE' && pathname.startsWith('/api/sessions/')) {
        const id = decodeURIComponent(pathname.slice('/api/sessions/'.length));
        const sessions = readSessions().filter((s) => s.id !== id);
        writeSessions(sessions);
        sendJson(res, 200, { ok: true });
        return;
      }

      // ── Streaming Chat & Coding Agent (SSE) ───────────────────────────────────
      if (req.method === 'POST' && pathname === '/api/chat/stream') {
        const body = await readJsonBody(req);
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        });

        const controller = new AbortController();
        const onClose = () => {
          if (!res.writableEnded) controller.abort();
        };
        req.on('close', onClose);

        const emit = (event, data) => {
          if (res.writableEnded) return;
          try {
            res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
          } catch {
            // ignore broken pipe
          }
        };

        try {
          const preferredAccountId = typeof body.account_id === 'string' && body.account_id.trim()
            ? body.account_id.trim()
            : null;
          const rawModel = typeof body.model === 'string' && body.model.trim() && body.model.trim() !== 'auto'
            ? body.model.trim()
            : undefined;
          const system = typeof body.system === 'string' && body.system.trim() ? body.system.trim() : undefined;
          const thinkingLevel = body.thinking_level !== undefined ? Number(body.thinking_level) : undefined;
          const rawAgentMode = typeof body.agent_mode === 'string' ? body.agent_mode.trim().toLowerCase() : AGENT_MODE_FULL;
          const agentMode = ALLOWED_AGENT_MODES.includes(rawAgentMode) ? rawAgentMode : AGENT_MODE_FULL;
          const workspaceDir = typeof body.workspace_dir === 'string' && body.workspace_dir.trim()
            ? body.workspace_dir.trim()
            : getEffectiveDefaultWorkspace();
          try { savePrefs({ workspaceDir }); } catch {}

          const rawMessages = Array.isArray(body.messages) ? body.messages : [];
          const sanitized = rawMessages
            .filter((m) => m && typeof m === 'object' && (m.role === 'user' || m.role === 'assistant'))
            .slice(-40)
            .map((m) => ({
              role: m.role,
              content: typeof m.content === 'string' ? m.content : '',
            }));
          if (!sanitized.length || sanitized[sanitized.length - 1].role !== 'user') {
            throw new Error('Last message must be a user message.');
          }

          const hasAttachments = (Array.isArray(body.images) && body.images.length > 0) ||
            (Array.isArray(body.documents) && body.documents.length > 0);

          let result;
          if (hasAttachments || agentMode === AGENT_MODE_OFF) {
            emit('progress', { type: 'turn_start', turn: 1, model: rawModel || 'auto' });
            result = await handleUiAction(
              {
                action: 'studio_chat',
                messages: sanitized,
                agent_mode: agentMode,
                workspace_dir: workspaceDir,
                ...(preferredAccountId ? { account_id: preferredAccountId } : {}),
                ...(rawModel ? { model: rawModel } : {}),
                ...(system ? { system } : {}),
                ...(thinkingLevel !== undefined ? { thinking_level: thinkingLevel } : {}),
                ...(Array.isArray(body.images) && body.images.length ? { images: body.images } : {}),
                ...(Array.isArray(body.documents) && body.documents.length ? { documents: body.documents } : {}),
              },
              controller.signal,
            );
          } else {
            const loopRes = await runStudioAgentLoop({
              runChatTurn: (payload, opts) => handlers.runChatTurn(payload, opts),
              model: rawModel || 'gemini-neon',
              modelExplicit: Boolean(rawModel),
              allowAutoFallback: true,
              thinkingLevel: rawModel === 'gemini-auto' || rawModel === 'gemini-flash-lite' ? undefined : thinkingLevel,
              system,
              messages: sanitized,
              agentMode,
              workspaceDir,
              maxTurns: Number.isInteger(Number(body.max_turns)) ? Number(body.max_turns) : 16,
              preferredAccountId,
              onProgress: (ev) => emit('progress', ev),
              signal: controller.signal,
            });
            result = {
              studioAction: 'studio_chat',
              text: loopRes.content || '',
              model: loopRes.model || rawModel || 'auto',
              ...(loopRes.modelFallbackFrom ? { modelFallbackFrom: loopRes.modelFallbackFrom } : {}),
              account: loopRes.account || null,
              failoverFrom: loopRes.failoverFrom || null,
              incomplete: Boolean(loopRes.incomplete),
              incompleteReason: loopRes.incompleteReason || null,
              usage: loopRes.usage || null,
              agentMode,
              workspaceDir: loopRes.workspaceDir || workspaceDir,
              turns: loopRes.turns,
              toolCalls: loopRes.toolCalls || [],
              pool: accountPool.getPoolStatus({ includeLoginUrl: false }),
            };
          }

          emit('done', result);
        } catch (err) {
          emit('error', {
            code: err?.code || 'STUDIO_ERROR',
            message: err?.message || String(err),
          });
        } finally {
          req.off('close', onClose);
          if (!res.writableEnded) res.end();
        }
        return;
      }

      // ── Search & Media Studio Endpoints ───────────────────────────────────────
      if (req.method === 'POST' && pathname === '/api/search') {
        const body = await readJsonBody(req);
        const data = await handleUiAction({
          action: 'studio_search',
          query: body.query || '',
          ...(body.account_id ? { account_id: body.account_id } : {}),
        });
        sendJson(res, 200, data);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/image') {
        const body = await readJsonBody(req);
        const data = await handleUiAction({
          action: 'studio_generate_image',
          prompt: body.prompt || '',
          aspect_ratio: body.aspect_ratio || '1:1',
          quality: body.quality || 'auto',
          ...(Array.isArray(body.images) && body.images.length ? { images: body.images } : {}),
          ...(body.account_id ? { account_id: body.account_id } : {}),
        });
        sendJson(res, 200, data);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/music') {
        const body = await readJsonBody(req);
        const data = await handleUiAction({
          action: 'studio_generate_music',
          prompt: body.prompt || '',
          format: body.format || 'mp3',
          include_cover: body.include_cover !== false,
          ...(body.account_id ? { account_id: body.account_id } : {}),
        });
        sendJson(res, 200, data);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/video') {
        const body = await readJsonBody(req);
        const data = await handleUiAction({
          action: 'studio_generate_video',
          prompt: body.prompt || '',
          format: body.format || 'mp4',
          aspect_ratio: body.aspect_ratio || '16:9',
          include_thumbnail: body.include_thumbnail !== false,
          ...(Array.isArray(body.images) && body.images.length ? { images: body.images } : {}),
          ...(body.account_id ? { account_id: body.account_id } : {}),
        });
        sendJson(res, 200, data);
        return;
      }

      // ── Multi-Account Pool Endpoints ──────────────────────────────────────────
      if (req.method === 'POST' && pathname === '/api/accounts/add') {
        const data = await handleUiAction({ action: 'pool_add_account', accept_terms: true });
        sendJson(res, 200, { pool: data.pool || accountPool.getPoolStatus({ includeLoginUrl: true }) });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/accounts/complete') {
        const body = await readJsonBody(req);
        const data = await handleUiAction({
          action: 'pool_complete_callback',
          flow_id: body.flow_id,
          callback_url: body.callback_url,
        });
        sendJson(res, 200, { pool: data.pool || accountPool.getPoolStatus({ includeLoginUrl: true }) });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/accounts/cancel') {
        const body = await readJsonBody(req);
        await handleUiAction({ action: 'pool_cancel_login', flow_id: body.flow_id });
        sendJson(res, 200, { pool: accountPool.getPoolStatus({ includeLoginUrl: true }) });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/accounts/select') {
        const body = await readJsonBody(req);
        await handleUiAction({ action: 'pool_select_account', account_id: body.account_id });
        sendJson(res, 200, { pool: accountPool.getPoolStatus({ includeLoginUrl: true }) });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/accounts/toggle') {
        const body = await readJsonBody(req);
        await handleUiAction({
          action: 'pool_set_account_enabled',
          account_id: body.account_id,
          enabled: body.enabled === true,
        });
        sendJson(res, 200, { pool: accountPool.getPoolStatus({ includeLoginUrl: true }) });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/accounts/remove') {
        const body = await readJsonBody(req);
        await handleUiAction({ action: 'pool_remove_account', account_id: body.account_id });
        sendJson(res, 200, { pool: accountPool.getPoolStatus({ includeLoginUrl: true }) });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/accounts/mode') {
        const body = await readJsonBody(req);
        await handleUiAction({ action: 'pool_set_routing_mode', routing_mode: body.routing_mode });
        sendJson(res, 200, { pool: accountPool.getPoolStatus({ includeLoginUrl: true }) });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/accounts/refresh-quota') {
        const body = await readJsonBody(req);
        const data = await handleUiAction({
          action: 'pool_refresh_quota',
          ...(body.account_id ? { account_id: body.account_id } : {}),
        });
        sendJson(res, 200, {
          notice: data.notice || null,
          pool: data.pool || accountPool.getPoolStatus({ includeLoginUrl: true }),
        });
        return;
      }

      sendJson(res, 404, { error: `Unknown endpoint: ${pathname}` });
    } catch (err) {
      sendJson(res, Number(err?.status) || 500, {
        error: err?.message || String(err),
        code: err?.code || 'INTERNAL_ERROR',
      });
    }
  });

  async function listen() {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, resolve);
    });
    const addr = server.address();
    return {
      host: addr.address,
      port: addr.port,
      url: `http://${host}:${addr.port}`,
    };
  }

  function close() {
    try { handlers.dispose(); } catch {}
    try { accountPool.dispose(); } catch {}
    try { server.closeAllConnections(); } catch {}
    server.close();
  }

  return { server, listen, close };
}

const isDirectRun = isSeaApp || (process.argv[1] && path.resolve(process.argv[1]) === __filename);
if (isDirectRun) {
  const args = new Set(process.argv.slice(2));
  const shouldOpen = args.has('--open') || !args.has('--no-open');
  const portIdx = process.argv.indexOf('--port');
  const cliPort = portIdx >= 0 && process.argv[portIdx + 1] ? Number.parseInt(process.argv[portIdx + 1], 10) : DEFAULT_PORT;
  const cwdIdx = process.argv.indexOf('--cwd');
  const cliCwd = cwdIdx >= 0 && process.argv[cwdIdx + 1] ? path.resolve(process.argv[cwdIdx + 1]) : resolveDefaultWorkspaceRoot();

  const app = createStudioAppServer({ port: Number.isFinite(cliPort) ? cliPort : DEFAULT_PORT, defaultWorkspace: cliCwd });
  app.listen().then(({ url }) => {
    process.stdout.write(`\n✦ Gemini Coding Studio çalışıyor: ${url}\n`);
    process.stdout.write(`  Proje klasörü : ${cliCwd}\n`);
    process.stdout.write('  Durdurmak için Ctrl+C\n\n');
    if (shouldOpen) {
      openStandaloneWindow(url);
    }
  }).catch((err) => {
    if (err?.code === 'EADDRINUSE') {
      const existingUrl = `http://${DEFAULT_HOST}:${cliPort}`;
      process.stdout.write(`Gemini Coding Studio zaten açık: ${existingUrl}\n`);
      if (shouldOpen) openStandaloneWindow(existingUrl);
      process.exit(0);
    }
    process.stderr.write(`Sunucu başlatılamadı: ${err?.message || err}\n`);
    process.exit(1);
  });

  process.on('SIGINT', () => { app.close(); process.exit(0); });
  process.on('SIGTERM', () => { app.close(); process.exit(0); });
}
