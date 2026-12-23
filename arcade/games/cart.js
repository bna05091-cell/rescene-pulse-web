/* 🛒 폭주 쇼핑카트 — 3D 마트 진열대 사이를 누르고 가속 + 좌우 드래그로 질주!
   (PC: W/↑/Space 누르고 가속 + A/D/←/→ 좌우 · 모바일: 누르고 가속 + 좌우 드래그) */
(function () {
  'use strict';
  var W = 480, H = 720, U = QA.util, au = QA.audio, Particles = QA.Particles;
  var DURATION = 20;
  var PX_PER_M = 48; // 48px = 1m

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
    rule: '누르면 가속! 좌우로 꺾어 진열대를 피하고 코인을 모으세요. (20초)',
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
    three3d: true,
    create: function (api) {
      var isTouch = api.isTouch;
      var stage = (QA.three && window.THREE) ? QA.three.createStage({ fov: 56, near: 0.1, far: 95, shadows: true }) : null;
      if (!stage) return QA.three.fallback(api, '🛒');
      var T = window.THREE, th = QA.three, S = stage.scene, camera = stage.camera;

      var t = 0, animT = 0, lastDraw = 0, over = false, disposed = false;
      var timeLeft = DURATION, dist = 0, coins = 0, hearts = 3, points = 0;
      var speed = 190, cartX = 240, targetX = 240;
      var ptrDown = false, ptrId = null, dragOff = 0, keyHold = false, keyLeft = false, keyRight = false;
      var invuln = 0, shake = 0, spawnGap = 0, nextSpawn = 90;
      var objs = [], pops = [], parts = new Particles();
      var hintT = 2.6, camFov = 56, camX = 0;

      function wx(px) { return -(px - 240) / PX_PER_M; }

      /* ---------------- scene ---------------- */
      S.background = new T.Color(0xfff0d2);
      S.fog = new T.Fog(0xfff0d2, 28, 52);

      S.add(new T.HemisphereLight(0xfffaf0, 0xc9a67a, 1.05));
      var sunLight = new T.DirectionalLight(0xfff2d6, 1.75);
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.set(1024, 1024);
      sunLight.shadow.camera.near = 1; sunLight.shadow.camera.far = 28;
      sunLight.shadow.camera.left = -7; sunLight.shadow.camera.right = 7;
      sunLight.shadow.camera.top = 8; sunLight.shadow.camera.bottom = -7;
      sunLight.shadow.bias = -0.0016;
      S.add(sunLight); S.add(sunLight.target);

      var disposables = [];
      function keep(x) { disposables.push(x); return x; }
      var matCache = {};
      function matOf(hex) { if (!matCache[hex]) matCache[hex] = keep(th.lambert(hex)); return matCache[hex]; }

      // floor checker texture (2m × 2m per texture, 1m tiles)
      var floorTex = keep(th.canvasTex(256, 256, function (g) {
        g.fillStyle = '#fff4e0'; g.fillRect(0, 0, 256, 256);
        g.fillStyle = '#ffe9c9'; g.fillRect(0, 0, 128, 128); g.fillRect(128, 128, 128, 128);
        g.fillStyle = '#fff8ec'; g.fillRect(128, 0, 128, 128); g.fillRect(0, 128, 128, 128);
        g.strokeStyle = 'rgba(214,170,110,.35)'; g.lineWidth = 3;
        g.strokeRect(1.5, 1.5, 253, 253);
        g.beginPath(); g.moveTo(128, 0); g.lineTo(128, 256); g.moveTo(0, 128); g.lineTo(256, 128); g.stroke();
      }));
      floorTex.wrapS = floorTex.wrapT = T.RepeatWrapping;
      floorTex.repeat.set(13 / 2, 46 / 2);
      var floor = th.mesh(new T.PlaneGeometry(13, 46), new T.MeshLambertMaterial({ map: floorTex, color: 0xffffff }), false, true);
      floor.rotation.x = -Math.PI / 2;
      S.add(floor);

      // shelf product texture
      var shelfTex = keep(th.canvasTex(256, 256, function (g) {
        g.fillStyle = '#e7b26a'; g.fillRect(0, 0, 256, 256);
        g.fillStyle = '#f6d391'; g.fillRect(0, 0, 256, 256);
        var cols = ['#FF9F6B', '#7CC6FF', '#95DB9C', '#FF8FB1', '#FFD24A', '#B197FC'];
        for (var row = 0; row < 3; row++) {
          var ry = 14 + row * 82;
          g.fillStyle = '#b9782f'; g.fillRect(0, ry + 66, 256, 12);
          g.fillStyle = '#e7b26a'; g.fillRect(0, ry + 72, 256, 8);
          for (var i = 0; i < 8; i++) {
            g.fillStyle = cols[(i + row * 2) % cols.length];
            var bh = 42 + ((i * 7 + row * 5) % 16);
            g.fillRect(8 + i * 31, ry + 66 - bh, 22, bh);
            g.fillStyle = 'rgba(255,255,255,.35)';
            g.fillRect(11 + i * 31, ry + 66 - bh + 6, 6, bh - 14);
          }
        }
      }));
      shelfTex.wrapS = T.RepeatWrapping; shelfTex.repeat.set(3, 1);
      var shelfFaceMat = keep(new T.MeshLambertMaterial({ map: shelfTex, color: 0xffffff }));
      var shelfWoodMat = keep(th.lambert(0xd9a45a, { flat: false }));
      var shelfMatArrL = [shelfFaceMat, shelfWoodMat, shelfWoodMat, shelfWoodMat, shelfWoodMat, shelfWoodMat]; // +x face (inner) for left shelf
      var shelfMatArrR = [shelfWoodMat, shelfFaceMat, shelfWoodMat, shelfWoodMat, shelfWoodMat, shelfWoodMat]; // -x face (inner) for right shelf
      var gShelfUnit = keep(new T.BoxGeometry(1.4, 2.5, 6));
      var gShelfRim = keep(new T.BoxGeometry(1.5, 0.12, 6.04));
      var shelfUnits = [];
      for (var su = 0; su < 7; su++) {
        [-1, 1].forEach(function (side) {
          var unit = new T.Group();
          var body = th.mesh(gShelfUnit, side < 0 ? shelfMatArrL : shelfMatArrR, false, false);
          body.position.y = 1.25; unit.add(body);
          var rim = th.mesh(gShelfRim, shelfWoodMat, false, false);
          rim.position.y = 2.55; unit.add(rim);
          unit.position.x = side * 6.7;
          S.add(unit);
          shelfUnits.push({ g: unit, side: side, k: su });
        });
      }

      // ceiling light strips
      var matLight = keep(th.basic(0xfffbe8));
      var gCeilLight = keep(new T.BoxGeometry(2.4, 0.06, 0.42));
      var ceilLights = [];
      for (var cl = 0; cl < 9; cl++) {
        var lm = th.mesh(gCeilLight, matLight, false, false);
        lm.position.y = 4.35; S.add(lm); ceilLights.push(lm);
      }

      /* ---------------- cart ---------------- */
      var cart = new T.Group();
      var matBasket = keep(new T.MeshLambertMaterial({ color: 0xff6b4a, flatShading: true, side: T.DoubleSide }));
      var matBasketDark = keep(th.lambert(0xd94a2a));
      var matHandle = keep(th.lambert(0x3a2f26));
      var gBasket = keep(new T.CylinderGeometry(0.66, 0.5, 0.62, 4, 1, true));
      var gRim = keep(new T.CylinderGeometry(0.7, 0.7, 0.07, 4, 1, true));
      var gCartBottom = keep(new T.BoxGeometry(0.98, 0.06, 0.98));
      var gBar = keep(new T.CylinderGeometry(0.04, 0.04, 1.0, 8));
      var gWheelC = keep(new T.CylinderGeometry(0.13, 0.13, 0.1, 12));

      var basket = th.mesh(gBasket, matBasket, true, false);
      basket.position.y = 0.58; basket.rotation.y = Math.PI / 4; cart.add(basket);
      var rimC = th.mesh(gRim, matBasketDark, false, false);
      rimC.position.y = 0.9; rimC.rotation.y = Math.PI / 4; cart.add(rimC);
      var bottomC = th.mesh(gCartBottom, matBasket, true, false);
      bottomC.position.y = 0.28; cart.add(bottomC);
      // back grid bars (facing the camera)
      for (var gb = -1; gb <= 1; gb++) {
        var barV = th.mesh(new T.BoxGeometry(0.035, 0.56, 0.035), matBasketDark, false, false);
        barV.position.set(gb * 0.24, 0.58, -0.47); cart.add(barV);
      }
      for (var gh2 = 0; gh2 < 2; gh2++) {
        var barH = th.mesh(new T.BoxGeometry(0.86, 0.035, 0.035), matBasketDark, false, false);
        barH.position.set(0, 0.46 + gh2 * 0.22, -0.47); cart.add(barH);
      }
      // handle
      var handleBar = th.mesh(gBar, matHandle, true, false);
      handleBar.rotation.z = Math.PI / 2; handleBar.position.set(0, 1.14, -0.58); cart.add(handleBar);
      [-0.47, 0.47].forEach(function (hx) {
        var strut = th.mesh(gBar, matHandle, false, false);
        strut.scale.set(0.8, 0.42, 0.8); strut.position.set(hx, 1.03, -0.52); strut.rotation.x = 0.5; cart.add(strut);
      });
      // items peeking out of the basket
      var gMelon = keep(new T.SphereGeometry(0.17, 10, 8));
      var melon = th.mesh(gMelon, matOf(0x8edb7c), true, false); melon.position.set(-0.16, 0.86, 0.04); cart.add(melon);
      var itemBox = th.mesh(new T.BoxGeometry(0.26, 0.22, 0.2), matOf(0xffd24a), true, false); itemBox.position.set(0.14, 0.88, -0.02); itemBox.rotation.y = 0.4; cart.add(itemBox);
      var itemBlue = th.mesh(new T.BoxGeometry(0.16, 0.28, 0.16), matOf(0x74c0fc), true, false); itemBlue.position.set(0.02, 0.92, 0.16); itemBlue.rotation.y = -0.3; cart.add(itemBlue);
      // wheels
      [[-0.42, -0.36], [0.42, -0.36], [-0.42, 0.36], [0.42, 0.36]].forEach(function (w) {
        var wm = th.mesh(gWheelC, matHandle, false, false);
        wm.rotation.z = Math.PI / 2; wm.position.set(w[0], 0.13, w[1]); cart.add(wm);
      });
      S.add(cart);

      /* ---------------- runtime objects ---------------- */
      var matCoin = keep(th.phong(0xffd43b, { emissive: 0x8a6400, emissiveIntensity: 0.45, shininess: 90, flat: false }));
      var matCoinIn = keep(th.phong(0xffe98a, { emissive: 0x7a5a00, emissiveIntensity: 0.3, shininess: 90, flat: false }));
      var matCoinWon = keep(th.lambert(0xb77800));
      var gCoin = keep(new T.CylinderGeometry(0.30, 0.30, 0.07, 18));
      var gCoinIn = keep(new T.CylinderGeometry(0.21, 0.21, 0.09, 18));
      var gCoinWon = keep(new T.BoxGeometry(0.14, 0.14, 0.11));
      var gBox = keep(new T.BoxGeometry(1, 1, 1));
      var gCyl = keep(new T.CylinderGeometry(1, 1, 1, 12));
      var gCone = keep(new T.ConeGeometry(0.36, 0.72, 10));

      var matTape = matOf(0xf3e3c3);
      var matLabel = matOf(0xfff3ea);
      var matCapBlue = matOf(0x74c0fc);
      var matConeY = matOf(0xffd43b);
      var matConeD = matOf(0x2a2118);
      var matTrolley = matOf(0xb8c2cc);
      var matTrolleyIn = matOf(0xe9eef3);
      var matWheelD = matOf(0x3a2f26);

      function makeCoinMesh(seed) {
        var g = new T.Group();
        var c1 = th.mesh(gCoin, matCoin, true, false); c1.rotation.x = Math.PI / 2; g.add(c1);
        var c2 = th.mesh(gCoinIn, matCoinIn, false, false); c2.rotation.x = Math.PI / 2; g.add(c2);
        var c3 = th.mesh(gCoinWon, matCoinWon, false, false); g.add(c3);
        g.userData.spin = seed;
        return g;
      }
      function makeObstacleMesh(o) {
        var g = new T.Group();
        if (o.kind === 'shelf') {
          var w = o.w / PX_PER_M, h = o.h / PX_PER_M;
          var bod = th.mesh(gBox, [shelfWoodMat, shelfWoodMat, shelfWoodMat, shelfWoodMat, shelfWoodMat, shelfFaceMat], true, false);
          bod.scale.set(w, h, 0.8); bod.position.y = h / 2; g.add(bod);
        } else if (o.kind === 'box') {
          var bx = th.mesh(gBox, matOf(0xc98d4e), true, false); bx.scale.set(0.94, 0.9, 0.9); bx.position.y = 0.45; g.add(bx);
          var tape = th.mesh(gBox, matTape, false, false); tape.scale.set(0.96, 0.04, 0.2); tape.position.y = 0.91; g.add(tape);
          var lbl = th.mesh(gBox, matTape, false, false); lbl.scale.set(0.4, 0.26, 0.02); lbl.position.set(0, 0.46, -0.46); g.add(lbl);
        } else if (o.kind === 'bottle') {
          var body = th.mesh(gCyl, matOf(0xff7a59), true, false); body.scale.set(0.3, 0.8, 0.3); body.position.y = 0.42; g.add(body);
          var label = th.mesh(gCyl, matLabel, false, false); label.scale.set(0.315, 0.32, 0.315); label.position.y = 0.42; g.add(label);
          var cap = th.mesh(gCyl, matCapBlue, false, false); cap.scale.set(0.16, 0.2, 0.16); cap.position.y = 0.9; g.add(cap);
        } else if (o.kind === 'cone') {
          var cone = th.mesh(gCone, matConeY, true, false); cone.position.y = 0.42; g.add(cone);
          var band = th.mesh(gCyl, matConeD, false, false); band.scale.set(0.2, 0.12, 0.2); band.position.y = 0.44; g.add(band);
          var baseC = th.mesh(gBox, matOf(0xf1a400), false, false); baseC.scale.set(0.76, 0.06, 0.76); baseC.position.y = 0.03; g.add(baseC);
        } else { // trolley
          var tb = th.mesh(gBox, matTrolley, true, false); tb.scale.set(1.1, 0.72, 0.8); tb.position.y = 0.62; g.add(tb);
          var ti = th.mesh(gBox, matTrolleyIn, false, false); ti.scale.set(0.92, 0.52, 0.62); ti.position.y = 0.64; g.add(ti);
          for (var k = 0; k < 3; k++) {
            var bar = th.mesh(gBox, matTrolley, false, false); bar.scale.set(0.05, 0.56, 0.05); bar.position.set(-0.3 + k * 0.3, 0.64, -0.34); g.add(bar);
          }
          [[-0.36], [0.36]].forEach(function (w2) {
            var wh = th.mesh(gWheelC, matWheelD, false, false); wh.rotation.z = Math.PI / 2; wh.scale.setScalar(0.9); wh.position.set(w2[0], 0.12, -0.26); g.add(wh);
          });
        }
        return g;
      }
      function dropObj(i) {
        var o = objs[i];
        if (o && o.mesh && o.mesh.parent) o.mesh.parent.remove(o.mesh);
        objs.splice(i, 1);
      }

      /* ---------------- gameplay logic (same rules as 2D) ---------------- */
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
          var cx = U.rand(90, 390);
          var n = U.randInt(4, 6);
          var horiz = Math.random() < 0.5;
          for (var i = 0; i < n; i++) {
            var c = { type: 'coin', x: horiz ? U.clamp(cx + (i - (n - 1) / 2) * 44, 70, 410) : cx, y: -60 - i * 42, r: 15, seed: U.rand(10) };
            c.mesh = makeCoinMesh(c.seed); S.add(c.mesh);
            objs.push(c);
          }
        } else if (r < 0.8) {
          var ox = U.rand(84, 396);
          var kind = U.pick(['box', 'box', 'bottle', 'cone', 'trolley']);
          var o1 = { type: 'obs', kind: kind, x: ox, y: -60, r: kind === 'trolley' ? 40 : 32, hit: 0, rot: U.rand(-0.3, 0.3) };
          o1.mesh = makeObstacleMesh(o1); S.add(o1.mesh); objs.push(o1);
          if (Math.random() < 0.3) {
            var ox2 = ox < 240 ? U.rand(ox + 120, 400) : U.rand(84, ox - 120);
            var o2 = { type: 'obs', kind: U.pick(['box', 'bottle', 'cone']), x: ox2, y: -150, r: 30, hit: 0, rot: U.rand(-0.3, 0.3) };
            o2.mesh = makeObstacleMesh(o2); S.add(o2.mesh); objs.push(o2);
          }
        } else {
          var left = Math.random() < 0.5;
          var o3 = { type: 'obs', kind: 'shelf', x: left ? 64 : 416, y: -70, r: 42, w: 84, h: 120, hit: 0, rot: 0 };
          o3.mesh = makeObstacleMesh(o3); S.add(o3.mesh); objs.push(o3);
        }
      }

      function hitObstacle(o) {
        if (invuln > 0 || o.hit) return;
        o.hit = 0.001;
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

      /* ---------------- 3D sync ---------------- */
      function syncWorld(dtR) {
        var wdist = dist / PX_PER_M;
        // floor scrolls
        floor.position.set(0, 0, wdist + 8);
        floorTex.offset.y = -(wdist / 2) % 1;
        // shelf units recycle every 6m
        var base = Math.floor(wdist / 6) * 6;
        for (var i = 0; i < shelfUnits.length; i++) {
          var u = shelfUnits[i];
          var z = base + u.k * 6 - 3;
          u.g.position.set(u.side * 6.7, 0, z);
        }
        for (var cl = 0; cl < ceilLights.length; cl++) {
          ceilLights[cl].position.set(0, 4.35, base + cl * 5 - 6 + 2.5);
        }
        // objects
        for (var oi = 0; oi < objs.length; oi++) {
          var o = objs[oi];
          if (!o.mesh) continue;
          var relZ = (560 - o.y) / PX_PER_M;
          var z = wdist + relZ;
          var x = wx(o.x);
          if (o.type === 'coin') {
            o.mesh.position.set(x, 0.75 + Math.sin(animT * 5 + o.seed) * 0.12, z);
            o.mesh.rotation.y = animT * 4 + o.seed;
          } else {
            var h = o.hit ? Math.max(0, 1 - o.hit / 0.6) : 1;
            o.mesh.position.set(x, 0, z);
            o.mesh.rotation.y = o.rot + (o.hit ? o.hit * 4 : 0);
            if (o.hit) { o.mesh.rotation.z = o.hit * 3; o.mesh.scale.setScalar(0.6 + h * 0.4); o.mesh.visible = h > 0.05; }
            else { o.mesh.rotation.z = 0; o.mesh.scale.setScalar(1); o.mesh.visible = true; }
          }
        }
        // cart
        var cwx = wx(cartX);
        var steer = U.clamp((targetX - cartX) * 0.006, -0.26, 0.26);
        cart.position.set(cwx, Math.sin(animT * 16) * (speed > 300 ? 0.025 : 0.012), wdist);
        cart.rotation.z = steer * 1.15;
        cart.rotation.y = -steer * 1.5;
        cart.visible = !(invuln > 0 && Math.floor(t * 16) % 2 === 0);
      }

      function updateCamera(dtR) {
        var wdist = dist / PX_PER_M;
        var cwx = wx(cartX);
        camX += (cwx * 0.72 - camX) * Math.min(1, dtR * 7);
        var shx = shake > 0 ? Math.sin(animT * 70) * 0.12 * (shake / 0.42) : 0;
        var shy = shake > 0 ? Math.cos(animT * 55) * 0.1 * (shake / 0.42) : 0;
        camera.position.set(camX + shx, 2.6 + shy, wdist - 4.9);
        camera.up.set(0, 1, 0);
        camera.lookAt(cwx * 0.72, 0.82, wdist + 4.4);
        var wantFov = 56 + U.clamp((speed - 185) / 455, 0, 1) * 12;
        camFov += (wantFov - camFov) * Math.min(1, dtR * 5);
        if (Math.abs(camera.fov - camFov) > 0.03) { camera.fov = camFov; camera.updateProjectionMatrix(); }
        sunLight.position.set(cwx + 3.5, 10, wdist - 2);
        sunLight.target.position.set(cwx, 0, wdist + 1.5);
      }

      /* ---------------- 2D overlay ---------------- */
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

      function drawOverlay(ctx) {
        // speed streaks
        if (speed > 360 && !over) {
          ctx.save();
          ctx.globalAlpha = Math.min(0.55, (speed - 360) / 400);
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineCap = 'round';
          for (var i = 0; i < 10; i++) {
            var sx = (i % 2 === 0) ? 18 + (i * 13) % 46 : W - 18 - (i * 17) % 46;
            var sy = ((animT * (520 + i * 40) + i * 90) % 800) - 40;
            ctx.lineWidth = 3.5;
            ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx, sy + 42); ctx.stroke();
          }
          ctx.restore();
        }

        if (shake > 0) {
          ctx.save();
          ctx.globalAlpha = (shake / 0.42) * 0.3;
          ctx.fillStyle = '#E8532F';
          ctx.fillRect(0, 0, W, H);
          ctx.restore();
        }

        for (var h = 0; h < 3; h++) drawHeart(ctx, 26 + h * 26, 30, 18, h < hearts ? '#FF5A6E' : 'rgba(60,40,20,.18)');

        U.fillRR(ctx, W - 118, 16, 100, 30, 15, 'rgba(255,255,255,.86)');
        U.strokeRR(ctx, W - 118, 16, 100, 30, 15, 'rgba(232,89,12,.35)', 2);
        U.text(ctx, '⏱ ' + Math.max(0, timeLeft).toFixed(1) + 's', W - 68, 32, { size: 15, color: '#B5480A' });

        U.fillRR(ctx, 96, 16, 116, 30, 15, 'rgba(255,255,255,.86)');
        U.strokeRR(ctx, 96, 16, 116, 30, 15, 'rgba(232,89,12,.28)', 2);
        U.text(ctx, '🪙 ' + coins + ' · ' + Math.floor(dist / 10) + 'm', 154, 32, { size: 14, color: '#B5480A' });

        if (hintT > 0 && !over) {
          ctx.save();
          ctx.globalAlpha = Math.min(1, hintT) * (0.7 + Math.sin(t * 6) * 0.3);
          U.fillRR(ctx, 110, 610, 260, 40, 20, 'rgba(42,33,24,.8)');
          U.text(ctx, isTouch ? '누르고 있으면 가속! 좌우 드래그' : 'W/↑/Space 누르고 가속 · A/D 좌우', W / 2, 630, { size: 15, color: '#FFF3D9' });
          ctx.restore();
        }

        for (var p = 0; p < pops.length; p++) {
          var pp = pops[p];
          U.text(ctx, pp.text, pp.x, pp.y, { size: pp.size, color: pp.color, alpha: U.clamp(pp.life / pp.max * 1.4, 0, 1), stroke: '#FFFFFF', strokeW: 5 });
        }
        parts.draw(ctx);
      }

      return {
        update: function (dt) {
          t += dt; animT += dt;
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
          dist += speed * dt;

          if (keyLeft) targetX -= 460 * dt;
          if (keyRight) targetX += 460 * dt;
          targetX = U.clamp(targetX, 58, 422);
          cartX = U.damp(cartX, targetX, 16, dt);

          spawnGap += speed * dt;
          if (spawnGap >= nextSpawn) {
            spawnGap = 0;
            nextSpawn = U.rand(140, 215) * (speed > 480 ? 1.18 : 1);
            spawnEvent();
          }
          for (var i = objs.length - 1; i >= 0; i--) {
            var o = objs[i];
            o.y += speed * dt;
            if (o.hit) { o.hit += dt; if (o.hit > 0.6) { dropObj(i); continue; } }
            if (o.y > H + 110) { dropObj(i); continue; }
            if (o.type === 'coin') {
              var dx = o.x - cartX, dy = o.y - 560;
              if (dx * dx + dy * dy < 42 * 42) {
                coins++;
                dropObj(i);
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
          if (disposed) return;
          var now = performance.now();
          var dtR = lastDraw ? Math.min(0.05, Math.max(0, (now - lastDraw) / 1000)) : 0.016;
          lastDraw = now;
          if (over) animT += dtR;
          syncWorld(dtR);
          updateCamera(dtR);
          stage.render();
          drawOverlay(ctx);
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
        debug: function () { return { t: t, timeLeft: timeLeft, cartX: cartX, targetX: targetX, speed: speed, coins: coins, hearts: hearts, dist: dist, points: points, objs: objs.length, over: over, webgl: true }; },
        destroy: function () {
          disposed = true;
          // remove leftover spawned objects
          for (var i = 0; i < objs.length; i++) if (objs[i].mesh && objs[i].mesh.parent) objs[i].mesh.parent.remove(objs[i].mesh);
          objs.length = 0;
          parts.clear();
          stage.dispose();
          for (var d = 0; d < disposables.length; d++) { try { if (disposables[d].dispose) disposables[d].dispose(); } catch (e) {} }
          disposables.length = 0;
        }
      };
    }
  });
})();
