/* 1초겜 아케이드 · Three.js 3D stage helper (shared by the 3D games)
   - Creates a WebGL canvas layered under the 2D #gameCanvas (2D canvas keeps pointer input + HUD overlay)
   - CSP-safe: uses the locally bundled vendor/three.min.js only (no CDN, no eval)
   - Full dispose on destroy (renderer.dispose + forceContextLoss + DOM removal) */
(function () {
  'use strict';
  var W = 480, H = 720;
  // three.min.js는 첫 3D 게임 실행 시 지연 로드되므로, 모듈 로드 시점이 아니라 사용 시점에 window.THREE를 읽는다
  var THREE = null;

  function matFromHex(hex) {
    THREE = window.THREE || THREE;
    return new THREE.Color(String(hex));
  }

  function createStage(opts) {
    opts = opts || {};
    THREE = window.THREE || null;
    if (!THREE) return null;
    var wrap = document.getElementById('canvasWrap');
    var base = document.getElementById('gameCanvas');
    if (!wrap || !base) return null;

    // remove any stale GL canvas from an earlier run (safety)
    var stale = wrap.querySelectorAll('canvas.gl-canvas');
    for (var s = 0; s < stale.length; s++) stale[s].parentNode.removeChild(stale[s]);

    var glCanvas = document.createElement('canvas');
    glCanvas.className = 'gl-canvas';
    glCanvas.setAttribute('aria-hidden', 'true');
    glCanvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;z-index:0;pointer-events:none;background:#000';
    wrap.insertBefore(glCanvas, base);

    var prevPos = base.style.position, prevZ = base.style.zIndex, prevBg = base.style.background;
    base.style.position = 'relative'; base.style.zIndex = '1'; base.style.background = 'transparent';
    wrap.classList.add('has-gl');

    var renderer = null;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: glCanvas,
        antialias: opts.antialias !== false,
        alpha: false,
        powerPreference: 'high-performance'
      });
      if (!renderer.getContext()) throw new Error('no webgl context');
    } catch (e) {
      if (renderer) { try { renderer.dispose(); if (renderer.forceContextLoss) renderer.forceContextLoss(); } catch (e2) {} }
      if (glCanvas.parentNode) glCanvas.parentNode.removeChild(glCanvas);
      base.style.position = prevPos; base.style.zIndex = prevZ; base.style.background = prevBg;
      wrap.classList.remove('has-gl');
      return null;
    }

    var dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    renderer.setPixelRatio(dpr);
    renderer.setSize(W, H, false);
    renderer.shadowMap.enabled = opts.shadows !== false;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    if ('outputColorSpace' in renderer && THREE.SRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;
    if (opts.toneMapping) {
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = opts.exposure || 1.1;
    }

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(opts.fov || 55, W / H, opts.near || 0.1, opts.far || 220);
    camera.position.set(0, 2, 6);
    camera.lookAt(0, 1, 0);

    var disposed = false;
    var _v = new THREE.Vector3();

    return {
      ok: true,
      W: W, H: H,
      renderer: renderer, scene: scene, camera: camera, canvas: glCanvas,
      project: function (x, y, z) {
        _v.set(x, y, z).project(camera);
        return { x: (_v.x * 0.5 + 0.5) * W, y: (-_v.y * 0.5 + 0.5) * H, z: _v.z, vis: _v.z > -1 && _v.z < 1 };
      },
      render: function () {
        if (disposed) return;
        try { renderer.render(scene, camera); } catch (e) {}
      },
      dispose: function () {
        if (disposed) return;
        disposed = true;
        try {
          scene.traverse(function (o) {
            if (o.geometry && o.geometry.dispose) o.geometry.dispose();
            if (o.material) {
              var mats = Array.isArray(o.material) ? o.material : [o.material];
              for (var i = 0; i < mats.length; i++) {
                var m = mats[i];
                if (!m) continue;
                if (m.map && m.map.dispose) m.map.dispose();
                if (m.dispose) m.dispose();
              }
            }
          });
        } catch (e) {}
        try { renderer.dispose(); if (renderer.forceContextLoss) renderer.forceContextLoss(); } catch (e) {}
        if (glCanvas.parentNode) glCanvas.parentNode.removeChild(glCanvas);
        base.style.position = prevPos; base.style.zIndex = prevZ; base.style.background = prevBg;
        wrap.classList.remove('has-gl');
      }
    };
  }

  /* Shared material / geometry builders */
  function lambert(color, o) {
    o = o || {};
    var params = { color: color };
    if (o.flat !== false) params.flatShading = true;
    if (o.transparent) { params.transparent = true; params.opacity = o.opacity == null ? 1 : o.opacity; }
    if (o.side) params.side = o.side;
    if (o.depthWrite === false) params.depthWrite = false;
    var m = new THREE.MeshLambertMaterial(params);
    if (o.emissive !== undefined) {
      m.emissive = new THREE.Color(o.emissive);
      m.emissiveIntensity = o.emissiveIntensity == null ? 1 : o.emissiveIntensity;
    }
    return m;
  }
  function phong(color, o) {
    o = o || {};
    var params = {
      color: color,
      flatShading: o.flat !== false,
      shininess: o.shininess == null ? 60 : o.shininess,
      specular: o.specular == null ? 0x555555 : o.specular
    };
    if (o.transparent) { params.transparent = true; params.opacity = o.opacity == null ? 1 : o.opacity; }
    if (o.side) params.side = o.side;
    var m = new THREE.MeshPhongMaterial(params);
    if (o.emissive !== undefined) {
      m.emissive = new THREE.Color(o.emissive);
      m.emissiveIntensity = o.emissiveIntensity == null ? 1 : o.emissiveIntensity;
    }
    return m;
  }
  function basic(color, o) {
    o = o || {};
    var params = { color: color };
    if (o.transparent) { params.transparent = true; params.opacity = o.opacity == null ? 1 : o.opacity; }
    if (o.fog === false) params.fog = false;
    if (o.side) params.side = o.side;
    if (o.depthWrite === false) params.depthWrite = false;
    return new THREE.MeshBasicMaterial(params);
  }
  function mesh(geo, mat, cast, receive) {
    var m = new THREE.Mesh(geo, mat);
    if (cast) m.castShadow = true;
    if (receive) m.receiveShadow = true;
    return m;
  }
  function canvasTex(w, h, draw, o) {
    o = o || {};
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var x = c.getContext('2d');
    draw(x, w, h);
    var tex = new THREE.CanvasTexture(c);
    if ('colorSpace' in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    if (o.repeat) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      if (Array.isArray(o.repeat)) tex.repeat.set(o.repeat[0], o.repeat[1]);
    }
    tex.anisotropy = 4;
    return tex;
  }

  /* Safe 2D fallback shown when WebGL / Three.js is unavailable */
  function fallback(api, emoji) {
    var t = 0, over = false;
    function finish() {
      if (over) return;
      over = true;
      api.gameOver({
        score: 0, display: '0', unit: '', noRank: true,
        headline: '3D를 표시할 수 없어요',
        detail: '이 게임은 WebGL(3D)을 지원하는 브라우저에서 다시 열어 주세요.',
        emoji: emoji || '🎮'
      });
    }
    return {
      update: function (dt) { t += dt; },
      draw: function (ctx) {
        var g = ctx.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, '#E9E4FF'); g.addColorStop(1, '#FFF3DC');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        var U = QA.util;
        U.text(ctx, emoji || '🎮', W / 2, 300, { size: 64 });
        U.text(ctx, '3D 그래픽(WebGL)을 켤 수 없어요', W / 2, 392, { size: 22, color: '#3A2F66' });
        U.text(ctx, '브라우저의 하드웨어 가속을 켜고 다시 열어 주세요.', W / 2, 428, { size: 14, color: '#6B6390', weight: 800, font: '800 14px "Noto Sans KR", sans-serif' });
        U.text(ctx, '탭하거나 아무 키나 누르면 돌아가요', W / 2, 486, { size: 15, color: '#6741D9', alpha: 0.6 + Math.sin(t * 4) * 0.3 });
      },
      down: function () { finish(); },
      key: function () { finish(); return true; },
      forceEnd: function () { finish(); },
      debug: function () { return { webgl: false, over: over, t: t }; },
      destroy: function () {}
    };
  }

  QA.three = {
    createStage: createStage,
    fallback: fallback,
    lambert: lambert,
    phong: phong,
    basic: basic,
    mesh: mesh,
    canvasTex: canvasTex,
    color: matFromHex,
    available: function () {
      THREE = window.THREE || null;
      if (!THREE) return false;
      try {
        var c = document.createElement('canvas');
        return !!(c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl'));
      } catch (e) { return false; }
    }
  };
})();
