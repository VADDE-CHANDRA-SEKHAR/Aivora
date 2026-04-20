/* Aivora AI — Frontend Logic
   Calls /api/chat which proxies to Groq (works local + Vercel) */

const MN = {
  'llama-3.3-70b-versatile': 'Llama 3.3 70B',
  'llama-3.1-8b-instant': 'Llama 3.1 8B',
  'deepseek-r1-distill-llama-70b': 'DeepSeek R1',
  'meta-llama/llama-4-scout-17b-16e-instruct': 'Llama 4 Scout',
  'meta-llama/llama-4-maverick-17b-128e-instruct': 'Llama 4 Maverick',
  'gemma2-9b-it': 'Gemma 2 9B',
  'mixtral-8x7b-32768': 'Mixtral 8x7B',
  'compound-beta': 'Compound Beta'
};

const PERSONAS = [
  { n: 'Default', p: 'You are Aivora, an advanced agentic AI assistant. Be helpful, precise, and format responses clearly using markdown.' },
  { n: 'Coder', p: 'You are Aivora, an expert software engineer. Write clean, efficient, well-documented code. Always explain your approach.' },
  { n: 'Researcher', p: 'You are Aivora, a thorough research analyst. Provide balanced, in-depth analysis with multiple perspectives.' },
  { n: 'Creative', p: 'You are Aivora, a creative writing expert. Be imaginative and help with storytelling and creative expression.' },
  { n: 'Tutor', p: 'You are Aivora, a patient tutor. Break down complex concepts step by step using analogies and examples.' },
  { n: 'Data Sci', p: 'You are Aivora, a data science and ML expert. Help with statistics, algorithms, analysis and model building.' }
];

const PROMPTS = [
  { i: '💻', ic: 'rgba(99,102,241,.2)', t: 'Write & Debug Code', s: 'Python, JS, Java, SQL & more', p: 'Help me write a Python function that sorts a list of dictionaries by multiple keys.' },
  { i: '🔍', ic: 'rgba(16,185,129,.2)', t: 'Research & Explain', s: 'Deep dives on any topic', p: 'What are the latest breakthroughs in AI and machine learning in 2025?' },
  { i: '🧠', ic: 'rgba(245,158,11,.2)', t: 'Deep Reasoning', s: 'Math, logic & step-by-step', p: 'Walk me through: What is the sum of all integers from 1 to 1000 and why?' },
  { i: '✍️', ic: 'rgba(236,72,153,.2)', t: 'Writing & Content', s: 'Essays, emails, stories', p: 'Write a compelling LinkedIn post about the future of AI in the workplace.' }
];

let S = {
  userName: 'User', model: 'llama-3.3-70b-versatile', webSearch: false,
  streaming: true, showThink: true, autoScroll: true, sysprompt: PERSONAS[0].p,
  temp: 0.7, maxTokens: 4096, conversations: [], activeCid: null,
  totalMsgs: 0, totalTokens: 0
};
let isGenerating = false, shouldStop = false, attachedImg = null;
let recognition = null, isRecording = false, isDark = true;

// ── INIT ──
document.addEventListener('DOMContentLoaded', () => {
  setupMarked();
  loadStorage();
  updateModelUI();
  renderPrompts();
  if (!S.conversations.length) newChat();
  else switchConv(S.activeCid || S.conversations[0].id);
  document.getElementById('t-range').oninput = e => { S.temp = parseFloat(e.target.value); document.getElementById('t-val').textContent = S.temp; };
  document.getElementById('mt-range').oninput = e => { S.maxTokens = parseInt(e.target.value); document.getElementById('mt-val').textContent = S.maxTokens; };
});

function setupMarked() {
  const r = new marked.Renderer();
  r.code = (code, lang) => {
    const l = lang || 'text'; let hl = '';
    try { hl = hljs.getLanguage(l) ? hljs.highlight(code, { language: l }).value : hljs.highlightAuto(code).value; }
    catch (e) { hl = code.replace(/&/g, '&amp;').replace(/</g, '&lt;'); }
    return `<div class="code-block"><div class="code-hd"><span class="code-lang">${l}</span><button class="code-btn" onclick="cpCode(this)">Copy</button></div><pre><code class="hljs">${hl}</code></pre></div>`;
  };
  marked.use({ renderer: r, breaks: true, gfm: true });
}

// ── STORAGE ──
function saveStorage() {
  try {
    localStorage.setItem('aivora', JSON.stringify({
      ...S, conversations: S.conversations.map(c => ({
        ...c, messages: c.messages.map(m => ({ role: m.role, content: m.content, time: m.time, model: m.model, id: m.id }))
      }))
    }));
  } catch (e) {}
}
function loadStorage() {
  try {
    const d = localStorage.getItem('aivora');
    if (d) Object.assign(S, JSON.parse(d));
    document.getElementById('user-av').textContent = S.userName[0].toUpperCase();
    document.getElementById('user-name-el').textContent = S.userName;
    document.getElementById('wlc-sub').textContent = `Hello ${S.userName}! Ask me anything — code, research, reasoning and more.`;
  } catch (e) {}
}

function updateModelUI() {
  const nm = MN[S.model] || S.model;
  document.getElementById('model-label').textContent = nm;
  document.getElementById('s-model').textContent = nm;
  document.querySelectorAll('.md-item').forEach(el => el.classList.toggle('sel', el.dataset.m === S.model));
}

function renderPrompts() {
  document.getElementById('pg').innerHTML = PROMPTS.map(p =>
    `<div class="pc" onclick="useP('${p.p.replace(/'/g, "\\'")}')">
      <div class="pc-ic" style="background:${p.ic}">${p.i}</div>
      <div><div class="pc-t">${p.t}</div><div class="pc-s">${p.s}</div></div>
    </div>`).join('');
}
function useP(p) { document.getElementById('user-input').value = p; autoR(); document.getElementById('user-input').focus(); }

// ── CONVERSATIONS ──
function newChat() {
  const id = 'c' + Date.now();
  S.conversations.unshift({ id, title: 'New Chat', messages: [], created: Date.now(), model: S.model });
  S.activeCid = id; renderConvList(); clearMsgs();
  document.getElementById('welcome').classList.remove('hidden');
  saveStorage();
}
function getConv() { return S.conversations.find(c => c.id === S.activeCid); }
function switchConv(id) {
  S.activeCid = id; renderConvList(); clearMsgs();
  const c = getConv(); if (!c) return;
  if (!c.messages.length) { document.getElementById('welcome').classList.remove('hidden'); return; }
  document.getElementById('welcome').classList.add('hidden');
  c.messages.forEach(m => renderMsg(m));
  if (S.autoScroll) scrollBot();
}
function delConv(id, e) {
  e && e.stopPropagation();
  S.conversations = S.conversations.filter(c => c.id !== id);
  if (S.activeCid === id) { S.conversations.length ? switchConv(S.conversations[0].id) : newChat(); }
  renderConvList(); saveStorage(); toast('Deleted');
}
function renConv(id, e) {
  e && e.stopPropagation();
  const c = S.conversations.find(c => c.id === id); if (!c) return;
  const t = prompt('Rename:', c.title); if (t && t.trim()) { c.title = t.trim(); renderConvList(); saveStorage(); }
}
function renderConvList() {
  const el = document.getElementById('conv-list');
  const now = new Date(); const grps = {};
  S.conversations.forEach(c => {
    const d = new Date(c.created);
    let lbl = 'Older';
    if (d.toDateString() === now.toDateString()) lbl = 'Today';
    else if (d.toDateString() === new Date(now - 86400000).toDateString()) lbl = 'Yesterday';
    else if (now - d < 7 * 86400000) lbl = 'This Week';
    (grps[lbl] = grps[lbl] || []).push(c);
  });
  el.innerHTML = ['Today', 'Yesterday', 'This Week', 'Older'].filter(l => grps[l]).map(lbl =>
    `<div class="conv-date">${lbl}</div>` + grps[lbl].map(c => `
    <div class="conv-item${c.id === S.activeCid ? ' active' : ''}" onclick="switchConv('${c.id}')">
      <div class="conv-title">${c.title}</div>
      <div class="conv-acts">
        <button class="ca" onclick="renConv('${c.id}',event)">✏️</button>
        <button class="ca" onclick="delConv('${c.id}',event)">🗑️</button>
      </div>
    </div>`).join('')).join('') || '<div style="font-size:13px;color:var(--tx3);padding:10px 12px">No conversations yet</div>';
  document.getElementById('s-convs').textContent = S.conversations.length;
}

// ── SEND ──
async function send() {
  const inp = document.getElementById('user-input');
  const txt = inp.value.trim();
  if (!txt && !attachedImg) return;
  if (isGenerating) return;
  const conv = getConv(); if (!conv) return;
  document.getElementById('welcome').classList.add('hidden');
  const um = { role: 'user', content: txt, time: Date.now(), img: attachedImg };
  conv.messages.push(um); renderMsg(um);
  if (conv.messages.length === 1) conv.title = txt.substring(0, 42) || (attachedImg ? 'Image' : 'New Chat');
  renderConvList();
  inp.value = ''; autoR();
  const img = attachedImg; attachedImg = null;
  document.getElementById('img-strip').classList.remove('on');
  document.getElementById('char-c').textContent = '';
  S.totalMsgs++; document.getElementById('s-msgs').textContent = S.totalMsgs;
  await streamResp(conv, img);
}

async function streamResp(conv, img) {
  isGenerating = true; shouldStop = false; setLoad(true);
  const isR = S.model.includes('deepseek-r1');

  const apiMessages = conv.messages.slice(0, -1).slice(-20).map(m => {
    if (m.role === 'assistant') return { role: 'assistant', content: m.content };
    if (m.img) return { role: 'user', content: [{ type: 'image_url', image_url: { url: m.img } }, { type: 'text', text: m.content || 'Describe this image.' }] };
    return { role: 'user', content: m.content };
  });

  const lastUser = conv.messages[conv.messages.length - 1];
  if (img) apiMessages.push({ role: 'user', content: [{ type: 'image_url', image_url: { url: img } }, { type: 'text', text: lastUser.content || 'Describe this image.' }] });
  else apiMessages.push({ role: 'user', content: lastUser.content });

  const aid = 'a' + Date.now();
  const am = { role: 'assistant', content: '', time: Date.now(), model: S.model, id: aid };
  conv.messages.push(am);

  const wrap = document.createElement('div'); wrap.className = 'msg-wrap';
  const el = document.createElement('div'); el.className = 'msg assistant'; el.id = aid;
  el.innerHTML = `<div class="av">A</div><div class="msg-body"><div class="msg-meta"><span class="m-name">Aivora</span><span class="m-time">${ft(am.time)}</span><span class="m-model">${MN[S.model] || S.model}</span></div><div class="bubble"><div class="typing"><div class="td"></div><div class="td"></div><div class="td"></div><span class="t-status">Thinking…</span></div><div class="mdc" id="${aid}-c"></div></div><div class="msg-acts"><button class="act" onclick="cpMsg('${aid}')">📋 Copy</button><button class="act" onclick="regen('${aid}')">🔄 Regen</button><button class="act" onclick="readMsg('${aid}')">🔊 Read</button></div></div>`;
  wrap.appendChild(el); document.getElementById('messages').appendChild(wrap);
  if (S.autoScroll) scrollBot();

  let thinkTxt = '', mainTxt = '', thinkEl = null, thinkBodyEl = null, inThink = false;

  try {
    const resp = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: S.model, messages: apiMessages, system: S.sysprompt, temperature: S.temp, max_tokens: S.maxTokens, stream: S.streaming })
    });

    if (!resp.ok) {
      const err = await resp.json().catch(() => ({ error: 'Server error' }));
      throw new Error(err.error || 'Request failed ' + resp.status);
    }

    const reader = resp.body.getReader();
    const dec = new TextDecoder(); let buf = '';
    el.querySelector('.typing')?.remove();

    while (true) {
      if (shouldStop) { reader.cancel(); break; }
      const { done, value } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split('\n'); buf = lines.pop();
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const d = line.slice(5).trim(); if (d === '[DONE]') break;
        try {
          const j = JSON.parse(d);
          const delta = j.choices?.[0]?.delta?.content || '';
          if (delta) {
            if (isR && S.showThink) {
              if (delta.includes('<think>') || inThink) {
                inThink = true;
                const raw = delta.replace('<think>', '').replace('</think>', '');
                thinkTxt += raw;
                if (!thinkEl) {
                  thinkEl = document.createElement('div'); thinkEl.className = 'think';
                  thinkEl.innerHTML = `<div class="think-hd" onclick="this.nextElementSibling.classList.toggle('open')"><div class="think-dot"></div><span>🧠 Reasoning… <small>(click to expand)</small></span></div><div class="think-body"></div>`;
                  thinkBodyEl = thinkEl.querySelector('.think-body');
                  document.getElementById(aid + '-c').before(thinkEl);
                } else { thinkBodyEl.textContent = thinkTxt; }
                if (delta.includes('</think>')) inThink = false;
                continue;
              }
            }
            mainTxt += delta; updBubble(aid, mainTxt); am.content = mainTxt;
          }
          if (j.usage) { S.totalTokens += j.usage.total_tokens || 0; document.getElementById('s-tokens').textContent = '~' + S.totalTokens; }
        } catch (e) {}
      }
      if (S.autoScroll) scrollBot();
    }

    updBubble(aid, mainTxt || '_(Empty response)_'); am.content = mainTxt;
    if (thinkEl) thinkEl.querySelector('.think-dot').classList.add('done');
    renderConvList(); saveStorage();

  } catch (e) {
    el.querySelector('.typing')?.remove();
    am.content = shouldStop ? mainTxt || '_(Stopped)_' : `⚠️ **Error:** ${e.message}\n\nMake sure the server is running and GROQ_API_KEY is set.`;
    updBubble(aid, am.content);
  }
  isGenerating = false; shouldStop = false; setLoad(false);
  if (S.autoScroll) scrollBot();
}

function updBubble(id, c) { const e = document.getElementById(id + '-c'); if (e) e.innerHTML = marked.parse(c || ''); }
function setLoad(on) {
  document.getElementById('pbar').classList.toggle('on', on);
  const b = document.getElementById('send-btn');
  if (on) { b.classList.add('stop'); b.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" width="13" height="13"><rect x="4" y="4" width="16" height="16" rx="2"/></svg>'; }
  else { b.classList.remove('stop'); b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" width="15" height="15"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>'; }
}

function renderMsg(m) {
  const wrap = document.createElement('div'); wrap.className = 'msg-wrap';
  const el = document.createElement('div'); el.className = 'msg ' + m.role;
  const id = m.id || (m.role + m.time); el.id = id;
  if (m.role === 'user') {
    el.innerHTML = `<div class="av">${S.userName[0].toUpperCase()}</div><div class="msg-body"><div class="msg-meta"><span class="m-name">${S.userName}</span><span class="m-time">${ft(m.time)}</span></div><div class="bubble">${m.img ? `<img class="msg-img" src="${m.img}">` : ''}${m.content ? `<div class="mdc">${marked.parse(m.content)}</div>` : ''}</div></div>`;
  } else {
    el.innerHTML = `<div class="av">A</div><div class="msg-body"><div class="msg-meta"><span class="m-name">Aivora</span><span class="m-time">${ft(m.time)}</span><span class="m-model">${MN[m.model] || ''}</span></div><div class="bubble"><div class="mdc" id="${id}-c">${marked.parse(m.content || '')}</div></div><div class="msg-acts"><button class="act" onclick="cpMsg('${id}')">📋 Copy</button><button class="act" onclick="regen('${id}')">🔄 Regen</button><button class="act" onclick="readMsg('${id}')">🔊 Read</button></div></div>`;
  }
  wrap.appendChild(el); document.getElementById('messages').appendChild(wrap);
}
function clearMsgs() { [...document.getElementById('messages').children].forEach(c => { if (c.id !== 'welcome') c.remove(); }); }

// ── ACTIONS ──
function cpMsg(id) { const c = getConv(); if (!c) return; const m = c.messages.find(m => m.id === id); if (m) navigator.clipboard.writeText(m.content).then(() => toast('📋 Copied!')); }
function regen(id) { const c = getConv(); if (!c || isGenerating) return; const i = c.messages.findIndex(m => m.id === id); if (i < 0) return; c.messages.splice(i); document.getElementById(id)?.closest('.msg-wrap')?.remove(); streamResp(c, null); }
function readMsg(id) { const c = getConv(); if (!c) return; const m = c.messages.find(m => m.id === id); if (!m) return; const u = new SpeechSynthesisUtterance(m.content.replace(/[#*`_~>]/g, '')); u.rate = .95; speechSynthesis.cancel(); speechSynthesis.speak(u); toast('🔊 Reading…'); }
function cpCode(btn) { const c = btn.closest('.code-block').querySelector('code').textContent; navigator.clipboard.writeText(c).then(() => { btn.textContent = '✓'; setTimeout(() => btn.textContent = 'Copy', 2000); }); }

// ── INPUT ──
const ta = document.getElementById('user-input');
ta.addEventListener('input', () => { autoR(); const l = ta.value.length; document.getElementById('char-c').textContent = l > 0 ? l + ' chars' : ''; });
ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (isGenerating) { shouldStop = true; } else { send(); } } });
function autoR() { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 200) + 'px'; }
document.getElementById('send-btn').onclick = () => { if (isGenerating) { shouldStop = true; } else { send(); } };

// ── MODEL PILL ──
const modelPill = document.getElementById('model-pill');
const modelDrop = document.getElementById('model-drop');
modelPill.addEventListener('click', e => {
  e.stopPropagation();
  if (!modelDrop.classList.contains('hidden')) { modelDrop.classList.add('hidden'); return; }
  const rect = modelPill.getBoundingClientRect();
  modelDrop.style.position = 'fixed';
  modelDrop.style.left = rect.left + 'px';
  modelDrop.style.bottom = (window.innerHeight - rect.top + 8) + 'px';
  modelDrop.style.top = 'auto';
  modelDrop.classList.remove('hidden');
});
document.querySelectorAll('.md-item').forEach(el => {
  el.addEventListener('click', e => {
    e.stopPropagation();
    S.model = el.dataset.m; updateModelUI(); modelDrop.classList.add('hidden');
    toast('✅ ' + (MN[S.model] || S.model)); saveStorage();
  });
});
document.addEventListener('click', e => { if (!e.target.closest('#model-pill')) modelDrop.classList.add('hidden'); });

// ── ATTACH ──
const popup = document.getElementById('attach-popup');
document.getElementById('attach-btn').onclick = e => {
  e.stopPropagation();
  const r = e.currentTarget.getBoundingClientRect();
  popup.style.left = r.left + 'px'; popup.style.bottom = (window.innerHeight - r.top + 8) + 'px'; popup.style.top = 'auto';
  popup.classList.toggle('show');
};
document.getElementById('ap-files').onclick = () => { popup.classList.remove('show'); document.getElementById('file-input').click(); };
document.getElementById('ap-camera').onclick = () => { popup.classList.remove('show'); const fi = document.getElementById('file-input'); fi.accept = 'image/*'; fi.capture = 'environment'; fi.click(); setTimeout(() => { fi.removeAttribute('capture'); fi.accept = 'image/*,application/pdf,.txt'; }, 500); };
document.getElementById('ap-screen').onclick = () => { popup.classList.remove('show'); toast('Use Snipping Tool or Cmd+Shift+4, then upload'); };
document.addEventListener('click', e => { if (!e.target.closest('#attach-btn') && !e.target.closest('#attach-popup')) popup.classList.remove('show'); });
document.getElementById('file-input').onchange = e => {
  const f = e.target.files[0]; if (!f) return;
  const r2 = new FileReader();
  r2.onload = ev => { attachedImg = ev.target.result; document.getElementById('prev-thumb').src = attachedImg; document.getElementById('prev-name').textContent = f.name; document.getElementById('img-strip').classList.add('on'); toast('📎 ' + f.name); };
  r2.readAsDataURL(f); e.target.value = '';
};
document.getElementById('prev-rm').onclick = () => { attachedImg = null; document.getElementById('img-strip').classList.remove('on'); };

// ── VOICE ──
document.getElementById('voice-btn').onclick = () => {
  if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) { toast('⚠️ Not supported'); return; }
  if (isRecording) { recognition.stop(); return; }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  recognition = new SR(); recognition.continuous = false; recognition.interimResults = true; recognition.lang = 'en-US';
  recognition.onstart = () => { isRecording = true; document.getElementById('voice-btn').classList.add('rec'); toast('🎤 Listening…'); };
  recognition.onresult = e => { ta.value = [...e.results].map(r => r[0].transcript).join(''); autoR(); };
  recognition.onend = () => { isRecording = false; document.getElementById('voice-btn').classList.remove('rec'); };
  recognition.start();
};

// ── SIDEBAR ──
function toggleSidebar() { document.getElementById('sidebar').classList.toggle('collapsed'); }
document.getElementById('sb-toggle-btn').onclick = toggleSidebar;
document.getElementById('top-toggle').onclick = toggleSidebar;
document.getElementById('sb-new-btn').onclick = () => { if (!isGenerating) newChat(); };
document.getElementById('nav-new').onclick = () => { if (!isGenerating) newChat(); };
document.getElementById('nav-settings').onclick = openSettings;
document.getElementById('nav-ws').onclick = () => { S.webSearch = !S.webSearch; document.getElementById('ws-tag').classList.toggle('hidden', !S.webSearch); toast(S.webSearch ? '🔍 Web search on' : 'Web search off'); saveStorage(); };
document.getElementById('nav-theme').onclick = () => { isDark = !isDark; document.documentElement.dataset.theme = isDark ? 'dark' : 'light'; document.getElementById('theme-label').textContent = isDark ? 'Dark Mode' : 'Light Mode'; };
document.getElementById('user-btn').onclick = openSettings;
document.getElementById('export-btn').onclick = () => exportChat('json');

// ── SETTINGS ──
function openSettings() {
  document.getElementById('persona-row').innerHTML = PERSONAS.map((p, i) => `<button class="p-chip${S.sysprompt === p.p ? ' on' : ''}" onclick="setPersona(${i})">${p.n}</button>`).join('');
  document.getElementById('sys-in').value = S.sysprompt;
  document.getElementById('t-range').value = S.temp; document.getElementById('t-val').textContent = S.temp;
  document.getElementById('mt-range').value = S.maxTokens; document.getElementById('mt-val').textContent = S.maxTokens;
  document.getElementById('sw-stream').checked = S.streaming; document.getElementById('sw-think').checked = S.showThink; document.getElementById('sw-scroll').checked = S.autoScroll;
  document.getElementById('settings-modal').classList.remove('hidden');
}
function closeSettings() {
  S.sysprompt = document.getElementById('sys-in').value || S.sysprompt;
  S.streaming = document.getElementById('sw-stream').checked; S.showThink = document.getElementById('sw-think').checked; S.autoScroll = document.getElementById('sw-scroll').checked;
  document.getElementById('settings-modal').classList.add('hidden'); saveStorage(); toast('✅ Saved');
}
function setPersona(i) { S.sysprompt = PERSONAS[i].p; document.getElementById('sys-in').value = S.sysprompt; document.querySelectorAll('.p-chip').forEach((c, j) => c.classList.toggle('on', j === i)); toast('Persona: ' + PERSONAS[i].n); }
document.getElementById('modal-close').onclick = closeSettings;
document.getElementById('settings-modal').onclick = e => { if (e.target === document.getElementById('settings-modal')) closeSettings(); };
document.getElementById('exp-json').onclick = () => exportChat('json');
document.getElementById('exp-md').onclick = () => exportChat('md');
document.getElementById('clear-all').onclick = () => { if (confirm('Clear ALL data?')) { S.conversations = []; S.activeCid = null; S.totalMsgs = 0; S.totalTokens = 0; localStorage.removeItem('aivora'); newChat(); document.getElementById('settings-modal').classList.add('hidden'); toast('Cleared'); } };

// ── EXPORT ──
function exportChat(type) {
  const c = getConv(); if (!c || !c.messages.length) { toast('No messages'); return; }
  let content, mime, ext;
  if (type === 'md') { content = `# ${c.title}\n\n` + c.messages.map(m => `**${m.role === 'user' ? S.userName : 'Aivora'}**\n\n${m.content}\n\n---\n`).join('\n'); mime = 'text/markdown'; ext = 'md'; }
  else { content = JSON.stringify({ title: c.title, messages: c.messages.map(m => ({ role: m.role, content: m.content, time: m.time })) }, null, 2); mime = 'application/json'; ext = 'json'; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([content], { type: mime })); a.download = `aivora-${c.title.replace(/[^a-z0-9]/gi, '-')}.${ext}`; a.click(); toast('⬇️ Exported!');
}

// ── DRAG DROP ──
document.getElementById('messages').addEventListener('dragover', e => e.preventDefault());
document.getElementById('messages').addEventListener('drop', e => {
  e.preventDefault(); const f = e.dataTransfer.files[0];
  if (f && f.type.startsWith('image/')) { const r = new FileReader(); r.onload = ev => { attachedImg = ev.target.result; document.getElementById('prev-thumb').src = attachedImg; document.getElementById('prev-name').textContent = f.name; document.getElementById('img-strip').classList.add('on'); toast('📎 Attached'); }; r.readAsDataURL(f); }
});

// ── KEYBOARD ──
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey) {
    if (e.key === 'k') { e.preventDefault(); newChat(); }
    if (e.key === 'b') { e.preventDefault(); toggleSidebar(); }
    if (e.key === ',') { e.preventDefault(); openSettings(); }
  }
  if (e.key === 'Escape') { closeSettings(); modelDrop.classList.add('hidden'); }
});

function ft(ts) { return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }
function scrollBot() { const m = document.getElementById('messages'); m.scrollTo({ top: m.scrollHeight, behavior: 'smooth' }); }
function toast(msg, d = 2600) { const e = document.getElementById('toast'); e.textContent = msg; e.classList.add('show'); setTimeout(() => e.classList.remove('show'), d); }