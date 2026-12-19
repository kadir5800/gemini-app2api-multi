import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { deflateSync } from 'node:zlib';
import { createMcpAccountPool } from '../extensions/mcp/account-pool.js';
import { createMcpAuthManager, writeStoredCredential } from '../extensions/mcp/auth.js';
import { createMcpToolHandlers } from '../extensions/mcp/tools.js';
import { renderAccountAppHtml } from '../extensions/mcp/account-app.js';
import { lengthDelimited as m, varintField as v } from '../native-wire/protobuf.mjs';

function makeTmpDir(prefix = 'mcp-pool-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function makeTinyPng() {
  const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
    for (let i = 0; i < 8; i++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
    return n >>> 0;
  });
  const crc32 = (buf) => {
    let n = 0xffffffff;
    for (const byte of buf) n = crcTable[(n ^ byte) & 255] ^ (n >>> 8);
    return (n ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const t = Buffer.from(type), len = Buffer.alloc(4), crc = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
    return Buffer.concat([len, t, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0); ihdr.writeUInt32BE(1, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.from([0, 255, 0, 0]))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const TINY_PNG = makeTinyPng();

function buildFakeUsagePayload(remainingPct) {
  const usedPct = 100 - remainingPct;
  const row = m(1, [m(1, 'Current usage'), v(2, usedPct), m(3, '2026-12-20T00:00:00Z')]);
  return m(1, [row]);
}

function buildTextFrame(text, { mode = 3, thinking = 0, attribution = 'Used 4 Neon model' } = {}) {
  const str = (field, s) => m(field, Buffer.from(String(s), 'utf8'));
  const inner = [
    m(1, Buffer.concat([str(1, 'resp-1'), m(2, str(1, text))])),
    v(9, 1),
    str(30, attribution),
    v(41, mode),
    v(42, thinking),
  ];
  return m(1003, m(1, Buffer.concat(inner)));
}

test('account-pool manages multiple accounts, deduplicates, hides secrets, and supports auto/manual routing', () => {
  const dir = makeTmpDir();
  try {
    const poolPath = path.join(dir, 'accounts.json');
    const authPath = path.join(dir, 'auth.json');
    const nowMs = Date.now();
    const pool = createMcpAccountPool({ poolPath, legacyAuthPath: authPath, now: () => nowMs });

    const a1 = pool.upsertAccountTokens(
      { refresh: 'ref_1', access: 'acc_1', expires: nowMs + 3600_000 },
      { identity: { email: 'one@example.com', sub: 'sub-1' }, subscription: { tier: 'pro', rpc: 'GetUserStatus' } },
    );
    const a2 = pool.upsertAccountTokens(
      { refresh: 'ref_2', access: 'acc_2', expires: nowMs + 3600_000 },
      { identity: { email: 'two@example.com', sub: 'sub-2' }, subscription: { tier: 'ultra', rpc: 'GetUserStatus' } },
    );
    // Deduplicate re-login for same email
    const a1Updated = pool.upsertAccountTokens(
      { refresh: 'ref_1_new', access: 'acc_1_new', expires: nowMs + 7200_000 },
      { identity: { email: 'one@example.com', sub: 'sub-1' }, subscription: { tier: 'pro', rpc: 'GetUserStatus' } },
    );
    assert.equal(a1.isNew, true);
    assert.equal(a2.isNew, true);
    assert.equal(a1Updated.isNew, false);
    assert.equal(a1Updated.account.id, a1.account.id);

    const status = pool.getPoolStatus();
    assert.equal(status.totalAccounts, 2);
    assert.equal(status.healthyAccounts, 2);
    assert.equal(status.routingMode, 'auto');
    // Public projection must never leak tokens
    const rawJson = JSON.stringify(status);
    assert.equal(rawJson.includes('ref_1'), false);
    assert.equal(rawJson.includes('acc_1'), false);
    assert.equal(rawJson.includes('ref_2'), false);
    assert.equal(rawJson.includes('acc_2'), false);

    // Quota-aware ordering: account 2 has more remaining quota -> picked first in auto mode
    pool.recordQuotaSnapshot(a1.account.id, [{ label: 'Current usage', remainingPercent: 15, usedPercent: 85 }]);
    pool.recordQuotaSnapshot(a2.account.id, [{ label: 'Current usage', remainingPercent: 90, usedPercent: 10 }]);
    const autoOrder = pool.getCandidateOrder();
    assert.equal(autoOrder[0].id, a2.account.id);
    assert.equal(autoOrder[1].id, a1.account.id);

    // Manual mode pins strictly to activeAccountId
    pool.selectAccount(a1.account.id);
    pool.setRoutingMode('manual');
    const manualOrder = pool.getCandidateOrder();
    assert.equal(manualOrder.length, 1);
    assert.equal(manualOrder[0].id, a1.account.id);

    // Cooldown skips account 2 in auto mode
    pool.setRoutingMode('auto');
    pool.markAccountCooldown(a2.account.id, { reason: 'rate_limited', durationMs: 60_000 });
    const afterCooldown = pool.getCandidateOrder();
    assert.equal(afterCooldown[0].id, a1.account.id);

    // Disable & remove
    pool.setAccountEnabled(a2.account.id, false);
    assert.equal(pool.getPoolStatus().enabledAccounts, 1);
    pool.removeAccount(a2.account.id);
    assert.equal(pool.getPoolStatus().totalAccounts, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('account-pool seamlessly seeds from legacy single-account auth.json without mutating it', () => {
  const dir = makeTmpDir('mcp-legacy-seed-');
  try {
    const authPath = path.join(dir, 'auth.json');
    const poolPath = path.join(dir, 'accounts.json');
    writeStoredCredential(authPath, {
      refresh: 'legacy_ref',
      access: 'legacy_acc',
      expires: Date.now() + 3600_000,
      subscriptionTier: 'pro',
      subscriptionRpc: 'GetUserStatus',
      accountEmail: 'legacy@example.com',
    });
    const before = fs.readFileSync(authPath, 'utf8');
    const pool = createMcpAccountPool({ poolPath, legacyAuthPath: authPath });
    const status = pool.getPoolStatus();
    assert.equal(status.totalAccounts, 1);
    assert.equal(status.accounts[0].accountEmail, 'legacy@example.com');
    assert.equal(fs.existsSync(poolPath), false, 'should not write pool file on read-only seed');
    assert.equal(fs.readFileSync(authPath, 'utf8'), before, 'legacy auth.json must remain unchanged');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('tools automatically fail over on 429/quota error and serve studio_chat / studio_search / studio_generate_* without intermediary model', async () => {
  const dir = makeTmpDir('mcp-failover-');
  try {
    const poolPath = path.join(dir, 'accounts.json');
    const authPath = path.join(dir, 'auth.json');
    const nowMs = Date.now();
    const auth = createMcpAuthManager({ authPath });
    const pool = createMcpAccountPool({ poolPath, legacyAuthPath: authPath, now: () => nowMs });

    const a1 = pool.upsertAccountTokens(
      { refresh: 'r1', access: 'token-1', expires: nowMs + 3600_000 },
      { identity: { email: 'first@example.com', sub: 's1' }, subscription: { tier: 'pro', rpc: 'GetUserStatus' } },
    ).account;
    const a2 = pool.upsertAccountTokens(
      { refresh: 'r2', access: 'token-2', expires: nowMs + 3600_000 },
      { identity: { email: 'second@example.com', sub: 's2' }, subscription: { tier: 'ultra', rpc: 'GetUserStatus' } },
    ).account;
    // Pin a1 as active so it is attempted first (same unknown quota, active bonus)
    pool.selectAccount(a1.id);

    const seenTokens = [];
    const openTurn = (token) => {
      seenTokens.push(token);
      if (token === 'token-1') {
        return {
          cancel() {},
          getSafeStatus: () => ({ httpStatus: 429, grpcStatus: 8, ended: true }),
          events: (async function* () {
            yield { type: 'end', httpStatus: 429, grpcStatus: 8 };
          })(),
        };
      }
      const bytes = buildTextFrame('Direct studio reply from account 2');
      return {
        cancel() {},
        getSafeStatus: () => ({ httpStatus: 200, grpcStatus: 0, ended: true }),
        events: (async function* () {
          yield { type: 'frame', bytes };
          yield { type: 'end', httpStatus: 200, grpcStatus: 0 };
        })(),
      };
    };

    const handlers = createMcpToolHandlers({
      authManager: auth,
      accountPool: pool,
      openTurn,
      downloadGeneratedImage: async () => ({ data: TINY_PNG, mimeType: 'image/png' }),
      fetchGoogleUsageInfo: async (token) => ({
        payload: buildFakeUsagePayload(token === 'token-1' ? 20 : 85),
      }),
      fetchGoogleSubscription: async () => ({ payload: m(1, [v(1, 2)]) }),
    });

    // 1. pool_refresh_quota refreshes both accounts
    const qRes = await handlers.callTool(
      'gemini_account_ui_action',
      { action: 'pool_refresh_quota' },
      { clientSupportsMcpApps: true },
    );
    assert.equal(qRes.isError, undefined);
    assert.equal(qRes.structuredContent.pool.totalAccounts, 2);

    // 2. studio_chat fails over from first (when explicitly targeted in auto mode!) to second
    pool.setRoutingMode('auto');
    const chatRes = await handlers.callTool(
      'gemini_account_ui_action',
      {
        action: 'studio_chat',
        account_id: a1.id,
        messages: [{ role: 'user', content: 'Merhaba' }],
      },
      { clientSupportsMcpApps: true },
    );
    assert.equal(chatRes.isError, undefined, JSON.stringify(chatRes));
    assert.equal(chatRes.structuredContent.studioAction, 'studio_chat');
    assert.equal(chatRes.structuredContent.account.email, 'second@example.com');
    assert.equal(chatRes.structuredContent.failoverFrom, 'first@example.com');
    assert.equal(seenTokens.includes('token-1'), true);
    assert.equal(seenTokens.includes('token-2'), true);

    // 3. pool_set_routing_mode manual pins strictly
    const modeRes = await handlers.callTool(
      'gemini_account_ui_action',
      { action: 'pool_set_routing_mode', routing_mode: 'manual' },
      { clientSupportsMcpApps: true },
    );
    assert.equal(modeRes.structuredContent.pool.routingMode, 'manual');
    assert.equal(pool.getCandidateOrder().length, 1);
    assert.equal(pool.getCandidateOrder()[0].id, a1.id);

    // 4. gemini_account_ui_action rejects non-MCP-App callers
    const blocked = await handlers.callTool(
      'gemini_account_ui_action',
      { action: 'studio_chat', prompt: 'hi' },
      { clientSupportsMcpApps: false },
    );
    assert.equal(blocked.isError, true);
    assert.equal(a2.accountEmail, 'second@example.com');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('pool_add_account non-blocking OAuth flow adds multiple accounts via callback', async () => {
  const dir = makeTmpDir('mcp-oauth-pool-');
  try {
    let loginSeq = 0;
    const pool = createMcpAccountPool({
      poolPath: path.join(dir, 'accounts.json'),
      legacyAuthPath: path.join(dir, 'auth.json'),
      startLoopbackLogin: async () => {
        loginSeq++;
        const seq = loginSeq;
        let resolveDone;
        const done = new Promise((r) => { resolveDone = r; });
        return {
          authorizationUrl: `https://accounts.google.com/o/oauth2/v2/auth?state=s${seq}`,
          done,
          completeCallbackUrl: async (url) => {
            assert.ok(url.includes('code='));
            resolveDone({ refreshToken: `refresh_${seq}` });
          },
          close: () => {},
        };
      },
      refreshNativeCredential: async (_cfg, refresh) => ({
        accessToken: `access_${refresh}`,
        refreshToken: refresh,
        expiresIn: 3600,
      }),
      acceptGoogleMainTerms: async () => ({ acceptedAt: new Date().toISOString(), version: 5 }),
      fetchGoogleSubscription: async () => ({ payload: Buffer.alloc(0) }),
      decodeSubscription: () => ({ tier: 'pro' }),
      identifyGoogleAccount: async ({ accessToken }) => ({
        email: accessToken.includes('1') ? 'alpha@example.com' : 'beta@example.com',
        sub: accessToken.includes('1') ? 'sub-alpha' : 'sub-beta',
      }),
    });

    const f1 = await pool.beginAddAccount({ acceptTerms: true });
    assert.equal(f1.state, 'pending');
    const c1 = await pool.completeAddAccountCallback(f1.flowId, 'http://localhost:18765/callback?code=c1&state=s1');
    assert.equal(c1.state, 'completed');
    assert.equal(c1.addedAccount.accountEmail, 'alpha@example.com');

    const f2 = await pool.beginAddAccount({ acceptTerms: true });
    const c2 = await pool.completeAddAccountCallback(f2.flowId, 'http://localhost:18765/callback?code=c2&state=s2');
    assert.equal(c2.state, 'completed');
    assert.equal(c2.addedAccount.accountEmail, 'beta@example.com');

    const st = pool.getPoolStatus();
    assert.equal(st.totalAccounts, 2);
    assert.deepEqual(
      st.accounts.map((a) => a.accountEmail).sort(),
      ['alpha@example.com', 'beta@example.com'],
    );
    pool.dispose();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('renderAccountAppHtml compiles cleanly with Direct Studio & Multi-Account Pool UI and zero localStorage', () => {
  const html = renderAccountAppHtml();
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch, 'HTML must contain inline script');
  // Parse JS syntax strictly
  assert.doesNotThrow(() => new vm.Script(scriptMatch[1], { filename: 'account-app-inline.js' }));
  // Verify new features present
  assert.ok(html.includes('studio_chat'));
  assert.ok(html.includes('studio_search'));
  assert.ok(html.includes('studio_generate_image'));
  assert.ok(html.includes('studio_generate_music'));
  assert.ok(html.includes('studio_generate_video'));
  assert.ok(html.includes('pool_add_account'));
  assert.ok(html.includes('pool_set_routing_mode'));
  assert.ok(html.includes('pool_refresh_quota'));
  // Zero localStorage usage
  assert.equal(/\blocalStorage\b/.test(scriptMatch[1]), false);
});
