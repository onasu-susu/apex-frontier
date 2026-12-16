// ============================================================================
// APEX FRONTIER — High-Detail 3D Sculpt & CAD Modeling Library (src/models.js)
// Nano Banana 生成の3枚の複数画角三面図シートから立体造形を再構築:
//   1. Tactical Legend Humanoid (V-visor helmet, Hex EVO core, Twin Jump-Jets, Curved Greaves)
//   2. First-Person Tactical Gauntlet Arms & Fingered Gloves
//   3. Capsule Supply Bin (Octagonal dome, hydraulic struts, 3D batteries & ammo inside)
//   4. Octagonal Launch Jump Pad (Pneumatic shock absorbers, hazard rim, neon emitter)
//   5. Sculpted Stratified Canyon Rocks, Desert Scrub Bushes, Satellite Dish & Pipes
// ============================================================================
(function () {
  'use strict';

  // 2Dポリゴン点列 + 抜き穴点列 を Z軸またはX軸方向にベベル面取り押し出しするCADヘルパー
  function extrudeSideProfile(THREE, outerPts, holePtsList, widthX, bevel) {
    const shape = new THREE.Shape();
    outerPts.forEach((pt, idx) => {
      if (idx === 0) shape.moveTo(pt[0], pt[1]);
      else shape.lineTo(pt[0], pt[1]);
    });
    shape.closePath();

    if (holePtsList && holePtsList.length > 0) {
      for (const hPts of holePtsList) {
        const path = new THREE.Path();
        hPts.forEach((pt, idx) => {
          if (idx === 0) path.moveTo(pt[0], pt[1]);
          else path.lineTo(pt[0], pt[1]);
        });
        path.closePath();
        shape.holes.push(path);
      }
    }

    const bev = bevel !== undefined ? bevel : 0.004;
    const depth = Math.max(0.002, widthX - bev * 2);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: bev > 0,
      bevelThickness: bev,
      bevelSize: bev,
      bevelSegments: 2,
      curveSegments: 10,
    });
    // Shapeの(X=前後Z, Y=上下Y) を 3D銃器/モデル座標系(X=左右厚み, Y=上下, Z=前後)に変換！
    // Extrudeはデフォルトで shape(x,y) + z(0..depth) なので Y軸-90度回転して中心合わせする
    geo.translate(0, 0, -depth * 0.5);
    geo.rotateY(Math.PI / 2);
    geo.computeVertexNormals();
    return geo;
  }

  // XY断面形状をそのままZ方向に面取り押し出し（チェストアーマー・サプライボックス断面等）
  function extrudeXY(THREE, outerPts, depthZ, bevel) {
    const shape = new THREE.Shape();
    outerPts.forEach((pt, idx) => {
      if (idx === 0) shape.moveTo(pt[0], pt[1]);
      else shape.lineTo(pt[0], pt[1]);
    });
    shape.closePath();

    const bev = bevel !== undefined ? bevel : 0.015;
    const d = Math.max(0.004, depthZ - bev * 2);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: d,
      bevelEnabled: bev > 0,
      bevelThickness: bev,
      bevelSize: bev,
      bevelSegments: 2,
    });
    geo.translate(0, 0, -d * 0.5);
    geo.computeVertexNormals();
    return geo;
  }

  // ==========================================================================
  // 1. TACTICAL LEGEND 3D CHARACTER (1枚目三面図シート完全準拠)
  // ==========================================================================
  let _sharedCharMats = null;
  function getSharedCharMats(THREE) {
    if (!_sharedCharMats) {
      _sharedCharMats = window.ApexTextures.buildGunMaterials(THREE);
    }
    return _sharedCharMats;
  }

  function buildTacticalLegendModel(THREE, opts) {
    const baseMats = getSharedCharMats(THREE);
    const shieldHex = opts.shieldHex || 0x38bdf8;
    const roleAccentHex =
      opts.role === 'rusher'
        ? 0xdc2626
        : opts.role === 'marksman'
        ? 0x2563eb
        : opts.role === 'dummy'
        ? 0xd97706
        : 0xea580c;

    // 各ボットが独立して被弾発光できるようアーマーマテリアルはクローン（常に三面図準拠のブラッシュドチタン基調！）
    const armorMat = baseMats.brushedTitanium.clone();
    const suitMat = baseMats.carbonWeave;
    const polyMat = baseMats.gunPolymer;
    const accentMat = new THREE.MeshStandardMaterial({
      color: roleAccentHex,
      roughness: 0.35,
      metalness: 0.5,
    });
    const visorMat = new THREE.MeshBasicMaterial({ color: shieldHex });
    const jetGlowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

    const root = new THREE.Group();

    // ---------------- 骨盤＆タクティカルユーティリティベルト ----------------
    const pelvis = new THREE.Mesh(
      extrudeXY(
        THREE,
        [
          [-0.17, 0.08],
          [0.17, 0.08],
          [0.14, -0.09],
          [0.05, -0.13],
          [-0.05, -0.13],
          [-0.14, -0.09],
        ],
        0.22,
        0.02
      ),
      polyMat
    );
    pelvis.position.set(0, 0.92, 0);
    pelvis.castShadow = true;
    root.add(pelvis);

    // ベルト＆サイドポーチ4個＆バックル
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.195, 0.065, 16), polyMat);
    belt.scale.set(1.0, 1, 0.72);
    belt.position.set(0, 0.98, 0);
    root.add(belt);

    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.055, 0.03), armorMat);
    buckle.position.set(0, 0.98, 0.145);
    root.add(buckle);

    for (const sx of [-1, 1]) {
      const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.085, 0.075), polyMat);
      pouch.position.set(sx * 0.2, 0.97, 0.03);
      root.add(pouch);
    }

    // ---------------- 腰背面：ハの字ツイン・ジャンプジェットパック (BACK / RIGHT SIDE準拠!) ----------------
    const jetMount = new THREE.Mesh(
      extrudeXY(THREE, [[-0.13, 0.06], [0.13, 0.06], [0.16, -0.05], [-0.16, -0.05]], 0.09, 0.015),
      armorMat
    );
    jetMount.position.set(0, 0.99, -0.15);
    root.add(jetMount);

    const nozzlePts = [
      new THREE.Vector2(0.032, 0.08),
      new THREE.Vector2(0.052, 0.04),
      new THREE.Vector2(0.054, -0.03),
      new THREE.Vector2(0.062, -0.07),
      new THREE.Vector2(0.046, -0.08),
      new THREE.Vector2(0.038, -0.05),
    ];
    const nozzleGeo = new THREE.LatheGeometry(nozzlePts, 16);

    for (const sx of [-1, 1]) {
      const thruster = new THREE.Group();
      thruster.position.set(sx * 0.095, 0.94, -0.19);
      thruster.rotation.z = sx * 0.24; // ハの字角度！
      thruster.rotation.x = -0.22;

      const body = new THREE.Mesh(nozzleGeo, armorMat);
      const orangeBand = new THREE.Mesh(
        new THREE.TorusGeometry(0.052, 0.006, 8, 16),
        accentMat
      );
      orangeBand.rotation.x = Math.PI / 2;
      orangeBand.position.y = -0.02;

      const glowCore = new THREE.Mesh(new THREE.CircleGeometry(0.042, 14), jetGlowMat);
      glowCore.rotation.x = Math.PI / 2;
      glowCore.position.y = -0.072;

      thruster.add(body, orangeBand, glowCore);
      root.add(thruster);
    }

    // ---------------- 胴体：カーボンアンダースーツ＋3段腹部装甲＋立体チタン胸甲＋六角EVOコア ----------------
    const upperTorso = new THREE.Group();
    upperTorso.position.set(0, 1.02, 0);
    root.add(upperTorso);

    // アンダースーツ芯（くびれ〜胸郭の回転体）
    const spinePts = [
      new THREE.Vector2(0.155, 0.0),
      new THREE.Vector2(0.148, 0.12),
      new THREE.Vector2(0.195, 0.28),
      new THREE.Vector2(0.21, 0.42),
      new THREE.Vector2(0.11, 0.49),
    ];
    const torsoCore = new THREE.Mesh(new THREE.LatheGeometry(spinePts, 18), suitMat);
    torsoCore.scale.set(1.06, 1.0, 0.72);
    torsoCore.castShadow = true;
    upperTorso.add(torsoCore);

    // 3段アブドミナル装甲プレート（FRONT図準拠）
    for (let i = 0; i < 3; i++) {
      const w = 0.11 + i * 0.022;
      const abPlate = new THREE.Mesh(
        extrudeXY(
          THREE,
          [
            [-w, 0.024],
            [w, 0.024],
            [w * 0.82, -0.024],
            [-w * 0.82, -0.024],
          ],
          0.04,
          0.008
        ),
        polyMat
      );
      abPlate.position.set(0, 0.06 + i * 0.058, 0.125 + i * 0.008);
      upperTorso.add(abPlate);
    }

    // 面取り立体チタンチェストプレート
    const chestPlate = new THREE.Mesh(
      extrudeXY(
        THREE,
        [
          [-0.14, 0.44],
          [-0.06, 0.44],
          [-0.04, 0.39],
          [0.04, 0.39],
          [0.06, 0.44],
          [0.14, 0.44],
          [0.23, 0.34],
          [0.21, 0.21],
          [0.08, 0.18],
          [0.0, 0.21],
          [-0.08, 0.18],
          [-0.21, 0.21],
          [-0.23, 0.34],
        ],
        0.13,
        0.022
      ),
      armorMat
    );
    chestPlate.position.set(0, 0, 0.1);
    chestPlate.castShadow = true;
    upperTorso.add(chestPlate);

    // 胸中央：六角形ベゼル＋円形EVOシールド発光コア！
    const hexBezel = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.064, 0.026, 6), polyMat);
    hexBezel.rotation.x = Math.PI / 2;
    hexBezel.position.set(0, 0.31, 0.168);
    upperTorso.add(hexBezel);

    const evoCore = new THREE.Mesh(new THREE.CircleGeometry(0.038, 18), visorMat);
    evoCore.position.set(0, 0.31, 0.182);
    upperTorso.add(evoCore);

    // 背面Y字アーマー＋左右発光ベント（BACK図準拠）
    const backPlate = new THREE.Mesh(
      extrudeXY(
        THREE,
        [
          [-0.17, 0.43],
          [0.17, 0.43],
          [0.2, 0.28],
          [0.11, 0.12],
          [-0.11, 0.12],
          [-0.2, 0.28],
        ],
        0.09,
        0.018
      ),
      armorMat
    );
    backPlate.position.set(0, 0, -0.11);
    backPlate.castShadow = true;
    upperTorso.add(backPlate);

    for (const sx of [-1, 1]) {
      const backVent = new THREE.Mesh(new THREE.PlaneGeometry(0.045, 0.016), visorMat);
      backVent.rotation.y = Math.PI;
      backVent.rotation.z = sx * 0.35;
      backVent.position.set(sx * 0.095, 0.26, -0.158);
      upperTorso.add(backVent);
    }

    // 首カラー
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.1, 14), suitMat);
    neck.position.set(0, 0.49, 0);
    upperTorso.add(neck);

    // ---------------- 頭部：流線型曲面ヘルメット＋V字発光バイザー＋顎ガード＋アンテナ ----------------
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.63, 0.01);

    // 流線型ドーム（Sphereを前後にわずかに伸ばしたエアロダイナミック形状）
    const domeGeo = new THREE.SphereGeometry(0.155, 22, 18);
    domeGeo.scale(0.95, 1.04, 1.12);
    const dome = new THREE.Mesh(domeGeo, armorMat);
    dome.castShadow = true;
    headGroup.add(dome);

    // 額の立体ブロープレート
    const brow = new THREE.Mesh(
      extrudeXY(
        THREE,
        [
          [-0.11, 0.09],
          [0.11, 0.09],
          [0.13, 0.02],
          [0.0, 0.0],
          [-0.13, 0.02],
        ],
        0.09,
        0.012
      ),
      armorMat
    );
    brow.position.set(0, 0.03, 0.11);
    headGroup.add(brow);

    // V字/W字切れ上がり発光タクティカルバイザー（1枚目FRONT/3/4図完全再現！）
    const visorBlackFrame = new THREE.Mesh(
      extrudeXY(
        THREE,
        [
          [-0.125, 0.036],
          [0.0, 0.014],
          [0.125, 0.036],
          [0.11, -0.034],
          [0.035, -0.048],
          [0.0, -0.028],
          [-0.035, -0.048],
          [-0.11, -0.034],
        ],
        0.04,
        0.006
      ),
      polyMat
    );
    visorBlackFrame.position.set(0, 0.0, 0.145);
    headGroup.add(visorBlackFrame);

    const visorGlow = new THREE.Mesh(
      extrudeXY(
        THREE,
        [
          [-0.108, 0.024],
          [0.0, 0.005],
          [0.108, 0.024],
          [0.094, -0.022],
          [0.032, -0.034],
          [0.0, -0.016],
          [-0.032, -0.034],
          [-0.094, -0.022],
        ],
        0.014,
        0.002
      ),
      visorMat
    );
    visorGlow.position.set(0, 0.0, 0.166);
    headGroup.add(visorGlow);

    // 顎マンディブルガード（左右チーク＋口元ブリーザー）
    for (const sx of [-1, 1]) {
      const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.09, 0.14), armorMat);
      cheek.position.set(sx * 0.095, -0.075, 0.075);
      cheek.rotation.y = -sx * 0.28;
      cheek.rotation.z = sx * 0.18;
      headGroup.add(cheek);

      // 両耳の円形通信イヤーポッド
      const earPod = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.035, 16), polyMat);
      earPod.rotation.z = Math.PI / 2;
      earPod.position.set(sx * 0.148, -0.01, -0.01);
      headGroup.add(earPod);
    }

    const chinPiece = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.075, 0.09), polyMat);
    chinPiece.position.set(0, -0.095, 0.125);
    headGroup.add(chinPiece);

    // 左側頭部の通信ロッドアンテナ
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.007, 0.18, 8), armorMat);
    antenna.position.set(0.15, 0.11, -0.02);
    antenna.rotation.x = -0.15;
    headGroup.add(antenna);

    root.add(headGroup);

    // ---------------- 肩・両腕・敵ウェポン（左右非対称ポールードロン＋ガントレット） ----------------
    function makeShoulderPauldron(isHeavyLeft) {
      const g = new THREE.Group();
      const capGeo = new THREE.SphereGeometry(0.115, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.58);
      capGeo.scale(1.0, 1.1, 1.15);
      const cap = new THREE.Mesh(capGeo, armorMat);
      cap.castShadow = true;
      g.add(cap);

      if (isHeavyLeft) {
        // 1枚目右肩（画面向かって右＝キャラの左肩）の2段大型プレート＋オレンジライン！
        const overPlate = new THREE.Mesh(
          extrudeXY(THREE, [[-0.08, 0.06], [0.08, 0.06], [0.1, -0.07], [-0.1, -0.07]], 0.16, 0.015),
          armorMat
        );
        overPlate.position.set(0.03, 0.03, 0);
        overPlate.rotation.y = Math.PI / 2;
        overPlate.rotation.x = -0.35;
        g.add(overPlate);

        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.015, 0.15), accentMat);
        stripe.position.set(0.095, 0.01, 0);
        g.add(stripe);
      }
      return g;
    }

    // 左肩＆左腕（ハンドガード添え）
    const shL = makeShoulderPauldron(false);
    shL.position.set(-0.27, 1.4, 0);
    shL.rotation.z = 0.35;
    root.add(shL);

    const shR = makeShoulderPauldron(true);
    shR.position.set(0.27, 1.4, 0);
    shR.rotation.z = -0.35;
    root.add(shR);

    // 腕＆武器保持グループ
    const armGroup = new THREE.Group();
    armGroup.position.set(0.22, 1.34, 0.04);

    const upperArmR = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.054, 0.25, 12), suitMat);
    upperArmR.position.set(0.04, -0.1, 0.08);
    upperArmR.rotation.x = 0.75;
    armGroup.add(upperArmR);

    const forearmR = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.052, 0.26, 12), armorMat);
    forearmR.position.set(-0.02, -0.14, 0.25);
    forearmR.rotation.x = 1.45;
    forearmR.rotation.z = 0.22;
    armGroup.add(forearmR);

    // 左腕（フォアエンド保持）
    const upperArmL = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.054, 0.26, 12), suitMat);
    upperArmL.position.set(-0.46, -0.1, 0.1);
    upperArmL.rotation.x = 0.95;
    upperArmL.rotation.z = -0.35;
    armGroup.add(upperArmL);

    const forearmL = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.05, 0.27, 12), armorMat);
    forearmL.position.set(-0.28, -0.14, 0.32);
    forearmL.rotation.x = 1.48;
    forearmL.rotation.z = -0.45;
    armGroup.add(forearmL);

    // 敵が構える立体タクティカルカービン（サムホール＆マガジン＆バレル付き）
    const enemyGun = new THREE.Group();
    enemyGun.position.set(-0.11, -0.12, 0.34);
    const egBody = new THREE.Mesh(
      extrudeSideProfile(
        THREE,
        [
          [-0.22, -0.05],
          [-0.22, 0.04],
          [0.24, 0.04],
          [0.26, 0.01],
          [0.24, -0.025],
          [0.06, -0.03],
          [0.03, -0.1],
          [-0.03, -0.1],
          [-0.05, -0.035],
          [-0.14, -0.08],
        ],
        [[[-0.18, -0.04], [-0.08, -0.02], [-0.12, -0.065]]],
        0.048,
        0.005
      ),
      baseMats.gunV301Tan
    );
    const egBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.24, 10), polyMat);
    egBarrel.rotation.x = Math.PI / 2;
    egBarrel.position.set(0, 0.015, 0.34);
    const egMag = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.13, 0.052), polyMat);
    egMag.position.set(0, -0.08, 0.09);
    egMag.rotation.x = 0.22;
    enemyGun.add(egBody, egBarrel, egMag);
    armGroup.add(enemyGun);

    root.add(armGroup);

    // ---------------- 両脚：太腿＋サイホルスター＋六角ニーパッド＋曲線シンアーマー＋コンバットブーツ ----------------
    const shinPts = [
      new THREE.Vector2(0.058, 0.0),
      new THREE.Vector2(0.068, 0.09),
      new THREE.Vector2(0.084, 0.24),
      new THREE.Vector2(0.075, 0.34),
      new THREE.Vector2(0.062, 0.37),
    ];
    const shinGeo = new THREE.LatheGeometry(shinPts, 14);

    function makeLeg(sideSign) {
      const legPivot = new THREE.Group();
      legPivot.position.set(sideSign * 0.125, 0.86, 0);

      // 太腿（カーボンウィーブパンツ）
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.076, 0.38, 14), suitMat);
      thigh.position.y = -0.19;
      thigh.castShadow = true;
      legPivot.add(thigh);

      // 外側サイホルスター＆太腿ストラップ（1枚目FRONT/SIDE準拠）
      const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.09, 0.04, 14), polyMat);
      strap.position.y = -0.18;
      legPivot.add(strap);

      const holster = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.15, 0.095), polyMat);
      holster.position.set(sideSign * 0.095, -0.18, 0.01);
      legPivot.add(holster);

      // 六角ベベル膝パッド
      const knee = new THREE.Mesh(
        extrudeXY(
          THREE,
          [
            [-0.052, 0.058],
            [0.052, 0.058],
            [0.065, 0.0],
            [0.042, -0.065],
            [-0.042, -0.065],
            [-0.065, 0.0],
          ],
          0.055,
          0.01
        ),
        armorMat
      );
      knee.position.set(0, -0.39, 0.068);
      legPivot.add(knee);

      // 曲線シンアーマー（脛当て）
      const shin = new THREE.Mesh(shinGeo, armorMat);
      shin.position.y = -0.76;
      shin.scale.set(0.95, 1.0, 1.08);
      shin.castShadow = true;
      legPivot.add(shin);

      // 重厚コンバットブーツ（アンクル＋トゥアーマー＋ラグソール）
      const bootGroup = new THREE.Group();
      bootGroup.position.set(0, -0.81, 0.025);
      const bootBody = new THREE.Mesh(
        extrudeSideProfile(
          THREE,
          [
            [-0.075, -0.05],
            [-0.07, 0.06],
            [0.02, 0.06],
            [0.09, 0.01],
            [0.125, -0.02],
            [0.12, -0.05],
          ],
          null,
          0.11,
          0.012
        ),
        polyMat
      );
      const toePlate = new THREE.Mesh(new THREE.BoxGeometry(0.098, 0.036, 0.08), armorMat);
      toePlate.position.set(0, -0.015, 0.068);
      toePlate.rotation.x = 0.25;
      bootGroup.add(bootBody, toePlate);
      legPivot.add(bootGroup);

      return legPivot;
    }

    const legL = makeLeg(-1);
    const legR = makeLeg(1);
    root.add(legL, legR);

    return {
      root,
      headGroup,
      armGroup,
      legL,
      legR,
      armorMat,
      visorMat,
    };
  }

  // ==========================================================================
  // 2. FIRST-PERSON TACTICAL ARMS & FINGERED GLOVES (一人称武器保持アーム)
  // ==========================================================================
  function buildFirstPersonHandAndForearm(THREE, sideSign) {
    // sideSign: +1 = 右手(トリガー保持), -1 = 左手(フォアエンド＆マガジン操作)
    const mats = getSharedCharMats(THREE);
    const armRoot = new THREE.Group();

    // 前腕グループ（Three.js右手系: +Zの袖を rotation.x>0 で下(-Y)へ、sideSign<0なら rotation.y<0 で左(-X)肩方向へ正確に伸ばす！）
    const forearmPivot = new THREE.Group();
    forearmPivot.rotation.order = 'YXZ';
    forearmPivot.rotation.y = sideSign < 0 ? -0.68 : 0.22;
    forearmPivot.rotation.x = sideSign < 0 ? 0.52 : 0.38;
    armRoot.add(forearmPivot);

    // カーボンウィーブ前腕アンダースリーブ（画面外までしっかり届く長さ）
    const sleeve = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.046, 0.46, 14),
      mats.carbonWeave
    );
    sleeve.rotation.x = Math.PI / 2;
    sleeve.position.set(0, -0.006, 0.26);
    forearmPivot.add(sleeve);

    // ブラッシュドチタン前腕ガントレット装甲（1枚目3/4図準拠）
    const gauntlet = new THREE.Mesh(
      extrudeSideProfile(
        THREE,
        [
          [-0.1, -0.026],
          [-0.085, 0.038],
          [0.095, 0.046],
          [0.115, -0.032],
        ],
        null,
        0.08,
        0.008
      ),
      mats.brushedTitanium
    );
    gauntlet.rotation.y = Math.PI;
    gauntlet.position.set(0, 0.004, 0.145);
    forearmPivot.add(gauntlet);

    // ガントレット手首内側・上寄りのシアン発光ステータスパネル（一人称視点からクールに見える位置！）
    const wristLed = new THREE.Mesh(
      new THREE.PlaneGeometry(0.052, 0.018),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee })
    );
    wristLed.rotation.x = -Math.PI / 2;
    wristLed.position.set(0, 0.046, 0.125);
    forearmPivot.add(wristLed);

    // 手首カフ
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.036, 0.03, 12), mats.gunPolymer);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.set(0, -0.004, 0.032);
    armRoot.add(cuff);

    // 手の甲（タクティカルグローブ＋チタンナックルプロテクター）
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.03, 0.064), mats.gunPolymer);
    palm.position.set(0, -0.004, -0.012);
    armRoot.add(palm);

    const knucklePlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.054, 0.01, 0.032),
      mats.brushedTitanium
    );
    knucklePlate.position.set(0, 0.013, -0.022);
    armRoot.add(knucklePlate);

    // 折り曲げた4本指＋親指（銃をしっかり握り込む立体指造形）
    for (let f = 0; f < 4; f++) {
      const fx = (f - 1.5) * 0.0135;
      const finger = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0058, 0.0052, 0.038, 8),
        mats.carbonWeave
      );
      finger.position.set(fx, -0.018, -0.038);
      finger.rotation.x = 0.85;
      finger.rotation.z = -sideSign * 0.35;
      armRoot.add(finger);
    }

    const thumb = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0068, 0.0058, 0.038, 8),
      mats.carbonWeave
    );
    thumb.position.set(-sideSign * 0.028, 0.01, -0.022);
    thumb.rotation.z = sideSign * 0.65;
    thumb.rotation.x = 0.55;
    armRoot.add(thumb);

    return armRoot;
  }

  // ==========================================================================
  // 3. CAPSULE SUPPLY BIN (3枚目 ROW 1 三面図完全準拠！)
  // ==========================================================================
  function buildSupplyBinCapsule(THREE) {
    const group = new THREE.Group();

    const whiteHullMat = new THREE.MeshStandardMaterial({
      color: 0xdbe2ea,
      roughness: 0.42,
      metalness: 0.38,
    });
    const darkBaseMat = new THREE.MeshStandardMaterial({
      color: 0x3b4758,
      roughness: 0.5,
      metalness: 0.58,
    });
    const orangeBandMat = new THREE.MeshStandardMaterial({
      color: 0xd96b38,
      roughness: 0.46,
      metalness: 0.35,
    });
    const chromeMat = getSharedCharMats(THREE).gunChrome;
    const ledMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

    // 下部台座スキッド（左右2本の脚）
    for (const sx of [-0.88, 0.88]) {
      const skid = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 1.34), darkBaseMat);
      skid.position.set(sx, 0.07, 0);
      skid.castShadow = true;
      group.add(skid);
    }

    // 下半分カプセルトラフ（八角面取りバスタブ断面をX方向に2.46m押し出し）
    const lowerProfile = [
      [-0.64, 0.62],
      [-0.64, 0.36],
      [-0.44, 0.13],
      [0.44, 0.13],
      [0.64, 0.36],
      [0.64, 0.62],
      [0.53, 0.62],
      [0.53, 0.41],
      [0.37, 0.24],
      [-0.37, 0.24],
      [-0.53, 0.41],
      [-0.53, 0.62],
    ];
    const lowerHull = new THREE.Mesh(
      extrudeSideProfile(THREE, lowerProfile, null, 2.46, 0.02),
      darkBaseMat
    );
    lowerHull.castShadow = true;
    lowerHull.receiveShadow = true;
    group.add(lowerHull);

    // 下部前面・背面のオレンジアクセント帯
    const orangeStripF = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.11, 0.03), orangeBandMat);
    orangeStripF.position.set(0, 0.57, 0.64);
    const orangeStripB = orangeStripF.clone();
    orangeStripB.position.z = -0.64;
    group.add(orangeStripF, orangeStripB);

    // 左右の八角形エンドキャップ（SIDE VIEW準拠！）
    const endCapPts = [
      [-0.42, 0.14],
      [0.42, 0.14],
      [0.65, 0.37],
      [0.65, 0.85],
      [0.42, 1.12],
      [-0.42, 1.12],
      [-0.65, 0.85],
      [-0.65, 0.37],
    ];
    const endCapGeo = extrudeSideProfile(THREE, endCapPts, null, 0.12, 0.025);
    for (const sx of [-1.24, 1.24]) {
      const cap = new THREE.Mesh(endCapGeo, whiteHullMat);
      cap.position.x = sx;
      cap.castShadow = true;
      group.add(cap);

      const innerHub = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.32, 0.16, 8),
        darkBaseMat
      );
      innerHub.rotation.z = Math.PI / 2;
      innerHub.position.set(sx, 0.63, 0);
      group.add(innerHub);
    }

    // ---------------- 内部戦利品トレイ＋3Dシールドバッテリー2本＋弾薬ケース4個 ----------------
    const interiorLootGroup = new THREE.Group();
    const trayGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 0.86),
      new THREE.MeshBasicMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.25 })
    );
    trayGlow.rotation.x = -Math.PI / 2;
    trayGlow.position.y = 0.26;
    interiorLootGroup.add(trayGlow);

    // 青い円筒形シールドバッテリー×2
    for (const bz of [-0.2, 0.2]) {
      const bat = new THREE.Group();
      bat.position.set(-0.62, 0.36, bz);
      const bCore = new THREE.Mesh(
        new THREE.CylinderGeometry(0.085, 0.085, 0.34, 14),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
      );
      bCore.rotation.z = Math.PI / 2;
      const bCap1 = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.098, 0.06, 14), darkBaseMat);
      bCap1.rotation.z = Math.PI / 2;
      bCap1.position.x = -0.16;
      const bCap2 = bCap1.clone();
      bCap2.position.x = 0.16;
      bat.add(bCore, bCap1, bCap2);
      interiorLootGroup.add(bat);
    }

    // オリーブ/ダークグレーの弾薬ケース×4
    const ammoCaseMat = new THREE.MeshStandardMaterial({
      color: 0x4d5d53,
      roughness: 0.55,
      metalness: 0.35,
    });
    const caseCoords = [
      [0.18, -0.22],
      [0.68, -0.22],
      [0.18, 0.22],
      [0.68, 0.22],
    ];
    for (const [cx, cz] of caseCoords) {
      const cBox = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.19, 0.28), ammoCaseMat);
      cBox.position.set(cx, 0.35, cz);
      interiorLootGroup.add(cBox);
    }
    group.add(interiorLootGroup);

    // ---------------- 上半分アーチ型カプセル蓋（ヒンジ回転ピボット + 油圧ストラット） ----------------
    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, 0.62, -0.62); // 背面ヒンジ軸

    // ピボットローカル座標系でのドーム断面（Z: 0 .. +1.24, Y: 0 .. +0.52）
    const lidProfile = [
      [-0.62, 0.0],
      [-0.62, 0.24],
      [-0.4, 0.5],
      [0.4, 0.5],
      [0.62, 0.24],
      [0.62, 0.0],
      [0.51, 0.0],
      [0.51, 0.2],
      [0.34, 0.39],
      [-0.34, 0.39],
      [-0.51, 0.2],
      [-0.51, 0.0],
    ];
    const lidHull = new THREE.Mesh(
      extrudeSideProfile(THREE, lidProfile, null, 2.38, 0.02),
      whiteHullMat
    );
    lidHull.position.set(0, 0, 0.62);
    lidHull.castShadow = true;
    lidPivot.add(lidHull);

    // 蓋両端のオレンジリブバンド（FRONT VIEW準拠！）
    for (const rx of [-0.94, 0.94]) {
      const rib = new THREE.Mesh(
        extrudeSideProfile(
          THREE,
          [
            [-0.635, 0.01],
            [-0.635, 0.25],
            [-0.41, 0.515],
            [0.41, 0.515],
            [0.635, 0.25],
            [0.635, 0.01],
            [0.58, 0.01],
            [0.37, 0.46],
            [-0.37, 0.46],
            [-0.58, 0.01],
          ],
          null,
          0.11,
          0.008
        ),
        orangeBandMat
      );
      rib.position.set(rx, 0, 0.62);
      lidPivot.add(rib);
    }

    // 正面中央の黒いラッチベゼル＆シアン発光ライトバー！
    const latchHousing = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.16, 0.06), darkBaseMat);
    latchHousing.position.set(0, 0.08, 1.24);
    lidPivot.add(latchHousing);

    const ledBar = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.055, 0.07), ledMat);
    ledBar.position.set(0, 0.08, 1.245);
    lidPivot.add(ledBar);

    // 左右の油圧ダンパーストラット（蓋を開けたときに見えるシルバーピストン）
    const struts = [];
    for (const sx of [-1.05, 1.05]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.68, 8), chromeMat);
      strut.position.set(sx, 0.56, -0.35);
      group.add(strut);
      struts.push(strut);
    }

    group.add(lidPivot);

    return {
      group,
      lidPivot,
      ledMat,
      interiorLootGroup,
      struts,
    };
  }

  // ==========================================================================
  // 4. OCTAGONAL LAUNCH JUMP PAD (3枚目 ROW 2 三面図完全準拠！)
  // ==========================================================================
  function buildOctagonalJumpPad(THREE) {
    const group = new THREE.Group();
    const mats = getSharedCharMats(THREE);
    const hazardMat = window.ApexTextures.buildHazardMaterial(THREE, 4);
    const neonGreenMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
    const softGreenMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    // 下段八角形ベースフレーム
    const baseOct = new THREE.Mesh(
      new THREE.CylinderGeometry(1.62, 1.76, 0.14, 8),
      mats.gunSteel
    );
    baseOct.position.y = 0.07;
    baseOct.rotation.y = Math.PI / 8;
    baseOct.castShadow = true;
    baseOct.receiveShadow = true;
    group.add(baseOct);

    // 上段ベベル八角形アーマーリム
    const topRim = new THREE.Mesh(
      new THREE.CylinderGeometry(1.28, 1.56, 0.2, 8),
      mats.brushedTitanium
    );
    topRim.position.y = 0.22;
    topRim.rotation.y = Math.PI / 8;
    topRim.castShadow = true;
    group.add(topRim);

    // 4方向の黄×黒ハザードパネル ＋ 4方向の小型ネオングリーンインジケーター
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const r = 1.43;
      if (i % 2 === 0) {
        const hz = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.08, 0.04), hazardMat);
        hz.position.set(Math.sin(ang) * r, 0.21, Math.cos(ang) * r);
        hz.rotation.y = ang;
        hz.rotation.x = -0.45;
        group.add(hz);
      } else {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.045, 0.04), neonGreenMat);
        lamp.position.set(Math.sin(ang) * 1.4, 0.24, Math.cos(ang) * 1.4);
        lamp.rotation.y = ang;
        lamp.rotation.x = -0.45;
        group.add(lamp);
      }
    }

    // 4隅の斜め油圧ショックアブソーバー脚（シルバーピストン＋シリンダー）＆外周パイプ！
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const shockGroup = new THREE.Group();
      shockGroup.rotation.y = ang;

      const outerCyl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.085, 0.095, 0.34, 10),
        mats.gunSteel
      );
      outerCyl.position.set(0, 0.16, 1.58);
      outerCyl.rotation.x = 0.78;

      const innerPiston = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.055, 0.38, 10),
        mats.gunChrome
      );
      innerPiston.position.set(0, 0.22, 1.5);
      innerPiston.rotation.x = 0.78;

      const footPad = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.07, 8), mats.gunSteel);
      footPad.position.set(0, 0.035, 1.74);

      shockGroup.add(outerCyl, innerPiston, footPad);
      group.add(shockGroup);
    }

    // 外周連結コンジットリング
    const pipeRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.58, 0.042, 8, 16),
      mats.gunSteel
    );
    pipeRing.rotation.x = Math.PI / 2;
    pipeRing.position.y = 0.11;
    group.add(pipeRing);

    // 中央エミッターリング＆発光グリーンクッション＋立ち上がるオーラ
    const innerRecess = new THREE.Mesh(
      new THREE.CylinderGeometry(1.06, 1.06, 0.05, 24),
      mats.gunPolymer
    );
    innerRecess.position.y = 0.31;
    group.add(innerRecess);

    const coreDisc = new THREE.Mesh(new THREE.CircleGeometry(0.84, 28), neonGreenMat);
    coreDisc.rotation.x = -Math.PI / 2;
    coreDisc.position.y = 0.342;
    group.add(coreDisc);

    const pulseRing = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 28), neonGreenMat);
    pulseRing.rotation.x = -Math.PI / 2;
    pulseRing.position.y = 0.344;
    group.add(pulseRing);

    const auraCone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 0.78, 0.45, 20, 1, true),
      softGreenMat
    );
    auraCone.position.y = 0.55;
    group.add(auraCone);

    return { group, ring: pulseRing, auraCone };
  }

  // ==========================================================================
  // 5. SCULPTED CANYON ROCKS, DESERT SCRUB BUSHES, SATELLITE DISH & DUCT PIPES
  // ==========================================================================
  // 多段積層テラスと岩の割れ目を頂点スカルプトした自然キャニオン岩塊
  function buildSculptedCanyonRock(THREE, width, height, depth, mat, seed) {
    const geo = new THREE.CylinderGeometry(width * 0.36, width * 0.56, height, 14, 10);
    const pos = geo.attributes.position;
    const s = seed || 1;

    for (let i = 0; i < pos.count; i++) {
      let vx = pos.getX(i);
      let vy = pos.getY(i);
      let vz = pos.getZ(i);

      const ny = (vy + height * 0.5) / height; // 0..1
      const ang = Math.atan2(vz, vx);

      // 積層段差（strata ledges）＋縦方向の侵食割れ目
      const ledge = Math.sin(ny * Math.PI * 7 + s) * 0.09;
      const ridge =
        Math.sin(ang * 3 + s * 1.7) * 0.18 +
        Math.cos(ang * 5 - ny * 4 + s * 3.1) * 0.12 +
        Math.sin(ang * 8 + ny * 9) * 0.05;

      const radialScale = 1 + ledge + ridge;
      vx *= radialScale;
      vz *= radialScale * (depth / width);

      // 天面を自然な岩棚のようにフラット寄りの凹凸にする
      if (ny > 0.92) {
        vy += Math.sin(vx * 1.5 + vz * 1.3 + s) * 0.22;
      }

      pos.setXYZ(i, vx, vy + height * 0.5, vz);
    }

    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  // 乾燥地帯の砂漠ブッシュ（3枚目リファレンス建物の足元の草束！）
  let _bushMat = null;
  function buildDesertBush(THREE, scale) {
    if (!_bushMat) {
      _bushMat = new THREE.MeshStandardMaterial({
        color: 0x7b7f54,
        roughness: 0.9,
        metalness: 0.0,
        side: THREE.DoubleSide,
      });
    }
    const group = new THREE.Group();
    const bladeCount = 9;
    const bladeGeo = new THREE.ConeGeometry(0.11, 0.85, 4);
    bladeGeo.translate(0, 0.42, 0);

    for (let i = 0; i < bladeCount; i++) {
      const ang = (i / bladeCount) * Math.PI * 2 + (i % 2) * 0.2;
      const tilt = 0.28 + (i % 3) * 0.22;
      const blade = new THREE.Mesh(bladeGeo, _bushMat);
      blade.rotation.y = ang;
      blade.rotation.z = tilt;
      blade.scale.set(1, 0.7 + (i % 3) * 0.22, 0.35);
      group.add(blade);
    }
    group.scale.setScalar(scale || 1);
    return group;
  }

  // 屋上パラボラアンテナ（3枚目 ROW 3 リファレンス準拠！）
  function buildSatelliteDish(THREE) {
    const mats = getSharedCharMats(THREE);
    const group = new THREE.Group();

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 1.4, 10), mats.gunSteel);
    mast.position.y = 0.7;
    group.add(mast);

    const dishPivot = new THREE.Group();
    dishPivot.position.set(0, 1.5, 0);
    dishPivot.rotation.z = -0.52;
    dishPivot.rotation.y = 0.6;

    // パラボラ回転体ディッシュ
    const dishPts = [];
    for (let i = 0; i <= 8; i++) {
      const r = (i / 8) * 1.35;
      const y = r * r * 0.26;
      dishPts.push(new THREE.Vector2(r, y));
    }
    const dish = new THREE.Mesh(
      new THREE.LatheGeometry(dishPts, 22),
      new THREE.MeshStandardMaterial({
        color: 0xdbe2ea,
        roughness: 0.35,
        metalness: 0.5,
        side: THREE.DoubleSide,
      })
    );
    dish.castShadow = true;
    dishPivot.add(dish);

    // フィードホーン支柱
    const feedRod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.95, 8), mats.gunChrome);
    feedRod.position.y = 0.48;
    const feedTip = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), mats.gunAccentOrange);
    feedTip.position.y = 0.96;
    dishPivot.add(feedRod, feedTip);

    group.add(dishPivot);
    return { group, dishPivot };
  }

  // 建物外壁を這うL字工業ダクトパイプ（TubeGeometry）
  function buildIndustrialPipe(THREE, pointsArray, radius, mat) {
    const vecs = pointsArray.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
    const curve = new THREE.CatmullRomCurve3(vecs, false, 'catmullrom', 0.15);
    const geo = new THREE.TubeGeometry(curve, vecs.length * 8, radius || 0.22, 10, false);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    return mesh;
  }

  window.ApexModels = {
    extrudeSideProfile,
    extrudeXY,
    buildTacticalLegendModel,
    buildFirstPersonHandAndForearm,
    buildSupplyBinCapsule,
    buildOctagonalJumpPad,
    buildSculptedCanyonRock,
    buildDesertBush,
    buildSatelliteDish,
    buildIndustrialPipe,
  };
})();
