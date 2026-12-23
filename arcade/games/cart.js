/* 🛒 폭주 쇼핑카트 — 누르고 가속 + 좌우 드래그로 질주! (PC: W/↑/Space + A/D/←/→) */
(function () {
  'use strict';
  var W = 480, H = 720, U = QA.util, au = QA.audio, Particles = QA.Particles;
  var DURATION = 20;

  var THUMB = '' +
  '<svg viewBox="0 0 400 250" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
    '<defs><linearGradient id="ctBg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF3D4"/><stop offset="1" stop-color="#FFE8BC"/></linearGradient></defs>' +
    '<rect width="400" height="250" fill="url(#ctBg)"/>' +
    '<g stroke="#F3DDAE" stroke-width="3" opacity=".8"><path d="M0 62H400M0 124H400M0 186H400"/><path d="M80 62V250M180 62V250M280 62V250"/></g>' +
    '<g><rect x="-6" y="0" width="64" height="250" fill="#FFD98A"/><rect x="342" y="0" width="64" height="250" fill="#FFD98A"/>' +
      '<g fill="#FF9F6B"><rect x="8" y="22" width="30" height="20" rx="5"/><rect x="8" y="84" width="30" height="20" rx="5" fill="#7CC6FF"/><rect x="8" y="146" width="30" height="20" rx="5" fill="#95DB9C"/><rect x="8" y="208" width="30" height="20" rx="5" fill="#FF8FB1"/>' +
      '<rect x="356" y="28" width="30" height="20" rx="5" fill="#95DB9C"/><rect x="356" y="90" width="30" height="20" rx="5" fill="#FFC94A"/><rect x="356" y="152" width="30" height="20" rx="5" fill="#7CC6FF"/><rect x="356" y="214" width="30" height="20" rx="5" fill="#FF9F6B"/></g></g>' +
    '<g opacity=".55" stroke="#fff" stroke-width="7" stroke-linecap="round"><path d="M84 96H150M66 122H132M100 150H156"/><path d="M330 70H276M316 178H262"/></g>' +
    '<g transform="translate(236 128) rotate(10)">' +
      '<path d="M-62 -30H58L42 44H-46Z" fill="#FF6B4A"/><path d="M-52 -18H48L38 34H-38Z" fill="#FF8C6C" opacity=".55"/>' +
      '<g stroke="#FFE1D6" stroke-width="4"><path d="M-34 -18L-28 34M-10 -18L-8 34M14 -18L12 34"/><path d="M-44 2H52M-40 22H44"/></g>' +
      '<path d="M58 -30L82 -62H112" stroke="#3A2F26" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" fill="none"/>' +
      '<path d="M-62 -30L-82 -58" stroke="#3A2F26" stroke-width="10" stroke-linecap="round" fill="none"/>' +
      '<rect x="-52" y="46" width="22" height="14" rx="7" fill="#3A2F26"/><rect x="22" y="46" width="22" height="14" rx="7" fill="#3A2F26"/>' +
      '<circle cx="-14" cy="-34" r="17" fill="#8EDB7C"/><circle cx="16" cy="-38" r="15" fill="#FFD24A"/><circle cx="16" cy="-38" r="7" fill="#fff" opacity=".5"/>' +
    '</g>' +
    '<g fill="#FFC73D" stroke="#E8A200" stroke-width="4"><circle cx="66" cy="106" r="17"/><circle cx="330" cy="126" r="17"/><circle cx="92" cy="208" r="13"/></g>' +
    '<g fill="#fff" font-family="Arial,sans-serif" font-weight="900" font-size="17" text-anchor="middle"><text x="66" y="113">₩</text><text x="330" y="133">₩</text><text x="92" y="213" font-size="13">₩</text></g>' +
  '</svg>';

  QA.register({
    id: 'cart',
    title: '폭주 쇼핑카트',
    emoji: '🛒',
    subtitle: '누르면 빨라진다, 손 놓으면 진열대행!',
    rule: '누르고 있는 동안 가속! 좌우로 꺾어 진열대를 피하고 코인을 쓸어 담으세요. (20초)',
    badges: ['길게 누르기 가속', '↔️ 좌우 드래그'],
    hintPC: '<kbd>W</kbd>/<kbd>↑</kbd>/<kbd>Space</kbd> 누르고 가속 · <kbd>A</kbd><kbd>D</kbd> 또는 <kbd>←</kbd><kbd>→</kbd> 좌우 · 마우스 드래그도 OK',
    hintTouch: '화면을 누르고 있으면 가속 · 누른 채 좌우로 드래그!',
    scoreLabel: '점수',
    unit: '점',
    rankOrder: 'desc',
    heat: 94,
    added: 4,
    accent: '#E8590C',
    accentSoft: '#FFE9D4',
    tint: '#FFF6E6',
    thumb: THUMB,
    create: function (api) {
      var isTouch = api.isTouch;
      var t = 0, over = false;
      var timeLeft = DURATION, dist = 0, coins = 0, hearts = 3, points = 0;
      var speed = 190, cartX = 240, targetX = 240, scroll = 0;
      var ptrDown = false, ptrId = null, dragOff = 0, keyHold = false, keyLeft = false, keyRight = false;
      var invuln = 0, shake = 0, spawnGap = 0, nextSpawn = 90, speedLines = [];
      var objs = [], pops = [], parts = new Particles();
      var hintT = 2.6;

      function reset() {}
      reset();

      function end(headline, detail) {
        if (over) return;
        over = true;
        points = Math.floor(dist / 10) + coins * 30;
        api.gameOver({
          score: points,
          display: String(points),
          unit: '점',
          headline: headline || '장보기 완료!',
          detail: detail || ('코인 ' + coins + '개 · ' + Math.floor(dist / 10) + 'm 질주'),
          emoji: '🛒'
        });
      }

      function spawnEvent() {
        var r = Math.random();
        if (r < 0.42) {
          // coin trail
          var cx = U.rand(90, 390);
          var n = U.randInt(4, 6);
          var horiz = Math.random() < 0.5;
          for (var i = 0; i < n; i++) {
            objs.push({ type: 'coin', x: horiz ? U.clamp(cx + (i - (n - 1) / 2) * 44, 70, 410) : cx, y: -60 - i * 42, r: 15, seed: U.rand(10) });
          }
        } else if (r < 0.8) {
          var ox = U.rand(84, 396);
          var kind = U.pick(['box', 'box', 'bottle', 'cone', 'trolley']);
          objs.push({ type: 'obs', kind: kind, x: ox, y: -60, r: kind === 'trolley' ? 40 : 32, hit: 0, rot: U.rand(-0.3, 0.3) });
          if (Math.random() < 0.3) {
            var ox2 = ox < 240 ? U.rand(ox + 120, 400) : U.rand(84, ox - 120);
            objs.push({ type: 'obs', kind: U.pick(['box', 'bottle', 'cone']), x: ox2, y: -150, r: 30, hit: 0, rot: U.rand(-0.3, 0.3) });
          }
        } else {
          // side shelf block
          var left = Math.random() < 0.5;
          objs.push({ type: 'obs', kind: 'shelf', x: left ? 64 : 416, y: -70, r: 42, w: 84, h: 120, hit: 0, rot: 0 });
        }
      }

      function hitObstacle(o) {
        if (invuln > 0 || o.hit) return;
        o.hit = 1;
        hearts--;
        invuln = 1.25;
        shake = 0.42;
        speed = Math.min(speed, 160);
        au.play('crash');
        api.vibrate(50);
        parts.emit(o.x, 560, { count: 16, colors: ['#FFD43B', '#FF8A5B', '#FFFFFF', '#C7A27A'], speed: [90, 300], angle: [0, Math.PI * 2], life: [0.35, 0.8], size: [3, 8], gravity: 500, shape: 'rect' });
        pops.push({ x: o.x, y: 520, text: '쿵!', color: '#E8532F', life: 0.8, max: 0.8, size: 28 });
        api.setScore(points, '점');
        if (hearts <= 0) end('쇼핑카트 전복!', '코인 ' + coins + '개 · ' + Math.floor(dist / 10) + 'm 질주');
      }

      function drawHeart(ctx, x, y, s, color) {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(s / 16, s / 16);
        ctx.beginPath();
        ctx.moveTo(0, 5);
        ctx.bezierCurveTo(-12, -3, -8, -12, 0, -5);
        ctx.bezierCurveTo(8, -12, 12, -3, 0, 5);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
        ctx.restore();
      }

      function drawCoin(ctx, x, y, r, seed) {
        var bob = Math.sin(t * 5 + seed) * 2;
        U.ellipse(ctx, x, y + r * 0.85, r * 0.9, r * 0.35, 'rgba(120,80,0,.18)');
        U.circle(ctx, x, y + bob, r, '#F2A900');
        U.circle(ctx, x, y + bob, r - 3, '#FFD43B');
        U.circle(ctx, x - r * 0.28, y - r * 0.3 + bob, r * 0.26, 'rgba(255,255,255,.6)');
        U.text(ctx, '₩', x, y + bob + 1, { size: r * 1.15, color: '#B77800', weight: 900, font: '900 ' + Math.round(r * 1.15) + 'px Jua, sans-serif' });
      }

      function drawObstacle(ctx, o) {
        ctx.save();
        ctx.translate(o.x, o.y);
        ctx.rotate(o.rot);
        if (o.kind === 'shelf') {
          U.fillRR(ctx, -o.w / 2, -o.h / 2, o.w, o.h, 14, '#E7B26A');
          U.fillRR(ctx, -o.w / 2 + 6, -o.h / 2 + 6, o.w - 12, o.h - 12, 10, '#FFD98A');
          for (var i = 0; i < 3; i++) {
            U.fillRR(ctx, -o.w / 2 + 12, -o.h / 2 + 14 + i * 36, o.w - 24, 26, 8, ['#FF9F6B', '#7CC6FF', '#95DB9C'][i]);
          }
          U.text(ctx, '진열대', 0, o.h / 2 + 14, { size: 13, color: '#8B5A1E', weight: 900, font: '900 13px "Noto Sans KR", sans-serif' });
        } else if (o.kind === 'box') {
          U.fillRR(ctx, -30, -30, 60, 60, 10, '#C98D4E');
          U.fillRR(ctx, -30, -30, 60, 14, 8, '#DEA869');
          U.fillRR(ctx, -4, -30, 8, 60, 2, 'rgba(255,255,255,.55)');
          U.fillRR(ctx, -18, 0, 36, 18, 5, 'rgba(255,255,255,.6)');
          U.text(ctx, '택배', 0, 10, { size: 11, color: '#8B5A1E', weight: 900, font: '900 11px "Noto Sans KR", sans-serif' });
        } else if (o.kind === 'bottle') {
          U.fillRR(ctx, -12, -30, 24, 46, 8, '#FF7A59');
          U.fillRR(ctx, -7, -42, 14, 16, 5, '#74C0FC');
          U.fillRR(ctx, -12, -6, 24, 22, 4, '#FFF3EA');
          U.text(ctx, '콜라', 0, 6, { size: 9, color: '#C0392B', weight: 900, font: '900 9px "Noto Sans KR", sans-serif' });
          U.ellipse(ctx, 10, 34, 26, 10, 'rgba(255,120,90,.35)');
        } else if (o.kind === 'cone') {
          ctx.beginPath();
          ctx.moveTo(0, -32); ctx.lineTo(30, 26); ctx.lineTo(-30, 26); ctx.closePath();
          ctx.fillStyle = '#FFD43B'; ctx.fill();
          ctx.beginPath();
          ctx.moveTo(-14, -6); ctx.lineTo(14, -6); ctx.lineTo(19, 6); ctx.lineTo(-19, 6); ctx.closePath();
          ctx.fillStyle = '#2A2118'; ctx.fill();
          U.fillRR(ctx, -34, 26, 68, 10, 5, '#F1A400');
          U.text(ctx, '!', 0, 12, { size: 17, color: '#2A2118' });
        } else {
          // trolley
          U.fillRR(ctx, -34, -30, 68, 50, 8, '#B8C2CC');
          U.fillRR(ctx, -28, -24, 56, 38, 6, '#E9EEF3');
          for (var k = 0; k < 3; k++) U.fillRR(ctx, -26 + k * 18, -24, 4, 38, 2, '#B8C2CC');
          U.fillRR(ctx, -34, -30, 68, 8, 4, '#8A97A5');
          U.circle(ctx, -22, 26, 8, '#3A2F26'); U.circle(ctx, 22, 26, 8, '#3A2F26');
        }
        ctx.restore();
      }

      function drawCart(ctx) {
        var x = cartX, y = 560 + Math.sin(t * 14) * (speed > 300 ? 1.6 : 0.8);
        // shadow
        U.ellipse(ctx, x, y + 46, 42, 12, 'rgba(60,40,10,.2)');
        ctx.save();
        ctx.translate(x, y);
        var tilt = U.clamp((targetX - cartX) * 0.006, -0.22, 0.22);
        ctx.rotate(tilt);
        // speed lines
        if (speed > 360) {
          ctx.strokeStyle = 'rgba(255,255,255,.75)';
          ctx.lineWidth = 4; ctx.lineCap = 'round';
          var len = Math.min(70, (speed - 360) * 0.22);
          for (var i = 0; i < 4; i++) {
            var lx = -48 + i * 30, off = ((t * 600 + i * 37) % 50);
            ctx.beginPath(); ctx.moveTo(lx, 44 + off); ctx.lineTo(lx, 44 + off + len); ctx.stroke();
          }
        }
        // wheels
        U.fillRR(ctx, -36, 34, 18, 14, 6, '#3A2F26');
        U.fillRR(ctx, 18, 34, 18, 14, 6, '#3A2F26');
        // basket
        ctx.beginPath();
        ctx.moveTo(-36, -26); ctx.lineTo(36, -26); ctx.lineTo(28, 34); ctx.lineTo(-28, 34); ctx.closePath();
        ctx.fillStyle = '#FF6B4A'; ctx.fill();
        ctx.strokeStyle = '#D94A2A'; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.stroke();
        // items peeking
        U.circle(ctx, -14, -34, 15, '#8EDB7C');
        U.circle(ctx, 6, -38, 14, '#FFD24A');
        U.fillRR(ctx, 14, -44, 16, 24, 5, '#74C0FC');
        // grid
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(-36, -26); ctx.lineTo(36, -26); ctx.lineTo(28, 34); ctx.lineTo(-28, 34); ctx.closePath();
        ctx.clip();
        ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 3;
        for (var gx = -24; gx <= 24; gx += 16) { ctx.beginPath(); ctx.moveTo(gx, -26); ctx.lineTo(gx * 0.86, 34); ctx.stroke(); }
        ctx.beginPath(); ctx.moveTo(-36, -8); ctx.lineTo(36, -8); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-33, 12); ctx.lineTo(33, 12); ctx.stroke();
        ctx.restore();
        // handle
        ctx.strokeStyle = '#3A2F26'; ctx.lineWidth = 7; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(-36, -26); ctx.lineTo(-46, -46); ctx.lineTo(46, -46); ctx.lineTo(36, -26); ctx.stroke();
        ctx.restore();
      }

      return {
        update: function (dt) {
          t += dt;
          hintT = Math.max(0, hintT - dt);
          parts.update(dt);
          for (var p = pops.length - 1; p >= 0; p--) { pops[p].life -= dt; pops[p].y -= 44 * dt; if (pops[p].life <= 0) pops.splice(p, 1); }
          if (over) return;

          timeLeft -= dt;
          invuln = Math.max(0, invuln - dt);
          shake = Math.max(0, shake - dt);

          var holding = ptrDown || keyHold;
          if (holding) speed = Math.min(640, speed + 560 * dt);
          else speed = Math.max(185, speed - 420 * dt);
          scroll += speed * dt;
          dist += speed * dt;

          // steering
          if (keyLeft) targetX -= 460 * dt;
          if (keyRight) targetX += 460 * dt;
          targetX = U.clamp(targetX, 58, 422);
          cartX = U.damp(cartX, targetX, 16, dt);

          // spawn
          spawnGap += speed * dt;
          if (spawnGap >= nextSpawn) {
            spawnGap = 0;
            nextSpawn = U.rand(140, 215) * (speed > 480 ? 1.18 : 1);
            spawnEvent();
          }
          // objects move
          for (var i = objs.length - 1; i >= 0; i--) {
            var o = objs[i];
            o.y += speed * dt;
            if (o.hit) { o.hit += dt; if (o.hit > 0.6) { objs.splice(i, 1); continue; } }
            if (o.y > H + 110) { objs.splice(i, 1); continue; }
            if (o.type === 'coin') {
              var dx = o.x - cartX, dy = o.y - 560;
              if (dx * dx + dy * dy < 42 * 42) {
                coins++;
                objs.splice(i, 1);
                au.play('coin');
                parts.emit(o.x, o.y, { count: 8, colors: ['#FFD43B', '#FFE98A', '#FFF3BF'], speed: [60, 180], angle: [0, Math.PI * 2], life: [0.3, 0.6], size: [3, 6], gravity: 220, shape: 'star' });
                pops.push({ x: o.x, y: o.y - 10, text: '+30', color: '#E8A200', life: 0.6, max: 0.6, size: 20 });
                continue;
              }
            } else if (!o.hit && invuln <= 0) {
              var hw = o.kind === 'shelf' ? o.w / 2 : o.r * 0.82;
              var hh = o.kind === 'shelf' ? o.h / 2 : o.r * 0.82;
              if (Math.abs(o.x - cartX) < hw + 26 && Math.abs(o.y - 560) < hh + 30) {
                hitObstacle(o);
              }
            }
          }

          points = Math.floor(dist / 10) + coins * 30;
          api.setScore(points, '점');
          api.setSub('⏱ ' + Math.max(0, timeLeft).toFixed(1) + '초 · 🪙 ' + coins);
          api.setProgress(Math.max(0, timeLeft / DURATION));

          if (timeLeft <= 0) end('장보기 완료!');
        },

        draw: function (ctx) {
          // floor
          ctx.fillStyle = '#FFF7E8';
          ctx.fillRect(0, 0, W, H);
          var tile = 60;
          var off = scroll % (tile * 2);
          for (var row = -2; row < 14; row++) {
            for (var col = 0; col < 8; col++) {
              var y = row * tile + off;
              var xx = col * tile - ((row % 2 === 0) ? 0 : tile / 2);
              if ((row + col) % 2 === 0) {
                ctx.fillStyle = '#FFEFD6';
                ctx.fillRect(xx + 2, y + 2, tile - 4, tile - 4);
              }
            }
          }
          // lane arrows
          ctx.save();
          ctx.globalAlpha = 0.35;
          for (var a = 0; a < 3; a++) {
            var ay = ((t * 200 + a * 260) % 780) + 60;
            U.text(ctx, '▲', 140 + a * 100, ay, { size: 26, color: '#F0D7A8' });
          }
          ctx.restore();

          // side shelves
          drawSideShelves(ctx, 0, scroll);
          drawSideShelves(ctx, W - 50, scroll);

          // objects
          for (var i = 0; i < objs.length; i++) {
            var o = objs[i];
            if (o.type === 'coin') drawCoin(ctx, o.x, o.y, o.r, o.seed);
            else {
              ctx.save();
              if (o.hit) { ctx.globalAlpha = Math.max(0, 1 - o.hit / 0.6); ctx.translate(o.x, o.y); ctx.rotate(o.hit * 6); ctx.translate(-o.x, -o.y); }
              drawObstacle(ctx, o);
              ctx.restore();
            }
          }

          // cart
          ctx.save();
          if (shake > 0) ctx.translate(Math.sin(t * 70) * 5 * (shake / 0.42), Math.cos(t * 55) * 4 * (shake / 0.42));
          if (invuln > 0 && Math.floor(t * 16) % 2 === 0) ctx.globalAlpha = 0.45;
          drawCart(ctx);
          ctx.restore();

          // crash flash
          if (shake > 0) {
            ctx.save();
            ctx.globalAlpha = (shake / 0.42) * 0.3;
            ctx.fillStyle = '#E8532F';
            ctx.fillRect(0, 0, W, H);
            ctx.restore();
          }

          // hearts
          for (var h = 0; h < 3; h++) drawHeart(ctx, 26 + h * 26, 30, 18, h < hearts ? '#FF5A6E' : 'rgba(60,40,20,.18)');

          // timer chip (canvas)
          U.fillRR(ctx, W - 118, 16, 100, 30, 15, 'rgba(255,255,255,.82)');
          U.strokeRR(ctx, W - 118, 16, 100, 30, 15, 'rgba(232,89,12,.35)', 2);
          U.text(ctx, '⏱ ' + Math.max(0, timeLeft).toFixed(1) + 's', W - 68, 32, { size: 15, color: '#B5480A' });

          // hint
          if (hintT > 0 && !over) {
            ctx.save();
            ctx.globalAlpha = Math.min(1, hintT) * (0.7 + Math.sin(t * 6) * 0.3);
            U.fillRR(ctx, 110, 610, 260, 40, 20, 'rgba(42,33,24,.8)');
            U.text(ctx, isTouch ? '누르고 있으면 가속! 좌우 드래그' : 'W/↑/Space 누르고 가속 · A/D 좌우', W / 2, 630, { size: 15, color: '#FFF3D9' });
            ctx.restore();
          }

          // pops
          for (var p = 0; p < pops.length; p++) {
            var pp = pops[p];
            U.text(ctx, pp.text, pp.x, pp.y, { size: pp.size, color: pp.color, alpha: U.clamp(pp.life / pp.max * 1.4, 0, 1), stroke: '#FFFFFF', strokeW: 5 });
          }
          parts.draw(ctx);
        },

        down: function (x) {
          if (over) return;
          ptrDown = true; ptrId = 1;
          dragOff = cartX - x;
        },
        move: function (x) {
          if (!ptrDown || over) return;
          targetX = U.clamp(x + dragOff, 58, 422);
        },
        up: function () { ptrDown = false; ptrId = null; },
        cancel: function () { ptrDown = false; ptrId = null; },
        blur: function () { keyHold = false; keyLeft = false; keyRight = false; ptrDown = false; },
        key: function (code, down) {
          if (code === 'Space' || code === 'KeyW' || code === 'ArrowUp') { keyHold = down; return true; }
          if (code === 'KeyA' || code === 'ArrowLeft') { keyLeft = down; return true; }
          if (code === 'KeyD' || code === 'ArrowRight') { keyRight = down; return true; }
          return false;
        },
        forceEnd: function () { end('장보기 완료!'); },
        debug: function () { return { t: t, timeLeft: timeLeft, cartX: cartX, targetX: targetX, speed: speed, coins: coins, hearts: hearts, dist: dist, points: points, objs: objs.length, over: over }; },
        destroy: function () { parts.clear(); }
      };
    }
  });

  function drawSideShelves(ctx, x, scroll) {
    ctx.save();
    ctx.fillStyle = '#F6D391';
    ctx.fillRect(x, 0, 50, H);
    ctx.fillStyle = 'rgba(120,70,20,.12)';
    ctx.fillRect(x + (x === 0 ? 47 : 0), 0, 3, H);
    var colors = ['#FF9F6B', '#7CC6FF', '#95DB9C', '#FF8FB1', '#FFD24A', '#B197FC'];
    var cell = 78;
    var off = scroll % cell;
    for (var i = -1; i < 12; i++) {
      var y = i * cell + off;
      ctx.fillStyle = '#E7B26A';
      ctx.fillRect(x + 3, y + cell - 10, 44, 8);
      for (var j = 0; j < 2; j++) {
        var c = colors[Math.abs((i * 2 + j) % colors.length)];
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(x + 8 + j * 20, y + 16, 16, 46, 5) : ctx.rect(x + 8 + j * 20, y + 16, 16, 46);
        ctx.fill();
      }
    }
    ctx.restore();
  }
})();
