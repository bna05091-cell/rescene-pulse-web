/* 🏃 사람 피해서 출구까지! — 붐비는 복도를 뚫고 EXIT 게이트까지 최단 시간 돌파! (PC: A/D + W 가속 + Space 대시) */
(function () {
  'use strict';
  var W = 480, H = 720, U = QA.util, au = QA.audio, Particles = QA.Particles;
  var GOAL = 100, TIME_LIMIT = 30, FAR = 15, HORIZON = 150, PY = 640;
  var BASE_SPEED = 6.4, BOOST_MUL = 1.26;

  var THUMB = '' +
  '<svg viewBox="0 0 400 250" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
    '<defs><linearGradient id="exBg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E9E4FF"/><stop offset="1" stop-color="#D4CCFF"/></linearGradient>' +
    '<linearGradient id="exFloor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF4E2"/><stop offset="1" stop-color="#FFE2BD"/></linearGradient></defs>' +
    '<rect width="400" height="250" fill="url(#exBg)"/>' +
    '<path d="M0 0H400V250H0Z" fill="#CFC6FA" opacity=".55"/>' +
    '<path d="M152 52 H248 L400 250 H0 Z" fill="url(#exFloor)"/>' +
    '<g stroke="#E8C79B" stroke-width="2" opacity=".8"><path d="M152 52L0 250M248 52L400 250M200 52V250"/><path d="M128 96H272M100 140H300M62 196H338"/></g>' +
    '<rect x="164" y="128" width="72" height="62" rx="10" fill="#2A9D6E"/><rect x="172" y="136" width="56" height="46" rx="6" fill="#B6F5D6"/>' +
    '<text x="200" y="166" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="19" text-anchor="middle" fill="#0B6B4B">EXIT</text>' +
    '<g transform="translate(200 226)">' +
      '<ellipse cx="0" cy="14" rx="26" ry="8" fill="rgba(90,60,20,.22)"/>' +
      '<rect x="-18" y="-8" width="36" height="34" rx="13" fill="#6741D9"/><rect x="-12" y="-4" width="24" height="24" rx="8" fill="#FFD43B"/>' +
      '<circle cx="0" cy="-22" r="17" fill="#FFE0C2"/><path d="M-17 -26a17 17 0 0 1 34 0z" fill="#FF6B4A"/>' +
      '<g fill="#FFE0C2"><circle cx="-21" cy="2" r="6"/><circle cx="21" cy="2" r="6"/></g>' +
      '<rect x="-13" y="26" width="11" height="14" rx="5" fill="#3A2F66"/><rect x="2" y="26" width="11" height="14" rx="5" fill="#3A2F66"/>' +
    '</g>' +
    '<g><circle cx="140" cy="178" r="11" fill="#FFE0C2"/><rect x="124" y="170" width="32" height="14" rx="7" fill="#5C4B8A"/><rect x="126" y="184" width="28" height="34" rx="11" fill="#FF8FA3"/><rect x="144" y="184" width="12" height="18" rx="5" fill="#8E7CC3"/></g>' +
    '<g><circle cx="270" cy="150" r="10" fill="#FFE0C2"/><rect x="254" y="142" width="34" height="13" rx="6" fill="#3D5C7A"/><rect x="256" y="155" width="30" height="32" rx="11" fill="#7FD0FF"/><rect x="264" y="150" width="10" height="14" rx="3" fill="#9EE7FF"/></g>' +
    '<rect x="56" y="40" width="88" height="30" rx="15" fill="#6741D9"/><text x="100" y="60" font-family="Jua,sans-serif" font-size="17" text-anchor="middle" fill="#fff">EXIT 🚪</text>' +
    '<g stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".85"><path d="M96 170h34M82 192h28"/></g>' +
  '</svg>';

  QA.register({
    id: 'exit',
    title: '사람 피해서 출구까지!',
    emoji: '🏃',
    subtitle: '복도 인파를 뚫고 최단 시간 탈출!',
    rule: '걷는 사람·폰 좀비·짐 카트·뛰어드는 행인을 좌우로 피해 EXIT까지! 30초 안에 도착하면 완주 시간 기록!',
    badges: ['↔️ 좌우 회피', '⚡ 대시', '⏱ 타임어택'],
    hintPC: '<kbd>A</kbd><kbd>D</kbd>/<kbd>←</kbd><kbd>→</kbd> 이동 · <kbd>W</kbd>/<kbd>↑</kbd> 가속 · <kbd>Space</kbd> 순간 대시',
    hintTouch: '좌우 드래그로 이동 · 위로 스와이프 또는 ⚡대시 버튼!',
    scoreLabel: '기록',
    unit: '초',
    rankOrder: 'asc',
    heat: 96,
    added: 9,
    accent: '#6741D9',
    accentSoft: '#E7E0FF',
    tint: '#F4F1FF',
    thumb: THUMB,
    create: function (api) {
      var isTouch = api.isTouch;
      var t = 0, over = false;
      var elapsed = 0, dist = 0, lane = 0, targetLane = 0;
      var hits = 0, dashes = 0, invuln = 0, slowT = 0, dashT = 0, dashCD = 0, shake = 0;
      var keyLeft = false, keyRight = false, keyBoost = false;
      var ptrDown = false, ptrId = null, startX = 0, startY = 0, ptrBtnDown = false, swiped = false;
      var obstacles = [], parts = new Particles(), pops = [], finished = false;
      var hintT = 4.5;

      // ---- obstacle layout generation (guaranteed passable rows) ----
      var slots = [-0.8, -0.4, 0, 0.4, 0.8];
      var d = 13.0;
      while (d < 95.5) {
        var k = d < 22 ? 1 : U.randInt(1, 3);
        var pool = slots.slice();
        for (var s = pool.length - 1; s > 0; s--) { var j = U.randInt(0, s); var tmp = pool[s]; pool[s] = pool[j]; pool[j] = tmp; }
        var chosen = pool.slice(0, k);
        for (var c = 0; c < chosen.length; c++) {
          var tr = Math.random();
          var type = tr < 0.34 ? 'walker' : tr < 0.58 ? 'phone' : tr < 0.76 ? 'cart' : 'kid';
          obstacles.push({
            lane: chosen[c],
            dist: d + U.rand(-0.35, 0.35),
            type: type,
            halfW: type === 'cart' ? 0.25 : (type === 'kid' ? 0.12 : 0.14),
            seed: U.rand(10),
            amp: type === 'kid' ? 0.27 : (type === 'phone' ? 0.04 : 0.08),
            freq: type === 'kid' ? 1.5 : 0.55,
            phase: U.rand(0, Math.PI * 2),
            bumpT: 0,
            col: U.pick(['#FF8FA3', '#7FD0FF', '#FFD43B', '#95DB9C', '#B197FC', '#FF9F6B'])
          });
        }
        d += U.rand(2.8, 3.5);
      }

      function pop(x, y, text, color) { pops.push({ x: x, y: y, text: text, color: color || '#fff', life: 0.8, max: 0.8, size: 22 }); }

      function doDash() {
        if (over || dashCD > 0) return;
        dashT = 0.34; dashCD = 2.4; dashes++;
        invuln = Math.max(invuln, 0.42);
        au.play('dash');
        api.vibrate(25);
        parts.emit(240 + lane * 220, PY + 26, { count: 10, colors: ['#FFFFFF', '#C9BFFF', '#FFD43B'], speed: [80, 240], angle: [Math.PI * 0.35, Math.PI * 0.65], life: [0.25, 0.5], size: [3, 6], gravity: 0, drag: 2 });
        pop(240 + lane * 220, PY - 78, '대시!', '#FFE08A');
      }

      function finish(success) {
        if (over) return;
        over = true;
        if (success) {
          au.play('win');
          api.gameOver({
            score: Math.round(elapsed * 100) / 100,
            display: U.fmt2(elapsed),
            unit: '초',
            headline: '출구 도착!! 🚪',
            detail: '충돌 ' + hits + '회 · 대시 ' + dashes + '회 · 100m 돌파',
            emoji: '🏃'
          });
        } else {
          au.play('over');
          api.gameOver({
            score: 0,
            display: U.fmt2(elapsed),
            unit: '초',
            noRank: true,
            headline: '시간 초과! 출구가 닫혔다…',
            detail: '도달 ' + Math.floor(dist) + 'm / 100m · 충돌 ' + hits + '회',
            emoji: '🏃'
          });
        }
      }

      function hitObstacle(o) {
        if (invuln > 0) return;
        hits++;
        invuln = 1.25;
        slowT = 1.25;
        dashT = 0;
        dist = Math.max(0, dist - 1.8);
        shake = 0.42;
        o.bumpT = 0.55;
        au.play('crash');
        api.vibrate(55);
        var px = 240 + lane * 236;
        parts.emit(px, PY - 10, { count: 16, colors: ['#FFD43B', '#FF8A5B', '#FFFFFF', '#C9BFFF'], speed: [90, 300], angle: [0, Math.PI * 2], life: [0.35, 0.75], size: [3, 8], gravity: 460, shape: 'rect' });
        pop(px, PY - 90, '쿵! −1.8m', '#E8532F');
      }

      function drawPerson(ctx, o, u, laneNow) {
        var scale = 0.12 + 0.88 * Math.pow(u, 1.25);
        var halfW = 26 + 210 * Math.pow(u, 0.9);
        var x = 240 + laneNow * halfW;
        var y = HORIZON + (PY - HORIZON) * Math.pow(u, 1.7);
        var s = scale * 1.0;
        ctx.save();
        ctx.translate(x, y - (o.bumpT > 0 ? Math.sin((0.55 - o.bumpT) * 18) * 8 : 0));
        if (o.bumpT > 0) ctx.rotate((0.55 - o.bumpT) * 3 * (o.lane > lane ? 1 : -1));
        ctx.scale(s, s);
        // shadow
        U.ellipse(ctx, 0, 30, 30, 11, 'rgba(10,10,30,.28)');
        var walk = Math.sin(t * (o.type === 'kid' ? 15 : 8) + o.seed) * 4;
        if (o.type === 'cart') {
          // luggage cart
          var cw = 86;
          U.fillRR(ctx, -cw / 2, -22, cw, 56, 12, '#9AA7B8');
          U.fillRR(ctx, -cw / 2 + 6, -16, cw - 12, 30, 8, o.col);
          U.fillRR(ctx, -cw / 2 + 6, 16, cw - 12, 12, 6, '#6C7A8C');
          U.circle(ctx, -cw / 2 + 18, 38, 10, '#2A2118');
          U.circle(ctx, cw / 2 - 18, 38, 10, '#2A2118');
          U.fillRR(ctx, -cw / 2 + 4, -44, cw - 8, 10, 5, '#6C7A8C');
          U.fillRR(ctx, -8, -60, 16, 18, 6, '#FF6B4A');
        } else {
          var bw = o.type === 'kid' ? 30 : 44;
          var bh = o.type === 'kid' ? 40 : 46;
          // legs
          U.fillRR(ctx, -bw * 0.36, bh - 8, bw * 0.3, 26 + walk, 7, '#3A3560');
          U.fillRR(ctx, bw * 0.06, bh - 8, bw * 0.3, 26 - walk, 7, '#3A3560');
          // body
          U.fillRR(ctx, -bw / 2, -18, bw, bh, 16, o.col);
          U.fillRR(ctx, -bw / 2 + 5, -12, bw - 10, 26, 9, 'rgba(255,255,255,.28)');
          // arms
          var arm = Math.sin(t * 9 + o.seed) * 8;
          U.circle(ctx, -bw / 2 - 4, 0 + arm, 8, '#FFE0C2');
          U.circle(ctx, bw / 2 + 4, 0 - arm, 8, '#FFE0C2');
          // head
          var hy = -18 - (o.type === 'kid' ? 16 : 18);
          U.circle(ctx, 0, hy, o.type === 'kid' ? 16 : 19, '#FFE0C2');
          ctx.beginPath();
          ctx.arc(0, hy - 3, o.type === 'kid' ? 16 : 19, Math.PI, 0);
          ctx.closePath();
          ctx.fillStyle = o.type === 'kid' ? '#FF6B4A' : '#3A3560';
          ctx.fill();
          if (o.type === 'phone') {
            U.fillRR(ctx, 6, hy + 4, 14, 20, 4, '#9EE7FF');
            U.circle(ctx, 13, hy + 14, 8, 'rgba(158,231,255,.35)');
            U.text(ctx, '📱', 24, hy - 4, { size: 22, alpha: 0.9 });
          } else if (o.type === 'kid') {
            U.text(ctx, '❗', 0, hy - 30, { size: 24, alpha: 0.7 + Math.sin(t * 10 + o.seed) * 0.3 });
          } else {
            U.circle(ctx, -6, hy + 1, 2.4, '#2A2118');
            U.circle(ctx, 6, hy + 1, 2.4, '#2A2118');
          }
          if (o.type === 'walker') {
            U.fillRR(ctx, -bw / 2 - 2, -6, 14, 22, 5, '#FFB84D');
          }
        }
        ctx.restore();
      }

      function drawPlayer(ctx) {
        var px = 240 + lane * 236;
        var bob = Math.sin(t * 14) * 2.5;
        ctx.save();
        if (shake > 0) ctx.translate(Math.sin(t * 74) * 6 * (shake / 0.42), Math.cos(t * 60) * 4 * (shake / 0.42));
        U.ellipse(ctx, px, PY + 28, 30, 11, 'rgba(10,10,30,.3)');
        ctx.save();
        if (invuln > 0 && Math.floor(t * 16) % 2 === 0) ctx.globalAlpha = 0.45;
        ctx.translate(px, PY);
        var lean = U.clamp((targetLane - lane) * 0.35, -0.25, 0.25);
        ctx.rotate(lean);
        // dash trail
        if (dashT > 0) {
          ctx.save();
          ctx.globalAlpha = 0.35;
          ctx.strokeStyle = 'rgba(201,191,255,.75)';
          ctx.lineWidth = 5; ctx.lineCap = 'round';
          for (var tl = 0; tl < 5; tl++) {
            var tx = -44 + tl * 22;
            ctx.beginPath(); ctx.moveTo(tx, 30); ctx.lineTo(tx, 66 + tl * 6); ctx.stroke();
          }
          ctx.restore();
        }
        // legs
        var stride = Math.sin(t * 16) * 9;
        U.fillRR(ctx, -17, 18, 14, 28 + stride, 7, '#3A2F66');
        U.fillRR(ctx, 3, 18, 14, 28 - stride, 7, '#3A2F66');
        // arms
        U.circle(ctx, -27, 2 - stride * 0.5, 8.5, '#FFE0C2');
        U.circle(ctx, 27, 2 + stride * 0.5, 8.5, '#FFE0C2');
        // body
        U.fillRR(ctx, -23, -16 + bob * 0.3, 46, 46, 17, '#6741D9');
        // backpack
        U.fillRR(ctx, -18, -12 + bob * 0.3, 36, 32, 12, '#FFD43B');
        U.fillRR(ctx, -8, -4, 16, 14, 5, '#F2A900');
        U.fillRR(ctx, -18, -12 + bob * 0.3, 36, 8, 4, '#FFE58A');
        // head + cap
        U.circle(ctx, 0, -32 + bob * 0.3, 22, '#FFE0C2');
        ctx.beginPath();
        ctx.arc(0, -35 + bob * 0.3, 22, Math.PI, 0);
        ctx.closePath();
        ctx.fillStyle = '#FF6B4A'; ctx.fill();
        U.fillRR(ctx, -25, -38 + bob * 0.3, 50, 8, 4, '#D9480F');
        // boost arrows
        if (keyBoost) {
          U.text(ctx, '💨', -38, -8, { size: 20, alpha: 0.8 + Math.sin(t * 12) * 0.2 });
        }
        ctx.restore();
        ctx.restore();
      }

      function drawDashButton(ctx) {
        var bx = 416, by = 650, r = 46;
        var ready = dashCD <= 0 && !over;
        ctx.save();
        ctx.globalAlpha = ready ? 1 : 0.72;
        U.circle(ctx, bx, by, r + 6, 'rgba(103,65,217,.35)');
        U.circle(ctx, bx, by, r, ready ? '#6741D9' : 'rgba(60,54,90,.85)');
        U.circle(ctx, bx, by, r - 5, 'rgba(255,255,255,.15)');
        U.strokeRR(ctx, bx - r, by - r, r * 2, r * 2, r, 'rgba(255,255,255,.7)', 3);
        if (ready) {
          var pu = 1 + Math.sin(t * 6) * 0.04;
          ctx.translate(bx, by); ctx.scale(pu, pu);
          U.text(ctx, '⚡', 0, -8, { size: 26 });
          U.text(ctx, '대시', 0, 16, { size: 17, color: '#fff' });
        } else {
          U.text(ctx, dashCD.toFixed(1), bx, by - 2, { size: 24, color: '#FFFFFF' });
          U.text(ctx, '대시', bx, by + 20, { size: 12, color: 'rgba(255,255,255,.65)', weight: 800, font: '800 12px "Noto Sans KR", sans-serif' });
        }
        ctx.restore();
      }

      return {
        update: function (dt) {
          t += dt;
          hintT = Math.max(0, hintT - dt);
          shake = Math.max(0, shake - dt);
          invuln = Math.max(0, invuln - dt);
          slowT = Math.max(0, slowT - dt);
          dashT = Math.max(0, dashT - dt);
          dashCD = Math.max(0, dashCD - dt);
          parts.update(dt);
          for (var p = pops.length - 1; p >= 0; p--) { pops[p].life -= dt; pops[p].y -= 40 * dt; if (pops[p].life <= 0) pops.splice(p, 1); }
          if (over) return;

          elapsed += dt;
          // steering
          if (keyLeft) targetLane -= 2.1 * dt;
          if (keyRight) targetLane += 2.1 * dt;
          targetLane = U.clamp(targetLane, -0.86, 0.86);
          lane = U.damp(lane, targetLane, 16, dt);

          // speed
          var spd = BASE_SPEED * (keyBoost ? BOOST_MUL : 1) * (slowT > 0 ? 0.45 : 1);
          if (dashT > 0) spd += 15 * (0.35 + dashT / 0.34);
          dist += spd * dt;

          // obstacles
          for (var i = 0; i < obstacles.length; i++) {
            var o = obstacles[i];
            if (o.bumpT > 0) o.bumpT = Math.max(0, o.bumpT - dt);
            var rel = o.dist - dist;
            if (rel < -1.2 || rel > FAR) continue;
            var laneNow = o.lane + o.amp * Math.sin(t * o.freq * Math.PI * 2 + o.phase);
            if (rel > -0.55 && rel < 0.75 && invuln <= 0) {
              if (Math.abs(laneNow - lane) < o.halfW + 0.115) {
                hitObstacle(o);
                if (over) return;
              }
            }
          }

          api.setScore(U.fmt2(elapsed), '초');
          api.setSub('남은 시간 ' + Math.max(0, TIME_LIMIT - elapsed).toFixed(1) + '초 · ' + Math.min(GOAL, Math.floor(dist)) + 'm / 100m' + (dashCD > 0 ? ' · 대시 ' + dashCD.toFixed(1) + 's' : ''));
          api.setProgress(U.clamp(dist / GOAL, 0, 1));

          if (dist >= GOAL) { dist = GOAL; finish(true); return; }
          if (elapsed >= TIME_LIMIT) { finish(false); }
        },

        draw: function (ctx) {
          var themeIdx = dist < 33 ? 0 : dist < 66 ? 1 : 2;
          var themes = [
            { wall: '#B7E0D5', wall2: '#9FD3C5', floor: '#F2FBF7', floor2: '#E1F5EE', line: '#BFE4D8', dark: '#0F3D38', accent: '#1E9E88', name: '지하철 연결통로' },
            { wall: '#F6D9AE', wall2: '#EDC48C', floor: '#FFF6E7', floor2: '#FFEACD', line: '#F0D2A6', dark: '#5A3A12', accent: '#D97706', name: '쇼핑몰 중앙홀' },
            { wall: '#C9BFFA', wall2: '#B2A4F2', floor: '#F5F2FF', floor2: '#E8E1FF', line: '#D2C7FF', dark: '#2A1B66', accent: '#6741D9', name: '출구 계단' }
          ];
          var th = themes[themeIdx];
          // ceiling / wall background
          var bg = ctx.createLinearGradient(0, 0, 0, H);
          bg.addColorStop(0, th.wall2);
          bg.addColorStop(0.35, th.wall);
          bg.addColorStop(1, th.wall);
          ctx.fillStyle = bg;
          ctx.fillRect(0, 0, W, H);

          // ceiling lights band
          ctx.fillStyle = th.dark;
          ctx.globalAlpha = 0.85;
          ctx.beginPath();
          ctx.moveTo(0, 0); ctx.lineTo(W, 0); ctx.lineTo(240 + 70, HORIZON); ctx.lineTo(240 - 70, HORIZON);
          ctx.closePath();
          ctx.fill();
          ctx.globalAlpha = 1;
          // ceiling light strips
          for (var li = 0; li < 5; li++) {
            var lu = 0.15 + li * 0.18;
            var ly = HORIZON * (1 - lu) + 4 * lu;
            var lw = 22 + 190 * Math.pow(lu, 0.9);
            ctx.globalAlpha = 0.35 + li * 0.1;
            U.fillRR(ctx, 240 - lw, ly, lw * 2, 5 + li * 3, 4, '#FFFBEF');
          }
          ctx.globalAlpha = 1;

          // floor trapezoid
          var floorGrad = ctx.createLinearGradient(0, HORIZON, 0, H);
          floorGrad.addColorStop(0, th.floor2);
          floorGrad.addColorStop(1, th.floor);
          ctx.fillStyle = floorGrad;
          ctx.beginPath();
          ctx.moveTo(240 - 26, HORIZON); ctx.lineTo(240 + 26, HORIZON); ctx.lineTo(240 + 236, H); ctx.lineTo(240 - 236, H);
          ctx.closePath();
          ctx.fill();

          // floor horizontal tile lines scrolling
          var spacing = 1.5;
          var off = dist % spacing;
          ctx.strokeStyle = th.line;
          for (var row = 0; row < 14; row++) {
            var rel0 = row * spacing - off + 0.15;
            if (rel0 <= 0.02) continue;
            var u0 = 1 - rel0 / FAR;
            if (u0 <= 0) continue;
            var y0 = HORIZON + (PY - HORIZON) * Math.pow(u0, 1.7);
            var hw0 = 26 + 210 * Math.pow(u0, 0.9);
            ctx.globalAlpha = 0.35 + 0.65 * u0;
            ctx.lineWidth = 1 + 2 * u0;
            ctx.beginPath(); ctx.moveTo(240 - hw0, y0); ctx.lineTo(240 + hw0, y0); ctx.stroke();
          }
          ctx.globalAlpha = 1;
          // lane divider lines
          ctx.lineWidth = 2.5;
          for (var ln = -2; ln <= 2; ln++) {
            if (ln === 0) continue;
            var lx0 = 240 + (ln * 0.4) * 26, lx1 = 240 + (ln * 0.4) * 236;
            ctx.strokeStyle = ln === -2 || ln === 2 ? th.accent : th.line;
            ctx.globalAlpha = ln === -2 || ln === 2 ? 0.75 : 0.6;
            ctx.beginPath(); ctx.moveTo(lx0, HORIZON); ctx.lineTo(lx1, H); ctx.stroke();
          }
          ctx.globalAlpha = 1;
          // corridor edge walls highlight
          ctx.strokeStyle = th.accent;
          ctx.lineWidth = 4;
          ctx.globalAlpha = 0.55;
          ctx.beginPath(); ctx.moveTo(240 - 26, HORIZON); ctx.lineTo(240 - 236, H); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(240 + 26, HORIZON); ctx.lineTo(240 + 236, H); ctx.stroke();
          ctx.globalAlpha = 1;

          // wall posters scrolling
          for (var pid = 0; pid < 4; pid++) {
            var pRel = ((pid * 4.2 - dist) % 16.8 + 16.8) % 16.8;
            var pu = 1 - pRel / FAR;
            if (pu < 0.12 || pu > 1.05) continue;
            var py = HORIZON + (PY - HORIZON) * Math.pow(pu, 1.7) - 70 * pu;
            var ph = 62 * pu, pw = 44 * pu;
            var edge = 26 + 210 * Math.pow(pu, 0.9);
            var colorsP = ['#FF8FA3', '#7CC6FF', '#FFD43B', '#95DB9C'];
            ctx.globalAlpha = 0.85 * Math.min(1, pu * 1.6);
            U.fillRR(ctx, 240 - edge - pw - 70 * pu, py, pw, ph, 6 * pu, '#FFFFFF');
            U.fillRR(ctx, 240 - edge - pw - 70 * pu + 5 * pu, py + 5 * pu, pw - 10 * pu, ph - 10 * pu, 4 * pu, colorsP[pid % colorsP.length]);
            U.fillRR(ctx, 240 + edge + 70 * pu, py, pw, ph, 6 * pu, '#FFFFFF');
            U.fillRR(ctx, 240 + edge + 70 * pu + 5 * pu, py + 5 * pu, pw - 10 * pu, ph - 10 * pu, 4 * pu, colorsP[(pid + 2) % colorsP.length]);
          }
          ctx.globalAlpha = 1;

          // EXIT gate at 100m
          var relExit = GOAL - dist;
          if (relExit <= FAR) {
            var eu = U.clamp(1 - relExit / FAR, 0, 1);
            var ey = HORIZON + (PY - HORIZON) * Math.pow(eu, 1.7) - 42 - 80 * eu;
            var ew = 48 + 180 * Math.pow(eu, 0.9);
            var eh = 46 + 170 * Math.pow(eu, 1.4);
            ctx.save();
            ctx.globalAlpha = 0.35 + Math.sin(t * 6) * 0.1;
            U.fillRR(ctx, 240 - ew * 0.62, ey - 10, ew * 1.24, eh + 20, 30, '#7CF5C4');
            ctx.restore();
            U.fillRR(ctx, 240 - ew / 2, ey, ew, eh, 16 * eu + 6, '#1F9C6E');
            U.fillRR(ctx, 240 - ew / 2 + 7, ey + 8, ew - 14, eh - 16, 12 * eu + 4, '#B8F8DC');
            U.fillRR(ctx, 240 - ew * 0.22, ey + eh - (eh - 22) * 1, ew * 0.22, eh - 22, 6, '#2FB58C');
            U.text(ctx, 'EXIT', 240, ey + eh * 0.34, { size: Math.max(14, 26 * eu + 8), color: '#0B6B4B', weight: 900, font: '900 ' + Math.round(Math.max(14, 26 * eu + 8)) + 'px Jua, sans-serif' });
            U.text(ctx, '🚪', 240, ey + eh * 0.66, { size: Math.max(16, 30 * eu + 6) });
          } else {
            ctx.save();
            ctx.globalAlpha = 0.5 + Math.sin(t * 4) * 0.2;
            U.fillRR(ctx, 236, HORIZON - 2, 68, 16, 8, '#2FB58C');
            ctx.restore();
            U.text(ctx, 'EXIT', 270, HORIZON + 6, { size: 12, color: '#B8F8DC', weight: 900, font: '900 12px Jua, sans-serif' });
          }

          // obstacles far → near
          var vis = [];
          for (var i = 0; i < obstacles.length; i++) {
            var o = obstacles[i];
            var rel = o.dist - dist;
            if (rel < -0.95 || rel > FAR) continue;
            vis.push({ o: o, rel: rel, u: 1 - rel / FAR });
          }
          vis.sort(function (a, b) { return b.rel - a.rel; });
          for (var v = 0; v < vis.length; v++) {
            var o2 = vis[v].o;
            var laneNow = o2.lane + o2.amp * Math.sin(t * o2.freq * Math.PI * 2 + o2.phase);
            drawPerson(ctx, o2, vis[v].u, laneNow);
          }

          drawPlayer(ctx);

          // top in-canvas HUD chips
          U.fillRR(ctx, 16, 16, 170, 40, 20, 'rgba(255,255,255,.86)');
          U.strokeRR(ctx, 16, 16, 170, 40, 20, 'rgba(103,65,217,.3)', 2);
          U.text(ctx, '🏁 ' + Math.min(GOAL, Math.floor(dist)) + 'm / 100m', 101, 37, { size: 18, color: '#4C2FC4' });
          ctx.save();
          ctx.globalAlpha = 0.9;
          U.fillRR(ctx, 196, 16, 180, 40, 20, 'rgba(20,16,46,.72)');
          U.text(ctx, th.name, 286, 37, { size: 14, color: '#FFF3D9', weight: 800, font: '800 14px "Noto Sans KR", sans-serif' });
          ctx.restore();

          drawDashButton(ctx);

          if (hintT > 0 && !over && dist < 8) {
            var ha = Math.min(1, hintT) * (0.65 + Math.sin(t * 5) * 0.3);
            U.fillRR(ctx, 44, 684, 392, 28, 14, 'rgba(26,20,52,.78)');
            U.text(ctx, isTouch ? '좌우 드래그로 회피 · 위로 스와이프/⚡ 버튼 = 대시!' : 'A/D 회피 · W 가속 · Space 대시! EXIT까지 100m', 240, 699, { size: 12.5, color: '#FFF3DC', alpha: ha, weight: 800, font: '800 12.5px "Noto Sans KR", sans-serif' });
          }

          for (var p = 0; p < pops.length; p++) {
            var pp = pops[p];
            U.text(ctx, pp.text, pp.x, pp.y, { size: pp.size, color: pp.color, alpha: U.clamp(pp.life / pp.max * 1.4, 0, 1), stroke: '#1B1638', strokeW: 6 });
          }
          parts.draw(ctx);

          if (slowT > 0) {
            ctx.save();
            ctx.globalAlpha = Math.min(0.28, slowT * 0.3);
            ctx.fillStyle = '#E8532F';
            ctx.fillRect(0, 0, W, H);
            ctx.restore();
          }
          if (shake > 0) {
            ctx.save();
            ctx.globalAlpha = (shake / 0.42) * 0.25;
            ctx.fillStyle = '#FF4D4D';
            ctx.fillRect(0, 0, W, H);
            ctx.restore();
          }
        },

        down: function (x, y) {
          if (over) return;
          // dash button hit
          var dx = x - 416, dy = y - 650;
          if (dx * dx + dy * dy < 56 * 56) { ptrBtnDown = true; doDash(); return; }
          ptrDown = true; ptrId = 1;
          startX = x; startY = y; swiped = false;
          targetLane = U.clamp((x - 240) / 215, -0.86, 0.86);
        },
        move: function (x, y) {
          if (over || ptrBtnDown) return;
          if (ptrDown && !swiped && (startY - y) > 40) { swiped = true; doDash(); }
          if (ptrDown) targetLane = U.clamp((x - 240) / 215, -0.86, 0.86);
        },
        up: function () { ptrDown = false; ptrBtnDown = false; },
        cancel: function () { ptrDown = false; ptrBtnDown = false; },
        blur: function () { ptrDown = false; ptrBtnDown = false; keyLeft = false; keyRight = false; keyBoost = false; },
        key: function (code, down) {
          if (code === 'KeyA' || code === 'ArrowLeft') { keyLeft = down; return true; }
          if (code === 'KeyD' || code === 'ArrowRight') { keyRight = down; return true; }
          if (code === 'KeyW' || code === 'ArrowUp') { keyBoost = down; return true; }
          if (code === 'Space') { if (down) doDash(); return true; }
          if (code === 'KeyS' || code === 'ArrowDown') return true;
          return false;
        },
        forceEnd: function () { finish(true); },
        debug: function () { return { t: t, elapsed: elapsed, dist: dist, lane: lane, targetLane: targetLane, hits: hits, dashes: dashes, dashCD: dashCD, dashT: dashT, slowT: slowT, invuln: invuln, over: over, obstacles: obstacles.length, near: obstacles.filter(function (o) { var rel = o.dist - dist; return rel > -0.6 && rel < 11; }).map(function (o) { return { rel: o.dist - dist, lane: o.lane, halfW: o.halfW, amp: o.amp, freq: o.freq, phase: o.phase }; }) }; },
        destroy: function () { parts.clear(); }
      };
    }
  });
})();
