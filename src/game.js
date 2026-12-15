// ============================================================================
// APEX FRONTIER — Core FPS Engine, Apex Movement Physics, Legends & Game Loop
// ============================================================================
(function () {
  'use strict';

  const LEGENDS = {
    phantom: {
      id: 'phantom',
      name: 'PHANTOM',
      icon: '◈',
      tacName: 'PHASE WALK',
      tacIcon: '◐',
      tacCd: 14,
      ultName: 'OVERDRIVE',
      ultIcon: '✦',
    },
    volt: {
      id: 'volt',
      name: 'VOLT',
      icon: '⚡',
      tacName: 'STIM BOOST',
      tacIcon: '⚡',
      tacCd: 8,
      ultName: 'LAUNCH PAD',
      ultIcon: '▲',
    },
    pulse: {
      id: 'pulse',
      name: 'PULSE',
      icon: '◉',
      tacName: 'SONAR SCAN',
      tacIcon: '◉',
      tacCd: 12,
      ultName: 'HUNTER VISION',
      ultIcon: '✹',
    },
  };

  const EVO_THRESHOLDS = {
    1: 150, // White(50) -> Blue(75)
    2: 350, // Blue(75)  -> Purple(100)
    3: 650, // Purple(100) -> Red(125)
  };

  const EVO_MAX_SHIELD = {
    1: 50,
    2: 75,
    3: 100,
    4: 125,
  };

  class ApexFrontierGame {
    constructor() {
      this.THREE = window.THREE;
      this.POST = window.THREE_POST;

      this.settings = {
        sens: 1.0,
        adsSens: 0.65,
        baseFov: 86,
        volume: 0.8,
        quality: 'ultra',
        legend: 'phantom',
        mode: 'arena', // 'arena' | 'range'
      };

      this.running = false;
      this.paused = true;
      this.matchActive = false;
      this.matchTime = 0;

      // 入力状態
      this.keys = {};
      this.mouseDownL = false;
      this.mouseDownR = false;
      this.semiAutoLatched = false;

      // 視点オイラー角
      this.yaw = 0;
      this.pitch = 0;
      this.cameraRoll = 0;
      this.currentFov = 86;

      // プレイヤー状態
      this.player = {
        pos: new this.THREE.Vector3(0, 0, 26),
        vel: new this.THREE.Vector3(),
        hp: 100,
        maxHp: 100,
        shield: 50,
        maxShield: 50,
        evoTier: 1,
        evoDamage: 0,
        nextEvoRemain: 150,
        legendSpec: LEGENDS.phantom,
        batteries: 4,
        arcStars: 2,
        batteryTimer: 0,
        batteryDuration: 2.4,
        batteryTickAcc: 0,
        tacCooldown: 0,
        ultCharge: 25,
        // アビリティ持続タイマー
        phaseTimer: 0,
        stimTimer: 0,
        overdriveTimer: 0,
        hunterTimer: 0,
      };

      // ムーブメント状態
      this.grounded = false;
      this.crouching = false;
      this.sliding = false;
      this.slideTimer = 0;
      this.slideCooldown = 0;
      this.slideDir = new this.THREE.Vector3();
      this.climbing = false;
      this.climbTimer = 0;
      this.doubleJumpReady = false;
      this.padCooldown = 0;
      this.eyeHeight = 1.65;
      this.footstepAcc = 0;

      // ジップライン状態
      this.ziplineState = null; // { line, t, dirSign }
      this.nearbySupplyBin = null;
      this.nearbyZipline = null;
      this.interactLabel = null;

      // リング収縮ステート
      this.round = 1;
      this.ringPhase = 'wait'; // 'wait' | 'shrink'
      this.ringPhaseTimer = 45;
      this.ringTickAcc = 0;

      // 戦績
      this.stats = {
        kills: 0,
        damage: 0,
        headshots: 0,
      };

      this._initRendererAndScene();
      this._bindUIAndInputs();
      this._startLoop();
    }

    _initRendererAndScene() {
      const THREE = this.THREE;
      const container = document.getElementById('canvas-container');

      this.renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.08;
      container.appendChild(this.renderer.domElement);

      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(
        this.settings.baseFov,
        window.innerWidth / window.innerHeight,
        0.08,
        360
      );
      this.camera.rotation.order = 'YXZ';
      this.scene.add(this.camera);

      // ワールド・武器・敵・HUD初期化
      this.world = new window.ApexWorld(THREE, this.scene, this.renderer);
      this.weapons = new window.ApexWeaponSystem(THREE, this.scene, this.camera);
      this.enemies = new window.ApexEnemyManager(THREE, this.scene);
      this.hud = new window.ApexHud(THREE);

      // ポストプロセス（UnrealBloomPass + OutputPass）
      this._setupPostProcessing();

      window.addEventListener('resize', () => this._onResize());

      // エンジン準備完了表示
      const statusEl = document.getElementById('engine-status');
      statusEl.textContent = 'ENGINE READY // PBR + BLOOM';
      const deployBtn = document.getElementById('btn-deploy');
      deployBtn.disabled = false;
      deployBtn.textContent = 'DEPLOY TO ARENA（出撃する）';
    }

    _setupPostProcessing() {
      const THREE = this.THREE;
      const { EffectComposer, RenderPass, UnrealBloomPass, OutputPass } = this.POST;

      this.composer = new EffectComposer(this.renderer);
      const renderPass = new RenderPass(this.scene, this.camera);
      this.composer.addPass(renderPass);

      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, window.innerHeight),
        0.28, // strength
        0.55, // radius
        0.86  // threshold
      );
      this.composer.addPass(this.bloomPass);

      const outputPass = new OutputPass();
      this.composer.addPass(outputPass);
    }

    _applyQualitySetting() {
      const q = this.settings.quality;
      this.world.setShadowQuality(q);
      if (q === 'ultra') {
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        this.bloomPass.enabled = true;
      } else if (q === 'high') {
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        this.bloomPass.enabled = false;
      } else {
        this.renderer.setPixelRatio(1);
        this.bloomPass.enabled = false;
      }
      this._onResize();
    }

    _onResize() {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      if (this.composer) this.composer.setSize(w, h);
    }

    _bindUIAndInputs() {
      // レジェンドカード選択
      document.querySelectorAll('.legend-select-card').forEach((btn) => {
        btn.addEventListener('click', () => {
          document.querySelectorAll('.legend-select-card').forEach((b) => b.classList.remove('selected'));
          btn.classList.add('selected');
          const id = btn.getAttribute('data-legend');
          this.settings.legend = id;
          this.player.legendSpec = LEGENDS[id];
        });
      });

      // モード選択
      document.querySelectorAll('.mode-card').forEach((btn) => {
        btn.addEventListener('click', () => {
          document.querySelectorAll('.mode-card').forEach((b) => b.classList.remove('selected'));
          btn.classList.add('selected');
          this.settings.mode = btn.getAttribute('data-mode');
        });
      });

      // 設定スライダー群
      const sensEl = document.getElementById('opt-sens');
      sensEl.addEventListener('input', () => {
        this.settings.sens = parseFloat(sensEl.value);
        document.getElementById('val-sens').textContent = this.settings.sens.toFixed(2);
      });

      const adsSensEl = document.getElementById('opt-ads-sens');
      adsSensEl.addEventListener('input', () => {
        this.settings.adsSens = parseFloat(adsSensEl.value);
        document.getElementById('val-ads-sens').textContent = this.settings.adsSens.toFixed(2);
      });

      const fovEl = document.getElementById('opt-fov');
      fovEl.addEventListener('input', () => {
        this.settings.baseFov = parseInt(fovEl.value, 10);
        document.getElementById('val-fov').textContent = `${this.settings.baseFov}°`;
      });

      const volEl = document.getElementById('opt-vol');
      volEl.addEventListener('input', () => {
        const pct = parseInt(volEl.value, 10);
        this.settings.volume = pct / 100;
        document.getElementById('val-vol').textContent = `${pct}%`;
        window.ApexAudio.setVolume(this.settings.volume);
      });

      const qualEl = document.getElementById('opt-quality');
      qualEl.addEventListener('change', () => {
        this.settings.quality = qualEl.value;
        this._applyQualitySetting();
      });

      // 出撃・再開・リザルトボタン
      document.getElementById('btn-deploy').addEventListener('click', () => {
        window.ApexAudio.init();
        window.ApexAudio.setVolume(this.settings.volume);
        this.startNewMatch();
        this._lockPointer();
      });

      document.getElementById('btn-resume').addEventListener('click', () => {
        window.ApexAudio.init();
        this._lockPointer();
      });

      document.getElementById('btn-play-again').addEventListener('click', () => {
        document.getElementById('result-overlay').classList.add('hidden');
        this.startNewMatch();
        this._lockPointer();
      });

      document.getElementById('btn-back-lobby').addEventListener('click', () => {
        document.getElementById('result-overlay').classList.add('hidden');
        this.matchActive = false;
        this.paused = true;
        this.hud.show(false);
        document.getElementById('btn-resume').classList.add('hidden');
        document.getElementById('btn-deploy').textContent = 'DEPLOY TO ARENA（出撃する）';
        document.getElementById('menu-overlay').classList.remove('hidden');
      });

      // Pointer Lock 状態変化
      document.addEventListener('pointerlockchange', () => {
        const locked = document.pointerLockElement === this.renderer.domElement;
        if (locked) {
          this.paused = false;
          document.getElementById('menu-overlay').classList.add('hidden');
          this.hud.show(true);
        } else {
          this.mouseDownL = false;
          this.mouseDownR = false;
          this.keys = {};
          window.ApexAudio.stopSlideSound();
          if (this.matchActive) {
            this.paused = true;
            document.getElementById('btn-resume').classList.remove('hidden');
            document.getElementById('btn-deploy').textContent = 'RESTART MATCH（最初から出撃）';
            document.getElementById('menu-overlay').classList.remove('hidden');
          }
        }
      });

      // マウス視点移動
      document.addEventListener('mousemove', (e) => {
        if (this.paused || !this.matchActive) return;
        const adsMult =
          1 - this.weapons.adsAlpha * (1 - this.settings.adsSens);
        const factor = 0.0021 * this.settings.sens * adsMult;
        const dx = e.movementX || 0;
        const dy = e.movementY || 0;

        this.yaw -= dx * factor;
        this.pitch = Math.max(-1.48, Math.min(1.48, this.pitch - dy * factor));
        this.weapons.addMouseSway(dx, dy);
      });

      // マウスボタン
      window.addEventListener('mousedown', (e) => {
        if (this.paused || !this.matchActive) return;
        if (e.button === 0) {
          this.mouseDownL = true;
          this.semiAutoLatched = false;
          if (this.weapons.chargingShield) {
            this._cancelShieldBattery();
          }
        } else if (e.button === 2) {
          this.mouseDownR = true;
        }
      });

      window.addEventListener('mouseup', (e) => {
        if (e.button === 0) {
          this.mouseDownL = false;
          this.semiAutoLatched = false;
        } else if (e.button === 2) {
          this.mouseDownR = false;
        }
      });

      window.addEventListener('contextmenu', (e) => e.preventDefault());

      // マウスホイール武器切替
      window.addEventListener('wheel', (e) => {
        if (this.paused || !this.matchActive) return;
        const dir = e.deltaY > 0 ? 1 : -1;
        const next = (this.weapons.currentIndex + dir + 3) % 3;
        this.weapons.switchWeapon(next, false);
      });

      // キーボード
      window.addEventListener('keydown', (e) => {
        if (this.paused || !this.matchActive) return;
        const code = e.code;
        if (this.keys[code]) return;
        this.keys[code] = true;

        if (code === 'Digit1') this.weapons.switchWeapon(0, false);
        else if (code === 'Digit2') this.weapons.switchWeapon(1, false);
        else if (code === 'Digit3') this.weapons.switchWeapon(2, false);
        else if (code === 'KeyR') this.weapons.startReload(this._getReloadSpeedMult());
        else if (code === 'KeyC' || code === 'ControlLeft' || code === 'ControlRight') {
          this._onCrouchOrSlidePressed();
        } else if (code === 'Space') {
          this._onJumpPressed();
        } else if (code === 'KeyE') {
          this._onInteractPressed();
        } else if (code === 'KeyQ') {
          this._activateTactical();
        } else if (code === 'KeyZ') {
          this._activateUltimate();
        } else if (code === 'Digit4') {
          this._startShieldBattery();
        } else if (code === 'KeyG') {
          this._throwArcStar();
        } else if (code === 'KeyV') {
          this.weapons.triggerMelee(this.enemies.enemies, (enemy, dmg, hs, pt) =>
            this._handleEnemyHit(enemy, dmg, hs, pt, 'MELEE')
          );
        }
      });

      window.addEventListener('keyup', (e) => {
        this.keys[e.code] = false;
        if (e.code === 'KeyC' || e.code === 'ControlLeft' || e.code === 'ControlRight') {
          this.crouching = false;
          if (this.sliding) this._endSlide();
        }
      });
    }

    _lockPointer() {
      try {
        this.renderer.domElement.requestPointerLock();
      } catch (_) {
        // ignore
      }
    }

    // 新規マッチ開始
    startNewMatch() {
      this.matchActive = true;
      this.matchTime = 0;
      this.stats = { kills: 0, damage: 0, headshots: 0 };
      this.hud.clearTransient();
      this.weapons.resetLoadout();
      this.world.resetSupplyBins();

      const p = this.player;
      p.legendSpec = LEGENDS[this.settings.legend];
      p.pos.set(0, 0.1, 29);
      p.vel.set(0, 0, 0);
      this.yaw = 0;
      this.pitch = 0;

      p.maxHp = 100;
      p.hp = 100;
      p.evoTier = this.settings.mode === 'range' ? 3 : 1;
      p.maxShield = EVO_MAX_SHIELD[p.evoTier];
      p.shield = p.maxShield;
      p.evoDamage = this.settings.mode === 'range' ? 350 : 0;
      p.nextEvoRemain = this.settings.mode === 'range' ? 300 : EVO_THRESHOLDS[1];

      p.batteries = this.settings.mode === 'range' ? 99 : 4;
      p.arcStars = this.settings.mode === 'range' ? 99 : 2;
      p.tacCooldown = 0;
      p.ultCharge = this.settings.mode === 'range' ? 100 : 30;
      p.phaseTimer = 0;
      p.stimTimer = 0;
      p.overdriveTimer = 0;
      p.hunterTimer = 0;

      this.sliding = false;
      this.crouching = false;
      this.ziplineState = null;
      this._setScreenFxOpacity('fx-phase', 0);
      this._setScreenFxOpacity('fx-stim', 0);
      this._setScreenFxOpacity('fx-scan', 0);
      this._setScreenFxOpacity('fx-ring-warn', 0);

      // リング＆敵スポーン設定
      this.world.ringCenter.set(0, 0);
      this.world.ringRadius = 86;
      this.world.ringTargetRadius = 86;
      this.round = 1;
      this.ringPhase = 'wait';
      this.ringPhaseTimer = 40;

      if (this.settings.mode === 'arena') {
        this.enemies.spawnArenaRoster(10);
        this.hud.announce('CHAMPION ARENA', 'ELIMINATE ALL HOSTILES TO BECOME CHAMPION', 3.2);
      } else {
        this.enemies.spawnFiringRangeTargets();
        this.hud.announce('FIRING RANGE', 'PRACTICE MOVEMENT, WEAPONS & ABILITIES', 3.0);
      }
    }

    _setScreenFxOpacity(id, val) {
      const el = document.getElementById(id);
      if (el) el.style.opacity = String(val);
    }

    _getSpeedMultiplier() {
      let m = 1.0;
      if (this.player.phaseTimer > 0) m += 0.3;
      if (this.player.stimTimer > 0) m += 0.4;
      if (this.player.overdriveTimer > 0) m += 0.25;
      if (this.player.hunterTimer > 0) m += 0.28;
      return m;
    }

    _getReloadSpeedMult() {
      return this.player.overdriveTimer > 0 ? 1.85 : 1.0;
    }

    // しゃがみ／スライディング開始
    _onCrouchOrSlidePressed() {
      if (this.ziplineState) {
        this.ziplineState = null;
        return;
      }
      this.crouching = true;
      const horizSpeed = Math.hypot(this.player.vel.x, this.player.vel.z);

      if (this.grounded && horizSpeed > 6.4 && this.slideCooldown <= 0 && !this.sliding) {
        this.sliding = true;
        this.slideTimer = 1.15;
        this.slideCooldown = 0.55;
        this.slideDir.set(this.player.vel.x, 0, this.player.vel.z).normalize();
        const boost = Math.max(horizSpeed * 1.25, 13.6 * this._getSpeedMultiplier());
        this.player.vel.x = this.slideDir.x * boost;
        this.player.vel.z = this.slideDir.z * boost;
        window.ApexAudio.startSlideSound();
      }
    }

    _endSlide() {
      this.sliding = false;
      window.ApexAudio.stopSlideSound();
    }

    // ジャンプ／スライドジャンプ／ジップラインジャンプ／ダブルジャンプ
    _onJumpPressed() {
      if (this.ziplineState) {
        // ジップラインスーパージャンプ離脱！
        this.ziplineState = null;
        this.player.vel.y = 10.6;
        return;
      }

      if (this.grounded) {
        this.grounded = false;
        this.player.vel.y = this.sliding ? 9.6 : 8.9;
        if (this.sliding) {
          // スライドジャンプ：水平ブーストを維持！
          this.player.vel.x *= 1.08;
          this.player.vel.z *= 1.08;
          this._endSlide();
        }
      } else if (this.doubleJumpReady) {
        // ジャンプパッド後の空中ダブルジャンプ！
        this.doubleJumpReady = false;
        this.player.vel.y = 10.8;
        const wish = this._getWishMoveDir();
        if (wish.lengthSq() > 0.01) {
          this.player.vel.x = wish.x * 12.5;
          this.player.vel.z = wish.z * 12.5;
        }
        window.ApexAudio.playJumpPad();
      }
    }

    // [E] サプライボックス開封 or ジップライン搭乗
    _onInteractPressed() {
      if (this.ziplineState) {
        this.ziplineState = null;
        return;
      }

      if (this.nearbySupplyBin && !this.nearbySupplyBin.opened) {
        const bin = this.nearbySupplyBin;
        bin.opened = true;
        window.ApexAudio.playSupplyBin();
        this.player.batteries += 2;
        this.player.arcStars += 1;
        this.weapons.refillAmmo();
        this._addEvoProgress(65);
        this.hud.announce('SUPPLY BIN LOOTED', '+2 BATTERIES  //  +1 ARC STAR  //  AMMO FULL', 2.0);
        return;
      }

      if (this.nearbyZipline) {
        const { line, t } = this.nearbyZipline;
        const camDir = new this.THREE.Vector3();
        this.camera.getWorldDirection(camDir);
        const lineDir = new this.THREE.Vector3().subVectors(line.end, line.start).normalize();
        const dirSign = camDir.dot(lineDir) >= 0 ? 1 : -1;
        this.ziplineState = { line, t, dirSign };
        this._endSlide();
        window.ApexAudio.playZiplineAttach();
      }
    }

    // [Q] レジェンド戦術アビリティ
    _activateTactical() {
      const p = this.player;
      if (p.tacCooldown > 0) return;
      const leg = p.legendSpec.id;
      p.tacCooldown = p.legendSpec.tacCd;

      if (leg === 'phantom') {
        // 虚空移動：3.2秒無敵＋高速移動
        p.phaseTimer = 3.2;
        this._cancelShieldBattery();
        this.weapons.cancelReload();
        this._setScreenFxOpacity('fx-phase', 1);
        window.ApexAudio.playAbility('phantom_q');
      } else if (leg === 'volt') {
        // スティム：HP12消費（最低1残る）で6秒間超高速移動
        p.hp = Math.max(1, p.hp - 12);
        p.stimTimer = 6.0;
        this._setScreenFxOpacity('fx-stim', 1);
        window.ApexAudio.playAbility('volt_q');
      } else if (leg === 'pulse') {
        // ソナースキャン：周囲65mの敵を4.5秒間壁越し可視化
        this.weapons.spawnScanWave(p.pos.clone().add(new this.THREE.Vector3(0, 1.2, 0)));
        const count = this.enemies.scanEnemiesInRange(p.pos, 65, 4.8);
        this._setScreenFxOpacity('fx-scan', 0.85);
        setTimeout(() => this._setScreenFxOpacity('fx-scan', 0), 420);
        window.ApexAudio.playAbility('pulse_q');
        this.hud.announce(
          count > 0 ? `${count} HOSTILES DETECTED` : 'NO HOSTILES IN RANGE',
          'SONAR PULSE COMPLETE',
          1.9
        );
      }
    }

    // [Z] アルティメットアビリティ
    _activateUltimate() {
      const p = this.player;
      if (p.ultCharge < 100) return;
      p.ultCharge = this.settings.mode === 'range' ? 100 : 0;
      window.ApexAudio.playAbility('ult');

      const leg = p.legendSpec.id;
      if (leg === 'phantom') {
        p.overdriveTimer = 12.0;
        this.hud.announce('PHASE OVERDRIVE', 'FAST RELOAD & AUTO SHIELD REGEN ACTIVE', 2.4);
      } else if (leg === 'volt') {
        const fwd = new this.THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
        const padPos = p.pos.clone().addScaledVector(fwd, 3.2);
        const ramp = this.world.sampleRamp(padPos.x, padPos.z, p.pos.y + 1);
        padPos.y = Math.max(0, ramp.y > -10 ? ramp.y : p.pos.y);
        this.world.addJumpPad(padPos);
        this.hud.announce('LAUNCH PAD DEPLOYED', 'STEP ON PAD FOR HIGH-ALTITUDE JUMP', 2.2);
      } else if (leg === 'pulse') {
        p.hunterTimer = 14.0;
        this._setScreenFxOpacity('fx-scan', 1);
        this.hud.announce('HUNTER VISION ACTIVE', 'ALL TARGETS HIGHLIGHTED // SPEED BOOST', 2.4);
      }
    }

    // [4] シールドバッテリー充電
    _startShieldBattery() {
      const p = this.player;
      if (this.weapons.chargingShield || p.phaseTimer > 0) return;
      if (p.batteries <= 0 || p.shield >= p.maxShield) return;

      this.weapons.cancelReload();
      this.weapons.chargingShield = true;
      p.batteryTimer = 0;
      p.batteryTickAcc = 0;
    }

    _cancelShieldBattery() {
      this.weapons.chargingShield = false;
      this.player.batteryTimer = 0;
    }

    // [G] アークスター投擲
    _throwArcStar() {
      const p = this.player;
      if (p.arcStars <= 0 || p.phaseTimer > 0) return;
      if (this.settings.mode !== 'range') p.arcStars -= 1;
      this._cancelShieldBattery();
      this.weapons.throwArcStar();
    }

    // EVOシールド進化処理
    _addEvoProgress(dmg) {
      const p = this.player;
      p.evoDamage += dmg;
      p.ultCharge = Math.min(100, p.ultCharge + dmg * 0.22);

      while (p.evoTier < 4 && p.evoDamage >= EVO_THRESHOLDS[p.evoTier]) {
        p.evoTier += 1;
        const oldMax = p.maxShield;
        p.maxShield = EVO_MAX_SHIELD[p.evoTier];
        p.shield = Math.min(p.maxShield, p.shield + (p.maxShield - oldMax));
        window.ApexAudio.playShieldCharged();
        const names = { 2: 'LEVEL 2 // BLUE ARMOR (75)', 3: 'LEVEL 3 // PURPLE ARMOR (100)', 4: 'MAX EVO // RED ARMOR (125)' };
        this.hud.announce('EVO SHIELD UPGRADED', names[p.evoTier], 2.5);
      }

      if (p.evoTier < 4) {
        p.nextEvoRemain = EVO_THRESHOLDS[p.evoTier] - p.evoDamage;
      } else {
        p.nextEvoRemain = 0;
      }
    }

    // 敵へのダメージ適用コールバック
    _handleEnemyHit(enemy, amount, isHeadshot, hitPoint, weaponName) {
      const preShieldTier = enemy.shield > 0 ? enemy.shieldTier : 0;
      const res = enemy.applyDamage(amount);
      const dealt = res.shieldDmg + res.fleshDmg;
      if (dealt <= 0) return;

      this.stats.damage += dealt;
      if (isHeadshot) this.stats.headshots += 1;
      this._addEvoProgress(dealt);

      window.ApexAudio.playHit({
        headshot: isHeadshot,
        shieldHit: preShieldTier > 0,
        cracked: res.cracked,
        killed: res.killed,
      });

      if (res.cracked) {
        this.weapons.spawnShieldBreakBurst(hitPoint, enemy.getShieldHex());
      }

      this.hud.spawnDamageNumber(hitPoint, dealt, {
        headshot: isHeadshot,
        shieldTier: preShieldTier,
        cracked: res.cracked,
      });

      if (res.killed) {
        this.stats.kills += 1;
        this.hud.showHitmarker('kill');
        this.hud.addKillFeed(weaponName || this.weapons.current.spec.name, enemy.name, isHeadshot);
        this.enemies.spawnDeathBox(enemy);

        // バトルロイヤルモードで全敵撃破なら CHAMPION 勝利画面！
        if (this.settings.mode === 'arena' && this.enemies.getAliveCount() === 0) {
          setTimeout(() => this._finishMatch(true), 900);
        }
      } else {
        this.hud.showHitmarker(isHeadshot ? 'headshot' : 'normal');
      }
    }

    // デスボックス回収（シールドスワップ）
    _handleLootDeathBox(boxTier) {
      const p = this.player;
      if (boxTier > p.evoTier) {
        p.evoTier = boxTier;
        p.maxShield = EVO_MAX_SHIELD[boxTier];
      }
      p.shield = p.maxShield;
      p.batteries += 1;
      this.weapons.refillAmmo();
      window.ApexAudio.playShieldCharged();
      this.hud.announce('SHIELD CORE SWAPPED', 'SHIELD RESTORED TO FULL + AMMO', 1.8);
    }

    // プレイヤー被弾処理
    _handlePlayerDamaged(amount, attackerPos) {
      const p = this.player;
      if (!this.matchActive || p.phaseTimer > 0) return;

      let rem = amount;
      let shieldBroken = false;
      if (p.shield > 0) {
        if (rem >= p.shield) {
          rem -= p.shield;
          p.shield = 0;
          shieldBroken = true;
        } else {
          p.shield -= rem;
          rem = 0;
        }
      }
      if (rem > 0) {
        p.hp = Math.max(0, p.hp - rem);
      }

      if (attackerPos) {
        this.hud.addDamageArc(attackerPos);
      }

      // 被弾スクリーンフラッシュ＆カメラパンチ
      if (shieldBroken) {
        window.ApexAudio.playHit({ shieldHit: true, cracked: true });
        this._setScreenFxOpacity('fx-shield-break', 0.95);
        setTimeout(() => this._setScreenFxOpacity('fx-shield-break', 0), 260);
      } else {
        this._setScreenFxOpacity('fx-damage', 0.72);
        setTimeout(() => this._setScreenFxOpacity('fx-damage', 0), 160);
      }
      this.pitch = Math.min(1.48, this.pitch + 0.012);

      if (p.hp <= 0) {
        if (this.settings.mode === 'range') {
          // 射撃訓練場では死なずに即リカバリー
          p.hp = 100;
          p.shield = p.maxShield;
          this.hud.announce('VITALS RESTORED', 'TRAINING AUTO-RECOVERY', 1.5);
        } else {
          this._finishMatch(false);
        }
      }
    }

    _finishMatch(isChampion) {
      if (!this.matchActive) return;
      this.matchActive = false;
      this.paused = true;
      window.ApexAudio.stopSlideSound();
      if (document.pointerLockElement) document.exitPointerLock();

      this.hud.show(false);
      document.getElementById('menu-overlay').classList.add('hidden');
      const resOverlay = document.getElementById('result-overlay');
      resOverlay.classList.remove('hidden');

      document.getElementById('result-icon').textContent = isChampion ? '★' : '✕';
      document.getElementById('result-eyebrow').textContent = isChampion
        ? 'VICTORY // SQUAD ELIMINATED ALL HOSTILES'
        : 'SQUAD ELIMINATED';
      document.getElementById('result-title').textContent = isChampion
        ? 'YOU ARE THE APEX CHAMPION'
        : 'ELIMINATED IN ACTION';

      document.getElementById('res-kills').textContent = String(this.stats.kills);
      document.getElementById('res-damage').textContent = String(this.stats.damage);
      document.getElementById('res-headshots').textContent = String(this.stats.headshots);

      const mins = String(Math.floor(this.matchTime / 60)).padStart(2, '0');
      const secs = String(Math.floor(this.matchTime % 60)).padStart(2, '0');
      document.getElementById('res-time').textContent = `${mins}:${secs}`;

      if (isChampion) {
        window.ApexAudio.playChampionFanfare();
      }
    }

    _getWishMoveDir() {
      const f = (this.keys['KeyW'] ? 1 : 0) - (this.keys['KeyS'] ? 1 : 0);
      const s = (this.keys['KeyD'] ? 1 : 0) - (this.keys['KeyA'] ? 1 : 0);
      const fwdX = -Math.sin(this.yaw);
      const fwdZ = -Math.cos(this.yaw);
      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);

      const v = new this.THREE.Vector3(fwdX * f + rightX * s, 0, fwdZ * f + rightZ * s);
      if (v.lengthSq() > 1e-4) v.normalize();
      return v;
    }

    // メインアップデート（物理・移動・リング・武器・AI・HUD）
    _updateGameplay(dt) {
      const p = this.player;
      this.matchTime += dt;

      // クールダウン・アビリティタイマー更新
      if (p.tacCooldown > 0) p.tacCooldown = Math.max(0, p.tacCooldown - dt);
      p.ultCharge = Math.min(100, p.ultCharge + dt * 1.15);
      if (this.slideCooldown > 0) this.slideCooldown -= dt;
      if (this.padCooldown > 0) this.padCooldown -= dt;

      if (p.phaseTimer > 0) {
        p.phaseTimer -= dt;
        if (p.phaseTimer <= 0) this._setScreenFxOpacity('fx-phase', 0);
      }
      if (p.stimTimer > 0) {
        p.stimTimer -= dt;
        if (p.stimTimer <= 0) this._setScreenFxOpacity('fx-stim', 0);
      } else if (p.hp < p.maxHp && p.legendSpec.id === 'volt') {
        // オクタン風パッシブ自然HP回復
        p.hp = Math.min(p.maxHp, p.hp + dt * 2.5);
      }
      if (p.overdriveTimer > 0) {
        p.overdriveTimer -= dt;
        p.shield = Math.min(p.maxShield, p.shield + dt * 8.5);
      }
      if (p.hunterTimer > 0) {
        p.hunterTimer -= dt;
        if (p.hunterTimer <= 0) this._setScreenFxOpacity('fx-scan', 0);
      }

      // シールドバッテリー進行
      if (this.weapons.chargingShield) {
        p.batteryTimer += dt;
        p.batteryTickAcc += dt;
        if (p.batteryTickAcc >= 0.35) {
          p.batteryTickAcc = 0;
          window.ApexAudio.playShieldChargeTick(p.batteryTimer / p.batteryDuration);
        }
        if (p.batteryTimer >= p.batteryDuration) {
          this.weapons.chargingShield = false;
          if (this.settings.mode !== 'range') p.batteries -= 1;
          p.shield = p.maxShield;
          window.ApexAudio.playShieldCharged();
        }
      }

      // ================================================================
      // ムーブメント物理（ジップライン / スライディング / スプリント / 壁登り）
      // ================================================================
      const forwardInput = (this.keys['KeyW'] ? 1 : 0) - (this.keys['KeyS'] ? 1 : 0);
      const strafeInput = (this.keys['KeyD'] ? 1 : 0) - (this.keys['KeyA'] ? 1 : 0);
      const wishDir = this._getWishMoveDir();

      const wantsSprint =
        Boolean(this.keys['ShiftLeft'] || this.keys['ShiftRight']) &&
        forwardInput > 0 &&
        !this.crouching &&
        this.weapons.adsAlpha < 0.25 &&
        !this.weapons.chargingShield;

      const speedMult = this._getSpeedMultiplier();

      if (this.ziplineState) {
        // ジップライン高速滑走
        const zs = this.ziplineState;
        const zipSpeed = 16.5;
        zs.t += (zs.dirSign * zipSpeed * dt) / zs.line.length;
        if (zs.t <= 0 || zs.t >= 1) {
          this.ziplineState = null;
          p.vel.y = 4.2;
        } else {
          const target = new this.THREE.Vector3().lerpVectors(zs.line.start, zs.line.end, zs.t);
          p.pos.set(target.x, target.y - 1.65, target.z);
          const lineVel = new this.THREE.Vector3()
            .subVectors(zs.line.end, zs.line.start)
            .normalize()
            .multiplyScalar(zs.dirSign * zipSpeed);
          p.vel.copy(lineVel);
          this.grounded = false;
        }
      } else {
        if (this.sliding) {
          this.slideTimer -= dt;
          // 摩擦減衰
          const friction = 0.42;
          p.vel.x -= p.vel.x * friction * dt;
          p.vel.z -= p.vel.z * friction * dt;
          // 左右微ステアリング
          p.vel.x += wishDir.x * 4.5 * dt;
          p.vel.z += wishDir.z * 4.5 * dt;

          const curSpd = Math.hypot(p.vel.x, p.vel.z);
          if (this.slideTimer <= 0 || curSpd < 3.6 || !this.grounded) {
            if (!this.grounded && curSpd >= 4.0) {
              // 崖から飛び出した場合は空中で維持し着地終了
            } else {
              this._endSlide();
            }
          }
        } else if (this.grounded) {
          // 地上移動（キビキビとしたApexレスポンス）
          let baseSpeed = 6.2;
          if (wantsSprint) baseSpeed = 9.3;
          else if (this.crouching) baseSpeed = 3.6;
          if (this.weapons.chargingShield) baseSpeed *= 0.62;
          else if (this.weapons.adsAlpha > 0.5) baseSpeed *= 0.72;

          const targetVx = wishDir.x * baseSpeed * speedMult;
          const targetVz = wishDir.z * baseSpeed * speedMult;
          const accel = 16.0;
          p.vel.x += (targetVx - p.vel.x) * Math.min(1, accel * dt);
          p.vel.z += (targetVz - p.vel.z) * Math.min(1, accel * dt);
        } else {
          // 空中制御（Air Strafe）
          const airAccel = 14.5;
          p.vel.x += wishDir.x * airAccel * dt;
          p.vel.z += wishDir.z * airAccel * dt;
          const maxAir = 15.5 * speedMult;
          const hs = Math.hypot(p.vel.x, p.vel.z);
          if (hs > maxAir) {
            p.vel.x = (p.vel.x / hs) * maxAir;
            p.vel.z = (p.vel.z / hs) * maxAir;
          }
        }

        // 重力
        p.vel.y -= 24.5 * dt;
        const preFallVy = p.vel.y;

        // 位置積分＆ワールド衝突解決
        p.pos.x += p.vel.x * dt;
        p.pos.z += p.vel.z * dt;
        p.pos.y += p.vel.y * dt;

        const playerHeight = this.sliding || this.crouching ? 1.1 : 1.78;
        const col = this.world.resolveCapsule(p.pos, p.vel, 0.44, playerHeight, 0.52);

        // 下り斜面でのスライディング加速！（Apexの坂道スライド快感）
        if (this.sliding && col.grounded && (col.slopeX !== 0 || col.slopeZ !== 0)) {
          p.vel.x += col.slopeX * 16.5 * dt;
          p.vel.z += col.slopeZ * 16.5 * dt;
          this.slideTimer = Math.min(1.5, this.slideTimer + dt * 0.65);
        }

        // ウォールクライム＆マントリング（壁に向かって空中で前進＋ジャンプ保持）
        if (
          !col.grounded &&
          col.hitWallNormal &&
          this.keys['Space'] &&
          forwardInput > 0 &&
          this.climbTimer < 1.25
        ) {
          this.climbing = true;
          this.climbTimer += dt;
          p.vel.y = 4.6;
          // 壁の天端付近に到達したら屋上へスッと乗り越える
          if (p.pos.y >= col.hitWallTopY - 0.55) {
            p.pos.y = col.hitWallTopY + 0.05;
            p.pos.x -= col.hitWallNormal.x * 0.35;
            p.pos.z -= col.hitWallNormal.z * 0.35;
            p.vel.y = 1.5;
          }
        } else {
          this.climbing = false;
        }

        // 着地衝撃検出
        if (col.grounded && !this.grounded) {
          if (preFallVy < -5.0) {
            this.weapons.addLandingImpact(-preFallVy);
            window.ApexAudio.playFootstep(true);
          }
          this.climbTimer = 0;
          this.doubleJumpReady = false;
        }
        this.grounded = col.grounded;

        // ジャンプパッド踏み判定
        if (this.padCooldown <= 0) {
          for (const pad of this.world.jumpPads) {
            if (p.pos.distanceTo(pad.pos) < pad.radius) {
              this.padCooldown = 0.35;
              this.grounded = false;
              this.doubleJumpReady = true;
              this._endSlide();
              p.vel.y = 15.6;
              if (wishDir.lengthSq() > 0.01) {
                p.vel.x = wishDir.x * 13.5;
                p.vel.z = wishDir.z * 13.5;
              } else {
                p.vel.x *= 1.35;
                p.vel.z *= 1.35;
              }
              window.ApexAudio.playJumpPad();
              break;
            }
          }
        }
      }

      // 足音ケイデンス
      const horizSpeed = Math.hypot(p.vel.x, p.vel.z);
      if (this.grounded && !this.sliding && horizSpeed > 1.8) {
        this.footstepAcc += dt * horizSpeed;
        if (this.footstepAcc >= 3.1) {
          this.footstepAcc = 0;
          window.ApexAudio.playFootstep(wantsSprint);
        }
      }

      // 視点高さ・スライディングロール角・動的FOV更新
      const targetEye = this.sliding ? 0.88 : this.crouching ? 1.05 : 1.65;
      this.eyeHeight += (targetEye - this.eyeHeight) * Math.min(1, dt * 14);
      this.camera.position.set(p.pos.x, p.pos.y + this.eyeHeight, p.pos.z);

      const targetRoll = this.sliding ? -0.065 : -strafeInput * 0.012;
      this.cameraRoll += (targetRoll - this.cameraRoll) * Math.min(1, dt * 10);
      this.camera.rotation.set(this.pitch, this.yaw, this.cameraRoll);

      let targetFov = this.settings.baseFov;
      if (this.weapons.adsAlpha > 0.01) {
        const adsFov = this.settings.baseFov * this.weapons.current.spec.adsFovMult;
        targetFov =
          this.settings.baseFov * (1 - this.weapons.adsAlpha) + adsFov * this.weapons.adsAlpha;
      } else if (this.sliding || p.stimTimer > 0 || p.phaseTimer > 0 || this.ziplineState) {
        targetFov = Math.min(116, this.settings.baseFov + 10);
      } else if (wantsSprint) {
        targetFov = Math.min(112, this.settings.baseFov + 5);
      }
      this.currentFov += (targetFov - this.currentFov) * Math.min(1, dt * 12);
      if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
        this.camera.fov = this.currentFov;
        this.camera.updateProjectionMatrix();
      }

      // インタラクト候補検索（サプライボックス＆ジップライン）
      this._scanInteractables();

      // 射撃トリガー処理
      const curSpec = this.weapons.current.spec;
      if (this.mouseDownL && p.phaseTimer <= 0) {
        if (curSpec.auto || !this.semiAutoLatched) {
          const res = this.weapons.tryFire({
            grounded: this.grounded,
            sliding: this.sliding,
            moveSpeed: horizSpeed,
            worldMeshes: this.world.raycastMeshes,
            enemies: this.enemies.enemies,
            reloadSpeedMult: this._getReloadSpeedMult(),
            recoilMult: p.hunterTimer > 0 ? 0.55 : 1.0,
            onEnemyHit: (enemy, dmg, hs, pt, wName) =>
              this._handleEnemyHit(enemy, dmg, hs, pt, wName),
          });
          if (res && res.fired) {
            this.semiAutoLatched = true;
            this.pitch = Math.min(1.48, this.pitch + res.recoilPitch);
            this.yaw += res.recoilYaw;
          }
        }
      }

      // リング収縮＆リング外ダメージ更新
      const ringTexts = this._updateRing(dt);

      // ワールド・武器・敵AI・HUD更新
      this.world.update(dt);
      this.weapons.update(dt, {
        wantsAds: this.mouseDownR,
        sprinting: wantsSprint,
        sliding: this.sliding,
        phasing: p.phaseTimer > 0,
        grounded: this.grounded,
        moveSpeed: horizSpeed,
        strafeInput,
        reloadSpeedMult: this._getReloadSpeedMult(),
        worldMeshes: this.world.raycastMeshes,
        enemies: this.enemies.enemies,
        onEnemyHit: (enemy, dmg, hs, pt, wName) =>
          this._handleEnemyHit(enemy, dmg, hs, pt, wName),
      });

      const camWorldPos = new this.THREE.Vector3();
      this.camera.getWorldPosition(camWorldPos);
      this.enemies.update(dt, {
        world: this.world,
        weapons: this.weapons,
        playerPos: p.pos,
        playerSpeed: horizSpeed,
        playerSliding: this.sliding,
        playerPhasing: p.phaseTimer > 0,
        hunterVisionActive: p.hunterTimer > 0,
        cameraWorldPos: camWorldPos,
        onPlayerDamaged: (dmg, srcPos) => this._handlePlayerDamaged(dmg, srcPos),
        onLootDeathBox: (tier) => this._handleLootDeathBox(tier),
      });

      this.hud.update(dt, {
        mode: this.settings.mode,
        camera: this.camera,
        world: this.world,
        player: p,
        weapons: this.weapons,
        enemies: this.enemies.enemies,
        aliveHostiles: this.enemies.getAliveCount(),
        stats: this.stats,
        yaw: this.yaw,
        playerSpeed: horizSpeed,
        grounded: this.grounded,
        sliding: this.sliding,
        stimActive: p.stimTimer > 0,
        phasing: p.phaseTimer > 0,
        ziplining: Boolean(this.ziplineState),
        hunterVisionActive: p.hunterTimer > 0,
        interactLabel: this.interactLabel,
        ringStatusText: ringTexts.label,
        ringTimerText: ringTexts.timer,
      });
    }

    _scanInteractables() {
      this.nearbySupplyBin = null;
      this.nearbyZipline = null;
      this.interactLabel = null;
      if (this.ziplineState) {
        this.interactLabel = 'ジップラインから降りる (SPACE で大ジャンプ)';
        return;
      }

      const pPos = this.player.pos.clone().add(new this.THREE.Vector3(0, 1.0, 0));

      // 未開封サプライボックス検索
      for (const bin of this.world.supplyBins) {
        if (!bin.opened && bin.pos.distanceTo(pPos) < 3.2) {
          this.nearbySupplyBin = bin;
          this.interactLabel = 'サプライボックスを開ける';
          return;
        }
      }

      // ジップラインケーブル最近接点検索
      const ab = new this.THREE.Vector3();
      const ap = new this.THREE.Vector3();
      for (const line of this.world.ziplines) {
        ab.subVectors(line.end, line.start);
        ap.subVectors(pPos, line.start);
        const t = Math.max(0.03, Math.min(0.97, ap.dot(ab) / ab.lengthSq()));
        const closest = line.start.clone().addScaledVector(ab, t);
        if (closest.distanceTo(pPos) < 2.95) {
          this.nearbyZipline = { line, t };
          this.interactLabel = 'ジップラインに乗る';
          return;
        }
      }
    }

    _updateRing(dt) {
      if (this.settings.mode === 'range') {
        this._setScreenFxOpacity('fx-ring-warn', 0);
        return { label: 'FIRING RANGE // NO RING', timer: '∞' };
      }

      this.ringPhaseTimer -= dt;
      if (this.ringPhase === 'wait') {
        if (this.ringPhaseTimer <= 0) {
          this.ringPhase = 'shrink';
          this.ringPhaseTimer = 25;
          const targets = [86, 58, 36, 18];
          this.world.ringTargetRadius = targets[Math.min(this.round, targets.length - 1)];
          this.hud.announce(`ROUND ${this.round} — RING CLOSING`, 'MOVE INSIDE SAFE ZONE', 2.4);
        }
      } else {
        const diff = this.world.ringRadius - this.world.ringTargetRadius;
        if (diff > 0.05 && this.ringPhaseTimer > 0) {
          this.world.ringRadius -= (diff / Math.max(0.5, this.ringPhaseTimer)) * dt;
        }
        if (this.ringPhaseTimer <= 0) {
          this.world.ringRadius = this.world.ringTargetRadius;
          this.round = Math.min(4, this.round + 1);
          this.ringPhase = 'wait';
          this.ringPhaseTimer = 32;
        }
      }

      // リング外ダメージ判定
      const dist = Math.hypot(
        this.player.pos.x - this.world.ringCenter.x,
        this.player.pos.z - this.world.ringCenter.y
      );
      if (dist > this.world.ringRadius) {
        this._setScreenFxOpacity('fx-ring-warn', 1);
        this.ringTickAcc += dt;
        if (this.ringTickAcc >= 0.75) {
          this.ringTickAcc = 0;
          if (this.player.phaseTimer <= 0) {
            this.player.hp = Math.max(0, this.player.hp - (3 + this.round * 2));
            if (this.player.hp <= 0) this._finishMatch(false);
          }
        }
      } else {
        this._setScreenFxOpacity('fx-ring-warn', 0);
        this.ringTickAcc = 0;
      }

      const sec = Math.max(0, Math.ceil(this.ringPhaseTimer));
      const mm = String(Math.floor(sec / 60)).padStart(2, '0');
      const ss = String(sec % 60).padStart(2, '0');
      const label =
        this.ringPhase === 'shrink'
          ? `ROUND ${this.round} — RING CLOSING!`
          : `ROUND ${this.round} — NEXT RING`;
      return { label, timer: `${mm}:${ss}` };
    }

    _startLoop() {
      let last = performance.now();
      const tick = (now) => {
        requestAnimationFrame(tick);
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;

        if (this.matchActive && !this.paused) {
          this._updateGameplay(dt);
        } else if (!this.matchActive) {
          // ロビー背景でのシネマティック空撮カメラ回転
          const t = now * 0.00018;
          this.camera.position.set(Math.cos(t) * 44, 18 + Math.sin(t * 2) * 3, Math.sin(t) * 44);
          this.camera.lookAt(0, 3.5, 0);
          this.weapons.viewRoot.visible = false;
          this.world.update(dt);
        }

        if (this.matchActive) {
          this.weapons.viewRoot.visible = true;
        }

        if (this.bloomPass && this.bloomPass.enabled) {
          this.composer.render();
        } else {
          this.renderer.render(this.scene, this.camera);
        }
      };
      requestAnimationFrame(tick);
    }
  }

  function boot() {
    if (window.__apexGameStarted) return;
    if (!window.THREE || !window.THREE_POST) return;
    window.__apexGameStarted = true;
    window.apexGame = new ApexFrontierGame();
  }

  if (window.THREE && window.THREE_POST) {
    boot();
  } else {
    window.addEventListener('three-ready', boot);
  }
})();
