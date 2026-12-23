/* 🧻 두루마리 휴지 끝장 풀기 — 10초 동안 아래로 쓸어 최대한 많이! 세게 당기면 찢어짐! (PC: S/↓/Space 연타) */
(function () {
  'use strict';
  var W = 480, H = 720, U = QA.util, au = QA.audio, Particles = QA.Particles;
  var DURATION = 10;

  var THUMB = '' +
  '<svg viewBox="0 0 400 250" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
    '<defs><linearGradient id="tlBg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E9F9F4"/><stop offset="1" stop-color="#CFF0E6"/></linearGradient></defs>' +
    '<rect width="400" height="250" fill="url(#tlBg)"/>' +
    '<g stroke="#BBE7DA" stroke-width="2" opacity=".7"><path d="M0 50H400M0 100H400M0 150H400M0 200H400"/><path d="M50 0V250M150 0V250M250 0V250M350 0V250"/></g>' +
    '<rect y="232" width="400" height="18" fill="#B7E3D5"/>' +
    '<g transform="translate(118 84)">' +
      '<circle r="64" fill="#FFFFFF"/><circle r="64" fill="none" stroke="#D5E7E1" stroke-width="5"/>' +
      '<g fill="none" stroke="#E1EEEA" stroke-width="4"><circle r="52"/><circle r="42"/><circle r="32"/></g>' +
      '<circle r="16" fill="#B7CFC8"/><circle r="16" fill="none" stroke="#98B8AE" stroke-width="4"/>' +
      '<g stroke="#CFE3DD" stroke-width="5" stroke-linecap="round"><path d="M0 -58V-40M56 16L40 10M-56 16L-40 10"/></g>' +
    '</g>' +
    '<path d="M170 122 C260 140 300 170 200 196 S60 220 130 244" stroke="#FFFFFF" stroke-width="46" fill="none" stroke-linecap="round"/>' +
    '<path d="M170 122 C260 140 300 170 200 196 S60 220 130 244" stroke="#DCEBE6" stroke-width="4" fill="none" stroke-dasharray="14 12"/>' +
    '<path d="M176 132 C262 148 296 174 206 200" stroke="#F4FAF8" stroke-width="18" fill="none" stroke-linecap="round"/>' +
    '<g transform="translate(318 60)"><circle r="34" fill="#FFFFFF" stroke="#B7E3D5" stroke-width="4"/><path d="M0 -18V0L12 10" stroke="#1E9E88" stroke-width="6" fill="none" stroke-linecap="round"/><circle r="34" fill="none" stroke="#2FB59A" stroke-width="4" stroke-dasharray="160 60" stroke-linecap="round" transform="rotate(-90)"/></g>' +
    '<text x="318" y="132" font-family="Jua,sans-serif" text-anchor="middle" font-size="20" fill="#128A72">10초!</text>' +
    '<g stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".9"><path d="M236 72l24 18M252 56l22 18"/></g>' +
    '<text x="300" y="208" font-family="Jua,sans-serif" font-size="30" fill="#128A72" transform="rotate(-6 300 208)">쫙!</text>' +
  '</svg>';

  QA.register({
    id: 'toilet',
    title: '두루마리 휴지 끝장 풀기',
    emoji: '🧻',
    subtitle: '10초 안에 얼마나 길게 풀 수 있나!',
    rule: '10초 동안 아래로 빠르게 쓸어내려 휴지를 풀어내세요. 너무 세게 끌면 찢어져요!',
    badges: ['⬇️ 아래로 쓸기', '⚡ 10초 스퍼트'],
    hintPC: '마우스로 아래로 세게 쓸어내리기(반복) · <kbd>S</kbd>/<kbd>↓</kbd>/<kbd>Space</kbd> 연타도 OK!',
    hintTouch: '손가락으로 아래로 쓸어내리기 반복! 너무 세게 당기면 찢어져요',
    scoreLabel: '길이',
    unit: 'm',
    rankOrder: 'desc',
    heat: 88,
    added: 7,
    accent: '#0CA678',
    accentSoft: '#D3F7EC',
    tint: '#F0FBF7',
    thumb: THUMB,
    create: function (api) {
      var isTouch = api.isTouch;
      var t = 0, over = false;
      var timeLeft = DURATION, rolled = 0, strain = 0, vSmooth = 0;
      var ptrDown = false, lastPtrY = 0, lastPtrT = 0, lastPullT = -10;
      var shake = 0, flash = 0, popT = 0, tickT = 0, hintT = 3.6, tearT = 0;
      var pops = [], parts = new Particles(), streaks = [];

      function end(headline, detail) {
        if (over) return;
        over = true;
        api.gameOver({
          score: Math.round(rolled * 100) / 100,
          display: U.fmt1(rolled),
          unit: 'm',
          headline: headline,
          detail: detail,
          emoji: '🧻'
        });
      }

      function tear() {
        if (over) return;
        tearT = 0.4; shake = 0.55;
        au.play('tear');
        api.vibrate(70);
        for (var i = 0; i < 26; i++) {
          parts.list.push({
            x: 240 + U.rand(-70, 70), y: 360 + U.rand(-60, 120),
            vx: U.rand(-260, 260), vy: U.rand(-320, 120), life: U.rand(0.5, 1.0), max: 1.0,
            size: U.rand(6, 14), color: U.pick(['#FFFFFF', '#F2FAF7', '#DCEBE6']), g: 380, drag: 0.6,
            shape: 'rect', rot: U.rand(0, 6), vr: U.rand(-10, 10), text: null
          });
        }
        end('아악, 찢어졌다!', '휴지 ' + U.fmt1(rolled) + 'm에서 끊어짐 · ' + U.fmt1(DURATION - Math.max(0, timeLeft)) + '초 만에');
      }

      function setHud() {
        api.setScore(U.fmt1(rolled), 'm');
        api.setSub('⏱ ' + Math.max(0, timeLeft).toFixed(1) + '초 · 찢어짐 ' + Math.round(strain) + '%');
        api.setProgress(Math.max(0, timeLeft / DURATION));
      }
      setHud();

      function keyStroke() {
        if (over) return;
        rolled += 0.9;
        strain = Math.min(100, strain + 8.5);
        lastPullT = t;
        vSmooth = 1400;
        au.play('pop');
        pops.push({ x: 240 + U.rand(-60, 60), y: 300 + U.rand(0, 120), text: '+0.9m', color: '#128A72', life: 0.6, max: 0.6, size: 20 });
        if (Math.random() < 0.6) {
          streaks.push({ x: U.rand(120, 360), y: U.rand(180, 420), len: U.rand(40, 90), life: 0.25, max: 0.25 });
        }
        if (strain >= 100) tear();
      }

      return {
        update: function (dt) {
          t += dt;
          hintT = Math.max(0, hintT - dt);
          shake = Math.max(0, shake - dt);
          tearT = Math.max(0, tearT - dt);
          parts.update(dt);
          for (var s = streaks.length - 1; s >= 0; s--) { streaks[s].life -= dt; if (streaks[s].life <= 0) streaks.splice(s, 1); }
          for (var p = pops.length - 1; p >= 0; p--) { pops[p].life -= dt; pops[p].y -= 40 * dt; if (pops[p].life <= 0) pops.splice(p, 1); }
          if (over) return;

          timeLeft -= dt;
          if (timeLeft <= 3 && timeLeft > 0) {
            tickT -= dt;
            if (tickT <= 0) { tickT = 0.5; au.play('tick'); }
          }
          // cooling
          if (t - lastPullT > 0.1) {
            strain = Math.max(0, strain - 55 * dt);
            vSmooth = U.damp(vSmooth, 0, 10, dt);
          }
          if (strain >= 100) { tear(); return; }

          api.setSub('⏱ ' + Math.max(0, timeLeft).toFixed(1) + '초 · 찢어짐 ' + Math.round(strain) + '%');
          api.setScore(U.fmt1(rolled), 'm');
          api.setProgress(Math.max(0, timeLeft / DURATION));

          if (timeLeft <= 0) {
            end('완벽하게 다 풀었다!', '10초 동안 ' + U.fmt1(rolled) + 'm 풀기 성공 · 최고 텐션을 참아냈어요');
          }
        },

        draw: function (ctx) {
          // bathroom tiles
          var bg = ctx.createLinearGradient(0, 0, 0, H);
          bg.addColorStop(0, '#EFFBF7');
          bg.addColorStop(0.7, '#D9F5EC');
          bg.addColorStop(1, '#C4EDE0');
          ctx.fillStyle = bg;
          ctx.fillRect(0, 0, W, H);
          ctx.save();
          ctx.strokeStyle = 'rgba(120,200,180,.28)';
          ctx.lineWidth = 2;
          for (var y = 56; y < 640; y += 64) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
          for (var x = 32; x < W; x += 64) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 640); ctx.stroke(); }
          ctx.restore();
          // floor
          ctx.fillStyle = '#B7E3D5';
          ctx.fillRect(0, 640, W, 80);
          ctx.fillStyle = '#A3D9C8';
          ctx.fillRect(0, 640, W, 8);

          ctx.save();
          if (shake > 0) ctx.translate(Math.sin(t * 80) * 6 * (shake / 0.55), Math.cos(t * 66) * 5 * (shake / 0.55));

          // paper pile at bottom (grows with rolled)
          var pileH = Math.min(150, 8 + rolled * 3.6);
          ctx.save();
          for (var i = 0; i < 9; i++) {
            var py = 700 - (i / 9) * pileH;
            var wob = Math.sin(t * 2 + i * 1.2) * 3;
            U.fillRR(ctx, 240 - 120 - (i % 3) * 8 + wob, py - 10, 240 + (i % 3) * 16, 16, 8, i % 2 ? '#FFFFFF' : '#F1FAF7');
            U.strokeRR(ctx, 240 - 120 - (i % 3) * 8 + wob, py - 10, 240 + (i % 3) * 16, 16, 8, 'rgba(160,205,192,.5)', 2);
          }
          ctx.restore();

          // sheet ribbon flowing from roll to pile
          var rollX = 148, rollY = 132, rollR = 60;
          var topX = rollX + rollR * 0.72, topY = rollY + rollR * 0.7;
          var strandAmp = 6 + (vSmooth / 1200) * 10;
          var segs = 16;
          var pts = [];
          for (var k = 0; k <= segs; k++) {
            var u = k / segs;
            var yy = U.lerp(topY, 700 - pileH, u);
            var xx = U.lerp(topX, 240, Math.pow(u, 0.55)) + Math.sin(u * 8 + t * 4) * strandAmp * u;
            pts.push([xx, yy]);
          }
          ctx.save();
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(pts[0][0], pts[0][1]);
          for (var q = 1; q < pts.length; q++) ctx.lineTo(pts[q][0], pts[q][1]);
          ctx.strokeStyle = '#CFE5DF';
          ctx.lineWidth = 54;
          ctx.stroke();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 46;
          ctx.stroke();
          // paper dashed lines moving down
          ctx.setLineDash([8, 14]);
          ctx.lineDashOffset = -rolled * 90;
          ctx.strokeStyle = 'rgba(170,210,200,.55)';
          ctx.lineWidth = 4;
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();

          // motion streaks
          for (var st = 0; st < streaks.length; st++) {
            var sk = streaks[st];
            ctx.globalAlpha = (sk.life / sk.max) * 0.7;
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 5; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(sk.x, sk.y); ctx.lineTo(sk.x, sk.y + sk.len); ctx.stroke();
          }
          ctx.globalAlpha = 1;

          // roll + holder
          var rollAng = rolled * 14;
          ctx.save();
          ctx.translate(rollX, rollY);
          // bracket
          U.fillRR(ctx, -rollR - 26, -10, 26, 20, 8, '#8FA9A2');
          U.fillRR(ctx, -2, -rollR - 18, 4, 14, 2, '#B7CFC8');
          // shadow
          U.circle(ctx, 4, 8, rollR + 4, 'rgba(60,110,95,.16)');
          U.circle(ctx, 0, 0, rollR, '#FFFFFF');
          U.circle(ctx, 0, 0, rollR, '#E3F0EC');
          U.circle(ctx, -2, -2, rollR - 4, '#FFFFFF');
          ctx.save();
          ctx.rotate(rollAng);
          ctx.strokeStyle = '#E1EEE9';
          ctx.lineWidth = 4;
          for (var r = 18; r < rollR - 6; r += 11) { ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke(); }
          ctx.fillStyle = '#B7CFC8';
          ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#E9F6F3';
          ctx.beginPath(); ctx.arc(0, 0, 8, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#A9C7BF'; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(0, 15); ctx.lineTo(0, rollR - 14); ctx.stroke();
          ctx.restore();
          ctx.restore();

          // strain gauge (right)
          var gx = 404, gy = 210, gw = 34, gh = 330;
          U.fillRR(ctx, gx - 5, gy - 5, gw + 10, gh + 10, 22, 'rgba(255,255,255,.78)');
          U.strokeRR(ctx, gx - 5, gy - 5, gw + 10, gh + 10, 22, 'rgba(30,158,136,.28)', 2);
          ctx.save();
          U.rr(ctx, gx, gy, gw, gh, 16);
          ctx.clip();
          ctx.fillStyle = 'rgba(215,242,235,.7)';
          ctx.fillRect(gx, gy, gw, gh);
          var fh = (strain / 100) * gh;
          var sg = ctx.createLinearGradient(0, gy + gh, 0, gy);
          sg.addColorStop(0, '#40C057');
          sg.addColorStop(0.55, '#FFD43B');
          sg.addColorStop(0.8, '#FF922B');
          sg.addColorStop(1, '#FF4D4D');
          ctx.fillStyle = sg;
          ctx.fillRect(gx + 6, gy + gh - fh, gw - 12, fh);
          ctx.restore();
          // tear marks
          ctx.strokeStyle = 'rgba(201,42,42,.6)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(gx, gy + 14); ctx.lineTo(gx + gw, gy + 14);
          ctx.stroke();
          U.text(ctx, '찢어짐', gx + gw / 2, gy - 30, { size: 17, color: '#0B7A5C' });
          U.text(ctx, '위험!', gx + gw / 2, gy - 55, { size: 14, color: '#C92A2A', alpha: strain > 70 ? (0.6 + Math.sin(t * 14) * 0.4) : 0.35, weight: 900, font: '900 14px "Noto Sans KR", sans-serif' });
          if (strain > 78) {
            ctx.save();
            ctx.globalAlpha = 0.14 + Math.sin(t * 16) * 0.08;
            ctx.fillStyle = '#FF4D4D';
            ctx.fillRect(0, 0, W, H);
            ctx.restore();
          }

          // timer ring (top right)
          U.fillRR(ctx, W - 136, 16, 120, 42, 21, 'rgba(255,255,255,.85)');
          U.strokeRR(ctx, W - 136, 16, 120, 42, 21, 'rgba(12,166,120,.35)', 2);
          U.text(ctx, '⏱ ' + Math.max(0, timeLeft).toFixed(1) + '초', W - 76, 38, { size: 21, color: timeLeft <= 3 ? '#C92A2A' : '#0B7A5C' });

          // length chip
          U.fillRR(ctx, 20, 20, 150, 48, 24, 'rgba(255,255,255,.88)');
          U.strokeRR(ctx, 20, 20, 150, 48, 24, 'rgba(12,166,120,.35)', 2);
          U.text(ctx, '🧻 ' + U.fmt1(rolled) + ' m', 95, 45, { size: 22, color: '#0B7A5C' });

          ctx.restore();

          // hint
          if (hintT > 0 && !over) {
            var a = Math.min(1, hintT) * (0.7 + Math.sin(t * 5) * 0.3);
            U.fillRR(ctx, 54, 660, 372, 44, 22, 'rgba(15,60,50,.8)');
            U.text(ctx, isTouch ? '아래로 쓸어내리기! 세게 당기면 찢어져요' : '마우스로 아래로 쓸기 또는 S/↓/Space 연타!', W / 2, 683, { size: 14, color: '#E9FFF8', alpha: a, weight: 800, font: '800 14px "Noto Sans KR", sans-serif' });
          }

          for (var p = 0; p < pops.length; p++) {
            var pp = pops[p];
            U.text(ctx, pp.text, pp.x, pp.y, { size: pp.size, color: pp.color, alpha: U.clamp(pp.life / pp.max * 1.4, 0, 1), stroke: '#FFFFFF', strokeW: 5 });
          }
          parts.draw(ctx);

          if (tearT > 0) {
            ctx.save();
            ctx.globalAlpha = tearT / 0.4 * 0.55;
            ctx.fillStyle = '#FF6B6B';
            ctx.fillRect(0, 0, W, H);
            ctx.restore();
          }
        },

        down: function (x, y) {
          if (over) return;
          ptrDown = true;
          lastPtrY = y;
          lastPtrT = performance.now();
        },
        move: function (x, y) {
          if (!ptrDown || over) return;
          var now = performance.now();
          var dtm = Math.max(0.004, (now - lastPtrT) / 1000);
          var dy = y - lastPtrY;
          lastPtrY = y;
          lastPtrT = now;
          if (dy <= 0) return;
          var v = dy / dtm;
          rolled += dy * 0.012;
          lastPullT = t;
          vSmooth = U.lerp(vSmooth, v, 0.55);
          var overK = U.clamp((v - 950) / 1000, 0, 2.5);
          if (overK > 0) strain += overK * 60 * dtm;
          if (v > 2200) strain += (v - 2200) / 1000 * 3;
          strain = Math.min(100, strain);
          popT -= dtm;
          if (popT <= 0) {
            popT = 0.16;
            pops.push({ x: U.rand(140, 340), y: U.rand(220, 420), text: '+.' + U.randInt(1, 9) + 'm', color: '#128A72', life: 0.45, max: 0.45, size: 17 });
            streaks.push({ x: U.rand(100, 380), y: U.rand(180, 420), len: U.rand(40, 100), life: 0.22, max: 0.22 });
          }
          au.tone(340 + Math.min(500, v * 0.16), 0.04, { type: 'triangle', vol: 0.08 });
          if (strain >= 100) tear();
        },
        up: function () { ptrDown = false; },
        cancel: function () { ptrDown = false; },
        blur: function () { ptrDown = false; },
        key: function (code, down, repeat) {
          if (code === 'KeyS' || code === 'ArrowDown' || code === 'Space') {
            if (down && !repeat) keyStroke();
            return true;
          }
          return false;
        },
        forceEnd: function () { end('테스트 종료', '휴지 ' + U.fmt1(rolled) + 'm'); },
        debug: function () { return { t: t, timeLeft: timeLeft, rolled: rolled, strain: strain, vSmooth: vSmooth, over: over }; },
        destroy: function () { parts.clear(); }
      };
    }
  });
})();
