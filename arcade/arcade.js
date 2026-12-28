/* ============================================================
   1초겜 아케이드 · QUICK ARCADE — core (portal + player shell)
   Leaderboard: server SQLite API (/api/arcade/scores) + local fallback
   ============================================================ */
(function () {
  'use strict';

  var W = 480, H = 720;

  /* ---------------- Utilities ---------------- */
  function starPath(ctx, points, outer, inner) {
    ctx.beginPath();
    for (var i = 0; i < points * 2; i++) {
      var r = i % 2 === 0 ? outer : inner;
      var a = (Math.PI * i) / points - Math.PI / 2;
      var x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  var U = {
    TAU: Math.PI * 2,
    clamp: function (v, a, b) { return v < a ? a : (v > b ? b : v); },
    lerp: function (a, b, t) { return a + (b - a) * t; },
    damp: function (a, b, lambda, dt) { return a + (b - a) * (1 - Math.exp(-lambda * dt)); },
    rand: function (a, b) {
      if (a === undefined) a = 1;
      if (b === undefined) return Math.random() * a;
      return a + Math.random() * (b - a);
    },
    randInt: function (a, b) { return Math.floor(a + Math.random() * (b - a + 1)); },
    pick: function (arr) { return arr[Math.floor(Math.random() * arr.length)]; },
    easeOut: function (t) { t = U.clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); },
    easeInOut: function (t) { t = U.clamp(t, 0, 1); return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; },
    rr: function (ctx, x, y, w, h, r) {
      r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    },
    fillRR: function (ctx, x, y, w, h, r, color) {
      U.rr(ctx, x, y, w, h, r);
      ctx.fillStyle = color;
      ctx.fill();
    },
    strokeRR: function (ctx, x, y, w, h, r, color, lw) {
      U.rr(ctx, x, y, w, h, r);
      ctx.strokeStyle = color;
      ctx.lineWidth = lw || 1;
      ctx.stroke();
    },
    circle: function (ctx, x, y, r, color) {
      if (r <= 0) return;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    },
    ellipse: function (ctx, x, y, rx, ry, color) {
      if (rx <= 0 || ry <= 0) return;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    },
    star: function (ctx, x, y, points, outer, inner, rot, color) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot || 0);
      starPath(ctx, points, outer, inner);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.restore();
    },
    text: function (ctx, str, x, y, o) {
      o = o || {};
      var size = o.size || 16;
      var weight = o.weight || 800;
      var color = o.color || '#fff';
      var align = o.align || 'center';
      var baseline = o.baseline || 'middle';
      var font = o.font || 'Jua, "Noto Sans KR", sans-serif';
      ctx.save();
      if (o.alpha !== undefined) ctx.globalAlpha *= o.alpha;
      ctx.font = weight + ' ' + size + 'px ' + font;
      ctx.textAlign = align;
      ctx.textBaseline = baseline;
      if (o.stroke) {
        ctx.lineJoin = 'round';
        ctx.lineWidth = o.strokeW || Math.max(3, size * 0.28);
        ctx.strokeStyle = o.stroke;
        ctx.strokeText(str, x, y);
      }
      ctx.fillStyle = color;
      ctx.fillText(str, x, y);
      ctx.restore();
    },
    fmt1: function (n) { return (Math.round(n * 10) / 10).toFixed(1); },
    fmt2: function (n) { return (Math.round(n * 100) / 100).toFixed(2); },
    esc: function (s) {
      return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
      });
    }
  };

  /* ---------------- Sanitizers / validators ---------------- */
  function cleanText(raw, maxlen) {
    var s = String(raw == null ? '' : raw);
    s = s.replace(/[\u0000-\u001f\u007f]/g, '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
    try { s = Array.from(s).slice(0, maxlen).join(''); } catch (e) { s = s.slice(0, maxlen); }
    return s;
  }
  function validScore(v) {
    return typeof v === 'number' && isFinite(v) && v >= 0 && v <= 1000000;
  }

  /* ---------------- Particles ---------------- */
  function Particles() { this.list = []; }
  Particles.prototype.emit = function (x, y, o) {
    o = o || {};
    var n = o.count == null ? 10 : o.count;
    var colors = o.colors || ['#ffffff'];
    var sp = o.speed || [60, 220];
    var lifeRange = o.life || [0.3, 0.8];
    var sizeRange = o.size || [3, 7];
    for (var i = 0; i < n; i++) {
      var a = o.angle ? U.rand(o.angle[0], o.angle[1]) : U.rand(0, U.TAU);
      var s = U.rand(sp[0], sp[1]);
      var life = U.rand(lifeRange[0], lifeRange[1]);
      this.list.push({
        x: x + (o.jx ? U.rand(-o.jx, o.jx) : 0),
        y: y + (o.jy ? U.rand(-o.jy, o.jy) : 0),
        vx: Math.cos(a) * s + (o.vx || 0),
        vy: Math.sin(a) * s + (o.vy || 0),
        life: life, max: life,
        size: U.rand(sizeRange[0], sizeRange[1]),
        color: U.pick(colors),
        g: o.gravity == null ? 420 : o.gravity,
        drag: o.drag || 0,
        shape: o.shape || 'circle',
        rot: U.rand(0, U.TAU),
        vr: U.rand(-8, 8),
        text: o.texts ? U.pick(o.texts) : null
      });
    }
  };
  Particles.prototype.update = function (dt) {
    var l = this.list;
    for (var i = l.length - 1; i >= 0; i--) {
      var p = l[i];
      p.life -= dt;
      if (p.life <= 0) { l.splice(i, 1); continue; }
      p.vy += p.g * dt;
      if (p.drag) { var d = Math.max(0, 1 - p.drag * dt); p.vx *= d; p.vy *= d; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
    }
  };
  Particles.prototype.draw = function (ctx) {
    var l = this.list;
    for (var i = 0; i < l.length; i++) {
      var p = l[i];
      var a = U.clamp(p.life / p.max, 0, 1);
      ctx.save();
      ctx.globalAlpha *= a;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      if (p.shape === 'rect') {
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 1.5);
      } else if (p.shape === 'ring') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.5, p.size * 0.32);
        ctx.beginPath();
        ctx.arc(0, 0, p.size * (1.9 - a), 0, U.TAU);
        ctx.stroke();
      } else if (p.shape === 'star') {
        starPath(ctx, 5, p.size * 1.5, p.size * 0.68);
        ctx.fillStyle = p.color;
        ctx.fill();
      } else if (p.shape === 'text') {
        ctx.font = '900 ' + (p.size * 2.4) + 'px Jua, "Noto Sans KR", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, 0, 0);
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, U.TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  };
  Particles.prototype.clear = function () { this.list.length = 0; };

  /* ---------------- Audio (Web Audio, all synthesized) ---------------- */
  var audio = {
    ctx: null,
    master: null,
    muted: false,
    ready: function () {
      if (this.muted) return false;
      if (!this.ctx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        try {
          this.ctx = new AC();
          this.master = this.ctx.createGain();
          this.master.gain.value = 0.62;
          this.master.connect(this.ctx.destination);
        } catch (e) { this.ctx = null; return false; }
      }
      if (this.ctx.state === 'suspended') {
        try { this.ctx.resume(); } catch (e) {}
      }
      return true;
    },
    tone: function (freq, dur, o) {
      o = o || {};
      dur = dur || 0.1;
      if (!this.ready()) return;
      try {
        var c = this.ctx;
        var t0 = c.currentTime + (o.delay || 0);
        var osc = c.createOscillator();
        var g = c.createGain();
        osc.type = o.type || 'sine';
        osc.frequency.setValueAtTime(Math.max(20, freq), t0);
        if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t0 + dur);
        var vol = o.vol == null ? 0.35 : o.vol;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + Math.min(0.014, dur * 0.3));
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(g);
        g.connect(this.master);
        osc.start(t0);
        osc.stop(t0 + dur + 0.03);
      } catch (e) {}
    },
    noise: function (dur, o) {
      o = o || {};
      dur = dur || 0.2;
      if (!this.ready()) return;
      try {
        var c = this.ctx;
        var t0 = c.currentTime + (o.delay || 0);
        var len = Math.max(1, Math.floor(c.sampleRate * dur));
        var buf = c.createBuffer(1, len, c.sampleRate);
        var d = buf.getChannelData(0);
        for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        var src = c.createBufferSource();
        src.buffer = buf;
        var f = c.createBiquadFilter();
        f.type = o.type || 'bandpass';
        f.frequency.setValueAtTime(o.freq || 1200, t0);
        if (o.to) f.frequency.exponentialRampToValueAtTime(Math.max(40, o.to), t0 + dur);
        f.Q.value = o.q || 0.8;
        var g = c.createGain();
        var vol = o.vol == null ? 0.3 : o.vol;
        g.gain.setValueAtTime(Math.max(0.0002, vol), t0);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        src.connect(f);
        f.connect(g);
        g.connect(this.master);
        src.start(t0);
        src.stop(t0 + dur + 0.03);
      } catch (e) {}
    },
    play: function (name) {
      switch (name) {
        case 'tap': this.tone(540, 0.06, { type: 'triangle', vol: 0.24 }); break;
        case 'tapL': this.tone(440, 0.06, { type: 'triangle', vol: 0.28 }); break;
        case 'tapR': this.tone(580, 0.06, { type: 'triangle', vol: 0.28 }); break;
        case 'pop': this.tone(340, 0.09, { type: 'sine', to: 660, vol: 0.28 }); break;
        case 'coin': this.tone(980, 0.07, { type: 'square', vol: 0.1 }); this.tone(1480, 0.13, { type: 'square', vol: 0.1, delay: 0.06 }); break;
        case 'ding': this.tone(880, 0.14, { type: 'triangle', vol: 0.22 }); break;
        case 'perfect': [660, 880, 1320].forEach(function (f, i) { audio.tone(f, 0.16, { type: 'triangle', vol: 0.22, delay: i * 0.055 }); }); break;
        case 'good': this.tone(660, 0.1, { vol: 0.24 }); this.tone(990, 0.14, { vol: 0.2, delay: 0.07 }); break;
        case 'bad': this.tone(240, 0.18, { type: 'square', to: 130, vol: 0.16 }); break;
        case 'crash': this.noise(0.26, { type: 'lowpass', freq: 900, to: 140, vol: 0.5 }); this.tone(110, 0.22, { type: 'square', to: 55, vol: 0.22 }); break;
        case 'slip': this.tone(420, 0.28, { type: 'sawtooth', to: 120, vol: 0.18 }); break;
        case 'whoosh': this.noise(0.22, { type: 'bandpass', freq: 500, to: 2400, q: 1.2, vol: 0.26 }); break;
        case 'jump': this.tone(300, 0.18, { type: 'sine', to: 780, vol: 0.24 }); break;
        case 'land': this.tone(160, 0.1, { type: 'sine', to: 90, vol: 0.28 }); break;
        case 'snap': this.noise(0.12, { type: 'highpass', freq: 1800, vol: 0.42 }); this.tone(520, 0.3, { type: 'triangle', to: 70, vol: 0.22 }); break;
        case 'tear': this.noise(0.36, { type: 'highpass', freq: 1200, to: 3200, vol: 0.48 }); this.tone(800, 0.25, { type: 'sawtooth', to: 150, vol: 0.13 }); break;
        case 'sizzle': this.noise(0.5, { type: 'highpass', freq: 3500, vol: 0.16 }); break;
        case 'splash': this.noise(0.32, { type: 'lowpass', freq: 1200, to: 280, vol: 0.34 }); break;
        case 'tick': this.tone(1050, 0.03, { type: 'square', vol: 0.07 }); break;
        case 'warn': this.tone(760, 0.09, { type: 'square', vol: 0.11 }); break;
        case 'win': [523, 659, 784, 1046].forEach(function (f, i) { audio.tone(f, 0.18, { type: 'triangle', vol: 0.22, delay: i * 0.07 }); }); break;
        case 'over': [440, 330, 247].forEach(function (f, i) { audio.tone(f, 0.26, { type: 'triangle', vol: 0.2, delay: i * 0.11 }); }); break;
        case 'streak': this.tone(1100 + Math.random() * 400, 0.05, { type: 'triangle', vol: 0.13 }); break;
        case 'dash': this.noise(0.16, { type: 'bandpass', freq: 700, to: 3200, q: 1.4, vol: 0.28 }); this.tone(260, 0.16, { type: 'sine', to: 900, vol: 0.18 }); break;
      }
    }
  };

  /* ---------------- LeaderboardService ----------------
     Primary: same-origin SQLite API (/api/arcade/scores).
     Fallback: localStorage (when server is unreachable / static hosting).
     Methods return Promises; swap _fetch* internals to change backend. */
  function fromServerRow(r) {
    return {
      uid: 's' + r.id,
      sid: r.id,
      nick: String(r.nickname == null ? '' : r.nickname),
      score: Number(r.score),
      label: String(r.metric_display == null ? '' : r.metric_display),
      detail: String(r.detail == null ? '' : r.detail),
      date: (Number(r.created_at) || 0) * 1000
    };
  }

  function LeaderboardService(opts) {
    opts = opts || {};
    this.apiBase = opts.apiBase || '/api/arcade/scores';
    this.localKey = opts.localKey || 'quick_arcade_leaderboard_v1';
    this.nicknameKey = opts.nicknameKey || 'quick_arcade_nickname_v1';
    this.max = opts.max || 10;
    this.orders = {};
    this.storage = opts.storage || window.localStorage;
    this.defaultNickname = opts.defaultNickname || '예준';
    this.listeners = [];
    this.mode = 'unknown'; // 'remote' (server SQLite) | 'local' (fallback)
    this.cache = {};
    this.loadedAt = 0;
    this._recent = {};
    this._restoreRecent();
  }
  LeaderboardService.prototype.configure = function (orders) {
    for (var k in orders) if (Object.prototype.hasOwnProperty.call(orders, k)) this.orders[k] = orders[k];
  };
  LeaderboardService.prototype.onChange = function (fn) { this.listeners.push(fn); };
  LeaderboardService.prototype._emit = function (type) {
    this.listeners.forEach(function (fn) { try { fn(type); } catch (e) {} });
  };
  LeaderboardService.prototype._order = function (gameId) { return this.orders[gameId] === 'asc' ? 'asc' : 'desc'; };
  LeaderboardService.prototype._better = function (gameId, a, b) {
    return this._order(gameId) === 'asc' ? a < b : a > b;
  };
  LeaderboardService.prototype._sorted = function (gameId, arr) {
    var order = this._order(gameId);
    return arr.slice().sort(function (x, y) {
      if (x.score === y.score) return (x.date || 0) - (y.date || 0);
      return order === 'asc' ? x.score - y.score : y.score - x.score;
    });
  };
  LeaderboardService.prototype.listSync = function (gameId) { return this.cache[gameId] || []; };
  LeaderboardService.prototype.list = function (gameId) { return Promise.resolve(this.listSync(gameId)); };
  LeaderboardService.prototype.topSync = function (gameId, n) { return this.listSync(gameId).slice(0, n == null ? 3 : n); };
  LeaderboardService.prototype.top = function (gameId, n) { return Promise.resolve(this.topSync(gameId, n)); };
  LeaderboardService.prototype.totalRecords = function () {
    var n = 0;
    for (var k in this.cache) if (Array.isArray(this.cache[k])) n += this.cache[k].length;
    return n;
  };
  LeaderboardService.prototype.qualifiesSync = function (gameId, score) {
    if (!validScore(score)) return false;
    var arr = this.listSync(gameId);
    if (arr.length < this.max) return true;
    return this._better(gameId, score, arr[this.max - 1].score);
  };
  LeaderboardService.prototype.qualifies = function (gameId, score) { return Promise.resolve(this.qualifiesSync(gameId, score)); };
  LeaderboardService.prototype.rankForSync = function (gameId, score) {
    if (!validScore(score)) return null;
    var arr = this.listSync(gameId);
    var rank = 1;
    for (var i = 0; i < arr.length; i++) {
      if (this._better(gameId, score, arr[i].score)) break;
      rank++;
    }
    if (arr.length < this.max) return rank;
    return rank <= this.max ? rank : null;
  };
  LeaderboardService.prototype.rankFor = function (gameId, score) { return Promise.resolve(this.rankForSync(gameId, score)); };

  /* --- local fallback storage --- */
  LeaderboardService.prototype._loadLocal = function () {
    try {
      var raw = this.storage.getItem(this.localKey);
      var d = raw ? JSON.parse(raw) : {};
      return (d && typeof d === 'object' && !Array.isArray(d)) ? d : {};
    } catch (e) { return {}; }
  };
  LeaderboardService.prototype._saveLocal = function (data) {
    try { this.storage.setItem(this.localKey, JSON.stringify(data)); } catch (e) {}
  };
  LeaderboardService.prototype._sanitizeLocalEntry = function (gameId, e) {
    if (!e || typeof e !== 'object') return null;
    var score = typeof e.score === 'number' ? e.score : NaN;
    if (!validScore(score)) return null;
    return {
      uid: typeof e.uid === 'string' && e.uid ? e.uid.slice(0, 40) : 'l' + Math.random().toString(36).slice(2, 9),
      sid: null,
      nick: cleanText(e.nick, 12) || '플레이어',
      score: score,
      label: cleanText(e.label, 24) || String(score),
      detail: cleanText(e.detail, 80),
      date: Number(e.date) > 0 ? Number(e.date) : Date.now()
    };
  };
  LeaderboardService.prototype._loadLocalIntoCache = function () {
    var d = this._loadLocal();
    var cache = {};
    for (var i = 0; i < QA.games.length; i++) {
      var gid = QA.games[i].id;
      var arr = Array.isArray(d[gid]) ? d[gid] : [];
      var cleaned = [];
      for (var j = 0; j < arr.length; j++) {
        var e = this._sanitizeLocalEntry(gid, arr[j]);
        if (e) cleaned.push(e);
      }
      cache[gid] = this._sorted(gid, cleaned).slice(0, this.max);
    }
    this.cache = cache;
  };

  /* --- remote refresh --- */
  LeaderboardService.prototype.refresh = function () {
    var self = this;
    var gids = QA.games.map(function (g) { return g.id; });
    return fetch(this.apiBase, { credentials: 'same-origin', headers: { 'Accept': 'application/json' }, cache: 'no-store' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        if (!data || !data.ok || !data.games || typeof data.games !== 'object') throw new Error('bad payload');
        var cache = {};
        for (var i = 0; i < gids.length; i++) {
          var gid = gids[i];
          var rows = Array.isArray(data.games[gid]) ? data.games[gid] : [];
          var arr = [];
          for (var j = 0; j < rows.length; j++) {
            var e = fromServerRow(rows[j]);
            if (e && validScore(e.score)) arr.push(e);
          }
          cache[gid] = self._sorted(gid, arr).slice(0, self.max);
        }
        self.cache = cache;
        self.mode = 'remote';
        self.loadedAt = Date.now();
        self._emit('refresh');
        return true;
      })
      .catch(function () {
        self.mode = 'local';
        self.loadedAt = Date.now();
        self._loadLocalIntoCache();
        self._emit('refresh');
        return false;
      });
  };

  /* --- submit --- */
  LeaderboardService.prototype.submit = function (gameId, entry) {
    var self = this;
    entry = entry || {};
    var score = typeof entry.score === 'number' ? entry.score : NaN;
    if (!validScore(score)) return Promise.resolve({ ok: false, error: '점수가 올바르지 않아요.', entries: this.listSync(gameId) });
    var nick = cleanText(entry.nick, 12) || '플레이어';
    var label = cleanText((entry.display == null ? score : entry.display) + (entry.unit || ''), 24) || String(score);
    var detail = cleanText(entry.detail, 80);
    var rec = { gameId: gameId, nick: nick, score: Math.round(score * 10000) / 10000, label: label, detail: detail };

    if (this.mode !== 'local') {
      return fetch(this.apiBase, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ game_id: gameId, nickname: rec.nick, score: rec.score, metric_display: rec.label, detail: rec.detail })
      })
        .then(function (res) {
          return res.json().catch(function () { return null; }).then(function (data) {
            if (!res.ok || !data || !data.ok) {
              return { ok: false, error: (data && data.error) || ('등록하지 못했어요. (' + res.status + ')'), status: res.status, entries: self.listSync(gameId) };
            }
            var arr = [];
            var rows = Array.isArray(data.scores) ? data.scores : [];
            for (var i = 0; i < rows.length; i++) {
              var e = fromServerRow(rows[i]);
              if (e && validScore(e.score)) arr.push(e);
            }
            self.cache[gameId] = self._sorted(gameId, arr).slice(0, self.max);
            self._emit('submit');
            var newEntry = null;
            for (var k = 0; k < self.cache[gameId].length; k++) if (self.cache[gameId][k].sid === data.id) newEntry = self.cache[gameId][k];
            return { ok: true, entry: newEntry, rank: data.rank || null, rankInTop: !!data.rank_in_top, entries: self.listSync(gameId) };
          });
        })
        .catch(function () {
          // network failure → fall back to local storage so play is never blocked
          self.mode = 'local';
          self._loadLocalIntoCache();
          return self._submitLocal(gameId, rec);
        });
    }
    return Promise.resolve(this._submitLocal(gameId, rec));
  };

  LeaderboardService.prototype._submitLocal = function (gameId, rec) {
    var d = this._loadLocal();
    var arr = Array.isArray(d[gameId]) ? d[gameId].slice() : [];
    var existing = this.listSync(gameId);
    if (existing.length >= this.max && !this._better(gameId, rec.score, existing[this.max - 1].score)) {
      return { ok: false, error: 'TOP 10 밖의 기록이에요.', entries: existing };
    }
    var e = {
      uid: 'l' + Date.now() + Math.random().toString(36).slice(2, 7),
      sid: null, nick: rec.nick, score: rec.score, label: rec.label, detail: rec.detail, date: Date.now()
    };
    arr.push(e);
    var sorted = this._sorted(gameId, arr).slice(0, this.max);
    d[gameId] = sorted;
    this._saveLocal(d);
    this._loadLocalIntoCache();
    this._emit('submit');
    var rank = 0;
    for (var i = 0; i < sorted.length; i++) if (sorted[i].uid === e.uid) rank = i + 1;
    return { ok: true, entry: e, rank: rank || null, rankInTop: !!rank, entries: this.listSync(gameId), local: true };
  };

  /* --- admin (server session required) --- */
  LeaderboardService.prototype.me = function () {
    return fetch('/api/me', { credentials: 'same-origin', headers: { 'Accept': 'application/json' }, cache: 'no-store' })
      .then(function (res) { return res.json(); })
      .then(function (d) { return { isOwner: !!(d && (d.is_owner || d.role === 'owner')) }; })
      .catch(function () { return { isOwner: false, offline: true }; });
  };
  LeaderboardService.prototype.adminLogin = function (password) {
    return fetch('/api/admin/login', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ password: String(password == null ? '' : password) })
    })
      .then(function (res) {
        return res.json().catch(function () { return null; }).then(function (d) {
          if (res.ok && d && d.ok) return { ok: true };
          return { ok: false, error: (d && d.error) || ('로그인하지 못했어요. (' + res.status + ')') };
        });
      })
      .catch(function () { return { ok: false, error: '서버에 연결할 수 없어요.' }; });
  };
  LeaderboardService.prototype.adminLogout = function () {
    return fetch('/api/admin/logout', { method: 'POST', credentials: 'same-origin', headers: { 'Accept': 'application/json' } })
      .then(function () { return { ok: true }; })
      .catch(function () { return { ok: true }; });
  };
  LeaderboardService.prototype.getMaintenance = function () {
    return fetch('/api/maintenance', { credentials: 'same-origin', headers: { 'Accept': 'application/json' }, cache: 'no-store' })
      .then(function (res) { return res.json(); })
      .then(function (d) { return { ok: true, enabled: !!(d && d.enabled), message: (d && d.message) || '' }; })
      .catch(function () { return { ok: false, enabled: false, message: '' }; });
  };
  LeaderboardService.prototype.setMaintenance = function (enabled, message) {
    return fetch('/api/maintenance', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ enabled: !!enabled, message: String(message == null ? '' : message).slice(0, 200) })
    })
      .then(function (res) {
        return res.json().catch(function () { return null; }).then(function (d) {
          if (!res.ok || !d || !d.ok) return { ok: false, error: (d && d.error) || ('설정을 바꿀 수 없어요. (' + res.status + ')') };
          return { ok: true, enabled: !!d.enabled, message: d.message || '' };
        });
      })
      .catch(function () { return { ok: false, error: '서버에 연결할 수 없어요.' }; });
  };
  LeaderboardService.prototype.removeEntry = function (gameId, sid) {
    var self = this;
    if (!sid) return Promise.resolve({ ok: false, error: '서버에 연결된 상태에서만 삭제할 수 있어요.' });
    return fetch(this.apiBase + '/' + encodeURIComponent(sid), { method: 'DELETE', credentials: 'same-origin', headers: { 'Accept': 'application/json' } })
      .then(function (res) {
        return res.json().catch(function () { return null; }).then(function (data) {
          if (!res.ok || !data || !data.ok) return { ok: false, error: (data && data.error) || ('삭제하지 못했어요. (' + res.status + ')') };
          var arr = [];
          var rows = Array.isArray(data.scores) ? data.scores : [];
          for (var i = 0; i < rows.length; i++) {
            var e = fromServerRow(rows[i]);
            if (e && validScore(e.score)) arr.push(e);
          }
          self.cache[gameId] = self._sorted(gameId, arr).slice(0, self.max);
          self._emit('remove');
          return { ok: true, entries: self.listSync(gameId) };
        });
      })
      .catch(function () { return { ok: false, error: '서버에 연결할 수 없어요.' }; });
  };
  LeaderboardService.prototype.clearScores = function (gameId) {
    var self = this;
    if (this.mode !== 'remote') return Promise.resolve({ ok: false, error: '서버에 연결된 상태에서만 초기화할 수 있어요.' });
    var payload = gameId ? { game_id: gameId } : {};
    return fetch(this.apiBase + '/clear', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(payload)
    })
      .then(function (res) {
        return res.json().catch(function () { return null; }).then(function (data) {
          if (!res.ok || !data || !data.ok) return { ok: false, error: (data && data.error) || ('초기화하지 못했어요. (' + res.status + ')') };
          if (gameId) { self.cache[gameId] = []; }
          else { Object.keys(self.cache).forEach(function (k) { self.cache[k] = []; }); }
          self._emit('clear');
          return { ok: true, removed: data.removed || 0 };
        });
      })
      .catch(function () { return { ok: false, error: '서버에 연결할 수 없어요.' }; });
  };

  LeaderboardService.prototype.markRecent = function (uid) {
    if (uid) this._recent[uid] = Date.now();
    try { sessionStorage.setItem('qa_recent_v1', JSON.stringify(this._recent)); } catch (e) {}
  };
  LeaderboardService.prototype._restoreRecent = function () {
    try {
      var raw = sessionStorage.getItem('qa_recent_v1');
      if (raw) this._recent = JSON.parse(raw) || {};
    } catch (e) {}
  };
  LeaderboardService.prototype.isRecent = function (uid) { return !!(uid && this._recent[uid]); };
  LeaderboardService.prototype.getNickname = function () {
    try { return cleanText(this.storage.getItem(this.nicknameKey), 12) || this.defaultNickname; } catch (e) { return this.defaultNickname; }
  };
  LeaderboardService.prototype.setNickname = function (nick) {
    try { this.storage.setItem(this.nicknameKey, cleanText(nick, 12)); } catch (e) {}
  };
  LeaderboardService.prototype.dump = function () {
    var out = {};
    for (var k in this.cache) out[k] = this.cache[k].map(function (e) { return { uid: e.uid, sid: e.sid, nick: e.nick, score: e.score, label: e.label, detail: e.detail, date: e.date }; });
    return out;
  };

  /* ---------------- QA namespace ---------------- */
  var QA = {
    games: [],
    register: function (def) { this.games.push(def); },
    util: U,
    audio: audio,
    Particles: Particles,
    W: W,
    H: H,
    leaderboard: null,
    leaderboardClass: LeaderboardService
  };
  window.QA = QA;
  window.LeaderboardService = LeaderboardService;

  /* ---------------- Persisted local state ---------------- */
  var SKEY = 'quick_arcade_v1';
  function freshState() { return { plays: {}, best: {}, totalPlays: 0, sound: true }; }
  function loadState() {
    try {
      var raw = localStorage.getItem(SKEY);
      if (!raw) return freshState();
      var p = JSON.parse(raw) || {};
      var s = freshState();
      var k;
      if (p.plays && typeof p.plays === 'object') {
        for (k in p.plays) {
          var pv = Number(p.plays[k]);
          if (isFinite(pv) && pv >= 0) s.plays[k] = Math.floor(pv);
        }
      }
      if (p.best && typeof p.best === 'object') {
        for (k in p.best) {
          var b = p.best[k];
          if (b && typeof b === 'object' && validScore(Number(b.score))) {
            s.best[k] = {
              score: Number(b.score),
              display: cleanText(b.display, 16) || String(b.score),
              unit: cleanText(b.unit, 6),
              date: Number(b.date) || 0
            };
          }
        }
      }
      var tp = Number(p.totalPlays);
      s.totalPlays = (isFinite(tp) && tp >= 0) ? Math.floor(tp) : 0;
      s.sound = p.sound !== false;
      return s;
    } catch (e) { return freshState(); }
  }
  var state = loadState();
  function saveState() {
    try { localStorage.setItem(SKEY, JSON.stringify(state)); } catch (e) {}
  }

  var LB = new LeaderboardService({ defaultNickname: '예준' });
  QA.leaderboard = LB;

  /* ---------------- DOM refs ---------------- */
  var $ = function (id) { return document.getElementById(id); };
  var gridEl = $('gameGrid'), emptyEl = $('emptyState'), emptyEmoji = $('emptyEmoji'), emptyTitle = $('emptyTitle'), emptySub = $('emptySub'), emptyReset = $('emptyReset');
  var tabsEl = $('tabs'), hallEl = $('hall'), hallChips = $('hallChips'), hallBody = $('hallBody'), hallSub = $('hallSub');
  var searchInput = $('searchInput'), searchClear = $('searchClear'), soundToggle = $('soundToggle'), brandHome = $('brandHome');
  var statGames = $('statGames'), statPlays = $('statPlays'), statRecords = $('statRecords');

  var playerEl = $('player'), pEmoji = $('pEmoji'), pTitle = $('pTitle'), pBack = $('pBack'), pSound = $('pSound'), pRank = $('pRank');
  var pLabel = $('pLabel'), pScore = $('pScore'), pUnit = $('pUnit'), pSub = $('pSub'), pBest = $('pBest'), hudBar = $('hudBar'), pProgress = $('pProgress');
  var canvas = $('gameCanvas');
  var ruleBanner = $('ruleBanner'), ruleBannerText = $('ruleBannerText');
  var overlay = $('overlay'), rEmoji = $('rEmoji'), rKicker = $('rKicker'), rScore = $('rScore'), rUnit = $('rUnit'), rHeadline = $('rHeadline'), rDetail = $('rDetail'), rRecord = $('rRecord');
  var confettiEl = $('confetti'), rankForm = $('rankForm'), rankFormTitle = $('rankFormTitle'), rankNick = $('rankNick'), btnRankSubmit = $('btnRankSubmit'), btnRankSkip = $('btnRankSkip'), rankDone = $('rankDone'), rankErr = $('rankErr');
  var btnRetry = $('btnRetry'), btnList = $('btnList'), pHint = $('pHint');
  var rankSheet = $('rankSheet'), rankSheetTitle = $('rankSheetTitle'), rankSheetBody = $('rankSheetBody'), rankSheetClose = $('rankSheetClose'), rankSheetResume = $('rankSheetResume');
  var adminOpenBtn = $('adminOpen'), adminModal = $('adminModal'), adminBody = $('adminBody'), adminClose = $('adminClose');
  var themeToggle = $('themeToggle');
  var railEmoji = $('railEmoji'), railTitle = $('railTitle'), railSub = $('railSub'), railRule = $('railRule'), railKeys = $('railKeys'), railRank = $('railRank'), railNote = $('railNote');

  var TOUCH = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  var activeSort = 'all';
  var searchTerm = '';
  var hallGame = 'all';

  var openDef = null, currentGame = null, currentAPI = null, ctx = null, dpr = 1;
  var status = 'idle';
  var runT = 0, lastFrame = 0, lastPointer = null, activePointerId = null;
  var lastResult = null, pendingRank = null, rankSubmitted = false, rankSheetOpen = false;
  var ruleTimer = null;
  var adminIsOpen = false, adminAuth = { isOwner: false };
  var adminFlash = { ok: '', err: '' };
  var adminMaint = { enabled: false, message: '' };

  /* ---------------- Small DOM / format helpers ---------------- */
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = String(text);
    return e;
  }
  function medal(rank) { return rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : String(rank); }
  function fmtDate(ts) {
    var d = new Date(ts || Date.now());
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return p(d.getMonth() + 1) + '.' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function isBetter(def, score, prev) {
    if (typeof score !== 'number' || !isFinite(score)) return false;
    if (typeof prev !== 'number') return true;
    return def.rankOrder === 'asc' ? score < prev : score > prev;
  }
  function betterLabel(def) { return def.rankOrder === 'asc' ? '낮을수록 1위' : '높을수록 1위'; }
  function formatRecord(best) { return best ? (best.display + (best.unit || '')) : '—'; }
  function refreshHallIfVisible() { if (activeSort === 'hall') renderHall(); }

  /* ---------------- Portal: cards (game definitions are trusted static content) ---------------- */
  function newestIds() {
    return QA.games.slice().sort(function (a, b) { return (b.added || 0) - (a.added || 0); }).slice(0, 2).map(function (g) { return g.id; });
  }
  function hotIds() {
    return QA.games.slice().sort(function (a, b) { return (b.heat || 0) - (a.heat || 0); }).slice(0, 3).map(function (g) { return g.id; });
  }
  function visibleGames() {
    var list = QA.games.slice();
    if (searchTerm) {
      var q = searchTerm.toLowerCase();
      list = list.filter(function (g) {
        return (g.title + ' ' + (g.subtitle || '') + ' ' + (g.rule || '') + ' ' + (g.badges || []).join(' ') + ' ' + (g.keywords || '')).toLowerCase().indexOf(q) !== -1;
      });
    }
    if (activeSort === 'new') {
      list.sort(function (a, b) { return (b.added || 0) - (a.added || 0); });
    } else if (activeSort === 'hot') {
      list.sort(function (a, b) { return (b.heat || 0) - (a.heat || 0); });
    } else if (activeSort === 'best') {
      list = list.filter(function (g) { return !!state.best[g.id]; });
      list.sort(function (a, b) { return ((state.best[b.id] && state.best[b.id].date) || 0) - ((state.best[a.id] && state.best[a.id].date) || 0); });
    }
    return list;
  }

  function cardHTML(g, i, newest, hot) {
    var best = state.best[g.id];
    var plays = state.plays[g.id] || 0;
    var badges = '';
    if (g.three3d) badges += '<span class="pill three-d">3D</span>';
    if (newest.indexOf(g.id) !== -1) badges += '<span class="pill new">NEW</span>';
    if (hot.indexOf(g.id) !== -1) badges += '<span class="pill hot">🔥 HOT</span>';
    var chips = (g.badges || []).map(function (b) { return '<span class="chip">' + U.esc(b) + '</span>'; }).join('');
    var bestTxt = best ? ('<b>' + U.esc(best.display) + U.esc(best.unit || '') + '</b>') : '<b>—</b>';
    return '<article class="card" role="button" tabindex="0" data-id="' + g.id + '" aria-label="' + U.esc(g.title) + ' 플레이하기" ' +
      'style="--accent:' + g.accent + ';--accent-soft:' + g.accentSoft + ';--tint:' + (g.tint || g.accentSoft) + ';--i:' + i + '">' +
      '<div class="thumb">' + g.thumb +
        '<div class="corner-badges">' + badges + '</div>' +
        '<span class="thumb-emoji" aria-hidden="true">' + g.emoji + '</span>' +
      '</div>' +
      '<div class="card-body">' +
        '<h3>' + U.esc(g.title) + '</h3>' +
        '<p class="card-sub">' + U.esc(g.subtitle || '') + '</p>' +
        '<p class="card-rule">' + U.esc(g.rule || '') + '</p>' +
        '<div class="chips">' + chips + '</div>' +
        '<div class="card-foot">' +
          '<span class="card-best' + (best ? ' has' : '') + '">🏆 ' + bestTxt + '</span>' +
          '<span class="card-plays">▶ <b>' + plays + '</b>판</span>' +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function renderGrid() {
    var list = visibleGames();
    var newest = newestIds(), hot = hotIds();
    if (!list.length) {
      gridEl.replaceChildren();
      gridEl.hidden = true;
      emptyEl.hidden = false;
      if (searchTerm) {
        emptyEmoji.textContent = '🔍';
        emptyTitle.textContent = '검색 결과가 없어요';
        emptySub.textContent = '다른 검색어로 찾아보거나 전체 게임을 둘러보세요.';
      } else {
        emptyEmoji.textContent = '🏆';
        emptyTitle.textContent = '아직 기록이 없어요!';
        emptySub.textContent = '게임을 한 판 플레이하면 여기에 내 최고기록이 모여요.';
      }
      emptyReset.textContent = '전체 게임 보기';
      return;
    }
    emptyEl.hidden = true;
    gridEl.hidden = false;
    gridEl.innerHTML = list.map(function (g) {
      var idx = QA.games.indexOf(g);
      return cardHTML(g, idx < 0 ? 0 : idx, newest, hot);
    }).join('');
    gridEl.classList.remove('swap-in');
    void gridEl.offsetWidth;
    gridEl.classList.add('swap-in');
  }

  function updateHeroStats() {
    statGames.textContent = QA.games.length;
    statPlays.textContent = state.totalPlays || 0;
    statRecords.textContent = Object.keys(state.best).length;
  }

  /* ---------------- Portal: hall of fame (DOM built, user data via textContent only) ---------------- */
  function hallRowCompact(e, rank) {
    var row = el('div', 'hall-row r' + rank);
    row.appendChild(el('span', 'rk', rank <= 3 ? medal(rank) : rank));
    var nick = el('span', 'nick');
    nick.appendChild(document.createTextNode(e.nick));
    if (LB.isRecent(e.uid)) nick.appendChild(el('span', 'me-tag', '나'));
    row.appendChild(nick);
    if (LB.isRecent(e.uid)) row.appendChild(el('span', 'new-tag', 'NEW'));
    row.appendChild(el('span', 'val', e.label));
    return row;
  }
  function hallRowFull(e, rank, withDate) {
    var row = el('div', 'hall-row r' + rank);
    row.appendChild(el('span', 'rk', rank <= 3 ? medal(rank) : rank));
    var nick = el('span', 'nick');
    nick.appendChild(document.createTextNode(e.nick));
    if (LB.isRecent(e.uid)) nick.appendChild(el('span', 'me-tag', '나'));
    row.appendChild(nick);
    if (LB.isRecent(e.uid)) row.appendChild(el('span', 'new-tag', 'NEW'));
    row.appendChild(el('span', 'val', e.label));
    if (withDate) row.appendChild(el('span', 'dt', fmtDate(e.date)));
    return row;
  }
  function buildHallCard(g, i) {
    var arr = LB.listSync(g.id);
    var card = el('article', 'hall-card');
    card.setAttribute('data-game-card', g.id);
    card.style.setProperty('--accent', g.accent);
    card.style.setProperty('--accent-soft', g.accentSoft);
    card.style.setProperty('--i', String(i));
    var head = el('div', 'hall-card-head');
    var em = el('span', 'hall-card-emoji', g.emoji);
    em.setAttribute('aria-hidden', 'true');
    head.appendChild(em);
    var name = el('div', 'hall-card-name');
    name.appendChild(el('div', 'hall-card-title', g.title));
    name.appendChild(el('div', 'hall-card-meta', (arr.length ? 'TOP ' + arr.length + ' · ' : '') + betterLabel(g)));
    head.appendChild(name);
    card.appendChild(head);
    if (arr.length) {
      var rows = el('div', 'hall-rows');
      arr.slice(0, 3).forEach(function (e, idx) { rows.appendChild(hallRowCompact(e, idx + 1)); });
      card.appendChild(rows);
    } else {
      var emp = el('div', 'hall-empty');
      emp.appendChild(document.createTextNode('아직 기록이 없어요!'));
      emp.appendChild(document.createElement('br'));
      emp.appendChild(el('b', null, '첫 1위의 주인공이 되어 보세요'));
      card.appendChild(emp);
    }
    var more = el('button', 'hall-more', arr.length ? '10위까지 보기 →' : '이 게임에 도전하기 →');
    more.type = 'button';
    more.setAttribute('data-more', g.id);
    card.appendChild(more);
    return card;
  }
  function buildHallTable(g) {
    var arr = LB.listSync(g.id);
    var wrap = el('div', 'hall-table');
    var head = el('div', 'hall-thead');
    var em = el('span', 'hall-card-emoji', g.emoji);
    em.setAttribute('aria-hidden', 'true');
    head.appendChild(em);
    var name = el('div');
    name.appendChild(el('h3', null, g.title));
    name.appendChild(el('p', null, betterLabel(g) + ' · TOP ' + arr.length + '/10' + (arr.length ? '' : ' · 아직 기록 없음')));
    head.appendChild(name);
    var playBtn = el('button', 'btn-line', '플레이 →');
    playBtn.type = 'button';
    playBtn.style.marginLeft = 'auto';
    playBtn.setAttribute('data-play', g.id);
    head.appendChild(playBtn);
    wrap.appendChild(head);

    if (!arr.length) {
      var big = el('div', 'hall-empty-big');
      big.style.border = '0';
      big.style.borderRadius = '0';
      big.style.background = 'transparent';
      var he = el('span', 'he-emoji', '🏆');
      he.setAttribute('aria-hidden', 'true');
      big.appendChild(he);
      big.appendChild(el('h3', null, '아직 기록이 없어요!'));
      big.appendChild(el('p', null, '첫 1위의 주인공이 되어 보세요.'));
      wrap.appendChild(big);
      return wrap;
    }
    var headRow = el('div', 'hall-trow head');
    headRow.appendChild(el('span', null, '순위'));
    headRow.appendChild(el('span', null, '닉네임'));
    headRow.appendChild(el('span', null, '기록'));
    headRow.appendChild(el('span', null, '상세'));
    var dh = el('span', null, '날짜');
    dh.style.textAlign = 'right';
    headRow.appendChild(dh);
    wrap.appendChild(headRow);

    arr.forEach(function (e, i) {
      var rank = i + 1;
      var row = el('div', 'hall-trow' + (rank <= 3 ? ' top' + rank : ''));
      var rk = el('span', 't-rank');
      if (rank <= 3) rk.appendChild(document.createTextNode(medal(rank)));
      else rk.appendChild(el('small', null, rank + '위'));
      row.appendChild(rk);
      var nick = el('span', 't-nick');
      nick.appendChild(document.createTextNode(e.nick));
      if (LB.isRecent(e.uid)) { nick.appendChild(el('span', 'me-tag', '나')); nick.appendChild(el('span', 'new-tag', 'NEW')); }
      row.appendChild(nick);
      row.appendChild(el('span', 't-val', e.label));
      row.appendChild(el('span', 't-detail', e.detail || '—'));
      row.appendChild(el('span', 't-date', fmtDate(e.date)));
      wrap.appendChild(row);
    });
    return wrap;
  }
  function buildEmptyBig() {
    var big = el('div', 'hall-empty-big');
    var he = el('span', 'he-emoji', '🏆');
    he.setAttribute('aria-hidden', 'true');
    big.appendChild(he);
    big.appendChild(el('h3', null, '아직 기록이 없어요!'));
    var p = el('p');
    p.appendChild(document.createTextNode('첫 1위의 주인공이 되어 보세요.'));
    p.appendChild(document.createElement('br'));
    p.appendChild(document.createTextNode('게임을 플레이하고 TOP 10에 들면 여기에 이름이 남아요.'));
    big.appendChild(p);
    return big;
  }
  function renderHall() {
    // chips
    hallChips.replaceChildren();
    var allChip = el('button', 'hall-chip' + (hallGame === 'all' ? ' active' : ''), '🏆 전체');
    allChip.type = 'button';
    allChip.setAttribute('data-game', 'all');
    allChip.setAttribute('role', 'tab');
    allChip.setAttribute('aria-selected', hallGame === 'all' ? 'true' : 'false');
    hallChips.appendChild(allChip);
    QA.games.forEach(function (g) {
      var chip = el('button', 'hall-chip' + (hallGame === g.id ? ' active' : ''), g.emoji + ' ' + g.title);
      chip.type = 'button';
      chip.setAttribute('data-game', g.id);
      chip.setAttribute('role', 'tab');
      chip.setAttribute('aria-selected', hallGame === g.id ? 'true' : 'false');
      hallChips.appendChild(chip);
    });

    hallBody.replaceChildren();
    if (LB.mode === 'local') {
      hallSub.textContent = '지금은 서버에 연결할 수 없어 기록판이 이 브라우저에만 저장돼요. 연결되면 다시 불러올게요.';
    } else {
      hallSub.textContent = '게임별 TOP 10. 기록은 서버에 저장되어 모든 방문자와 함께 봐요. 게임이 끝나고 TOP 10에 들면 닉네임을 남길 수 있어요.';
    }

    if (hallGame === 'all') {
      var any = QA.games.some(function (g) { return LB.listSync(g.id).length > 0; });
      if (!any) { hallBody.appendChild(buildEmptyBig()); return; }
      var grid = el('div', 'hall-grid');
      QA.games.forEach(function (g, i) { grid.appendChild(buildHallCard(g, i)); });
      hallBody.appendChild(grid);
    } else {
      var g2 = QA.games.filter(function (x) { return x.id === hallGame; })[0];
      if (!g2) { hallGame = 'all'; renderHall(); return; }
      hallBody.appendChild(buildHallTable(g2));
    }
  }

  /* ---------------- Portal events ---------------- */
  function setSort(sort) {
    activeSort = sort;
    Array.prototype.forEach.call(tabsEl.querySelectorAll('.tab'), function (b) {
      var on = b.getAttribute('data-sort') === sort;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (sort === 'hall') {
      gridEl.hidden = true; emptyEl.hidden = true; hallEl.hidden = false;
      renderHall();
      // freshen from server in the background
      LB.refresh().then(function () { refreshHallIfVisible(); });
    } else {
      hallEl.hidden = true;
      renderGrid();
    }
  }

  tabsEl.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('.tab') : null;
    if (!btn) return;
    setSort(btn.getAttribute('data-sort'));
  });

  gridEl.addEventListener('click', function (e) {
    var card = e.target.closest ? e.target.closest('.card') : null;
    if (!card) return;
    openGame(card.getAttribute('data-id'));
  });
  gridEl.addEventListener('keydown', function (e) {
    if (!playerEl.hidden) return; // 플레이어가 열려 있으면 카드 키 입력 무시
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var card = e.target.closest ? e.target.closest('.card') : null;
    if (!card) return;
    e.preventDefault();
    openGame(card.getAttribute('data-id'));
  });

  hallEl.addEventListener('click', function (e) {
    var chip = e.target.closest ? e.target.closest('.hall-chip') : null;
    if (chip) { hallGame = chip.getAttribute('data-game'); renderHall(); return; }
    var play = e.target.closest ? e.target.closest('[data-play]') : null;
    if (play) { openGame(play.getAttribute('data-play')); return; }
    var more = e.target.closest ? e.target.closest('[data-more]') : null;
    if (more) {
      var id = more.getAttribute('data-more');
      if (LB.listSync(id).length) { hallGame = id; renderHall(); }
      else { openGame(id); }
      return;
    }
    var card = e.target.closest ? e.target.closest('[data-game-card]') : null;
    if (card) { hallGame = card.getAttribute('data-game-card'); renderHall(); }
  });

  searchInput.addEventListener('input', function () {
    searchTerm = searchInput.value.trim().slice(0, 40);
    searchClear.hidden = !searchTerm;
    if (activeSort === 'hall') setSort('all'); else renderGrid();
  });
  searchClear.addEventListener('click', function () {
    searchInput.value = ''; searchTerm = ''; searchClear.hidden = true; renderGrid(); searchInput.focus();
  });
  emptyReset.addEventListener('click', function () {
    searchInput.value = ''; searchTerm = ''; searchClear.hidden = true; setSort('all');
  });
  brandHome.addEventListener('click', function (e) {
    e.preventDefault();
    searchInput.value = ''; searchTerm = ''; searchClear.hidden = true;
    setSort('all');
    try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (err) { window.scrollTo(0, 0); }
  });

  /* ---------------- Sound ---------------- */
  function applySoundUI() {
    var on = !!state.sound;
    audio.muted = !on;
    [soundToggle, pSound].forEach(function (btn) {
      if (!btn) return;
      btn.classList.toggle('is-muted', !on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.setAttribute('aria-label', on ? '소리 끄기' : '소리 켜기');
    });
  }
  function toggleSound() {
    state.sound = !state.sound;
    saveState();
    applySoundUI();
    if (state.sound) { audio.ready(); audio.play('pop'); }
  }
  soundToggle.addEventListener('click', toggleSound);
  pSound.addEventListener('click', toggleSound);

  /* ---------------- Theme (light / dark) ---------------- */
  var THEME_KEY = 'quick_arcade_theme_v1';
  var themePref = null; // null = follow device setting
  try {
    var savedTheme = localStorage.getItem(THEME_KEY);
    if (savedTheme === 'light' || savedTheme === 'dark') themePref = savedTheme;
  } catch (e) {}
  var darkMQ = (window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null);
  function resolveTheme() {
    if (themePref) return themePref;
    return (darkMQ && darkMQ.matches) ? 'dark' : 'light';
  }
  function applyTheme() {
    var t = resolveTheme();
    document.documentElement.setAttribute('data-theme', t);
    document.documentElement.style.colorScheme = t;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#0A0E1D' : '#FBF6EC');
    if (themeToggle) {
      var isDark = t === 'dark';
      themeToggle.classList.toggle('is-dark', isDark);
      themeToggle.setAttribute('aria-pressed', isDark ? 'true' : 'false');
      themeToggle.setAttribute('aria-label', isDark ? '라이트 모드로 전환' : '다크 모드로 전환');
      themeToggle.title = isDark ? '라이트 모드로 전환' : '다크 모드로 전환';
    }
  }
  if (themeToggle) {
    themeToggle.addEventListener('click', function () {
      themePref = (resolveTheme() === 'dark') ? 'light' : 'dark';
      try { localStorage.setItem(THEME_KEY, themePref); } catch (e) {}
      applyTheme();
      audio.ready();
      audio.play('pop');
    });
  }
  if (darkMQ) {
    if (darkMQ.addEventListener) darkMQ.addEventListener('change', function () { if (!themePref) applyTheme(); });
    else if (darkMQ.addListener) darkMQ.addListener(function () { if (!themePref) applyTheme(); });
  }
  applyTheme();

  /* ---------------- PC side rails (desktop only) ---------------- */
  function updateRails() {
    if (!openDef) return;
    var def = openDef;
    if (railEmoji) railEmoji.textContent = def.emoji;
    if (railTitle) railTitle.textContent = def.title;
    if (railSub) railSub.textContent = def.subtitle || '';
    if (railRule) railRule.textContent = def.rule || '';
    if (railKeys) railKeys.innerHTML = def.hintPC || '';
    if (!railRank) return;
    railRank.replaceChildren();
    var arr = LB.listSync(def.id);
    if (!arr.length) {
      railRank.appendChild(el('div', 'rail-empty', '아직 기록이 없어요! 첫 1위의 주인공이 되어 보세요.'));
    } else {
      arr.slice(0, 5).forEach(function (e, i) {
        var row = el('div', 'rail-row r' + (i + 1));
        row.appendChild(el('span', 'rr-rank', i < 3 ? medal(i + 1) : String(i + 1)));
        row.appendChild(el('span', 'rr-nick', e.nick));
        row.appendChild(el('span', 'rr-val', e.label));
        railRank.appendChild(row);
      });
    }
    if (railNote) railNote.textContent = LB.mode === 'remote' ? '서버 공용 기록판 · ' + betterLabel(def) : '오프라인 기록 · ' + betterLabel(def);
  }

  /* ---------------- Player: open / run / end ---------------- */
  function buildHint(def) {
    return (TOUCH ? (def.hintTouch || def.hintPC) : (def.hintPC || def.hintTouch)) || '';
  }
  function updateRankButton() {
    if (!openDef) return;
    var top = LB.listSync(openDef.id)[0];
    pRank.classList.toggle('has', !!top);
    var label = top ? '1위 ' + top.nick + ' · ' + top.label : '아직 기록이 없어요 — 첫 1위에 도전!';
    pRank.title = label;
    pRank.setAttribute('aria-label', '기록판 보기 — ' + label);
    var b = pRank.querySelector('b');
    if (b) b.textContent = top ? '1위' : '랭킹';
  }

  function openGame(id) {
    var def = QA.games.filter(function (g) { return g.id === id; })[0];
    if (!def) return;
    openDef = def;
    pEmoji.textContent = def.emoji;
    pTitle.textContent = def.title;
    pLabel.textContent = def.scoreLabel || '점수';
    pHint.innerHTML = buildHint(def);
    playerEl.style.setProperty('--accent', def.accent);
    playerEl.style.setProperty('--accent-soft', def.accentSoft);
    playerEl.hidden = false;
    playerEl.setAttribute('aria-hidden', 'false');
    document.body.classList.add('no-scroll');
    rankSheetOpen = false; rankSheet.hidden = true;
    // 포커스가 남은 카드/버튼에 Space·Enter가 다시 전달되지 않도록 해제
    try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) {}
    startLoop();
    startRun();
    // keep the in-game ranking fresh
    LB.refresh().then(function () { updateRankButton(); updateRails(); if (rankSheetOpen) renderRankSheet(); });
  }

  function makeAPI(def) {
    return {
      W: W, H: H, isTouch: TOUCH, audio: audio,
      setScore: function (val, unit) {
        pScore.textContent = String(val);
        if (unit !== undefined && unit !== null) pUnit.textContent = unit;
      },
      setSub: function (text) { pSub.textContent = (text === null || text === undefined) ? '' : String(text); },
      setProgress: function (v) {
        if (v === null || v === undefined || isNaN(v)) { hudBar.classList.remove('show'); return; }
        hudBar.classList.add('show');
        pProgress.style.width = (U.clamp(v, 0, 1) * 100).toFixed(1) + '%';
      },
      gameOver: function (res) { endRun(res || {}); },
      vibrate: function (ms) {
        try { if (TOUCH && navigator.vibrate) navigator.vibrate(ms); } catch (e) {}
      }
    };
  }

  /* ---------------- Lazy 3D runtime: three.min.js + three-stage.js (첫 3D 게임 실행 시에만 로드) ---------------- */
  var THREE_ASSET_V = '20261228';
  var threeLoadPromise = null;
  function loadScriptOnce(src, flag) {
    return new Promise(function (resolve, reject) {
      var ex = document.querySelector('script[data-qa-lib="' + flag + '"]');
      if (ex) {
        if (ex.dataset.loaded === '1') { resolve(); return; }
        ex.addEventListener('load', function () { resolve(); });
        ex.addEventListener('error', function () { reject(new Error('load failed: ' + src)); });
        return;
      }
      var sc = document.createElement('script');
      sc.src = src;
      sc.async = true;
      sc.setAttribute('data-qa-lib', flag);
      sc.addEventListener('load', function () { sc.dataset.loaded = '1'; resolve(); });
      sc.addEventListener('error', function () { if (sc.parentNode) sc.parentNode.removeChild(sc); reject(new Error('load failed: ' + src)); });
      document.head.appendChild(sc);
    });
  }
  function ensureThreeRuntime() {
    if (window.THREE && QA.three) return Promise.resolve(true);
    if (threeLoadPromise) return threeLoadPromise;
    threeLoadPromise = loadScriptOnce('vendor/three.min.js?v=' + THREE_ASSET_V, 'three')
      .then(function () { return loadScriptOnce('games/three-stage.js?v=' + THREE_ASSET_V, 'three-stage'); })
      .then(function () { return !!(window.THREE && QA.three); })
      .catch(function (err) {
        try { console.warn('[quick-arcade] 3D runtime load failed, falling back to 2D:', err); } catch (e) {}
        threeLoadPromise = null;
        return false;
      });
    return threeLoadPromise;
  }

  var runToken = 0;
  function startRun() {
    if (!openDef) return;
    var def = openDef;
    if (def.three3d && !(window.THREE && QA.three)) {
      var myToken = ++runToken;
      pSub.textContent = '3D 준비 중…';
      ensureThreeRuntime().then(function () {
        if (myToken !== runToken || openDef !== def) return;
        doStartRun();
      });
      return;
    }
    doStartRun();
  }

  function doStartRun() {
    if (!openDef) return;
    var def = openDef;
    runToken++;
    startLoop();
    hideOverlay();
    rankSheetOpen = false; rankSheet.hidden = true;
    pendingRank = null; rankSubmitted = false;
    status = 'playing';

    state.plays[def.id] = (state.plays[def.id] || 0) + 1;
    state.totalPlays = (state.totalPlays || 0) + 1;
    saveState();
    updateHeroStats();

    dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // HUD 기본값을 먼저 초기화한 뒤 게임을 생성해야 게임의 초기 setSub/setProgress가 유지됨
    pScore.textContent = '0';
    pUnit.textContent = def.unit || '';
    pSub.textContent = def.hudSub || '';
    pProgress.style.width = '0%';
    hudBar.classList.remove('show');

    currentAPI = makeAPI(def);
    if (currentGame && currentGame.destroy) { try { currentGame.destroy(); } catch (e) {} }
    currentGame = null;
    try {
      currentGame = def.create(currentAPI) || {};
    } catch (err) {
      console.error('[quick-arcade] game init failed:', def.id, err);
    }

    runT = 0; lastFrame = performance.now();
    activePointerId = null; lastPointer = null;

    pBest.textContent = formatRecord(state.best[def.id]);
    updateRankButton();
    updateRails();
    showRuleBanner(def.rule);
    audio.ready();
  }

  function showRuleBanner(text) {
    ruleBannerText.textContent = text || '';
    ruleBanner.classList.remove('show');
    void ruleBanner.offsetWidth;
    ruleBanner.classList.add('show');
    clearTimeout(ruleTimer);
    ruleTimer = setTimeout(function () { ruleBanner.classList.remove('show'); }, 3400);
  }

  function hideOverlay() {
    overlay.hidden = true;
    confettiEl.replaceChildren();
    rankForm.hidden = true;
    rankDone.hidden = true;
    if (rankErr) rankErr.textContent = '';
    rRecord.style.display = '';
    if (btnRankSubmit) btnRankSubmit.disabled = false;
  }

  function spawnConfetti(n) {
    confettiEl.replaceChildren();
    if (!n) return;
    var colors = ['#FF6B4A', '#FFC73D', '#2FB59A', '#7C6CF6', '#FF8FB1', '#4DA3FF', '#FF9F43'];
    var frag = document.createDocumentFragment();
    for (var i = 0; i < n; i++) {
      var piece = document.createElement('i');
      var left = Math.random() * 100, dx = (Math.random() * 2 - 1) * 130, dy = 230 + Math.random() * 170;
      var rot = (Math.random() * 2 - 1) * 720 + 360, delay = Math.random() * 0.25, dur = 1.05 + Math.random() * 0.65;
      piece.style.left = left.toFixed(1) + '%';
      piece.style.background = colors[i % colors.length];
      piece.style.width = (5 + Math.random() * 5).toFixed(0) + 'px';
      piece.style.height = (8 + Math.random() * 7).toFixed(0) + 'px';
      piece.style.borderRadius = Math.random() < 0.3 ? '50%' : '2px';
      piece.style.animationDelay = delay.toFixed(2) + 's';
      piece.style.animationDuration = dur.toFixed(2) + 's';
      piece.style.setProperty('--dx', dx.toFixed(0) + 'px');
      piece.style.setProperty('--dy', dy.toFixed(0) + 'px');
      piece.style.setProperty('--rot', rot.toFixed(0) + 'deg');
      frag.appendChild(piece);
    }
    confettiEl.appendChild(frag);
    setTimeout(function () { confettiEl.replaceChildren(); }, 2300);
  }

  function endRun(res) {
    if (status !== 'playing' || !openDef) return;
    status = 'over';
    var def = openDef;
    var score = typeof res.score === 'number' ? res.score : Number(res.score);
    var lr = {
      score: validScore(score) ? score : NaN,
      display: res.display !== undefined ? String(res.display) : (isFinite(score) ? String(score) : '0'),
      unit: res.unit !== undefined ? res.unit : (def.unit || ''),
      headline: res.headline || '',
      detail: res.detail || '',
      emoji: res.emoji || def.emoji,
      kicker: res.kicker || 'RESULT',
      noRank: !!res.noRank
    };
    lastResult = lr;

    var prev = state.best[def.id];
    var numeric = validScore(lr.score);
    var isNew = !lr.noRank && numeric && (!prev || isBetter(def, lr.score, prev.score));
    if (isNew) {
      state.best[def.id] = { score: lr.score, display: lr.display.slice(0, 16), unit: lr.unit.slice(0, 6), date: Date.now() };
      saveState();
    }
    var shownBest = state.best[def.id];

    rEmoji.textContent = lr.emoji;
    rKicker.textContent = isNew ? 'NEW RECORD' : lr.kicker;
    rScore.textContent = lr.display;
    rUnit.textContent = lr.unit;
    rHeadline.textContent = lr.headline;
    rDetail.textContent = lr.detail;
    rRecord.style.display = '';
    if (isNew) {
      rRecord.className = 'result-record new';
      rRecord.textContent = prev ? ('🎉 신기록! 이전 최고 ' + prev.display + (prev.unit || '')) : '🎉 첫 기록 등록!';
    } else if (shownBest) {
      rRecord.className = 'result-record';
      rRecord.textContent = '🏆 내 최고 기록 ' + shownBest.display + (shownBest.unit || '');
    } else {
      rRecord.className = 'result-record';
      rRecord.style.display = 'none';
    }
    pBest.textContent = formatRecord(shownBest);

    // Leaderboard qualification
    rankForm.hidden = true;
    rankDone.hidden = true;
    if (rankErr) rankErr.textContent = '';
    rankSubmitted = false;
    pendingRank = null;
    var qualifies = !lr.noRank && numeric && LB.qualifiesSync(def.id, lr.score);
    if (qualifies) {
      pendingRank = { gameId: def.id, score: lr.score, display: lr.display, unit: lr.unit, detail: lr.detail };
      rankNick.value = LB.getNickname();
      var est = LB.rankForSync(def.id, lr.score);
      rankFormTitle.textContent = '🏆 TOP 10 진입! ' + (est ? est + '위 예상 — ' : '') + '닉네임을 남겨요';
      rankForm.hidden = false;
    }

    overlay.hidden = false;
    overlay.style.animation = 'none';
    void overlay.offsetWidth;
    overlay.style.animation = '';
    spawnConfetti(isNew ? 30 : 0);
    audio.play(isNew ? 'win' : 'over');
    updateRankButton();
    updateHeroStats();
    renderGrid();
    refreshHallIfVisible();
  }

  function closePlayer() {
    if (!openDef) return;
    runToken++;
    stopLoop();
    if (currentGame && currentGame.destroy) { try { currentGame.destroy(); } catch (e) {} }
    currentGame = null; currentAPI = null; status = 'idle'; openDef = null; lastResult = null;
    playerEl.hidden = true;
    playerEl.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('no-scroll');
    rankSheet.hidden = true; rankSheetOpen = false;
    clearTimeout(ruleTimer);
    ruleBanner.classList.remove('show');
    renderGrid();
    updateHeroStats();
    refreshHallIfVisible();
    updateRankButton();
  }

  /* ---------------- Ranking sheet (inside player) ---------------- */
  function renderRankSheet() {
    if (!openDef) return;
    var def = openDef;
    var arr = LB.listSync(def.id);
    var personal = state.best[def.id];
    rankSheetTitle.textContent = '🏆 ' + def.title + ' 기록판';
    rankSheetBody.replaceChildren();
    if (arr.length) {
      var top = arr[0];
      var note = el('div', 'sheet-note');
      note.appendChild(document.createTextNode('🥇 현재 1위 '));
      note.appendChild(el('b', null, top.nick));
      note.appendChild(document.createTextNode(' · '));
      note.appendChild(el('b', null, top.label));
      note.appendChild(document.createTextNode(' — 이 기록을 넘어 보세요!'));
      rankSheetBody.appendChild(note);
      arr.forEach(function (e, i) { rankSheetBody.appendChild(hallRowFull(e, i + 1, true)); });
    } else {
      var emp = el('div', 'sheet-empty');
      var se = el('span', 'se-emoji', '🏆');
      se.setAttribute('aria-hidden', 'true');
      emp.appendChild(se);
      var p = el('p');
      p.appendChild(document.createTextNode('아직 기록이 없어요!'));
      p.appendChild(document.createElement('br'));
      p.appendChild(el('b', null, '첫 1위의 주인공이 되어 보세요.'));
      emp.appendChild(p);
      rankSheetBody.appendChild(emp);
    }
    if (personal) {
      var pn = el('div', 'sheet-note');
      pn.style.paddingTop = '10px';
      pn.style.borderTop = '1px dashed #EADFCB';
      pn.style.marginTop = '6px';
      pn.appendChild(document.createTextNode('내 최고 기록: '));
      pn.appendChild(el('b', null, personal.display + (personal.unit || '')));
      pn.appendChild(document.createTextNode(' · ' + betterLabel(def)));
      rankSheetBody.appendChild(pn);
    }
  }
  function openRankSheet() {
    if (!openDef) return;
    rankSheetOpen = true;
    renderRankSheet();
    rankSheetResume.querySelector('span').textContent = status === 'playing' ? '계속하기' : '닫기';
    rankSheet.hidden = false;
    LB.refresh().then(function () { updateRankButton(); if (rankSheetOpen) renderRankSheet(); });
  }
  function closeRankSheet() {
    rankSheetOpen = false;
    rankSheet.hidden = true;
    lastFrame = performance.now();
  }
  pRank.addEventListener('click', openRankSheet);
  rankSheetClose.addEventListener('click', closeRankSheet);
  rankSheetResume.addEventListener('click', closeRankSheet);
  rankSheet.addEventListener('click', function (e) { if (e.target === rankSheet) closeRankSheet(); });

  /* ---------------- Rank form ---------------- */
  function submitRank() {
    if (!pendingRank || rankSubmitted) return;
    var pr = pendingRank;
    var nick = cleanText(rankNick.value, 12) || LB.getNickname() || '플레이어';
    rankNick.value = nick;
    if (rankErr) rankErr.textContent = '';
    btnRankSubmit.disabled = true;
    rankSubmitted = true;
    LB.setNickname(nick);
    LB.submit(pr.gameId, { nick: nick, score: pr.score, display: pr.display, unit: pr.unit, detail: pr.detail }).then(function (res) {
      btnRankSubmit.disabled = false;
      if (res && res.ok) {
        rankForm.hidden = true;
        rankDone.hidden = false;
        rankDone.replaceChildren();
        if (res.entry) LB.markRecent(res.entry.uid);
        rankDone.appendChild(document.createTextNode(res.rank ? (medal(res.rank) + ' ') : '✅ '));
        rankDone.appendChild(el('b', null, res.rank ? (res.rank + '위') : '등록'));
        rankDone.appendChild(document.createTextNode(' 등록 완료!'));
        rankDone.appendChild(el('small', null, "'" + nick + "' 이름으로 기록판에 남았어요." + (res.local ? ' (오프라인: 이 브라우저에만 저장)' : '')));
        audio.play('ding');
        updateRankButton();
        renderGrid();
        updateHeroStats();
        refreshHallIfVisible();
        if (rankSheetOpen) renderRankSheet();
        pendingRank = null;
      } else {
        rankSubmitted = false;
        if (rankErr) rankErr.textContent = (res && res.error) || '등록하지 못했어요. 잠시 후 다시 시도해 주세요.';
      }
    });
  }
  btnRankSubmit.addEventListener('click', submitRank);
  rankNick.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); submitRank(); }
  });
  btnRankSkip.addEventListener('click', function () {
    rankForm.hidden = true;
    pendingRank = null;
    rankSubmitted = true;
  });

  /* ---------------- Player buttons ---------------- */
  pBack.addEventListener('click', closePlayer);
  btnList.addEventListener('click', closePlayer);
  btnRetry.addEventListener('click', function () {
    if (!openDef) return;
    audio.ready();
    audio.play('pop');
    startRun();
  });

  /* ---------------- Admin modal (server session auth) ---------------- */
  function adminLoginView() {
    var note = el('p', 'admin-note');
    note.appendChild(document.createTextNode('리센느 사이트와 '));
    note.appendChild(el('b', null, '같은 서버 관리자 계정'));
    note.appendChild(document.createTextNode('으로 로그인해요. 인증은 서버 세션에서 처리되고 비밀번호는 이 페이지에 저장되지 않아요. 로그인하면 모든 방문자가 함께 보는 기록판의 항목 삭제·초기화와 점검 모드 전환을 할 수 있어요.'));
    adminBody.appendChild(note);

    var form = el('form', 'admin-form');
    form.setAttribute('autocomplete', 'off');
    form.appendChild(el('label', 'admin-label', '관리자 비밀번호'));
    var pw = el('input', 'admin-input');
    pw.type = 'password';
    pw.maxLength = 128;
    pw.placeholder = '비밀번호를 입력하세요';
    pw.setAttribute('aria-label', '관리자 비밀번호');
    form.appendChild(pw);
    var err = el('p', 'admin-err', '');
    err.setAttribute('role', 'alert');
    form.appendChild(err);
    var loginBtn = el('button', 'admin-btn', '로그인');
    loginBtn.type = 'submit';
    form.appendChild(loginBtn);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var val = pw.value;
      if (!val) { err.textContent = '비밀번호를 입력해 주세요.'; return; }
      loginBtn.disabled = true;
      err.textContent = '';
      LB.adminLogin(val).then(function (r) {
        pw.value = '';
        if (r.ok) {
          adminAuth = { isOwner: true };
          adminFlash = { ok: '', err: '' };
          Promise.all([LB.refresh(), LB.getMaintenance()]).then(function (arr) {
            adminMaint = { enabled: !!arr[1].enabled, message: arr[1].message || '' };
            renderAdmin();
            refreshHallIfVisible(); updateRankButton(); updateRails();
          });
        } else {
          loginBtn.disabled = false;
          err.textContent = r.error || '로그인하지 못했어요.';
        }
      });
    });
    adminBody.appendChild(form);
    setTimeout(function () { try { pw.focus(); } catch (e) {} }, 40);
  }

  function renderAdmin() {
    adminBody.replaceChildren();
    if (!adminAuth.isOwner) { adminLoginView(); return; }

    var stats = el('div', 'admin-stats');
    [['기록 수', LB.totalRecords()], ['게임', QA.games.length], ['모드', LB.mode === 'remote' ? '서버' : '로컬']].forEach(function (pair) {
      var s = el('div', 'admin-stat');
      s.appendChild(el('b', null, String(pair[1])));
      s.appendChild(el('span', null, pair[0]));
      stats.appendChild(s);
    });
    adminBody.appendChild(stats);
    var info = el('p', 'admin-note');
    info.appendChild(document.createTextNode('리센느 사이트와 같은 '));
    info.appendChild(el('b', null, '서버 관리자 세션'));
    info.appendChild(document.createTextNode('으로 로그인됐어요. 비밀번호는 서버에서 해시로만 검증되며 이 페이지에는 저장되지 않아요. 아래 삭제·초기화·점검 모드는 모든 방문자가 함께 보는 '));
    info.appendChild(el('b', null, '서버 DB와 사이트 전체'));
    info.appendChild(document.createTextNode('에 바로 적용돼요.'));
    adminBody.appendChild(info);
    if (adminFlash.ok) adminBody.appendChild(el('p', 'admin-ok', adminFlash.ok));
    if (adminFlash.err) adminBody.appendChild(el('p', 'admin-err', adminFlash.err));

    // ---- maintenance mode ----
    var msec = el('div', 'admin-section');
    msec.appendChild(el('h4', null, '🛠 점검 모드'));
    var mstate = el('p', 'admin-note');
    mstate.style.marginBottom = '8px';
    mstate.appendChild(document.createTextNode('현재 상태: '));
    var mBadge = el('b', null, adminMaint.enabled ? 'ON — 방문자에게 503 점검 화면이 보여요' : 'OFF — 정상 운영 중');
    mBadge.style.color = adminMaint.enabled ? '#C92A2A' : '#0B7A5C';
    mstate.appendChild(mBadge);
    msec.appendChild(mstate);
    var mToggle = el('label', 'admin-toggle');
    var mCheck = el('input');
    mCheck.type = 'checkbox';
    mCheck.checked = !!adminMaint.enabled;
    mCheck.id = 'maintCheck';
    mToggle.appendChild(mCheck);
    mToggle.appendChild(document.createTextNode('점검 모드 켜기 (관리자만 통과, 나머지 방문자는 리센느 사이트·/arcade/ 모두 503 점검 화면)'));
    msec.appendChild(mToggle);
    var mInline = el('div', 'admin-inline');
    var mInput = el('input', 'admin-input');
    mInput.type = 'text';
    mInput.maxLength = 200;
    mInput.value = adminMaint.message || '';
    mInput.placeholder = '점검 안내 문구 (비우면 기본 문구)';
    mInput.setAttribute('aria-label', '점검 안내 문구');
    mInline.appendChild(mInput);
    var mBtn = el('button', 'admin-btn', '적용');
    mBtn.type = 'button';
    mBtn.addEventListener('click', function () {
      mBtn.disabled = true;
      LB.setMaintenance(mCheck.checked, mInput.value).then(function (r) {
        mBtn.disabled = false;
        if (r.ok) {
          adminMaint = { enabled: !!r.enabled, message: r.message || '' };
          adminFlash = { ok: r.enabled ? '점검 모드를 켰어요. 관리자 외 방문자는 이제 503 점검 화면을 봐요. 테스트 후 반드시 꺼 주세요!' : '점검 모드를 껐어요. 정상 운영으로 돌아왔어요.', err: '' };
          renderAdmin();
        } else {
          adminFlash = { ok: '', err: r.error || '점검 모드를 바꾸지 못했어요.' };
          renderAdmin();
        }
      });
    });
    mInline.appendChild(mBtn);
    msec.appendChild(mInline);
    if (adminMaint.enabled) {
      var mwarn = el('p', 'admin-err', '⚠ 점검 모드 ON 상태예요. 일반 방문자는 /arcade/ 와 /api/arcade/scores 모두 503으로 막혀요. 확인 후 꼭 꺼 주세요.');
      msec.appendChild(mwarn);
    }
    adminBody.appendChild(msec);

    // ---- leaderboard entries per game ----
    QA.games.forEach(function (g) {
      var arr = LB.listSync(g.id);
      var sec = el('div', 'admin-section');
      var head = el('div', 'admin-subhead');
      head.appendChild(el('span', null, g.emoji + ' ' + g.title + ' (' + arr.length + ')'));
      if (arr.length) {
        var clearBtn = el('button', 'admin-mini danger', '게임 기록 비우기');
        clearBtn.type = 'button';
        clearBtn.addEventListener('click', function () {
          confirmAction(clearBtn, '정말 비울까요?', function () {
            LB.clearScores(g.id).then(function (r) {
              afterAdminChange(r.ok ? (g.title + ' 기록을 비웠어요.') : null, r.ok ? null : r.error);
            });
          });
        });
        head.appendChild(clearBtn);
      }
      sec.appendChild(head);
      if (!arr.length) {
        sec.appendChild(el('div', 'hall-empty', '기록 없음'));
      } else {
        arr.forEach(function (e, i) {
          var row = el('div', 'admin-row');
          row.appendChild(el('span', 'ar-rank', i < 3 ? medal(i + 1) : String(i + 1)));
          row.appendChild(el('span', 'ar-nick', e.nick));
          row.appendChild(el('span', 'ar-val', e.label));
          row.appendChild(el('span', 'ar-date', fmtDate(e.date)));
          if (e.sid) {
            var del = el('button', 'ar-del', '삭제');
            del.type = 'button';
            del.addEventListener('click', function () {
              del.disabled = true;
              LB.removeEntry(g.id, e.sid).then(function (r) {
                afterAdminChange(r.ok ? ('"' + e.nick + '" 기록을 삭제했어요.') : null, r.ok ? null : r.error);
              });
            });
            row.appendChild(del);
          }
          sec.appendChild(row);
        });
      }
      adminBody.appendChild(sec);
    });

    // ---- global actions ----
    var dz = el('div', 'admin-section');
    dz.appendChild(el('h4', null, '전체 관리'));
    var acts = el('div', 'admin-actions');
    var resetAll = el('button', 'admin-btn danger', '전체 기록 초기화');
    resetAll.type = 'button';
    resetAll.addEventListener('click', function () {
      confirmAction(resetAll, '정말 전체 초기화?', function () {
        LB.clearScores(null).then(function (r) {
          afterAdminChange(r.ok ? ('전체 기록 ' + (r.removed || 0) + '건을 초기화했어요.') : null, r.ok ? null : r.error);
        });
      });
    });
    acts.appendChild(resetAll);
    var logout = el('button', 'admin-btn ghost', '로그아웃');
    logout.type = 'button';
    logout.addEventListener('click', function () {
      LB.adminLogout().then(function () {
        adminAuth = { isOwner: false };
        adminFlash = { ok: '', err: '' };
        LB.refresh().then(function () { renderAdmin(); refreshHallIfVisible(); updateRankButton(); updateRails(); });
      });
    });
    acts.appendChild(logout);
    dz.appendChild(acts);
    adminBody.appendChild(dz);
  }

  function confirmAction(btn, confirmLabel, fn) {
    if (btn.dataset.confirm === '1') {
      btn.dataset.confirm = '';
      fn();
      return;
    }
    var orig = btn.textContent;
    btn.dataset.confirm = '1';
    btn.dataset.orig = orig;
    btn.textContent = confirmLabel;
    setTimeout(function () {
      if (btn.dataset.confirm === '1') {
        btn.dataset.confirm = '';
        btn.textContent = btn.dataset.orig || orig;
      }
    }, 3200);
  }

  function afterAdminChange(okMsg, errMsg) {
    adminFlash = { ok: okMsg || '', err: errMsg || '' };
    updateHeroStats();
    renderGrid();
    refreshHallIfVisible();
    updateRankButton();
    updateRails();
    if (rankSheetOpen) renderRankSheet();
    renderAdmin();
  }

  function openAdmin() {
    adminIsOpen = true;
    adminModal.hidden = false;
    document.body.classList.add('no-scroll');
    adminFlash = { ok: '', err: '' };
    adminBody.replaceChildren(el('p', 'admin-note', '관리자 상태를 확인하는 중…'));
    LB.me().then(function (me) {
      adminAuth = { isOwner: !!me.isOwner };
      if (!adminAuth.isOwner) return true;
      return Promise.all([LB.refresh(), LB.getMaintenance()]).then(function (arr) {
        adminMaint = { enabled: !!arr[1].enabled, message: arr[1].message || '' };
        refreshHallIfVisible(); updateRankButton(); updateRails();
        return true;
      });
    }).then(function () {
      renderAdmin();
    }).catch(function () {
      adminAuth = { isOwner: false };
      renderAdmin();
    });
  }
  function closeAdmin() {
    adminIsOpen = false;
    adminModal.hidden = true;
    if (playerEl.hidden) document.body.classList.remove('no-scroll');
  }
  adminOpenBtn.addEventListener('click', openAdmin);
  adminClose.addEventListener('click', closeAdmin);
  adminModal.addEventListener('click', function (e) { if (e.target === adminModal) closeAdmin(); });

  /* ---------------- Pointer input on canvas ---------------- */
  function ptr(e) {
    var r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
  }
  canvas.addEventListener('pointerdown', function (e) {
    if (status !== 'playing' || rankSheetOpen || !currentGame) return;
    e.preventDefault();
    audio.ready();
    activePointerId = e.pointerId;
    lastPointer = ptr(e);
    try { if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId); } catch (err) {}
    if (currentGame.down) {
      try { currentGame.down(lastPointer.x, lastPointer.y, e); } catch (err) { console.error(err); }
    }
  });
  canvas.addEventListener('pointermove', function (e) {
    if (activePointerId !== e.pointerId || status !== 'playing' || !currentGame) return;
    e.preventDefault();
    lastPointer = ptr(e);
    if (currentGame.move) {
      try { currentGame.move(lastPointer.x, lastPointer.y, e); } catch (err) { console.error(err); }
    }
  });
  function onPointerEnd(e) {
    if (activePointerId !== e.pointerId) return;
    activePointerId = null;
    if (status !== 'playing' || !currentGame) return;
    var p = ptr(e);
    lastPointer = p;
    if (currentGame.up) {
      try { currentGame.up(p.x, p.y, e); } catch (err) { console.error(err); }
    }
  }
  canvas.addEventListener('pointerup', onPointerEnd);
  canvas.addEventListener('pointercancel', function (e) {
    if (activePointerId !== e.pointerId) return;
    activePointerId = null;
    if (status === 'playing' && currentGame) {
      try {
        if (currentGame.cancel) currentGame.cancel(lastPointer);
        else if (currentGame.up && lastPointer) currentGame.up(lastPointer.x, lastPointer.y, e);
      } catch (err) {}
    }
  });
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  /* ---------------- Keyboard ---------------- */
  function isTyping(e) {
    var t = e.target;
    return !!(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable));
  }
  window.addEventListener('keydown', function (e) {
    if (adminIsOpen) {
      if (e.key === 'Escape') { closeAdmin(); e.preventDefault(); }
      return;
    }
    if (playerEl.hidden) return;
    if (e.key === 'Escape') {
      if (rankSheetOpen) { closeRankSheet(); e.preventDefault(); return; }
      if (status === 'over') { closePlayer(); e.preventDefault(); }
      return;
    }
    if (rankSheetOpen) {
      if (e.code === 'Enter' && !isTyping(e)) { e.preventDefault(); closeRankSheet(); }
      return;
    }
    if (status === 'over') {
      if (isTyping(e)) return;
      var onBtn = e.target && e.target.tagName === 'BUTTON';
      if (!onBtn && (e.code === 'Enter' || e.code === 'KeyR') && !e.repeat) {
        e.preventDefault();
        audio.ready();
        startRun();
      }
      return;
    }
    if (status !== 'playing' || !currentGame) return;
    if (isTyping(e)) return;
    if (e.code === 'Space' || e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'ArrowUp' || e.code === 'ArrowDown') e.preventDefault();
    audio.ready();
    if (currentGame.key) {
      try { currentGame.key(e.code, true, e.repeat === true); } catch (err) { console.error(err); }
    }
  });
  window.addEventListener('keyup', function (e) {
    if (playerEl.hidden || status !== 'playing' || !currentGame) return;
    if (isTyping(e)) return;
    if (currentGame.key) {
      try { currentGame.key(e.code, false, false); } catch (err) { console.error(err); }
    }
  });
  window.addEventListener('blur', function () {
    if (!currentGame || status !== 'playing') return;
    if (currentGame.blur) { try { currentGame.blur(); } catch (e) {} }
  });

  /* ---------------- Main loop (플레이어가 열려 있을 때만 rAF 동작, 닫히면 정지) ---------------- */
  var rafId = 0;
  function frame(now) {
    rafId = 0;
    if (!openDef) { lastFrame = now; return; }
    var dt = (now - lastFrame) / 1000;
    lastFrame = now;
    if (dt < 0) dt = 0;
    if (dt > 0.05) dt = 0.05;
    if (status === 'playing' && currentGame && !rankSheetOpen) {
      runT += dt;
      try { if (currentGame.update) currentGame.update(dt, runT); } catch (err) { console.error(err); }
    }
    if (currentGame && ctx) {
      try {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, W, H);
        if (currentGame.draw) currentGame.draw(ctx, runT);
      } catch (err) { console.error(err); }
    }
    rafId = requestAnimationFrame(frame);
  }
  function startLoop() {
    if (rafId) return;
    lastFrame = performance.now();
    rafId = requestAnimationFrame(frame);
  }
  function stopLoop() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  }

  /* ---------------- Debug / test hooks ---------------- */
  window.__qa = {
    W: W, H: H,
    info: function () {
      return {
        open: openDef ? openDef.id : null,
        status: status,
        lastResult: lastResult,
        pendingRank: pendingRank,
        rankSheetOpen: rankSheetOpen,
        rankFormVisible: !rankForm.hidden,
        leaderboardMode: LB.mode,
        state: JSON.parse(JSON.stringify(state)),
        leaderboard: LB.dump(),
        adminOpen: adminIsOpen
      };
    },
    debug: function () { return (currentGame && currentGame.debug) ? currentGame.debug() : null; },
    forceEnd: function () { if (status === 'playing' && currentGame && currentGame.forceEnd) currentGame.forceEnd(); },
    audioState: function () { return audio.ctx ? audio.ctx.state : 'none'; },
    refreshLeaderboard: function () { return LB.refresh(); },
    games: function () { return QA.games.map(function (g) { return { id: g.id, title: g.title, rankOrder: g.rankOrder || 'desc', unit: g.unit || '' }; }); }
  };

  /* ---------------- Init ---------------- */
  function init() {
    QA.games.forEach(function (g) { LB.orders[g.id] = g.rankOrder === 'asc' ? 'asc' : 'desc'; });
    LB.onChange(function () {
      refreshHallIfVisible();
      updateRankButton();
      updateRails();
      if (rankSheetOpen) renderRankSheet();
    });
    applySoundUI();
    updateHeroStats();
    renderGrid();
    // load shared SQLite leaderboard (falls back to local storage if unreachable)
    LB.refresh().then(function () {
      refreshHallIfVisible();
      updateRankButton();
      updateRails();
      if (rankSheetOpen) renderRankSheet();
    });
    try {
      var m = /[#&?]play=([a-z0-9_-]+)/i.exec(location.hash || '');
      if (m) {
        var g = QA.games.filter(function (x) { return x.id === m[1]; })[0];
        if (g) setTimeout(function () { openGame(g.id); }, 60);
      }
    } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
