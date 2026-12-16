// ============================================================================
// APEX FRONTIER — Beveled CAD 3D Weapons, First-Person Arms, Holo-Sight ADS & VFX v2
// Nano Banana 生成の武器マルチアングル設計図シート (SIDE / 3/4 / ADS VIEW) に完全準拠！
// ============================================================================
(function () {
  'use strict';

  const WEAPON_SPECS = [
    {
      id: 'r301',
      name: 'V-301 CARBINE',
      tag: 'LIGHT ROUNDS // FULL-AUTO',
      auto: true,
      rpm: 800,
      damage: 15,
      headMult: 1.75,
      pellets: 1,
      hipSpread: 0.024,
      adsSpread: 0.0022,
      adsFovMult: 0.82,
      magSize: 28,
      reserveMax: 224,
      reloadTime: 1.95,
      recoilPitch: 0.015,
      recoilYaw: 0.007,
      kickZ: 0.034,
      kickRotX: 0.052,
      tracerColor: 0xffb347,
      range: 170,
    },
    {
      id: 'peacebreaker',
      name: 'PEACEBREAKER',
      tag: 'ENERGY SHELLS // PRECISION CHOKE',
      auto: false,
      rpm: 68,
      damage: 11,
      headMult: 1.35,
      pellets: 10,
      hipSpread: 0.068,
      adsSpread: 0.052,
      adsFovMult: 0.86,
      magSize: 6,
      reserveMax: 48,
      reloadTime: 2.25,
      recoilPitch: 0.068,
      recoilYaw: 0.018,
      kickZ: 0.082,
      kickRotX: 0.18,
      tracerColor: 0x38bdf8,
      range: 95,
    },
    {
      id: 'winghawk',
      name: 'WINGHAWK .50',
      tag: 'HEAVY ROUNDS // HIGH-CALIBER',
      auto: false,
      rpm: 165,
      damage: 46,
      headMult: 2.05,
      pellets: 1,
      hipSpread: 0.028,
      adsSpread: 0.0008,
      adsFovMult: 0.76,
      magSize: 8,
      reserveMax: 64,
      reloadTime: 2.0,
      recoilPitch: 0.058,
      recoilYaw: 0.012,
      kickZ: 0.068,
      kickRotX: 0.22,
      tracerColor: 0xfde047,
      range: 200,
    },
  ];

  class ApexWeaponSystem {
    constructor(THREE, scene, camera) {
      this.THREE = THREE;
      this.scene = scene;
      this.camera = camera;

      this.mats = window.ApexTextures.buildGunMaterials(THREE);
      this.specs = WEAPON_SPECS;

      this.viewRoot = new THREE.Group();
      this.camera.add(this.viewRoot);

      this.muzzleLight = new THREE.PointLight(0xffaa33, 0, 7, 2);
      this.muzzleLight.position.set(0.18, -0.1, -0.85);
      this.camera.add(this.muzzleLight);

      this.weapons = this.specs.map((spec) => ({
        spec,
        mag: spec.magSize,
        reserve: spec.reserveMax,
        meshGroup: null,
        parts: {},
        hipPos: new THREE.Vector3(0.21, -0.21, -0.38),
        adsPos: new THREE.Vector3(0, 0, -0.26),
        muzzleLocal: new THREE.Vector3(0, 0.03, -0.68),
      }));

      this._buildAllWeaponModels();
      this._buildBatteryAndMeleeProps();

      this.currentIndex = 0;
      this.adsAlpha = 0;
      this.chokeCharge = 0;
      this.fireCooldown = 0;
      this.reloading = false;
      this.reloadTimer = 0;
      this.reloadDuration = 2.0;
      this.reloadStagePlayed = { out: false, in: false, bolt: false };

      this.equipAlpha = 1;
      this.meleeTimer = 0;
      this.chargingShield = false;

      this.swayX = 0;
      this.swayY = 0;
      this.kickZ = 0;
      this.kickRotX = 0;
      this.bobPhase = 0;
      this.landDip = 0;

      this.tracers = [];
      this.sparks = [];
      this.shells = [];
      this.arcStars = [];
      this.explosions = [];
      this.scanWaves = [];

      this._raycaster = new THREE.Raycaster();
      this._selectWeaponMesh(0);
    }

    resetLoadout() {
      for (const w of this.weapons) {
        w.mag = w.spec.magSize;
        w.reserve = w.spec.reserveMax;
      }
      this.reloading = false;
      this.fireCooldown = 0;
      this.chokeCharge = 0;
      this.chargingShield = false;
      this.switchWeapon(0, true);
      this._updateAmmoDisplay();
    }

    refillAmmo() {
      for (const w of this.weapons) {
        w.reserve = w.spec.reserveMax;
      }
      this._updateAmmoDisplay();
    }

    get current() {
      return this.weapons[this.currentIndex];
    }

    _createAmmoLcd() {
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 36;
      const tex = new this.THREE.CanvasTexture(canvas);
      tex.colorSpace = this.THREE.SRGBColorSpace;
      return { canvas, ctx: canvas.getContext('2d'), tex };
    }

    _drawAmmoLcd(lcd, count, lowThreshold, accentHex) {
      if (!lcd) return;
      const { ctx, canvas, tex } = lcd;
      ctx.fillStyle = '#06101a';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = count <= lowThreshold ? '#ef4444' : accentHex;
      ctx.lineWidth = 3;
      ctx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);
      ctx.fillStyle = count <= lowThreshold ? '#f87171' : accentHex;
      ctx.font = '900 22px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(count).padStart(2, '0'), canvas.width / 2, canvas.height / 2 + 1);
      tex.needsUpdate = true;
    }

    // 2枚目設計図 FIRST-PERSON ADS SIGHT 列に完全準拠した面取りホロサイト3種！
    _createReferenceOptic(style, reticleColor) {
      const THREE = this.THREE;
      const M = window.ApexModels;
      const sight = new THREE.Group();

      // マウントベース（ボタンディテール入り）
      const mount = new THREE.Mesh(
        M.extrudeXY(
          THREE,
          [
            [-0.02, -0.005],
            [0.02, -0.005],
            [0.017, 0.008],
            [-0.017, 0.008],
          ],
          0.056,
          0.002
        ),
        this.mats.gunSteel
      );
      sight.add(mount);

      let lensY = 0.024;
      let winW = 0.028;
      let winH = 0.024;

      if (style === 'v301') {
        // 角丸台形フード（ROW 01 FIRST-PERSON ADS SIGHT 完全再現）
        winW = 0.028;
        winH = 0.026;
        lensY = 0.024;
        const hoodOuter = [
          [-0.02, 0.007],
          [0.02, 0.007],
          [0.019, 0.036],
          [0.014, 0.042],
          [-0.014, 0.042],
          [-0.019, 0.036],
        ];
        const hoodHole = [
          [-0.014, 0.011],
          [0.014, 0.011],
          [0.0135, 0.034],
          [0.01, 0.037],
          [-0.01, 0.037],
          [-0.0135, 0.034],
        ];
        const hoodShape = new THREE.Shape();
        hoodOuter.forEach((p, i) => (i === 0 ? hoodShape.moveTo(p[0], p[1]) : hoodShape.lineTo(p[0], p[1])));
        const holePath = new THREE.Path();
        hoodHole.forEach((p, i) => (i === 0 ? holePath.moveTo(p[0], p[1]) : holePath.lineTo(p[0], p[1])));
        hoodShape.holes.push(holePath);
        const hoodGeo = new THREE.ExtrudeGeometry(hoodShape, {
          depth: 0.038,
          bevelEnabled: true,
          bevelSize: 0.002,
          bevelThickness: 0.002,
        });
        hoodGeo.translate(0, 0, -0.019);
        sight.add(new THREE.Mesh(hoodGeo, this.mats.gunSteel));
      } else if (style === 'peacebreaker') {
        // 横長ワイド角丸ホロサイト（ROW 02 FIRST-PERSON ADS SIGHT 完全再現）
        winW = 0.038;
        winH = 0.025;
        lensY = 0.0235;
        const hoodOuter = [
          [-0.025, 0.007],
          [0.025, 0.007],
          [0.024, 0.036],
          [0.019, 0.041],
          [-0.019, 0.041],
          [-0.024, 0.036],
        ];
        const hoodHole = [
          [-0.019, 0.011],
          [0.019, 0.011],
          [0.018, 0.034],
          [-0.018, 0.034],
        ];
        const hoodShape = new THREE.Shape();
        hoodOuter.forEach((p, i) => (i === 0 ? hoodShape.moveTo(p[0], p[1]) : hoodShape.lineTo(p[0], p[1])));
        const holePath = new THREE.Path();
        hoodHole.forEach((p, i) => (i === 0 ? holePath.moveTo(p[0], p[1]) : holePath.lineTo(p[0], p[1])));
        hoodShape.holes.push(holePath);
        const hoodGeo = new THREE.ExtrudeGeometry(hoodShape, {
          depth: 0.042,
          bevelEnabled: true,
          bevelSize: 0.002,
          bevelThickness: 0.002,
        });
        hoodGeo.translate(0, 0, -0.021);
        sight.add(new THREE.Mesh(hoodGeo, this.mats.gunSteel));
      } else {
        // コンパクト・オープンリフレックスサイト（ROW 03 WINGHAWK ADS 完全再現）
        winW = 0.022;
        winH = 0.019;
        lensY = 0.0195;
        const hoodOuter = [
          [-0.015, 0.006],
          [0.015, 0.006],
          [0.015, 0.029],
          [0.011, 0.033],
          [-0.011, 0.033],
          [-0.015, 0.029],
        ];
        const hoodHole = [
          [-0.011, 0.01],
          [0.011, 0.01],
          [0.011, 0.028],
          [-0.011, 0.028],
        ];
        const hoodShape = new THREE.Shape();
        hoodOuter.forEach((p, i) => (i === 0 ? hoodShape.moveTo(p[0], p[1]) : hoodShape.lineTo(p[0], p[1])));
        const holePath = new THREE.Path();
        hoodHole.forEach((p, i) => (i === 0 ? holePath.moveTo(p[0], p[1]) : holePath.lineTo(p[0], p[1])));
        hoodShape.holes.push(holePath);
        const hoodGeo = new THREE.ExtrudeGeometry(hoodShape, {
          depth: 0.024,
          bevelEnabled: true,
          bevelSize: 0.0015,
          bevelThickness: 0.0015,
        });
        hoodGeo.translate(0, 0, -0.012);
        sight.add(new THREE.Mesh(hoodGeo, this.mats.gunSteel));
      }

      // ブルーティント光学レンズ
      const lensMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.11,
        depthWrite: false,
      });
      const lens = new THREE.Mesh(new THREE.PlaneGeometry(winW, winH), lensMat);
      lens.position.set(0, lensY, 0);
      sight.add(lens);

      // 発光レティクル（ADS図と100%一致する形状！）
      const retMat = new THREE.MeshBasicMaterial({ color: reticleColor });
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.0012, 12), retMat);
      dot.position.set(0, lensY, 0.001);
      sight.add(dot);

      if (style === 'v301') {
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.0046, 0.0054, 24), retMat);
        ring.position.set(0, lensY, 0.001);
        sight.add(ring);
        // 上下左右4本のティック線
        for (let i = 0; i < 4; i++) {
          const ang = (i * Math.PI) / 2;
          const tick = new THREE.Mesh(new THREE.PlaneGeometry(0.0009, 0.0028), retMat);
          tick.position.set(Math.sin(ang) * 0.0066, lensY + Math.cos(ang) * 0.0066, 0.001);
          tick.rotation.z = -ang;
          sight.add(tick);
        }
      } else if (style === 'peacebreaker') {
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.0034, 0.0042, 20), retMat);
        ring.position.set(0, lensY, 0.001);
        sight.add(ring);
        const hBarL = new THREE.Mesh(new THREE.PlaneGeometry(0.0065, 0.001), retMat);
        hBarL.position.set(-0.0095, lensY, 0.001);
        const hBarR = hBarL.clone();
        hBarR.position.x = 0.0095;
        const vBarT = new THREE.Mesh(new THREE.PlaneGeometry(0.001, 0.0045), retMat);
        vBarT.position.set(0, lensY + 0.0065, 0.001);
        const vBarB = vBarT.clone();
        vBarB.position.y = lensY - 0.0065;
        sight.add(hBarL, hBarR, vBarT, vBarB);
      }

      return { sight, lensOffsetY: lensY };
    }

    _createMuzzleFlashMesh(colorHex) {
      const THREE = this.THREE;
      const g = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const p1 = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.17), mat);
      const p2 = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.17), mat);
      p2.rotation.y = Math.PI / 2;
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), mat);
      p1.rotation.x = Math.PI / 2;
      g.add(p1, p2, core);
      g.visible = false;
      return g;
    }

    _buildAllWeaponModels() {
      const THREE = this.THREE;
      const M = window.ApexModels;

      // ※注意: extrudeSideProfile の点座標 (z, y) は rotateY(PI/2) 後に localZ = -z となるため
      // z がプラスほど銃口方向(-Z)、マイナスほどストック後端(+Z)になる直感的な側面設計図座標！

      // ======================================================================
      // ROW 01 // V-301 TACTICAL CARBINE (2枚目上段 側面・斜め・ADS図完全再現！)
      // ======================================================================
      {
        const w = this.weapons[0];
        const g = new THREE.Group();

        // 1. サンドタン塗装：一体型サムホールストック＋レシーバー＋アングルドマグウェル＋M-LOKハンドガード
        const bodyOuter = [
          [-0.27, 0.032],  // ストック上端後部
          [-0.1, 0.032],   // バッファーチューブ部
          [-0.08, 0.044],  // アッパーレシーバー後端
          [0.43, 0.044],   // ハンドガード先端上部
          [0.445, 0.022],  // ハンドガード先端斜めカット
          [0.435, -0.014], // ハンドガード先端下部
          [0.2, -0.016],   // ハンドガード下端
          [0.18, -0.056],  // アングルドマグウェル前端
          [0.095, -0.052], // マグウェル後端
          [0.08, -0.022],  // トリガーガード前付け根
          [0.015, -0.022], // グリップ付け根
          [-0.03, -0.115], // グリップ下端前
          [-0.08, -0.118], // グリップ下端後
          [-0.265, -0.068],// サムホールブリッジ下端〜ストック下端
        ];
        // サムホールストックの大きな三角形抜き穴！
        const thumbHole = [
          [-0.225, -0.048],
          [-0.075, -0.086],
          [-0.045, -0.025],
          [-0.11, 0.004],
          [-0.225, 0.004],
        ];
        const receiverMesh = new THREE.Mesh(
          M.extrudeSideProfile(THREE, bodyOuter, [thumbHole], 0.052, 0.0045),
          this.mats.gunV301Tan
        );
        g.add(receiverMesh);

        // ストック後端の黒ラバーバットパッド
        const buttPad = new THREE.Mesh(
          M.extrudeSideProfile(
            THREE,
            [
              [-0.286, 0.031],
              [-0.268, 0.031],
              [-0.263, -0.068],
              [-0.282, -0.065],
            ],
            null,
            0.054,
            0.003
          ),
          this.mats.gunPolymer
        );
        g.add(buttPad);

        // M-LOK ハンドガード側面スリット＆ロアピカティニーレール（ダークスチール対比！）
        for (const sx of [-1, 1]) {
          for (let row = 0; row < 2; row++) {
            for (let col = 0; col < 3; col++) {
              const slot = new THREE.Mesh(
                new THREE.BoxGeometry(0.004, 0.008, 0.042),
                this.mats.gunPolymer
              );
              slot.position.set(sx * 0.0255, 0.024 - row * 0.016, -(0.24 + col * 0.06));
              g.add(slot);
            }
          }
        }

        // トリガーガード＆カーブトリガー
        const tg = new THREE.Mesh(
          M.extrudeSideProfile(
            THREE,
            [
              [0.012, -0.02],
              [0.082, -0.02],
              [0.075, -0.054],
              [0.02, -0.054],
            ],
            [[[0.022, -0.025], [0.072, -0.025], [0.066, -0.047], [0.026, -0.047]]],
            0.022,
            0.002
          ),
          this.mats.gunPolymer
        );
        g.add(tg);

        // 上面全長ピカティニーレール＋ノコギリ歯20列＋前後バックアップアイアンサイト
        const railBase = new THREE.Mesh(
          new THREE.BoxGeometry(0.032, 0.008, 0.5),
          this.mats.gunSteel
        );
        railBase.position.set(0, 0.047, -0.18);
        g.add(railBase);
        for (let i = 0; i < 20; i++) {
          const tooth = new THREE.Mesh(
            new THREE.BoxGeometry(0.034, 0.005, 0.012),
            this.mats.gunSteel
          );
          tooth.position.set(0, 0.052, 0.05 - i * 0.024);
          g.add(tooth);
        }

        // エジェクションポート＆可動シルバーボルトキャリア＆右側チャージングハンドル（ADS図にも映る！）
        const bolt = new THREE.Mesh(
          new THREE.BoxGeometry(0.018, 0.015, 0.078),
          this.mats.gunChrome
        );
        bolt.position.set(0.021, 0.024, -0.11);
        const chargeKnob = new THREE.Mesh(
          new THREE.BoxGeometry(0.024, 0.009, 0.016),
          this.mats.gunSteel
        );
        chargeKnob.position.set(0.014, 0.004, -0.01);
        bolt.add(chargeKnob);
        g.add(bolt);

        // 側面後部のシアン縦バー発光インジケーター（ROW 01 SIDE図準拠）
        for (const sx of [-1, 1]) {
          const sideLed = new THREE.Mesh(
            new THREE.PlaneGeometry(0.012, 0.022),
            new THREE.MeshBasicMaterial({ color: 0x22d3ee })
          );
          sideLed.rotation.y = sx * (Math.PI / 2);
          sideLed.position.set(sx * 0.027, 0.02, 0.075);
          g.add(sideLed);
        }

        // フルートバレル＆回転体スリット入りマズルコンペンセイター（LatheGeometry）
        const barrelPts = [
          new THREE.Vector2(0.013, 0.0),
          new THREE.Vector2(0.013, 0.14),
          new THREE.Vector2(0.017, 0.145),
          new THREE.Vector2(0.017, 0.215),
          new THREE.Vector2(0.009, 0.215),
          new THREE.Vector2(0.009, 0.15),
        ];
        const barrel = new THREE.Mesh(new THREE.LatheGeometry(barrelPts, 16), this.mats.gunSteel);
        barrel.rotation.x = -Math.PI / 2;
        barrel.position.set(0, 0.02, -0.43);
        g.add(barrel);

        // 湾曲バナナマガジン（曲線押し出し＋補強リブ！）
        const mag = new THREE.Group();
        mag.position.set(0, -0.05, -0.14);
        const magBody = new THREE.Mesh(
          M.extrudeSideProfile(
            THREE,
            [
              [-0.032, 0.02],
              [0.034, 0.02],
              [0.048, -0.06],
              [0.072, -0.145],
              [0.008, -0.16],
              [-0.018, -0.07],
            ],
            null,
            0.033,
            0.003
          ),
          this.mats.gunSteel
        );
        mag.add(magBody);
        g.add(mag);

        // 背面デジタル残弾LCD
        const lcd = this._createAmmoLcd();
        const lcdMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(0.032, 0.019),
          new THREE.MeshBasicMaterial({ map: lcd.tex })
        );
        lcdMesh.position.set(0, 0.036, 0.083);
        g.add(lcdMesh);

        // HCOG ホロサイト
        const { sight, lensOffsetY } = this._createReferenceOptic('v301', 0x22d3ee);
        const sightY = 0.055;
        const sightZ = -0.07;
        sight.position.set(0, sightY, sightZ);
        g.add(sight);

        // 一人称の両手タクティカルグローブ＆ガントレット！
        const handR = M.buildFirstPersonHandAndForearm(THREE, 1);
        handR.position.set(0.012, -0.085, 0.065);
        handR.rotation.set(0.28, -0.08, 0.05);
        g.add(handR);

        const handL = M.buildFirstPersonHandAndForearm(THREE, -1);
        handL.position.set(-0.022, -0.024, -0.27);
        handL.rotation.set(0.08, 0.05, 0.18);
        g.add(handL);

        const flash = this._createMuzzleFlashMesh(0xffb347);
        flash.position.set(0, 0.02, -0.66);
        g.add(flash);

        w.meshGroup = g;
        w.parts = {
          mag,
          magHome: mag.position.clone(),
          bolt,
          boltHomeZ: -0.11,
          handL,
          handLHome: handL.position.clone(),
          handR,
          lcd,
          flash,
        };
        w.muzzleLocal.set(0, 0.02, -0.66);
        w.adsPos.set(0, -(sightY + lensOffsetY), -0.21 - sightZ);
        this.viewRoot.add(g);
      }

      // ======================================================================
      // ROW 02 // PEACEBREAKER ENERGY SHOTGUN (2枚目中段 完全再現！)
      // ======================================================================
      {
        const w = this.weapons[1];
        const g = new THREE.Group();

        // 1. 湾曲ブラックポリマーストック
        const stockMesh = new THREE.Mesh(
          M.extrudeSideProfile(
            THREE,
            [
              [-0.29, -0.01],
              [-0.17, 0.015],
              [-0.08, 0.036],
              [-0.04, -0.022],
              [-0.14, -0.075],
              [-0.275, -0.105],
              [-0.298, -0.06],
            ],
            null,
            0.048,
            0.006
          ),
          this.mats.gunPolymer
        );
        g.add(stockMesh);

        // 2. ブルーグレースチール・アングルドレシーバー＆アッパーバレルシュラウド
        const receiverMesh = new THREE.Mesh(
          M.extrudeSideProfile(
            THREE,
            [
              [-0.085, 0.038],
              [-0.02, 0.052],
              [0.54, 0.052],
              [0.56, 0.032],
              [0.55, 0.005],
              [0.14, 0.005],
              [0.09, -0.028],
              [-0.05, -0.028],
            ],
            null,
            0.062,
            0.005
          ),
          this.mats.gunBlueSteel
        );
        g.add(receiverMesh);

        // 3. 大型オーバル穴抜きレバーアクション・ループ（コッキングで回転！）
        const leverPivot = new THREE.Group();
        leverPivot.position.set(0, -0.022, 0.02);
        const leverMesh = new THREE.Mesh(
          M.extrudeSideProfile(
            THREE,
            [
              [-0.13, -0.085],
              [0.03, -0.002],
              [0.055, -0.032],
              [-0.105, -0.125],
            ],
            [[[-0.105, -0.088], [0.018, -0.018], [0.032, -0.034], [-0.092, -0.106]]],
            0.022,
            0.0025
          ),
          this.mats.gunChrome
        );
        leverPivot.add(leverMesh);
        g.add(leverPivot);

        // 4. 上下二連（Over-Under）の太いツインバレル（銃口内径まで回転体造形！）
        const twinBarrelPts = [
          new THREE.Vector2(0.019, 0.0),
          new THREE.Vector2(0.019, 0.44),
          new THREE.Vector2(0.021, 0.46),
          new THREE.Vector2(0.012, 0.46),
          new THREE.Vector2(0.012, 0.39),
        ];
        const bGeo = new THREE.LatheGeometry(twinBarrelPts, 18);
        const topBarrel = new THREE.Mesh(bGeo, this.mats.gunSteel);
        topBarrel.rotation.x = -Math.PI / 2;
        topBarrel.position.set(0, 0.026, -0.13);
        const botBarrel = new THREE.Mesh(bGeo, this.mats.gunSteel);
        botBarrel.rotation.x = -Math.PI / 2;
        botBarrel.position.set(0, -0.016, -0.12);
        g.add(topBarrel, botBarrel);

        // 下部リブ付きポンプフォアエンド
        const pump = new THREE.Mesh(
          M.extrudeSideProfile(
            THREE,
            [
              [0.2, -0.012],
              [0.45, -0.012],
              [0.44, -0.054],
              [0.21, -0.054],
            ],
            null,
            0.058,
            0.006
          ),
          this.mats.gunPolymer
        );
        g.add(pump);

        // 5. 銃身両サイドの青白く輝く10連リブ状プラズマコイル！（ADS図でも両脇下に発光が見える！）
        const plasmaMat = new THREE.MeshBasicMaterial({ color: 0x67e8f9 });
        const mag = new THREE.Group(); // エネルギーセル兼プラズマコア
        for (const sx of [-1, 1]) {
          const glowBacking = new THREE.Mesh(
            new THREE.BoxGeometry(0.008, 0.018, 0.21),
            new THREE.MeshBasicMaterial({ color: 0x0284c7 })
          );
          glowBacking.position.set(sx * 0.031, 0.028, -0.34);
          mag.add(glowBacking);

          for (let r = 0; r < 10; r++) {
            const rib = new THREE.Mesh(
              new THREE.CylinderGeometry(0.007, 0.007, 0.017, 10),
              plasmaMat
            );
            rib.position.set(sx * 0.033, 0.028, -0.25 - r * 0.02);
            mag.add(rib);
          }
        }
        g.add(mag);

        // プレシジョンチョークの発光収束リング
        const chokeRing = new THREE.Mesh(
          new THREE.TorusGeometry(0.036, 0.003, 8, 20),
          plasmaMat
        );
        chokeRing.position.set(0, 0.01, -0.6);
        g.add(chokeRing);

        // 背面LCD
        const lcd = this._createAmmoLcd();
        const lcdMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(0.034, 0.02),
          new THREE.MeshBasicMaterial({ map: lcd.tex })
        );
        lcdMesh.position.set(0, 0.048, 0.072);
        g.add(lcdMesh);

        // ワイド角丸ホロサイト
        const { sight, lensOffsetY } = this._createReferenceOptic('peacebreaker', 0x38bdf8);
        const sightY = 0.056;
        const sightZ = -0.05;
        sight.position.set(0, sightY, sightZ);
        g.add(sight);

        // 一人称の両手グローブ＆ガントレット（右手はレバーループに連動！）
        const handR = M.buildFirstPersonHandAndForearm(THREE, 1);
        handR.position.set(0.014, -0.055, 0.06);
        handR.rotation.set(0.36, -0.08, 0.05);
        leverPivot.add(handR);

        const handL = M.buildFirstPersonHandAndForearm(THREE, -1);
        handL.position.set(-0.022, -0.046, -0.3);
        handL.rotation.set(0.08, 0.05, 0.18);
        g.add(handL);

        const flash = this._createMuzzleFlashMesh(0x38bdf8);
        flash.position.set(0, 0.015, -0.61);
        g.add(flash);

        w.meshGroup = g;
        w.hipPos.set(0.22, -0.22, -0.36);
        w.parts = {
          mag,
          magHome: mag.position.clone(),
          leverPivot,
          chokeRing,
          handL,
          handLHome: handL.position.clone(),
          lcd,
          flash,
        };
        w.muzzleLocal.set(0, 0.015, -0.61);
        w.adsPos.set(0, -(sightY + lensOffsetY), -0.22 - sightZ);
        this.viewRoot.add(g);
      }

      // ======================================================================
      // ROW 03 // WINGHAWK .50 HEAVY REVOLVER (2枚目下段 完全再現！)
      // ======================================================================
      {
        const w = this.weapons[2];
        const g = new THREE.Group();

        // 1. 重厚スラブバレル＋アンダーラグ＋シリンダーフレーム窓
        const frameOuter = [
          [-0.08, 0.044],
          [0.34, 0.044],
          [0.348, 0.03],
          [0.342, -0.026],
          [0.115, -0.028],
          [0.095, -0.018],
          [0.078, -0.022],
          [-0.032, -0.022],
          [-0.062, -0.032],
          [-0.095, 0.012],
        ];
        // シリンダー窓穴
        const cylWindow = [
          [-0.015, -0.014],
          [0.072, -0.014],
          [0.072, 0.034],
          [-0.015, 0.034],
        ];
        const frameMesh = new THREE.Mesh(
          M.extrudeSideProfile(THREE, frameOuter, [cylWindow], 0.038, 0.0035),
          this.mats.gunSteel
        );
        g.add(frameMesh);

        // 大口径銃口ボア（黒い銃腔＋クラウンリング）
        const muzzleCrown = new THREE.Mesh(
          new THREE.CylinderGeometry(0.013, 0.013, 0.02, 16),
          this.mats.gunChrome
        );
        muzzleCrown.rotation.x = Math.PI / 2;
        muzzleCrown.position.set(0, 0.016, -0.344);
        const muzzleHole = new THREE.Mesh(
          new THREE.CircleGeometry(0.0095, 14),
          new THREE.MeshBasicMaterial({ color: 0x05070a })
        );
        muzzleHole.rotation.y = Math.PI;
        muzzleHole.position.set(0, 0.016, -0.355);
        g.add(muzzleCrown, muzzleHole);

        // 側面の繊細なゴールドエリート幾何学インレイライン＆ゴールドフロントサイトビーズ！
        for (const sx of [-1, 1]) {
          const goldLine1 = new THREE.Mesh(
            new THREE.BoxGeometry(0.002, 0.0035, 0.19),
            this.mats.gunAccentGold
          );
          goldLine1.position.set(sx * 0.0195, -0.004, -0.22);
          const goldLine2 = new THREE.Mesh(
            new THREE.BoxGeometry(0.002, 0.0025, 0.11),
            this.mats.gunAccentGold
          );
          goldLine2.position.set(sx * 0.0195, 0.028, -0.21);
          g.add(goldLine1, goldLine2);
        }
        const frontSight = new THREE.Mesh(
          new THREE.BoxGeometry(0.006, 0.01, 0.018),
          this.mats.gunAccentGold
        );
        frontSight.position.set(0, 0.049, -0.325);
        g.add(frontSight);

        // 2. フルート（6本の溝）＆6薬室付きの立体スイングアウト6連シリンダー！
        const cylPivot = new THREE.Group();
        cylPivot.position.set(-0.02, -0.012, -0.028);

        const cylinder = new THREE.Group();
        cylinder.position.set(0.02, 0.022, 0);
        const cylCore = new THREE.Mesh(
          new THREE.CylinderGeometry(0.026, 0.026, 0.078, 18),
          this.mats.gunChrome
        );
        cylCore.rotation.x = Math.PI / 2;
        cylinder.add(cylCore);

        // 6つの薬室リム（ゴールド弾薬底が見える！）とフルートリブ
        for (let c = 0; c < 6; c++) {
          const ca = (c / 6) * Math.PI * 2;
          const brass = new THREE.Mesh(
            new THREE.CircleGeometry(0.0055, 10),
            this.mats.gunAccentGold
          );
          brass.position.set(Math.cos(ca) * 0.014, Math.sin(ca) * 0.014, 0.0395);
          cylinder.add(brass);

          const fluteAngle = ca + Math.PI / 6;
          const fluteBar = new THREE.Mesh(
            new THREE.BoxGeometry(0.005, 0.005, 0.056),
            this.mats.gunPolymer
          );
          fluteBar.position.set(Math.cos(fluteAngle) * 0.0245, Math.sin(fluteAngle) * 0.0245, -0.004);
          fluteBar.rotation.z = fluteAngle;
          cylinder.add(fluteBar);
        }
        cylPivot.add(cylinder);
        g.add(cylPivot);

        // ハンマースパー（撃鉄）
        const hammer = new THREE.Mesh(
          M.extrudeSideProfile(
            THREE,
            [
              [-0.095, 0.02],
              [-0.075, 0.045],
              [-0.062, 0.038],
              [-0.078, 0.012],
            ],
            null,
            0.012,
            0.0015
          ),
          this.mats.gunChrome
        );
        g.add(hammer);

        // 3. フィンガーグルーブ（指かけ波型）付きエルゴノミックグリップ＋ゴールドボトムトリム
        const gripMesh = new THREE.Mesh(
          M.extrudeSideProfile(
            THREE,
            [
              [-0.092, 0.01],
              [-0.038, -0.02],
              [-0.048, -0.048],
              [-0.042, -0.065],
              [-0.054, -0.088],
              [-0.048, -0.105],
              [-0.064, -0.132],
              [-0.125, -0.125],
              [-0.132, -0.095],
              [-0.108, -0.035],
            ],
            null,
            0.037,
            0.005
          ),
          this.mats.gunPolymer
        );
        g.add(gripMesh);

        const gripGoldBase = new THREE.Mesh(
          new THREE.BoxGeometry(0.039, 0.007, 0.064),
          this.mats.gunAccentGold
        );
        gripGoldBase.position.set(0, -0.128, 0.094);
        gripGoldBase.rotation.x = 0.12;
        g.add(gripGoldBase);

        // トリガーガード
        const tg = new THREE.Mesh(
          M.extrudeSideProfile(
            THREE,
            [
              [-0.04, -0.02],
              [0.035, -0.02],
              [0.026, -0.056],
              [-0.032, -0.056],
            ],
            [[[-0.03, -0.025], [0.025, -0.025], [0.018, -0.049], [-0.024, -0.049]]],
            0.018,
            0.002
          ),
          this.mats.gunSteel
        );
        g.add(tg);

        // コンパクト・レッドドットリフレックスサイト（ROW 03 ADS完全再現！）
        const { sight, lensOffsetY } = this._createReferenceOptic('winghawk', 0xff3b30);
        const sightY = 0.046;
        const sightZ = -0.035;
        sight.position.set(0, sightY, sightZ);
        g.add(sight);

        // 一人称のツーハンド・マグナムグリップ保持アーム！
        const handR = M.buildFirstPersonHandAndForearm(THREE, 1);
        handR.position.set(0.01, -0.082, 0.105);
        handR.rotation.set(0.34, -0.05, 0.04);
        g.add(handR);

        const handL = M.buildFirstPersonHandAndForearm(THREE, -1);
        handL.position.set(-0.022, -0.095, 0.095);
        handL.rotation.set(0.32, 0.22, 0.18);
        g.add(handL);

        const flash = this._createMuzzleFlashMesh(0xfde047);
        flash.position.set(0, 0.016, -0.38);
        g.add(flash);

        w.meshGroup = g;
        w.hipPos.set(0.18, -0.2, -0.34);
        w.parts = {
          cylPivot,
          cylinder,
          hammer,
          handL,
          handLHome: handL.position.clone(),
          flash,
        };
        w.muzzleLocal.set(0, 0.016, -0.38);
        w.adsPos.set(0, -(sightY + lensOffsetY), -0.24 - sightZ);
        this.viewRoot.add(g);
      }

      this._updateAmmoDisplay();
    }

    _buildBatteryAndMeleeProps() {
      const THREE = this.THREE;
      const M = window.ApexModels;
      // 左手でシールドバッテリーを握ってチャージする3Dモデル
      this.batteryGroup = new THREE.Group();

      const cyl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.048, 0.048, 0.22, 18),
        this.mats.gunSteel
      );
      const core = new THREE.Mesh(
        new THREE.CylinderGeometry(0.043, 0.043, 0.13, 18),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
      );
      const capTop = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.055, 0.032, 16),
        this.mats.brushedTitanium
      );
      capTop.position.y = 0.11;
      const capBot = capTop.clone();
      capBot.position.y = -0.11;

      const batHand = M.buildFirstPersonHandAndForearm(THREE, -1);
      batHand.position.set(-0.03, -0.05, 0.08);
      batHand.rotation.set(0.4, 0.3, 0.5);

      this.batteryGroup.add(cyl, core, capTop, capBot, batHand);
      this.batteryGroup.position.set(-0.17, -0.17, -0.36);
      this.batteryGroup.rotation.z = -0.28;
      this.batteryGroup.visible = false;
      this.camera.add(this.batteryGroup);
    }

    _updateAmmoDisplay() {
      this._drawAmmoLcd(this.weapons[0].parts.lcd, this.weapons[0].mag, 7, '#22d3ee');
      this._drawAmmoLcd(this.weapons[1].parts.lcd, this.weapons[1].mag, 2, '#38bdf8');
    }

    _selectWeaponMesh(idx) {
      this.weapons.forEach((w, i) => {
        w.meshGroup.visible = i === idx;
      });
    }

    switchWeapon(idx, instant) {
      if (idx < 0 || idx >= this.weapons.length) return;
      if (idx === this.currentIndex && !instant) return;
      this.reloading = false;
      this.chokeCharge = 0;
      this.currentIndex = idx;
      this._selectWeaponMesh(idx);
      this.equipAlpha = instant ? 1 : 0;
      this._resetReloadPartTransforms();
    }

    _resetReloadPartTransforms() {
      const w = this.current;
      if (w.parts.mag && w.parts.magHome) {
        w.parts.mag.position.copy(w.parts.magHome);
      }
      if (w.parts.bolt) {
        w.parts.bolt.position.z = w.parts.boltHomeZ;
      }
      if (w.parts.cylPivot) {
        w.parts.cylPivot.rotation.z = 0;
      }
      if (w.parts.leverPivot) {
        w.parts.leverPivot.rotation.x = 0;
      }
      if (w.parts.handL && w.parts.handLHome) {
        w.parts.handL.position.copy(w.parts.handLHome);
      }
    }

    startReload(speedMultiplier) {
      const w = this.current;
      if (this.reloading || this.chargingShield) return false;
      if (w.mag >= w.spec.magSize || w.reserve <= 0) return false;

      this.reloading = true;
      this.reloadTimer = 0;
      this.reloadDuration = w.spec.reloadTime / (speedMultiplier || 1);
      this.reloadStagePlayed = { out: false, in: false, bolt: false };
      return true;
    }

    cancelReload() {
      if (!this.reloading) return;
      this.reloading = false;
      this._resetReloadPartTransforms();
    }

    triggerMelee(enemies, onHitCallback) {
      if (this.meleeTimer > 0) return false;
      this.cancelReload();
      this.meleeTimer = 0.42;
      window.ApexAudio.init();
      window.ApexAudio._noise(0.11, 'bandpass', 900, 350, 1.2, 0.26, false);

      const camPos = new this.THREE.Vector3();
      const camDir = new this.THREE.Vector3();
      this.camera.getWorldPosition(camPos);
      this.camera.getWorldDirection(camDir);

      for (const enemy of enemies) {
        if (enemy.dead) continue;
        const eCenter = enemy.pos.clone().add(new this.THREE.Vector3(0, 1.0, 0));
        const toE = eCenter.sub(camPos);
        const dist = toE.length();
        if (dist <= 2.85 && toE.normalize().dot(camDir) > 0.62) {
          onHitCallback(enemy, 35, false, enemy.pos.clone().add(new this.THREE.Vector3(0, 1.2, 0)));
          enemy.vel.addScaledVector(camDir, 9.5);
          enemy.vel.y = 3.5;
          break;
        }
      }
      return true;
    }

    throwArcStar() {
      const THREE = this.THREE;
      const camPos = new THREE.Vector3();
      const camDir = new THREE.Vector3();
      this.camera.getWorldPosition(camPos);
      this.camera.getWorldDirection(camDir);

      // 立体4枚刃手裏剣アークスター造形
      const starGroup = new THREE.Group();
      const starMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.025, 0.065), starMat);
      const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.025, 0.32), starMat);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.012, 6, 14), this.mats.gunSteel);
      ring.rotation.x = Math.PI / 2;
      starGroup.add(b1, b2, ring);
      starGroup.position.copy(camPos).addScaledVector(camDir, 0.7);
      this.scene.add(starGroup);

      const vel = camDir.clone().multiplyScalar(29);
      vel.y += 3.8;

      this.arcStars.push({
        mesh: starGroup,
        pos: starGroup.position,
        vel,
        stuck: false,
        stuckEnemy: null,
        fuse: 1.75,
      });

      window.ApexAudio._tone('sawtooth', 920, 1640, 0.14, 0.22, 0, false);
    }

    spawnScanWave(origin) {
      const THREE = this.THREE;
      const mat = new THREE.MeshBasicMaterial({
        color: 0xff6b1a,
        transparent: true,
        opacity: 0.42,
        wireframe: true,
        depthWrite: false,
      });
      const sphere = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), mat);
      sphere.position.copy(origin);
      this.scene.add(sphere);
      this.scanWaves.push({ mesh: sphere, radius: 1, maxRadius: 72 });
    }

    tryFire(opts) {
      const w = this.current;
      const spec = w.spec;
      if (this.reloading || this.chargingShield || this.equipAlpha < 0.75 || this.meleeTimer > 0) {
        return null;
      }
      if (this.fireCooldown > 0) return null;

      if (w.mag <= 0) {
        this.fireCooldown = 0.22;
        window.ApexAudio.playDryFire();
        this.startReload(opts.reloadSpeedMult || 1);
        return { dry: true };
      }

      w.mag -= 1;
      this._updateAmmoDisplay();
      this.fireCooldown = 60 / spec.rpm;

      let baseSpread =
        spec.hipSpread * (1 - this.adsAlpha) + spec.adsSpread * this.adsAlpha;
      if (spec.id === 'peacebreaker' && this.adsAlpha > 0.5) {
        baseSpread = spec.adsSpread * (1 - this.chokeCharge * 0.74);
      }
      if (!opts.grounded) baseSpread *= 1.65;
      else if (opts.sliding) baseSpread *= 1.1;
      else if (opts.moveSpeed > 2.0) baseSpread *= 1.25;

      const isChoked = spec.id === 'peacebreaker' && this.chokeCharge > 0.65;
      window.ApexAudio.playGunshot(spec.id, isChoked);

      if (w.parts.flash) {
        w.parts.flash.visible = true;
        w.parts.flash.rotation.z = Math.random() * Math.PI * 2;
        w.parts.flashTimer = 0.042;
      }
      this.muzzleLight.intensity = 4.2;
      this.muzzleLight.color.setHex(spec.tracerColor);

      if (w.parts.cylinder) {
        w.parts.cylinder.rotation.z += Math.PI / 3;
      }
      if (w.parts.leverPivot) {
        w.parts.leverCockTimer = 0.44;
      }
      if (w.parts.bolt) {
        // 発砲ブローバック動作！
        w.parts.bolt.position.z = w.parts.boltHomeZ + 0.045;
      }

      const muzzleWorld = w.muzzleLocal.clone();
      w.meshGroup.localToWorld(muzzleWorld);
      if (spec.id !== 'peacebreaker') {
        this._spawnShellCasing(muzzleWorld);
      }

      const THREE = this.THREE;
      const camPos = new THREE.Vector3();
      const camForward = new THREE.Vector3();
      const camRight = new THREE.Vector3();
      const camUp = new THREE.Vector3();
      this.camera.getWorldPosition(camPos);
      this.camera.matrixWorld.extractBasis(camRight, camUp, camForward);
      camForward.negate();

      const enemyHitMeshes = [];
      for (const e of opts.enemies) {
        if (!e.dead) {
          enemyHitMeshes.push(e.headHitbox, e.bodyHitbox);
        }
      }

      const hitSummaries = new Map();

      for (let p = 0; p < spec.pellets; p++) {
        let sx = (Math.random() - 0.5) * 2 * baseSpread;
        let sy = (Math.random() - 0.5) * 2 * baseSpread;
        if (spec.pellets > 1 && p > 0) {
          const angle = (p / (spec.pellets - 1)) * Math.PI * 2;
          const rad = (p % 2 === 0 ? 0.55 : 1.0) * baseSpread;
          sx = Math.cos(angle) * rad;
          sy = Math.sin(angle) * rad;
        }

        const rayDir = camForward
          .clone()
          .addScaledVector(camRight, sx)
          .addScaledVector(camUp, sy)
          .normalize();

        this._raycaster.set(camPos, rayDir);
        this._raycaster.near = 0.25;
        this._raycaster.far = spec.range;

        const worldHits = this._raycaster.intersectObjects(opts.worldMeshes, false);
        const maxDist = worldHits.length > 0 ? worldHits[0].distance : spec.range;
        let endPoint =
          worldHits.length > 0
            ? worldHits[0].point.clone()
            : camPos.clone().addScaledVector(rayDir, spec.range);

        const enemyHits = this._raycaster.intersectObjects(enemyHitMeshes, false);
        if (enemyHits.length > 0 && enemyHits[0].distance < maxDist) {
          const hit = enemyHits[0];
          endPoint = hit.point.clone();
          const enemy = hit.object.userData.enemy;
          const isHead = hit.object.userData.isHead === true;
          const dmg = Math.round(spec.damage * (isHead ? spec.headMult : 1));

          const prev = hitSummaries.get(enemy) || {
            totalDmg: 0,
            headshot: false,
            hitPoint: hit.point.clone(),
          };
          prev.totalDmg += dmg;
          if (isHead) prev.headshot = true;
          prev.hitPoint = hit.point.clone();
          hitSummaries.set(enemy, prev);

          const sparkCol = enemy.shield > 0 ? enemy.getShieldHex() : 0xff5530;
          this._spawnSparks(hit.point, rayDir.clone().negate(), sparkCol, isHead ? 9 : 5);
        } else if (worldHits.length > 0) {
          const n = worldHits[0].face
            ? worldHits[0].face.normal.clone()
            : rayDir.clone().negate();
          this._spawnSparks(endPoint, n, spec.tracerColor, 4);
        }

        this._spawnTracer(muzzleWorld, endPoint, spec.tracerColor);
      }

      hitSummaries.forEach((info, enemy) => {
        opts.onEnemyHit(enemy, info.totalDmg, info.headshot, info.hitPoint, spec.name);
      });

      const recoilScale = (this.adsAlpha > 0.5 ? 0.72 : 1.0) * (opts.recoilMult || 1.0);
      this.kickZ = Math.min(0.11, this.kickZ + spec.kickZ);
      this.kickRotX = Math.min(0.32, this.kickRotX + spec.kickRotX);

      if (w.mag === 0 && w.reserve > 0) {
        this._autoReloadPending = 0.22;
      }

      return {
        fired: true,
        recoilPitch: spec.recoilPitch * recoilScale,
        recoilYaw: (Math.random() - 0.46) * 2 * spec.recoilYaw * recoilScale,
      };
    }

    _spawnTracer(start, end, colorHex) {
      const THREE = this.THREE;
      const dir = new THREE.Vector3().subVectors(end, start);
      const dist = dir.length();
      if (dist < 0.6) return;
      dir.divideScalar(dist);

      const segLen = Math.min(4.8, dist * 0.45);
      const geo = new THREE.CylinderGeometry(0.014, 0.006, segLen, 6);
      geo.rotateX(Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(start).addScaledVector(dir, segLen * 0.5);
      mesh.lookAt(end);
      this.scene.add(mesh);

      this.tracers.push({
        mesh,
        dir,
        speed: 195,
        traveled: segLen * 0.5,
        maxDist: dist,
      });
    }

    spawnEnemyTracer(start, end) {
      this._spawnTracer(start, end, 0xff4422);
    }

    _spawnSparks(pos, normal, colorHex, count) {
      const THREE = this.THREE;
      const geo = new THREE.BoxGeometry(0.045, 0.045, 0.045);
      for (let i = 0; i < count; i++) {
        const mat = new THREE.MeshBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: 1,
        });
        const m = new THREE.Mesh(geo, mat);
        m.position.copy(pos);
        const vel = normal
          .clone()
          .multiplyScalar(2.5 + Math.random() * 4.5)
          .add(
            new THREE.Vector3(
              (Math.random() - 0.5) * 5,
              Math.random() * 3.5,
              (Math.random() - 0.5) * 5
            )
          );
        this.scene.add(m);
        this.sparks.push({ mesh: m, vel, life: 0.28 + Math.random() * 0.2 });
      }
    }

    spawnShieldBreakBurst(pos, colorHex) {
      this._spawnSparks(pos, new this.THREE.Vector3(0, 1, 0), colorHex, 18);
    }

    _spawnShellCasing(worldPos) {
      const THREE = this.THREE;
      const shell = new THREE.Mesh(
        new THREE.CylinderGeometry(0.006, 0.006, 0.026, 6),
        this.mats.gunAccentGold
      );
      shell.position.copy(worldPos);

      const camRight = new THREE.Vector3();
      const camUp = new THREE.Vector3();
      const camFwd = new THREE.Vector3();
      this.camera.matrixWorld.extractBasis(camRight, camUp, camFwd);

      const vel = camRight
        .multiplyScalar(1.8 + Math.random() * 1.1)
        .addScaledVector(camUp, 1.4 + Math.random() * 0.8);

      this.scene.add(shell);
      this.shells.push({ mesh: shell, vel, life: 0.7 });
    }

    addMouseSway(dx, dy) {
      this.swayX = Math.max(-0.045, Math.min(0.045, this.swayX - dx * 0.0018));
      this.swayY = Math.max(-0.045, Math.min(0.045, this.swayY + dy * 0.0018));
    }

    addLandingImpact(fallSpeed) {
      this.landDip = Math.min(0.085, fallSpeed * 0.0065);
    }

    update(dt, ctx) {
      const THREE = this.THREE;
      const w = this.current;

      if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - dt);
      if (this.muzzleLight.intensity > 0) {
        this.muzzleLight.intensity = Math.max(0, this.muzzleLight.intensity - dt * 55);
      }

      if (w.parts.flash && w.parts.flash.visible) {
        w.parts.flashTimer -= dt;
        if (w.parts.flashTimer <= 0) w.parts.flash.visible = false;
      }

      // 発砲時のボルトブローバック復帰
      if (!this.reloading && w.parts.bolt) {
        w.parts.bolt.position.z += (w.parts.boltHomeZ - w.parts.bolt.position.z) * Math.min(1, dt * 28);
      }

      // Peacebreaker レバーアクションコッキング（右手グローブごとガシャコンと回る！）
      if (w.parts.leverPivot && w.parts.leverCockTimer > 0) {
        w.parts.leverCockTimer = Math.max(0, w.parts.leverCockTimer - dt);
        const p = 1 - w.parts.leverCockTimer / 0.44;
        w.parts.leverPivot.rotation.x = Math.sin(p * Math.PI) * 0.88;
      }

      if (this._autoReloadPending > 0) {
        this._autoReloadPending -= dt;
        if (this._autoReloadPending <= 0) {
          this.startReload(ctx.reloadSpeedMult || 1);
        }
      }

      if (this.equipAlpha < 1) {
        this.equipAlpha = Math.min(1, this.equipAlpha + dt * 4.5);
      }

      const canAds =
        ctx.wantsAds &&
        !this.reloading &&
        !this.chargingShield &&
        !ctx.phasing &&
        this.meleeTimer <= 0 &&
        (!ctx.sprinting || ctx.sliding);
      const adsTarget = canAds ? 1 : 0;
      this.adsAlpha += (adsTarget - this.adsAlpha) * Math.min(1, dt * 15);

      if (w.spec.id === 'peacebreaker' && this.adsAlpha > 0.75) {
        this.chokeCharge = Math.min(1, this.chokeCharge + dt * 1.35);
      } else {
        this.chokeCharge = Math.max(0, this.chokeCharge - dt * 3.0);
      }
      if (w.parts.chokeRing) {
        const s = 1 - this.chokeCharge * 0.48;
        w.parts.chokeRing.scale.set(s, s, 1);
        w.parts.chokeRing.rotation.z += dt * (2 + this.chokeCharge * 10);
      }

      this.batteryGroup.visible = this.chargingShield;
      if (this.chargingShield) {
        this.batteryGroup.rotation.y = Math.sin(performance.now() * 0.006) * 0.25;
        this.batteryGroup.position.y = -0.16 + Math.sin(performance.now() * 0.014) * 0.012;
      }

      // 左手グローブと完全連動した多段階リロードアニメーション！
      let reloadTiltX = 0;
      let reloadTiltZ = 0;
      if (this.reloading) {
        this.reloadTimer += dt;
        const p = Math.min(1, this.reloadTimer / this.reloadDuration);

        if (p > 0.1 && !this.reloadStagePlayed.out) {
          this.reloadStagePlayed.out = true;
          window.ApexAudio.playReload('out');
        }
        if (p > 0.56 && !this.reloadStagePlayed.in) {
          this.reloadStagePlayed.in = true;
          window.ApexAudio.playReload('in');
        }
        if (p > 0.82 && !this.reloadStagePlayed.bolt) {
          this.reloadStagePlayed.bolt = true;
          window.ApexAudio.playReload('bolt');
        }

        reloadTiltZ = Math.sin(Math.min(1, p * 1.2) * Math.PI) * 0.34;
        reloadTiltX = Math.sin(p * Math.PI) * 0.16;

        if (w.parts.mag && w.parts.magHome) {
          let drop = 0;
          if (p >= 0.12 && p < 0.42) drop = (p - 0.12) / 0.3;
          else if (p >= 0.42 && p < 0.68) drop = 1 - (p - 0.42) / 0.26;
          w.parts.mag.position.y = w.parts.magHome.y - drop * 0.24;

          // 左手グローブがマガジンへ移動して一緒に抜き差しする！
          if (w.parts.handL && w.parts.handLHome) {
            if (p < 0.72) {
              const grabAlpha = Math.sin(Math.min(1, p / 0.72) * Math.PI);
              w.parts.handL.position.set(
                w.parts.handLHome.x,
                w.parts.handLHome.y - 0.06 - drop * 0.22,
                w.parts.handLHome.z + grabAlpha * 0.14
              );
            } else if (w.parts.bolt) {
              // 終盤で左手がチャージングハンドルを引く！
              const bp = Math.sin(((p - 0.72) / 0.28) * Math.PI);
              w.parts.handL.position.set(
                w.parts.handLHome.x + bp * 0.04,
                w.parts.handLHome.y + bp * 0.05,
                w.parts.handLHome.z + bp * 0.18
              );
            }
          }
        }

        if (w.parts.bolt && p >= 0.76) {
          const bp = Math.sin(((p - 0.76) / 0.24) * Math.PI);
          w.parts.bolt.position.z = w.parts.boltHomeZ + bp * 0.065;
        }

        if (w.parts.cylPivot) {
          const swing =
            p < 0.75 ? Math.sin(Math.min(1, p * 2.5) * (Math.PI / 2)) : 1 - (p - 0.75) / 0.25;
          w.parts.cylPivot.rotation.z = swing * 0.92;
          // 左手がスイングアウトしたシリンダーへスピードローダーを差し込む動き！
          if (w.parts.handL && w.parts.handLHome) {
            const loadMotion = Math.sin(p * Math.PI);
            w.parts.handL.position.set(
              w.parts.handLHome.x - 0.03 * loadMotion,
              w.parts.handLHome.y + 0.095 * loadMotion,
              w.parts.handLHome.z - 0.09 * loadMotion
            );
          }
        }

        if (p >= 1) {
          const need = w.spec.magSize - w.mag;
          const take = Math.min(need, w.reserve);
          w.mag += take;
          w.reserve -= take;
          this.reloading = false;
          this._resetReloadPartTransforms();
          this._updateAmmoDisplay();
        }
      }

      let meleeOffsetZ = 0;
      let meleeRotY = 0;
      if (this.meleeTimer > 0) {
        this.meleeTimer = Math.max(0, this.meleeTimer - dt);
        const mp = 1 - this.meleeTimer / 0.42;
        const punch = Math.sin(mp * Math.PI);
        meleeOffsetZ = -punch * 0.26;
        meleeRotY = punch * 0.55;
      }

      this.swayX += (0 - this.swayX) * Math.min(1, dt * 11);
      this.swayY += (0 - this.swayY) * Math.min(1, dt * 11);
      this.kickZ += (0 - this.kickZ) * Math.min(1, dt * 16);
      this.kickRotX += (0 - this.kickRotX) * Math.min(1, dt * 15);
      this.landDip += (0 - this.landDip) * Math.min(1, dt * 10);

      let bobX = 0;
      let bobY = 0;
      if (ctx.grounded && !ctx.sliding && ctx.moveSpeed > 0.6) {
        const freq = ctx.sprinting ? 12.5 : 8.8;
        this.bobPhase += dt * freq;
        const amp = (ctx.sprinting ? 0.014 : 0.007) * (1 - this.adsAlpha * 0.85);
        bobX = Math.cos(this.bobPhase) * amp;
        bobY = Math.abs(Math.sin(this.bobPhase)) * amp * -1.1;
      } else {
        this.bobPhase += dt * 1.6;
        bobY = Math.sin(this.bobPhase) * 0.0018 * (1 - this.adsAlpha * 0.8);
      }

      const targetPos = new THREE.Vector3().lerpVectors(w.hipPos, w.adsPos, this.adsAlpha);
      const equipDrop = (1 - this.equipAlpha) * -0.25;
      const hideDrop = ctx.phasing || this.chargingShield ? -0.24 : 0;

      let sprintRotX = 0;
      let sprintRotY = 0;
      let sprintRotZ = 0;
      if (ctx.sprinting && !ctx.sliding && this.adsAlpha < 0.1 && !this.reloading) {
        sprintRotX = 0.22;
        sprintRotY = 0.48;
        sprintRotZ = -0.22;
        targetPos.x -= 0.05;
        targetPos.y -= 0.03;
      }

      const swayScale = 1 - this.adsAlpha * 0.72;
      w.meshGroup.position.set(
        targetPos.x + this.swayX * swayScale + bobX,
        targetPos.y + this.swayY * swayScale + bobY - this.landDip + equipDrop + hideDrop,
        targetPos.z + this.kickZ + meleeOffsetZ
      );

      const slideTilt = ctx.sliding ? 0.16 * (1 - this.adsAlpha) : 0;
      w.meshGroup.rotation.set(
        this.kickRotX + reloadTiltX + sprintRotX,
        sprintRotY + meleeRotY + this.swayX * 1.4 * swayScale,
        reloadTiltZ + sprintRotZ + slideTilt - ctx.strafeInput * 0.045 * swayScale
      );

      this._updateVfx(dt, ctx);
    }

    _updateVfx(dt, ctx) {
      for (let i = this.tracers.length - 1; i >= 0; i--) {
        const t = this.tracers[i];
        const step = t.speed * dt;
        t.traveled += step;
        t.mesh.position.addScaledVector(t.dir, step);
        if (t.traveled >= t.maxDist) {
          this.scene.remove(t.mesh);
          t.mesh.geometry.dispose();
          t.mesh.material.dispose();
          this.tracers.splice(i, 1);
        }
      }

      for (let i = this.sparks.length - 1; i >= 0; i--) {
        const s = this.sparks[i];
        s.life -= dt;
        s.vel.y -= 14 * dt;
        s.mesh.position.addScaledVector(s.vel, dt);
        s.mesh.material.opacity = Math.max(0, s.life * 3);
        if (s.life <= 0) {
          this.scene.remove(s.mesh);
          s.mesh.material.dispose();
          this.sparks.splice(i, 1);
        }
      }

      for (let i = this.shells.length - 1; i >= 0; i--) {
        const sh = this.shells[i];
        sh.life -= dt;
        sh.vel.y -= 9.8 * dt;
        sh.mesh.position.addScaledVector(sh.vel, dt);
        sh.mesh.rotation.x += dt * 16;
        sh.mesh.rotation.z += dt * 12;
        if (sh.life <= 0) {
          this.scene.remove(sh.mesh);
          this.shells.splice(i, 1);
        }
      }

      for (let i = this.arcStars.length - 1; i >= 0; i--) {
        const st = this.arcStars[i];
        if (!st.stuck) {
          const prev = st.pos.clone();
          st.vel.y -= 13.5 * dt;
          st.pos.addScaledVector(st.vel, dt);
          st.mesh.rotation.y += dt * 18;

          for (const e of ctx.enemies) {
            if (
              !e.dead &&
              st.pos.distanceTo(e.pos.clone().add(new this.THREE.Vector3(0, 1.0, 0))) < 0.85
            ) {
              st.stuck = true;
              st.stuckEnemy = e;
              ctx.onEnemyHit(e, 30, false, st.pos.clone(), 'ARC STAR');
              break;
            }
          }

          if (!st.stuck) {
            const seg = st.pos.clone().sub(prev);
            const len = seg.length();
            if (st.pos.y <= 0.08) {
              st.pos.y = 0.08;
              st.stuck = true;
            } else if (len > 0.01) {
              this._raycaster.set(prev, seg.normalize());
              this._raycaster.near = 0;
              this._raycaster.far = len + 0.1;
              const hits = this._raycaster.intersectObjects(ctx.worldMeshes, false);
              if (hits.length > 0) {
                st.pos.copy(hits[0].point);
                st.stuck = true;
              }
            }
          }
        } else {
          if (st.stuckEnemy && !st.stuckEnemy.dead) {
            st.pos.copy(st.stuckEnemy.pos).add(new this.THREE.Vector3(0, 1.15, 0));
          }
          st.fuse -= dt;
          if (st.fuse <= 0) {
            this._detonateArcStar(st.pos, ctx);
            this.scene.remove(st.mesh);
            this.arcStars.splice(i, 1);
          }
        }
      }

      for (let i = this.explosions.length - 1; i >= 0; i--) {
        const ex = this.explosions[i];
        ex.t += dt * 3.6;
        const s = 0.5 + ex.t * 6.5;
        ex.mesh.scale.set(s, s, s);
        ex.mesh.material.opacity = Math.max(0, 0.78 * (1 - ex.t));
        if (ex.t >= 1) {
          this.scene.remove(ex.mesh);
          ex.mesh.geometry.dispose();
          ex.mesh.material.dispose();
          this.explosions.splice(i, 1);
        }
      }

      for (let i = this.scanWaves.length - 1; i >= 0; i--) {
        const sw = this.scanWaves[i];
        sw.radius += dt * 62;
        sw.mesh.scale.setScalar(sw.radius);
        sw.mesh.material.opacity = Math.max(0, 0.42 * (1 - sw.radius / sw.maxRadius));
        if (sw.radius >= sw.maxRadius) {
          this.scene.remove(sw.mesh);
          sw.mesh.geometry.dispose();
          sw.mesh.material.dispose();
          this.scanWaves.splice(i, 1);
        }
      }
    }

    _detonateArcStar(pos, ctx) {
      const THREE = this.THREE;
      window.ApexAudio.playExplosion();
      this._spawnSparks(pos, new THREE.Vector3(0, 1, 0), 0x38bdf8, 24);

      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(1, 18, 14),
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.78,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      sphere.position.copy(pos);
      this.scene.add(sphere);
      this.explosions.push({ mesh: sphere, t: 0 });

      const blastRadius = 8.2;
      for (const e of ctx.enemies) {
        if (e.dead) continue;
        const center = e.pos.clone().add(new THREE.Vector3(0, 1.0, 0));
        const d = center.distanceTo(pos);
        if (d <= blastRadius) {
          const dmg = Math.round(95 * (1 - (d / blastRadius) * 0.65));
          ctx.onEnemyHit(e, dmg, false, center, 'ARC STAR');
        }
      }
    }
  }

  window.ApexWeaponSystem = ApexWeaponSystem;
})();
