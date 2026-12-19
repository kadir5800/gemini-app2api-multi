/**
 * Self-contained CSS and browser JS for the Multi-Account Pool & Direct Studio
 * tabs embedded inside the Antigravity MCP App panel (account-app.js).
 * Zero external dependencies, zero localStorage, safe DOM construction only.
 */

export const STUDIO_PANEL_CSS = `
  .studio-tabs {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 4px;
    padding: 4px;
    border-radius: 10px;
    background: var(--surface, rgba(255,255,255,0.04));
    border: 1px solid var(--border-subtle, rgba(255,255,255,0.09));
    margin-bottom: 10px;
  }
  .studio-tab {
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--fg-muted, #9aa0a6);
    font-size: 12px;
    font-weight: 600;
    padding: 7px 6px;
    cursor: pointer;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    transition: background 120ms ease, color 120ms ease;
  }
  .studio-tab:hover:not(.active) {
    color: var(--fg, #e8eaed);
    background: rgba(255,255,255,0.05);
  }
  .studio-tab.active {
    background: var(--accent, #4c8df6);
    color: #fff;
  }
  .pool-routing-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
    padding: 8px 10px;
    border-radius: 9px;
    background: var(--bg, rgba(0,0,0,0.2));
    border: 1px solid var(--border-subtle, rgba(255,255,255,0.09));
    margin-bottom: 10px;
  }
  .pool-mode-group {
    display: inline-flex;
    gap: 4px;
  }
  .pool-account-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .pool-account-card {
    padding: 10px 12px;
    border-radius: 10px;
    border: 1px solid var(--border-subtle, rgba(255,255,255,0.1));
    background: var(--bg, rgba(0,0,0,0.18));
    display: flex;
    flex-direction: column;
    gap: 7px;
  }
  .pool-account-card.is-active {
    border-color: var(--accent, #4c8df6);
  }
  .pool-account-card.is-disabled {
    opacity: 0.62;
  }
  .pool-account-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }
  .pool-account-id {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .pool-account-email {
    font-size: 13px;
    font-weight: 600;
    color: var(--fg, #e8eaed);
    word-break: break-all;
  }
  .pool-badges {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 4px;
    align-items: center;
  }
  .pool-badge {
    font-size: 10px;
    font-weight: 600;
    padding: 2px 6px;
    border-radius: 999px;
    border: 1px solid var(--border-subtle, rgba(255,255,255,0.12));
    color: var(--fg-muted, #9aa0a6);
    text-transform: uppercase;
    letter-spacing: 0.02em;
  }
  .pool-badge.ok { color: #56d364; border-color: rgba(86,211,100,0.35); background: rgba(86,211,100,0.1); }
  .pool-badge.warn { color: #e3b341; border-color: rgba(227,179,65,0.35); background: rgba(227,179,65,0.1); }
  .pool-badge.err { color: #f85149; border-color: rgba(248,81,73,0.35); background: rgba(248,81,73,0.1); }
  .pool-badge.accent { color: #79b8ff; border-color: rgba(76,141,246,0.45); background: rgba(76,141,246,0.12); }
  .pool-account-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .pool-quota-mini {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .pool-quota-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 76px 38px;
    align-items: center;
    gap: 8px;
    font-size: 11px;
    color: var(--fg-muted, #9aa0a6);
  }
  .pool-quota-track {
    height: 6px;
    border-radius: 999px;
    background: rgba(255,255,255,0.09);
    overflow: hidden;
  }
  .pool-quota-fill {
    height: 100%;
    border-radius: 999px;
    background: var(--accent, #4c8df6);
  }
  .studio-mode-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    margin-bottom: 10px;
  }
  .studio-mode-pill {
    border: 1px solid var(--border-subtle, rgba(255,255,255,0.12));
    border-radius: 999px;
    background: transparent;
    color: var(--fg-muted, #9aa0a6);
    font-size: 11px;
    font-weight: 600;
    padding: 5px 10px;
    cursor: pointer;
  }
  .studio-mode-pill.active {
    background: var(--accent, #4c8df6);
    border-color: var(--accent, #4c8df6);
    color: #fff;
  }
  .studio-controls-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
    gap: 6px;
    margin-bottom: 8px;
  }
  .studio-field {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .studio-field label {
    font-size: 10px;
    font-weight: 600;
    color: var(--fg-muted, #9aa0a6);
    text-transform: uppercase;
    letter-spacing: 0.03em;
  }
  .studio-textarea {
    width: 100%;
    min-height: 76px;
    max-height: 220px;
    resize: vertical;
    box-sizing: border-box;
    border-radius: 9px;
    border: 1px solid var(--border-subtle, rgba(255,255,255,0.14));
    background: var(--bg, rgba(0,0,0,0.22));
    color: var(--fg, #e8eaed);
    font-family: inherit;
    font-size: 13px;
    line-height: 1.45;
    padding: 8px 10px;
  }
  .studio-textarea:focus {
    outline: 2px solid var(--accent, #4c8df6);
    outline-offset: -1px;
  }
  .studio-chat-log {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-height: 240px;
    max-height: 460px;
    overflow-y: auto;
    padding: 12px;
    border-radius: 12px;
    background: linear-gradient(180deg, rgba(10,14,22,0.52) 0%, rgba(14,18,28,0.42) 100%);
    border: 1px solid var(--border-subtle, rgba(255,255,255,0.1));
    margin-bottom: 10px;
    scroll-behavior: smooth;
  }
  .studio-msg {
    padding: 10px 12px;
    border-radius: 12px;
    font-size: 12.5px;
    line-height: 1.58;
    word-break: break-word;
    box-shadow: 0 2px 10px rgba(0,0,0,0.14);
  }
  .studio-msg.user {
    background: linear-gradient(135deg, rgba(76,141,246,0.28), rgba(59,115,220,0.2));
    border: 1px solid rgba(99,158,255,0.4);
    align-self: flex-end;
    max-width: 88%;
    border-bottom-right-radius: 4px;
    white-space: pre-wrap;
  }
  .studio-msg.assistant {
    background: var(--surface, rgba(255,255,255,0.045));
    border: 1px solid var(--border-subtle, rgba(255,255,255,0.1));
    align-self: stretch;
    border-bottom-left-radius: 4px;
  }
  .studio-msg-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 6px;
  }
  .studio-msg-author {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 11px;
    font-weight: 700;
    color: #9dc4ff;
    letter-spacing: 0.01em;
  }
  .studio-msg-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    align-items: center;
    font-size: 10px;
    color: var(--fg-muted, #9aa0a6);
  }
  .studio-msg-body {
    display: flex;
    flex-direction: column;
    gap: 6px;
    color: var(--fg, #e8eaed);
  }
  .studio-msg-body p {
    margin: 0;
    white-space: pre-wrap;
  }
  .studio-msg-body h1, .studio-msg-body h2, .studio-msg-body h3 {
    margin: 4px 0 2px 0;
    font-size: 13.5px;
    font-weight: 700;
    color: #fff;
  }
  .studio-msg-body ul, .studio-msg-body ol {
    margin: 2px 0;
    padding-left: 18px;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .studio-inline-code {
    font-family: var(--font-mono, monospace);
    font-size: 11.5px;
    padding: 1px 5px;
    border-radius: 5px;
    background: rgba(255,255,255,0.09);
    border: 1px solid rgba(255,255,255,0.08);
    color: #c8e1ff;
  }
  .studio-code-block {
    border-radius: 9px;
    overflow: hidden;
    border: 1px solid rgba(255,255,255,0.12);
    background: rgba(8,10,16,0.75);
    margin: 2px 0;
  }
  .studio-code-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 4px 8px;
    background: rgba(255,255,255,0.05);
    border-bottom: 1px solid rgba(255,255,255,0.08);
    font-family: var(--font-mono, monospace);
    font-size: 10px;
    color: var(--fg-muted, #9aa0a6);
  }
  .studio-code-pre {
    margin: 0;
    padding: 8px 10px;
    overflow-x: auto;
    font-family: var(--font-mono, monospace);
    font-size: 11.5px;
    line-height: 1.48;
    color: #e6edf3;
    white-space: pre;
  }
  .studio-msg-footer {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
    margin-top: 6px;
    padding-top: 5px;
    border-top: 1px solid rgba(255,255,255,0.06);
  }
  .studio-copy-mini {
    border: 1px solid rgba(255,255,255,0.12);
    background: rgba(255,255,255,0.04);
    color: var(--fg-muted, #9aa0a6);
    border-radius: 6px;
    font-size: 10px;
    padding: 2px 7px;
    cursor: pointer;
  }
  .studio-copy-mini:hover {
    color: #fff;
    border-color: rgba(76,141,246,0.5);
    background: rgba(76,141,246,0.14);
  }
  .studio-welcome {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    padding: 26px 12px;
    text-align: center;
  }
  .studio-welcome-title {
    font-size: 14px;
    font-weight: 700;
    color: var(--fg, #e8eaed);
  }
  .studio-welcome-sub {
    font-size: 12px;
    color: var(--fg-muted, #9aa0a6);
    max-width: 340px;
    line-height: 1.45;
  }
  .studio-quick-chips {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
    margin-top: 2px;
  }
  .studio-quick-chip {
    border: 1px solid rgba(76,141,246,0.32);
    background: rgba(76,141,246,0.1);
    color: #b7d4ff;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 500;
    padding: 5px 10px;
    cursor: pointer;
    transition: background 120ms ease, border-color 120ms ease;
  }
  .studio-quick-chip:hover {
    background: rgba(76,141,246,0.22);
    border-color: rgba(76,141,246,0.6);
    color: #fff;
  }
  .studio-thinking-row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 12px;
    border-radius: 12px;
    background: rgba(76,141,246,0.08);
    border: 1px dashed rgba(76,141,246,0.35);
    font-size: 12px;
    color: #a8cbff;
  }
  @keyframes studioPulse {
    0%, 100% { opacity: 0.35; transform: scale(0.88); }
    50% { opacity: 1; transform: scale(1.1); }
  }
  .studio-pulse-dot {
    width: 8px;
    height: 8px;
    border-radius: 999px;
    background: #58a6ff;
    animation: studioPulse 1.1s ease-in-out infinite;
    flex-shrink: 0;
  }
  .studio-composer {
    border-radius: 12px;
    border: 1px solid var(--border-subtle, rgba(255,255,255,0.14));
    background: rgba(0,0,0,0.24);
    padding: 8px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .studio-composer:focus-within {
    border-color: rgba(76,141,246,0.65);
    box-shadow: 0 0 0 2px rgba(76,141,246,0.14);
  }
  .studio-composer .studio-textarea {
    border: 0;
    background: transparent;
    padding: 2px 4px;
    min-height: 58px;
    outline: none;
  }
  .studio-composer .studio-textarea:focus {
    outline: none;
  }
  .studio-attach-list {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    margin-top: 6px;
  }
  .studio-attach-chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 7px;
    border-radius: 999px;
    background: rgba(255,255,255,0.08);
    font-size: 11px;
    color: var(--fg, #e8eaed);
  }
  .studio-attach-chip button {
    border: 0;
    background: transparent;
    color: var(--fg-muted, #9aa0a6);
    cursor: pointer;
    padding: 0 2px;
    font-size: 12px;
    line-height: 1;
  }
  .studio-media-result {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 10px;
    padding: 10px;
    border-radius: 10px;
    background: var(--bg, rgba(0,0,0,0.22));
    border: 1px solid var(--border-subtle, rgba(255,255,255,0.1));
  }
  .studio-media-result img,
  .studio-media-result video {
    width: 100%;
    max-height: 360px;
    object-fit: contain;
    border-radius: 8px;
    background: #000;
  }
  .studio-media-result audio {
    width: 100%;
  }
  .studio-sources {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-top: 6px;
    padding-top: 6px;
    border-top: 1px solid var(--border-subtle, rgba(255,255,255,0.09));
    font-size: 11px;
  }
  .studio-sources a {
    color: #79b8ff;
    text-decoration: none;
    word-break: break-all;
  }
  .studio-sources a:hover {
    text-decoration: underline;
  }
  .studio-empty {
    font-size: 12px;
    color: var(--fg-muted, #9aa0a6);
    text-align: center;
    padding: 14px 8px;
  }
  .studio-file-input {
    display: none;
  }
  button.danger-sm {
    color: #f85149;
    border-color: rgba(248,81,73,0.35);
  }
  .studio-agent-bar {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr);
    gap: 6px;
    margin-bottom: 8px;
  }
  .studio-agent-bar input {
    width: 100%;
    font-size: 11px;
    padding: 5px 8px;
    border-radius: 7px;
    border: 1px solid var(--border-subtle, rgba(255,255,255,0.14));
    background: var(--bg, rgba(0,0,0,0.22));
    color: var(--fg, #e8eaed);
    font-family: var(--font-mono, monospace);
  }
  .studio-tool-steps {
    margin: 4px 0 6px 0;
    padding: 6px 8px;
    border-radius: 8px;
    background: rgba(255,255,255,0.03);
    border: 1px solid var(--border-subtle, rgba(255,255,255,0.09));
    font-size: 11px;
  }
  .studio-tool-steps summary {
    cursor: pointer;
    color: var(--fg-muted, #9aa0a6);
    font-weight: 600;
    user-select: none;
  }
  .studio-tool-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-top: 6px;
  }
  .studio-tool-step {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 4px 6px;
    border-radius: 6px;
    background: rgba(0,0,0,0.18);
    font-family: var(--font-mono, monospace);
    font-size: 10.5px;
    word-break: break-word;
  }
  .studio-tool-step-head {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .studio-tool-ok { color: #56d364; font-weight: 700; }
  .studio-tool-err { color: #f85149; font-weight: 700; }
  .studio-tool-preview {
    color: var(--fg-muted, #9aa0a6);
    font-size: 10px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
`;

export const STUDIO_PANEL_SCRIPT = `
  const isTrUi = () => {
    try {
      const lang = String((typeof navigator !== 'undefined' && navigator.language) || '').toLowerCase();
      return lang.startsWith('tr') || (typeof currentLocale === 'function' && currentLocale() === 'tr');
    } catch {
      return false;
    }
  };
  const S = (tr, en) => (isTrUi() ? tr : en);

  const studio = {
    activeTab: 'settings', // 'studio' | 'accounts' | 'settings' (defaults to settings for backward compat)
    mode: 'chat', // 'chat' | 'search' | 'image' | 'music' | 'video'
    running: false,
    error: null,
    selectedAccountId: '', // '' = auto pool
    model: 'auto',
    thinkingLevel: '1',
    agentMode: 'full', // 'full' | 'readonly' | 'off'
    workspaceDir: '',
    systemPrompt: '',
    showSystem: false,
    prompt: '',
    chatHistory: [], // [{ role, text, model, account, failoverFrom, incomplete, toolCalls, turns }]
    attachments: [], // [{ name, mimeType, dataUrl, kind: 'image'|'document' }]
    searchQuery: '',
    searchResult: null,
    imgPrompt: '',
    imgAspect: '1:1',
    imgQuality: 'auto',
    imgRefs: [],
    imgResult: null,
    musicPrompt: '',
    musicFormat: 'mp3',
    musicCover: true,
    musicResult: null,
    videoPrompt: '',
    videoFormat: 'mp4',
    videoAspect: '16:9',
    videoThumb: true,
    videoRefs: [],
    videoResult: null,
    pool: null,
    poolCallbackInput: '',
    poolCopiedFlowId: null,
    poolManualCopyFlowId: null,
    poolCopyTimer: null,
    poolPollTimer: null,
  };

  async function onCopyPoolSignInUrl(safeAuthUrl, flowId) {
    if (!isTrustedGoogleAuthUrl(safeAuthUrl)) {
      state.banner = { kind: 'err', key: 'bannerUntrustedCopyUrl' };
      updateBannerOnly();
      return;
    }
    let copied = false;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(safeAuthUrl);
        copied = true;
      } catch {
        copied = false;
      }
    }
    if (!copied && typeof copyWithExecCommand === 'function') {
      copied = copyWithExecCommand(safeAuthUrl);
    }
    if (disposed) return;
    const currentFlowId = studio.pool && studio.pool.pendingLogin && studio.pool.pendingLogin.flowId;
    if (!currentFlowId || currentFlowId !== flowId) return;
    if (copied) {
      studio.poolCopiedFlowId = flowId;
      studio.poolManualCopyFlowId = null;
      if (studio.poolCopyTimer) {
        clearTimeout(studio.poolCopyTimer);
        studio.poolCopyTimer = null;
      }
      studio.poolCopyTimer = setTimeout(() => {
        studio.poolCopyTimer = null;
        if (disposed) return;
        if (studio.poolCopiedFlowId === flowId) {
          studio.poolCopiedFlowId = null;
          render();
        }
      }, 2500);
      state.banner = { kind: 'ok', key: 'bannerUrlCopied' };
      render();
      return;
    }
    studio.poolCopiedFlowId = null;
    studio.poolManualCopyFlowId = flowId;
    state.banner = { kind: 'info', key: 'bannerClipboardBlocked' };
    render();
  }

  function syncPoolFromStructured(data) {
    if (!data || typeof data !== 'object') return;
    if (typeof data.studioWorkspaceDefault === 'string' && data.studioWorkspaceDefault.trim() && !studio.workspaceDir) {
      studio.workspaceDir = data.studioWorkspaceDefault.trim();
    }
    if (data.pool && typeof data.pool === 'object') {
      const prevPending = studio.pool && studio.pool.pendingLogin && studio.pool.pendingLogin.state;
      const prevFlowId = studio.pool && studio.pool.pendingLogin && studio.pool.pendingLogin.flowId;
      studio.pool = data.pool;
      const nextFlowId = studio.pool.pendingLogin && studio.pool.pendingLogin.flowId;
      const nextPending = studio.pool.pendingLogin && (studio.pool.pendingLogin.state === 'pending' || studio.pool.pendingLogin.state === 'finalizing');
      if (!nextPending || nextFlowId !== prevFlowId) {
        studio.poolCopiedFlowId = null;
        studio.poolManualCopyFlowId = null;
        if (studio.poolCopyTimer) {
          clearTimeout(studio.poolCopyTimer);
          studio.poolCopyTimer = null;
        }
      }
      if (nextPending && !studio.poolPollTimer && typeof setTimeout === 'function') {
        studio.poolPollTimer = setTimeout(() => {
          studio.poolPollTimer = null;
          if (!disposed && studio.pool && studio.pool.pendingLogin) {
            callTool('gemini_account_ui_action', { action: 'poll' }, { silent: true }).catch(() => {});
          }
        }, 1800);
      } else if (!nextPending && studio.poolPollTimer) {
        clearTimeout(studio.poolPollTimer);
        studio.poolPollTimer = null;
      }
      if (prevPending && !nextPending && studio.pool.lastLoginOutcome) {
        // Keep clean UI update
      }
    }
  }

  function studioAccountLabel(acc) {
    if (!acc) return '';
    return acc.email || acc.label || acc.id || '';
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      if (typeof FileReader !== 'function') {
        reject(new Error('FileReader unavailable'));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Could not read file'));
      reader.readAsDataURL(file);
    });
  }

  async function onPickFiles(fileList, targetList, maxCount, { allowPdf = false } = {}) {
    if (!fileList || !fileList.length) return;
    for (let i = 0; i < fileList.length && targetList.length < maxCount; i++) {
      const f = fileList[i];
      if (!f) continue;
      if (f.size > 20 * 1024 * 1024) {
        studio.error = S('Dosya 20 MB sınırını aşıyor: ', 'File exceeds 20 MB limit: ') + f.name;
        continue;
      }
      const mime = String(f.type || '').toLowerCase();
      const isPdf = mime === 'application/pdf' || /\.pdf$/i.test(String(f.name || ''));
      if (isPdf && !allowPdf) {
        studio.error = S('Bu alanda sadece görsel desteklenir.', 'Only image files are supported here.');
        continue;
      }
      try {
        const dataUrl = await readFileAsDataUrl(f);
        targetList.push({
          name: f.name || (isPdf ? 'document.pdf' : 'image.png'),
          mimeType: isPdf ? 'application/pdf' : (mime || 'image/png'),
          dataUrl,
          kind: isPdf ? 'document' : 'image',
        });
      } catch (err) {
        studio.error = String((err && err.message) || 'File read failed');
      }
    }
    render();
  }

  async function runStudioAction(payload, onSuccess) {
    if (studio.running) return;
    studio.running = true;
    studio.error = null;
    render();
    try {
      const req = { ...payload };
      if (studio.selectedAccountId) req.account_id = studio.selectedAccountId;
      const res = await sendRequest('tools/call', { name: 'gemini_account_ui_action', arguments: req }, 300000);
      if (disposed) return;
      if (res && res.isError) {
        const msg = (res.content && res.content[0] && res.content[0].text) || S('İşlem başarısız oldu.', 'Request failed.');
        studio.error = String(msg);
      } else if (res && res.structuredContent) {
        if (res.structuredContent.pool) syncPoolFromStructured(res.structuredContent);
        onSuccess(res.structuredContent);
      }
    } catch (err) {
      if (!disposed) studio.error = String((err && err.message) || err);
    } finally {
      if (!disposed) {
        studio.running = false;
        render();
      }
    }
  }

  function renderStudioTabsBar() {
    const accounts = (studio.pool && Array.isArray(studio.pool.accounts)) ? studio.pool.accounts : [];
    const accLabel = accounts.length > 0
      ? S('Hesaplar (', 'Accounts (') + accounts.length + ')'
      : S('Hesaplar', 'Accounts');
    const mkTab = (id, label) => el('button', {
      type: 'button',
      class: 'studio-tab' + (studio.activeTab === id ? ' active' : ''),
      'data-tab': id,
      onclick: () => {
        studio.activeTab = id;
        studio.error = null;
        render();
      },
    }, label);
    return el('div', { class: 'studio-tabs', role: 'tablist' },
      mkTab('studio', S('Sohbet / Studio', 'Direct Studio')),
      mkTab('accounts', accLabel),
      mkTab('settings', S('Ayarlar & Kota', 'Settings')),
    );
  }

  function copyPlainText(text, btnEl) {
    const val = String(text || '');
    const done = () => {
      if (!btnEl) return;
      const orig = btnEl.textContent;
      btnEl.textContent = S('Kopyalandı ✓', 'Copied ✓');
      setTimeout(() => {
        if (!disposed && btnEl) btnEl.textContent = orig;
      }, 1500);
    };
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(val).then(done).catch(() => {
        if (typeof copyWithExecCommand === 'function' && copyWithExecCommand(val)) done();
      });
      return;
    }
    if (typeof copyWithExecCommand === 'function' && copyWithExecCommand(val)) done();
  }

  function renderInlineRich(line) {
    const nodes = [];
    const src = String(line || '');
    const tick = String.fromCharCode(96);
    const tokenRe = new RegExp('(' + tick + '[^' + tick + ']+' + tick + '|\\*\\*[^*]+\\*\\*)', 'g');
    let lastIdx = 0;
    let match;
    while ((match = tokenRe.exec(src)) !== null) {
      if (match.index > lastIdx) nodes.push(src.slice(lastIdx, match.index));
      const tok = match[0];
      if (tok.startsWith(tick) && tok.endsWith(tick) && tok.length >= 2) {
        nodes.push(el('code', { class: 'studio-inline-code' }, tok.slice(1, -1)));
      } else if (tok.startsWith('**') && tok.endsWith('**') && tok.length >= 4) {
        nodes.push(el('strong', null, tok.slice(2, -2)));
      } else {
        nodes.push(tok);
      }
      lastIdx = match.index + tok.length;
    }
    if (lastIdx < src.length) nodes.push(src.slice(lastIdx));
    return nodes.length ? nodes : [src];
  }

  function renderSafeMarkdown(rawText) {
    const body = el('div', { class: 'studio-msg-body' });
    const fence = String.fromCharCode(96, 96, 96);
    const text = String(rawText || '').replace(/\\r\\n/g, '\\n');
    const lines = text.split('\\n');
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (line.trim().startsWith(fence)) {
        const lang = line.trim().slice(3).trim() || 'code';
        const codeLines = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith(fence)) {
          codeLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) i++;
        const codeText = codeLines.join('\\n');
        const copyBtn = el('button', {
          type: 'button',
          class: 'studio-copy-mini',
          onclick: (e) => copyPlainText(codeText, e.currentTarget),
        }, S('Kopyala', 'Copy'));
        body.appendChild(
          el('div', { class: 'studio-code-block' },
            el('div', { class: 'studio-code-head' }, el('span', null, lang), copyBtn),
            el('pre', { class: 'studio-code-pre' }, codeText),
          ),
        );
        continue;
      }
      if (/^#{1,3}\\s+/.test(line)) {
        const headingText = line.replace(/^#{1,3}\\s+/, '');
        body.appendChild(el('h3', null, ...renderInlineRich(headingText)));
        i++;
        continue;
      }
      if (/^\\s*[-*•]\\s+/.test(line)) {
        const ul = el('ul', null);
        while (i < lines.length && /^\\s*[-*•]\\s+/.test(lines[i])) {
          ul.appendChild(el('li', null, ...renderInlineRich(lines[i].replace(/^\\s*[-*•]\\s+/, ''))));
          i++;
        }
        body.appendChild(ul);
        continue;
      }
      if (/^\\s*\\d+\\.\\s+/.test(line)) {
        const ol = el('ol', null);
        while (i < lines.length && /^\\s*\\d+\\.\\s+/.test(lines[i])) {
          ol.appendChild(el('li', null, ...renderInlineRich(lines[i].replace(/^\\s*\\d+\\.\\s+/, ''))));
          i++;
        }
        body.appendChild(ol);
        continue;
      }
      if (!line.trim()) {
        i++;
        continue;
      }
      const paraLines = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !lines[i].trim().startsWith(fence) &&
        !/^#{1,3}\\s+/.test(lines[i]) &&
        !/^\\s*[-*•]\\s+/.test(lines[i]) &&
        !/^\\s*\\d+\\.\\s+/.test(lines[i])
      ) {
        paraLines.push(lines[i]);
        i++;
      }
      const p = el('p', null);
      paraLines.forEach((pl, idx) => {
        if (idx > 0) p.appendChild(document.createElement('br'));
        for (const node of renderInlineRich(pl)) {
          if (typeof node === 'string') p.appendChild(document.createTextNode(node));
          else p.appendChild(node);
        }
      });
      body.appendChild(p);
    }
    return body;
  }

  function renderPoolAccountBadge(account, failoverFrom, model, modelFallbackFrom) {
    const parts = [];
    if (model) parts.push(el('span', { class: 'pool-badge accent' }, model));
    if (modelFallbackFrom && modelFallbackFrom !== model) {
      parts.push(el('span', { class: 'pool-badge warn' }, modelFallbackFrom + ' → ' + (model || 'gemini-auto')));
    }
    if (account) {
      const lbl = studioAccountLabel(account);
      if (lbl) parts.push(el('span', { class: 'pool-badge ok' }, lbl));
    }
    if (failoverFrom) {
      parts.push(el('span', { class: 'pool-badge warn' }, S('Geçiş: ', 'Failover: ') + failoverFrom));
    }
    return parts.length ? el('div', { class: 'studio-msg-meta' }, ...parts) : null;
  }

  function renderPoolAccountsView() {
    const pool = studio.pool || { routingMode: 'auto', activeAccountId: null, accounts: [], healthyAccounts: 0, totalAccounts: 0, pendingLogin: null };
    const accounts = Array.isArray(pool.accounts) ? pool.accounts : [];
    const pending = pool.pendingLogin && (pool.pendingLogin.state === 'pending' || pool.pendingLogin.state === 'finalizing')
      ? pool.pendingLogin
      : null;

    const container = el('div', { class: 'card' },
      el('div', { class: 'section-head' },
        el('span', { class: 'section-title' }, S('Çoklu Hesap Havuzu', 'Multi-Account Pool')),
        el('div', { class: 'btn-row' },
          el('button', {
            type: 'button',
            class: 'sm',
            disabled: state.busy || accounts.length === 0,
            onclick: () => callTool('gemini_account_ui_action', { action: 'pool_refresh_quota' }),
          }, S('Kotaları Yenile', 'Refresh Quotas')),
          el('button', {
            type: 'button',
            class: 'primary sm',
            disabled: state.busy || Boolean(pending),
            onclick: () => callTool('gemini_account_ui_action', { action: 'pool_add_account', accept_terms: true }),
          }, S('+ Hesap Ekle', '+ Add Account')),
        ),
      ),
      el('div', { class: 'pool-routing-bar' },
        el('div', { class: 'subtitle' },
          S('Yönlendirme: ', 'Routing: ') +
          (pool.routingMode === 'manual'
            ? S('Manuel (Sabit hesap)', 'Manual (Pinned)')
            : S('Otomatik (Kota & 429 Geçiş)', 'Auto (Quota & Failover)')) +
          ' · ' + (pool.healthyAccounts || 0) + '/' + (pool.totalAccounts || 0) + ' ' + S('sağlıklı', 'healthy'),
        ),
        el('div', { class: 'pool-mode-group' },
          el('button', {
            type: 'button',
            class: pool.routingMode !== 'manual' ? 'primary sm' : 'sm',
            disabled: state.busy,
            onclick: () => callTool('gemini_account_ui_action', { action: 'pool_set_routing_mode', routing_mode: 'auto' }),
          }, S('Otomatik', 'Auto')),
          el('button', {
            type: 'button',
            class: pool.routingMode === 'manual' ? 'primary sm' : 'sm',
            disabled: state.busy,
            onclick: () => callTool('gemini_account_ui_action', { action: 'pool_set_routing_mode', routing_mode: 'manual' }),
          }, S('Manuel', 'Manual')),
        ),
      ),
    );

    if (pending) {
      const url = typeof pending.authorizationUrl === 'string' && isTrustedGoogleAuthUrl(pending.authorizationUrl)
        ? pending.authorizationUrl
        : '';
      const flowId = pending.flowId || '';
      const isFin = pending.state === 'finalizing';
      container.appendChild(
        el('div', { class: 'pool-account-card is-active', style: 'margin-bottom:10px' },
          el('div', { class: 'pool-account-email' },
            isFin ? S('Hesap doğrulanıyor ve havuza ekleniyor…', 'Finalizing account sign-in…') : S('Yeni Google Hesabı Bağla', 'Connect Another Google Account'),
          ),
          el('div', { class: 'subtitle' },
            S('Farklı bir Google hesabı veya tarayıcı profili ile bağlantıyı açın.', 'Open the link in another browser profile or choose another Google account.'),
          ),
          el('div', { class: 'btn-row' },
            url ? el('button', {
              type: 'button',
              class: 'primary sm',
              disabled: isFin,
              onclick: () => openExternalUrl(url),
            }, S('Google Girişini Aç', 'Open Google Sign-In')) : null,
            url ? el('button', {
              type: 'button',
              class: 'sm',
              disabled: isFin,
              onclick: () => onCopyPoolSignInUrl(url, flowId),
            }, studio.poolCopiedFlowId === flowId ? S('Kopyalandı', 'Copied') : S('Linki Kopyala', 'Copy Link')) : null,
            el('button', {
              type: 'button',
              class: 'sm',
              onclick: () => callTool('gemini_account_ui_action', { action: 'pool_cancel_login', flow_id: flowId }),
            }, S('İptal', 'Cancel')),
          ),
          (!isFin && url && studio.poolManualCopyFlowId === flowId) ? el('div', { class: 'btn-row', style: 'margin-top:6px' },
            el('input', {
              type: 'text',
              readonly: true,
              value: url,
              style: 'flex:1;min-width:140px',
              onfocus: (e) => { try { e.target.select(); } catch {} },
              onclick: (e) => { try { e.target.select(); } catch {} },
            }),
          ) : null,
          !isFin ? el('div', { class: 'btn-row', style: 'margin-top:6px' },
            el('input', {
              type: 'text',
              placeholder: 'http://localhost:.../callback?state=...&code=...',
              value: studio.poolCallbackInput,
              oninput: (e) => { studio.poolCallbackInput = e.target.value; },
              style: 'flex:1;min-width:140px',
            }),
            el('button', {
              type: 'button',
              class: 'sm',
              onclick: () => {
                const cb = studio.poolCallbackInput.trim();
                if (!cb) return;
                callTool('gemini_account_ui_action', { action: 'pool_complete_callback', flow_id: flowId, callback_url: cb });
                studio.poolCallbackInput = '';
              },
            }, S('Gönder', 'Submit')),
          ) : null,
        ),
      );
    }

    if (!accounts.length) {
      container.appendChild(
        el('div', { class: 'studio-empty' },
          S('Henüz bağlı hesap yok. Yukarıdaki "+ Hesap Ekle" butonuyla birden fazla Google hesabı bağlayın.', 'No accounts connected yet. Click "+ Add Account" above to connect multiple Google accounts.'),
        ),
      );
      return container;
    }

    const listEl = el('div', { class: 'pool-account-list' });
    for (const acc of accounts) {
      const cardCls = 'pool-account-card' + (acc.active ? ' is-active' : '') + (!acc.enabled ? ' is-disabled' : '');
      const statusBadge = !acc.enabled
        ? el('span', { class: 'pool-badge' }, S('Devre dışı', 'Disabled'))
        : acc.cooldown && acc.cooldown.needsReauth
          ? el('span', { class: 'pool-badge err' }, S('Tekrar giriş', 'Re-auth'))
          : acc.cooldown && acc.cooldown.remainingSeconds > 0
            ? el('span', { class: 'pool-badge warn' }, S('Bekleme ', 'Cooldown ') + acc.cooldown.remainingSeconds + 's')
            : el('span', { class: 'pool-badge ok' }, S('Hazır', 'Ready'));

      const quotaBlock = acc.quota && Array.isArray(acc.quota.rows) && acc.quota.rows.length > 0
        ? el('div', { class: 'pool-quota-mini' },
            ...acc.quota.rows.slice(0, 4).map((r) => {
              const pct = typeof r.remainingPercent === 'number' ? r.remainingPercent : null;
              return el('div', { class: 'pool-quota-row' },
                el('span', null, r.label || 'Usage'),
                el('div', { class: 'pool-quota-track' },
                  el('div', { class: 'pool-quota-fill', style: 'width:' + (pct === null ? 0 : pct) + '%' }),
                ),
                el('span', { style: 'text-align:right' }, pct === null ? 'N/A' : pct + '%'),
              );
            }),
          )
        : null;

      listEl.appendChild(
        el('div', { class: cardCls, 'data-account-id': acc.id },
          el('div', { class: 'pool-account-head' },
            el('div', { class: 'pool-account-id' },
              el('div', { class: 'pool-account-email' }, acc.accountEmail || acc.label || acc.id),
              acc.quota && acc.quota.updatedAt ? el('div', { class: 'subtitle' }, S('Kota güncellendi', 'Quota synced')) : null,
            ),
            el('div', { class: 'pool-badges' },
              acc.active ? el('span', { class: 'pool-badge accent' }, S('Aktif', 'Active')) : null,
              el('span', { class: 'pool-badge' }, String(acc.subscriptionTier || 'unknown')),
              statusBadge,
            ),
          ),
          quotaBlock,
          el('div', { class: 'pool-account-actions' },
            !acc.active ? el('button', {
              type: 'button',
              class: 'sm',
              disabled: state.busy,
              onclick: () => callTool('gemini_account_ui_action', { action: 'pool_select_account', account_id: acc.id }),
            }, S('Aktif Yap', 'Set Active')) : null,
            el('button', {
              type: 'button',
              class: 'sm',
              disabled: state.busy,
              onclick: () => callTool('gemini_account_ui_action', { action: 'pool_set_account_enabled', account_id: acc.id, enabled: !acc.enabled }),
            }, acc.enabled ? S('Pasifleştir', 'Disable') : S('Etkinleştir', 'Enable')),
            el('button', {
              type: 'button',
              class: 'sm',
              disabled: state.busy,
              onclick: () => callTool('gemini_account_ui_action', { action: 'pool_refresh_quota', account_id: acc.id }),
            }, S('Kota', 'Quota')),
            !acc.termsAccepted ? el('button', {
              type: 'button',
              class: 'sm',
              disabled: state.busy,
              onclick: () => callTool('gemini_account_ui_action', { action: 'pool_accept_terms', account_id: acc.id, confirmed: true }),
            }, S('Şartları Onayla', 'Accept Terms')) : null,
            el('button', {
              type: 'button',
              class: 'sm danger-sm',
              disabled: state.busy,
              onclick: () => callTool('gemini_account_ui_action', { action: 'pool_remove_account', account_id: acc.id }),
            }, S('Kaldır', 'Remove')),
          ),
        ),
      );
    }
    container.appendChild(listEl);
    return container;
  }

  function renderStudioView() {
    const accounts = (studio.pool && Array.isArray(studio.pool.accounts)) ? studio.pool.accounts : [];
    const card = el('div', { class: 'card' });

    if (studio.error) {
      card.appendChild(el('div', { class: 'banner err', style: 'margin-bottom:8px' }, studio.error));
    }

    // Header & mode pills
    const modeBar = el('div', { class: 'studio-mode-bar' },
      ...[
        ['chat', S('Sohbet', 'Chat')],
        ['search', S('Web Arama', 'Search')],
        ['image', S('Görsel', 'Image')],
        ['music', S('Müzik', 'Music')],
        ['video', S('Video / GIF', 'Video / GIF')],
      ].map(([id, label]) => el('button', {
        type: 'button',
        class: 'studio-mode-pill' + (studio.mode === id ? ' active' : ''),
        disabled: studio.running,
        onclick: () => {
          studio.mode = id;
          studio.error = null;
          render();
        },
      }, label)),
    );
    card.appendChild(
      el('div', { class: 'section-head' },
        el('span', { class: 'section-title' }, S('Doğrudan Gemini Studio', 'Direct Gemini Studio')),
        el('span', { class: 'subtitle' }, S('Aracı model yok', 'No intermediary model')),
      ),
    );
    card.appendChild(modeBar);

    // Account selector (auto pool or specific account)
    const accSelect = el('select', {
      value: studio.selectedAccountId,
      disabled: studio.running,
      onchange: (e) => { studio.selectedAccountId = e.target.value; },
    },
      el('option', { value: '' }, S('Otomatik (Havuz / Geçiş)', 'Auto (Pool / Failover)')),
      ...accounts.filter((a) => a.enabled).map((a) =>
        el('option', { value: a.id }, (a.accountEmail || a.label || a.id) + ' [' + (a.subscriptionTier || '?') + ']'),
      ),
    );
    accSelect.value = studio.selectedAccountId;

    const topGrid = el('div', { class: 'studio-controls-grid' },
      el('div', { class: 'studio-field' },
        el('label', null, S('Hesap', 'Account')),
        accSelect,
      ),
    );

    if (studio.mode === 'chat') {
      const isAutoOrLite = studio.model === 'gemini-auto' || studio.model === 'gemini-flash-lite';
      const modelSel = el('select', {
        value: studio.model,
        disabled: studio.running,
        onchange: (e) => { studio.model = e.target.value; render(); },
      },
        el('option', { value: 'auto' }, S('Auto (En İyi Uygun)', 'Auto (Best Available)')),
        el('option', { value: 'gemini-auto' }, 'gemini-auto (Google Auto)'),
        el('option', { value: 'gemini-neon' }, 'gemini-neon (Pro)'),
        el('option', { value: 'gemini-carbon' }, 'gemini-carbon (Ultra/Pro)'),
        el('option', { value: 'gemini-hydrogen' }, 'gemini-hydrogen (Fast)'),
        el('option', { value: 'gemini-flash-lite' }, 'gemini-flash-lite'),
      );
      modelSel.value = studio.model;
      const thinkSel = el('select', {
        value: studio.thinkingLevel,
        disabled: studio.running || isAutoOrLite,
        onchange: (e) => { studio.thinkingLevel = e.target.value; },
      },
        el('option', { value: '0' }, S('Kapalı (0)', 'Off (0)')),
        el('option', { value: '1' }, S('Orta (1)', 'Medium (1)')),
        el('option', { value: '2' }, S('Yüksek (2)', 'High (2)')),
      );
      thinkSel.value = studio.thinkingLevel;
      topGrid.appendChild(el('div', { class: 'studio-field' }, el('label', null, 'Model'), modelSel));
      topGrid.appendChild(el('div', { class: 'studio-field' }, el('label', null, S('Düşünme', 'Thinking')), thinkSel));
    }
    card.appendChild(topGrid);

    if (studio.mode === 'chat') {
      const agentSel = el('select', {
        value: studio.agentMode,
        disabled: studio.running,
        onchange: (e) => { studio.agentMode = e.target.value; render(); },
      },
        el('option', { value: 'full' }, S('Tam Yetki (Oku+Yaz+Komut)', 'Full (Read+Write+Shell)')),
        el('option', { value: 'readonly' }, S('Salt Okunur (Oku+Ara)', 'Read-Only (Read+Search)')),
        el('option', { value: 'off' }, S('Kapalı (Sadece Sohbet)', 'Off (Chat Only)')),
      );
      agentSel.value = studio.agentMode;
      const wsInput = el('input', {
        type: 'text',
        disabled: studio.running || studio.agentMode === 'off',
        placeholder: S('Proje klasör yolu (örn. C:\\projem)', 'Workspace folder path (e.g. C:\\my-project)'),
        value: studio.workspaceDir,
        oninput: (e) => { studio.workspaceDir = e.target.value; },
      });
      card.appendChild(
        el('div', { class: 'studio-agent-bar' },
          el('div', { class: 'studio-field' }, el('label', null, S('Ajan Modu', 'Agent Mode')), agentSel),
          el('div', { class: 'studio-field' }, el('label', null, S('📁 Proje Klasörü', '📁 Workspace')), wsInput),
        ),
      );

      if (studio.showSystem) {
        card.appendChild(
          el('div', { class: 'studio-field', style: 'margin-bottom:8px' },
            el('label', null, S('Sistem Talimatı', 'System Prompt')),
            el('textarea', {
              class: 'studio-textarea',
              style: 'min-height:48px',
              placeholder: S('İsteğe bağlı sistem yönergesi…', 'Optional system instructions…'),
              value: studio.systemPrompt,
              oninput: (e) => { studio.systemPrompt = e.target.value; },
            }),
          ),
        );
      }

      const sendChat = (overrideText) => {
        const text = (typeof overrideText === 'string' ? overrideText : studio.prompt).trim();
        if (!text && !studio.attachments.length) return;
        const userText = text || S('Ekli dosyayı analiz et.', 'Analyze the attached file(s).');
        const nextHistory = [...studio.chatHistory, { role: 'user', text: userText }];
        const images = studio.attachments.filter((a) => a.kind === 'image').map((a) => a.dataUrl);
        const documents = studio.attachments.filter((a) => a.kind === 'document').map((a) => a.dataUrl);
        const payload = {
          action: 'studio_chat',
          messages: nextHistory.map((m) => ({ role: m.role, content: m.text })),
          agent_mode: studio.agentMode,
          ...(studio.agentMode !== 'off' && studio.workspaceDir.trim() ? { workspace_dir: studio.workspaceDir.trim() } : {}),
          ...(studio.model !== 'auto' ? { model: studio.model } : {}),
          ...(studio.systemPrompt.trim() ? { system: studio.systemPrompt.trim() } : {}),
          ...(studio.model !== 'gemini-auto' && studio.model !== 'gemini-flash-lite'
            ? { thinking_level: Number(studio.thinkingLevel) }
            : {}),
          ...(images.length ? { images } : {}),
          ...(documents.length ? { documents } : {}),
        };
        studio.chatHistory = nextHistory;
        studio.prompt = '';
        studio.attachments = [];
        runStudioAction(payload, (data) => {
          if (typeof data.workspaceDir === 'string' && data.workspaceDir.trim() && !studio.workspaceDir) {
            studio.workspaceDir = data.workspaceDir.trim();
          }
          studio.chatHistory = [
            ...studio.chatHistory,
            {
              role: 'assistant',
              text: data.text || '(empty)',
              model: data.model,
              modelFallbackFrom: data.modelFallbackFrom || null,
              account: data.account,
              failoverFrom: data.failoverFrom,
              incomplete: Boolean(data.incomplete),
              toolCalls: Array.isArray(data.toolCalls) ? data.toolCalls : [],
              turns: typeof data.turns === 'number' ? data.turns : null,
            },
          ];
        });
      };

      const chatLog = el('div', { class: 'studio-chat-log' });
      if (!studio.chatHistory.length && !studio.running) {
        const quickPrompts = studio.agentMode !== 'off'
          ? [
              S('Projeyi incele ve özetle', 'Inspect and summarize this project'),
              S('Testleri çalıştır', 'Run the test suite'),
              S('Olası hataları tara', 'Scan for bugs or issues'),
            ]
          : [
              S('Merhaba, bana yardımcı olur musun?', 'Hello, how can you help?'),
              S('Bir Node.js API tasarla', 'Design a clean Node.js API'),
            ];
        chatLog.appendChild(
          el('div', { class: 'studio-welcome' },
            el('div', { class: 'studio-welcome-title' }, S('✦ Doğrudan Gemini Kodlama Stüdyosu', '✦ Direct Gemini Coding Studio')),
            el('div', { class: 'studio-welcome-sub' },
              studio.agentMode === 'full'
                ? S('Proje dosyalarını okuyabilir, düzenleyebilir ve terminal komutları çalıştırabilir — tamamen kendi Gemini hesap havuzunuzla.', 'Can read & edit workspace files and run shell commands — directly on your multi-account Gemini pool.')
                : studio.agentMode === 'readonly'
                  ? S('Salt okunur ajan modu: Proje dosyalarını okuyup analiz edebilir.', 'Read-only agent mode: can inspect and search workspace files.')
                  : S('Aracı model olmadan doğrudan Gemini hesaplarınızla sohbet edin.', 'Chat directly with your Gemini accounts — zero intermediary model tokens.'),
            ),
            el('div', { class: 'studio-quick-chips' },
              ...quickPrompts.map((qp) =>
                el('button', {
                  type: 'button',
                  class: 'studio-quick-chip',
                  onclick: () => sendChat(qp),
                }, qp),
              ),
            ),
          ),
        );
      } else {
        for (const msg of studio.chatHistory) {
          if (msg.role === 'user') {
            chatLog.appendChild(el('div', { class: 'studio-msg user' }, msg.text));
            continue;
          }
          const toolStepsEl = Array.isArray(msg.toolCalls) && msg.toolCalls.length > 0
            ? el('details', { class: 'studio-tool-steps' },
                el('summary', null,
                  S('⚙ Kullanılan Araçlar (', '⚙ Tool Calls (') + msg.toolCalls.length + ')' +
                  (msg.turns ? ' · ' + msg.turns + S(' tur', ' turns') : ''),
                ),
                el('div', { class: 'studio-tool-list' },
                  ...msg.toolCalls.map((tc) =>
                    el('div', { class: 'studio-tool-step' },
                      el('div', { class: 'studio-tool-step-head' },
                        el('span', { class: tc.ok ? 'studio-tool-ok' : 'studio-tool-err' }, tc.ok ? '✓' : '✗'),
                        el('span', null, tc.summary || tc.name || 'tool'),
                      ),
                      tc.outputPreview ? el('div', { class: 'studio-tool-preview' }, tc.outputPreview) : null,
                    ),
                  ),
                ),
              )
            : null;
          chatLog.appendChild(
            el('div', { class: 'studio-msg assistant' },
              el('div', { class: 'studio-msg-head' },
                el('span', { class: 'studio-msg-author' }, '✦ Gemini'),
                renderPoolAccountBadge(msg.account, msg.failoverFrom, msg.model, msg.modelFallbackFrom),
              ),
              toolStepsEl,
              renderSafeMarkdown(msg.text),
              el('div', { class: 'studio-msg-footer' },
                el('button', {
                  type: 'button',
                  class: 'studio-copy-mini',
                  onclick: (e) => copyPlainText(msg.text, e.currentTarget),
                }, S('Yanıtı Kopyala', 'Copy Reply')),
              ),
            ),
          );
        }
        if (studio.running) {
          chatLog.appendChild(
            el('div', { class: 'studio-thinking-row' },
              el('span', { class: 'studio-pulse-dot' }),
              el('span', null,
                studio.agentMode !== 'off'
                  ? S('Gemini düşünüyor ve proje araçlarını çalıştırıyor…', 'Gemini is thinking and running workspace tools…')
                  : S('Gemini yanıt hazırlıyor…', 'Gemini is generating a response…'),
              ),
            ),
          );
        }
      }
      card.appendChild(chatLog);
      if (typeof queueMicrotask === 'function') {
        queueMicrotask(() => { try { chatLog.scrollTop = chatLog.scrollHeight; } catch {} });
      }

      const fileInput = el('input', {
        type: 'file',
        class: 'studio-file-input',
        multiple: true,
        accept: 'image/png,image/jpeg,image/webp,image/gif,application/pdf',
        onchange: (e) => onPickFiles(e.target.files, studio.attachments, 16, { allowPdf: true }),
      });

      const promptBox = el('textarea', {
        class: 'studio-textarea',
        placeholder: S('Bir şey sorun veya görev verin… (Ctrl+Enter gönderir)', 'Ask anything or give a coding task… (Ctrl+Enter to send)'),
        value: studio.prompt,
        disabled: studio.running,
        oninput: (e) => { studio.prompt = e.target.value; },
        onkeydown: (e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            sendChat();
          }
        },
      });
      card.appendChild(fileInput);

      const attachStrip = studio.attachments.length
        ? el('div', { class: 'studio-attach-list' },
            ...studio.attachments.map((att, idx) =>
              el('span', { class: 'studio-attach-chip' },
                att.name,
                el('button', {
                  type: 'button',
                  onclick: () => {
                    studio.attachments.splice(idx, 1);
                    render();
                  },
                }, '×'),
              ),
            ),
          )
        : null;

      card.appendChild(
        el('div', { class: 'studio-composer' },
          promptBox,
          attachStrip,
          el('div', { class: 'btn-row', style: 'justify-content:space-between' },
            el('div', { class: 'btn-row' },
              el('button', { type: 'button', class: 'sm', disabled: studio.running, onclick: () => fileInput.click() }, S('📎 Dosya / PDF', '📎 File / PDF')),
              el('button', { type: 'button', class: 'sm', onclick: () => { studio.showSystem = !studio.showSystem; render(); } }, S('Sistem', 'System')),
              studio.chatHistory.length ? el('button', { type: 'button', class: 'sm', disabled: studio.running, onclick: () => { studio.chatHistory = []; render(); } }, S('Temizle', 'Clear')) : null,
            ),
            el('button', { type: 'button', class: 'primary', disabled: studio.running, onclick: () => sendChat() },
              studio.running ? S('Çalışıyor…', 'Running…') : S('Gönder ↑', 'Send ↑'),
            ),
          ),
        ),
      );
      return card;
    }

    if (studio.mode === 'search') {
      const doSearch = () => {
        const q = studio.searchQuery.trim();
        if (!q) return;
        runStudioAction({ action: 'studio_search', query: q }, (data) => {
          studio.searchResult = data;
        });
      };
      card.appendChild(el('textarea', {
        class: 'studio-textarea',
        placeholder: S('Google Arama sorgusu…', 'Google Search query…'),
        value: studio.searchQuery,
        disabled: studio.running,
        oninput: (e) => { studio.searchQuery = e.target.value; },
      }));
      card.appendChild(el('div', { class: 'btn-row', style: 'margin-top:8px;justify-content:flex-end' },
        el('button', { type: 'button', class: 'primary', disabled: studio.running, onclick: doSearch },
          studio.running ? S('Aranıyor…', 'Searching…') : S('Ara', 'Search'),
        ),
      ));
      if (studio.searchResult) {
        const r = studio.searchResult;
        const cites = Array.isArray(r.citations) ? r.citations : [];
        card.appendChild(el('div', { class: 'studio-media-result' },
          renderPoolAccountBadge(r.account, r.failoverFrom, r.model),
          el('div', { class: 'studio-msg assistant', style: 'border:0;padding:0;background:transparent' }, r.text || ''),
          cites.length ? el('div', { class: 'studio-sources' },
            ...cites.slice(0, 12).map((c) => {
              const url = c && c.url ? String(c.url) : '';
              const title = (c && (c.title || c.url)) ? String(c.title || c.url) : url;
              return url ? el('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, '• ' + title) : null;
            }),
          ) : null,
        ));
      }
      return card;
    }

    if (studio.mode === 'image') {
      const refInput = el('input', {
        type: 'file',
        class: 'studio-file-input',
        multiple: true,
        accept: 'image/png,image/jpeg,image/webp,image/gif',
        onchange: (e) => onPickFiles(e.target.files, studio.imgRefs, 4, { allowPdf: false }),
      });
      const aspectSel = el('select', {
        value: studio.imgAspect,
        disabled: studio.running,
        onchange: (e) => { studio.imgAspect = e.target.value; },
      }, ...['1:1', '16:9', '9:16', '4:3', '3:4'].map((a) => el('option', { value: a }, a)));
      aspectSel.value = studio.imgAspect;
      const qualSel = el('select', {
        value: studio.imgQuality,
        disabled: studio.running,
        onchange: (e) => { studio.imgQuality = e.target.value; },
      },
        el('option', { value: 'auto' }, 'Auto'),
        el('option', { value: 'standard' }, 'Standard (1K)'),
        el('option', { value: 'high' }, 'High (2K Pro/Ultra)'),
      );
      qualSel.value = studio.imgQuality;
      card.appendChild(el('div', { class: 'studio-controls-grid' },
        el('div', { class: 'studio-field' }, el('label', null, S('Oran', 'Aspect Ratio')), aspectSel),
        el('div', { class: 'studio-field' }, el('label', null, S('Kalite', 'Quality')), qualSel),
      ));
      card.appendChild(el('textarea', {
        class: 'studio-textarea',
        placeholder: S('Nano Banana ile oluşturmak veya düzenlemek istediğiniz görseli tarif edin…', 'Describe the image to generate or edit with Nano Banana…'),
        value: studio.imgPrompt,
        disabled: studio.running,
        oninput: (e) => { studio.imgPrompt = e.target.value; },
      }));
      card.appendChild(refInput);
      if (studio.imgRefs.length) {
        card.appendChild(el('div', { class: 'studio-attach-list' },
          ...studio.imgRefs.map((att, idx) =>
            el('span', { class: 'studio-attach-chip' },
              att.name,
              el('button', { type: 'button', onclick: () => { studio.imgRefs.splice(idx, 1); render(); } }, '×'),
            ),
          ),
        ));
      }
      card.appendChild(el('div', { class: 'btn-row', style: 'margin-top:8px;justify-content:space-between' },
        el('button', { type: 'button', class: 'sm', disabled: studio.running, onclick: () => refInput.click() }, S('📎 Referans (maks 4)', '📎 Ref Images (max 4)')),
        el('button', {
          type: 'button',
          class: 'primary',
          disabled: studio.running,
          onclick: () => {
            const p = studio.imgPrompt.trim();
            if (!p) return;
            runStudioAction({
              action: 'studio_generate_image',
              prompt: p,
              aspect_ratio: studio.imgAspect,
              quality: studio.imgQuality,
              ...(studio.imgRefs.length ? { images: studio.imgRefs.map((a) => a.dataUrl) } : {}),
            }, (data) => { studio.imgResult = data; });
          },
        }, studio.running ? S('Üretiliyor…', 'Generating…') : S('Görsel Üret', 'Generate Image')),
      ));
      if (studio.imgResult) {
        const r = studio.imgResult;
        card.appendChild(el('div', { class: 'studio-media-result' },
          renderPoolAccountBadge(r.account, r.failoverFrom, r.model),
          r.dataUrl ? el('img', { src: r.dataUrl, alt: studio.imgPrompt || 'Generated image' }) : null,
          r.savedPath ? el('div', { class: 'subtitle' }, S('Kaydedildi: ', 'Saved: ') + r.savedPath) : null,
          r.dataUrl ? el('a', { href: r.dataUrl, download: r.filename || 'gemini-image.png', class: 'sm', style: 'color:#79b8ff' }, S('⬇ Görseli İndir', '⬇ Download Image')) : null,
        ));
      }
      return card;
    }

    if (studio.mode === 'music') {
      const fmtSel = el('select', {
        value: studio.musicFormat,
        disabled: studio.running,
        onchange: (e) => { studio.musicFormat = e.target.value; },
      },
        el('option', { value: 'mp3' }, 'MP3'),
        el('option', { value: 'mp4' }, 'MP4'),
      );
      fmtSel.value = studio.musicFormat;
      card.appendChild(el('div', { class: 'studio-controls-grid' },
        el('div', { class: 'studio-field' }, el('label', null, 'Format'), fmtSel),
        el('label', { class: 'check-row', style: 'align-self:end;padding-bottom:6px' },
          el('input', {
            type: 'checkbox',
            checked: studio.musicCover,
            onchange: (e) => { studio.musicCover = Boolean(e.target.checked); },
          }),
          el('span', null, S('Kapak görseli', 'Include cover')),
        ),
      ));
      card.appendChild(el('textarea', {
        class: 'studio-textarea',
        placeholder: S('Lyria 3.5 müzik promptunu yazın (tür, tempo, ruh hali)…', 'Describe the music track for Lyria 3.5…'),
        value: studio.musicPrompt,
        disabled: studio.running,
        oninput: (e) => { studio.musicPrompt = e.target.value; },
      }));
      card.appendChild(el('div', { class: 'btn-row', style: 'margin-top:8px;justify-content:flex-end' },
        el('button', {
          type: 'button',
          class: 'primary',
          disabled: studio.running,
          onclick: () => {
            const p = studio.musicPrompt.trim();
            if (!p) return;
            runStudioAction({
              action: 'studio_generate_music',
              prompt: p,
              format: studio.musicFormat,
              include_cover: studio.musicCover,
            }, (data) => { studio.musicResult = data; });
          },
        }, studio.running ? S('Üretiliyor…', 'Generating…') : S('Müzik Üret', 'Generate Music')),
      ));
      if (studio.musicResult) {
        const r = studio.musicResult;
        card.appendChild(el('div', { class: 'studio-media-result' },
          renderPoolAccountBadge(r.account, r.failoverFrom, r.model),
          r.coverDataUrl ? el('img', { src: r.coverDataUrl, alt: 'Cover art', style: 'max-height:180px' }) : null,
          r.dataUrl && r.mimeType && r.mimeType.startsWith('video/')
            ? el('video', { src: r.dataUrl, controls: true })
            : (r.dataUrl ? el('audio', { src: r.dataUrl, controls: true }) : null),
          r.savedPath ? el('div', { class: 'subtitle' }, S('Kaydedildi: ', 'Saved: ') + r.savedPath) : null,
          r.dataUrl ? el('a', { href: r.dataUrl, download: r.filename || 'gemini-music.mp3', class: 'sm', style: 'color:#79b8ff' }, S('⬇ Müziği İndir', '⬇ Download Music')) : null,
        ));
      }
      return card;
    }

    // Video / GIF (Veo)
    const vRefInput = el('input', {
      type: 'file',
      class: 'studio-file-input',
      multiple: true,
      accept: 'image/png,image/jpeg,image/webp,image/gif',
      onchange: (e) => onPickFiles(e.target.files, studio.videoRefs, 3, { allowPdf: false }),
    });
    const vFmtSel = el('select', {
      value: studio.videoFormat,
      disabled: studio.running,
      onchange: (e) => { studio.videoFormat = e.target.value; },
    },
      el('option', { value: 'mp4' }, 'MP4'),
      el('option', { value: 'gif' }, 'GIF'),
    );
    vFmtSel.value = studio.videoFormat;
    const vAspSel = el('select', {
      value: studio.videoAspect,
      disabled: studio.running,
      onchange: (e) => { studio.videoAspect = e.target.value; },
    },
      el('option', { value: '16:9' }, '16:9'),
      el('option', { value: '9:16' }, '9:16'),
    );
    vAspSel.value = studio.videoAspect;
    card.appendChild(el('div', { class: 'studio-controls-grid' },
      el('div', { class: 'studio-field' }, el('label', null, 'Format'), vFmtSel),
      el('div', { class: 'studio-field' }, el('label', null, S('Oran', 'Aspect Ratio')), vAspSel),
    ));
    card.appendChild(el('textarea', {
      class: 'studio-textarea',
      placeholder: S('Veo video veya GIF promptunu yazın (AI Plus/Pro/Ultra gerekir)…', 'Describe the video or GIF for Veo (requires AI Plus/Pro/Ultra)…'),
      value: studio.videoPrompt,
      disabled: studio.running,
      oninput: (e) => { studio.videoPrompt = e.target.value; },
    }));
    card.appendChild(vRefInput);
    if (studio.videoRefs.length) {
      card.appendChild(el('div', { class: 'studio-attach-list' },
        ...studio.videoRefs.map((att, idx) =>
          el('span', { class: 'studio-attach-chip' },
            att.name,
            el('button', { type: 'button', onclick: () => { studio.videoRefs.splice(idx, 1); render(); } }, '×'),
          ),
        ),
      ));
    }
    card.appendChild(el('div', { class: 'btn-row', style: 'margin-top:8px;justify-content:space-between' },
      el('button', { type: 'button', class: 'sm', disabled: studio.running, onclick: () => vRefInput.click() }, S('📎 Referans (maks 3)', '📎 Ref Images (max 3)')),
      el('button', {
        type: 'button',
        class: 'primary',
        disabled: studio.running,
        onclick: () => {
          const p = studio.videoPrompt.trim();
          if (!p) return;
          runStudioAction({
            action: 'studio_generate_video',
            prompt: p,
            format: studio.videoFormat,
            aspect_ratio: studio.videoAspect,
            include_thumbnail: studio.videoThumb,
            ...(studio.videoRefs.length ? { images: studio.videoRefs.map((a) => a.dataUrl) } : {}),
          }, (data) => { studio.videoResult = data; });
        },
      }, studio.running ? S('Üretiliyor (bekleyin)…', 'Generating…') : S('Video / GIF Üret', 'Generate Video / GIF')),
    ));
    if (studio.videoResult) {
      const r = studio.videoResult;
      card.appendChild(el('div', { class: 'studio-media-result' },
        renderPoolAccountBadge(r.account, r.failoverFrom, r.model),
        r.dataUrl && r.format === 'gif'
          ? el('img', { src: r.dataUrl, alt: studio.videoPrompt || 'Generated GIF' })
          : (r.dataUrl ? el('video', { src: r.dataUrl, controls: true }) : null),
        r.savedPath ? el('div', { class: 'subtitle' }, S('Kaydedildi (büyük dosya): ', 'Saved (large file): ') + r.savedPath) : null,
        r.dataUrl ? el('a', { href: r.dataUrl, download: r.filename || 'gemini-video.mp4', class: 'sm', style: 'color:#79b8ff' }, S('⬇ Videoyu İndir', '⬇ Download Video')) : null,
      ));
    }
    return card;
  }
`;
