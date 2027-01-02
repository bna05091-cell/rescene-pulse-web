/* ============================================================
   상태 저장(localStorage) · 일별 기록 · 어제 비교 · 이벤트 전송 · SHA-256
   ============================================================ */
(function () {
  'use strict';

  /* ---------- 순수 JS SHA-256 (file:// 에서도 동작) ---------- */
  function sha256(str) {
    function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }
    var K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
      0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
      0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
      0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
      0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
      0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
      0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
      0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
    var bytes;
    try { bytes = Array.prototype.slice.call(new TextEncoder().encode(str)); }
    catch (e) {
      bytes = [];
      for (var ci = 0; ci < str.length; ci++) {
        var c = str.charCodeAt(ci);
        if (c < 0x80) bytes.push(c);
        else if (c < 0x800) bytes.push(0xc0 | (c >> 6), 0x80 | (c & 63));
        else bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      }
    }
    var ml = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    // 64-bit big-endian length
    bytes.push(0, 0, 0, 0, (ml >>> 24) & 255, (ml >>> 16) & 255, (ml >>> 8) & 255, ml & 255);
    var H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    var w = new Array(64);
    for (var off = 0; off < bytes.length; off += 64) {
      for (var i = 0; i < 16; i++) {
        w[i] = ((bytes[off + i * 4] << 24) | (bytes[off + i * 4 + 1] << 16) | (bytes[off + i * 4 + 2] << 8) | bytes[off + i * 4 + 3]) >>> 0;
      }
      for (var j = 16; j < 64; j++) {
        var s0 = rotr(w[j - 15], 7) ^ rotr(w[j - 15], 18) ^ (w[j - 15] >>> 3);
        var s1 = rotr(w[j - 2], 17) ^ rotr(w[j - 2], 19) ^ (w[j - 2] >>> 10);
        w[j] = (w[j - 16] + s0 + w[j - 7] + s1) >>> 0;
      }
      var a = H[0], b = H[1], c2 = H[2], d = H[3], e = H[4], f = H[5], g2 = H[6], h = H[7];
      for (var k = 0; k < 64; k++) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var ch = (e & f) ^ (~e & g2);
        var t1 = (h + S1 + ch + K[k] + w[k]) >>> 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var maj = (a & b) ^ (a & c2) ^ (b & c2);
        var t2 = (S0 + maj) >>> 0;
        h = g2; g2 = f; f = e; e = (d + t1) >>> 0; d = c2; c2 = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c2) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g2) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    var out = '';
    for (var n = 0; n < 8; n++) out += ('00000000' + H[n].toString(16)).slice(-8);
    return out;
  }

  /* ---------- 날짜 유틸 ---------- */
  function dayStr(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function addDays(d, n) { var x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }
  function yesterdayStr() { return dayStr(addDays(new Date(), -1)); }
  function shortDay(s) { return s ? s.slice(5).replace('-', '/') : ''; }
  function fmtTime(ts) {
    var d = new Date(ts);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }
  function vid() {
    var s = '';
    for (var i = 0; i < 16; i++) s += Math.floor(Math.random() * 16).toString(16);
    return s;
  }

  var KEY = 'cw_state_v1';
  var META = window.CW_META;
  var LEVEL_STEPS = 4; // 레벨당 문제 수 기준? (아래 경험치 표 사용)
  function xpForLevel(l) { return 100 * (l - 1) * l / 2; } // L1:0, L2:100, L3:300, L4:600, L5:1000 ...
  function levelFromXp(xp) {
    var l = 1;
    while (xpForLevel(l + 1) <= xp && l < 99) l++;
    return l;
  }
  function rankFromLevel(l) {
    var r = META.RANKS[0];
    for (var i = 0; i < META.RANKS.length; i++) if (l >= META.RANKS[i].min) r = META.RANKS[i];
    return r;
  }

  function defaults() {
    return {
      v: 1,
      xp: 0, coins: 150, streak: 0, lastDay: null,
      today: { date: dayStr(), solved: 0, correct: 0, xp: 0, maxCombo: 0 },
      progress: {},          // 'u-l' -> { stars, best, clears }
      bosses: {},            // unit -> { cleared:true, best:100 }
      wrong: {},             // id -> { type, at, count }
      shop: {
        titles: ['t_default'], auras: ['a_default'],
        title: 't_default', aura: 'a_default'
      },
      inv: { i_hint: 0, i_shield: 0, i_freeze: 0 },
      best: { speedrun: 0, ox: 0, examBest: 0, examHistory: [] },
      history: {},           // day -> { solved, correct, acc, xp, maxCombo }
      stats: {
        solved: 0, correct: 0,
        bySubject: { 1: { solved: 0, correct: 0 }, 2: { solved: 0, correct: 0 } },
        byMode: {}
      },
      localEvents: [],       // 최근 로컬 활동(관리자 오프라인용)
      visitor: vid(),
      visits: 0,
      // ---- v1.0.2 ----
      clientId: vid(),       // 실시간 온라인/원격 명령용 익명 클라이언트 ID
      nickname: '',          // 첫 실행 필수 닉네임 (1~12자)
      level: null,           // 수준 체크 결과: 'beginner' | 'mid' | 'pro' | null
      levelCheckDone: false, // 수준 체크 완료(또는 건너뛰기) 여부
      adminExempt: true,     // 관리자 세션에서는 내 활동을 서버 통계에서 제외 (기본 ON)
      unlockedAll: false,    // 관리자 unlock_all 명령 적용 여부
      appliedCmds: [],       // 이미 적용한 원격 명령 id (중복 적용 방지)
      lastSolvedDate: null,  // 마지막으로 문제를 푼 날(YYYY-MM-DD, Asia/Seoul) — 23시 알림 판단용
      reminderEnabled: true, // 매일 23시 연속 학습 알림 (기본 ON)
      friendCode: ''         // 서버가 발급한 6자리 친구 코드
    };
  }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return defaults();
      var s = JSON.parse(raw);
      var d = defaults();
      // shallow-merge with defaults for forward compatibility
      var out = Object.assign({}, d, s);
      out.today = Object.assign({}, d.today, s.today || {});
      out.shop = Object.assign({}, d.shop, s.shop || {});
      out.inv = Object.assign({}, d.inv, s.inv || {});
      out.best = Object.assign({}, d.best, s.best || {});
      out.stats = Object.assign({}, d.stats, s.stats || {});
      out.stats.bySubject = Object.assign({ 1: { solved: 0, correct: 0 }, 2: { solved: 0, correct: 0 } }, (s.stats || {}).bySubject || {});
      if (!out.visitor) out.visitor = vid();
      if (!out.clientId) out.clientId = vid();
      if (!Array.isArray(out.appliedCmds)) out.appliedCmds = [];
      if (typeof out.friendCode !== 'string') out.friendCode = '';
      return out;
    } catch (e) { return defaults(); }
  }

  var state = load();
  var listeners = [];
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }
  function emit() { save(); listeners.forEach(function (fn) { try { fn(); } catch (e) {} }); }
  function subscribe(fn) { listeners.push(fn); }

  /* 날짜가 바뀌면 오늘 기록 초기화 */
  function ensureToday() {
    var t = dayStr();
    if (state.today.date !== t) {
      state.today = { date: t, solved: 0, correct: 0, xp: 0, maxCombo: 0 };
      save();
    }
    return state.today;
  }
  function ensureHistory(day) {
    if (!state.history[day]) state.history[day] = { solved: 0, correct: 0, acc: 0, xp: 0, maxCombo: 0 };
    return state.history[day];
  }

  /* ---------- 로컬/서버 이벤트 (관리자 대시보드) ---------- */
  // 웹(http/https)은 같은 출처 상대 경로, APK(file:// + CWAndroid 브리지)는 절대 HTTPS 경로.
  // 브리지 없는 file:// (예: PC에서 파일 직접 열기)는 완전 오프라인으로 동작한다.
  var API_BASE = (typeof location !== 'undefined' && location.protocol.indexOf('http') === 0)
    ? '/comhwal'
    : ((typeof window !== 'undefined' && window.CWAndroid) ? 'https://ji1313.pythonanywhere.com/comhwal' : '');
  var EVT_META = META;
  function logLocal(payload) {
    var ev = Object.assign({ ts: Date.now() }, payload);
    state.localEvents.unshift(ev);
    if (state.localEvents.length > 250) state.localEvents.length = 250;
  }
  function adminSessionOn() {
    try { return sessionStorage.getItem('cw_admin') === '1' || localStorage.getItem('cw_admin_device') === '1'; } catch (e) { return false; }
  }
  /** 관리자 본인 활동 통계 제외: 관리자 세션이고 토글(기본 ON)이 켜져 있을 때 */
  function isAdminExempt() { return state.adminExempt !== false && adminSessionOn(); }
  function sendServer(payload) {
    if (!API_BASE) return;
    if (isAdminExempt()) return;   // 관리자 테스트 활동은 서버 통계에 보내지 않음
    try {
      var body = JSON.stringify(Object.assign({ v: state.visitor, admin_exempt: false }, payload));
      fetch(API_BASE + '/api/event', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true
      }).catch(function () {});
    } catch (e) {}
  }
  function track(payload) {
    logLocal(payload);
    sendServer(payload);
    save();
  }
  function trackVisit() {
    state.visits = (state.visits || 0) + 1;
    track({ type: 'visit' });
    emit();
  }

  /* ---------- XP / 코인 / 스트릭 ---------- */
  function addXp(n) {
    if (!n) return { leveledUp: false, oldLevel: levelFromXp(state.xp), newLevel: levelFromXp(state.xp), goalJustReached: false };
    ensureToday();
    var oldLevel = levelFromXp(state.xp);
    var wasGoal = ensureToday().xp >= META.DAILY_GOAL;
    state.xp += n;
    var t = ensureToday();
    t.xp += n;
    var h = ensureHistory(t.date);
    h.xp = t.xp;
    h.maxCombo = Math.max(h.maxCombo || 0, t.maxCombo || 0);
    // streak
    var today = dayStr();
    if (state.lastDay !== today) {
      if (state.lastDay === yesterdayStr()) state.streak = (state.streak || 0) + 1;
      else state.streak = 1;
      state.lastDay = today;
    }
    var newLevel = levelFromXp(state.xp);
    var nowGoal = t.xp >= META.DAILY_GOAL;
    emit();
    return { leveledUp: newLevel > oldLevel, oldLevel: oldLevel, newLevel: newLevel, goalJustReached: !wasGoal && nowGoal };
  }
  function addCoins(n) { state.coins = Math.max(0, (state.coins || 0) + n); save(); return state.coins; }
  function spendCoins(n) {
    if (state.coins < n) return false;
    state.coins -= n; save(); return true;
  }
  function effectiveStreak() {
    var today = dayStr();
    if (state.lastDay === today || state.lastDay === yesterdayStr()) return state.streak || 0;
    return 0;
  }
  function dailyProgress() {
    var t = ensureToday();
    return { xp: t.xp, goal: META.DAILY_GOAL, pct: Math.min(100, Math.round(t.xp / META.DAILY_GOAL * 100)) };
  }

  /* ---------- 문제 풀이 기록 ---------- */
  function qkey(type, id) { return type + ':' + id; }
  function recordAnswer(opts) {
    // opts: { type:'w'|'f'|'ox', item, mode, correct, combo }
    var type = opts.type, item = opts.item, correct = !!opts.correct, mode = opts.mode || 'lesson';
    var t = ensureToday();
    var h = ensureHistory(t.date);
    var subject = item.s || (type === 'ox' && item.u <= 3 ? 1 : (item.u <= 3 ? 1 : 2));
    t.solved += 1; h.solved += 1;
    state.stats.solved += 1;
    if (correct) { t.correct += 1; h.correct += 1; state.stats.correct += 1; }
    h.acc = h.solved ? Math.round(h.correct / h.solved * 100) : 0;
    if (item.s) {
      var bs = state.stats.bySubject[item.s] || (state.stats.bySubject[item.s] = { solved: 0, correct: 0 });
      bs.solved += 1; if (correct) bs.correct += 1;
    }
    state.stats.byMode[mode] = (state.stats.byMode[mode] || 0) + 1;
    if (opts.combo) t.maxCombo = Math.max(t.maxCombo || 0, opts.combo);
    h.maxCombo = Math.max(h.maxCombo || 0, t.maxCombo || 0);

    var key = qkey(type, item.id);
    var had = !!state.wrong[key];
    var graduated = false;
    if (correct) {
      // 오답노트 졸업은 '오답노트 다시 풀기(review)'에서 맞혔을 때만! (레슨 내 재도전은 기록 유지)
      if (had && mode === 'review') { delete state.wrong[key]; graduated = true; }
    } else {
      var w = state.wrong[key] || { type: type, at: 0, count: 0 };
      w.type = type; w.at = Date.now(); w.count = (w.count || 0) + 1;
      state.wrong[key] = w;
    }
    state.lastSolvedDate = kstTodayStr();
    pushNativePrefs();
    logLocal({
      type: 'question_answer', mode: mode, subject: subject, correct: correct,
      question_id: item.id, qtype: type
    });
    sendServer({
      type: 'question_answer', mode: mode, subject: item.s || null, correct: correct,
      question_id: item.id, qtype: type
    });
    save();
    return { graduated: graduated };
  }
  function trackEvent(payload) {
    track(payload);
  }
  function wrongList() {
    var out = [];
    Object.keys(state.wrong).forEach(function (k) {
      var w = state.wrong[k];
      out.push({ key: k, type: w.type, id: k.slice(k.indexOf(':') + 1), at: w.at, count: w.count || 1 });
    });
    out.sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
    return out;
  }
  function removeWrong(key) { delete state.wrong[key]; emit(); }

  /* ---------- 학습 진행 ---------- */
  function lessonKey(u, l) { return u + '-' + l; }
  function lessonState(u, l) { return state.progress[lessonKey(u, l)] || null; }
  function isLessonDone(u, l) { var p = lessonState(u, l); return !!(p && p.clears > 0); }
  function completeLesson(u, l, stars, accuracy) {
    var k = lessonKey(u, l);
    var p = state.progress[k] || { stars: 0, best: 0, clears: 0 };
    p.clears += 1;
    p.stars = Math.max(p.stars || 0, stars);
    p.best = Math.max(p.best || 0, accuracy);
    state.progress[k] = p;
    save();
    return p;
  }
  function isUnitUnlocked(u) {
    // v1.0.2: '앞으로 먼저 나가서 풀기' — 모든 유닛을 자유롭게 도전할 수 있어요.
    // (완료 여부·별점은 progress/bosses 에 그대로 기록되어 진행 상황은 정직하게 표시)
    return u >= 1 && u <= 6;
  }
  function unitLessonsDone(u) {
    var n = 0; for (var l = 1; l <= 5; l++) if (isLessonDone(u, l)) n++;
    return n;
  }
  function isBossUnlocked(u) { return u >= 1 && u <= 6; }   // v1.0.2: 보스도 자유 도전 (완료 기록은 별도)
  function nextLesson(u) {
    for (var l = 1; l <= 5; l++) if (!isLessonDone(u, l)) return l;
    return null;
  }
  /** 홈 경로에서 "지금 도전할 레슨" 하나: {u,l} 또는 {boss:u} 또는 null */
  function currentTarget() {
    for (var u = 1; u <= 6; u++) {
      if (!isUnitUnlocked(u)) break;
      var l = nextLesson(u);
      if (l) return { u: u, l: l };
      if (!(state.bosses[u] && state.bosses[u].cleared)) return { u: u, boss: true };
    }
    return null;
  }
  function completeBoss(u, accuracy) {
    var b = state.bosses[u] || { cleared: false, best: 0 };
    b.cleared = true; b.best = Math.max(b.best || 0, accuracy || 0);
    state.bosses[u] = b;
    save();
    return b;
  }

  /* ---------- 상점 ---------- */
  function ownsTitle(id) { return state.shop.titles.indexOf(id) >= 0; }
  function ownsAura(id) { return state.shop.auras.indexOf(id) >= 0; }
  function buyTitle(id) {
    var it = META.TITLES.filter(function (x) { return x.id === id; })[0];
    if (!it || ownsTitle(id)) return false;
    if (!spendCoins(it.price)) return false;
    state.shop.titles.push(id); emit(); return true;
  }
  function buyAura(id) {
    var it = META.AURAS.filter(function (x) { return x.id === id; })[0];
    if (!it || ownsAura(id)) return false;
    if (!spendCoins(it.price)) return false;
    state.shop.auras.push(id); emit(); return true;
  }
  function equipTitle(id) { if (!ownsTitle(id)) return false; state.shop.title = id; emit(); return true; }
  function equipAura(id) {
    if (!ownsAura(id)) return false;
    state.shop.aura = id; emit();
    try { document.body.setAttribute('data-aura', id); } catch (e) {}
    return true;
  }
  function buyItem(id) {
    var it = META.ITEMS.filter(function (x) { return x.id === id; })[0];
    if (!it) return false;
    if (!spendCoins(it.price)) return false;
    state.inv[id] = (state.inv[id] || 0) + 1; emit(); return true;
  }
  function useItem(id) {
    if (!state.inv[id] || state.inv[id] <= 0) return false;
    state.inv[id] -= 1; save(); return true;
  }

  /* ---------- 어제 vs 오늘 비교 ---------- */
  function getTodayCompare() {
    var t = ensureToday();
    var y = state.history[yesterdayStr()];
    var accToday = t.solved ? Math.round(t.correct / t.solved * 100) : 0;
    var accYest = (y && y.solved) ? Math.round(y.correct / y.solved * 100) : null;
    var diff = accYest === null ? null : accToday - accYest;
    var headline, cls;
    if (accYest === null) { headline = '오늘 첫 기록! 🌟'; cls = 'first'; }
    else if (diff > 0) { headline = '📈 어제보다 정답률 +' + diff + '% ↑'; cls = 'up'; }
    else if (diff < 0) { headline = '어제보다 정답률 ' + diff + '% — 오늘은 반격 모드! 💪'; cls = 'down'; }
    else { headline = '어제와 같은 정답률 ' + accToday + '%! 🎯'; cls = 'up'; }
    return {
      headline: headline, cls: cls, diff: diff,
      accToday: accToday, accYest: accYest,
      solvedToday: t.solved, solvedYest: y ? y.solved : 0,
      xpToday: t.xp, maxCombo: t.maxCombo || 0, goal: META.DAILY_GOAL
    };
  }

  /* ---------- 최근 7일 기록 ---------- */
  function last7Days() {
    var arr = [];
    for (var i = 6; i >= 0; i--) {
      var ds = dayStr(addDays(new Date(), -i));
      var h = state.history[ds] || null;
      arr.push({ day: ds, label: shortDay(ds), solved: h ? h.solved : 0, acc: h ? h.acc : null, xp: h ? h.xp : 0 });
    }
    return arr;
  }

  /* ---------- v1.0.2: 프로필(닉네임·수준)·관리자 제외·원격 명령 ---------- */
  function cleanNick(raw) {
    return String(raw === undefined || raw === null ? '' : raw).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim();
  }
  function nicknameValid(raw) {
    var s = cleanNick(raw);
    var len = Array.from ? Array.from(s).length : s.length;
    return len >= 1 && len <= 12 ? s : null;
  }
  function setNickname(raw) {
    var s = nicknameValid(raw);
    if (!s) return null;
    state.nickname = s; save(); emit(); return s;
  }
  function setLevelResult(level) {
    state.level = level || null; state.levelCheckDone = true; save(); emit();
    return state.level;
  }
  function skipLevelCheck() { state.levelCheckDone = true; save(); emit(); }
  function setAdminExempt(on) { state.adminExempt = !!on; save(); emit(); }
  function setAdminDevice(on) {
    try { if (on) localStorage.setItem('cw_admin_device', '1'); else localStorage.removeItem('cw_admin_device'); } catch (e) {}
  }
  function setUnlockedAll() { state.unlockedAll = true; save(); }

  var presence = { mode: 'home', subject: null, detail: '경로 지도' };
  function setPresence(p) { if (p) presence = Object.assign({}, presence, p); }
  function getPresence() { return presence; }
  function markCommandApplied(id) {
    state.appliedCmds = (state.appliedCmds || []).concat([id]).slice(-40);
    save();
  }
  function hasAppliedCommand(id) { return (state.appliedCmds || []).indexOf(id) >= 0; }

  function syncNow(extra) {
    if (!API_BASE) return Promise.resolve(null);
    var solved = state.stats.solved || 0, correct = state.stats.correct || 0;
    var body = {
      client_id: state.clientId,
      nickname: state.nickname || '',
      admin_exempt: isAdminExempt(),
      mode: presence.mode, subject: presence.subject || null, detail: presence.detail || '',
      accuracy: solved ? Math.round(correct / solved * 100) : 0,
      streak: effectiveStreak(), xp: state.xp || 0, coins: state.coins || 0, solved: solved,
      level: state.level || null, visits: state.visits || 0,
      last_solved_day: state.lastSolvedDate || null,
      today_solved: (function () { try { return ensureToday().solved || 0; } catch (e) { return 0; } })()
    };
    var applied = (extra && extra.applied && extra.applied.length) ? extra.applied : (state.appliedCmds || []);
    if (applied.length) body.applied = applied.slice(-20);
    return fetch(API_BASE + '/api/sync', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: true
    }).then(function (r) {
      if (r.status === 409) {
        // v1.0.3: 다른 사람이 쓰는 닉네임 → {ok:false, error:'nickname_taken'} 로 돌려 앱이 새 닉네임을 안내
        return r.json().catch(function () { return {}; }).then(function (j) {
          return Object.assign({ ok: false, error: 'nickname_taken', message: '이미 사용 중인 닉네임이에요!' }, j || {}, { _status: 409 });
        });
      }
      if (!r.ok) throw new Error('http ' + r.status);
      return r.json();
    });
  }
  /** v1.0.3: 닉네임 중복 확인 (GET /api/nickname-check). 네트워크 실패·오프라인은 reject. */
  function checkNickname(nick, opts) {
    if (!API_BASE) return Promise.reject(new Error('offline'));
    var ctrl = null, to = 0;
    try {
      if (typeof AbortController !== 'undefined') {
        ctrl = new AbortController();
        to = setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, (opts && opts.timeoutMs) || 4000);
      }
    } catch (e) { ctrl = null; }
    var url = API_BASE + '/api/nickname-check?nickname=' + encodeURIComponent(nick) +
      '&client_id=' + encodeURIComponent(state.clientId || '');
    if (isAdminExempt()) url += '&admin_exempt=1';
    var o = { cache: 'no-store', headers: { 'Accept': 'application/json' } };
    if (ctrl) o.signal = ctrl.signal;
    return fetch(url, o).then(function (r) {
      if (to) clearTimeout(to);
      if (!r.ok) throw new Error('http ' + r.status);
      return r.json();
    }, function (e) { if (to) clearTimeout(to); throw e; });
  }
  function adminHeaders() { return { 'X-Admin-Password': META.ADMIN_PWD_HASH, 'Content-Type': 'application/json' }; }
  function sendAdminCommand(clientId, type, args) {
    if (!API_BASE) return Promise.reject(new Error('offline'));
    return fetch(API_BASE + '/api/admin/command', {
      method: 'POST', headers: adminHeaders(),
      body: JSON.stringify({ client_id: clientId, type: type, args: args || {} })
    }).then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); });
  }

  /* ---------- v1.0.2: Asia/Seoul 날짜 · 연속일 · 23시 알림 기본 설정 ---------- */
  function kstTodayStr() {
    try {
      var parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
      var m = {};
      parts.forEach(function (p) { m[p.type] = p.value; });
      if (m.year && m.month && m.day) return m.year + '-' + m.month + '-' + m.day;
    } catch (e) {}
    return dayStr();
  }
  function kstYesterdayStr() {
    try {
      var y = new Date(Date.now() - 86400000);
      var parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(y);
      var m = {};
      parts.forEach(function (p) { m[p.type] = p.value; });
      if (m.year && m.month && m.day) return m.year + '-' + m.month + '-' + m.day;
    } catch (e) {}
    return yesterdayStr();
  }
  function pushNativePrefs() {
    try {
      if (window.CWAndroid) {
        if (typeof window.CWAndroid.setLastSolvedDate === 'function') window.CWAndroid.setLastSolvedDate(state.lastSolvedDate || '');
        if (typeof window.CWAndroid.setReminderEnabled === 'function') window.CWAndroid.setReminderEnabled(state.reminderEnabled !== false);
      }
    } catch (e) {}
  }
  function setReminderEnabled(on) {
    state.reminderEnabled = !!on; save(); emit();
    pushNativePrefs();
    if (state.reminderEnabled && window.CWAndroid && typeof window.CWAndroid.scheduleReminder === 'function') {
      try { window.CWAndroid.scheduleReminder(); } catch (e) {}
    }
    return state.reminderEnabled;
  }
  /** 관리자 set_streak: 연속일을 원하는 값으로 설정 */
  function setStreak(n) {
    n = Math.max(0, Math.min(9999, parseInt(n, 10) || 0));
    state.streak = n;
    state.lastDay = dayStr();
    save(); emit();
    return n;
  }
  /** 관리자 save_streak: 오늘(Asia/Seoul) 푼 것으로 처리해 연속 기록을 잇는다 (절대 줄이지 않음) */
  function saveStreakToday() {
    var today = kstTodayStr();
    var incremented = false, preserved = false;
    if (state.lastSolvedDate === today) {
      // 이미 오늘 푼 기록이 있으면 그대로 유지
    } else if (state.lastDay === dayStr() || state.lastDay === yesterdayStr()) {
      state.streak = (state.streak || 0) + 1; incremented = true;
    } else if ((state.streak || 0) > 0) {
      // 끊길 위기였던 연속일을 그대로 이어 준다
      preserved = true;
    } else {
      state.streak = 1; incremented = true;
    }
    state.lastDay = dayStr();
    state.lastSolvedDate = today;
    state.reminderDismissedDay = today;
    save(); emit();
    pushNativePrefs();
    return { streak: state.streak || 0, incremented: incremented, preserved: preserved };
  }

  /* ---------- v1.0.2: 👥 친구 · 🐛 버그신고 API ---------- */
  function setFriendCode(code) {
    var c = String(code || '').trim().toUpperCase();
    if (!c) return;
    if (state.friendCode !== c) { state.friendCode = c; save(); emit(); }
  }
  function friendsCacheKey() { return 'cw_friends_cache_' + (state.clientId || 'me'); }
  function cachedFriends() {
    try { var raw = localStorage.getItem(friendsCacheKey()); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  function fetchFriends() {
    if (!API_BASE) return Promise.reject(new Error('offline'));
    return fetch(API_BASE + '/api/friends?client_id=' + encodeURIComponent(state.clientId), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(function (j) {
        if (j && j.ok) {
          if (j.me && j.me.friend_code) { state.friendCode = j.me.friend_code; save(); }
          try { localStorage.setItem(friendsCacheKey(), JSON.stringify({ at: Date.now(), me: j.me || null, friends: j.friends || [] })); } catch (e) {}
        }
        return j;
      });
  }
  function postJson(path, payload) {
    if (!API_BASE) return Promise.reject(new Error('offline'));
    return fetch(API_BASE + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload || {})
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { j._status = r.status; return j; });
    });
  }
  function addFriend(query) { return postJson('/api/friends/add', { client_id: state.clientId, query: query }); }
  function removeFriend(fid) { return postJson('/api/friends/remove', { client_id: state.clientId, friend_id: fid }); }
  function cheerFriend(fid) { return postJson('/api/friends/cheer', { client_id: state.clientId, friend_id: fid }); }
  function reportBug(payload) {
    var body = Object.assign({ client_id: state.clientId, nickname: state.nickname || '' }, payload || {});
    return postJson('/api/bugreport', body);
  }
  function fetchBugs(status) {
    if (!API_BASE) return Promise.reject(new Error('offline'));
    return fetch(API_BASE + '/api/admin/bugs?status=' + encodeURIComponent(status || 'all'), { headers: { 'X-Admin-Password': META.ADMIN_PWD_HASH }, cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); });
  }
  function resolveBug(id, status) {
    if (!API_BASE) return Promise.reject(new Error('offline'));
    return fetch(API_BASE + '/api/admin/bugs/' + encodeURIComponent(id) + '/resolve', {
      method: 'POST', headers: adminHeaders(), body: JSON.stringify({ status: status || 'done' })
    }).then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); });
  }
  function resetAll(keepProfile) {
    if (keepProfile === undefined) keepProfile = true;
    var keep = {
      visitor: state.visitor, clientId: state.clientId, nickname: state.nickname,
      level: state.level, levelCheckDone: state.levelCheckDone, adminExempt: state.adminExempt,
      reminderEnabled: state.reminderEnabled, lastSolvedDate: state.lastSolvedDate
    };
    state = defaults();
    if (keepProfile) Object.assign(state, keep);
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
    emit();
  }

  function adminHash(input) { return sha256(META.ADMIN_PWD_SALT + ':' + String(input)); }
  function checkAdminPassword(input) { return adminHash(input) === META.ADMIN_PWD_HASH; }

  function fetchServerStats() {
    if (!API_BASE) return Promise.reject(new Error('offline'));
    return fetch(API_BASE + '/api/admin/stats', { headers: { 'X-Admin-Password': META.ADMIN_PWD_HASH } })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); });
  }

  function initialLetter() {}

  window.CW_STORE = {
    state: function () { return state; },
    save: save, emit: emit, subscribe: subscribe,
    ensureToday: ensureToday, ensureHistory: ensureHistory,
    dayStr: dayStr, yesterdayStr: yesterdayStr, shortDay: shortDay, fmtTime: fmtTime,
    xpForLevel: xpForLevel, levelFromXp: levelFromXp, rankFromLevel: rankFromLevel,
    addXp: addXp, addCoins: addCoins, spendCoins: spendCoins,
    effectiveStreak: effectiveStreak, dailyProgress: dailyProgress,
    trackVisit: trackVisit, track: track,
    recordAnswer: recordAnswer, wrongList: wrongList, removeWrong: removeWrong,
    lessonKey: lessonKey, lessonState: lessonState, isLessonDone: isLessonDone,
    completeLesson: completeLesson, isUnitUnlocked: isUnitUnlocked, unitLessonsDone: unitLessonsDone,
    isBossUnlocked: isBossUnlocked, nextLesson: nextLesson, currentTarget: currentTarget,
    completeBoss: completeBoss,
    ownsTitle: ownsTitle, ownsAura: ownsAura, buyTitle: buyTitle, buyAura: buyAura,
    equipTitle: equipTitle, equipAura: equipAura, buyItem: buyItem, useItem: useItem,
    getTodayCompare: getTodayCompare, last7Days: last7Days, resetAll: resetAll,
    adminHash: adminHash, checkAdminPassword: checkAdminPassword, fetchServerStats: fetchServerStats,
    sha256: sha256, API_BASE: API_BASE,
    nicknameValid: nicknameValid, setNickname: setNickname, cleanNick: cleanNick,
    setLevelResult: setLevelResult, skipLevelCheck: skipLevelCheck,
    isAdminExempt: isAdminExempt, adminSessionOn: adminSessionOn, setAdminExempt: setAdminExempt, setAdminDevice: setAdminDevice,
    setUnlockedAll: setUnlockedAll, setPresence: setPresence, getPresence: getPresence,
    syncNow: syncNow, checkNickname: checkNickname, sendAdminCommand: sendAdminCommand, markCommandApplied: markCommandApplied, hasAppliedCommand: hasAppliedCommand,
    kstTodayStr: kstTodayStr, kstYesterdayStr: kstYesterdayStr, pushNativePrefs: pushNativePrefs,
    setReminderEnabled: setReminderEnabled, setStreak: setStreak, saveStreakToday: saveStreakToday,
    setFriendCode: setFriendCode, fetchFriends: fetchFriends, cachedFriends: cachedFriends,
    addFriend: addFriend, removeFriend: removeFriend, cheerFriend: cheerFriend,
    reportBug: reportBug, fetchBugs: fetchBugs, resolveBug: resolveBug
  };
})();
