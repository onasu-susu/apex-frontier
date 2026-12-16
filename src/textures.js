// ============================================================================
// APEX FRONTIER — Procedural PBR Texture, Normal Map & IBL Environment Engine v2
// リファレンスシート準拠: Brushed Titanium / Carbon Weave / Matte Polymer / Hazard Hull
// ============================================================================
(function () {
  'use strict';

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
    if (isSRGB) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // 1. キャニオン地表（赤砂・乾燥土・岩盤ブレンド）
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
        const n2 = fbm(u + 0.3, v + 0.7, 4, 18, 37);
        const pebbles = Math.pow(hash2(x, y, 91), 6) * 0.35;
        const h = n1 * 0.62 + n2 * 0.28 + pebbles;
        height[y * size + x] = h;

        const mix = Math.min(1, Math.max(0, (n1 - 0.3) * 2.3));
        const r = Math.round(138 * (1 - mix) + 188 * mix + (n2 - 0.5) * 28 + pebbles * 40);
        const g = Math.round(94 * (1 - mix) + 124 * mix + (n2 - 0.5) * 22 + pebbles * 35);
        const b = Math.round(70 * (1 - mix) + 88 * mix + (n2 - 0.5) * 18 + pebbles * 30);

        const idx = (y * size + x) * 4;
        aImg.data[idx] = Math.max(0, Math.min(255, r));
        aImg.data[idx + 1] = Math.max(0, Math.min(255, g));
        aImg.data[idx + 2] = Math.max(0, Math.min(255, b));
        aImg.data[idx + 3] = 255;

        const rv = Math.round((0.76 + n2 * 0.2) * 255);
        rImg.data[idx] = rv;
        rImg.data[idx + 1] = rv;
        rImg.data[idx + 2] = rv;
        rImg.data[idx + 3] = 255;
      }
    }
    actx.putImageData(aImg, 0, 0);
    rctx.putImageData(rImg, 0, 0);
    const normCanvas = heightToNormalCanvas(height, size, 2.8);

    return new THREE.MeshStandardMaterial({
      map: makeCanvasTex(THREE, albedo, repeatX, repeatY, true),
      normalMap: makeCanvasTex(THREE, normCanvas, repeatX, repeatY, false),
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: makeCanvasTex(THREE, rough, repeatX, repeatY, false),
      roughness: 0.92,
      metalness: 0.03,
      vertexColors: true,
    });
  }

  // 2. 積層赤砂岩（3枚目リファレンスのキャニオンロック質感）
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
        const warp = fbm(u, v, 3, 4, 53) * 0.14;
        const strata = Math.sin((v + warp) * Math.PI * 16) * 0.5 + 0.5;
        const crack = Math.abs(fbm(u * 1.5, v, 3, 8, 99) - 0.5) < 0.03 ? -0.35 : 0;
        const detail = fbm(u, v, 4, 12, 71);
        const h = Math.max(0, strata * 0.45 + detail * 0.55 + crack);
        height[y * size + x] = h;

        const idx = (y * size + x) * 4;
        aImg.data[idx] = Math.max(40, Math.min(255, Math.round(148 + strata * 52 + (detail - 0.5) * 34 + crack * 90)));
        aImg.data[idx + 1] = Math.max(25, Math.min(255, Math.round(84 + strata * 34 + (detail - 0.5) * 24 + crack * 60)));
        aImg.data[idx + 2] = Math.max(20, Math.min(255, Math.round(58 + strata * 20 + (detail - 0.5) * 18 + crack * 45)));
        aImg.data[idx + 3] = 255;
      }
    }
    actx.putImageData(aImg, 0, 0);
    const norm = heightToNormalCanvas(height, size, 3.6);

    return new THREE.MeshStandardMaterial({
      map: makeCanvasTex(THREE, albedo, 2, 2, true),
      normalMap: makeCanvasTex(THREE, norm, 2, 2, false),
      roughness: 0.86,
      metalness: 0.04,
    });
  }

  // 3. アウトポスト装甲壁（ウェザリング塗装＋パネル溝＋リベット）
  function buildSciFiWall(THREE, repeatX, repeatY, tintHex, stripeHex) {
    const size = 256;
    const albedo = document.createElement('canvas');
    albedo.width = size;
    albedo.height = size;
    const ctx = albedo.getContext('2d');

    ctx.fillStyle = tintHex || '#cbd5e1';
    ctx.fillRect(0, 0, size, size);

    // ウェザリング汚れ＆エッジチッピング
    const dirtGrad = ctx.createLinearGradient(0, 0, 0, size);
    dirtGrad.addColorStop(0, 'rgba(255,255,255,0.06)');
    dirtGrad.addColorStop(0.65, 'rgba(0,0,0,0)');
    dirtGrad.addColorStop(1, 'rgba(92,58,38,0.28)');
    ctx.fillStyle = dirtGrad;
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 2000; i++) {
      const x = (hash2(i, 1, 5) * size) | 0;
      const y = (hash2(i, 2, 9) * size) | 0;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.07)';
      ctx.fillRect(x, y, 3, 3);
    }

    ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
    ctx.fillRect(0, size * 0.72, size, size * 0.28);
    if (stripeHex) {
      ctx.fillStyle = stripeHex;
      ctx.fillRect(0, size * 0.68, size, 10);
    }

    ctx.strokeStyle = 'rgba(15, 23, 42, 0.58)';
    ctx.lineWidth = 2;
    ctx.strokeRect(2, 2, size - 4, size - 4);
    ctx.beginPath();
    ctx.moveTo(size * 0.5, 0);
    ctx.lineTo(size * 0.5, size);
    ctx.moveTo(0, size * 0.36);
    ctx.lineTo(size, size * 0.36);
    ctx.stroke();

    const height = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let h = 0.5 + (hash2(x, y, 17) - 0.5) * 0.04;
        if (x < 3 || x > size - 4 || Math.abs(x - size * 0.5) < 2) h -= 0.32;
        if (y < 3 || y > size - 4 || Math.abs(y - size * 0.36) < 2 || Math.abs(y - size * 0.72) < 2) {
          h -= 0.32;
        }
        height[y * size + x] = h;
      }
    }

    const rivets = [
      [12, 12], [size - 12, 12], [12, size - 12], [size - 12, size - 12],
      [size * 0.5 - 12, 12], [size * 0.5 + 12, 12],
    ];
    ctx.fillStyle = 'rgba(30, 41, 59, 0.7)';
    for (const [rx, ry] of rivets) {
      ctx.beginPath();
      ctx.arc(rx, ry, 3, 0, Math.PI * 2);
      ctx.fill();
      for (let dy = -3; dy <= 3; dy++) {
        for (let dx = -3; dx <= 3; dx++) {
          if (dx * dx + dy * dy <= 9) {
            height[((ry + dy) & (size - 1)) * size + ((rx + dx) & (size - 1))] = 0.88;
          }
        }
      }
    }

    const norm = heightToNormalCanvas(height, size, 2.7);
    return new THREE.MeshStandardMaterial({
      map: makeCanvasTex(THREE, albedo, repeatX, repeatY, true),
      normalMap: makeCanvasTex(THREE, norm, repeatX, repeatY, false),
      roughness: 0.44,
      metalness: 0.38,
    });
  }

  // 4. 黄×黒ハザードストライプテクスチャ（ジャンプパッド・工業縁石用）
  function buildHazardMaterial(THREE, repeatX) {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#eab308';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#18181b';
    for (let i = -size; i < size * 2; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 16, 0);
      ctx.lineTo(i - 16, size);
      ctx.lineTo(i - 32, size);
      ctx.closePath();
      ctx.fill();
    }
    // 摩耗オーバーレイ
    ctx.fillStyle = 'rgba(30, 41, 59, 0.18)';
    ctx.fillRect(0, 0, size, size);

    return new THREE.MeshStandardMaterial({
      map: makeCanvasTex(THREE, canvas, repeatX || 2, 1, true),
      roughness: 0.48,
      metalness: 0.4,
    });
  }

  // 5. メタルチェッカープレート床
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
              height[((gy + dy) & (size - 1)) * size + ((gx + dx) & (size - 1))] = 0.85;
            }
          }
        }
      }
    }

    const norm = heightToNormalCanvas(height, size, 1.1);
    return new THREE.MeshStandardMaterial({
      map: makeCanvasTex(THREE, albedo, repeatX, repeatY, true),
      normalMap: makeCanvasTex(THREE, norm, repeatX, repeatY, false),
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughness: 0.48,
      metalness: 0.62,
    });
  }

  // 6. 波形コルゲート鋼板
  function buildCorrugatedMetal(THREE, colorHex) {
    const size = 128;
    const albedo = document.createElement('canvas');
    albedo.width = size;
    albedo.height = size;
    const ctx = albedo.getContext('2d');
    ctx.fillStyle = colorHex;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(0, 14, size, 6);
    ctx.fillStyle = 'rgba(0,0,0,0.24)';
    ctx.fillRect(0, size - 12, size, 12);

    const height = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        height[y * size + x] = Math.sin((x / size) * Math.PI * 16) * 0.5 + 0.5;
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

  // 7. キャラクター＆武器用 PBR マテリアルパレット（リファレンスシート完全準拠！）
  function buildGunMaterials(THREE) {
    const size = 128;

    // ブラッシュドチタン法線
    const hMetal = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      const streak = hash2(0, y, 201) * 0.32;
      for (let x = 0; x < size; x++) {
        hMetal[y * size + x] = streak + hash2(x, y, 202) * 0.06;
      }
    }
    const metalNorm = heightToNormalCanvas(hMetal, size, 1.5);

    // マットポリマー・シボ加工法線
    const hPoly = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        hPoly[y * size + x] = hash2(x, y, 303) * 0.45;
      }
    }
    const polyNorm = heightToNormalCanvas(hPoly, size, 2.0);

    // カーボンウィーブ（綾織りカーボンファイバー）Albedo + Normal！
    const cCanvas = document.createElement('canvas');
    cCanvas.width = size;
    cCanvas.height = size;
    const cCtx = cCanvas.getContext('2d');
    const cImg = cCtx.createImageData(size, size);
    const hCarbon = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const cell = ((Math.floor(x / 4) + Math.floor(y / 4)) & 1) === 0;
        const sub = cell ? (x % 4) / 4 : (y % 4) / 4;
        const weave = Math.sin(sub * Math.PI);
        hCarbon[y * size + x] = weave * 0.65 + (cell ? 0.2 : 0.0);
        const v = Math.round(24 + weave * 22 + (cell ? 7 : 0));
        const idx = (y * size + x) * 4;
        cImg.data[idx] = v;
        cImg.data[idx + 1] = v + 2;
        cImg.data[idx + 2] = v + 6;
        cImg.data[idx + 3] = 255;
      }
    }
    cCtx.putImageData(cImg, 0, 0);
    const carbonNorm = heightToNormalCanvas(hCarbon, size, 2.4);

    return {
      // 武器ダークスチール
      gunSteel: new THREE.MeshStandardMaterial({
        color: 0x2b3340,
        normalMap: makeCanvasTex(THREE, metalNorm, 2, 2, false),
        normalScale: new THREE.Vector2(0.38, 0.38),
        roughness: 0.28,
        metalness: 0.86,
      }),
      // Peacebreaker ブルーグレースチール
      gunBlueSteel: new THREE.MeshStandardMaterial({
        color: 0x3b495e,
        normalMap: makeCanvasTex(THREE, metalNorm, 2, 2, false),
        normalScale: new THREE.Vector2(0.35, 0.35),
        roughness: 0.3,
        metalness: 0.84,
      }),
      // クロームシルバー（ボルト・ピストン・バレル）
      gunChrome: new THREE.MeshStandardMaterial({
        color: 0xaab4c2,
        normalMap: makeCanvasTex(THREE, metalNorm, 2, 2, false),
        normalScale: new THREE.Vector2(0.22, 0.22),
        roughness: 0.18,
        metalness: 0.94,
      }),
      // ブラッシュドチタニウム（1枚目レジェンド装甲）
      brushedTitanium: new THREE.MeshStandardMaterial({
        color: 0x7b8491,
        normalMap: makeCanvasTex(THREE, metalNorm, 3, 3, false),
        normalScale: new THREE.Vector2(0.4, 0.4),
        roughness: 0.32,
        metalness: 0.82,
      }),
      // カーボンウィーブ（アンダースーツ・グローブ袖）
      carbonWeave: new THREE.MeshStandardMaterial({
        map: makeCanvasTex(THREE, cCanvas, 6, 6, true),
        normalMap: makeCanvasTex(THREE, carbonNorm, 6, 6, false),
        normalScale: new THREE.Vector2(0.7, 0.7),
        roughness: 0.58,
        metalness: 0.22,
      }),
      // マットタクティカルポリマー
      gunPolymer: new THREE.MeshStandardMaterial({
        color: 0x181c24,
        normalMap: makeCanvasTex(THREE, polyNorm, 4, 4, false),
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughness: 0.74,
        metalness: 0.1,
      }),
      // V-301 サンドタン・オレンジブラウン塗装（2枚目ROW 01準拠！）
      gunV301Tan: new THREE.MeshStandardMaterial({
        color: 0xc2783e,
        normalMap: makeCanvasTex(THREE, metalNorm, 2, 2, false),
        normalScale: new THREE.Vector2(0.3, 0.3),
        roughness: 0.38,
        metalness: 0.48,
      }),
      gunAccentOrange: new THREE.MeshStandardMaterial({
        color: 0xea580c,
        roughness: 0.35,
        metalness: 0.45,
      }),
      // Winghawk ゴールドエリートインレイ
      gunAccentGold: new THREE.MeshStandardMaterial({
        color: 0xd4a034,
        roughness: 0.22,
        metalness: 0.9,
      }),
    };
  }

  // 8. アウトポスト用ホログラム・チャンピオンバナーテクスチャ（3枚目下部準拠）
  function buildChampionBannerMaterial(THREE) {
    const w = 128;
    const h = 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#0ea5e9');
    grad.addColorStop(0.55, '#1e3a8a');
    grad.addColorStop(1, '#ea580c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, w - 12, h - 12);

    // エンブレム三角形
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.moveTo(w / 2, 42);
    ctx.lineTo(w - 26, 118);
    ctx.lineTo(26, 118);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(w / 2, 68);
    ctx.lineTo(w - 42, 112);
    ctx.lineTo(42, 112);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('APEX', w / 2, 158);
    ctx.fillStyle = '#fde047';
    ctx.font = '900 15px sans-serif';
    ctx.fillText('CHAMPION', w / 2, 182);

    // ホログラム走査線
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    for (let y = 0; y < h; y += 6) {
      ctx.fillRect(0, y, w, 2);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshBasicMaterial({ map: tex });
  }

  // 9. 収縮リング用ハニカムエネルギーテクスチャ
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

  // 10. IBL環境マップ生成
  function buildIBL(THREE, renderer) {
    const w = 512;
    const h = 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
    skyGrad.addColorStop(0.0, '#172554');
    skyGrad.addColorStop(0.3, '#2563eb');
    skyGrad.addColorStop(0.47, '#fde68a');
    skyGrad.addColorStop(0.51, '#c2410c');
    skyGrad.addColorStop(0.72, '#7c2d12');
    skyGrad.addColorStop(1.0, '#1c0f0a');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, h);

    const sunGrad = ctx.createRadialGradient(w * 0.28, h * 0.26, 2, w * 0.28, h * 0.26, 56);
    sunGrad.addColorStop(0, 'rgba(255, 255, 240, 1)');
    sunGrad.addColorStop(0.25, 'rgba(255, 225, 160, 0.88)');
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
    buildHazardMaterial,
    buildMetalDeck,
    buildCorrugatedMetal,
    buildGunMaterials,
    buildChampionBannerMaterial,
    buildRingMaterial,
    buildIBL,
  };
})();
