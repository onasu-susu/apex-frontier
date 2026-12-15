// ============================================================================
// APEX FRONTIER — Procedural Web Audio Synthesizer & Spatial FX Engine
// 外部音声ファイル0バイトで銃声・キャニオン残響・シールド破砕音等をリアルタイム合成
// ============================================================================
(function () {
  'use strict';

  class ApexAudioEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.dryBus = null;
      this.reverbBus = null;
      this.noiseBuffer = null;
      this.volume = 0.8;
      this.slideNodes = null;
    }

    init() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return;
      }
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();

      // マスターコンプレッサー（銃声の音圧感を高めクリップを防ぐ）
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 12;
      comp.ratio.value = 6;
      comp.attack.value = 0.002;
      comp.release.value = 0.16;

      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;

      this.dryBus = this.ctx.createGain();
      this.dryBus.gain.value = 1.0;

      // キャニオンの屋外リバーブ生成
      const convolver = this.ctx.createConvolver();
      convolver.buffer = this._createCanyonImpulse(1.35, 3.2);
      this.reverbBus = this.ctx.createGain();
      this.reverbBus.gain.value = 0.26;

      this.dryBus.connect(comp);
      this.reverbBus.connect(convolver);
      convolver.connect(comp);
      comp.connect(this.master);
      this.master.connect(this.ctx.destination);

      this.noiseBuffer = this._createNoiseBuffer(2.0);
    }

    setVolume(v) {
      this.volume = Math.max(0, Math.min(1, v));
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
      }
    }

    _createNoiseBuffer(seconds) {
      const len = Math.floor(this.ctx.sampleRate * seconds);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      return buf;
    }

    _createCanyonImpulse(duration, decay) {
      const rate = this.ctx.sampleRate;
      const len = Math.floor(rate * duration);
      const buf = this.ctx.createBuffer(2, len, rate);
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch);
        for (let i = 0; i < len; i++) {
          const t = i / len;
          const env = Math.pow(1 - t, decay);
          // 初期反射＋キャニオン遅延エコー
          const slap = i > rate * 0.09 && i < rate * 0.14 ? 1.35 : 1.0;
          d[i] = (Math.random() * 2 - 1) * env * slap * 0.5;
        }
      }
      return buf;
    }

    _noise(duration, filterType, freqStart, freqEnd, q, gainVal, toReverb) {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = filterType;
      filter.Q.value = q || 1;
      filter.frequency.setValueAtTime(freqStart, t);
      if (freqEnd && freqEnd !== freqStart) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t + duration);
      }

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(gainVal, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + duration);

      src.connect(filter);
      filter.connect(g);
      g.connect(this.dryBus);
      if (toReverb) g.connect(this.reverbBus);

      src.start(t);
      src.stop(t + duration + 0.02);
    }

    _tone(type, fStart, fEnd, duration, gainVal, delaySec, toReverb) {
      if (!this.ctx) return;
      const t = this.ctx.currentTime + (delaySec || 0);
      const osc = this.ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(fStart, t);
      if (fEnd && fEnd !== fStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), t + duration);
      }

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(gainVal, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0008, t + duration);

      osc.connect(g);
      g.connect(this.dryBus);
      if (toReverb) g.connect(this.reverbBus);

      osc.start(t);
      osc.stop(t + duration + 0.02);
    }

    // 武器発砲サウンド
    playGunshot(weaponId, isChoked) {
      this.init();
      if (!this.ctx) return;

      if (weaponId === 'r301') {
        // R-301: 歯切れの良いアサルトカービン銃声＋金属ボルト＋薬莢落下
        this._noise(0.11, 'bandpass', 2400, 620, 0.9, 0.65, true);
        this._noise(0.045, 'highpass', 3800, 1800, 1.2, 0.32, false);
        this._tone('triangle', 165, 48, 0.09, 0.62, 0, false);
        // ボルトの金属クリック
        this._tone('square', 1950, 920, 0.022, 0.09, 0.015, false);
        // 薬莢が落ちる音（確率）
        if (Math.random() < 0.45) {
          const d = 0.22 + Math.random() * 0.14;
          this._tone('sine', 4200 + Math.random() * 900, 3600, 0.035, 0.035, d, false);
        }
      } else if (weaponId === 'peacebreaker') {
        // Peacebreaker: 重厚エネルギーショットガン爆発＋SFチャープ＋レバーコック
        this._noise(0.26, 'lowpass', 3200, 260, 1.1, 0.95, true);
        this._tone('sine', 125, 34, 0.22, 0.85, 0, true);
        this._tone('sawtooth', isChoked ? 1680 : 980, 240, 0.15, 0.34, 0, true);
        // レバーアクションのコッキング音
        this._noise(0.05, 'bandpass', 2800, 2200, 3.0, 0.18, false);
        this._tone('triangle', 760, 1180, 0.06, 0.11, 0.32, false);
        this._tone('triangle', 1240, 680, 0.05, 0.11, 0.42, false);
      } else if (weaponId === 'winghawk') {
        // Winghawk: 大口径ヘビーマグナム砲撃音
        this._noise(0.22, 'bandpass', 1800, 380, 0.8, 0.88, true);
        this._noise(0.06, 'highpass', 4200, 2000, 1.4, 0.42, true);
        this._tone('triangle', 210, 42, 0.18, 0.85, 0, true);
        this._tone('sawtooth', 620, 140, 0.11, 0.28, 0.005, false);
      }
    }

    // 敵の発砲音（距離減衰付き）
    playEnemyShot(distance) {
      if (!this.ctx) return;
      const att = Math.max(0.04, Math.min(0.45, 14 / Math.max(8, distance)));
      this._noise(0.11, 'bandpass', 1700, 520, 1.1, att, true);
      this._tone('triangle', 150, 55, 0.08, att * 0.7, 0, false);
    }

    playDryFire() {
      this.init();
      this._tone('square', 1400, 700, 0.03, 0.16, 0, false);
    }

    playReload(stage) {
      this.init();
      if (stage === 'out') {
        this._noise(0.06, 'bandpass', 2100, 1200, 2.2, 0.2, false);
        this._tone('triangle', 620, 340, 0.07, 0.16, 0, false);
      } else if (stage === 'in') {
        this._noise(0.05, 'bandpass', 2600, 1900, 2.5, 0.24, false);
        this._tone('triangle', 420, 880, 0.06, 0.2, 0, false);
      } else if (stage === 'bolt') {
        this._tone('sawtooth', 1100, 1750, 0.045, 0.16, 0, false);
        this._tone('square', 2200, 1300, 0.035, 0.14, 0.055, false);
      }
    }

    // Apex特有のヒットサウンド（シールド / シールドクラック / 肉体 / ヘッドショット / キル）
    playHit(opts) {
      this.init();
      if (!this.ctx) return;

      if (opts.headshot) {
        this._tone('sine', 2450, 3100, 0.09, 0.34, 0, false);
        this._tone('triangle', 1620, 2100, 0.07, 0.24, 0.015, false);
      } else if (opts.shieldHit) {
        this._tone('sine', 1320, 1680, 0.055, 0.22, 0, false);
        this._noise(0.04, 'bandpass', 3600, 2400, 2.8, 0.16, false);
      } else {
        // 肉体ヒット（重みのあるサッド音）
        this._tone('triangle', 320, 120, 0.055, 0.26, 0, false);
        this._noise(0.035, 'lowpass', 1400, 600, 1.0, 0.2, false);
      }

      // シールド破壊（パリーーン！！）
      if (opts.cracked) {
        this._noise(0.28, 'highpass', 3200, 5800, 1.8, 0.48, true);
        this._tone('sawtooth', 2600, 740, 0.24, 0.3, 0, true);
        this._tone('sine', 3400, 1850, 0.16, 0.28, 0.03, false);
        this._tone('sine', 2900, 1200, 0.18, 0.22, 0.07, false);
      }

      // キル確定サウンド（シャキーン！）
      if (opts.killed) {
        this._tone('sine', 987.77, 987.77, 0.12, 0.26, 0.02, false);
        this._tone('sine', 1479.98, 1975.53, 0.22, 0.32, 0.07, true);
      }
    }

    playFootstep(isSprint) {
      if (!this.ctx) return;
      const g = isSprint ? 0.12 : 0.07;
      this._noise(0.055, 'bandpass', 750 + Math.random() * 220, 380, 1.4, g, false);
      this._tone('sine', 95, 48, 0.045, g * 0.9, 0, false);
    }

    startSlideSound() {
      this.init();
      if (!this.ctx || this.slideNodes) return;
      const t = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1450, t);
      filter.Q.value = 1.1;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.22, t + 0.06);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.dryBus);
      src.start(t);

      this.slideNodes = { src, gain, filter };
    }

    stopSlideSound() {
      if (!this.ctx || !this.slideNodes) return;
      const { src, gain } = this.slideNodes;
      const t = this.ctx.currentTime;
      gain.gain.setTargetAtTime(0.0001, t, 0.04);
      try {
        src.stop(t + 0.15);
      } catch (_) {
        // ignore
      }
      this.slideNodes = null;
    }

    playJumpPad() {
      this.init();
      this._tone('sawtooth', 160, 920, 0.28, 0.35, 0, true);
      this._noise(0.25, 'bandpass', 800, 3400, 1.5, 0.32, true);
    }

    playZiplineAttach() {
      this.init();
      this._tone('triangle', 540, 1120, 0.11, 0.24, 0, false);
      this._noise(0.09, 'bandpass', 2400, 3200, 2.2, 0.18, false);
    }

    playAbility(type) {
      this.init();
      if (type === 'phantom_q') {
        this._tone('sine', 620, 180, 0.38, 0.32, 0, true);
        this._noise(0.35, 'bandpass', 1800, 420, 2.0, 0.25, true);
      } else if (type === 'volt_q') {
        this._tone('sawtooth', 420, 1340, 0.18, 0.24, 0, false);
        this._noise(0.14, 'highpass', 3200, 5200, 1.4, 0.18, false);
      } else if (type === 'pulse_q') {
        this._tone('sine', 280, 880, 0.52, 0.34, 0, true);
        this._tone('triangle', 560, 1320, 0.45, 0.2, 0.05, true);
      } else if (type === 'ult') {
        this._tone('sawtooth', 220, 660, 0.42, 0.32, 0, true);
        this._tone('sine', 440, 1320, 0.48, 0.28, 0.08, true);
      }
    }

    playShieldChargeTick(progress) {
      this.init();
      const f = 520 + progress * 860;
      this._tone('sine', f, f + 60, 0.07, 0.12, 0, false);
    }

    playShieldCharged() {
      this.init();
      this._tone('sine', 880, 1320, 0.14, 0.28, 0, false);
      this._tone('sine', 1320, 1760, 0.22, 0.28, 0.08, true);
    }

    playSupplyBin() {
      this.init();
      this._tone('triangle', 320, 540, 0.16, 0.22, 0, false);
      this._noise(0.22, 'bandpass', 1200, 2600, 1.8, 0.2, false);
    }

    playExplosion() {
      this.init();
      this._noise(0.55, 'lowpass', 1800, 120, 0.9, 0.95, true);
      this._tone('sine', 110, 28, 0.48, 0.9, 0, true);
    }

    playChampionFanfare() {
      this.init();
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, idx) => {
        this._tone('triangle', n, n, 0.42, 0.26, idx * 0.13, true);
      });
    }
  }

  window.ApexAudio = new ApexAudioEngine();
})();
