/* 🎋 흔들 대나무 오르기 — 3D 균형 잡기! (A/D 또는 ←/→, 좌우 탭)
   A/왼쪽 = 왼쪽으로 기울이며 한 마디 오르기, D/오른쪽 = 오른쪽으로 기울이며 한 마디 오르기.
   한쪽으로 쏠리면 기울기가 누적돼 한계 각도(±40°)를 넘는 순간 꺾여서 게임 오버! */
(function () {
  'use strict';
  var W = 480, H = 720, U = QA.util, au = QA.audio, Particles = QA.Particles;
  var SEG = 0.5;            // 한 마디 = 0.5m
  var LIMIT = 0.70;         // 한계 기울기 (rad ≈ 40°)
  var WARN = 0.42;          // 경고 기울기 (rad ≈ 24°)
  var SEG_N = 40;           // 화면에 그리는 줄기 구간 (20m)
  var CLUSTER_N = 12;       // 잎 클러스터 수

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
    subtitle: '좌우 균형을 잡아야 꼭대기에 닿는다!',
    rule: 'A·D로 좌우로 기울이며 균형 잡고 끝없이 오르기! 한쪽으로 쏠리면 꺾여요.',
    badges: ['⚖️ 좌우 균형', '🎋 높이 도전'],
    hintPC: '<kbd>A</kbd> 왼쪽·<kbd>D</kbd> 오른쪽 — 누른 쪽으로 기울며 한 마디 올라가요! 균형을 꼭 잡아요',
    hintTouch: '화면 왼쪽 = 왼쪽으로 기울이며 오르기, 오른쪽 = 오른쪽으로 기울이며 오르기!',
    scoreLabel: '높이',
    unit: 'm',
    rankOrder: 'desc',
    heat: 99,
    added: 2,
    accent: '#2E8B4F',
    accentSoft: '#E2F5DD',
    tint: '#F3FBEC',
    thumb: THUMB,
    three3d: true,
    create: function (api) {
      var isTouch = api.isTouch;
      var stage = (QA.three && window.THREE) ? QA.three.createStage({ fov: 56, near: 0.1, far: 170, shadows: true }) : null;
      if (!stage) return QA.three.fallback(api, '🎋');
      var T = window.THREE, th = QA.three, S = stage.scene, camera = stage.camera;

      /* ---------------- state ---------------- */
      var t = 0, animT = 0, lastDraw = 0, over = false, falling = false, fallT = 0, disposed = false;
      var height = 0, camH = 0, tilt = 0, tiltVel = 0, lastSide = null, climbed = false;
      var combo = 0, maxCombo = 0, lastTapT = -10, shake = 0, slipFlash = 0, warnCD = 0;
      var armL = 0, armR = 0, climbAnim = 0, fallDir = 1, fallHead = '';
      var pandaFall = { x: 0, y: 0, vx: 0, vy: 0, spin: 0, active: false };
      var fallTiltDeg = 40;
      var pops = [], parts = new Particles();

      /* ---------------- scene ---------------- */
      S.background = new T.Color(0xbfe7ff);
      S.fog = new T.Fog(0xd6f0ff, 30, 110);

      S.add(new T.HemisphereLight(0xeaf8ff, 0x75b878, 1.15));
      var sunLight = new T.DirectionalLight(0xfff1cc, 1.9);
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.set(1024, 1024);
      sunLight.shadow.camera.near = 1; sunLight.shadow.camera.far = 34;
      sunLight.shadow.camera.left = -4.5; sunLight.shadow.camera.right = 4.5;
      sunLight.shadow.camera.top = 6; sunLight.shadow.camera.bottom = -4.5;
      sunLight.shadow.bias = -0.0018;
      S.add(sunLight); S.add(sunLight.target);

      var matStalk = th.lambert(0x58b55f);
      var matRing = th.lambert(0x2f8441);
      var matLeafs = [th.lambert(0x4caf50), th.lambert(0x6cc772), th.lambert(0x8fd99a)];
      var matWhite = th.lambert(0xfafaf3);
      var matBlack = th.lambert(0x2b2b2b);
      var matPink = th.lambert(0xffb0b0);
      var matEyeW = th.basic(0xffffff);
      var matEyeB = th.basic(0x1b1b1b);

      var gSeg = new T.CylinderGeometry(0.2, 0.225, SEG * 0.86, 9);
      var gNode = new T.CylinderGeometry(0.255, 0.255, 0.075, 10);
      var gLeaf = new T.SphereGeometry(0.26, 6, 4);

      /* main stalk (recycled segments) */
      var segs = [], rings = [];
      for (var i = 0; i < SEG_N; i++) {
        var s = th.mesh(gSeg, matStalk, false, false); S.add(s); segs.push(s);
        var rg = th.mesh(gNode, matRing, false, false); S.add(rg); rings.push(rg);
      }
      var leaves = [];
      for (var li = 0; li < CLUSTER_N * 2; li++) {
        var lf = th.mesh(gLeaf, matLeafs[li % 3], false, false);
        lf.scale.set(li % 2 ? 1.5 : 1.95, 0.16, 0.62);
        S.add(lf); leaves.push(lf);
      }

      /* ground + hills */
      var gUnitSphere = new T.SphereGeometry(1, 10, 6);
      var ground = th.mesh(new T.CircleGeometry(46, 28), th.lambert(0x9adba2, { flat: false }), false, true);
      ground.rotation.x = -Math.PI / 2; S.add(ground);
      for (var mi = 0; mi < 7; mi++) {
        var md = th.mesh(gUnitSphere, th.lambert(mi % 2 ? 0xb7e6bf : 0xc9efd0, { flat: false }), false, false);
        md.position.set((mi - 3) * 5.2, 0.2, -9 - (mi % 3) * 4);
        md.scale.set(4.5 + (mi % 3) * 1.8, 1.2 + (mi % 2) * 0.6, 3.2 + (mi % 2) * 2);
        S.add(md);
      }

      /* background bamboo forest */
      var bgStalks = [];
      for (var b = 0; b < 16; b++) {
        var bx = (b % 8 - 3.5) * 2.9 + (Math.random() - 0.5);
        if (Math.abs(bx) < 2.6) bx += bx >= 0 ? 2.8 : -2.8;
        var bz = -5 - Math.random() * 17;
        var hgt = 130, rad = 0.2 + Math.random() * 0.17;
        var bg = new T.Group();
        var col = [0x74c787, 0x8bd497, 0x62b579][b % 3];
        var st = th.mesh(new T.CylinderGeometry(rad, rad * 1.08, hgt, 7), th.lambert(col), false, false);
        st.position.y = hgt / 2; bg.add(st);
        for (var q = 0; q < 6; q++) {
          var qh = 3 + q * 9 + (b % 3) * 2;
          var dirx = (q + b) % 2 ? 1 : -1;
          var tuft = th.mesh(gLeaf, th.lambert([0x6cc772, 0x8fd99a][(b + q) % 2]), false, false);
          tuft.position.set(dirx * (rad + 0.45), qh, 0);
          tuft.scale.set(1.6 + (q % 2) * 0.5, 0.16, 0.56);
          tuft.rotation.z = dirx * 0.5;
          bg.add(tuft);
        }
        bg.position.set(bx, 0, bz);
        bg.userData.phase = b * 1.7;
        S.add(bg); bgStalks.push(bg);
      }

      /* sun + clouds */
      var sunDisc = th.mesh(new T.SphereGeometry(5.5, 16, 12), th.basic(0xffe07a, { fog: false }), false, false);
      sunDisc.position.set(24, 88, -120); S.add(sunDisc);
      var sunGlow = th.mesh(new T.SphereGeometry(8.5, 16, 12), th.basic(0xfff0b0, { fog: false, transparent: true, opacity: 0.3 }), false, false);
      sunGlow.position.copy(sunDisc.position); S.add(sunGlow);

      var clouds = [];
      var matCloud = th.lambert(0xffffff, { flat: false, emissive: 0xa9c8e6, emissiveIntensity: 0.55 });
      for (var c = 0; c < 8; c++) {
        var cg = new T.Group();
        for (var cp = 0; cp < 3; cp++) {
          var puff = th.mesh(gUnitSphere, matCloud, false, false);
          puff.position.set((cp - 1) * 1.9, (cp % 2) * 0.5, (cp % 2) * 0.5);
          puff.scale.set(1.7, 0.8, 0.9);
          cg.add(puff);
        }
        cg.position.set((c % 4 - 1.5) * 15 + Math.random() * 4, 13 + c * 9 + Math.random() * 4, -30 - Math.random() * 16);
        cg.scale.setScalar(1.1 + Math.random() * 1.2);
        S.add(cg); clouds.push(cg);
      }

      /* ---------------- panda ---------------- */
      var panda = new T.Group();
      var gBody = new T.SphereGeometry(0.42, 14, 10);
      var gHead = new T.SphereGeometry(0.40, 16, 12);
      var gEar = new T.SphereGeometry(0.14, 10, 8);
      var gPatch = new T.SphereGeometry(0.12, 10, 8);
      var gSmall = new T.SphereGeometry(0.04, 8, 6);
      var gArm = new T.CapsuleGeometry(0.085, 0.32, 4, 8);
      var gLeg = new T.CapsuleGeometry(0.1, 0.26, 4, 8);

      var body = th.mesh(gBody, matWhite, true, false); body.scale.set(0.95, 1.05, 0.86); body.position.set(0, 0.62, 0); panda.add(body);
      var head = th.mesh(gHead, matWhite, true, false); head.position.set(0, 1.24, 0.05); panda.add(head);
      var earL = th.mesh(gEar, matBlack, true, false); earL.position.set(-0.30, 1.53, 0); panda.add(earL);
      var earR = th.mesh(gEar, matBlack, true, false); earR.position.set(0.30, 1.53, 0); panda.add(earR);
      var patchL = th.mesh(gPatch, matBlack, false, false); patchL.scale.set(1, 1.28, 0.42); patchL.position.set(-0.155, 1.28, 0.36); panda.add(patchL);
      var patchR = th.mesh(gPatch, matBlack, false, false); patchR.scale.set(1, 1.28, 0.42); patchR.position.set(0.155, 1.28, 0.36); panda.add(patchR);
      var eyeL = th.mesh(gSmall, matEyeW, false, false); eyeL.position.set(-0.16, 1.29, 0.435); panda.add(eyeL);
      var eyeR = th.mesh(gSmall, matEyeW, false, false); eyeR.position.set(0.16, 1.29, 0.435); panda.add(eyeR);
      var pupL = th.mesh(new T.SphereGeometry(0.02, 8, 6), matEyeB, false, false); pupL.position.set(-0.16, 1.29, 0.468); panda.add(pupL);
      var pupR = th.mesh(new T.SphereGeometry(0.02, 8, 6), matEyeB, false, false); pupR.position.set(0.16, 1.29, 0.468); panda.add(pupR);
      var nose = th.mesh(new T.SphereGeometry(0.06, 8, 6), matBlack, false, false); nose.scale.set(1.3, 0.85, 0.8); nose.position.set(0, 1.15, 0.43); panda.add(nose);
      var cheekL = th.mesh(gSmall, matPink, false, false); cheekL.scale.set(1.6, 1.3, 0.6); cheekL.position.set(-0.255, 1.13, 0.33); panda.add(cheekL);
      var cheekR = th.mesh(gSmall, matPink, false, false); cheekR.scale.set(1.6, 1.3, 0.6); cheekR.position.set(0.255, 1.13, 0.33); panda.add(cheekR);

      var armLP = new T.Group(); armLP.position.set(-0.40, 0.86, 0.10); panda.add(armLP);
      var armLM = th.mesh(gArm, matBlack, true, false); armLM.position.y = -0.18; armLP.add(armLM);
      var armRP = new T.Group(); armRP.position.set(0.40, 0.86, 0.10); panda.add(armRP);
      var armRM = th.mesh(gArm, matBlack, true, false); armRM.position.y = -0.18; armRP.add(armRM);

      var legLP = new T.Group(); legLP.position.set(-0.20, 0.30, 0.10); panda.add(legLP);
      var legLM = th.mesh(gLeg, matBlack, true, false); legLM.position.y = -0.14; legLP.add(legLM);
      var legRP = new T.Group(); legRP.position.set(0.20, 0.30, 0.10); panda.add(legRP);
      var legRM = th.mesh(gLeg, matBlack, true, false); legRM.position.y = -0.14; legRP.add(legRM);

      panda.scale.setScalar(0.86);
      S.add(panda);

      /* falling leaves (3D confetti around the tower) */
      var flutter = [];
      var matFlutters = [th.basic(0x7fd584, { side: T.DoubleSide }), th.basic(0xa8e6a0, { side: T.DoubleSide }), th.basic(0xffe38a, { side: T.DoubleSide })];
      var gFlutter = new T.SphereGeometry(0.07, 5, 3);
      for (var fi = 0; fi < 16; fi++) {
        var fm = th.mesh(gFlutter, matFlutters[fi % 3], false, false);
        fm.scale.set(1.6, 0.2, 0.8);
        fm.position.set(U.rand(-5, 5), U.rand(0, 12), U.rand(-2.5, 3.5));
        fm.userData = { vx: U.rand(-0.25, 0.25), vy: U.rand(0.35, 0.8), ph: U.rand(0, 6) };
        S.add(fm); flutter.push(fm);
      }

      /* ---------------- gameplay helpers ---------------- */
      function hf() { return U.clamp(height / 30, 0, 1); }

      function deflectAt(h) {
        // 각 높이에서의 좌우 변위(m). 기울기가 클수록·높을수록 크게 휘고, 위로 갈수록 더 휜다.
        if (h <= 0) return 0;
        var Href = Math.max(7, height + 9);
        var r = U.clamp(h / Href, 0, 1.8);
        var base = 0.32 * h + 0.62 * h * r;
        var wob = Math.sin(h * 0.5 - animT * 2.3) * 0.07 * (0.35 + 0.65 * hf()) * r * r * 4;
        return tilt * base + wob;
      }
      function slopeAt(h) {
        return Math.atan2(deflectAt(h + 0.25) - deflectAt(h - 0.25), 0.5);
      }

      function popPanda(text, color, size) {
        var p = stage.project(deflectAt(height), height + 1.5, 0.5);
        pops.push({ x: U.clamp(p.x + U.rand(-30, 30), 70, W - 70), y: U.clamp(p.y - 20, 170, 560), text: text, color: color || '#2A2118', life: 0.9, max: 0.9, size: size || 22 });
      }

      function end(headline, detail) {
        if (over) return;
        over = true; falling = false;
        var nodes = Math.floor(height * 2 + 0.0001);
        api.gameOver({
          score: Math.round(height * 100) / 100,
          display: U.fmt1(height),
          unit: 'm',
          headline: headline || fallHead || '균형을 잃었다!',
          detail: (detail ? detail + ' · ' : '') + '마디 ' + nodes + '개 · 최고 균형 ' + maxCombo + ' · 기울기 ' + fallTiltDeg + '°',
          emoji: '🎋'
        });
      }

      function setSub() {
        var deg = Math.round(tilt * 180 / Math.PI);
        var a = Math.abs(tilt);
        var tail = a > LIMIT * 0.85 ? ' · ⚠ 위험!' : (a > WARN ? ' · ⚠ 쏠림!' : (combo > 1 ? ' · 균형 x' + combo : ''));
        api.setSub('기울기 ' + deg + '° · 마디 ' + Math.floor(height * 2 + 0.0001) + '개' + tail);
      }

      function startFall() {
        if (falling || over) return;
        falling = true; fallT = 0; shake = 0.55; slipFlash = 0.9;
        fallDir = tilt >= 0 ? 1 : -1;
        fallHead = fallDir > 0 ? '오른쪽으로 쏠려 꺾였다!' : '왼쪽으로 쏠려 꺾였다!';
        fallTiltDeg = Math.round(Math.min(LIMIT, Math.abs(tilt)) * 180 / Math.PI);
        au.play('snap');
        au.play('slip');
        api.vibrate(70);
        pandaFall.active = true;
        pandaFall.x = deflectAt(height);
        pandaFall.y = height;
        pandaFall.vx = fallDir * 2.4;
        pandaFall.vy = 1.2;
        pandaFall.spin = 0;
        popPanda('꺾였다!', '#C92A2A', 28);
        parts.emit(W / 2, 340, { count: 16, colors: ['#A6E59B', '#57B45F', '#FFE08A', '#FFFFFF'], speed: [90, 260], angle: [0, Math.PI * 2], life: [0.4, 0.8], size: [3, 6], gravity: 380 });
        setSub();
      }

      function tap(side) {
        if (over || falling) return;
        if (t - lastTapT < 0.07) return;
        var dir = side === 'L' ? -1 : 1;
        var f = hf();
        height += SEG;
        climbed = true;
        lastSide = side;
        tilt += dir * 0.04;
        tiltVel += dir * (0.95 + 0.62 * f);
        if (side === 'L') armL = 0.2; else armR = 0.2;
        climbAnim = 0.2;
        au.play(side === 'L' ? 'tapL' : 'tapR');
        api.vibrate(8);
        var p = stage.project(deflectAt(height), height + 0.6, 0.4);
        parts.emit(p.x, p.y, { count: 5, colors: ['#A6E59B', '#57B45F', '#E2F8DB'], speed: [40, 110], angle: [-Math.PI * 0.92, -Math.PI * 0.08], life: [0.3, 0.6], size: [2, 4.5], gravity: 160 });
        if (Math.abs(tilt) < WARN) {
          combo++;
          if (combo > maxCombo) maxCombo = combo;
          if (combo > 0 && combo % 5 === 0) {
            au.play('streak');
            popPanda(combo >= 10 ? ('균형 x' + combo + '!') : '균형 완벽!', '#F08C00', 24);
            parts.emit(p.x, p.y - 26, { count: 8, colors: ['#FFD43B', '#FFA94D', '#FFF3BF'], speed: [70, 170], angle: [0, Math.PI * 2], life: [0.4, 0.8], size: [3, 6], gravity: 180, shape: 'star' });
          }
        } else {
          combo = 0;
        }
        lastTapT = t;
        api.setScore(U.fmt1(height), 'm');
        setSub();
      }

      /* ---------------- per-frame scene updates ---------------- */
      function updateStalk() {
        var startIdx = Math.floor((camH - 5.5) / SEG);
        for (var i = 0; i < SEG_N; i++) {
          var h = (startIdx + i) * SEG;
          var x0 = deflectAt(h), x1 = deflectAt(h + SEG);
          var ang = -Math.atan2(x1 - x0, SEG);
          var vis = h > -0.01;
          var sg = segs[i];
          sg.visible = vis;
          if (vis) { sg.position.set((x0 + x1) / 2, h + SEG / 2, 0); sg.rotation.z = ang; }
          var rr = rings[i];
          rr.visible = vis;
          if (vis) { rr.position.set(x0, h, 0); rr.rotation.z = ang; }
        }
        // leaves every 3 nodes
        var firstCluster = Math.ceil(startIdx / 3) * 3;
        for (var k = 0; k < CLUSTER_N; k++) {
          var ci = firstCluster + k * 3;
          var hh = ci * SEG;
          var xl = deflectAt(hh);
          var sl = Math.atan2(deflectAt(hh + 0.3) - xl, 0.3);
          var dir = (Math.floor(ci / 3) % 2 === 0) ? 1 : -1;
          var la = leaves[k * 2], lb = leaves[k * 2 + 1];
          var lv = hh > 0.4;
          la.visible = lv; lb.visible = lv;
          if (!lv) continue;
          var sway = Math.sin(animT * 2.2 + hh * 0.6) * 0.12;
          la.position.set(xl + dir * 0.36, hh + 0.05, 0.02);
          la.rotation.z = (dir > 0 ? 0.52 : -0.52) - sl + sway;
          lb.position.set(xl + dir * 0.30, hh + 0.02, -0.02);
          lb.rotation.z = (dir > 0 ? 0.22 : -0.22) - sl - sway * 0.7;
        }
      }

      function updatePanda() {
        if (pandaFall.active) {
          var slopeF = 0;
          panda.position.set(pandaFall.x + pandaFall.vx * Math.max(0, fallT - 0.05), pandaFall.y + Math.max(0, pandaFall.vy * fallT - 4.9 * fallT * fallT), 0.34 + fallT * 0.8);
          panda.rotation.z = -fallDir * Math.min(2.4, fallT * 5.5);
          panda.rotation.x = fallT * 2.2;
          armLP.rotation.z = -1.9; armRP.rotation.z = 0.2;
          legLP.rotation.z = -0.5; legRP.rotation.z = 0.6;
          return;
        }
        var px = deflectAt(height);
        var sl = slopeAt(height);
        var bobY = climbAnim > 0 ? Math.sin((1 - climbAnim / 0.2) * Math.PI) * 0.16 : Math.sin(animT * 2.4) * 0.03;
        var shx = shake > 0 ? Math.sin(animT * 70) * 0.05 * (shake / 0.55) : 0;
        panda.position.set(px + shx, height + bobY, 0.34);
        panda.rotation.z = -sl * 0.92;
        panda.rotation.x = 0;
        var step = climbAnim > 0 ? Math.sin((1 - climbAnim / 0.2) * Math.PI) : 0;
        var raiseL = armL > 0 ? Math.sin((1 - armL / 0.2) * Math.PI) : 0;
        var raiseR = armR > 0 ? Math.sin((1 - armR / 0.2) * Math.PI) : 0;
        armLP.rotation.z = -0.55 - raiseL * 1.7;
        armRP.rotation.z = 0.55 + raiseR * 1.7;
        legLP.rotation.z = -0.18 + step * 0.45;
        legRP.rotation.z = 0.18 - step * 0.45;
      }

      function updateAmbient(dtR) {
        // leaves
        for (var i = 0; i < flutter.length; i++) {
          var fm = flutter[i];
          fm.position.y += fm.userData.vy * dtR;
          fm.position.x += (fm.userData.vx + Math.sin(animT * 2 + fm.userData.ph) * 0.35) * dtR;
          fm.rotation.z += dtR * 2.2;
          fm.rotation.x = Math.sin(animT * 3 + fm.userData.ph) * 0.8;
          if (fm.position.y > camH + 12) { fm.position.y = camH - 3; fm.position.x = U.rand(-5, 5); fm.position.z = U.rand(-2.5, 3.5); }
          if (fm.position.y < camH - 4) fm.position.y = camH + 11;
        }
        // background bamboo sway
        for (var b = 0; b < bgStalks.length; b++) {
          bgStalks[b].rotation.z = Math.sin(animT * 0.6 + bgStalks[b].userData.phase) * 0.022;
        }
        for (var c = 0; c < clouds.length; c++) {
          clouds[c].position.x += dtR * 0.5;
          if (clouds[c].position.x > 34) clouds[c].position.x = -34;
        }
      }

      var camX = 0, camRoll = 0;
      function updateCamera(dtR) {
        var targetX = deflectAt(camH + 1.2) * 0.7;
        camX += (targetX - camX) * Math.min(1, dtR * 8);
        var shx = shake > 0 ? Math.sin(animT * 64) * 0.12 * (shake / 0.55) : 0;
        var shy = shake > 0 ? Math.cos(animT * 52) * 0.08 * (shake / 0.55) : 0;
        camera.position.set(camX + shx, camH + 1.25 + shy, 6.2);
        camRoll += (tilt * 0.1 - camRoll) * Math.min(1, dtR * 6);
        camera.up.set(Math.sin(camRoll), 1, 0).normalize();
        camera.lookAt(deflectAt(camH + 2.6) * 0.8, camH + 2.15, 0);
        var wantFov = 56 + Math.min(7, Math.abs(tilt) * 7);
        if (Math.abs(camera.fov - wantFov) > 0.05) { camera.fov += (wantFov - camera.fov) * Math.min(1, dtR * 6); camera.updateProjectionMatrix(); }
        // sun light follows the panda for crisp nearby shadows
        sunLight.position.set(camX + 4.5, camH + 9, 6);
        sunLight.target.position.set(deflectAt(height), height, 0);
      }

      /* ---------------- 2D overlay ---------------- */
      function drawBalanceBar(ctx) {
        var cx = 240, y = 100, halfW = 148;
        var bw = 356, by = 81, bh = 38, bx = cx - bw / 2;
        U.fillRR(ctx, bx, by, bw, bh, 19, 'rgba(255,255,255,.88)');
        U.strokeRR(ctx, bx + 0.75, by + 0.75, bw - 1.5, bh - 1.5, 18.5, 'rgba(46,139,79,.3)', 1.5);
        var tx = cx - halfW, tw = halfW * 2, ty = y - 5, thh = 10;
        U.fillRR(ctx, tx, ty, tw, thh, 5, 'rgba(46,139,79,.14)');
        var safeW = tw * (WARN / LIMIT);
        var warnW = tw * 0.82;
        U.fillRR(ctx, cx - safeW / 2, ty, safeW, thh, 5, 'rgba(64,192,87,.5)');
        ctx.save();
        ctx.beginPath();
        ctx.rect(cx - warnW / 2, ty, (warnW - safeW) / 2, thh);
        ctx.rect(cx + safeW / 2, ty, (warnW - safeW) / 2, thh);
        ctx.clip();
        ctx.fillStyle = 'rgba(250,176,5,.62)';
        ctx.fillRect(cx - warnW / 2, ty, warnW, thh);
        ctx.restore();
        U.fillRR(ctx, tx, ty, (tw - warnW) / 2, thh, 5, 'rgba(240,62,62,.82)');
        U.fillRR(ctx, tx + tw - (tw - warnW) / 2, ty, (tw - warnW) / 2, thh, 5, 'rgba(240,62,62,.82)');
        ctx.fillStyle = 'rgba(46,139,79,.65)';
        ctx.fillRect(cx - 1, ty - 1, 2, thh + 2);

        var u = tilt / LIMIT;
        var uc = U.clamp(u, -1, 1);
        var mx = cx + uc * halfW;
        var a = Math.abs(u);
        var col = a < WARN / LIMIT ? '#2E9E52' : (a < 0.82 ? '#F59F00' : '#E03131');
        if (a > 0.6) {
          ctx.save();
          ctx.globalAlpha = 0.22 + Math.sin(t * 18) * 0.16;
          U.circle(ctx, u > 0 ? tx + tw - 6 : tx + 6, y, 24, '#FF4D4D');
          ctx.restore();
        }
        U.circle(ctx, mx, y + 1.5, 11.5, 'rgba(0,0,0,.2)');
        U.circle(ctx, mx, y, 10.5, col);
        U.circle(ctx, mx, y, 4.2, '#FFFFFF');
        U.text(ctx, '◀', tx - 12, y, { size: 12, color: '#B03636' });
        U.text(ctx, '▶', tx + tw + 12, y, { size: 12, color: '#B03636' });
        U.text(ctx, '기울기 ' + Math.round(tilt * 180 / Math.PI) + '°', cx, by + bh + 13, {
          size: 11.5, color: a > 0.6 ? '#C92A2A' : '#3E7A52', weight: 800, font: '800 11.5px "Noto Sans KR", sans-serif'
        });
      }

      function drawZones(ctx) {
        var y = 646, h = 56, lw = 214;
        var pulse = 0.5 + Math.sin(t * 7) * 0.5;
        drawZone(16, 'L', armL > 0);
        drawZone(W - 16 - lw, 'R', armR > 0);
        function drawZone(x, side, active) {
          var on = active || (tilt * (side === 'L' ? -1 : 1) > WARN * 0.5);
          U.fillRR(ctx, x, y, lw, h, 20, active ? 'rgba(58,155,80,.96)' : 'rgba(255,255,255,.76)');
          if (active) {
            ctx.save(); ctx.globalAlpha = 0.35 + pulse * 0.3;
            U.strokeRR(ctx, x - 3, y - 3, lw + 6, h + 6, 22, '#2E8B4F', 3);
            ctx.restore();
          } else {
            U.strokeRR(ctx, x, y, lw, h, 20, 'rgba(62,155,79,.28)', 2);
          }
          var col = active ? '#FFFFFF' : '#5B6B54';
          var cx = x + lw / 2;
          var label = side === 'L' ? '◀ 왼쪽' : '오른쪽 ▶';
          if (!isTouch) {
            var key = side === 'L' ? 'A' : 'D';
            var kx = cx - 50;
            U.fillRR(ctx, kx - 19, y + 13, 38, 30, 8, active ? 'rgba(255,255,255,.94)' : '#FFFFFF');
            U.strokeRR(ctx, kx - 19, y + 14.5, 38, 30, 8, active ? '#2E8B4F' : 'rgba(62,155,79,.4)', 2);
            U.text(ctx, key, kx, y + 29, { size: 17, color: active ? '#2E8B4F' : '#5B6B54', baseline: 'middle' });
            U.text(ctx, label, cx + 26, y + 29, { size: 20, color: col });
          } else {
            U.text(ctx, label, cx, y + 29, { size: 22, color: col });
          }
        }
      }

      function drawOverlay(ctx) {
        // slip / danger vignette
        var dangerA = Math.abs(tilt) > WARN ? 0.25 + (Math.abs(tilt) / LIMIT) * 0.4 + Math.sin(t * 16) * 0.08 : 0;
        var va = Math.max(slipFlash * 0.55, dangerA);
        if (va > 0.01) {
          ctx.save();
          ctx.globalAlpha = U.clamp(va, 0, 0.85);
          var vg = ctx.createRadialGradient(W / 2, H / 2, 130, W / 2, H / 2, 430);
          vg.addColorStop(0, 'rgba(232,83,47,0)');
          vg.addColorStop(1, 'rgba(232,83,47,.8)');
          ctx.fillStyle = vg;
          ctx.fillRect(0, 0, W, H);
          ctx.restore();
        }

        // height markers projected from the 3D stalk
        var mStart = Math.max(0, Math.floor(camH) + 1);
        for (var m = mStart; m <= camH + 11; m++) {
          if (m % 2 !== 0 || m === 0) continue;
          var pm = stage.project(deflectAt(m), m, 0);
          if (pm.y < 170 || pm.y > 600) continue;
          U.fillRR(ctx, 16, pm.y - 1, 36, 2, 1, 'rgba(46,139,79,.32)');
          U.text(ctx, m + 'm', 56, pm.y, { size: 12, color: 'rgba(46,139,79,.85)', align: 'left', font: '800 12px "Noto Sans KR", sans-serif', weight: 800 });
        }

        drawBalanceBar(ctx);

        if (combo >= 3 && !over) {
          U.fillRR(ctx, 12, 14, 108, 30, 15, 'rgba(42,33,24,.78)');
          U.text(ctx, '🔥 x' + combo, 66, 30, { size: 16, color: '#FFD43B' });
        }

        if (!climbed && !over && !falling) {
          var a = 0.62 + Math.sin(t * 4) * 0.32;
          U.text(ctx, isTouch ? '왼쪽 · 오른쪽 번갈아 탭해 균형 잡기!' : 'A · D 로 균형 잡으며 올라가기!', W / 2, 432, { size: 19, color: '#1F5E33', alpha: a });
          U.text(ctx, '누른 쪽으로 기울어요 · 한쪽만 누르면 꺾여요', W / 2, 460, { size: 13.5, color: '#3E8B56', alpha: a * 0.95, weight: 800, font: '800 13.5px "Noto Sans KR", sans-serif' });
        }
        if (Math.abs(tilt) > WARN && !over && !falling) {
          var wa = 0.65 + Math.sin(t * 16) * 0.35;
          var leftSide = tilt < 0;
          U.fillRR(ctx, W / 2 - 138, 144, 276, 34, 17, 'rgba(201,42,42,' + (0.78 + wa * 0.2) + ')');
          U.text(ctx, leftSide ? '⚠ 왼쪽으로 쏠려요! D를 눌러 균형!' : '⚠ 오른쪽으로 쏠려요! A를 눌러 균형!', W / 2, 161, { size: 14.5, color: '#FFFFFF' });
        }

        for (var p = 0; p < pops.length; p++) {
          var pp = pops[p];
          U.text(ctx, pp.text, pp.x, pp.y, { size: pp.size, color: pp.color, alpha: U.clamp(pp.life / pp.max * 1.4, 0, 1), stroke: '#FFFFFF', strokeW: 5 });
        }
        parts.draw(ctx);
        drawZones(ctx);
      }

      return {
        update: function (dt) {
          t += dt; animT += dt;
          armL = Math.max(0, armL - dt);
          armR = Math.max(0, armR - dt);
          shake = Math.max(0, shake - dt);
          slipFlash = Math.max(0, slipFlash - dt);
          climbAnim = Math.max(0, climbAnim - dt);
          warnCD -= dt;
          camH = U.damp(camH, height, 5, dt);
          if (falling) {
            fallT += dt;
            tiltVel += fallDir * 4.5 * dt;
            tilt += tiltVel * dt;
            tilt = U.clamp(tilt, -1.15, 1.15);
            parts.update(dt);
            for (var fp = pops.length - 1; fp >= 0; fp--) { pops[fp].life -= dt; pops[fp].y -= 42 * dt; if (pops[fp].life <= 0) pops.splice(fp, 1); }
            if (fallT > 0.66) end();
            return;
          }
          if (over) { parts.update(dt); return; }

          // ---- balance physics ----
          var f = hf();
          var netK = 4.6 - 1.8 * f;                 // 복원(스프링) - 불안정(뒤집힌 진자) 합성 강성
          var unst = 0.8 + 1.8 * f;                 // 높이 올라갈수록 중심이 불안정해진다
          var stiff = Math.max(0.2, netK - unst);
          var damp = 1.5 - 0.55 * f;
          var windAmp = 0.32 + 1.15 * f;
          var wind = (Math.sin(t * 0.9 + 0.4) * 0.6 + Math.sin(t * 1.9 + 1.7) * 0.35 + Math.sin(t * 3.1 + 0.7) * 0.15) * windAmp;
          var acc = -stiff * tilt - damp * tiltVel + wind;
          tiltVel += acc * dt;
          tilt += tiltVel * dt;

          if (Math.abs(tilt) > LIMIT) {
            startFall();
          } else if (Math.abs(tilt) > WARN) {
            slipFlash = Math.max(slipFlash, 0.18 + (Math.abs(tilt) / LIMIT) * 0.2);
            if (warnCD <= 0) { au.play('warn'); warnCD = 0.75; }
            combo = 0;
            setSub();
          }
          for (var j = pops.length - 1; j >= 0; j--) { pops[j].life -= dt; pops[j].y -= 42 * dt; if (pops[j].life <= 0) pops.splice(j, 1); }
          parts.update(dt);
        },

        draw: function (ctx) {
          if (disposed) return;
          var now = performance.now();
          var dtR = lastDraw ? Math.min(0.05, Math.max(0, (now - lastDraw) / 1000)) : 0.016;
          lastDraw = now;
          if (over) { animT += dtR; shake = Math.max(0, shake - dtR); }
          updateStalk();
          updatePanda();
          updateAmbient(dtR);
          updateCamera(dtR);
          stage.render();
          drawOverlay(ctx);
        },

        down: function (x) { tap(x < W / 2 ? 'L' : 'R'); },
        move: function () {},
        up: function () {},
        cancel: function () {},
        blur: function () {},
        key: function (code, down, repeat) {
          if (!down || repeat) return true;
          if (code === 'KeyA' || code === 'ArrowLeft') tap('L');
          else if (code === 'KeyD' || code === 'ArrowRight') tap('R');
          return true;
        },
        forceEnd: function () { end('테스트 종료'); },
        debug: function () {
          return {
            t: t, height: height, camH: camH, tilt: tilt, tiltVel: tiltVel, tiltDeg: Math.round(tilt * 180 / Math.PI),
            lastSide: lastSide, combo: combo, maxCombo: maxCombo, over: over, falling: falling,
            score: Math.round(height * 100) / 100, pops: pops.length, webgl: true, limit: LIMIT, warn: WARN
          };
        },
        destroy: function () {
          disposed = true;
          parts.clear();
          stage.dispose();
        }
      };
    }
  });
})();
