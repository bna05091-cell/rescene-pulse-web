/* 🍳 노른자 사수 계란 뒤집기 — 타이밍 맞춰 위로 스와이프! 완벽 반숙 착지! (PC: Space/W/↑) */
(function () {
  'use strict';
  var W = 480, H = 720, U = QA.util, au = QA.audio, Particles = QA.Particles;
  var PAN_X = 240, PAN_Y = 386, PAN_R = 132;

  var THUMB = '' +
  '<svg viewBox="0 0 400 250" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
    '<defs><linearGradient id="egBg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF1DC"/><stop offset="1" stop-color="#FFD9A6"/></linearGradient>' +
    '<radialGradient id="egPan" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#4A4A55"/><stop offset="1" stop-color="#26262E"/></radialGradient></defs>' +
    '<rect width="400" height="250" fill="url(#egBg)"/>' +
    '<circle cx="60" cy="40" r="44" fill="#FFE2B0" opacity=".6"/><circle cx="352" cy="196" r="56" fill="#FFE2B0" opacity=".5"/>' +
    '<g transform="translate(200 150)">' +
      '<path d="M118 -10H196" stroke="#2A2A32" stroke-width="26" stroke-linecap="round"/>' +
      '<circle r="104" fill="url(#egPan)" stroke="#1C1C22" stroke-width="6"/>' +
      '<circle r="86" fill="none" stroke="#5F5F6E" stroke-width="4" opacity=".6"/>' +
      '<ellipse cx="-8" cy="10" rx="58" ry="46" fill="#FFFFFF"/><ellipse cx="-16" cy="2" rx="38" ry="30" fill="#FFF9EC"/>' +
      '<circle cx="2" cy="14" r="25" fill="#FFC21A"/><circle cx="-6" cy="6" r="8" fill="#FFE27A" opacity=".9"/>' +
    '</g>' +
    '<g transform="translate(300 58) rotate(-28)">' +
      '<ellipse cx="0" cy="0" rx="44" ry="32" fill="#FFFFFF"/><ellipse cx="0" cy="0" rx="44" ry="32" fill="none" stroke="#EADFCB" stroke-width="4"/>' +
      '<ellipse cx="6" cy="2" rx="20" ry="15" fill="#FFC21A"/><circle cx="12" cy="6" r="6" fill="#FFE27A"/>' +
    '</g>' +
    '<g fill="none" stroke="#FF9F1A" stroke-width="5" stroke-linecap="round" opacity=".8"><path d="M262 96 q-14 -18 -4 -36"/><path d="M286 108 q-12 -16 -4 -30"/></g>' +
    '<g transform="translate(200 228)"><rect x="-150" y="-14" width="300" height="26" rx="13" fill="#2A2118" opacity=".85"/><rect x="46" y="-11" width="88" height="20" rx="10" fill="#40C057"/><rect x="-2" y="-16" width="8" height="30" rx="4" fill="#fff"/><path d="M-2 -16l-9 -8h18z" fill="#fff"/></g>' +
    '<text x="76" y="78" font-family="Jua,sans-serif" font-size="22" fill="#C2500F" transform="rotate(-6 76 78)">반숙!</text>' +
  '</svg>';

  QA.register({
    id: 'egg',
    title: '노른자 사수 계란 뒤집기',
    emoji: '🍳',
    subtitle: '완벽 반숙 착지의 순간!',
    rule: '타이밍 바늘이 초록 구간에 들어올 때 위로 스와이프(또는 탭)해서 계란을 뒤집으세요! 계란 3개.',
    badges: ['⬆️ 스와이프 / 탭', '⏱ 타이밍'],
    hintPC: '<kbd>Space</kbd> 또는 <kbd>W</kbd>/<kbd>↑</kbd> — 초록 구간에서 뒤집기! (마우스 클릭·위로 드래그도 OK)',
    hintTouch: '화면을 위로 스와이프! 초록 구간에 들어올 때 탭해도 OK',
    scoreLabel: '점수',
    unit: '점',
    rankOrder: 'desc',
    heat: 86,
    added: 7,
    accent: '#D97706',
    accentSoft: '#FFEBC9',
    tint: '#FFF7E8',
    thumb: THUMB,
    create: function (api) {
      var isTouch = api.isTouch;
      var t = 0, over = false;
      var lives = 3, total = 0, combo = 0, maxCombo = 0, success = 0, round = 0;
      var state = 'aim', needleX = 80, needleDir = 1, needleSpeed = 280;
      var zoneCenter = 240, zoneW = 120;
      var flipT = 0, resultT = 0, flipResult = null, sizzleT = 0;
      var shake = 0, popup = null, hintT = 4.5;
      var parts = new Particles(), steam = [];
      var ptrDown = false, ptrStartX = 0, ptrStartY = 0, ptrMoved = 0;

      function nextRound() {
        round++;
        zoneW = Math.max(72, 116 - (round - 1) * 7);
        zoneCenter = U.rand(80 + zoneW / 2 + 4, 400 - zoneW / 2 - 4);
        needleSpeed = 265 + (round - 1) * 34;
        needleX = 80; needleDir = 1;
        state = 'aim'; flipResult = null; flipT = 0;
        setHud();
      }

      function end() {
        if (over) return;
        over = true;
        api.gameOver({
          score: total,
          display: String(total),
          unit: '점',
          headline: lives <= 0 ? '노른자 사수 실패!' : '계란 뒤집기 완료!',
          detail: '성공 ' + success + '번 · 최고 콤보 ' + maxCombo + ' · 완벽 반숙 도전',
          emoji: '🍳'
        });
      }

      function flip() {
        if (over || state !== 'aim') return;
        var diff = Math.abs(needleX - zoneCenter);
        var inZone = diff <= zoneW / 2;
        if (inZone) {
          var acc = 1 - diff / (zoneW / 2);
          combo++;
          if (combo > maxCombo) maxCombo = combo;
          var pts = Math.round(100 + acc * 80 + Math.min(100, (combo - 1) * 12));
          total += pts;
          success++;
          flipResult = {
            ok: true, acc: acc, pts: pts,
            text: acc >= 0.62 ? '완벽 반숙!' : (acc >= 0.25 ? '반숙 성공!' : '아슬아슬 반숙!'),
            color: acc >= 0.62 ? '#0B9E6E' : '#2E8B4F'
          };
          au.play(acc >= 0.62 ? 'perfect' : 'good');
          api.vibrate(20);
        } else {
          combo = 0;
          lives--;
          flipResult = { ok: false, acc: 0, pts: 0, text: diff < zoneW * 0.9 ? '살짝 빗나감!' : '노른자 터짐!', color: '#C92A2A' };
          au.play('bad');
          shake = 0.35;
        }
        state = 'flip'; flipT = 0;
        au.play('jump');
        api.setScore(total, '점');
        setHud();
      }

      function setHud() {
        api.setScore(total, '점');
        api.setSub('🥚 계란 ' + lives + '/3 · 콤보 ' + combo + (combo > 1 ? ' x' + combo : ''));
        api.setProgress(null);
      }
      setHud();

      function drawEgg(ctx, x, y, scale, rot, happy) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot || 0);
        ctx.scale(scale || 1, scale || 1);
        // white
        ctx.beginPath();
        ctx.ellipse(0, 0, 74, 60, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.strokeStyle = '#F0E4CE';
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(-14, 4, 46, 36, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFCF4';
        ctx.fill();
        // yolk
        U.circle(ctx, 6, 4, 27, '#FFB81A');
        U.circle(ctx, 4, 2, 24, '#FFC93C');
        U.circle(ctx, -5, -6, 9, 'rgba(255,255,255,.75)');
        if (happy) {
          U.circle(ctx, -4, 0, 3.2, '#7A4A00');
          U.circle(ctx, 14, 0, 3.2, '#7A4A00');
          ctx.strokeStyle = '#7A4A00'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.arc(5, 6, 7, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
        }
        ctx.restore();
      }

      function drawCarton(ctx) {
        ctx.save();
        ctx.translate(W - 132, 20);
        U.fillRR(ctx, 0, 0, 114, 54, 16, 'rgba(255,255,255,.78)');
        U.strokeRR(ctx, 0, 0, 114, 54, 16, 'rgba(217,119,6,.3)', 2);
        for (var i = 0; i < 3; i++) {
          var cx = 24 + i * 33, cy = 27;
          if (i < lives) {
            ctx.beginPath();
            ctx.ellipse(cx, cy, 12, 15, 0, 0, Math.PI * 2);
            ctx.fillStyle = '#FFF4E0'; ctx.fill();
            ctx.strokeStyle = '#D9B88C'; ctx.lineWidth = 2; ctx.stroke();
            U.circle(ctx, cx, cy + 1, 5, '#FFC21A');
          } else {
            ctx.strokeStyle = 'rgba(160,120,80,.4)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(cx - 7, cy - 8); ctx.lineTo(cx + 7, cy + 8); ctx.moveTo(cx + 7, cy - 8); ctx.lineTo(cx - 7, cy + 8); ctx.stroke();
          }
        }
        ctx.restore();
      }

      function drawBar(ctx) {
        var bx = 80, bw = 320, by = 642, bh = 30;
        // track
        U.fillRR(ctx, bx - 6, by - 6, bw + 12, bh + 12, 21, 'rgba(42,33,24,.8)');
        U.fillRR(ctx, bx, by, bw, bh, 15, 'rgba(255,255,255,.16)');
        // zone
        var zl = zoneCenter - zoneW / 2, zw = zoneW;
        var inZone = state === 'aim' && Math.abs(needleX - zoneCenter) <= zoneW / 2;
        var zGrad = ctx.createLinearGradient(zl, 0, zl + zw, 0);
        zGrad.addColorStop(0, '#40C057');
        zGrad.addColorStop(0.5, inZone ? '#8CE99A' : '#69DB7C');
        zGrad.addColorStop(1, '#40C057');
        ctx.save();
        if (inZone) { ctx.shadowColor = '#8CE99A'; ctx.shadowBlur = 16; }
        U.fillRR(ctx, zl, by, zw, bh, 12, zGrad);
        ctx.restore();
        // perfect core
        U.fillRR(ctx, zoneCenter - zw * 0.16, by + 5, zw * 0.32, bh - 10, 8, 'rgba(255,255,255,.45)');
        // needle
        var nx = U.clamp(needleX, bx, bx + bw);
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = 6;
        U.fillRR(ctx, nx - 4, by - 16, 8, bh + 30, 4, '#FFFFFF');
        ctx.restore();
        ctx.beginPath();
        ctx.moveTo(nx - 10, by - 18); ctx.lineTo(nx + 10, by - 18); ctx.lineTo(nx, by - 4); ctx.closePath();
        ctx.fillStyle = '#FFD43B'; ctx.fill();
        ctx.strokeStyle = '#2A2118'; ctx.lineWidth = 2.5; ctx.stroke();
        // labels
        U.fillRR(ctx, bx, by - 46, 54, 22, 11, 'rgba(255,255,255,.82)');
        U.text(ctx, '타이밍', bx + 27, by - 35, { size: 12.5, color: '#9A4A0E', weight: 900, font: '900 12.5px "Noto Sans KR", sans-serif' });
      }

      function spawnSteam(x, y) {
        steam.push({ x: x + U.rand(-40, 40), y: y + U.rand(-20, 20), vy: U.rand(22, 46), life: U.rand(0.6, 1.2), max: 1.2, size: U.rand(8, 18), seed: U.rand(9) });
      }

      return {
        update: function (dt) {
          t += dt;
          hintT = Math.max(0, hintT - dt);
          shake = Math.max(0, shake - dt);
          parts.update(dt);
          for (var s = steam.length - 1; s >= 0; s--) {
            var st = steam[s];
            st.x += Math.sin(t * 2.5 + st.seed) * 16 * dt;
            st.y -= st.vy * dt;
            st.life -= dt;
            if (st.life <= 0) steam.splice(s, 1);
          }
          if (popup) { popup.life -= dt; popup.y -= 30 * dt; if (popup.life <= 0) popup = null; }
          if (over) return;

          if (state === 'aim') {
            needleX += needleDir * needleSpeed * dt;
            if (needleX >= 400) { needleX = 400; needleDir = -1; }
            if (needleX <= 80) { needleX = 80; needleDir = 1; }
            if (Math.random() < dt * 5) spawnSteam(PAN_X, PAN_Y - 40);
          } else if (state === 'flip') {
            flipT += dt;
            if (flipT >= 0.86) {
              state = 'result';
              resultT = 0.72;
              if (flipResult && flipResult.ok) {
                au.play('sizzle');
                parts.emit(PAN_X, PAN_Y, { count: 12, colors: ['#FFE27A', '#FFC93C', '#FFFFFF'], speed: [60, 200], angle: [-Math.PI, 0], life: [0.3, 0.6], size: [2, 5], gravity: 300 });
                popup = { x: PAN_X, y: PAN_Y - 70, text: flipResult.text + ' +' + flipResult.pts, color: flipResult.color, life: 1.0, max: 1.0, size: 26 };
              } else {
                au.play('crash');
                parts.emit(PAN_X, PAN_Y, { count: 18, colors: ['#FFC93C', '#FFF6E0', '#FFFFFF', '#FFB81A'], speed: [80, 280], angle: [0, Math.PI * 2], life: [0.4, 0.8], size: [4, 9], gravity: 480 });
                popup = { x: PAN_X, y: PAN_Y - 70, text: flipResult ? flipResult.text : '실패!', color: '#C92A2A', life: 1.0, max: 1.0, size: 26 };
              }
            }
          } else if (state === 'result') {
            resultT -= dt;
            if (resultT <= 0) {
              if (lives <= 0) end();
              else nextRound();
            }
          }
        },

        draw: function (ctx) {
          // kitchen bg
          var bg = ctx.createLinearGradient(0, 0, 0, H);
          bg.addColorStop(0, '#FFF5E4');
          bg.addColorStop(0.6, '#FFE8C6');
          bg.addColorStop(1, '#FFD9A6');
          ctx.fillStyle = bg;
          ctx.fillRect(0, 0, W, H);
          // sun rays
          ctx.save();
          ctx.globalAlpha = 0.3;
          ctx.translate(220, 130);
          for (var i = 0; i < 9; i++) {
            ctx.rotate(0.32 + Math.sin(t * 0.3) * 0.002);
            ctx.fillStyle = 'rgba(255,255,255,.7)';
            ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(560, -60); ctx.lineTo(560, 60); ctx.closePath(); ctx.fill();
          }
          ctx.restore();
          // counter
          U.fillRR(ctx, 0, 600, W, 120, 0, '#E8B77E');
          U.fillRR(ctx, 0, 600, W, 12, 0, '#D6A165');

          ctx.save();
          if (shake > 0) ctx.translate(Math.sin(t * 70) * 5 * (shake / 0.35), 0);

          // burner ring
          U.circle(ctx, PAN_X, PAN_Y + 40, 122, 'rgba(120,60,10,.18)');
          // pan
          ctx.save();
          ctx.translate(PAN_X, PAN_Y);
          ctx.rotate(0.02 + Math.sin(t * 1.5) * 0.006);
          // handle
          U.fillRR(ctx, 112, -16, 150, 34, 17, '#2C2C35');
          U.fillRR(ctx, 112, -16, 150, 12, 6, '#4A4A55');
          U.circle(ctx, 236, 1, 8, '#111116');
          // pan body
          U.circle(ctx, 0, 0, PAN_R + 8, '#1C1C22');
          U.circle(ctx, 0, 0, PAN_R, '#2E2E38');
          U.circle(ctx, 0, -3, PAN_R - 14, '#3B3B46');
          ctx.beginPath();
          ctx.arc(0, 0, PAN_R - 22, Math.PI * 1.05, Math.PI * 1.55);
          ctx.strokeStyle = 'rgba(255,255,255,.12)';
          ctx.lineWidth = 10; ctx.lineCap = 'round'; ctx.stroke();
          ctx.restore();

          // steam
          ctx.save();
          for (var s = 0; s < steam.length; s++) {
            var st = steam[s];
            ctx.globalAlpha = U.clamp(st.life / st.max, 0, 1) * 0.4;
            U.circle(ctx, st.x, st.y, st.size * (1.3 - st.life / st.max), '#FFFFFF');
          }
          ctx.restore();

          // egg / flip animation
          if (state === 'aim') {
            var bob = Math.sin(t * 4) * 2;
            drawEgg(ctx, PAN_X, PAN_Y + 4 + bob, 1, Math.sin(t * 2) * 0.03, true);
          } else if (state === 'flip' || state === 'result') {
            var p = state === 'flip' ? U.clamp(flipT / 0.86, 0, 1) : 1;
            if (!flipResult || flipResult.ok) {
              var yoff = Math.sin(p * Math.PI) * 250;
              var rot = p * Math.PI * 2;
              // shadow
              ctx.save();
              ctx.globalAlpha = 0.25 * (1 - Math.sin(p * Math.PI) * 0.7);
              U.ellipse(ctx, PAN_X, PAN_Y + 20, 74, 30, '#000000');
              ctx.restore();
              var sc = 1 + Math.sin(p * Math.PI) * 0.22;
              drawEgg(ctx, PAN_X, PAN_Y - yoff, sc, rot, p >= 1);
              if (p >= 1 && state === 'result') {
                var k = U.clamp(1 - resultT / 0.72, 0, 1);
                ctx.save();
                ctx.globalAlpha = 0.5 * (1 - k);
                U.ellipse(ctx, PAN_X, PAN_Y + 10, 84 + k * 40, 34 + k * 14, '#FFE9A8');
                ctx.restore();
              }
            } else {
              // miss: egg slides off pan
              var mp = U.clamp(p, 0, 1);
              var ex = PAN_X + mp * 180;
              var ey = PAN_Y - Math.sin(mp * Math.PI) * 120 + mp * mp * 220;
              drawEgg(ctx, ex, ey, 1, mp * 5, false);
              if (p >= 1) {
                U.ellipse(ctx, PAN_X + 150, 590, 54, 18, 'rgba(255,201,60,.8)');
                U.circle(ctx, PAN_X + 164, 586, 16, '#FFB81A');
                U.text(ctx, '💥', PAN_X + 116, 560, { size: 34 });
              }
            }
          }
          ctx.restore();

          // title chip
          U.fillRR(ctx, 20, 20, 168, 50, 20, 'rgba(255,255,255,.84)');
          U.strokeRR(ctx, 20, 20, 168, 50, 20, 'rgba(217,119,6,.3)', 2);
          U.text(ctx, '점수 ' + total + '점', 104, 46, { size: 22, color: '#B45309' });
          if (combo > 1) {
            U.fillRR(ctx, 20, 78, 110, 30, 15, 'rgba(255,154,32,.9)');
            U.text(ctx, '🔥 x' + combo, 75, 94, { size: 16, color: '#fff' });
          }

          drawCarton(ctx);
          drawBar(ctx);

          if (popup) {
            U.text(ctx, popup.text, popup.x, popup.y, { size: popup.size, color: popup.color, alpha: U.clamp(popup.life / popup.max * 1.5, 0, 1), stroke: '#FFFDF4', strokeW: 7 });
          }

          if (hintT > 0 && state === 'aim' && round <= 1 && !over) {
            var a = Math.min(1, hintT) * (0.65 + Math.sin(t * 5) * 0.3);
            U.fillRR(ctx, 100, 690, 280, 24, 12, 'rgba(42,33,24,.6)');
            U.text(ctx, isTouch ? '초록 구간에서 위로 스와이프!' : '초록 구간에서 Space / ↑ / 클릭!', 240, 702, { size: 12.5, color: '#FFF3DC', alpha: a, weight: 800, font: '800 12.5px "Noto Sans KR", sans-serif' });
          }

          parts.draw(ctx);
        },

        down: function (x, y) {
          if (over) return;
          ptrDown = true; ptrStartX = x; ptrStartY = y; ptrMoved = 0;
        },
        move: function (x, y) {
          if (!ptrDown) return;
          ptrMoved = Math.max(ptrMoved, Math.abs(x - ptrStartX) + Math.abs(y - ptrStartY));
          if (ptrStartY - y > 36 && state === 'aim') { ptrDown = false; flip(); }
        },
        up: function (x, y) {
          if (!ptrDown) return;
          ptrDown = false;
          if (state !== 'aim') return;
          var dy = ptrStartY - (y === undefined ? ptrStartY : y);
          if (dy > 28 || ptrMoved < 18) flip();
        },
        cancel: function () { ptrDown = false; },
        blur: function () { ptrDown = false; },
        key: function (code, down, repeat) {
          if (code === 'Space' || code === 'KeyW' || code === 'ArrowUp') {
            if (down && !repeat) flip();
            return true;
          }
          return false;
        },
        forceEnd: function () { end(); },
        debug: function () { return { t: t, state: state, needleX: needleX, zoneCenter: zoneCenter, zoneW: zoneW, lives: lives, total: total, combo: combo, maxCombo: maxCombo, success: success, round: round, over: over }; },
        destroy: function () { parts.clear(); }
      };
    }
  });
})();
