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

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  // Continuous rising pitch oscillator for Dual Ready-Up charge
  private chargeOsc: OscillatorNode | null = null;
  private chargeHarmonicOsc: OscillatorNode | null = null;
  private chargeGain: GainNode | null = null;

  public get isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.72, this.ctx.currentTime, 0.015);
    }
    if (mute) {
      this.stopChargeHum();
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    if (!this.muted) {
      this.play('uiMove', 1.15);
    }
    return this.muted;
  }

  public unlock(): void {
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();

        const compressor = this.ctx.createDynamicsCompressor();
        compressor.threshold.value = -14;
        compressor.knee.value = 18;
        compressor.ratio.value = 6;
        compressor.attack.value = 0.004;
        compressor.release.value = 0.14;

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 0.72;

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
    const length = ctx.sampleRate * 1.5;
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

  public updateChargeHum(progress: number): void {
    if (this.muted || progress <= 0.01) {
      this.stopChargeHum();
      return;
    }
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') {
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
      this.chargeGain.connect(this.masterGain);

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

  public play(sound: SoundName, pitchScale = 1): void {
    if (this.muted) return;
    if (!this.ctx || !this.masterGain) {
      this.unlock();
    }
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;

    const ctx = this.ctx;
    const out = this.masterGain;
    const now = ctx.currentTime;

    switch (sound) {
      case 'uiMove': {
        const p = this.pitchJitter(pitchScale, 0.04);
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
        const p = this.pitchJitter(pitchScale, 0.08);
        // Sub-bass drop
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

        // Filtered noise roar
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
        const p = this.pitchJitter(pitchScale, 0.04);
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(987.77 * p, now);
        osc.frequency.setValueAtTime(1318.51 * p, now + 0.065);

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 4200;

        gain.gain.setValueAtTime(0.16, now);
        gain.gain.setValueAtTime(0.16, now + 0.065);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.32);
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
        const p = this.pitchJitter(pitchScale, 0.02);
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
          gain.gain.setValueAtTime(part.amp, now);
          gain.gain.exponentialRampToValueAtTime(0.0008, now + part.decay);
          osc.connect(gain);
          gain.connect(out);
          osc.start(now);
          osc.stop(now + part.decay + 0.02);
        });
        break;
      }

      case 'buzz': {
        const freqs = [110, 117];
        freqs.forEach((f) => {
          const osc = ctx.createOscillator();
          const filter = ctx.createBiquadFilter();
          const gain = ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(f * pitchScale, now);
          filter.type = 'lowpass';
          filter.frequency.value = 680;
          gain.gain.setValueAtTime(0.18, now);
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
        const p = this.pitchJitter(pitchScale, 0.03);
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
        const baseFreq = isGo ? 880 : 440 * pitchScale;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = isGo ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(baseFreq, now);
        if (isGo) {
          osc.frequency.setValueAtTime(1174.66, now + 0.08);
        }
        gain.gain.setValueAtTime(0.24, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + (isGo ? 0.36 : 0.16));
        osc.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + (isGo ? 0.38 : 0.18));
        break;
      }

      case 'victoryFanfare': {
        const melody = [
          { freq: 523.25, t: 0, dur: 0.12 },
          { freq: 659.25, t: 0.11, dur: 0.12 },
          { freq: 783.99, t: 0.22, dur: 0.14 },
          { freq: 1046.5, t: 0.35, dur: 0.55 },
        ];
        melody.forEach((n) => {
          const start = now + n.t;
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
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running' || !this.noiseBuffer) return;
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
    gain.connect(this.masterGain);
    src.start(now, Math.random() * 0.6);
    src.stop(now + 0.15);
  }

  public playKitchenBeat(step: number, urgent: boolean): void {
    if (this.muted) return;
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // Subtle playful bistro marimba + pizzicato bass pulse
    const bassNotes = [196.0, 246.94, 293.66, 246.94]; // G3, B3, D4, B3
    const leadNotes = [392.0, 493.88, 587.33, 659.25, 587.33, 493.88, 440.0, 523.25];

    const isAccent = step % 2 === 0;
    const freq = isAccent
      ? bassNotes[(step >> 1) % bassNotes.length]
      : leadNotes[step % leadNotes.length];

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isAccent ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(urgent ? freq * 1.122 : freq, now);

    const vol = urgent ? 0.058 : 0.036;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + (urgent ? 0.11 : 0.14));

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  private triggerNoiseBurst(
    startTime: number,
    duration: number,
    freq: number,
    filterType: BiquadFilterType,
    volume: number
  ): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freq;
    if (filterType === 'bandpass') {
      filter.Q.value = 1.6;
    }

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(startTime, Math.random() * 0.4);
    src.stop(startTime + duration + 0.02);
  }
}
