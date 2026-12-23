/* 🍜 물선 딱! 컵라면 — 흔들리는 주전자로 빨간 점선에 딱 맞춰 붓기 (5라운드, 오차 mm 채점) */
(function () {
  'use strict';
  var W = 480, H = 720, U = QA.util, au = QA.audio, Particles = QA.Particles;
  var ROUNDS = 5, CAP_MM = 56, PX_PER_MM = 5;
  var CUP_TOP = 340, CUP_BOTTOM = 640, TOP_HW = 100, BOT_HW = 74;

  var THUMB = '' +
  '<svg viewBox="0 0 400 250" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
    '<defs><linearGradient id="rmBg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF3E4"/><stop offset="1" stop-color="#FFE3C6"/></linearGradient>' +
    '<linearGradient id="rmWater" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8FDBFF"/><stop offset="1" stop-color="#3AA6EE"/></linearGradient></defs>' +
    '<rect width="400" height="250" fill="url(#rmBg)"/>' +
    '<rect y="212" width="400" height="38" fill="#F2C894"/><rect y="212" width="400" height="7" fill="#E2B57E"/>' +
    '<g opacity=".5" fill="#fff"><ellipse cx="70" cy="40" rx="34" ry="10"/><ellipse cx="316" cy="56" rx="40" ry="11"/><ellipse cx="250" cy="30" rx="22" ry="7"/></g>' +
    '<g transform="translate(150 128)">' +
      '<path d="M-72 -84H72L56 96H-56Z" fill="#FFFDF8" stroke="#E7D7BF" stroke-width="3"/>' +
      '<path d="M-72 -84H72L69 -56H-69Z" fill="#FF5A4A"/>' +
      '<path d="M-64 -74H64" stroke="#fff" stroke-width="5" opacity=".9"/>' +
      '<text x="0" y="-62" font-family="Jua,sans-serif" text-anchor="middle" font-size="21" fill="#fff">컵라면</text>' +
      '<clipPath id="rmCupClip"><path d="M-66 -36H66L52 90H-52Z"/></clipPath>' +
      '<g clip-path="url(#rmCupClip)">' +
        '<rect x="-70" y="14" width="140" height="90" fill="url(#rmWater)"/>' +
        '<path d="M-70 14 Q-44 4 -18 14 T34 14 T84 14" stroke="#BDEBFF" stroke-width="6" fill="none"/>' +
        '<g stroke="#FFD45E" stroke-width="7" fill="none" stroke-linecap="round"><path d="M-42 74 q10 -12 20 0 t20 0"/><path d="M-2 82 q10 -12 20 0 t20 0"/></g>' +
      '</g>' +
      '<path d="M-70 6H70" stroke="#FF3B30" stroke-width="4" stroke-dasharray="10 8" stroke-linecap="round"/>' +
    '</g>' +
    '<g transform="translate(300 66) rotate(28)">' +
      '<ellipse cx="0" cy="0" rx="46" ry="34" fill="#B8C6D6"/><ellipse cx="0" cy="0" rx="46" ry="34" fill="none" stroke="#8A9BAE" stroke-width="4"/>' +
      '<ellipse cx="-4" cy="-6" rx="26" ry="16" fill="#D7E2EE"/>' +
      '<path d="M42 16L82 42" stroke="#8A9BAE" stroke-width="15" stroke-linecap="round"/><path d="M44 18L80 42" stroke="#C7D3E0" stroke-width="7" stroke-linecap="round"/>' +
    '</g>' +
    '<path d="M348 96 Q330 150 306 170" stroke="#7FD0FF" stroke-width="11" fill="none" stroke-linecap="round" opacity=".9"/>' +
    '<g fill="#7FD0FF"><circle cx="300" cy="176" r="6"/><circle cx="286" cy="192" r="4"/><circle cx="322" cy="158" r="4"/></g>' +
    '<g stroke="#fff" stroke-width="6" fill="none" stroke-linecap="round" opacity=".85"><path d="M92 148 q-10 -12 0 -24 t0 -24"/><path d="M112 162 q-8 -10 0 -20"/></g>' +
  '</svg>';

  QA.register({
    id: 'ramen',
    title: '물선 딱! 컵라면',
    emoji: '🍜',
    subtitle: '흔들리는 주전자, 0.1mm 승부!',
    rule: '누르고 있으면 물이 나와요. 빨간 점선에 딱 맞을 때 손을 떼세요! (5라운드 · 평균 오차 mm)',
    badges: ['길게 누르기 → 떼기', '🎯 mm 정밀 채점'],
    hintPC: '<kbd>Space</kbd> 또는 마우스 왼쪽 버튼을 길게 눌러 붓고, 점선에서 떼기!',
    hintTouch: '화면을 길게 눌러 붓고, 빨간 점선에서 손 떼기!',
    scoreLabel: '점수',
    unit: '점',
    rankOrder: 'asc',
    heat: 90,
    added: 6,
    accent: '#E0463C',
    accentSoft: '#FFE3DE',
    tint: '#FFF4EE',
    thumb: THUMB,
    create: function (api) {
      var isTouch = api.isTouch;
      var t = 0, over = false;
      var round = 1, state = 'aim'; // aim | pouring | settle | verdict
      var level = 0, target = 30, pourRate = 13, drip = 0;
      var holding = false, totalPts = 0, totalErr = 0, roundsDone = 0, perfects = 0, overflowed = false;
      var settleT = 0, verdictT = 0, verdict = null, waveT = 0;
      var parts = new Particles(), pops = [], steam = [];
      var firstHint = true;

      function newRound() {
        target = U.rand(24, 44);
        pourRate = 12.5 + round * 1.5; // mm per second
        level = 0; overflowed = false; holding = false; drip = 0; state = 'aim';
        verdict = null;
        api.setSub('ROUND ' + round + '/' + ROUNDS + ' · 물높이 0.0mm');
        api.setProgress((round - 1) / ROUNDS);
      }
      newRound();

      function finish() {
        if (over) return;
        over = true;
        var n = Math.max(1, roundsDone);
        var avg = totalErr / n;
        var headline, kicker = 'RESULT';
        if (avg <= 1.5) headline = '물선 장인! 완벽한 손끝!';
        else if (avg <= 4) headline = '오, 꽤 정확한데요?';
        else if (avg <= 8) headline = '아슬아슬했지만 성공!';
        else headline = '다음엔 더 정확하게!';
        api.gameOver({
          score: Math.round(avg * 100) / 100,
          display: U.fmt2(avg),
          unit: 'mm',
          headline: headline,
          detail: '5라운드 합계 ' + totalPts + '점 · 완벽 ' + perfects + '회',
          emoji: '🍜'
        });
      }

      function evaluate() {
        state = 'settle';
        settleT = 0.42;
        if (level > CAP_MM) { level = CAP_MM + 2; overflowed = true; }
        var err = Math.abs(level - target);
        var pts = overflowed ? 0 : Math.max(0, Math.round(100 - err * 12));
        var v;
        if (overflowed) v = { text: '넘쳤다!', color: '#3A9BE0', pts: 0, err: err };
        else if (err <= 1.5) { v = { text: '완벽!!', color: '#0B9E6E', pts: pts, err: err }; perfects++; }
        else if (err <= 4) v = { text: '훌륭!', color: '#2E8B4F', pts: pts, err: err };
        else if (err <= 8) v = { text: '아슬아슬!', color: '#D97706', pts: pts, err: err };
        else v = { text: '뚝딱…', color: '#8A8375', pts: pts, err: err };
        verdict = v;
        totalPts += pts;
        totalErr += err;
        roundsDone++;
        api.setScore(totalPts, '점');
      }

      function startPour() {
        if (state !== 'aim') return;
        state = 'pouring';
        holding = true;
        firstHint = false;
        au.play('pop');
      }
      function releasePour() {
        if (state !== 'pouring') return;
        holding = false;
        drip = 0.11; // 잔류 한 방울
        au.play('tick');
      }

      function cupHalfW(y) {
        var k = U.clamp((y - CUP_TOP) / (CUP_BOTTOM - CUP_TOP), 0, 1);
        return U.lerp(TOP_HW, BOT_HW, k);
      }
      function waterY() { return CUP_BOTTOM - level * PX_PER_MM; }
      function targetY() { return CUP_BOTTOM - target * PX_PER_MM; }

      function drawCup(ctx) {
        // shadow
        U.ellipse(ctx, 240, 652, 108, 16, 'rgba(90,50,10,.16)');
        // cup body
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(240 - TOP_HW, CUP_TOP);
        ctx.lineTo(240 + TOP_HW, CUP_TOP);
        ctx.lineTo(240 + BOT_HW, CUP_BOTTOM);
        ctx.lineTo(240 - BOT_HW, CUP_BOTTOM);
        ctx.closePath();
        ctx.fillStyle = '#FFFDF7';
        ctx.fill();
        ctx.strokeStyle = '#E6D6BE';
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.clip();
        // inner shadow
        var ig = ctx.createLinearGradient(240 - TOP_HW, 0, 240 + TOP_HW, 0);
        ig.addColorStop(0, 'rgba(160,120,70,.14)');
        ig.addColorStop(0.2, 'transparent');
        ig.addColorStop(0.8, 'transparent');
        ig.addColorStop(1, 'rgba(160,120,70,.14)');
        ctx.fillStyle = ig;
        ctx.fillRect(120, CUP_TOP, 240, 320);

        // dry noodles & egg at bottom (visible through water)
        if (level * PX_PER_MM > 8) {
          ctx.save();
          ctx.globalAlpha = U.clamp((level * PX_PER_MM - 8) / 50, 0, 1);
          ctx.fillStyle = '#FFD45E';
          for (var n = 0; n < 5; n++) {
            ctx.beginPath();
            var nx = 196 + n * 22;
            ctx.moveTo(nx, 628);
            ctx.quadraticCurveTo(nx + 12, 612, nx + 4, 600);
            ctx.lineWidth = 7; ctx.strokeStyle = '#F5C64B'; ctx.lineCap = 'round'; ctx.stroke();
          }
          U.circle(ctx, 268, 618, 20, '#FFFDF5');
          U.circle(ctx, 268, 618, 10, '#FFC73D');
          ctx.restore();
        }
        // water body
        if (level > 0.05) {
          var wy = waterY();
          var hwW = cupHalfW(Math.max(CUP_TOP, wy));
          ctx.save();
          var wg = ctx.createLinearGradient(0, wy, 0, CUP_BOTTOM);
          wg.addColorStop(0, 'rgba(148,222,255,.92)');
          wg.addColorStop(1, 'rgba(64,166,238,.9)');
          ctx.fillStyle = wg;
          ctx.beginPath();
          ctx.moveTo(240 - (cupHalfW(CUP_BOTTOM) + 4), CUP_BOTTOM + 4);
          ctx.lineTo(240 - hwW, wy);
          // wavy surface
          var amp = state === 'pouring' || drip > 0 ? 3.2 : 1.4;
          for (var wx = -hwW; wx <= hwW; wx += 8) {
            var yy = wy + Math.sin(wx * 0.11 + t * 9) * amp;
            ctx.lineTo(240 + wx, yy);
          }
          ctx.lineTo(240 + (cupHalfW(CUP_BOTTOM) + 4), CUP_BOTTOM + 4);
          ctx.closePath();
          ctx.fill();
          // highlight line
          ctx.strokeStyle = 'rgba(255,255,255,.75)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(240 - hwW + 10, wy + 5);
          ctx.quadraticCurveTo(240, wy - 2, 240 + hwW - 14, wy + 5);
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
        // rim
        U.fillRR(ctx, 240 - TOP_HW - 8, CUP_TOP - 12, (TOP_HW + 8) * 2, 22, 11, '#FFF9EF');
        U.strokeRR(ctx, 240 - TOP_HW - 8, CUP_TOP - 12, (TOP_HW + 8) * 2, 22, 11, '#E6D6BE', 3.5);
        // red dashed target line
        var ty = targetY();
        var thw = cupHalfW(ty) - 6;
        ctx.save();
        ctx.strokeStyle = '#FF3B30';
        ctx.lineWidth = 4.5;
        ctx.setLineDash([12, 8]);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(240 - thw, ty);
        ctx.lineTo(240 + thw, ty);
        ctx.stroke();
        ctx.setLineDash([]);
        // target flag
        var pulse = 1 + Math.sin(t * 6) * 0.04;
        ctx.translate(240 + thw + 26, ty);
        ctx.scale(pulse, pulse);
        U.fillRR(ctx, -4, -14, 50, 28, 14, '#FF3B30');
        U.text(ctx, '딱!', 21, 1, { size: 15, color: '#fff' });
        ctx.restore();
        // bottle labels
        U.text(ctx, '컵라면', 240, 600, { size: 20, color: 'rgba(255,255,255,.65)', weight: 900 });
      }

      function drawKettle(ctx) {
        var sway = Math.sin(t * 1.15) * 46;
        var kx = 240 + sway;
        var ky = 186 + Math.cos(t * 1.6) * 8;
        var pouringNow = state === 'pouring' || drip > 0;
        var ang = pouringNow ? 0.5 : 0;
        // stream
        if (pouringNow) {
          var sx = kx + 58 * Math.cos(ang) - 0, sy = ky + 58 * Math.sin(ang) + 10;
          var myY = Math.max(CUP_TOP + 6, waterY());
          ctx.save();
          ctx.strokeStyle = 'rgba(120,205,255,.9)';
          ctx.lineWidth = 13;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.quadraticCurveTo(sx + 14 + sway * 0.2, (sy + myY) / 2, 240 + Math.sin(t * 16) * 4, myY);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(255,255,255,.75)';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.quadraticCurveTo(sx + 14 + sway * 0.2, (sy + myY) / 2, 240 + Math.sin(t * 16) * 4, myY);
          ctx.stroke();
          if (Math.random() < 0.5) parts.emit(240 + U.rand(-8, 8), myY, { count: 1, colors: ['#BFE9FF', '#7FD0FF', '#FFFFFF'], speed: [20, 60], angle: [-Math.PI * 0.5 + U.rand(-0.8, 0.8), -Math.PI * 0.5 + U.rand(-0.4, 0.4)], life: [0.2, 0.45], size: [2, 4], gravity: 260 });
          ctx.restore();
        }
        // kettle body
        ctx.save();
        ctx.translate(kx, ky);
        ctx.rotate(ang);
        // handle
        ctx.strokeStyle = '#8A9BAE';
        ctx.lineWidth = 11;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(-6, -34, 30, Math.PI * 1.08, Math.PI * 1.92);
        ctx.stroke();
        // spout
        ctx.beginPath();
        ctx.moveTo(44, -6);
        ctx.quadraticCurveTo(74, 4, 86, 22);
        ctx.lineTo(72, 30);
        ctx.quadraticCurveTo(62, 16, 42, 16);
        ctx.closePath();
        ctx.fillStyle = '#9FB0C2';
        ctx.fill();
        // body
        var kg = ctx.createLinearGradient(0, -40, 0, 46);
        kg.addColorStop(0, '#DDE7F1');
        kg.addColorStop(1, '#9DB0C4');
        ctx.beginPath();
        ctx.ellipse(0, 0, 62, 46, 0, 0, Math.PI * 2);
        ctx.fillStyle = kg;
        ctx.fill();
        ctx.strokeStyle = '#8194A8';
        ctx.lineWidth = 4;
        ctx.stroke();
        // lid knob
        U.circle(ctx, 0, -44, 13, '#8194A8');
        U.circle(ctx, -4, -48, 5, 'rgba(255,255,255,.6)');
        U.ellipse(ctx, -20, -14, 20, 11, 'rgba(255,255,255,.45)');
        ctx.restore();
      }

      function drawHudBits(ctx) {
        // round dots
        for (var r = 0; r < ROUNDS; r++) {
          var cx = 240 - (ROUNDS - 1) * 15 + r * 30;
          var done = r < round - 1 || (r === round - 1 && (state === 'verdict' || (state === 'settle' && roundsDone === round)));
          var cur = r === round - 1 && !done;
          U.circle(ctx, cx, 34, done ? 7 : 8, done ? '#0B9E6E' : (cur ? '#E0463C' : 'rgba(90,50,10,.18)'));
          if (cur) U.strokeRR(ctx, cx - 11, 23, 22, 22, 11, 'rgba(224,70,60,.35)', 2);
        }
        // live level readout
        U.fillRR(ctx, 24, 22, 132, 34, 17, 'rgba(255,255,255,.86)');
        U.strokeRR(ctx, 24, 22, 132, 34, 17, 'rgba(224,70,60,.28)', 2);
        U.text(ctx, '물높이 ' + level.toFixed(1) + 'mm', 90, 40, { size: 15, color: '#B4362D' });
      }

      function drawVerdict(ctx) {
        if (!verdict) return;
        var k = U.easeOut(1 - verdictT / 1.3);
        var scale = 0.7 + k * 0.3;
        ctx.save();
        ctx.translate(240, 470);
        ctx.rotate(-0.05);
        ctx.scale(scale, scale);
        U.fillRR(ctx, -125, -62, 250, 124, 24, 'rgba(255,253,246,.95)');
        U.strokeRR(ctx, -125, -62, 250, 124, 24, verdict.color, 4);
        U.text(ctx, verdict.text, 0, -28, { size: 34, color: verdict.color });
        U.text(ctx, '±' + U.fmt1(verdict.err) + 'mm', 0, 12, { size: 26, color: '#2A2118' });
        U.text(ctx, '+' + verdict.pts + '점', 0, 42, { size: 17, color: '#8A8375', weight: 800, font: '800 17px "Noto Sans KR", sans-serif' });
        ctx.restore();
      }

      return {
        update: function (dt) {
          t += dt;
          parts.update(dt);
          for (var s = steam.length - 1; s >= 0; s--) {
            var st = steam[s];
            st.x += Math.sin(t * 2 + st.seed) * 14 * dt;
            st.y -= st.vy * dt;
            st.life -= dt;
            if (st.life <= 0) steam.splice(s, 1);
          }
          for (var p = pops.length - 1; p >= 0; p--) { pops[p].life -= dt; pops[p].y -= 34 * dt; if (pops[p].life <= 0) pops.splice(p, 1); }
          if (over) return;

          if (state === 'pouring') {
            if (holding) {
              level += pourRate * dt;
              if (level >= CAP_MM) {
                overflowed = true; level = CAP_MM + 2; drip = 0;
                evaluate();
              }
            } else {
              // released: 잔류 한 방울
              if (drip > 0) {
                drip -= dt;
                level = Math.min(CAP_MM, level + pourRate * dt);
              } else {
                evaluate();
              }
            }
            api.setSub('ROUND ' + round + '/' + ROUNDS + ' · 물높이 ' + Math.min(level, CAP_MM).toFixed(1) + 'mm');
          } else if (state === 'settle') {
            settleT -= dt;
            if (settleT <= 0) {
              if (!verdict) { verdict = { text: '?', color: '#8A8375', pts: 0, err: 0 }; }
              state = 'verdict';
              verdictT = 1.3;
              if (verdict.pts >= 60) au.play('perfect'); else if (verdict.pts > 0) au.play('good'); else au.play('bad');
              api.setScore(totalPts, '점');
            }
          } else if (state === 'verdict') {
            verdictT -= dt;
            if (verdictT <= 0) {
              if (round >= ROUNDS) finish();
              else { round++; newRound(); }
            }
          }

          if (level > 6 && Math.random() < dt * 7) {
            steam.push({ x: 240 + U.rand(-60, 60), y: waterY() - 10, vy: U.rand(26, 46), life: U.rand(0.8, 1.4), max: 1.4, seed: U.rand(10), size: U.rand(8, 16) });
          }
        },

        draw: function (ctx) {
          // kitchen background
          var bg = ctx.createLinearGradient(0, 0, 0, H);
          bg.addColorStop(0, '#FFF6EA');
          bg.addColorStop(0.62, '#FFEBD6');
          bg.addColorStop(1, '#F8D9B4');
          ctx.fillStyle = bg;
          ctx.fillRect(0, 0, W, H);
          // wall tiles
          ctx.save();
          ctx.globalAlpha = 0.5;
          ctx.strokeStyle = '#F3D9BE';
          ctx.lineWidth = 2;
          for (var ty = 60; ty < 560; ty += 56) { ctx.beginPath(); ctx.moveTo(0, ty); ctx.lineTo(W, ty); ctx.stroke(); }
          for (var tx = 40; tx < W; tx += 64) { ctx.beginPath(); ctx.moveTo(tx, 0); ctx.lineTo(tx, 560); ctx.stroke(); }
          ctx.restore();
          // shelf line
          U.fillRR(ctx, 0, 596, W, 160, 0, '#EFC28B');
          U.fillRR(ctx, 0, 596, W, 14, 0, '#E0B078');
          U.ellipse(ctx, 240, 668, 190, 34, 'rgba(120,70,20,.12)');

          // steam
          ctx.save();
          for (var i = 0; i < steam.length; i++) {
            var st = steam[i];
            ctx.globalAlpha = U.clamp(st.life / st.max, 0, 1) * 0.55;
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.arc(st.x, st.y, st.size * (1.4 - st.life / st.max), 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();

          drawCup(ctx);
          drawKettle(ctx);
          parts.draw(ctx);
          drawHudBits(ctx);
          drawVerdict(ctx);

          if (firstHint && state === 'aim' && !over) {
            var a = 0.6 + Math.sin(t * 4) * 0.35;
            U.fillRR(ctx, 120, 690, 240, 26, 13, 'rgba(42,33,24,.55)');
            U.text(ctx, isTouch ? '길게 눌러 붓고, 빨간 점선에서 떼기!' : 'Space·마우스 길게 눌러 붓고 떼기!', 240, 703, { size: 12.5, color: '#FFF5E0', alpha: a, weight: 800, font: '800 12.5px "Noto Sans KR", sans-serif' });
          }
          for (var p = 0; p < pops.length; p++) {
            var pp = pops[p];
            U.text(ctx, pp.text, pp.x, pp.y, { size: pp.size, color: pp.color, alpha: U.clamp(pp.life / pp.max * 1.4, 0, 1), stroke: '#fff', strokeW: 4 });
          }
        },

        down: function () { startPour(); },
        move: function () {},
        up: function () { releasePour(); },
        cancel: function () { releasePour(); },
        blur: function () { releasePour(); },
        key: function (code, down, repeat) {
          if (code !== 'Space') return false;
          if (down) { if (!repeat) startPour(); } else releasePour();
          return true;
        },
        forceEnd: function () { if (!over) { if (roundsDone === 0) { totalErr = 30; roundsDone = 1; } finish(); } },
        debug: function () { return { t: t, round: round, state: state, level: level, target: target, pourRate: pourRate, totalPts: totalPts, totalErr: totalErr, roundsDone: roundsDone, perfects: perfects, over: over }; },
        destroy: function () { parts.clear(); }
      };

      function drippingStop() { drip = 0; holding = false; }
    }
  });
})();
