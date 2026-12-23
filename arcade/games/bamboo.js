/* 🎋 흔들 대나무 오르기 — 좌·우 번갈아 탭! (PC: A / D, ← / →) */
(function () {
  'use strict';
  var W = 480, H = 720, U = QA.util, au = QA.audio, Particles = QA.Particles;
  var METER = 56; // px per meter

  var THUMB = '' +
  '<svg viewBox="0 0 400 250" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
    '<defs><linearGradient id="bbSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#C9EDFF"/><stop offset="1" stop-color="#F0FBE8"/></linearGradient></defs>' +
    '<rect width="400" height="250" fill="url(#bbSky)"/>' +
    '<circle cx="328" cy="54" r="36" fill="#FFE28A"/><circle cx="328" cy="54" r="48" fill="#FFE28A" opacity=".25"/>' +
    '<g fill="#fff" opacity=".9"><ellipse cx="78" cy="58" rx="36" ry="15"/><ellipse cx="108" cy="49" rx="25" ry="13"/><ellipse cx="252" cy="98" rx="27" ry="11"/><ellipse cx="276" cy="91" rx="17" ry="9"/></g>' +
    '<g opacity=".32" fill="#7BC98A"><rect x="58" y="-10" width="18" height="280" rx="9" transform="rotate(-4 67 130)"/><rect x="334" y="6" width="20" height="270" rx="10" transform="rotate(3 344 130)"/></g>' +
    '<g transform="rotate(-3 200 125)">' +
      '<rect x="178" y="-12" width="44" height="280" rx="18" fill="#55B25C"/>' +
      '<rect x="185" y="-12" width="13" height="280" rx="6" fill="#82D374" opacity=".75"/>' +
      '<g fill="#3B9750"><rect x="175" y="42" width="50" height="9" rx="4.5"/><rect x="175" y="118" width="50" height="9" rx="4.5"/><rect x="175" y="194" width="50" height="9" rx="4.5"/></g>' +
      '<g fill="#4CAF50"><ellipse cx="122" cy="82" rx="50" ry="13" transform="rotate(-24 122 82)"/><ellipse cx="280" cy="160" rx="52" ry="13" transform="rotate(24 280 160)"/><ellipse cx="278" cy="60" rx="42" ry="11" transform="rotate(-20 278 60)"/><ellipse cx="126" cy="214" rx="38" ry="10" transform="rotate(20 126 214)"/></g>' +
      '<g fill="#7FD584"><ellipse cx="106" cy="66" rx="26" ry="7" transform="rotate(-38 106 66)"/><ellipse cx="296" cy="176" rx="28" ry="7" transform="rotate(40 296 176)"/></g>' +
    '</g>' +
    '<g transform="translate(200 128)">' +
      '<ellipse cx="0" cy="52" rx="46" ry="8" fill="#2E6B3A" opacity=".18"/>' +
      '<circle cx="-35" cy="-46" r="13" fill="#2B2B2B"/><circle cx="35" cy="-46" r="13" fill="#2B2B2B"/>' +
      '<circle cx="0" cy="0" r="47" fill="#fff"/>' +
      '<ellipse cx="-17" cy="-9" rx="10.5" ry="12.5" fill="#2B2B2B"/><ellipse cx="17" cy="-9" rx="10.5" ry="12.5" fill="#2B2B2B"/>' +
      '<circle cx="-18" cy="-10" r="3.8" fill="#fff"/><circle cx="18" cy="-10" r="3.8" fill="#fff"/>' +
      '<ellipse cx="0" cy="9" rx="5.4" ry="3.8" fill="#2B2B2B"/>' +
      '<circle cx="-31" cy="13" r="6.5" fill="#FFB0B0" opacity=".85"/><circle cx="31" cy="13" r="6.5" fill="#FFB0B0" opacity=".85"/>' +
      '<path d="M-45 -4 q-22 -14 -12 -32" stroke="#2B2B2B" stroke-width="11" stroke-linecap="round" fill="none"/>' +
      '<path d="M45 -4 q22 -14 22 -32" stroke="#2B2B2B" stroke-width="11" stroke-linecap="round" fill="none"/>' +
    '</g>' +
    '<g fill="#8FD99A"><ellipse cx="58" cy="218" rx="15" ry="6" transform="rotate(30 58 218)"/><ellipse cx="352" cy="116" rx="13" ry="5.5" transform="rotate(-25 352 116)"/><ellipse cx="304" cy="226" rx="12" ry="5" transform="rotate(15 304 226)"/></g>' +
  '</svg>';

  QA.register({
    id: 'bamboo',
    title: '흔들 대나무 오르기',
    emoji: '🎋',
    subtitle: '엇박이면 스르륵 미끄러진다!',
    rule: '좌·우를 번갈아 탭해 흔들리는 대나무를 끝없이 올라가세요.',
    badges: ['👆 좌우 번갈아 탭', '⚡ 콤보'],
    hintPC: '<kbd>A</kbd> 왼손 · <kbd>D</kbd> 오른손 (또는 <kbd>←</kbd> <kbd>→</kbd>) — 번갈아!',
    hintTouch: '화면 왼쪽 = 왼손, 오른쪽 = 오른손 — 번갈아 탭!',
    scoreLabel: '높이',
    unit: 'm',
    rankOrder: 'desc',
    heat: 99,
    added: 2,
    accent: '#2E8B4F',
    accentSoft: '#E2F5DD',
    tint: '#F3FBEC',
    thumb: THUMB,
    create: function (api) {
      var isTouch = api.isTouch;
      var t = 0, over = false;
      var height = 0, camH = 0, lastSide = null, climbed = false;
      var combo = 0, maxCombo = 0, lastTapT = -10;
      var shake = 0, slipFlash = 0, armL = 0, armR = 0;
      var pops = [], parts = new Particles();
      var clouds = [{ x: 70, y: 90, s: 1.0 }, { x: 330, y: 170, s: 0.7 }, { x: 180, y: 250, s: 0.85 }, { x: 410, y: 40, s: 0.6 }, { x: 20, y: 330, s: 0.75 }];
      var flakes = [];

      function bendAt(h) {
        var k = Math.min(1, h * 0.45 + 0.12);
        return (Math.sin(h * 0.85 + t * 1.45) * 9 + Math.sin(t * 0.75) * 4.5) * k;
      }
      function sy(h) { return 600 - (h - camH) * METER; }
      function sx(h) { return 240 + bendAt(h); }

      function pop(x, y, text, color, size) {
        pops.push({ x: x, y: y, text: text, color: color || '#2A2118', life: 0.9, max: 0.9, size: size || 22 });
      }

      function end(headline, detail) {
        if (over) return;
        over = true;
        var nodes = Math.floor(height * 2 + 0.0001);
        api.gameOver({
          score: Math.round(height * 100) / 100,
          display: U.fmt1(height),
          unit: 'm',
          headline: headline || '여기까지!',
          detail: (detail ? detail + ' · ' : '') + '마디 ' + nodes + '개 · 최고 콤보 ' + maxCombo,
          emoji: '🎋'
        });
      }

      function tap(side) {
        if (over) return;
        if (t - lastTapT < 0.085 && lastSide !== null) return;
        var expect = lastSide === null ? side : (lastSide === 'L' ? 'R' : 'L');
        if (side === expect) {
          var interval = t - lastTapT;
          var isRhythm = lastSide !== null && interval <= 0.8;
          height += 0.5;
          climbed = true;
          if (isRhythm) { combo++; if (combo > maxCombo) maxCombo = combo; } else { combo = 0; }
          lastSide = side;
          if (side === 'L') armL = 0.18; else armR = 0.18;
          au.play(side === 'L' ? 'tapL' : 'tapR');
          parts.emit(sx(height), sy(height) + 26, { count: 4, colors: ['#A6E59B', '#57B45F', '#E2F8DB'], speed: [30, 95], angle: [-Math.PI * 0.92, -Math.PI * 0.08], life: [0.3, 0.6], size: [2, 4.5], gravity: 140 });
          if (isRhythm && combo > 0 && combo % 5 === 0) {
            au.play('streak');
            pop(sx(height) + 54, sy(height) - 44, combo >= 10 ? ('콤보 x' + combo + '!') : '찰지게!', '#F08C00', 24);
            parts.emit(sx(height), sy(height) - 10, { count: 8, colors: ['#FFD43B', '#FFA94D', '#FFF3BF'], speed: [70, 170], angle: [0, Math.PI * 2], life: [0.4, 0.8], size: [3, 6], gravity: 180, shape: 'star' });
          }
        } else {
          combo = 0;
          height = Math.max(0, height - 1.0);
          shake = 0.32;
          slipFlash = 0.55;
          au.play('slip');
          pop(sx(height), sy(height) - 44, '엇박! −1m', '#E8532F', 25);
          parts.emit(sx(height), sy(height) + 8, { count: 10, colors: ['#FFFFFF', '#C7EFC0', '#9AD8A0'], speed: [70, 190], angle: [0, Math.PI * 2], life: [0.3, 0.6], size: [2, 5], gravity: 320 });
          api.vibrate(35);
          if (height <= 0 && climbed) end('바닥까지 스르륵…', '엇박 조심!');
        }
        lastTapT = t;
        api.setScore(U.fmt1(height), 'm');
        api.setSub(lastSide ? ('다음: ' + (lastSide === 'L' ? '오른손 ▶' : '◀ 왼손') + (combo > 1 ? ' · 콤보 ' + combo : '')) : '시작!');
      }

      function leaf(ctx, x, y, ang, len, color) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.ellipse(len * 0.5, 0, len * 0.5, len * 0.2, 0, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.restore();
      }

      function drawCloud(ctx, cx, cy, s) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(s, s);
        ctx.fillStyle = 'rgba(255,255,255,.92)';
        ctx.beginPath();
        ctx.ellipse(0, 0, 42, 17, 0, 0, Math.PI * 2);
        ctx.ellipse(24, -8, 26, 14, 0, 0, Math.PI * 2);
        ctx.ellipse(-22, -5, 22, 12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      function drawBgStalk(ctx, baseX, w, color, phase, speed) {
        var hh = Math.floor(camH * speed / 1.4) * 1.4;
        var top = camH * speed + 16;
        for (; hh < top; hh += 1.4) {
          var y = 720 - (hh - camH * speed) * METER * 0.8;
          var x = baseX + Math.sin(hh * 0.9 + t * 0.7 + phase) * 6;
          ctx.fillStyle = color;
          ctx.fillRect(x - w / 2, y - 1.4 * METER * 0.8, w, 1.4 * METER * 0.8 - 3);
          ctx.fillStyle = 'rgba(255,255,255,.22)';
          ctx.fillRect(x - w / 2 + 2, y - 1.4 * METER * 0.8, w * 0.28, 1.4 * METER * 0.8 - 3);
        }
      }

      function drawBamboo(ctx) {
        var h0 = Math.max(0, camH - 3);
        var h1 = camH + 12.5;
        // side leaves & nodes
        var nodeStart = Math.floor(h0 * 2) / 2;
        for (var h = nodeStart; h <= h1 + 0.5; h += 0.5) {
          var y = sy(h);
          if (y < -80 || y > 760) continue;
          var x = sx(h);
          var idx = Math.round(h * 2);
          if (idx > 0 && idx % 3 === 0) {
            var dir = (idx / 3) % 2 === 0 ? 1 : -1;
            var sway = Math.sin(t * 2 + h) * 0.12;
            leaf(ctx, x + dir * 15, y - 4, dir > 0 ? (-0.35 + sway) : (Math.PI + 0.35 - sway), 44, '#4CAF50');
            leaf(ctx, x + dir * 15, y - 4, dir > 0 ? (0.28 + sway) : (Math.PI - 0.28 - sway), 36, '#6CC772');
          }
        }
        // main stalk: polyline
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        var first = true;
        for (var hh = h0; hh <= h1; hh += 0.2) {
          var yy = sy(hh), xx = sx(hh);
          if (first) { ctx.moveTo(xx, yy); first = false; } else ctx.lineTo(xx, yy);
        }
        ctx.strokeStyle = '#3E9B4F';
        ctx.lineWidth = 34;
        ctx.stroke();
        ctx.strokeStyle = '#58B55F';
        ctx.lineWidth = 28;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(134,214,122,.85)';
        ctx.lineWidth = 7;
        ctx.stroke();
        // node rings
        for (var hn = nodeStart; hn <= h1 + 0.5; hn += 0.5) {
          var yn = sy(hn);
          if (yn < -30 || yn > 730) continue;
          var xn = sx(hn);
          U.fillRR(ctx, xn - 19, yn - 4, 38, 8, 4, '#2F8441');
          U.fillRR(ctx, xn - 19, yn - 4, 38, 3, 1.5, '#7FD584');
        }
        ctx.restore();
      }

      function drawPanda(ctx) {
        var px = sx(height) + (shake > 0 ? Math.sin(t * 70) * 5 : 0);
        var py = sy(height) - 30 + Math.sin(t * 9) * (lastSide ? 1.6 : 0);
        // shadow on stalk
        ctx.save();
        ctx.globalAlpha = 0.18;
        ctx.beginPath();
        ctx.ellipse(px, sy(height) + 6, 26, 8, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#0A3A1A';
        ctx.fill();
        ctx.restore();
        ctx.save();
        ctx.translate(px, py);
        // legs
        U.circle(ctx, -16, 30, 9, '#2B2B2B');
        U.circle(ctx, 16, 30, 9, '#2B2B2B');
        // body
        U.circle(ctx, 0, 4, 29, '#FFFFFF');
        // ears
        U.circle(ctx, -25, -24, 9, '#2B2B2B');
        U.circle(ctx, 25, -24, 9, '#2B2B2B');
        U.circle(ctx, -25, -24, 4, '#4A4A4A');
        U.circle(ctx, 25, -24, 4, '#4A4A4A');
        // face
        U.circle(ctx, 0, -6, 25, '#FFFFFF');
        U.ellipse(ctx, -10, -9, 6.6, 8, '#2B2B2B');
        U.ellipse(ctx, 10, -9, 6.6, 8, '#2B2B2B');
        U.circle(ctx, -10.5, -9, 2.4, '#FFFFFF');
        U.circle(ctx, 10.5, -9, 2.4, '#FFFFFF');
        U.ellipse(ctx, 0, 3, 3.4, 2.4, '#2B2B2B');
        U.circle(ctx, -19, 5, 4, 'rgba(255,170,170,.85)');
        U.circle(ctx, 19, 5, 4, 'rgba(255,170,170,.85)');
        // arms
        var lExt = armL > 0 ? 12 + Math.sin((1 - armL / 0.18) * Math.PI) * 8 : 0;
        var rExt = armR > 0 ? 12 + Math.sin((1 - armR / 0.18) * Math.PI) * 8 : 0;
        ctx.strokeStyle = '#2B2B2B';
        ctx.lineWidth = 10;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-20, 0);
        ctx.quadraticCurveTo(-36 - lExt, 4, -40 - lExt, -16 - lExt * 0.7);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(20, 0);
        ctx.quadraticCurveTo(36 + rExt, 4, 40 + rExt, -16 - rExt * 0.7);
        ctx.stroke();
        ctx.restore();
      }

      function drawZones(ctx) {
        var expect = lastSide === null ? null : (lastSide === 'L' ? 'R' : 'L');
        var y = 646, h = 56, lw = 214;
        var pulse = 0.5 + Math.sin(t * 7) * 0.5;
        // left
        drawZone(ctx, 16, y, lw, h, 'L', expect === 'L');
        drawZone(ctx, W - 16 - lw, y, lw, h, 'R', expect === 'R');
        function drawZone(ctx2, x, yy, w, hh, side, active) {
          U.fillRR(ctx2, x, yy, w, hh, 20, active ? 'rgba(58,155,80,.96)' : 'rgba(255,255,255,.72)');
          if (active) {
            ctx2.save();
            ctx2.globalAlpha = 0.35 + pulse * 0.3;
            U.strokeRR(ctx2, x - 3, yy - 3, w + 6, hh + 6, 22, '#2E8B4F', 3);
            ctx2.restore();
          } else {
            U.strokeRR(ctx2, x, yy, w, hh, 20, 'rgba(62,155,79,.28)', 2);
          }
          var col = active ? '#FFFFFF' : '#5B6B54';
          var cx = x + w / 2;
          var label = side === 'L' ? '◀ 왼손' : '오른손 ▶';
          if (!isTouch) {
            var key = side === 'L' ? 'A' : 'D';
            var kx = cx - 56;
            U.fillRR(ctx2, kx - 19, yy + 13, 38, 30, 8, active ? 'rgba(255,255,255,.94)' : '#FFFFFF');
            U.strokeRR(ctx2, kx - 19, yy + 14.5, 38, 30, 8, active ? '#2E8B4F' : 'rgba(62,155,79,.4)', 2);
            U.text(ctx2, key, kx, yy + 29, { size: 17, color: active ? '#2E8B4F' : '#5B6B54', baseline: 'middle' });
            U.text(ctx2, label, cx + 22, yy + 29, { size: 21, color: col });
          } else {
            U.text(ctx2, label, cx, yy + 29, { size: 22, color: col });
          }
        }
      }

      return {
        update: function (dt) {
          t += dt;
          if (over) { parts.update(dt); return; }
          armL = Math.max(0, armL - dt);
          armR = Math.max(0, armR - dt);
          shake = Math.max(0, shake - dt);
          slipFlash = Math.max(0, slipFlash - dt);
          camH = U.damp(camH, Math.max(0, height - 3.3), 5, dt);

          if (climbed && lastSide !== null && t - lastTapT > 1.2) {
            var slide = Math.min(4.6, 1.3 + (t - lastTapT - 1.2) * 2.6);
            height = Math.max(0, height - slide * dt);
            api.setScore(U.fmt1(height), 'm');
            if (height <= 0) {
              end('손을 놓쳐 스르륵…', '빠르게 번갈아 탭!');
            } else if (Math.random() < dt * 14) {
              parts.emit(sx(height) + U.rand(-14, 14), sy(height) + 20, { count: 1, colors: ['#9BE08E', '#DFF7D6'], speed: [10, 40], angle: [-Math.PI * 0.8, -Math.PI * 0.2], life: [0.3, 0.5], size: [2, 4], gravity: 60 });
            }
          }
          // floating leaves
          if (Math.random() < dt * 1.4) {
            flakes.push({ x: U.rand(-20, W + 20), y: -10, vx: U.rand(-18, 18), vy: U.rand(24, 52), rot: U.rand(0, 6), vr: U.rand(-2, 2), s: U.rand(8, 15), col: U.pick(['#7FD584', '#A8E6A0', '#FFE38A']) });
          }
          for (var i = flakes.length - 1; i >= 0; i--) {
            var f = flakes[i];
            f.x += (f.vx + Math.sin(t * 2 + f.rot) * 22) * dt;
            f.y += f.vy * dt;
            f.rot += f.vr * dt;
            if (f.y > H + 20) flakes.splice(i, 1);
          }
          for (var j = pops.length - 1; j >= 0; j--) {
            var p = pops[j];
            p.life -= dt;
            p.y -= 42 * dt;
            if (p.life <= 0) pops.splice(j, 1);
          }
          parts.update(dt);
        },

        draw: function (ctx) {
          // sky
          var sky = ctx.createLinearGradient(0, 0, 0, H);
          sky.addColorStop(0, '#BCE7FF');
          sky.addColorStop(0.55, '#E3F7F0');
          sky.addColorStop(1, '#F4FBE4');
          ctx.fillStyle = sky;
          ctx.fillRect(0, 0, W, H);
          // sun
          ctx.save();
          ctx.globalAlpha = 0.9;
          U.circle(ctx, 372, 92, 54, 'rgba(255,236,160,.45)');
          U.circle(ctx, 372, 92, 36, '#FFE07A');
          ctx.restore();
          // clouds
          for (var c = 0; c < clouds.length; c++) {
            var cl = clouds[c];
            var cy = ((cl.y - camH * METER * 0.1) % 780 + 780) % 780 - 30;
            drawCloud(ctx, ((cl.x + t * 6 * cl.s) % 520 + 520) % 520 - 40, cy, cl.s);
          }
          // hills
          var hillOff = (camH * METER * 0.14) % 400;
          ctx.save();
          ctx.fillStyle = '#CDEFD2';
          for (var hi = 0; hi < 4; hi++) {
            ctx.beginPath();
            ctx.ellipse(60 + hi * 190, 700 + hillOff * 0.4, 170, 120, 0, Math.PI, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = '#B7E6BF';
          for (var hj = 0; hj < 4; hj++) {
            ctx.beginPath();
            ctx.ellipse(160 + hj * 190, 740 + hillOff * 0.4, 180, 130, 0, Math.PI, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
          // background stalks
          drawBgStalk(ctx, 64, 20, 'rgba(104,190,116,.42)', 0.4, 0.55);
          drawBgStalk(ctx, 118, 14, 'rgba(126,206,134,.34)', 1.8, 0.45);
          drawBgStalk(ctx, 382, 22, 'rgba(104,190,116,.4)', 2.6, 0.6);
          drawBgStalk(ctx, 432, 13, 'rgba(126,206,134,.32)', 3.3, 0.42);

          // ground at height 0
          var gy = sy(0);
          if (gy < H + 60) {
            ctx.fillStyle = '#9ADBA2';
            ctx.beginPath();
            ctx.ellipse(240, gy + 44, 420, 70, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#B9EBBE';
            ctx.beginPath();
            ctx.ellipse(240, gy + 62, 420, 60, 0, 0, Math.PI * 2);
            ctx.fill();
          }

          drawBamboo(ctx);

          // height markers
          var markStart = Math.floor(camH) + 1;
          for (var m = markStart; m <= camH + 10; m++) {
            if (m % 2 !== 0) continue;
            var my = sy(m);
            if (my < 40 || my > 600) continue;
            U.fillRR(ctx, 18, my - 1, 46, 2, 1, 'rgba(46,139,79,.28)');
            U.text(ctx, m + 'm', 70, my, { size: 12, color: 'rgba(46,139,79,.75)', align: 'left', font: '800 12px "Noto Sans KR", sans-serif', weight: 800 });
          }

          drawPanda(ctx);

          // slip red vignette
          if (slipFlash > 0) {
            ctx.save();
            ctx.globalAlpha = slipFlash * 0.55;
            var vg = ctx.createRadialGradient(W / 2, H / 2, 120, W / 2, H / 2, 420);
            vg.addColorStop(0, 'rgba(232,83,47,0)');
            vg.addColorStop(1, 'rgba(232,83,47,.8)');
            ctx.fillStyle = vg;
            ctx.fillRect(0, 0, W, H);
            ctx.restore();
          }

          // falling leaves
          for (var k = 0; k < flakes.length; k++) {
            var f = flakes[k];
            ctx.save();
            ctx.translate(f.x, f.y);
            ctx.rotate(f.rot);
            ctx.beginPath();
            ctx.ellipse(0, 0, f.s, f.s * 0.4, 0, 0, Math.PI * 2);
            ctx.fillStyle = f.col;
            ctx.fill();
            ctx.restore();
          }

          // combo badge
          if (combo >= 3 && !over) {
            U.fillRR(ctx, 16, 18, 112, 38, 19, 'rgba(42,33,24,.78)');
            U.text(ctx, '🔥 x' + combo, 72, 38, { size: 19, color: '#FFD43B' });
          }

          // wait-for-start hint
          if (!climbed && !over) {
            var a = 0.55 + Math.sin(t * 4) * 0.35;
            U.text(ctx, isTouch ? '왼손 → 오른손 번갈아 탭!' : 'A, D 번갈아 눌러 올라가기!', W / 2, 520, { size: 19, color: '#1F5E33', alpha: a });
            U.text(ctx, '멈추면 미끄러져요', W / 2, 548, { size: 14, color: '#3E8B56', alpha: a * 0.9, weight: 800, font: '800 14px "Noto Sans KR", sans-serif' });
          }

          // pops
          for (var p = 0; p < pops.length; p++) {
            var pp = pops[p];
            U.text(ctx, pp.text, pp.x, pp.y, { size: pp.size, color: pp.color, alpha: U.clamp(pp.life / pp.max * 1.4, 0, 1), stroke: '#FFFFFF', strokeW: 5 });
          }

          parts.draw(ctx);
          drawZones(ctx);
        },

        down: function (x, y) { tap(x < W / 2 ? 'L' : 'R'); },
        move: function () {},
        up: function () {},
        key: function (code, down) {
          if (!down) return true;
          if (code === 'KeyA' || code === 'ArrowLeft') tap('L');
          else if (code === 'KeyD' || code === 'ArrowRight') tap('R');
          return true;
        },
        forceEnd: function () { end('테스트 종료'); },
        debug: function () { return { t: t, height: height, camH: camH, lastSide: lastSide, combo: combo, maxCombo: maxCombo, over: over, score: Math.round(height * 100) / 100, pops: pops.length }; },
        destroy: function () { parts.clear(); }
      };
    }
  });
})();
