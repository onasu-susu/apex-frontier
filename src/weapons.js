// ============================================================================
// APEX FRONTIER — 3D PBR Weapons, True 3D Holo-Sight ADS, Reloads & Combat VFX
// ============================================================================
(function () {
  'use strict';

  const WEAPON_SPECS = [
    {
      id: 'r301',
      name: 'R-301 CARBINE',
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
      kickZ: 0.036,
      kickRotX: 0.055,
      tracerColor: 0xffb347,
      range: 170,
    },
    {
      id: 'peacebreaker',
      name: 'PEACEBREAKER',
      tag: 'ENERGY SHELLS // PRECISION CHOKE',
      auto: false,
      rpm: 68,
      damage: 11, // x10 pellets = 110 body!
      headMult: 1.35,
      pellets: 10,
      hipSpread: 0.068,
      adsSpread: 0.052, // チョーク最大時は 0.014 まで収束！
      adsFovMult: 0.86,
      magSize: 6,
      reserveMax: 48,
      reloadTime: 2.25,
      recoilPitch: 0.068,
      recoilYaw: 0.018,
      kickZ: 0.085,
      kickRotX: 0.19,
      tracerColor: 0x38bdf8,
      range: 95,
    },
    {
      id: 'winghawk',
      name: 'WINGHAWK ELITE',
      tag: 'HEAVY ROUNDS // HIGH-CALIBER',
      auto: false,
      rpm: 165,
      damage: 46,
      headMult: 2.05, // 94 HS!
      pellets: 1,
      hipSpread: 0.028,
      adsSpread: 0.0008,
      adsFovMult: 0.76,
      magSize: 8,
      reserveMax: 64,
      reloadTime: 2.0,
      recoilPitch: 0.058,
      recoilYaw: 0.012,
      kickZ: 0.072,
      kickRotX: 0.24,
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

      // カメラ直下のビューモデルルート
      this.viewRoot = new THREE.Group();
      this.camera.add(this.viewRoot);

      // マズルフラッシュ用ポイントライト
      this.muzzleLight = new THREE.PointLight(0xffaa33, 0, 7, 2);
      this.muzzleLight.position.set(0.18, -0.1, -0.85);
      this.camera.add(this.muzzleLight);

      // 武器状態リスト
      this.weapons = this.specs.map((spec) => ({
        spec,
        mag: spec.magSize,
        reserve: spec.reserveMax,
        meshGroup: null,
        parts: {},
        hipPos: new THREE.Vector3(0.21, -0.21, -0.38),
        adsPos: new THREE.Vector3(0, 0, -0.26), // ビルド時にサイト座標から自動算出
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
      this.chargeProgress = 0;

      // プロシージャル物理アニメーション状態
      this.swayX = 0;
      this.swayY = 0;
      this.kickZ = 0;
      this.kickRotX = 0;
      this.bobPhase = 0;
      this.landDip = 0;

      // ワールド空間VFX（トレーサー・火花・薬莢・アークスター・スキャン波）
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

    // 残弾LED液晶テクスチャ生成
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

    // 3Dホロサイト（レンズ＋発光レティクル）生成
    _createHoloSight(reticleColor, style) {
      const THREE = this.THREE;
      const sight = new THREE.Group();

      // サイトハウジング（フレーム）
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.012, 0.065), this.mats.gunSteel);
      sight.add(base);

      const leftPost = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.032, 0.035), this.mats.gunSteel);
      leftPost.position.set(-0.016, 0.02, 0);
      sight.add(leftPost);

      const rightPost = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.032, 0.035), this.mats.gunSteel);
      rightPost.position.set(0.016, 0.02, 0);
      sight.add(rightPost);

      const hood = new THREE.Mesh(new THREE.BoxGeometry(0.037, 0.005, 0.038), this.mats.gunSteel);
      hood.position.set(0, 0.036, 0);
      sight.add(hood);

      // 半透明ホロレンズ
      const lensMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.11,
        depthWrite: false,
      });
      const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.028, 0.025), lensMat);
      lens.position.set(0, 0.021, 0);
      sight.add(lens);

      // 発光レティクル（中心ドット＋リング）
      const retMat = new THREE.MeshBasicMaterial({
        color: reticleColor,
        depthTest: true,
      });
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.0014, 12), retMat);
      dot.position.set(0, 0.021, 0.001);
      sight.add(dot);

      if (style === 'ring') {
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.0058, 0.0068, 24), retMat);
        ring.position.set(0, 0.021, 0.001);
        sight.add(ring);
      } else if (style === 'wide') {
        const bracketL = new THREE.Mesh(new THREE.PlaneGeometry(0.0012, 0.009), retMat);
        bracketL.position.set(-0.008, 0.021, 0.001);
        sight.add(bracketL);
        const bracketR = new THREE.Mesh(new THREE.PlaneGeometry(0.0012, 0.009), retMat);
        bracketR.position.set(0.008, 0.021, 0.001);
        sight.add(bracketR);
      }

      return { sight, lensOffsetY: 0.021 };
    }

    // マズルフラッシュ3Dメッシュ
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
      const p1 = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), mat);
      const p2 = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), mat);
      p2.rotation.y = Math.PI / 2;
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), mat);
      p1.rotation.x = Math.PI / 2;
      g.add(p1, p2, core);
      g.visible = false;
      return g;
    }

    _buildAllWeaponModels() {
      const THREE = this.THREE;

      // ================================================================
      // 1. R-301 CARBINE
      // ================================================================
      {
        const w = this.weapons[0];
        const g = new THREE.Group();

        // アッパーレシーバー
        const upper = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.062, 0.36), this.mats.gunSteel);
        upper.position.set(0, 0.02, -0.08);
        g.add(upper);

        // オレンジ/タンカラーのアクセントシュラウド（R-301らしさ！）
        const shroud = new THREE.Mesh(
          new THREE.BoxGeometry(0.056, 0.044, 0.22),
          this.mats.gunAccentOrange
        );
        shroud.position.set(0, 0.026, -0.25);
        g.add(shroud);

        // ハンドガード＆バレル
        const handguard = new THREE.Mesh(
          new THREE.BoxGeometry(0.046, 0.052, 0.24),
          this.mats.gunPolymer
        );
        handguard.position.set(0, 0.015, -0.34);
        g.add(handguard);

        const barrel = new THREE.Mesh(
          new THREE.CylinderGeometry(0.011, 0.012, 0.26, 14),
          this.mats.gunChrome
        );
        barrel.rotation.x = Math.PI / 2;
        barrel.position.set(0, 0.022, -0.52);
        g.add(barrel);

        const muzzleBrake = new THREE.Mesh(
          new THREE.CylinderGeometry(0.015, 0.015, 0.055, 12),
          this.mats.gunSteel
        );
        muzzleBrake.rotation.x = Math.PI / 2;
        muzzleBrake.position.set(0, 0.022, -0.65);
        g.add(muzzleBrake);

        // グリップ＆ストック
        const grip = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.11, 0.048), this.mats.gunPolymer);
        grip.position.set(0, -0.055, 0.03);
        grip.rotation.x = 0.28;
        g.add(grip);

        const stock = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.068, 0.19), this.mats.gunPolymer);
        stock.position.set(0, 0.005, 0.18);
        g.add(stock);

        // 可動ボルトハンドル
        const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.01, 0.04), this.mats.gunChrome);
        bolt.position.set(0.032, 0.032, -0.09);
        g.add(bolt);

        // 脱着式カーブマガジン（斜め前方に突き出るR-301特徴）
        const mag = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.155, 0.054), this.mats.gunSteel);
        mag.position.set(0, -0.075, -0.17);
        mag.rotation.x = -0.26;
        g.add(mag);

        // デジタル残弾LCDスクリーン
        const lcd = this._createAmmoLcd();
        const lcdMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(0.034, 0.02),
          new THREE.MeshBasicMaterial({ map: lcd.tex })
        );
        lcdMesh.position.set(0, 0.048, 0.098);
        g.add(lcdMesh);

        // ホロサイト（HCOG）
        const { sight, lensOffsetY } = this._createHoloSight(0x22d3ee, 'ring');
        const sightY = 0.056;
        const sightZ = -0.06;
        sight.position.set(0, sightY, sightZ);
        g.add(sight);

        const flash = this._createMuzzleFlashMesh(0xffb347);
        flash.position.set(0, 0.022, -0.7);
        g.add(flash);

        w.meshGroup = g;
        w.parts = { mag, magHome: mag.position.clone(), bolt, boltHomeZ: -0.09, lcd, flash };
        w.muzzleLocal.set(0, 0.022, -0.7);
        // ADS時にサイトレンズ中心がカメラ軸(0,0,-0.22)に重なる正確なオフセット
        w.adsPos.set(0, -(sightY + lensOffsetY), -0.22 - sightZ);
        this.viewRoot.add(g);
      }

      // ================================================================
      // 2. PEACEBREAKER (ENERGY SHOTGUN + PRECISION CHOKE)
      // ================================================================
      {
        const w = this.weapons[1];
        const g = new THREE.Group();

        const body = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.074, 0.38), this.mats.gunSteel);
        body.position.set(0, 0.015, -0.1);
        g.add(body);

        // ツインエネルギーバレル
        const barrelTop = new THREE.Mesh(
          new THREE.BoxGeometry(0.054, 0.032, 0.34),
          this.mats.gunChrome
        );
        barrelTop.position.set(0, 0.034, -0.44);
        g.add(barrelTop);

        const barrelBot = new THREE.Mesh(
          new THREE.BoxGeometry(0.048, 0.028, 0.32),
          this.mats.gunPolymer
        );
        barrelBot.position.set(0, -0.002, -0.43);
        g.add(barrelBot);

        // 発光エネルギーコアレール
        const coreMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
        const coreL = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.012, 0.28), coreMat);
        coreL.position.set(-0.031, 0.02, -0.36);
        const coreR = coreL.clone();
        coreR.position.x = 0.031;
        g.add(coreL, coreR);

        // プレシジョンチョークの発光リング（ADSチャージで収縮！）
        const chokeRing = new THREE.Mesh(
          new THREE.TorusGeometry(0.038, 0.0035, 8, 20),
          new THREE.MeshBasicMaterial({ color: 0x22d3ee })
        );
        chokeRing.position.set(0, 0.025, -0.62);
        g.add(chokeRing);

        // レバーアクショングリップ
        const leverPivot = new THREE.Group();
        leverPivot.position.set(0, -0.02, -0.02);
        const leverLoop = new THREE.Mesh(
          new THREE.BoxGeometry(0.028, 0.065, 0.09),
          this.mats.gunChrome
        );
        leverLoop.position.set(0, -0.032, 0.03);
        leverPivot.add(leverLoop);
        g.add(leverPivot);

        const stock = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.075, 0.2), this.mats.gunPolymer);
        stock.position.set(0, -0.005, 0.17);
        g.add(stock);

        const mag = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.05, 0.12), coreMat);
        mag.position.set(0, 0.012, -0.18);
        g.add(mag);

        const lcd = this._createAmmoLcd();
        const lcdMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(0.036, 0.022),
          new THREE.MeshBasicMaterial({ map: lcd.tex })
        );
        lcdMesh.position.set(0, 0.054, 0.082);
        g.add(lcdMesh);

        const { sight, lensOffsetY } = this._createHoloSight(0x38bdf8, 'wide');
        const sightY = 0.058;
        const sightZ = -0.08;
        sight.position.set(0, sightY, sightZ);
        g.add(sight);

        const flash = this._createMuzzleFlashMesh(0x38bdf8);
        flash.position.set(0, 0.025, -0.65);
        g.add(flash);

        w.meshGroup = g;
        w.hipPos.set(0.22, -0.22, -0.36);
        w.parts = { mag, magHome: mag.position.clone(), leverPivot, chokeRing, lcd, flash };
        w.muzzleLocal.set(0, 0.025, -0.65);
        w.adsPos.set(0, -(sightY + lensOffsetY), -0.24 - sightZ);
        this.viewRoot.add(g);
      }

      // ================================================================
      // 3. WINGHAWK ELITE (HEAVY MAGNUM REVOLVER)
      // ================================================================
      {
        const w = this.weapons[2];
        const g = new THREE.Group();

        const frame = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.062, 0.22), this.mats.gunSteel);
        frame.position.set(0, 0.012, -0.08);
        g.add(frame);

        // ヘビーバレル＋ゴールドエリートライン
        const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.054, 0.24), this.mats.gunChrome);
        barrel.position.set(0, 0.022, -0.28);
        g.add(barrel);

        const goldTrim = new THREE.Mesh(
          new THREE.BoxGeometry(0.041, 0.01, 0.23),
          this.mats.gunAccentGold
        );
        goldTrim.position.set(0, 0.038, -0.28);
        g.add(goldTrim);

        // 回転シリンダー（スイングアウト対応ピボット）
        const cylPivot = new THREE.Group();
        cylPivot.position.set(-0.02, -0.01, -0.1);
        const cylinder = new THREE.Mesh(
          new THREE.CylinderGeometry(0.028, 0.028, 0.072, 12),
          this.mats.gunAccentGold
        );
        cylinder.rotation.x = Math.PI / 2;
        cylinder.position.set(0.02, 0.026, 0);
        cylPivot.add(cylinder);
        g.add(cylPivot);

        const grip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.115, 0.048), this.mats.gunPolymer);
        grip.position.set(0, -0.058, 0.02);
        grip.rotation.x = 0.34;
        g.add(grip);

        const { sight, lensOffsetY } = this._createHoloSight(0xff3b30, 'dot');
        const sightY = 0.048;
        const sightZ = -0.09;
        sight.position.set(0, sightY, sightZ);
        g.add(sight);

        const flash = this._createMuzzleFlashMesh(0xfde047);
        flash.position.set(0, 0.024, -0.43);
        g.add(flash);

        w.meshGroup = g;
        w.hipPos.set(0.19, -0.2, -0.34);
        w.parts = { cylPivot, cylinder, flash };
        w.muzzleLocal.set(0, 0.024, -0.43);
        w.adsPos.set(0, -(sightY + lensOffsetY), -0.25 - sightZ);
        this.viewRoot.add(g);
      }

      this._updateAmmoDisplay();
    }

    _buildBatteryAndMeleeProps() {
      const THREE = this.THREE;
      // シールドバッテリーの左手3Dプロップ
      this.batteryGroup = new THREE.Group();
      const cyl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.048, 0.048, 0.22, 16),
        this.mats.gunSteel
      );
      const core = new THREE.Mesh(
        new THREE.CylinderGeometry(0.042, 0.042, 0.13, 16),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
      );
      const capTop = new THREE.Mesh(
        new THREE.CylinderGeometry(0.054, 0.054, 0.03, 16),
        this.mats.gunChrome
      );
      capTop.position.y = 0.11;
      const capBot = capTop.clone();
      capBot.position.y = -0.11;
      this.batteryGroup.add(cyl, core, capTop, capBot);
      this.batteryGroup.position.set(-0.18, -0.18, -0.36);
      this.batteryGroup.rotation.z = -0.35;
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

      // 近接ヒット判定（前方 2.7m）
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
          // ノックバック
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

      const starGroup = new THREE.Group();
      const starMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, 0.07), starMat);
      const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.03, 0.28), starMat);
      starGroup.add(b1, b2);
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

    // 3Dソナースキャン波動を生成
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

    // 発砲処理（ヒットスキャン＋高精度3Dヘッドショット/ボディ判定＋トレーサー＋反動）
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

      // 拡散角計算（ADS、移動、空中、Peacebreakerのプレシジョンチョーク反映）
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

      // マズルフラッシュ＆薬莢排出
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
        w.parts.leverCockTimer = 0.42;
      }

      const muzzleWorld = w.muzzleLocal.clone();
      w.meshGroup.localToWorld(muzzleWorld);
      if (spec.id !== 'peacebreaker') {
        this._spawnShellCasing(muzzleWorld);
      }

      // カメラ中心からペレットごとにレイキャスト
      const THREE = this.THREE;
      const camPos = new THREE.Vector3();
      const camForward = new THREE.Vector3();
      const camRight = new THREE.Vector3();
      const camUp = new THREE.Vector3();
      this.camera.getWorldPosition(camPos);
      this.camera.matrixWorld.extractBasis(camRight, camUp, camForward);
      camForward.negate();

      // 敵のヒットボックス一覧を取得
      const enemyHitMeshes = [];
      for (const e of opts.enemies) {
        if (!e.dead) {
          enemyHitMeshes.push(e.headHitbox, e.bodyHitbox);
        }
      }

      const hitSummaries = new Map(); // enemy -> { totalDmg, headshot, hitPoint }

      for (let p = 0; p < spec.pellets; p++) {
        // Peacebreakerは星型パターン＋微ランダムでApexらしい拡散にする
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

      // 集計したダメージを敵ごとに適用（ショットガンでも合計ダメージが綺麗に1つの数字で出るApex仕様！）
      hitSummaries.forEach((info, enemy) => {
        opts.onEnemyHit(enemy, info.totalDmg, info.headshot, info.hitPoint, spec.name);
      });

      // ウェポンキック＆カメラリコイル返却
      const recoilScale = (this.adsAlpha > 0.5 ? 0.72 : 1.0) * (opts.recoilMult || 1.0);
      this.kickZ = Math.min(0.12, this.kickZ + spec.kickZ);
      this.kickRotX = Math.min(0.35, this.kickRotX + spec.kickRotX);

      if (w.mag === 0 && w.reserve > 0) {
        // マガジン撃ち切り後に少し遅れて自動リロード予約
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

    // 敵の発砲トレーサー描画用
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
      const normal = new this.THREE.Vector3(0, 1, 0);
      this._spawnSparks(pos, normal, colorHex, 18);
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

      if (w.parts.leverPivot && w.parts.leverCockTimer > 0) {
        w.parts.leverCockTimer = Math.max(0, w.parts.leverCockTimer - dt);
        const p = 1 - w.parts.leverCockTimer / 0.42;
        w.parts.leverPivot.rotation.x = Math.sin(p * Math.PI) * 0.85;
      }

      if (this._autoReloadPending > 0) {
        this._autoReloadPending -= dt;
        if (this._autoReloadPending <= 0) {
          this.startReload(ctx.reloadSpeedMult || 1);
        }
      }

      // 装備取出トランジション
      if (this.equipAlpha < 1) {
        this.equipAlpha = Math.min(1, this.equipAlpha + dt * 4.5);
      }

      // ADS補間（リロード・スプリント・虚空・バッテリー使用中は解除）
      const canAds =
        ctx.wantsAds &&
        !this.reloading &&
        !this.chargingShield &&
        !ctx.phasing &&
        this.meleeTimer <= 0 &&
        (!ctx.sprinting || ctx.sliding);
      const adsTarget = canAds ? 1 : 0;
      this.adsAlpha += (adsTarget - this.adsAlpha) * Math.min(1, dt * 15);

      // Peacebreaker プレシジョンチョーク収束チャージ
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

      // シールドバッテリー左手アニメーション
      this.batteryGroup.visible = this.chargingShield;
      if (this.chargingShield) {
        this.batteryGroup.rotation.y += dt * 5.5;
        this.batteryGroup.position.y = -0.16 + Math.sin(performance.now() * 0.012) * 0.012;
      }

      // リロード多段階アニメーション（マガジン抜く -> 差す -> ボルト引く）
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

        reloadTiltZ = Math.sin(Math.min(1, p * 1.2) * Math.PI) * 0.38;
        reloadTiltX = Math.sin(p * Math.PI) * 0.18;

        if (w.parts.mag && w.parts.magHome) {
          let drop = 0;
          if (p >= 0.12 && p < 0.42) drop = (p - 0.12) / 0.3;
          else if (p >= 0.42 && p < 0.68) drop = 1 - (p - 0.42) / 0.26;
          w.parts.mag.position.y = w.parts.magHome.y - drop * 0.24;
        }
        if (w.parts.bolt && p >= 0.78) {
          const bp = Math.sin(((p - 0.78) / 0.22) * Math.PI);
          w.parts.bolt.position.z = w.parts.boltHomeZ + bp * 0.065;
        }
        if (w.parts.cylPivot) {
          const swing = p < 0.75 ? Math.sin(Math.min(1, p * 2.5) * (Math.PI / 2)) : 1 - (p - 0.75) / 0.25;
          w.parts.cylPivot.rotation.z = swing * 0.95;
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

      // 近接ストライクモーション
      let meleeOffsetZ = 0;
      let meleeRotY = 0;
      if (this.meleeTimer > 0) {
        this.meleeTimer = Math.max(0, this.meleeTimer - dt);
        const mp = 1 - this.meleeTimer / 0.42;
        const punch = Math.sin(mp * Math.PI);
        meleeOffsetZ = -punch * 0.26;
        meleeRotY = punch * 0.55;
      }

      // スウェイ・キック・着地ディップ減衰
      this.swayX += (0 - this.swayX) * Math.min(1, dt * 11);
      this.swayY += (0 - this.swayY) * Math.min(1, dt * 11);
      this.kickZ += (0 - this.kickZ) * Math.min(1, dt * 16);
      this.kickRotX += (0 - this.kickRotX) * Math.min(1, dt * 15);
      this.landDip += (0 - this.landDip) * Math.min(1, dt * 10);

      // 歩行ボブ＆タクティカルスプリント構え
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

      // 腰だめ <-> ADS の座標補間
      const targetPos = new THREE.Vector3().lerpVectors(w.hipPos, w.adsPos, this.adsAlpha);
      const equipDrop = (1 - this.equipAlpha) * -0.25;
      const hideDrop = ctx.phasing || this.chargingShield ? -0.22 : 0;

      // タクティカルスプリント時の斜め構え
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

      // VFXの更新（トレーサー・火花・薬莢・アークスター・爆発・スキャン波）
      this._updateVfx(dt, ctx);
    }

    _updateVfx(dt, ctx) {
      // トレーサー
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

      // 火花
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

      // 薬莢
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

      // アークスター
      for (let i = this.arcStars.length - 1; i >= 0; i--) {
        const st = this.arcStars[i];
        if (!st.stuck) {
          const prev = st.pos.clone();
          st.vel.y -= 13.5 * dt;
          st.pos.addScaledVector(st.vel, dt);
          st.mesh.rotation.y += dt * 18;

          // 敵への直接吸着チェック
          for (const e of ctx.enemies) {
            if (!e.dead && st.pos.distanceTo(e.pos.clone().add(new this.THREE.Vector3(0, 1.0, 0))) < 0.85) {
              st.stuck = true;
              st.stuckEnemy = e;
              ctx.onEnemyHit(e, 30, false, st.pos.clone(), 'ARC STAR');
              break;
            }
          }

          // 地面・建物への吸着チェック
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

      // 爆発球エフェクト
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

      // ソナースキャン球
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
