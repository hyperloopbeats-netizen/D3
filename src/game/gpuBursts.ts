import * as THREE from 'three';

/**
 * GPU burst particles for explosions, sparks, smoke and muzzle effects.
 *
 * The old path simulated every combat particle on the CPU each frame and re-uploaded the
 * whole particle buffer to the GPU. Here each particle is written once when it is born
 * (origin, velocity, drag, gravity, birth time) and the vertex shader solves its motion in
 * closed form from the current time. The CPU does no per-particle work after spawning, and
 * only the few slots written this frame are uploaded, so a big firefight costs one draw call
 * and a few hundred bytes of upload instead of a full buffer every frame.
 */
export class GpuBurstSystem {
  public readonly points: THREE.Points;
  private readonly geo: THREE.BufferGeometry;
  private readonly mat: THREE.ShaderMaterial;
  private readonly capacity: number;
  private readonly origin: Float32Array;
  private readonly vel: Float32Array;
  private readonly color: Float32Array;
  private readonly params: Float32Array; // birth, life, size, kind
  private readonly phys: Float32Array; // drag, gravity, rot, spin
  private writeIdx = 0;
  private dirtyStart = -1;
  private dirtyCount = 0;
  private time = 0;
  private spawnedThisFrame = 0;
  public budgetPerFrame = 420;

  constructor(texture: THREE.Texture, pixelRatio: number, capacity = 6144) {
    this.capacity = capacity;
    this.origin = new Float32Array(capacity * 3);
    this.vel = new Float32Array(capacity * 3);
    this.color = new Float32Array(capacity * 3);
    this.params = new Float32Array(capacity * 4);
    this.phys = new Float32Array(capacity * 4);
    for (let i = 0; i < capacity; i++) {
      this.params[i * 4] = -1e6; // never born
      this.params[i * 4 + 1] = 0.001;
    }

    this.geo = new THREE.BufferGeometry();
    const mk = (arr: Float32Array, size: number) => {
      const a = new THREE.BufferAttribute(arr, size);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    // position attribute is required by three; we use it as the spawn origin
    this.geo.setAttribute('position', mk(this.origin, 3));
    this.geo.setAttribute('aVel', mk(this.vel, 3));
    this.geo.setAttribute('aColor', mk(this.color, 3));
    this.geo.setAttribute('aParams', mk(this.params, 4));
    this.geo.setAttribute('aPhys', mk(this.phys, 4));
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4000);

    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uMap: { value: texture },
        uTime: { value: 0 },
        uPixelRatio: { value: pixelRatio },
        uLightLevel: { value: 1 },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aVel;
        attribute vec3 aColor;
        attribute vec4 aParams; // birth, life, size, kind
        attribute vec4 aPhys;   // drag, gravity, rot, spin
        uniform float uTime;
        uniform float uPixelRatio;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vRot;
        void main() {
          float age = uTime - aParams.x;
          float life = max(0.05, aParams.y);
          if (age < 0.0 || age >= life) {
            vAlpha = 0.0;
            vRot = 0.0;
            vColor = vec3(0.0);
            gl_PointSize = 0.0;
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            return;
          }
          float k = max(aPhys.x, 0.0001);
          float g = aPhys.y;
          float e = exp(-k * age);
          float f = (1.0 - e) / k;
          vec3 p = position + aVel * f;
          // vertical motion with drag and gravity: vy' = -k vy - g
          p.y = position.y + (aVel.y + g / k) * f - (g / k) * age;

          float kind = aParams.w;
          float size = aParams.z;
          if (kind < 0.5) size += age * 1.48;
          else if (abs(kind - 4.0) < 0.5) size += age * 1.85;
          else if (abs(kind - 6.0) < 0.5) size += age * 2.6;
          else if (abs(kind - 5.0) < 0.5) size = max(0.18, size - age * 0.65);

          float t = 1.0 - age / life; // remaining fraction, matches the CPU pool's fade curve
          float fadeOut = pow(min(1.0, t * 1.15), 0.78);
          float fadeIn = t < 0.88 ? 1.0 : (1.0 - t) / 0.12;
          vAlpha = min(0.84, fadeOut * 0.84) * fadeIn;
          vColor = aColor;
          vRot = aPhys.z + aPhys.w * age;

          vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
          float dist = max(1.0, -mvPos.z);
          gl_PointSize = clamp(size * 265.0 * uPixelRatio / dist, 2.0, 118.0);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform float uLightLevel;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vRot;
        void main() {
          if (vAlpha <= 0.01) discard;
          vec2 p = gl_PointCoord - 0.5;
          float c = cos(vRot);
          float s = sin(vRot);
          vec2 rUv = vec2(p.x * c - p.y * s, p.x * s + p.y * c) + 0.5;
          if (rUv.x < 0.0 || rUv.x > 1.0 || rUv.y < 0.0 || rUv.y > 1.0) discard;
          float alpha = texture2D(uMap, rUv).a * vAlpha;
          if (alpha <= 0.01) discard;
          float sunGrad = mix(0.84, 1.12, clamp(1.0 - gl_PointCoord.y, 0.0, 1.0));
          gl_FragColor = vec4(vColor * sunGrad * uLightLevel, alpha);
        }
      `,
    });

    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
  }

  public emit(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    r: number,
    g: number,
    b: number,
    size: number,
    life: number,
    drag: number,
    gravity: number,
    kind: number,
  ): void {
    if (this.spawnedThisFrame >= this.budgetPerFrame) return;
    this.spawnedThisFrame++;
    const i = this.writeIdx;
    const i3 = i * 3;
    const i4 = i * 4;
    this.origin[i3] = x;
    this.origin[i3 + 1] = y;
    this.origin[i3 + 2] = z;
    this.vel[i3] = vx;
    this.vel[i3 + 1] = vy;
    this.vel[i3 + 2] = vz;
    this.color[i3] = Math.min(1, Math.max(0, r));
    this.color[i3 + 1] = Math.min(1, Math.max(0, g));
    this.color[i3 + 2] = Math.min(1, Math.max(0, b));
    this.params[i4] = this.time;
    this.params[i4 + 1] = Math.max(0.05, life);
    this.params[i4 + 2] = size;
    this.params[i4 + 3] = kind;
    this.phys[i4] = drag;
    this.phys[i4 + 1] = gravity;
    this.phys[i4 + 2] = Math.random() * Math.PI * 2;
    const spinMag = kind === 0 || kind === 4 || kind === 6 ? 1.8 : 0.7;
    this.phys[i4 + 3] = (Math.random() - 0.5) * spinMag;

    if (this.dirtyStart < 0) {
      this.dirtyStart = i;
      this.dirtyCount = 1;
    } else {
      this.dirtyCount = Math.min(this.capacity, this.dirtyCount + 1);
    }
    this.writeIdx = (i + 1) % this.capacity;
  }

  /** Advance the shader clock and upload only the slots written since the last frame. */
  public update(dt: number, lightLevel: number): void {
    this.time += Math.min(0.1, Math.max(0, dt));
    this.mat.uniforms.uTime.value = this.time;
    this.mat.uniforms.uLightLevel.value = lightLevel;
    this.spawnedThisFrame = 0;
    if (this.dirtyStart < 0) return;
    const start = this.dirtyStart;
    const count = this.dirtyCount;
    const attrs: Array<[string, number]> = [
      ['position', 3],
      ['aVel', 3],
      ['aColor', 3],
      ['aParams', 4],
      ['aPhys', 4],
    ];
    for (const [name, size] of attrs) {
      const a = this.geo.getAttribute(name) as THREE.BufferAttribute;
      a.clearUpdateRanges();
      if (start + count <= this.capacity) {
        a.addUpdateRange(start * size, count * size);
      } else {
        const first = this.capacity - start;
        a.addUpdateRange(start * size, first * size);
        a.addUpdateRange(0, (count - first) * size);
      }
      a.needsUpdate = true;
    }
    this.dirtyStart = -1;
    this.dirtyCount = 0;
  }

  public setPixelRatio(pr: number): void {
    this.mat.uniforms.uPixelRatio.value = pr;
  }

  public clear(): void {
    for (let i = 0; i < this.capacity; i++) this.params[i * 4] = -1e6;
    const a = this.geo.getAttribute('aParams') as THREE.BufferAttribute;
    a.clearUpdateRanges();
    a.needsUpdate = true;
  }

  public dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}
