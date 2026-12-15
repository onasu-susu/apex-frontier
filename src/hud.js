// ============================================================================
// APEX FRONTIER — Combat HUD, Minimap Radar, Floating Damage & Speedlines
// ============================================================================
(function () {
  'use strict';

  const COMPASS_LABELS = [
    { deg: 0, text: 'N', cardinal: true },
    { deg: 45, text: 'NE', cardinal: false },
    { deg: 90, text: 'E', cardinal: true },
    { deg: 135, text: 'SE', cardinal: false },
    { deg: 180, text: 'S', cardinal: true },
    { deg: 225, text: 'SW', cardinal: false },
    { deg: 270, text: 'W', cardinal: true },
    { deg: 315, text: 'NW', cardinal: false },
  ];

  class ApexHud {
    constructor(THREE) {
      this.THREE = THREE;
      this.hudEl = document.getElementById('hud');
      this.dmgLayer = document.getElementById('damage-numbers');
      this.markerLayer = document.getElementById('world-markers');
      this.killfeedEl = document.getElementById('killfeed');
      this.compassTrack = document.getElementById('compass-track');
      this.compassDeg = document.getElementById('compass-deg');

      this.minimapCanvas = document.getElementById('minimap-canvas');
      this.minimapCtx = this.minimapCanvas.getContext('2d');

      this.speedCanvas = document.getElementById('fx-speedlines');
      this.speedCtx = this.speedCanvas.getContext('2d');
      this._resizeSpeedCanvas();
      window.addEventListener('resize', () => this._resizeSpeedCanvas());

      this.floatingNumbers = [];
      this.damageArcs = [];
      this.hitmarkerTimer = 0;
      this.announceTimer = 0;
      this.lastShieldTier = -1;
      this.lastShieldMax = -1;
    }

    _resizeSpeedCanvas() {
      this.speedCanvas.width = window.innerWidth;
      this.speedCanvas.height = window.innerHeight;
    }

    show(visible) {
      this.hudEl.classList.toggle('hidden', !visible);
    }

    clearTransient() {
      this.dmgLayer.innerHTML = '';
      this.markerLayer.innerHTML = '';
      this.killfeedEl.innerHTML = '';
      this.floatingNumbers = [];
      this.damageArcs = [];
      document.getElementById('damage-arc-container').innerHTML = '';
    }

    // 3Dヒット位置からApex風フローティングダメージ数字を生成
    spawnDamageNumber(worldPos, amount, opts) {
      const el = document.createElement('div');
      let cls = 'dmg-float ';
      if (opts.headshot) cls += 'headshot';
      else if (opts.shieldTier > 0) cls += `shield-${opts.shieldTier}`;
      else cls += 'flesh';
      if (opts.cracked) cls += ' cracked';

      el.className = cls;
      el.textContent = opts.cracked ? `${amount} ✦` : String(amount);
      this.dmgLayer.appendChild(el);

      this.floatingNumbers.push({
        el,
        worldPos: worldPos.clone(),
        offsetX: (Math.random() - 0.5) * 34,
        offsetY: -8 - Math.random() * 14,
        vy: -42,
        life: 0.85,
        maxLife: 0.85,
      });
    }

    showHitmarker(type) {
      const hm = document.getElementById('hitmarker');
      hm.classList.remove('hidden', 'headshot', 'kill');
      if (type === 'kill') hm.classList.add('kill');
      else if (type === 'headshot') hm.classList.add('headshot');
      this.hitmarkerTimer = type === 'kill' ? 0.28 : 0.14;
    }

    addDamageArc(attackerWorldPos) {
      const container = document.getElementById('damage-arc-container');
      const el = document.createElement('div');
      el.className = 'damage-arc';
      container.appendChild(el);
      this.damageArcs.push({
        el,
        sourcePos: attackerWorldPos.clone(),
        life: 0.9,
      });
    }

    addKillFeed(weaponName, victimName, isHeadshot) {
      const item = document.createElement('div');
      item.className = 'kf-item';
      item.innerHTML = `<span class="kf-you">YOU</span><span class="kf-weapon">[${weaponName}${
        isHeadshot ? ' ★HS' : ''
      }]</span><span class="kf-victim">${victimName}</span>`;
      this.killfeedEl.prepend(item);

      setTimeout(() => {
        if (item.parentNode) item.parentNode.removeChild(item);
      }, 4500);
    }

    announce(title, subtitle, duration) {
      const box = document.getElementById('center-announcement');
      document.getElementById('ann-title').textContent = title;
      document.getElementById('ann-sub').textContent = subtitle || '';
      box.classList.remove('hidden');
      this.announceTimer = duration || 2.8;
    }

    update(dt, state) {
      // ヒットマーカー消去
      if (this.hitmarkerTimer > 0) {
        this.hitmarkerTimer -= dt;
        if (this.hitmarkerTimer <= 0) {
          document.getElementById('hitmarker').classList.add('hidden');
        }
      }

      // アナウンスバナー消去
      if (this.announceTimer > 0) {
        this.announceTimer -= dt;
        if (this.announceTimer <= 0) {
          document.getElementById('center-announcement').classList.add('hidden');
        }
      }

      this._updateVitals(state);
      this._updateAbilitiesAndWeapon(state);
      this._updateCrosshair(state);
      this._updateCompass(state);
      this._updateMinimap(state);
      this._updateFloatingNumbersAndScanMarkers(dt, state);
      this._updateDamageArcs(dt, state);
      this._updateSpeedlines(state);
    }

    _updateVitals(state) {
      const p = state.player;
      // EVOシールドセグメント再構築（最大値やティア変化時）
      const segWrap = document.getElementById('shield-segments');
      const segCount = Math.round(p.maxShield / 25);
      if (this.lastShieldMax !== p.maxShield || this.lastShieldTier !== p.evoTier) {
        this.lastShieldMax = p.maxShield;
        this.lastShieldTier = p.evoTier;
        segWrap.innerHTML = '';
        for (let i = 0; i < segCount; i++) {
          const seg = document.createElement('div');
          seg.className = 'shield-seg';
          const fill = document.createElement('div');
          fill.className = `shield-seg-fill tier-${p.evoTier}`;
          seg.appendChild(fill);
          segWrap.appendChild(seg);
        }
      }

      const fills = segWrap.querySelectorAll('.shield-seg-fill');
      fills.forEach((fill, idx) => {
        const segMin = idx * 25;
        const pct = Math.max(0, Math.min(1, (p.shield - segMin) / 25)) * 100;
        fill.style.width = `${pct}%`;
      });

      const tierNames = {
        1: 'EVO SHIELD LV.1',
        2: 'EVO SHIELD LV.2',
        3: 'EVO SHIELD LV.3',
        4: 'MAX EVO // RED',
      };
      const tierEl = document.getElementById('evo-tier-label');
      tierEl.textContent = tierNames[p.evoTier];
      tierEl.className = `tier-${p.evoTier}`;

      const nextEl = document.getElementById('evo-next-label');
      nextEl.textContent =
        p.evoTier >= 4 ? 'MAX LEVEL' : `NEXT EVO: ${Math.max(0, Math.ceil(p.nextEvoRemain))} DMG`;

      // HP
      const hpFill = document.getElementById('hp-bar-fill');
      const hpPct = Math.max(0, Math.min(100, (p.hp / p.maxHp) * 100));
      hpFill.style.width = `${hpPct}%`;
      hpFill.classList.toggle('low', p.hp <= 35);
      document.getElementById('hp-num').textContent = String(Math.ceil(p.hp));
    }

    _updateAbilitiesAndWeapon(state) {
      const p = state.player;
      const wSys = state.weapons;
      const curW = wSys.current;

      document.getElementById('hud-legend-icon').textContent = p.legendSpec.icon;
      document.getElementById('hud-legend-name').textContent = p.legendSpec.name;
      document.getElementById('tac-icon').textContent = p.legendSpec.tacIcon;
      document.getElementById('tac-name').textContent = p.legendSpec.tacName;
      document.getElementById('ult-icon').textContent = p.legendSpec.ultIcon;
      document.getElementById('ult-name').textContent = p.legendSpec.ultName;

      document.getElementById('heal-count').textContent = String(p.batteries);
      document.getElementById('nade-count').textContent = String(p.arcStars);

      // 戦術クールダウン
      const tacOverlay = document.getElementById('tac-cd-overlay');
      const tacText = document.getElementById('tac-cd-text');
      const tacSlot = document.getElementById('slot-tactical');
      if (p.tacCooldown > 0) {
        const ratio = Math.min(1, p.tacCooldown / p.legendSpec.tacCd);
        tacOverlay.style.height = `${ratio * 100}%`;
        tacText.textContent = `${Math.ceil(p.tacCooldown)}s`;
        tacText.classList.remove('hidden');
        tacSlot.classList.remove('ready');
      } else {
        tacOverlay.style.height = '0%';
        tacText.classList.add('hidden');
        tacSlot.classList.add('ready');
      }

      // アルティメットゲージ
      const ultPct = Math.floor(p.ultCharge);
      document.getElementById('ult-fill').style.height = `${ultPct}%`;
      document.getElementById('ult-pct').textContent = ultPct >= 100 ? 'READY' : `${ultPct}%`;
      document.getElementById('slot-ultimate').classList.toggle('ready', ultPct >= 100);

      // シールドバッテリー使用プログレスサークル
      const ap = document.getElementById('action-progress');
      if (wSys.chargingShield) {
        ap.classList.remove('hidden');
        const remain = Math.max(0, p.batteryDuration - p.batteryTimer);
        const progress = Math.min(1, p.batteryTimer / p.batteryDuration);
        document.getElementById('ap-time').textContent = `${remain.toFixed(1)}s`;
        document.getElementById('ap-circle').style.strokeDashoffset = String(207 * (1 - progress));
      } else {
        ap.classList.add('hidden');
      }

      // インタラクトプロンプト
      const ip = document.getElementById('interact-prompt');
      if (state.interactLabel) {
        ip.classList.remove('hidden');
        document.getElementById('interact-text').textContent = state.interactLabel;
      } else {
        ip.classList.add('hidden');
      }

      // 武器タブ＆残弾表示
      for (let i = 0; i < 3; i++) {
        document.getElementById(`wtab-${i}`).classList.toggle('active', i === wSys.currentIndex);
      }
      document.getElementById('weapon-type-tag').textContent = wSys.reloading
        ? 'RELOADING...'
        : curW.spec.tag;
      document.getElementById('weapon-title').textContent = curW.spec.name;
      const magEl = document.getElementById('ammo-mag');
      magEl.textContent = String(curW.mag);
      magEl.classList.toggle('low', curW.mag <= Math.ceil(curW.spec.magSize * 0.25));
      document.getElementById('ammo-res').textContent = String(curW.reserve);

      // マッチ統計＆リングタイマー
      document.getElementById('stat-alive').textContent = String(state.aliveHostiles);
      document.getElementById('stat-kills').textContent = String(state.stats.kills);
      document.getElementById('stat-damage').textContent = String(state.stats.damage);
      document.getElementById('ring-label').textContent = state.ringStatusText;
      document.getElementById('ring-timer').textContent = state.ringTimerText;
      document.getElementById('mode-indicator').textContent =
        state.mode === 'arena' ? 'APEX ARENA // BATTLE ROYALE' : 'FIRING RANGE // FREE TRAINING';
    }

    _updateCrosshair(state) {
      const wSys = state.weapons;
      const ch = document.getElementById('crosshair');
      // ADS中は3D実体ホロサイトを使うため2Dクロスヘアを滑らかにフェードアウト！
      ch.style.opacity = String(Math.max(0, 1 - wSys.adsAlpha * 1.45));

      const spec = wSys.current.spec;
      const moveExpand = Math.min(14, state.playerSpeed * 0.9) + (state.grounded ? 0 : 10);
      const gap = 7 + moveExpand;

      const top = ch.querySelector('.ch-top');
      const bottom = ch.querySelector('.ch-bottom');
      const left = ch.querySelector('.ch-left');
      const right = ch.querySelector('.ch-right');

      top.style.top = `${-gap - 8}px`;
      bottom.style.top = `${gap}px`;
      left.style.left = `${-gap - 8}px`;
      right.style.left = `${gap}px`;

      const sgRing = document.getElementById('ch-shotgun-ring');
      const chokeRing = document.getElementById('ch-choke-ring');
      const isSg = spec.id === 'peacebreaker';
      sgRing.classList.toggle('hidden', !isSg);
      top.classList.toggle('hidden', isSg);
      bottom.classList.toggle('hidden', isSg);
      left.classList.toggle('hidden', isSg);
      right.classList.toggle('hidden', isSg);

      if (isSg && wSys.chokeCharge > 0.05) {
        chokeRing.classList.remove('hidden');
        chokeRing.style.opacity = String(0.85);
        const sz = 52 - wSys.chokeCharge * 32;
        chokeRing.style.width = `${sz}px`;
        chokeRing.style.height = `${sz}px`;
      } else {
        chokeRing.classList.add('hidden');
      }
    }

    _updateCompass(state) {
      // カメラのヨー角から方位角（北=-Z を 0°、東=+X を 90°）を計算
      let heading = ((-state.yaw * 180) / Math.PI) % 360;
      if (heading < 0) heading += 360;

      const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
      const dirName = dirs[Math.round(heading / 45) % 8];
      this.compassDeg.textContent = `${Math.round(heading)}° ${dirName}`;

      this.compassTrack.innerHTML = '';
      const width = 400;
      const fovDeg = 110;

      for (const item of COMPASS_LABELS) {
        let diff = item.deg - heading;
        if (diff > 180) diff -= 360;
        if (diff < -180) diff += 360;
        if (Math.abs(diff) <= fovDeg * 0.5) {
          const x = (diff / fovDeg + 0.5) * width;
          const span = document.createElement('span');
          span.className = `compass-mark ${item.cardinal ? 'cardinal' : ''}`;
          span.style.left = `${x}px`;
          span.textContent = item.text;
          this.compassTrack.appendChild(span);
        }
      }

      // 発砲中の敵の方位ピン表示
      for (const e of state.enemies) {
        if (e.dead || (e.lastFiredAgo > 2.2 && e.scannedTimer <= 0)) continue;
        const dx = e.pos.x - state.player.pos.x;
        const dz = e.pos.z - state.player.pos.z;
        let eDeg = (Math.atan2(dx, -dz) * 180) / Math.PI;
        if (eDeg < 0) eDeg += 360;
        let diff = eDeg - heading;
        if (diff > 180) diff -= 360;
        if (diff < -180) diff += 360;
        if (Math.abs(diff) <= fovDeg * 0.5) {
          const x = (diff / fovDeg + 0.5) * width;
          const ping = document.createElement('span');
          ping.className = 'compass-ping';
          ping.style.left = `${x}px`;
          this.compassTrack.appendChild(ping);
        }
      }
    }

    _updateMinimap(state) {
      const ctx = this.minimapCtx;
      const w = this.minimapCanvas.width;
      const h = this.minimapCanvas.height;
      const cx = w * 0.5;
      const cy = h * 0.5;
      const scale = 1.35; // 1m = 1.35px

      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#070b14';
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.translate(cx, cy);
      // プレイヤーの向いている方向が常にミニマップの上になる回転レーダー
      ctx.rotate(state.yaw);

      const px = state.player.pos.x;
      const pz = state.player.pos.z;

      // 建物シルエット
      for (const r of state.world.minimapRects) {
        ctx.fillStyle = r.color;
        ctx.fillRect((r.x - px) * scale, (r.z - pz) * scale, r.w * scale, r.d * scale);
      }

      // ジップライン
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.65)';
      ctx.lineWidth = 1.4;
      for (const z of state.world.ziplines) {
        ctx.beginPath();
        ctx.moveTo((z.start.x - px) * scale, (z.start.z - pz) * scale);
        ctx.lineTo((z.end.x - px) * scale, (z.end.z - pz) * scale);
        ctx.stroke();
      }

      // ジャンプパッド
      ctx.fillStyle = '#22c55e';
      for (const pad of state.world.jumpPads) {
        ctx.beginPath();
        ctx.arc((pad.pos.x - px) * scale, (pad.pos.z - pz) * scale, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }

      // 未開封サプライボックス
      ctx.fillStyle = '#22d3ee';
      for (const bin of state.world.supplyBins) {
        if (bin.opened) continue;
        ctx.fillRect((bin.pos.x - px) * scale - 1.8, (bin.pos.z - pz) * scale - 1.8, 3.6, 3.6);
      }

      // 収縮リング境界
      ctx.strokeStyle = '#ff5520';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(
        (state.world.ringCenter.x - px) * scale,
        (state.world.ringCenter.y - pz) * scale,
        state.world.ringRadius * scale,
        0,
        Math.PI * 2
      );
      ctx.stroke();

      // 発砲中・スキャン中・ダミーの敵ドット
      for (const e of state.enemies) {
        if (e.dead) continue;
        const visible =
          e.role === 'dummy' ||
          e.lastFiredAgo < 2.8 ||
          e.scannedTimer > 0 ||
          state.hunterVisionActive;
        if (!visible) continue;
        ctx.fillStyle = e.scannedTimer > 0 ? '#ff7b1c' : '#ef4444';
        ctx.beginPath();
        ctx.arc((e.pos.x - px) * scale, (e.pos.z - pz) * scale, 3.3, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();

      // 中央の自分矢印＋視野コーン
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, 46, -Math.PI * 0.72, -Math.PI * 0.28);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(cx, cy - 5);
      ctx.lineTo(cx + 4, cy + 4);
      ctx.lineTo(cx, cy + 2);
      ctx.lineTo(cx - 4, cy + 4);
      ctx.closePath();
      ctx.fill();
    }

    _updateFloatingNumbersAndScanMarkers(dt, state) {
      const cam = state.camera;
      const w = window.innerWidth;
      const h = window.innerHeight;
      const proj = new this.THREE.Vector3();

      for (let i = this.floatingNumbers.length - 1; i >= 0; i--) {
        const fn = this.floatingNumbers[i];
        fn.life -= dt;
        fn.offsetY += fn.vy * dt;
        fn.vy *= 0.92;

        if (fn.life <= 0) {
          if (fn.el.parentNode) fn.el.parentNode.removeChild(fn.el);
          this.floatingNumbers.splice(i, 1);
          continue;
        }

        proj.copy(fn.worldPos).project(cam);
        if (proj.z > 1) {
          fn.el.style.display = 'none';
        } else {
          fn.el.style.display = 'block';
          const sx = (proj.x * 0.5 + 0.5) * w + fn.offsetX;
          const sy = (-proj.y * 0.5 + 0.5) * h + fn.offsetY;
          fn.el.style.left = `${sx}px`;
          fn.el.style.top = `${sy}px`;
          fn.el.style.opacity = String(Math.min(1, fn.life / (fn.maxLife * 0.35)));
        }
      }

      // スキャン中の敵への壁越しダイヤモンドマーカー
      this.markerLayer.innerHTML = '';
      for (const e of state.enemies) {
        if (e.dead || (e.scannedTimer <= 0 && !state.hunterVisionActive)) continue;
        proj.copy(e.pos).add(new this.THREE.Vector3(0, 1.15, 0)).project(cam);
        if (proj.z > 1) continue;
        const sx = (proj.x * 0.5 + 0.5) * w;
        const sy = (-proj.y * 0.5 + 0.5) * h;
        const d = Math.round(e.pos.distanceTo(state.player.pos));

        const diamond = document.createElement('div');
        diamond.className = 'scan-diamond';
        diamond.style.left = `${sx}px`;
        diamond.style.top = `${sy}px`;

        const lbl = document.createElement('div');
        lbl.className = 'scan-diamond-label';
        lbl.style.left = `${sx}px`;
        lbl.style.top = `${sy}px`;
        lbl.textContent = `${d}m | ${e.hp + e.shield}HP`;

        this.markerLayer.appendChild(diamond);
        this.markerLayer.appendChild(lbl);
      }
    }

    _updateDamageArcs(dt, state) {
      for (let i = this.damageArcs.length - 1; i >= 0; i--) {
        const arc = this.damageArcs[i];
        arc.life -= dt;
        if (arc.life <= 0) {
          if (arc.el.parentNode) arc.el.parentNode.removeChild(arc.el);
          this.damageArcs.splice(i, 1);
          continue;
        }
        const dx = arc.sourcePos.x - state.player.pos.x;
        const dz = arc.sourcePos.z - state.player.pos.z;
        const worldAngle = Math.atan2(dx, -dz);
        const relAngle = worldAngle + state.yaw;
        arc.el.style.transform = `rotate(${relAngle}rad)`;
        arc.el.style.opacity = String(Math.min(1, arc.life * 1.4));
      }
    }

    _updateSpeedlines(state) {
      const ctx = this.speedCtx;
      const w = this.speedCanvas.width;
      const h = this.speedCanvas.height;
      ctx.clearRect(0, 0, w, h);

      const intensity =
        state.sliding || state.stimActive || state.phasing || state.ziplining
          ? Math.min(1, (state.playerSpeed - 7.5) / 8.5 + 0.35)
          : 0;
      if (intensity <= 0.05) return;

      const cx = w * 0.5;
      const cy = h * 0.5;
      const maxR = Math.hypot(cx, cy);
      ctx.strokeStyle = state.stimActive
        ? `rgba(52, 211, 153, ${0.26 * intensity})`
        : state.phasing
        ? `rgba(192, 132, 252, ${0.32 * intensity})`
        : `rgba(248, 250, 252, ${0.22 * intensity})`;
      ctx.lineWidth = 1.6;

      const t = performance.now() * 0.02;
      for (let i = 0; i < 34; i++) {
        const ang = (i / 34) * Math.PI * 2 + Math.sin(i * 13.7) * 0.08;
        const phase = ((t + i * 7.3) % 10) / 10;
        const r1 = maxR * (0.48 + phase * 0.34);
        const r2 = r1 + maxR * 0.16 * intensity;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
        ctx.lineTo(cx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2);
        ctx.stroke();
      }
    }
  }

  window.ApexHud = ApexHud;
})();
