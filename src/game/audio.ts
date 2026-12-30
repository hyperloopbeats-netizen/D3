import type { SurfaceType } from './types';

/**
 * Movie-grade procedural Web Audio synthesizer:
 * - Supercharged V8 war-rig rumble (choppy sub-bass idle + roaring exhaust + blower whine)
 * - Surface-specific tire scrub/sand/mud/water/gravel/snow noise
 * - Speed-driven canyon wind rush & metal roll-cage scrape
 * - Layered realistic .50 cal rifle crack (supersonic snap + barrel thump + bolt clack)
 * - Theater-grade cinematic explosions (chest sub-boom + rolling rumble tail + debris hiss)
 * - Repair/Heal depot welding chime & Weapon Upgrade hydraulic lock sound
 */
export class DuneAudioEngine {
  private ctx: AudioContext | null = null;
  private osc1: OscillatorNode | null = null;
  private osc2: OscillatorNode | null = null;
  private oscSub: OscillatorNode | null = null;
  private oscWhine: OscillatorNode | null = null;
  private whineGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private noiseGain: GainNode | null = null;
  private noiseFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private scrapeGain: GainNode | null = null;
  private scrapeFilter: BiquadFilterNode | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private masterVolume = 0.72;
  private sfxVolume = 0.85;
  private enabled = false;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public init(): void {
    if (this.ctx) return;
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;

    this.ctx = new AC();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.0;

    // Gentle master dynamics compressor keeps explosions huge without harsh clipping
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.knee.value = 12;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.16;
    this.masterGain.connect(comp);
    comp.connect(this.ctx.destination);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = this.sfxVolume;
    this.sfxGain.connect(this.masterGain);

    // Supercharged V8 War-Rig Engine (low choppy saw + detuned grit + deep sub pulse + subtle blower whine)
    this.osc1 = this.ctx.createOscillator();
    this.osc2 = this.ctx.createOscillator();
    this.oscSub = this.ctx.createOscillator();
    this.oscWhine = this.ctx.createOscillator();
    this.osc1.type = 'sawtooth';
    this.osc2.type = 'sawtooth';
    this.oscSub.type = 'triangle';
    this.oscWhine.type = 'sine';

    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 280;
    this.engineFilter.Q.value = 3.1;

    const subGain = this.ctx.createGain();
    subGain.gain.value = 0.58;

    const gritGain = this.ctx.createGain();
    gritGain.gain.value = 0.34;

    this.whineGain = this.ctx.createGain();
    this.whineGain.gain.value = 0.0;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.13;

    this.osc1.connect(this.engineFilter);
    this.osc2.connect(gritGain);
    gritGain.connect(this.engineFilter);
    this.oscSub.connect(subGain);
    subGain.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);

    this.oscWhine.connect(this.whineGain);
    this.whineGain.connect(this.masterGain);

    // Shared 2s white noise buffer reused for scrub, wind, rifle cracks, explosions & rockets
    const bufSize = this.ctx.sampleRate * 2;
    this.noiseBuf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // Surface scrub layer
    const scrubSrc = this.ctx.createBufferSource();
    scrubSrc.buffer = this.noiseBuf;
    scrubSrc.loop = true;
    this.noiseFilter = this.ctx.createBiquadFilter();
    this.noiseFilter.type = 'bandpass';
    this.noiseFilter.frequency.value = 540;
    this.noiseFilter.Q.value = 0.9;
    this.noiseGain = this.ctx.createGain();
    this.noiseGain.gain.value = 0.0;
    scrubSrc.connect(this.noiseFilter);
    this.noiseFilter.connect(this.noiseGain);
    this.noiseGain.connect(this.masterGain);

    // Canyon wind rush layer
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = this.noiseBuf;
    windSrc.loop = true;
    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 380;
    this.windFilter.Q.value = 1.4;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.0;
    windSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.masterGain);

    // Heavy metal roll-cage scrape crunch layer
    const scrapeSrc = this.ctx.createBufferSource();
    scrapeSrc.buffer = this.noiseBuf;
    scrapeSrc.loop = true;
    this.scrapeFilter = this.ctx.createBiquadFilter();
    this.scrapeFilter.type = 'highpass';
    this.scrapeFilter.frequency.value = 920;
    this.scrapeFilter.Q.value = 3.4;
    this.scrapeGain = this.ctx.createGain();
    this.scrapeGain.gain.value = 0.0;
    scrapeSrc.connect(this.scrapeFilter);
    this.scrapeFilter.connect(this.scrapeGain);
    this.scrapeGain.connect(this.masterGain);

    this.osc1.start();
    this.osc2.start();
    this.oscSub.start();
    this.oscWhine.start();
    scrubSrc.start();
    windSrc.start();
    scrapeSrc.start();
  }

  public setEnabled(on: boolean): void {
    if (on) this.init();
    this.enabled = on;
    if (this.ctx && on && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(on ? this.masterVolume * 0.72 : 0.0, this.ctx.currentTime, 0.08);
    }
  }

  public setMasterVolume(v: number): void {
    this.masterVolume = Math.max(0, Math.min(1, v));
    if (this.ctx && this.masterGain && this.enabled) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume * 0.72, this.ctx.currentTime, 0.05);
    }
  }

  public getMasterVolume(): number {
    return this.masterVolume;
  }

  public setSfxVolume(v: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, v));
    if (this.ctx && this.sfxGain) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.05);
    }
  }

  public getSfxVolume(): number {
    return this.sfxVolume;
  }

  public update(
    rpmNorm: number,
    speedAbs: number,
    slip: number,
    surface: SurfaceType,
    grounded: boolean,
    cageScrape = 0,
  ): void {
    if (
      !this.enabled ||
      !this.ctx ||
      !this.osc1 ||
      !this.osc2 ||
      !this.oscSub ||
      !this.oscWhine ||
      !this.whineGain ||
      !this.engineFilter ||
      !this.engineGain ||
      !this.noiseFilter ||
      !this.noiseGain ||
      !this.windFilter ||
      !this.windGain ||
      !this.scrapeGain
    ) {
      return;
    }
    const t = this.ctx.currentTime;
    // Deep throaty V8 fundamental (lower & heavier than flat-4!)
    const chop = Math.sin(t * 26) * (1 - rpmNorm * 0.7) * 2.5;
    const baseFreq = 28 + rpmNorm * 88 + chop;
    this.osc1.frequency.setTargetAtTime(baseFreq, t, 0.035);
    this.osc2.frequency.setTargetAtTime(baseFreq * 1.498 + 1.8, t, 0.035);
    this.oscSub.frequency.setTargetAtTime(baseFreq * 0.5, t, 0.04);
    this.engineFilter.frequency.setTargetAtTime(195 + rpmNorm * 860, t, 0.045);
    this.engineGain.gain.setTargetAtTime(0.11 + rpmNorm * 0.16, t, 0.045);

    // Subtle supercharger blower whine kicking in at mid-to-high RPM
    this.oscWhine.frequency.setTargetAtTime(340 + rpmNorm * 1120, t, 0.05);
    this.whineGain.gain.setTargetAtTime(Math.max(0, rpmNorm - 0.35) * 0.022, t, 0.08);

    const freqMap: Record<SurfaceType, number> = {
      road: 610,
      sand: 1080,
      grass: 480,
      mud: 270,
      water: 1580,
      rock: 1320,
      snow: 1850,
    };
    const scrubVol = grounded
      ? Math.min(0.24, (speedAbs / 32) * 0.095 + slip * 0.14)
      : 0;
    this.noiseFilter.frequency.setTargetAtTime(freqMap[surface] + speedAbs * 14, t, 0.07);
    this.noiseGain.gain.setTargetAtTime(scrubVol, t, 0.05);

    const windVol = Math.min(0.13, (speedAbs / 42) * 0.11);
    this.windFilter.frequency.setTargetAtTime(240 + speedAbs * 16, t, 0.1);
    this.windGain.gain.setTargetAtTime(windVol, t, 0.1);

    this.scrapeGain.gain.setTargetAtTime(Math.min(0.28, cageScrape * 0.27), t, 0.04);
  }

  public playShift(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(125, t);
    osc.frequency.exponentialRampToValueAtTime(46, t + 0.1);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 320;
    gain.gain.setValueAtTime(0.18, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain ?? this.masterGain);
    osc.start(t);
    osc.stop(t + 0.12);
  }

  public playImpact(strength: number): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const clamped = Math.min(1, Math.max(0.05, strength));
    // Deep heavy suspension thud
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(98 + clamped * 44, t);
    osc.frequency.exponentialRampToValueAtTime(24, t + 0.24);
    gain.gain.setValueAtTime(0.38 * clamped, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    osc.connect(gain);
    gain.connect(this.sfxGain ?? this.masterGain);
    osc.start(t);
    osc.stop(t + 0.28);

    // Metallic chassis clunk transient
    if (this.noiseBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = 460;
      filt.Q.value = 1.6;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.14 * clamped, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      src.connect(filt);
      filt.connect(ng);
      ng.connect(this.sfxGain ?? this.masterGain);
      src.start(t);
      src.stop(t + 0.12);
    }
  }

  public playGate(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    [440, 554.37, 659.25].forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + i * 0.055);
      gain.gain.setValueAtTime(0.1, t + i * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.055 + 0.22);
      osc.connect(gain);
      gain.connect(this.sfxGain ?? this.masterGain);
      osc.start(t + i * 0.055);
      osc.stop(t + i * 0.055 + 0.24);
    });
  }

  /**
   * 200% upgraded layered heavy autocannon / .50 cal gunshot:
   * - Supersonic high-frequency whip/crack transient
   * - Deep dual-oscillator breech/chamber punch
   * - Mechanical bolt/casing metallic clack (~38ms delay)
   * - Low-mid muzzle shockwave bloom
   */
  public playGunshot(volScale = 1, tier = 1): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const vol = Math.max(0.035, Math.min(0.42, 0.28 * volScale));
    const dest = this.sfxGain ?? this.masterGain;

    // 1. Deep dual-oscillator barrel breech punch
    const thump = this.ctx.createOscillator();
    const gThump = this.ctx.createGain();
    const pitchDrop = tier >= 3 ? 118 : tier === 2 ? 142 : 168;
    thump.type = 'sawtooth';
    thump.frequency.setValueAtTime(pitchDrop + Math.random() * 24, t);
    thump.frequency.exponentialRampToValueAtTime(28, t + 0.088);
    const lpThump = this.ctx.createBiquadFilter();
    lpThump.type = 'lowpass';
    lpThump.frequency.setValueAtTime(tier >= 3 ? 520 : 420, t);
    lpThump.frequency.exponentialRampToValueAtTime(95, t + 0.085);
    gThump.gain.setValueAtTime(vol * 1.05, t);
    gThump.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
    thump.connect(lpThump);
    lpThump.connect(gThump);
    gThump.connect(dest);
    thump.start(t);
    thump.stop(t + 0.1);

    // Sub-punch sine body for chest-level weight
    const sub = this.ctx.createOscillator();
    const gSub = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(92 + Math.random() * 14, t);
    sub.frequency.exponentialRampToValueAtTime(26, t + 0.072);
    gSub.gain.setValueAtTime(vol * 0.72, t);
    gSub.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    sub.connect(gSub);
    gSub.connect(dest);
    sub.start(t);
    sub.stop(t + 0.085);

    if (this.noiseBuf) {
      // 2. Sharp supersonic snap transient (>2.6kHz)
      const snapSrc = this.ctx.createBufferSource();
      snapSrc.buffer = this.noiseBuf;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2600 + Math.random() * 700, t);
      const gSnap = this.ctx.createGain();
      gSnap.gain.setValueAtTime(vol * 0.92, t);
      gSnap.gain.exponentialRampToValueAtTime(0.001, t + 0.036);
      snapSrc.connect(hp);
      hp.connect(gSnap);
      gSnap.connect(dest);
      snapSrc.start(t, Math.random() * 1.4, 0.045);

      // 3. Muzzle shockwave roar tail
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1450 + Math.random() * 550, t);
      bp.frequency.exponentialRampToValueAtTime(260, t + 0.13);
      bp.Q.value = 0.65;
      const gCrack = this.ctx.createGain();
      gCrack.gain.setValueAtTime(vol * 0.88, t);
      gCrack.gain.exponentialRampToValueAtTime(0.001, t + 0.145);
      src.connect(bp);
      bp.connect(gCrack);
      gCrack.connect(dest);
      src.start(t, Math.random() * 1.2, 0.16);
    }

    // 4. Mechanical bolt / brass casing clack (subtle, close-range)
    if (volScale > 0.45) {
      const bt = t + 0.036 + Math.random() * 0.008;
      const bolt = this.ctx.createOscillator();
      const gBolt = this.ctx.createGain();
      bolt.type = 'triangle';
      bolt.frequency.setValueAtTime(2200 + Math.random() * 450, bt);
      bolt.frequency.exponentialRampToValueAtTime(680, bt + 0.022);
      gBolt.gain.setValueAtTime(vol * 0.24, bt);
      gBolt.gain.exponentialRampToValueAtTime(0.001, bt + 0.026);
      bolt.connect(gBolt);
      gBolt.connect(dest);
      bolt.start(bt);
      bolt.stop(bt + 0.03);
    }
  }

  public playHitConfirm(isCrit = false): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const dest = this.sfxGain ?? this.masterGain;

    // Crisp tactical hit-marker tick
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = isCrit ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isCrit ? 1980 : 1420, t);
    osc.frequency.exponentialRampToValueAtTime(isCrit ? 2640 : 880, t + 0.045);
    g.gain.setValueAtTime(isCrit ? 0.18 : 0.11, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (isCrit ? 0.095 : 0.052));
    osc.connect(g);
    g.connect(dest);
    osc.start(t);
    osc.stop(t + 0.105);

    if (isCrit) {
      const ping = this.ctx.createOscillator();
      const gP = this.ctx.createGain();
      ping.type = 'sine';
      ping.frequency.setValueAtTime(2960, t + 0.03);
      ping.frequency.exponentialRampToValueAtTime(3520, t + 0.11);
      gP.gain.setValueAtTime(0.14, t + 0.03);
      gP.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      ping.connect(gP);
      gP.connect(dest);
      ping.start(t + 0.03);
      ping.stop(t + 0.14);
    }

    if (this.noiseBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 3400;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(isCrit ? 0.1 : 0.06, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.022);
      src.connect(hp);
      hp.connect(ng);
      ng.connect(dest);
      src.start(t, Math.random() * 1.2, 0.026);
    }
  }

  public playRadioSquelch(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const dest = this.sfxGain ?? this.masterGain;

    // Short tactical PTT beep
    const beep = this.ctx.createOscillator();
    const gB = this.ctx.createGain();
    beep.type = 'sine';
    beep.frequency.setValueAtTime(1640, t);
    beep.frequency.setValueAtTime(2120, t + 0.032);
    gB.gain.setValueAtTime(0.11, t);
    gB.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
    beep.connect(gB);
    gB.connect(dest);
    beep.start(t);
    beep.stop(t + 0.082);

    // Brief bandpass radio static squelch burst
    if (this.noiseBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1950;
      bp.Q.value = 3.2;
      const gN = this.ctx.createGain();
      gN.gain.setValueAtTime(0.09, t + 0.01);
      gN.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      src.connect(bp);
      bp.connect(gN);
      gN.connect(dest);
      src.start(t + 0.01, Math.random() * 1.0, 0.095);
    }
  }

  public playRocketLaunch(volScale = 1): void {
    if (!this.enabled || !this.ctx || !this.masterGain || !this.noiseBuf) return;
    const t = this.ctx.currentTime;
    const vol = Math.max(0.07, Math.min(0.46, 0.36 * volScale));
    const dest = this.sfxGain ?? this.masterGain;

    // Heavy compressed turbine ignition punch
    const kick = this.ctx.createOscillator();
    const gKick = this.ctx.createGain();
    kick.type = 'sawtooth';
    kick.frequency.setValueAtTime(142, t);
    kick.frequency.exponentialRampToValueAtTime(28, t + 0.22);
    const lpK = this.ctx.createBiquadFilter();
    lpK.type = 'lowpass';
    lpK.frequency.setValueAtTime(480, t);
    lpK.frequency.exponentialRampToValueAtTime(90, t + 0.22);
    gKick.gain.setValueAtTime(vol * 0.9, t);
    gKick.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    kick.connect(lpK);
    lpK.connect(gKick);
    gKick.connect(dest);
    kick.start(t);
    kick.stop(t + 0.26);

    // Solid-fuel rocket whoosh roar
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(280, t);
    filter.frequency.exponentialRampToValueAtTime(1580, t + 0.14);
    filter.frequency.exponentialRampToValueAtTime(340, t + 0.56);
    filter.Q.value = 0.78;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol * 1.05, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.58);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(t, Math.random() * 1.0, 0.6);

    // Sizzling high-frequency plasma crackle layer
    const crk = this.ctx.createBufferSource();
    crk.buffer = this.noiseBuf;
    const hpC = this.ctx.createBiquadFilter();
    hpC.type = 'highpass';
    hpC.frequency.setValueAtTime(2900, t);
    hpC.frequency.exponentialRampToValueAtTime(1400, t + 0.34);
    const gC = this.ctx.createGain();
    gC.gain.setValueAtTime(vol * 0.42, t);
    gC.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
    crk.connect(hpC);
    hpC.connect(gC);
    gC.connect(dest);
    crk.start(t, Math.random() * 0.8, 0.38);
  }

  /**
   * Theater-grade realistic detonation: chest sub-punch + shockwave snap + crunch + rolling debris tail.
   */
  public playExplosion(strength = 1, kind: 'napalm' | 'emp' | 'acid' | 'nova' = 'napalm'): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const vol = Math.max(0.12, Math.min(0.68, 0.62 * strength));
    const dest = this.sfxGain ?? this.masterGain;

    // Sub-bass concussion punch
    const osc = this.ctx.createOscillator();
    const gSub = this.ctx.createGain();
    osc.type = kind === 'emp' ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(kind === 'emp' ? 210 : kind === 'nova' ? 128 : 104, t);
    osc.frequency.exponentialRampToValueAtTime(17, t + 0.96);
    gSub.gain.setValueAtTime(vol * 1.15, t);
    gSub.gain.exponentialRampToValueAtTime(0.001, t + 1.04);
    osc.connect(gSub);
    gSub.connect(dest);
    osc.start(t);
    osc.stop(t + 1.08);

    // Long rolling explosion roar tail (1.3s) + mid-range crunch + debris crackle
    if (this.noiseBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = kind === 'acid' ? 'bandpass' : 'lowpass';
      filter.frequency.setValueAtTime(kind === 'emp' ? 3200 : kind === 'nova' ? 1650 : kind === 'acid' ? 1320 : 1080, t);
      filter.frequency.exponentialRampToValueAtTime(72, t + 1.25);
      filter.Q.value = kind === 'emp' ? 1.8 : 0.72;
      const gNoise = this.ctx.createGain();
      gNoise.gain.setValueAtTime(vol * 1.0, t);
      gNoise.gain.exponentialRampToValueAtTime(0.001, t + 1.32);
      src.connect(filter);
      filter.connect(gNoise);
      gNoise.connect(dest);
      src.start(t, Math.random() * 0.5, 1.35);

      // Sharp initial detonation transient snap
      const snapSrc = this.ctx.createBufferSource();
      snapSrc.buffer = this.noiseBuf;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1400;
      const gSnap = this.ctx.createGain();
      gSnap.gain.setValueAtTime(vol * 0.58, t);
      gSnap.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      snapSrc.connect(hp);
      hp.connect(gSnap);
      gSnap.connect(dest);
      snapSrc.start(t, Math.random() * 1.2, 0.18);

      // Mid-range blast crunch layer
      const crunch = this.ctx.createBufferSource();
      crunch.buffer = this.noiseBuf;
      const bpC = this.ctx.createBiquadFilter();
      bpC.type = 'bandpass';
      bpC.frequency.setValueAtTime(640, t);
      bpC.frequency.exponentialRampToValueAtTime(140, t + 0.65);
      bpC.Q.value = 1.4;
      const gCrunch = this.ctx.createGain();
      gCrunch.gain.setValueAtTime(vol * 0.52, t);
      gCrunch.gain.exponentialRampToValueAtTime(0.001, t + 0.72);
      crunch.connect(bpC);
      bpC.connect(gCrunch);
      gCrunch.connect(dest);
      crunch.start(t, Math.random() * 0.7, 0.75);
    }
  }

  public playArmorHit(strength = 0.5): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    // Metallic ricochet ping
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(980 + Math.random() * 520, t);
    osc.frequency.exponentialRampToValueAtTime(240, t + 0.085);
    gain.gain.setValueAtTime(Math.min(0.2, 0.16 * strength), t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
    osc.connect(gain);
    gain.connect(this.sfxGain ?? this.masterGain);
    osc.start(t);
    osc.stop(t + 0.1);
  }

  public playPartBreak(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(290, t);
    osc.frequency.exponentialRampToValueAtTime(52, t + 0.24);
    gain.gain.setValueAtTime(0.26, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    osc.connect(gain);
    gain.connect(this.sfxGain ?? this.masterGain);
    osc.start(t);
    osc.stop(t + 0.28);
  }

  public playHealStation(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    [392.0, 493.88, 587.33, 783.99].forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + i * 0.06);
      g.gain.setValueAtTime(0.14, t + i * 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.06 + 0.3);
      osc.connect(g);
      g.connect(this.sfxGain ?? this.masterGain);
      osc.start(t + i * 0.06);
      osc.stop(t + i * 0.06 + 0.32);
    });
  }

  public playUpgradeStation(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    // Heavy pneumatic bolt lock + rising turbine chord
    const lock = this.ctx.createOscillator();
    const gL = this.ctx.createGain();
    lock.type = 'sawtooth';
    lock.frequency.setValueAtTime(140, t);
    lock.frequency.exponentialRampToValueAtTime(420, t + 0.22);
    gL.gain.setValueAtTime(0.18, t);
    gL.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    lock.connect(gL);
    gL.connect(this.sfxGain ?? this.masterGain);
    lock.start(t);
    lock.stop(t + 0.37);

    [523.25, 659.25, 880].forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + 0.12 + i * 0.055);
      g.gain.setValueAtTime(0.14, t + 0.12 + i * 0.055);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.12 + i * 0.055 + 0.32);
      osc.connect(g);
      g.connect(this.sfxGain ?? this.masterGain);
      osc.start(t + 0.12 + i * 0.055);
      osc.stop(t + 0.12 + i * 0.055 + 0.34);
    });
  }

  public playSuperRocket(volScale = 1.0): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const v = Math.max(0.08, Math.min(1, volScale));
    // Deep turbine ignition boom
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(115, t);
    osc.frequency.exponentialRampToValueAtTime(28, t + 0.55);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(640, t);
    lp.frequency.exponentialRampToValueAtTime(140, t + 0.55);
    g.gain.setValueAtTime(0.42 * v, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain ?? this.masterGain);
    osc.start(t);
    osc.stop(t + 0.62);

    // High-energy whoosh tail
    if (this.noiseBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(920, t);
      bp.frequency.exponentialRampToValueAtTime(260, t + 0.65);
      bp.Q.value = 1.0;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.32 * v, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.68);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(this.sfxGain ?? this.masterGain);
      src.start(t);
      src.stop(t + 0.7);
    }
  }

  public playCapture(isFriendly: boolean): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const notes = isFriendly ? [440, 554.37, 659.25] : [311.13, 277.18, 220];
    notes.forEach((f, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t + i * 0.08);
      g.gain.setValueAtTime(0.16, t + i * 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.08 + 0.34);
      osc.connect(g);
      g.connect(this.sfxGain ?? this.masterGain);
      osc.start(t + i * 0.08);
      osc.stop(t + i * 0.08 + 0.36);
    });
  }

  public playFlagPickup(isFriendly: boolean): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const notes = isFriendly ? [523.25, 659.25, 783.99] : [392.0, 311.13];
    notes.forEach((f, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1600, t + i * 0.065);
      osc.frequency.setValueAtTime(f, t + i * 0.065);
      g.gain.setValueAtTime(0.14, t + i * 0.065);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.065 + 0.28);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.sfxGain ?? this.masterGain);
      osc.start(t + i * 0.065);
      osc.stop(t + i * 0.065 + 0.3);
    });
  }

  public playFlagScore(isFriendly: boolean): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const notes = isFriendly
      ? [392.0, 523.25, 659.25, 783.99, 1046.5]
      : [293.66, 261.63, 220.0, 174.61];
    notes.forEach((f, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t + i * 0.085);
      g.gain.setValueAtTime(0.22, t + i * 0.085);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.085 + 0.45);
      osc.connect(g);
      g.connect(this.sfxGain ?? this.masterGain);
      osc.start(t + i * 0.085);
      osc.stop(t + i * 0.085 + 0.48);
    });
  }

  public playFlagReset(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, t);
    osc.frequency.exponentialRampToValueAtTime(330, t + 0.32);
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
    osc.connect(g);
    g.connect(this.sfxGain ?? this.masterGain);
    osc.start(t);
    osc.stop(t + 0.38);
  }

  public playNukeLockTick(progress: number): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const dest = this.sfxGain ?? this.masterGain;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    const freq = 520 + Math.max(0, Math.min(1, progress)) * 740;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.12, t + 0.055);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2100;
    g.gain.setValueAtTime(0.075, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
    osc.connect(lp);
    lp.connect(g);
    g.connect(dest);
    osc.start(t);
    osc.stop(t + 0.09);
  }

  public playNukeArmed(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const dest = this.sfxGain ?? this.masterGain;
    [660, 880, 1174.66].forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1900;
      osc.frequency.setValueAtTime(freq, t + i * 0.09);
      g.gain.setValueAtTime(0.14, t + i * 0.09);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.09 + 0.22);
      osc.connect(lp);
      lp.connect(g);
      g.connect(dest);
      osc.start(t + i * 0.09);
      osc.stop(t + i * 0.09 + 0.24);
    });
  }

  public playNukeLaunch(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const dest = this.sfxGain ?? this.masterGain;
    // Deep ICBM ignition thump
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(92, t);
    osc.frequency.exponentialRampToValueAtTime(22, t + 1.25);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(460, t);
    lp.frequency.exponentialRampToValueAtTime(95, t + 1.25);
    g.gain.setValueAtTime(0.55, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.35);
    osc.connect(lp);
    lp.connect(g);
    g.connect(dest);
    osc.start(t);
    osc.stop(t + 1.4);

    // Rising launch siren cue
    const siren = this.ctx.createOscillator();
    const gs = this.ctx.createGain();
    siren.type = 'triangle';
    siren.frequency.setValueAtTime(440, t);
    siren.frequency.exponentialRampToValueAtTime(980, t + 0.45);
    siren.frequency.exponentialRampToValueAtTime(340, t + 1.15);
    gs.gain.setValueAtTime(0.16, t);
    gs.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
    siren.connect(gs);
    gs.connect(dest);
    siren.start(t);
    siren.stop(t + 1.22);

    if (this.noiseBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(320, t);
      bp.frequency.exponentialRampToValueAtTime(1400, t + 0.28);
      bp.frequency.exponentialRampToValueAtTime(190, t + 1.6);
      bp.Q.value = 0.65;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.46, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 1.65);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(dest);
      src.start(t, Math.random() * 0.4, 1.7);
    }
  }

  public playNukeDetonation(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const dest = this.sfxGain ?? this.masterGain;

    // Colossal sub-bass seismic shockwave
    const sub = this.ctx.createOscillator();
    const gSub = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(84, t);
    sub.frequency.exponentialRampToValueAtTime(16, t + 2.2);
    gSub.gain.setValueAtTime(0.82, t);
    gSub.gain.exponentialRampToValueAtTime(0.001, t + 2.4);
    sub.connect(gSub);
    gSub.connect(dest);
    sub.start(t);
    sub.stop(t + 2.45);

    const rumble = this.ctx.createOscillator();
    const gR = this.ctx.createGain();
    rumble.type = 'sawtooth';
    rumble.frequency.setValueAtTime(54, t);
    rumble.frequency.exponentialRampToValueAtTime(19, t + 1.8);
    const lpR = this.ctx.createBiquadFilter();
    lpR.type = 'lowpass';
    lpR.frequency.value = 180;
    gR.gain.setValueAtTime(0.38, t);
    gR.gain.exponentialRampToValueAtTime(0.001, t + 1.9);
    rumble.connect(lpR);
    lpR.connect(gR);
    gR.connect(dest);
    rumble.start(t);
    rumble.stop(t + 1.95);

    if (this.noiseBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2200, t);
      lp.frequency.exponentialRampToValueAtTime(58, t + 2.2);
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.75, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 2.35);
      src.connect(lp);
      lp.connect(ng);
      ng.connect(dest);
      src.start(t, Math.random() * 0.2, 2.4);

      const snap = this.ctx.createBufferSource();
      snap.buffer = this.noiseBuf;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1600;
      const gs = this.ctx.createGain();
      gs.gain.setValueAtTime(0.45, t);
      gs.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      snap.connect(hp);
      hp.connect(gs);
      gs.connect(dest);
      snap.start(t, Math.random() * 0.5, 0.28);
    }
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
