const appRoot = document.getElementById('app');

const state = {
  view: 'chat', // 'chat' | 'search' | 'image' | 'music' | 'video' | 'accounts'
  pool: null,
  sessions: [],
  activeSessionId: null,
  workspaceDir: '',
  recentWorkspaces: [],
  prefsLoaded: false,
  fileSub: '.',
  fileEntries: [],
  fileModal: null, // { path, content }
  selectedAccountId: '',
  model: 'auto',
  thinkingLevel: '1',
  agentMode: 'full', // 'full' | 'readonly' | 'off'
  systemPrompt: '',
  showSystem: false,
  prompt: '',
  messages: [],
  attachments: [],
  running: false,
  liveEvents: [],
  abortController: null,
  banner: null, // { kind, text }
  // Search / Media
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
  // Account login callback input
  callbackInput: '',
  pollTimer: null,
};

function el(tag, attrs, ...children) {
  const node = document.createElement(tag);
  if (attrs && typeof attrs === 'object') {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k === 'style') node.setAttribute('style', v);
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
      else if (v === true) node.setAttribute(k, '');
      else node.setAttribute(k, String(v));
    }
  }
  for (const ch of children.flat()) {
    if (ch === null || ch === undefined || ch === false) continue;
    if (typeof ch === 'string' || typeof ch === 'number') node.appendChild(document.createTextNode(String(ch)));
    else node.appendChild(ch);
  }
  return node;
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function setBanner(kind, text) {
  state.banner = text ? { kind, text } : null;
  render();
}

function copyText(text, btn) {
  navigator.clipboard?.writeText(String(text || '')).then(() => {
    if (!btn) return;
    const orig = btn.textContent;
    btn.textContent = 'Kopyalandı ✓';
    setTimeout(() => { btn.textContent = orig; }, 1400);
  }).catch(() => {});
}

function renderInline(line) {
  const nodes = [];
  const src = String(line || '');
  const re = /(`[^`]+`|\*\*[^*]+\*\*)/g;
  let last = 0;
  let m;
  while ((m = re.exec(src)) !== null) {
    if (m.index > last) nodes.push(src.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith('`') && tok.endsWith('`')) {
      nodes.push(el('code', { class: 'inline-code' }, tok.slice(1, -1)));
    } else if (tok.startsWith('**') && tok.endsWith('**')) {
      nodes.push(el('strong', null, tok.slice(2, -2)));
    } else {
      nodes.push(tok);
    }
    last = m.index + tok.length;
  }
  if (last < src.length) nodes.push(src.slice(last));
  return nodes.length ? nodes : [src];
}

function renderMarkdown(raw) {
  const body = el('div', { class: 'msg-body' });
  const lines = String(raw || '').replace(/\r\n/g, '\n').split('\n');
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim().startsWith('```')) {
      const lang = line.trim().slice(3).trim() || 'code';
      const codeLines = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      const codeText = codeLines.join('\n');
      body.appendChild(
        el('div', { class: 'code-block' },
          el('div', { class: 'code-head' },
            el('span', null, lang),
            el('button', {
              type: 'button',
              class: 'sm',
              onclick: (e) => copyText(codeText, e.currentTarget),
            }, 'Kopyala'),
          ),
          el('pre', { class: 'code-pre' }, codeText),
        ),
      );
      continue;
    }
    if (/^#{1,3}\s+/.test(line)) {
      body.appendChild(el('h3', null, ...renderInline(line.replace(/^#{1,3}\s+/, ''))));
      i++;
      continue;
    }
    if (/^\s*[-*•]\s+/.test(line)) {
      const ul = el('ul');
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        ul.appendChild(el('li', null, ...renderInline(lines[i].replace(/^\s*[-*•]\s+/, ''))));
        i++;
      }
      body.appendChild(ul);
      continue;
    }
    if (/^\s*\d+\.\s+/.test(line)) {
      const ol = el('ol');
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        ol.appendChild(el('li', null, ...renderInline(lines[i].replace(/^\s*\d+\.\s+/, ''))));
        i++;
      }
      body.appendChild(ol);
      continue;
    }
    if (!line.trim()) { i++; continue; }
    const para = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('```') &&
      !/^#{1,3}\s+/.test(lines[i]) &&
      !/^\s*[-*•]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i])
    ) {
      para.push(lines[i]);
      i++;
    }
    const p = el('p');
    para.forEach((pl, idx) => {
      if (idx > 0) p.appendChild(document.createElement('br'));
      for (const n of renderInline(pl)) {
        if (typeof n === 'string') p.appendChild(document.createTextNode(n));
        else p.appendChild(n);
      }
    });
    body.appendChild(p);
  }
  return body;
}

async function persistPrefs(patch) {
  try {
    const res = await api('/api/prefs', { method: 'POST', body: JSON.stringify(patch) });
    if (Array.isArray(res?.prefs?.recentWorkspaces)) {
      state.recentWorkspaces = res.prefs.recentWorkspaces;
    }
  } catch {
    // non-fatal
  }
}

async function refreshState() {
  const data = await api('/api/state');
  state.pool = data.pool;
  state.sessions = data.sessions || [];
  if (data.prefs) {
    if (Array.isArray(data.prefs.recentWorkspaces)) {
      state.recentWorkspaces = data.prefs.recentWorkspaces;
    }
    if (!state.prefsLoaded) {
      state.prefsLoaded = true;
      if (data.prefs.model) state.model = data.prefs.model;
      if (data.prefs.agentMode) state.agentMode = data.prefs.agentMode;
      if (data.prefs.thinkingLevel) state.thinkingLevel = String(data.prefs.thinkingLevel);
    }
  }
  if (!state.workspaceDir && data.defaultWorkspace) {
    state.workspaceDir = data.defaultWorkspace;
    loadFiles('.');
  }
  scheduleLoginPoll();
  render();
}

function scheduleLoginPoll() {
  if (state.pollTimer) {
    clearTimeout(state.pollTimer);
    state.pollTimer = null;
  }
  const pending = state.pool?.pendingLogin;
  if (pending && (pending.state === 'pending' || pending.state === 'finalizing')) {
    state.pollTimer = setTimeout(() => {
      refreshState().catch(() => {});
    }, 1800);
  }
}

async function loadFiles(sub = '.') {
  if (!state.workspaceDir.trim()) return;
  try {
    const data = await api(`/api/files?dir=${encodeURIComponent(state.workspaceDir)}&sub=${encodeURIComponent(sub)}`);
    state.workspaceDir = data.workspaceDir || state.workspaceDir;
    state.fileSub = data.sub || '.';
    state.fileEntries = data.entries || [];
    render();
  } catch (err) {
    setBanner('err', `Klasör açılamadı: ${err.message}`);
  }
}

async function openFilePreview(relPath) {
  try {
    const data = await api(`/api/file?dir=${encodeURIComponent(state.workspaceDir)}&path=${encodeURIComponent(relPath)}`);
    state.fileModal = { path: relPath, content: data.output || '' };
    render();
  } catch (err) {
    setBanner('err', err.message);
  }
}

async function pickFolder() {
  try {
    const data = await api('/api/pick-folder', {
      method: 'POST',
      body: JSON.stringify({ initialDir: state.workspaceDir }),
    });
    if (data.path) {
      state.workspaceDir = data.path;
      if (Array.isArray(data.prefs?.recentWorkspaces)) {
        state.recentWorkspaces = data.prefs.recentWorkspaces;
      }
      state.fileSub = '.';
      await loadFiles('.');
    }
  } catch (err) {
    setBanner('err', err.message);
  }
}

async function saveCurrentSession() {
  if (!state.messages.length) return;
  const firstUser = state.messages.find((m) => m.role === 'user')?.text || 'Yeni Sohbet';
  const title = firstUser.replace(/\s+/g, ' ').trim().slice(0, 56);
  try {
    const data = await api('/api/sessions', {
      method: 'POST',
      body: JSON.stringify({
        id: state.activeSessionId,
        title,
        workspaceDir: state.workspaceDir,
        messages: state.messages,
      }),
    });
    state.activeSessionId = data.session.id;
    await refreshState();
  } catch {
    // non-fatal
  }
}

async function openSession(id) {
  try {
    const data = await api(`/api/sessions/${encodeURIComponent(id)}`);
    state.activeSessionId = data.session.id;
    state.messages = data.session.messages || [];
    if (data.session.workspaceDir) {
      state.workspaceDir = data.session.workspaceDir;
      loadFiles('.');
    }
    state.view = 'chat';
    render();
  } catch (err) {
    setBanner('err', err.message);
  }
}

async function deleteSession(id, e) {
  e.stopPropagation();
  try {
    await api(`/api/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (state.activeSessionId === id) {
      state.activeSessionId = null;
      state.messages = [];
    }
    await refreshState();
  } catch (err) {
    setBanner('err', err.message);
  }
}

function newChat() {
  state.activeSessionId = null;
  state.messages = [];
  state.banner = null;
  state.view = 'chat';
  render();
}

function readFilesAsDataUrls(fileList, target, maxCount, { allowPdf = false } = {}) {
  const promises = [];
  for (let i = 0; i < fileList.length && target.length + promises.length < maxCount; i++) {
    const f = fileList[i];
    if (!f) continue;
    const isPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
    if (isPdf && !allowPdf) continue;
    promises.push(new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve({
        name: f.name,
        kind: isPdf ? 'document' : 'image',
        dataUrl: String(reader.result || ''),
      });
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(f);
    }));
  }
  Promise.all(promises).then((items) => {
    for (const item of items) if (item) target.push(item);
    render();
  });
}

async function sendChat(overridePrompt) {
  if (state.running) return;
  const text = (typeof overridePrompt === 'string' ? overridePrompt : state.prompt).trim();
  if (!text && !state.attachments.length) return;
  const userText = text || 'Ekli dosyayı analiz et.';
  const nextMessages = [...state.messages, { role: 'user', text: userText }];
  const images = state.attachments.filter((a) => a.kind === 'image').map((a) => a.dataUrl);
  const documents = state.attachments.filter((a) => a.kind === 'document').map((a) => a.dataUrl);

  state.messages = nextMessages;
  state.prompt = '';
  state.attachments = [];
  state.running = true;
  state.liveEvents = [];
  state.banner = null;
  state.abortController = new AbortController();
  render();

  try {
    const res = await fetch('/api/chat/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: state.abortController.signal,
      body: JSON.stringify({
        messages: nextMessages.map((m) => ({ role: m.role, content: m.text })),
        agent_mode: state.agentMode,
        workspace_dir: state.workspaceDir,
        ...(state.selectedAccountId ? { account_id: state.selectedAccountId } : {}),
        ...(state.model !== 'auto' ? { model: state.model } : {}),
        ...(state.systemPrompt.trim() ? { system: state.systemPrompt.trim() } : {}),
        ...(state.model !== 'gemini-auto' && state.model !== 'gemini-flash-lite'
          ? { thinking_level: Number(state.thinkingLevel) }
          : {}),
        ...(images.length ? { images } : {}),
        ...(documents.length ? { documents } : {}),
      }),
    });

    if (!res.ok || !res.body) {
      throw new Error(`HTTP ${res.status}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    const handleSseBlock = (block) => {
      let evName = 'message';
      let dataStr = '';
      for (const line of block.split('\n')) {
        if (line.startsWith('event:')) evName = line.slice(6).trim();
        else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
      }
      if (!dataStr) return;
      let parsed;
      try { parsed = JSON.parse(dataStr); } catch { return; }
      if (evName === 'progress') {
        if (parsed.type === 'tool_done') {
          const idx = state.liveEvents.findIndex((e) => e.type === 'tool_start' && e.summary === parsed.summary && e.pending);
          if (idx >= 0) {
            state.liveEvents[idx] = { ...parsed, pending: false };
          } else {
            state.liveEvents.push({ ...parsed, pending: false });
          }
        } else if (parsed.type === 'tool_start') {
          state.liveEvents.push({ ...parsed, pending: true });
        } else if (parsed.type === 'turn_start') {
          state.liveEvents.push({ ...parsed });
        }
        render();
      } else if (evName === 'done') {
        if (parsed.pool) state.pool = parsed.pool;
        state.messages = [
          ...state.messages,
          {
            role: 'assistant',
            text: parsed.text || '(boş yanıt)',
            model: parsed.model,
            modelFallbackFrom: parsed.modelFallbackFrom || null,
            account: parsed.account,
            failoverFrom: parsed.failoverFrom,
            turns: parsed.turns || null,
            toolCalls: parsed.toolCalls || [],
          },
        ];
        if (state.agentMode === 'full') loadFiles(state.fileSub);
        saveCurrentSession();
      } else if (evName === 'error') {
        state.banner = { kind: 'err', text: `[${parsed.code || 'HATA'}] ${parsed.message || 'İstek başarısız oldu.'}` };
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let splitIdx;
      while ((splitIdx = buffer.indexOf('\n\n')) !== -1) {
        const block = buffer.slice(0, splitIdx);
        buffer = buffer.slice(splitIdx + 2);
        handleSseBlock(block);
      }
    }
  } catch (err) {
    if (err.name === 'AbortError') {
      state.banner = { kind: 'info', text: 'İşlem kullanıcı tarafından durduruldu.' };
    } else {
      state.banner = { kind: 'err', text: err.message || String(err) };
    }
  } finally {
    state.running = false;
    state.abortController = null;
    state.liveEvents = [];
    render();
  }
}

function stopRunning() {
  try { state.abortController?.abort(); } catch {}
}

// ── Renderers ──────────────────────────────────────────────────────────────
function renderSidebar() {
  const pool = state.pool || { healthyAccounts: 0, totalAccounts: 0 };
  const navItems = [
    ['chat', '💬 Kodlama & Sohbet'],
    ['search', '🔍 Web Arama'],
    ['image', '🎨 Görsel Üret'],
    ['music', '🎵 Müzik Üret'],
    ['video', '🎬 Video / GIF'],
    ['accounts', `👤 Hesaplar (${pool.totalAccounts || 0})`],
  ];

  const parentSub = state.fileSub && state.fileSub !== '.'
    ? (state.fileSub.includes('/') ? state.fileSub.split('/').slice(0, -1).join('/') : '.')
    : null;

  return el('aside', { class: 'sidebar' },
    el('div', { class: 'brand-bar' },
      el('div', { class: 'brand-title' },
        el('span', { class: 'brand-star' }, '✦'),
        el('span', null, 'Gemini Studio'),
      ),
      el('span', { class: pool.healthyAccounts > 0 ? 'badge ok' : 'badge warn' },
        `${pool.healthyAccounts || 0}/${pool.totalAccounts || 0}`,
      ),
    ),
    el('nav', { class: 'nav-list' },
      ...navItems.map(([id, label]) =>
        el('button', {
          type: 'button',
          class: 'nav-item' + (state.view === id ? ' active' : ''),
          onclick: () => { state.view = id; state.banner = null; render(); },
        }, label),
      ),
    ),
    el('div', { class: 'sidebar-section', style: 'max-height: 30%;' },
      el('div', { class: 'sidebar-section-head' },
        el('span', { class: 'sidebar-label' }, 'Sohbetler'),
        el('button', { type: 'button', class: 'sm primary', onclick: newChat }, '+ Yeni'),
      ),
      el('div', { class: 'sidebar-scroll' },
        ...(state.sessions.length
          ? state.sessions.map((s) =>
              el('div', {
                class: 'session-row' + (state.activeSessionId === s.id ? ' active' : ''),
                onclick: () => openSession(s.id),
              },
                el('span', { class: 'session-title', title: s.title }, s.title),
                el('button', {
                  type: 'button',
                  class: 'icon-btn',
                  title: 'Sil',
                  onclick: (e) => deleteSession(s.id, e),
                }, '×'),
              ),
            )
          : [el('div', { style: 'font-size:11.5px;color:var(--fg-muted);padding:4px 6px;' }, 'Henüz kayıtlı sohbet yok.')]),
      ),
    ),
    el('div', { class: 'sidebar-section grow' },
      el('div', { class: 'sidebar-section-head' },
        el('span', { class: 'sidebar-label' }, '📁 Proje Dosyaları'),
        el('button', { type: 'button', class: 'sm', onclick: () => loadFiles(state.fileSub) }, '↻'),
      ),
      el('div', { class: 'sidebar-scroll' },
        parentSub !== null
          ? el('div', { class: 'file-row is-dir', onclick: () => loadFiles(parentSub) }, '⬆ ..')
          : null,
        ...state.fileEntries.map((entry) =>
          el('div', {
            class: 'file-row' + (entry.isDir ? ' is-dir' : ''),
            title: entry.relPath,
            onclick: () => entry.isDir ? loadFiles(entry.relPath) : openFilePreview(entry.relPath),
          }, (entry.isDir ? '📁 ' : '📄 ') + entry.name),
        ),
      ),
    ),
  );
}

function renderTopbar() {
  const accounts = (state.pool?.accounts || []).filter((a) => a.enabled);
  const isAutoOrLite = state.model === 'gemini-auto' || state.model === 'gemini-flash-lite';

  const accSel = el('select', {
    disabled: state.running,
    onchange: (e) => { state.selectedAccountId = e.target.value; },
  },
    el('option', { value: '' }, 'Otomatik Havuz (Failover)'),
    ...accounts.map((a) => el('option', { value: a.id }, `${a.accountEmail || a.label} [${a.subscriptionTier || '?'}]`)),
  );
  accSel.value = state.selectedAccountId;

  const modelSel = el('select', {
    disabled: state.running,
    onchange: (e) => { state.model = e.target.value; persistPrefs({ model: state.model }); render(); },
  },
    el('option', { value: 'auto' }, 'Auto (En İyi Uygun)'),
    el('option', { value: 'gemini-auto' }, 'gemini-auto'),
    el('option', { value: 'gemini-neon' }, 'gemini-neon (Pro)'),
    el('option', { value: 'gemini-carbon' }, 'gemini-carbon (Ultra/Pro)'),
    el('option', { value: 'gemini-hydrogen' }, 'gemini-hydrogen (Fast)'),
    el('option', { value: 'gemini-flash-lite' }, 'gemini-flash-lite'),
  );
  modelSel.value = state.model;

  const thinkSel = el('select', {
    disabled: state.running || isAutoOrLite,
    onchange: (e) => { state.thinkingLevel = e.target.value; persistPrefs({ thinkingLevel: state.thinkingLevel }); },
  },
    el('option', { value: '0' }, 'Düşünme: Kapalı'),
    el('option', { value: '1' }, 'Düşünme: Orta'),
    el('option', { value: '2' }, 'Düşünme: Yüksek'),
  );
  thinkSel.value = state.thinkingLevel;

  const agentSel = el('select', {
    disabled: state.running,
    onchange: (e) => { state.agentMode = e.target.value; persistPrefs({ agentMode: state.agentMode }); render(); },
  },
    el('option', { value: 'full' }, 'Ajan: Tam Yetki (Oku+Yaz+Komut)'),
    el('option', { value: 'readonly' }, 'Ajan: Salt Okunur'),
    el('option', { value: 'off' }, 'Sadece Sohbet'),
  );
  agentSel.value = state.agentMode;

  const recentDatalist = el('datalist', { id: 'recent-workspaces' },
    ...state.recentWorkspaces.map((dir) => el('option', { value: dir })),
  );

  return el('header', { class: 'topbar' },
    recentDatalist,
    el('div', { class: 'topbar-group' },
      el('div', { class: 'ws-pill' },
        el('span', null, '📁'),
        el('input', {
          type: 'text',
          list: 'recent-workspaces',
          value: state.workspaceDir,
          placeholder: 'Proje klasör yolu…',
          oninput: (e) => { state.workspaceDir = e.target.value; },
          onchange: () => { if (state.workspaceDir.trim()) loadFiles('.'); },
          onkeydown: (e) => { if (e.key === 'Enter') loadFiles('.'); },
        }),
        el('button', { type: 'button', class: 'sm', onclick: pickFolder }, 'Seç'),
      ),
      state.view === 'chat' ? agentSel : null,
    ),
    el('div', { class: 'topbar-group' },
      accSel,
      state.view === 'chat' ? modelSel : null,
      state.view === 'chat' ? thinkSel : null,
    ),
  );
}

function renderChatView() {
  const stream = el('div', { class: 'chat-stream' });

  if (!state.messages.length && !state.running) {
    const cards = [
      ['Projeyi İncele', 'Klasör yapısını ve ana bileşenleri özetle', 'Bu projeyi incele, klasör yapısını ve temel mimarisini özetle.'],
      ['Testleri Çalıştır', 'Proje testlerini çalıştırıp sonuçları raporla', 'Projedeki testleri çalıştır ve sonuçlarını raporla.'],
      ['Hata & Kod Analizi', 'Olası bug ve iyileştirme noktalarını bul', 'Projedeki potansiyel hataları ve iyileştirilebilecek yerleri tara.'],
      ['Dosya Düzenle / Yaz', 'Doğrudan kod yaz, düzenle ve doğrula', 'Git durumunu kontrol et ve son değişiklikleri özetle.'],
    ];
    stream.appendChild(
      el('div', { class: 'welcome-box' },
        el('h1', null, '✦ Gemini Coding Studio'),
        el('p', null, 'Antigravity eklentisi olmadan, doğrudan kendi çoklu Google Gemini hesap havuzunla proje dosyalarını oku, düzenle ve komut çalıştır.'),
        el('div', { class: 'quick-grid' },
          ...cards.map(([title, sub, prompt]) =>
            el('button', { type: 'button', class: 'quick-card', onclick: () => sendChat(prompt) },
              el('strong', null, title),
              el('span', null, sub),
            ),
          ),
        ),
      ),
    );
  } else {
    for (const msg of state.messages) {
      if (msg.role === 'user') {
        stream.appendChild(el('div', { class: 'msg-card user' }, msg.text));
        continue;
      }
      const badges = [];
      if (msg.model) badges.push(el('span', { class: 'badge accent' }, msg.model));
      if (msg.modelFallbackFrom && msg.modelFallbackFrom !== msg.model) {
        badges.push(el('span', { class: 'badge warn' }, `${msg.modelFallbackFrom} → ${msg.model}`));
      }
      if (msg.account) badges.push(el('span', { class: 'badge ok' }, msg.account.email || msg.account.label));
      if (msg.failoverFrom) badges.push(el('span', { class: 'badge warn' }, `Geçiş: ${msg.failoverFrom}`));

      const toolBox = Array.isArray(msg.toolCalls) && msg.toolCalls.length > 0
        ? el('details', { class: 'tool-box' },
            el('summary', null, `⚙ Kullanılan Araçlar (${msg.toolCalls.length})${msg.turns ? ` · ${msg.turns} tur` : ''}`),
            el('div', { class: 'tool-list' },
              ...msg.toolCalls.map((tc) =>
                el('div', { class: 'tool-item' },
                  el('div', { class: 'tool-item-head' },
                    el('span', { style: tc.ok ? 'color:var(--ok)' : 'color:var(--err)' }, tc.ok ? '✓' : '✗'),
                    el('span', null, tc.summary || tc.name),
                  ),
                  tc.outputPreview ? el('div', { class: 'tool-preview' }, tc.outputPreview) : null,
                ),
              ),
            ),
          )
        : null;

      stream.appendChild(
        el('div', { class: 'msg-card assistant' },
          el('div', { class: 'msg-head' },
            el('span', { class: 'msg-author' }, '✦ Gemini'),
            el('div', { class: 'msg-badges' }, ...badges),
          ),
          toolBox,
          renderMarkdown(msg.text),
          el('div', { class: 'msg-footer' },
            el('button', {
              type: 'button',
              class: 'sm',
              onclick: (e) => copyText(msg.text, e.currentTarget),
            }, 'Yanıtı Kopyala'),
          ),
        ),
      );
    }

    if (state.running) {
      const toolEvents = state.liveEvents.filter((e) => e.type === 'tool_start' || e.type === 'tool_done');
      const lastTurn = [...state.liveEvents].reverse().find((e) => e.type === 'turn_start');
      stream.appendChild(
        el('div', { class: 'live-card' },
          el('div', { class: 'live-head' },
            el('span', { class: 'pulse-dot' }),
            el('span', null, lastTurn ? `Gemini çalışıyor (Tur ${lastTurn.turn})…` : 'Gemini düşünüyor…'),
          ),
          toolEvents.length
            ? el('div', { class: 'tool-list' },
                ...toolEvents.map((ev) =>
                  el('div', { class: 'tool-item' },
                    el('div', { class: 'tool-item-head' },
                      el('span', { style: ev.pending ? 'color:#60a5fa' : (ev.ok ? 'color:var(--ok)' : 'color:var(--err)') },
                        ev.pending ? '⏳' : (ev.ok ? '✓' : '✗'),
                      ),
                      el('span', null, ev.summary || ev.name),
                    ),
                    ev.outputPreview ? el('div', { class: 'tool-preview' }, ev.outputPreview) : null,
                  ),
                ),
              )
            : null,
        ),
      );
    }
  }

  queueMicrotask(() => { try { stream.scrollTop = stream.scrollHeight; } catch {} });

  const fileInput = el('input', {
    type: 'file',
    class: 'hidden',
    multiple: true,
    accept: 'image/png,image/jpeg,image/webp,image/gif,application/pdf',
    onchange: (e) => readFilesAsDataUrls(e.target.files, state.attachments, 16, { allowPdf: true }),
  });

  const promptEl = el('textarea', {
    placeholder: 'Görev veya soru yazın… (Ctrl+Enter gönderir)',
    disabled: state.running,
    oninput: (e) => { state.prompt = e.target.value; },
    onkeydown: (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        sendChat();
      }
    },
  });
  promptEl.value = state.prompt;

  return el('div', { class: 'chat-view' },
    state.banner ? el('div', { class: `banner ${state.banner.kind}` }, state.banner.text) : null,
    state.showSystem
      ? el('div', { style: 'margin-bottom:10px;' },
          el('textarea', {
            style: 'width:100%;min-height:56px;',
            placeholder: 'İsteğe bağlı özel sistem talimatı…',
            oninput: (e) => { state.systemPrompt = e.target.value; },
          }, state.systemPrompt),
        )
      : null,
    stream,
    fileInput,
    el('div', { class: 'composer' },
      promptEl,
      state.attachments.length
        ? el('div', { class: 'attach-chips' },
            ...state.attachments.map((att, idx) =>
              el('span', { class: 'attach-chip' },
                att.name,
                el('button', {
                  type: 'button',
                  class: 'icon-btn',
                  onclick: () => { state.attachments.splice(idx, 1); render(); },
                }, '×'),
              ),
            ),
          )
        : null,
      el('div', { class: 'composer-bar' },
        el('div', { class: 'row' },
          el('button', { type: 'button', class: 'sm', disabled: state.running, onclick: () => fileInput.click() }, '📎 Dosya / PDF'),
          el('button', { type: 'button', class: 'sm', onclick: () => { state.showSystem = !state.showSystem; render(); } }, 'Sistem Talimatı'),
          state.messages.length ? el('button', { type: 'button', class: 'sm', disabled: state.running, onclick: newChat }, 'Temizle') : null,
        ),
        el('div', { class: 'row' },
          state.running
            ? el('button', { type: 'button', class: 'danger', onclick: stopRunning }, '■ Durdur')
            : el('button', { type: 'button', class: 'primary', onclick: () => sendChat() }, 'Gönder ↑'),
        ),
      ),
    ),
  );
}

function renderSearchView() {
  const runSearch = async () => {
    if (!state.searchQuery.trim() || state.running) return;
    state.running = true; state.banner = null; render();
    try {
      state.searchResult = await api('/api/search', {
        method: 'POST',
        body: JSON.stringify({ query: state.searchQuery, account_id: state.selectedAccountId || undefined }),
      });
    } catch (err) {
      state.banner = { kind: 'err', text: err.message };
    } finally {
      state.running = false; render();
    }
  };
  const qBox = el('textarea', {
    placeholder: 'Google Arama sorgusu yazın…',
    disabled: state.running,
    oninput: (e) => { state.searchQuery = e.target.value; },
  });
  qBox.value = state.searchQuery;

  return el('div', { class: 'page-scroll' },
    el('div', { class: 'page-inner' },
      state.banner ? el('div', { class: `banner ${state.banner.kind}` }, state.banner.text) : null,
      el('div', { class: 'panel-card' },
        el('h2', null, '🔍 Google Web Arama'),
        qBox,
        el('div', { class: 'row' },
          el('button', { type: 'button', class: 'primary', disabled: state.running, onclick: runSearch },
            state.running ? 'Aranıyor…' : 'Ara',
          ),
        ),
      ),
      state.searchResult
        ? el('div', { class: 'panel-card' },
            renderMarkdown(state.searchResult.text || ''),
            ...(Array.isArray(state.searchResult.citations) && state.searchResult.citations.length
              ? [el('div', { style: 'display:flex;flex-direction:column;gap:4px;font-size:12px;' },
                  el('strong', null, 'Kaynaklar:'),
                  ...state.searchResult.citations.map((c) =>
                    el('a', { href: c.url, target: '_blank', rel: 'noreferrer', style: 'color:#60a5fa;' }, c.title || c.url),
                  ),
                )]
              : []),
          )
        : null,
    ),
  );
}

function renderImageView() {
  const refInput = el('input', {
    type: 'file',
    class: 'hidden',
    multiple: true,
    accept: 'image/png,image/jpeg,image/webp',
    onchange: (e) => readFilesAsDataUrls(e.target.files, state.imgRefs, 8),
  });
  const generate = async () => {
    if (!state.imgPrompt.trim() || state.running) return;
    state.running = true; state.banner = null; render();
    try {
      state.imgResult = await api('/api/image', {
        method: 'POST',
        body: JSON.stringify({
          prompt: state.imgPrompt,
          aspect_ratio: state.imgAspect,
          quality: state.imgQuality,
          images: state.imgRefs.map((r) => r.dataUrl),
          account_id: state.selectedAccountId || undefined,
        }),
      });
    } catch (err) {
      state.banner = { kind: 'err', text: err.message };
    } finally {
      state.running = false; render();
    }
  };
  const pBox = el('textarea', {
    placeholder: 'Üretilecek veya düzenlenecek görseli tarif edin…',
    disabled: state.running,
    oninput: (e) => { state.imgPrompt = e.target.value; },
  });
  pBox.value = state.imgPrompt;

  const aspectSel = el('select', { onchange: (e) => { state.imgAspect = e.target.value; } },
    ...['1:1', '16:9', '9:16', '4:3', '3:4'].map((a) => el('option', { value: a }, `Oran: ${a}`)),
  );
  aspectSel.value = state.imgAspect;

  const qualSel = el('select', { onchange: (e) => { state.imgQuality = e.target.value; } },
    el('option', { value: 'auto' }, 'Kalite: Auto'),
    el('option', { value: 'standard' }, 'Standart (1K)'),
    el('option', { value: 'high' }, 'Yüksek (2K+)'),
  );
  qualSel.value = state.imgQuality;

  return el('div', { class: 'page-scroll' },
    el('div', { class: 'page-inner' },
      state.banner ? el('div', { class: `banner ${state.banner.kind}` }, state.banner.text) : null,
      el('div', { class: 'panel-card' },
        el('h2', null, '🎨 Nano Banana Görsel Stüdyosu'),
        pBox,
        refInput,
        el('div', { class: 'row-between' },
          el('div', { class: 'row' },
            aspectSel,
            qualSel,
            el('button', { type: 'button', class: 'sm', onclick: () => refInput.click() }, `Referans Görsel (${state.imgRefs.length})`),
            state.imgRefs.length ? el('button', { type: 'button', class: 'sm', onclick: () => { state.imgRefs = []; render(); } }, 'Temizle') : null,
          ),
          el('button', { type: 'button', class: 'primary', disabled: state.running, onclick: generate },
            state.running ? 'Üretiliyor…' : 'Görsel Üret',
          ),
        ),
      ),
      state.imgResult?.media?.dataUrl
        ? el('div', { class: 'panel-card media-preview' },
            el('img', { src: state.imgResult.media.dataUrl, alt: 'Generated image' }),
            el('div', { class: 'row' },
              el('a', { href: state.imgResult.media.dataUrl, download: 'gemini-image.png' },
                el('button', { type: 'button', class: 'primary sm' }, 'İndir (PNG)'),
              ),
            ),
          )
        : (state.imgResult?.media?.savedPath
            ? el('div', { class: 'panel-card' }, `Kaydedildi: ${state.imgResult.media.savedPath}`)
            : null),
    ),
  );
}

function renderMusicView() {
  const generate = async () => {
    if (!state.musicPrompt.trim() || state.running) return;
    state.running = true; state.banner = null; render();
    try {
      state.musicResult = await api('/api/music', {
        method: 'POST',
        body: JSON.stringify({
          prompt: state.musicPrompt,
          format: state.musicFormat,
          include_cover: state.musicCover,
          account_id: state.selectedAccountId || undefined,
        }),
      });
    } catch (err) {
      state.banner = { kind: 'err', text: err.message };
    } finally {
      state.running = false; render();
    }
  };
  const pBox = el('textarea', {
    placeholder: 'Müzik tarzı, enstrüman ve ruh halini tarif edin…',
    disabled: state.running,
    oninput: (e) => { state.musicPrompt = e.target.value; },
  });
  pBox.value = state.musicPrompt;

  const fmtSel = el('select', { onchange: (e) => { state.musicFormat = e.target.value; } },
    el('option', { value: 'mp3' }, 'MP3'),
    el('option', { value: 'mp4' }, 'MP4'),
  );
  fmtSel.value = state.musicFormat;

  return el('div', { class: 'page-scroll' },
    el('div', { class: 'page-inner' },
      state.banner ? el('div', { class: `banner ${state.banner.kind}` }, state.banner.text) : null,
      el('div', { class: 'panel-card' },
        el('h2', null, '🎵 Lyria 3.5 Müzik Stüdyosu'),
        pBox,
        el('div', { class: 'row-between' },
          el('div', { class: 'row' }, fmtSel),
          el('button', { type: 'button', class: 'primary', disabled: state.running, onclick: generate },
            state.running ? 'Üretiliyor…' : 'Müzik Üret',
          ),
        ),
      ),
      state.musicResult?.media?.dataUrl
        ? el('div', { class: 'panel-card media-preview' },
            state.musicResult.cover?.dataUrl ? el('img', { src: state.musicResult.cover.dataUrl, style: 'max-height:240px;' }) : null,
            el('audio', { controls: true, src: state.musicResult.media.dataUrl }),
            el('a', { href: state.musicResult.media.dataUrl, download: `gemini-music.${state.musicFormat}` },
              el('button', { type: 'button', class: 'primary sm' }, 'İndir'),
            ),
          )
        : (state.musicResult?.media?.savedPath
            ? el('div', { class: 'panel-card' }, `Kaydedildi: ${state.musicResult.media.savedPath}`)
            : null),
    ),
  );
}

function renderVideoView() {
  const generate = async () => {
    if (!state.videoPrompt.trim() || state.running) return;
    state.running = true; state.banner = null; render();
    try {
      state.videoResult = await api('/api/video', {
        method: 'POST',
        body: JSON.stringify({
          prompt: state.videoPrompt,
          format: state.videoFormat,
          aspect_ratio: state.videoAspect,
          include_thumbnail: state.videoThumb,
          account_id: state.selectedAccountId || undefined,
        }),
      });
    } catch (err) {
      state.banner = { kind: 'err', text: err.message };
    } finally {
      state.running = false; render();
    }
  };
  const pBox = el('textarea', {
    placeholder: 'Video veya GIF sahnesini tarif edin…',
    disabled: state.running,
    oninput: (e) => { state.videoPrompt = e.target.value; },
  });
  pBox.value = state.videoPrompt;

  const fmtSel = el('select', { onchange: (e) => { state.videoFormat = e.target.value; } },
    el('option', { value: 'mp4' }, 'MP4 Video'),
    el('option', { value: 'gif' }, 'GIF'),
  );
  fmtSel.value = state.videoFormat;

  const aspSel = el('select', { onchange: (e) => { state.videoAspect = e.target.value; } },
    el('option', { value: '16:9' }, '16:9 Yatay'),
    el('option', { value: '9:16' }, '9:16 Dikey'),
  );
  aspSel.value = state.videoAspect;

  return el('div', { class: 'page-scroll' },
    el('div', { class: 'page-inner' },
      state.banner ? el('div', { class: `banner ${state.banner.kind}` }, state.banner.text) : null,
      el('div', { class: 'panel-card' },
        el('h2', null, '🎬 Veo Video / GIF Stüdyosu'),
        pBox,
        el('div', { class: 'row-between' },
          el('div', { class: 'row' }, fmtSel, aspSel),
          el('button', { type: 'button', class: 'primary', disabled: state.running, onclick: generate },
            state.running ? 'Üretiliyor (1-2 dk)…' : 'Video Üret',
          ),
        ),
      ),
      state.videoResult?.media?.dataUrl
        ? el('div', { class: 'panel-card media-preview' },
            state.videoFormat === 'gif'
              ? el('img', { src: state.videoResult.media.dataUrl })
              : el('video', { controls: true, src: state.videoResult.media.dataUrl }),
            el('a', { href: state.videoResult.media.dataUrl, download: `gemini-video.${state.videoFormat}` },
              el('button', { type: 'button', class: 'primary sm' }, 'İndir'),
            ),
          )
        : (state.videoResult?.media?.savedPath
            ? el('div', { class: 'panel-card' }, `Kaydedildi: ${state.videoResult.media.savedPath}`)
            : null),
    ),
  );
}

function renderAccountsView() {
  const pool = state.pool || { routingMode: 'auto', accounts: [], healthyAccounts: 0, totalAccounts: 0, pendingLogin: null };
  const pending = pool.pendingLogin && (pool.pendingLogin.state === 'pending' || pool.pendingLogin.state === 'finalizing')
    ? pool.pendingLogin
    : null;

  const runAcc = async (url, body = {}) => {
    state.running = true; state.banner = null; render();
    try {
      const data = await api(url, { method: 'POST', body: JSON.stringify(body) });
      if (data.pool) state.pool = data.pool;
      if (data.notice) state.banner = { kind: 'ok', text: data.notice };
      scheduleLoginPoll();
    } catch (err) {
      state.banner = { kind: 'err', text: err.message };
    } finally {
      state.running = false; render();
    }
  };

  return el('div', { class: 'page-scroll' },
    el('div', { class: 'page-inner' },
      state.banner ? el('div', { class: `banner ${state.banner.kind}` }, state.banner.text) : null,
      el('div', { class: 'panel-card' },
        el('div', { class: 'row-between' },
          el('h2', null, `👤 Çoklu Google Hesap Havuzu (${pool.healthyAccounts}/${pool.totalAccounts} sağlıklı)`),
          el('div', { class: 'row' },
            el('button', { type: 'button', class: 'sm', disabled: state.running, onclick: () => runAcc('/api/accounts/refresh-quota') }, '↻ Kotaları Yenile'),
            el('button', { type: 'button', class: 'primary sm', disabled: state.running || Boolean(pending), onclick: () => runAcc('/api/accounts/add') }, '+ Hesap Ekle'),
          ),
        ),
        el('div', { class: 'row-between' },
          el('span', { style: 'color:var(--fg-muted);font-size:12.5px;' },
            pool.routingMode === 'manual'
              ? 'Yönlendirme: Manuel (Sabit hesap)'
              : 'Yönlendirme: Otomatik (Kota & 429 Failover)',
          ),
          el('div', { class: 'row' },
            el('button', {
              type: 'button',
              class: pool.routingMode !== 'manual' ? 'primary sm' : 'sm',
              onclick: () => runAcc('/api/accounts/mode', { routing_mode: 'auto' }),
            }, 'Otomatik'),
            el('button', {
              type: 'button',
              class: pool.routingMode === 'manual' ? 'primary sm' : 'sm',
              onclick: () => runAcc('/api/accounts/mode', { routing_mode: 'manual' }),
            }, 'Manuel'),
          ),
        ),
        pending
          ? el('div', { class: 'account-card active' },
              el('strong', null, pending.state === 'finalizing' ? 'Hesap doğrulanıyor…' : 'Yeni Google Hesabı Bağla'),
              el('div', { class: 'row' },
                pending.authorizationUrl
                  ? el('a', { href: pending.authorizationUrl, target: '_blank', rel: 'noreferrer' },
                      el('button', { type: 'button', class: 'primary sm' }, 'Google Girişini Aç'),
                    )
                  : null,
                pending.authorizationUrl
                  ? el('button', {
                      type: 'button',
                      class: 'sm',
                      onclick: (e) => copyText(pending.authorizationUrl, e.currentTarget),
                    }, 'Linki Kopyala')
                  : null,
                el('button', {
                  type: 'button',
                  class: 'sm',
                  onclick: () => runAcc('/api/accounts/cancel', { flow_id: pending.flowId }),
                }, 'İptal'),
              ),
              el('div', { class: 'row' },
                el('input', {
                  type: 'text',
                  style: 'flex:1;',
                  placeholder: 'Gerekirse localhost callback URL yapıştırın…',
                  value: state.callbackInput,
                  oninput: (e) => { state.callbackInput = e.target.value; },
                }),
                el('button', {
                  type: 'button',
                  class: 'sm',
                  onclick: () => {
                    const cb = state.callbackInput.trim();
                    if (!cb) return;
                    state.callbackInput = '';
                    runAcc('/api/accounts/complete', { flow_id: pending.flowId, callback_url: cb });
                  },
                }, 'Gönder'),
              ),
            )
          : null,
        el('div', { class: 'account-grid' },
          ...(pool.accounts || []).map((acc) =>
            el('div', { class: 'account-card' + (acc.active ? ' active' : '') + (!acc.enabled ? ' disabled' : '') },
              el('div', { class: 'row-between' },
                el('strong', { style: 'font-size:13px;word-break:break-all;' }, acc.accountEmail || acc.label || acc.id),
                el('div', { class: 'row' },
                  acc.active ? el('span', { class: 'badge accent' }, 'Aktif') : null,
                  el('span', { class: 'badge' }, acc.subscriptionTier || 'unknown'),
                  el('span', { class: acc.enabled ? 'badge ok' : 'badge' }, acc.enabled ? 'Hazır' : 'Pasif'),
                ),
              ),
              ...(acc.quota?.rows || []).slice(0, 3).map((r) => {
                const pct = typeof r.remainingPercent === 'number' ? r.remainingPercent : 0;
                return el('div', { class: 'quota-row' },
                  el('span', null, r.label),
                  el('div', { class: 'quota-track' }, el('div', { class: 'quota-fill', style: `width:${pct}%` })),
                  el('span', { style: 'text-align:right;' }, `${pct}%`),
                );
              }),
              el('div', { class: 'row' },
                !acc.active ? el('button', { type: 'button', class: 'sm', onclick: () => runAcc('/api/accounts/select', { account_id: acc.id }) }, 'Aktif Yap') : null,
                el('button', { type: 'button', class: 'sm', onclick: () => runAcc('/api/accounts/toggle', { account_id: acc.id, enabled: !acc.enabled }) }, acc.enabled ? 'Pasifleştir' : 'Etkinleştir'),
                el('button', { type: 'button', class: 'sm', onclick: () => runAcc('/api/accounts/refresh-quota', { account_id: acc.id }) }, 'Kota'),
                el('button', { type: 'button', class: 'sm danger', onclick: () => runAcc('/api/accounts/remove', { account_id: acc.id }) }, 'Kaldır'),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

function renderFileModal() {
  if (!state.fileModal) return null;
  return el('div', {
    class: 'modal-backdrop',
    onclick: (e) => { if (e.target === e.currentTarget) { state.fileModal = null; render(); } },
  },
    el('div', { class: 'modal-card' },
      el('div', { class: 'modal-head' },
        el('span', null, `📄 ${state.fileModal.path}`),
        el('div', { class: 'row' },
          el('button', {
            type: 'button',
            class: 'sm primary',
            onclick: () => {
              state.prompt = (state.prompt ? state.prompt + ' ' : '') + state.fileModal.path;
              state.fileModal = null;
              state.view = 'chat';
              render();
            },
          }, 'Sohbete Ekle'),
          el('button', { type: 'button', class: 'sm', onclick: () => { state.fileModal = null; render(); } }, 'Kapat'),
        ),
      ),
      el('pre', { class: 'modal-body' }, state.fileModal.content),
    ),
  );
}

function render() {
  appRoot.replaceChildren(
    renderSidebar(),
    el('main', { class: 'main-area' },
      renderTopbar(),
      state.view === 'chat'
        ? renderChatView()
        : state.view === 'search'
          ? renderSearchView()
          : state.view === 'image'
            ? renderImageView()
            : state.view === 'music'
              ? renderMusicView()
              : state.view === 'video'
                ? renderVideoView()
                : renderAccountsView(),
    ),
    renderFileModal(),
  );
}

render();
refreshState().catch((err) => setBanner('err', `Sunucu bağlantısı kurulamadı: ${err.message}`));
