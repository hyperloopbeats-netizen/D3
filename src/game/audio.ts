import type { SurfaceType } from './types';
import { buildSoundBank, ENGINE_LOOP_IDLE_RPM, type GunTier, type SoundBank } from './soundBank';

/** Where a sound comes from, relative to the listener. */
export interface SoundSpot {
  /** metres from the listener */
  dist: number;
  /** -1 = hard left, +1 = hard right */
  pan: number;
  /** the listener's own vehicle (no travel delay, no distance filtering) */
  own?: boolean;
}

const SPEED_OF_SOUND = 343;
const MAX_VOICES = 44;

/**
 * Movie-grade procedural Web Audio synthesizer:
 * - Supercharged V8 war-rig rumble (choppy sub-bass idle + roaring exhaust + blower whine)
 * - Surface-specific tire scrub/sand/mud/water/gravel/snow noise
 * - Speed-driven canyon wind rush & metal roll-cage scrape
 * - Combat sounds come from soundBank.ts: gunshots, blasts, rockets, ricochets,
 *   flybys and armour hits are synthesised from physical models (no recordings),
 *   then placed in the world with speed-of-sound delay, air absorption, panning
 *   and an open-desert reverb.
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
  private bank: SoundBank | null = null;
  private reverbIn: GainNode | null = null;
  private engineLoop: AudioBufferSourceNode | null = null;
  private voices = 0;
  private lastFlyby = 0;
  private lastRicochet = 0;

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

    // Synthesised V8 firing pulses carry the engine; the saws now only add a little grit
    this.bank = buildSoundBank(this.ctx);
    this.engineLoop = this.ctx.createBufferSource();
    this.engineLoop.buffer = this.bank.engineLoop;
    this.engineLoop.loop = true;
    const loopGain = this.ctx.createGain();
    loopGain.gain.value = 1.35;
    this.engineLoop.connect(loopGain);
    loopGain.connect(this.engineFilter);
    gritGain.gain.value = 0.06;
    const sawGain = this.ctx.createGain();
    sawGain.gain.value = 0.12;
    this.osc1.connect(sawGain);
    sawGain.connect(this.engineFilter);
    this.osc2.connect(gritGain);
    gritGain.connect(this.engineFilter);
    subGain.gain.value = 0.34;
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

    // Open-desert reverb: distant fire picks up ground bounce and dune echoes
    const conv = this.ctx.createConvolver();
    conv.buffer = this.bank.reverbIR;
    this.reverbIn = this.ctx.createGain();
    this.reverbIn.gain.value = 1;
    const revOut = this.ctx.createGain();
    revOut.gain.value = 0.55;
    this.reverbIn.connect(conv);
    conv.connect(revOut);
    revOut.connect(this.sfxGain);

    this.engineLoop.start();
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
    if (this.engineLoop) {
      const rpm = ENGINE_LOOP_IDLE_RPM + rpmNorm * 5400;
      this.engineLoop.playbackRate.setTargetAtTime(rpm / ENGINE_LOOP_IDLE_RPM, t, 0.05);
    }
    this.engineFilter.frequency.setTargetAtTime(420 + rpmNorm * 1900, t, 0.045);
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
   * Plays a buffer from a spot in the world: farther sounds arrive later
   * (speed of sound), lose their highs to the air, get quieter and pick up
   * more of the desert echo.
   */
  private voice(
    buf: AudioBuffer,
    sp: SoundSpot,
    level: number,
    opts: { rate?: number; refDist?: number; wet?: number; priority?: boolean } = {},
  ): void {
    if (!this.ctx || !this.sfxGain) return;
    if (this.voices >= MAX_VOICES && !opts.priority) return;
    const ctx = this.ctx;
    const d = sp.own ? 0 : Math.max(0, sp.dist);
    const ref = opts.refDist ?? 14;
    const atten = sp.own ? 1 : ref / (ref + d);
    const gainV = level * atten;
    if (gainV < 0.004) return;
    const when = ctx.currentTime + (sp.own ? 0 : Math.min(1.2, d / SPEED_OF_SOUND));

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = (opts.rate ?? 1) * (0.97 + Math.random() * 0.06);
    const g = ctx.createGain();
    g.gain.value = gainV;
    let node: AudioNode = src;
    if (!sp.own && d > 25) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = Math.max(650, 17000 * Math.exp(-d / 170));
      lp.Q.value = 0.5;
      node.connect(lp);
      node = lp;
    }
    node.connect(g);
    const pan = ctx.createStereoPanner();
    pan.pan.value = sp.own ? 0 : Math.max(-1, Math.min(1, sp.pan)) * Math.min(1, 0.35 + d / 60);
    g.connect(pan);
    pan.connect(this.sfxGain);
    if (this.reverbIn) {
      const wet = ctx.createGain();
      wet.gain.value = gainV * (opts.wet ?? 1) * (sp.own ? 0.12 : Math.min(0.9, 0.15 + d / 260));
      g.connect(wet);
      wet.connect(this.reverbIn);
      src.onended = () => {
        wet.disconnect();
        this.voices--;
      };
    } else {
      src.onended = () => {
        this.voices--;
      };
    }
    this.voices++;
    src.start(when);
  }

  private pick<T>(list: T[]): T {
    return list[Math.floor(Math.random() * list.length)];
  }

  /** Main gun report. Tier 1-3 is the gun's calibre class. */
  public playGunshot(tier: number, sp: SoundSpot): void {
    if (!this.enabled || !this.ctx || !this.bank) return;
    const tt = (Math.max(1, Math.min(3, Math.round(tier))) as GunTier);
    this.voice(this.pick(this.bank.gun[tt]), sp, sp.own ? 0.5 : 0.62, { refDist: 10, priority: sp.own });
    // Brass dropping on the deck after your own shots
    if (sp.own && Math.random() < 0.35) {
      this.voice(this.pick(this.bank.casing), { dist: 0, pan: 0, own: true }, 0.05, { rate: 0.9 + Math.random() * 0.25 });
    }
  }

  /** Power-station guns, by weapon family. */
  public playStationShot(cls: string, sp: SoundSpot): void {
    if (!this.enabled || !this.ctx || !this.bank) return;
    if (cls === 'missile') {
      this.voice(this.pick(this.bank.rocket), sp, 0.5, { refDist: 16 });
    } else if (cls === 'rail') {
      this.voice(this.pick(this.bank.rail), sp, 0.65, { refDist: 18 });
    } else if (cls === 'flak') {
      this.voice(this.pick(this.bank.cannon), sp, 0.6, { refDist: 16, rate: 0.82 });
    } else if (cls === 'ion') {
      this.voice(this.pick(this.bank.rail), sp, 0.45, { refDist: 14, rate: 1.35 });
    } else if (cls === 'repair') {
      this.voice(this.pick(this.bank.gun[1]), sp, 0.3, { refDist: 10, rate: 1.25 });
    } else {
      this.voice(this.pick(this.bank.cannon), sp, 0.62, { refDist: 16 });
    }
  }

  /** A round passing close by the player. */
  public playFlyby(closeness: number, pan: number): void {
    if (!this.enabled || !this.ctx || !this.bank) return;
    const now = this.ctx.currentTime;
    if (now - this.lastFlyby < 0.05) return;
    this.lastFlyby = now;
    this.voice(this.pick(this.bank.flyby), { dist: 2, pan }, 0.22 + closeness * 0.3, { refDist: 4, priority: true });
  }

  /** A round glancing off rock or metal near the player. */
  public playRicochet(sp: SoundSpot): void {
    if (!this.enabled || !this.ctx || !this.bank) return;
    const now = this.ctx.currentTime;
    if (now - this.lastRicochet < 0.12) return;
    this.lastRicochet = now;
    this.voice(this.pick(this.bank.ricochet), sp, 0.32, { refDist: 10, rate: 0.85 + Math.random() * 0.35 });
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

  public playRocketLaunch(sp: SoundSpot): void {
    if (!this.enabled || !this.ctx || !this.bank) return;
    this.voice(this.pick(this.bank.rocket), sp, sp.own ? 0.55 : 0.6, { refDist: 14, priority: sp.own });
  }

  /**
   * Blast wave, rolling rumble and falling debris, delayed and filtered by
   * distance so far-off fights rumble like they should.
   */
  public playExplosion(strength: number, _kind: 'napalm' | 'emp' | 'acid' | 'nova', sp: SoundSpot): void {
    if (!this.enabled || !this.ctx || !this.bank) return;
    const big = strength > 0.7;
    const buf = this.pick(big ? this.bank.bigExplosion : this.bank.explosion);
    this.voice(buf, sp, 0.55 + Math.min(1, strength) * 0.5, {
      refDist: 26 + strength * 30,
      rate: big ? 0.9 : 1.05 - strength * 0.2,
      priority: true,
    });
  }

  /** Incoming round striking your own armour. */
  public playArmorHit(strength = 0.5): void {
    if (!this.enabled || !this.ctx || !this.bank) return;
    this.voice(this.pick(this.bank.armor), { dist: 0, pan: (Math.random() - 0.5) * 0.8, own: true }, 0.18 + strength * 0.28, {
      rate: 0.9 + Math.random() * 0.25,
      priority: true,
    });
    if (Math.random() < 0.3) this.playRicochet({ dist: 3, pan: Math.random() * 2 - 1 });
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

  public playSuperRocket(sp: SoundSpot): void {
    if (!this.enabled || !this.ctx || !this.bank) return;
    this.voice(this.pick(this.bank.rocket), sp, 0.75, { refDist: 18, rate: 0.72, priority: sp.own });
    this.voice(this.pick(this.bank.cannon), sp, 0.35, { refDist: 18, rate: 0.6 });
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
    if (this.bank) {
      this.voice(this.bank.bigExplosion[0], { dist: 0, pan: 0, own: true }, 0.9, { rate: 0.55, priority: true });
    }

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
