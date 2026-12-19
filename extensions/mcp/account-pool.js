import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import readline from 'node:readline';
import {
  startLoopbackLogin as defaultStartLoopbackLogin,
  refreshNativeCredential as defaultRefreshNativeCredential,
} from '../../native-wire/oauth-loopback.mjs';
import {
  acceptGoogleMainTerms as defaultAcceptGoogleMainTerms,
  termsFailureCode,
} from '../../src/gateway/terms.mjs';
import { fetchGoogleSubscription as defaultFetchGoogleSubscription } from '../../src/gateway/subscription-transport.mjs';
import { decodeSubscription as defaultDecodeSubscription } from '../../src/gateway/subscription.mjs';
import { identifyGoogleAccount as defaultIdentifyGoogleAccount } from '../../src/gateway/oauth-identity.mjs';
import { DEFAULT_OAUTH_PROFILE } from '../../src/gateway/oauth-client-defaults.mjs';
import { resolveOAuthConfig, computeExpiresAtMs } from '../pi/auth.js';
import {
  DEFAULT_MCP_HOME_DIRNAME,
  readStoredCredential,
  resolveAuthFilePath,
} from './auth.js';

export const DEFAULT_ACCOUNTS_FILENAME = 'accounts.json';
export const POOL_OWNER = 'mcp-gemini-app-pool';
export const POOL_ROUTING_AUTO = 'auto';
export const POOL_ROUTING_MANUAL = 'manual';
export const ALLOWED_POOL_ROUTING_MODES = Object.freeze([POOL_ROUTING_AUTO, POOL_ROUTING_MANUAL]);

const PENDING_LOGIN_TTL_MS = 5 * 60 * 1000;
const LOCK_STALE_MS = 10_000;
const LOCK_TIMEOUT_MS = 3_000;
const SLEEP_BUF = new Int32Array(new SharedArrayBuffer(4));
const EMAIL_RE = /^[^\s@\x00-\x1f\x7f]+@[^\s@\x00-\x1f\x7f]+\.[^\s@\x00-\x1f\x7f]+$/;
const TIER_RANK = Object.freeze({
  ultra: 4,
  pro: 3,
  plus: 2,
  free: 1,
  unknown: 0,
});
const DEFAULT_RATE_LIMIT_COOLDOWN_MS = 60_000;
const DEFAULT_QUOTA_COOLDOWN_MS = 5 * 60_000;

const SAFE_LOGIN_ERROR_MESSAGES = Object.freeze({
  LOGIN_DECLINED: 'Google sign-in was declined.',
  LOGIN_CANCELLED: 'Google sign-in was cancelled.',
  OAUTH_FLOW_EXPIRED: 'Sign-in link expired after 5 minutes. Start a new sign-in to continue.',
  OAUTH_FLOW_NOT_PENDING: 'No active sign-in flow matches that request. Start a new sign-in first.',
  INVALID_CALLBACK_URL: 'Invalid localhost redirect URL. Paste the full redirect URL containing code and state.',
  INVALID_LOGIN_STATE: 'Redirect URL state did not match this sign-in session.',
  LOGIN_ALREADY_USED: 'This sign-in flow has already been completed.',
  OAUTH_LISTENER_UNAVAILABLE: 'Could not bind localhost OAuth callback listener.',
  OAUTH_REFRESH_FAILED: 'Could not exchange a scoped Gemini access token. Try signing in again.',
  OAUTH_LOGIN_FAILED: 'Google OAuth sign-in failed. Try signing in again.',
});

export function resolvePoolFilePath(
  env = process.env,
  {
    poolPathEnv = 'GEMINI_MCP_ACCOUNTS_PATH',
    homeEnv = 'GEMINI_MCP_HOME',
    defaultHomeDirname = DEFAULT_MCP_HOME_DIRNAME,
  } = {},
) {
  const explicit = typeof env?.[poolPathEnv] === 'string' ? env[poolPathEnv].trim() : '';
  if (explicit) return path.resolve(explicit);
  const homeOverride = typeof env?.[homeEnv] === 'string' ? env[homeEnv].trim() : '';
  const dir = homeOverride ? path.resolve(homeOverride) : path.join(os.homedir(), defaultHomeDirname);
  return path.join(dir, DEFAULT_ACCOUNTS_FILENAME);
}

function sleepSyncMs(ms) {
  try {
    Atomics.wait(SLEEP_BUF, 0, 0, ms);
  } catch {
    const end = Date.now() + ms;
    while (Date.now() < end) { /* bounded fallback */ }
  }
}

function assertNotSymlink(targetPath) {
  const stat = fs.lstatSync(targetPath, { throwIfNoEntry: false });
  if (stat && stat.isSymbolicLink()) {
    throw Object.assign(new Error(`Refusing symlinked accounts path: ${targetPath}`), {
      code: 'UNSAFE_AUTH_PATH',
    });
  }
  return stat;
}

function normalizeEmail(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().toLowerCase();
  if (!trimmed || trimmed.length > 254 || !EMAIL_RE.test(trimmed)) return null;
  return trimmed;
}

function normalizeTermsReceipt(entry) {
  const rawAt = typeof entry?.termsAcceptedAt === 'string' ? entry.termsAcceptedAt.trim() : '';
  const acceptedAt = rawAt && Number.isFinite(Date.parse(rawAt)) ? rawAt : null;
  const rawVer = entry?.termsVersion;
  const version = Number.isSafeInteger(rawVer) && rawVer > 0 && rawVer <= 0x7fffffff ? rawVer : null;
  return {
    ...(acceptedAt ? { termsAcceptedAt: acceptedAt } : {}),
    ...(version !== null ? { termsVersion: version } : {}),
  };
}

function normalizeQuotaSummary(quota) {
  if (!quota || typeof quota !== 'object') return null;
  const rows = Array.isArray(quota.rows)
    ? quota.rows.slice(0, 32).map((row) => ({
        label: typeof row?.label === 'string' && row.label ? row.label : 'Usage window',
        remainingPercent: Number.isFinite(row?.remainingPercent)
          ? Math.max(0, Math.min(100, Math.round(row.remainingPercent)))
          : null,
        usedPercent: Number.isFinite(row?.usedPercent)
          ? Math.max(0, Math.min(100, Math.round(row.usedPercent)))
          : null,
        resetText: typeof row?.resetText === 'string' && row.resetText ? row.resetText : null,
        valueText: typeof row?.valueText === 'string' && row.valueText ? row.valueText : null,
      }))
    : [];
  const remainingValues = rows
    .map((r) => r.remainingPercent)
    .filter((v) => typeof v === 'number' && Number.isFinite(v));
  const minRemainingPercent = remainingValues.length ? Math.min(...remainingValues) : null;
  return {
    updatedAt: typeof quota.updatedAt === 'string' && quota.updatedAt ? quota.updatedAt : null,
    rows,
    minRemainingPercent,
  };
}

function makeAccountId() {
  return `acc_${crypto.randomBytes(8).toString('hex')}`;
}

function isPidAlive(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM';
  }
}

function withPoolFileLock(poolPath, fn) {
  const dir = path.dirname(poolPath);
  const existingDir = assertNotSymlink(dir);
  if (!existingDir) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    try { fs.chmodSync(dir, 0o700); } catch {}
  }
  const lockPath = `${poolPath}.lock`;
  const token = `${process.pid}:${crypto.randomBytes(12).toString('hex')}`;
  const deadline = Date.now() + LOCK_TIMEOUT_MS;
  let lockFd = null;
  let lockStat = null;
  while (lockFd === null) {
    try {
      lockFd = fs.openSync(lockPath, 'wx', 0o600);
      fs.writeSync(lockFd, `${token}\n`);
      lockStat = fs.fstatSync(lockFd);
    } catch (err) {
      if (lockFd !== null) {
        try { fs.closeSync(lockFd); } catch {}
        lockFd = null;
      }
      if (err?.code !== 'EEXIST') throw err;
      try {
        const st = fs.lstatSync(lockPath);
        if (st.isFile() && Date.now() - st.mtimeMs > LOCK_STALE_MS) {
          const content = fs.readFileSync(lockPath, 'utf8').trim();
          const holderPid = Number.parseInt(content.split(':')[0], 10);
          if (!Number.isSafeInteger(holderPid) || holderPid <= 0 || !isPidAlive(holderPid)) {
            try { fs.unlinkSync(lockPath); } catch {}
            continue;
          }
        }
      } catch {
        continue;
      }
      if (Date.now() >= deadline) {
        throw Object.assign(new Error(`Timed out waiting for accounts lock: ${lockPath}`), {
          code: 'POOL_LOCK_TIMEOUT',
        });
      }
      sleepSyncMs(15);
    }
  }
  try {
    return fn();
  } finally {
    try {
      if (lockStat) {
        const cur = fs.lstatSync(lockPath);
        if (cur.dev === lockStat.dev && cur.ino === lockStat.ino) {
          fs.unlinkSync(lockPath);
        }
      }
    } catch {}
    try { fs.closeSync(lockFd); } catch {}
  }
}

function writePoolStateAtomic(poolPath, state) {
  const dir = path.dirname(poolPath);
  const existingDir = assertNotSymlink(dir);
  if (!existingDir) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    try { fs.chmodSync(dir, 0o700); } catch {}
  }
  assertNotSymlink(poolPath);
  const serialized = JSON.stringify(state, null, 2) + '\n';
  const tempPath = `${poolPath}.tmp-${process.pid}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  fs.writeFileSync(tempPath, serialized, { mode: 0o600 });
  try { fs.chmodSync(tempPath, 0o600); } catch {}

  let lastErr = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      fs.renameSync(tempPath, poolPath);
      return;
    } catch (err) {
      lastErr = err;
      if (process.platform === 'win32' && (err?.code === 'EPERM' || err?.code === 'EBUSY' || err?.code === 'EACCES')) {
        sleepSyncMs(25 * (attempt + 1));
        continue;
      }
      break;
    }
  }
  try { fs.unlinkSync(tempPath); } catch {}
  throw lastErr;
}

function emptyPoolState() {
  return {
    owner: POOL_OWNER,
    version: 1,
    routingMode: POOL_ROUTING_AUTO,
    activeAccountId: null,
    accounts: [],
  };
}

function normalizeStoredAccount(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const refresh = typeof raw.refresh === 'string' ? raw.refresh.trim() : '';
  if (!refresh) return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : makeAccountId();
  const accountEmail = normalizeEmail(raw.accountEmail);
  const googleSub = typeof raw.googleSub === 'string' && raw.googleSub.trim() ? raw.googleSub.trim() : null;
  const label = (typeof raw.label === 'string' && raw.label.trim())
    ? raw.label.trim()
    : (accountEmail || id);
  const termsReceipt = normalizeTermsReceipt(raw);
  const quota = normalizeQuotaSummary(raw.quota);
  return {
    id,
    label,
    ...(accountEmail ? { accountEmail } : {}),
    ...(googleSub ? { googleSub } : {}),
    refresh,
    access: typeof raw.access === 'string' ? raw.access : '',
    expires: Number.isFinite(raw.expires) ? raw.expires : 0,
    subscriptionTier: typeof raw.subscriptionTier === 'string' && raw.subscriptionTier ? raw.subscriptionTier : 'unknown',
    ...(raw.subscriptionRpc === 'GetUserStatus' ? { subscriptionRpc: 'GetUserStatus' } : {}),
    ...termsReceipt,
    enabled: raw.enabled !== false,
    addedAt: typeof raw.addedAt === 'string' && raw.addedAt ? raw.addedAt : new Date().toISOString(),
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : new Date().toISOString(),
    lastUsedAt: typeof raw.lastUsedAt === 'string' && raw.lastUsedAt ? raw.lastUsedAt : null,
    ...(quota ? { quota } : {}),
  };
}

function normalizePoolState(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return emptyPoolState();
  const routingMode = raw.routingMode === POOL_ROUTING_MANUAL ? POOL_ROUTING_MANUAL : POOL_ROUTING_AUTO;
  const seenIds = new Set();
  const accounts = [];
  if (Array.isArray(raw.accounts)) {
    for (const item of raw.accounts) {
      const normalized = normalizeStoredAccount(item);
      if (!normalized || seenIds.has(normalized.id)) continue;
      seenIds.add(normalized.id);
      accounts.push(normalized);
    }
  }
  let activeAccountId = typeof raw.activeAccountId === 'string' ? raw.activeAccountId.trim() : null;
  if (!activeAccountId || !accounts.some((a) => a.id === activeAccountId)) {
    const firstEnabled = accounts.find((a) => a.enabled);
    activeAccountId = firstEnabled ? firstEnabled.id : (accounts[0]?.id ?? null);
  }
  return {
    owner: POOL_OWNER,
    version: 1,
    routingMode,
    activeAccountId,
    accounts,
  };
}

export function createMcpAccountPool({
  poolPath,
  legacyAuthPath,
  env = process.env,
  defaultProfile = DEFAULT_OAUTH_PROFILE,
  startLoopbackLogin = defaultStartLoopbackLogin,
  refreshNativeCredential = defaultRefreshNativeCredential,
  acceptGoogleMainTerms = defaultAcceptGoogleMainTerms,
  fetchGoogleSubscription = defaultFetchGoogleSubscription,
  decodeSubscription = defaultDecodeSubscription,
  identifyGoogleAccount = defaultIdentifyGoogleAccount,
  now = () => Date.now(),
} = {}) {
  const resolvedPoolPath = poolPath
    ? path.resolve(poolPath)
    : resolvePoolFilePath(env);
  const resolvedLegacyAuthPath = legacyAuthPath
    ? path.resolve(legacyAuthPath)
    : resolveAuthFilePath(env);

  // In-memory runtime state (never persisted as secrets)
  const cooldowns = new Map(); // accountId -> { until: number, reason: string, needsReauth: boolean }
  const inflightRefreshes = new Map(); // accountId -> Promise<accountRecord>
  let activeLoginFlow = null;
  let disposed = false;

  function readStateUnlocked() {
    const stat = assertNotSymlink(resolvedPoolPath);
    if (!stat) {
      // Seed seamlessly from legacy single-account auth.json if present (read-only)
      const legacy = tryReadLegacyAuth();
      if (legacy) {
        const seeded = emptyPoolState();
        seeded.accounts.push(legacy);
        seeded.activeAccountId = legacy.id;
        return seeded;
      }
      return emptyPoolState();
    }
    if (!stat.isFile()) {
      throw Object.assign(new Error(`Accounts path is not a regular file: ${resolvedPoolPath}`), {
        code: 'UNSAFE_AUTH_PATH',
      });
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(resolvedPoolPath, 'utf8'));
      return normalizePoolState(parsed);
    } catch {
      return emptyPoolState();
    }
  }

  function tryReadLegacyAuth() {
    try {
      const stored = readStoredCredential(resolvedLegacyAuthPath);
      if (!stored || !stored.refresh) return null;
      const email = normalizeEmail(stored.accountEmail);
      return normalizeStoredAccount({
        id: `acc_legacy_${crypto.createHash('sha256').update(stored.refresh).digest('hex').slice(0, 10)}`,
        label: email || 'Primary account',
        ...(email ? { accountEmail: email } : {}),
        refresh: stored.refresh,
        access: stored.access || '',
        expires: Number.isFinite(stored.expires) ? stored.expires : 0,
        subscriptionTier: stored.subscriptionTier || 'unknown',
        ...(stored.subscriptionRpc === 'GetUserStatus' ? { subscriptionRpc: 'GetUserStatus' } : {}),
        ...normalizeTermsReceipt(stored),
        enabled: true,
        addedAt: stored.updatedAt || new Date(now()).toISOString(),
        updatedAt: stored.updatedAt || new Date(now()).toISOString(),
      });
    } catch {
      return null;
    }
  }

  function mutateState(mutator) {
    return withPoolFileLock(resolvedPoolPath, () => {
      const state = readStateUnlocked();
      const result = mutator(state);
      // Ensure activeAccountId stays valid
      if (!state.activeAccountId || !state.accounts.some((a) => a.id === state.activeAccountId)) {
        const firstEnabled = state.accounts.find((a) => a.enabled);
        state.activeAccountId = firstEnabled ? firstEnabled.id : (state.accounts[0]?.id ?? null);
      }
      writePoolStateAtomic(resolvedPoolPath, state);
      return { state, result };
    });
  }

  function sanitizeCooldown(accountId) {
    const entry = cooldowns.get(accountId);
    if (!entry) return null;
    if (!entry.needsReauth && entry.until <= now()) {
      cooldowns.delete(accountId);
      return null;
    }
    return {
      until: entry.until > 0 ? new Date(entry.until).toISOString() : null,
      remainingSeconds: entry.until > now() ? Math.ceil((entry.until - now()) / 1000) : 0,
      reason: entry.reason || 'rate_limited',
      needsReauth: Boolean(entry.needsReauth),
    };
  }

  function toPublicAccount(account, activeAccountId) {
    const cd = sanitizeCooldown(account.id);
    return {
      id: account.id,
      label: account.label || account.accountEmail || account.id,
      accountEmail: account.accountEmail ?? null,
      subscriptionTier: account.subscriptionTier || 'unknown',
      subscriptionRpc: account.subscriptionRpc ?? null,
      termsAccepted: Boolean(account.termsAcceptedAt),
      termsVersion: account.termsVersion ?? null,
      termsAcceptedAt: account.termsAcceptedAt ?? null,
      enabled: account.enabled !== false,
      active: account.id === activeAccountId,
      accessTokenValid: Boolean(account.access && account.expires > now() + 60_000),
      expiresAt: account.expires ? new Date(account.expires).toISOString() : null,
      addedAt: account.addedAt ?? null,
      updatedAt: account.updatedAt ?? null,
      lastUsedAt: account.lastUsedAt ?? null,
      quota: account.quota ?? null,
      cooldown: cd,
      healthy: account.enabled !== false && !cd?.needsReauth && !(cd && cd.remainingSeconds > 0),
    };
  }

  function sanitizeLoginError(err, fallbackCode = 'OAUTH_LOGIN_FAILED') {
    const rawCode = typeof err?.code === 'string' && err.code ? err.code : '';
    const code = Object.hasOwn(SAFE_LOGIN_ERROR_MESSAGES, rawCode) ? rawCode : fallbackCode;
    return { code, message: SAFE_LOGIN_ERROR_MESSAGES[code] || SAFE_LOGIN_ERROR_MESSAGES.OAUTH_LOGIN_FAILED };
  }

  async function detectSubscription(accessToken, { signal } = {}) {
    try {
      const { payload } = await fetchGoogleSubscription(accessToken, { signal, timeoutMs: 8000 });
      const sub = decodeSubscription(payload);
      return {
        tier: typeof sub?.tier === 'string' && sub.tier ? sub.tier : 'unknown',
        rpc: sub?.tier && sub.tier !== 'unknown' ? 'GetUserStatus' : null,
      };
    } catch {
      return { tier: 'unknown', rpc: null };
    }
  }

  async function detectIdentity(accessToken, { signal } = {}) {
    if (typeof identifyGoogleAccount !== 'function' || !accessToken) {
      return { email: null, sub: null };
    }
    try {
      const info = await identifyGoogleAccount({ accessToken }, { signal, timeoutMs: 5000 });
      return {
        email: normalizeEmail(info?.email),
        sub: typeof info?.sub === 'string' && info.sub.trim() ? info.sub.trim() : null,
      };
    } catch (err) {
      if (signal?.aborted) throw err;
      return { email: null, sub: null };
    }
  }

  function getPoolStatus({ includeLoginUrl = false } = {}) {
    const state = readStateUnlocked();
    const pending = activeLoginFlow && (activeLoginFlow.state === 'pending' || activeLoginFlow.state === 'finalizing')
      ? snapshotLoginFlow(activeLoginFlow, { includeUrl: includeLoginUrl })
      : null;
    const lastOutcome = activeLoginFlow && (activeLoginFlow.state === 'failed' || activeLoginFlow.state === 'expired' || activeLoginFlow.state === 'cancelled')
      ? snapshotLoginFlow(activeLoginFlow, { includeUrl: false })
      : null;
    const accounts = state.accounts.map((a) => toPublicAccount(a, state.activeAccountId));
    return {
      poolPath: resolvedPoolPath,
      routingMode: state.routingMode,
      activeAccountId: state.activeAccountId,
      totalAccounts: accounts.length,
      enabledAccounts: accounts.filter((a) => a.enabled).length,
      healthyAccounts: accounts.filter((a) => a.healthy).length,
      accounts,
      pendingLogin: pending,
      lastLoginOutcome: lastOutcome,
    };
  }

  function listAccounts() {
    const state = readStateUnlocked();
    return state.accounts.map((a) => toPublicAccount(a, state.activeAccountId));
  }

  function getAccountById(accountId) {
    if (typeof accountId !== 'string' || !accountId.trim()) return null;
    const state = readStateUnlocked();
    return state.accounts.find((a) => a.id === accountId.trim()) ?? null;
  }

  function upsertAccountTokens(tokens, { identity, subscription, termsReceipt, label } = {}) {
    const ts = new Date(now()).toISOString();
    const email = normalizeEmail(identity?.email);
    const sub = typeof identity?.sub === 'string' && identity.sub.trim() ? identity.sub.trim() : null;
    const refresh = tokens.refresh.trim();
    const { result } = mutateState((state) => {
      // Match existing account by googleSub, email, or refresh token so re-login updates in place.
      let existing = state.accounts.find((a) =>
        (sub && a.googleSub && a.googleSub === sub) ||
        (email && a.accountEmail && a.accountEmail === email) ||
        a.refresh === refresh,
      );
      if (existing) {
        existing.refresh = refresh;
        existing.access = tokens.access || '';
        existing.expires = Number.isFinite(tokens.expires) ? tokens.expires : 0;
        if (email) {
          existing.accountEmail = email;
          if (!existing.label || existing.label === existing.id || existing.label === 'Primary account') {
            existing.label = email;
          }
        }
        if (label && typeof label === 'string' && label.trim()) {
          existing.label = label.trim();
        }
        if (sub) existing.googleSub = sub;
        if (subscription?.tier && subscription.tier !== 'unknown') {
          existing.subscriptionTier = subscription.tier;
          if (subscription.rpc) existing.subscriptionRpc = subscription.rpc;
        }
        const mergedTerms = normalizeTermsReceipt(termsReceipt);
        if (mergedTerms.termsAcceptedAt) existing.termsAcceptedAt = mergedTerms.termsAcceptedAt;
        if (mergedTerms.termsVersion !== undefined) existing.termsVersion = mergedTerms.termsVersion;
        existing.enabled = true;
        existing.updatedAt = ts;
        cooldowns.delete(existing.id);
        state.activeAccountId = state.activeAccountId || existing.id;
        return { account: existing, isNew: false };
      }
      const nextAccount = normalizeStoredAccount({
        id: makeAccountId(),
        label: (typeof label === 'string' && label.trim()) || email || `Account ${state.accounts.length + 1}`,
        ...(email ? { accountEmail: email } : {}),
        ...(sub ? { googleSub: sub } : {}),
        refresh,
        access: tokens.access || '',
        expires: Number.isFinite(tokens.expires) ? tokens.expires : 0,
        subscriptionTier: subscription?.tier || 'unknown',
        ...(subscription?.rpc ? { subscriptionRpc: subscription.rpc } : {}),
        ...normalizeTermsReceipt(termsReceipt),
        enabled: true,
        addedAt: ts,
        updatedAt: ts,
        lastUsedAt: null,
      });
      state.accounts.push(nextAccount);
      if (!state.activeAccountId) {
        state.activeAccountId = nextAccount.id;
      }
      return { account: nextAccount, isNew: true };
    });
    return {
      account: toPublicAccount(result.account, readStateUnlocked().activeAccountId),
      isNew: result.isNew,
    };
  }

  function selectAccount(accountId) {
    const id = typeof accountId === 'string' ? accountId.trim() : '';
    if (!id) {
      throw Object.assign(new Error('Account ID is required.'), { code: 'INVALID_ACCOUNT_ID' });
    }
    const { state } = mutateState((s) => {
      const target = s.accounts.find((a) => a.id === id);
      if (!target) {
        throw Object.assign(new Error(`Account not found: ${id}`), { code: 'ACCOUNT_NOT_FOUND' });
      }
      s.activeAccountId = target.id;
      if (target.enabled === false) target.enabled = true;
      return target;
    });
    return getPoolStatus({ includeLoginUrl: false, _state: state });
  }

  function setRoutingMode(mode) {
    const normalized = typeof mode === 'string' ? mode.trim().toLowerCase() : '';
    if (!ALLOWED_POOL_ROUTING_MODES.includes(normalized)) {
      throw Object.assign(
        new Error(`Invalid routing mode "${mode}". Expected: ${ALLOWED_POOL_ROUTING_MODES.join(', ')}`),
        { code: 'INVALID_ROUTING_MODE' },
      );
    }
    mutateState((s) => {
      s.routingMode = normalized;
    });
    return getPoolStatus();
  }

  function setAccountEnabled(accountId, enabled) {
    const id = typeof accountId === 'string' ? accountId.trim() : '';
    if (!id || typeof enabled !== 'boolean') {
      throw Object.assign(new Error('Account ID and boolean enabled flag are required.'), {
        code: 'INVALID_ARGUMENTS',
      });
    }
    mutateState((s) => {
      const target = s.accounts.find((a) => a.id === id);
      if (!target) {
        throw Object.assign(new Error(`Account not found: ${id}`), { code: 'ACCOUNT_NOT_FOUND' });
      }
      target.enabled = enabled;
      target.updatedAt = new Date(now()).toISOString();
      if (!enabled && s.activeAccountId === id) {
        const nextEnabled = s.accounts.find((a) => a.enabled && a.id !== id);
        s.activeAccountId = nextEnabled ? nextEnabled.id : null;
      }
    });
    return getPoolStatus();
  }

  function removeAccount(accountId) {
    const id = typeof accountId === 'string' ? accountId.trim() : '';
    if (!id) {
      throw Object.assign(new Error('Account ID is required.'), { code: 'INVALID_ACCOUNT_ID' });
    }
    let removed = false;
    mutateState((s) => {
      const idx = s.accounts.findIndex((a) => a.id === id);
      if (idx === -1) return false;
      s.accounts.splice(idx, 1);
      cooldowns.delete(id);
      if (s.activeAccountId === id) {
        const nextEnabled = s.accounts.find((a) => a.enabled);
        s.activeAccountId = nextEnabled ? nextEnabled.id : (s.accounts[0]?.id ?? null);
      }
      removed = true;
      return true;
    });
    return { removed, pool: getPoolStatus() };
  }

  function markAccountCooldown(accountId, { reason = 'rate_limited', durationMs, needsReauth = false } = {}) {
    if (!accountId) return;
    const dur = Number.isFinite(durationMs) && durationMs > 0
      ? durationMs
      : (reason === 'quota_exceeded' ? DEFAULT_QUOTA_COOLDOWN_MS : DEFAULT_RATE_LIMIT_COOLDOWN_MS);
    cooldowns.set(accountId, {
      until: needsReauth ? 0 : now() + dur,
      reason,
      needsReauth: Boolean(needsReauth),
    });
  }

  function clearAccountCooldown(accountId) {
    if (accountId) cooldowns.delete(accountId);
  }

  function markAccountUsed(accountId) {
    if (!accountId) return;
    try {
      mutateState((s) => {
        const target = s.accounts.find((a) => a.id === accountId);
        if (target) target.lastUsedAt = new Date(now()).toISOString();
      });
    } catch {
      // Non-fatal telemetry update
    }
  }

  function recordVerifiedSubscription(accountId, tier, rpc = 'GetUserStatus') {
    const normalizedTier = typeof tier === 'string' ? tier.trim().toLowerCase() : '';
    if (!accountId || !normalizedTier || normalizedTier === 'unknown') return false;
    try {
      mutateState((s) => {
        const target = s.accounts.find((a) => a.id === accountId);
        if (!target) return;
        target.subscriptionTier = normalizedTier;
        if (rpc === 'GetUserStatus') target.subscriptionRpc = 'GetUserStatus';
        target.updatedAt = new Date(now()).toISOString();
      });
      return true;
    } catch {
      return false;
    }
  }

  function recordQuotaSnapshot(accountId, rows) {
    if (!accountId) return null;
    const summary = normalizeQuotaSummary({
      updatedAt: new Date(now()).toISOString(),
      rows: Array.isArray(rows) ? rows : [],
    });
    try {
      mutateState((s) => {
        const target = s.accounts.find((a) => a.id === accountId);
        if (!target) return;
        target.quota = summary;
      });
    } catch {
      // Non-fatal cache write
    }
    return summary;
  }

  function scoreAccountForAuto(account, activeAccountId) {
    const cd = sanitizeCooldown(account.id);
    const inReauth = Boolean(cd?.needsReauth);
    const inCooldown = Boolean(cd && cd.remainingSeconds > 0);
    // Health bucket: 0 = healthy, 1 = cooling down, 2 = needs reauth
    const healthBucket = inReauth ? 2 : (inCooldown ? 1 : 0);
    const quotaRemaining = typeof account.quota?.minRemainingPercent === 'number'
      ? account.quota.minRemainingPercent
      : null;
    // Prefer higher remaining quota when known; otherwise prefer activeAccountId & higher tier
    const tierRank = TIER_RANK[account.subscriptionTier] ?? 0;
    const isActiveBonus = account.id === activeAccountId ? 1 : 0;
    const lastUsedMs = account.lastUsedAt ? Date.parse(account.lastUsedAt) || 0 : 0;
    const cooldownUntilMs = cd?.until ? Date.parse(cd.until) || 0 : 0;
    return { healthBucket, cooldownUntilMs, quotaRemaining, isActiveBonus, tierRank, lastUsedMs };
  }

  /**
   * Returns ordered candidate accounts for a request.
   * - If preferredAccountId is passed: starts with that account (if present & enabled).
   *   In manual mode (or allowFailover === false), returns only that account.
   *   In auto mode (allowFailover === true), appends remaining enabled accounts ordered by health/quota.
   * - In manual mode without preferredAccountId: returns only activeAccountId (if enabled).
   * - In auto mode without preferredAccountId: orders all enabled accounts by health -> quota remaining -> active/tier -> LRU.
   */
  function getCandidateOrder({ preferredAccountId = null, allowFailover = null } = {}) {
    const state = readStateUnlocked();
    const enabledAccounts = state.accounts.filter((a) => a.enabled !== false);
    if (!enabledAccounts.length) return [];

    const effectiveFailover = allowFailover !== null
      ? Boolean(allowFailover)
      : state.routingMode === POOL_ROUTING_AUTO;

    const sortedAuto = [...enabledAccounts].sort((a, b) => {
      const sa = scoreAccountForAuto(a, state.activeAccountId);
      const sb = scoreAccountForAuto(b, state.activeAccountId);
      if (sa.healthBucket !== sb.healthBucket) return sa.healthBucket - sb.healthBucket;
      if (sa.healthBucket === 1) return sa.cooldownUntilMs - sb.cooldownUntilMs;
      // If both have known quota and differ noticeably (>= 5%), pick the one with more headroom
      if (sa.quotaRemaining !== null && sb.quotaRemaining !== null) {
        if (Math.abs(sb.quotaRemaining - sa.quotaRemaining) >= 5) {
          return sb.quotaRemaining - sa.quotaRemaining;
        }
      } else if (sa.quotaRemaining !== null && sb.quotaRemaining === null) {
        // Known non-exhausted quota beats unknown; exhausted quota yields to unknown
        if (sa.quotaRemaining <= 0) return 1;
        return -1;
      } else if (sb.quotaRemaining !== null && sa.quotaRemaining === null) {
        if (sb.quotaRemaining <= 0) return -1;
        return 1;
      }
      if (sa.isActiveBonus !== sb.isActiveBonus) return sb.isActiveBonus - sa.isActiveBonus;
      if (sa.tierRank !== sb.tierRank) return sb.tierRank - sa.tierRank;
      return sa.lastUsedMs - sb.lastUsedMs;
    });

    const targetId = preferredAccountId
      ? preferredAccountId.trim()
      : (state.routingMode === POOL_ROUTING_MANUAL ? state.activeAccountId : null);

    if (targetId) {
      const target = enabledAccounts.find((a) => a.id === targetId);
      if (!target) {
        if (preferredAccountId) {
          throw Object.assign(new Error(`Selected account is missing or disabled: ${targetId}`), {
            code: 'ACCOUNT_NOT_FOUND',
          });
        }
        return effectiveFailover ? sortedAuto : [];
      }
      if (!effectiveFailover) {
        return [target];
      }
      return [target, ...sortedAuto.filter((a) => a.id !== target.id)];
    }

    return effectiveFailover ? sortedAuto : sortedAuto.slice(0, 1);
  }

  async function refreshAccountCredential(accountId, { signal } = {}) {
    if (inflightRefreshes.has(accountId)) {
      return inflightRefreshes.get(accountId);
    }
    const promise = (async () => {
      const account = getAccountById(accountId);
      if (!account) {
        throw Object.assign(new Error(`Account not found: ${accountId}`), {
          code: 'ACCOUNT_NOT_FOUND',
        });
      }
      const config = resolveOAuthConfig({ defaultProfile, env });
      let refreshed;
      try {
        refreshed = await refreshNativeCredential(config, account.refresh, { signal });
      } catch (err) {
        const msg = String(err?.message || '').toLowerCase();
        if (msg.includes('invalid_grant') || err?.code === 'invalid_grant' || err?.status === 400) {
          markAccountCooldown(accountId, { reason: 'needs_reauth', needsReauth: true });
          const authErr = Object.assign(
            new Error(`Account ${account.label || account.id} needs to sign in again.`),
            { code: 'OAUTH_INVALID_GRANT', cause: err },
          );
          throw authErr;
        }
        throw err;
      }
      if (!refreshed?.accessToken) {
        throw Object.assign(new Error('OAuth refresh did not return an access token'), {
          code: 'OAUTH_REFRESH_FAILED',
        });
      }
      const expires = computeExpiresAtMs(refreshed.expiresIn, now());
      const nextRefresh = refreshed.refreshToken || account.refresh;
      let updated = null;
      mutateState((s) => {
        const target = s.accounts.find((a) => a.id === accountId);
        if (!target) return;
        target.refresh = nextRefresh;
        target.access = refreshed.accessToken;
        target.expires = expires;
        target.updatedAt = new Date(now()).toISOString();
        updated = { ...target };
      });
      if (!updated) {
        throw Object.assign(new Error('Account was removed during token refresh.'), {
          code: 'ACCOUNT_NOT_FOUND',
        });
      }
      clearAccountCooldown(accountId);
      return updated;
    })();
    inflightRefreshes.set(accountId, promise);
    try {
      return await promise;
    } finally {
      if (inflightRefreshes.get(accountId) === promise) {
        inflightRefreshes.delete(accountId);
      }
    }
  }

  async function getValidAccountCredential(accountId, { signal, forceRefresh = false } = {}) {
    const account = getAccountById(accountId);
    if (!account) {
      throw Object.assign(new Error(`Account not found: ${accountId}`), {
        code: 'ACCOUNT_NOT_FOUND',
      });
    }
    if (!forceRefresh && account.access && account.expires > now() + 60_000) {
      return account;
    }
    return refreshAccountCredential(accountId, { signal });
  }

  async function acceptTermsForAccount(accountId, { signal } = {}) {
    const cred = await getValidAccountCredential(accountId, { signal });
    const res = await acceptGoogleMainTerms(cred.access, { signal, timeoutMs: 15_000 });
    const receipt = normalizeTermsReceipt({
      termsAcceptedAt: res?.acceptedAt || new Date(now()).toISOString(),
      termsVersion: res?.version ?? res?.legacyVersion ?? null,
    });
    mutateState((s) => {
      const target = s.accounts.find((a) => a.id === accountId);
      if (!target) return;
      if (receipt.termsAcceptedAt) target.termsAcceptedAt = receipt.termsAcceptedAt;
      if (receipt.termsVersion !== undefined) target.termsVersion = receipt.termsVersion;
      target.updatedAt = new Date(now()).toISOString();
    });
    return {
      status: 'accepted',
      version: receipt.termsVersion ?? null,
      acceptedAt: receipt.termsAcceptedAt ?? null,
    };
  }

  async function finalizeOAuthTokens(tokens, { config, acceptTerms = true, signal, output = null, assertStillActive = null } = {}) {
    assertStillActive?.();
    if (!tokens || typeof tokens.refreshToken !== 'string' || !tokens.refreshToken) {
      throw Object.assign(new Error('Google OAuth login did not return a refresh token'), {
        code: 'OAUTH_LOGIN_FAILED',
      });
    }
    output?.write('Exchanging scoped Gemini access token…\n');
    const scoped = await refreshNativeCredential(config, tokens.refreshToken, { signal });
    assertStillActive?.();
    if (!scoped?.accessToken) {
      throw Object.assign(new Error('OAuth scoped token exchange did not return an access token'), {
        code: 'OAUTH_REFRESH_FAILED',
      });
    }
    let termsReceipt = {};
    if (acceptTerms === true) {
      output?.write('Submitting explicit Gemini terms acceptance…\n');
      try {
        const res = await acceptGoogleMainTerms(scoped.accessToken, { signal, timeoutMs: 15_000 });
        termsReceipt = normalizeTermsReceipt({
          termsAcceptedAt: res?.acceptedAt || new Date(now()).toISOString(),
          termsVersion: res?.version ?? res?.legacyVersion ?? null,
        });
      } catch (err) {
        if (signal?.aborted) throw err;
        // Non-fatal; user can accept terms manually in panel if needed.
        void termsFailureCode;
      }
      assertStillActive?.();
    }
    output?.write('Checking account identity and subscription tier…\n');
    const [subscription, identity] = await Promise.all([
      detectSubscription(scoped.accessToken, { signal }),
      detectIdentity(scoped.accessToken, { signal }),
    ]);
    assertStillActive?.();
    const expires = computeExpiresAtMs(scoped.expiresIn, now());
    return upsertAccountTokens(
      {
        refresh: scoped.refreshToken || tokens.refreshToken,
        access: scoped.accessToken,
        expires,
      },
      { identity, subscription, termsReceipt },
    );
  }

  function snapshotLoginFlow(flow, { includeUrl = false } = {}) {
    if (!flow) return null;
    return {
      flowId: flow.flowId,
      state: flow.state,
      ...(includeUrl && flow.state === 'pending' && flow.authorizationUrl ? { authorizationUrl: flow.authorizationUrl } : {}),
      acceptTerms: flow.acceptTerms,
      startedAt: new Date(flow.startedAt).toISOString(),
      expiresAt: new Date(flow.expiresAt).toISOString(),
      ...(flow.addedAccount ? { addedAccount: flow.addedAccount } : {}),
      ...(flow.errorCode ? { errorCode: flow.errorCode } : {}),
      ...(flow.errorMessage ? { errorMessage: flow.errorMessage } : {}),
    };
  }

  function terminateLoginFlow(flow, nextState, reason = 'LOGIN_CANCELLED', errorInfo = null) {
    if (!flow) return null;
    if (flow.timer) {
      clearTimeout(flow.timer);
      flow.timer = null;
    }
    const isActive = flow.state === 'starting' || flow.state === 'pending' || flow.state === 'finalizing';
    if (isActive) {
      flow.state = nextState;
      flow.authorizationUrl = null;
      if (errorInfo) {
        flow.errorCode = errorInfo.code;
        flow.errorMessage = errorInfo.message;
      } else if (nextState === 'expired') {
        flow.errorCode = 'OAUTH_FLOW_EXPIRED';
        flow.errorMessage = SAFE_LOGIN_ERROR_MESSAGES.OAUTH_FLOW_EXPIRED;
      }
      try { flow.abortController.abort(Object.assign(new Error(reason), { code: reason })); } catch {}
      try { flow.session?.close(reason); } catch {}
    }
    flow.session = null;
    return snapshotLoginFlow(flow);
  }

  function closePendingLoginFlow(reason = 'LOGIN_CANCELLED') {
    if (!activeLoginFlow) return null;
    return terminateLoginFlow(activeLoginFlow, reason === 'OAUTH_FLOW_EXPIRED' ? 'expired' : 'cancelled', reason);
  }

  async function beginAddAccount({ acceptTerms = true } = {}) {
    if (disposed) {
      throw Object.assign(new Error('Account pool is shutting down.'), { code: 'LOGIN_CANCELLED' });
    }
    closePendingLoginFlow('LOGIN_SUPERSEDED');
    const config = resolveOAuthConfig({ defaultProfile, env });
    const startedAt = now();
    const flow = {
      flowId: crypto.randomBytes(12).toString('hex'),
      state: 'starting',
      authorizationUrl: null,
      acceptTerms: acceptTerms === true,
      startedAt,
      expiresAt: startedAt + PENDING_LOGIN_TTL_MS,
      addedAccount: null,
      errorCode: null,
      errorMessage: null,
      abortController: new AbortController(),
      session: null,
      timer: null,
      completion: null,
    };
    activeLoginFlow = flow;
    let session;
    try {
      session = await startLoopbackLogin(config, { signal: flow.abortController.signal });
    } catch (err) {
      const safe = sanitizeLoginError(err, 'OAUTH_LISTENER_UNAVAILABLE');
      terminateLoginFlow(flow, 'failed', safe.code, safe);
      throw Object.assign(new Error(safe.message), { code: safe.code });
    }
    if (disposed || activeLoginFlow !== flow || flow.state !== 'starting' || flow.abortController.signal.aborted) {
      try { session?.close('LOGIN_SUPERSEDED'); } catch {}
      throw Object.assign(new Error(SAFE_LOGIN_ERROR_MESSAGES.LOGIN_CANCELLED), { code: 'LOGIN_CANCELLED' });
    }
    const authUrl = typeof session?.authorizationUrl === 'string' && session.authorizationUrl.trim()
      ? session.authorizationUrl.trim()
      : '';
    if (!authUrl) {
      try { session?.close('INVALID_LOGIN_URL'); } catch {}
      const safe = sanitizeLoginError(null, 'OAUTH_LOGIN_FAILED');
      terminateLoginFlow(flow, 'failed', safe.code, safe);
      throw Object.assign(new Error(safe.message), { code: safe.code });
    }
    flow.session = session;
    flow.authorizationUrl = authUrl;
    flow.state = 'pending';
    flow.timer = setTimeout(() => {
      if (activeLoginFlow === flow && (flow.state === 'pending' || flow.state === 'finalizing')) {
        terminateLoginFlow(flow, 'expired', 'OAUTH_FLOW_EXPIRED');
      }
    }, PENDING_LOGIN_TTL_MS);
    flow.timer.unref?.();

    const assertStillActive = () => {
      if (
        disposed ||
        activeLoginFlow !== flow ||
        flow.abortController.signal.aborted ||
        (flow.state !== 'pending' && flow.state !== 'finalizing') ||
        now() >= flow.expiresAt
      ) {
        throw Object.assign(new Error(SAFE_LOGIN_ERROR_MESSAGES.LOGIN_CANCELLED), { code: 'LOGIN_CANCELLED' });
      }
    };

    flow.completion = Promise.resolve()
      .then(() => session.done)
      .then(async (tokens) => {
        assertStillActive();
        flow.state = 'finalizing';
        flow.authorizationUrl = null;
        const { account, isNew } = await finalizeOAuthTokens(tokens, {
          config,
          acceptTerms: flow.acceptTerms,
          signal: flow.abortController.signal,
          assertStillActive,
        });
        if (activeLoginFlow === flow && flow.state === 'finalizing' && !flow.abortController.signal.aborted) {
          flow.state = 'completed';
          flow.addedAccount = { ...account, isNew };
        }
      })
      .catch((err) => {
        if (flow.state !== 'pending' && flow.state !== 'finalizing') return;
        const safe = sanitizeLoginError(err, 'OAUTH_LOGIN_FAILED');
        terminateLoginFlow(flow, safe.code === 'LOGIN_CANCELLED' ? 'cancelled' : 'failed', safe.code, safe);
      })
      .finally(() => {
        if (flow.timer) {
          clearTimeout(flow.timer);
          flow.timer = null;
        }
        try { flow.session?.close('LOGIN_CLEANUP'); } catch {}
        flow.session = null;
      });

    return snapshotLoginFlow(flow, { includeUrl: true });
  }

  function getLoginFlow(flowId, { includeUrl = false } = {}) {
    if (!activeLoginFlow) return null;
    if (flowId && activeLoginFlow.flowId !== flowId) return null;
    return snapshotLoginFlow(activeLoginFlow, { includeUrl });
  }

  async function completeAddAccountCallback(flowId, callbackUrl) {
    const flow = activeLoginFlow;
    if (!flow || (flowId && flow.flowId !== flowId)) {
      throw Object.assign(new Error(SAFE_LOGIN_ERROR_MESSAGES.OAUTH_FLOW_NOT_PENDING), {
        code: 'OAUTH_FLOW_NOT_PENDING',
      });
    }
    if (flow.state !== 'pending' || !flow.session) {
      const code = flow.state === 'expired' ? 'OAUTH_FLOW_EXPIRED' : 'OAUTH_FLOW_NOT_PENDING';
      throw Object.assign(new Error(SAFE_LOGIN_ERROR_MESSAGES[code]), { code });
    }
    const raw = typeof callbackUrl === 'string' ? callbackUrl.trim() : '';
    if (!raw || raw.length > 8192) {
      throw Object.assign(new Error(SAFE_LOGIN_ERROR_MESSAGES.INVALID_CALLBACK_URL), {
        code: 'INVALID_CALLBACK_URL',
      });
    }
    try {
      await flow.session.completeCallbackUrl(raw);
    } catch (err) {
      const safe = sanitizeLoginError(err, 'INVALID_CALLBACK_URL');
      throw Object.assign(new Error(safe.message), { code: safe.code });
    }
    await flow.completion;
    return snapshotLoginFlow(flow);
  }

  function cancelAddAccount(flowId) {
    if (!activeLoginFlow) return null;
    if (flowId && activeLoginFlow.flowId !== flowId) return null;
    return closePendingLoginFlow('LOGIN_CANCELLED');
  }

  async function addAccountInteractive({ remote = false, acceptTerms = true, signal, input = process.stdin, output = process.stderr } = {}) {
    closePendingLoginFlow('LOGIN_SUPERSEDED');
    const config = resolveOAuthConfig({ defaultProfile, env });
    const session = await startLoopbackLogin(config, { signal });
    let closed = false;
    const closeSession = (reason = 'LOGIN_CANCELLED') => {
      if (closed) return;
      closed = true;
      try { session.close(reason); } catch {}
    };
    const onAbort = () => closeSession('LOGIN_CANCELLED');
    signal?.addEventListener('abort', onAbort, { once: true });
    let rl = null;
    try {
      const authUrl = typeof session?.authorizationUrl === 'string' ? session.authorizationUrl.trim() : '';
      if (!authUrl) throw new Error('OAuth loopback login did not return an authorization URL');
      output.write('\nGoogle Gemini Multi-Account OAuth Sign-In\n');
      output.write('Open this URL in your browser (use a different Google account or browser profile):\n\n');
      output.write(`  ${authUrl}\n\n`);
      if (remote) {
        output.write('Paste the full localhost redirect URL containing code=:\n');
        rl = readline.createInterface({ input, output });
        const pasted = await new Promise((resolve, reject) => {
          rl.once('line', (line) => resolve(line.trim()));
          rl.once('close', () => reject(new Error('LOGIN_CANCELLED')));
          signal?.addEventListener('abort', () => reject(new Error('LOGIN_CANCELLED')), { once: true });
        });
        if (!pasted || !pasted.includes('code=')) {
          throw new Error('Expected the full localhost redirect URL containing code=');
        }
        await session.completeCallbackUrl(pasted);
      } else {
        output.write('Waiting for Google OAuth callback on localhost…\n');
      }
      const tokens = await session.done;
      const { account, isNew } = await finalizeOAuthTokens(tokens, { config, acceptTerms, signal, output });
      return { account, isNew, poolPath: resolvedPoolPath };
    } finally {
      rl?.close();
      signal?.removeEventListener('abort', onAbort);
      closeSession('LOGIN_CLEANUP');
    }
  }

  function dispose() {
    disposed = true;
    closePendingLoginFlow('SERVER_SHUTDOWN');
  }

  return {
    poolPath: resolvedPoolPath,
    getPoolStatus,
    listAccounts,
    getAccountById,
    selectAccount,
    setRoutingMode,
    setAccountEnabled,
    removeAccount,
    markAccountCooldown,
    clearAccountCooldown,
    markAccountUsed,
    recordVerifiedSubscription,
    recordQuotaSnapshot,
    getCandidateOrder,
    getValidAccountCredential,
    acceptTermsForAccount,
    upsertAccountTokens,
    beginAddAccount,
    getLoginFlow,
    completeAddAccountCallback,
    cancelAddAccount,
    addAccountInteractive,
    dispose,
  };
}
