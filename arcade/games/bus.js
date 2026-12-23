/* 🚌 막차 아슬아슬 슬라이딩 — 인파를 피해 닫히는 막차 문 틈으로 점프/슬라이드 세이프! (PC: A/D + Space/↓) */
(function () {
  'use strict';
  var W = 480, H = 720, U = QA.util, au = QA.audio, Particles = QA.Particles;
  var PLAYER_Y = 606;

  var THUMB = '' +
  '<svg viewBox="0 0 400 250" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
    '<defs><linearGradient id="bsBg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1E2A58"/><stop offset="1" stop-color="#3B2F66"/></linearGradient>' +
    '<linearGradient id="bsBus" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#45D0B4"/><stop offset="1" stop-color="#1F9C86"/></linearGradient></defs>' +
    '<rect width="400" height="250" fill="url(#bsBg)"/>' +
    '<g fill="#fff" opacity=".8"><circle cx="40" cy="30" r="2"/><circle cx="120" cy="52" r="1.6"/><circle cx="330" cy="26" r="2"/><circle cx="268" cy="60" r="1.4"/><circle cx="368" cy="84" r="1.8"/></g>' +
    '<circle cx="344" cy="44" r="22" fill="#FFE9A8"/><circle cx="336" cy="40" r="18" fill="#1E2A58" opacity=".35"/>' +
    '<g fill="#141B3C"><rect x="0" y="86" width="58" height="62"/><rect x="64" y="66" width="46" height="82"/><rect x="290" y="74" width="56" height="74"/><rect x="352" y="92" width="48" height="56"/></g>' +
    '<g fill="#FFD98A" opacity=".75"><rect x="12" y="96" width="8" height="10"/><rect x="30" y="114" width="8" height="10"/><rect x="78" y="80" width="8" height="10"/><rect x="94" y="102" width="8" height="10"/><rect x="308" y="88" width="8" height="10"/><rect x="366" y="106" width="8" height="10"/></g>' +
    '<g transform="translate(200 66)"><rect x="-120" y="-46" width="240" height="92" rx="24" fill="url(#bsBus)"/>' +
      '<rect x="-112" y="-38" width="224" height="26" rx="12" fill="#0E2B2A"/><text x="0" y="-20" font-family="Jua,sans-serif" text-anchor="middle" font-size="18" fill="#FFB84D">막차 · 582</text>' +
      '<rect x="-104" y="-4" width="208" height="18" rx="6" fill="#FFE9BF" opacity=".9"/>' +
      '<circle cx="-88" cy="34" r="11" fill="#FFF3C4"/><circle cx="88" cy="34" r="11" fill="#FFF3C4"/>' +
      '<rect x="-34" y="4" width="68" height="44" rx="6" fill="#123B3A"/><rect x="-28" y="8" width="26" height="38" rx="4" fill="#FFD98A"/><rect x="2" y="8" width="26" height="38" rx="4" fill="#FFD98A"/></g>' +
    '<g transform="translate(200 190)">' +
      '<circle cx="0" cy="-30" r="24" fill="#FFE0C2"/><path d="M-24 -38 a24 24 0 0 1 48 0z" fill="#FFC73D"/><rect x="-28" y="-40" width="56" height="8" rx="4" fill="#E8590C"/>' +
      '<rect x="-22" y="-8" width="44" height="42" rx="16" fill="#FF6B4A"/><rect x="-16" y="-4" width="32" height="30" rx="10" fill="#FFD43B"/>' +
      '<g fill="#FFE0C2"><circle cx="-26" cy="10" r="8"/><circle cx="26" cy="10" r="8"/></g>' +
      '<rect x="-18" y="34" width="14" height="18" rx="7" fill="#2A3560"/><rect x="4" y="34" width="14" height="18" rx="7" fill="#2A3560"/>' +
    '</g>' +
    '<g opacity=".75" stroke="#fff" stroke-width="6" stroke-linecap="round"><path d="M86 176h34M74 196h30"/><path d="M330 196h30"/></g>' +
  '</svg>';

  QA.register({
    id: 'bus',
    title: '막차 아슬아슬 슬라이딩',
    emoji: '🚌',
    subtitle: '닫히는 문 틈으로 점프·슬라이드 세이프!',
    rule: '인파를 피해 문 틈으로! 문턱은 점프, 손잡이는 슬라이드로 통과하세요.',
    badges: ['↔️ 좌우 회피', '⬆ 점프 · ⬇ 슬라이드'],
    hintPC: '<kbd>A</kbd><kbd>D</kbd> / <kbd>←</kbd><kbd>→</kbd> 회피 · <kbd>Space</kbd>/<kbd>W</kbd>/<kbd>↑</kbd> 점프 · <kbd>S</kbd>/<kbd>↓</kbd> 슬라이드',
    hintTouch: '좌우 드래그로 회피 · 탭 = 점프 · 아래로 쓸기 = 슬라이드',
    scoreLabel: '점수',
    unit: '점',
    rankOrder: 'desc',
    heat: 87,
    added: 3,
    accent: '#3B5BDB',
    accentSoft: '#E0E8FF',
    tint: '#F1F4FF',
    thumb: THUMB,
    create: function (api) {
      var isTouch = api.isTouch;
      var t = 0, over = false;
      var dist = 0, points = 0, boards = 0, streak = 0, bestStreak = 0, hearts = 3;
      var playerX = 240, targetX = 240, keyLeft = false, keyRight = false;
      var worldSpeed = 270, slowT = 0, invuln = 0, shake = 0;
      var jumpT = 0, slideT = 0;
      var crowd = [], gates = [], parts = new Particles(), pops = [], banner = null;
      var gateTimer = 6.2, gatePeriod = 6.2, crowdT = 0.6, hintT = 4.2;
      var ptrActive = false, ptrId = null, startX = 0, startY = 0, startT = 0, dragOff = 0, ptrMoved = false, ptrSwiped = false;

      function end(headline, detail) {
        if (over) return;
        over = true;
        points = Math.floor(dist / 10) + boards * 150;
        api.gameOver({
          score: points,
          display: String(points),
          unit: '점',
          headline: headline || '막차를 놓쳤다…',
          detail: detail || ('탑승 ' + boards + '대 · 최고 연속 세이프 ' + bestStreak),
          emoji: '🚌'
        });
      }

      function setBanner(text, color) { banner = { text: text, color: color || '#2FB59A', t: 1.15, max: 1.15 }; }
      function pop(x, y, text, color) { pops.push({ x: x, y: y, text: text, color: color || '#fff', life: 0.8, max: 0.8, size: 22 }); }

      function doJump() {
        if (over || jumpT > 0 || slideT > 0) return;
        jumpT = 0.62;
        au.play('jump');
        parts.emit(playerX, PLAYER_Y + 22, { count: 6, colors: ['#C7D2FF', '#8FA3FF', '#FFFFFF'], speed: [30, 110], angle: [-Math.PI * 0.9, -Math.PI * 0.5], life: [0.25, 0.5], size: [3, 6], gravity: 160 });
      }
      function doSlide() {
        if (over || jumpT > 0 || slideT > 0) return;
        slideT = 0.62;
        au.play('whoosh');
      }

      function spawnCrowd() {
        var gateNear = gates.some(function (g) { return g.y > -160 && g.y < 360; });
        if (gateNear) return;
        var count = Math.random() < 0.28 ? 2 : 1;
        var x = U.rand(84, 396);
        crowd.push({ x: x, y: -70, r: 27, kind: U.randInt(0, 3), hit: 0, wob: U.rand(0, 6), spd: U.rand(0.85, 1.15) });
        if (count === 2) {
          var x2 = x < 240 ? U.rand(x + 150, 400) : U.rand(84, x - 150);
          crowd.push({ x: x2, y: -150, r: 25, kind: U.randInt(0, 3), hit: 0, wob: U.rand(0, 6), spd: U.rand(0.85, 1.15) });
        }
      }

      function spawnGate() {
        var w1 = Math.max(70, 100 - boards * 4);
        gates.push({ y: -150, prevY: -150, gapX: U.rand(120, 360), w0: 160, w1: w1, curW: 160, barrier: Math.random() < 0.5 ? 'jump' : 'slide', resolved: false, result: '', fade: 1 });
      }

      function hurt(reason) {
        hearts--;
        invuln = 1.15;
        shake = 0.4;
        au.play('crash');
        api.vibrate(50);
        parts.emit(playerX, PLAYER_Y, { count: 14, colors: ['#FFD43B', '#FF8A5B', '#FFFFFF'], speed: [80, 260], angle: [0, Math.PI * 2], life: [0.3, 0.7], size: [3, 7], gravity: 380, shape: 'rect' });
        setBanner(reason, '#E8532F');
        if (hearts <= 0) end('막차를 놓쳤다…');
      }

      function resolveGate(g) {
        if (g.resolved) return;
        g.resolved = true;
        var inGap = Math.abs(playerX - g.gapX) < g.curW / 2 - 8;
        var actionOk = (g.barrier === 'jump' && jumpT > 0) || (g.barrier === 'slide' && slideT > 0);
        if (inGap && actionOk) {
          boards++;
          streak++;
          if (streak > bestStreak) bestStreak = streak;
          invuln = Math.max(invuln, 0.9);
          g.result = 'ok';
          au.play('perfect');
          api.vibrate(25);
          setBanner('탑승 성공! 🚌 +150', '#0B9E6E');
          pop(playerX, PLAYER_Y - 70, '+150', '#FFE08A');
          parts.emit(g.gapX, PLAYER_Y - 8, { count: 20, colors: ['#69DB7C', '#FFD43B', '#FFFFFF', '#7FD0FF'], speed: [80, 300], angle: [-Math.PI, 0], life: [0.4, 0.9], size: [3, 7], gravity: 300, shape: 'star' });
          gatePeriod = Math.max(4.6, 6.4 - boards * 0.28);
        } else {
          streak = 0;
          g.result = 'fail';
          hurt(!inGap ? '문 틈을 벗어났다!' : (g.barrier === 'jump' ? '점프 타이밍 놓침!' : '슬라이드 타이밍 놓침!'));
        }
        gateTimer = gatePeriod;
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

      function drawPerson(ctx, o, i) {
        var palette = [['#FF8FA3', '#5C4B8A'], ['#7FD0FF', '#2E4A7A'], ['#FFD43B', '#6B4A8A'], ['#95DB9C', '#3D5C7A']][o.kind];
        ctx.save();
        ctx.translate(o.x, o.y + Math.sin(t * 6 + o.wob) * 2);
        // shadow
        U.ellipse(ctx, 0, 14, 26, 12, 'rgba(0,0,0,.28)');
        // shoulders / body
        U.fillRR(ctx, -24, -10, 48, 40, 18, palette[0]);
        U.fillRR(ctx, -24, 6, 48, 24, 12, palette[1]);
        // bag
        if (o.kind % 2 === 0) U.fillRR(ctx, 22, -4, 16, 24, 6, '#FFB84D');
        // head
        U.circle(ctx, 0, -18, 19, '#FFE0C2');
        U.fillRR(ctx, -19, -38, 38, 16, 8, palette[1]);
        U.circle(ctx, -6, -16, 2.6, '#2A2118');
        U.circle(ctx, 6, -16, 2.6, '#2A2118');
        if (o.kind === 2) {
          // phone glow
          U.fillRR(ctx, 14, -8, 12, 16, 3, '#9EE7FF');
        }
        ctx.restore();
      }

      function drawGate(ctx, g) {
        var gh = 64;
        var half = g.curW / 2;
        var gl = g.gapX - half, gr = g.gapX + half;
        ctx.save();
        if (g.resolved) ctx.globalAlpha = U.clamp(g.fade, 0, 1);
        // left panel
        drawPanel(ctx, 0, g.y - gh / 2, gl, gh, true);
        drawPanel(ctx, gr, g.y - gh / 2, W - gr, gh, false);
        // gap glow
        var gg = ctx.createLinearGradient(gl, 0, gr, 0);
        gg.addColorStop(0, 'rgba(255,220,140,.25)');
        gg.addColorStop(0.5, 'rgba(255,235,180,.6)');
        gg.addColorStop(1, 'rgba(255,220,140,.25)');
        ctx.fillStyle = gg;
        ctx.fillRect(gl, g.y - gh / 2, gr - gl, gh);
        // hazard edges of gap
        U.fillRR(ctx, gl - 4, g.y - gh / 2, 8, gh, 3, '#FFC93C');
        U.fillRR(ctx, gr - 4, g.y - gh / 2, 8, gh, 3, '#FFC93C');
        // barrier
        if (g.barrier === 'jump') {
          var by = g.y + gh / 2 - 12;
          ctx.save();
          ctx.beginPath();
          U.rr(ctx, gl, by - 7, gr - gl, 14, 7);
          ctx.fillStyle = '#FFD43B';
          ctx.fill();
          ctx.save();
          ctx.clip();
          ctx.fillStyle = '#2A2118';
          for (var sx = gl - 10; sx < gr + 10; sx += 22) {
            ctx.beginPath();
            ctx.moveTo(sx, by - 8); ctx.lineTo(sx + 10, by - 8); ctx.lineTo(sx + 22, by + 8); ctx.lineTo(sx + 12, by + 8);
            ctx.closePath(); ctx.fill();
          }
          ctx.restore();
          ctx.restore();
          U.text(ctx, '⬆ 점프!', g.gapX, g.y - gh / 2 - 18, { size: 20, color: '#FFE08A', stroke: 'rgba(15,12,30,.85)', strokeW: 6 });
        } else {
          var sy = g.y - gh / 2 + 6;
          U.fillRR(ctx, gl, sy - 8, gr - gl, 16, 8, '#FF6B6B');
          U.fillRR(ctx, gl, sy - 8, gr - gl, 5, 2, 'rgba(255,255,255,.35)');
          U.text(ctx, '⬇ 슬라이드!', g.gapX, g.y + gh / 2 + 22, { size: 20, color: '#FFB3B3', stroke: 'rgba(15,12,30,.85)', strokeW: 6 });
        }
        // gap width arrow
        ctx.strokeStyle = 'rgba(255,255,255,.8)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(gl + 6, g.y + 6); ctx.lineTo(gr - 6, g.y + 6);
        ctx.stroke();
        ctx.restore();
      }

      function drawPanel(ctx, x, y, w, h, leftSide) {
        if (w <= 0) return;
        ctx.save();
        U.fillRR(ctx, x, y, w, h, 10, '#1F9C86');
        U.fillRR(ctx, x + 2, y + 2, Math.max(0, w - 4), 20, 8, '#35C2A8');
        // window strip
        U.fillRR(ctx, x + 6, y + 26, Math.max(0, w - 12), 22, 6, '#0E2B2A');
        U.fillRR(ctx, x + 8, y + 28, Math.max(0, w - 16), 18, 5, 'rgba(255,220,140,.55)');
        // door seam lines
        ctx.strokeStyle = 'rgba(0,0,0,.25)';
        ctx.lineWidth = 2;
        for (var lx = x + 26; lx < x + w; lx += 46) {
          ctx.beginPath(); ctx.moveTo(lx, y + 4); ctx.lineTo(lx, y + h - 4); ctx.stroke();
        }
        ctx.restore();
      }

      function drawBusTop(ctx) {
        var bob = Math.sin(t * 2.2) * 2;
        ctx.save();
        ctx.translate(0, bob);
        U.fillRR(ctx, 44, -36, 392, 132, 30, '#1E9E88');
        U.fillRR(ctx, 56, -26, 368, 40, 16, '#0E2B2A');
        U.text(ctx, '🚌 막차 · 582', 240, -4, { size: 22, color: '#FFB84D' });
        // windshield
        U.fillRR(ctx, 64, 22, 352, 40, 12, '#BDEBFF');
        U.fillRR(ctx, 64, 22, 352, 16, 8, 'rgba(255,255,255,.5)');
        // lights
        U.circle(ctx, 84, 76, 13, '#FFF3C4'); U.circle(ctx, 396, 76, 13, '#FFF3C4');
        U.circle(ctx, 84, 76, 6, '#FFD43B'); U.circle(ctx, 396, 76, 6, '#FFD43B');
        ctx.restore();
      }

      return {
        update: function (dt) {
          t += dt;
          hintT = Math.max(0, hintT - dt);
          parts.update(dt);
          shake = Math.max(0, shake - dt);
          invuln = Math.max(0, invuln - dt);
          slowT = Math.max(0, slowT - dt);
          jumpT = Math.max(0, jumpT - dt);
          slideT = Math.max(0, slideT - dt);
          if (banner) { banner.t -= dt; if (banner.t <= 0) banner = null; }
          for (var p = pops.length - 1; p >= 0; p--) { pops[p].life -= dt; pops[p].y -= 44 * dt; if (pops[p].life <= 0) pops.splice(p, 1); }
          if (over) return;

          var spd = worldSpeed * (slowT > 0 ? 0.62 : 1) * (1 + Math.min(0.5, boards * 0.05));
          dist += spd * dt;

          // steering
          if (keyLeft) targetX -= 430 * dt;
          if (keyRight) targetX += 430 * dt;
          targetX = U.clamp(targetX, 54, 426);
          playerX = U.damp(playerX, targetX, 20, dt);

          // gates
          gateTimer -= dt;
          if (gateTimer <= 0 && !gates.some(function (g) { return !g.resolved; })) spawnGate();
          for (var i = gates.length - 1; i >= 0; i--) {
            var g = gates[i];
            g.prevY = g.y;
            g.y += spd * dt;
            var prog = U.clamp((g.y + 150) / (PLAYER_Y + 150), 0, 1);
            g.curW = U.lerp(g.w0, g.w1, prog);
            if (!g.resolved && g.prevY < PLAYER_Y && g.y >= PLAYER_Y) resolveGate(g);
            if (g.resolved) g.fade -= dt * 1.6;
            if (g.y > H + 120 || g.fade <= 0) gates.splice(i, 1);
          }

          // crowd
          crowdT -= dt;
          if (crowdT <= 0) {
            crowdT = U.rand(0.6, 0.95) * (270 / spd);
            spawnCrowd();
          }
          for (var c = crowd.length - 1; c >= 0; c--) {
            var o = crowd[c];
            o.y += spd * o.spd * dt;
            if (o.hit) { o.hit += dt; if (o.hit > 0.5) { crowd.splice(c, 1); continue; } }
            if (o.y > H + 70) { crowd.splice(c, 1); continue; }
            if (!o.hit && invuln <= 0 && jumpT <= 0) {
              if (Math.abs(o.x - playerX) < o.r + 18 && Math.abs(o.y - PLAYER_Y) < o.r * 0.8 + 22) {
                o.hit = 0.001;
                hurt('사람과 부딪혔다!');
                if (over) return;
              }
            }
          }

          points = Math.floor(dist / 10) + boards * 150;
          api.setScore(points, '점');
          api.setSub('❤️ ' + hearts + ' · 탑승 ' + boards + '대' + (streak > 1 ? ' · 연속 ' + streak : ''));
          api.setProgress(U.clamp(1 - gateTimer / gatePeriod, 0, 1));
        },

        draw: function (ctx) {
          // night sky
          var sky = ctx.createLinearGradient(0, 0, 0, H);
          sky.addColorStop(0, '#18234E');
          sky.addColorStop(0.45, '#2B2F63');
          sky.addColorStop(1, '#33285A');
          ctx.fillStyle = sky;
          ctx.fillRect(0, 0, W, H);
          // stars
          for (var s = 0; s < 26; s++) {
            var sx = (s * 97 + 13) % W, sy = (s * 53 + 40) % 130;
            ctx.globalAlpha = 0.35 + 0.5 * Math.abs(Math.sin(t * 1.5 + s));
            U.circle(ctx, sx, sy, s % 4 === 0 ? 2 : 1.3, '#FFFFFF');
          }
          ctx.globalAlpha = 1;
          // moon
          U.circle(ctx, 398, 168, 30, 'rgba(255,233,168,.28)');
          U.circle(ctx, 398, 168, 20, '#FFE9A8');

          // platform floor
          ctx.fillStyle = '#232B54';
          ctx.fillRect(0, 130, W, H - 130);
          var tile = 64;
          var off = dist % (tile * 2);
          for (var row = -2; row < 14; row++) {
            for (var col = 0; col < 9; col++) {
              var yy = 130 + row * tile + off;
              if (yy < 130) continue;
              if ((row + col) % 2 === 0) {
                ctx.fillStyle = 'rgba(255,255,255,.045)';
                ctx.fillRect(col * tile + 1, yy + 1, tile - 2, tile - 2);
              }
            }
          }
          // side safety lines
          ctx.fillStyle = 'rgba(255,201,60,.55)';
          for (var ly = (dist * 0.9) % 46 - 46; ly < H; ly += 46) {
            ctx.fillRect(20, ly, 7, 24);
            ctx.fillRect(W - 27, ly, 7, 24);
          }
          // center dashed line
          ctx.fillStyle = 'rgba(255,255,255,.12)';
          for (var cy = (dist * 0.8) % 80 - 80; cy < H; cy += 80) ctx.fillRect(W / 2 - 3, cy, 6, 34);

          // lamps glow
          ctx.save();
          ctx.globalAlpha = 0.35 + Math.sin(t * 3) * 0.08;
          U.circle(ctx, 8, 300, 60, 'rgba(255,214,130,.5)');
          U.circle(ctx, W - 8, 430, 60, 'rgba(255,214,130,.5)');
          ctx.restore();

          drawBusTop(ctx);

          // crowd (below gates so gate appears on top at crossing)
          for (var i = 0; i < crowd.length; i++) {
            var o = crowd[i];
            ctx.save();
            if (o.hit) { ctx.globalAlpha = Math.max(0, 1 - o.hit / 0.5); ctx.translate(o.x, o.y); ctx.rotate(o.hit * 5); ctx.translate(-o.x, -o.y); }
            drawPerson(ctx, o, i);
            ctx.restore();
          }

          // gates
          for (var g = 0; g < gates.length; g++) drawGate(ctx, gates[g]);

          // player
          ctx.save();
          if (shake > 0) ctx.translate(Math.sin(t * 72) * 6 * (shake / 0.4), Math.cos(t * 60) * 4 * (shake / 0.4));
          var jumpH = jumpT > 0 ? Math.sin((jumpT / 0.62) * Math.PI) * 54 : 0;
          var sliding = slideT > 0;
          // shadow
          U.ellipse(ctx, playerX, PLAYER_Y + 26, sliding ? 34 : 24, sliding ? 10 : 12, 'rgba(0,0,0,.35)');
          ctx.save();
          if (invuln > 0 && Math.floor(t * 16) % 2 === 0) ctx.globalAlpha = 0.45;
          ctx.translate(playerX, PLAYER_Y - jumpH);
          ctx.scale(1 + jumpH / 260, sliding ? 0.66 : 1);
          var runBob = Math.sin(t * 16) * 2;
          // legs
          ctx.save();
          ctx.rotate(Math.sin(t * 16) * 0.12);
          U.fillRR(ctx, -15, 20, 13, 22, 6, '#2C3566');
          U.fillRR(ctx, 2, 20, 13, 22, 6, '#2C3566');
          ctx.restore();
          // body
          U.fillRR(ctx, -22, -12 + runBob * 0.3, 44, 42, 17, '#FF6B4A');
          // backpack
          U.fillRR(ctx, -17, -8 + runBob * 0.3, 34, 30, 11, '#FFD43B');
          U.fillRR(ctx, -8, -1, 16, 14, 5, '#F2A900');
          // arms
          U.circle(ctx, -25, 4, 8, '#FFE0C2');
          U.circle(ctx, 25, 4, 8, '#FFE0C2');
          // head + cap
          U.circle(ctx, 0, -28 + runBob * 0.3, 21, '#FFE0C2');
          ctx.beginPath();
          ctx.arc(0, -31 + runBob * 0.3, 21, Math.PI, 0);
          ctx.closePath();
          ctx.fillStyle = '#FFC73D'; ctx.fill();
          U.fillRR(ctx, -24, -34 + runBob * 0.3, 48, 8, 4, '#E8590C');
          // eyes
          U.circle(ctx, -7, -25, 2.6, '#2A2118'); U.circle(ctx, 7, -25, 2.6, '#2A2118');
          ctx.restore();
          // slide speed lines
          if (sliding) {
            ctx.strokeStyle = 'rgba(255,255,255,.7)';
            ctx.lineWidth = 3; ctx.lineCap = 'round';
            for (var sl = 0; sl < 4; sl++) { ctx.beginPath(); ctx.moveTo(playerX - 34 + sl * 22, PLAYER_Y + 22); ctx.lineTo(playerX - 34 + sl * 22, PLAYER_Y + 40); ctx.stroke(); }
          }
          ctx.restore();

          // hearts
          for (var h = 0; h < 3; h++) drawHeart(ctx, 28 + h * 27, 26, 19, h < hearts ? '#FF5A6E' : 'rgba(255,255,255,.16)');
          // boards badge
          if (boards > 0) {
            U.fillRR(ctx, W - 128, 14, 112, 32, 16, 'rgba(255,255,255,.14)');
            U.strokeRR(ctx, W - 128, 14, 112, 32, 16, 'rgba(255,255,255,.22)', 1.5);
            U.text(ctx, '🚌 탑승 ' + boards, W - 72, 31, { size: 15, color: '#B9F5E6' });
          }

          // banner
          if (banner) {
            var bk = U.easeOut(1 - banner.t / banner.max);
            var sc = 0.85 + bk * 0.15;
            ctx.save();
            ctx.translate(W / 2, 396);
            ctx.scale(sc, sc);
            ctx.globalAlpha = Math.min(1, banner.t / 0.25);
            U.fillRR(ctx, -148, -30, 296, 60, 30, 'rgba(18,14,34,.82)');
            U.strokeRR(ctx, -148, -30, 296, 60, 30, banner.color, 3);
            U.text(ctx, banner.text, 0, 1, { size: 24, color: banner.color });
            ctx.restore();
          }

          if (hintT > 0 && !over) {
            ctx.save();
            ctx.globalAlpha = Math.min(1, hintT) * (0.7 + Math.sin(t * 5) * 0.3);
            U.fillRR(ctx, 54, 652, 372, 46, 23, 'rgba(18,14,34,.78)');
            U.text(ctx, isTouch ? '드래그 회피 · 탭 점프 · 아래로 쓸어 슬라이드' : 'A/D 회피 · Space 점프 · ↓ 슬라이드', W / 2, 676, { size: 14, color: '#FFE6BE', weight: 800, font: '800 14px "Noto Sans KR", sans-serif' });
            ctx.restore();
          }

          for (var p = 0; p < pops.length; p++) {
            var pp = pops[p];
            U.text(ctx, pp.text, pp.x, pp.y, { size: pp.size, color: pp.color, alpha: U.clamp(pp.life / pp.max * 1.4, 0, 1), stroke: '#1B1638', strokeW: 5 });
          }
          parts.draw(ctx);

          if (shake > 0) {
            ctx.save();
            ctx.globalAlpha = (shake / 0.4) * 0.25;
            ctx.fillStyle = '#FF4D4D';
            ctx.fillRect(0, 0, W, H);
            ctx.restore();
          }
        },

        down: function (x, y) {
          if (over) return;
          ptrActive = true; ptrId = 1;
          startX = x; startY = y; startT = t;
          ptrMoved = false; ptrSwiped = false;
          dragOff = playerX - x;
        },
        move: function (x, y) {
          if (!ptrActive || over) return;
          if (!ptrSwiped && (y - startY) > 30) {
            ptrSwiped = true;
            doSlide();
          }
          if (!ptrSwiped) {
            if (Math.abs(x - startX) > 10) ptrMoved = true;
            targetX = U.clamp(x + dragOff, 54, 426);
          } else if (Math.abs(x - startX) > 10) {
            ptrMoved = true;
            targetX = U.clamp(x + dragOff, 54, 426);
          }
        },
        up: function () {
          if (!ptrActive) return;
          ptrActive = false;
          if (!ptrMoved && !ptrSwiped && (t - startT) < 0.45) doJump();
        },
        cancel: function () { ptrActive = false; },
        blur: function () { ptrActive = false; keyLeft = false; keyRight = false; },
        key: function (code, down) {
          if (code === 'KeyA' || code === 'ArrowLeft') { keyLeft = down; return true; }
          if (code === 'KeyD' || code === 'ArrowRight') { keyRight = down; return true; }
          if (code === 'Space' || code === 'KeyW' || code === 'ArrowUp') { if (down) doJump(); return true; }
          if (code === 'KeyS' || code === 'ArrowDown') { if (down) doSlide(); return true; }
          return false;
        },
        forceEnd: function () { end('테스트 종료'); },
        debug: function () { return { t: t, playerX: playerX, hearts: hearts, boards: boards, jumpT: jumpT, slideT: slideT, gates: gates.map(function (g) { return { y: g.y, gapX: g.gapX, curW: g.curW, barrier: g.barrier, resolved: g.resolved, result: g.result }; }), crowd: crowd.length, over: over, points: points }; },
        destroy: function () { parts.clear(); }
      };
    }
  });
})();
