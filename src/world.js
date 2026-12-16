// ============================================================================
// APEX FRONTIER — Organic Canyon Terrain, Outpost Architecture & Sculpted Props v2
// Nano Banana 環境リファレンスシート (Capsule Supply Bin / Octagonal Pad / Outpost) 準拠
// ============================================================================
(function () {
  'use strict';

  class ApexWorld {
    constructor(THREE, scene, renderer) {
      this.THREE = THREE;
      this.scene = scene;
      this.renderer = renderer;

      this.boxes = [];
      this.ramps = [];
      this.raycastMeshes = [];
      this.jumpPads = [];
      this.ziplines = [];
      this.supplyBins = [];
      this.coverNodes = [];
      this.minimapRects = [];
      this.dishes = [];
      this.dustPoints = null;

      this.ringCenter = new THREE.Vector2(0, 0);
      this.ringRadius = 86;
      this.ringTargetRadius = 86;
      this.ringMesh = null;

      this.worldGroup = new THREE.Group();
      this.scene.add(this.worldGroup);

      this._setupSkyAndLighting();
      this._buildArenaGeometry();
      this._buildGimmicks();
      this._buildAtmosphericDust();
      this._buildRing();
    }

    // 建物パッド周辺はフラット(0m)、外周や開けた荒野は自然な起伏を持つ地形ハイト関数
    getTerrainHeight(x, z) {
      // 主要建築拠点の周辺はスムーズに整地(Y=0)へブレンド
      const dCenter = Math.hypot(x / 24, z / 22);
      const dNorth = Math.hypot(x / 24, (z + 44) / 14);
      const dSouth = Math.hypot(x / 24, (z - 42) / 16);
      const dWest = Math.hypot((x + 45) / 12, (z + 6) / 16);
      const dEast = Math.hypot((x - 45) / 12, (z - 6) / 16);

      const minPadDist = Math.min(dCenter, dNorth, dSouth, dWest, dEast);
      const flatMask = Math.max(0, Math.min(1, (minPadDist - 1.02) * 1.4));
      if (flatMask <= 0.001) return 0;

      // 自然な砂丘のうねり＋外周キャニオン裾野の隆起
      const dunes =
        Math.sin(x * 0.065) * Math.cos(z * 0.065) * 0.95 +
        Math.sin(x * 0.14 + z * 0.11) * 0.35;
      const radial = Math.hypot(x, z);
      const rimRise = Math.max(0, (radial - 64) * 0.18);

      return Math.max(-0.45, (dunes + rimRise) * flatMask);
    }

    _setupSkyAndLighting() {
      const THREE = this.THREE;
      const ibl = window.ApexTextures.buildIBL(THREE, this.renderer);
      this.scene.environment = ibl.envMap;
      this.scene.background = ibl.skyTexture;
      this.scene.fog = new THREE.FogExp2(0xd69e78, 0.0038);

      const hemi = new THREE.HemisphereLight(0xdbeafe, 0x9a5b3c, 0.76);
      hemi.position.set(0, 60, 0);
      this.scene.add(hemi);

      this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.65);
      this.sunLight.position.set(62, 86, 46);
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.width = 2048;
      this.sunLight.shadow.mapSize.height = 2048;
      this.sunLight.shadow.camera.near = 10;
      this.sunLight.shadow.camera.far = 220;
      const d = 90;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.bias = -0.00045;
      this.scene.add(this.sunLight);

      const indoorLight = new THREE.PointLight(0x38bdf8, 3.5, 28, 1.5);
      indoorLight.position.set(0, 3.6, 0);
      this.worldGroup.add(indoorLight);
    }

    setShadowQuality(quality) {
      if (quality === 'perf') {
        this.renderer.shadowMap.enabled = false;
        this.sunLight.castShadow = false;
      } else {
        this.renderer.shadowMap.enabled = true;
        this.sunLight.castShadow = true;
      }
    }

    _addBox(x, y, z, w, h, d, material, opts) {
      const THREE = this.THREE;
      const options = opts || {};
      const geo = new THREE.BoxGeometry(w, h, d);
      const mesh = new THREE.Mesh(geo, material);
      mesh.position.set(x, y + h * 0.5, z);
      mesh.castShadow = options.castShadow !== false;
      mesh.receiveShadow = true;
      this.worldGroup.add(mesh);

      if (options.collide !== false) {
        this.boxes.push({
          minX: x - w * 0.5,
          maxX: x + w * 0.5,
          minY: y,
          maxY: y + h,
          minZ: z - d * 0.5,
          maxZ: z + d * 0.5,
          climbable: options.climbable !== false,
        });
        this.raycastMeshes.push(mesh);
      }

      if (options.minimap !== false && h >= 1.0) {
        this.minimapRects.push({
          x: x - w * 0.5,
          z: z - d * 0.5,
          w,
          d,
          color: options.mapColor || 'rgba(148, 163, 184, 0.52)',
        });
      }
      return mesh;
    }

    // 四隅の立体補強フレーム・ルーフビーム・ドアロックバー付きSFカーゴコンテナ
    _addCargoContainer(x, y, z, w, h, d, bodyMat, frameMat) {
      const mesh = this._addBox(x, y, z, w, h, d, bodyMat);
      const THREE = this.THREE;
      const t = 0.14;
      // 4隅の縦コーナーポスト
      for (const sx of [-w * 0.5, w * 0.5]) {
        for (const sz of [-d * 0.5, d * 0.5]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(t, h + 0.04, t), frameMat);
          post.position.set(x + sx, y + h * 0.5, z + sz);
          post.castShadow = true;
          this.worldGroup.add(post);
        }
      }
      // 上下の外周フレームビーム
      for (const fy of [y + 0.06, y + h - 0.04]) {
        for (const sz of [-d * 0.5, d * 0.5]) {
          const beamX = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, t * 0.85, t), frameMat);
          beamX.position.set(x, fy, z + sz);
          this.worldGroup.add(beamX);
        }
        for (const sx of [-w * 0.5, w * 0.5]) {
          const beamZ = new THREE.Mesh(new THREE.BoxGeometry(t, t * 0.85, d + 0.06), frameMat);
          beamZ.position.set(x + sx, fy, z);
          this.worldGroup.add(beamZ);
        }
      }
      return mesh;
    }

    // 手すり（ガードレール＆支柱）付きキャットウォーク階段スロープ
    _addRamp(x, z, w, d, yStart, yEnd, axis, dir, material, withRailings) {
      const THREE = this.THREE;
      const rise = yEnd - yStart;
      const run = axis === 'z' ? d : w;
      const length = Math.hypot(run, rise);
      const angle = Math.atan2(rise, run);

      const thickness = 0.42;
      const geo =
        axis === 'z'
          ? new THREE.BoxGeometry(w, thickness, length)
          : new THREE.BoxGeometry(length, thickness, d);
      const mesh = new THREE.Mesh(geo, material);
      const midY = (yStart + yEnd) * 0.5 - thickness * 0.42;
      mesh.position.set(x, midY, z);

      if (axis === 'z') {
        mesh.rotation.x = dir > 0 ? -angle : angle;
      } else {
        mesh.rotation.z = dir > 0 ? angle : -angle;
      }
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.worldGroup.add(mesh);
      this.raycastMeshes.push(mesh);

      // 3枚目リファレンス準拠の鉄骨ハンドレール（手すり）装飾
      if (withRailings !== false) {
        const railMat = new THREE.MeshStandardMaterial({
          color: 0x334155,
          roughness: 0.4,
          metalness: 0.75,
        });
        const railHolder = new THREE.Group();
        railHolder.position.set(x, (yStart + yEnd) * 0.5, z);
        if (axis === 'z') {
          railHolder.rotation.x = dir > 0 ? -angle : angle;
          for (const sx of [-w * 0.48, w * 0.48]) {
            const bar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, length), railMat);
            bar.position.set(sx, 0.95, 0);
            railHolder.add(bar);
            for (const pz of [-length * 0.42, 0, length * 0.42]) {
              const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.95, 0.06), railMat);
              post.position.set(sx, 0.47, pz);
              railHolder.add(post);
            }
          }
        } else {
          railHolder.rotation.z = dir > 0 ? angle : -angle;
          for (const sz of [-d * 0.48, d * 0.48]) {
            const bar = new THREE.Mesh(new THREE.BoxGeometry(length, 0.06, 0.06), railMat);
            bar.position.set(0, 0.95, sz);
            railHolder.add(bar);
            for (const px of [-length * 0.42, 0, length * 0.42]) {
              const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.95, 0.06), railMat);
              post.position.set(px, 0.47, sz);
              railHolder.add(post);
            }
          }
        }
        this.worldGroup.add(railHolder);
      }

      this.ramps.push({
        minX: x - w * 0.5,
        maxX: x + w * 0.5,
        minZ: z - d * 0.5,
        maxZ: z + d * 0.5,
        yStart,
        yEnd,
        axis,
        dir,
      });

      this.minimapRects.push({
        x: x - w * 0.5,
        z: z - d * 0.5,
        w,
        d,
        color: 'rgba(251, 191, 36, 0.35)',
      });
    }

    // 外壁バットレスリブ柱（3枚目ROW 3リファレンス建物の立体装甲柱）を追加
    _addButtressRibs(cx, baseY, cz, span, height, axis, mat) {
      const THREE = this.THREE;
      const ribProfile = [
        [-0.38, 0.0],
        [0.38, 0.0],
        [0.24, height],
        [-0.24, height],
      ];
      const ribGeo = window.ApexModels.extrudeXY(THREE, ribProfile, 0.52, 0.04);
      const count = Math.max(2, Math.floor(span / 5.5));
      for (let i = 0; i <= count; i++) {
        const offset = -span * 0.5 + (i / count) * span;
        const rib = new THREE.Mesh(ribGeo, mat);
        if (axis === 'x') {
          rib.position.set(cx + offset, baseY, cz);
        } else {
          rib.rotation.y = Math.PI / 2;
          rib.position.set(cx, baseY, cz + offset);
        }
        rib.castShadow = true;
        this.worldGroup.add(rib);
      }
    }

    // 屋根縁の45°傾斜チャンファー装甲コーニス（豆腐感を完全に消すSF建築ディテール！）
    _addChamferCornice(cx, topY, cz, length, axis, flipDir, mat) {
      const THREE = this.THREE;
      const pts = [
        [0, 0],
        [0.95 * flipDir, 0],
        [0, -1.05],
      ];
      const geo =
        axis === 'x'
          ? window.ApexModels.extrudeSideProfile(THREE, pts, null, length, 0.03)
          : window.ApexModels.extrudeXY(THREE, pts, length, 0.03);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(cx, topY, cz);
      mesh.castShadow = true;
      this.worldGroup.add(mesh);
    }

    _buildArenaGeometry() {
      const THREE = this.THREE;
      const T = window.ApexTextures;
      const M = window.ApexModels;

      const matGround = T.buildCanyonGround(THREE, 38, 38);
      const matRock = T.buildCanyonRock(THREE);
      const matWallLight = T.buildSciFiWall(THREE, 2, 1, '#d8e0ea', '#ea580c');
      const matWallDark = T.buildSciFiWall(THREE, 2, 1, '#475569', '#38bdf8');
      const matRib = new THREE.MeshStandardMaterial({
        color: 0x3b4454,
        roughness: 0.44,
        metalness: 0.68,
      });
      const matDeck = T.buildMetalDeck(THREE, 4, 4);
      const matDeckSmall = T.buildMetalDeck(THREE, 2, 2);
      const matContRed = T.buildCorrugatedMetal(THREE, '#b91c1c');
      const matContBlue = T.buildCorrugatedMetal(THREE, '#0369a1');
      const matContGold = T.buildCorrugatedMetal(THREE, '#b45309');
      const matBanner = T.buildChampionBannerMaterial(THREE);

      // ================================================================
      // 0. 起伏＆頂点カラー付き 3D スカルプトキャニオン地形メッシュ
      // ================================================================
      const segs = 96;
      const terrainSize = 240;
      const groundGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, segs, segs);
      groundGeo.rotateX(-Math.PI / 2);

      const gPos = groundGeo.attributes.position;
      const colors = new Float32Array(gPos.count * 3);
      for (let i = 0; i < gPos.count; i++) {
        const vx = gPos.getX(i);
        const vz = gPos.getZ(i);
        const h = this.getTerrainHeight(vx, vz);
        gPos.setY(i, h);

        // 標高と中心距離に応じて砂道・赤土・岩陰の頂点カラーを付与
        const roadFactor =
          Math.exp(-Math.pow(vx * 0.08, 2)) + Math.exp(-Math.pow(vz * 0.08, 2));
        const shade = Math.min(1.12, Math.max(0.72, 0.92 + h * 0.06 - roadFactor * 0.06));
        colors[i * 3] = shade;
        colors[i * 3 + 1] = shade * (0.96 + Math.min(0.08, roadFactor * 0.05));
        colors[i * 3 + 2] = shade * 0.94;
      }
      groundGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      groundGeo.computeVertexNormals();

      const ground = new THREE.Mesh(groundGeo, matGround);
      ground.receiveShadow = true;
      this.worldGroup.add(ground);
      this.raycastMeshes.push(ground);

      // 外周を取り囲む積層スカルプト巨大断崖メサ（28基）
      const cliffCount = 28;
      const arenaRadius = 89;
      for (let i = 0; i < cliffCount; i++) {
        const ang = (i / cliffCount) * Math.PI * 2;
        const cx = Math.cos(ang) * arenaRadius;
        const cz = Math.sin(ang) * arenaRadius;
        const h = 18 + ((i * 7) % 14);
        const w = 26 + ((i * 5) % 10);
        const cliff = M.buildSculptedCanyonRock(THREE, w, h, w * 0.85, matRock, i + 1);
        cliff.position.set(cx, -1.5, cz);
        cliff.rotation.y = ang * 1.3;
        this.worldGroup.add(cliff);
      }

      // 遠景の巨大フロンティア軌道タワー＆巨大アーチ構造物
      const towerMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.45,
        metalness: 0.65,
      });
      const towerMain = new THREE.Mesh(new THREE.CylinderGeometry(5, 11, 145, 8), towerMat);
      towerMain.position.set(-118, 68, -98);
      towerMain.rotation.z = -0.1;
      this.worldGroup.add(towerMain);

      const archRing = new THREE.Mesh(
        new THREE.TorusGeometry(68, 3.2, 8, 32, Math.PI),
        towerMat
      );
      archRing.position.set(0, 12, -132);
      archRing.rotation.y = 0.25;
      this.worldGroup.add(archRing);

      // ================================================================
      // 1. 中央フロンティア・コマンドアウトポスト（3枚目 ROW 3 完全準拠！）
      // ================================================================
      this._addBox(0, 0, 0, 26, 0.28, 22, matDeck, { mapColor: 'rgba(100,116,139,0.45)' });

      // 1階装甲壁
      this._addBox(-9.5, 0.28, -10.5, 7, 4.0, 1.0, matWallLight);
      this._addBox(9.5, 0.28, -10.5, 7, 4.0, 1.0, matWallLight);
      this._addBox(-9.5, 0.28, 10.5, 7, 4.0, 1.0, matWallLight);
      this._addBox(9.5, 0.28, 10.5, 7, 4.0, 1.0, matWallLight);
      this._addBox(-12.5, 0.28, -6.5, 1.0, 4.0, 7, matWallDark);
      this._addBox(-12.5, 0.28, 6.5, 1.0, 4.0, 7, matWallDark);
      this._addBox(12.5, 0.28, -6.5, 1.0, 4.0, 7, matWallDark);
      this._addBox(12.5, 0.28, 6.5, 1.0, 4.0, 7, matWallDark);

      // 外壁バットレスリブ柱＋45°チャンファー屋根縁！
      this._addButtressRibs(0, 0.28, 11.05, 22, 4.2, 'x', matRib);
      this._addButtressRibs(0, 0.28, -11.05, 22, 4.2, 'x', matRib);
      this._addChamferCornice(0, 4.7, 10.6, 26, 'x', -1, matRib);
      this._addChamferCornice(0, 4.7, -10.6, 26, 'x', 1, matRib);

      // 外壁を這うL字工業ダクトパイプ（TubeGeometry：3枚目リファレンス再現！）
      this.worldGroup.add(
        M.buildIndustrialPipe(
          THREE,
          [
            [8.2, 1.0, 11.2],
            [8.2, 3.8, 11.2],
            [11.4, 3.8, 11.2],
            [11.4, 4.9, 9.4],
          ],
          0.24,
          matRib
        ),
        M.buildIndustrialPipe(
          THREE,
          [
            [-8.2, 1.0, -11.2],
            [-8.2, 3.8, -11.2],
            [-11.4, 3.8, -11.2],
            [-11.4, 4.9, -9.4],
          ],
          0.24,
          matRib
        )
      );

      // 正面外壁の縦長2連ホログラム・チャンピオンバナー！（3枚目 ROW 3 の発光ウィンドウ再現！）
      for (const bx of [-8.8, -10.6]) {
        const banner = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 2.5), matBanner);
        banner.position.set(bx, 2.55, 11.08);
        this.worldGroup.add(banner);
      }
      for (const bx of [8.8, 10.6]) {
        const banner = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 2.5), matBanner);
        banner.rotation.y = Math.PI;
        banner.position.set(bx, 2.55, -11.08);
        this.worldGroup.add(banner);
      }

      // 1階内部の戦術コンソール遮蔽物
      this._addCargoContainer(-4.2, 0.28, 0, 2.2, 1.45, 5.2, matContBlue, matRib);
      this._addCargoContainer(4.2, 0.28, 0, 2.2, 1.45, 5.2, matContBlue, matRib);

      // 2階ルーフデッキ（Y = 4.28m）＋1階天井ダークライナー＋胸壁＋中央通信コア＋回転パラボラアンテナ！
      const ceilingLiner = new THREE.Mesh(new THREE.BoxGeometry(25.6, 0.08, 21.6), matRib);
      ceilingLiner.position.set(0, 4.24, 0);
      this.worldGroup.add(ceilingLiner);
      this._addBox(0, 4.28, 0, 26, 0.45, 22, matDeck, { mapColor: 'rgba(148,163,184,0.65)' });
      this._addBox(-8.5, 4.73, -10.6, 8, 1.15, 0.7, matWallLight);
      this._addBox(8.5, 4.73, -10.6, 8, 1.15, 0.7, matWallLight);
      this._addBox(-8.5, 4.73, 10.6, 8, 1.15, 0.7, matWallLight);
      this._addBox(8.5, 4.73, 10.6, 8, 1.15, 0.7, matWallLight);
      this._addBox(0, 4.73, 0, 4.6, 2.1, 4.6, matWallDark);

      const mainDish = M.buildSatelliteDish(THREE);
      mainDish.group.position.set(0, 6.83, 0);
      this.worldGroup.add(mainDish.group);
      this.dishes.push(mainDish);

      // 手すり付き東西ワイドスロープ
      this._addRamp(-18.5, 0, 11.5, 6.0, 0.0, 4.55, 'x', 1, matDeckSmall, true);
      this._addRamp(18.5, 0, 11.5, 6.0, 4.55, 0.0, 'x', 1, matDeckSmall, true);

      // ================================================================
      // 2. 北セクター：スナイパー・オーバーウォッチ要塞（Y = 5.4m）
      // ================================================================
      this._addBox(0, 0, -44, 24, 5.4, 12, matWallDark, { mapColor: 'rgba(71,85,105,0.75)' });
      this._addButtressRibs(0, 0, -37.95, 20, 5.3, 'x', matRib);
      this._addBox(-8, 5.4, -38.4, 6.5, 1.15, 0.7, matWallLight);
      this._addBox(8, 5.4, -38.4, 6.5, 1.15, 0.7, matWallLight);
      this._addBox(0, 5.4, -49.6, 22, 1.4, 0.7, matWallLight);

      const northDish = M.buildSatelliteDish(THREE);
      northDish.group.position.set(9.5, 5.4, -46);
      this.worldGroup.add(northDish.group);
      this.dishes.push(northDish);

      this._addRamp(-18, -44, 12, 5.2, 0, 5.4, 'x', 1, matDeckSmall, true);
      this._addRamp(18, -44, 12, 5.2, 5.4, 0, 'x', 1, matDeckSmall, true);

      this._addCargoContainer(-11, 0, -25, 6.2, 2.5, 2.8, matContRed, matRib);
      this._addCargoContainer(11, 0, -25, 6.2, 2.5, 2.8, matContGold, matRib);
      this._addBox(0, 0, -26, 4.2, 1.35, 2.0, matWallLight);

      // ================================================================
      // 3. 南セクター：インダストリアル・カーゴデッキ＆大スロープ
      // ================================================================
      this._addBox(0, 0, 44, 30, 3.6, 14, matWallLight, { mapColor: 'rgba(100,116,139,0.65)' });
      this._addButtressRibs(0, 0, 36.95, 26, 3.5, 'x', matRib);
      this._addRamp(0, 31.5, 9.0, 11.5, 0.0, 3.6, 'z', 1, matDeck, true);
      this._addBox(-10, 3.6, 37.5, 7, 1.15, 0.7, matWallDark);
      this._addBox(10, 3.6, 37.5, 7, 1.15, 0.7, matWallDark);

      this._addCargoContainer(-18, 0, 25, 3.2, 2.6, 7.5, matContRed, matRib);
      this._addCargoContainer(-13.5, 0, 26, 3.2, 2.6, 7.5, matContBlue, matRib);
      this._addCargoContainer(17, 0, 24, 7.5, 2.6, 3.2, matContGold, matRib);
      this._addCargoContainer(17, 2.6, 24, 6.5, 2.5, 3.0, matContRed, matRib);

      // ================================================================
      // 4. 東西サイドアウトポスト＆積層スカルプト自然岩柱＆砂漠ブッシュ群！
      // ================================================================
      this._addBox(-45, 0, -10, 10, 3.8, 16, matWallLight);
      this._addButtressRibs(-39.95, 0, -10, 12, 3.7, 'z', matRib);
      this._addRamp(-45, 3, 5.5, 10, 3.8, 0, 'z', 1, matDeckSmall, true);
      this._addBox(-40.4, 3.8, -10, 0.7, 1.15, 12, matWallDark);
      this._addCargoContainer(-30, 0, -14, 3.2, 2.6, 7.2, matContBlue, matRib);
      this._addBox(-31, 0, 15, 5.5, 1.5, 2.4, matWallDark);

      this._addBox(45, 0, 10, 10, 3.8, 16, matWallLight);
      this._addButtressRibs(39.95, 0, 10, 12, 3.7, 'z', matRib);
      this._addRamp(45, -3, 5.5, 10, 0, 3.8, 'z', 1, matDeckSmall, true);
      this._addBox(40.4, 3.8, 10, 0.7, 1.15, 12, matWallDark);
      this._addCargoContainer(30, 0, 14, 3.2, 2.6, 7.2, matContRed, matRib);
      this._addBox(31, 0, -15, 5.5, 1.5, 2.4, matWallDark);

      // フィールド内の自然スカルプト砂岩柱（豆腐ボックスではなく本物のスカルプト岩＋衝突判定！）
      const rockFormations = [
        [-14.2, -10.8, 3.6, 4.8], // 中央アウトポスト脇の赤岩（3枚目ROW 3の構図再現！）
        [14.2, 10.8, 3.8, 4.5],
        [-28, -34, 5.4, 5.2],
        [28, -34, 5.8, 5.8],
        [-34, 34, 6.0, 5.0],
        [34, 35, 5.4, 4.8],
        [-56, -32, 7.2, 6.8],
        [56, -28, 7.5, 6.4],
        [-54, 28, 6.8, 6.2],
        [55, 32, 7.0, 6.5],
      ];
      rockFormations.forEach(([rx, rz, rw, rh], idx) => {
        const ty = this.getTerrainHeight(rx, rz);
        const rockMesh = M.buildSculptedCanyonRock(THREE, rw, rh, rw * 0.9, matRock, 40 + idx);
        rockMesh.position.set(rx, ty - 0.25, rz);
        this.worldGroup.add(rockMesh);
        this.raycastMeshes.push(rockMesh);

        const colW = rw * 0.78;
        this.boxes.push({
          minX: rx - colW * 0.5,
          maxX: rx + colW * 0.5,
          minY: ty,
          maxY: ty + rh * 0.92,
          minZ: rz - colW * 0.5,
          maxZ: rz + colW * 0.5,
          climbable: true,
        });
        this.minimapRects.push({
          x: rx - colW * 0.5,
          z: rz - colW * 0.5,
          w: colW,
          d: colW,
          color: 'rgba(180, 110, 78, 0.55)',
        });
      });

      // 砂漠の乾燥ブッシュ群（72株：岩陰や建物脇に自然配置）
      for (let i = 0; i < 72; i++) {
        const ang = (i * 2.39996) % (Math.PI * 2); // 黄金角分散
        const rad = 14 + ((i * 11) % 62);
        const bx = Math.cos(ang) * rad;
        const bz = Math.sin(ang) * rad;
        // 建物の床デッキ上は避ける
        if (Math.abs(bx) < 14 && Math.abs(bz) < 12) continue;
        const by = this.getTerrainHeight(bx, bz);
        const bush = M.buildDesertBush(THREE, 0.75 + (i % 4) * 0.24);
        bush.position.set(bx, by - 0.04, bz);
        bush.rotation.y = ang;
        this.worldGroup.add(bush);
      }

      this.coverNodes = [
        new THREE.Vector3(-11, 0, -21),
        new THREE.Vector3(11, 0, -21),
        new THREE.Vector3(-22, 0, -8),
        new THREE.Vector3(22, 0, 8),
        new THREE.Vector3(-16, 0, 20),
        new THREE.Vector3(15, 0, 20),
        new THREE.Vector3(0, 4.75, -7),
        new THREE.Vector3(0, 4.75, 7),
        new THREE.Vector3(-6, 5.4, -41),
        new THREE.Vector3(6, 5.4, -41),
        new THREE.Vector3(-8, 3.6, 41),
        new THREE.Vector3(8, 3.6, 41),
        new THREE.Vector3(-43, 3.8, -10),
        new THREE.Vector3(43, 3.8, 10),
        new THREE.Vector3(-30, 0, 11),
        new THREE.Vector3(30, 0, -11),
      ];
    }

    _buildGimmicks() {
      const padCoords = [
        [0, 0, -17],
        [0, 0, 18],
        [-27, 0, 0],
        [27, 0, 0],
        [0, 3.6, 48],
      ];
      for (const [px, py, pz] of padCoords) {
        const y = py > 0 ? py : this.getTerrainHeight(px, pz);
        this.addJumpPad(new this.THREE.Vector3(px, y, pz));
      }

      this._addZipline(new this.THREE.Vector3(-6, 6.0, -10.5), new this.THREE.Vector3(-6, 6.8, -38.5));
      this._addZipline(new this.THREE.Vector3(6, 6.0, 10.5), new this.THREE.Vector3(6, 5.1, 37.8));
      this._addZipline(new this.THREE.Vector3(-40.5, 5.2, -10), new this.THREE.Vector3(-12.5, 6.0, -4));
      this._addZipline(new this.THREE.Vector3(40.5, 5.2, 10), new this.THREE.Vector3(12.5, 6.0, 4));

      const binSpecs = [
        [-7, 0, -15, 0],
        [7, 0, 15, Math.PI],
        [-24, 0, -24, Math.PI * 0.25],
        [24, 0, -24, -Math.PI * 0.25],
        [-24, 0, 32, Math.PI * 0.5],
        [24, 0, 32, -Math.PI * 0.5],
        [-45, 3.8, -15, 0],
        [45, 3.8, 15, Math.PI],
      ];
      for (const [bx, by, bz, rot] of binSpecs) {
        const y = by > 0 ? by : this.getTerrainHeight(bx, bz);
        this._addSupplyBin(bx, y, bz, rot);
      }
    }

    // 3枚目 ROW 2 リファレンス準拠の油圧ショック付き八角形ジャンプパッド！
    addJumpPad(pos) {
      const built = window.ApexModels.buildOctagonalJumpPad(this.THREE);
      built.group.position.copy(pos);
      this.worldGroup.add(built.group);

      const pad = {
        pos: pos.clone(),
        radius: 1.72,
        group: built.group,
        ring: built.ring,
        auraCone: built.auraCone,
        pulse: Math.random() * 6.28,
      };
      this.jumpPads.push(pad);
      return pad;
    }

    _addZipline(start, end) {
      const THREE = this.THREE;
      const poleMat = new THREE.MeshStandardMaterial({
        color: 0xea580c,
        roughness: 0.35,
        metalness: 0.72,
      });
      const metalMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.4,
        metalness: 0.8,
      });

      for (const p of [start, end]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 2.3, 10), poleMat);
        pole.position.set(p.x, p.y - 0.85, p.z);
        pole.castShadow = true;
        const pulley = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.045, 8, 16), metalMat);
        pulley.position.set(p.x, p.y + 0.05, p.z);
        this.worldGroup.add(pole, pulley);
      }

      const dir = new THREE.Vector3().subVectors(end, start);
      const len = dir.length();
      const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);

      const cableGeo = new THREE.CylinderGeometry(0.035, 0.035, len, 8);
      cableGeo.rotateX(Math.PI / 2);
      const cable = new THREE.Mesh(
        cableGeo,
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 })
      );
      cable.position.copy(mid);
      cable.lookAt(end);
      this.worldGroup.add(cable);

      this.ziplines.push({
        start: start.clone(),
        end: end.clone(),
        length: len,
      });
    }

    // 3枚目 ROW 1 リファレンス準拠のカプセル型サプライボックス！
    _addSupplyBin(x, y, z, rotY) {
      const built = window.ApexModels.buildSupplyBinCapsule(this.THREE);
      built.group.position.set(x, y, z);
      built.group.rotation.y = rotY;
      this.worldGroup.add(built.group);

      this.boxes.push({
        minX: x - 1.32,
        maxX: x + 1.32,
        minY: y,
        maxY: y + 1.15,
        minZ: z - 0.72,
        maxZ: z + 0.72,
        climbable: true,
      });

      this.supplyBins.push({
        pos: new this.THREE.Vector3(x, y + 0.6, z),
        opened: false,
        openAnim: 0,
        lidPivot: built.lidPivot,
        ledMat: built.ledMat,
        interiorLootGroup: built.interiorLootGroup,
      });
    }

    resetSupplyBins() {
      for (const bin of this.supplyBins) {
        bin.opened = false;
        bin.openAnim = 0;
        bin.lidPivot.rotation.x = 0;
        bin.ledMat.color.setHex(0x38bdf8);
        if (bin.interiorLootGroup) bin.interiorLootGroup.visible = true;
      }
    }

    // キャニオンの空気感を高める浮遊ダスト粒子
    _buildAtmosphericDust() {
      const THREE = this.THREE;
      const count = 340;
      const positions = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        positions[i * 3] = (Math.random() - 0.5) * 140;
        positions[i * 3 + 1] = 0.5 + Math.random() * 16;
        positions[i * 3 + 2] = (Math.random() - 0.5) * 140;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.PointsMaterial({
        color: 0xfde68a,
        size: 0.18,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      });
      this.dustPoints = new THREE.Points(geo, mat);
      this.worldGroup.add(this.dustPoints);
    }

    _buildRing() {
      const THREE = this.THREE;
      const ringMat = window.ApexTextures.buildRingMaterial(THREE);
      const ringGeo = new THREE.CylinderGeometry(1, 1, 70, 64, 1, true);
      this.ringMesh = new THREE.Mesh(ringGeo, ringMat);
      this.ringMesh.position.set(0, 35, 0);
      this.ringMesh.scale.set(this.ringRadius, 1, this.ringRadius);
      this.scene.add(this.ringMesh);
    }

    update(dt) {
      for (const pad of this.jumpPads) {
        pad.pulse += dt * 4.5;
        const s = 1 + Math.sin(pad.pulse) * 0.05;
        pad.ring.scale.set(s, s, 1);
        if (pad.auraCone) {
          pad.auraCone.material.opacity = 0.28 + Math.sin(pad.pulse) * 0.12;
        }
      }

      for (const dish of this.dishes) {
        dish.dishPivot.rotation.y += dt * 0.32;
      }

      if (this.dustPoints) {
        this.dustPoints.rotation.y += dt * 0.018;
      }

      for (const bin of this.supplyBins) {
        if (bin.opened && bin.openAnim < 1) {
          bin.openAnim = Math.min(1, bin.openAnim + dt * 3.2);
          const ease = 1 - Math.pow(1 - bin.openAnim, 3);
          bin.lidPivot.rotation.x = -ease * 1.36;
          bin.ledMat.color.setHex(0x475569);
          if (bin.openAnim >= 0.95 && bin.interiorLootGroup) {
            bin.interiorLootGroup.visible = false;
          }
        }
      }

      if (this.ringMesh) {
        this.ringMesh.scale.set(this.ringRadius, 1, this.ringRadius);
        this.ringMesh.position.x = this.ringCenter.x;
        this.ringMesh.position.z = this.ringCenter.y;
        if (this.ringMesh.material.map) {
          this.ringMesh.material.map.offset.y -= dt * 0.25;
        }
      }
    }

    sampleRamp(x, z, currentFeetY) {
      let bestY = -Infinity;
      let slopeX = 0;
      let slopeZ = 0;

      for (const r of this.ramps) {
        if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) {
          let t = 0;
          if (r.axis === 'x') {
            t = (x - r.minX) / (r.maxX - r.minX);
          } else {
            t = (z - r.minZ) / (r.maxZ - r.minZ);
          }
          if (r.dir < 0) t = 1 - t;
          t = Math.max(0, Math.min(1, t));
          const y = r.yStart + (r.yEnd - r.yStart) * t;

          if (currentFeetY >= y - 0.85 && y > bestY) {
            bestY = y;
            const rise = (r.yEnd - r.yStart) * (r.dir > 0 ? 1 : -1);
            if (r.axis === 'x') {
              slopeX = -rise / (r.maxX - r.minX);
              slopeZ = 0;
            } else {
              slopeX = 0;
              slopeZ = -rise / (r.maxZ - r.minZ);
            }
          }
        }
      }
      return { y: bestY, slopeX, slopeZ };
    }

    resolveCapsule(pos, vel, radius, height, stepHeight) {
      let grounded = false;
      let hitWallNormal = null;
      let hitWallTopY = 0;

      const maxR = 82.5;
      const distSq = pos.x * pos.x + pos.z * pos.z;
      if (distSq > maxR * maxR) {
        const dist = Math.sqrt(distSq);
        pos.x = (pos.x / dist) * maxR;
        pos.z = (pos.z / dist) * maxR;
      }

      // 起伏地形の標高＆勾配（砂丘の下りでもスライディングが加速する！）
      let floorY = this.getTerrainHeight(pos.x, pos.z);
      const eps = 0.6;
      let slopeX = (floorY - this.getTerrainHeight(pos.x + eps, pos.z)) / eps;
      let slopeZ = (floorY - this.getTerrainHeight(pos.x, pos.z + eps)) / eps;

      const rampSample = this.sampleRamp(pos.x, pos.z, pos.y);
      if (rampSample.y > floorY) {
        floorY = rampSample.y;
        slopeX = rampSample.slopeX;
        slopeZ = rampSample.slopeZ;
      }

      for (const b of this.boxes) {
        const cx = Math.max(b.minX, Math.min(pos.x, b.maxX));
        const cz = Math.max(b.minZ, Math.min(pos.z, b.maxZ));
        const dx = pos.x - cx;
        const dz = pos.z - cz;
        const horizDistSq = dx * dx + dz * dz;

        if (horizDistSq < radius * radius) {
          if (pos.y >= b.maxY - stepHeight && vel.y <= 1.5) {
            if (b.maxY > floorY) {
              floorY = b.maxY;
              slopeX = 0;
              slopeZ = 0;
            }
            continue;
          }

          if (pos.y + height > b.minY && pos.y < b.minY && vel.y > 0) {
            pos.y = b.minY - height;
            vel.y = 0;
            continue;
          }

          if (pos.y < b.maxY - 0.05 && pos.y + height > b.minY + 0.05) {
            let nx = 0;
            let nz = 0;
            if (horizDistSq > 1e-6) {
              const dist = Math.sqrt(horizDistSq);
              const push = radius - dist;
              nx = dx / dist;
              nz = dz / dist;
              pos.x += nx * push;
              pos.z += nz * push;
            } else {
              const penLeft = Math.abs(pos.x - b.minX);
              const penRight = Math.abs(pos.x - b.maxX);
              const penFront = Math.abs(pos.z - b.minZ);
              const penBack = Math.abs(pos.z - b.maxZ);
              const minPen = Math.min(penLeft, penRight, penFront, penBack);
              if (minPen === penLeft) {
                pos.x = b.minX - radius;
                nx = -1;
              } else if (minPen === penRight) {
                pos.x = b.maxX + radius;
                nx = 1;
              } else if (minPen === penFront) {
                pos.z = b.minZ - radius;
                nz = -1;
              } else {
                pos.z = b.maxZ + radius;
                nz = 1;
              }
            }

            if (b.climbable) {
              hitWallNormal = { x: nx, z: nz };
              hitWallTopY = Math.max(hitWallTopY, b.maxY);
            }
          }
        }
      }

      if (pos.y <= floorY + 0.04 && vel.y <= 0.1) {
        pos.y = floorY;
        vel.y = 0;
        grounded = true;
      }

      return {
        grounded,
        floorY,
        slopeX,
        slopeZ,
        hitWallNormal,
        hitWallTopY,
      };
    }

    hasLineOfSight(fromVec, toVec) {
      const THREE = this.THREE;
      const dir = new THREE.Vector3().subVectors(toVec, fromVec);
      const dist = dir.length();
      if (dist < 0.2) return true;
      dir.divideScalar(dist);

      if (!this._losRay) this._losRay = new THREE.Raycaster();
      this._losRay.set(fromVec, dir);
      this._losRay.near = 0.2;
      this._losRay.far = dist - 0.3;

      const hits = this._losRay.intersectObjects(this.raycastMeshes, false);
      return hits.length === 0;
    }
  }

  window.ApexWorld = ApexWorld;
})();
