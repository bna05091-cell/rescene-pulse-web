/* 🍔 흔들흔들 버거 타워 — 날아오는 재료를 타이밍 맞춰 꼬치에 꽂아 최고 높이 쌓기! (PC: Space/클릭) */
(function () {
  'use strict';
  var W = 480, H = 720, U = QA.util, au = QA.audio, Particles = QA.Particles;
  var LH = 31, BASE_Y = 612, CX = 240, CATCH_HALF = 48;

  var THUMB = '' +
  '<svg viewBox="0 0 400 250" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
    '<defs><linearGradient id="bgBg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF6E6"/><stop offset="1" stop-color="#FFE6C4"/></linearGradient></defs>' +
    '<rect width="400" height="250" fill="url(#bgBg)"/>' +
    '<circle cx="60" cy="46" r="44" fill="#FFE0B0" opacity=".55"/><circle cx="344" cy="206" r="52" fill="#FFE0B0" opacity=".5"/>' +
    '<rect x="196" y="8" width="8" height="240" rx="4" fill="#C9CFD8"/><path d="M196 12l4 -10 4 10z" fill="#C9CFD8"/>' +
    '<g transform="translate(200 212) rotate(-3)">' +
      '<rect x="-72" y="-4" width="144" height="26" rx="13" fill="#F2A93B"/><rect x="-64" y="2" width="128" height="10" rx="5" fill="#FFC96B"/>' +
      '<g fill="#FFF3D6"><ellipse cx="-34" cy="8" rx="4" ry="2.4"/><ellipse cx="8" cy="10" rx="4" ry="2.4"/><ellipse cx="40" cy="6" rx="4" ry="2.4"/></g>' +
    '</g>' +
    '<g transform="translate(180 176) rotate(-3)">' +
      '<path d="M-62 -8 q-12 0 -10 14 q4 -6 10 -4z" fill="#7BD16C"/><path d="M62 -8 q12 0 10 14 q-4 -6 -10 -4z" fill="#7BD16C"/>' +
      '<rect x="-64" y="-16" width="128" height="26" rx="13" fill="#8A4B2A"/>' +
      '<g stroke="#5E2E16" stroke-width="5" stroke-linecap="round"><path d="M-36 -8h18M-4 -3h18M24 -8h16"/></g>' +
    '</g>' +
    '<g transform="translate(196 152) rotate(-3)">' +
      '<rect x="-62" y="-10" width="124" height="20" rx="8" fill="#FFD43B"/>' +
      '<path d="M-60 6 l10 18 l12 -18z" fill="#FFD43B"/><path d="M38 6 l12 20 l10 -20z" fill="#FFC21A"/>' +
      '<circle cx="-30" cy="0" r="4" fill="#FFE98A"/><circle cx="22" cy="2" r="4" fill="#FFE98A"/>' +
    '</g>' +
    '<g transform="translate(200 128) rotate(-3)">' +
      '<rect x="-66" y="-14" width="132" height="26" rx="13" fill="#6FCB64"/>' +
      '<g fill="#93E087"><circle cx="-40" cy="-10" r="11"/><circle cx="-10" cy="-6" r="12"/><circle cx="22" cy="-10" r="11"/><circle cx="48" cy="-6" r="10"/></g>' +
    '</g>' +
    '<g transform="translate(190 100) rotate(-3)">' +
      '<rect x="-58" y="-10" width="116" height="20" rx="9" fill="#FF5A4A"/><g fill="#FFB3A8"><circle cx="-30" cy="0" r="3.4"/><circle cx="0" cy="2" r="3.4"/><circle cx="28" cy="0" r="3.4"/></g>' +
    '</g>' +
    '<g transform="translate(200 62) rotate(-3)">' +
      '<path d="M-68 12 a68 55 0 0 1 136 0z" fill="#F2A93B"/><path d="M-52 4 a52 40 0 0 1 104 0z" fill="#FFC96B" opacity=".6"/>' +
      '<g fill="#FFF3D6"><ellipse cx="-30" cy="-8" rx="5" ry="3"/><ellipse cx="4" cy="-18" rx="5" ry="3"/><ellipse cx="34" cy="-4" rx="5" ry="3"/></g>' +
    '</g>' +
    '<g transform="translate(322 140) rotate(-10)"><rect x="-52" y="-22" width="104" height="44" rx="12" fill="#FFD43B"/><rect x="-44" y="-14" width="88" height="16" rx="8" fill="#FFE58A"/></g>' +
    '<g stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".85"><path d="M64 128h44M52 150h36"/></g>' +
    '<text x="86" y="98" font-family="Jua,sans-serif" font-size="24" fill="#C2410C" transform="rotate(-6 86 98)">완벽!</text>' +
  '</svg>';

  QA.register({
    id: 'burger',
    title: '흔들흔들 버거 타워',
    emoji: '🍔',
    subtitle: '타이밍 한 끗 차이, 무너지면 끝!',
    rule: '좌우에서 날아오는 재료가 꼬치 위에 올 때 탭해서 꽂으세요. 완벽할수록 덜 흔들려요!',
    badges: ['👆 탭 / 클릭', '🎯 완벽 타이밍'],
    hintPC: '<kbd>Space</kbd> 또는 마우스 클릭 — 재료가 꼬치 가운데에 올 때 꽂기!',
    hintTouch: '재료가 꼬치 가운데에 올 때 화면을 탭!',
    scoreLabel: '높이',
    unit: '층',
    rankOrder: 'desc',
    heat: 85,
    added: 1,
    accent: '#C2410C',
    accentSoft: '#FFE6D2',
    tint: '#FFF4E8',
    thumb: THUMB,
    create: function (api) {
      var isTouch = api.isTouch;
      var t = 0, over = false;
      var layers = [], lives = 3, sway = 0, perfects = 0, maxCombo = 0, combo = 0;
      var item = null, spawnT = 0.35, speed = 260, camY = 0, shake = 0, collapseT = 0;
      var pops = [], parts = new Particles(), hintT = 5;
      var placedAnim = 0;

      function stackPx() { return layers.length * LH; }
      function catchY() { return BASE_Y + camY - stackPx() - 44; }

      function ingredientFor(idx) {
        if (idx === 0) return 'bunBottom';
        if (idx % 7 === 6) return 'bun';
        return U.pick(['patty', 'cheese', 'lettuce', 'tomato', 'onion', 'patty', 'cheese']);
      }

      function spawnItem() {
        var idx = layers.length;
        var dir = Math.random() < 0.5 ? 1 : -1;
        speed = Math.min(540, 260 + idx * 16);
        item = { type: ingredientFor(idx), dir: dir, x: dir > 0 ? -76 : W + 76, seed: U.rand(10), alive: true, trail: 0 };
      }

      function loseLife(msg, swayAdd) {
        lives--;
        combo = 0;
        sway = Math.min(100, sway + swayAdd);
        shake = 0.35;
        au.play('bad');
        api.vibrate(35);
        pops.push({ x: CX, y: catchY() - 30, text: msg, color: '#C92A2A', life: 0.8, max: 0.8, size: 24 });
        if (lives <= 0) { end('버거를 다 떨어뜨렸다!', '완벽 착지 ' + perfects + '회 · 최고 콤보 ' + maxCombo); return; }
        if (sway >= 100) { collapse(); return; }
        item = null; spawnT = 0.3;
        setHud();
      }

      function collapse() {
        if (over) return;
        over = true;
        shake = 0.6; collapseT = 0.01;
        au.play('crash');
        parts.emit(CX, catchY() + 100, { count: 30, colors: ['#FFD43B', '#8A4B2A', '#7BD16C', '#FF5A4A', '#F2A93B', '#FFFFFF'], speed: [100, 340], angle: [-Math.PI, 0], life: [0.5, 1.0], size: [4, 10], gravity: 520, shape: 'rect' });
        api.gameOver({
          score: layers.length,
          display: String(layers.length),
          unit: '층',
          headline: '버거 타워 붕괴!',
          detail: '완벽 착지 ' + perfects + '회 · 최고 콤보 ' + maxCombo,
          emoji: '🍔'
        });
      }

      function end(headline, detail) {
        if (over) return;
        over = true;
        api.gameOver({
          score: layers.length,
          display: String(layers.length),
          unit: '층',
          headline: headline,
          detail: detail,
          emoji: '🍔'
        });
      }

      function attemptCatch() {
        if (over || !item) return;
        hintT = 0;
        var dx = Math.abs(item.x - CX);
        if (dx > CATCH_HALF + 6) {
          // whiff — 허공에 탭
          loseLife('허공에 탭!', 14);
          return;
        }
        if (dx <= 10) {
          combo++; if (combo > maxCombo) maxCombo = combo;
          perfects++;
          sway = Math.max(0, sway - 6);
          layers.push({ type: item.type, off: (item.x - CX) * 0.2 });
          pops.push({ x: CX + U.rand(-40, 40), y: catchY() - 34, text: combo > 2 ? '완벽! x' + combo : '완벽!', color: '#0B9E6E', life: 0.8, max: 0.8, size: 24 });
          au.play(combo >= 3 && combo % 3 === 0 ? 'streak' : 'perfect');
          parts.emit(CX, catchY() + 10, { count: 8, colors: ['#FFE08A', '#FFFFFF', '#8CE99A'], speed: [60, 180], angle: [0, Math.PI * 2], life: [0.3, 0.6], size: [3, 6], gravity: 220, shape: 'star' });
        } else if (dx <= 28) {
          combo++; if (combo > maxCombo) maxCombo = combo;
          sway = Math.min(100, sway + 3);
          layers.push({ type: item.type, off: (item.x - CX) * 0.3 });
          pops.push({ x: CX, y: catchY() - 34, text: '좋아!', color: '#2E8B4F', life: 0.7, max: 0.7, size: 21 });
          au.play('good');
        } else {
          combo = 0;
          sway = Math.min(100, sway + 10);
          layers.push({ type: item.type, off: (item.x - CX) * 0.42 });
          pops.push({ x: CX, y: catchY() - 34, text: '아슬!', color: '#D97706', life: 0.7, max: 0.7, size: 21 });
          au.play('pop');
        }
        placedAnim = 0.22;
        item = null;
        spawnT = 0.28;
        api.setScore(layers.length, '층');
        setHud();
        if (sway >= 100) collapse();
      }

      function setHud() {
        api.setScore(layers.length, '층');
        api.setSub('실수 ' + (3 - lives) + '/3 · 흔들림 ' + Math.round(sway) + '%' + (combo > 1 ? ' · 콤보 ' + combo : ''));
        api.setProgress(sway / 100);
      }
      setHud();

      function drawLayer(ctx, type, x, y, w) {
        var hw = 60;
        if (type === 'bunBottom') {
          U.fillRR(ctx, x - 66, y - 15, 132, 30, 14, '#E89A2E');
          U.fillRR(ctx, x - 64, y - 15, 128, 22, 12, '#F2A93B');
          for (var s = 0; s < 4; s++) U.ellipse(ctx, x - 40 + s * 26, y - 3 + (s % 2) * 4, 4.5, 2.6, '#FFF3D6');
        } else if (type === 'bun') {
          ctx.beginPath();
          ctx.moveTo(x - 68, y + 15);
          ctx.lineTo(x - 68, y - 2);
          ctx.arc(x, y - 2, 68, Math.PI, 0);
          ctx.lineTo(x + 68, y + 15);
          ctx.closePath();
          ctx.fillStyle = '#E89A2E'; ctx.fill();
          ctx.beginPath();
          ctx.moveTo(x - 62, y + 12);
          ctx.lineTo(x - 62, y - 2);
          ctx.arc(x, y - 2, 62, Math.PI, 0);
          ctx.lineTo(x + 62, y + 12);
          ctx.closePath();
          ctx.fillStyle = '#F2A93B'; ctx.fill();
          U.ellipse(ctx, x - 28, y - 8, 18, 8, 'rgba(255,201,107,.6)');
          for (var s2 = 0; s2 < 5; s2++) U.ellipse(ctx, x - 40 + s2 * 19, y - 12 + (s2 % 2) * 7, 4.5, 2.6, '#FFF3D6');
        } else if (type === 'patty') {
          U.fillRR(ctx, x - 62, y - 13, 124, 26, 13, '#7C3F20');
          U.fillRR(ctx, x - 60, y - 13, 120, 20, 10, '#8A4B2A');
          ctx.strokeStyle = '#5E2E16'; ctx.lineWidth = 5; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(x - 34, y - 4); ctx.lineTo(x - 16, y - 4); ctx.moveTo(x - 2, y + 1); ctx.lineTo(x + 16, y + 1); ctx.moveTo(x + 24, y - 4); ctx.lineTo(x + 40, y - 4); ctx.stroke();
          U.ellipse(ctx, x - 30, y - 9, 22, 3, 'rgba(255,220,180,.25)');
        } else if (type === 'cheese') {
          ctx.fillStyle = '#FFD43B';
          U.rr(ctx, x - 64, y - 9, 128, 18, 8);
          ctx.fill();
          ctx.beginPath(); ctx.moveTo(x - 58, y + 5); ctx.lineTo(x - 46, y + 22); ctx.lineTo(x - 34, y + 5); ctx.closePath(); ctx.fill();
          ctx.beginPath(); ctx.moveTo(x + 32, y + 5); ctx.lineTo(x + 46, y + 24); ctx.lineTo(x + 58, y + 5); ctx.closePath(); ctx.fillStyle = '#FFC21A'; ctx.fill();
          U.fillRR(ctx, x - 56, y - 8, 112, 6, 3, '#FFE98A');
        } else if (type === 'lettuce') {
          U.fillRR(ctx, x - 66, y - 12, 132, 22, 11, '#5BBF5A');
          for (var l = 0; l < 5; l++) {
            U.circle(ctx, x - 46 + l * 23, y - 8 + (l % 2) * 4, 13, '#7BD16C');
          }
          U.fillRR(ctx, x - 60, y - 4, 120, 12, 6, '#6FCB64');
        } else if (type === 'tomato') {
          U.fillRR(ctx, x - 56, y - 9, 112, 18, 9, '#FF5A4A');
          U.fillRR(ctx, x - 54, y - 9, 108, 8, 4, '#FF7A6C');
          for (var tm = 0; tm < 3; tm++) U.circle(ctx, x - 30 + tm * 30, y + 1, 3.4, '#FFB3A8');
        } else if (type === 'onion') {
          U.fillRR(ctx, x - 54, y - 7, 108, 14, 7, '#A88BF5');
          ctx.strokeStyle = '#E9E0FF'; ctx.lineWidth = 3.5;
          ctx.beginPath(); ctx.ellipse(x - 22, y, 12, 5, 0, 0, Math.PI * 2); ctx.stroke();
          ctx.beginPath(); ctx.ellipse(x + 22, y, 12, 5, 0, 0, Math.PI * 2); ctx.stroke();
        }
      }

      return {
        update: function (dt) {
          t += dt;
          hintT = Math.max(0, hintT - dt);
          shake = Math.max(0, shake - dt);
          placedAnim = Math.max(0, placedAnim - dt);
          if (over) { collapseT += dt; parts.update(dt); return; }
          parts.update(dt);
          for (var p = pops.length - 1; p >= 0; p--) { pops[p].life -= dt; pops[p].y -= 36 * dt; if (pops[p].life <= 0) pops.splice(p, 1); }

          camY = U.damp(camY, Math.max(0, stackPx() - 300), 7, dt);
          sway = Math.max(0, sway - 4.5 * dt);

          if (!item) {
            spawnT -= dt;
            if (spawnT <= 0) spawnItem();
          } else {
            item.x += item.dir * speed * dt;
            item.trail += dt;
            if (item.x < -90 || item.x > W + 90) {
              loseLife('떨어뜨렸다!', 20);
            }
          }
          api.setSub('실수 ' + (3 - lives) + '/3 · 흔들림 ' + Math.round(sway) + '%' + (combo > 1 ? ' · 콤보 ' + combo : ''));
          api.setProgress(sway / 100);
        },

        draw: function (ctx) {
          // bg
          var bg = ctx.createLinearGradient(0, 0, 0, H);
          bg.addColorStop(0, '#FFF7E9');
          bg.addColorStop(0.65, '#FFEBCF');
          bg.addColorStop(1, '#FFDCB0');
          ctx.fillStyle = bg;
          ctx.fillRect(0, 0, W, H);
          // subtle dots
          ctx.save();
          ctx.globalAlpha = 0.4;
          ctx.fillStyle = '#F6D7AC';
          for (var d = 0; d < 26; d++) {
            var dx = (d * 89 + 31) % W, dy = (d * 47 + 60) % H;
            ctx.beginPath(); ctx.arc(dx, dy, 3 + (d % 3), 0, Math.PI * 2); ctx.fill();
          }
          ctx.restore();

          ctx.save();
          if (shake > 0) ctx.translate(Math.sin(t * 74) * 6 * (shake / 0.5), Math.cos(t * 60) * 4 * (shake / 0.5));

          var baseY = BASE_Y + camY;
          // plate
          U.ellipse(ctx, CX, baseY + 16, 118, 20, 'rgba(120,70,20,.18)');
          U.ellipse(ctx, CX, baseY + 10, 112, 18, '#FFFFFF');
          U.ellipse(ctx, CX, baseY + 12, 92, 12, '#F1E8DA');

          // skewer
          U.fillRR(ctx, CX - 4, 60, 8, baseY - 50, 4, '#C9CFD8');
          U.fillRR(ctx, CX - 2, 60, 3, baseY - 50, 1.5, '#EEF2F7');
          ctx.beginPath();
          ctx.moveTo(CX - 8, 62); ctx.lineTo(CX + 8, 62); ctx.lineTo(CX, 46); ctx.closePath();
          ctx.fillStyle = '#D7DDE6'; ctx.fill();

          // tower with sway/tilt
          var swayK = U.clamp(sway + (lives <= 0 ? 30 : 0), 0, 100) / 100;
          var tiltBase = Math.sin(t * 5.2) * swayK * 0.05;
          if (over) tiltBase += Math.min(0.6, collapseT * 2.2) * (Math.random() < 0.5 ? -1 : 1);
          ctx.save();
          ctx.translate(CX, baseY);
          ctx.rotate(tiltBase);
          ctx.translate(-CX, -baseY);
          for (var i = 0; i < layers.length; i++) {
            var ly = baseY - i * LH - LH / 2;
            var squash = (i === layers.length - 1 && placedAnim > 0) ? 1 + placedAnim * 0.5 : 1;
            ctx.save();
            ctx.translate(CX + layers[i].off, ly + LH / 2);
            ctx.scale(1, 1 / squash);
            ctx.translate(-CX, -(ly + LH / 2));
            drawLayer(ctx, layers[i].type, CX, ly + LH / 2 - (squash - 1) * 4, 0);
            ctx.restore();
          }
          // top indicator / drop target
          var cy = catchY();
          if (!over) {
            ctx.save();
            ctx.globalAlpha = 0.5 + Math.sin(t * 6) * 0.2;
            ctx.strokeStyle = 'rgba(194,65,12,.55)';
            ctx.lineWidth = 3;
            ctx.setLineDash([8, 8]);
            ctx.beginPath(); ctx.moveTo(CX - CATCH_HALF, cy - LH); ctx.lineTo(CX - CATCH_HALF, cy + 16); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(CX + CATCH_HALF, cy - LH); ctx.lineTo(CX + CATCH_HALF, cy + 16); ctx.stroke();
            ctx.setLineDash([]);
            ctx.restore();
            U.text(ctx, '▼', CX, cy - 6, { size: 20, color: 'rgba(194,65,12,.7)' });
          }
          ctx.restore();

          // flying item
          if (item && !over) {
            var iy = cy + Math.sin(t * 5 + item.seed) * 5;
            // trail
            ctx.save();
            ctx.globalAlpha = 0.35;
            for (var tr = 1; tr <= 3; tr++) {
              U.fillRR(ctx, item.x - item.dir * (tr * 26 + 30) - 22, iy - 6, 44, 12, 6, '#FFD9B0');
            }
            ctx.restore();
            // shadow on stack
            var d = Math.abs(item.x - CX);
            ctx.save();
            ctx.globalAlpha = U.clamp(0.28 - d / 900, 0.05, 0.28);
            U.ellipse(ctx, item.x, iy + 34, 54, 12, '#7A4A20');
            ctx.restore();
            drawLayer(ctx, item.type, item.x, iy, 0);
            // catch window feedback
            if (d <= CATCH_HALF) {
              var hot = d <= 10;
              ctx.save();
              ctx.globalAlpha = hot ? 0.9 : 0.55;
              U.strokeRR(ctx, item.x - 58, iy - 24, 116, 48, 18, hot ? '#0B9E6E' : '#40C057', hot ? 4 : 3);
              ctx.restore();
              U.text(ctx, hot ? '지금!!' : '꽂아!', CX, cy - 62, { size: hot ? 26 : 20, color: hot ? '#0B9E6E' : '#2E8B4F', alpha: 0.7 + Math.sin(t * 12) * 0.25, stroke: '#FFFDF2', strokeW: 6 });
            }
          }

          ctx.restore();

          // top-left score chip
          U.fillRR(ctx, 18, 18, 156, 48, 24, 'rgba(255,255,255,.86)');
          U.strokeRR(ctx, 18, 18, 156, 48, 24, 'rgba(194,65,12,.3)', 2);
          U.text(ctx, '🍔 ' + layers.length + '층', 96, 43, { size: 23, color: '#9A3412' });

          // lives (3 burger balls)
          for (var lv = 0; lv < 3; lv++) {
            U.circle(ctx, 36 + lv * 28, 88, 11, lv < lives ? '#FF8A5B' : 'rgba(120,80,40,.18)');
            if (lv < lives) U.circle(ctx, 32 + lv * 28, 84, 4, 'rgba(255,255,255,.6)');
          }

          // sway gauge (right, compact vertical)
          var gx = 428, gy = 200, gw = 30, gh = 280;
          U.fillRR(ctx, gx - 5, gy - 5, gw + 10, gh + 10, 20, 'rgba(255,255,255,.78)');
          U.strokeRR(ctx, gx - 5, gy - 5, gw + 10, gh + 10, 20, 'rgba(194,65,12,.25)', 2);
          ctx.save();
          U.rr(ctx, gx, gy, gw, gh, 14);
          ctx.clip();
          ctx.fillStyle = 'rgba(255,220,180,.6)';
          ctx.fillRect(gx, gy, gw, gh);
          var sh = (sway / 100) * gh;
          var sg = ctx.createLinearGradient(0, gy + gh, 0, gy);
          sg.addColorStop(0, '#69DB7C'); sg.addColorStop(0.6, '#FFD43B'); sg.addColorStop(1, '#FF4D4D');
          ctx.fillStyle = sg;
          ctx.fillRect(gx + 5, gy + gh - sh, gw - 10, sh);
          ctx.restore();
          U.text(ctx, '흔들림', gx + gw / 2, gy - 24, { size: 15, color: '#9A3412' });
          if (sway >= 78 && !over) {
            var aa = 0.6 + Math.sin(t * 15) * 0.4;
            U.fillRR(ctx, gx - 36, gy - 62, 104, 28, 14, 'rgba(201,42,42,' + (0.7 + aa * 0.3) + ')');
            U.text(ctx, '⚠ 위태!', gx + 16, gy - 48, { size: 15, color: '#fff' });
          }

          // height tick marks on left
          ctx.save();
          for (var cm = 5; cm <= layers.length + 5; cm += 5) {
            var my = baseY - cm * LH;
            if (my < 60 || my > H - 20) continue;
            ctx.fillStyle = 'rgba(154,52,18,.35)';
            ctx.fillRect(14, my - 1, 26, 2);
            U.text(ctx, cm + '층', 50, my, { size: 11, color: 'rgba(154,52,18,.7)', align: 'left', weight: 800, font: '800 11px "Noto Sans KR", sans-serif' });
          }
          ctx.restore();

          if (hintT > 0 && !over) {
            var ha = Math.min(1, hintT) * (0.65 + Math.sin(t * 5) * 0.3);
            U.fillRR(ctx, 84, 668, 312, 42, 21, 'rgba(42,33,24,.76)');
            U.text(ctx, isTouch ? '재료가 꼬치 가운데일 때 탭!' : 'Space / 클릭으로 재료를 꽂아요!', 240, 690, { size: 14, color: '#FFF3DC', alpha: ha, weight: 800, font: '800 14px "Noto Sans KR", sans-serif' });
          }

          for (var p = 0; p < pops.length; p++) {
            var pp = pops[p];
            U.text(ctx, pp.text, pp.x, pp.y, { size: pp.size, color: pp.color, alpha: U.clamp(pp.life / pp.max * 1.4, 0, 1), stroke: '#FFFDF4', strokeW: 6 });
          }
          parts.draw(ctx);
        },

        down: function () { attemptCatch(); },
        move: function () {},
        up: function () {},
        cancel: function () {},
        blur: function () {},
        key: function (code, down, repeat) {
          if (code === 'Space' || code === 'Enter' || code === 'KeyW' || code === 'ArrowUp') {
            if (down && !repeat) attemptCatch();
            return true;
          }
          return false;
        },
        forceEnd: function () { end('테스트 종료', '완벽 착지 ' + perfects + '회'); },
        debug: function () { return { t: t, layers: layers.length, lives: lives, sway: sway, combo: combo, maxCombo: maxCombo, perfects: perfects, item: item ? { x: item.x, type: item.type } : null, catchY: catchY(), over: over }; },
        destroy: function () { parts.clear(); }
      };
    }
  });
})();
