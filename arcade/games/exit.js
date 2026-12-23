/* 🏃 사람 피해서 출구까지! — 3D 지하철역/쇼핑몰 복도를 뚫고 EXIT 게이트까지 최단 시간 돌파!
   (PC: A/D 좌우 · W/↑ 가속 · Space 대시, 모바일: 좌우 드래그 · 위로 스와이프/⚡ 버튼) */
(function () {
  'use strict';
  var W = 480, H = 720, U = QA.util, au = QA.audio, Particles = QA.Particles;
  var GOAL = 100, TIME_LIMIT = 30, FAR = 15, HORIZON = 150, PY = 640;
  var BASE_SPEED = 6.4, BOOST_MUL = 1.26;
  var LANE_X = 2.15; // 3D 미터: lane(-0.86..0.86) → x(-1.85..1.85m)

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
    rule: '사람·폰 좀비·짐 카트를 좌우로 피해 EXIT까지! 30초 안에 도착하면 기록!',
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
    three3d: true,
    create: function (api) {
      var isTouch = api.isTouch;
      var stage = (QA.three && window.THREE) ? QA.three.createStage({ fov: 58, near: 0.1, far: 90, shadows: true }) : null;
      if (!stage) return QA.three.fallback(api, '🏃');
      var T = window.THREE, th = QA.three, S = stage.scene, camera = stage.camera;

      var t = 0, animT = 0, lastDraw = 0, over = false, disposed = false;
      var elapsed = 0, dist = 0, lane = 0, targetLane = 0;
      var hits = 0, dashes = 0, invuln = 0, slowT = 0, dashT = 0, dashCD = 0, shake = 0;
      var keyLeft = false, keyRight = false, keyBoost = false;
      var ptrDown = false, ptrId = null, startX = 0, startY = 0, ptrBtnDown = false, swiped = false;
      var parts = new Particles(), pops = [], finished = false;
      var hintT = 4.5;
      var runPhase = 0, camFov = 58;

      /* ---------------- world layout ---------------- */
      var ZONES = [
        { from: -8, to: 33, wall: 0xa9d8cc, low: 0x86c2b4, floor: 0xeefaf5, ceil: 0xd8efe9, accent: 0x1e9e88, bg: 0xcdebe4, name: '지하철 연결통로' },
        { from: 33, to: 66, wall: 0xf2d3a4, low: 0xdcb478, floor: 0xfff3e0, ceil: 0xfbe7c8, accent: 0xd97706, bg: 0xffe8c4, name: '쇼핑몰 중앙홀' },
        { from: 66, to: 108, wall: 0xb9aef5, low: 0x9c8ee6, floor: 0xf1edff, ceil: 0xe4ddff, accent: 0x6741d9, bg: 0xe3dcff, name: '출구 계단' }
      ];
      S.background = new T.Color(ZONES[0].bg);
      S.fog = new T.Fog(ZONES[0].bg, 17, 46);

      S.add(new T.HemisphereLight(0xfdfbff, 0x8f88a8, 1.1));
      var sunLight = new T.DirectionalLight(0xfff6e6, 1.85);
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.set(1024, 1024);
      sunLight.shadow.camera.near = 1; sunLight.shadow.camera.far = 26;
      sunLight.shadow.camera.left = -6; sunLight.shadow.camera.right = 6;
      sunLight.shadow.camera.top = 7; sunLight.shadow.camera.bottom = -6;
      sunLight.shadow.bias = -0.0016;
      S.add(sunLight); S.add(sunLight.target);

      var matCache = {};
      function matOf(hex) { if (!matCache[hex]) matCache[hex] = th.lambert(hex); return matCache[hex]; }
      function hexNum(s) { return parseInt(String(s).replace('#', ''), 16); }

      // floor tile texture (tinted per zone)
      var floorTexSrc = th.canvasTex(128, 128, function (g) {
        g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 128);
        g.fillStyle = '#efefef'; g.fillRect(0, 0, 64, 64); g.fillRect(64, 64, 64, 64);
        g.strokeStyle = '#d5d5d5'; g.lineWidth = 3;
        g.strokeRect(1.5, 1.5, 125, 125);
        g.beginPath(); g.moveTo(64, 0); g.lineTo(64, 128); g.moveTo(0, 64); g.lineTo(128, 64); g.stroke();
      });
      var wallBandTex = th.canvasTex(128, 64, function (g) {
        g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 64);
        g.fillStyle = '#e6e6e6'; g.fillRect(0, 18, 128, 6);
        g.strokeStyle = '#d2d2d2'; g.lineWidth = 3;
        g.beginPath(); g.moveTo(0, 50); g.lineTo(128, 50); g.stroke();
      }, { repeat: [1, 1] });

      function makeFloorMat(z) {
        var tex = floorTexSrc.clone(); tex.needsUpdate = true;
        tex.wrapS = tex.wrapT = T.RepeatWrapping;
        tex.repeat.set(3, (z.to - z.from) / 1.7);
        if ('colorSpace' in tex && T.SRGBColorSpace) tex.colorSpace = T.SRGBColorSpace;
        return new T.MeshLambertMaterial({ color: z.floor, map: tex });
      }

      ZONES.forEach(function (z) {
        var len = z.to - z.from, mid = (z.from + z.to) / 2;
        var floor = th.mesh(new T.PlaneGeometry(5.7, len), makeFloorMat(z), false, true);
        floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, mid); S.add(floor);
        var ceil = th.mesh(new T.BoxGeometry(6.2, 0.15, len), th.lambert(z.ceil, { flat: false, emissive: z.ceil, emissiveIntensity: 0.6 }), false, false);
        ceil.position.set(0, 3.55, mid); S.add(ceil);
        [-1, 1].forEach(function (sx) {
          var w = th.mesh(new T.BoxGeometry(0.3, 3.5, len), th.lambert(z.wall, { flat: false }), false, false);
          w.position.set(sx * 2.95, 1.75, mid); S.add(w);
          var band = th.mesh(new T.BoxGeometry(0.36, 0.55, len), th.lambert(z.low, { flat: false }), false, true);
          band.position.set(sx * 2.78, 0.275, mid); S.add(band);
          // accent base line
          var line = th.mesh(new T.BoxGeometry(0.05, 0.1, len), th.basic(z.accent), false, false);
          line.position.set(sx * 2.6, 0.56, mid); S.add(line);
        });
      });

      // ceiling light strips
      var matLight = th.basic(0xfffbe8);
      var gLight = new T.BoxGeometry(0.95, 0.05, 0.3);
      for (var lz = 0; lz < 27; lz++) {
        var ls = th.mesh(gLight, matLight, false, false);
        ls.position.set(0, 3.45, lz * 4 + 1); S.add(ls);
      }

      // floor lane guides
      [-1, 1].forEach(function (sx) {
        var edge = th.mesh(new T.BoxGeometry(0.06, 0.02, 112), th.lambert(0x2a9d8f, { transparent: true, opacity: 0.5 }), false, false);
        edge.position.set(sx * 2.15, 0.015, 50); S.add(edge);
      });
      for (var bl = -2; bl <= 2; bl++) {
        if (bl === 0) continue;
        var bline = th.mesh(new T.BoxGeometry(0.03, 0.015, 112), th.lambert(0x8a84a8, { transparent: true, opacity: 0.28 }), false, false);
        bline.position.set(bl * 0.4 * LANE_X, 0.012, 50); S.add(bline);
      }

      // posters on the walls
      var posterThemes = [
        ['#FF8FA3', '#FFFFFF', '#FFD9E0', 'SALE'],
        ['#7CC6FF', '#FFFFFF', '#D6EEFF', 'OPEN'],
        ['#FFD43B', '#C2410C', '#FFF0B8', '50%'],
        ['#95DB9C', '#FFFFFF', '#DDF5DF', 'NEW']
      ];
      var posterMats = posterThemes.map(function (p) {
        return new T.MeshBasicMaterial({
          map: th.canvasTex(128, 168, function (g) {
            g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 168);
            g.fillStyle = p[0]; g.fillRect(7, 7, 114, 154);
            g.fillStyle = p[1]; g.beginPath(); g.arc(64, 60, 32, 0, Math.PI * 2); g.fill();
            g.fillStyle = p[0]; g.beginPath(); g.arc(64, 60, 20, 0, Math.PI * 2); g.fill();
            g.fillStyle = p[2]; g.fillRect(22, 106, 84, 16); g.fillRect(34, 130, 60, 10);
            g.fillStyle = p[1]; g.font = '900 22px Arial, sans-serif'; g.textAlign = 'center'; g.fillText(p[3], 64, 68);
          })
        });
      });
      var gPoster = new T.PlaneGeometry(1.05, 1.38);
      for (var pi = 0; pi < 13; pi++) {
        var pz = 4 + pi * 7.2;
        var side = pi % 2 === 0 ? -1 : 1;
        var pm = th.mesh(gPoster, posterMats[pi % posterMats.length], false, false);
        pm.position.set(side * 2.77, 1.9, pz);
        pm.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
        S.add(pm);
      }

      // zone boundary pillars
      [33, 66].forEach(function (pz2) {
        [-1, 1].forEach(function (sx) {
          var pil = th.mesh(new T.BoxGeometry(0.34, 3.5, 0.34), th.lambert(0x6c63a8, { flat: false }), false, false);
          pil.position.set(sx * 2.72, 1.75, pz2); S.add(pil);
        });
      });

      // hanging EXIT direction signs
      var signTex = th.canvasTex(256, 72, function (g) {
        g.fillStyle = '#1f9c6e'; g.fillRect(0, 0, 256, 72);
        g.strokeStyle = '#b8f8dc'; g.lineWidth = 4; g.strokeRect(4, 4, 248, 64);
        g.fillStyle = '#ffffff'; g.font = '900 34px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText('EXIT  🚪  →', 128, 38);
      });
      var signMat = new T.MeshBasicMaterial({ map: signTex, side: T.DoubleSide });
      [20, 58, 90].forEach(function (sz) {
        var sg = th.mesh(new T.PlaneGeometry(2.1, 0.6), signMat, false, false);
        sg.position.set(0, 2.95, sz); sg.rotation.y = Math.PI; S.add(sg);
        var bar = th.mesh(new T.BoxGeometry(0.06, 0.35, 0.06), th.lambert(0x4d4d5c), false, false);
        bar.position.set(-0.7, 3.25, sz); S.add(bar);
        var bar2 = bar.clone(); bar2.position.x = 0.7; S.add(bar2);
      });

      // EXIT gate at 100m
      var gate = new T.Group();
      var gMat = th.lambert(0x1f9c6e);
      [-1.35, 1.35].forEach(function (gx) {
        var col = th.mesh(new T.BoxGeometry(0.5, 3.1, 0.5), gMat, false, false);
        col.position.set(gx, 1.55, 100); gate.add(col);
      });
      var beam = th.mesh(new T.BoxGeometry(3.3, 0.55, 0.55), gMat, false, false);
      beam.position.set(0, 3.15, 100); gate.add(beam);
      var glow = th.mesh(new T.PlaneGeometry(2.3, 2.8), th.basic(0xb8f8dc), false, false);
      glow.position.set(0, 1.45, 100.06); gate.add(glow);
      var glowOuter = th.mesh(new T.PlaneGeometry(3.0, 3.4), th.basic(0x7cf5c4, { transparent: true, opacity: 0.35 }), false, false);
      glowOuter.position.set(0, 1.55, 100.03); gate.add(glowOuter);
      var exitTex = th.canvasTex(256, 96, function (g) {
        g.fillStyle = '#0b6b4b'; g.fillRect(0, 0, 256, 96);
        g.fillStyle = '#ffffff'; g.font = '900 46px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText('EXIT', 128, 50);
      });
      var exitSign = th.mesh(new T.PlaneGeometry(2.2, 0.8), new T.MeshBasicMaterial({ map: exitTex }), false, false);
      exitSign.position.set(0, 3.75, 99.9); exitSign.rotation.y = Math.PI; gate.add(exitSign);
      var exitBack = th.mesh(new T.PlaneGeometry(2.2, 0.8), th.basic(0x0b6b4b), false, false);
      exitBack.position.set(0, 3.75, 100.0); gate.add(exitBack);
      var floorGlow = th.mesh(new T.PlaneGeometry(3.2, 2.6), th.basic(0x7cf5c4, { transparent: true, opacity: 0.3 }), false, false);
      floorGlow.rotation.x = -Math.PI / 2; floorGlow.position.set(0, 0.03, 98.2); gate.add(floorGlow);
      S.add(gate);

      /* ---------------- shared geometry ---------------- */
      var gLegP = new T.BoxGeometry(0.2, 0.56, 0.22);
      var gBodyP = new T.BoxGeometry(0.6, 0.66, 0.36);
      var gArmP = new T.BoxGeometry(0.16, 0.5, 0.18);
      var gHeadP = new T.SphereGeometry(0.28, 12, 10);
      var gCapP = new T.SphereGeometry(0.3, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
      var gBagP = new T.BoxGeometry(0.5, 0.52, 0.26);

      var gLeg = new T.BoxGeometry(0.19, 0.7, 0.21);
      var gBodyO = new T.BoxGeometry(0.56, 0.68, 0.36);
      var gArmO = new T.BoxGeometry(0.16, 0.5, 0.18);
      var gHeadO = new T.SphereGeometry(0.25, 10, 8);
      var gHairO = new T.SphereGeometry(0.265, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
      var gCartBody = new T.BoxGeometry(1.0, 0.85, 0.7);
      var gCartBag = new T.BoxGeometry(0.72, 0.5, 0.5);
      var gCartBar = new T.BoxGeometry(0.95, 0.08, 0.08);
      var gWheel = new T.CylinderGeometry(0.13, 0.13, 0.1, 10);
      var gPhone = new T.BoxGeometry(0.18, 0.28, 0.04);

      function limb(geo, mat, px, py, len, cast) {
        var g = new T.Group();
        g.position.set(px, py, 0);
        var m = th.mesh(geo, mat, cast !== false, false);
        m.position.y = -len / 2;
        g.add(m);
        return g;
      }

      /* ---------------- player ---------------- */
      var player = new T.Group();
      var matSkin = matOf(0xffe0c2), matPants = matOf(0x3a2f66);
      var pLegL = limb(gLegP, matPants, -0.16, 0.74, 0.56);
      var pLegR = limb(gLegP, matPants, 0.16, 0.74, 0.56);
      var pArmL = limb(gArmP, matSkin, -0.4, 1.34, 0.5);
      var pArmR = limb(gArmP, matSkin, 0.4, 1.34, 0.5);
      player.add(pLegL); player.add(pLegR); player.add(pArmL); player.add(pArmR);
      var pBody = th.mesh(gBodyP, matOf(0x6741d9), true, false); pBody.position.y = 1.06; player.add(pBody);
      var pBag = th.mesh(gBagP, matOf(0xffd43b), true, false); pBag.position.set(0, 1.12, -0.3); player.add(pBag);
      var pPocket = th.mesh(new T.BoxGeometry(0.26, 0.2, 0.06), matOf(0xf2a900), false, false); pPocket.position.set(0, 1.04, -0.45); player.add(pPocket);
      var pHead = th.mesh(gHeadP, matSkin, true, false); pHead.position.y = 1.62; player.add(pHead);
      var pCap = th.mesh(gCapP, matOf(0xff6b4a), true, false); pCap.position.y = 1.66; pCap.rotation.x = -0.1; player.add(pCap);
      var pBrim = th.mesh(new T.BoxGeometry(0.36, 0.06, 0.24), matOf(0xd9480f), false, false); pBrim.position.set(0, 1.68, 0.3); player.add(pBrim);
      S.add(player);

      /* ---------------- obstacles ---------------- */
      var slots = [-0.8, -0.4, 0, 0.4, 0.8];
      var obstacles = [];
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

      function makeObstacle(o) {
        var grp = new T.Group();
        if (o.type === 'cart') {
          var cb = th.mesh(gCartBody, matOf(0x9aa7b8), true, false); cb.position.y = 0.78; grp.add(cb);
          var bag = th.mesh(gCartBag, matOf(hexNum(o.col)), true, false); bag.position.set(0, 1.42, 0); grp.add(bag);
          var lid = th.mesh(gCartBag, matOf(0xff6b4a), false, false); lid.scale.set(0.5, 0.4, 0.5); lid.position.set(0, 1.72, 0); grp.add(lid);
          var bar = th.mesh(gCartBar, matOf(0x6c7a8c), false, false); bar.position.set(0, 1.65, -0.3); grp.add(bar);
          [[-0.4, -0.24], [0.4, -0.24], [-0.4, 0.24], [0.4, 0.24]].forEach(function (w) {
            var wm = th.mesh(gWheel, matOf(0x2a2118), false, false);
            wm.rotation.z = Math.PI / 2; wm.position.set(w[0], 0.13, w[1]); grp.add(wm);
          });
          grp.userData.parts = null;
          return grp;
        }
        var kid = o.type === 'kid';
        var shirt = matOf(hexNum(o.col));
        var legL = limb(gLeg, matOf(0x3a3560), -0.14, 0.72, 0.7, false);
        var legR = limb(gLeg, matOf(0x3a3560), 0.14, 0.72, 0.7, false);
        grp.add(legL); grp.add(legR);
        var body = th.mesh(gBodyO, shirt, true, false); body.position.y = 1.07; grp.add(body);
        var armL = limb(gArmO, matSkin, -0.36, 1.33, 0.5, false);
        var armR = limb(gArmO, matSkin, 0.36, 1.33, 0.5, false);
        grp.add(armL); grp.add(armR);
        var head = th.mesh(gHeadO, matSkin, true, false); head.position.y = 1.65; grp.add(head);
        var hair = th.mesh(gHairO, matOf(kid ? 0xff6b4a : 0x3a3560), false, false); hair.position.y = 1.67; hair.rotation.x = -0.12; grp.add(hair);
        if (o.type === 'phone') {
          var ph = th.mesh(gPhone, th.basic(0x8fe3ff), false, false);
          ph.scale.set(1.15, 1.15, 1.3);
          ph.position.set(-0.8, 1.26, 0.2); ph.rotation.y = 0.5; grp.add(ph);
          var phGlow = th.mesh(new T.SphereGeometry(0.16, 8, 6), th.basic(0x9ee7ff, { transparent: true, opacity: 0.35 }), false, false);
          phGlow.position.set(-0.8, 1.28, 0.2); grp.add(phGlow);
          head.rotation.x = 0.32;
          armL.rotation.z = -1.02; armR.rotation.x = -0.4;
        } else if (o.type === 'walker') {
          var bag2 = th.mesh(gCartBag, matOf(0xffb84d), false, false);
          bag2.scale.set(0.44, 0.6, 0.4); bag2.position.set(-0.42, 1.06, 0.02); grp.add(bag2);
        }
        if (kid) grp.scale.setScalar(0.62);
        grp.userData.parts = { legL: legL, legR: legR, armL: armL, armR: armR, head: head, phone: o.type === 'phone' };
        return grp;
      }
      for (var oi = 0; oi < obstacles.length; oi++) {
        obstacles[oi].mesh = makeObstacle(obstacles[oi]);
        obstacles[oi].mesh.visible = false;
        S.add(obstacles[oi].mesh);
      }

      /* ---------------- gameplay logic (same rules as 2D) ---------------- */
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

      /* ---------------- 3D sync ---------------- */
      function zoneIndex() { return dist < 33 ? 0 : dist < 66 ? 1 : 2; }

      function syncObstacles() {
        for (var i = 0; i < obstacles.length; i++) {
          var o = obstacles[i];
          var rel = o.dist - dist;
          var vis = rel > -0.55 && rel < 17.5 && dist < GOAL + 0.5;
          o.mesh.visible = vis;
          if (o.bumpT > 0) o.bumpT = Math.max(0, o.bumpT - 0.016);
          if (!vis) continue;
          var laneNow = o.lane + o.amp * Math.sin(t * o.freq * Math.PI * 2 + o.phase);
          var bumpK = o.bumpT > 0 ? Math.sin((0.55 - o.bumpT) * 18) : 0;
          o.mesh.position.set(-laneNow * LANE_X, Math.abs(bumpK) * 0.22, o.dist);
          o.mesh.rotation.z = bumpK * (o.lane > lane ? 1 : -1) * 0.45;
          var p = o.mesh.userData.parts;
          if (p) {
            var sp = o.type === 'kid' ? 14 : 8.5;
            var sw = Math.sin(animT * sp + o.seed) * (o.type === 'kid' ? 0.9 : 0.55);
            p.legL.rotation.x = sw; p.legR.rotation.x = -sw;
            if (!p.phone) { p.armL.rotation.x = -sw * 0.8; p.armR.rotation.x = sw * 0.8; }
          else { p.armR.rotation.x = sw * 0.4; }
            if (o.type === 'phone') p.head.rotation.x = 0.32 + Math.sin(animT * 3 + o.seed) * 0.05;
          }
        }
      }

      function syncPlayer(dtR) {
        var spd = BASE_SPEED * (keyBoost ? BOOST_MUL : 1) * (slowT > 0 ? 0.45 : 1);
        if (dashT > 0) spd += 15;
        runPhase += dtR * (6 + spd * 1.15);
        var run = Math.sin(runPhase) * (dashT > 0 ? 1.05 : 0.8);
        pLegL.rotation.x = run; pLegR.rotation.x = -run;
        pArmL.rotation.x = -run * 0.85; pArmR.rotation.x = run * 0.85;
        var lean = U.clamp((targetLane - lane) * 0.35, -0.25, 0.25);
        var bob = Math.abs(Math.sin(runPhase)) * 0.06;
        player.position.set(-lane * LANE_X, bob, dist);
        player.rotation.z = lean * 0.55;
        player.rotation.x = (keyBoost ? 0.16 : 0.08) + (dashT > 0 ? 0.2 : 0);
        player.rotation.y = -lean * 0.25;
        player.visible = !(invuln > 0 && Math.floor(t * 16) % 2 === 0);
        if (dashT > 0) player.rotation.x += 0.15;
      }

      function updateCamera(dtR) {
        var zi = zoneIndex();
        var bgT = new T.Color(ZONES[zi].bg);
        S.background.lerp(bgT, Math.min(1, dtR * 4));
        S.fog.color.copy(S.background);
        var shx = shake > 0 ? Math.sin(animT * 72) * 0.14 * (shake / 0.42) : 0;
        var shy = shake > 0 ? Math.cos(animT * 58) * 0.1 * (shake / 0.42) : 0;
        var tx = -lane * LANE_X * 0.62;
        camera.position.x += (tx - camera.position.x) * Math.min(1, dtR * 8);
        camera.position.y = 2.5 + shy;
        camera.position.z = dist - 4.4 + shx;
        camera.up.set(0, 1, 0);
        camera.lookAt(-lane * LANE_X * 0.62, 1.22, dist + 5.6);
        var wantFov = 58 + (keyBoost ? 3 : 0) + (dashT > 0 ? 7 : 0) - (slowT > 0 ? 4 : 0);
        camFov += (wantFov - camFov) * Math.min(1, dtR * 6);
        if (Math.abs(camera.fov - camFov) > 0.03) { camera.fov = camFov; camera.updateProjectionMatrix(); }
        sunLight.position.set(-lane * LANE_X + 4, 9.5, dist + 1.5);
        sunLight.target.position.set(-lane * LANE_X, 0, dist + 0.5);
      }

      /* ---------------- 2D overlay ---------------- */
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

      function drawOverlay(ctx) {
        // speed lines when boosting / dashing
        if ((keyBoost || dashT > 0) && !over) {
          ctx.save();
          ctx.globalAlpha = 0.28 + Math.sin(t * 34) * 0.1;
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineCap = 'round';
          for (var si = 0; si < 12; si++) {
            var ang = (si / 12) * Math.PI * 2 + t * 1.5;
            var r0 = 250 + (si % 3) * 26 + Math.sin(t * 20 + si) * 8;
            var len = 46 + (si % 4) * 16;
            var x0 = 240 + Math.cos(ang) * r0, y0 = 390 + Math.sin(ang) * r0 * 1.25;
            var x1 = 240 + Math.cos(ang) * (r0 + len), y1 = 390 + Math.sin(ang) * (r0 + len) * 1.25;
            ctx.lineWidth = 2.5 + (si % 3);
            ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
          }
          ctx.restore();
        }

        var zi = zoneIndex();
        U.fillRR(ctx, 16, 16, 170, 40, 20, 'rgba(255,255,255,.88)');
        U.strokeRR(ctx, 16, 16, 170, 40, 20, 'rgba(103,65,217,.3)', 2);
        U.text(ctx, '🏁 ' + Math.min(GOAL, Math.floor(dist)) + 'm / 100m', 101, 37, { size: 18, color: '#4C2FC4' });
        ctx.save();
        ctx.globalAlpha = 0.92;
        U.fillRR(ctx, 196, 16, 180, 40, 20, 'rgba(20,16,46,.72)');
        U.text(ctx, ZONES[zi].name, 286, 37, { size: 14, color: '#FFF3D9', weight: 800, font: '800 14px "Noto Sans KR", sans-serif' });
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
          ctx.globalAlpha = Math.min(0.2, slowT * 0.22);
          var svg = ctx.createRadialGradient(W / 2, H / 2, 110, W / 2, H / 2, 430);
          svg.addColorStop(0, 'rgba(232,83,47,0)'); svg.addColorStop(1, 'rgba(232,83,47,.95)');
          ctx.fillStyle = svg;
          ctx.fillRect(0, 0, W, H);
          ctx.restore();
        }
        if (shake > 0) {
          ctx.save();
          ctx.globalAlpha = (shake / 0.42) * 0.16;
          ctx.fillStyle = '#FF4D4D';
          ctx.fillRect(0, 0, W, H);
          ctx.restore();
        }
      }

      return {
        update: function (dt) {
          t += dt; animT += dt;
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
          if (keyLeft) targetLane -= 2.1 * dt;
          if (keyRight) targetLane += 2.1 * dt;
          targetLane = U.clamp(targetLane, -0.86, 0.86);
          lane = U.damp(lane, targetLane, 16, dt);

          var spd = BASE_SPEED * (keyBoost ? BOOST_MUL : 1) * (slowT > 0 ? 0.45 : 1);
          if (dashT > 0) spd += 15 * (0.35 + dashT / 0.34);
          dist += spd * dt;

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
          if (disposed) return;
          var now = performance.now();
          var dtR = lastDraw ? Math.min(0.05, Math.max(0, (now - lastDraw) / 1000)) : 0.016;
          lastDraw = now;
          if (over) animT += dtR;
          syncObstacles();
          syncPlayer(dtR);
          updateCamera(dtR);
          stage.render();
          drawOverlay(ctx);
        },

        down: function (x, y) {
          if (over) return;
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
        debug: function () {
          return {
            t: t, elapsed: elapsed, dist: dist, lane: lane, targetLane: targetLane, hits: hits, dashes: dashes,
            dashCD: dashCD, dashT: dashT, slowT: slowT, invuln: invuln, over: over, webgl: true,
            obstacles: obstacles.length,
            near: obstacles.filter(function (o) { var rel = o.dist - dist; return rel > -0.6 && rel < 11; }).map(function (o) { return { rel: o.dist - dist, lane: o.lane, halfW: o.halfW, amp: o.amp, freq: o.freq, phase: o.phase }; })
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
