/**
 * Procedural combat sound bank.
 *
 * Every sample here is synthesised in the browser from simple physical models
 * (blast pressure curves, damped metal modes, filtered noise and combustion
 * pulses). No recorded audio is loaded, so there is nothing to license.
 */

export type GunTier = 1 | 2 | 3;

export interface SoundBank {
  gun: Record<GunTier, AudioBuffer[]>;
  cannon: AudioBuffer[];
  rail: AudioBuffer[];
  explosion: AudioBuffer[];
  bigExplosion: AudioBuffer[];
  rocket: AudioBuffer[];
  ricochet: AudioBuffer[];
  flyby: AudioBuffer[];
  armor: AudioBuffer[];
  casing: AudioBuffer[];
  engineLoop: AudioBuffer;
  reverbIR: AudioBuffer;
}

/** Small seeded RNG so every page load gets the same, tuned set of variants. */
function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One-pole low-pass in place (cheap air absorption / body shaping). */
function lowpass(buf: Float32Array, cutoffHz: number, sr: number): void {
  const a = Math.exp((-2 * Math.PI * cutoffHz) / sr);
  let y = 0;
  for (let i = 0; i < buf.length; i++) {
    y = (1 - a) * buf[i] + a * y;
    buf[i] = y;
  }
}

function highpass(buf: Float32Array, cutoffHz: number, sr: number): void {
  const a = Math.exp((-2 * Math.PI * cutoffHz) / sr);
  let lp = 0;
  for (let i = 0; i < buf.length; i++) {
    lp = (1 - a) * buf[i] + a * lp;
    buf[i] = buf[i] - lp;
  }
}

/** RBJ band-pass biquad, applied in place. */
function bandpass(buf: Float32Array, f0: number, q: number, sr: number): void {
  const w = (2 * Math.PI * f0) / sr;
  const alpha = Math.sin(w) / (2 * q);
  const b0 = alpha;
  const b2 = -alpha;
  const a0 = 1 + alpha;
  const a1 = -2 * Math.cos(w);
  const a2 = 1 - alpha;
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < buf.length; i++) {
    const x = buf[i];
    const y = (b0 * x + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    buf[i] = y;
  }
}

function normalize(buf: Float32Array, peak = 0.92): void {
  let m = 0;
  for (let i = 0; i < buf.length; i++) m = Math.max(m, Math.abs(buf[i]));
  if (m < 1e-6) return;
  const k = peak / m;
  for (let i = 0; i < buf.length; i++) buf[i] *= k;
}

/** Soft saturation, like a microphone close to a muzzle. */
function saturate(buf: Float32Array, drive: number): void {
  const n = Math.tanh(drive);
  for (let i = 0; i < buf.length; i++) buf[i] = Math.tanh(buf[i] * drive) / n;
}

/** Sum of exponentially damped sines: the ringing modes of struck metal. */
function addModes(
  out: Float32Array,
  sr: number,
  start: number,
  modes: Array<[freq: number, amp: number, decaySec: number]>,
): void {
  const s0 = Math.floor(start * sr);
  for (const [f, amp, dec] of modes) {
    const len = Math.min(out.length - s0, Math.floor(dec * 7 * sr));
    const w = (2 * Math.PI * f) / sr;
    const phase = Math.random() * Math.PI * 2;
    for (let i = 0; i < len; i++) {
      out[s0 + i] += amp * Math.sin(w * i + phase) * Math.exp(-i / (dec * sr));
    }
  }
}

function toBuffer(ctx: BaseAudioContext, ch: Float32Array[]): AudioBuffer {
  const buf = ctx.createBuffer(ch.length, ch[0].length, ctx.sampleRate);
  ch.forEach((d, i) => buf.copyToChannel(d as Float32Array<ArrayBuffer>, i));
  return buf;
}

/**
 * Automatic-weapon report: a sharp muzzle-blast pressure spike, the barrel's
 * body resonance, a short gas roar, and the bolt cycling a few ms later.
 */
function synthGunshot(ctx: BaseAudioContext, rng: () => number, tier: number, heavy = false): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * (heavy ? 0.55 : 0.34));
  const out = new Float32Array(len);
  const calibre = heavy ? 1.7 : 1 + (tier - 1) * 0.22;

  // Muzzle blast: Friedlander-like spike (positive overpressure then suction)
  const blastT = (0.0018 + rng() * 0.0006) * calibre;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    if (t > blastT * 6) break;
    const x = t / blastT;
    out[i] += (1 - x) * Math.exp(-x * 1.4) * 1.0;
  }

  // Gas roar: noise burst through a falling band
  const roar = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    roar[i] = (rng() * 2 - 1) * Math.exp(-t / ((0.028 + rng() * 0.004) * calibre));
  }
  bandpass(roar, (1500 - tier * 180) / calibre, 0.7, sr);
  for (let i = 0; i < len; i++) out[i] += roar[i] * 2.4;

  // Low "thump" of the report reaching the ground and the vehicle body
  const thumpF = (88 - tier * 9) / Math.sqrt(calibre);
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const f = thumpF * (1 + 1.4 * Math.exp(-t / 0.012));
    out[i] += Math.sin(2 * Math.PI * f * t) * Math.exp(-t / (0.034 * calibre)) * 0.75;
  }

  // Bolt carrier / feed tray clack (inharmonic steel modes)
  const boltAt = 0.03 + rng() * 0.012;
  addModes(out, sr, boltAt, [
    [1850 + rng() * 300, 0.09, 0.012],
    [3120 + rng() * 400, 0.07, 0.008],
    [4710 + rng() * 500, 0.05, 0.006],
    [6900 + rng() * 600, 0.03, 0.004],
  ]);

  saturate(out, heavy ? 2.6 : 2.1);
  highpass(out, 32, sr);
  normalize(out);
  return toBuffer(ctx, [out]);
}

/** Railgun: supersonic slug crack plus a coil-discharge buzz and a ringing barrel. */
function synthRail(ctx: BaseAudioContext, rng: () => number): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * 0.9);
  const out = new Float32Array(len);
  // Capacitor discharge buzz (rich harmonics, quickly fading)
  for (let i = 0; i < Math.floor(sr * 0.12); i++) {
    const t = i / sr;
    const f = 140 + 60 * Math.exp(-t / 0.02);
    const saw = ((t * f) % 1) * 2 - 1;
    out[i] += saw * 0.35 * Math.exp(-t / 0.04);
  }
  // Crack of the slug leaving faster than sound (N-wave)
  const nT = 0.0009;
  for (let i = 0; i < Math.floor(sr * nT * 2); i++) {
    const t = i / sr;
    out[i] += 1 - t / nT;
  }
  const hiss = new Float32Array(len);
  for (let i = 0; i < len; i++) hiss[i] = (rng() * 2 - 1) * Math.exp(-(i / sr) / 0.09);
  highpass(hiss, 1800, sr);
  for (let i = 0; i < len; i++) out[i] += hiss[i] * 0.8;
  addModes(out, sr, 0.004, [
    [612, 0.12, 0.18],
    [1580, 0.08, 0.12],
    [2950, 0.05, 0.08],
  ]);
  saturate(out, 1.8);
  normalize(out);
  return toBuffer(ctx, [out]);
}

/**
 * Explosion: a Friedlander blast wave, a long low rumble that rolls on as the
 * fireball expands, and debris pattering down afterwards.
 */
function synthExplosion(ctx: BaseAudioContext, rng: () => number, size: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const dur = 2.2 + size * 1.6;
  const len = Math.floor(sr * dur);
  const L = new Float32Array(len);
  const R = new Float32Array(len);

  // Primary shock (positive phase then a longer negative phase)
  const T = 0.012 * (1 + size * 1.2);
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    if (t > T * 12) break;
    const x = t / T;
    const p = (1 - x) * Math.exp(-x * 0.9) * 1.7;
    L[i] += p;
    R[i] += p;
  }

  // Rolling rumble: brown noise with a slow decay and a wobble from the fireball
  let bL = 0;
  let bR = 0;
  const rumbleDecay = 0.32 + size * 0.55;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    bL = (bL + (rng() * 2 - 1) * 0.02) * 0.998;
    bR = (bR + (rng() * 2 - 1) * 0.02) * 0.998;
    const env = (1 - Math.exp(-t / 0.01)) * Math.exp(-t / rumbleDecay);
    const wobble = 1 + 0.25 * Math.sin(2 * Math.PI * (3.1 + size) * t + rng() * 0.05);
    L[i] += bL * env * 3.4 * wobble;
    R[i] += bR * env * 3.4 * wobble;
  }

  // Mid crunch of the initial burst
  const crunch = new Float32Array(len);
  for (let i = 0; i < len; i++) crunch[i] = (rng() * 2 - 1) * Math.exp(-(i / sr) / (0.12 + size * 0.08));
  bandpass(crunch, 520, 0.8, sr);
  for (let i = 0; i < len; i++) {
    L[i] += crunch[i] * 2.6;
    R[i] += crunch[i] * 2.3;
  }

  // Debris: hundreds of small clicks of sand, rock and metal landing
  const debrisCount = Math.floor(70 + size * 160);
  for (let d = 0; d < debrisCount; d++) {
    const at = 0.18 + Math.pow(rng(), 0.7) * (dur * 0.6);
    const s0 = Math.floor(at * sr);
    const amp = (0.03 + rng() * 0.08) * Math.exp(-at / (dur * 0.45));
    const metal = rng() < 0.22;
    const f = metal ? 2200 + rng() * 3800 : 900 + rng() * 2400;
    const dec = metal ? 0.006 + rng() * 0.01 : 0.0018 + rng() * 0.003;
    const n = Math.min(len - s0, Math.floor(dec * 6 * sr));
    const pan = rng();
    for (let i = 0; i < n; i++) {
      const v = amp * Math.sin((2 * Math.PI * f * i) / sr) * Math.exp(-i / (dec * sr)) * (metal ? 1 : rng() * 2 - 1);
      L[s0 + i] += v * (1 - pan);
      R[s0 + i] += v * pan;
    }
  }

  lowpass(L, 5200, sr);
  lowpass(R, 5200, sr);
  saturate(L, 1.6);
  saturate(R, 1.6);
  highpass(L, 18, sr);
  highpass(R, 18, sr);
  let m = 0;
  for (let i = 0; i < len; i++) m = Math.max(m, Math.abs(L[i]), Math.abs(R[i]));
  const k = 0.95 / (m || 1);
  for (let i = 0; i < len; i++) {
    L[i] *= k;
    R[i] *= k;
  }
  return toBuffer(ctx, [L, R]);
}

/** Rocket motor: ignition pop then a fluttering, roaring jet that fades as it leaves. */
function synthRocket(ctx: BaseAudioContext, rng: () => number): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * 1.25);
  const out = new Float32Array(len);
  for (let i = 0; i < Math.floor(sr * 0.02); i++) {
    const t = i / sr;
    out[i] += (1 - t / 0.004) * Math.exp(-t / 0.003) * 0.8;
  }
  const jet = new Float32Array(len);
  let flutter = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    flutter += (rng() - 0.5) * 0.08;
    flutter *= 0.995;
    const env = (1 - Math.exp(-t / 0.035)) * Math.exp(-t / 0.42);
    jet[i] = (rng() * 2 - 1) * env * (1 + flutter * 2.5);
  }
  const jetLo = jet.slice();
  lowpass(jetLo, 650, sr);
  highpass(jet, 1400, sr);
  for (let i = 0; i < len; i++) out[i] += jetLo[i] * 3.2 + jet[i] * 0.6;
  saturate(out, 1.5);
  normalize(out);
  return toBuffer(ctx, [out]);
}

/** Ricochet: a hard strike and the bent round whining away with a falling pitch. */
function synthRicochet(ctx: BaseAudioContext, rng: () => number): AudioBuffer {
  const sr = ctx.sampleRate;
  const dur = 0.45 + rng() * 0.25;
  const len = Math.floor(sr * dur);
  const out = new Float32Array(len);
  addModes(out, sr, 0, [
    [2400 + rng() * 800, 0.3, 0.004],
    [4100 + rng() * 900, 0.2, 0.003],
  ]);
  const f0 = 2600 + rng() * 1800;
  const f1 = f0 * (0.42 + rng() * 0.15);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const x = t / dur;
    const f = f0 + (f1 - f0) * x + 80 * Math.sin(2 * Math.PI * 23 * t);
    ph += (2 * Math.PI * f) / sr;
    const env = Math.min(1, t / 0.008) * Math.pow(1 - x, 1.6);
    out[i] += Math.sin(ph) * env * 0.45 + (rng() * 2 - 1) * env * 0.05;
  }
  normalize(out, 0.8);
  return toBuffer(ctx, [out]);
}

/** A round passing close by: the sonic crack then a short tearing whizz. */
function synthFlyby(ctx: BaseAudioContext, rng: () => number): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * 0.22);
  const out = new Float32Array(len);
  const nT = 0.00045 + rng() * 0.0002;
  for (let i = 0; i < Math.floor(sr * nT * 2); i++) out[i] += 1 - i / sr / nT;
  const w = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    w[i] = (rng() * 2 - 1) * Math.exp(-t / 0.045) * Math.min(1, t / 0.003);
  }
  bandpass(w, 3200 + rng() * 1400, 1.6, sr);
  for (let i = 0; i < len; i++) out[i] += w[i] * 2.2;
  normalize(out, 0.85);
  return toBuffer(ctx, [out]);
}

/** Round hitting armour plate: a dull hit and the plate ringing. */
function synthArmor(ctx: BaseAudioContext, rng: () => number): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * 0.5);
  const out = new Float32Array(len);
  const n = new Float32Array(len);
  for (let i = 0; i < Math.floor(sr * 0.02); i++) n[i] = (rng() * 2 - 1) * Math.exp(-(i / sr) / 0.004);
  lowpass(n, 2400, sr);
  for (let i = 0; i < len; i++) out[i] += n[i] * 1.4;
  const base = 310 + rng() * 160;
  addModes(out, sr, 0, [
    [base, 0.3, 0.06],
    [base * 2.31, 0.22, 0.045],
    [base * 3.98, 0.16, 0.03],
    [base * 6.1, 0.1, 0.02],
  ]);
  saturate(out, 1.4);
  normalize(out, 0.85);
  return toBuffer(ctx, [out]);
}

/** Spent brass dropping onto a steel deck. */
function synthCasing(ctx: BaseAudioContext, rng: () => number): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * 0.35);
  const out = new Float32Array(len);
  let at = 0;
  for (let b = 0; b < 3; b++) {
    const amp = 0.25 * Math.pow(0.5, b);
    addModes(out, sr, at, [
      [5200 + rng() * 900, amp, 0.02],
      [7900 + rng() * 900, amp * 0.6, 0.012],
      [11800 + rng() * 800, amp * 0.3, 0.008],
    ]);
    at += 0.05 + rng() * 0.04;
  }
  normalize(out, 0.7);
  return toBuffer(ctx, [out]);
}

/**
 * Engine loop: six firing cycles of a cross-plane V8 at idle (uneven firing
 * gaps give the burble). Played back faster as revs rise.
 */
export const ENGINE_LOOP_IDLE_RPM = 900;

function synthEngineLoop(ctx: BaseAudioContext, rng: () => number): AudioBuffer {
  const sr = ctx.sampleRate;
  const cycleSec = 120 / ENGINE_LOOP_IDLE_RPM; // two crank turns per firing cycle
  const cycles = 6;
  const len = Math.floor(sr * cycleSec * cycles);
  const out = new Float32Array(len);
  // Cross-plane firing gaps per bank, in fractions of the cycle (sums to 1)
  const gaps = [0.125, 0.09, 0.16, 0.125, 0.09, 0.16, 0.125, 0.125];
  let pos = 0;
  for (let c = 0; c < cycles; c++) {
    for (let k = 0; k < 8; k++) {
      const s0 = Math.floor((pos + (rng() - 0.5) * 0.004) * sr);
      const amp = 0.75 + rng() * 0.35 + (k % 2 === 0 ? 0.12 : 0);
      const n = Math.floor(sr * 0.05);
      for (let i = 0; i < n && s0 + i < len; i++) {
        const t = i / sr;
        // exhaust pulse: sharp pressure step that rings in the pipe
        const pulse = Math.exp(-t / 0.006) * (1 - t / 0.05);
        const pipe = Math.sin(2 * Math.PI * 160 * t) * Math.exp(-t / 0.012);
        out[(s0 + i + len) % len] += amp * (pulse * 0.9 + pipe * 0.5 + (rng() * 2 - 1) * pulse * 0.35);
      }
      pos += gaps[k] * cycleSec;
    }
  }
  lowpass(out, 2200, sr);
  highpass(out, 20, sr);
  normalize(out, 0.8);
  return toBuffer(ctx, [out]);
}

/**
 * Open-desert impulse response: a ground reflection, scattered echoes off
 * dunes and rock walls, and a short diffuse tail. Gives distant fire its space.
 */
function synthDesertIR(ctx: BaseAudioContext, rng: () => number): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * 2.6);
  const L = new Float32Array(len);
  const R = new Float32Array(len);
  // Ground bounce
  L[Math.floor(sr * 0.006)] += 0.5;
  R[Math.floor(sr * 0.007)] += 0.5;
  // Discrete slap-back echoes from terrain features
  for (let e = 0; e < 26; e++) {
    const at = 0.06 + rng() * 1.6;
    const amp = (0.12 + rng() * 0.25) * Math.exp(-at / 0.7);
    const i = Math.floor(at * sr);
    const p = rng();
    L[i] += amp * (1 - p);
    R[i] += amp * p;
  }
  // Diffuse tail
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const env = Math.min(1, t / 0.03) * Math.exp(-t / 0.55);
    L[i] += (rng() * 2 - 1) * env * 0.12;
    R[i] += (rng() * 2 - 1) * env * 0.12;
  }
  lowpass(L, 3400, sr);
  lowpass(R, 3400, sr);
  return toBuffer(ctx, [L, R]);
}

export function buildSoundBank(ctx: BaseAudioContext): SoundBank {
  const rng = makeRng(0xd00e);
  const variants = <T>(n: number, f: () => T): T[] => Array.from({ length: n }, f);
  return {
    gun: {
      1: variants(4, () => synthGunshot(ctx, rng, 1)),
      2: variants(4, () => synthGunshot(ctx, rng, 2)),
      3: variants(4, () => synthGunshot(ctx, rng, 3)),
    },
    cannon: variants(3, () => synthGunshot(ctx, rng, 3, true)),
    rail: variants(2, () => synthRail(ctx, rng)),
    explosion: variants(3, () => synthExplosion(ctx, rng, 0.35)),
    bigExplosion: variants(2, () => synthExplosion(ctx, rng, 1)),
    rocket: variants(3, () => synthRocket(ctx, rng)),
    ricochet: variants(5, () => synthRicochet(ctx, rng)),
    flyby: variants(4, () => synthFlyby(ctx, rng)),
    armor: variants(4, () => synthArmor(ctx, rng)),
    casing: variants(3, () => synthCasing(ctx, rng)),
    engineLoop: synthEngineLoop(ctx, rng),
    reverbIR: synthDesertIR(ctx, rng),
  };
}
