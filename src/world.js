// ============================================================================
// APEX FRONTIER — 3D Canyon Arena, Colliders, Slopes, Jump Pads, Ziplines & Bins
// ============================================================================
(function () {
  'use strict';

  class ApexWorld {
    constructor(THREE, scene, renderer) {
      this.THREE = THREE;
      this.scene = scene;
      this.renderer = renderer;

      this.boxes = [];         // AABB colliders: { minX, maxX, minY, maxY, minZ, maxZ, climbable }
      this.ramps = [];         // Slope colliders: { minX, maxX, minZ, maxZ, yStart, yEnd, axis, dir }
      this.raycastMeshes = []; // 弾道・視線判定用メッシュ
      this.jumpPads = [];
      this.ziplines = [];
      this.supplyBins = [];
      this.coverNodes = [];    // AI戦術カバー地点
      this.minimapRects = [];  // ミニマップ描画用

      this.ringCenter = new THREE.Vector2(0, 0);
      this.ringRadius = 86;
      this.ringTargetRadius = 86;
      this.ringMesh = null;

      this.worldGroup = new THREE.Group();
      this.scene.add(this.worldGroup);

      this._setupSkyAndLighting();
      this._buildArenaGeometry();
      this._buildGimmicks();
      this._buildRing();
    }

    _setupSkyAndLighting() {
      const THREE = this.THREE;
      const ibl = window.ApexTextures.buildIBL(THREE, this.renderer);
      this.scene.environment = ibl.envMap;
      this.scene.background = ibl.skyTexture;
      this.scene.fog = new THREE.FogExp2(0xd8a47f, 0.0042);

      // 半球環境ライト（空の青と赤土の照り返し）
      const hemi = new THREE.HemisphereLight(0xdbeafe, 0x9a5b3c, 0.72);
      hemi.position.set(0, 60, 0);
      this.scene.add(hemi);

      // メイン太陽光（高精細シャドウ）
      this.sunLight = new THREE.DirectionalLight(0xfff3db, 2.55);
      this.sunLight.position.set(58, 84, 44);
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.width = 2048;
      this.sunLight.shadow.mapSize.height = 2048;
      this.sunLight.shadow.camera.near = 10;
      this.sunLight.shadow.camera.far = 210;
      const d = 88;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.bias = -0.00045;
      this.scene.add(this.sunLight);

      // 中央コマンドビル内部のクールなフィルライト
      const indoorLight = new THREE.PointLight(0x38bdf8, 3.2, 26, 1.5);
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

    // スロープ（歩いて登れる＆スライディングで加速して滑り降りられる斜面）
    _addRamp(x, z, w, d, yStart, yEnd, axis, dir, material) {
      const THREE = this.THREE;
      const rise = yEnd - yStart;
      const run = axis === 'z' ? d : w;
      const length = Math.hypot(run, rise);
      const angle = Math.atan2(rise, run);

      const thickness = 0.45;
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

      this.ramps.push({
        minX: x - w * 0.5,
        maxX: x + w * 0.5,
        minZ: z - d * 0.5,
        maxZ: z + d * 0.5,
        yStart,
        yEnd,
        axis,
        dir, // +1: min->max で高くなる, -1: max->min で高くなる
      });

      this.minimapRects.push({
        x: x - w * 0.5,
        z: z - d * 0.5,
        w,
        d,
        color: 'rgba(251, 191, 36, 0.35)',
      });
    }

    _buildArenaGeometry() {
      const THREE = this.THREE;
      const T = window.ApexTextures;

      const matGround = T.buildCanyonGround(THREE, 36, 36);
      const matRock = T.buildCanyonRock(THREE);
      const matWallLight = T.buildSciFiWall(THREE, 2, 1, '#dce3ec', '#ff5520');
      const matWallDark = T.buildSciFiWall(THREE, 2, 1, '#475569', '#38bdf8');
      const matDeck = T.buildMetalDeck(THREE, 4, 4);
      const matDeckSmall = T.buildMetalDeck(THREE, 2, 2);
      const matContRed = T.buildCorrugatedMetal(THREE, '#b91c1c');
      const matContBlue = T.buildCorrugatedMetal(THREE, '#0369a1');
      const matContGold = T.buildCorrugatedMetal(THREE, '#b45309');

      // 地面（広大なキャニオンフロア）
      const groundGeo = new THREE.PlaneGeometry(260, 260);
      const ground = new THREE.Mesh(groundGeo, matGround);
      ground.rotation.x = -Math.PI / 2;
      ground.receiveShadow = true;
      this.worldGroup.add(ground);
      this.raycastMeshes.push(ground);

      // 外周境界の巨大メサ断崖（直径約176mのキャニオン壁）
      const cliffCount = 24;
      const arenaRadius = 88;
      for (let i = 0; i < cliffCount; i++) {
        const ang = (i / cliffCount) * Math.PI * 2;
        const cx = Math.cos(ang) * arenaRadius;
        const cz = Math.sin(ang) * arenaRadius;
        const h = 16 + ((i * 7) % 11);
        const w = 28 + ((i * 5) % 8);
        const rockGeo = new THREE.DodecahedronGeometry(w * 0.55, 1);
        const rock = new THREE.Mesh(rockGeo, matRock);
        rock.position.set(cx, h * 0.38, cz);
        rock.scale.set(1.2, h / 12, 1.1);
        rock.rotation.y = ang + i;
        rock.castShadow = true;
        rock.receiveShadow = true;
        this.worldGroup.add(rock);
      }

      // 遠景の巨大フロンティア軌道タワー（ApexらしいSFランドマーク）
      const towerMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.5,
        metalness: 0.6,
      });
      const tower1 = new THREE.Mesh(new THREE.BoxGeometry(16, 135, 16), towerMat);
      tower1.position.set(-115, 62, -95);
      tower1.rotation.z = -0.08;
      this.worldGroup.add(tower1);

      const towerBeacon = new THREE.Mesh(
        new THREE.BoxGeometry(18, 3, 18),
        new THREE.MeshBasicMaterial({ color: 0xff5520 })
      );
      towerBeacon.position.set(-119, 112, -95);
      this.worldGroup.add(towerBeacon);

      // ================================================================
      // 1. 中央コマンドセンター（2階建て立体拠点 + 両側スロープ）
      // ================================================================
      // 中央基礎デッキ
      this._addBox(0, 0, 0, 26, 0.25, 22, matDeck, { mapColor: 'rgba(100,116,139,0.45)' });
      // 1階外壁（4方向に広い出入口を確保）
      this._addBox(-9.5, 0.25, -10.5, 7, 4.0, 1.0, matWallLight);
      this._addBox(9.5, 0.25, -10.5, 7, 4.0, 1.0, matWallLight);
      this._addBox(-9.5, 0.25, 10.5, 7, 4.0, 1.0, matWallLight);
      this._addBox(9.5, 0.25, 10.5, 7, 4.0, 1.0, matWallLight);
      this._addBox(-12.5, 0.25, -6.5, 1.0, 4.0, 7, matWallDark);
      this._addBox(-12.5, 0.25, 6.5, 1.0, 4.0, 7, matWallDark);
      this._addBox(12.5, 0.25, -6.5, 1.0, 4.0, 7, matWallDark);
      this._addBox(12.5, 0.25, 6.5, 1.0, 4.0, 7, matWallDark);

      // 1階内部の戦術遮蔽コア
      this._addBox(-4.2, 0.25, 0, 2.2, 1.45, 5.2, matContBlue);
      this._addBox(4.2, 0.25, 0, 2.2, 1.45, 5.2, matContBlue);

      // 2階ルーフデッキ（Y = 4.25m）
      this._addBox(0, 4.25, 0, 26, 0.45, 22, matDeck, { mapColor: 'rgba(148,163,184,0.65)' });
      // 屋上胸壁（ヘッドグリッチ＆カバー射撃用：高さ1.15m）
      this._addBox(-8.5, 4.7, -10.6, 8, 1.15, 0.7, matWallLight);
      this._addBox(8.5, 4.7, -10.6, 8, 1.15, 0.7, matWallLight);
      this._addBox(-8.5, 4.7, 10.6, 8, 1.15, 0.7, matWallLight);
      this._addBox(8.5, 4.7, 10.6, 8, 1.15, 0.7, matWallLight);
      this._addBox(0, 4.7, 0, 4.4, 2.2, 4.4, matWallDark); // 屋上中央アンテナ塔コア

      // 中央2階へ駆け上がる東西ワイドスロープ（スライディング滑走スポット！）
      this._addRamp(-18.5, 0, 11.5, 6.0, 0.0, 4.5, 'x', 1, matDeckSmall);
      this._addRamp(18.5, 0, 11.5, 6.0, 4.5, 0.0, 'x', 1, matDeckSmall);

      // ================================================================
      // 2. 北セクター：スナイパー・オーバーウォッチデッキ（Y = 5.4m）
      // ================================================================
      this._addBox(0, 0, -44, 24, 5.4, 12, matWallDark, { mapColor: 'rgba(71,85,105,0.75)' });
      this._addBox(-8, 5.4, -38.4, 6.5, 1.15, 0.7, matWallLight);
      this._addBox(8, 5.4, -38.4, 6.5, 1.15, 0.7, matWallLight);
      this._addBox(0, 5.4, -49.6, 22, 1.4, 0.7, matWallLight);
      // 北デッキへの両翼スロープ
      this._addRamp(-18, -44, 12, 5.2, 0, 5.4, 'x', 1, matDeckSmall);
      this._addRamp(18, -44, 12, 5.2, 5.4, 0, 'x', 1, matDeckSmall);

      // 中央と北の間のカバー群
      this._addBox(-11, 0, -25, 6.2, 2.5, 2.8, matContRed);
      this._addBox(11, 0, -25, 6.2, 2.5, 2.8, matContGold);
      this._addBox(0, 0, -26, 4.2, 1.35, 2.0, matWallLight);

      // ================================================================
      // 3. 南セクター：インダストリアル・コンテナヤード＆ロングスロープヒル
      // ================================================================
      this._addBox(0, 0, 44, 30, 3.6, 14, matWallLight, { mapColor: 'rgba(100,116,139,0.65)' });
      // 南デッキから中央へ向かって滑り降りられる大スロープ！
      this._addRamp(0, 31.5, 9.0, 11.5, 0.0, 3.6, 'z', 1, matDeck);
      this._addBox(-10, 3.6, 37.5, 7, 1.15, 0.7, matWallDark);
      this._addBox(10, 3.6, 37.5, 7, 1.15, 0.7, matWallDark);

      // コンテナ群（パルクール＆ウォールクライムで登れる高さ 2.6m）
      this._addBox(-18, 0, 25, 3.2, 2.6, 7.5, matContRed);
      this._addBox(-13.5, 0, 26, 3.2, 2.6, 7.5, matContBlue);
      this._addBox(17, 0, 24, 7.5, 2.6, 3.2, matContGold);
      this._addBox(17, 2.6, 24, 6.5, 2.5, 3.0, matContRed); // 2段積みコンテナ

      // ================================================================
      // 4. 西セクター & 東セクター：サイドバンカー＆キャニオン岩柱
      // ================================================================
      // 西バンカー（X = -44）
      this._addBox(-45, 0, -10, 10, 3.8, 16, matWallLight);
      this._addRamp(-45, 3, 5.5, 10, 3.8, 0, 'z', 1, matDeckSmall);
      this._addBox(-40.4, 3.8, -10, 0.7, 1.15, 12, matWallDark);
      this._addBox(-30, 0, -14, 3.2, 2.6, 7.2, matContBlue);
      this._addBox(-31, 0, 15, 5.5, 1.5, 2.4, matWallDark);

      // 東バンカー（X = +44）
      this._addBox(45, 0, 10, 10, 3.8, 16, matWallLight);
      this._addRamp(45, -3, 5.5, 10, 0, 3.8, 'z', 1, matDeckSmall);
      this._addBox(40.4, 3.8, 10, 0.7, 1.15, 12, matWallDark);
      this._addBox(30, 0, 14, 3.2, 2.6, 7.2, matContRed);
      this._addBox(31, 0, -15, 5.5, 1.5, 2.4, matWallDark);

      // フィールド各所の自然岩カバー
      const rockPositions = [
        [-28, -34, 4.5, 4.2],
        [28, -34, 4.8, 4.6],
        [-34, 34, 5.0, 4.2],
        [34, 35, 4.6, 4.0],
        [-56, -32, 6.0, 5.5],
        [56, -28, 6.2, 5.2],
        [-54, 28, 5.6, 5.0],
        [55, 32, 5.8, 5.4],
      ];
      for (const [rx, rz, rw, rh] of rockPositions) {
        this._addBox(rx, 0, rz, rw, rh, rw, matRock, {
          mapColor: 'rgba(180, 110, 78, 0.55)',
        });
      }

      // AI戦術カバー＆パトロールポイント登録
      this.coverNodes = [
        new THREE.Vector3(-11, 0, -21),
        new THREE.Vector3(11, 0, -21),
        new THREE.Vector3(-22, 0, -8),
        new THREE.Vector3(22, 0, 8),
        new THREE.Vector3(-16, 0, 20),
        new THREE.Vector3(15, 0, 20),
        new THREE.Vector3(0, 4.7, -7),
        new THREE.Vector3(0, 4.7, 7),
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
      // 1. ジャンプパッド初期配置（5基）
      const padCoords = [
        [0, 0, -17],      // 中央北側から一気に屋上or北タワーへ飛べる
        [0, 0, 18],       // 中央南側
        [-27, 0, 0],      // 西側アプローチ
        [27, 0, 0],       // 東側アプローチ
        [0, 3.6, 48],     // 南高台からの大ジャンプ台
      ];
      for (const [px, py, pz] of padCoords) {
        this.addJumpPad(new this.THREE.Vector3(px, py, pz));
      }

      // 2. ジップライン（4路線：高台間を高速立体移動！）
      this._addZipline(new this.THREE.Vector3(-6, 6.0, -10.5), new this.THREE.Vector3(-6, 6.8, -38.5));
      this._addZipline(new this.THREE.Vector3(6, 6.0, 10.5), new this.THREE.Vector3(6, 5.1, 37.8));
      this._addZipline(new this.THREE.Vector3(-40.5, 5.2, -10), new this.THREE.Vector3(-12.5, 6.0, -4));
      this._addZipline(new this.THREE.Vector3(40.5, 5.2, 10), new this.THREE.Vector3(12.5, 6.0, 4));

      // 3. サプライボックス（Supply Bins：8基）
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
        this._addSupplyBin(bx, by, bz, rot);
      }
    }

    // オクタン系Ultでも呼べる動的ジャンプパッド追加
    addJumpPad(pos) {
      const THREE = this.THREE;
      const group = new THREE.Group();
      group.position.copy(pos);

      const baseMat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.4,
        metalness: 0.75,
      });
      const glowMat = new THREE.MeshBasicMaterial({
        color: 0x22c55e,
      });

      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.7, 0.22, 20), baseMat);
      base.position.y = 0.11;
      base.castShadow = true;
      base.receiveShadow = true;
      group.add(base);

      const cushion = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.25, 0.28, 20), glowMat);
      cushion.position.y = 0.16;
      group.add(cushion);

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.32, 0.07, 10, 28),
        new THREE.MeshBasicMaterial({ color: 0x86efac })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.28;
      group.add(ring);

      this.worldGroup.add(group);
      const pad = { pos: pos.clone(), radius: 1.65, group, ring, pulse: Math.random() * 6.28 };
      this.jumpPads.push(pad);
      return pad;
    }

    _addZipline(start, end) {
      const THREE = this.THREE;
      const poleMat = new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        roughness: 0.35,
        metalness: 0.7,
      });

      for (const p of [start, end]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 2.2, 10), poleMat);
        pole.position.set(p.x, p.y - 0.8, p.z);
        pole.castShadow = true;
        this.worldGroup.add(pole);
      }

      const dir = new THREE.Vector3().subVectors(end, start);
      const len = dir.length();
      const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);

      const cableGeo = new THREE.CylinderGeometry(0.035, 0.035, len, 8);
      cableGeo.rotateX(Math.PI / 2);
      const cableMat = new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        metalness: 0.9,
        roughness: 0.2,
      });
      const cable = new THREE.Mesh(cableGeo, cableMat);
      cable.position.copy(mid);
      cable.lookAt(end);
      this.worldGroup.add(cable);

      this.ziplines.push({
        start: start.clone(),
        end: end.clone(),
        length: len,
      });
    }

    _addSupplyBin(x, y, z, rotY) {
      const THREE = this.THREE;
      const group = new THREE.Group();
      group.position.set(x, y, z);
      group.rotation.y = rotY;

      const bodyMat = new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.36,
        metalness: 0.45,
      });
      const trimMat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.5,
        metalness: 0.7,
      });
      const ledMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });

      const body = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.82, 1.25), bodyMat);
      body.position.y = 0.41;
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);

      const baseTrim = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, 1.35), trimMat);
      baseTrim.position.y = 0.08;
      group.add(baseTrim);

      // ヒンジ開閉する蓋ピボット
      const lidPivot = new THREE.Group();
      lidPivot.position.set(0, 0.82, -0.6);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(2.52, 0.34, 1.26), bodyMat);
      lid.position.set(0, 0.17, 0.6);
      lid.castShadow = true;
      lidPivot.add(lid);

      const led = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 0.06), ledMat);
      led.position.set(0, 0.16, 1.24);
      lidPivot.add(led);

      group.add(lidPivot);
      this.worldGroup.add(group);

      // コライダー登録
      this.boxes.push({
        minX: x - 1.3,
        maxX: x + 1.3,
        minY: y,
        maxY: y + 1.15,
        minZ: z - 0.7,
        maxZ: z + 0.7,
        climbable: true,
      });
      this.raycastMeshes.push(body);

      this.supplyBins.push({
        pos: new THREE.Vector3(x, y + 0.6, z),
        opened: false,
        openAnim: 0,
        lidPivot,
        ledMat,
      });
    }

    resetSupplyBins() {
      for (const bin of this.supplyBins) {
        bin.opened = false;
        bin.openAnim = 0;
        bin.lidPivot.rotation.x = 0;
        bin.ledMat.color.setHex(0x22d3ee);
      }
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
      // ジャンプパッドのリング脈動＆サプライボックス蓋オープン補間
      for (const pad of this.jumpPads) {
        pad.pulse += dt * 4.5;
        const s = 1 + Math.sin(pad.pulse) * 0.04;
        pad.ring.scale.set(s, s, 1);
      }

      for (const bin of this.supplyBins) {
        if (bin.opened && bin.openAnim < 1) {
          bin.openAnim = Math.min(1, bin.openAnim + dt * 3.4);
          const ease = 1 - Math.pow(1 - bin.openAnim, 3);
          bin.lidPivot.rotation.x = -ease * 1.85;
        }
      }

      // リングのUVスクロール＆半径更新
      if (this.ringMesh) {
        this.ringMesh.scale.set(this.ringRadius, 1, this.ringRadius);
        this.ringMesh.position.x = this.ringCenter.x;
        this.ringMesh.position.z = this.ringCenter.y;
        if (this.ringMesh.material.map) {
          this.ringMesh.material.map.offset.y -= dt * 0.25;
        }
      }
    }

    // 指定XZ座標におけるスロープ上の高さと法線勾配を取得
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

    // プレイヤーまたはAIの円柱コライダーをワールドと衝突解決
    resolveCapsule(pos, vel, radius, height, stepHeight) {
      let grounded = false;
      let hitWallNormal = null;
      let hitWallTopY = 0;
      let slopeX = 0;
      let slopeZ = 0;

      // アリーナ外周リミット
      const maxR = 82.5;
      const distSq = pos.x * pos.x + pos.z * pos.z;
      if (distSq > maxR * maxR) {
        const dist = Math.sqrt(distSq);
        pos.x = (pos.x / dist) * maxR;
        pos.z = (pos.z / dist) * maxR;
      }

      // 基本地面 Y = 0
      let floorY = 0;

      // スロープ高さチェック
      const rampSample = this.sampleRamp(pos.x, pos.z, pos.y);
      if (rampSample.y > floorY) {
        floorY = rampSample.y;
        slopeX = rampSample.slopeX;
        slopeZ = rampSample.slopeZ;
      }

      // AABBボックスとの水平押し出し＆上面着地＆天井衝突
      for (const b of this.boxes) {
        // まずXZ平面での最近接距離チェック
        const cx = Math.max(b.minX, Math.min(pos.x, b.maxX));
        const cz = Math.max(b.minZ, Math.min(pos.z, b.maxZ));
        const dx = pos.x - cx;
        const dz = pos.z - cz;
        const horizDistSq = dx * dx + dz * dz;

        if (horizDistSq < radius * radius) {
          // 既にボックス上面付近またはステップアップ可能なら床として扱う
          if (pos.y >= b.maxY - stepHeight && vel.y <= 1.5) {
            if (b.maxY > floorY) {
              floorY = b.maxY;
              slopeX = 0;
              slopeZ = 0;
            }
            continue;
          }

          // 天井衝突
          if (pos.y + height > b.minY && pos.y < b.minY && vel.y > 0) {
            pos.y = b.minY - height;
            vel.y = 0;
            continue;
          }

          // 側面衝突（Y範囲が重なっている場合）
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
              // 中心が内部に入った場合の最短面押し出し
              const penLeft = Math.abs(pos.x - b.minX);
              const penRight = Math.abs(b.maxX - pos.x);
              const penFront = Math.abs(pos.z - b.minZ);
              const penBack = Math.abs(b.maxZ - pos.z);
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

      // 着地判定
      if (pos.y <= floorY + 0.03 && vel.y <= 0.1) {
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

    // 2点間に遮蔽物があるか（AIの視線判定用）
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
