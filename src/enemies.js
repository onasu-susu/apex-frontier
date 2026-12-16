// ============================================================================
// APEX FRONTIER — Tactical Legend AI Squads, Hitboxes & Sculpted Death Boxes v2
// ============================================================================
(function () {
  'use strict';

  const SHIELD_COLORS = {
    1: 0xe2e8f0,
    2: 0x38bdf8,
    3: 0xc084fc,
    4: 0xfb7185,
  };

  const SHIELD_MAX_BY_TIER = {
    1: 50,
    2: 75,
    3: 100,
    4: 125,
  };

  const BOT_NAMES = [
    'WRAITH_ZERO',
    'APEX_PREDATOR',
    'VALKYRIE_9',
    'PATH_FINDER',
    'HORIZON_X',
    'OCTANE_RUSH',
    'BLOOD_FANG',
    'ASH_BLADE',
    'REV_SHADOW',
    'BANG_SMOKE',
    'MIRAGE_DECOY',
    'SEER_PULSE',
  ];

  class TacticalBot {
    constructor(THREE, scene, opts) {
      this.THREE = THREE;
      this.scene = scene;
      this.name = opts.name || 'SPECTRE';
      this.role = opts.role || 'rifleman';
      this.shieldTier = opts.shieldTier || 2;
      this.maxShield = SHIELD_MAX_BY_TIER[this.shieldTier];
      this.shield = this.maxShield;
      this.maxHp = 100;
      this.hp = 100;
      this.dead = false;

      this.pos = opts.pos.clone();
      this.vel = new THREE.Vector3();
      this.yaw = Math.random() * Math.PI * 2;
      this.grounded = false;

      this.state = 'patrol';
      this.strafeDir = Math.random() < 0.5 ? 1 : -1;
      this.strafeTimer = 0.8 + Math.random() * 1.1;
      this.burstRemaining = 0;
      this.fireTimer = 0.6 + Math.random() * 0.8;
      this.coverTarget = null;
      this.healTimer = 0;
      this.alertTimer = 0;
      this.lastFiredAgo = 99;
      this.scannedTimer = 0;
      this.hitFlashTimer = 0;
      this.walkCycle = Math.random() * 6.28;
      this.respawnInfo = opts.respawnInfo || null;

      this._buildLegendMesh();
    }

    getShieldHex() {
      return SHIELD_COLORS[this.shieldTier] || 0x38bdf8;
    }

    _buildLegendMesh() {
      const THREE = this.THREE;
      // Nano Banana 三面図準拠の高精細レジェンド3Dメッシュを構築
      const built = window.ApexModels.buildTacticalLegendModel(THREE, {
        role: this.role,
        shieldHex: this.getShieldHex(),
      });

      this.root = built.root;
      this.root.position.copy(this.pos);
      this.headGroup = built.headGroup;
      this.armGroup = built.armGroup;
      this.legL = built.legL;
      this.legR = built.legR;
      this.armorMat = built.armorMat;
      this.visorMat = built.visorMat;

      // 頭上ミニHP＆シールドバー
      const barBg = new THREE.Mesh(
        new THREE.PlaneGeometry(0.76, 0.09),
        new THREE.MeshBasicMaterial({ color: 0x090d16, side: THREE.DoubleSide })
      );
      barBg.position.set(0, 2.02, 0);
      this.hpPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(0.72, 0.032),
        new THREE.MeshBasicMaterial({ color: 0xf87171, side: THREE.DoubleSide })
      );
      this.hpPlane.position.set(0, 1.998, 0.004);

      this.shieldPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(0.72, 0.032),
        new THREE.MeshBasicMaterial({ color: this.getShieldHex(), side: THREE.DoubleSide })
      );
      this.shieldPlane.position.set(0, 2.04, 0.004);

      this.barGroup = new THREE.Group();
      this.barGroup.add(barBg, this.hpPlane, this.shieldPlane);
      this.root.add(this.barGroup);

      // レイキャスト専用ヒットボックス（ヘッド＆ボディ）
      const hitMat = new THREE.MeshBasicMaterial({ visible: false });
      this.headHitbox = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.38), hitMat);
      this.headHitbox.position.set(0, 1.64, 0.02);
      this.headHitbox.userData = { enemy: this, isHead: true };
      this.root.add(this.headHitbox);

      this.bodyHitbox = new THREE.Mesh(new THREE.BoxGeometry(0.64, 1.42, 0.46), hitMat);
      this.bodyHitbox.position.set(0, 0.74, 0);
      this.bodyHitbox.userData = { enemy: this, isHead: false };
      this.root.add(this.bodyHitbox);

      this.scene.add(this.root);
    }

    applyDamage(amount) {
      if (this.dead) return { shieldDmg: 0, fleshDmg: 0, cracked: false, killed: false };

      this.alertTimer = 8.0;
      this.hitFlashTimer = 0.11;

      let remaining = amount;
      let shieldDmg = 0;
      let fleshDmg = 0;
      let cracked = false;

      if (this.shield > 0) {
        if (remaining >= this.shield) {
          shieldDmg = this.shield;
          remaining -= this.shield;
          this.shield = 0;
          cracked = true;
        } else {
          shieldDmg = remaining;
          this.shield -= remaining;
          remaining = 0;
        }
      }

      if (remaining > 0) {
        fleshDmg = Math.min(this.hp, remaining);
        this.hp -= fleshDmg;
      }

      if (cracked && this.role !== 'dummy' && this.hp > 0) {
        this.state = 'cover';
        this.healTimer = 2.6;
      }

      if (this.hp <= 0) {
        this.hp = 0;
        this.dead = true;
        this.scene.remove(this.root);
        return { shieldDmg, fleshDmg, cracked, killed: true };
      }

      return { shieldDmg, fleshDmg, cracked, killed: false };
    }

    update(dt, ctx) {
      if (this.dead) return;
      const THREE = this.THREE;

      this.lastFiredAgo += dt;
      if (this.alertTimer > 0) this.alertTimer -= dt;
      if (this.scannedTimer > 0) this.scannedTimer -= dt;

      if (this.hitFlashTimer > 0) {
        this.hitFlashTimer -= dt;
        this.armorMat.emissive.setHex(this.shield > 0 ? this.getShieldHex() : 0xff3b30);
        this.armorMat.emissiveIntensity = 0.9;
      } else if (this.scannedTimer > 0 || ctx.hunterVisionActive) {
        this.armorMat.emissive.setHex(0xff5510);
        this.armorMat.emissiveIntensity = 0.7;
      } else {
        this.armorMat.emissive.setHex(0x000000);
        this.armorMat.emissiveIntensity = 0;
      }

      const toPlayer = new THREE.Vector3().subVectors(ctx.playerPos, this.pos);
      const horizToPlayer = new THREE.Vector3(toPlayer.x, 0, toPlayer.z);
      const dist = horizToPlayer.length();

      const eyeFrom = this.pos.clone().add(new THREE.Vector3(0, 1.6, 0));
      const eyeTo = ctx.playerPos.clone().add(new THREE.Vector3(0, 1.35, 0));
      const canSeePlayer =
        !ctx.playerPhasing && dist < 78 && ctx.world.hasLineOfSight(eyeFrom, eyeTo);

      if (canSeePlayer) {
        this.alertTimer = 6.0;
        if (this.state === 'patrol') this.state = 'engage';
      }

      let moveX = 0;
      let moveZ = 0;

      if (this.role === 'dummy') {
        this.strafeTimer -= dt;
        if (this.strafeTimer <= 0) {
          this.strafeDir *= -1;
          this.strafeTimer = 1.4 + Math.random() * 0.8;
        }
        if (this.respawnInfo && this.respawnInfo.moving) {
          const rightX = -Math.sin(this.yaw + Math.PI / 2);
          const rightZ = -Math.cos(this.yaw + Math.PI / 2);
          moveX = rightX * this.strafeDir * 3.8;
          moveZ = rightZ * this.strafeDir * 3.8;
        }
        this.yaw = Math.atan2(toPlayer.x, toPlayer.z);
      } else {
        if (this.state === 'cover') {
          if (!this.coverTarget && ctx.world.coverNodes.length > 0) {
            let best = null;
            let bestD = Infinity;
            for (const n of ctx.world.coverNodes) {
              const dn = n.distanceTo(this.pos);
              if (dn < bestD) {
                bestD = dn;
                best = n;
              }
            }
            this.coverTarget = best;
          }

          if (this.coverTarget) {
            const toCov = new THREE.Vector3().subVectors(this.coverTarget, this.pos);
            toCov.y = 0;
            if (toCov.length() > 1.3) {
              toCov.normalize();
              moveX = toCov.x * 6.0;
              moveZ = toCov.z * 6.0;
              this.yaw = Math.atan2(moveX, moveZ);
            } else {
              this.healTimer -= dt;
              this.yaw = Math.atan2(toPlayer.x, toPlayer.z);
              if (this.healTimer <= 0) {
                this.shield = this.maxShield;
                this.visorMat.color.setHex(this.getShieldHex());
                this.state = 'engage';
                this.coverTarget = null;
              }
            }
          } else {
            this.state = 'engage';
          }
        } else if (this.state === 'engage' || this.alertTimer > 0) {
          this.yaw = Math.atan2(toPlayer.x, toPlayer.z);
          this.strafeTimer -= dt;
          if (this.strafeTimer <= 0) {
            this.strafeDir *= -1;
            this.strafeTimer = 0.65 + Math.random() * 1.1;
          }

          const fwd = horizToPlayer.clone().normalize();
          const right = new THREE.Vector3(-fwd.z, 0, fwd.x);

          const idealMin = this.role === 'rusher' ? 7 : this.role === 'marksman' ? 28 : 15;
          const idealMax = this.role === 'rusher' ? 13 : this.role === 'marksman' ? 46 : 26;
          const spd = this.role === 'rusher' ? 6.2 : 4.8;

          let approach = 0;
          if (!canSeePlayer || dist > idealMax) approach = 1.0;
          else if (dist < idealMin) approach = -0.7;

          moveX = (fwd.x * approach * 0.78 + right.x * this.strafeDir * 0.75) * spd;
          moveZ = (fwd.z * approach * 0.78 + right.z * this.strafeDir * 0.75) * spd;

          const distFromRing = Math.hypot(
            this.pos.x - ctx.world.ringCenter.x,
            this.pos.z - ctx.world.ringCenter.y
          );
          if (distFromRing > ctx.world.ringRadius - 3) {
            const toCenter = new THREE.Vector3(
              ctx.world.ringCenter.x - this.pos.x,
              0,
              ctx.world.ringCenter.y - this.pos.z
            ).normalize();
            moveX = toCenter.x * 6.2;
            moveZ = toCenter.z * 6.2;
          }

          if (canSeePlayer) {
            this.fireTimer -= dt;
            if (this.fireTimer <= 0) {
              if (this.burstRemaining <= 0) {
                this.burstRemaining =
                  this.role === 'marksman' ? 1 : this.role === 'rusher' ? 5 : 4;
              }
              this._fireAtPlayer(ctx, dist);
              this.burstRemaining -= 1;
              this.fireTimer =
                this.burstRemaining > 0
                  ? this.role === 'rusher'
                    ? 0.11
                    : 0.14
                  : this.role === 'marksman'
                  ? 1.35
                  : 0.95 + Math.random() * 0.65;
            }
          }
        } else {
          if (!this.patrolTarget || this.pos.distanceTo(this.patrolTarget) < 2.2) {
            const nodes = ctx.world.coverNodes;
            this.patrolTarget = nodes[(Math.random() * nodes.length) | 0].clone();
          }
          const toP = new THREE.Vector3().subVectors(this.patrolTarget, this.pos);
          toP.y = 0;
          if (toP.length() > 0.5) {
            toP.normalize();
            moveX = toP.x * 3.6;
            moveZ = toP.z * 3.6;
            this.yaw = Math.atan2(moveX, moveZ);
          }
        }
      }

      this.vel.x = moveX;
      this.vel.z = moveZ;
      this.vel.y -= 24 * dt;

      this.pos.x += this.vel.x * dt;
      this.pos.z += this.vel.z * dt;
      this.pos.y += this.vel.y * dt;

      const col = ctx.world.resolveCapsule(this.pos, this.vel, 0.45, 1.85, 0.55);
      this.grounded = col.grounded;

      if (col.hitWallNormal && this.grounded && Math.abs(moveX) + Math.abs(moveZ) > 1) {
        this.vel.y = 7.8;
      }

      for (const pad of ctx.world.jumpPads) {
        if (this.pos.distanceTo(pad.pos) < pad.radius && this.vel.y <= 2) {
          this.vel.y = 14.5;
          break;
        }
      }

      this.root.position.copy(this.pos);
      this.root.rotation.y = this.yaw;

      // 走行時の脚・腕・頭部の自然な連動アニメーション
      const horizSpeed = Math.hypot(this.vel.x, this.vel.z);
      if (horizSpeed > 0.3 && this.grounded) {
        this.walkCycle += dt * horizSpeed * 2.3;
        const sw = Math.sin(this.walkCycle) * 0.54;
        this.legL.rotation.x = sw;
        this.legR.rotation.x = -sw;
        this.armGroup.position.y = 1.34 + Math.abs(Math.cos(this.walkCycle)) * 0.025;
      } else {
        this.legL.rotation.x *= 0.85;
        this.legR.rotation.x *= 0.85;
      }

      // プレイヤーとの高低差に合わせて頭部と銃のピッチ角を自然に向ける！
      if (canSeePlayer && dist > 1.5) {
        const aimPitch = Math.max(-0.55, Math.min(0.55, -Math.atan2(toPlayer.y, dist)));
        this.headGroup.rotation.x = aimPitch * 0.7;
        this.armGroup.rotation.x = aimPitch * 0.85;
      } else {
        this.headGroup.rotation.x *= 0.9;
        this.armGroup.rotation.x *= 0.9;
      }

      this.barGroup.visible =
        this.role === 'dummy' ||
        this.scannedTimer > 0 ||
        ctx.hunterVisionActive ||
        (canSeePlayer && dist < 42);
      if (this.barGroup.visible) {
        this.barGroup.lookAt(ctx.cameraWorldPos);
        this.hpPlane.scale.x = Math.max(0.001, this.hp / this.maxHp);
        this.shieldPlane.scale.x = Math.max(0.001, this.shield / this.maxShield);
        this.shieldPlane.visible = this.shield > 0;
      }
    }

    _fireAtPlayer(ctx, dist) {
      const THREE = this.THREE;
      this.lastFiredAgo = 0;

      const muzzle = this.pos.clone().add(new THREE.Vector3(0, 1.3, 0));
      const target = ctx.playerPos
        .clone()
        .add(new THREE.Vector3(0, ctx.playerSliding ? 0.65 : 1.25, 0));

      const evasionBonus = ctx.playerSpeed > 8.5 ? 0.055 : 0.022;
      const baseSpread = (this.role === 'marksman' ? 0.018 : 0.042) + evasionBonus;

      const dir = target.sub(muzzle).normalize();
      dir.x += (Math.random() - 0.5) * 2 * baseSpread;
      dir.y += (Math.random() - 0.5) * 1.6 * baseSpread;
      dir.z += (Math.random() - 0.5) * 2 * baseSpread;
      dir.normalize();

      const end = muzzle.clone().addScaledVector(dir, Math.min(85, dist + 8));
      ctx.weapons.spawnEnemyTracer(muzzle, end);
      window.ApexAudio.playEnemyShot(dist);

      const pCenter = ctx.playerPos
        .clone()
        .add(new THREE.Vector3(0, ctx.playerSliding ? 0.6 : 1.0, 0));
      const toP = pCenter.clone().sub(muzzle);
      const proj = toP.dot(dir);
      if (proj > 0 && proj < dist + 2) {
        const closest = muzzle.clone().addScaledVector(dir, proj);
        const hitRadius = ctx.playerSliding ? 0.44 : 0.52;
        if (closest.distanceTo(pCenter) < hitRadius) {
          const dmg = this.role === 'marksman' ? 22 : this.role === 'rusher' ? 9 : 11;
          ctx.onPlayerDamaged(dmg, this.pos);
        }
      }
    }
  }

  class ApexEnemyManager {
    constructor(THREE, scene, world) {
      this.THREE = THREE;
      this.scene = scene;
      this.world = world;
      this.enemies = [];
      this.deathBoxes = [];
      this.pendingRespawns = [];
    }

    clearAll() {
      for (const e of this.enemies) {
        if (e.root) this.scene.remove(e.root);
      }
      for (const b of this.deathBoxes) {
        this.scene.remove(b.group);
      }
      this.enemies = [];
      this.deathBoxes = [];
      this.pendingRespawns = [];
    }

    spawnArenaRoster(count) {
      this.clearAll();
      const THREE = this.THREE;
      const roles = ['rusher', 'rifleman', 'rifleman', 'marksman'];
      const tiers = [1, 2, 2, 3, 3, 4];

      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
        const rad = 34 + (i % 3) * 14 + Math.random() * 8;
        const x = Math.cos(angle) * rad;
        const z = Math.sin(angle) * rad;

        const bot = new TacticalBot(THREE, this.scene, {
          name: BOT_NAMES[i % BOT_NAMES.length],
          role: roles[i % roles.length],
          shieldTier: tiers[i % tiers.length],
          pos: new THREE.Vector3(x, 7, z),
        });
        this.enemies.push(bot);
      }
    }

    spawnFiringRangeTargets() {
      this.clearAll();
      const THREE = this.THREE;
      const specs = [
        { pos: new THREE.Vector3(-8, 1, -18), tier: 1, moving: false, role: 'dummy', name: 'DUMMY [LV1]' },
        { pos: new THREE.Vector3(0, 1, -22), tier: 2, moving: true, role: 'dummy', name: 'STRAFE DUMMY [LV2]' },
        { pos: new THREE.Vector3(8, 1, -18), tier: 3, moving: false, role: 'dummy', name: 'DUMMY [LV3]' },
        { pos: new THREE.Vector3(-11, 6.2, -43), tier: 4, moving: true, role: 'dummy', name: 'SNIPER DUMMY [LV4]' },
        { pos: new THREE.Vector3(11, 6.2, -43), tier: 3, moving: false, role: 'dummy', name: 'HIGHGROUND DUMMY' },
        { pos: new THREE.Vector3(-34, 1, 12), tier: 2, moving: true, role: 'rifleman', name: 'COMBAT BOT ALPHA' },
        { pos: new THREE.Vector3(34, 1, 12), tier: 3, moving: true, role: 'rusher', name: 'COMBAT BOT BETA' },
      ];

      specs.forEach((s) => {
        const bot = new TacticalBot(THREE, this.scene, {
          name: s.name,
          role: s.role,
          shieldTier: s.tier,
          pos: s.pos.clone(),
          respawnInfo: s,
        });
        this.enemies.push(bot);
      });
    }

    // Apex特有の面取り棺型デスボックス（斜めカット筐体＋発光ティアバンド＋光の柱）
    spawnDeathBox(enemy) {
      const THREE = this.THREE;
      const group = new THREE.Group();
      group.position.copy(enemy.pos);

      const tierColor = enemy.getShieldHex();
      const coffinGeo = window.ApexModels.extrudeXY(
        THREE,
        [
          [-0.24, 0.52],
          [0.24, 0.52],
          [0.34, 0.2],
          [0.22, -0.52],
          [-0.22, -0.52],
          [-0.34, 0.2],
        ],
        0.42,
        0.025
      );
      coffinGeo.rotateX(-Math.PI / 2);

      const box = new THREE.Mesh(
        coffinGeo,
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.34, metalness: 0.78 })
      );
      box.position.y = 0.22;
      box.castShadow = true;
      group.add(box);

      const ledRim = new THREE.Mesh(
        new THREE.BoxGeometry(0.72, 0.06, 1.06),
        new THREE.MeshBasicMaterial({ color: tierColor })
      );
      ledRim.position.y = 0.32;
      group.add(ledRim);

      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.18, 2.9, 12, 1, true),
        new THREE.MeshBasicMaterial({
          color: tierColor,
          transparent: true,
          opacity: 0.28,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      beam.position.y = 1.55;
      group.add(beam);

      this.scene.add(group);
      this.deathBoxes.push({
        group,
        pos: enemy.pos.clone(),
        shieldTier: enemy.shieldTier,
        looted: false,
      });

      if (enemy.respawnInfo) {
        this.pendingRespawns.push({ timer: 3.0, spec: enemy.respawnInfo });
      }
    }

    getAliveCount() {
      let c = 0;
      for (const e of this.enemies) if (!e.dead) c++;
      return c;
    }

    scanEnemiesInRange(origin, radius, duration) {
      let count = 0;
      for (const e of this.enemies) {
        if (!e.dead && e.pos.distanceTo(origin) <= radius) {
          e.scannedTimer = duration;
          count++;
        }
      }
      return count;
    }

    update(dt, ctx) {
      for (const e of this.enemies) {
        if (!e.dead) e.update(dt, ctx);
      }

      for (let i = this.pendingRespawns.length - 1; i >= 0; i--) {
        const r = this.pendingRespawns[i];
        r.timer -= dt;
        if (r.timer <= 0) {
          const s = r.spec;
          const bot = new TacticalBot(this.THREE, this.scene, {
            name: s.name,
            role: s.role,
            shieldTier: s.tier,
            pos: s.pos.clone(),
            respawnInfo: s,
          });
          this.enemies.push(bot);
          this.pendingRespawns.splice(i, 1);
        }
      }

      for (let i = this.deathBoxes.length - 1; i >= 0; i--) {
        const db = this.deathBoxes[i];
        if (!db.looted && db.pos.distanceTo(ctx.playerPos) < 2.1) {
          db.looted = true;
          ctx.onLootDeathBox(db.shieldTier);
          this.scene.remove(db.group);
          this.deathBoxes.splice(i, 1);
        }
      }
    }
  }

  window.ApexEnemyManager = ApexEnemyManager;
})();
