// ============================================================================
// APEX FRONTIER — Procedural PBR Texture, Normal Map & IBL Environment Engine
// ディスク消費ゼロで法線マップ・ラフネス・環境反射(IBL)を生成
// ============================================================================
(function () {
  'use strict';

  // 決定論的ハッシュノイズ（シームレス対応）
  function hash2(x, y, seed) {
    const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
    return n - Math.floor(n);
  }

  function valueNoise(x, y, period, seed) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);

    const x0 = ((xi % period) + period) % period;
    const x1 = (x0 + 1) % period;
    const y0 = ((yi % period) + period) % period;
    const y1 = (y0 + 1) % period;

    const a = hash2(x0, y0, seed);
    const b = hash2(x1, y0, seed);
    const c = hash2(x0, y1, seed);
    const d = hash2(x1, y1, seed);

    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }

  function fbm(u, v, octaves, basePeriod, seed) {
    let val = 0;
    let amp = 0.5;
    let freq = basePeriod;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      val += amp * valueNoise(u * freq, v * freq, freq, seed + i * 19);
      norm += amp;
      amp *= 0.5;
      freq *= 2;
    }
    return val / norm;
  }

  // ハイト配列(Float32Array)からSobelフィルタでタンジェント空間NormalMapを生成
  function heightToNormalCanvas(height, size, strength) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(size, size);
    const d = img.data;
    const mask = size - 1;

    for (let y = 0; y < size; y++) {
      const ym = (y - 1) & mask;
      const yp = (y + 1) & mask;
      for (let x = 0; x < size; x++) {
        const xm = (x - 1) & mask;
        const xp = (x + 1) & mask;

        const tl = height[ym * size + xm];
        const t = height[ym * size + x];
        const tr = height[ym * size + xp];
        const l = height[y * size + xm];
        const r = height[y * size + xp];
        const bl = height[yp * size + xm];
        const b = height[yp * size + x];
        const br = height[yp * size + xp];

        const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
        const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
        const dz = 1.0;
        const inv = 1.0 / Math.hypot(dx, dy, dz);

        const idx = (y * size + x) * 4;
        d[idx] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
        d[idx + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
        d[idx + 2] = Math.round((dz * inv * 0.5 + 0.5) * 255);
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  function makeCanvasTex(THREE, canvas, repeatX, repeatY, isSRGB) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX || 1, repeatY || 1);
    tex.anisotropy = 8;
    if (isSRGB) {
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    return tex;
  }

  // 1. キャニオン地表（赤砂・岩・小石PBR）
  function buildCanyonGround(THREE, repeatX, repeatY) {
    const size = 256;
    const albedo = document.createElement('canvas');
    albedo.width = size;
    albedo.height = size;
    const actx = albedo.getContext('2d');
    const aImg = actx.createImageData(size, size);

    const rough = document.createElement('canvas');
    rough.width = size;
    rough.height = size;
    const rctx = rough.getContext('2d');
    const rImg = rctx.createImageData(size, size);

    const height = new Float32Array(size * size);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const v = y / size;
        const n1 = fbm(u, v, 4, 6, 11);
        const n2 = fbm(u + 0.3, v + 0.7, 3, 16, 37);
        const grit = hash2(x, y, 91) * 0.08;
        const h = n1 * 0.7 + n2 * 0.25 + grit;
        height[y * size + x] = h;

        // 乾いたキャニオンの砂岩とダスト色ブレンド
        const mix = Math.min(1, Math.max(0, (n1 - 0.32) * 2.2));
        const r = Math.round(132 * (1 - mix) + 176 * mix + (n2 - 0.5) * 26);
        const g = Math.round(98 * (1 - mix) + 126 * mix + (n2 - 0.5) * 20);
        const b = Math.round(78 * (1 - mix) + 94 * mix + (n2 - 0.5) * 16);

        const idx = (y * size + x) * 4;
        aImg.data[idx] = Math.max(0, Math.min(255, r));
        aImg.data[idx + 1] = Math.max(0, Math.min(255, g));
        aImg.data[idx + 2] = Math.max(0, Math.min(255, b));
        aImg.data[idx + 3] = 255;

        const rv = Math.round((0.78 + n2 * 0.18) * 255);
        rImg.data[idx] = rv;
        rImg.data[idx + 1] = rv;
        rImg.data[idx + 2] = rv;
        rImg.data[idx + 3] = 255;
      }
    }
    actx.putImageData(aImg, 0, 0);
    rctx.putImageData(rImg, 0, 0);
    const normCanvas = heightToNormalCanvas(height, size, 2.4);

    return new THREE.MeshStandardMaterial({
      map: makeCanvasTex(THREE, albedo, repeatX, repeatY, true),
      normalMap: makeCanvasTex(THREE, normCanvas, repeatX, repeatY, false),
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: makeCanvasTex(THREE, rough, repeatX, repeatY, false),
      roughness: 0.92,
      metalness: 0.04,
    });
  }

  // 2. 積層砂岩メサ（外周キャニオン岩壁）
  function buildCanyonRock(THREE) {
    const size = 256;
    const albedo = document.createElement('canvas');
    albedo.width = size;
    albedo.height = size;
    const actx = albedo.getContext('2d');
    const aImg = actx.createImageData(size, size);
    const height = new Float32Array(size * size);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const v = y / size;
        const warp = fbm(u, v, 3, 4, 53) * 0.12;
        const strata = Math.sin((v + warp) * Math.PI * 14) * 0.5 + 0.5;
        const detail = fbm(u, v, 4, 10, 71);
        const h = strata * 0.45 + detail * 0.55;
        height[y * size + x] = h;

        const idx = (y * size + x) * 4;
        aImg.data[idx] = Math.min(255, Math.round(135 + strata * 46 + (detail - 0.5) * 32));
        aImg.data[idx + 1] = Math.min(255, Math.round(86 + strata * 28 + (detail - 0.5) * 24));
        aImg.data[idx + 2] = Math.min(255, Math.round(66 + strata * 18 + (detail - 0.5) * 18));
        aImg.data[idx + 3] = 255;
      }
    }
    actx.putImageData(aImg, 0, 0);
    const norm = heightToNormalCanvas(height, size, 3.2);

    return new THREE.MeshStandardMaterial({
      map: makeCanvasTex(THREE, albedo, 2, 2, true),
      normalMap: makeCanvasTex(THREE, norm, 2, 2, false),
      roughness: 0.88,
      metalness: 0.05,
    });
  }

  // 3. SFインダストリアル装甲壁（パネル継ぎ目＋リベット＋オレンジアクセント）
  function buildSciFiWall(THREE, repeatX, repeatY, tintHex, stripeHex) {
    const size = 256;
    const albedo = document.createElement('canvas');
    albedo.width = size;
    albedo.height = size;
    const ctx = albedo.getContext('2d');

    ctx.fillStyle = tintHex || '#cbd5e1';
    ctx.fillRect(0, 0, size, size);

    // 微細な塗装ムラ
    for (let i = 0; i < 1600; i++) {
      const x = (hash2(i, 1, 5) * size) | 0;
      const y = (hash2(i, 2, 9) * size) | 0;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.06)';
      ctx.fillRect(x, y, 4, 4);
    }

    // 下部ダークパネル＆アクセントストライプ
    ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.fillRect(0, size * 0.72, size, size * 0.28);
    if (stripeHex) {
      ctx.fillStyle = stripeHex;
      ctx.fillRect(0, size * 0.68, size, 9);
    }

    // パネルライン
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(2, 2, size - 4, size - 4);
    ctx.beginPath();
    ctx.moveTo(size * 0.5, 0);
    ctx.lineTo(size * 0.5, size);
    ctx.moveTo(0, size * 0.36);
    ctx.lineTo(size, size * 0.36);
    ctx.stroke();

    // ハイトマップ生成（パネル溝とリベット突起）
    const height = new Float32Array(size * size);
    height.fill(0.5);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let h = 0.5 + (hash2(x, y, 17) - 0.5) * 0.03;
        if (x < 3 || x > size - 4 || Math.abs(x - size * 0.5) < 2) h -= 0.3;
        if (y < 3 || y > size - 4 || Math.abs(y - size * 0.36) < 2 || Math.abs(y - size * 0.72) < 2) {
          h -= 0.3;
        }
        height[y * size + x] = h;
      }
    }
    // 四隅のリベット
    const rivets = [
      [12, 12], [size - 12, 12], [12, size - 12], [size - 12, size - 12],
      [size * 0.5 - 12, 12], [size * 0.5 + 12, 12],
    ];
    ctx.fillStyle = 'rgba(30, 41, 59, 0.65)';
    for (const [rx, ry] of rivets) {
      ctx.beginPath();
      ctx.arc(rx, ry, 3, 0, Math.PI * 2);
      ctx.fill();
      for (let dy = -3; dy <= 3; dy++) {
        for (let dx = -3; dx <= 3; dx++) {
          if (dx * dx + dy * dy <= 9) {
            const px = (rx + dx) & (size - 1);
            const py = (ry + dy) & (size - 1);
            height[py * size + px] = 0.85;
          }
        }
      }
    }

    const norm = heightToNormalCanvas(height, size, 2.5);
    return new THREE.MeshStandardMaterial({
      map: makeCanvasTex(THREE, albedo, repeatX, repeatY, true),
      normalMap: makeCanvasTex(THREE, norm, repeatX, repeatY, false),
      roughness: 0.42,
      metalness: 0.35,
    });
  }

  // 4. メタルチェッカープレート床（滑り止め金属デッキ）
  function buildMetalDeck(THREE, repeatX, repeatY) {
    const size = 128;
    const albedo = document.createElement('canvas');
    albedo.width = size;
    albedo.height = size;
    const ctx = albedo.getContext('2d');
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, size - 2, size - 2);

    const height = new Float32Array(size * size);
    height.fill(0.4);

    ctx.fillStyle = '#475569';
    for (let gy = 8; gy < size; gy += 16) {
      for (let gx = 8; gx < size; gx += 16) {
        const horiz = ((gx + gy) / 16) % 2 === 0;
        const w = horiz ? 8 : 3;
        const h = horiz ? 3 : 8;
        ctx.fillRect(gx - w / 2, gy - h / 2, w, h);
        for (let dy = -4; dy <= 4; dy++) {
          for (let dx = -4; dx <= 4; dx++) {
            if (Math.abs(dx) <= w / 2 && Math.abs(dy) <= h / 2) {
              const px = (gx + dx) & (size - 1);
              const py = (gy + dy) & (size - 1);
              height[py * size + px] = 0.85;
            }
          }
        }
      }
    }

    const norm = heightToNormalCanvas(height, size, 2.2);
    return new THREE.MeshStandardMaterial({
      map: makeCanvasTex(THREE, albedo, repeatX, repeatY, true),
      normalMap: makeCanvasTex(THREE, norm, repeatX, repeatY, false),
      roughness: 0.34,
      metalness: 0.72,
    });
  }

  // 5. 波形スチールコンテナ（コルゲート鋼板）
  function buildCorrugatedMetal(THREE, colorHex) {
    const size = 128;
    const albedo = document.createElement('canvas');
    albedo.width = size;
    albedo.height = size;
    const ctx = albedo.getContext('2d');
    ctx.fillStyle = colorHex;
    ctx.fillRect(0, 0, size, size);

    // 塗装エッジ摩耗＆白ライン
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(0, 14, size, 6);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, size - 12, size, 12);

    const height = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const wave = Math.sin((x / size) * Math.PI * 16) * 0.5 + 0.5;
        height[y * size + x] = wave;
      }
    }
    const norm = heightToNormalCanvas(height, size, 2.6);
    return new THREE.MeshStandardMaterial({
      map: makeCanvasTex(THREE, albedo, 2, 1, true),
      normalMap: makeCanvasTex(THREE, norm, 3, 1, false),
      roughness: 0.46,
      metalness: 0.55,
    });
  }

  // 6. 銃器用ブラッシュドガンメタル＆タクティカルポリマー
  function buildGunMaterials(THREE) {
    const size = 128;
    const hMetal = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      const streak = hash2(0, y, 201) * 0.25;
      for (let x = 0; x < size; x++) {
        hMetal[y * size + x] = streak + hash2(x, y, 202) * 0.08;
      }
    }
    const metalNorm = heightToNormalCanvas(hMetal, size, 1.4);

    const hPoly = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        hPoly[y * size + x] = hash2(x, y, 303) * 0.45;
      }
    }
    const polyNorm = heightToNormalCanvas(hPoly, size, 1.9);

    return {
      gunSteel: new THREE.MeshStandardMaterial({
        color: 0x262c36,
        normalMap: makeCanvasTex(THREE, metalNorm, 2, 2, false),
        normalScale: new THREE.Vector2(0.35, 0.35),
        roughness: 0.26,
        metalness: 0.88,
      }),
      gunChrome: new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        normalMap: makeCanvasTex(THREE, metalNorm, 2, 2, false),
        normalScale: new THREE.Vector2(0.25, 0.25),
        roughness: 0.18,
        metalness: 0.95,
      }),
      gunPolymer: new THREE.MeshStandardMaterial({
        color: 0x151921,
        normalMap: makeCanvasTex(THREE, polyNorm, 4, 4, false),
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughness: 0.72,
        metalness: 0.12,
      }),
      gunAccentOrange: new THREE.MeshStandardMaterial({
        color: 0xea580c,
        roughness: 0.35,
        metalness: 0.45,
      }),
      gunAccentGold: new THREE.MeshStandardMaterial({
        color: 0xd97706,
        roughness: 0.24,
        metalness: 0.85,
      }),
    };
  }

  // 7. バトルロイヤル収縮リング用ハニカムエネルギーテクスチャ
  function buildRingMaterial(THREE) {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(255, 110, 25, 0.85)';
    ctx.lineWidth = 2;
    const step = 32;
    for (let y = 0; y <= size; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
    for (let x = 0; x <= size; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, size);
      ctx.stroke();
    }

    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, 'rgba(255, 85, 20, 0.36)');
    grad.addColorStop(0.5, 'rgba(255, 120, 30, 0.16)');
    grad.addColorStop(1, 'rgba(255, 70, 10, 0.45)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const tex = makeCanvasTex(THREE, canvas, 48, 8, true);
    return new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
  }

  // 8. IBL（Image-Based Lighting）用の大気＆太陽HDR風環境マップ生成
  function buildIBL(THREE, renderer) {
    const w = 512;
    const h = 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
    skyGrad.addColorStop(0.0, '#1e3a8a');
    skyGrad.addColorStop(0.32, '#3b82f6');
    skyGrad.addColorStop(0.48, '#fde68a');
    skyGrad.addColorStop(0.51, '#b45309');
    skyGrad.addColorStop(0.72, '#78350f');
    skyGrad.addColorStop(1.0, '#291509');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, h);

    // 太陽ハイライト
    const sunGrad = ctx.createRadialGradient(w * 0.28, h * 0.26, 2, w * 0.28, h * 0.26, 54);
    sunGrad.addColorStop(0, 'rgba(255, 255, 240, 1)');
    sunGrad.addColorStop(0.25, 'rgba(255, 225, 160, 0.85)');
    sunGrad.addColorStop(1, 'rgba(255, 200, 120, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, w, h);

    const equirect = new THREE.CanvasTexture(canvas);
    equirect.mapping = THREE.EquirectangularReflectionMapping;
    equirect.colorSpace = THREE.SRGBColorSpace;

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envRT = pmrem.fromEquirectangular(equirect);
    pmrem.dispose();

    return {
      envMap: envRT.texture,
      skyTexture: equirect,
    };
  }

  window.ApexTextures = {
    buildCanyonGround,
    buildCanyonRock,
    buildSciFiWall,
    buildMetalDeck,
    buildCorrugatedMetal,
    buildGunMaterials,
    buildRingMaterial,
    buildIBL,
  };
})();
