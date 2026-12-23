/* 🧀 치즈스틱 끝장 늘이기 — 텐션 게이지를 보며 안 끊어지게 최대한 길게! (PC: W/↑/Space 또는 마우스 길게) */
(function () {
  'use strict';
  var W = 480, H = 720, U = QA.util, au = QA.audio, Particles = QA.Particles;

  var THUMB = '' +
  '<svg viewBox="0 0 400 250" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
    '<defs><linearGradient id="chBg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF8DC"/><stop offset="1" stop-color="#FFE9A8"/></linearGradient>' +
    '<linearGradient id="chStick" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#FFE27A"/><stop offset=".5" stop-color="#FFC93C"/><stop offset="1" stop-color="#F2A900"/></linearGradient></defs>' +
    '<rect width="400" height="250" fill="url(#chBg)"/>' +
    '<g fill="#fff" opacity=".4"><circle cx="60" cy="48" r="34"/><circle cx="338" cy="200" r="44"/><circle cx="300" cy="40" r="18"/></g>' +
    '<g transform="translate(200 30)"><rect x="-82" y="-24" width="164" height="52" rx="26" fill="#D9953F"/><rect x="-72" y="-16" width="144" height="22" rx="11" fill="#F2B65E"/><g fill="#FBE3A8"><circle cx="-48" cy="0" r="4"/><circle cx="-12" cy="8" r="3.4"/><circle cx="28" cy="-2" r="4"/><circle cx="56" cy="8" r="3"/></g></g>' +
    '<g stroke="url(#chStick)" fill="none" stroke-linecap="round">' +
      '<path d="M164 74 Q150 120 160 160 T150 204" stroke-width="17"/>' +
      '<path d="M182 74 Q200 118 184 162 T190 204" stroke-width="13" opacity=".85"/>' +
      '<path d="M204 74 Q214 116 204 160 T214 204" stroke-width="16"/>' +
      '<path d="M226 74 Q238 118 226 162 T236 204" stroke-width="12" opacity=".85"/>' +
      '<path d="M244 74 Q258 120 244 160 T250 204" stroke-width="15"/>' +
    '</g>' +
    '<g transform="translate(200 224)"><rect x="-82" y="-22" width="164" height="48" rx="24" fill="#D9953F"/><rect x="-72" y="-14" width="144" height="20" rx="10" fill="#F2B65E"/><g fill="#FBE3A8"><circle cx="-44" cy="4" r="3.6"/><circle cx="4" cy="0" r="4"/><circle cx="46" cy="6" r="3.2"/></g></g>' +
    '<g transform="translate(330 70)"><rect x="-13" y="0" width="26" height="150" rx="13" fill="#fff" opacity=".85"/><rect x="-13" y="90" width="26" height="60" rx="13" fill="#FFC93C"/><rect x="-13" y="40" width="26" height="50" rx="13" fill="#FFD43B" opacity=".9"/><rect x="-13" y="0" width="26" height="40" rx="13" fill="#FF6B4A"/><circle cx="0" cy="104" r="7" fill="#fff"/></g>' +
    '<g fill="#FFC93C"><circle cx="64" cy="150" r="7"/><circle cx="86" cy="186" r="5"/><circle cx="52" cy="196" r="4"/></g>' +
    '<text x="66" y="88" font-family="Jua,sans-serif" font-size="26" fill="#B87400" transform="rotate(-8 66 88)">쭈욱~</text>' +
  '</svg>';

  QA.register({
    id: 'cheese',
    title: '치즈스틱 끝장 늘이기',
    emoji: '🧀',
    subtitle: '텐션 100%면 뚝! 쫄깃함의 한계까지',
    rule: '누르고 있으면 늘어나요. 텐션 게이지가 100%에 닿으면 끊어져요! 적당히 놓아서 식히세요.',
    badges: ['길게 누르기', '🌡 텐션 조절'],
    hintPC: '<kbd>W</kbd>/<kbd>↑</kbd>/<kbd>Space</kbd> 또는 마우스 길게 누르기 — 위험하면 놓아서 식히기!',
    hintTouch: '화면을 길게 누르면 늘어나요 — 텐션이 높으면 손을 떼서 식히세요!',
    scoreLabel: '길이',
    unit: 'cm',
    rankOrder: 'desc',
    heat: 91,
    added: 5,
    accent: '#C68A00',
    accentSoft: '#FFF3C4',
    tint: '#FFFBE6',
    thumb: THUMB,
    create: function (api) {
      var isTouch = api.isTouch;
      var t = 0, over = false;
      var length = 0, tension = 0, holding = false, lastHoldT = 0;
      var shake = 0, warnT = 0, popT = 0, snapFlash = 0;
      var parts = new Particles(), pops = [];
      var hintT = 5;

      function end(headline, detail, emoji) {
        if (over) return;
        over = true;
        api.gameOver({
          score: Math.round(length * 100) / 100,
          display: U.fmt1(length),
          unit: 'cm',
          headline: headline,
          detail: detail,
          emoji: emoji || '🧀'
        });
      }

      function snap() {
        if (over) return;
        tension = 100; holding = false; shake = 0.55; snapFlash = 0.4;
        au.play('snap');
        api.vibrate(60);
        parts.emit(240, 360, { count: 26, colors: ['#FFD43B', '#FFE58A', '#F2A900', '#FFF3BF'], speed: [80, 340], angle: [0, Math.PI * 2], life: [0.4, 0.9], size: [3, 8], gravity: 520, shape: 'rect' });
        parts.emit(240, 180, { count: 12, colors: ['#F2B65E', '#D9953F', '#FBE3A8'], speed: [60, 220], angle: [-Math.PI * 0.8, -Math.PI * 0.2], life: [0.4, 0.8], size: [3, 7], gravity: 460 });
        end('으아, 끊어졌다!', '텐션 100% 스냅 · ' + U.fmt1(length) + 'cm까지 늘어났어요');
      }

      function setHud() {
        api.setScore(U.fmt1(length), 'cm');
        var st = tension >= 85 ? ' · ⚠ 위험!' : (holding ? ' · 쭈-욱' : ' · 식는 중');
        api.setSub('텐션 ' + Math.round(tension) + '%' + st);
        api.setProgress(tension / 100);
      }
      setHud();

      function drawHand(ctx, x, y, flip) {
        ctx.save();
        ctx.translate(x, y);
        if (flip) ctx.scale(1, -1);
        U.fillRR(ctx, -56, -6, 112, 44, 20, '#FFD9B8');
        U.strokeRR(ctx, -56, -6, 112, 44, 20, '#E8B48E', 3);
        for (var i = 0; i < 3; i++) U.fillRR(ctx, -40 + i * 28, 2, 22, 20, 9, '#FFE7D2');
        U.fillRR(ctx, 44, 4, 26, 26, 12, '#FFD9B8');
        ctx.restore();
      }

      function drawStrands(ctx, topY, botY) {
        var dist = Math.max(20, botY - topY);
        var tensionK = tension / 100;
        var wob = (2.5 + tensionK * 9) * Math.min(1, dist / 260);
        var xs = [-30, -15, 0, 15, 30];
        var ws = [15, 11, 17, 11, 15];
        ctx.save();
        ctx.lineCap = 'round';
        for (var i = 0; i < xs.length; i++) {
          var x0 = 240 + xs[i];
          var phase = t * (5 + tensionK * 9) + i * 1.3;
          var cx1 = x0 + Math.sin(phase) * wob;
          var cx2 = x0 + Math.sin(phase + 1.7) * wob * 0.8;
          ctx.beginPath();
          ctx.moveTo(x0, topY);
          ctx.bezierCurveTo(cx1, topY + dist * 0.33, cx2, topY + dist * 0.66, 240 + xs[i] * 0.8, botY);
          ctx.strokeStyle = '#E8A200';
          ctx.lineWidth = ws[i] + 4;
          ctx.stroke();
          ctx.strokeStyle = '#FFC93C';
          ctx.lineWidth = ws[i];
          ctx.stroke();
          ctx.strokeStyle = 'rgba(255,240,170,.85)';
          ctx.lineWidth = Math.max(2, ws[i] * 0.28);
          ctx.stroke();
        }
        // stretchy holes
        for (var h = 0; h < 3; h++) {
          var hy = topY + dist * (0.3 + h * 0.2);
          var hx = 240 + Math.sin(t * 4 + h * 2) * wob * 0.7;
          ctx.globalAlpha = 0.55;
          U.ellipse(ctx, hx, hy, 5 + tensionK * 4, 9, '#FFF3BF');
          ctx.globalAlpha = 1;
        }
        ctx.restore();
      }

      function drawMeter(ctx) {
        var x = 420, y = 150, w = 30, h = 380;
        U.fillRR(ctx, x - 4, y - 4, w + 8, h + 8, 19, 'rgba(255,255,255,.72)');
        U.strokeRR(ctx, x - 4, y - 4, w + 8, h + 8, 19, 'rgba(184,116,0,.25)', 2);
        // zones
        var zones = [[0, 60, '#69DB7C'], [60, 85, '#FFD43B'], [85, 100, '#FF6B5B']];
        ctx.save();
        U.rr(ctx, x, y, w, h, 15);
        ctx.clip();
        ctx.fillStyle = 'rgba(255,255,255,.6)';
        ctx.fillRect(x, y, w, h);
        for (var z = 0; z < zones.length; z++) {
          var zy0 = y + h - (zones[z][1] / 100) * h;
          var zy1 = y + h - (zones[z][0] / 100) * h;
          ctx.fillStyle = zones[z][2];
          ctx.globalAlpha = 0.28 + (tension / 100) * 0.1;
          ctx.fillRect(x, zy0, w, zy1 - zy0);
        }
        ctx.globalAlpha = 1;
        // fill
        var fh = (tension / 100) * h;
        var grad = ctx.createLinearGradient(0, y + h, 0, y);
        grad.addColorStop(0, '#69DB7C');
        grad.addColorStop(0.65, '#FFD43B');
        grad.addColorStop(1, '#FF4D4D');
        ctx.fillStyle = grad;
        ctx.fillRect(x + 6, y + h - fh, w - 12, fh);
        ctx.restore();
        // tick marks
        for (var k = 0; k <= 10; k++) {
          var ty = y + h - (k / 10) * h;
          ctx.fillStyle = 'rgba(184,116,0,.4)';
          ctx.fillRect(x - 12, ty - 1, 7, 2);
        }
        // needle
        var ny = y + h - fh;
        U.fillRR(ctx, x - 8, ny - 4, w + 16, 8, 4, '#2A2118');
        U.circle(ctx, x + w / 2, ny, 6, '#FFFFFF');
        U.circle(ctx, x + w / 2, ny, 3.5, '#2A2118');
        // labels
        U.text(ctx, '텐션', x + w / 2, y - 22, { size: 17, color: '#8B5A1E' });
        U.text(ctx, '100', x + w / 2, y - 46, { size: 13, color: '#C92A2A', weight: 900, font: '900 13px "Noto Sans KR", sans-serif' });
        if (tension >= 85 && !over) {
          var a = 0.6 + Math.sin(t * 16) * 0.4;
          U.fillRR(ctx, x - 48, y - 82, 92, 28, 14, 'rgba(201,42,42,' + (0.75 + a * 0.25) + ')');
          U.text(ctx, '⚠ 위험!', x - 2, y - 68, { size: 15, color: '#fff' });
        }
      }

      return {
        update: function (dt) {
          t += dt;
          hintT = Math.max(0, hintT - dt);
          shake = Math.max(0, shake - dt);
          snapFlash = Math.max(0, snapFlash - dt);
          parts.update(dt);
          for (var p = pops.length - 1; p >= 0; p--) { pops[p].life -= dt; pops[p].y -= 46 * dt; if (pops[p].life <= 0) pops.splice(p, 1); }
          if (over) return;

          if (holding) {
            lastHoldT = t;
            var rise = 24 * (1 + length / 70);
            tension = Math.min(100, tension + rise * dt);
            if (tension >= 100) { snap(); return; }
            var k = U.clamp((tension - 25) / 70, 0, 1);
            length += (0.5 + 8 * Math.pow(k, 1.6)) * dt;
            if (tension >= 85) {
              warnT -= dt;
              if (warnT <= 0) { warnT = 0.26; au.play('warn'); }
            } else warnT = 0;
            popT -= dt;
            if (popT <= 0) {
              popT = U.rand(0.7, 1.1);
              pops.push({ x: 240 + U.rand(-90, 90), y: 250 + U.rand(0, 180), text: U.pick(['쭈욱~', '쫄깃!', '늘어난다…', '쭈-욱']), color: '#B87400', life: 0.8, max: 0.8, size: U.rand(17, 23) });
            }
          } else {
            tension = Math.max(0, tension - 26 * dt);
            warnT = 0;
            if (t - lastHoldT > 4.0 && t > 4.6) {
              end('치즈가 굳어버렸어요…', '손을 너무 오래 놓았어요 · ' + U.fmt1(length) + 'cm', '🧀');
              return;
            }
          }
          setHud();
        },

        draw: function (ctx) {
          // bg
          var bg = ctx.createLinearGradient(0, 0, 0, H);
          bg.addColorStop(0, '#FFF9E0');
          bg.addColorStop(1, '#FFE8A0');
          ctx.fillStyle = bg;
          ctx.fillRect(0, 0, W, H);
          // sun rays
          ctx.save();
          ctx.translate(240, 360);
          ctx.globalAlpha = 0.35;
          for (var i = 0; i < 10; i++) {
            ctx.rotate((Math.PI * 2) / 10 + Math.sin(t * 0.2) * 0.002);
            ctx.fillStyle = i % 2 ? 'rgba(255,255,255,.8)' : 'rgba(255,226,130,.7)';
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(520, -70);
            ctx.lineTo(520, 70);
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();
          ctx.save();
          if (shake > 0) ctx.translate(Math.sin(t * 80) * 6 * (shake / 0.55), Math.cos(t * 66) * 4 * (shake / 0.55));
          var visLen = Math.min(392, 14 + length * 5.1);
          var topY = 118, botY = topY + visLen + 44;
          drawStrands(ctx, topY + 20, botY - 2);
          // top fried half + hand
          drawHand(ctx, 240, topY - 66, false);
          U.fillRR(ctx, 240 - 86, topY - 34, 172, 58, 28, '#D9953F');
          U.fillRR(ctx, 240 - 76, topY - 26, 152, 26, 13, '#F2B65E');
          var crumbX = [-52, -22, 14, 46, 64];
          for (var c = 0; c < crumbX.length; c++) U.circle(ctx, 240 + crumbX[c], topY - 8 + (c % 2) * 8, 4, '#FBE3A8');
          // bottom fried half + hand
          drawHand(ctx, 240, botY + 34, true);
          U.fillRR(ctx, 240 - 86, botY - 22, 172, 56, 26, '#D9953F');
          U.fillRR(ctx, 240 - 76, botY - 14, 152, 24, 12, '#F2B65E');
          for (var c2 = 0; c2 < crumbX.length; c2++) U.circle(ctx, 240 + crumbX[c2], botY + 8 + (c2 % 2) * 6, 4, '#FBE3A8');
          ctx.restore();

          // length ruler on left
          ctx.save();
          U.fillRR(ctx, 20, 150, 64, 380, 20, 'rgba(255,255,255,.66)');
          U.strokeRR(ctx, 20, 150, 64, 380, 20, 'rgba(184,116,0,.22)', 2);
          for (var cm = 0; cm <= 80; cm += 10) {
            var ry = 530 - cm * 5.1;
            if (ry < 150) break;
            ctx.fillStyle = 'rgba(139,90,30,.5)';
            ctx.fillRect(74, ry - 1, cm % 20 === 0 ? 14 : 8, 2);
            if (cm % 20 === 0) U.text(ctx, cm + '', 40, ry, { size: 11, color: 'rgba(139,90,30,.75)', weight: 800, font: '800 11px "Noto Sans KR", sans-serif' });
          }
          ctx.restore();

          drawMeter(ctx);

          // big length readout
          U.fillRR(ctx, 104, 22, 156, 44, 22, 'rgba(255,255,255,.85)');
          U.strokeRR(ctx, 104, 22, 156, 44, 22, 'rgba(184,116,0,.3)', 2);
          U.text(ctx, '🧀 ' + U.fmt1(length) + ' cm', 182, 45, { size: 23, color: '#8B5A1E' });

          if (hintT > 0 && !over && tension < 5) {
            var a = Math.min(1, hintT) * (0.65 + Math.sin(t * 5) * 0.3);
            U.fillRR(ctx, 92, 640, 296, 46, 23, 'rgba(42,33,24,.78)');
            U.text(ctx, isTouch ? '길게 눌러 늘리기 · 100%면 뚝!' : 'W/↑/Space·마우스 길게 눌러 늘리기!', 240, 663, { size: 14, color: '#FFF6DA', alpha: a, weight: 800, font: '800 14px "Noto Sans KR", sans-serif' });
          }

          for (var p = 0; p < pops.length; p++) {
            var pp = pops[p];
            U.text(ctx, pp.text, pp.x, pp.y, { size: pp.size, color: pp.color, alpha: U.clamp(pp.life / pp.max * 1.4, 0, 1), stroke: '#FFFDF2', strokeW: 5 });
          }
          parts.draw(ctx);

          if (snapFlash > 0) {
            ctx.save();
            ctx.globalAlpha = snapFlash * 0.6;
            ctx.fillStyle = '#FFF3BF';
            ctx.fillRect(0, 0, W, H);
            ctx.restore();
          }
        },

        down: function () { if (over) return; holding = true; lastHoldT = t; },
        move: function () {},
        up: function () { holding = false; },
        cancel: function () { holding = false; },
        blur: function () { holding = false; },
        key: function (code, down, repeat) {
          if (code === 'Space' || code === 'KeyW' || code === 'ArrowUp') {
            if (down) { if (!repeat) { holding = true; lastHoldT = t; } } else holding = false;
            return true;
          }
          return false;
        },
        forceEnd: function () { snap(); },
        debug: function () { return { t: t, length: length, tension: tension, holding: holding, over: over }; },
        destroy: function () { parts.clear(); }
      };
    }
  });
})();
