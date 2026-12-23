/* 🍔 흔들흔들 버거 타워 — 3D 접시·꼬치 위로 날아오는 재료를 타이밍 맞춰 꽂아 쌓기! (PC: Space/클릭) */
(function () {
  'use strict';
  var W = 480, H = 720, U = QA.util, au = QA.audio, Particles = QA.Particles;
  var LH = 31, BASE_Y = 612, CX = 240, CATCH_HALF = 48;
  var LH3 = 0.34, PLATE_TOP = 0.17, PX_PER_M = 55;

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
    three3d: true,
    create: function (api) {
      var isTouch = api.isTouch;
      var stage = (QA.three && window.THREE) ? QA.three.createStage({ fov: 52, near: 0.1, far: 90, shadows: true }) : null;
      if (!stage) return QA.three.fallback(api, '🍔');
      var T = window.THREE, th = QA.three, S = stage.scene, camera = stage.camera;

      var t = 0, animT = 0, lastDraw = 0, over = false, disposed = false;
      var layers = [], lives = 3, sway = 0, perfects = 0, maxCombo = 0, combo = 0;
      var item = null, spawnT = 0.35, speed = 260, camY = 0, camY3 = 0, shake = 0, collapseT = 0;
      var pops = [], parts = new Particles(), hintT = 5;
      var placedAnim = 0;
      var overT = 0, doCollapse = false, collapseDir = 1;

      /* ---------------- scene ---------------- */
      S.background = new T.Color(0xfff1dc);
      S.fog = new T.Fog(0xfff1dc, 24, 52);

      S.add(new T.HemisphereLight(0xfff8ee, 0xc99a6a, 1.0));
      var sunLight = new T.DirectionalLight(0xfff1d6, 1.95);
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.set(1024, 1024);
      sunLight.shadow.camera.near = 1; sunLight.shadow.camera.far = 32;
      sunLight.shadow.camera.left = -4.5; sunLight.shadow.camera.right = 4.5;
      sunLight.shadow.camera.top = 5; sunLight.shadow.camera.bottom = -4.5;
      sunLight.shadow.bias = -0.0018;
      S.add(sunLight); S.add(sunLight.target);

      var disposables = [];
      function keep(x) { disposables.push(x); return x; }

      // dotted warm wall (follows camera height)
      var wallTex = keep(th.canvasTex(512, 512, function (g) {
        var grd = g.createLinearGradient(0, 0, 0, 512);
        grd.addColorStop(0, '#fff4e4'); grd.addColorStop(1, '#ffe4bd');
        g.fillStyle = grd; g.fillRect(0, 0, 512, 512);
        g.fillStyle = 'rgba(232,186,122,.55)';
        [[70, 90, 34], [220, 50, 24], [430, 130, 40], [340, 270, 26], [120, 320, 32], [470, 400, 30], [240, 440, 36], [70, 470, 24], [380, 40, 18], [170, 200, 20]].forEach(function (d) {
          g.beginPath(); g.arc(d[0], d[1], d[2], 0, Math.PI * 2); g.fill();
        });
      }));
      var wall = th.mesh(new T.PlaneGeometry(30, 30), new T.MeshBasicMaterial({ map: wallTex, fog: false }), false, false);
      wall.position.set(0, 10, -6.5); S.add(wall);

      // table + plate
      var table = th.mesh(new T.CylinderGeometry(7.2, 7.2, 0.26, 40), th.lambert(0xd9a15e, { flat: false }), false, true);
      table.position.y = -0.13; S.add(table);
      var plate = th.mesh(new T.CylinderGeometry(2.4, 2.65, 0.15, 32), th.lambert(0xffffff, { flat: false }), false, true);
      plate.position.y = 0.075; S.add(plate);
      var plateIn = th.mesh(new T.CylinderGeometry(1.9, 1.95, 0.03, 32), th.lambert(0xf1e8da, { flat: false }), false, false);
      plateIn.position.y = 0.155; S.add(plateIn);

      // ketchup & mustard bottles + tomatoes
      var bottleBody = new T.CylinderGeometry(0.3, 0.34, 0.78, 14);
      var bottleCap = new T.ConeGeometry(0.15, 0.34, 12);
      var bottleLabel = new T.CylinderGeometry(0.31, 0.31, 0.26, 14);
      var matWhiteLabel = th.lambert(0xfff6ea, { flat: false });
      [[-2.15, -1.55, 0xe03131, 0xffffff], [2.2, -1.45, 0xffd43b, 0xff8c1a]].forEach(function (bp) {
        var bg = new T.Group();
        var bb = th.mesh(bottleBody, th.lambert(bp[2], { flat: false }), true, false); bb.position.y = 0.39; bg.add(bb);
        var bl = th.mesh(bottleLabel, matWhiteLabel, false, false); bl.position.y = 0.36; bg.add(bl);
        var bc = th.mesh(bottleCap, th.lambert(0xf8efe2, { flat: false }), false, false); bc.position.y = 0.95; bg.add(bc);
        bg.position.set(bp[0], 0, bp[1]); S.add(bg);
      });
      var gTom = new T.SphereGeometry(0.24, 12, 10);
      [[1.78, 0.24, -0.55], [2.05, 0.2, -0.95]].forEach(function (tp) {
        var tm = th.mesh(gTom, th.lambert(0xff5a4a, { flat: false }), true, false);
        tm.position.set(tp[0], tp[1], tp[2]); tm.scale.set(1, 0.86, 1); S.add(tm);
        var stem = th.mesh(new T.ConeGeometry(0.08, 0.1, 5), th.lambert(0x4caf50), false, false);
        stem.position.set(tp[0], tp[1] + 0.2, tp[2]); S.add(stem);
      });

      /* ---------------- layer meshes ---------------- */
      var matBun = keep(th.lambert(0xf2a93b));
      var matBunHi = keep(th.lambert(0xffc96b));
      var matSesame = keep(th.lambert(0xfff3d6));
      var matPatty = keep(th.lambert(0x8a4b2a));
      var matPattyD = keep(th.lambert(0x6e3a1e));
      var matCheese = keep(th.lambert(0xffd43b));
      var matCheeseD = keep(th.lambert(0xffc21a));
      var matLettuce = keep(th.lambert(0x6fcb64));
      var matLettuce2 = keep(th.lambert(0x8fe087));
      var matTomato = keep(th.lambert(0xff5a4a));
      var matTomato2 = keep(th.lambert(0xff8a7a));
      var matOnion = keep(th.lambert(0xa88bf5));
      var matOnion2 = keep(th.lambert(0xe9e0ff));

      var gBunBot = keep(new T.CylinderGeometry(0.98, 0.9, 0.26, 18));
      var gBunBot2 = keep(new T.CylinderGeometry(0.9, 0.9, 0.08, 18));
      var gPatty = keep(new T.CylinderGeometry(0.93, 0.97, 0.24, 14));
      var gCheese = keep(new T.BoxGeometry(1.9, 0.08, 1.9));
      var gDrip = keep(new T.ConeGeometry(0.16, 0.32, 3));
      var gLettuce = keep(new T.CylinderGeometry(1.1, 1.14, 0.14, 10));
      var gLettuce2 = keep(new T.CylinderGeometry(0.98, 1.08, 0.1, 10));
      var gTomato = keep(new T.CylinderGeometry(0.86, 0.86, 0.15, 14));
      var gTomato2 = keep(new T.CylinderGeometry(0.68, 0.68, 0.02, 14));
      var gOnion = keep(new T.TorusGeometry(0.62, 0.115, 6, 12));
      var gOnion2 = keep(new T.TorusGeometry(0.38, 0.09, 6, 12));
      var gBunTop = keep(new T.SphereGeometry(1.04, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2));
      var gSesame = keep(new T.SphereGeometry(0.05, 6, 4));

      function makeLayer(type) {
        var g = new T.Group();
        if (type === 'bunBottom') {
          var b = th.mesh(gBunBot, matBun, true, false); b.position.y = 0.13; g.add(b);
          var b2 = th.mesh(gBunBot2, matBunHi, false, false); b2.position.y = 0.25; g.add(b2);
          for (var s = 0; s < 4; s++) {
            var sd = th.mesh(gSesame, matSesame, false, false);
            sd.scale.set(1.5, 0.6, 1); sd.position.set(-0.48 + s * 0.32, 0.3, s % 2 ? 0.2 : -0.18); g.add(sd);
          }
        } else if (type === 'patty') {
          var p = th.mesh(gPatty, matPatty, true, false); p.position.y = 0.13; g.add(p);
          var pd = th.mesh(gPatty, matPattyD, false, false); pd.scale.set(0.95, 0.18, 0.95); pd.position.y = 0.24; g.add(pd);
        } else if (type === 'cheese') {
          var c = th.mesh(gCheese, matCheese, true, false); c.rotation.y = Math.PI / 4; c.position.y = 0.15; g.add(c);
          var d1 = th.mesh(gDrip, matCheese, false, false); d1.position.set(-0.6, 0.02, 0.5); d1.rotation.x = Math.PI; g.add(d1);
          var d2 = th.mesh(gDrip, matCheeseD, false, false); d2.position.set(0.56, 0.0, -0.52); d2.rotation.x = Math.PI; g.add(d2);
        } else if (type === 'lettuce') {
          var l1 = th.mesh(gLettuce, matLettuce, true, false); l1.position.y = 0.09; g.add(l1);
          var l2 = th.mesh(gLettuce2, matLettuce2, false, false); l2.position.y = 0.19; l2.rotation.y = 0.3; g.add(l2);
        } else if (type === 'tomato') {
          var tm = th.mesh(gTomato, matTomato, true, false); tm.position.y = 0.09; g.add(tm);
          var tm2 = th.mesh(gTomato2, matTomato2, false, false); tm2.position.y = 0.17; g.add(tm2);
        } else if (type === 'onion') {
          var on = th.mesh(gOnion, matOnion, true, false); on.rotation.x = Math.PI / 2; on.position.y = 0.1; g.add(on);
          var on2 = th.mesh(gOnion2, matOnion2, false, false); on2.rotation.x = Math.PI / 2; on2.position.y = 0.17; g.add(on2);
        } else { // bun top dome
          var dome = th.mesh(gBunTop, matBun, true, false); dome.scale.set(1, 0.45, 1); g.add(dome);
          var domeHi = th.mesh(gBunTop, matBunHi, false, false); domeHi.scale.set(0.9, 0.4, 0.9); domeHi.position.y = 0.02; g.add(domeHi);
          for (var k = 0; k < 7; k++) {
            var ss = th.mesh(gSesame, matSesame, false, false);
            var a = k * 0.9 + 0.3;
            var rr = k === 0 ? 0 : 0.36 + (k % 3) * 0.15;
            ss.position.set(Math.cos(a) * rr, 0.45 * 1.04 * Math.sqrt(Math.max(0.12, 1 - (rr / 1.04) * (rr / 1.04))) + 0.02, Math.sin(a) * rr);
            ss.scale.set(1.5, 0.5, 1); ss.rotation.y = -a; g.add(ss);
          }
        }
        return g;
      }

      /* tower group pivots at the plate top */
      var towerGroup = new T.Group();
      towerGroup.position.y = PLATE_TOP;
      S.add(towerGroup);
      var skewer = th.mesh(new T.CylinderGeometry(0.048, 0.048, 1, 8), th.lambert(0xc9cfd8, { flat: false }), false, false);
      towerGroup.add(skewer);
      var skewerTip = th.mesh(new T.ConeGeometry(0.085, 0.26, 8), th.lambert(0xd7dde6), false, false);
      towerGroup.add(skewerTip);
      var skewerShine = th.mesh(new T.CylinderGeometry(0.018, 0.018, 1, 6), th.basic(0xeef2f7), false, false);
      towerGroup.add(skewerShine);

      /* 3D catch zone poles + arrow */
      var matZone = keep(th.basic(0x2e9e52, { transparent: true, opacity: 0.55 }));
      var matZoneHot = keep(th.basic(0x0b9e6e, { transparent: true, opacity: 0.9 }));
      var CW3 = CATCH_HALF / PX_PER_M;
      var catchZone = new T.Group();
      var poleL = th.mesh(new T.CylinderGeometry(0.05, 0.05, 0.62, 6), matZone, false, false); poleL.position.set(-CW3, 0.31, 0); catchZone.add(poleL);
      var poleR = th.mesh(new T.CylinderGeometry(0.05, 0.05, 0.62, 6), matZone, false, false); poleR.position.set(CW3, 0.31, 0); catchZone.add(poleR);
      var arrowDown = th.mesh(new T.ConeGeometry(0.17, 0.32, 4), matZone, false, false);
      arrowDown.rotation.x = Math.PI; arrowDown.position.set(0, 1.08, 0); catchZone.add(arrowDown);
      S.add(catchZone);

      /* ---------------- gameplay helpers ---------------- */
      function stackPx() { return layers.length * LH; }
      function stackH3() { return layers.length * LH3; }
      function catchY() { return BASE_Y + camY - stackPx() - 44; }
      function catchY3() { return PLATE_TOP + stackH3() + 0.42; }
      function itemX3(px) { return (px - CX) / PX_PER_M; }

      function projCatch() {
        return stage.project(0, catchY3() + 0.1, 0);
      }
      function pushPop(text, color, size, dx) {
        var cp = projCatch();
        pops.push({ x: U.clamp(cp.x + (dx || 0), 60, W - 60), y: U.clamp(cp.y - 46, 90, 560), text: text, color: color, life: 0.8, max: 0.8, size: size || 22 });
      }

      function ingredientFor(idx) {
        if (idx === 0) return 'bunBottom';
        if (idx % 7 === 6) return 'bun';
        return U.pick(['patty', 'cheese', 'lettuce', 'tomato', 'onion', 'patty', 'cheese']);
      }

      function clearFlyer() {
        if (item && item.mesh && item.mesh.parent) item.mesh.parent.remove(item.mesh);
      }

      function spawnItem() {
        var idx = layers.length;
        var dir = Math.random() < 0.5 ? 1 : -1;
        speed = Math.min(540, 260 + idx * 16);
        item = { type: ingredientFor(idx), dir: dir, x: dir > 0 ? -76 : W + 76, seed: U.rand(10), alive: true, trail: 0 };
        item.mesh = makeLayer(item.type);
        S.add(item.mesh);
      }

      function loseLife(msg, swayAdd) {
        lives--;
        combo = 0;
        sway = Math.min(100, sway + swayAdd);
        shake = 0.35;
        au.play('bad');
        api.vibrate(35);
        pushPop(msg, '#C92A2A', 24);
        clearFlyer();
        if (lives <= 0) { end('버거를 다 떨어뜨렸다!', '완벽 착지 ' + perfects + '회 · 최고 콤보 ' + maxCombo); return; }
        if (sway >= 100) { collapse(); return; }
        item = null; spawnT = 0.3;
        setHud();
      }

      function collapse() {
        if (over) return;
        over = true;
        doCollapse = true; overT = animT; collapseDir = Math.random() < 0.5 ? -1 : 1;
        shake = 0.6; collapseT = 0.01;
        au.play('crash');
        clearFlyer();
        parts.emit(CX, Math.min(H - 120, catchY()), { count: 30, colors: ['#FFD43B', '#8A4B2A', '#7BD16C', '#FF5A4A', '#F2A93B', '#FFFFFF'], speed: [100, 340], angle: [-Math.PI, 0], life: [0.5, 1.0], size: [4, 10], gravity: 520, shape: 'rect' });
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
        clearFlyer();
        api.gameOver({
          score: layers.length,
          display: String(layers.length),
          unit: '층',
          headline: headline,
          detail: detail,
          emoji: '🍔'
        });
      }

      function placeFlyer(off) {
        var idx = layers.length;
        var mesh = item.mesh;
        mesh.rotation.set(0, 0, 0);
        mesh.position.set(off * 0.02, idx * LH3, 0);
        towerGroup.add(mesh);
        layers.push({ type: item.type, off: off, mesh: mesh });
        return mesh;
      }

      function attemptCatch() {
        if (over || !item) return;
        hintT = 0;
        var dx = Math.abs(item.x - CX);
        if (dx > CATCH_HALF + 6) {
          loseLife('허공에 탭!', 14);
          return;
        }
        if (dx <= 10) {
          combo++; if (combo > maxCombo) maxCombo = combo;
          perfects++;
          sway = Math.max(0, sway - 6);
          placeFlyer((item.x - CX) * 0.2);
          pushPop(combo > 2 ? '완벽! x' + combo : '완벽!', '#0B9E6E', 24, U.rand(-30, 30));
          au.play(combo >= 3 && combo % 3 === 0 ? 'streak' : 'perfect');
          var cp = projCatch();
          parts.emit(cp.x, cp.y, { count: 8, colors: ['#FFE08A', '#FFFFFF', '#8CE99A'], speed: [60, 180], angle: [0, Math.PI * 2], life: [0.3, 0.6], size: [3, 6], gravity: 220, shape: 'star' });
        } else if (dx <= 28) {
          combo++; if (combo > maxCombo) maxCombo = combo;
          sway = Math.min(100, sway + 3);
          placeFlyer((item.x - CX) * 0.3);
          pushPop('좋아!', '#2E8B4F', 21);
          au.play('good');
        } else {
          combo = 0;
          sway = Math.min(100, sway + 10);
          placeFlyer((item.x - CX) * 0.42);
          pushPop('아슬!', '#D97706', 21);
          au.play('pop');
        }
        placedAnim = 0.22;
        item = null;
        spawnT = 0.28;
        setHud();
        if (sway >= 100) collapse();
      }

      function setHud() {
        api.setScore(layers.length, '층');
        api.setSub('실수 ' + (3 - lives) + '/3 · 흔들림 ' + Math.round(sway) + '%' + (combo > 1 ? ' · 콤보 ' + combo : ''));
        api.setProgress(sway / 100);
      }
      setHud();

      /* ---------------- 3D sync ---------------- */
      function syncWorld(dtR) {
        var h3 = stackH3();
        var cy3 = catchY3();
        // skewer grows with tower
        var skH = h3 + 2.3;
        skewer.scale.y = skH; skewer.position.y = skH / 2;
        skewerShine.scale.y = skH; skewerShine.position.y = skH / 2;
        skewerShine.position.x = -0.015;
        skewerTip.position.y = skH + 0.12;

        // tower sway / collapse
        var swayK = U.clamp(sway + (lives <= 0 ? 30 : 0), 0, 100) / 100;
        var tiltBase = Math.sin(t * 5.2) * swayK * 0.055 + (shake > 0 ? Math.sin(animT * 68) * shake * 0.035 : 0);
        if (over && doCollapse) {
          var ct = Math.max(0, animT - overT);
          tiltBase = collapseDir * Math.min(1.2, ct * ct * 2.8);
        }
        towerGroup.rotation.z = tiltBase;
        // pop-in squash on newest layer
        if (layers.length) {
          var top = layers[layers.length - 1].mesh;
          var sq = placedAnim > 0 ? 1 + Math.sin((placedAnim / 0.22) * Math.PI) * 0.12 : 1;
          top.scale.y = sq;
        }

        // catch zone indicator
        catchZone.visible = !over;
        catchZone.position.set(0, PLATE_TOP + h3, 0);
        var hot = item && Math.abs(item.x - CX) <= 10;
        poleL.material = hot ? matZoneHot : matZone;
        poleR.material = hot ? matZoneHot : matZone;
        arrowDown.material = hot ? matZoneHot : matZone;
        var zp = 1 + Math.sin(animT * 6) * 0.06;
        arrowDown.position.y = 1.08 + Math.sin(animT * 6) * 0.05;
        arrowDown.scale.setScalar(hot ? 1.25 : zp);

        // flying item
        if (item && item.mesh && !over) {
          item.mesh.visible = true;
          item.mesh.position.set(itemX3(item.x), cy3 + Math.sin(animT * 5 + item.seed) * 0.07, 0);
          item.mesh.rotation.z = Math.sin(animT * 4 + item.seed) * 0.1;
          item.mesh.rotation.y = Math.sin(animT * 2.4 + item.seed) * 0.12;
        }
      }

      function updateCamera(dtR) {
        var shx = shake > 0 ? Math.sin(animT * 72) * 0.09 * (shake / 0.6) : 0;
        var shy = shake > 0 ? Math.cos(animT * 58) * 0.07 * (shake / 0.6) : 0;
        camera.position.set(shx, 2.2 + camY3 + shy, 7.2);
        camera.up.set(0, 1, 0);
        camera.lookAt(0, 2.05 + camY3, 0);
        wall.position.y = camY3 + 9;
        sunLight.position.set(4.5, camY3 + 9, 7.5);
        sunLight.target.position.set(0, camY3 + 0.8, 0);
      }

      /* ---------------- 2D overlay ---------------- */
      function drawOverlay(ctx) {
        // top-left score chip
        U.fillRR(ctx, 18, 18, 156, 48, 24, 'rgba(255,255,255,.9)');
        U.strokeRR(ctx, 18, 18, 156, 48, 24, 'rgba(194,65,12,.3)', 2);
        U.text(ctx, '🍔 ' + layers.length + '층', 96, 43, { size: 23, color: '#9A3412' });

        // lives
        for (var lv = 0; lv < 3; lv++) {
          U.circle(ctx, 36 + lv * 28, 88, 11, lv < lives ? '#FF8A5B' : 'rgba(120,80,40,.18)');
          if (lv < lives) U.circle(ctx, 32 + lv * 28, 84, 4, 'rgba(255,255,255,.6)');
        }

        // sway gauge
        var gx = 428, gy = 200, gw = 30, gh = 280;
        U.fillRR(ctx, gx - 5, gy - 5, gw + 10, gh + 10, 20, 'rgba(255,255,255,.82)');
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

        // height ticks projected from 3D
        for (var cm = 5; cm <= layers.length + 6; cm += 5) {
          var py = PLATE_TOP + cm * LH3;
          var pj = stage.project(0, py, 0);
          if (pj.y < 110 || pj.y > H - 24) continue;
          ctx.fillStyle = 'rgba(154,52,18,.4)';
          ctx.fillRect(14, pj.y - 1, 26, 2);
          U.text(ctx, cm + '층', 50, pj.y, { size: 11, color: 'rgba(154,52,18,.8)', align: 'left', weight: 800, font: '800 11px "Noto Sans KR", sans-serif' });
        }

        // catch feedback text
        if (item && !over) {
          var d = Math.abs(item.x - CX);
          if (d <= CATCH_HALF) {
            var cp2 = projCatch();
            var hot2 = d <= 10;
            U.text(ctx, hot2 ? '지금!!' : '꽂아!', cxClamp(cp2.x), Math.max(96, cp2.y - 84), { size: hot2 ? 26 : 20, color: hot2 ? '#0B9E6E' : '#2E8B4F', alpha: 0.72 + Math.sin(t * 12) * 0.25, stroke: '#FFFDF2', strokeW: 6 });
          }
        }

        if (hintT > 0 && !over) {
          var ha = Math.min(1, hintT) * (0.65 + Math.sin(t * 5) * 0.3);
          U.fillRR(ctx, 84, 668, 312, 42, 21, 'rgba(42,33,24,.78)');
          U.text(ctx, isTouch ? '재료가 꼬치 가운데일 때 탭!' : 'Space / 클릭으로 재료를 꽂아요!', 240, 690, { size: 14, color: '#FFF3DC', alpha: ha, weight: 800, font: '800 14px "Noto Sans KR", sans-serif' });
        }

        for (var p = 0; p < pops.length; p++) {
          var pp = pops[p];
          U.text(ctx, pp.text, pp.x, pp.y, { size: pp.size, color: pp.color, alpha: U.clamp(pp.life / pp.max * 1.4, 0, 1), stroke: '#FFFDF4', strokeW: 6 });
        }
        parts.draw(ctx);
      }
      function cxClamp(x) { return U.clamp(x, 70, W - 70); }

      return {
        update: function (dt) {
          t += dt; animT += dt;
          hintT = Math.max(0, hintT - dt);
          shake = Math.max(0, shake - dt);
          placedAnim = Math.max(0, placedAnim - dt);
          if (over) { collapseT += dt; parts.update(dt); return; }
          parts.update(dt);
          for (var p = pops.length - 1; p >= 0; p--) { pops[p].life -= dt; pops[p].y -= 36 * dt; if (pops[p].life <= 0) pops.splice(p, 1); }

          camY = U.damp(camY, Math.max(0, stackPx() - 300), 7, dt);
          camY3 = U.damp(camY3, Math.max(0, stackH3() - 0.1), 7, dt);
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
        debug: function () {
          return {
            t: t, layers: layers.length, lives: lives, sway: sway, combo: combo, maxCombo: maxCombo, perfects: perfects,
            item: item ? { x: item.x, type: item.type } : null, catchY: catchY(), over: over, webgl: true, camY3: camY3
          };
        },
        destroy: function () {
          disposed = true;
          clearFlyer();
          parts.clear();
          stage.dispose();
          for (var d = 0; d < disposables.length; d++) { try { if (disposables[d].dispose) disposables[d].dispose(); } catch (e) {} }
          disposables.length = 0;
        }
      };
    }
  });
})();
