/* ============================================================
   컴활 2급 정복 — 앱 본체 (라우터 · 레슨 · 보스전 · 스피드런 · O/X · 모의고사 · 상점 · 관리자)
   ============================================================ */
(function () {
  'use strict';

  var META = window.CW_META;
  var STORE = window.CW_STORE;
  var SFX = window.CW_SFX;
  var $ = function (s, root) { return (root || document).querySelector(s); };
  var $$ = function (s, root) { return Array.prototype.slice.call((root || document).querySelectorAll(s)); };
  function h(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function shuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  /* ---------- 문제 은행 준비 ---------- */
  var WRITTEN = (window.CW_WRITTEN_1 || []).concat(window.CW_WRITTEN_2 || []);
  var FORMULAS = window.CW_FORMULAS || [];
  var OX = window.CW_OX || [];
  var BY = { w: {}, f: {}, ox: {} };
  WRITTEN.forEach(function (x) { x._t = 'w'; BY.w[x.id] = x; });
  FORMULAS.forEach(function (x) { x._t = 'f'; BY.f[x.id] = x; });
  OX.forEach(function (x) { x._t = 'ox'; BY.ox[x.id] = x; });
  var OX_LESSON = {
    1: [2, 2, 3, 4, 4, 2, 2, 5],
    2: [1, 3, 3, 3, 3, 1, 3, 3],
    3: [1, 1, 2, 2, 4, 4, 5, 5],
    4: [2, 1, 1, 2, 3, 3, 4, 4],
    5: [1, 1, 3, 3, 2, 2, 4, 4],
    6: [1, 2, 3, 1, 2, 3, 3, 1]
  };
  (function assignOxLessons() {
    var cnt = {};
    OX.forEach(function (x) {
      cnt[x.u] = (cnt[x.u] || 0) + 1;
      var map = OX_LESSON[x.u] || [1, 2, 3, 4, 5, 1, 2, 3];
      x._oxl = map[cnt[x.u] - 1] || 1;
    });
  })();
  var ALL_ITEMS = WRITTEN.concat(FORMULAS, OX);
  var ITEM_MAP = {};
  ALL_ITEMS.forEach(function (x) { ITEM_MAP[x._t + ':' + x.id] = x; });
  var LESSON_EMOJI = {
    1: ['🖥️', '🧠', '💾', '🔢', '🛠️'],
    2: ['🪟', '⚙️', '🌐', '📧', '📡'],
    3: ['🦠', '🔐', '📜', '🎨', '🤖'],
    4: ['📑', '✏️', '🖌️', '🧹', '🖨️'],
    5: ['🚨', '➕', '🔎', '🔤', '🧩'],
    6: ['📊', '🧱', '📈', '📝', '🏁']
  };
  function unitOf(u) { return META.UNITS[u - 1]; }
  function bossOfUnit(u) { return META.BOSSES.filter(function (b) { return b.unit === u; })[0]; }
  function bossById(id) { return META.BOSSES.filter(function (b) { return b.id === id; })[0]; }

  function wrap(type, item) { return { t: type, item: item }; }
  function lessonPool(u, l) {
    var pool = WRITTEN.filter(function (x) { return x.u === u && x.l === l; }).map(function (x) { return wrap('w', x); });
    pool = pool.concat(FORMULAS.filter(function (x) { return x.u === u && x.l === l; }).map(function (x) { return wrap('f', x); }));
    pool = pool.concat(OX.filter(function (x) { return x.u === u && x._oxl === l; }).map(function (x) { return wrap('ox', x); }));
    var seen = {};
    pool.forEach(function (p) { seen[p.t + ':' + p.item.id] = 1; });
    if (pool.length < 6) {
      var extra = ALL_ITEMS.filter(function (x) { return x.u === u && !seen[x._t + ':' + x.id]; }).map(function (x) { return wrap(x._t, x); });
      extra = shuffle(extra);
      while (pool.length < 6 && extra.length) pool.push(extra.pop());
    }
    return pool;
  }
  function unitPool(units) {
    return ALL_ITEMS.filter(function (x) { return units.indexOf(x.u) >= 0; }).map(function (x) { return wrap(x._t, x); });
  }
  function makeQueue(pool, n) {
    var arr = shuffle(pool);
    if (n && arr.length > n) arr = arr.slice(0, n);
    return arr.map(function (p) { return { t: p.t, item: p.item, retry: false, attempt: 0, ord: p.t === 'ox' ? null : shuffle([0, 1, 2, 3]) }; });
  }

  /* ---------- 전역 상태 ---------- */
  var route = { name: 'home', a: null, b: null };
  var session = null;       // 현재 진행 중 세션(레슨/보스/스피드런/모의고사 등)
  var timers = [];
  function later(fn, ms) { var id = setTimeout(function () { removeTimer(id); fn(); }, ms); timers.push(id); return id; }
  function interval(fn, ms) { var id = setInterval(fn, ms); timers.push(id); return id; }
  function removeTimer(id) { var i = timers.indexOf(id); if (i >= 0) timers.splice(i, 1); }
  function clearTimers() { timers.forEach(function (id) { clearTimeout(id); clearInterval(id); }); timers = []; }
  function cleanupOverlays() {
    $$('.sheet').forEach(function (e) { e.remove(); });
    $$('.sheet-backdrop').forEach(function (e) { e.remove(); });
    $$('.modal-backdrop').forEach(function (e) { e.remove(); });
    $$('.boss-overlay').forEach(function (e) { e.remove(); });
    $$('.float-layer').forEach(function (e) { e.remove(); });
    $$('.flash-good, .flash-bad').forEach(function (e) { e.remove(); });
    activeSheetContinue = null;
  }

  /* ============================================================
     confetti + floating text + toast
     ============================================================ */
  var confettiParts = [], confettiRaf = null;
  function confettiBurst(count) {
    var cv = $('#confetti');
    if (!cv) return;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = window.innerWidth * dpr; cv.height = window.innerHeight * dpr;
    var ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var colors = ['#58cc02', '#ffe066', '#38bdf8', '#ff5c8a', '#a06bff', '#ff922b', '#ffffff'];
    var W = window.innerWidth, H = window.innerHeight;
    for (var i = 0; i < (count || 140); i++) {
      confettiParts.push({
        x: W * (0.15 + Math.random() * 0.7), y: H * 0.32 + Math.random() * 40,
        vx: (Math.random() - 0.5) * 14, vy: -(6 + Math.random() * 12),
        g: 0.32 + Math.random() * 0.18, w: 6 + Math.random() * 7, h: 8 + Math.random() * 9,
        rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.4, col: pick(colors),
        life: 1, decay: 0.008 + Math.random() * 0.006, shape: Math.random() < 0.3 ? 'circle' : 'rect'
      });
    }
    if (confettiRaf) return;
    var last = performance.now();
    function frame(now) {
      var dt = Math.min(34, now - last) / 16.67; last = now;
      ctx.clearRect(0, 0, W, H);
      for (var i = confettiParts.length - 1; i >= 0; i--) {
        var p = confettiParts[i];
        p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.g * dt; p.vx *= 0.99;
        p.rot += p.vr * dt; p.life -= p.decay * dt;
        if (p.life <= 0 || p.y > H + 30) { confettiParts.splice(i, 1); continue; }
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 1.4));
        ctx.fillStyle = p.col;
        if (p.shape === 'circle') { ctx.beginPath(); ctx.arc(0, 0, p.w / 2, 0, Math.PI * 2); ctx.fill(); }
        else ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      if (confettiParts.length) confettiRaf = requestAnimationFrame(frame);
      else { confettiRaf = null; ctx.clearRect(0, 0, W, H); }
    }
    confettiRaf = requestAnimationFrame(frame);
  }

  function floatText(text, cls, x, y) {
    var layer = $('.float-layer');
    if (!layer) { layer = document.createElement('div'); layer.className = 'float-layer'; document.body.appendChild(layer); }
    var el = document.createElement('div');
    el.className = 'float-txt ' + (cls || '');
    el.textContent = text;
    el.style.left = (x === undefined ? window.innerWidth / 2 : x) + 'px';
    el.style.top = (y === undefined ? window.innerHeight * 0.32 : y) + 'px';
    layer.appendChild(el);
    setTimeout(function () { el.remove(); }, 1100);
  }
  function toast(msg, cls, ms) {
    var wrapEl = $('#toast-wrap');
    if (!wrapEl) { wrapEl = document.createElement('div'); wrapEl.id = 'toast-wrap'; wrapEl.className = 'toast-wrap'; document.body.appendChild(wrapEl); }
    var el = document.createElement('div');
    el.className = 'toast ' + (cls || '');
    el.innerHTML = msg;
    wrapEl.appendChild(el);
    setTimeout(function () { el.style.transition = 'opacity .3s, transform .3s'; el.style.opacity = '0'; el.style.transform = 'translateY(8px)'; }, (ms || 1900) - 300);
    setTimeout(function () { el.remove(); }, ms || 1900);
  }
  function shakeApp() {
    var app = $('#app'); if (!app) return;
    app.classList.remove('shake'); void app.offsetWidth; app.classList.add('shake');
    setTimeout(function () { app.classList.remove('shake'); }, 460);
  }
  function flashScreen(good) {
    var d = document.createElement('div');
    d.className = good ? 'flash-good' : 'flash-bad';
    document.body.appendChild(d);
    setTimeout(function () { d.remove(); }, 460);
  }
  function vibrate(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} }

  /* ============================================================
     Topbar / Tabs / Status
     ============================================================ */
  var TABS = [
    { id: 'home', label: '🏠 경로', href: '#/home' },
    { id: 'boss', label: '⚔️ 보스', href: '#/boss' },
    { id: 'speedrun', label: '⚡ 스피드런', href: '#/speedrun' },
    { id: 'ox', label: '🃏 O/X', href: '#/ox' },
    { id: 'mc4', label: '🎯 4지선다', href: '#/mc4' },
    { id: 'exam', label: '📝 모의고사', href: '#/exam' },
    { id: 'review', label: '📕 오답노트', href: '#/review' },
    { id: 'compare', label: '⚖️ 비교도감', href: '#/compare' },
    { id: 'shop', label: '🛒 상점', href: '#/shop' },
    { id: 'stats', label: '📊 통계', href: '#/stats' }
  ];

  function renderTopbar() {
    var st = STORE.state();
    var daily = STORE.dailyProgress();
    var streak = STORE.effectiveStreak();
    var muted = SFX.isMuted();
    var html =
      '<div class="topbar-inner">' +
        '<div class="brand"><div class="brand-logo">🎓</div><div class="brand-text">' +
          '<div class="brand-title">컴활 2급 <span>정복</span></div><div class="brand-sub">컴퓨터활용능력 2급 공부 게임</div>' +
        '</div></div>' +
        '<span class="pill streak" id="pill-streak" title="연속 학습일">🔥 <span id="streak-v">' + streak + '</span></span>' +
        '<span class="pill coins" id="pill-coins" title="내 코인">🪙 <span id="coins-v">' + st.coins + '</span></span>' +
        '<span class="pill xp-pill" id="pill-xp" title="오늘의 XP 목표">⚡ <span id="xp-v">' + daily.xp + '/' + daily.goal + '</span><i class="xp-fill" id="xp-fill" style="width:' + daily.pct + '%"></i></span>' +
        '<button class="icon-btn' + (muted ? ' off' : '') + '" id="btn-mute" title="' + (muted ? '소리 켜기' : '소리 끄기') + '">' + (muted ? '🔇' : '🔊') + '</button>' +
        '<button class="icon-btn" id="btn-admin" title="관리자 모드">👑</button>' +
      '</div>';
    $('#topbar').innerHTML = html;
    $('#btn-mute').addEventListener('click', function () {
      var m = SFX.toggle();
      this.textContent = m ? '🔇' : '🔊';
      this.classList.toggle('off', m);
      if (!m) SFX.play('click');
    });
    $('#btn-admin').addEventListener('click', function () { SFX.play('open'); openAdmin(); });
  }
  function updatePills(bumpCoins) {
    var st = STORE.state();
    var daily = STORE.dailyProgress();
    var s = $('#streak-v'); if (s) s.textContent = STORE.effectiveStreak();
    var c = $('#coins-v'); if (c) c.textContent = st.coins;
    var x = $('#xp-v'); if (x) x.textContent = daily.xp + '/' + daily.goal;
    var f = $('#xp-fill'); if (f) f.style.width = daily.pct + '%';
    if (bumpCoins) { var p = $('#pill-coins'); if (p) { p.classList.remove('pop'); void p.offsetWidth; p.classList.add('pop'); } }
  }
  function renderTabs() {
    var wrongCount = STORE.wrongList().length;
    $('#tabstrip').innerHTML = TABS.map(function (t) {
      var badge = (t.id === 'review' && wrongCount) ? '<span class="badge">' + wrongCount + '</span>' : '';
      return '<button class="tab' + (route.name === t.id ? ' active' : '') + '" data-tab="' + t.id + '">' + t.label + badge + '</button>';
    }).join('');
    $$('#tabstrip .tab').forEach(function (b) {
      b.addEventListener('click', function () {
        SFX.play('click');
        var id = b.getAttribute('data-tab');
        var t = TABS.filter(function (x) { return x.id === id; })[0];
        location.hash = t.href;
      });
    });
  }
  function refreshChrome() { renderTopbar(); renderTabs(); }

  /* ============================================================
     라우터
     ============================================================ */
  function parseHash() {
    var hash = (location.hash || '#/home').replace(/^#\/?/, '');
    var parts = hash.split('/').filter(Boolean);
    if (!parts.length) return { name: 'home' };
    var n = parts[0];
    if (n === 'lesson' && parts[1]) {
      var ul = parts[1].split('-');
      return { name: 'lesson', a: parseInt(ul[0], 10), b: parseInt(ul[1], 10) };
    }
    if (n === 'boss') {
      if (parts[1] === 'u' && parts[2]) return { name: 'bossBattle', a: { unit: parseInt(parts[2], 10) } };
      if (parts[1] === 's' && parts[2] !== undefined) return { name: 'bossBattle', a: { subject: parseInt(parts[2], 10) } };
      return { name: 'boss' };
    }
    if (n === 'home' || n === 'speedrun' || n === 'ox' || n === 'mc4' || n === 'exam' || n === 'review' || n === 'shop' || n === 'stats' || n === 'compare') return { name: n };
    return { name: 'home' };
  }

  function onRoute() {
    clearTimers();
    cleanupOverlays();
    session = null;
    route = parseHash();
    refreshChrome();
    var main = $('#main');
    window.scrollTo(0, 0);
    switch (route.name) {
      case 'home': viewHome(main); break;
      case 'lesson': viewLesson(main, route.a, route.b); break;
      case 'boss': viewBossPicker(main); break;
      case 'bossBattle': viewBossBattle(main, route.a); break;
      case 'speedrun': viewSpeedrun(main); break;
      case 'ox': viewOxSpeed(main); break;
      case 'mc4': viewMc4(main); break;
      case 'exam': viewExam(main); break;
      case 'review': viewReview(main); break;
      case 'shop': viewShop(main); break;
      case 'stats': viewStats(main); break;
      case 'compare': viewCompare(main); break;
      default: viewHome(main);
    }
  }
  function go(hash) { if (location.hash === hash) onRoute(); else location.hash = hash; }

  /* ============================================================
     공통 UI 조각
     ============================================================ */
  function vsOf(item) {
    if (item.vs) return item.vs;
    if (!item.o) return 'O는 "이 문장이 맞다", X는 "이 문장이 틀리다"! 문장 속 핵심 단어를 바꿔 놓은 함정에 속지 마세요.';
    return '정답과 오답의 차이를 콕 집어 기억해 두면 다음엔 절대 안 틀려요!';
  }
  function chipsFor(t, item) {
    var unit = unitOf(item.u);
    var diffCls = item.d === '기초' ? 'green' : (item.d === '함정' ? 'red' : 'blue');
    var s = '<span class="chip" style="border-color:' + unit.c1 + '66;color:' + unit.light + ';background:' + unit.c1 + '22">' + unit.icon + ' ' + h(unit.title) + '</span>';
    s += '<span class="chip ' + diffCls + '">' + h(item.d || '기초') + '</span>';
    if (t === 'f') s += '<span class="chip violet">🧮 ' + h(item.fn || '함수') + '</span>';
    if (t === 'ox') s += '<span class="chip gold">🃏 O/X</span>';
    if (t === 'w' && item.s) s += '<span class="chip">' + (item.s === 1 ? '1과목 컴퓨터 일반' : '2과목 스프레드시트') + '</span>';
    if (item.tr) s += '<span class="chip trend">🏷️ ' + h(item.tr) + '</span>';
    return s;
  }
  function gridHTML(grid) {
    if (!grid) return '';
    var head = '<tr><th class="rn"></th>' + grid.head.map(function (c) { return '<th>' + h(c) + '</th>'; }).join('') + '</tr>';
    var rows = grid.rows.map(function (row, ri) {
      var cells = grid.head.map(function (_, ci) {
        var v = row[ci] === undefined || row[ci] === null ? '' : row[ci];
        var sv = String(v);
        var cls = sv.charAt(0) === '=' ? ' class="formula"' : '';
        return '<td' + cls + '>' + h(sv) + '</td>';
      }).join('');
      return '<tr><th class="rn">' + (ri + 1) + '</th>' + cells + '</tr>';
    }).join('');
    return '<div class="grid-wrap"><div class="grid-cap">📋 미니 엑셀 표 — 셀 주소(A1, B2…)를 보고 수식을 골라요</div><table class="xl-grid">' + head + rows + '</table></div>';
  }
  function optionMono(item) {
    return (item.o || []).some(function (x) { var s = String(x).trim(); return s.charAt(0) === '=' || /^[A-Z]+\(/.test(s); });
  }
  function questionCardHTML(q, extra) {
    var item = q.item, t = q.t;
    var meta = chipsFor(t, item);
    if (extra) meta = extra + meta;
    var body = '<div class="q-meta">' + meta + '</div><div class="q-text">' + h(item.q) + '</div>';
    if (t === 'f') body += gridHTML(item.grid);
    if (t === 'ox') {
      body += '<div class="ox-btns"><button class="ox-btn o" data-ox="1" aria-label="O 맞다"><span>O<small>맞다 (← / O)</small></span></button>' +
              '<button class="ox-btn x" data-ox="0" aria-label="X 아니다"><span>X<small>아니다 (→ / X)</small></span></button></div>';
    } else {
      var mono = optionMono(item) ? ' mono' : '';
      var order = q.ord || [0, 1, 2, 3];
      body += '<div class="opts">' + order.map(function (orig, di) {
        return '<button class="opt' + mono + '" data-idx="' + di + '"><span class="key">' + (di + 1) + '</span><span class="opt-txt">' + h(item.o[orig]) + '</span></button>';
      }).join('') + '</div>';
    }
    return body;
  }

  /* ---------- 어제 vs 오늘 카드 ---------- */
  function compareCardHTML() {
    var c = STORE.getTodayCompare();
    var daily = STORE.dailyProgress();
    var yestAcc = c.accYest === null ? '기록 없음' : c.accYest + '%';
    return '<div class="vs-yesterday">' +
      '<h4>📈 어제 vs 오늘 — 나의 성장 기록</h4>' +
      '<div class="vs-main ' + c.cls + '">' + h(c.headline) + '</div>' +
      '<div class="vs-rows">' +
        '<div class="vs-cell"><span>오늘 푼 문제</span><b>' + c.solvedToday + '문항</b><small>어제 ' + c.solvedYest + '문항</small></div>' +
        '<div class="vs-cell"><span>오늘 정답률</span><b>' + c.accToday + '%</b><small>어제 ' + yestAcc + '</small></div>' +
        '<div class="vs-cell"><span>오늘 최고 콤보</span><b>🔥 x' + (c.maxCombo || 0) + '</b><small>오늘 XP ' + c.xpToday + '/' + c.goal + '</small></div>' +
      '</div>' +
      '<div class="bar green" style="margin-top:10px"><i style="width:' + daily.pct + '%"></i></div>' +
      '<div class="small muted" style="margin-top:5px;font-weight:800">오늘의 XP 목표 ' + daily.xp + ' / ' + daily.goal + ' XP · ' + (daily.pct >= 100 ? '목표 달성! 🏅' : '조금만 더!') + '</div>' +
    '</div>';
  }

  function starsHTML(n, max) {
    var s = '';
    for (var i = 0; i < (max || 3); i++) s += i < n ? '⭐' : '☆';
    return s;
  }

  /* ============================================================
     피드백 시트 (정답/오답 — 💡 일상 비유 & 암기 팁 + ⚖️ 비교)
     ============================================================ */
  var activeSheetContinue = null;
  function hideSheet() {
    $$('.sheet').forEach(function (e) { e.remove(); });
    $$('.sheet-backdrop').forEach(function (e) { e.remove(); });
    activeSheetContinue = null;
  }
  function showFeedback(o) {
    // o: { correct, type, item, pickedIdx, retry, onContinue, titleOverride, compact }
    hideSheet();
    var item = o.item, t = o.type;
    var correct = !!o.correct;
    var rightText, pickedText;
    if (t === 'ox') {
      rightText = item.a ? 'O — 맞다' : 'X — 아니다';
      pickedText = o.pickedIdx === 1 ? 'O — 맞다' : 'X — 아니다';
    } else {
      rightText = String(item.o[item.a]);
      pickedText = (o.pickedIdx >= 0 && o.pickedIdx !== undefined) ? String(item.o[o.pickedIdx]) : '';
    }
    var emoji = correct ? (o.retry ? '🔁' : pick(['🎉', '✨', '💪', '🔥', '😎'])) : '😵';
    var title = correct ? (o.retry ? '드디어 정답! 완벽 마스터! 🔁' : pick(['정답이에요! 🎉', '딩동댕! 정답! ✨', '멋져요, 정답! 🔥', '정확해요! 💪'])) : '앗, 아쉬워요!';
    if (o.titleOverride) title = o.titleOverride;

    var compareHTML = '';
    compareHTML += '<div class="mini-card analogy"><h4>💡 일상 비유 &amp; 암기 팁</h4><p>' + h(item.tip || item.ex) + '</p></div>';
    if (!correct) {
      compareHTML += '<div class="mini-card compare"><h4>⚖️ 비교 — 정답 vs 내가 고른 오답</h4>' +
        '<div class="cmp-cols">' +
          '<div class="cmp-col right"><span>✓ 정답</span>' + h(rightText) + '</div>' +
          '<div class="cmp-col picked"><span>✗ 내가 고른 답</span>' + h(pickedText) + '</div>' +
        '</div>' +
        '<p class="cmp-tip">' + h(vsOf(item)) + '</p>' +
      '</div>';
    } else {
      compareHTML += '<div class="mini-card compare"><h4>⚖️ 헷갈림 방지 비교</h4><p class="cmp-tip">' + h(vsOf(item)) + '</p></div>';
    }
    if (correct) compareHTML = '<div class="mini-cards" style="grid-template-columns:1fr">' + compareHTML + '</div>';
    else compareHTML = '<div class="mini-cards">' + compareHTML + '</div>';

    var answerLine = correct ? '' : '<div class="sheet-answer">정답은 <b>' + h(rightText) + '</b>' + (t === 'ox' ? '' : ' 이에요.') + '</div>';
    var retryLine = o.retry ? '<div class="retry-banner" style="margin-bottom:10px">🔁 아까 틀린 문제! 다시 도전!</div>' : '';

    var backdrop = document.createElement('div'); backdrop.className = 'sheet-backdrop';
    var sheet = document.createElement('div'); sheet.className = 'sheet ' + (correct ? 'good' : 'bad');
    sheet.innerHTML = '<div class="sheet-inner">' + retryLine +
      '<div class="sheet-head"><div class="sheet-emoji">' + emoji + '</div><div class="sheet-title">' + h(title) + '</div></div>' +
      answerLine +
      compareHTML +
      '<div class="sheet-ex">' + h(item.ex) + (rightText && t === 'f' ? '' : '') + '</div>' +
      '<button class="btn ' + (correct ? 'good' : 'primary') + ' wide" id="sheet-continue">계속 → <span style="opacity:.65;font-size:12px">(Enter)</span></button>' +
      '</div>';
    document.body.appendChild(backdrop);
    document.body.appendChild(sheet);
    var btn = $('#sheet-continue');
    activeSheetContinue = function () { hideSheet(); if (o.onContinue) o.onContinue(); };
    btn.addEventListener('click', function () { SFX.play('click'); if (activeSheetContinue) activeSheetContinue(); });
    try { btn.focus({ preventScroll: true }); } catch (e) {}
  }

  /* ============================================================
     레슨 / 오답 복습 공용 퀴즈 플로우
     ============================================================ */
  function buildQuizQueue(pool, count) { return makeQueue(pool, count); }

  function startQuizFlow(main, opts) {
    // opts: { mode:'lesson'|'review', u, l, queue, title, onExit, onFinish }
    var q = {
      mode: opts.mode, u: opts.u, l: opts.l,
      queue: opts.queue, idx: 0,
      answered: false, selected: null,
      combo: 0, maxCombo: 0,
      firstTotal: 0, firstCorrect: 0,
      mastered: {}, totalUnique: opts.queue.length,
      xpEarned: 0, coinsEarned: 0,
      retries: 0, wrongFirst: 0,
      done: false
    };
    session = q;
    renderQuizQuestion(main);

    function cur() { return q.queue[q.idx]; }

    function renderQuizQuestion(main) {
      if (q.idx >= q.queue.length) { finishQuiz(main); return; }
      var c = cur();
      var masteredCount = Object.keys(q.mastered).length;
      var pct = q.totalUnique ? Math.round(masteredCount / q.totalUnique * 100) : 0;
      var comboHTML = q.combo >= 2 ? '<span class="combo-badge">🔥 x' + q.combo + '</span>' : '';
      main.innerHTML =
        '<div class="quiz-shell">' +
          '<div class="quiz-top">' +
            '<button class="quiz-close" id="quiz-close" title="나가기">✕</button>' +
            '<div class="quiz-progress"><i style="width:' + pct + '%"></i></div>' +
            '<span class="quiz-count">' + masteredCount + '/' + q.totalUnique + '</span>' +
            comboHTML +
          '</div>' +
          (c.retry ? '<div class="retry-banner">🔁 아까 틀린 문제! 다시 도전!</div>' : '') +
          '<div class="q-card card" id="q-card">' + questionCardHTML(c) + '</div>' +
        '</div>';
      bindQuestionEvents(main, c, function (pickedIdx, isCorrect) { onAnswered(main, c, pickedIdx, isCorrect); });
      $('#quiz-close').addEventListener('click', function () { SFX.play('click'); if (opts.onExit) opts.onExit(); else go('#/home'); });
    }

    function onAnswered(main, c, pickedIdx, isCorrect) {
      if (q.answered) return;
      q.answered = true;
      var item = c.item;
      var wasRetry = c.retry;
      // stat/XP
      var rec = STORE.recordAnswer({ type: c.t, item: item, mode: q.mode, correct: isCorrect, combo: isCorrect ? q.combo + 1 : 0 });
      if (!wasRetry) {
        q.firstTotal += 1;
        if (isCorrect) q.firstCorrect += 1; else q.wrongFirst += 1;
      }
      var xpGain = 0;
      if (isCorrect) {
        q.combo += 1;
        q.maxCombo = Math.max(q.maxCombo, q.combo);
        xpGain = (wasRetry ? 4 : 8) + Math.min(6, Math.max(0, q.combo - 1) * 2);
        var res = STORE.addXp(xpGain);
        q.xpEarned += xpGain;
        q.mastered[c.t + ':' + item.id] = 1;
        if (res.goalJustReached) { SFX.play('levelup'); toast('🎯 오늘의 XP 목표 달성! 대단해요!', 'gold', 2600); }
        if (res.leveledUp) {
          SFX.play('levelup');
          var nr = STORE.rankFromLevel(res.newLevel);
          toast('🎉 레벨 업! Lv.' + res.newLevel + ' · ' + nr.icon + ' ' + nr.name, 'gold', 2600);
          confettiBurst(80);
        }
        if (rec.graduated) toast('🎓 오답노트에서 졸업! 이제 마스터!', 'good', 1600);
      } else {
        q.combo = 0;
        // requeue (max 3 tries per question)
        c.attempt = (c.attempt || 0) + 1;
        if (c.attempt < 3) {
          q.queue.push({ t: c.t, item: item, retry: true, attempt: c.attempt, ord: c.t === 'ox' ? null : shuffle([0, 1, 2, 3]) });
          q.totalUnique = Math.max(q.totalUnique, Object.keys(q.mastered).length + 1);
          q.retries += 1;
        }
      }
      // visual feedback on options
      var card = $('#q-card');
      if (card) card.classList.add(isCorrect ? 'hit-good' : 'hit-bad');
      paintOptions(c, pickedIdx, isCorrect);
      if (isCorrect) { SFX.play(q.combo >= 4 ? 'correctHigh' : 'correct'); flashScreen(true); vibrate(12); }
      else { SFX.play('wrong'); flashScreen(false); vibrate([20, 30, 20]); }
      if (xpGain) floatText('+' + xpGain + ' XP', 'green', window.innerWidth / 2, Math.max(120, window.innerHeight * 0.28));
      updatePills(false);
      renderTabs();
      showFeedback({
        correct: isCorrect, type: c.t, item: item, pickedIdx: pickedIdx, retry: wasRetry,
        onContinue: function () { q.idx += 1; q.answered = false; q.selected = null; renderQuizQuestion(main); }
      });
    }

    function paintOptions(c, pickedIdx, isCorrect) {
      if (c.t === 'ox') {
        $$('.ox-btn', main).forEach(function (b) {
          var v = b.getAttribute('data-ox') === '1';
          b.disabled = true;
          var isRight = v === c.item.a;
          var isPicked = (v === true && pickedIdx === 1) || (v === false && pickedIdx === 0);
          if (isRight) b.classList.add('correct-pick');
          else if (isPicked) b.classList.add('wrong-pick');
          else b.classList.add('dim');
        });
      } else {
        $$('.opt', main).forEach(function (b) {
          var dIdx = parseInt(b.getAttribute('data-idx'), 10);
          var oIdx = c.ord ? c.ord[dIdx] : dIdx;
          b.disabled = true;
          if (oIdx === c.item.a) b.classList.add('correct');
          else if (oIdx === pickedIdx) b.classList.add('wrong');
          else b.classList.add('dim');
        });
      }
    }

    function finishQuiz(main) {
      if (q.done) return;
      q.done = true;
      var firstTotal = Math.max(1, q.firstTotal);
      var accuracy = Math.round(q.firstCorrect / firstTotal * 100);
      var stars = q.wrongFirst === 0 ? 3 : (q.wrongFirst === 1 ? 2 : 1);
      var bonusXp = stars === 3 ? 15 : 8;
      STORE.addXp(bonusXp); q.xpEarned += bonusXp;
      var coins = q.mode === 'lesson' ? (12 + stars * 5) : (q.mode === 'mc4' ? (10 + stars * 5 + Math.floor(q.firstTotal / 10) * 2) : (6 + stars * 2));
      STORE.addCoins(coins); q.coinsEarned += coins;
      updatePills(true); renderTabs();
      if (q.mode === 'mc4') {
        var mc4Subj = { all: '전체 혼합', s1: '1과목 컴퓨터 일반', s2: '2과목 스프레드시트 일반', fn: '실기 함수 4지선다' }[opts.subjectKey] || '4지선다';
        var mc4SubjNum = opts.subjectKey === 's1' ? 1 : (opts.subjectKey === 's2' ? 2 : null);
        var mc4Perfect = q.firstTotal > 0 && q.firstCorrect === q.firstTotal;
        var mc4Streak = STORE.effectiveStreak();
        STORE.track({ type: 'mc4_complete', mode: 'mc4', subject: mc4SubjNum, accuracy: accuracy, total: q.firstTotal, combo: q.maxCombo });
        SFX.play('victory');
        confettiBurst(150);
        main.innerHTML =
          '<div class="quiz-shell">' +
            '<div class="win-card" style="max-width:520px;margin:0 auto">' +
              '<div class="win-trophy">' + (mc4Perfect ? '🏆' : '🎯') + '</div>' +
              '<div class="win-title">' + (mc4Perfect ? '만점! 4지선다 완벽 클리어! 🎉' : '4지선다 완료!') + '</div>' +
              '<div class="win-sub">' + h(mc4Subj) + ' · ' + q.firstTotal + '문항 · 첫 시도 정답률 ' + accuracy + '%</div>' +
              '<div style="font-size:30px;letter-spacing:2px;margin:4px 0 6px">' + starsHTML(stars) + '</div>' +
              '<div class="small muted" style="font-weight:800;margin-bottom:4px">정답 ' + q.firstCorrect + ' / ' + q.firstTotal + ' · 다시 도전 ' + q.retries + '회</div>' +
              '<div class="reward-row">' +
                '<span class="reward">⚡ +' + q.xpEarned + ' XP</span>' +
                '<span class="reward gold">🪙 +' + q.coinsEarned + '</span>' +
                '<span class="reward">🔥 최고 콤보 x' + q.maxCombo + '</span>' +
                '<span class="reward">🔥 연속 ' + mc4Streak + '일</span>' +
              '</div>' +
              compareCardHTML() +
              '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px">' +
                '<button class="btn primary" id="btn-mc4-again" style="flex:1">같은 조건으로 한 번 더! 🚀</button>' +
                '<button class="btn ghost" id="btn-mc4-change" style="flex:1">조건 바꾸기 🎯</button>' +
                '<button class="btn ghost" id="btn-home" style="flex:1">🏠 경로로</button>' +
              '</div>' +
            '</div>' +
          '</div>';
        var bm4again = $('#btn-mc4-again');
        if (bm4again) bm4again.addEventListener('click', function () { SFX.play('click'); if (opts.onRestart) opts.onRestart(); else go('#/mc4'); });
        var bm4change = $('#btn-mc4-change');
        if (bm4change) bm4change.addEventListener('click', function () { SFX.play('click'); go('#/mc4'); });
        $('#btn-home').addEventListener('click', function () { SFX.play('click'); go('#/home'); });
        session = null;
        return;
      }
      if (q.mode === 'lesson') {
        STORE.completeLesson(q.u, q.l, stars, accuracy);
        STORE.track({ type: 'lesson_complete', u: q.u, l: q.l, stars: stars, accuracy: accuracy });
      }
      SFX.play('victory');
      confettiBurst(150);
      var nextInfo = nextAfterLesson(q.u, q.l);
      main.innerHTML =
        '<div class="quiz-shell">' +
          '<div class="win-card" style="max-width:520px;margin:0 auto">' +
            '<div class="win-trophy">' + (q.mode === 'lesson' ? '🏆' : '📕') + '</div>' +
            '<div class="win-title">' + (q.mode === 'lesson' ? '레슨 클리어!' : '오답 복습 완료!') + '</div>' +
            '<div class="win-sub">' + (q.mode === 'lesson' ? ('Unit ' + q.u + ' · ' + unitOf(q.u).lessons[q.l - 1]) : '틀렸던 문제를 다시 정복했어요') + '</div>' +
            '<div style="font-size:30px;letter-spacing:2px;margin:4px 0 6px">' + starsHTML(stars) + '</div>' +
            '<div class="small muted" style="font-weight:800;margin-bottom:4px">첫 시도 정답률 ' + accuracy + '% · 다시 도전 ' + q.retries + '회</div>' +
            '<div class="reward-row">' +
              '<span class="reward">⚡ +' + q.xpEarned + ' XP</span>' +
              '<span class="reward gold">🪙 +' + q.coinsEarned + '</span>' +
              '<span class="reward">🔥 최고 콤보 x' + q.maxCombo + '</span>' +
            '</div>' +
            compareCardHTML() +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px">' +
              (nextInfo ? '<button class="btn primary" id="btn-next" style="flex:1">' + nextInfo.label + ' →</button>' : '') +
              '<button class="btn ghost" id="btn-home" style="flex:1">🏠 경로로</button>' +
            '</div>' +
          '</div>' +
        '</div>';
      var bn = $('#btn-next');
      if (bn) bn.addEventListener('click', function () { SFX.play('click'); go(nextInfo.href); });
      $('#btn-home').addEventListener('click', function () { SFX.play('click'); go('#/home'); });
      session = null;
    }

    function nextAfterLesson(u, l) {
      if (q.mode !== 'lesson') return null;
      if (l < 5) return { label: '다음 레슨', href: '#/lesson/' + u + '-' + (l + 1) };
      if (l === 5) {
        var boss = bossOfUnit(u);
        if (boss) return { label: '유닛 보스 도전', href: '#/boss/u/' + u };
      }
      if (u < 6) return { label: 'Unit ' + (u + 1) + ' 시작', href: '#/lesson/' + (u + 1) + '-1' };
      return null;
    }
  }

  /* ---------- 문제 이벤트 바인딩 (레슨/OX 공용) ---------- */
  function bindQuestionEvents(root, c, cb) {
    if (c.t === 'ox') {
      $$('.ox-btn', root).forEach(function (b) {
        b.addEventListener('click', function () {
          if (session && session.answered) return;
          var picked = b.getAttribute('data-ox') === '1' ? 1 : 0; // 1 = O, 0 = X
          var isCorrect = (picked === 1) === !!c.item.a;
          cb(picked, isCorrect);
        });
      });
    } else {
      $$('.opt', root).forEach(function (b) {
        b.addEventListener('click', function () {
          if (session && session.answered) return;
          var dIdx = parseInt(b.getAttribute('data-idx'), 10);
          var oIdx = c.ord ? c.ord[dIdx] : dIdx;
          cb(oIdx, oIdx === c.item.a);
        });
      });
    }
  }

  /* ============================================================
     홈 — 두올링고식 구불구불 경로 지도
     ============================================================ */
  function viewHome(main) {
    var st = STORE.state();
    var lvl = STORE.levelFromXp(st.xp);
    var rank = STORE.rankFromLevel(lvl);
    var titleObj = META.TITLES.filter(function (t) { return t.id === st.shop.title; })[0];
    var nextLvlXp = STORE.xpForLevel(lvl + 1);
    var prevLvlXp = STORE.xpForLevel(lvl);
    var lvlPct = Math.round((st.xp - prevLvlXp) / Math.max(1, nextLvlXp - prevLvlXp) * 100);
    var daily = STORE.dailyProgress();
    var streak = STORE.effectiveStreak();
    var target = STORE.currentTarget();

    var html = '';
    html += '<div class="card hero">' +
      '<div class="hero-left">' +
        '<div class="avatar">' + rank.icon + '</div>' +
        '<div><div class="hero-name">예준님의 컴활 2급 정복 ' + (titleObj && titleObj.id !== 't_default' ? '<span class="hero-title-chip">' + h(titleObj.name) + '</span>' : '') + '</div>' +
        '<div class="hero-rank">Lv.' + lvl + ' · ' + rank.icon + ' ' + rank.name + ' · 🔥 ' + streak + '일 연속</div></div>' +
      '</div>' +
      '<div class="hero-right">' +
        '<div class="lvl-row"><span>레벨 진행도</span><span>' + st.xp + ' / ' + nextLvlXp + ' XP</span></div>' +
        '<div class="bar"><i style="width:' + clamp(lvlPct, 0, 100) + '%"></i></div>' +
        '<div class="daily-row"><span>⚡ 오늘의 XP 목표</span><span>' + daily.xp + ' / ' + daily.goal + ' XP</span></div>' +
        '<div class="bar green"><i style="width:' + daily.pct + '%"></i></div>' +
      '</div>' +
    '</div>';

    if (target) {
      var tl = target.boss ? ('Unit ' + target.u + ' 보스 ' + bossOfUnit(target.u).name) : ('Unit ' + target.u + ' · ' + unitOf(target.u).lessons[target.l - 1]);
      html += '<div class="card" style="padding:12px 16px;margin-bottom:14px;display:flex;align-items:center;gap:10px;flex-wrap:wrap">' +
        '<span class="chip gold">📍 지금 도전할 곳</span><span style="font-weight:900;font-size:14.5px;flex:1">' + h(tl) + '</span>' +
        '<button class="btn primary sm" id="btn-continue">' + (target.boss ? '보스 도전 ⚔️' : '이어서 하기 ▶') + '</button></div>';
    } else {
      html += '<div class="card" style="padding:12px 16px;margin-bottom:14px;display:flex;align-items:center;gap:10px;flex-wrap:wrap">' +
        '<span class="chip gold">🏆 전체 유닛 클리어!</span><span style="font-weight:900;font-size:14.5px;flex:1">컴활 2급 마스터! 모의고사로 실전 감각을 유지해요!</span>' +
        '<button class="btn primary sm" id="btn-continue">모의고사 보기 📝</button></div>';
    }

    META.UNITS.forEach(function (unit) {
      var unlocked = STORE.isUnitUnlocked(unit.id);
      var done = STORE.unitLessonsDone(unit.id);
      var boss = bossOfUnit(unit.id);
      var bossCleared = st.bosses[unit.id] && st.bosses[unit.id].cleared;
      var bossUnlocked = STORE.isBossUnlocked(unit.id);
      var nodes = [];
      for (var l = 1; l <= 5; l++) {
        var ls = STORE.lessonState(unit.id, l);
        var isDone = !!(ls && ls.clears > 0);
        var isCurrent = unlocked && !isDone && STORE.nextLesson(unit.id) === l;
        var isLocked = !unlocked || (!isDone && !isCurrent);
        nodes.push({ type: 'lesson', l: l, done: isDone, current: isCurrent, locked: isLocked, stars: ls ? ls.stars : 0, emoji: LESSON_EMOJI[unit.id][l - 1], label: unit.lessons[l - 1] });
      }
      var bossCurrent = unlocked && done === 5 && !bossCleared;
      nodes.push({ type: 'boss', done: bossCleared, current: bossCurrent, locked: !bossUnlocked, emoji: boss.badge, label: boss.name, sub: '유닛 보스' });

      var offsets = [0, 8, 0, -8, 0, 8];
      var rowH = 132, H = nodes.length * rowH;
      var pathD = '';
      nodes.forEach(function (n, i) {
        var x = 50 + offsets[i], y = i * rowH + 58;
        if (i === 0) pathD += 'M ' + x + ' ' + y;
        else {
          var px = 50 + offsets[i - 1], py = (i - 1) * rowH + 58;
          var my = (py + y) / 2;
          pathD += ' C ' + px + ' ' + my + ', ' + x + ' ' + my + ', ' + x + ' ' + y;
        }
      });

      html += '<section class="unit' + (unlocked ? '' : ' unit-locked-overlay') + '" style="--uc1:' + unit.c1 + ';--uc2:' + unit.c2 + '">' +
        '<div class="unit-banner">' +
          '<div class="unit-icon">' + unit.icon + '</div>' +
          '<div class="unit-info"><div class="unit-kicker">UNIT ' + unit.id + (unlocked ? '' : ' · 🔒 이전 유닛 보스 클리어 필요') + '</div>' +
            '<div class="unit-title">' + h(unit.title) + '</div><div class="unit-sub">' + h(unit.sub) + '</div></div>' +
          '<div class="unit-prog"><span>' + done + '/5 레슨</span><div class="mini-bar"><i style="width:' + (done / 5 * 100) + '%"></i></div><span>' + (bossCleared ? '👑 보스 클리어' : '보스 대기') + '</span></div>' +
        '</div>' +
        '<div class="path" style="height:' + H + 'px">' +
          '<svg class="path-svg" viewBox="0 0 100 ' + H + '" preserveAspectRatio="none"><path d="' + pathD + '" vector-effect="non-scaling-stroke"/></svg>' +
          nodes.map(function (n, i) {
            var x = 50 + offsets[i];
            var cls = 'node' + (n.type === 'boss' ? ' boss' : '') + (n.done ? ' done' : '') + (n.current ? ' current' : '') + (n.locked ? ' locked' : '');
            var colorStyle = '';
            if (!n.done && !n.locked) colorStyle = ' style="--nc1:' + unit.c1 + ';--nc2:' + unit.c2 + ';--nshadow:' + unit.c2 + '"';
            else if (n.locked) colorStyle = '';
            var icon = n.locked ? '🔒' : n.emoji;
            var tag = n.current ? '<span class="node-tag">' + (n.type === 'boss' ? '보스 도전!' : '시작!') + '</span>' : '';
            var stars = '';
            if (n.type === 'lesson' && n.stars) stars = '<span class="node-stars">' + starsHTML(n.stars) + '</span>';
            if (n.type === 'boss' && n.done) stars = '<span class="node-stars">👑 클리어</span>';
            var attrs = n.type === 'boss' ? 'data-node="boss" data-u="' + unit.id + '"' : 'data-node="lesson" data-u="' + unit.id + '" data-l="' + n.l + '"';
            return '<div class="node-row' + (n.type === 'boss' ? ' boss-row' : '') + '" style="position:absolute;top:' + (i * rowH) + 'px;left:calc(' + x + '% - 50%);width:100%;height:' + rowH + 'px;justify-content:flex-start">' +
              '<button class="' + cls + '" ' + attrs + colorStyle + ' aria-label="' + h(n.label) + '">' + tag + '<span class="node-emoji">' + icon + '</span>' + stars + '</button>' +
              '<div class="node-label">' + (n.type === 'boss' ? '👑 ' : ((i + 1) + '. ')) + h(n.label) + (n.sub ? '<small>' + h(n.sub) + '</small>' : '') + '</div>' +
            '</div>';
          }).join('') +
        '</div>' +
      '</section>';
    });

    html += '<div class="card" style="padding:12px 16px;margin-top:4px;font-size:12px;color:var(--txt-2);line-height:1.6;font-weight:700">' +
      '<b style="color:var(--txt)">📌 2027~2029 출제기준 반영</b><br>· ' + h(META.EXAM_RULES.written) + '<br>· ' + h(META.EXAM_RULES.practical) + '<br>· ' + h(META.EXAM_RULES.revision) + '</div>';

    main.innerHTML = html;

    var bc = $('#btn-continue');
    if (bc) bc.addEventListener('click', function () {
      SFX.play('click');
      if (target) go(target.boss ? '#/boss/u/' + target.u : '#/lesson/' + target.u + '-' + target.l);
      else go('#/exam');
    });
    $$('.node', main).forEach(function (b) {
      b.addEventListener('click', function () {
        var u = parseInt(b.getAttribute('data-u'), 10);
        if (b.classList.contains('locked')) {
          SFX.play('wrong');
          toast(b.getAttribute('data-node') === 'boss' ? '🔒 이 유닛의 5개 레슨을 먼저 클리어하면 보스가 열려요!' : '🔒 이전 유닛 보스를 클리어하면 열려요!', 'bad', 2200);
          return;
        }
        SFX.play('open');
        if (b.getAttribute('data-node') === 'boss') go('#/boss/u/' + u);
        else go('#/lesson/' + u + '-' + b.getAttribute('data-l'));
      });
    });

    // 현재 노드가 화면 아래에 있을 때만 부드럽게 스크롤 (첫 화면의 히어로는 그대로 보이게)
    var curNode = $('.node.current', main);
    if (curNode) {
      later(function () {
        try {
          var nr = curNode.getBoundingClientRect();
          if (nr.top > window.innerHeight * 0.72 || nr.bottom < 120) curNode.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } catch (e) {}
      }, 250);
    }
  }

  /* ============================================================
     레슨 시작
     ============================================================ */
  function viewLesson(main, u, l) {
    if (!u || !l || u < 1 || u > 6 || l < 1 || l > 5) { go('#/home'); return; }
    if (!STORE.isUnitUnlocked(u)) {
      toast('🔒 이전 유닛 보스를 먼저 클리어해 주세요!', 'bad', 2200);
      go('#/home'); return;
    }
    var pool = lessonPool(u, l);
    var queue = buildQuizQueue(pool, 6);
    startQuizFlow(main, {
      mode: 'lesson', u: u, l: l, queue: queue,
      onExit: function () { go('#/home'); }
    });
  }

  /* ============================================================
     보스 픽커
     ============================================================ */
  function viewBossPicker(main) {
    var st = STORE.state();
    var html = '<div class="section-title">⚔️ 보스 퀴즈 배틀</div>' +
      '<div class="card" style="padding:14px 16px;margin-bottom:14px;display:flex;gap:8px;flex-wrap:wrap;align-items:center">' +
        '<span style="font-weight:900;font-size:14px">⚡ 과목별 랜덤 보스 도전:</span>' +
        '<button class="btn primary sm" data-bs="1">🖥️ 컴퓨터 일반</button>' +
        '<button class="btn primary sm" data-bs="2">📊 스프레드시트 일반</button>' +
        '<button class="btn primary sm" data-bs="0">🎲 전체 혼합</button>' +
      '</div>' +
      '<div class="small muted" style="margin-bottom:10px;font-weight:700">보스를 쓰러뜨릴 때마다 콤보가 오르고, 3콤보마다 💥 CRITICAL HIT! · 하트 없이 무한 재도전 가능!</div>' +
      '<div class="boss-grid">';
    META.BOSSES.forEach(function (b) {
      var unit = unitOf(b.unit);
      var cleared = st.bosses[b.unit] && st.bosses[b.unit].cleared;
      var unlocked = STORE.isBossUnlocked(b.unit);
      html += '<button class="boss-card" data-boss="' + b.unit + '" style="border-color:' + unit.c1 + '55">' +
        (cleared ? '<span class="cleared-mark">👑</span>' : '') +
        '<div class="bc-emoji">' + b.badge + '</div>' +
        '<h4>' + h(b.name) + '</h4><p>' + h(b.epithet) + ' · Unit ' + b.unit + ' ' + h(unit.title) + '</p>' +
        '<div class="bc-meta"><span class="chip" style="border-color:' + unit.c1 + '66;color:' + unit.light + ';background:' + unit.c1 + '22">' + unit.icon + ' Unit ' + b.unit + '</span>' +
        (cleared ? '<span class="chip green">👑 클리어</span>' : (unlocked ? '<span class="chip gold">도전 가능</span>' : '<span class="chip red">🔒 레슨 5개 먼저</span>')) +
        '</div>' +
        '<div class="small muted" style="margin-top:8px;font-weight:700">“' + h(b.quote) + '”</div>' +
      '</button>';
    });
    html += '</div>';
    main.innerHTML = html;
    $$('[data-bs]', main).forEach(function (b) {
      b.addEventListener('click', function () { SFX.play('whoosh'); go('#/boss/s/' + b.getAttribute('data-bs')); });
    });
    $$('[data-boss]', main).forEach(function (b) {
      b.addEventListener('click', function () {
        var u = parseInt(b.getAttribute('data-boss'), 10);
        if (!STORE.isBossUnlocked(u)) {
          SFX.play('wrong');
          toast('🔒 Unit ' + u + '의 레슨 5개를 먼저 클리어하면 보스가 열려요! (경로 탭에서 도전)', 'bad', 2400);
          return;
        }
        SFX.play('whoosh'); go('#/boss/u/' + u);
      });
    });
  }

  /* ============================================================
     보스 배틀
     ============================================================ */
  function bossSVG(id) {
    // 6종 커스텀 SVG 보스 (표정·장식·애니메이션 클래스 포함)
    var common = 'viewBox="0 0 260 220" class="boss-svg" xmlns="http://www.w3.org/2000/svg"';
    if (id === 'b1') { // 블루스크린 킹
      return '<svg ' + common + '><defs><linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4dabf7"/><stop offset="1" stop-color="#1971c2"/></linearGradient></defs>' +
        '<g class="float-slow"><rect x="34" y="52" width="192" height="128" rx="16" fill="#1c3f7a" stroke="#a5d8ff" stroke-width="4"/>' +
        '<rect x="46" y="64" width="168" height="104" rx="8" fill="url(#g1)"/>' +
        '<text x="130" y="104" text-anchor="middle" font-size="42" font-weight="900" fill="#fff" font-family="Arial">:(</text>' +
        '<text x="130" y="128" text-anchor="middle" font-size="11" font-weight="700" fill="#d0ebff" font-family="Arial">0x000000FF</text>' +
        '<text x="130" y="146" text-anchor="middle" font-size="10" fill="#d0ebff" font-family="Arial">당신의 PC에 문제가 발생했습니다</text>' +
        '<rect x="104" y="180" width="52" height="14" rx="5" fill="#74c0fc"/><rect x="122" y="166" width="16" height="16" fill="#a5d8ff"/>' +
        // 왕관
        '<path d="M86 52 L96 22 L116 40 L130 12 L144 40 L164 22 L174 52 Z" fill="#ffd43b" stroke="#f59f00" stroke-width="3" stroke-linejoin="round"/>' +
        '<circle cx="130" cy="30" r="4" fill="#ff6b6b"/><circle cx="104" cy="36" r="3" fill="#74c0fc"/><circle cx="156" cy="36" r="3" fill="#74c0fc"/>' +
        // 얼굴(화난 눈)
        '<g class="eye"><ellipse cx="94" cy="88" rx="9" ry="11" fill="#fff"/><circle cx="96" cy="90" r="4.5" fill="#0b1220"/></g>' +
        '<g class="eye"><ellipse cx="166" cy="88" rx="9" ry="11" fill="#fff"/><circle cx="164" cy="90" r="4.5" fill="#0b1220"/></g>' +
        '<path d="M80 78 L106 86 M180 78 L154 86" stroke="#0b1220" stroke-width="4" stroke-linecap="round"/>' +
        '</g></svg>';
    }
    if (id === 'b2') { // 와이파이 도깨비
      return '<svg ' + common + '><defs><linearGradient id="g2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#63e6be"/><stop offset="1" stop-color="#0ca678"/></linearGradient></defs>' +
        '<g class="float-slow">' +
        '<path d="M62 190 Q44 130 66 86 Q84 40 130 38 Q176 40 194 86 Q216 130 198 190 Q170 168 130 178 Q90 168 62 190 Z" fill="url(#g2)" stroke="#c3fae8" stroke-width="4"/>' +
        '<path d="M100 38 L86 14 M130 34 L130 8 M160 38 L174 14" stroke="#63e6be" stroke-width="5" stroke-linecap="round"/>' +
        '<circle cx="86" cy="14" r="6" fill="#ffe066"/><circle cx="130" cy="8" r="6" fill="#ff8787"/><circle cx="174" cy="14" r="6" fill="#74c0fc"/>' +
        // 와이파이 신호 문양
        '<path d="M98 82 Q130 58 162 82" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".85"/>' +
        '<path d="M110 98 Q130 82 150 98" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".85"/>' +
        '<circle cx="130" cy="112" r="6" fill="#fff" opacity=".9"/>' +
        '<g class="eye"><ellipse cx="100" cy="132" rx="10" ry="12" fill="#fff"/><circle cx="102" cy="134" r="5" fill="#0b1220"/></g>' +
        '<g class="eye"><ellipse cx="160" cy="132" rx="10" ry="12" fill="#fff"/><circle cx="158" cy="134" r="5" fill="#0b1220"/></g>' +
        '<path d="M104 158 Q130 172 156 158" fill="none" stroke="#0b1220" stroke-width="5" stroke-linecap="round"/>' +
        '<text x="130" y="200" text-anchor="middle" font-size="11" font-weight="900" fill="#c3fae8" font-family="Arial">신호 1칸 · 분노 100%</text>' +
        '</g></svg>';
    }
    if (id === 'b3') { // 트로이 목마 기사
      return '<svg ' + common + '><defs><linearGradient id="g3" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d4a373"/><stop offset="1" stop-color="#8c5a2b"/></linearGradient></defs>' +
        '<g class="float-slow">' +
        // 몸통(나무 말)
        '<path d="M70 180 L70 112 Q74 70 104 62 L108 40 L124 58 Q164 54 184 92 L196 112 L186 180 Z" fill="url(#g3)" stroke="#f2d7b6" stroke-width="4" stroke-linejoin="round"/>' +
        // 목 판자
        '<path d="M90 112 L100 178 M116 92 L122 178 M144 84 L148 176 M170 100 L170 178" stroke="#6b4226" stroke-width="3" opacity=".6"/>' +
        '<rect x="104" y="40" width="24" height="26" rx="6" fill="#d4a373" stroke="#f2d7b6" stroke-width="3"/>' +
        '<circle cx="112" cy="48" r="3" fill="#fff"/><circle cx="120" cy="48" r="3" fill="#fff"/><circle cx="113" cy="49" r="1.6" fill="#0b1220"/><circle cx="121" cy="49" r="1.6" fill="#0b1220"/>' +
        // 기사 투구
        '<path d="M116 34 Q140 14 164 34 L168 60 Q140 74 112 60 Z" fill="#adb5bd" stroke="#f1f3f5" stroke-width="3"/>' +
        '<rect x="120" y="42" width="40" height="6" rx="3" fill="#0b1220"/><rect x="129" y="42" width="6" height="14" fill="#0b1220"/>' +
        '<path d="M140 20 Q150 4 164 12" stroke="#ff6b6b" stroke-width="6" fill="none" stroke-linecap="round" class="fire"/>' +
        // 얼굴(웃는 눈 + 이빨)
        '<g class="eye"><circle cx="104" cy="104" r="10" fill="#fff"/><circle cx="100" cy="106" r="4.5" fill="#0b1220"/></g>' +
        '<g class="eye"><circle cx="160" cy="102" r="10" fill="#fff"/><circle cx="156" cy="104" r="4.5" fill="#0b1220"/></g>' +
        '<path d="M96 132 Q130 160 164 130 Z" fill="#3b1d0a" stroke="#f2d7b6" stroke-width="3"/>' +
        '<path d="M108 136 L112 146 L116 136 L126 138 L130 148 L134 138 L144 136 L148 146 L152 134" fill="#fff"/>' +
        // 방패
        '<path d="M186 118 L226 110 L226 150 Q210 176 190 166 Z" fill="#4dabf7" stroke="#d0ebff" stroke-width="3"/>' +
        '<text x="207" y="148" text-anchor="middle" font-size="16" font-weight="900" fill="#fff" font-family="Arial">?</text>' +
        '</g></svg>';
    }
    if (id === 'b4') { // #REF! 유령
      return '<svg ' + common + '><defs><linearGradient id="g4" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9ecef"/><stop offset="1" stop-color="#9775fa"/></linearGradient></defs>' +
        '<g class="float-slow">' +
        '<path d="M66 186 L66 96 Q66 40 130 36 Q194 40 194 96 L194 186 L172 162 L152 186 L130 162 L108 186 L88 162 Z" fill="url(#g4)" stroke="#f3f0ff" stroke-width="4" stroke-linejoin="round" opacity=".95"/>' +
        '<text x="130" y="84" text-anchor="middle" font-size="25" font-weight="900" fill="#5f3dc4" font-family="Arial">#REF!</text>' +
        '<g class="eye"><ellipse cx="102" cy="112" rx="11" ry="14" fill="#fff"/><circle cx="104" cy="114" r="5.5" fill="#3b1d6e"/></g>' +
        '<g class="eye"><ellipse cx="158" cy="112" rx="11" ry="14" fill="#fff"/><circle cx="156" cy="114" r="5.5" fill="#3b1d6e"/></g>' +
        '<ellipse cx="130" cy="146" rx="13" ry="16" fill="#3b1d6e"/>' +
        '<path d="M86 128 Q92 138 98 128 M162 128 Q168 138 174 128" stroke="#9775fa" stroke-width="3" fill="none" opacity=".7"/>' +
        '<text x="208" y="60" font-size="16" class="fire">👻</text>' +
        '</g></svg>';
    }
    if (id === 'b5') { // VLOOKUP 드래곤
      return '<svg ' + common + '><defs><linearGradient id="g5" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff8787"/><stop offset="1" stop-color="#c92a2a"/></linearGradient></defs>' +
        '<g class="float-slow">' +
        // 날개
        '<path d="M74 116 Q24 62 18 108 Q34 104 44 124 Q56 112 74 140 Z" fill="#e03131" stroke="#ffc9c9" stroke-width="3"/>' +
        '<path d="M186 116 Q236 62 242 108 Q226 104 216 124 Q204 112 186 140 Z" fill="#e03131" stroke="#ffc9c9" stroke-width="3"/>' +
        // 몸
        '<path d="M64 190 Q56 122 96 92 Q130 68 168 94 Q204 122 194 190 Z" fill="url(#g5)" stroke="#ffc9c9" stroke-width="4"/>' +
        // 뿔
        '<path d="M96 74 L84 38 L110 60 M164 74 L176 38 L150 60" fill="#ffe066" stroke="#f59f00" stroke-width="2"/>' +
        // 얼굴
        '<g class="eye"><ellipse cx="104" cy="110" rx="13" ry="15" fill="#fff"/><ellipse cx="106" cy="112" rx="5.5" ry="9" fill="#0b1220"/></g>' +
        '<g class="eye"><ellipse cx="156" cy="110" rx="13" ry="15" fill="#fff"/><ellipse cx="154" cy="112" rx="5.5" ry="9" fill="#0b1220"/></g>' +
        '<path d="M88 96 L118 104 M172 96 L142 104" stroke="#5c0f0f" stroke-width="4" stroke-linecap="round"/>' +
        // 콧구멍 + 불꽃
        '<ellipse cx="120" cy="138" rx="5" ry="4" fill="#5c0f0f"/><ellipse cx="140" cy="138" rx="5" ry="4" fill="#5c0f0f"/>' +
        '<path d="M118 150 Q130 186 148 154 Q136 164 130 150 Q124 162 118 150 Z" fill="#ffd43b" class="fire" stroke="#ff922b" stroke-width="2"/>' +
        '<text x="130" y="206" text-anchor="middle" font-size="11" font-weight="900" fill="#ffe3e3" font-family="Arial">VLOOKUP( … , FALSE )</text>' +
        '</g></svg>';
    }
    // b6 피벗테이블 골렘
    return '<svg ' + common + '><defs><linearGradient id="g6" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#94a3b8"/><stop offset="1" stop-color="#475569"/></linearGradient></defs>' +
      '<g class="float-slow">' +
      // 돌몸 (표 블록)
      '<rect x="56" y="92" width="148" height="106" rx="14" fill="url(#g6)" stroke="#e2e8f0" stroke-width="4"/>' +
      '<path d="M56 128 H204 M56 162 H204 M104 92 V198 M152 92 V198" stroke="#334155" stroke-width="3" opacity=".7"/>' +
      '<text x="80" y="116" text-anchor="middle" font-size="13" font-weight="900" fill="#f8fafc" font-family="Arial">행</text>' +
      '<text x="128" y="116" text-anchor="middle" font-size="13" font-weight="900" fill="#f8fafc" font-family="Arial">열</text>' +
      '<text x="178" y="116" text-anchor="middle" font-size="13" font-weight="900" fill="#f8fafc" font-family="Arial">값</text>' +
      '<text x="80" y="150" text-anchor="middle" font-size="13" font-weight="900" fill="#fde047" font-family="Arial">Σ</text>' +
      '<text x="128" y="150" text-anchor="middle" font-size="13" font-weight="900" fill="#fde047" font-family="Arial">∑</text>' +
      '<text x="178" y="150" text-anchor="middle" font-size="13" font-weight="900" fill="#fde047" font-family="Arial">Σ</text>' +
      // 머리
      '<rect x="84" y="34" width="92" height="62" rx="14" fill="#64748b" stroke="#e2e8f0" stroke-width="4"/>' +
      '<g class="eye"><circle cx="110" cy="62" r="9" fill="#fde047"/><circle cx="112" cy="64" r="4" fill="#0b1220"/></g>' +
      '<g class="eye"><circle cx="150" cy="62" r="9" fill="#fde047"/><circle cx="148" cy="64" r="4" fill="#0b1220"/></g>' +
      '<path d="M108 82 H152" stroke="#1e293b" stroke-width="5" stroke-linecap="round"/>' +
      '<path d="M84 48 L70 30 M176 48 L190 30" stroke="#94a3b8" stroke-width="6" stroke-linecap="round"/>' +
      // 팔
      '<rect x="24" y="120" width="34" height="58" rx="12" fill="#64748b" stroke="#e2e8f0" stroke-width="4"/>' +
      '<rect x="202" y="120" width="34" height="58" rx="12" fill="#64748b" stroke="#e2e8f0" stroke-width="4"/>' +
      '</g></svg>';
  }

  function viewBossBattle(main, cfg) {
    var unit, boss, units, title;
    if (cfg.unit) {
      unit = cfg.unit; boss = bossOfUnit(unit); units = [unit];
      title = 'Unit ' + unit + ' 보스';
    } else {
      var subj = cfg.subject;
      units = subj === 1 ? [1, 2, 3] : (subj === 2 ? [4, 5, 6] : [1, 2, 3, 4, 5, 6]);
      var bpool = META.BOSSES.filter(function (b) { return units.indexOf(b.unit) >= 0; });
      boss = pick(bpool);
      title = subj === 1 ? '컴퓨터 일반 랜덤 보스' : (subj === 2 ? '스프레드시트 일반 랜덤 보스' : '전체 혼합 랜덤 보스');
    }
    var pool = unitPool(units);
    var queue = makeQueue(pool, 12);
    var B = {
      boss: boss, units: units, queue: queue, idx: 0, answered: false, selected: null,
      bossHp: 100, playerHp: 100, combo: 0, maxCombo: 0,
      firstTotal: 0, firstCorrect: 0, totalCorrect: 0, retries: 0,
      xpEarned: 0, over: false, taunt: boss.taunts[0], hurtCount: 0, shieldUsed: 0
    };
    session = B;
    renderBossQuestion();

    function cur() { return B.queue[B.idx]; }
    function bossPhase() { return B.bossHp > 66 ? 0 : (B.bossHp > 33 ? 1 : 2); }

    function renderBossQuestion() {
      if (B.idx >= B.queue.length) { if (!B.over) judgeByHp(); return; }
      var c = cur();
      var comboHot = B.combo >= 2 ? ' hot' : '';
      main.innerHTML =
        '<div class="boss-shell">' +
          '<div class="boss-top">' +
            '<button class="quiz-close" id="boss-close">✕</button>' +
            '<span class="chip">' + h(title) + '</span>' +
            '<span class="combo-meter' + comboHot + '" id="combo-meter">🔥 콤보 <span class="cm-x">x' + B.combo + '</span></span>' +
            '<span style="flex:1"></span>' +
            '<span class="chip ' + (B.playerHp > 50 ? 'green' : (B.playerHp > 25 ? 'gold' : 'red')) + '">💚 내 HP ' + Math.max(0, B.playerHp) + '%</span>' +
          '</div>' +
          '<div class="boss-stage" id="boss-stage">' +
            '<div class="boss-name-tag">' + boss.badge + ' ' + h(boss.name) + ' <small>' + h(boss.epithet) + '</small></div>' +
            '<div class="bubble" id="boss-bubble">' + h(B.taunt) + '</div>' +
            bossSVG(boss.id) +
          '</div>' +
          '<div class="boss-hp-wrap">' +
            '<div class="hp-row"><span>' + boss.badge + ' ' + h(boss.name) + ' HP</span><span>' + Math.max(0, Math.round(B.bossHp)) + ' / 100</span></div>' +
            '<div class="hp-bar"><i id="boss-hp-fill" style="width:' + Math.max(0, B.bossHp) + '%"></i></div>' +
            '<div class="hp-row" style="margin-top:8px"><span>💚 내 전투 HP</span><span>' + Math.max(0, B.playerHp) + ' / 100</span></div>' +
            '<div class="hp-bar php"><i id="player-hp-fill" style="width:' + Math.max(0, B.playerHp) + '%"></i></div>' +
          '</div>' +
          (c.retry ? '<div class="retry-banner">🔁 아까 틀린 문제! 다시 도전!</div>' : '') +
          '<div class="q-card card" id="q-card">' + questionCardHTML(c) + '</div>' +
          '<div class="small muted" style="text-align:center;margin-top:10px;font-weight:700">정답 = 보스에게 데미지! 3콤보마다 💥 CRITICAL! · 오답 = 내 HP −25 (🛡️ 오답 방패가 있으면 자동 방어)</div>' +
        '</div>';
      bindQuestionEvents(main, c, function (picked, isCorrect) { onBossAnswer(c, picked, isCorrect); });
      $('#boss-close').addEventListener('click', function () { SFX.play('click'); confirmExit(); });
    }

    function confirmExit() {
      openConfirm('보스전에서 나갈까요?', '지금 나가면 전투 기록은 사라져요. 언제든 다시 도전할 수 있어요!', '나가기', function () { go('#/boss'); });
    }

    function setBubble(text) { var b = $('#boss-bubble'); if (b) { b.textContent = text; b.style.animation = 'none'; void b.offsetWidth; b.style.animation = ''; } }

    function onBossAnswer(c, picked, isCorrect) {
      if (B.answered) return;
      B.answered = true;
      var item = c.item, wasRetry = c.retry;
      var rec = STORE.recordAnswer({ type: c.t, item: item, mode: 'boss', correct: isCorrect, combo: isCorrect ? B.combo + 1 : 0 });
      if (!wasRetry) { B.firstTotal++; if (isCorrect) B.firstCorrect++; }
      var stage = $('#boss-stage');
      var xpGain = 0;
      if (isCorrect) {
        B.combo++; B.maxCombo = Math.max(B.maxCombo, B.combo); B.totalCorrect++;
        var crit = B.combo % 3 === 0;
        var dmg = crit ? 34 : 22;
        B.bossHp = Math.max(0, B.bossHp - dmg);
        B.hurtCount++;
        xpGain = 10 + Math.min(8, B.combo * 2);
        var res = STORE.addXp(xpGain); B.xpEarned += xpGain;
        if (res.goalJustReached) { SFX.play('levelup'); toast('🎯 오늘의 XP 목표 달성!', 'gold', 2400); }
        if (res.leveledUp) { SFX.play('levelup'); toast('🎉 레벨 업! Lv.' + res.newLevel, 'gold', 2400); confettiBurst(80); }
        if (rec.graduated) toast('🎓 오답노트 졸업!', 'good', 1500);
        // animations
        if (stage) { stage.classList.add('hurt', 'flash-hit'); }
        shakeApp(); vibrate(crit ? [30, 20, 40] : 18);
        SFX.play(crit ? 'crit' : 'attack'); SFX.play('bossHurt');
        flashScreen(true);
        var bx = window.innerWidth / 2, by = Math.max(140, window.innerHeight * 0.3);
        floatText('-' + dmg, crit ? 'gold' : 'green', bx, by);
        if (crit) { floatText('CRITICAL HIT! 💥', 'gold', bx, by - 44); confettiBurst(36); }
        if (B.combo >= 2) floatText('🔥 COMBO x' + B.combo, '', bx + 4, by + 46);
        var hpFill = $('#boss-hp-fill'); if (hpFill) { hpFill.style.width = B.bossHp + '%'; hpFill.classList.add('flash'); }
        var combEl = $('#combo-meter'); if (combEl) { combEl.classList.add('hot'); $('.cm-x', combEl).textContent = 'x' + B.combo; }
        setBubble(pick(boss.hitLines));
        $$('.opt, .ox-btn', main).forEach(function (b) { b.disabled = true; });
        paintBossOptions(c, picked, true);
        if (B.bossHp <= 0) {
          if (stage) stage.classList.add('defeated');
          SFX.play('bossDie');
          later(function () { victory(); }, 900);
          // show feedback quickly so user can read; allow continue after overlay anyway
          hideSheet();
          return;
        }
      } else {
        B.combo = 0;
        if (STORE.state().inv.i_shield > 0) {
          STORE.useItem('i_shield');
          B.shieldUsed++;
          SFX.play('shield');
          toast('🛡️ 오답 방패 발동! HP 피해를 막았어요!', 'gold', 2200);
          setBubble('어… 방패에 막혔다?! 제법인데!');
        } else {
          B.playerHp = Math.max(0, B.playerHp - 25);
          SFX.play('wrong'); vibrate([30, 40, 30]);
          shakeApp();
          if (stage) { stage.classList.add('shake'); }
          flashScreen(false);
          setBubble(pick(boss.taunts));
          var pFill = $('#player-hp-fill'); if (pFill) pFill.style.width = B.playerHp + '%';
        }
        // requeue missed
        c.attempt = (c.attempt || 0) + 1;
        if (c.attempt < 2) { B.queue.push({ t: c.t, item: item, retry: true, attempt: c.attempt, ord: c.t === 'ox' ? null : shuffle([0, 1, 2, 3]) }); B.retries++; }
        $$('.opt, .ox-btn', main).forEach(function (b) { b.disabled = true; });
        paintBossOptions(c, picked, false);
        if (B.playerHp <= 0) {
          B.over = true;
          SFX.play('defeat');
          later(function () { defeat(); }, 700);
          return;
        }
      }
      if (xpGain) floatText('+' + xpGain + ' XP', 'green', window.innerWidth / 2, window.innerHeight * 0.62);
      updatePills(false); renderTabs();
      // top combo meter update even on wrong
      var cm = $('#combo-meter'); if (cm) { cm.classList.remove('hot'); $('.cm-x', cm).textContent = 'x' + B.combo; }
      // show feedback sheet; for victory we skip and show overlay (auto), for normal show sheet
      if (B.bossHp > 0) {
        showFeedback({
          correct: isCorrect, type: c.t, item: item, pickedIdx: picked, retry: wasRetry,
          onContinue: function () {
            B.idx += 1; B.answered = false; B.selected = null;
            renderBossQuestion();
          }
        });
      }
    }

    function paintBossOptions(c, pickedIdx, isCorrect) {
      var root = main;
      if (c.t === 'ox') {
        $$('.ox-btn', root).forEach(function (b) {
          var v = b.getAttribute('data-ox') === '1';
          b.disabled = true;
          var isRight = v === c.item.a;
          var isPicked = (v === true && pickedIdx === 1) || (v === false && pickedIdx === 0);
          if (isRight) b.classList.add('correct-pick');
          else if (isPicked) b.classList.add('wrong-pick');
          else b.classList.add('dim');
        });
      } else {
        $$('.opt', root).forEach(function (b) {
          var dIdx = parseInt(b.getAttribute('data-idx'), 10);
          var oIdx = c.ord ? c.ord[dIdx] : dIdx;
          b.disabled = true;
          if (oIdx === c.item.a) b.classList.add('correct');
          else if (oIdx === pickedIdx) b.classList.add('wrong');
          else b.classList.add('dim');
        });
      }
    }

    function judgeByHp() {
      if (B.over) return;
      if (B.playerHp > B.bossHp) victory(); else { B.over = true; defeat(); }
    }

    function victory() {
      if (B.over) return;
      B.over = true;
      hideSheet();
      var accuracy = B.firstTotal ? Math.round(B.firstCorrect / B.firstTotal * 100) : 0;
      var bonusXp = 45; STORE.addXp(bonusXp); B.xpEarned += bonusXp;
      var coins = 40 + Math.min(30, B.maxCombo * 3); STORE.addCoins(coins);
      if (B.boss.unit) STORE.completeBoss(B.boss.unit, accuracy);
      STORE.track({ type: 'boss_clear', unit: B.boss.unit, boss: B.boss.id, combo: B.maxCombo, accuracy: accuracy, turns: B.firstTotal });
      updatePills(true); renderTabs();
      confettiBurst(220);
      later(function () { confettiBurst(120); }, 500);
      SFX.play('victory');
      var c = STORE.getTodayCompare();
      var ov = document.createElement('div'); ov.className = 'boss-overlay';
      ov.innerHTML = '<div class="win-card">' +
        '<div class="win-trophy">👑</div>' +
        '<div class="win-title">' + h(B.boss.name) + ' 격파!</div>' +
        '<div class="win-sub">“' + h(B.boss.defeatLine) + '”</div>' +
        '<div class="reward-row">' +
          '<span class="reward">⚡ +' + B.xpEarned + ' XP</span>' +
          '<span class="reward gold">🪙 +' + coins + '</span>' +
          '<span class="reward">🔥 최고 콤보 x' + B.maxCombo + '</span>' +
        '</div>' +
        '<div class="small" style="font-weight:800;margin-bottom:8px">정답률 ' + accuracy + '% · ' + B.hurtCount + '번 명중 · 무한 재도전 OK!</div>' +
        '<div class="vs-yesterday" style="text-align:left"><h4>📈 어제 vs 오늘</h4><div class="vs-main ' + c.cls + '" style="font-size:16px">' + h(c.headline) + '</div>' +
          '<div class="small muted" style="font-weight:800">오늘 ' + c.solvedToday + '문항 (어제 ' + c.solvedYest + '문항) · 정답률 ' + c.accToday + '% · 오늘 XP ' + c.xpToday + '/' + c.goal + '</div></div>' +
        '<div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">' +
          '<button class="btn primary" id="ov-again" style="flex:1">한 번 더! ⚔️</button>' +
          '<button class="btn ghost" id="ov-home" style="flex:1">보스 목록</button>' +
        '</div></div>';
      document.body.appendChild(ov);
      $('#ov-again').addEventListener('click', function () { SFX.play('click'); ov.remove(); onRoute(); });
      $('#ov-home').addEventListener('click', function () { SFX.play('click'); ov.remove(); go('#/boss'); });
    }

    function defeat() {
      if (B.over && B.playerHp > 0) return;
      B.over = true;
      hideSheet();
      SFX.play('defeat');
      var ov = document.createElement('div'); ov.className = 'boss-overlay';
      ov.innerHTML = '<div class="win-card lose">' +
        '<div class="win-trophy">💫</div>' +
        '<div class="win-title">앗, ' + h(B.boss.name) + '에게 밀렸다!</div>' +
        '<div class="win-sub">“' + h(pick(B.boss.taunts)) + '”<br>하트 같은 건 없어요 — 무한 재도전! 💪</div>' +
        '<div class="small" style="font-weight:800;margin-bottom:12px">' + h(B.boss.quote) + '</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
          '<button class="btn primary" id="ov-retry" style="flex:1">다시 도전! 🔁</button>' +
          '<button class="btn ghost" id="ov-home2" style="flex:1">보스 목록</button>' +
        '</div></div>';
      document.body.appendChild(ov);
      $('#ov-retry').addEventListener('click', function () { SFX.play('click'); ov.remove(); onRoute(); });
      $('#ov-home2').addEventListener('click', function () { SFX.play('click'); ov.remove(); go('#/boss'); });
    }
  }

  /* ============================================================
     ⚡ 실기 함수 스피드런
     ============================================================ */
  function viewSpeedrun(main) {
    var st = STORE.state();
    main.innerHTML = '<div class="mode-intro card">' +
      '<div class="mi-icon">⚡</div><h2>실기 함수 스피드런</h2>' +
      '<p>60초 동안 미니 엑셀 표를 보고 실기 함수 수식을 최대한 많이 맞혀요!<br>틀리면 해설을 읽고 같은 문제를 다시 도전할 수 있어요.</p>' +
      '<div class="rules"><span class="chip blue">⏱️ 60초</span><span class="chip violet">🧮 실제 실기 함수 36문제</span><span class="chip gold">🔥 콤보 배점</span></div>' +
      '<div class="small muted" style="font-weight:800;margin-bottom:14px">내 최고 점수: <b style="color:#ffe066">' + (st.best.speedrun || 0) + '점</b></div>' +
      '<button class="btn primary wide" id="sr-start" style="max-width:280px;margin:0 auto">시작! 🚀</button>' +
      '<div class="small muted" style="margin-top:10px;font-weight:700">보유 아이템: ⏱️ 시간 정지 ×' + (st.inv.i_freeze || 0) + '</div>' +
      '</div>';
    $('#sr-start').addEventListener('click', function () { SFX.play('whoosh'); STORE.state(); startSpeedrun(); });

    function startSpeedrun() {
      var queue = shuffle(FORMULAS).map(function (x) { return { t: 'f', item: x, retry: false, attempt: 0, ord: shuffle([0, 1, 2, 3]) }; });
      var S = {
        queue: queue, idx: 0, score: 0, combo: 0, maxCombo: 0, correct: 0, wrong: 0, firstTotal: 0, firstCorrect: 0,
        timeLeft: 60, answered: false, ended: false, xpEarned: 0, paused: false, usedFreeze: false, timerId: null, lastTick: 0
      };
      session = S;
      renderSpeedQuestion();
      S.timerId = interval(tick, 100);
      function tick() {
        if (S.ended || S.paused) return;
        S.timeLeft -= 0.1;
        if (S.timeLeft <= 0) { S.timeLeft = 0; updateTimer(); endSpeedrun(); return; }
        updateTimer();
      }
      function updateTimer() {
        var tEl = $('#sr-time'); var bEl = $('#sr-bar');
        if (tEl) tEl.textContent = '⏱️ ' + S.timeLeft.toFixed(1) + 's';
        if (bEl) { bEl.style.width = Math.max(0, S.timeLeft / 60 * 100) + '%'; bEl.parentElement.classList.toggle('warn', S.timeLeft <= 10); }
        var tp = $('#sr-time'); if (tp) tp.classList.toggle('warn', S.timeLeft <= 10);
      }
      function cur() { return S.queue[S.idx]; }
      function renderSpeedQuestion() {
        if (S.ended) return;
        var c = cur();
        var comboHTML = S.combo >= 2 ? '<span class="combo-badge">🔥 x' + S.combo + '</span>' : '';
        var inv = STORE.state().inv;
        main.innerHTML =
          '<div class="quiz-shell">' +
            '<div class="mode-head">' +
              '<button class="quiz-close" id="sr-close">✕</button>' +
              '<span class="timer-pill" id="sr-time">⏱️ ' + S.timeLeft.toFixed(1) + 's</span>' +
              '<span class="score-pill" id="sr-score">🎯 ' + S.score + '점</span>' +
              comboHTML + '<span style="flex:1"></span>' +
              '<button class="use-item-btn" id="sr-freeze"' + ((inv.i_freeze > 0 && !S.usedFreeze) ? '' : ' disabled') + '>⏱️ 시간 정지 +15초 (×' + (inv.i_freeze || 0) + ')</button>' +
            '</div>' +
            '<div class="timer-bar' + (S.timeLeft <= 10 ? ' warn' : '') + '"><i id="sr-bar" style="width:' + Math.max(0, S.timeLeft / 60 * 100) + '%"></i></div>' +
            (c.retry ? '<div class="retry-banner">🔁 아까 틀린 문제! 다시 도전!</div>' : '') +
            '<div class="q-card card" id="q-card">' + questionCardHTML(c) + '</div>' +
          '</div>';
        bindQuestionEvents(main, c, function (picked, isCorrect) { onAnswer(c, picked, isCorrect); });
        $('#sr-close').addEventListener('click', function () { SFX.play('click'); S.ended = true; go('#/speedrun'); });
        var fz = $('#sr-freeze');
        if (fz) fz.addEventListener('click', function () {
          if (S.usedFreeze || S.ended) return;
          if (!STORE.useItem('i_freeze')) return;
          S.usedFreeze = true; S.timeLeft += 15; updateTimer();
          SFX.play('freeze'); toast('⏱️ 시간 정지! +15초 획득!', 'gold', 1600);
          fz.disabled = true;
        });
      }
      function onAnswer(c, picked, isCorrect) {
        if (S.answered || S.ended) return;
        S.answered = true;
        var item = c.item, wasRetry = c.retry;
        var rec = STORE.recordAnswer({ type: c.t, item: item, mode: 'speedrun', correct: isCorrect, combo: isCorrect ? S.combo + 1 : 0 });
        if (!wasRetry) { S.firstTotal++; if (isCorrect) S.firstCorrect++; }
        $$('.opt', main).forEach(function (b) {
          var dIdx = parseInt(b.getAttribute('data-idx'), 10);
          var oIdx = c.ord ? c.ord[dIdx] : dIdx;
          b.disabled = true;
          if (oIdx === item.a) b.classList.add('correct'); else if (oIdx === picked) b.classList.add('wrong'); else b.classList.add('dim');
        });
        if (isCorrect) {
          S.correct++; S.combo++; S.maxCombo = Math.max(S.maxCombo, S.combo);
          var pts = 100 + Math.min(100, (S.combo - 1) * 25);
          S.score += pts;
          var xpGain = 8 + Math.min(6, S.combo);
          STORE.addXp(xpGain); S.xpEarned += xpGain;
          SFX.play(S.combo >= 3 ? 'correctHigh' : 'correct'); flashScreen(true); vibrate(10);
          floatText('+' + pts + '점', 'gold', window.innerWidth / 2, Math.max(120, window.innerHeight * 0.3));
          if (S.combo >= 2) floatText('🔥 x' + S.combo + ' 콤보!', '', window.innerWidth / 2, Math.max(90, window.innerHeight * 0.36));
          var sc = $('#sr-score'); if (sc) sc.textContent = '🎯 ' + S.score + '점';
          updatePills(false);
          // 정답 직후 550ms 전환 애니메이션 동안에도 타이머는 계속 흘러요 (오답 해설을 읽을 때만 일시정지)
          later(function () {
            S.paused = false;
            if (S.ended) return;
            S.idx += 1; S.answered = false;
            if (S.idx >= S.queue.length) S.queue = shuffle(FORMULAS).map(function (x) { return { t: 'f', item: x, retry: false, attempt: 0, ord: shuffle([0, 1, 2, 3]) }; }), S.idx = 0;
            renderSpeedQuestion();
          }, 550);
        } else {
          S.wrong++; S.combo = 0;
          c.attempt = (c.attempt || 0) + 1;
          if (c.attempt < 2) {
            var insertAt = Math.min(S.queue.length, S.idx + 4);
            S.queue.splice(insertAt, 0, { t: 'f', item: item, retry: true, attempt: c.attempt, ord: shuffle([0, 1, 2, 3]) });
          }
          SFX.play('wrong'); flashScreen(false); vibrate([20, 25, 20]);
          S.paused = true;
          showFeedback({
            correct: false, type: c.t, item: item, pickedIdx: picked, retry: wasRetry,
            onContinue: function () {
              if (S.ended) return;
              S.paused = false; S.idx += 1; S.answered = false;
              if (S.idx >= S.queue.length) { S.queue = shuffle(FORMULAS).map(function (x) { return { t: 'f', item: x, retry: false, attempt: 0, ord: shuffle([0, 1, 2, 3]) }; }); S.idx = 0; }
              renderSpeedQuestion();
            }
          });
        }
      }
      function endSpeedrun() {
        if (S.ended) return;
        S.ended = true;
        clearTimers();
        hideSheet();
        SFX.play('victory');
        var st = STORE.state();
        var newBest = S.score > (st.best.speedrun || 0);
        if (newBest) st.best.speedrun = S.score;
        var coins = Math.floor(S.score / 120) + (newBest ? 20 : 0);
        STORE.addCoins(coins);
        STORE.track({ type: 'speedrun', score: S.score, correct: S.correct, wrong: S.wrong });
        updatePills(true); renderTabs();
        if (newBest) confettiBurst(160);
        var acc = S.firstTotal ? Math.round(S.firstCorrect / S.firstTotal * 100) : 0;
        main.innerHTML =
          '<div class="quiz-shell"><div class="win-card" style="max-width:520px;margin:0 auto">' +
            '<div class="win-trophy">' + (newBest ? '🏅' : '⚡') + '</div>' +
            '<div class="win-title">' + (newBest ? '신기록 달성! 🎉' : '스피드런 종료!') + '</div>' +
            '<div class="win-sub">' + (newBest ? '최고 점수를 갈아치웠어요!' : '내 최고 점수 ' + (st.best.speedrun || 0) + '점') + '</div>' +
            '<div class="score-big">' + S.score + '<small>점</small></div>' +
            '<div class="reward-row">' +
              '<span class="reward">✅ ' + S.correct + '문제 정답</span>' +
              '<span class="reward">🔥 최고 콤보 x' + S.maxCombo + '</span>' +
              '<span class="reward">⚡ +' + S.xpEarned + ' XP</span>' +
              '<span class="reward gold">🪙 +' + coins + '</span>' +
            '</div>' +
            compareCardHTML() +
            '<div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">' +
              '<button class="btn primary" id="sr-again" style="flex:1">한 번 더! 🚀</button>' +
              '<button class="btn ghost" id="sr-home" style="flex:1">🏠 경로로</button>' +
            '</div></div></div>';
        $('#sr-again').addEventListener('click', function () { SFX.play('click'); go('#/speedrun'); });
        $('#sr-home').addEventListener('click', function () { SFX.play('click'); go('#/home'); });
        session = null;
      }
    }
  }

  /* ============================================================
     🃏 한 손 O/X 스피드
     ============================================================ */
  function viewOxSpeed(main) {
    var st = STORE.state();
    main.innerHTML = '<div class="mode-intro card">' +
      '<div class="mi-icon">🃏</div><h2>한 손 O/X 스피드</h2>' +
      '<p>버스 타고 갈 때 한 손으로 딸깍! 45초 동안 O/X 문제를 최대한 많이 맞혀요.<br>PC에서는 <b>←/→</b> 또는 <b>O/X</b> 키로도 답할 수 있어요.</p>' +
      '<div class="rules"><span class="chip blue">⏱️ 45초</span><span class="chip gold">🃏 O/X 카드 48장</span><span class="chip green">🔁 틀린 문제 다시 도전</span></div>' +
      '<div class="small muted" style="font-weight:800;margin-bottom:14px">내 최고 점수: <b style="color:#ffe066">' + (st.best.ox || 0) + '점</b></div>' +
      '<button class="btn primary wide" id="ox-start" style="max-width:280px;margin:0 auto">시작! 🚀</button></div>';
    $('#ox-start').addEventListener('click', function () { SFX.play('whoosh'); startOx(); });

    function startOx() {
      var queue = shuffle(OX).map(function (x) { return { t: 'ox', item: x, retry: false, attempt: 0 }; });
      var O = { queue: queue, idx: 0, score: 0, combo: 0, maxCombo: 0, correct: 0, wrong: 0, timeLeft: 45, answered: false, ended: false, paused: false, xpEarned: 0, timerId: null };
      session = O;
      renderOxQuestion();
      O.timerId = interval(tick, 100);
      function tick() {
        if (O.ended || O.paused) return;
        O.timeLeft -= 0.1;
        if (O.timeLeft <= 0) { O.timeLeft = 0; updateTimer(); endOx(); return; }
        updateTimer();
      }
      function updateTimer() {
        var tEl = $('#ox-time'); var bEl = $('#ox-bar');
        if (tEl) { tEl.textContent = '⏱️ ' + O.timeLeft.toFixed(1) + 's'; tEl.classList.toggle('warn', O.timeLeft <= 8); }
        if (bEl) { bEl.style.width = Math.max(0, O.timeLeft / 45 * 100) + '%'; bEl.parentElement.classList.toggle('warn', O.timeLeft <= 8); }
      }
      function cur() { return O.queue[O.idx]; }
      function renderOxQuestion() {
        if (O.ended) return;
        var c = cur();
        var comboHTML = O.combo >= 2 ? '<span class="combo-badge">🔥 x' + O.combo + '</span>' : '';
        main.innerHTML =
          '<div class="quiz-shell">' +
            '<div class="mode-head">' +
              '<button class="quiz-close" id="ox-close">✕</button>' +
              '<span class="timer-pill" id="ox-time">⏱️ ' + O.timeLeft.toFixed(1) + 's</span>' +
              '<span class="score-pill" id="ox-score">🎯 ' + O.score + '점</span>' + comboHTML +
            '</div>' +
            '<div class="timer-bar' + (O.timeLeft <= 8 ? ' warn' : '') + '"><i id="ox-bar" style="width:' + Math.max(0, O.timeLeft / 45 * 100) + '%"></i></div>' +
            (c.retry ? '<div class="retry-banner">🔁 아까 틀린 문제! 다시 도전!</div>' : '') +
            '<div class="q-card card" id="q-card">' + questionCardHTML(c) + '</div>' +
            '<div class="small muted" style="text-align:center;margin-top:8px;font-weight:700">이 문장이 맞으면 O, 틀리면 X! (PC: ← / → 또는 O / X 키)</div>' +
          '</div>';
        bindQuestionEvents(main, c, function (picked, isCorrect) { onAnswer(c, picked, isCorrect); });
        $('#ox-close').addEventListener('click', function () { SFX.play('click'); O.ended = true; go('#/ox'); });
      }
      function onAnswer(c, picked, isCorrect) {
        if (O.answered || O.ended) return;
        O.answered = true;
        var item = c.item, wasRetry = c.retry;
        var rec = STORE.recordAnswer({ type: 'ox', item: item, mode: 'ox', correct: isCorrect, combo: isCorrect ? O.combo + 1 : 0 });
        $$('.ox-btn', main).forEach(function (b) {
          var v = b.getAttribute('data-ox') === '1'; b.disabled = true;
          var isRight = v === !!item.a;
          var isPicked = (v === true && picked === 1) || (v === false && picked === 0);
          if (isRight) b.classList.add('correct-pick'); else if (isPicked) b.classList.add('wrong-pick'); else b.classList.add('dim');
        });
        if (isCorrect) {
          O.correct++; O.combo++; O.maxCombo = Math.max(O.maxCombo, O.combo);
          var pts = 50 + Math.min(50, (O.combo - 1) * 10);
          O.score += pts;
          var xpGain = 5 + Math.min(4, O.combo);
          STORE.addXp(xpGain); O.xpEarned += xpGain;
          SFX.play(O.combo >= 4 ? 'correctHigh' : 'correct'); vibrate(8);
          floatText('+' + pts, 'green', window.innerWidth / 2, Math.max(120, window.innerHeight * 0.28));
          var sc = $('#ox-score'); if (sc) sc.textContent = '🎯 ' + O.score + '점';
          if (rec.graduated) toast('🎓 오답노트 졸업!', 'good', 1100);
          updatePills(false);
          later(function () {
            O.paused = false;
            if (O.ended) return;
            O.idx += 1; O.answered = false;
            if (O.idx >= O.queue.length) { O.queue = O.queue.concat(shuffle(OX).map(function (x) { return { t: 'ox', item: x, retry: false, attempt: 0 }; })); }
            renderOxQuestion();
          }, 360);
        } else {
          O.wrong++; O.combo = 0;
          c.attempt = (c.attempt || 0) + 1;
          if (c.attempt < 2) {
            var insertAt = Math.min(O.queue.length, O.idx + 4);
            O.queue.splice(insertAt, 0, { t: 'ox', item: item, retry: true, attempt: c.attempt });
          }
          SFX.play('wrong'); flashScreen(false); vibrate([20, 25, 20]);
          O.paused = true;
          showFeedback({
            correct: false, type: 'ox', item: item, pickedIdx: picked, retry: wasRetry,
            onContinue: function () {
              if (O.ended) return;
              O.paused = false; O.idx += 1; O.answered = false;
              if (O.idx >= O.queue.length) { O.queue = O.queue.concat(shuffle(OX).map(function (x) { return { t: 'ox', item: x, retry: false, attempt: 0 }; })); }
              renderOxQuestion();
            }
          });
        }
      }
      function endOx() {
        if (O.ended) return;
        O.ended = true; clearTimers(); hideSheet();
        SFX.play('victory');
        var st = STORE.state();
        var newBest = O.score > (st.best.ox || 0);
        if (newBest) st.best.ox = O.score;
        var coins = Math.floor(O.score / 150) + (newBest ? 15 : 0);
        STORE.addCoins(coins);
        STORE.track({ type: 'ox_speed', score: O.score, correct: O.correct, wrong: O.wrong });
        updatePills(true); renderTabs();
        if (newBest) confettiBurst(140);
        var acc = (O.correct + O.wrong) ? Math.round(O.correct / (O.correct + O.wrong) * 100) : 0;
        main.innerHTML =
          '<div class="quiz-shell"><div class="win-card" style="max-width:520px;margin:0 auto">' +
            '<div class="win-trophy">' + (newBest ? '🏅' : '🃏') + '</div>' +
            '<div class="win-title">' + (newBest ? '신기록 달성! 🎉' : 'O/X 스피드 종료!') + '</div>' +
            '<div class="win-sub">' + (newBest ? '최고 점수를 갈아치웠어요!' : '내 최고 점수 ' + (st.best.ox || 0) + '점') + '</div>' +
            '<div class="score-big">' + O.score + '<small>점</small></div>' +
            '<div class="reward-row">' +
              '<span class="reward">✅ ' + O.correct + '개 정답</span><span class="reward">❌ ' + O.wrong + '개 오답</span>' +
              '<span class="reward">🔥 콤보 x' + O.maxCombo + '</span><span class="reward gold">🪙 +' + coins + '</span>' +
            '</div>' +
            compareCardHTML() +
            '<div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">' +
              '<button class="btn primary" id="ox-again" style="flex:1">한 번 더! 🚀</button>' +
              '<button class="btn ghost" id="ox-home" style="flex:1">🏠 경로로</button>' +
            '</div></div></div>';
        $('#ox-again').addEventListener('click', function () { SFX.play('click'); go('#/ox'); });
        $('#ox-home').addEventListener('click', function () { SFX.play('click'); go('#/home'); });
        session = null;
      }
    }
  }

  /* ============================================================
     🎯 4지선다 집중 모드 (O/X 제외 · 과목/문항 수 1탭 선택)
     ============================================================ */
  var mc4Sel = { subject: 'all', count: 20 };
  function mc4Pool(key) {
    if (key === 's1') return WRITTEN.filter(function (x) { return x.s === 1; }).map(function (x) { return wrap('w', x); });
    if (key === 's2') return WRITTEN.filter(function (x) { return x.s === 2; }).map(function (x) { return wrap('w', x); });
    if (key === 'fn') return FORMULAS.map(function (x) { return wrap('f', x); });
    return WRITTEN.map(function (x) { return wrap('w', x); }).concat(FORMULAS.map(function (x) { return wrap('f', x); }));
  }
  function viewMc4(main) {
    var SUBJECTS = [
      { k: 'all', icon: '🎲', name: '전체 혼합', sub: '필기 1·2과목 + 실기 함수' },
      { k: 's1', icon: '🖥️', name: '1과목 컴퓨터 일반', sub: 'Windows 11 · 네트워크 · 보안 · AI' },
      { k: 's2', icon: '📊', name: '2과목 스프레드시트 일반', sub: '엑셀 2021 · 함수 · 데이터 분석' },
      { k: 'fn', icon: '🧮', name: '실기 함수 4지선다', sub: '미니 엑셀 표를 보고 수식 고르기' }
    ];
    var counts = [10, 20, 40];
    var pools = { all: mc4Pool('all').length, s1: mc4Pool('s1').length, s2: mc4Pool('s2').length, fn: mc4Pool('fn').length };
    var trendCount = 0;
    WRITTEN.concat(FORMULAS).forEach(function (x) { if (x.tr) trendCount += 1; });
    if (!SUBJECTS.some(function (x) { return x.k === mc4Sel.subject; })) mc4Sel.subject = 'all';
    if (mc4Sel.count > pools[mc4Sel.subject]) mc4Sel.count = pools[mc4Sel.subject] >= 20 ? 20 : 10;

    main.innerHTML =
      '<div class="mode-intro card mc4-intro">' +
        '<div class="mi-icon">🎯</div><h2>4지선다 집중 모드</h2>' +
        '<p>딱 <b>4지선다</b>만 모아서 풀어요. O/X는 섞이지 않아요!<br>과목과 문항 수를 <b>1탭</b>으로 고르고 바로 시작!</p>' +
        '<div class="rules">' +
          '<span class="chip blue">📚 4지선다 ' + pools.all + '문항</span>' +
          '<span class="chip gold">🏷️ 2025~2026 최신형 ' + trendCount + '문항</span>' +
          '<span class="chip green">⌨️ PC 1~4 숫자키</span>' +
          '<span class="chip violet">🔁 틀린 문제 다시 도전</span>' +
        '</div>' +
        '<div class="mc4-step">① 과목 선택 <small>1탭으로 골라요</small></div>' +
        '<div class="mc4-grid" id="mc4-subjects">' +
          SUBJECTS.map(function (s) {
            return '<button class="mc4-opt" data-sub="' + s.k + '" aria-pressed="false">' +
              '<span class="mc4-ic">' + s.icon + '</span><b>' + h(s.name) + '</b><small>' + h(s.sub) + '</small><em>' + pools[s.k] + '문항</em></button>';
          }).join('') +
        '</div>' +
        '<div class="mc4-step">② 문항 수 선택</div>' +
        '<div class="mc4-count-row" id="mc4-counts">' +
          counts.map(function (n) { return '<button class="mc4-count" data-count="' + n + '">' + n + '문항</button>'; }).join('') +
        '</div>' +
        '<div class="mc4-info" id="mc4-info"></div>' +
        '<button class="btn primary wide mc4-start" id="mc4-start">🎯 4지선다 시작!</button>' +
        '<div class="small muted" style="margin-top:10px;font-weight:700;word-break:keep-all">다 풀면 📈 어제 vs 오늘 성장 카드와 🔥 연속 학습 · ⚡ XP · 🪙 코인을 받아요!</div>' +
      '</div>';

    function selectedSubject() { return SUBJECTS.filter(function (x) { return x.k === mc4Sel.subject; })[0]; }
    function draw() {
      $$('.mc4-opt', main).forEach(function (b) {
        var on = b.getAttribute('data-sub') === mc4Sel.subject;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      $$('.mc4-count', main).forEach(function (b) {
        var n = parseInt(b.getAttribute('data-count'), 10);
        var max = pools[mc4Sel.subject] || 0;
        var dis = n > max;
        b.disabled = dis;
        b.classList.toggle('active', n === mc4Sel.count && !dis);
        b.classList.toggle('disabled', dis);
        b.innerHTML = n + '문항' + (dis ? '<small>최대 ' + max + '</small>' : '');
      });
      var info = $('#mc4-info');
      if (info) {
        var ss = selectedSubject();
        var n = Math.min(mc4Sel.count, pools[mc4Sel.subject]);
        info.innerHTML = '<span class="chip">' + ss.icon + ' ' + h(ss.name) + '</span><span class="chip blue">📝 실제 출제 ' + n + '문항</span><span class="chip">🔀 보기 순서 매번 섞임</span>';
      }
    }
    $$('.mc4-opt', main).forEach(function (b) {
      b.addEventListener('click', function () {
        SFX.play('click');
        mc4Sel.subject = b.getAttribute('data-sub');
        if (mc4Sel.count > pools[mc4Sel.subject]) mc4Sel.count = pools[mc4Sel.subject] >= 20 ? 20 : 10;
        draw();
      });
    });
    $$('.mc4-count', main).forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.disabled) return;
        SFX.play('click');
        mc4Sel.count = parseInt(b.getAttribute('data-count'), 10);
        draw();
      });
    });
    $('#mc4-start').addEventListener('click', function () {
      SFX.play('whoosh');
      startMc4(main, mc4Sel.subject, mc4Sel.count);
    });
    draw();

    function startMc4(mainEl, subjectKey, count) {
      var pool = mc4Pool(subjectKey).filter(function (p) { return p.t === 'w' || p.t === 'f'; });
      var n = Math.min(count, pool.length);
      if (!n) { toast('문제가 없어요!', 'bad', 1600); return; }
      var queue = makeQueue(pool, n).filter(function (c) { return c.t !== 'ox'; });
      startQuizFlow(mainEl, {
        mode: 'mc4', u: 0, l: 0, queue: queue, subjectKey: subjectKey, count: n,
        onExit: function () { go('#/mc4'); },
        onRestart: function () { startMc4(mainEl, subjectKey, count); }
      });
    }
  }

  /* ============================================================
     📝 실전 모의고사 (40문항 · 40분 · 과목별 40점/평균 60점)
     ============================================================ */
  function viewExam(main) {
    var st = STORE.state();
    var hist = st.best.examHistory || [];
    var histHTML = '';
    if (hist.length) {
      histHTML = '<div style="margin-top:12px;text-align:left"><b class="small" style="color:var(--txt-2)">최근 응시 기록</b>' +
        hist.slice(0, 5).map(function (x) {
          return '<div class="mastery-row"><span class="mr-name">' + h(x.date) + '</span><span class="chip ' + (x.pass ? 'green' : 'red') + '">' + (x.pass ? '합격' : '불합격') + '</span><span class="mr-val" style="width:80px">' + x.avg + '점</span></div>';
        }).join('') + '</div>';
    }
    main.innerHTML = '<div class="mode-intro card">' +
      '<div class="mi-icon">📝</div><h2>실전 모의고사</h2>' +
      '<p>실제 컴활 2급 필기 시험과 똑같이 <b>컴퓨터 일반 20문항 + 스프레드시트 일반 20문항 · 40분</b>으로 치러요.<br>매 과목 40점 이상 &amp; 평균 60점 이상이면 합격!</p>' +
      '<div class="rules"><span class="chip blue">📚 40문항</span><span class="chip violet">⏱️ 40분</span><span class="chip gold">🏆 과목별 40점 · 평균 60점 합격</span></div>' +
      '<div class="small muted" style="font-weight:800;margin-bottom:14px">내 최고 점수: <b style="color:#ffe066">' + (st.best.examBest || 0) + '점</b></div>' +
      '<button class="btn primary wide" id="ex-start" style="max-width:300px;margin:0 auto">모의고사 시작! 📝</button>' +
      '<div class="small muted" style="margin-top:10px;font-weight:700">보유 아이템: ⏱️ 시간 정지 ×' + (st.inv.i_freeze || 0) + ' · 무한 재응시 가능!</div>' +
      histHTML +
      '</div>';
    $('#ex-start').addEventListener('click', function () {
      SFX.play('whoosh');
      var s1 = shuffle(WRITTEN.filter(function (x) { return x.s === 1; })).slice(0, 20);
      var s2 = shuffle(WRITTEN.filter(function (x) { return x.s === 2; })).slice(0, 20);
      var qs = s1.concat(s2).map(function (x) { return { t: 'w', item: x, ord: shuffle([0, 1, 2, 3]) }; });
      startExam(qs);
    });

    function startExam(qs) {
      var E = { qs: qs, idx: 0, answers: qs.map(function () { return null; }), timeLeft: 40 * 60, ended: false, usedFreeze: false, startedAt: Date.now(), navCollapsed: false };
      session = E;
      renderExam();
      E.timerId = interval(function () {
        if (E.ended) return;
        E.timeLeft -= 1;
        if (E.timeLeft <= 0) { E.timeLeft = 0; updateExamTimer(); submitExam(true); return; }
        updateExamTimer();
      }, 1000);
      function updateExamTimer() {
        var el = $('#ex-time');
        if (el) {
          var m = Math.floor(E.timeLeft / 60), s = E.timeLeft % 60;
          el.textContent = '⏱️ ' + m + ':' + String(s).padStart(2, '0');
          el.classList.toggle('warn', E.timeLeft <= 300);
        }
      }
      function answeredCount() { return E.answers.filter(function (a) { return a !== null; }).length; }
      function renderExam() {
        if (E.ended) return;
        var q = E.qs[E.idx];
        var item = q.item;
        var m = Math.floor(E.timeLeft / 60), s = E.timeLeft % 60;
        var subj1 = E.idx < 20;
        var selected = E.answers[E.idx];
        var nums = E.qs.map(function (_, i) {
          var cls = 'qnum' + (E.answers[i] !== null ? ' answered' : '') + (i === E.idx ? ' cur' : '');
          return '<button class="' + cls + '" data-qn="' + i + '">' + (i + 1) + '</button>';
        }).join('');
        main.innerHTML =
          '<div class="quiz-shell" style="max-width:960px">' +
            '<div class="mode-head">' +
              '<button class="quiz-close" id="ex-close">✕</button>' +
              '<span class="timer-pill' + (E.timeLeft <= 300 ? ' warn' : '') + '" id="ex-time">⏱️ ' + m + ':' + String(s).padStart(2, '0') + '</span>' +
              '<span class="chip ' + (subj1 ? 'blue' : 'violet') + '">' + (subj1 ? '1과목 · 컴퓨터 일반' : '2과목 · 스프레드시트 일반') + '</span>' +
              '<span class="chip">' + (E.idx + 1) + ' / 40</span>' +
              '<span style="flex:1"></span>' +
              '<button class="use-item-btn" id="ex-freeze"' + ((STORE.state().inv.i_freeze > 0 && !E.usedFreeze) ? '' : ' disabled') + '>⏱️ +15초 (×' + (STORE.state().inv.i_freeze || 0) + ')</button>' +
              '<button class="btn danger sm" id="ex-submit">제출하기</button>' +
            '</div>' +
            '<div class="exam-layout">' +
              '<div>' +
                '<div class="q-card card" id="q-card">' +
                  '<div class="q-meta">' + chipsFor('w', item) + '<span class="chip">' + (subj1 ? '1과목' : '2과목') + ' ' + (subj1 ? E.idx + 1 : E.idx - 19) + '번</span></div>' +
                  '<div class="q-text">' + h(item.q) + '</div>' +
                  '<div class="opts">' + q.ord.map(function (orig, di) {
                    return '<button class="opt' + (optionMono(item) ? ' mono' : '') + (selected === orig ? ' correct' : '') + '" data-pick="' + orig + '" style="' + (selected === orig ? 'background:rgba(56,189,248,.22);border-color:var(--accent)' : '') + '"><span class="key">' + (di + 1) + '</span><span class="opt-txt">' + h(item.o[orig]) + '</span></button>';
                  }).join('') + '</div>' +
                '</div>' +
                '<div class="exam-controls">' +
                  '<button class="btn ghost" id="ex-prev"' + (E.idx === 0 ? ' disabled' : '') + '>← 이전</button>' +
                  '<button class="btn primary" id="ex-next">' + (E.idx === 39 ? '마지막 문제 ✓' : '다음 →') + '</button>' +
                '</div>' +
              '</div>' +
              '<aside class="exam-side card' + (E.navCollapsed ? ' collapsed' : '') + '" style="padding:14px">' +
                '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">' +
                  '<b style="font-size:13px">답안지 <span class="muted" style="font-weight:800">' + answeredCount() + '/40</span></b>' +
                  '<button class="btn ghost sm" id="ex-nav-toggle">' + (E.navCollapsed ? '펼치기 ▾' : '접기 ▴') + '</button>' +
                '</div>' +
                '<div class="exam-nav-wrap">' +
                  '<div class="small muted" style="font-weight:800;margin:4px 0">1과목 컴퓨터 일반</div>' +
                  '<div class="exam-nav" style="display:grid;grid-template-columns:repeat(5,1fr);gap:6px">' + E.qs.slice(0, 20).map(function (_, i) { return nums.split('</button>')[i] + '</button>'; }).join('') + '</div>' +
                  '<div class="small muted" style="font-weight:800;margin:10px 0 4px">2과목 스프레드시트 일반</div>' +
                  '<div class="exam-nav" style="display:grid;grid-template-columns:repeat(5,1fr);gap:6px">' + E.qs.slice(20, 40).map(function (_, i) { return nums.split('</button>')[i + 20] + '</button>'; }).join('') + '</div>' +
                '</div>' +
              '</aside>' +
            '</div>' +
          '</div>';
        $$('[data-pick]', main).forEach(function (b) {
          b.addEventListener('click', function () {
            if (E.ended) return;
            SFX.play('click');
            E.answers[E.idx] = parseInt(b.getAttribute('data-pick'), 10);
            renderExam();
          });
        });
        $$('[data-qn]', main).forEach(function (b) {
          b.addEventListener('click', function () { SFX.play('click'); E.idx = parseInt(b.getAttribute('data-qn'), 10); renderExam(); });
        });
        $('#ex-prev').addEventListener('click', function () { if (E.idx > 0) { SFX.play('click'); E.idx -= 1; renderExam(); } });
        $('#ex-next').addEventListener('click', function () { if (E.idx < 39) { SFX.play('click'); E.idx += 1; renderExam(); } else toast('마지막 문제예요! 제출하기를 눌러 주세요 😊', '', 1600); });
        $('#ex-submit').addEventListener('click', function () {
          SFX.play('click');
          var left = 40 - answeredCount();
          var msg = left > 0 ? ('아직 ' + left + '문항을 풀지 않았어요. 그래도 제출할까요?') : '모의고사를 제출할까요?';
          openConfirm('모의고사 제출', msg, '제출하기', function () { submitExam(false); });
        });
        $('#ex-nav-toggle').addEventListener('click', function () {
          E.navCollapsed = !E.navCollapsed;
          var aside = $('.exam-side'); if (aside) aside.classList.toggle('collapsed', E.navCollapsed);
          this.textContent = E.navCollapsed ? '펼치기 ▾' : '접기 ▴';
        });
        $('#ex-freeze').addEventListener('click', function () {
          if (E.usedFreeze || E.ended) return;
          if (!STORE.useItem('i_freeze')) return;
          E.usedFreeze = true; E.timeLeft += 15; updateExamTimer();
          SFX.play('freeze'); toast('⏱️ 시간 정지! +15초!', 'gold', 1500);
          this.disabled = true;
        });
        $('#ex-close').addEventListener('click', function () {
          SFX.play('click');
          openConfirm('모의고사 나가기', '지금 나가면 응시 기록이 저장되지 않아요.', '나가기', function () { E.ended = true; clearTimers(); go('#/exam'); });
        });
      }
      function submitExam(auto) {
        if (E.ended) return;
        E.ended = true;
        clearTimers();
        hideSheet();
        var c1 = 0, c2 = 0;
        E.qs.forEach(function (q, i) {
          var ok = E.answers[i] === q.item.a;
          if (ok) { if (i < 20) c1++; else c2++; }
          STORE.recordAnswer({ type: 'w', item: q.item, mode: 'exam', correct: ok, combo: 0 });
        });
        var s1 = c1 * 5, s2 = c2 * 5;
        var avg = Math.round((s1 + s2) / 2);
        var pass = s1 >= 40 && s2 >= 40 && avg >= 60;
        var correctTotal = c1 + c2;
        var xpGain = correctTotal * 5 + (pass ? 90 : 25);
        var res = STORE.addXp(xpGain);
        var coins = pass ? 100 : 30;
        STORE.addCoins(coins);
        var st = STORE.state();
        st.best.examBest = Math.max(st.best.examBest || 0, avg);
        st.best.examHistory = [{ date: STORE.dayStr() + ' ' + STORE.fmtTime(Date.now()), s1: s1, s2: s2, avg: avg, pass: pass }].concat(st.best.examHistory || []).slice(0, 10);
        STORE.track({ type: 'mock_exam', score: avg, s1: s1, s2: s2, pass: pass, total: 40, correct: correctTotal });
        updatePills(true); renderTabs();
        if (pass) { confettiBurst(240); later(function () { confettiBurst(120); }, 500); SFX.play('victory'); }
        else SFX.play('defeat');
        if (res.leveledUp) { SFX.play('levelup'); toast('🎉 레벨 업! Lv.' + res.newLevel, 'gold', 2200); }
        renderExamResult({ s1: s1, s2: s2, avg: avg, pass: pass, c1: c1, c2: c2, auto: auto, xpGain: xpGain, coins: coins });
      }
      function renderExamResult(r) {
        var wrongs = [];
        E.qs.forEach(function (q, i) {
          if (E.answers[i] !== q.item.a) wrongs.push({ q: q, i: i, picked: E.answers[i] });
        });
        main.innerHTML =
          '<div class="quiz-shell" style="max-width:860px">' +
            '<div class="card result-hero ' + (r.pass ? 'pass' : 'fail') + '">' +
              '<div class="result-stamp">' + (r.pass ? '🏆' : '💪') + '</div>' +
              '<div class="result-title">' + (r.pass ? '합격! 축하해요! 🎉' : '아쉽지만 합격선까지 조금!') + '</div>' +
              '<div class="small muted" style="font-weight:800">' + (r.auto ? '⏰ 시간 종료 — 자동 제출됨' : '컴활 2급 필기 실전 모의고사') + '</div>' +
              '<div class="score-big" style="margin-top:6px">' + r.avg + '<small>점 / 100</small></div>' +
              '<div class="small" style="font-weight:800;margin-top:2px">' + (r.pass ? '매 과목 40점 이상 + 평균 60점 이상 충족!' : '합격 조건: 매 과목 40점 이상 & 평균 60점 이상') + '</div>' +
              '<div class="subj-grid">' +
                '<div class="subj-card"><h4><span>🖥️ 컴퓨터 일반</span><span>' + (r.s1 >= 40 ? '✅ 과락 없음' : '⚠️ 과락') + '</span></h4><div class="sc">' + r.s1 + '<small style="font-size:13px;color:var(--muted)"> / 100</small></div><div class="bar ' + (r.s1 >= 40 ? 'green' : '') + '"><i style="width:' + r.s1 + '%"></i></div><div class="cut">20문항 중 ' + r.c1 + '개 정답 · 과락 기준 40점</div></div>' +
                '<div class="subj-card"><h4><span>📊 스프레드시트 일반</span><span>' + (r.s2 >= 40 ? '✅ 과락 없음' : '⚠️ 과락') + '</span></h4><div class="sc">' + r.s2 + '<small style="font-size:13px;color:var(--muted)"> / 100</small></div><div class="bar ' + (r.s2 >= 40 ? 'green' : '') + '"><i style="width:' + r.s2 + '%"></i></div><div class="cut">20문항 중 ' + r.c2 + '개 정답 · 과락 기준 40점</div></div>' +
              '</div>' +
              '<div class="chart-bars" style="max-width:420px;margin:12px auto 0">' +
                '<div class="chart-bar"><span class="cb-val">' + r.s1 + '점</span><div class="cb-fill" style="height:' + Math.max(4, r.s1 * 0.85) + '%;background:linear-gradient(180deg,#5b8cff,#3b5bdb)"></div><span class="cb-lab">컴퓨터 일반</span></div>' +
                '<div class="chart-bar"><span class="cb-val">' + r.s2 + '점</span><div class="cb-fill" style="height:' + Math.max(4, r.s2 * 0.85) + '%;background:linear-gradient(180deg,#a06bff,#7048e8)"></div><span class="cb-lab">스프레드시트</span></div>' +
                '<div class="chart-bar"><span class="cb-val">' + r.avg + '점</span><div class="cb-fill" style="height:' + Math.max(4, r.avg * 0.85) + '%;background:linear-gradient(180deg,#ffe066,#f59f00)"></div><span class="cb-lab">평균 (합격선 60)</span></div>' +
              '</div>' +
              '<div class="reward-row"><span class="reward">⚡ +' + r.xpGain + ' XP</span><span class="reward gold">🪙 +' + r.coins + '</span><span class="reward">✅ ' + (r.c1 + r.c2) + '/40 정답</span></div>' +
            '</div>' +
            compareCardHTML() +
            (wrongs.length ?
              '<div class="card" style="margin-top:14px"><div class="section-title" style="font-size:17px">❌ 틀린 문제 리뷰 (' + wrongs.length + '개) <span class="small muted" style="font-weight:700">— 💡 일상 비유로 한 방에 외우기</span></div>' +
                wrongs.map(function (w) {
                  var it = w.q.item;
                  return '<div class="review-item"><div class="ri-q">' + (w.i + 1) + '. ' + h(it.q) + '</div>' +
                    '<div class="ri-a no">✗ 내 답: ' + (w.picked === null ? '(안 풀었어요)' : h(it.o[w.picked])) + '</div>' +
                    '<div class="ri-a ok">✓ 정답: ' + h(it.o[it.a]) + '</div>' +
                    '<div class="ri-ex">' + h(it.ex) + '</div>' +
                    '<div class="ri-tip">💡 ' + h(it.tip || '') + '</div>' +
                    '<div class="ri-tip" style="color:#9ad7ff">⚖️ ' + h(vsOf(it)) + '</div>' +
                  '</div>';
                }).join('') +
              '</div>' : '') +
            '<div style="display:flex;gap:8px;margin:14px 0 0;flex-wrap:wrap">' +
              (wrongs.length ? '<button class="btn primary" id="ex-review-wrong" style="flex:1">틀린 문제 다시 풀기 📕</button>' : '') +
              '<button class="btn ghost" id="ex-again" style="flex:1">다시 응시 📝</button>' +
              '<button class="btn ghost" id="ex-home" style="flex:1">🏠 경로로</button>' +
            '</div>' +
          '</div>';
        var br = $('#ex-review-wrong');
        if (br) br.addEventListener('click', function () {
          SFX.play('click');
          var items = wrongs.map(function (w) { return wrap('w', w.q.item); });
          startReviewRun(main, items, '이번에 틀린 문제 다시 도전!');
        });
        $('#ex-again').addEventListener('click', function () { SFX.play('click'); go('#/exam'); });
        $('#ex-home').addEventListener('click', function () { SFX.play('click'); go('#/home'); });
        session = null;
      }
    }
  }

  /* ============================================================
     📕 오답노트
     ============================================================ */
  var reviewFilter = 'all';
  function viewReview(main) {
    var list = STORE.wrongList();
    var counts = { all: list.length, w: 0, f: 0, ox: 0 };
    list.forEach(function (w) { counts[w.type] = (counts[w.type] || 0) + 1; });
    var shown = list.filter(function (w) { return reviewFilter === 'all' || w.type === reviewFilter; });
    var html = '<div class="section-title">📕 오답노트 <span class="chip red">' + list.length + '문제</span></div>' +
      '<div class="toolbar">' +
        '<div class="filter-chips">' +
          ['all', 'w', 'f', 'ox'].map(function (k) {
            var lab = { all: '전체', w: '필기', f: '🧮 함수', ox: '🃏 O/X' }[k];
            return '<button class="fchip' + (reviewFilter === k ? ' on' : '') + '" data-rf="' + k + '">' + lab + ' ' + (counts[k] || 0) + '</button>';
          }).join('') +
        '</div>' +
        '<div class="spacer"></div>' +
        (shown.length ? '<button class="btn primary sm" id="rv-retry">틀린 문제 다시 풀기 🔁</button>' : '') +
      '</div>';
    if (!shown.length) {
      html += '<div class="card empty-state"><div class="big">🎉</div><b>' + (list.length ? '이 분류의 오답은 없어요!' : '오답노트가 비어 있어요!') + '</b>' +
        '<span>문제를 틀리면 여기에 자동으로 모여요. 다시 맞히면 오답노트에서 졸업!</span></div>';
    } else {
      html += shown.map(function (w, i) {
        var item = ITEM_MAP[w.type + ':' + w.id];
        if (!item) return '';
        var ansText = w.type === 'ox' ? (item.a ? 'O — 맞다' : 'X — 아니다') : item.o[item.a];
        return '<details class="wrong-item"><summary><span class="w-idx">' + (i + 1) + '</span>' +
          '<div class="w-q">' + h(item.q) + '<div class="w-meta" style="margin-top:6px">' + chipsFor(w.type, item) + '<span class="chip red">' + (w.count || 1) + '번 틀림</span></div></div></summary>' +
          '<div class="w-body">' +
            '<div class="wrong-answer">✓ 정답: ' + h(ansText) + '</div>' +
            '<div class="mini-card analogy" style="margin-bottom:8px"><h4>💡 일상 비유 &amp; 암기 팁</h4><p>' + h(item.tip || '') + '</p></div>' +
            '<div class="mini-card compare" style="margin-bottom:8px"><h4>⚖️ 비교 포인트</h4><p class="cmp-tip">' + h(vsOf(item)) + '</p></div>' +
            '<div class="sheet-ex" style="margin-bottom:8px">' + h(item.ex) + '</div>' +
            '<div class="wrong-actions">' +
              '<button class="btn primary sm" data-rv-one="' + w.key + '">이 문제 다시 풀기 ▶</button>' +
              '<button class="btn ghost sm" data-rv-del="' + w.key + '">마스터! 오답노트에서 지우기 ✓</button>' +
            '</div>' +
          '</div></details>';
      }).join('');
    }
    main.innerHTML = html;
    $$('[data-rf]', main).forEach(function (b) {
      b.addEventListener('click', function () { SFX.play('click'); reviewFilter = b.getAttribute('data-rf'); viewReview(main); });
    });
    var rvRetry = $('#rv-retry');
    if (rvRetry) rvRetry.addEventListener('click', function () {
      SFX.play('whoosh');
      var items = shuffle(shown).slice(0, 12).map(function (w) { return wrap(w.type, ITEM_MAP[w.type + ':' + w.id]); }).filter(function (p) { return p.item; });
      startReviewRun(main, items, '오답 다시 풀기');
    });
    $$('[data-rv-del]', main).forEach(function (b) {
      b.addEventListener('click', function () { SFX.play('star'); STORE.removeWrong(b.getAttribute('data-rv-del')); toast('✓ 오답노트에서 졸업!', 'good', 1300); viewReview(main); renderTabs(); });
    });
    $$('[data-rv-one]', main).forEach(function (b) {
      b.addEventListener('click', function () {
        var key = b.getAttribute('data-rv-one');
        var t = key.slice(0, key.indexOf(':')), id = key.slice(key.indexOf(':') + 1);
        var item = ITEM_MAP[t + ':' + id];
        if (!item) return;
        SFX.play('whoosh');
        startReviewRun(main, [wrap(t, item)], '오답 한 문제 정복!');
      });
    });
  }
  function startReviewRun(main, items, label) {
    if (!items.length) return;
    startQuizFlow(main, {
      mode: 'review', u: 0, l: 0, queue: makeQueue(items, items.length), label: label,
      onExit: function () { go('#/review'); }
    });
  }

  /* ============================================================
     ⚖️ 헷갈림 비교 도감
     ============================================================ */
  var compareCat = '전체';
  function viewCompare(main) {
    var cards = window.CW_COMPARE || [];
    var cats = ['전체'];
    cards.forEach(function (c) { if (cats.indexOf(c.cat) < 0) cats.push(c.cat); });
    var shown = cards.filter(function (c) { return compareCat === '전체' || c.cat === compareCat; });
    var html = '<div class="section-title">⚖️ 헷갈림 비교 도감 <span class="chip blue">' + cards.length + '장</span></div>' +
      '<div class="small muted" style="margin:-4px 0 10px;font-weight:700">시험 단골 헷갈림을 나란히 놓고 비교하고, 💡 일상 비유로 한 방에 외워요!</div>' +
      '<div class="filter-chips" style="margin-bottom:14px">' + cats.map(function (c) {
        return '<button class="fchip' + (compareCat === c ? ' on' : '') + '" data-cc="' + h(c) + '">' + h(c) + '</button>';
      }).join('') + '</div>' +
      '<div class="compare-grid">' + shown.map(function (c) {
        var n = c.cols.length;
        var colsCls = n === 2 ? ' n2' : (n === 3 ? ' n3' : (n === 4 ? ' n4' : ''));
        return '<div class="cmp-card"><div class="cmp-head"><span class="ci">' + c.icon + '</span><h3>' + h(c.title) + '</h3><span class="chip" style="margin-left:auto">' + h(c.cat) + '</span></div>' +
          '<div class="cmp-cols3' + colsCls + '">' + c.cols.map(function (col) {
            return '<div class="cmp-box" style="--bc:' + col.color + '"><span class="tag">' + h(col.tag) + '</span><h4>' + h(col.name) + '</h4><ul>' + col.points.map(function (p) { return '<li>' + h(p) + '</li>'; }).join('') + '</ul></div>';
          }).join('') + '</div>' +
          '<div class="cmp-analogy">' + h(c.analogy) + '</div></div>';
      }).join('') + '</div>';
    main.innerHTML = html;
    $$('[data-cc]', main).forEach(function (b) {
      b.addEventListener('click', function () { SFX.play('click'); compareCat = b.getAttribute('data-cc'); viewCompare(main); });
    });
  }

  /* ============================================================
     🛒 코인 상점
     ============================================================ */
  var shopTab = 'titles';
  function viewShop(main) {
    var st = STORE.state();
    var html = '<div class="section-title">🛒 코인 상점 <span class="chip gold" style="margin-left:auto">🪙 ' + st.coins + ' 코인</span></div>' +
      '<div class="shop-tabs">' +
        '<button class="fchip' + (shopTab === 'titles' ? ' on' : '') + '" data-st="titles">🏷️ 칭호</button>' +
        '<button class="fchip' + (shopTab === 'auras' ? ' on' : '') + '" data-st="auras">🌈 오라 · 전투 테마</button>' +
        '<button class="fchip' + (shopTab === 'items' ? ' on' : '') + '" data-st="items">🎒 배틀 아이템</button>' +
      '</div><div class="shop-grid">';
    if (shopTab === 'titles') {
      META.TITLES.forEach(function (t) {
        var owned = STORE.ownsTitle(t.id);
        var equipped = st.shop.title === t.id;
        html += '<div class="shop-card' + (owned ? ' owned' : '') + (equipped ? ' equipped' : '') + '">' +
          '<div class="sc-icon">🏷️</div><div class="sc-name">' + h(t.name) + (equipped ? ' <span class="chip green">장착 중</span>' : '') + '</div>' +
          '<div class="sc-desc">' + h(t.desc) + '</div>' +
          '<div class="sc-foot"><span class="sc-price">' + (t.price === 0 ? '기본 제공' : '🪙 ' + t.price) + '</span>' +
          (owned ? (equipped ? '<button class="btn ghost sm" disabled>사용 중</button>' : '<button class="btn primary sm" data-equip-title="' + t.id + '">장착</button>')
                 : '<button class="btn primary sm" data-buy-title="' + t.id + '"' + (st.coins < t.price ? ' disabled' : '') + '>구매</button>') +
          '</div></div>';
      });
    } else if (shopTab === 'auras') {
      META.AURAS.forEach(function (a) {
        var owned = STORE.ownsAura(a.id);
        var equipped = st.shop.aura === a.id;
        html += '<div class="shop-card' + (owned ? ' owned' : '') + (equipped ? ' equipped' : '') + '" data-aura-preview="' + a.id + '">' +
          '<div class="swatch-row">' + a.sw.map(function (c) { return '<span class="swatch" style="background:' + c + '"></span>'; }).join('') + '</div>' +
          '<div class="sc-name">' + h(a.name) + (equipped ? ' <span class="chip green">장착 중</span>' : '') + '</div>' +
          '<div class="sc-desc">' + h(a.desc) + '</div>' +
          '<div class="sc-foot"><span class="sc-price">' + (a.price === 0 ? '기본 제공' : '🪙 ' + a.price) + '</span>' +
          (owned ? (equipped ? '<button class="btn ghost sm" disabled>사용 중</button>' : '<button class="btn primary sm" data-equip-aura="' + a.id + '">장착</button>')
                 : '<button class="btn primary sm" data-buy-aura="' + a.id + '"' + (st.coins < a.price ? ' disabled' : '') + '>구매</button>') +
          '</div></div>';
      });
    } else {
      META.ITEMS.forEach(function (it) {
        var n = st.inv[it.id] || 0;
        html += '<div class="shop-card' + (n > 0 ? ' owned' : '') + '">' +
          '<div class="sc-icon">' + it.icon + '</div><div class="sc-name">' + h(it.name) + (n > 0 ? ' <span class="chip green">보유 ×' + n + '</span>' : '') + '</div>' +
          '<div class="sc-desc">' + h(it.desc) + '</div>' +
          '<div class="sc-foot"><span class="sc-price">🪙 ' + it.price + '</span>' +
          '<button class="btn primary sm" data-buy-item="' + it.id + '"' + (st.coins < it.price ? ' disabled' : '') + '>구매</button>' +
          '</div></div>';
      });
    }
    html += '</div><div class="small muted" style="margin-top:14px;font-weight:700">🪙 코인은 레슨 클리어·보스 격파·스피드런·모의고사 합격으로 모을 수 있어요!</div>';
    main.innerHTML = html;
    $$('[data-st]', main).forEach(function (b) { b.addEventListener('click', function () { SFX.play('click'); shopTab = b.getAttribute('data-st'); viewShop(main); }); });
    $$('[data-buy-title]', main).forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-buy-title');
        if (STORE.buyTitle(id)) { SFX.play('purchase'); toast('🏷️ 칭호 구매 완료! 상점에서 장착해 보세요!', 'gold', 2000); viewShop(main); updatePills(true); }
        else { SFX.play('wrong'); toast('코인이 부족해요! 문제를 더 풀어 모아 봐요 💪', 'bad', 1900); }
      });
    });
    $$('[data-equip-title]', main).forEach(function (b) {
      b.addEventListener('click', function () { SFX.play('correct'); STORE.equipTitle(b.getAttribute('data-equip-title')); toast('🏷️ 칭호 장착 완료!', 'good', 1400); viewShop(main); });
    });
    $$('[data-buy-aura]', main).forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-buy-aura');
        if (STORE.buyAura(id)) { SFX.play('purchase'); toast('🌈 오라 구매 완료! 장착해서 테마를 바꿔 보세요!', 'gold', 2000); viewShop(main); updatePills(true); }
        else { SFX.play('wrong'); toast('코인이 부족해요!', 'bad', 1700); }
      });
    });
    $$('[data-equip-aura]', main).forEach(function (b) {
      b.addEventListener('click', function () { SFX.play('correct'); STORE.equipAura(b.getAttribute('data-equip-aura')); toast('🌈 전투 테마 변경 완료!', 'good', 1500); viewShop(main); });
    });
    $$('[data-buy-item]', main).forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-buy-item');
        if (STORE.buyItem(id)) { SFX.play('purchase'); toast('🎒 아이템 구매 완료!', 'gold', 1500); viewShop(main); updatePills(true); }
        else { SFX.play('wrong'); toast('코인이 부족해요!', 'bad', 1700); }
      });
    });
  }

  /* ============================================================
     📊 학습 통계 대시보드
     ============================================================ */
  function viewStats(main) {
    var st = STORE.state();
    var lvl = STORE.levelFromXp(st.xp);
    var rank = STORE.rankFromLevel(lvl);
    var s1 = st.stats.bySubject[1] || { solved: 0, correct: 0 };
    var s2 = st.stats.bySubject[2] || { solved: 0, correct: 0 };
    var acc = st.stats.solved ? Math.round(st.stats.correct / st.stats.solved * 100) : 0;
    var days = STORE.last7Days();
    var maxXp = Math.max(10, Math.max.apply(null, days.map(function (d) { return d.xp; })));
    var daily = STORE.dailyProgress();
    function subjBar(name, s, color) {
      var a = s.solved ? Math.round(s.correct / s.solved * 100) : 0;
      return '<div style="margin-bottom:12px"><div class="lvl-row"><span>' + name + '</span><span>' + a + '% (' + s.correct + '/' + s.solved + ')</span></div>' +
        '<div class="bar"><i style="width:' + a + '%;background:' + color + '"></i></div></div>';
    }
    var html = '<div class="section-title">📊 학습 대시보드</div>' +
      '<div class="card hero" style="margin-bottom:12px"><div class="hero-left"><div class="avatar">' + rank.icon + '</div>' +
        '<div><div class="hero-name">Lv.' + lvl + ' · ' + rank.name + '</div>' +
        '<div class="hero-rank">🔥 ' + STORE.effectiveStreak() + '일 연속 학습 · 총 ' + st.xp + ' XP · 🪙 ' + st.coins + ' 코인</div></div></div>' +
        '<div class="hero-right"><div class="lvl-row"><span>오늘의 XP 목표</span><span>' + daily.xp + ' / ' + daily.goal + '</span></div><div class="bar green"><i style="width:' + daily.pct + '%"></i></div></div></div>' +
      '<div class="stat-grid">' +
        '<div class="stat-card"><div class="st-label">📚 총 푼 문제</div><div class="st-value">' + st.stats.solved + '</div><div class="st-sub">정답 ' + st.stats.correct + '개</div></div>' +
        '<div class="stat-card"><div class="st-label">🎯 평균 정답률</div><div class="st-value">' + acc + '%</div><div class="st-sub">어제 대비 ' + (STORE.getTodayCompare().diff === null ? '첫 기록' : ((STORE.getTodayCompare().diff >= 0 ? '+' : '') + STORE.getTodayCompare().diff + '%')) + '</div></div>' +
        '<div class="stat-card"><div class="st-label">📕 오답노트</div><div class="st-value">' + STORE.wrongList().length + '</div><div class="st-sub">다시 맞히면 졸업!</div></div>' +
        '<div class="stat-card"><div class="st-label">⚡ 스피드런 최고</div><div class="st-value">' + (st.best.speedrun || 0) + '</div><div class="st-sub">O/X 최고 ' + (st.best.ox || 0) + '점</div></div>' +
        '<div class="stat-card"><div class="st-label">📝 모의고사 최고</div><div class="st-value">' + (st.best.examBest || 0) + '</div><div class="st-sub">합격선 평균 60점</div></div>' +
        '<div class="stat-card"><div class="st-label">👑 보스 격파</div><div class="st-value">' + Object.keys(st.bosses).filter(function (k) { return st.bosses[k] && st.bosses[k].cleared; }).length + ' / 6</div><div class="st-sub">유닛 보스 클리어</div></div>' +
      '</div>' +
      '<div class="card" style="margin-bottom:12px"><div class="section-title" style="font-size:16px">🎯 과목별 정답률</div>' +
        subjBar('🖥️ 1과목 · 컴퓨터 일반', s1, 'linear-gradient(90deg,#5b8cff,#3b5bdb)') +
        subjBar('📊 2과목 · 스프레드시트 일반', s2, 'linear-gradient(90deg,#a06bff,#7048e8)') +
      '</div>' +
      '<div class="card" style="margin-bottom:12px"><div class="section-title" style="font-size:16px">🗺️ 유닛별 정복 현황</div>' +
        META.UNITS.map(function (u) {
          var done = STORE.unitLessonsDone(u.id);
          var boss = st.bosses[u.id] && st.bosses[u.id].cleared;
          return '<div class="mastery-row"><span class="mr-name">' + u.icon + ' Unit ' + u.id + ' ' + h(u.title) + '</span>' +
            '<div class="mr-bar"><i style="width:' + (done / 5 * 100) + '%;background:linear-gradient(90deg,' + u.c1 + ',' + u.c2 + ')"></i></div>' +
            '<span class="mr-val">' + done + '/5' + (boss ? ' 👑' : '') + '</span></div>';
        }).join('') +
      '</div>' +
      '<div class="card" style="margin-bottom:12px"><div class="section-title" style="font-size:16px">📅 최근 7일 학습 기록</div>' +
        '<div class="history-bars">' + days.map(function (d) {
          return '<div class="hbar" title="' + d.day + '"><b>' + (d.xp || '') + '</b><i style="height:' + Math.max(3, (d.xp / maxXp) * 100) + '%"></i><span>' + d.label + '</span></div>';
        }).join('') + '</div>' +
        '<div class="small muted" style="font-weight:700;margin-top:6px">막대 위 숫자 = 그날 얻은 XP · 오늘 ' + daily.xp + ' XP</div>' +
      '</div>' +
      '<div class="card"><div class="section-title" style="font-size:16px">⚙️ 기록 관리</div>' +
        '<div class="small muted" style="font-weight:700;margin-bottom:10px">진행도·코인·오답노트·일별 기록이 이 기기에 저장돼요. (인터넷 없이 100% 오프라인 동작)</div>' +
        '<button class="btn danger sm" id="st-reset">모든 기록 초기화</button></div>';
    main.innerHTML = html;
    $('#st-reset').addEventListener('click', function () {
      openConfirm('모든 기록을 초기화할까요?', '레벨·코인·상점 아이템·오답노트·일별 기록이 모두 사라지고 되돌릴 수 없어요.', '초기화', function () {
        SFX.play('wrong');
        STORE.resetAll();
        document.body.setAttribute('data-aura', 'a_default');
        toast('기록을 초기화했어요.', '', 1600);
        viewStats(main); updatePills(false); renderTabs();
      });
    });
  }

  /* ============================================================
     공용 모달 (확인 / 관리자)
     ============================================================ */
  function openConfirm(title, msg, okLabel, onOk) {
    var bd = document.createElement('div'); bd.className = 'modal-backdrop';
    bd.innerHTML = '<div class="modal" style="max-width:420px"><div class="modal-head"><h3>' + h(title) + '</h3><button class="modal-close" data-x>✕</button></div>' +
      '<p style="font-size:14px;line-height:1.6;color:var(--txt-2);font-weight:700;margin:0 0 16px">' + h(msg) + '</p>' +
      '<div style="display:flex;gap:8px"><button class="btn ghost" data-x style="flex:1">취소</button><button class="btn danger" id="cf-ok" style="flex:1">' + h(okLabel) + '</button></div></div>';
    document.body.appendChild(bd);
    $$('[data-x]', bd).forEach(function (b) { b.addEventListener('click', function () { SFX.play('click'); bd.remove(); }); });
    $('#cf-ok', bd).addEventListener('click', function () { SFX.play('click'); bd.remove(); onOk(); });
  }

  /* ---------- 👑 관리자 모드 (솔티드 SHA-256 게이트) ---------- */
  function closeModals() { $$('.modal-backdrop').forEach(function (e) { e.remove(); }); }
  function openAdmin() {
    var unlocked = false;
    try { unlocked = sessionStorage.getItem('cw_admin') === '1'; } catch (e) {}
    if (unlocked) renderAdminDashboard(); else renderAdminGate();
  }
  function renderAdminGate() {
    closeModals();
    var bd = document.createElement('div'); bd.className = 'modal-backdrop';
    bd.innerHTML = '<div class="modal" id="admin-modal" style="max-width:440px">' +
      '<div class="modal-head"><h3>👑 관리자 모드</h3><button class="modal-close" data-x>✕</button></div>' +
      '<div class="lock-icon">🔐</div>' +
      '<p class="small muted" style="text-align:center;font-weight:700;margin:0 0 10px">관리자 비밀번호를 입력하면 방문자·풀이 통계를 볼 수 있어요.<br>(비밀번호는 SHA-256 해시로만 검증·저장됩니다)</p>' +
      '<form id="admin-form"><div class="field"><input type="password" id="admin-pw" placeholder="관리자 비밀번호" autocomplete="off" autofocus></div>' +
      '<div class="small" id="admin-err" style="color:#ff9c9c;font-weight:800;min-height:18px;margin:0 0 6px"></div>' +
      '<button class="btn primary wide" type="submit">잠금 해제 🔓</button></form></div>';
    document.body.appendChild(bd);
    $$('[data-x]', bd).forEach(function (b) { b.addEventListener('click', function () { bd.remove(); }); });
    var form = $('#admin-form', bd), input = $('#admin-pw', bd), err = $('#admin-err', bd);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var v = input.value;
      if (!v) { input.focus(); return; }
      if (STORE.checkAdminPassword(v)) {
        try { sessionStorage.setItem('cw_admin', '1'); } catch (e) {}
        SFX.play('correct');
        renderAdminDashboard();
      } else {
        SFX.play('wrong');
        err.textContent = '❌ 비밀번호가 일치하지 않아요!';
        var m = $('#admin-modal', bd); if (m) { m.classList.remove('shake-x'); void m.offsetWidth; m.classList.add('shake-x'); }
        input.value = ''; input.focus();
      }
    });
    setTimeout(function () { try { input.focus(); } catch (e) {} }, 60);
  }
  function localStatsSummary() {
    var st = STORE.state();
    var acc = st.stats.solved ? Math.round(st.stats.correct / st.stats.solved * 100) : 0;
    var bySub = st.stats.bySubject;
    return {
      visits: st.visits || 0, solved: st.stats.solved, correct: st.stats.correct, accuracy: acc,
      unique: 1,
      subjects: {
        '1': { solved: (bySub[1] || {}).solved || 0, correct: (bySub[1] || {}).correct || 0 },
        '2': { solved: (bySub[2] || {}).solved || 0, correct: (bySub[2] || {}).correct || 0 }
      },
      modes: st.stats.byMode,
      recent: (st.localEvents || []).slice(0, 30)
    };
  }
  function renderAdminDashboard() {
    closeModals();
    var loc = localStatsSummary();
    var online = !!STORE.API_BASE;
    var bd = document.createElement('div'); bd.className = 'modal-backdrop';
    bd.innerHTML = '<div class="modal wide" id="admin-modal">' +
      '<div class="modal-head"><h3>👑 관리자 대시보드</h3><button class="modal-close" data-x>✕</button></div>' +
      '<div id="admin-body"></div></div>';
    document.body.appendChild(bd);
    $$('[data-x]', bd).forEach(function (b) { b.addEventListener('click', function () { SFX.play('click'); bd.remove(); }); });
    renderAdminBody();
    if (online) loadServer();

    function kpi(label, value, sub) {
      return '<div class="stat-card"><div class="st-label">' + label + '</div><div class="st-value">' + value + '</div><div class="st-sub">' + (sub || '') + '</div></div>';
    }
    function feedHTML(events, isServer) {
      if (!events || !events.length) return '<div class="small muted" style="font-weight:700;padding:8px">아직 기록이 없어요.</div>';
      var icons = { visit: '👋', lesson_complete: '🏆', question_answer: '📝', boss_clear: '⚔️', mock_exam: '📝', speedrun: '⚡', ox_speed: '🃏', mc4_complete: '🎯' };
      var labels = { visit: '방문', lesson_complete: '레슨 클리어', question_answer: '문제 풀이', boss_clear: '보스 격파', mock_exam: '모의고사', speedrun: '스피드런', ox_speed: 'O/X 스피드', mc4_complete: '4지선다 완료' };
      var modeNames = { lesson: '🏠 레슨', boss: '⚔️ 보스', speedrun: '⚡ 스피드런', ox: '🃏 O/X', mc4: '🎯 4지선다', exam: '📝 모의고사', review: '📕 오답 복습' };
      return events.map(function (ev) {
        var t = ev.type || 'visit';
        var ic = icons[t] || '•';
        var txt = labels[t] || t;
        if (t === 'question_answer') txt += ' · ' + (ev.subject == 1 ? '컴퓨터 일반' : (ev.subject == 2 ? '스프레드시트' : '공통')) + ' · <span class="' + (ev.correct ? 'ok' : 'no') + '">' + (ev.correct ? '정답 ✓' : '오답 ✗') + '</span>' + (ev.mode ? ' <span style="color:var(--muted)">(' + h(modeNames[ev.mode] || ev.mode) + ')</span>' : '');
        else if (t === 'lesson_complete') txt += ' · Unit ' + ev.u + '-' + ev.l + ' ⭐' + (ev.stars || '') + ' · 정답률 ' + (ev.accuracy || 0) + '%';
        else if (t === 'boss_clear') txt += ' · ' + h(ev.boss || ('Unit ' + ev.unit)) + ' · 콤보 x' + (ev.combo || 0);
        else if (t === 'mock_exam') txt += ' · ' + (ev.pass ? '<span class="ok">합격 🏆</span>' : '<span class="no">불합격</span>') + ' · 평균 ' + (ev.score || 0) + '점 (1과목 ' + (ev.s1 || 0) + ' / 2과목 ' + (ev.s2 || 0) + ')';
        else if (t === 'speedrun' || t === 'ox_speed') txt += ' · ' + (ev.score || 0) + '점';
        else if (t === 'mc4_complete') txt += ' · ' + (ev.subject == 1 ? '컴퓨터 일반' : (ev.subject == 2 ? '스프레드시트' : '전체 혼합')) + ' · 정답률 ' + (ev.accuracy || 0) + '% (' + (ev.total || 0) + '문항)';
        var tm = ev.ts ? STORE.fmtTime(ev.ts) + (isServer && ev.day ? ' (' + ev.day.slice(5) + ')' : '') : '';
        return '<div class="feed-row"><span class="fd-ic">' + ic + '</span><span class="fd-txt">' + txt + '</span><span class="fd-time">' + tm + '</span></div>';
      }).join('');
    }
    function subjBars(subjects) {
      var a = subjects && subjects['1'] ? subjects['1'] : { solved: 0, correct: 0 };
      var b = subjects && subjects['2'] ? subjects['2'] : { solved: 0, correct: 0 };
      function bar(name, s, col) {
        var acc = s.solved ? Math.round(s.correct / s.solved * 100) : 0;
        return '<div style="margin-bottom:8px"><div class="lvl-row"><span>' + name + '</span><span>' + acc + '% (' + s.solved + '문항)</span></div><div class="bar"><i style="width:' + acc + '%;background:' + col + '"></i></div></div>';
      }
      return bar('🖥️ 컴퓨터 일반', a, 'linear-gradient(90deg,#5b8cff,#3b5bdb)') + bar('📊 스프레드시트 일반', b, 'linear-gradient(90deg,#a06bff,#7048e8)');
    }
    function modeBars(modes) {
      var map;
      if (Array.isArray(modes)) {
        map = {};
        modes.forEach(function (m) { if (m && m.mode) map[m.mode] = m.count || 0; });
      } else {
        map = modes || {};
      }
      var keys = Object.keys(map);
      if (!keys.length) return '<div class="small muted" style="font-weight:700">아직 기록이 없어요.</div>';
      var max = Math.max.apply(null, keys.map(function (k) { return map[k] || 0; }));
      var names = { lesson: '🏠 레슨', boss: '⚔️ 보스', speedrun: '⚡ 스피드런', ox: '🃏 O/X', mc4: '🎯 4지선다', exam: '📝 모의고사', review: '📕 오답 복습' };
      keys.sort(function (a, b) { return (map[b] || 0) - (map[a] || 0); });
      return keys.map(function (k) {
        return '<div class="lvl-row"><span>' + (names[k] || h(k)) + '</span><span>' + (map[k] || 0) + '회</span></div><div class="bar" style="height:8px;margin-bottom:8px"><i style="width:' + Math.round((map[k] || 0) / max * 100) + '%"></i></div>';
      }).join('');
    }
    function renderAdminBody(server) {
      var body = $('#admin-body', bd);
      if (!body) return;
      var s = server || null;
      var banner;
      if (online) {
        banner = s ? '<div class="admin-banner online">🟢 서버 실시간 통계 연결됨 — 방문·풀이 기록을 서버에서 불러왔어요!</div>'
                   : '<div class="admin-banner online" id="srv-banner">🔄 서버 통계 불러오는 중…</div>';
      } else {
        banner = '<div class="admin-banner offline">🟡 오프라인 모드 — APK(또는 file://)에서는 이 기기의 기록만 표시합니다. (인터넷 권한 없음 · 100% 오프라인)</div>';
      }
      var html = banner;
      // 서버 통계
      if (online && s) {
        html += '<div class="section-title" style="font-size:16px">🌐 서버 전체 통계</div>' +
          '<div class="stat-grid">' +
            kpi('👋 총 방문', s.total_visits || 0, '오늘 ' + (s.today_visits || 0) + '회') +
            kpi('🙋 순 방문자', s.unique_visitors || 0, '기기 기준 익명 ID') +
            kpi('📝 총 풀이', s.total_solved || 0, '전체 문제 풀이 수') +
            kpi('🎯 평균 정답률', (s.overall_accuracy || 0) + '%', '정답 ' + (s.total_correct || 0) + '개') +
          '</div>' +
          '<div class="card" style="padding:14px;margin-bottom:10px"><div class="section-title" style="font-size:14px">🎯 과목별 정답률</div>' + subjBars(s.subjects) + '</div>' +
          '<div class="card" style="padding:14px;margin-bottom:10px"><div class="section-title" style="font-size:14px">🔥 인기 모드</div>' + modeBars(s.modes) + '</div>' +
          (s.daily && s.daily.length ? '<div class="card" style="padding:14px;margin-bottom:10px"><div class="section-title" style="font-size:14px">📅 최근 7일 방문</div><div class="history-bars" style="height:90px">' + (function () {
            var maxV = Math.max(1, Math.max.apply(null, s.daily.map(function (d) { return d.visits || 0; })));
            return s.daily.map(function (d) { return '<div class="hbar"><b>' + (d.visits || '') + '</b><i style="height:' + Math.max(3, (d.visits || 0) / maxV * 100) + '%"></i><span>' + h((d.day || '').slice(5)) + '</span></div>'; }).join('');
          })() + '</div></div>' : '') +
          '<div class="card" style="padding:14px;margin-bottom:10px"><div class="section-title" style="font-size:14px">🕒 최근 활동 <span class="small muted" style="font-weight:700">(서버 · 최신 30건)</span></div><div class="admin-feed">' + feedHTML(s.recent, true) + '</div></div>';
      } else if (online && !s) {
        html += '<div class="card" style="padding:14px;margin-bottom:10px"><div class="spinner-line small muted" style="font-weight:700">⏳ 서버 통계를 불러오는 중이에요…</div></div>';
      }
      // 로컬 통계
      html += '<div class="section-title" style="font-size:16px">📱 이 기기 기록</div>' +
        '<div class="stat-grid">' +
          kpi('👋 앱 실행(방문)', loc.visits, '이 기기에서 연 횟수') +
          kpi('📝 이 기기 풀이', loc.solved, '정답 ' + loc.correct + '개') +
          kpi('🎯 이 기기 정답률', loc.accuracy + '%', '') +
          kpi('📕 오답노트', STORE.wrongList().length, '복습 대기') +
        '</div>' +
        '<div class="card" style="padding:14px;margin-bottom:10px"><div class="section-title" style="font-size:14px">🎯 이 기기 과목별 정답률</div>' + subjBars(loc.subjects) + '</div>' +
        '<div class="card" style="padding:14px;margin-bottom:10px"><div class="section-title" style="font-size:14px">🔥 이 기기 인기 모드</div>' + modeBars(loc.modes) + '</div>' +
        '<div class="card" style="padding:14px;margin-bottom:10px"><div class="section-title" style="font-size:14px">🕒 이 기기 최근 활동 <span class="small muted" style="font-weight:700">(최신 30건)</span></div><div class="admin-feed">' + feedHTML(loc.recent, false) + '</div></div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
          (online ? '<button class="btn primary sm" id="adm-refresh">🔄 서버 새로고침</button>' : '') +
          '<button class="btn danger sm" id="adm-reset">이 기기 기록 초기화</button>' +
          '<button class="btn ghost sm" id="adm-lock">🔒 잠금</button>' +
        '</div>';
      body.innerHTML = html;
      var rf = $('#adm-refresh', body);
      if (rf) rf.addEventListener('click', function () { SFX.play('click'); loadServer(); });
      var rs = $('#adm-reset', body);
      if (rs) rs.addEventListener('click', function () {
        openConfirm('이 기기 기록을 초기화할까요?', '레벨·코인·오답노트·일별 기록이 모두 사라져요. (서버 통계에는 영향 없음)', '초기화', function () {
          STORE.resetAll(); document.body.setAttribute('data-aura', 'a_default');
          updatePills(false); renderTabs(); loadServer(); renderAdminBody(lastServer); toast('이 기기 기록을 초기화했어요.', '', 1500);
        });
      });
      var rl = $('#adm-lock', body);
      if (rl) rl.addEventListener('click', function () {
        try { sessionStorage.removeItem('cw_admin'); } catch (e) {}
        SFX.play('click'); closeModals(); renderTabs();
      });
    }
    var lastServer = null;
    function loadServer() {
      if (!online) return;
      STORE.fetchServerStats().then(function (data) {
        lastServer = data;
        renderAdminBody(data);
      }).catch(function () {
        lastServer = null;
        renderAdminBody(null);
        var bb = $('#srv-banner');
        if (bb) { bb.className = 'admin-banner offline'; bb.textContent = '🟡 서버에 연결하지 못했어요 — 이 기기 기록만 표시합니다.'; }
      });
    }
  }

  /* ============================================================
     전역 키보드
     ============================================================ */
  document.addEventListener('keydown', function (ev) {
    var modalOpen = !!$('.modal-backdrop');
    var sheetOpen = !!$('.sheet');
    // 관리자 비밀번호 입력 중에는 다른 키 가로채지 않음 (Enter는 form submit)
    var ae = document.activeElement;
    if (ae && ae.tagName === 'INPUT') return;

    if (sheetOpen) {
      if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); if (activeSheetContinue) activeSheetContinue(); }
      return;
    }
    if (modalOpen) {
      if (ev.key === 'Escape') closeModals();
      return;
    }
    if (route.name === 'lesson' || route.name === 'bossBattle' || route.name === 'speedrun' || route.name === 'ox' || route.name === 'mc4') {
      if (!session || session.answered || session.ended) return;
      var c = session.queue ? session.queue[session.idx] : null;
      if (!c) return;
      if (c.t === 'ox') {
        if (ev.key === 'ArrowLeft' || ev.key === 'o' || ev.key === 'O') {
          var bo = $('.ox-btn.o'); if (bo) { ev.preventDefault(); bo.click(); }
        } else if (ev.key === 'ArrowRight' || ev.key === 'x' || ev.key === 'X') {
          var bx = $('.ox-btn.x'); if (bx) { ev.preventDefault(); bx.click(); }
        }
      } else if (ev.key >= '1' && ev.key <= '4') {
        var idx = parseInt(ev.key, 10) - 1;
        var ob = $('.opt[data-idx="' + idx + '"]');
        if (ob && !ob.disabled) { ev.preventDefault(); ob.click(); }
      }
    }
    if (route.name === 'exam') {
      if (ev.key === 'ArrowLeft') { var p = $('#ex-prev'); if (p && !p.disabled) p.click(); }
      if (ev.key === 'ArrowRight') { var n = $('#ex-next'); if (n) n.click(); }
    }
  });

  /* ============================================================
     부트
     ============================================================ */
  // Android 뒤로가기 버튼: 모달/시트 닫기 → 홈으로 → (홈이면) false(앱 종료)
  window.__cwBack = function () {
    try {
      if ($('.modal-backdrop')) { closeModals(); return true; }
      if ($('.sheet')) { if (activeSheetContinue) activeSheetContinue(); return true; }
      if ($('.boss-overlay')) return true;
      if (route.name !== 'home') { clearTimers(); go('#/home'); return true; }
    } catch (e) {}
    return false;
  };

  function boot() {
    // 저장된 오라 적용
    try {
      var aura = STORE.state().shop.aura || 'a_default';
      document.body.setAttribute('data-aura', aura);
    } catch (e) {}
    STORE.subscribe(function () { updatePills(false); });
    window.addEventListener('hashchange', onRoute);
    if (!location.hash) location.hash = '#/home';
    STORE.trackVisit();
    onRoute();
    // 첫 사용자 상호작용에 AudioContext 활성화
    var unlock = function () { SFX.unlock(); document.removeEventListener('pointerdown', unlock); document.removeEventListener('keydown', unlock); };
    document.addEventListener('pointerdown', unlock);
    document.addEventListener('keydown', unlock);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
