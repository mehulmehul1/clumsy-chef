export type SoundName =
  | 'uiMove'
  | 'uiConfirm'
  | 'hitLight'
  | 'hitHeavy'
  | 'explosion'
  | 'dash'
  | 'laser'
  | 'coin'
  | 'slap'
  | 'sizzle'
  | 'ding'
  | 'buzz'
  | 'airhorn'
  | 'countdown'
  | 'victoryFanfare';

export interface BistroGrooveOptions {
  fever: boolean;
  urgent: boolean;
  vipActive: boolean;
  relaxed: boolean;
}

const VOLUME_STORAGE_KEY = 'clumsy_chef_audio_v1';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private muted = false;
  private volume = 0.78; // 0..1 user-adjustable master volume
  private musicEnabled = true;

  // Continuous rising pitch oscillator for Dual Ready-Up / Rematch charge
  private chargeOsc: OscillatorNode | null = null;
  private chargeHarmonicOsc: OscillatorNode | null = null;
  private chargeGain: GainNode | null = null;

  // Continuous filtered-noise Grill Sizzle loop
  private sizzleSrc: AudioBufferSourceNode | null = null;
  private sizzleFilter: BiquadFilterNode | null = null;
  private sizzleGain: GainNode | null = null;
  private sizzleDuckGain: GainNode | null = null;
  private sizzleDuckUntil = 0;

  // Per-channel rate limiting (>= 35ms cooldown) to prevent rush-hour SFX muddying
  private readonly channelLastPlayed = new Map<string, number>();

  // Continuous pressurized Fire Extinguisher foam spray loop
  private foamSrc: AudioBufferSourceNode | null = null;
  private foamFilter: BiquadFilterNode | null = null;
  private foamGain: GainNode | null = null;

  constructor() {
    this.loadPreferences();
  }

  private loadPreferences(): void {
    try {
      const raw = window.localStorage.getItem(VOLUME_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { volume?: number; musicEnabled?: boolean; muted?: boolean };
      if (typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)) {
        this.volume = Math.max(0, Math.min(1, parsed.volume));
      }
      if (typeof parsed.musicEnabled === 'boolean') {
        this.musicEnabled = parsed.musicEnabled;
      }
      if (typeof parsed.muted === 'boolean') {
        this.muted = parsed.muted;
      }
    } catch {
      // Ignore storage failures
    }
  }

  private savePreferences(): void {
    try {
      window.localStorage.setItem(
        VOLUME_STORAGE_KEY,
        JSON.stringify({
          volume: this.volume,
          musicEnabled: this.musicEnabled,
          muted: this.muted,
        })
      );
    } catch {
      // Ignore storage failures
    }
  }

  public get isMuted(): boolean {
    return this.muted;
  }

  public get masterVolume(): number {
    return this.volume;
  }

  public get isMusicEnabled(): boolean {
    return this.musicEnabled;
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.volume > 0.01 && this.muted) {
      this.muted = false;
    }
    this.applyGainTargets();
    this.savePreferences();
  }

  public setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    this.applyGainTargets();
    this.savePreferences();
  }

  public toggleMusic(): boolean {
    this.setMusicEnabled(!this.musicEnabled);
    this.play('uiMove', this.musicEnabled ? 1.18 : 0.88);
    return this.musicEnabled;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    this.applyGainTargets();
    if (mute) {
      this.stopAllLoops();
    }
    this.savePreferences();
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    if (!this.muted) {
      this.play('uiMove', 1.15);
    }
    return this.muted;
  }

  private applyGainTargets(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.masterGain) {
      const target = this.muted ? 0 : this.volume * 0.85;
      this.masterGain.gain.setTargetAtTime(target, now, 0.018);
    }
    if (this.musicGain) {
      this.musicGain.gain.setTargetAtTime(this.musicEnabled ? 0.92 : 0, now, 0.03);
    }
  }

  public unlock(): void {
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();

        const compressor = this.ctx.createDynamicsCompressor();
        compressor.threshold.value = -14;
        compressor.knee.value = 18;
        compressor.ratio.value = 6;
        compressor.attack.value = 0.004;
        compressor.release.value = 0.14;

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : this.volume * 0.85;

        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = 1.0;

        this.sizzleDuckGain = this.ctx.createGain();
        this.sizzleDuckGain.gain.value = 1.0;

        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = this.musicEnabled ? 0.92 : 0;

        this.sizzleDuckGain.connect(this.sfxGain);
        this.sfxGain.connect(this.masterGain);
        this.musicGain.connect(this.masterGain);
        this.masterGain.connect(compressor);
        compressor.connect(this.ctx.destination);

        this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      }

      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    } catch {
      // Audio unavailable
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 2.0;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private pitchJitter(base = 1, spread = 0.06): number {
    return base * (1 + (Math.random() * 2 - 1) * spread);
  }

  /**
   * Per-channel rate limiter (>= 35ms cooldown) so rapid repeated bursts
   * do not stack into harsh clipping during hectic rush moments.
   */
  private canTriggerChannel(channel: string, cooldownMs = 38): boolean {
    if (!this.ctx) return true;
    const now = this.ctx.currentTime;
    const last = this.channelLastPlayed.get(channel);
    const minIntervalSec = Math.max(35, cooldownMs) * 0.001;
    if (last !== undefined && now >= last && now - last < minIntervalSec) {
      return false;
    }
    this.channelLastPlayed.set(channel, now);
    return true;
  }

  private getSoundCooldownMs(sound: SoundName): number {
    switch (sound) {
      case 'uiMove':
        return 35;
      case 'coin':
      case 'slap':
      case 'hitLight':
      case 'laser':
      case 'ding':
        return 40;
      case 'hitHeavy':
      case 'dash':
      case 'uiConfirm':
        return 45;
      case 'sizzle':
      case 'countdown':
      case 'explosion':
        return 55;
      case 'buzz':
        return 60;
      case 'airhorn':
        return 70;
      case 'victoryFanfare':
        return 120;
      default:
        return 38;
    }
  }

  /**
   * Subtle dynamic ducking (-4 dB default) on the continuous grill sizzle loop
   * whenever warning, fanfare, or service bell cues fire.
   */
  public duckGrillSizzle(durationSeconds = 0.45, attenuationDb = -4): void {
    if (!this.ctx || !this.sizzleDuckGain || this.ctx.state !== 'running') return;
    if (!this.sizzleSrc) return;
    const now = this.ctx.currentTime;
    const db = attenuationDb <= 0 ? attenuationDb : -attenuationDb;
    const targetGain = Math.max(0.1, Math.min(1, Math.pow(10, db / 20)));
    const holdUntil = Math.max(this.sizzleDuckUntil, now + Math.max(0.05, durationSeconds));
    this.sizzleDuckUntil = holdUntil;

    const g = this.sizzleDuckGain.gain;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(targetGain, now, 0.012);
    g.setTargetAtTime(1.0, holdUntil, 0.065);
  }

  private resetGrillSizzleDuck(): void {
    this.sizzleDuckUntil = 0;
    if (!this.ctx || !this.sizzleDuckGain) return;
    try {
      const now = this.ctx.currentTime;
      this.sizzleDuckGain.gain.cancelScheduledValues(now);
      this.sizzleDuckGain.gain.setTargetAtTime(1.0, now, 0.02);
    } catch {
      // ignore
    }
  }

  /** Immediately silence all continuous looping SFX (called on pause, shift end, map return, destroy) */
  public stopAllLoops(): void {
    this.stopChargeHum();
    this.stopGrillSizzle();
    this.stopFoamSpray();
    this.resetGrillSizzleDuck();
  }

  // --- Continuous Grill Sizzle (scales with active grill items & shifts higher/crackly near burn!) ---
  public updateGrillSizzle(intensity: number, burnDanger = 0): void {
    const clamped = Math.max(0, Math.min(1, intensity));
    if (this.muted || clamped <= 0.01) {
      this.stopGrillSizzle();
      return;
    }
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.ctx.state !== 'running') {
      return;
    }
    const now = this.ctx.currentTime;
    if (!this.sizzleSrc || !this.sizzleFilter || !this.sizzleGain) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 1.4;
      filter.frequency.setValueAtTime(4800, now);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.sizzleDuckGain ?? this.sfxGain);
      src.start(now, Math.random() * 0.8);

      this.sizzleSrc = src;
      this.sizzleFilter = filter;
      this.sizzleGain = gain;
    }

    const danger = Math.max(0, Math.min(1, burnDanger));
    const targetFreq = 4400 + danger * 2400 + Math.sin(now * 27) * (260 + danger * 550);
    const targetGain = 0.022 + clamped * 0.052 + danger * 0.032;
    this.sizzleFilter.frequency.setTargetAtTime(targetFreq, now, 0.04);
    this.sizzleFilter.Q.setTargetAtTime(1.2 + danger * 1.4, now, 0.05);
    this.sizzleGain.gain.setTargetAtTime(targetGain, now, 0.05);
  }

  public stopGrillSizzle(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.sizzleGain) {
      try {
        this.sizzleGain.gain.cancelScheduledValues(now);
        this.sizzleGain.gain.setTargetAtTime(0.0001, now, 0.025);
      } catch {
        // ignore
      }
    }
    const src = this.sizzleSrc;
    this.sizzleSrc = null;
    this.sizzleFilter = null;
    this.sizzleGain = null;
    if (src) {
      try {
        src.stop(now + 0.08);
      } catch {
        // ignore
      }
    }
  }

  // --- Continuous Pressurized Extinguisher Foam Spray (*PSSSSSHH!*) ---
  public updateFoamSpray(active: boolean): void {
    if (this.muted || !active) {
      this.stopFoamSpray();
      return;
    }
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.ctx.state !== 'running') {
      return;
    }
    const now = this.ctx.currentTime;
    if (!this.foamSrc || !this.foamFilter || !this.foamGain) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 0.85;
      filter.frequency.setValueAtTime(2200, now);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      src.start(now, Math.random() * 0.5);

      this.foamSrc = src;
      this.foamFilter = filter;
      this.foamGain = gain;
    }
    this.foamFilter.frequency.setTargetAtTime(2100 + Math.sin(now * 22) * 320, now, 0.03);
    this.foamGain.gain.setTargetAtTime(0.16, now, 0.03);
  }

  public stopFoamSpray(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.foamGain) {
      try {
        this.foamGain.gain.cancelScheduledValues(now);
        this.foamGain.gain.setTargetAtTime(0.0001, now, 0.02);
      } catch {
        // ignore
      }
    }
    const src = this.foamSrc;
    this.foamSrc = null;
    this.foamFilter = null;
    this.foamGain = null;
    if (src) {
      try {
        src.stop(now + 0.07);
      } catch {
        // ignore
      }
    }
  }

  public updateChargeHum(progress: number): void {
    if (this.muted || progress <= 0.01) {
      this.stopChargeHum();
      return;
    }
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') {
      return;
    }

    const now = this.ctx.currentTime;
    if (!this.chargeOsc || !this.chargeGain || !this.chargeHarmonicOsc) {
      this.chargeOsc = this.ctx.createOscillator();
      this.chargeHarmonicOsc = this.ctx.createOscillator();
      this.chargeGain = this.ctx.createGain();

      this.chargeOsc.type = 'triangle';
      this.chargeHarmonicOsc.type = 'sawtooth';

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1600, now);

      const harmonicGain = this.ctx.createGain();
      harmonicGain.gain.value = 0.25;

      this.chargeOsc.connect(this.chargeGain);
      this.chargeHarmonicOsc.connect(harmonicGain);
      harmonicGain.connect(filter);
      filter.connect(this.chargeGain);
      this.chargeGain.connect(this.sfxGain);

      this.chargeGain.gain.setValueAtTime(0.001, now);
      this.chargeOsc.start(now);
      this.chargeHarmonicOsc.start(now);
    }

    const clamped = Math.max(0, Math.min(1, progress));
    const freq = 220 + clamped * clamped * 680;
    this.chargeOsc.frequency.setTargetAtTime(freq, now, 0.02);
    this.chargeHarmonicOsc.frequency.setTargetAtTime(freq * 1.5, now, 0.02);
    this.chargeGain.gain.setTargetAtTime(0.08 + clamped * 0.14, now, 0.025);
  }

  public stopChargeHum(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.chargeGain) {
      try {
        this.chargeGain.gain.cancelScheduledValues(now);
        this.chargeGain.gain.setTargetAtTime(0.0001, now, 0.02);
      } catch {
        // ignore
      }
    }
    const osc1 = this.chargeOsc;
    const osc2 = this.chargeHarmonicOsc;
    this.chargeOsc = null;
    this.chargeHarmonicOsc = null;
    this.chargeGain = null;

    if (osc1) {
      try {
        osc1.stop(now + 0.06);
      } catch {
        // ignore
      }
    }
    if (osc2) {
      try {
        osc2.stop(now + 0.06);
      } catch {
        // ignore
      }
    }
  }

  // =========================================================================
  // BESPOKE KITCHEN FOLEY SFX (Pillar 3)
  // =========================================================================

  /** Ascending-pitch crunchy knife chop (step 1..3; step 3 adds sparkle ding!) */
  public playChop(step = 3): void {
    if (this.muted) return;
    if (!this.ctx || !this.sfxGain) this.unlock();
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    if (!this.canTriggerChannel('chop', 38)) return;
    const ctx = this.ctx;
    const out = this.sfxGain;
    const now = ctx.currentTime;
    const mult = 1 + Math.min(3, Math.max(0, step - 1)) * 0.16;

    // Wooden cutting board thock
    const wood = ctx.createOscillator();
    const wGain = ctx.createGain();
    wood.type = 'triangle';
    wood.frequency.setValueAtTime(260 * mult, now);
    wood.frequency.exponentialRampToValueAtTime(95 * mult, now + 0.055);
    wGain.gain.setValueAtTime(0.32, now);
    wGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    wood.connect(wGain);
    wGain.connect(out);
    wood.start(now);
    wood.stop(now + 0.075);

    // Crisp crunchy vegetable slice noise burst
    this.triggerNoiseBurst(now, 0.075, 2900 * mult, 'bandpass', 0.34);

    // Sparkle ding on completion!
    if (step >= 3) {
      const sparkle = ctx.createOscillator();
      const sGain = ctx.createGain();
      sparkle.type = 'sine';
      sparkle.frequency.setValueAtTime(1174.66, now + 0.03);
      sparkle.frequency.setValueAtTime(1567.98, now + 0.085);
      sGain.gain.setValueAtTime(0.001, now + 0.03);
      sGain.gain.linearRampToValueAtTime(0.16, now + 0.045);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      sparkle.connect(sGain);
      sGain.connect(out);
      sparkle.start(now + 0.03);
      sparkle.stop(now + 0.3);
    }
  }

  /** Wet squishy ingredient plop whose pitch steps up with each stacked burger layer! */
  public playPlop(layerIndex = 1): void {
    if (this.muted) return;
    if (!this.ctx || !this.sfxGain) this.unlock();
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    if (!this.canTriggerChannel('plop', 35)) return;
    const ctx = this.ctx;
    const out = this.sfxGain;
    const now = ctx.currentTime;
    const semi = Math.pow(2, Math.min(12, Math.max(0, layerIndex - 1)) / 12);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(190 * semi, now);
    osc.frequency.exponentialRampToValueAtTime(420 * semi, now + 0.055);
    osc.frequency.exponentialRampToValueAtTime(280 * semi, now + 0.11);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.13);

    // Tiny wet squish transient
    this.triggerNoiseBurst(now, 0.04, 1500 * semi, 'bandpass', 0.12);
  }

  /** Crisp glove-catch *THWIP!* + sparkle for Alley-Oop catches! */
  public playCatch(): void {
    if (this.muted) return;
    if (!this.ctx || !this.sfxGain) this.unlock();
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    if (!this.canTriggerChannel('catch', 40)) return;
    const ctx = this.ctx;
    const out = this.sfxGain;
    const now = ctx.currentTime;

    // Leather glove snap
    this.triggerNoiseBurst(now, 0.055, 2400, 'bandpass', 0.36);

    // Rising upward thwip
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.08);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.11);

    // Golden sparkle chord
    [880, 1108.73, 1318.51].forEach((freq, idx) => {
      const t = now + 0.03 + idx * 0.035;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      o.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + 0.24);
    });
  }

  /** Crisp brass Serving Bell DING! + Cash Register KA-CHING! */
  public playServeChing(isBig = false): void {
    if (this.muted) return;
    if (!this.ctx || !this.sfxGain) this.unlock();
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    if (!this.canTriggerChannel('serveChing', 45)) return;
    const ctx = this.ctx;
    const out = this.sfxGain;
    const now = ctx.currentTime;

    this.duckGrillSizzle(isBig ? 0.62 : 0.48, -4);

    // 1. Brass service bell ding
    this.play('ding', isBig ? 1.08 : 1.0);

    // 2. Mechanical cash register drawer click + metallic ka-ching shimmer
    this.triggerNoiseBurst(now + 0.09, 0.045, 3600, 'highpass', 0.24);
    const chingNotes = isBig ? [1318.51, 1567.98, 2093.0] : [1318.51, 1760.0];
    chingNotes.forEach((f, idx) => {
      const t = now + 0.11 + idx * 0.055;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.2, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      o.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + 0.38);
    });
  }

  /** Comedic frantic rat squeak! */
  public playRatSqueak(): void {
    if (this.muted) return;
    if (!this.ctx || !this.sfxGain) this.unlock();
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    if (!this.canTriggerChannel('ratSqueak', 55)) return;
    const ctx = this.ctx;
    const out = this.sfxGain;
    const now = ctx.currentTime;

    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.095;
      this.triggerNoiseBurst(t, 0.022, 3800 + i * 400, 'bandpass', 0.07, 2.4);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1650 + i * 220, t);
      osc.frequency.exponentialRampToValueAtTime(2850 + i * 260, t + 0.04);
      osc.frequency.exponentialRampToValueAtTime(1900, t + 0.08);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.16, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.09);
    }
  }

  /** Cartoon hollow *BONK!* when slapping the rat away */
  public playBonk(): void {
    if (this.muted) return;
    if (!this.ctx || !this.sfxGain) this.unlock();
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    if (!this.canTriggerChannel('bonk', 40)) return;
    const ctx = this.ctx;
    const out = this.sfxGain;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(145, now + 0.12);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.18);
    gain.gain.setValueAtTime(0.42, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.22);

    this.triggerNoiseBurst(now, 0.055, 1900, 'bandpass', 0.28);
  }

  /** Soft urgent kitchen timer / burn telegraph beep */
  public playBurnBeep(urgency = 1): void {
    if (this.muted) return;
    if (!this.ctx || !this.sfxGain) this.unlock();
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    if (!this.canTriggerChannel('burnBeep', 65)) return;
    const ctx = this.ctx;
    const out = this.sfxGain;
    const now = ctx.currentTime;

    this.duckGrillSizzle(0.24, -4);

    // Crisp piezo click transient so burn telegraphs cut cleanly through kitchen sizzle
    this.triggerNoiseBurst(now, 0.018, 3600, 'highpass', 0.08);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(860 + urgency * 240, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.115, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  public play(sound: SoundName, pitchScale = 1): void {
    if (this.muted) return;
    if (!this.ctx || !this.sfxGain) {
      this.unlock();
    }
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    if (!this.canTriggerChannel(sound, this.getSoundCooldownMs(sound))) return;

    const ctx = this.ctx;
    const out = this.sfxGain;
    const now = ctx.currentTime;

    switch (sound) {
      case 'uiMove': {
        const p = this.pitchJitter(pitchScale, 0.04);
        this.triggerNoiseBurst(now, 0.018, 3400 * p, 'bandpass', 0.055, 2.2);
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(420 * p, now);
        osc.frequency.exponentialRampToValueAtTime(660 * p, now + 0.055);
        gain.gain.setValueAtTime(0.18, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.07);
        break;
      }

      case 'uiConfirm': {
        this.duckGrillSizzle(0.32, -4);
        this.triggerNoiseBurst(now, 0.024, 4200 * pitchScale, 'highpass', 0.07);
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((freq, idx) => {
          const t = now + idx * 0.045;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = idx === notes.length - 1 ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(freq * pitchScale, t);
          gain.gain.setValueAtTime(0.001, t);
          gain.gain.linearRampToValueAtTime(0.18, t + 0.01);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
          osc.connect(gain);
          gain.connect(out);
          osc.start(t);
          osc.stop(t + 0.24);
        });
        break;
      }

      case 'hitLight': {
        const p = this.pitchJitter(pitchScale, 0.09);
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(240 * p, now);
        osc.frequency.exponentialRampToValueAtTime(68 * p, now + 0.08);
        gain.gain.setValueAtTime(0.32, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.1);

        this.triggerNoiseBurst(now, 0.06, 1800 * p, 'bandpass', 0.18);
        break;
      }

      case 'hitHeavy': {
        const p = this.pitchJitter(pitchScale, 0.07);
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(175 * p, now);
        osc.frequency.exponentialRampToValueAtTime(38 * p, now + 0.18);

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(900, now);
        filter.frequency.exponentialRampToValueAtTime(140, now + 0.18);

        gain.gain.setValueAtTime(0.45, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.22);

        this.triggerNoiseBurst(now, 0.14, 950 * p, 'lowpass', 0.34);
        break;
      }

      case 'explosion': {
        this.duckGrillSizzle(0.48, -4);
        const p = this.pitchJitter(pitchScale, 0.08);
        const sub = ctx.createOscillator();
        const subGain = ctx.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(120 * p, now);
        sub.frequency.exponentialRampToValueAtTime(26, now + 0.45);
        subGain.gain.setValueAtTime(0.55, now);
        subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
        sub.connect(subGain);
        subGain.connect(out);
        sub.start(now);
        sub.stop(now + 0.5);

        if (this.noiseBuffer) {
          const src = ctx.createBufferSource();
          src.buffer = this.noiseBuffer;
          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(2200 * p, now);
          filter.frequency.exponentialRampToValueAtTime(140, now + 0.52);
          const nGain = ctx.createGain();
          nGain.gain.setValueAtTime(0.42, now);
          nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
          src.connect(filter);
          filter.connect(nGain);
          nGain.connect(out);
          src.start(now);
          src.stop(now + 0.58);
        }
        break;
      }

      case 'dash': {
        const p = this.pitchJitter(pitchScale, 0.06);
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(280 * p, now);
        osc.frequency.exponentialRampToValueAtTime(840 * p, now + 0.13);
        gain.gain.setValueAtTime(0.18, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.17);

        if (this.noiseBuffer) {
          const src = ctx.createBufferSource();
          src.buffer = this.noiseBuffer;
          const filter = ctx.createBiquadFilter();
          filter.type = 'bandpass';
          filter.Q.value = 2.2;
          filter.frequency.setValueAtTime(700 * p, now);
          filter.frequency.exponentialRampToValueAtTime(3200 * p, now + 0.16);
          const nGain = ctx.createGain();
          nGain.gain.setValueAtTime(0.24, now);
          nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
          src.connect(filter);
          filter.connect(nGain);
          nGain.connect(out);
          src.start(now);
          src.stop(now + 0.2);
        }
        break;
      }

      case 'laser': {
        const p = this.pitchJitter(pitchScale, 0.08);
        this.triggerNoiseBurst(now, 0.032, 3200 * p, 'bandpass', 0.16, 2.5);
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(1380 * p, now);
        osc.frequency.exponentialRampToValueAtTime(190 * p, now + 0.13);

        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.Q.value = 3;
        filter.frequency.setValueAtTime(1800 * p, now);
        filter.frequency.exponentialRampToValueAtTime(400 * p, now + 0.13);

        gain.gain.setValueAtTime(0.24, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.15);
        break;
      }

      case 'coin': {
        // Layered metallic coin chime (filtered triangle body + shimmer partial + crisp strike transient)
        const p = this.pitchJitter(pitchScale, 0.04);
        this.triggerNoiseBurst(now, 0.02, 5200 * p, 'highpass', 0.09);

        const osc = ctx.createOscillator();
        const overtone = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        const oGain = ctx.createGain();

        osc.type = 'triangle';
        overtone.type = 'sine';
        osc.frequency.setValueAtTime(987.77 * p, now);
        osc.frequency.setValueAtTime(1318.51 * p, now + 0.065);
        overtone.frequency.setValueAtTime(1975.53 * p, now);
        overtone.frequency.setValueAtTime(2637.02 * p, now + 0.065);

        filter.type = 'lowpass';
        filter.frequency.value = 5400;

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.19, now + 0.006);
        gain.gain.setValueAtTime(0.18, now + 0.065);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

        oGain.gain.setValueAtTime(0.08, now);
        oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

        osc.connect(filter);
        overtone.connect(oGain);
        oGain.connect(filter);
        filter.connect(gain);
        gain.connect(out);
        osc.start(now);
        overtone.start(now);
        osc.stop(now + 0.32);
        overtone.stop(now + 0.26);
        break;
      }

      case 'slap': {
        const p = this.pitchJitter(pitchScale, 0.1);
        this.triggerNoiseBurst(now, 0.08, 2200 * p, 'bandpass', 0.44);
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(340 * p, now);
        osc.frequency.exponentialRampToValueAtTime(95 * p, now + 0.075);
        gain.gain.setValueAtTime(0.32, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.09);
        break;
      }

      case 'sizzle': {
        if (this.noiseBuffer) {
          const p = this.pitchJitter(pitchScale, 0.08);
          const src = ctx.createBufferSource();
          src.buffer = this.noiseBuffer;
          const filter = ctx.createBiquadFilter();
          filter.type = 'highpass';
          filter.frequency.value = 4200 * p;

          const gain = ctx.createGain();
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(0.16, now + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

          src.connect(filter);
          filter.connect(gain);
          gain.connect(out);
          src.start(now, Math.random() * 0.5);
          src.stop(now + 0.3);
        }
        break;
      }

      case 'ding': {
        this.duckGrillSizzle(0.45, -4);
        const p = this.pitchJitter(pitchScale, 0.02);
        // Subtle brass mallet tap transient
        this.triggerNoiseBurst(now, 0.018, 4800 * p, 'highpass', 0.085);
        const partials = [
          { ratio: 1, amp: 0.24, decay: 0.72 },
          { ratio: 2.02, amp: 0.12, decay: 0.48 },
          { ratio: 3.18, amp: 0.07, decay: 0.26 },
        ];
        partials.forEach((part) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(1480 * part.ratio * p, now);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(part.amp, now + 0.003);
          gain.gain.exponentialRampToValueAtTime(0.0008, now + part.decay);
          osc.connect(gain);
          gain.connect(out);
          osc.start(now);
          osc.stop(now + part.decay + 0.02);
        });
        break;
      }

      case 'buzz': {
        this.duckGrillSizzle(0.36, -4);
        // Short filtered rasp transient on error buzzer attack
        this.triggerNoiseBurst(now, 0.055, 780 * pitchScale, 'bandpass', 0.15, 2.0);
        const freqs = [110, 117];
        freqs.forEach((f) => {
          const osc = ctx.createOscillator();
          const filter = ctx.createBiquadFilter();
          const gain = ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(f * pitchScale, now);
          filter.type = 'lowpass';
          filter.frequency.value = 680;
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(0.18, now + 0.01);
          gain.gain.setValueAtTime(0.18, now + 0.24);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
          osc.connect(filter);
          filter.connect(gain);
          gain.connect(out);
          osc.start(now);
          osc.stop(now + 0.36);
        });
        break;
      }

      case 'airhorn': {
        this.duckGrillSizzle(0.55, -4);
        const p = this.pitchJitter(pitchScale, 0.03);
        // Pressurized air-blast transient at horn onset
        this.triggerNoiseBurst(now, 0.085, 1950 * p, 'bandpass', 0.2, 1.5);
        const freqs = [392, 493.88, 587.33, 783.99];
        freqs.forEach((f, i) => {
          const osc = ctx.createOscillator();
          const filter = ctx.createBiquadFilter();
          const gain = ctx.createGain();
          osc.type = 'sawtooth';
          const detune = (i % 2 === 0 ? 1 : -1) * 6;
          osc.detune.value = detune;
          osc.frequency.setValueAtTime(f * 0.92 * p, now);
          osc.frequency.exponentialRampToValueAtTime(f * p, now + 0.045);

          filter.type = 'bandpass';
          filter.Q.value = 1.4;
          filter.frequency.value = 1650;

          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(0.13, now + 0.02);
          gain.gain.setValueAtTime(0.12, now + 0.36);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.56);

          osc.connect(filter);
          filter.connect(gain);
          gain.connect(out);
          osc.start(now);
          osc.stop(now + 0.58);
        });
        break;
      }

      case 'countdown': {
        const isGo = pitchScale > 1.3;
        this.duckGrillSizzle(isGo ? 0.38 : 0.2, -4);
        const baseFreq = isGo ? 880 : 440 * pitchScale;
        this.triggerNoiseBurst(now, 0.022, isGo ? 3200 : 2100, 'bandpass', isGo ? 0.14 : 0.08, 2.2);
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = isGo ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(baseFreq, now);
        if (isGo) {
          osc.frequency.setValueAtTime(1174.66, now + 0.08);
        }
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.24, now + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.001, now + (isGo ? 0.36 : 0.16));
        osc.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + (isGo ? 0.38 : 0.18));
        break;
      }

      case 'victoryFanfare': {
        this.duckGrillSizzle(0.92, -4);
        const melody = [
          { freq: 523.25, t: 0, dur: 0.12 },
          { freq: 659.25, t: 0.11, dur: 0.12 },
          { freq: 783.99, t: 0.22, dur: 0.14 },
          { freq: 1046.5, t: 0.35, dur: 0.55 },
        ];
        melody.forEach((n, idx) => {
          const start = now + n.t;
          this.triggerNoiseBurst(
            start,
            idx === melody.length - 1 ? 0.055 : 0.025,
            2400 + idx * 450,
            'bandpass',
            idx === melody.length - 1 ? 0.14 : 0.09,
            1.8
          );
          const osc = ctx.createOscillator();
          const sub = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          sub.type = 'sawtooth';
          osc.frequency.setValueAtTime(n.freq * pitchScale, start);
          sub.frequency.setValueAtTime(n.freq * 0.5 * pitchScale, start);

          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.value = 2600;

          gain.gain.setValueAtTime(0.001, start);
          gain.gain.linearRampToValueAtTime(0.2, start + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.001, start + n.dur);

          osc.connect(filter);
          sub.connect(filter);
          filter.connect(gain);
          gain.connect(out);
          osc.start(start);
          sub.start(start);
          osc.stop(start + n.dur + 0.04);
          sub.stop(start + n.dur + 0.04);
        });
        break;
      }
    }
  }

  public playFoam(): void {
    if (this.muted) return;
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running' || !this.noiseBuffer) return;
    if (!this.canTriggerChannel('foam', 45)) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.9;
    filter.frequency.setValueAtTime(1600 + Math.random() * 500, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now, Math.random() * 0.6);
    src.stop(now + 0.15);
  }

  /**
   * Dynamic Bistro Jazz / Marimba Soundtrack Groove (16-step bar)
   * - Plucked upright bass walking line on beats 0, 2, 4, 6...
   * - Playful wooden marimba/pizzicato melody
   * - Soft jazzy brush hi-hat rhythm
   * - Extra upbeat shaker/woodblock percussion when Fever or VIP Rush is active
   * - Key lifts up a whole step during Final 30s Last Call!
   */
  public playBistroGrooveStep(step: number, opts: BistroGrooveOptions): void {
    if (this.muted || !this.musicEnabled) return;
    if (!this.ctx || !this.musicGain || this.ctx.state !== 'running') return;

    const ctx = this.ctx;
    const out = this.musicGain;
    const now = ctx.currentTime;
    const barStep = step % 16;
    const keyShift = opts.urgent ? 1.12246 : 1.0; // Up a whole tone for Last Call tension!

    // 1. Warm Plucked Upright Bass (walking Cmaj7 -> Am7 -> Dm7 -> G7)
    const walkingBass = [
      130.81, 0, 164.81, 0, // C3, E3
      196.0, 0, 220.0, 0,   // G3, A3
      146.83, 0, 174.61, 0, // D3, F3
      196.0, 0, 146.83, 0,  // G3, D3
    ];
    const bassFreq = walkingBass[barStep];
    if (bassFreq > 0) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(bassFreq * keyShift, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(520, now);
      filter.frequency.exponentialRampToValueAtTime(190, now + 0.2);

      const bassVol = opts.fever ? 0.125 : 0.095;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(bassVol, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.26);
    }

    // 2. Bouncy Wooden Marimba / Pizzicato Bistro Melody
    const marimbaPhraseA = [
      523.25, 0, 659.25, 587.33,
      523.25, 0, 440.0, 493.88,
      587.33, 0, 698.46, 659.25,
      587.33, 523.25, 493.88, 0,
    ];
    const marimbaPhraseB = [
      659.25, 0, 783.99, 659.25,
      587.33, 523.25, 440.0, 0,
      587.33, 659.25, 698.46, 783.99,
      880.0, 0, 783.99, 0,
    ];
    const phrase = (Math.floor(step / 16) % 2 === 0) ? marimbaPhraseA : marimbaPhraseB;
    const leadFreq = phrase[barStep];
    if (leadFreq > 0) {
      const osc = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const gain = ctx.createGain();
      const oGain = ctx.createGain();

      osc.type = 'sine';
      overtone.type = 'triangle';
      osc.frequency.setValueAtTime(leadFreq * keyShift, now);
      overtone.frequency.setValueAtTime(leadFreq * 4 * keyShift, now);

      const vol = opts.fever ? 0.072 : opts.urgent ? 0.068 : 0.052;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.16);

      oGain.gain.setValueAtTime(vol * 0.25, now);
      oGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.045);

      osc.connect(gain);
      overtone.connect(oGain);
      oGain.connect(gain);
      gain.connect(out);

      osc.start(now);
      overtone.start(now);
      osc.stop(now + 0.18);
      overtone.stop(now + 0.06);
    }

    // 3. Light Jazz Brush Hi-Hat Rhythm (offbeats & swing)
    if (this.noiseBuffer && (barStep % 2 === 1 || opts.fever || opts.urgent)) {
      const isSwungAccent = barStep % 4 === 2;
      const brushVol = isSwungAccent ? 0.04 : opts.relaxed ? 0.016 : 0.025;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = isSwungAccent ? 6200 : 7800;

      const bGain = ctx.createGain();
      bGain.gain.setValueAtTime(brushVol, now);
      bGain.gain.exponentialRampToValueAtTime(0.0008, now + (isSwungAccent ? 0.07 : 0.04));

      src.connect(hp);
      hp.connect(bGain);
      bGain.connect(out);
      src.start(now, Math.random() * 0.6);
      src.stop(now + 0.08);
    }

    // 4. Energetic Fever / VIP Rush Extra Percussion Layer (syncopated woodblock + warm chord stab!)
    if ((opts.fever || opts.vipActive || opts.urgent) && (barStep % 4 === 0 || barStep % 8 === 6)) {
      const wb = ctx.createOscillator();
      const wbGain = ctx.createGain();
      wb.type = 'sine';
      wb.frequency.setValueAtTime((barStep % 4 === 0 ? 780 : 1040) * keyShift, now);
      wb.frequency.exponentialRampToValueAtTime(520 * keyShift, now + 0.045);
      wbGain.gain.setValueAtTime(opts.fever ? 0.075 : 0.052, now);
      wbGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.055);
      wb.connect(wbGain);
      wbGain.connect(out);
      wb.start(now);
      wb.stop(now + 0.065);
    }
  }

  /** Backward-compatible wrapper */
  public playKitchenBeat(step: number, urgent: boolean): void {
    this.playBistroGrooveStep(step, { fever: false, urgent, vipActive: false, relaxed: false });
  }

  private triggerNoiseBurst(
    startTime: number,
    duration: number,
    freq: number,
    filterType: BiquadFilterType,
    volume: number,
    q = 1.6
  ): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freq;
    if (filterType === 'bandpass') {
      filter.Q.value = q;
    }

    const gain = this.ctx.createGain();
    if (duration >= 0.025) {
      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.linearRampToValueAtTime(volume, startTime + 0.003);
    } else {
      gain.gain.setValueAtTime(volume, startTime);
    }
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(startTime, Math.random() * 0.4);
    src.stop(startTime + duration + 0.02);
  }
}
