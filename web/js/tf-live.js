/* =========================================================================
 * «صح أم خطأ» — TikTok LIVE controller & Render WebSocket connector (v3.18.0)
 * -------------------------------------------------------------------------
 *  - Sources: relay (own Render server for TikTok LIVE) & sim (rehearsal).
 *  - Drives G.Quiz (tf.js) exclusively with modern tabbed Control Panel.
 * ========================================================================= */
(function (G) {
  'use strict';
  const $ = id => document.getElementById(id);
  const KEY = window.APP_KEY || 'sahkhata.live.v1';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const Native = () => window.AndroidBridge || null;

  /* ---------------- config / persistence ---------------- */
  const DEFAULT_CFG = {
    source: 'sim', user: '', relayUrl: '', token: '',
    qTime: 20, volKeys: true, lang: 'ar',
    simViewers: 40, giftThanks: true, giftShow: 4, applause: true,
    freeSpace: 30, topSpace: 13, showGuides: false, music: true, musicVol: 0.3,
    musicSong: 'arena', cfgVer: 5, musicRotate: 15, grace: 10,
    lobbyTime: 120, minPlayers: 2, reviveMax: 2, reviveMin: 1, finalAt: 10,
    gapTime: 7, qSet: 'auto', tfTheme: 'neon', voice: 'off', giftHype: 0, tfVer: 6
  };
  Object.assign(DEFAULT_CFG, window.APP_DEFAULTS || {});
  let cfg = Object.assign({}, DEFAULT_CFG);
  let session = null;
  let active = false;
  let conn = null;
  let connState = { state: 'off', msg: 'جاهز للبث المباشر' };
  let viewers = 0;
  let api = null;
  let lastSave = 0, saveTimer = null;
  const recent = [];
  let lastCommentAt = 0;

  function newSession() {
    return { id: Date.now(), startedAt: Date.now(), comments: 0, participants: {}, rounds: [], roundsPlayed: 0, peakViewers: 0 };
  }
  function load() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (d) {
        cfg = Object.assign({}, DEFAULT_CFG, d.cfg || {});
      if (cfg.source !== 'relay' && cfg.source !== 'sim') cfg.source = 'relay';
        cfg.musicRotate = 15;
        cfg.giftShow = 4;
        cfg.applause = true;
        cfg.lang = 'ar';
        cfg.cfgVer = 5;
        return d;
      }
    } catch (e) { /* ignore */ }
    return null;
  }
  function saveNow() {
    lastSave = Date.now();
    try {
      localStorage.setItem(KEY, JSON.stringify({ cfg, session, active, savedAt: Date.now() }));
    } catch (e) { trimParticipants(2000); }
  }
  function save() {
    if (Date.now() - lastSave > 1000) saveNow();
    else if (!saveTimer) saveTimer = setTimeout(() => { saveTimer = null; saveNow(); }, 1000);
  }
  function trimParticipants(max) {
    if (!session) return;
    const ids = Object.keys(session.participants);
    if (ids.length <= max) return;
    ids.sort((a, b) => (session.participants[a].pts || 0) - (session.participants[b].pts || 0));
    for (let i = 0; i < ids.length - max; i++) if (!session.participants[ids[i]].pts) delete session.participants[ids[i]];
  }

  /* =================================================================
   * CONNECTORS (TikTok LIVE via Render + Rehearsal Sim)
   * ================================================================= */
  function setConn(state, msg) {
    connState = { state, msg: msg || '' };
    renderPanelStatus();
  }

  function onChat(c) {
    if (!session || !c) return;
    const uid = String(c.u || c.n || '').slice(0, 64);
    if (!uid) return;
    session.comments++;
    let p = session.participants[uid];
    if (!p) { p = session.participants[uid] = { n: c.n || uid, a: c.a || '', pts: 0, wins: 0, correct: 0, answers: 0 }; }
    if (c.n) p.n = String(c.n).slice(0, 40);
    if (c.a) p.a = c.a;
    const why = G.Quiz.onChat(c, p, uid);
    recent.unshift({ n: p.n, c: String(c.c || '').slice(0, 40), t: Date.now(), why, ok: why.includes('✓') });
    if (recent.length > 10) recent.pop();
    lastCommentAt = Date.now();
    if (session.comments % 50 === 0) trimParticipants(20000);
    save();
  }

  function onGiftMsg(g) {
    return;   // v3.21: gifts play no part in the game and are never shown (no thanks, no comeback)
    if (!session || !g) return;
    const uid = String(g.u || g.n || '').slice(0, 64);
    if (!uid) return;
    let p = session.participants[uid];
    if (!p) p = session.participants[uid] = { n: g.n || uid, a: g.a || '', pts: 0, wins: 0, correct: 0, answers: 0 };
    if (g.n) p.n = String(g.n).slice(0, 40);
    if (g.a) p.a = g.a;
    const why = G.Quiz.onGift(g, p, uid);
    recent.unshift({ n: p.n, c: '🎁 ' + (g.gname || '') + (g.count > 1 ? ' ×' + g.count : ''), t: Date.now(), why, ok: true });
    if (recent.length > 10) recent.pop();
    save();
  }

  function onViewers(n) {
    viewers = n | 0;
    if (session) session.peakViewers = Math.max(session.peakViewers || 0, viewers);
  }

  function relayUrls() {
    let b = (cfg.relayUrl || '').trim().replace(/\/+$/, '').replace(/\/ws$/, '');
    if (/^https?:\/\//i.test(b)) b = b.replace(/^http/i, 'ws');
    if (!/^wss?:\/\//i.test(b)) b = 'wss://' + b;
    return {
      ws: b + '/ws?user=' + encodeURIComponent(cfg.user) + '&token=' + encodeURIComponent(cfg.token || ''),
      health: b.replace(/^ws/i, 'http') + '/health'
    };
  }

  /** Reconnecting WebSocket for Render relay server. */
  function relayConnector() {
    let ws = null, stopped = false, retry = 0, ping = null, keepAwake = null, rt = null;
    function open() {
      if (stopped) return;
      setConn('connecting', 'جارٍ الاتصال بسيرفر Render…');
      try { ws = new WebSocket(relayUrls().ws); } catch (e) { setConn('error', 'رابط السيرفر غير صحيح'); return later(); }
      ws.onopen = () => {
        retry = 0;
        setConn('server', 'متصل بالسيرفر، في انتظار TikTok…');
      };
      ws.onmessage = ev => {
        let d; try { d = JSON.parse(ev.data); } catch (e) { return; }
        if (d.t === 'chat') onChat(d);
        else if (d.t === 'gift') onGiftMsg(d);
        else if (d.t === 'viewers') onViewers(d.n);
        else if (d.t === 'status') {
          const map = {
            connecting: 'جارٍ الاتصال بـ TikTok…',
            reconnecting: 'جارٍ إعادة الاتصال بـ TikTok…',
            connected: 'متصل بـ TikTok LIVE ✓',
            offline: 'الحساب ليس في بث مباشر الآن — ننتظر',
            error: 'مشكلة: ' + (d.msg || '')
          };
          setConn(d.state === 'connected' ? 'connected' : d.state, map[d.state] || d.msg);
        }
      };
      ws.onclose = ev => {
        clearInterval(ping);
        if (stopped) return;
        const m = ev.code === 4401 ? 'الرمز السري (token) غير صحيح' : 'انقطع الاتصال بالسيرفر';
        setConn(ev.code === 4404 ? 'offline' : 'error', m);
        later(ev.code === 4404 ? 20000 : 0);
      };
      ws.onerror = () => { /* onclose follows */ };
      ping = setInterval(() => { try { if (ws.readyState === 1) ws.send('{"t":"ping"}'); } catch (e) { /* */ } }, 20000);
    }
    function later(ms) {
      clearTimeout(rt);
      retry = Math.min(retry + 1, 6);
      rt = setTimeout(open, ms || Math.min(15000, 1000 * Math.pow(2, retry)));
    }
    return {
      start() {
        stopped = false; open();
        keepAwake = setInterval(() => { fetch(relayUrls().health).catch(() => {}); }, 240000);
        fetch(relayUrls().health).catch(() => {});
      },
      stop() {
        stopped = true; clearTimeout(rt); clearInterval(ping); clearInterval(keepAwake);
        try { ws && ws.close(); } catch (e) { /* */ }
        setConn('off', 'جاهز للبث المباشر');
      }
    };
  }

  /** Rehearsal: fake viewers join and answer during the question window. */
  function simConnector() {
    const NAMES = ['Yassine', 'Salma', 'Hamza', 'Khadija', 'Amine', 'Imane', 'Othmane', 'FatimaZahra', 'Ayoub', 'Meryem', 'Youssef', 'Hiba',
      'Mehdi', 'Sara', 'Anas', 'Nada', 'Zakaria', 'Ikram', 'Reda', 'Chaimae', 'Ilyas', 'Houda', 'Soufiane', 'Wiam', 'Bilal', 'Asmae',
      'Achraf', 'Kawtar', 'Nabil', 'Ghita', 'ياسين', 'سلمى', 'حمزة', 'خديجة', 'مريم', 'يوسف', 'هبة', 'عثمان', 'إكرام', 'رضا'];
    const CHAT = ['سلام 👋', '🔥🔥🔥', 'يلاه!', 'صعيبة هادي 😂', 'ما شاء الله', 'زيد جولة', '❤️'];
    let iv = null, people = [], seenRound = -1;
    function mk(i) { const n = NAMES[i % NAMES.length] + (i >= NAMES.length ? '_' + i : ''); return { u: 'sim_' + i, n, a: '' }; }
    return {
      start() {
        people = Array.from({ length: Math.max(3, cfg.simViewers | 0) }, (_, i) => Object.assign(mk(i), { skill: Math.random() }));
        setConn('connected', 'وضع التجربة: ' + people.length + ' مشاهداً وهمياً');
        iv = setInterval(() => {
          onViewers(people.length + Math.round(Math.random() * 5));
          const tg = G.Quiz.simTarget();
          if (tg && seenRound !== tg.id) {
            seenRound = tg.id;
            if (G.Quiz._debug && tg.id.charAt(0) === 'Q') {
              const sp = G.Quiz._debug().st.players, alive = people.filter(p => sp[p.u] && sp[p.u].alive);
              const n = alive.length, keep = n <= 3 ? 1 : Math.max(2, Math.round(n * (0.62 + Math.random() * 0.14)));
              const order = alive.map(p => [p, p.skill + Math.random() * 0.8]).sort((x, y) => y[1] - x[1]).map(x => x[0]);
              order.forEach((p, i) => {
                const good = i < keep, delay = 900 + Math.random() * Math.min(cfg.qTime * 0.45, 6) * 1000;
                if (!good && Math.random() < 0.15) return;
                setTimeout(() => { const t2 = G.Quiz.simTarget(); if (t2 && t2.id === tg.id) onChat({ u: p.u, n: p.n, a: p.a, c: good ? t2.right : t2.wrong }); }, delay);
              });
            } else {
              people.forEach(p => {
                if (Math.random() < 0.25) return;
                const delay = 800 + Math.random() * 5000;
                setTimeout(() => { const t2 = G.Quiz.simTarget(); if (t2 && t2.id === tg.id) onChat({ u: p.u, n: p.n, a: p.a, c: t2.right }); }, delay);
              });
            }
          }
          if (Math.random() < 0.06) { const p = people[(Math.random() * people.length) | 0]; onChat({ u: p.u, n: p.n, a: p.a, c: CHAT[(Math.random() * CHAT.length) | 0] }); }
          if (false && Math.random() < 0.002) { const p = people[(Math.random() * people.length) | 0]; const big = Math.random() < 0.15; onGiftMsg({ u: p.u, n: p.n, a: p.a, gname: big ? 'Perfume' : 'Rose', coins: big ? 20 : 1, count: big ? 1 : 1 + ((Math.random() * 5) | 0), gimg: '' }); }
        }, 300);
      },
      stop() { clearInterval(iv); setConn('off', 'جاهز للبث المباشر'); }
    };
  }

  function makeConnector() {
    return cfg.source === 'relay' ? relayConnector() : simConnector();
  }

  /* =================================================================
   * HOST ACTIONS (panel + volume keys)
   * ================================================================= */
  const Q = () => G.Quiz.ctl;
  const actions = {
    newRound() { return active && Q().newTopic(); },
    togglePause() { return active && Q().togglePause(); },
    reveal() { return active && Q().reveal(); },
    nextLevel() { return active && Q().next(); },
    replay() { return active && Q().restart(); },
    toggleSound() { api.toggleSound(); }
  };

  G.onLiveKey = function (k) {
    if (!active || !cfg.volKeys) return false;
    if (k === 'up') Q().next(); else Q().togglePause();
    return true;
  };

  /* =================================================================
   * SESSION LIFECYCLE
   * ================================================================= */
  function validate() {
    if (cfg.source === 'relay' && !cfg.user.replace(/^@/, '').trim()) return 'اكتب اسم حسابك على TikTok (@username)';
    if (cfg.source === 'relay' && !cfg.relayUrl.trim()) return 'أدخل رابط سيرفر Render (مثلاً your-app.onrender.com)';
    return '';
  }

  function startSession(resume) {
    readForm();
    const err = validate();
    if (err) { api.alert('أكمل الإعدادات أولاً', err); return; }
    if (!resume || !session) session = newSession();
    active = true;
    conn && conn.stop();
    conn = makeConnector(); conn.start();
    const N = Native();
    if (N && N.setLiveMode) try { N.setLiveMode(true); N.setVolumeKeys(!!cfg.volKeys); } catch (e) { /* */ }
    if (N && N.ensureMediaVolume) try { N.ensureMediaVolume(); } catch (e) { /* */ }
    api.Sfx.unlock();
    goBroadcast();
    G.Quiz.start();
    saveNow();
  }

  function endSession() {
    active = false;
    conn && conn.stop(); conn = null;
    G.Quiz.stop();
    const N = Native(); if (N && N.setLiveMode) try { N.setLiveMode(false); } catch (e) { /* */ }
    saveNow();
    api.goMenu();
  }

  function goBroadcast() { api.show('quizHud'); }

  /* =================================================================
   * CONTROL PANEL (Tabs + Form)
   * ================================================================= */
  const FIELDS = ['musicSong', 'grace', 'music', 'musicVol', 'freeSpace', 'topSpace', 'showGuides', 'source', 'user', 'relayUrl', 'token', 'qTime', 'volKeys', 'simViewers', 'lobbyTime', 'reviveMax', 'reviveMin', 'finalAt', 'minPlayers', 'gapTime', 'qSet', 'tfTheme', 'giftThanks'];

  function switchTab(name) {
    document.querySelectorAll('#control .cp-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
    document.querySelectorAll('#control .cp-pane').forEach(p => p.classList.toggle('active', p.dataset.pane === name));
    if (name === 'monitor') renderStats();
  }

  function fillForm() {
    FIELDS.forEach(f => {
      const el = $('cp_' + f); if (!el) return;
      if (el.type === 'checkbox') el.checked = !!cfg[f]; else el.value = cfg[f];
    });
    const sn = $('cpSetNow');
    if (sn && G.TfSets && G.TfSets.count()) sn.textContent = '(الحالية: ' + G.TfSets.current + ' · بقي ' + G.TfSets.left() + ' سؤالاً)';
    syncSourceRows();
  }

  function readForm() {
    FIELDS.forEach(f => {
      const el = $('cp_' + f); if (!el) return;
      if (el.type === 'checkbox') cfg[f] = el.checked;
      else if (el.type === 'number' || (el.tagName === 'SELECT' && /^\d+$/.test(el.value))) {
        cfg[f] = Math.max(+el.min || 0, Math.min(+el.max || 9999, el.value !== '' && isFinite(+el.value) ? +el.value : DEFAULT_CFG[f]));
      } else cfg[f] = el.value.trim();
    });
    cfg.qTime = Math.max(8, Math.min(60, cfg.qTime | 0));
    cfg.musicVol = Math.max(0, Math.min(1, isFinite(parseFloat(cfg.musicVol)) ? parseFloat(cfg.musicVol) : 0.3));
    cfg.musicRotate = 15;
    cfg.giftShow = 4;
    cfg.applause = true;
    if (G.Quiz && G.Quiz.applyLayout) G.Quiz.applyLayout();
    if (active && G.Quiz && G.Quiz.music) G.Quiz.music();
    const N = Native(); if (N && N.setVolumeKeys) try { N.setVolumeKeys(!!cfg.volKeys); } catch (e) { /* */ }
    save();
  }

  function syncSourceRows() {
    const s = $('cp_source').value;
    document.querySelectorAll('[data-src]').forEach(el => { el.style.display = el.dataset.src.split(' ').includes(s) ? '' : 'none'; });
  }

  function renderPanelStatus() {
    const el = $('cpStatus'); if (!el) return;
    const st = connState.state;
    const label = { off: 'غير متصل', connecting: 'جارٍ الاتصال…', server: 'متصل بالسيرفر', connected: 'متصل ✓', offline: 'ليس LIVE', reconnecting: 'إعادة الاتصال…', error: 'خطأ' }[st] || st;
    el.textContent = label;
    el.className = 'cp-pill ' + ({ connected: 'ok', server: 'mid', connecting: 'mid', reconnecting: 'mid', offline: 'bad', error: 'bad' }[st] || '');
    const m = $('cpStatusMsg'); if (m) m.textContent = connState.msg || 'جاهز للبث المباشر';
  }

  let statTimer = null;
  function renderStats() {
    const statsEl = $('cpStats'), recEl = $('cpRecent');
    if (!statsEl || !recEl) return;
    if (!session) {
      statsEl.innerHTML = '<p class="muted">لم تبدأ أي جلسة بعد.</p>';
      recEl.innerHTML = '<li class="muted">لم يصل أي تعليق بعد</li>';
      return;
    }
    const parts = Object.keys(session.participants).length;
    const mins = Math.round((Date.now() - session.startedAt) / 60000);
    let mem = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) + ' MB' : '—';
    const N = Native();
    if (N && N.memoryInfo) try { const mi = JSON.parse(N.memoryInfo()); mem = mi.pssMB + ' MB'; } catch (e) { /* */ }
    const cells = [
      ['الصوت 🔊', G.Music ? (G.Music.state === 'running' ? (G.Music.playing ? 'يعمل ✓' : 'متوقف') : 'مقفل (المس الشاشة)') : '—'],
      ['المشاركون', parts], ['التعليقات', session.comments], ...G.Quiz.stats(),
      ['المشاهدون الآن', viewers || '—'], ['أعلى عدد مشاهدين', session.peakViewers || '—'],
      ['مدة الجلسة', mins + ' د'], ['الذاكرة', mem]
    ];
    statsEl.innerHTML = cells.map(([k, v]) => `<div><small>${k}</small><b>${esc(v)}</b></div>`).join('');
    const ago = lastCommentAt ? Math.round((Date.now() - lastCommentAt) / 1000) + ' ث' : 'لم يصل أي تعليق بعد';
    recEl.innerHTML = `<li class="muted">آخر تعليق وصل منذ: ${ago}</li>` + recent.map(r =>
      `<li class="${r.ok ? 'ok' : ''}"><b>${esc(r.n)}:</b> «${esc(r.c)}» <em>${esc(r.why)}</em></li>`).join('');
  }

  let panelIdle = null;
  function openPanel() {
    fillForm(); renderPanelStatus(); renderStats();
    $('cpLive').style.display = active ? '' : 'none';
    $('cpSetup').style.display = active ? 'none' : '';
    $('cpResume').style.display = !active && saved && saved.active && saved.session ? '' : 'none';
    if (saved && saved.session) $('cpResume').textContent = '▶ متابعة الجلسة السابقة (' + Object.keys(saved.session.participants).length + ' مشارك)';
    switchTab('main');
    api.show('control');
    clearInterval(statTimer); statTimer = setInterval(() => { if (api.screen() === 'control') renderStats(); }, 1000);
    bumpIdle();
  }
  function bumpIdle() {
    clearTimeout(panelIdle);
    if (active) panelIdle = setTimeout(() => { if (api.screen() === 'control') closePanel(); }, 25000);
  }
  function closePanel() { readForm(); clearInterval(statTimer); if (active) goBroadcast(); else api.goMenu(); }

  let saved = null;
  function wire() {
    const on = (id, fn) => { const el = $(id); if (el) el.addEventListener('click', e => { api.Sfx.unlock(); api.Sfx.click(); bumpIdle(); fn(e); }); };
    document.querySelectorAll('#control .cp-tab').forEach(btn => {
      btn.addEventListener('click', () => { api.Sfx.unlock(); api.Sfx.click(); bumpIdle(); switchTab(btn.dataset.tab); });
    });
    on('cpClose', closePanel);
    on('cpStart', () => startSession(false));
    on('cpResume', () => { session = saved.session; startSession(saved); });
    on('cpBack', () => { readForm(); goBroadcast(); });
    on('cpEnd', () => api.confirm('إنهاء الجلسة؟', 'سيتوقف استقبال التعليقات والأسئلة. تبقى الإحصائيات محفوظة.', endSession));
    on('cpNew', () => { readForm(); actions.newRound(); goBroadcast(); });
    on('cpPause', () => { actions.togglePause(); goBroadcast(); });
    on('cpReveal', () => { actions.reveal(); goBroadcast(); });
    on('cpNext', () => { readForm(); actions.nextLevel(); goBroadcast(); });
    on('cpReplay', () => { readForm(); actions.replay(); goBroadcast(); });
    on('cpTestSound', () => testSound());
    on('cpSound', () => { actions.toggleSound(); $('cpSound').classList.toggle('off', !api.soundOn()); });
    on('cpGuide', () => api.openModal('liveGuide'));
    on('cpTikTok', openTikTok);
    on('cpTikTok2', openTikTok);
    on('guideTikTok', openTikTok);
    on('cpBattery', () => { const N = Native(); if (N && N.openBatterySettings) N.openBatterySettings(); else api.alert('إعدادات البطارية', 'هذا الزر يعمل فقط في تطبيق أندرويد.'); });
    on('cpReset', () => api.confirm('مسح بيانات الجلسة؟', 'ستُمسح إحصائيات جميع المشاركين والتعليقات.', () => { if (session) { session.participants = {}; session.rounds = []; session.comments = 0; recent.length = 0; saveNow(); renderStats(); } }));
    $('cp_source').addEventListener('change', () => { syncSourceRows(); readForm(); });
    document.querySelectorAll('#control input, #control select').forEach(el => el.addEventListener('change', () => { readForm(); bumpIdle(); }));
    ['cp_user', 'cp_relayUrl', 'cp_token'].forEach(id => { const el = $(id); if (el) el.addEventListener('input', () => { readForm(); saveNow(); }); });   // kept while typing (OBS «Interagir»)
    $('control').addEventListener('pointerdown', bumpIdle);

    const hot = $('qzHot');
    if (hot) {
      let lp = null;
      hot.addEventListener('pointerdown', () => { lp = setTimeout(() => { api.Sfx.click(); openPanel(); }, 700); });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => hot.addEventListener(ev, () => clearTimeout(lp)));
    }
  }

  function testSound() {
    api.Sfx.unlock();
    const N = Native(); if (N && N.ensureMediaVolume) try { N.ensureMediaVolume(); } catch (e) { /* */ }
    const M = G.Music; if (!M) return;
    M.setSong(cfg.musicSong === 'auto' ? 'arena' : (cfg.musicSong || 'arena'));
    M.setVolume(cfg.musicVol); M.setEnabled(true);
    const was = M.playing;
    M.start('play');
    if (!was && !active) setTimeout(() => { if (!active) M.start('calm'); }, 5000);
    setTimeout(renderStats, 600);
  }
  G.testSound = testSound;

  G.homeMusic = function (on) {
    const M = G.Music; if (!M) return;
    if (!on || active || cfg.music === false) { if (!active) M.stop(); return; }
    M.setSong(cfg.musicSong === 'auto' ? 'arena' : (cfg.musicSong || 'arena'));
    M.setVolume(cfg.musicVol); M.start('calm');
  };

  function openTikTok() {
    const N = Native();
    let ok = false;
    if (N && N.openTikTok) try { ok = N.openTikTok(); } catch (e) { /* */ }
    if (!ok && N) api.alert('TikTok', 'لم نجد تطبيق TikTok على هذا الهاتف. تأكد من تثبيته أو افتحه يدوياً.');
  }

  /* ---------------- public API ---------------- */
  G.Live = {
    init(a) {
      api = a;
      saved = load();
      G.Quiz.init({ cfg: () => cfg, session: () => session, save, Sfx: a.Sfx });
      if (saved && saved.savedAt && Date.now() - saved.savedAt > 12 * 3600e3) saved = null;
      const P = window.PC_CONFIG;
      if (P) ['source', 'relayUrl', 'token', 'user'].forEach(k => {
        const v = String(P[k] || '').trim();
        if (v && !/^(PUT|ضع|حط)/i.test(v)) cfg[k] = v;
      });
      if (!Native() && !saved && !P) cfg.source = 'relay';            // PC: a fresh game is set for TikTok LIVE, not the rehearsal
      if (cfg.source !== 'relay' && cfg.source !== 'sim') cfg.source = 'relay';
      wire();
      // wake the Render server as soon as the app opens, then every 4 minutes while it stays open
      const wake = () => { if (cfg.source === 'relay' && String(cfg.relayUrl || '').trim()) fetch(relayUrls().health).catch(() => {}); };
      wake(); setInterval(wake, 240000);
    },
    /** PC / OBS: start by itself when the account and the server are filled
     *  (typed once in the settings, kept by the browser / OBS — or written in pc-config.js) */
    autoStart() {
      const P = window.PC_CONFIG, pc = !Native();
      if (active || !(pc || (P && P.autostart)) || (P && P.autostart === false)) return false;
      if (cfg.source !== 'relay' || !String(cfg.user || '').replace(/^@/, '').trim() || !String(cfg.relayUrl || '').trim()) return false;
      fillForm(); startSession(false);
      return active;
    },
    get active() { return active; },
    openPanel, closePanel,
    quickDemo() {
      if (active) return goBroadcast();
      cfg.source = 'sim';
      fillForm(); startSession(false);
    },
    onBack() {
      if (!active) return false;
      if (api.screen() === 'control') { closePanel(); return true; }
      openPanel(); return true;
    },
    onAppPause() { saveNow(); },
    actions,
    _feed: c => onChat(c), _gift: g => onGiftMsg(g),
    _debug: () => ({ cfg, session, connState })
  };
})(window);

/* PC (browser) controls */
(function (G) {
  'use strict';
  document.addEventListener('keydown', e => {
    if (/^(INPUT|SELECT|TEXTAREA)$/.test((e.target && e.target.tagName) || '')) return;
    const k = e.key;
    if (k === 'Escape') { if (G.onAndroidBack) G.onAndroidBack(); e.preventDefault(); }
    else if (k === 'ArrowRight' || k === 'ArrowLeft' || k === 'n' || k === 'N') { if (G.onLiveKey && G.onLiveKey('up')) e.preventDefault(); }
    else if (k === ' ' || k === 'p' || k === 'P') { if (G.onLiveKey && G.onLiveKey('down')) e.preventDefault(); }
    else if (k === 'f' || k === 'F') { const d = document; if (!d.fullscreenElement) d.documentElement.requestFullscreen && d.documentElement.requestFullscreen().catch(() => 0); else d.exitFullscreen(); }
  });
})(window);
