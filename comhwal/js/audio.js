/* ============================================================
   Web Audio 합성 효과음 (외부 파일 0개 · 100% 오프라인)
   ============================================================ */
(function () {
  'use strict';
  var ctx = null;
  var master = null;
  var muted = false;
  try { muted = localStorage.getItem('cw_muted') === '1'; } catch (e) {}

  function ensure() {
    if (ctx) return ctx;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.32;
      master.connect(ctx.destination);
    } catch (e) { ctx = null; }
    return ctx;
  }
  function resume() {
    if (ctx && ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
  }
  function setMuted(m) {
    muted = !!m;
    try { localStorage.setItem('cw_muted', muted ? '1' : '0'); } catch (e) {}
    if (master) master.gain.value = muted ? 0 : 0.32;
  }
  function isMuted() { return muted; }
  function toggle() { setMuted(!muted); return muted; }

  function tone(freq, start, dur, type, vol, slideTo) {
    if (!ensure() || muted) return;
    resume();
    var t0 = ctx.currentTime + (start || 0);
    var o = ctx.createOscillator();
    var g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.5, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + dur + 0.03);
  }
  function noise(start, dur, vol, filterFreq, slideTo) {
    if (!ensure() || muted) return;
    resume();
    var t0 = ctx.currentTime + (start || 0);
    var len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = ctx.createBufferSource(); src.buffer = buf;
    var f = ctx.createBiquadFilter(); f.type = 'bandpass';
    f.frequency.setValueAtTime(filterFreq || 900, t0);
    if (slideTo) f.frequency.exponentialRampToValueAtTime(Math.max(60, slideTo), t0 + dur);
    f.Q.value = 1.4;
    var g = ctx.createGain();
    g.gain.setValueAtTime(vol || 0.4, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t0); src.stop(t0 + dur + 0.02);
  }

  var SFX = {
    click: function () { tone(660, 0, 0.07, 'triangle', 0.25, 520); },
    open: function () { tone(520, 0, 0.09, 'sine', 0.3, 880); },
    correct: function () { // 띠링!
      tone(880, 0, 0.14, 'triangle', 0.5);
      tone(1174.7, 0.085, 0.2, 'triangle', 0.5);
      tone(1568, 0.17, 0.22, 'sine', 0.32);
    },
    correctHigh: function () { // 콤보용 더 화려한 띠링
      tone(1046.5, 0, 0.1, 'triangle', 0.45);
      tone(1318.5, 0.07, 0.12, 'triangle', 0.45);
      tone(1568, 0.14, 0.14, 'triangle', 0.45);
      tone(2093, 0.21, 0.26, 'sine', 0.4);
    },
    wrong: function () { // 낮은 툭 소리
      tone(196, 0, 0.18, 'sine', 0.55, 110);
      tone(146.8, 0.08, 0.24, 'triangle', 0.4, 92);
      noise(0, 0.08, 0.14, 240);
    },
    attack: function () { // 펀치 타격
      noise(0, 0.12, 0.5, 1600, 220);
      tone(220, 0, 0.14, 'square', 0.28, 70);
    },
    crit: function () { // 크리티컬!
      noise(0, 0.16, 0.55, 2400, 300);
      tone(330, 0, 0.14, 'sawtooth', 0.32, 90);
      tone(1318.5, 0.05, 0.12, 'triangle', 0.5);
      tone(1760, 0.11, 0.14, 'triangle', 0.5);
      tone(2637, 0.18, 0.26, 'sine', 0.42);
    },
    bossHurt: function () { tone(150, 0, 0.22, 'sawtooth', 0.4, 70); noise(0, 0.14, 0.25, 500, 120); },
    bossDie: function () { // 보스 처치 팡파레
      var seq = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      for (var i = 0; i < seq.length; i++) tone(seq[i], i * 0.1, 0.22, 'triangle', 0.5);
      tone(1568, 0.52, 0.5, 'sine', 0.45);
      tone(1046.5, 0.52, 0.5, 'triangle', 0.3);
      noise(0.5, 0.5, 0.12, 5000, 2500);
    },
    victory: function () { // 레슨 완료 징글
      var seq = [523.25, 659.25, 783.99, 1046.5];
      for (var i = 0; i < seq.length; i++) tone(seq[i], i * 0.095, 0.2, 'triangle', 0.48);
      tone(1318.5, 0.4, 0.42, 'sine', 0.42);
    },
    defeat: function () {
      var seq = [392, 349.23, 293.66, 220];
      for (var i = 0; i < seq.length; i++) tone(seq[i], i * 0.15, 0.28, 'triangle', 0.42);
    },
    coin: function () { tone(1318.5, 0, 0.08, 'square', 0.25); tone(1760, 0.06, 0.18, 'square', 0.22); },
    levelup: function () {
      var seq = [523.25, 784, 1046.5, 1568];
      for (var i = 0; i < seq.length; i++) tone(seq[i], i * 0.085, 0.2, 'triangle', 0.5);
      tone(2093, 0.36, 0.45, 'sine', 0.4);
    },
    star: function () { tone(1568, 0, 0.12, 'triangle', 0.4); tone(2093, 0.08, 0.2, 'triangle', 0.36); },
    tick: function () { tone(880, 0, 0.04, 'square', 0.13); },
    whoosh: function () { noise(0, 0.18, 0.22, 600, 2600); },
    purchase: function () { tune([784, 988, 1318]); },
    shield: function () { tone(392, 0, 0.12, 'sine', 0.4); tone(587.33, 0.07, 0.22, 'sine', 0.4); },
    hint: function () { tone(1046.5, 0, 0.08, 'sine', 0.3); tone(1318.5, 0.06, 0.12, 'sine', 0.3); },
    freeze: function () { tone(1568, 0, 0.25, 'sine', 0.35, 523.25); noise(0, 0.25, 0.12, 4000, 800); }
  };
  function tune(notes) {
    for (var i = 0; i < notes.length; i++) tone(notes[i], i * 0.085, 0.2, 'triangle', 0.45);
  }

  window.CW_SFX = {
    play: function (name) { try { (SFX[name] || SFX.click)(); } catch (e) {} },
    toggle: toggle, isMuted: isMuted, setMuted: setMuted, unlock: function () { ensure(); resume(); }
  };
})();
