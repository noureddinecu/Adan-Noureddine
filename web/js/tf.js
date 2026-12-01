/* =========================================================================
 * «صح أم خطأ» — yes / no elimination game for TikTok LIVE
 *
 * Exposes the same interface as the quiz (G.Quiz) so the shared control panel,
 * comment connectors, autosave and volume keys (live.js) drive it unchanged.
 *
 * Round:
 *   lobby  : viewers write «العب» to join (lobbyTime s). Late comers wait for the next round.
 *   ready  : 3 s
 *   question: a statement (no «هل»), answer نعم / لا in any language. FIRST answer is final.
 *   fall   : the middle floor (no answer) and the wrong floor drop; those players become spectators.
 *            Spectators' comments are ignored. A spectator who sends a gift comes back at the next
 *            question (max reviveMax times per round), except in the final stage (≤ finalAt players).
 *   end    : one player left → winner (big photo + applause). Everybody fell → no winner. → lobby again.
 * ========================================================================= */
(function (G) {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rnd = a => a[(Math.random() * a.length) | 0];
  let api = null;
  const cfg = () => (api ? api.cfg() : {});
  const S = () => (api ? api.session() : null);
  const num = (v, d) => { const n = Number(v); return v === '' || v == null || !isFinite(n) ? d : n; };

  /* ---------------- words (all languages) ---------------- */
  function norm(s) {
    return String(s || '').toLowerCase()
      .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660))
      .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x6F0))
      .replace(/[1-9]\uFE0F?\u20E3/g, m => m[0])
      .replace(/[ً-ْـ]/g, '')                  // harakat + tatweel
      .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
      .normalize('NFD').replace(/[̀-ͯ]/g, '')       // é → e, ã → a, ı stays
      .replace(/ı/g, 'i');
  }
  const dedup = w => w.replace(/(.)\1+/g, '$1');              // yesss → yes, لااا → لا
  const YES = ['نعم', 'نعام', 'ايه', 'ايوه', 'ايوا', 'اه', 'واه', 'صح', 'صحيح', 'اكيد', 'اجل', 'بلي', 'مزيان', 'يس',
    'yes', 'yeah', 'yep', 'yup', 'ya', 'yea', 'true', 'right', 'correct', 'ok', 'okay', 'oui', 'ouai', 'ouais', 'vrai', 'wi',
    'si', 'verdad', 'cierto', 'evet', 'dogru', 'ja', 'sim', 'da', 'ih', 'iyeh', 'naam', 'na3am', 'sah', 's7i7', 'sa7', 'aah', 'ah', 'eyh', 'iyeh'];
  const NO = ['لا', 'لالا', 'كلا', 'ابدا', 'غلط', 'غالط', 'خطا', 'خاطي', 'خاطيء', 'ماشي', 'نو', 'لاء',
    'no', 'nope', 'nah', 'nop', 'false', 'wrong', 'non', 'faux', 'falso', 'hayir', 'yanlis', 'nein', 'nao', 'net', 'uhu', 'la', 'ghalat', 'khata'];
  const JOIN = ['العب', 'لعب', 'لعبو', 'يلعب', 'نلعب', 'العبو', 'نلعبو', 'بغيت نلعب', 'play', 'jouer', 'joue', 'juego', 'jugar', 'oyna', 'spielen', 'jogar', 'gioca', 'join'];
  const YES_K = new Set(YES.map(w => dedup(norm(w)))), NO_K = new Set(NO.map(w => dedup(norm(w)))), JOIN_K = new Set(JOIN.map(w => dedup(norm(w))));
  const YES_EMO = /✅|✔|👍|⭕|☑/, NO_EMO = /❌|✖|👎|⛔|🚫/;
  /** 'yes' | 'no' | null (nothing clear, or both) */
  function yesNo(text) {
    const raw = String(text || '');
    let y = YES_EMO.test(raw), n = NO_EMO.test(raw);
    const words = norm(raw).replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(/\s+/).filter(Boolean);
    for (const w0 of words) {
      const w = dedup(w0);
      if (w === '1') y = true; else if (w === '2') n = true;
      else if (YES_K.has(w)) y = true; else if (NO_K.has(w)) n = true;
    }
    if (y && n) return null;
    return y ? 'yes' : n ? 'no' : null;
  }
  function isJoin(text) {
    const t = norm(text).replace(/[^\p{L}\p{N}\s]+/gu, ' ').trim();
    if (/🎮/.test(text)) return true;
    const ws = t.split(/\s+/).map(dedup);
    return ws.some(w => JOIN_K.has(w)) || JOIN_K.has(dedup(t));
  }

  /* ---------------- statements ---------------- */
  const W = () => window.QUIZ_WORLD || { countries: [] };
  function generated(level) {
    // capitals / flags (world data), opposites, translations, plurals, quick maths — true or false at random
    const truth = Math.random() < 0.5;
    const r = Math.random();
    const cs = W().countries.filter(c => c.cap && c.cap.ar && (level <= 2 ? c.tier === 1 : level === 3 ? c.tier <= 2 : true)
      && !c.ar.some(n => norm(n) === norm(c.cap.ar)));
    if (r < 0.26 && cs.length > 4) {                        // «عاصمة روسيا هي كانبيرا»
      const c = rnd(cs), o = truth ? c : rnd(cs.filter(x => x.c !== c.c && norm(x.cap.ar) !== norm(c.cap.ar)));
      return { id: 'cap:' + c.c + (truth ? '' : ':' + o.c), truth, text: 'عاصمة ' + c.ar[0] + ' هي ' + o.cap.ar,
        fix: truth ? '' : 'عاصمة ' + c.ar[0] + ' هي ' + c.cap.ar };
    }
    if (r < 0.44 && cs.length > 4) {                        // flag picture
      const c = rnd(cs), o = truth ? c : rnd(cs.filter(x => x.c !== c.c));
      return { id: 'flag:' + c.c + (truth ? '' : ':' + o.c), truth, text: 'هذا علم ' + o.ar[0], flag: c.c.toLowerCase(), fix: truth ? '' : 'هذا علم ' + c.ar[0] };
    }
    const OP = window.TF_OPPOSITES || [], WD = window.QUIZ_WORDS || [], PL = window.TF_PLURALS || [];
    if (r < 0.62 && OP.length) {                            // «ضد سريع هو مسرع»
      const x = rnd(OP), ans = truth ? x[1] : rnd(x[2]);
      return { id: 'op:' + x[0] + ':' + ans, truth, text: 'ضدّ «' + x[0] + '» هو «' + ans + '»', fix: truth ? '' : 'ضدّ «' + x[0] + '» هو «' + x[1] + '»' };
    }
    if (r < 0.8 && WD.length > 4) {                         // «ترجمة cat هي كلب»
      const x = rnd(WD), fr = level >= 3 && Math.random() < 0.5;
      const w = [].concat(fr ? x[3] : x[2])[0];
      // easy: any other word; hard: a word from the same group (colours, animals, family…) right next to it in the list
      const i = WD.indexOf(x), nearW = WD.slice(Math.max(0, i - 3), i + 4).filter(y => y[0] !== x[0]);
      const o = truth ? x : rnd(level >= 3 && nearW.length ? nearW : WD.filter(y => y[0] !== x[0]));
      return { id: 'tr:' + w + ':' + o[0], truth, text: 'ترجمة «' + w + '» ' + (fr ? 'من الفرنسية ' : '') + 'هي «' + o[0] + '»', fix: truth ? '' : 'ترجمة «' + w + '» هي «' + x[0] + '»' };
    }
    if (r < 0.88 && PL.length) {                            // plurals
      const x = rnd(PL), ans = truth ? x[1] : x[2];
      return { id: 'pl:' + x[0] + ':' + ans, truth, text: 'جمع «' + x[0] + '» هو «' + ans + '»', fix: truth ? '' : 'جمع «' + x[0] + '» هو «' + x[1] + '»' };
    }
    // quick maths: harder numbers and closer wrong results as the level climbs
    let a, b, op, res;
    if (level === 1) { a = 2 + ((Math.random() * 20) | 0); b = 2 + ((Math.random() * 20) | 0); op = '+'; res = a + b; }
    else if (level === 2) { a = 20 + ((Math.random() * 60) | 0); b = 5 + ((Math.random() * 40) | 0); op = Math.random() < 0.5 ? '+' : '−'; if (op === '−' && b > a) [a, b] = [b, a]; res = op === '+' ? a + b : a - b; }
    else if (level === 3) { a = 3 + ((Math.random() * 9) | 0); b = 3 + ((Math.random() * 9) | 0); op = '×'; res = a * b; }
    else { a = 11 + ((Math.random() * 14) | 0); b = 3 + ((Math.random() * 9) | 0); op = '×'; res = a * b; }
    const near = level >= 4 ? [-1, 1, -2, 2, 10, -10] : level === 3 ? [-2, 2, 3, -3, 10] : [-10, 10, -5, 5, 3];
    const shown = truth ? res : res + rnd(near);
    return { id: 'm:' + a + op + b + '=' + shown, truth, text: a + ' ' + op + ' ' + b + ' = ' + shown, fix: truth ? '' : a + ' ' + op + ' ' + b + ' = ' + res };
  }
  /* ---------------- question groups ----------------
   * TF_SETS (tf-sets.js): 10 groups, each with its own easy / medium / hard questions (no question is in two groups).
   * The host picks the group the broadcast starts with (panel: «مجموعة الأسئلة»); when a group is used up the game
   * moves on to the next one by itself. Progress is kept on the phone, so leaving and reopening the app does not
   * replay the same questions. */
  const SETS_KEY = 'sahkhata.sets.v2';   // v2: groups rebuilt with even «yes» / «no»
  const SETS = () => window.TF_SETS || [];
  let prog = null;
  function loadProg() {
    if (prog) return prog;
    try { prog = JSON.parse(localStorage.getItem(SETS_KEY) || 'null'); } catch (e) { prog = null; }
    if (!prog || typeof prog.set !== 'number') prog = { set: 0, used: {} };
    if (!prog.used) prog.used = {};
    return prog;
  }
  function saveProg() { try { localStorage.setItem(SETS_KEY, JSON.stringify(prog)); } catch (e) { /* */ } }
  const usedOf = i => (loadProg().used[i] = loadProg().used[i] || []);
  const leftIn = (i, s) => { const g = SETS()[i]; if (!g) return 0; const u = new Set(usedOf(i)); return (g[s] || []).filter(x => !u.has(x[2])).length; };
  const leftAll = i => leftIn(i, 0) + leftIn(i, 1) + leftIn(i, 2);
  function gotoSet(i) { const n = SETS().length || 1; prog.set = ((i % n) + n) % n; prog.used[prog.set] = []; saveProg(); }
  /** called when a broadcast starts: a group picked in the panel is applied once (from its first question),
   *  then the panel goes back to «continue» so reopening the app never replays it */
  function applyPick() {
    loadProg();
    const pick = cfg().qSet == null ? 'auto' : String(cfg().qSet);
    if (pick !== 'auto' && SETS().length) { gotoSet((+pick || 1) - 1); cfg().qSet = 'auto'; if (api.save) api.save(); }
  }
  /** at the start of every round: a group with too few questions left gives way to the next one */
  function checkSet() { loadProg(); if (SETS().length && (leftIn(prog.set, 0) < 4 || leftAll(prog.set) < 12)) gotoSet(prog.set + 1); }
  /* ---------------- smart wave difficulty & traps (v3.17.0) ---------------- */
  const TRAPS_KEY = 'sahkhata.traps.v1';
  const WAVE = ['easy', 'trap', 'medium', 'easy', 'hard', 'trap', 'medium', 'hard', 'easy', 'trap', 'hard', 'medium'];
  let usedTraps = null;
  function loadTraps() {
    if (usedTraps) return usedTraps;
    try { usedTraps = JSON.parse(localStorage.getItem(TRAPS_KEY) || '[]'); } catch (e) { usedTraps = []; }
    if (!Array.isArray(usedTraps)) usedTraps = [];
    return usedTraps;
  }
  function saveTraps() { try { localStorage.setItem(TRAPS_KEY, JSON.stringify(usedTraps)); } catch (e) { /* */ } }
  function wantTruth() {
    const h = st.truths || (st.truths = []), last2 = h.slice(-2);
    const yes = h.filter(Boolean).length, no = h.length - yes;
    if (last2.length === 2 && last2[0] === last2[1]) return !last2[0];
    if (Math.abs(yes - no) >= 2) return yes < no;
    return null;
  }
  function pickTrap() {
    const traps = window.TF_TRAPS || [];
    if (!traps.length) return null;
    loadTraps();
    let u = new Set(usedTraps);
    let pool = traps.filter(x => !u.has(x[2]));
    if (!pool.length) { usedTraps = []; u = new Set(); pool = traps.slice(); }
    const wt = wantTruth();
    const side = wt === null ? pool : pool.filter(x => x[1] === wt);
    const x = rnd(side.length ? side : pool);
    usedTraps.push(x[2]); saveTraps();
    (st.truths || (st.truths = [])).push(x[1]);
    return { id: 'tr:' + x[2], truth: x[1], text: x[2], fix: x[3] || '', diff: 'trap' };
  }
  function waveKind() {
    const q = Math.max(1, st.qNo), n = alive().length;
    let kind = WAVE[(q - 1) % WAVE.length];
    if (n <= num(cfg().finalAt, 10) && q > 1 && kind === 'easy') kind = q % 2 === 0 ? 'trap' : 'medium';
    return kind;
  }

  // stage of the question: wave mixes easy / trap / medium / hard dynamically
  function nextStatement(kind) {
    if (kind === 'trap') { const tr = pickTrap(); if (tr) return tr; kind = 'hard'; }
    const lv = kind === 'easy' ? 1 : kind === 'medium' ? 2 : 3;
    const sets = SETS();
    if (!sets.length) { const q = generated(lv); q.diff = kind; return q; }
    loadProg();
    const want = lv <= 1 ? 0 : lv === 2 ? 1 : 2;
    const order = want === 0 ? [0, 1, 2] : want === 1 ? [1, 2, 0] : [2, 1, 0];
    for (let pass = 0; pass < 2; pass++) {
      const g = sets[prog.set], used = usedOf(prog.set), u = new Set(used);
      for (const s of order) {
        let pool = (g[s] || []).filter(x => !u.has(x[2]));
        if (s === 2) { const top = pool.filter(x => x[0] >= 4); if (st.qNo > 10 && top.length) pool = top; else if (st.qNo <= 10 && pool.length > top.length) pool = pool.filter(x => x[0] < 4); }
        if (pool.length) {
          const wt = wantTruth();
          const side = wt === null ? pool : pool.filter(x => x[1] === wt);
          const x = rnd(side.length ? side : pool); used.push(x[2]); saveProg(); (st.truths || (st.truths = [])).push(x[1]);
          const diff = s === 0 ? 'easy' : s === 1 ? 'medium' : 'hard';
          return { id: 's:' + x[2], truth: x[1], text: x[2], fix: x[3] || '', set: prog.set + 1, diff };
        }
      }
      gotoSet(prog.set + 1);
    }
    const q = generated(lv); q.diff = kind; return q;
  }
  G.TfSets = { get current() { return loadProg().set + 1; }, left: () => leftAll(loadProg().set), count: () => SETS().length, reset() { prog = { set: 0, used: {} }; saveProg(); } };

  /* ---------------- no announcer ----------------
   * TikTok closed a LIVE over the automated voice: the game has no voice at all any more.
   * The screen shows only what the players must do (lobby card + rules) and the questions. */
  const Voice = { speaking: false, say() { }, stop() { }, speak() { } };

  /* ---------------- state ---------------- */
  let phase = 'idle', phaseEnds = 0, paused = false, pausedLeft = 0, tickTimer = null;
  const roundTimers = [];
  function later(fn, ms) {
    const id = setTimeout(() => {
      const i = roundTimers.indexOf(id);
      if (i >= 0) roundTimers.splice(i, 1);
      fn();
    }, ms);
    roundTimers.push(id);
    return id;
  }
  function closeDoors() {
    ['mid', 'no', 'yes'].forEach(z => { const el = $('tf_' + z); if (el) el.classList.remove('open'); });
  }
  function clearTimers() {
    while (roundTimers.length) clearTimeout(roundTimers.pop());
    closeDoors();
  }
  let st = null;          // { round, qNo, players:{uid:{n,a,alive,revives,ans}}, q, finalSaid, reviveHinted, hurry }
  const left = () => Math.max(0, Math.ceil((phaseEnds - Date.now()) / 1000));
  function freshRound() {
    st = { round: (st ? st.round : 0) + 1, qNo: 0, players: {}, q: null, finalSaid: false, reviveHinted: false, hurry: false, lobbyWarn: false };
  }
  const alive = () => Object.keys(st.players).filter(u => st.players[u].alive);
  // difficulty climbs every 4 questions: 1-4 easy, 5-8 medium, 9-12 hard, 13+ the hardest of the group;
  // in the final stage it is at least «hard»
  const level = () => {
    const q = st.qNo, n = alive().length;
    let L = q <= 4 ? 1 : q <= 8 ? 2 : q <= 12 ? 3 : 4;
    if (n <= num(cfg().finalAt, 10) && q > 4) L = Math.max(L, 3);   // a small game still starts easy
    return L;
  };
  function setPhase(p, ms) { phase = p; phaseEnds = ms ? Date.now() + ms : 0; music(); render(); }

  /** players of the round from the champion down: who stayed longest, then who answered right most often */
  function ranking() {
    return Object.keys(st.players).filter(u => st.players[u].alive || st.players[u].outQ)
      .sort((a, b) => {
        const A = st.players[a], B = st.players[b];
        const qa = A.alive ? 1e9 : A.outQ, qb = B.alive ? 1e9 : B.outQ;
        return (qb - qa) || ((B.rights || 0) - (A.rights || 0));
      });
  }

  /* ---------------- rounds ---------------- */
  function lobby() {
    clearStage(); freshRound(); checkSet(); zs.no = zs.yes = zs.mid = 1; if ($('tfJoinList')) $('tfJoinList').innerHTML = '';
    setPhase('lobby', num(cfg().lobbyTime, 60) * 1000);
  }
  function join(uid, p, quiet) {
    if (st.players[uid]) return false;
    st.players[uid] = { n: p.n, a: p.a, alive: true, revives: 0, ans: null };
    placeMiddle(uid, true);
    if (!quiet) api.Sfx.select();
    joinFeed(uid);
    return true;
  }
  /** the registration list on the «لا» panel (empty during the registration): every new player sees his name appear */
  function joinFeed(uid) {
    const ol = $('tfJoinList'); if (!ol || !st.players[uid]) return;
    const li = document.createElement('li'); const pl = st.players[uid];
    li.innerHTML = `${personHead(pl, uid)}<span>${esc(pl.n)}</span><i>✓</i>`;
    ol.insertBefore(li, ol.firstChild);
    while (ol.children.length > 14) ol.lastChild.remove();
  }
  function startQuestions() {
    if (alive().length < Math.max(1, num(cfg().minPlayers, 2))) {
      setPhase('lobby', 30000); return;
    }
    setPhase('ready', 3000);
  }
  function ask() {
    clearTimers();
    // bring back the players revived by a gift with a neon/gold halo; everybody stands in the middle
    Object.keys(st.players).forEach(u => {
      const pl = st.players[u];
      if (pl.reviveNext) {
        pl.reviveNext = false; pl.alive = true; placeMiddle(u, true);
        const el = els[u]; if (el) { el.classList.add('revived'); later(() => el.classList.remove('revived'), 4200); }
      }
    });
    st.qNo++; st.hurry = false;
    alive().forEach(u => { st.players[u].ans = null; if (!els[u] || els[u].dataset.zone !== 'mid') placeMiddle(u); });
    const n = alive().length;
    if (n <= num(cfg().finalAt, 10) && !st.finalSaid && st.qNo > 1) { st.finalSaid = true; }
    st.q = nextStatement(waveKind());
    st.q.start = Date.now();
    setPhase('question', num(cfg().qTime, 15) * 1000);
  }
  function close() {
    // grace: answers that were written before the end but arrive late through the stream delay
    const g = Math.max(0, Math.min(20, num(cfg().grace, 10)));
    if (g > 0 && !st.q.collecting) { st.q.collecting = true; setPhase('collect', g * 1000); return; }
    fall();
  }
  function fall() {
    const right = st.q.truth ? 'yes' : 'no';
    const before = alive();
    const out = before.filter(u => st.players[u].ans !== right);
    const silent = before.filter(u => !st.players[u].ans).length;
    out.forEach(u => { st.players[u].alive = false; st.players[u].outQ = st.qNo; });
    before.forEach(u => { if (st.players[u].ans === right) st.players[u].rights = (st.players[u].rights || 0) + 1; });
    st.lastOut = out.length; st.lastSilent = silent;
    const s = S(); before.forEach(u => { const p = s && s.participants[u]; if (p && st.players[u].ans === right) { p.correct = (p.correct || 0) + 1; } });
    st.fallAt = Date.now(); setPhase('fall', 8000); later(() => { if (!paused && phase === 'fall') render(); }, 1650);
    dropFloors(right, out);
    api.Sfx.trapdoor();
    if (out.length) later(() => { if (!paused) api.Sfx.fallScream(out.length); }, 300);   // «waaa…» down into the pit
    // as soon as the doors are closed again, the players who stayed walk calmly back to the middle
    const stay = before.filter(u => !out.includes(u)), round = st.round;
    const walkBack = () => {
      if (!st || st.round !== round || phase !== 'fall') return;
      if (paused) { later(walkBack, 400); return; }
      const back = stay.filter(u => st.players[u] && st.players[u].alive);
      back.forEach(u => { if (els[u]) els[u].dataset.zone = 'away'; });   // the middle is empty again
      back.forEach(u => { if (els[u]) { els[u].classList.remove('noname'); els[u]._goal = 'mid'; } });
      sizeFor('mid', back.length);
      back.forEach(u => { if (els[u]) { const [x, y] = spot('mid', u); walkTo(els[u], x, y, 'mid'); } });
    };
    later(walkBack, 2800);
  }
  function afterFall() {
    const n = alive().length;
    if (n === 0) { setPhase('nowinner', 7000); api.Sfx.lose(); return; }
    if (n === 1) {
      const u = alive()[0];
      const s = S(); const p = s && s.participants[u];
      if (p) { p.wins = (p.wins || 0) + 1; p.pts = (p.pts || 0) + 100; }
      let streak = 1;
      if (s) {
        s.streaks = s.streaks || {};
        const prev = s.lastWinner === u ? (s.streaks[u] || 1) : 0;
        streak = prev + 1;
        s.streaks = { [u]: streak };
        s.lastWinner = u;
      }
      st.winner = u; st.winStreak = streak; st.ranking = ranking();
      // Move the actual champion into the center of the arena to celebrate like in a stadium!
      const wel = ensureEl(u);
      wel.classList.remove('fall', 'noname', 'revived');
      // Ensure exactly ONE crown on the champion (never duplicated)
      const oldCrown = wel.querySelector('.tp-crown');
      if (oldCrown) oldCrown.remove();
      const tpIn = wel.querySelector('.tp-in');
      if (tpIn) tpIn.insertAdjacentHTML('afterbegin', `<div class="tp-crown win-c">👑${streak > 1 ? `<i>🔥×${streak}</i>` : ''}</div>`);
      zs.mid = 1.38;
      walkTo(wel, 0.5, 0.62, 'mid');
      later(() => { if (phase === 'winner' && els[u]) els[u].classList.add('champ-dance'); }, 450);
      setPhase('winner', 6800);
      api.Sfx.fanfare();
      later(() => { if (!paused && phase === 'winner') api.Sfx.applause(); }, 400);
      later(() => { if (!paused && phase === 'winner') api.Sfx.applause(); }, 2800);
      return;
    }
    // between two questions: «12 players left out of 40 · next question, read it well»
    setPhase('gap', 1000 * Math.max(4, num(cfg().gapTime, 7)));
  }
  /** the podium comes one by one: champion, runner-up, 3rd, 4th, then the rest of the top 10 — applause for each */
  const POD_STEP = [0, 1500, 3000, 4500], TOP_FROM = 6000, TOP_STEP = 800;
  function podium() {
    const k = Math.min(10, (st.ranking || []).length);
    setPhase('podium', TOP_FROM + Math.max(0, k - 4) * TOP_STEP + 5000);
    const round = st.round, at = [...POD_STEP.slice(0, Math.min(4, k)), ...Array.from({ length: Math.max(0, k - 4) }, (_, i) => TOP_FROM + i * TOP_STEP)];
    at.forEach((ms, i) => later(() => { if (!paused && st && st.round === round && phase === 'podium' && (i < 4 || i % 2 === 0)) api.Sfx.applause(); }, ms + 150));
  }

  function tick() {
    if (phase === 'idle' || paused) return;
    const now = Date.now();
    if (phase === 'lobby') {
      const c = Math.ceil((phaseEnds - now) / 1000);
      if (c >= 1 && c <= 5 && st.countSaid !== c && Object.keys(st.players).length >= Math.max(1, num(cfg().minPlayers, 2))) { st.countSaid = c; api.Sfx.tick(c <= 3); }
      renderLobby();
    }
    if (phase === 'question') {
      const l = left();
      if (l <= 5 && l > 0 && st.lastTick !== l) { st.lastTick = l; api.Sfx.tick(l <= 3); }
      if (G.Music) G.Music.duck(l <= 5);
      renderTimer();
    }
    if (!phaseEnds || now < phaseEnds) return;
    if (phase === 'lobby') return startQuestions();
    if (phase === 'ready') return ask();
    if (phase === 'question') return close();
    if (phase === 'collect') return fall();
    if (phase === 'fall') return afterFall();
    if (phase === 'final' || phase === 'gap' || phase === 'supportBreak') return ask();
    if (phase === 'winner') return podium();
    if (phase === 'podium' || phase === 'nowinner') return lobby();
  }

  /* ---------------- comments & gifts ---------------- */
  function onChat(c, p, uid) {
    if (phase === 'idle') return 'اللعبة متوقفة';
    const text = String(c.c || '');
    const pl = st.players[uid];
    if (phase === 'lobby') {
      if (pl) return 'مسجّل ✓';
      if (isJoin(text)) { join(uid, p); renderLobby(); return 'انضم ✓'; }
      return 'ليس «العب»';
    }
    if (!pl) return isJoin(text) ? 'الجولة بدأت — ينتظر الجولة القادمة' : 'ليس لاعباً';
    if (!pl.alive) return 'متفرج (سقط)';
    if (phase !== 'question' && phase !== 'collect') return 'خارج وقت السؤال';
    if (pl.ans) return 'أجاب من قبل (' + (pl.ans === 'yes' ? 'نعم' : 'لا') + ')';
    const a = yesNo(text);
    if (!a) return 'ليس نعم / لا';
    pl.ans = a;
    moveTo(uid, a);
    renderCounts();
    return a === 'yes' ? 'نعم ✓' : 'لا ✓';
  }
  function onGift(g, p, uid) {
    return '';   // v3.21: gifts are ignored
    const coins = Math.max(1, Number(g.coins) || 1) * Math.max(1, Number(g.count) || 1);
    p.coins = (p.coins || 0) + coins; p.gifts = (p.gifts || 0) + Math.max(1, Number(g.count) || 1);
    const s = S(); if (s) { s.coins = (s.coins || 0) + coins; s.gifts = (s.gifts || 0) + Math.max(1, Number(g.count) || 1); }
    uid = uid || g.u || p.n;
    if (!st || phase === 'idle') return 'هدية';
    let pl = st.players[uid];
    let why = 'هدية 🎁';
    if (!pl) {
      // not registered: a gift registers the viewer (in the lobby now, otherwise for the next question)
      st.players[uid] = pl = { n: p.n, a: p.a, alive: phase === 'lobby', revives: 0, ans: null };
      if (phase === 'lobby') { placeMiddle(uid, true); why = 'انضم بهدية ✓'; }
      else if (alive().length > num(cfg().finalAt, 10)) { pl.reviveNext = true; why = 'سيدخل في السؤال القادم 🌹'; toast(p, g, 'join'); }
      else { why = 'المرحلة النهائية — الجولة القادمة'; }
      giftThanks(p, g);
      return why;
    }
    if (pl.alive || pl.reviveNext) { giftThanks(p, g); return 'هدية (لاعب في اللعبة)'; }
    // a spectator: comes back at the next question, if allowed
    const max = num(cfg().reviveMax, 2), min = num(cfg().reviveMin, 1);
    if (alive().length <= num(cfg().finalAt, 10)) { giftThanks(p, g, true); return 'لا عودة في المرحلة النهائية'; }
    if (max <= 0) { giftThanks(p, g); return 'العودة متوقفة'; }
    if (pl.revives >= max) { giftThanks(p, g, true); return 'استعمل كل العودات'; }
    if (coins < min) { giftThanks(p, g); return 'هدية أقل من الحد'; }
    pl.revives++; pl.reviveNext = true;
    toast(p, g, 'revive', pl.revives, max);
    api.Sfx.win();
    if (phase === 'gap' || phase === 'final' || phase === 'ready') { /* will be placed at ask() */ }
    return 'سيعود في السؤال القادم 🌹 (' + pl.revives + '/' + max + ')';
  }

  /* =================================================================
   * DRAWING — a bright 3D room (CSS 3D), three floors, little 3D people
   * ================================================================= */
  const COLORS = ['#3B82F6', '#EC4899', '#14B8A6', '#F59E0B', '#8B5CF6', '#22C55E', '#EF4444', '#06B6D4', '#F97316', '#A855F7'];
  function hash(s) { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) | 0; return Math.abs(h); }
  let gradSeq = 0;
  function personHtml(pl, uid) {
    const h = hash(uid);
    const col = COLORS[h % COLORS.length];
    const style = h % 4; // 0: Street Hoodie, 1: Cyber Hero, 2: Sports Jersey, 3: Royal Jacket
    const gid = 'g' + (++gradSeq);
    const initial = esc((pl.n || '?').trim().charAt(0).toUpperCase());
    const img = pl.a && /^https:\/\//.test(pl.a) ? `<img src="${esc(pl.a)}" referrerpolicy="no-referrer" alt="" onerror="this.remove()">` : '';
    const s = S(), isChamp = s && s.lastWinner === uid, streak = (isChamp && s.streaks && s.streaks[uid]) || 0;
    const crown = isChamp ? `<div class="tp-crown">👑${streak > 1 ? `<i>🔥×${streak}</i>` : ''}</div>` : '';

    let torso = '';
    if (style === 0) {
      // Streetwear Gamer Hoodie
      torso = `<path d="M12 6 C12 2 36 2 36 6 L38 30 C38 35 34 37 24 37 C14 37 10 35 10 30 Z" fill="url(#${gid})"/>
        <path d="M18 6 Q24 12 30 6" fill="none" stroke="rgba(255,255,255,.85)" stroke-width="2" stroke-linecap="round"/>
        <line x1="21" y1="9" x2="21" y2="18" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>
        <line x1="27" y1="9" x2="27" y2="18" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>
        <path d="M15 24 H33 L31 33 H17 Z" fill="rgba(0,0,0,.22)"/>
        <rect x="11" y="33" width="26" height="4" rx="2" fill="rgba(255,255,255,.28)"/>`;
    } else if (style === 1) {
      // Futuristic Cyber-Hero Suit
      torso = `<path d="M11 6 L16 3 H32 L37 6 L38 29 C38 34 33 37 24 37 C15 37 10 34 10 29 Z" fill="#1E1B3A"/>
        <path d="M13 7 H35 L34 26 L24 33 L14 26 Z" fill="url(#${gid})"/>
        <polygon points="24,11 29,17 24,23 19,17" fill="#00F0FF" stroke="#fff" stroke-width="1.2"/>
        <path d="M12 28 H36" stroke="#00F0FF" stroke-width="1.6" stroke-opacity=".8"/>`;
    } else if (style === 2) {
      // Sports / Football Jersey
      torso = `<path d="M12 5 C12 2 36 2 36 5 L37 28 C37 33 33 36 24 36 C15 36 11 33 11 28 Z" fill="url(#${gid})"/>
        <rect x="18" y="4" width="4" height="31" fill="rgba(255,255,255,.28)"/>
        <rect x="26" y="4" width="4" height="31" fill="rgba(255,255,255,.28)"/>
        <path d="M19 4 L24 10 L29 4" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>
        <rect x="11" y="29" width="26" height="8" rx="3" fill="#1F2438"/>`;
    } else {
      // Royal Champion Jacket
      torso = `<path d="M12 5 C12 2 36 2 36 5 L38 30 C38 35 33 37 24 37 C15 37 10 35 10 30 Z" fill="url(#${gid})"/>
        <path d="M19 4 L24 16 L29 4" fill="#FFF7D6" opacity=".9"/>
        <line x1="24" y1="15" x2="24" y2="36" stroke="#FFD23A" stroke-width="1.8"/>
        <rect x="10" y="27" width="28" height="4" rx="1.5" fill="#1A1626"/>
        <rect x="21" y="26.5" width="6" height="5" rx="1.2" fill="#FFD23A"/>`;
    }

    return `<div class="tp-in">${crown}<div class="tp-tag">${esc(pl.n)}</div><div class="tp-head" style="--c:${col}"><b>${initial}</b>${img}</div>
      <svg class="tp-body" viewBox="0 0 48 56"><defs>
        <linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="${col}"/>
          <stop offset=".6" stop-color="${col}" stop-opacity=".88"/>
          <stop offset="1" stop-color="#000" stop-opacity=".35"/>
        </linearGradient></defs>
        <g class="lg l1"><rect x="12" y="34" width="9.5" height="16" rx="4.5" fill="#232842"/><rect x="10.5" y="46" width="12.5" height="7" rx="3.5" fill="#fff"/><rect x="11" y="50" width="11.5" height="3" rx="1.5" fill="${col}"/></g>
        <g class="lg l2"><rect x="26.5" y="34" width="9.5" height="16" rx="4.5" fill="#232842"/><rect x="25" y="46" width="12.5" height="7" rx="3.5" fill="#fff"/><rect x="25.5" y="50" width="11.5" height="3" rx="1.5" fill="${col}"/></g>
        <g class="arm a1"><rect x="3" y="8" width="8" height="20" rx="4" fill="url(#${gid})"/><circle cx="7" cy="28" r="4.2" fill="#FFE0BD"/></g>
        <g class="arm a2"><rect x="37" y="8" width="8" height="20" rx="4" fill="url(#${gid})"/><circle cx="41" cy="28" r="4.2" fill="#FFE0BD"/></g>
        ${torso}
        <ellipse cx="18" cy="11" rx="5" ry="2.4" fill="#fff" opacity=".28"/>
      </svg></div>`;
  }
  const els = {};          // uid -> element
  function clearStage() { clearTimers(); Object.keys(els).forEach(u => { clearTimeout(els[u]._t); clearTimeout(els[u]._t0); els[u].remove(); delete els[u]; }); }
  // floor coordinates: x ∈ [0,1] across the 3 floors (0 = left edge of «لا», 1 = right edge of «نعم»), y ∈ [0,1] back→front
  const ZONES = { no: [0.015, 0.265], mid: [0.315, 0.685], yes: [0.735, 0.985] };   // the middle floor is the widest: everybody starts there
  /* ---- places: scattered over the WHOLE panel, without any overlap ----
   * Each player goes to the free place that is the farthest from the others (corners, top, bottom, middle),
   * so a floor looks naturally scattered, never in rows. Nobody else moves when somebody arrives. When a floor
   * is full, everybody gets a little smaller where he stands; in a real crowd the extra ones show no name. */
  const zs = { no: 1, mid: 1, yes: 1 };          // size of the players (the same on the three floors)
  const Y0F = 0.12, Y1 = 0.93;                    // back / front of the floors where a player can stand
  let lastF = null;
  function geo() {
    const f = $('tfFloor');
    if (f && f.clientWidth > 50) lastF = [f.clientWidth, f.clientHeight, parseFloat(getComputedStyle(f).fontSize) || 16];
    if (lastF) return lastF;
    const w = window.innerWidth * 0.92; return [w, w * 0.85, parseFloat(getComputedStyle(document.body).fontSize) || 16];
  }
  /** [half width, name+head depth, whole height] of a player at size sc, in board fractions */
  function foot(el, sc) {
    const [fw, fh, fs] = geo(), em = fs * 1.55 * sc, full = 4.75 * em / fh;
    if (el && el.classList.contains('noname')) return [1.9 * em / 2 / fw, 1.8 * em / (0.57 * fh), full];
    const tag = el && el.querySelector('.tp-tag');
    const cur = el ? parseFloat(getComputedStyle(el).fontSize) : 0;
    let tagEm = tag && tag.offsetWidth && cur ? tag.offsetWidth / cur : 0;
    if (!tagEm) { const n = (el && el._n) || 'Abcdefgh'; tagEm = Math.min(2.7, 0.6 * (0.6 * n.length + 1.2)); }
    return [(Math.max(2.1, tagEm) + 0.25) * em / 2 / fw, 2.45 * em / (0.57 * fh), full];
  }
  function others(zone, uid) {
    return Object.keys(els).filter(u => u !== uid && els[u].dataset.zone === zone && els[u]._p && !els[u].classList.contains('fall'))
      .map(u => { const [w, d] = foot(els[u], zs[zone]); return { p: els[u]._p, w, d, named: !els[u].classList.contains('noname') }; });
  }
  /** the free place farthest from everybody (best of many random tries over the whole panel) */
  /** the biggest empty place of the floor: of many random places where nobody is touched, the one farthest from
   *  everybody (distances measured on the whole rectangle) → with 3 players: top, middle, bottom; with more, the gaps
   *  are filled — the floor always looks evenly filled, from top to bottom and side to side. Nobody else moves. */
  function scatter(zone, uid) {
    const [a, b] = ZONES[zone], [hw, dy] = foot(els[uid], zs[zone]), os = others(zone, uid);
    const W = b - a, H = Y1 - Y0F, x0 = a + hw, xr = Math.max(0, W - 2 * hw);
    let best = null, bestS = -1;
    for (let k = 0; k < 140; k++) {
      const c = [x0 + Math.random() * xr, Y0F + Math.random() * H];
      let sc = 9, ok = true;
      for (const o of os) {
        const dx = Math.abs(c[0] - o.p[0]), dd = Math.abs(c[1] - o.p[1]);
        if (dx < hw + o.w && dd < Math.max(dy, o.d)) { ok = false; break; }
        sc = Math.min(sc, Math.hypot(dx / W, dd / H));
      }
      if (!ok) continue;
      // (no penalty for the edges: the top, the bottom and the sides of the floor are used as much as the centre)
      if (!os.length) sc = Math.random();               // the first one: anywhere
      if (sc > bestS) { bestS = sc; best = c; }
    }
    return best;
  }
  function setZoneSize(zone, v) {
    zs.no = zs.mid = zs.yes = v;
    Object.keys(els).forEach(u => els[u].style.setProperty('--s', v.toFixed(3)));
  }
  const MIN_S = 0.6;
  function spot(zone, uid) {
    const el = els[uid]; if (el) el.classList.remove('noname');
    for (let t = 0; t < 16; t++) {
      const c = scatter(zone, uid); if (c) return c;
      if (zs[zone] <= MIN_S) break;
      setZoneSize(zone, Math.max(MIN_S, zs[zone] * 0.95));        // everybody a little smaller, where he stands
    }
    // a real crowd: no name for this one, his head where it touches no name
    if (el) el.classList.add('noname');
    const [a, b] = ZONES[zone], [h, d0, full] = foot(el, zs[zone]), y0 = Math.min(Y1 - 0.02, Y0F), os = others(zone, uid);
    let best = null, bestS = -1e9;
    for (let k = 0; k < 90; k++) {
      const c = [a + h + Math.random() * Math.max(0, b - a - 2 * h), y0 + Math.random() * (Y1 - y0)];
      let hits = 0, md = 9;
      for (const o of os) {
        const dx = Math.abs(c[0] - o.p[0]), dd = Math.abs(c[1] - o.p[1]);
        if (o.named && dx < h + o.w && dd < Math.max(d0, o.d)) hits++;
        md = Math.min(md, Math.hypot(dx * 2, dd));
      }
      const sc = -hits * 10 + md; if (sc > bestS) { bestS = sc; best = c; }
    }
    return best;
  }
  /** the biggest size at which n players should fit on a floor (used when a group walks into an empty floor) */
  function sizeFor(zone, n) {
    const [a, b] = ZONES[zone]; let v = 1;
    for (; v > MIN_S; v *= 0.95) { const [hw, dy, full] = foot(null, v); if (Math.max(1, Math.floor((b - a) / (2 * hw))) * (Math.floor((Y1 - Y0F) / dy) + 1) * 0.7 >= n) break; }
    setZoneSize(zone, Math.max(MIN_S, v));
  }
  function ensureEl(uid) {
    let el = els[uid];
    if (!el) {
      const pl = st.players[uid];
      el = document.createElement('div'); el.className = 'tp'; el.innerHTML = personHtml(pl, uid); el._n = pl.n || '';
      el.style.setProperty('--d', (-Math.random() * 3).toFixed(2) + 's');
      el.style.setProperty('--s', zs.mid.toFixed(3));
      $('tfFloor').appendChild(el); els[uid] = el;
      el.classList.add('drop-in'); setTimeout(() => el.classList.remove('drop-in'), 800);
    }
    return el;
  }
  // positions are percentages of the board (left/top): right even when the board is hidden (control panel open)
  function paint(el) {
    const p = el._p;
    el.style.left = (p[0] * 100).toFixed(2) + '%'; el.style.top = (p[1] * 100).toFixed(2) + '%';
    el.style.zIndex = String(10 + Math.round(p[1] * 100));
  }
  /** walk (or appear) to x,y — every player with his own small delay and pace, like real people */
  function walkTo(el, x, y, zone, instant) {
    const from = el._p;
    el._p = [x, y]; el.dataset.zone = zone; el._goal = zone; el.style.setProperty('--s', zs[zone].toFixed(3));
    clearTimeout(el._t); clearTimeout(el._t0);
    if (instant || !from) { el.style.transitionDuration = '0s'; el.style.transitionDelay = '0s'; el.classList.remove('walk'); paint(el); el.getBoundingClientRect(); el.style.transitionDuration = ''; el.style.transitionDelay = ''; return; }
    const pace = 0.3 + Math.random() * 0.14, delay = Math.round(Math.random() * 450);
    const dist = Math.hypot(x - from[0], (y - from[1]) * 0.5), ms = Math.round(Math.max(700, Math.min(2800, dist / pace * 1000)));
    el.style.transitionDuration = ms + 'ms, ' + ms + 'ms, 1.15s, .9s, .6s';
    el.style.transitionDelay = delay + 'ms, ' + delay + 'ms, 0s, .35s, 0s';
    el.style.setProperty('--lean', (x > from[0] ? 1 : -1) * 4 + 'deg');
    paint(el);
    el._t0 = setTimeout(() => el.classList.add('walk'), delay);
    el._t = setTimeout(() => el.classList.remove('walk'), delay + ms);
  }
  /** a new player comes in from one side of the middle panel (top, bottom, left or right) and walks to his place */
  function entry() {
    const [a, b] = ZONES.mid, r = Math.random();
    return r < 0.3 ? [a + Math.random() * (b - a), Y0F] : r < 0.6 ? [a + Math.random() * (b - a), Y1] : [r < 0.8 ? a : b, Y0F + Math.random() * (Y1 - Y0F)];
  }
  function placeMiddle(uid, fresh) {
    const el = ensureEl(uid); el.classList.remove('fall'); el._goal = 'mid';
    const [x, y] = spot('mid', uid);
    if (fresh && !el._p) { const e = entry(); el._p = null; walkTo(el, e[0], e[1], 'mid', true); }
    walkTo(el, x, y, 'mid', fresh && !el._p);
  }
  function moveTo(uid, a) {
    const el = ensureEl(uid);
    const z = a === 'yes' ? 'yes' : 'no'; el._goal = z;
    const [x, y] = spot(z, uid);
    walkTo(el, x, y, z);
  }
  function dropFloors(right, out) {
    const wrong = right === 'yes' ? 'no' : 'yes';
    ['mid', wrong].forEach(z => $('tf_' + z).classList.add('open'));
    out.forEach(u => {
      const el = els[u]; if (!el) return;
      clearTimeout(el._t); clearTimeout(el._t0); el.classList.remove('walk');
      later(() => { el.style.transitionDuration = ''; el.style.setProperty('--rz', (Math.random() < 0.5 ? -1 : 1) * (20 + Math.random() * 25) + 'deg'); el.classList.add('fall'); }, 220 + Math.random() * 260);
      later(() => { if (els[u] === el) { el.remove(); delete els[u]; } }, 2000);
    });
    later(closeDoors, 2600);
  }

  /* ---------------- render ---------------- */
  function applyLayout() {
    const hud = $('quizHud'); if (!hud) return;
    const free = Math.max(0, Math.min(55, num(cfg().freeSpace, 40)));
    const top = Math.max(0, Math.min(25, num(cfg().topSpace, 13)));
    hud.style.setProperty('--free', free + 'vh');
    hud.style.setProperty('--top', top + 'vh');
    hud.classList.toggle('tight', free + top >= 50);
    const th = cfg().tfTheme || 'neon';
    ['neon', 'stadium', 'volcano', 'royal', 'ice'].forEach(t => hud.classList.toggle('th-' + t, th === t));
    const g = $('qzGuides'); if (g) g.classList.toggle('on', !!cfg().showGuides);
  }
  function render() {
    const hud = $('quizHud'); if (!hud) return;
    applyLayout();
    hud.dataset.phase = phase;
    // camera: a slow left/right sway all the time (CSS), plus a "shot" per moment of the game
    const cam = $('tfCam');
    if (cam) {
      let shot = 'wide';
      if (phase === 'question' || phase === 'collect') shot = 'q';
      if (phase === 'fall' && st && st.q && Date.now() - (st.fallAt || 0) < 1600) shot = st.q.truth ? 'fall-no' : 'fall-yes';   // a short look at the falling floor, then the whole game again
      if (phase === 'winner') shot = 'win';
      if (phase === 'lobby') shot = 'lobby';
      cam.dataset.shot = shot;
    }
    hud.classList.toggle('paused', paused);
    const isFinal = !!(st && st.qNo > 1 && alive().length <= num(cfg().finalAt, 10) && ['question', 'collect', 'fall', 'gap'].includes(phase));
    hud.classList.toggle('final-stage', isFinal);
    const card = $('tfCard'), big = $('tfBig');
    if (!(phase === 'podium' && $('tfPod'))) { big.className = 'tf-big'; big.innerHTML = ''; }
    if (phase === 'lobby') renderLobby();
    else if (phase === 'ready') card.innerHTML = `<div class="tf-lobby"><b>استعدّوا… 🔥</b></div>`;
    else if (st && st.q && (phase === 'question' || phase === 'collect' || phase === 'fall')) {
      const q = st.q;
      if (!$('tfQt') || $('tfQt').dataset.id !== q.id + st.qNo) {
        card.innerHTML = `<div class="tf-q"><span class="tf-no">${st.qNo}</span><div class="tf-qt" id="tfQt">${q.flag ? `<img class="tf-flag" src="flags/${q.flag}.svg" alt="">` : ''}<b>${esc(q.text)}</b></div>
          <span class="tf-timer" id="tfTimer"><i></i><em id="tfSec">${left()}</em></span></div><div class="tf-fix" id="tfFix"></div>`;
        $('tfQt').dataset.id = q.id + st.qNo;
      }
      card.firstChild.classList.toggle('done', phase === 'fall');
      const fixEl = $('tfFix');
      if (fixEl) {
        if (phase === 'fall') {
          const ansTxt = q.truth ? '✓ الإجابة الصحيحة: نعم' : '✗ الإجابة الصحيحة: لا';
          fixEl.className = 'tf-fix on ' + (q.truth ? 'yes' : 'no');
          fixEl.innerHTML = `<b>${ansTxt}</b>${q.fix ? `<small>${esc(q.fix)}</small>` : ''}`;
        } else {
          fixEl.className = 'tf-fix'; fixEl.innerHTML = '';
        }
      }
      renderTimer();
    } else if (phase === 'gap') {
      const all = Object.keys(st.players).length;
      card.innerHTML = `<div class="tf-lobby tf-gap"><b>بقي ${players(alive().length)} من أصل ${all}</b><small>هيا ننتقل إلى السؤال الموالي… اقرؤوا السؤال جيداً 👀</small></div>`;
    } else if (phase === 'winner') {
      const pl = st.players[st.winner];
      const streakTxt = (st.winStreak || 0) > 1 ? ` · 🔥 ${st.winStreak} انتصارات متتالية` : '';
      card.innerHTML = `<div class="tf-lobby tf-champ-banner"><b>👑 بطل الجولة: ${esc(pl.n)}</b><small>صمد حتى النهاية${streakTxt} 🎉</small></div>`;
      // Transparent stadium celebration layer (spotlights + confetti) — the champion dances INSIDE the arena!
      big.className = 'tf-big on arena-win';
      big.innerHTML = `<div class="arena-spot s1"></div><div class="arena-spot s2"></div><div class="tf-confetti arena-conf">${'<i></i>'.repeat(26)}</div>`;
    } else if (phase === 'podium') {
      // built once; sleek fluid ranking with crisp photos & names
      if (!$('tfPod')) {
        const r = st.ranking || [], P = u => st.players[u];
        card.innerHTML = `<div class="tf-lobby final"><b>🏆 الترتيب النهائي للجولة</b></div>`;
        big.className = 'tf-big on pod pod-sleek';
        const titles = ['البطل', 'الوصيف', 'الثالث'];
        const icons = ['👑', '🥈', '🥉'];
        const col = (u, i) => !u ? '<div class="pd-empty"></div>' : `<div class="pd p${i + 1}" style="--dl:${POD_STEP[i]}ms">
          <div class="pd-badge">${icons[i]}</div>
          <div class="pd-av">${personHead(P(u), u)}</div>
          <div class="pd-name">${esc(P(u).n)}</div>
          <div class="pd-role">${titles[i]} · ✓ ${P(u).rights || 0}</div>
          <div class="pd-step"><b>${i + 1}</b></div>
        </div>`;
        big.innerHTML = `<div class="tf-pod sleek" id="tfPod">
          <div class="pd-stage">${col(r[1], 1)}${col(r[0], 0)}${col(r[2], 2)}</div>`
          + (r[3] ? `<div class="pd-four sleek-four" style="--dl:${POD_STEP[3]}ms"><b class="pd-n">4</b>${personHead(P(r[3]), r[3])}<span class="pd-fn">${esc(P(r[3]).n)}</span><em class="pd-sc">✓ ${P(r[3]).rights || 0}</em></div>` : '')
          + (r.length > 4 ? `<ol class="tf-top sleek-top" start="5">${r.slice(4, 10).map((u, i) => `<li style="--dl:${TOP_FROM + i * TOP_STEP}ms"><b class="pd-n">${i + 5}</b>${personHead(P(u), u)}<span class="pd-fn">${esc(P(u).n)}</span><em class="pd-sc">✓ ${P(u).rights || 0}</em></li>`).join('')}</ol>` : '')
          + `</div>`;
      } else { big.className = 'tf-big on pod pod-sleek keep'; return void renderCounts(); }
    } else if (phase === 'nowinner') {
      card.innerHTML = `<div class="tf-lobby"><b>سقط الجميع! 😅</b><small>لا يوجد فائز هذه المرة · جولة جديدة بعد قليل</small></div>`;
    } else if (phase === 'idle') card.innerHTML = '';
    renderCounts();
    $('tfPaused').classList.toggle('on', paused);
  }
  /** Arabic number agreement: لاعب واحد / لاعبان / 3 لاعبين / 11 لاعباً */
  function players(n) { return n === 1 ? 'لاعب واحد' : n === 2 ? 'لاعبان' : n >= 3 && n <= 10 ? n + ' لاعبين' : n + ' لاعباً'; }
  function personHead(pl, uid) {
    const col = COLORS[hash(uid) % COLORS.length];
    const img = pl.a && /^https:\/\//.test(pl.a) ? `<img src="${esc(pl.a)}" referrerpolicy="no-referrer" alt="" onerror="this.remove()">` : '';
    return `<span class="tf-ph" style="--c:${col}"><b>${esc((pl.n || '?').trim().charAt(0).toUpperCase())}</b>${img}</span>`;
  }
  function renderLobby() {
    if (phase !== 'lobby') return;
    const n = Object.keys(st.players).length;
    // the «write العب» card is fixed (built once); only the numbers change and the rules turn below it
    if (!$('tfLobN')) $('tfCard').innerHTML = `<div class="tf-lobby tf-join"><b>اكتب «العب» في التعليقات للمشاركة معنا 🎮</b><small>المشاركة مجانية · المسجّلون: <span class="tf-cnt" id="tfLobN"></span> · تبدأ الأسئلة بعد <span class="tf-cnt" id="tfLobT"></span> ث</small></div>
      ${ticker()}`;
    $('tfLobN').textContent = n; $('tfLobT').textContent = left();
    renderCounts();
  }
  /** the rules as a news ticker (scrolling, under the registration card) */
  function ticker() {
    // the strip moves to the right: the rule on the right comes first, so the DOM order is reversed (1, 2, 3… read in order)
    const items = RULES.map((r, i) => `<i>◆</i><span>${i + 1}. ${r}</span>`).reverse().join('');
    return `<div class="tf-tick"><div class="tk-in">${items}${items}</div><b class="tk-lab">📜 القواعد</b></div>`;
  }
  const RULE_MS = 5000;
  const RULES = ['اكتب «العب» في التعليقات لتدخل اللعبة', 'أجب على كل سؤال بـ «نعم» أو «لا»', 'الإجابة الأولى هي التي تُحتسب، لا يمكن تغييرها',
    'من يبقى في الوسط بدون إجابة سيخسر', 'آخر من يبقى واقفاً هو البطل 👑'];
  function sessionTop() {
    const s = S(); if (!s) return '';
    const t = Object.keys(s.participants).filter(u => s.participants[u].wins).sort((a, b) => s.participants[b].wins - s.participants[a].wins).slice(0, 3);
    return t.length ? '🏅 أبطال البث: ' + t.map(u => esc(s.participants[u].n) + ' (' + s.participants[u].wins + ')').join(' · ') : '';
  }
  function renderTimer() {
    const t = $('tfTimer'); if (!t || !st || !st.q) return;
    const total = num(cfg().qTime, 15);
    const l = phase === 'question' ? left() : 0;
    $('tfSec').textContent = l;
    t.style.setProperty('--p', (l / total).toFixed(3));
    t.classList.toggle('low', l <= 5);
  }
  function renderCounts() {
    const b = $('tfBar'); if (!b) return;
    if (!st || phase === 'idle' || phase === 'winner' || phase === 'podium') { b.innerHTML = ''; return; }
    const al = alive();
    const yes = al.filter(u => st.players[u].ans === 'yes').length, no = al.filter(u => st.players[u].ans === 'no').length;
    b.innerHTML = phase === 'lobby'
      ? `<span class="tb mid">🎮 ${players(Object.keys(st.players).length)}</span>`
      : `<span class="tb no">لا ✗ ${no}</span><span class="tb mid">؟ ${al.length - yes - no}</span><span class="tb yes">نعم ✓ ${yes}</span>`
        + `<span class="tb left">باقٍ ${al.length}</span>`
        + (st.qNo > 1 && al.length <= num(cfg().finalAt, 10) ? `<span class="tb final-b">🔥 المرحلة النهائية</span>` : '');
  }

  /* ---------------- gift cards ---------------- */
  function giftIcon(g) {
    return g && g.gimg && /^https:\/\//.test(g.gimg) ? `<img src="${esc(g.gimg)}" referrerpolicy="no-referrer" alt="" onerror="this.replaceWith('🎁')">` : (/rose/i.test((g && g.gname) || '') ? '🌹' : '🎁');
  }
  const giftQ = []; let giftBusy = false;
  function showCard(html, cls, ms) {
    giftQ.push({ html, cls, ms }); nextCard();
  }
  // while a question is played, nothing but the question is written on the screen: the cards wait
  const PLAYING = ['ready', 'question', 'collect', 'fall'];
  function nextCard() {
    if (giftBusy || !giftQ.length) return;
    if (PLAYING.includes(phase)) { clearTimeout(nextCard.t); nextCard.t = setTimeout(nextCard, 800); if (giftQ.length > 6) giftQ.splice(0, giftQ.length - 6); return; }
    const { html, cls, ms } = giftQ.shift(); giftBusy = true;
    const el = document.createElement('div'); el.className = 'tf-toast ' + (cls || ''); el.innerHTML = html;
    $('tfToasts').appendChild(el);
    setTimeout(() => el.classList.add('out'), ms - 400);
    setTimeout(() => { el.remove(); giftBusy = false; nextCard(); }, ms);
  }
  function giftThanks(p, g, quiet) {
    if (cfg().giftThanks === false) return;
    const uid = g.u || p.n;
    showCard(`${personHead(p, uid)}<div><b>${esc(p.n)}</b><small>شكراً ❤️ ${giftIcon(g)}${g.gname ? ' ' + esc(g.gname) : ''}${g.count > 1 ? ' ×' + g.count : ''}</small></div>`, 'thx', 1000 * num(cfg().giftShow, 4));
    if (cfg().applause !== false) api.Sfx.applause();
    // thanks on screen only: no voice, so the announcer is never interrupted
  }
  function toast(p, g, kind, k, max) {
    const uid = g.u || p.n;
    const txt = kind === 'revive' ? `عاد إلى اللعبة ${giftIcon(g)} <em>(${k}/${max})</em>` : `ينضم في السؤال القادم ${giftIcon(g)}`;
    showCard(`${personHead(p, uid)}<div><b>${esc(p.n)}</b><small>${txt}</small></div>`, 'rev', 4200);
  }

  /* ---------------- music ---------------- */
  function music() {
    const M = G.Music; if (!M) return;
    if (phase === 'idle' || cfg().music === false) { M.stop(); return; }
    M.setVolume(num(cfg().musicVol, 0.5));
    M.rotateEvery(cfg().musicRotate || 15);
    const isFinal = !!(st && st.qNo > 1 && alive().length <= num(cfg().finalAt, 10) && ['question', 'collect', 'fall', 'gap'].includes(phase));
    const chosen = cfg().musicSong || 'arena';
    M.setSong(isFinal && chosen === 'auto' ? 'quizshow' : chosen);
    M.setEnabled(true);
    const m = paused ? 'chill' : phase === 'lobby' || phase === 'nowinner' ? 'calm' : phase === 'question' ? (left() <= 5 ? 'hot' : 'play') : phase === 'winner' ? 'calm' : 'roll';
    M.start(m); M.mode(m);
  }

  /* ---------------- host controls (same names as the quiz) ---------------- */
  const ctl = {
    next() {                                    // volume + : move on
      paused = false;
      if (phase === 'lobby') return startQuestions();
      if (phase === 'question') return close();
      if (phase === 'collect') return fall();
      if (phase === 'ready' || phase === 'gap' || phase === 'final' || phase === 'supportBreak') return ask();
      if (phase === 'winner') return podium();
      if (phase === 'podium' || phase === 'nowinner') return lobby();
    },
    newTopic() { paused = false; lobby(); },
    reveal() { if (phase === 'question') close(); else if (phase === 'collect') fall(); },
    togglePause() {
      if (phase === 'idle') return;
      if (!paused) { paused = true; pausedLeft = Math.max(0, phaseEnds - Date.now()); }
      else { paused = false; if (phaseEnds) phaseEnds = Date.now() + pausedLeft; }
      render(); music();
    },
    showBoard() { }, hideBoard() { }, support() { }, share() { }, replayQuestion() { },
    restart() { paused = false; lobby(); }
  };

  G.Quiz = {
    CATS: [],
    LABELS: { cpNew: '▶️ جولة جديدة («العب»)', cpPause: '⏸️ إيقاف / متابعة', cpReveal: '👁️ إنهاء الوقت الآن', cpNext: '⏭️ التالي', cpReplay: '🔁 جولة جديدة' },
    init(a) {
      api = a;
      // one-time new defaults for apps installed before (quieter music, 10 s extra time, 2 min to join, 20 s to answer)
      const c = cfg();
      const v = num(c.tfVer, 0);   // one-time updates, in order (never undo a newer one)
      if (v < 3) { c.musicVol = 0.3; c.grace = 10; c.lobbyTime = 120; c.qTime = Math.max(20, num(c.qTime, 20)); }
      if (v < 4) { c.voice = 'off'; c.giftHype = 0; c.gapTime = 7; if (api.save) api.save(); }   // 2.7: no announcer, no support break
      if (v < 5) { if (num(c.freeSpace, 40) >= 38) c.freeSpace = 30; c.tfVer = 5; if (api.save) api.save(); }   // 3.8: a bigger game (TikTok comments: 30%)
      if (v < 6) { c.tfTheme = 'neon'; c.tfVer = 6; if (api.save) api.save(); }   // 3.14: the Cyberpunk Neon look
    },
    applyLayout, music,
    start() {
      paused = false; st = null; applyPick();
      clearInterval(tickTimer); tickTimer = setInterval(tick, 200);
      lobby();
    },
    stop() { clearInterval(tickTimer); phase = 'idle'; paused = false; clearStage(); render(); if (G.Music) G.Music.stop(); },
    onChat, onGift, ctl,
    simTarget() {
      if (!st) return null;
      if (phase === 'lobby') return { id: 'L' + st.round, right: rnd(['العب', 'العب 🔥', 'play', 'نلعب']), wrong: 'العب' };
      if ((phase === 'question' || phase === 'collect') && st.q) { const y = rnd(['نعم', 'yes', 'ايه', 'صح', 'oui', '✅']), n = rnd(['لا', 'no', 'non', 'غلط', '❌']); return { id: 'Q' + st.round + '.' + st.qNo, right: st.q.truth ? y : n, wrong: st.q.truth ? n : y }; }
      return null;
    },
    stats() {
      if (!st) return [['الجولة', '—']];
      const all = Object.keys(st.players).length;
      return [['الجولة', st.round], ['السؤال', st.qNo], ['مجموعة الأسئلة', G.TfSets.current + ' / ' + G.TfSets.count() + ' (بقي ' + G.TfSets.left() + ')'], ['اللاعبون (باقٍ / الكل)', alive().length + ' / ' + all]];
    },
    yesNo, isJoin,
    get phase() { return phase; },
    get paused() { return paused; },
    _sample: level => generated(level), _pick: level => nextStatement(level),
    _debug: () => ({ st, phase, phaseEnds, Voice })
  };
})(window);
