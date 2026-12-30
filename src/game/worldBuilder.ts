import * as THREE from 'three';
import { createRng, getCentralGarageLayout, isProtectedTerrainZone, sampleTerrainHeight, SURFACE_LIST, type CraterBounds, type TerrainData } from './terrain';
import type { ProceduralTextures } from './textures';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getStationWeaponClass, type StationWeaponClass } from './stationWeapons';
import type { ActiveWeather, HealingGarageInfo, StationType, SurfaceType } from './types';

export interface NanoLaserArmVisual {
  origin: THREE.Vector3;
  beam: THREE.Mesh;
  halo: THREE.Mesh;
  tip: THREE.Mesh;
  head: THREE.Group;
}

export interface ArenaStationVisual {
  id: number;
  name: string;
  type: StationType;
  x: number;
  y: number;
  z: number;
  radius: number;
  visualScale: number;
  group: THREE.Group;
  ring: THREE.Mesh;
  beacon: THREE.Object3D;
  beaconMat: THREE.MeshStandardMaterial;
  iconHaloMat: THREE.MeshBasicMaterial;
  neonColorHex: number;
  baseBeaconY: number;
  haloMat: THREE.MeshBasicMaterial;
  shaftMat: THREE.MeshBasicMaterial;
  captureRing: THREE.Mesh;
  captureRingMat: THREE.MeshBasicMaterial;
  laserArms: NanoLaserArmVisual[];
  laserBeamMat: THREE.MeshBasicMaterial;
  laserHaloMat: THREE.MeshBasicMaterial;
  holoCore: THREE.Mesh;
  catwalkRing: THREE.Mesh;
  defenseTurrets: Array<{
    group: THREE.Group;
    head: THREE.Group;
    barrelPivot: THREE.Group;
    barrelGroup: THREE.Group;
    muzzleFlash: THREE.Group;
    aimLaser: THREE.Mesh;
    aimLaserDot?: THREE.Mesh;
    muzzleWorld: THREE.Vector3;
    baseLocal: THREE.Vector3;
    recoil: number;
    muzzleFlashTimer: number;
    aimTargetId?: number | null;
    aligned?: boolean;
  }>;
  turretMat: THREE.MeshStandardMaterial;
  threatMats?: {
    red: THREE.MeshBasicMaterial;
    green: THREE.MeshBasicMaterial;
    blue: THREE.MeshBasicMaterial;
  };
  threatRingMat?: THREE.MeshBasicMaterial;
  siegeShieldMat: THREE.MeshBasicMaterial;
  siegeShieldMesh: THREE.Mesh;
  siegeShieldInnerMat?: THREE.MeshBasicMaterial;
  siegeShieldInnerMesh?: THREE.Mesh;
}

export interface GarageConsoleScreen {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  role: 'armor' | 'weapons' | 'progress' | 'systems';
}

export interface GarageLiftPlatformVisual {
  group: THREE.Group;
  runwayGroup: THREE.Group;
  scissorArms: THREE.Mesh[];
  scanRing: THREE.Mesh;
  baseX: number;
  baseZ: number;
  deckY: number;
  currentHeight: number;
  isHero: boolean;
}

export interface GarageVisuals {
  lifts: GarageLiftPlatformVisual[];
  consoles: GarageConsoleScreen[];
}

export interface WaypointBeaconVisual {
  group: THREE.Group;
  pillarMat: THREE.MeshBasicMaterial;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  diamond: THREE.Mesh;
  diamondMat: THREE.MeshBasicMaterial;
}

export interface CtfFlagVisual {
  group: THREE.Group;
  cloth: THREE.Mesh;
  shaftMat: THREE.MeshBasicMaterial;
  haloMat: THREE.MeshBasicMaterial;
}

export interface CtfWorldVisuals {
  alphaBarGroup: THREE.Group;
  bravoBarGroup: THREE.Group;
  alphaFieldPad: THREE.Group;
  bravoFieldPad: THREE.Group;
  alphaFlag: CtfFlagVisual;
  bravoFlag: CtfFlagVisual;
  alphaFieldFlag: CtfFlagVisual;
  bravoFieldFlag: CtfFlagVisual;
  alphaFieldHalo: THREE.Mesh;
  bravoFieldHalo: THREE.Mesh;
}

export interface FoliageFallItem {
  knocked: boolean;
  angle: number;
  vel: number;
  dirX: number;
  dirZ: number;
}

export interface WorldObjects {
  group: THREE.Group;
  skyMesh: THREE.Mesh;
  terrainMesh: THREE.Mesh;
  waterMesh: THREE.Mesh;
  stations: ArenaStationVisual[];
  ctf: CtfWorldVisuals;
  garage: HealingGarageInfo;
  garageVisuals: GarageVisuals;
  nightEmissives: THREE.MeshStandardMaterial[];
  nightPointLights: THREE.PointLight[];
  foliageState: {
    trees: FoliageFallItem[];
    palms: FoliageFallItem[];
    shrubs: FoliageFallItem[];
    grass: FoliageFallItem[];
    cacti: FoliageFallItem[];
    agaves: FoliageFallItem[];
  };
  waterUniforms: {
    uTime: { value: number };
    uSkyColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uNightAmount: { value: number };
  };
  skyUniforms: {
    uTopColor: { value: THREE.Color };
    uMidColor: { value: THREE.Color };
    uBotColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uTime: { value: number };
    uCloudCover: { value: number };
    uNightAmount: { value: number };
  };
  gateGroup: THREE.Group;
  gateRing: THREE.Mesh;
  beacon: THREE.Mesh;
  gateFlags: THREE.Mesh[];
  trajectoryLine: THREE.Line;
  lockPathLine: THREE.Line;
  lockLaserBeam: THREE.Mesh;
  lockLaserCore: THREE.Mesh;
  waypointBeacons: WaypointBeaconVisual[];
  propMeshes: {
    rockInst: THREE.InstancedMesh;
    trunkInst: THREE.InstancedMesh;
    canopyInst: THREE.InstancedMesh;
    upperInst: THREE.InstancedMesh;
    palmTrunkInst: THREE.InstancedMesh;
    palmCrownInst: THREE.InstancedMesh;
    shrubInst: THREE.InstancedMesh;
    grassInst: THREE.InstancedMesh;
    cactusInst: THREE.InstancedMesh;
    agaveInst: THREE.InstancedMesh;
    postInst: THREE.InstancedMesh;
  };
  dispose: () => void;
}

const SURFACE_COLORS: Record<SurfaceType, THREE.Color> = {
  road: new THREE.Color(0x946239),
  sand: new THREE.Color(0xd9ad6e),
  grass: new THREE.Color(0x2a5c1c),
  mud: new THREE.Color(0x2f1e12),
  water: new THREE.Color(0x1f3842),
  rock: new THREE.Color(0x9a6242),
  snow: new THREE.Color(0xdde6f0),
};

const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _col = new THREE.Color();

/**
 * Sculpts a craggy stratified sandstone cliff/butte geometry with vertical flutes
 * and stepped desert mesa ledges.
 */
function createCliffButteGeometry(seed: number): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.68, 1.15, 1.0, 14, 7);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const rng = createRng(seed);
  const phaseA = rng() * Math.PI * 2;
  const phaseB = rng() * Math.PI * 2;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i); // -0.5 .. 0.5
    let z = pos.getZ(i);
    const angle = Math.atan2(z, x);
    const ny = y + 0.5; // 0 bottom .. 1 top

    // Vertical sandstone flutes & deep fissures
    const flute =
      Math.sin(angle * 5 + phaseA) * 0.14 +
      Math.cos(angle * 9 + phaseB) * 0.08 +
      Math.sin(angle * 13 + ny * 3.0) * 0.04;

    // Horizontal stepped sedimentary ledges
    const ledge = Math.sin(ny * Math.PI * 6) * 0.045;
    const radScale = 1 + flute + ledge;
    const taperTop = ny > 0.78 ? 1 - (ny - 0.78) * 0.7 : 1;

    x *= radScale * taperTop;
    z *= radScale * taperTop;

    // Craggy pinnacle crown instead of a flat disc
    if (ny > 0.88) {
      y += Math.sin(angle * 3 + phaseA) * 0.08 + Math.cos(angle * 6 + phaseB) * 0.05;
    }

    pos.setXYZ(i, x, y + 0.5, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Merges a fan of 9 gracefully arched drooping palm fronds into a single BufferGeometry
 * so all oasis palms render in just two instanced draw calls (trunk + crown).
 */
function createPalmCrownGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const frondCount = 9;
  const segs = 5;
  let vOffset = 0;

  for (let f = 0; f < frondCount; f++) {
    const yaw = (f / frondCount) * Math.PI * 2 + (f % 2) * 0.16;
    const tierTilt = f % 3 === 0 ? 0.42 : f % 3 === 1 ? 0.16 : -0.06;
    const len = f % 3 === 0 ? 2.6 : f % 3 === 1 ? 3.2 : 2.95;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const dist = t * len;
      const archY = Math.sin(t * Math.PI * 0.85) * 0.72 + tierTilt * dist - t * t * 1.45;
      const halfW = Math.sin(t * Math.PI) * 0.56 + (1 - t) * 0.08;
      // Local right vector perpendicular to frond direction
      const rx = -sinY;
      const rz = cosY;
      const cx = cosY * dist;
      const cz = sinY * dist;

      positions.push(cx - rx * halfW, archY - 0.1, cz - rz * halfW);
      positions.push(cx, archY + 0.07, cz);
      positions.push(cx + rx * halfW, archY - 0.1, cz + rz * halfW);
      uvs.push(0, t, 0.5, t, 1, t);
    }

    for (let s = 0; s < segs; s++) {
      const a = vOffset + s * 3;
      const b = a + 3;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
      indices.push(a + 1, b + 1, a + 2, a + 2, b + 1, b + 2);
    }
    vOffset += (segs + 1) * 3;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Curved multi-blade desert/oasis grass tuft geometry for rich ground cover & reeds.
 */
function createGrassTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const blades = 7;
  let vOffset = 0;

  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + (i % 2) * 0.35;
    const h = 0.65 + (i % 3) * 0.24;
    const spread = 0.18 + (i % 2) * 0.14;
    const bend = 0.22 + (i % 3) * 0.12;
    const bw = 0.11;
    const cx = Math.cos(a);
    const cz = Math.sin(a);
    const rx = -cz;
    const rz = cx;

    const baseX = cx * spread * 0.5;
    const baseZ = cz * spread * 0.5;
    const midX = cx * (spread * 0.7 + bend * 0.35);
    const midZ = cz * (spread * 0.7 + bend * 0.35);
    const tipX = cx * (spread + bend);
    const tipZ = cz * (spread + bend);

    positions.push(
      baseX - rx * bw, 0, baseZ - rz * bw,
      baseX + rx * bw, 0, baseZ + rz * bw,
      midX - rx * bw * 0.65, h * 0.55, midZ - rz * bw * 0.65,
      midX + rx * bw * 0.65, h * 0.55, midZ + rz * bw * 0.65,
      tipX, h, tipZ,
    );
    // Deep rooted forest green -> rich sunlit emerald grass blade tip (prevents pastel washout)
    colors.push(
      0.08, 0.22, 0.05,
      0.08, 0.22, 0.05,
      0.16, 0.38, 0.09,
      0.16, 0.38, 0.09,
      0.34, 0.58, 0.16,
    );
    indices.push(
      vOffset, vOffset + 1, vOffset + 2,
      vOffset + 1, vOffset + 3, vOffset + 2,
      vOffset + 2, vOffset + 3, vOffset + 4,
    );
    vOffset += 5;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Slightly curved leaning palm trunk tapering upward.
 */
function createPalmTrunkGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.14, 0.3, 6.2, 8, 6);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) + 3.1; // 0..6.2
    const t = y / 6.2;
    const curveX = Math.sin(t * Math.PI * 0.72) * 0.62;
    const ring = 1 + Math.sin(y * 7.5) * 0.06;
    pos.setXYZ(i, pos.getX(i) * ring + curveX, y, pos.getZ(i) * ring);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Multi-armed desert Saguaro cactus merged into a single BufferGeometry for instancing.
 */
function createCactusGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const main = new THREE.CylinderGeometry(0.24, 0.28, 3.8, 8);
  main.translate(0, 1.9, 0);
  parts.push(main);

  const armL = new THREE.CylinderGeometry(0.16, 0.19, 1.45, 7);
  armL.translate(-0.56, 2.35, 0);
  parts.push(armL);

  const elbowL = new THREE.CylinderGeometry(0.15, 0.17, 0.65, 7);
  elbowL.rotateZ(Math.PI / 2);
  elbowL.translate(-0.32, 1.72, 0);
  parts.push(elbowL);

  const armR = new THREE.CylinderGeometry(0.15, 0.18, 1.25, 7);
  armR.translate(0.54, 2.68, 0.04);
  parts.push(armR);

  const elbowR = new THREE.CylinderGeometry(0.14, 0.16, 0.62, 7);
  elbowR.rotateZ(Math.PI / 2);
  elbowR.translate(0.31, 2.12, 0.04);
  parts.push(elbowR);

  return mergeSimpleGeos(parts);
}

/**
 * Spiky arid Agave / Yucca rosette geometry for rich desert foreground scatter.
 */
function createAgaveGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const leaves = 11;
  let vOff = 0;
  for (let i = 0; i < leaves; i++) {
    const a = (i / leaves) * Math.PI * 2 + (i % 2) * 0.2;
    const tilt = i % 2 === 0 ? 0.55 : 0.92;
    const len = i % 2 === 0 ? 1.15 : 0.9;
    const w = 0.19;
    const cx = Math.cos(a);
    const cz = Math.sin(a);
    const rx = -cz;
    const rz = cx;
    const tipX = cx * len * Math.sin(tilt);
    const tipY = len * Math.cos(tilt);
    const tipZ = cz * len * Math.sin(tilt);
    positions.push(
      -rx * w, 0.0, -rz * w,
      rx * w, 0.0, rz * w,
      tipX, tipY, tipZ,
    );
    indices.push(vOff, vOff + 1, vOff + 2);
    vOff += 3;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function mergeSimpleGeos(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let offset = 0;
  for (const g of geos) {
    const p = g.attributes.position as THREE.BufferAttribute;
    const n = g.attributes.normal as THREE.BufferAttribute;
    const idx = g.index;
    for (let i = 0; i < p.count; i++) {
      positions.push(p.getX(i), p.getY(i), p.getZ(i));
      normals.push(n ? n.getX(i) : 0, n ? n.getY(i) : 1, n ? n.getZ(i) : 0);
    }
    if (idx) {
      for (let i = 0; i < idx.count; i++) indices.push(idx.getX(i) + offset);
    } else {
      for (let i = 0; i < p.count; i++) indices.push(i + offset);
    }
    offset += p.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  out.setIndex(indices);
  return out;
}

/**
 * Builds an off-road desert truss gantry with an orange "AIM DUNE" banner and
 * flanking curved orange feather flags matching the reference scene.
 */
function buildGantryGate(
  textures: ProceduralTextures,
  enableShadows: boolean,
): { gateGroup: THREE.Group; bannerMesh: THREE.Mesh; beacon: THREE.Mesh; flags: THREE.Mesh[] } {
  const gateGroup = new THREE.Group();
  const matTruss = new THREE.MeshStandardMaterial({
    color: 0xbac0c4,
    roughness: 0.42,
    metalness: 0.78,
  });
  const matBanner = new THREE.MeshStandardMaterial({
    map: textures.gateBanner,
    roughness: 0.65,
    metalness: 0.06,
    side: THREE.DoubleSide,
  });
  const matFlag = new THREE.MeshStandardMaterial({
    color: 0xd9692b,
    roughness: 0.72,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const matPole = new THREE.MeshStandardMaterial({
    color: 0x3b3530,
    roughness: 0.6,
    metalness: 0.5,
  });

  const halfSpan = 5.4;
  const height = 5.8;
  const trussDepth = 0.48;

  // Vertical side truss towers (4 thin aluminum legs per side + cross braces)
  [-halfSpan, halfSpan].forEach((sideX) => {
    const legGeo = new THREE.BoxGeometry(0.11, height, 0.11);
    [
      [-0.22, -trussDepth * 0.5],
      [0.22, -trussDepth * 0.5],
      [-0.22, trussDepth * 0.5],
      [0.22, trussDepth * 0.5],
    ].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(legGeo, matTruss);
      leg.position.set(sideX + lx, height * 0.5, lz);
      leg.castShadow = enableShadows;
      gateGroup.add(leg);
    });

    // Horizontal & diagonal cross rungs
    const rungGeo = new THREE.BoxGeometry(0.52, 0.065, 0.065);
    const sideRungGeo = new THREE.BoxGeometry(0.065, 0.065, trussDepth);
    for (let ry = 0.6; ry < height; ry += 0.9) {
      const f = new THREE.Mesh(rungGeo, matTruss);
      f.position.set(sideX, ry, trussDepth * 0.5);
      gateGroup.add(f);
      const b = new THREE.Mesh(rungGeo, matTruss);
      b.position.set(sideX, ry, -trussDepth * 0.5);
      gateGroup.add(b);
      const sL = new THREE.Mesh(sideRungGeo, matTruss);
      sL.position.set(sideX - 0.22, ry, 0);
      gateGroup.add(sL);
      const sR = new THREE.Mesh(sideRungGeo, matTruss);
      sR.position.set(sideX + 0.22, ry, 0);
      gateGroup.add(sR);
    }

    // Ground sand anchor footing
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.22, 0.85), matPole);
    base.position.set(sideX, 0.1, 0);
    gateGroup.add(base);
  });

  // Overhead horizontal aluminum box truss
  const beamSpan = halfSpan * 2 + 0.6;
  const beamGeo = new THREE.BoxGeometry(beamSpan, 0.1, 0.1);
  [
    [height, trussDepth * 0.5],
    [height, -trussDepth * 0.5],
    [height - 0.82, trussDepth * 0.5],
    [height - 0.82, -trussDepth * 0.5],
  ].forEach(([by, bz]) => {
    const beam = new THREE.Mesh(beamGeo, matTruss);
    beam.position.set(0, by, bz);
    beam.castShadow = enableShadows;
    gateGroup.add(beam);
  });

  // Truss diagonal webbing along top span
  const webGeo = new THREE.BoxGeometry(0.06, 0.92, 0.06);
  for (let wx = -halfSpan + 0.5; wx <= halfSpan - 0.5; wx += 1.0) {
    const diagF = new THREE.Mesh(webGeo, matTruss);
    diagF.position.set(wx, height - 0.41, trussDepth * 0.5);
    diagF.rotation.z = (Math.round(wx) % 2 === 0 ? 1 : -1) * 0.58;
    gateGroup.add(diagF);
    const diagB = new THREE.Mesh(webGeo, matTruss);
    diagB.position.set(wx, height - 0.41, -trussDepth * 0.5);
    diagB.rotation.z = (Math.round(wx) % 2 === 0 ? -1 : 1) * 0.58;
    gateGroup.add(diagB);
  }

  // Center orange "AIM DUNE" banner panel mounted cleanly on the truss
  const bannerMesh = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 1.38), matBanner);
  bannerMesh.position.set(0, height - 0.42, trussDepth * 0.5 + 0.08);
  gateGroup.add(bannerMesh);
  const bannerBack = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 1.38), matBanner);
  bannerBack.position.set(0, height - 0.42, -(trussDepth * 0.5 + 0.08));
  bannerBack.rotation.y = Math.PI;
  gateGroup.add(bannerBack);

  // Two tall flanking orange feather flags planted firmly in the sand
  const flagShape = new THREE.Shape();
  flagShape.moveTo(0, 0);
  flagShape.lineTo(0.85, 0.28);
  flagShape.quadraticCurveTo(1.08, 1.9, 0.72, 3.6);
  flagShape.quadraticCurveTo(0.32, 4.15, 0, 4.25);
  flagShape.closePath();
  const flagGeo = new THREE.ShapeGeometry(flagShape, 12);

  const flags: THREE.Mesh[] = [];
  [-halfSpan - 2.9, halfSpan + 2.9].forEach((fx, idx) => {
    const dir = idx === 0 ? 1 : -1;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.055, 5.2, 6), matPole);
    pole.position.set(fx, 2.6, -0.3);
    gateGroup.add(pole);

    const flagMesh = new THREE.Mesh(flagGeo, matFlag);
    flagMesh.position.set(fx, 0.95, -0.3);
    flagMesh.scale.x = dir;
    flagMesh.castShadow = enableShadows;
    gateGroup.add(flagMesh);
    flags.push(flagMesh);
  });

  // Very subtle atmospheric vertical marker beam so distant gates stay discoverable
  const beaconGeo = new THREE.CylinderGeometry(0.12, 0.26, 44, 8);
  const beaconMat = new THREE.MeshBasicMaterial({
    color: 0xff8c42,
    transparent: true,
    opacity: 0.08,
    depthWrite: false,
  });
  const beacon = new THREE.Mesh(beaconGeo, beaconMat);
  beacon.position.y = 28;
  gateGroup.add(beacon);

  return { gateGroup, bannerMesh, beacon, flags };
}

export function buildWorldMeshes(
  terrain: TerrainData,
  textures: ProceduralTextures,
  enableShadows: boolean,
): WorldObjects {
  const group = new THREE.Group();

  // 1. Dynamic Day/Night Atmospheric Sky Dome (Rayleigh/Mie scattering, sunset glow, clouds, stars & full moon)
  // Radius stays well inside every graphics tier's near/far clip while the vertex shader pins NDC depth at 0.99999
  // so the dome can never be clipped into a beige circle by camera.far.
  const skyGeo = new THREE.SphereGeometry(480, 40, 24);
  const skyUniforms = {
    uTopColor: { value: new THREE.Color(0x235fa0) },
    uMidColor: { value: new THREE.Color(0x7aa3c9) },
    uBotColor: { value: new THREE.Color(0xd7cbb6) },
    uSunDir: { value: new THREE.Vector3(0.62, 0.42, 0.65).normalize() },
    uTime: { value: 0 },
    uCloudCover: { value: 0.28 },
    uNightAmount: { value: 0 },
  };
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        vec3 skyPos = cameraPosition + vWorldDir * 480.0;
        vec4 clipPos = projectionMatrix * viewMatrix * vec4(skyPos, 1.0);
        gl_Position = vec4(clipPos.xy, clipPos.w * 0.99998, clipPos.w);
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uBotColor;
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform float uCloudCover;
      uniform float uNightAmount;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float hash3(vec3 p) {
        return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453123);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p = rot * p * 2.06 + vec2(17.1, 31.7);
          a *= 0.5;
        }
        return v;
      }
      void main() {
        vec3 dir = normalize(vWorldDir);
        vec3 sunD = normalize(uSunDir);
        vec3 moonD = normalize(vec3(-sunD.x * 0.85, max(0.24, -sunD.y * 0.92 + 0.15), -sunD.z * 0.85));
        float h = dir.y;
        float sunAmt = max(0.0, dot(dir, sunD));
        float moonAmt = max(0.0, dot(dir, moonD));
        float sunsetAmt = exp(-pow((sunD.y - 0.08) / 0.22, 2.0)) * (1.0 - uNightAmount * 0.72);

        // Rayleigh gradient from horizon to crisp azure zenith
        vec3 col = mix(uBotColor, uMidColor, smoothstep(-0.02, 0.13, h));
        col = mix(col, uTopColor, smoothstep(0.11, 0.48, h));

        // Warm Mie forward-scattering golden/amber glow around the sun
        float mie = pow(sunAmt, 3.0) * 0.34 + pow(sunAmt, 12.0) * 0.32;
        vec3 mieCol = mix(vec3(1.0, 0.88, 0.72), vec3(1.0, 0.5, 0.24), sunsetAmt);
        col += mieCol * mie * (1.0 - uCloudCover * 0.5) * (1.0 - uNightAmount * 0.88);

        // Horizon rose/amber belt at dawn & sunset
        float horizonBand = exp(-max(0.0, h) * 8.5);
        col += vec3(0.95, 0.38, 0.18) * horizonBand * sunsetAmt * (0.28 + 0.36 * pow(sunAmt, 2.0)) * (1.0 - uCloudCover * 0.45);

        // Twinkling crisp pinpoint starry night sky + faint Milky Way band
        if (uNightAmount > 0.04 && h > 0.02) {
          float starFade = smoothstep(0.02, 0.22, h) * smoothstep(0.04, 0.7, uNightAmount) * (1.0 - uCloudCover * 0.78);
          vec3 scaledDir = dir * 135.0;
          vec3 sCell = floor(scaledDir);
          vec3 sLocal = fract(scaledDir) - 0.5;
          float sRand = hash3(sCell);
          if (sRand > 0.978) {
            vec3 jOff = vec3(
              fract(sRand * 13.7) - 0.5,
              fract(sRand * 29.3) - 0.5,
              fract(sRand * 47.9) - 0.5
            ) * 0.48;
            float dStar = length(sLocal - jOff);
            float pin = smoothstep(0.18, 0.03, dStar);
            float twinkle = 0.65 + 0.35 * sin(uTime * (2.0 + sRand * 4.5) + sRand * 90.0);
            float br = smoothstep(0.978, 0.999, sRand) * pin * twinkle * starFade;
            vec3 starCol = mix(vec3(0.76, 0.87, 1.0), vec3(1.0, 0.92, 0.82), fract(sRand * 17.3));
            col += starCol * br * 1.6;
          }
          // Subtle galactic dust ribbon
          float mw = exp(-pow(dir.x * 1.4 + dir.z * 0.55 - 0.18, 2.0) * 9.0) * fbm(dir.xz * 4.2);
          col += vec3(0.1, 0.14, 0.24) * mw * starFade * 0.5;
        }

        // Crisp full moon disc & silvery lunar halo during dusk/night
        if (uNightAmount > 0.08) {
          float moonAlpha = smoothstep(0.08, 0.52, uNightAmount) * (1.0 - uCloudCover * 0.62);
          float halo = pow(moonAmt, 9.0) * 0.26 + pow(moonAmt, 42.0) * 0.38;
          float disc = smoothstep(0.9978, 0.9991, moonAmt);
          col += vec3(0.62, 0.76, 0.96) * halo * moonAlpha;
          col += vec3(0.93, 0.96, 1.0) * disc * 1.15 * moonAlpha;
        }

        if (h > 0.025) {
          float horizonFade = smoothstep(0.025, 0.2, h);

          // High wispy cirrus streaks
          vec2 cirrusUv = dir.xz / (h + 0.24) * 2.4 + vec2(uTime * 0.008, uTime * 0.003);
          float cirrus = fbm(cirrusUv * vec2(1.6, 0.7));
          float cirrusMask = smoothstep(0.54 - uCloudCover * 0.26, 0.9, cirrus) * horizonFade;
          vec3 cirrusCol = mix(vec3(0.99, 0.96, 0.91), vec3(1.0, 0.64, 0.46), sunsetAmt * 0.85);
          cirrusCol = mix(cirrusCol, vec3(0.24, 0.32, 0.48), uNightAmount * 0.85);
          col = mix(col, cirrusCol, cirrusMask * (0.24 + uCloudCover * 0.28));

          // Volumetric backlit cumulus cloud deck (multi-sample self-shadow!)
          vec2 cuv = dir.xz / (h + 0.19) * 1.15 + vec2(uTime * 0.015, -uTime * 0.006);
          float dBase = fbm(cuv);
          float dSun = fbm(cuv + sunD.xz * 0.14);
          float thresh = 0.58 - uCloudCover * 0.32;
          float cloudDensity = smoothstep(thresh, thresh + 0.26, dBase) * horizonFade;
          if (cloudDensity > 0.01) {
            float selfShadow = clamp(1.0 - (dSun - dBase) * 3.4, 0.28, 1.0);
            float silverLining = pow(sunAmt, 8.0) * (1.0 - cloudDensity * 0.55) * 0.65 * (1.0 - uNightAmount);
            vec3 cloudDark = mix(vec3(0.46, 0.5, 0.58), vec3(0.28, 0.33, 0.4), uCloudCover);
            cloudDark = mix(cloudDark, vec3(0.32, 0.19, 0.28), sunsetAmt * 0.75);
            cloudDark = mix(cloudDark, vec3(0.05, 0.08, 0.14), uNightAmount * 0.9);
            vec3 cloudLit = mix(vec3(1.0, 0.97, 0.91), vec3(0.84, 0.88, 0.92), uCloudCover * 0.5);
            cloudLit = mix(cloudLit, vec3(1.0, 0.66, 0.42), sunsetAmt * 0.85);
            cloudLit = mix(cloudLit, vec3(0.24, 0.32, 0.46), uNightAmount * 0.9);
            vec3 rimCol = mix(vec3(1.0, 0.92, 0.78), vec3(1.0, 0.54, 0.26), sunsetAmt);
            vec3 cloudCol = mix(cloudDark, cloudLit, selfShadow) + rimCol * silverLining;
            col = mix(col, cloudCol, cloudDensity * (0.68 + uCloudCover * 0.26));
          }
        }

        // Sun disc hidden so no bright beige circle moves beside the mountains

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = -1000;
  group.add(skyMesh);

  // 2. Eroded Multi-Biome Terrain Mesh with Wind-Rippled Sand Albedo + Bump
  const seg = terrain.gridSize - 1;
  const terrainGeo = new THREE.PlaneGeometry(terrain.worldSize, terrain.worldSize, seg, seg);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const cSediment = new THREE.Color(0xb68d5c);
  const cWetDark = new THREE.Color(0x281c12);
  const cCrest = new THREE.Color(0xc9a67e);
  const cRockDark = new THREE.Color(0x4b2e1e);

  for (let gz = 0; gz < terrain.gridSize; gz++) {
    for (let gx = 0; gx < terrain.gridSize; gx++) {
      const idx = gz * terrain.gridSize + gx;
      const h = terrain.heights[idx];
      posAttr.setY(idx, h);

      const sType = SURFACE_LIST[terrain.surfaces[idx]] ?? 'sand';
      _col.copy(SURFACE_COLORS[sType]);

      // Blend sediment deposition highlights carved by hydraulic erosion
      const sed = Math.min(1, terrain.sediment[idx] * 2.2);
      if (sType !== 'water' && sType !== 'snow' && sType !== 'road') {
        _col.lerp(cSediment, sed * 0.35);
      }

      // Darken wet shorelines, mud basins & eroded gullies
      const wet = terrain.wetMask[idx];
      if (sType !== 'snow' && sType !== 'water') {
        _col.lerp(cWetDark, wet * (sType === 'mud' ? 0.45 : 0.22));
      }

      // Subtle sunlit wind-swept sand crests (darker so shadows & dunes stay rich)
      if (sType === 'sand' && h > 4) {
        _col.lerp(cCrest, Math.min(0.22, (h - 4) / 22));
      }

      // Stratify darker red-ochre canyon cliff rock bands
      if (sType === 'rock') {
        const band = Math.sin(h * 1.15) * 0.5 + 0.5;
        _col.lerp(cRockDark, band * 0.52);
      }

      // Blend carved dirt trail softly
      const rMask = terrain.roadMask[idx];
      if (rMask > 0.14 && sType !== 'water') {
        _col.lerp(SURFACE_COLORS.road, rMask * 0.48);
      }

      colors[idx * 3] = _col.r;
      colors[idx * 3 + 1] = _col.g;
      colors[idx * 3 + 2] = _col.b;
    }
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.sandRippleMap,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
    envMapIntensity: 0.22,
    bumpMap: textures.terrainBump,
    bumpScale: 1.48,
    roughnessMap: textures.terrainRoughness,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = enableShadows;
  group.add(terrainMesh);

  // 2b. Towering Stratified Red-Ochre Desert Canyon Cliffs & Buttes (Wadi Rum / Moab backdrop)
  const cliffGeoA = createCliffButteGeometry(terrain.seed ^ 0x41a7);
  const cliffGeoB = createCliffButteGeometry(terrain.seed ^ 0x89b3);
  const cliffMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.cliffRockMap,
    bumpMap: textures.cliffRockMap,
    bumpScale: 0.96,
    roughness: 0.98,
    metalness: 0.0,
    envMapIntensity: 0.12,
  });

  const cliffRng = createRng(terrain.seed ^ 0x77c0de);
  const cliffPlacements: { x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number; tint: number; geo: number }[] = [];

  // Hero monumental canyon wall pushed outside the playable perimeter with huge N-S drive-through opening!
  const cliffScale = terrain.worldSize / 1320;
  const heroWall: [number, number, number, number, number, number][] = [
    [-260 * cliffScale, 622 * cliffScale, 58 * cliffScale, 92 * cliffScale, 46 * cliffScale, 0.96],
    [-195 * cliffScale, 634 * cliffScale, 62 * cliffScale, 108 * cliffScale, 48 * cliffScale, 1.04],
    [195 * cliffScale, 630 * cliffScale, 64 * cliffScale, 112 * cliffScale, 48 * cliffScale, 1.0],
    [262 * cliffScale, 620 * cliffScale, 58 * cliffScale, 94 * cliffScale, 46 * cliffScale, 0.94],
    [-335 * cliffScale, 595 * cliffScale, 58 * cliffScale, 86 * cliffScale, 46 * cliffScale, 0.88],
    [340 * cliffScale, 592 * cliffScale, 58 * cliffScale, 88 * cliffScale, 46 * cliffScale, 0.92],
  ];
  heroWall.forEach(([x, z, sx, sy, sz, tint], i) => {
    cliffPlacements.push({ x, y: -6, z, sx, sy, sz, ry: cliffRng() * Math.PI * 2, tint, geo: i % 2 });
  });

  // Ring of towering perimeter canyon mesas framing 360° horizon OUTSIDE the arena with super huge N-S & E-W openings!
  const ringCount = 38;
  for (let i = 0; i < ringCount; i++) {
    const a = (i / ringCount) * Math.PI * 2 + (cliffRng() - 0.5) * 0.1;
    const dist = Math.max(terrain.playableRadius * 0.98, 575 * cliffScale) + cliffRng() * (68 * cliffScale);
    const cx = Math.cos(a) * dist;
    const cz = Math.sin(a) * dist;
    // Leave super huge drive-through openings along both N-S and E-W axes
    if (Math.abs(cx) < 120 * cliffScale || Math.abs(cz) < 115 * cliffScale) continue;
    cliffPlacements.push({
      x: cx,
      y: -8,
      z: cz,
      sx: (38 + cliffRng() * 34) * cliffScale,
      sy: (64 + cliffRng() * 68) * Math.max(1, cliffScale * 0.85),
      sz: (36 + cliffRng() * 32) * cliffScale,
      ry: cliffRng() * Math.PI * 2,
      tint: 0.78 + cliffRng() * 0.3,
      geo: i % 2,
    });
  }

  const countA = cliffPlacements.filter((c) => c.geo === 0).length;
  const countB = cliffPlacements.length - countA;
  const cliffInstA = new THREE.InstancedMesh(cliffGeoA, cliffMat, Math.max(1, countA));
  const cliffInstB = new THREE.InstancedMesh(cliffGeoB, cliffMat, Math.max(1, countB));
  cliffInstA.receiveShadow = enableShadows;
  cliffInstB.receiveShadow = enableShadows;

  let idxA = 0;
  let idxB = 0;
  cliffPlacements.forEach((c) => {
    _pos.set(c.x, c.y, c.z);
    _euler.set((cliffRng() - 0.5) * 0.06, c.ry, (cliffRng() - 0.5) * 0.06);
    _quat.setFromEuler(_euler);
    _scale.set(c.sx, c.sy, c.sz);
    _mat4.compose(_pos, _quat, _scale);
    _col.setRGB(0.95 * c.tint, 0.76 * c.tint, 0.62 * c.tint);
    if (c.geo === 0) {
      cliffInstA.setMatrixAt(idxA, _mat4);
      cliffInstA.setColorAt(idxA, _col);
      idxA++;
    } else {
      cliffInstB.setMatrixAt(idxB, _mat4);
      cliffInstB.setColorAt(idxB, _col);
      idxB++;
    }
  });
  cliffInstA.instanceMatrix.needsUpdate = true;
  cliffInstB.instanceMatrix.needsUpdate = true;
  if (cliffInstA.instanceColor) cliffInstA.instanceColor.needsUpdate = true;
  if (cliffInstB.instanceColor) cliffInstB.instanceColor.needsUpdate = true;
  cliffInstA.computeBoundingSphere();
  cliffInstB.computeBoundingSphere();
  group.add(cliffInstA, cliffInstB);

  // 3. Depth-Based Animated Shader Water Plane (Shoreline Foam + Beer-Lambert Turquoise->Indigo + Ripples)
  const waterSeg = 88;
  const waterGeo = new THREE.PlaneGeometry(terrain.worldSize, terrain.worldSize, waterSeg, waterSeg);
  waterGeo.rotateX(-Math.PI / 2);
  const wPos = waterGeo.attributes.position as THREE.BufferAttribute;
  const wDepths = new Float32Array(wPos.count);
  for (let i = 0; i < wPos.count; i++) {
    const wx = wPos.getX(i);
    const wz = wPos.getZ(i);
    wDepths[i] = terrain.waterLevel - sampleTerrainHeight(terrain, wx, wz);
  }
  waterGeo.setAttribute('aDepth', new THREE.BufferAttribute(wDepths, 1));

  const waterUniforms = {
    uTime: { value: 0 },
    uSkyColor: { value: new THREE.Color(0xcdd9e6) },
    uSunDir: { value: new THREE.Vector3(0.62, 0.42, 0.65).normalize() },
    uNightAmount: { value: 0 },
  };
  const waterMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: waterUniforms,
    vertexShader: `
      attribute float aDepth;
      uniform float uTime;
      varying vec3 vWorldPos;
      varying float vDepth;
      void main() {
        vec3 p = position;
        float swell = sin(p.x * 0.31 + uTime * 1.65) * 0.065 + cos(p.z * 0.27 - uTime * 1.35) * 0.055;
        p.y += swell * clamp(aDepth * 0.65, 0.0, 1.0);
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        vDepth = aDepth;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSkyColor;
      uniform vec3 uSunDir;
      uniform float uNightAmount;
      varying vec3 vWorldPos;
      varying float vDepth;
      void main() {
        if (vDepth < -0.15) discard;
        vec2 uv = vWorldPos.xz;

        // Dual-layer scrolled ripples + fine capillary shimmer
        float w1 = sin(uv.x * 0.46 + uv.y * 0.33 + uTime * 1.55);
        float w2 = cos(uv.x * -0.53 + uv.y * 0.62 - uTime * 1.35);
        float w3 = sin(uv.x * 1.28 - uv.y * 0.94 + uTime * 2.45);
        float w4 = cos(uv.x * 0.72 + uv.y * -1.41 + uTime * 1.9);
        float caustic = sin(uv.x * 0.9 + w1 * 1.2 + uTime * 1.1) * cos(uv.y * 0.85 + w2 * 1.2 - uTime * 0.9);
        vec3 n = normalize(vec3((w1 + w3 * 0.65) * 0.06, 1.0, (w2 + w4 * 0.65) * 0.06));
        vec3 v = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(0.0, dot(v, n)), 3.2);

        // Beer-Lambert shallow turquoise -> deep desert oasis indigo gradient
        float depthT = clamp(vDepth / 4.2, 0.0, 1.0);
        vec3 shallowCol = mix(
          vec3(0.16, 0.64, 0.64) + vec3(0.08, 0.14, 0.12) * max(0.0, caustic),
          vec3(0.05, 0.16, 0.24),
          uNightAmount * 0.85
        );
        vec3 deepCol = mix(vec3(0.04, 0.17, 0.34), vec3(0.015, 0.04, 0.09), uNightAmount * 0.85);
        vec3 col = mix(shallowCol, deepCol, smoothstep(0.0, 1.0, depthT));

        // Crisp Fresnel sky reflection & sparkling solar/lunar glints
        col = mix(col, uSkyColor, clamp(fresnel * 0.74, 0.0, 0.7));
        vec3 sunD = normalize(uSunDir);
        vec3 lightD = uNightAmount > 0.5 ? normalize(vec3(-sunD.x * 0.85, max(0.24, -sunD.y * 0.92 + 0.15), -sunD.z * 0.85)) : sunD;
        vec3 h = normalize(lightD + v);
        float spec = pow(max(0.0, dot(n, h)), 110.0);
        float glint = pow(max(0.0, dot(n, h)), 18.0) * 0.12;
        vec3 specTint = mix(vec3(1.0, 0.96, 0.88), vec3(0.68, 0.84, 1.0), uNightAmount);
        col += specTint * (spec * (1.15 - uNightAmount * 0.35) + glint);

        // Animated lacy shoreline foam hugging shallow water edge (0 < depth < 1.3m)
        float foamWave = sin(vDepth * 14.0 - uTime * 3.1 + w1 * 1.8) * 0.5 + 0.5;
        float shoreBand = 1.0 - smoothstep(0.0, 1.28, max(0.0, vDepth));
        float foam = smoothstep(0.45, 0.85, shoreBand * (0.58 + foamWave * 0.52 + abs(w3) * 0.22));
        vec3 foamCol = mix(vec3(0.95, 0.97, 0.99), vec3(0.36, 0.46, 0.58), uNightAmount * 0.78);
        col = mix(col, foamCol, foam * 0.82);

        float edgeAlpha = smoothstep(-0.08, 0.22, vDepth);
        float alpha = clamp((0.52 + depthT * 0.38 + foam * 0.26) * edgeAlpha, 0.0, 0.92);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = terrain.waterLevel;
  waterMesh.renderOrder = 2;
  group.add(waterMesh);

  // 4. Instanced Sandstone Boulders grounded flush on terrain
  const rockGeo = new THREE.DodecahedronGeometry(1.0, 1);
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.cliffRockMap,
    roughness: 0.94,
    metalness: 0.03,
    bumpMap: textures.cliffRockMap,
    bumpScale: 0.25,
  });
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, Math.max(1, terrain.rocks.length));
  rockInst.castShadow = enableShadows;
  rockInst.receiveShadow = enableShadows;
  terrain.rocks.forEach((r, i) => {
    _pos.set(r.x, r.y, r.z);
    _euler.set(r.rotX, r.rotY, r.rotZ);
    _quat.setFromEuler(_euler);
    _scale.set(r.scale * 1.32, r.scale * 0.72, r.scale);
    _mat4.compose(_pos, _quat, _scale);
    rockInst.setMatrixAt(i, _mat4);
    _col.setRGB(0.84 * r.tint, 0.68 * r.tint, 0.52 * r.tint);
    rockInst.setColorAt(i, _col);
  });
  rockInst.instanceMatrix.needsUpdate = true;
  if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
  rockInst.computeBoundingSphere();
  group.add(rockInst);

  // 5. Instanced Scrub / Alpine Pine Trees (sparser desert brush on sand, pines on highland)
  const trunkGeo = new THREE.CylinderGeometry(0.14, 0.24, 2.1, 7);
  trunkGeo.translate(0, 1.05, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3d28, roughness: 0.95 });
  const canopyGeo = new THREE.ConeGeometry(1.45, 3.4, 8);
  canopyGeo.translate(0, 2.9, 0);
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 });
  const treeCount = Math.max(1, terrain.trees.length);
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const canopyInst = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCount);
  const upperGeo = new THREE.ConeGeometry(1.02, 2.4, 8);
  upperGeo.translate(0, 4.6, 0);
  const upperInst = new THREE.InstancedMesh(upperGeo, canopyMat, treeCount);
  trunkInst.castShadow = enableShadows;
  canopyInst.castShadow = enableShadows;
  upperInst.castShadow = enableShadows;

  terrain.trees.forEach((tr, i) => {
    _pos.set(tr.x, tr.y, tr.z);
    _euler.set(tr.rotX, tr.rotY, tr.rotZ);
    _quat.setFromEuler(_euler);
    const s = tr.y < 6.5 ? tr.scale * 0.55 : tr.scale; // smaller desert scrub in low basins
    _scale.setScalar(s);
    _mat4.compose(_pos, _quat, _scale);
    trunkInst.setMatrixAt(i, _mat4);
    canopyInst.setMatrixAt(i, _mat4);
    upperInst.setMatrixAt(i, _mat4);
    const snowHint = Math.max(0, Math.min(0.65, (tr.y - 18) / 10));
    const desertScrub = tr.y < 6.5 ? 1 : 0;
    _col.setRGB(
      ((desertScrub ? 0.42 : 0.25) + snowHint * 0.55) * tr.tint,
      ((desertScrub ? 0.42 : 0.37) + snowHint * 0.48) * tr.tint,
      ((desertScrub ? 0.24 : 0.21) + snowHint * 0.62) * tr.tint,
    );
    canopyInst.setColorAt(i, _col);
    upperInst.setColorAt(i, _col);
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  canopyInst.instanceMatrix.needsUpdate = true;
  upperInst.instanceMatrix.needsUpdate = true;
  if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
  if (upperInst.instanceColor) upperInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  canopyInst.computeBoundingSphere();
  upperInst.computeBoundingSphere();
  group.add(trunkInst, canopyInst, upperInst);

  // 5b. Lush Oasis Fan Palms around both water basins (rich saturated emerald, low envMap washout)
  const palmTrunkGeo = createPalmTrunkGeometry();
  const palmTrunkMat = new THREE.MeshStandardMaterial({
    color: 0x4d3420,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.14,
  });
  const palmCrownGeo = createPalmCrownGeometry();
  const palmCrownMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.84,
    metalness: 0.0,
    envMapIntensity: 0.14,
    side: THREE.DoubleSide,
  });
  const palmCount = Math.max(1, terrain.palms.length);
  const palmTrunkInst = new THREE.InstancedMesh(palmTrunkGeo, palmTrunkMat, palmCount);
  const palmCrownInst = new THREE.InstancedMesh(palmCrownGeo, palmCrownMat, palmCount);
  palmTrunkInst.castShadow = enableShadows;
  palmCrownInst.castShadow = enableShadows;
  palmCrownInst.receiveShadow = enableShadows;
  terrain.palms.forEach((p, i) => {
    _pos.set(p.x, p.y - 0.18, p.z);
    _euler.set(p.rotX, p.rotY, p.rotZ);
    _quat.setFromEuler(_euler);
    _scale.setScalar(p.scale);
    _mat4.compose(_pos, _quat, _scale);
    palmTrunkInst.setMatrixAt(i, _mat4);
    const crownLocal = new THREE.Vector3(0.47 * p.scale, 6.08 * p.scale, 0).applyQuaternion(_quat);
    _pos.set(p.x + crownLocal.x, p.y - 0.18 + crownLocal.y, p.z + crownLocal.z);
    _mat4.compose(_pos, _quat, _scale);
    palmCrownInst.setMatrixAt(i, _mat4);
    _col.setRGB(0.11 * p.tint, 0.34 * p.tint, 0.08 * p.tint);
    palmCrownInst.setColorAt(i, _col);
  });
  palmTrunkInst.instanceMatrix.needsUpdate = true;
  palmCrownInst.instanceMatrix.needsUpdate = true;
  if (palmCrownInst.instanceColor) palmCrownInst.instanceColor.needsUpdate = true;
  palmTrunkInst.computeBoundingSphere();
  palmCrownInst.computeBoundingSphere();
  group.add(palmTrunkInst, palmCrownInst);

  // 5c. Desert Sage & Lush Meadow Shrubs (grounded organic olive/emerald mounds)
  const shrubGeo = new THREE.DodecahedronGeometry(0.75, 1);
  shrubGeo.translate(0, 0.32, 0);
  const shrubMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.14,
  });
  const shrubCount = Math.max(1, terrain.shrubs.length);
  const shrubInst = new THREE.InstancedMesh(shrubGeo, shrubMat, shrubCount);
  shrubInst.castShadow = enableShadows;
  shrubInst.receiveShadow = enableShadows;
  terrain.shrubs.forEach((sh, i) => {
    _pos.set(sh.x, sh.y - 0.14, sh.z);
    _euler.set(sh.rotX, sh.rotY, sh.rotZ);
    _quat.setFromEuler(_euler);
    _scale.set(sh.scale * 1.25, sh.scale * 0.68, sh.scale * 1.15);
    _mat4.compose(_pos, _quat, _scale);
    shrubInst.setMatrixAt(i, _mat4);
    const oasisLike = sh.y < terrain.waterLevel + 3.8;
    _col.setRGB(
      (oasisLike ? 0.11 : 0.23) * sh.tint,
      (oasisLike ? 0.31 : 0.27) * sh.tint,
      (oasisLike ? 0.07 : 0.12) * sh.tint,
    );
    shrubInst.setColorAt(i, _col);
  });
  shrubInst.instanceMatrix.needsUpdate = true;
  if (shrubInst.instanceColor) shrubInst.instanceColor.needsUpdate = true;
  shrubInst.computeBoundingSphere();
  group.add(shrubInst);

  // 5d. Tall Meadow Grass Tufts & Shoreline Reeds
  const grassGeo = createGrassTuftGeometry();
  const grassMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.14,
    side: THREE.DoubleSide,
  });
  const grassCount = Math.max(1, terrain.grassClumps.length);
  const grassInst = new THREE.InstancedMesh(grassGeo, grassMat, grassCount);
  grassInst.receiveShadow = enableShadows;
  terrain.grassClumps.forEach((gr, i) => {
    _pos.set(gr.x, gr.y - 0.08, gr.z);
    _euler.set(gr.rotX, gr.rotY, gr.rotZ);
    _quat.setFromEuler(_euler);
    _scale.set(gr.scale * 1.15, gr.scale * 1.32, gr.scale * 1.15);
    _mat4.compose(_pos, _quat, _scale);
    grassInst.setMatrixAt(i, _mat4);
    _col.setRGB(0.88 * gr.tint, 0.96 * gr.tint, 0.78 * gr.tint);
    grassInst.setColorAt(i, _col);
  });
  grassInst.instanceMatrix.needsUpdate = true;
  if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
  grassInst.computeBoundingSphere();
  group.add(grassInst);

  // 5e. Desert Saguaro Cacti & Spiky Agave Rosettes
  const cactusGeo = createCactusGeometry();
  const cactusMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.16,
  });
  const cactusCount = Math.max(1, terrain.cacti.length);
  const cactusInst = new THREE.InstancedMesh(cactusGeo, cactusMat, cactusCount);
  cactusInst.castShadow = enableShadows;
  cactusInst.receiveShadow = enableShadows;
  terrain.cacti.forEach((c, i) => {
    _pos.set(c.x, c.y, c.z);
    _euler.set(c.rotX, c.rotY, c.rotZ);
    _quat.setFromEuler(_euler);
    _scale.setScalar(c.scale);
    _mat4.compose(_pos, _quat, _scale);
    cactusInst.setMatrixAt(i, _mat4);
    _col.setRGB(0.18 * c.tint, 0.39 * c.tint, 0.14 * c.tint);
    cactusInst.setColorAt(i, _col);
  });
  cactusInst.instanceMatrix.needsUpdate = true;
  if (cactusInst.instanceColor) cactusInst.instanceColor.needsUpdate = true;
  cactusInst.computeBoundingSphere();
  group.add(cactusInst);

  const agaveGeo = createAgaveGeometry();
  const agaveMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.04,
    side: THREE.DoubleSide,
    envMapIntensity: 0.18,
  });
  const agaveCount = Math.max(1, terrain.agaves.length);
  const agaveInst = new THREE.InstancedMesh(agaveGeo, agaveMat, agaveCount);
  agaveInst.receiveShadow = enableShadows;
  terrain.agaves.forEach((a, i) => {
    _pos.set(a.x, a.y, a.z);
    _euler.set(a.rotX, a.rotY, a.rotZ);
    _quat.setFromEuler(_euler);
    _scale.setScalar(a.scale);
    _mat4.compose(_pos, _quat, _scale);
    agaveInst.setMatrixAt(i, _mat4);
    _col.setRGB(0.24 * a.tint, 0.42 * a.tint, 0.27 * a.tint);
    agaveInst.setColorAt(i, _col);
  });
  agaveInst.instanceMatrix.needsUpdate = true;
  if (agaveInst.instanceColor) agaveInst.instanceColor.needsUpdate = true;
  agaveInst.computeBoundingSphere();
  group.add(agaveInst);

  // 6. Thin Orange Desert Trail Stakes
  const postGeo = new THREE.CylinderGeometry(0.055, 0.065, 1.35, 6);
  postGeo.translate(0, 0.675, 0);
  const postMat = new THREE.MeshStandardMaterial({ color: 0xd9692b, roughness: 0.55, metalness: 0.25 });
  const postInst = new THREE.InstancedMesh(postGeo, postMat, Math.max(1, terrain.posts.length));
  terrain.posts.forEach((p, i) => {
    _pos.set(p.x, p.y, p.z);
    _euler.set(0, p.rotY, 0);
    _quat.setFromEuler(_euler);
    _scale.setScalar(1);
    _mat4.compose(_pos, _quat, _scale);
    postInst.setMatrixAt(i, _mat4);
  });
  postInst.instanceMatrix.needsUpdate = true;
  postInst.computeBoundingSphere();
  group.add(postInst);

  // 7. Overhead Brushed-Aluminum Truss Gantry Gate with Orange "AIM DUNE" Banner & Feather Flags
  const gantry = buildGantryGate(textures, enableShadows);
  const g0 = terrain.gates[0];
  if (g0) {
    gantry.gateGroup.position.set(g0.x, g0.y, g0.z);
    gantry.gateGroup.rotation.y = g0.yaw;
  }
  group.add(gantry.gateGroup);

  // 8. Ballistic Jump Trajectory Preview Arc (visible when airborne)
  const trajPos = new Float32Array(18 * 3);
  const trajGeo = new THREE.BufferGeometry();
  trajGeo.setAttribute('position', new THREE.BufferAttribute(trajPos, 3));
  const trajMat = new THREE.LineBasicMaterial({
    color: 0xff8c42,
    transparent: true,
    opacity: 0.7,
  });
  const trajectoryLine = new THREE.Line(trajGeo, trajMat);
  trajectoryLine.visible = false;
  trajectoryLine.frustumCulled = false;
  group.add(trajectoryLine);

  // 8b. Precise Rocket Lock-On Flight Path Curve (visible when locking / locked onto enemy)
  const lockPathPos = new Float32Array(24 * 3);
  const lockPathGeo = new THREE.BufferGeometry();
  lockPathGeo.setAttribute('position', new THREE.BufferAttribute(lockPathPos, 3));
  const lockPathMat = new THREE.LineBasicMaterial({
    color: 0x38f0ff,
    transparent: true,
    opacity: 0.85,
  });
  const lockPathLine = new THREE.Line(lockPathGeo, lockPathMat);
  lockPathLine.visible = false;
  lockPathLine.frustumCulled = false;
  lockPathLine.renderOrder = 4;
  group.add(lockPathLine);

  // Volumetric emerald-green laser lock beam (outer glow + hot inner core) from turret to locked target
  const lockLaserOuterGeo = new THREE.CylinderGeometry(0.11, 0.18, 1.0, 10, 1, true);
  lockLaserOuterGeo.rotateX(Math.PI / 2);
  lockLaserOuterGeo.translate(0, 0, 0.5);
  const lockLaserOuterMat = new THREE.MeshBasicMaterial({
    color: 0x2cff88,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const lockLaserBeam = new THREE.Mesh(lockLaserOuterGeo, lockLaserOuterMat);
  lockLaserBeam.visible = false;
  lockLaserBeam.frustumCulled = false;
  lockLaserBeam.renderOrder = 5;
  group.add(lockLaserBeam);

  const lockLaserCoreGeo = new THREE.CylinderGeometry(0.032, 0.048, 1.0, 8, 1, true);
  lockLaserCoreGeo.rotateX(Math.PI / 2);
  lockLaserCoreGeo.translate(0, 0, 0.5);
  const lockLaserCoreMat = new THREE.MeshBasicMaterial({
    color: 0xdcffec,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const lockLaserCore = new THREE.Mesh(lockLaserCoreGeo, lockLaserCoreMat);
  lockLaserCore.visible = false;
  lockLaserCore.frustumCulled = false;
  lockLaserCore.renderOrder = 6;
  group.add(lockLaserCore);

  // 9. Battle Ring Perimeter Pylons & Glowing Hazard Beacons encircling the natural canyon arena
  const ringRadius = Math.min(118, terrain.playableRadius * 0.56);
  const pylonCount = 16;
  const pylonGeo = new THREE.CylinderGeometry(0.32, 0.55, 7.5, 8);
  pylonGeo.translate(0, 3.75, 0);
  const pylonMat = new THREE.MeshStandardMaterial({
    color: 0x26292e,
    roughness: 0.48,
    metalness: 0.72,
  });
  const beaconCapGeo = new THREE.OctahedronGeometry(0.62, 0);
  const beaconCapMat = new THREE.MeshStandardMaterial({
    color: 0xff6b2b,
    emissive: 0xff4500,
    emissiveIntensity: 1.65,
    roughness: 0.2,
    metalness: 0.3,
  });
  const pylonInst = new THREE.InstancedMesh(pylonGeo, pylonMat, pylonCount);
  const beaconCapInst = new THREE.InstancedMesh(beaconCapGeo, beaconCapMat, pylonCount);
  pylonInst.castShadow = enableShadows;
  for (let i = 0; i < pylonCount; i++) {
    const a = (i / pylonCount) * Math.PI * 2;
    const px = Math.cos(a) * ringRadius;
    const pz = Math.sin(a) * ringRadius;
    const py = sampleTerrainHeight(terrain, px, pz);
    _pos.set(px, py - 0.5, pz);
    _euler.set(0, -a, 0);
    _quat.setFromEuler(_euler);
    _scale.setScalar(1);
    _mat4.compose(_pos, _quat, _scale);
    pylonInst.setMatrixAt(i, _mat4);
    _pos.set(px, py + 7.4, pz);
    _mat4.compose(_pos, _quat, _scale);
    beaconCapInst.setMatrixAt(i, _mat4);
  }
  pylonInst.instanceMatrix.needsUpdate = true;
  beaconCapInst.instanceMatrix.needsUpdate = true;
  pylonInst.computeBoundingSphere();
  beaconCapInst.computeBoundingSphere();
  group.add(pylonInst, beaconCapInst);

  // 10. LARGE Flat-Ground Fortified Capture Stations (2 Repair Depots, 2 Armory Rigs, 7 Power Stations)
  const stations: ArenaStationVisual[] = [];
  const matPad = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.concretePadMap,
    roughness: 0.88,
    metalness: 0.16,
  });
  const matSteelFrame = new THREE.MeshStandardMaterial({ color: 0x2f3338, roughness: 0.44, metalness: 0.84 });
  const matSteelLight = new THREE.MeshStandardMaterial({ color: 0x565d66, roughness: 0.36, metalness: 0.78 });
  const matRustRoof = new THREE.MeshStandardMaterial({ color: 0x523929, roughness: 0.72, metalness: 0.52 });
  const matBarrier = new THREE.MeshStandardMaterial({ color: 0x4b4640, roughness: 0.88, metalness: 0.12 });

  const stationPalette = (type: TerrainData['stationPads'][number]['type']) => {
    switch (type) {
      case 'heal':
        return { accent: 0x32e07c, neon: 0x22ff7a }; // Emerald Green
      case 'power_proximity':
        return { accent: 0x26dcff, neon: 0x1eeaff }; // Electric Cyan
      case 'power_rocket':
        return { accent: 0xff5522, neon: 0xff3b1f }; // Neon Orange-Red
      case 'power_speed':
        return { accent: 0xc8ff33, neon: 0xccff1a }; // Neon Lime-Yellow
      case 'power_guns':
        return { accent: 0xff3d71, neon: 0xff2965 }; // Crimson Gold
      case 'power_wheels':
        return { accent: 0x14f0d0, neon: 0x00ffd5 }; // Electric Teal
      case 'power_multishot':
        return { accent: 0xd946ef, neon: 0xee46ff }; // Vivid Magenta
      case 'power_jump':
        return { accent: 0x38bdf8, neon: 0x29cfff }; // Sky Plasma Blue
      case 'power_shield':
        return { accent: 0x60a5fa, neon: 0x4d9eff }; // Royal Shield Blue
      case 'power_reload':
        return { accent: 0xfb923c, neon: 0xff8c24 }; // Overclock Amber-Orange
      case 'power_magnet':
        return { accent: 0xa855f7, neon: 0xc066ff }; // Electric Magnet Violet
      case 'power_regen':
        return { accent: 0x4ade80, neon: 0x33ff88 }; // Nano Mint Green
      case 'power_emp':
        return { accent: 0x818cf8, neon: 0x7c8cff }; // Electric Indigo
      case 'power_crit':
        return { accent: 0xfef08a, neon: 0xffe44d }; // Laser Optics Gold
      case 'power_blast':
        return { accent: 0xf87171, neon: 0xff4f4f }; // Blast Ruby Coral
      case 'power_super_titan':
        return { accent: 0xffffff, neon: 0xffe8a3 }; // Super Titan Platinum-Gold
      case 'power_super_hyper':
        return { accent: 0x00ffc8, neon: 0x00ffe1 }; // Super Hyper Plasma-Cyan
      case 'power_super_rail':
        return { accent: 0xff00aa, neon: 0xff2ad4 }; // Super Rail Hyper-Magenta
      case 'power_super_nova':
        return { accent: 0xff6200, neon: 0xffae00 }; // Super Nova Solar-Orange
      case 'upgrade':
      default:
        return { accent: 0xffaa2b, neon: 0xffb81c }; // Amber Gold
    }
  };

  const stationVisualScale = Math.max(0.95, Math.min(3.0, terrain.worldSize / 880));
  const invStationScale = 1 / stationVisualScale;

  terrain.stationPads.forEach((padSpec) => {
    const { id: idx, name, type, x: sx, y: sy, z: sz, radius: worldRadius } = padSpec;
    // Build station geometry in normalized local coordinates and scale the entire group 3x on the 2640m arena
    const radius = worldRadius * invStationScale;
    const isHeal = type === 'heal';
    const isProx = type === 'power_proximity';
    const isRocket = type === 'power_rocket';
    const isSpeed = type === 'power_speed';
    const isGuns = type === 'power_guns';
    const isWheels = type === 'power_wheels';
    const isMultishot = type === 'power_multishot';
    const isJump = type === 'power_jump';
    const isShield = type === 'power_shield';
    const isReload = type === 'power_reload';
    const isMagnet = type === 'power_magnet';
    const isRegen = type === 'power_regen';
    const isEmp = type === 'power_emp';
    const isCrit = type === 'power_crit';
    const isBlast = type === 'power_blast';
    const isSuperTitan = type === 'power_super_titan';
    const isSuperHyper = type === 'power_super_hyper';
    const isSuperRail = type === 'power_super_rail';
    const isSuperNova = type === 'power_super_nova';
    const isSuper = isSuperTitan || isSuperHyper || isSuperRail || isSuperNova;
    const { accent: accentHex, neon: neonHex } = stationPalette(type);

    const sg = new THREE.Group();
    sg.position.set(sx, sy, sz);
    sg.rotation.y = idx * Math.PI * 0.42 + 0.35;
    sg.scale.setScalar(stationVisualScale);

    // Deep octagonal armored foundation skirt anchoring pad into indestructible hilltop
    const skirt = new THREE.Mesh(
      new THREE.CylinderGeometry(radius + 0.8, radius + 4.2, 5.8, 8),
      matBarrier,
    );
    skirt.position.y = -2.92;
    skirt.receiveShadow = enableShadows;
    sg.add(skirt);

    // Lower stepped steel retaining collar + upper chamfered apron ring
    const lowerCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(radius + 1.15, radius + 1.75, 0.72, 16),
      matSteelFrame,
    );
    lowerCollar.position.y = -0.58;
    sg.add(lowerCollar);

    const pad = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius + 0.9, 0.56, 16), matPad);
    pad.position.y = -0.14;
    pad.receiveShadow = enableShadows;
    sg.add(pad);

    // Recessed glowing perimeter curb strip around the landing pad edge
    const neonStripMat = new THREE.MeshStandardMaterial({
      color: neonHex,
      emissive: neonHex,
      emissiveIntensity: 2.35,
      roughness: 0.18,
      metalness: 0.15,
    });
    const curbRing = new THREE.Mesh(
      new THREE.TorusGeometry(radius + 0.18, 0.2, 8, 36),
      neonStripMat,
    );
    curbRing.rotation.x = Math.PI / 2;
    curbRing.position.y = 0.08;
    sg.add(curbRing);

    // Segmented illuminated landing deck markers guiding vehicles straight onto the pad
    for (let m = 0; m < 8; m++) {
      const ma = (m / 8) * Math.PI * 2;
      const tick = new THREE.Mesh(
        new THREE.BoxGeometry(m % 2 === 0 ? 0.52 : 0.28, 0.08, m % 2 === 0 ? 2.4 : 1.35),
        neonStripMat,
      );
      tick.position.set(Math.sin(ma) * (radius - 1.55), 0.18, Math.cos(ma) * (radius - 1.55));
      tick.rotation.y = ma;
      sg.add(tick);
    }
    const innerPadRing = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 0.52, 0.1, 6, 32),
      neonStripMat,
    );
    innerPadRing.rotation.x = Math.PI / 2;
    innerPadRing.position.y = 0.16;
    sg.add(innerPadRing);

    // 4 Giant Multi-Truss Cantilever Gantry Towers with power conduits, capacitor banks & cooling fins
    const pylonCorners: [number, number][] = [
      [-9.6, -8.2],
      [9.6, -8.2],
      [-9.6, 8.2],
      [9.6, 8.2],
    ];
    pylonCorners.forEach(([px, pz]) => {
      const pylonGroup = new THREE.Group();
      pylonGroup.position.set(px, 0, pz);

      const foot = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.35, 2.35), matBarrier);
      foot.position.y = 0.68;
      foot.castShadow = enableShadows;
      pylonGroup.add(foot);

      const plinthCap = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.52, 1.9), matSteelLight);
      plinthCap.position.y = 1.56;
      pylonGroup.add(plinthCap);

      // Main tall angled spine column
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.68, 11.4, 8), matSteelFrame);
      col.position.y = 6.2;
      col.rotation.x = pz > 0 ? -0.09 : 0.09;
      col.rotation.z = px > 0 ? 0.09 : -0.09;
      col.castShadow = enableShadows;
      pylonGroup.add(col);

      // Secondary outer structural truss brace
      const outerLeg = new THREE.Mesh(new THREE.BoxGeometry(0.46, 10.6, 0.52), matSteelLight);
      outerLeg.position.set(px > 0 ? 0.85 : -0.85, 5.4, pz > 0 ? 0.65 : -0.65);
      outerLeg.rotation.x = pz > 0 ? -0.14 : 0.14;
      outerLeg.rotation.z = px > 0 ? 0.14 : -0.14;
      pylonGroup.add(outerLeg);

      // External power conduit cooling fins stacked up the gantry
      for (let f = 0; f < 3; f++) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.24, 1.15), matSteelLight);
        fin.position.set(px > 0 ? 0.35 : -0.35, 3.0 + f * 2.4, pz > 0 ? 0.25 : -0.25);
        pylonGroup.add(fin);
      }

      // Armored neon power conduit capacitor strip facing inward
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.28, 7.6, 0.22), neonStripMat);
      strip.position.set(px > 0 ? -0.46 : 0.46, 6.2, pz > 0 ? -0.44 : 0.44);
      strip.rotation.y = Math.atan2(-px, -pz);
      pylonGroup.add(strip);

      // Top heavy cantilever stabilizer wing & floodlight housing
      const wing = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.42, 1.4), matSteelFrame);
      wing.position.set(px > 0 ? -0.85 : 0.85, 11.4, pz > 0 ? -0.75 : 0.75);
      wing.rotation.y = Math.atan2(-px, -pz);
      pylonGroup.add(wing);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.56, 1.3), matSteelLight);
      cap.position.set(px > 0 ? -0.58 : 0.58, 11.85, pz > 0 ? -0.52 : 0.52);
      cap.rotation.y = Math.atan2(-px, -pz);
      cap.castShadow = enableShadows;
      pylonGroup.add(cap);

      const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.22, 0.38), neonStripMat);
      lamp.position.set(px > 0 ? -0.82 : 0.82, 11.55, pz > 0 ? -0.74 : 0.74);
      lamp.rotation.y = Math.atan2(-px, -pz);
      pylonGroup.add(lamp);

      sg.add(pylonGroup);
    });

    // 8 radiating foundation buttress ramps anchoring the mega-pad cleanly
    for (let br = 0; br < 8; br++) {
      const ba = (br / 8) * Math.PI * 2 + Math.PI / 8;
      const buttress = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.5, 3.6), matBarrier);
      buttress.position.set(Math.sin(ba) * (radius + 0.65), -0.45, Math.cos(ba) * (radius + 0.65));
      buttress.rotation.y = ba;
      buttress.rotation.x = 0.28;
      sg.add(buttress);
    }

    // Elevated Mega Dual-Truss Overhead Arches + Industrial Catwalk Ring
    [-7.8, 7.8].forEach((az) => {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(19.6, 0.68, 0.92), matSteelFrame);
      beam.position.set(0, 11.2, az);
      beam.castShadow = enableShadows;
      sg.add(beam);

      const neonBar = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.22, 0.28), neonStripMat);
      neonBar.position.set(0, 10.78, az);
      sg.add(neonBar);
    });
    [-9.1, 9.1].forEach((ax) => {
      const sideBeam = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.62, 16.4), matSteelLight);
      sideBeam.position.set(ax, 11.2, 0);
      sideBeam.castShadow = enableShadows;
      sg.add(sideBeam);
    });

    // Elevated octagonal rotating catwalk emitter ring suspended over the bay
    const catwalkRing = new THREE.Mesh(new THREE.TorusGeometry(6.8, 0.42, 8, 8), matSteelFrame);
    catwalkRing.rotation.x = Math.PI / 2;
    catwalkRing.position.y = 11.15;
    sg.add(catwalkRing);
    for (let s = 0; s < 4; s++) {
      const sa = (s / 4) * Math.PI * 2;
      const sensorPod = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.65, 0.72), matSteelLight);
      sensorPod.position.set(Math.cos(sa) * 6.8, Math.sin(sa) * 6.8, 0);
      sensorPod.rotation.z = sa;
      catwalkRing.add(sensorPod);
    }

    // Inner overhead circular emitter collar & glowing laser focus ring
    const canopyRing = new THREE.Mesh(new THREE.TorusGeometry(5.5, 0.34, 10, 28), matSteelFrame);
    canopyRing.rotation.x = Math.PI / 2;
    canopyRing.position.y = 10.6;
    sg.add(canopyRing);
    const canopyGlow = new THREE.Mesh(new THREE.TorusGeometry(5.15, 0.16, 8, 32), neonStripMat);
    canopyGlow.rotation.x = Math.PI / 2;
    canopyGlow.position.y = 10.32;
    sg.add(canopyGlow);

    // Diagonal overhead steel cross-braces + central nanofabrication emitter hub
    [Math.PI / 4, -Math.PI / 4].forEach((rot) => {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(13.6, 0.34, 0.38), matSteelLight);
      brace.position.y = 11.25;
      brace.rotation.y = rot;
      sg.add(brace);
    });
    const hubCap = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.85, 1.05, 8), matSteelFrame);
    hubCap.position.y = 11.35;
    sg.add(hubCap);
    const hubGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.18, 0.34, 8), neonStripMat);
    hubGlow.position.y = 10.8;
    sg.add(hubGlow);

    // 4 Articulated Precision Nano-Laser Emitter Arms (scaled razor-sharp even on 3x stations!)
    const laserBeamMat = new THREE.MeshBasicMaterial({
      color: neonHex,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const laserHaloMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.38,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    // Core & halo shrunk inversely with stationVisualScale so beams look razor-precise at 3x scale!
    const coreRadTop = 0.028 * invStationScale;
    const coreRadBot = 0.044 * invStationScale;
    const haloRadTop = 0.088 * invStationScale;
    const haloRadBot = 0.13 * invStationScale;
    const unitBeamGeo = new THREE.CylinderGeometry(coreRadTop, coreRadBot, 1.0, 8, 1, true);
    unitBeamGeo.translate(0, 0.5, 0);
    const unitHaloGeo = new THREE.CylinderGeometry(haloRadTop, haloRadBot, 1.0, 8, 1, true);
    unitHaloGeo.translate(0, 0.5, 0);

    const laserArms: NanoLaserArmVisual[] = [];
    const armAnchors: [number, number, number][] = [
      [-8.3, 6.2, -7.0],
      [8.3, 6.2, -7.0],
      [-8.3, 6.2, 7.0],
      [8.3, 6.2, 7.0],
    ];
    armAnchors.forEach(([ax, ay, az]) => {
      const origin = new THREE.Vector3(ax, ay, az);
      const armHead = new THREE.Group();
      armHead.position.copy(origin);

      const joint = new THREE.Mesh(new THREE.SphereGeometry(0.54, 10, 10), matSteelLight);
      const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.42, 1.38, 10), matSteelFrame);
      housing.rotation.x = Math.PI / 2;
      housing.position.z = 0.55;
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.26, 10), neonStripMat);
      lens.rotation.x = Math.PI / 2;
      lens.position.z = 1.26;
      // Precision collimator ring for sharper visual silhouette
      const collimator = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.045, 6, 16), matSteelLight);
      collimator.position.z = 1.38;
      armHead.add(joint, housing, lens, collimator);
      sg.add(armHead);

      const beam = new THREE.Mesh(unitBeamGeo, laserBeamMat);
      beam.position.copy(origin);
      sg.add(beam);

      const halo = new THREE.Mesh(unitHaloGeo, laserHaloMat);
      halo.position.copy(origin);
      sg.add(halo);

      // Pinpoint welding tip flare scaled inversely so it stays crisp directly on vehicle armor
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.18 * invStationScale, 8, 8), laserHaloMat);
      tip.position.set(0, 2.2, 0);
      sg.add(tip);

      laserArms.push({ origin, beam, halo, tip, head: armHead });
    });

    // Floating holographic nanofabrication core inside the bay (visible wireframe preview of segment moulding)
    const holoCore = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.55, 0),
      new THREE.MeshBasicMaterial({
        color: neonHex,
        wireframe: true,
        transparent: true,
        opacity: 0.48,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    holoCore.position.y = 2.6;
    sg.add(holoCore);

    // Side armored deflector barriers (wide front/back drive-through lanes!)
    const barGeo = new THREE.BoxGeometry(5.2, 1.12, 0.88);
    [
      [-10.8, 0, Math.PI / 2],
      [10.8, 0, Math.PI / 2],
    ].forEach(([bx, bz, ry]) => {
      const barrier = new THREE.Mesh(barGeo, matBarrier);
      barrier.position.set(bx, 0.62, bz);
      barrier.rotation.y = ry;
      barrier.castShadow = enableShadows;
      sg.add(barrier);
      const bCap = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.16, 0.24), neonStripMat);
      bCap.position.set(bx, 1.24, bz);
      bCap.rotation.y = ry;
      sg.add(bCap);
    });

    // Station-specific industrial ground props flanking the pad sides
    if (isHeal) {
      [-6.2, -5.0, 5.0, 6.2].forEach((tx) => {
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 3.0, 12), matSteelLight);
        tank.position.set(tx, 1.55, -5.2);
        tank.castShadow = enableShadows;
        sg.add(tank);
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.49, 0.49, 0.28, 12), neonStripMat);
        band.position.set(tx, 2.2, -5.2);
        sg.add(band);
      });
    } else if (isGuns) {
      // Side armored ordnance racks with mounted barrel tubes
      [-6.0, 6.0].forEach((gx) => {
        const crate = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.4, 2.6), matRustRoof);
        crate.position.set(gx, 0.75, -3.6);
        crate.castShadow = enableShadows;
        sg.add(crate);
        [-0.3, 0.3].forEach((ox) => {
          const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 2.2, 8), matSteelFrame);
          tube.rotation.z = gx < 0 ? -Math.PI / 5 : Math.PI / 5;
          tube.position.set(gx + ox * 0.4, 1.95, -3.6 + ox * 1.4);
          sg.add(tube);
        });
      });
    } else if (isWheels) {
      // Oversized off-road display tire stacks flanking the pad
      [-6.2, 6.2].forEach((wx) => {
        for (let st = 0; st < 3; st++) {
          const tire = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.32, 8, 16), matBarrier);
          tire.rotation.x = Math.PI / 2;
          tire.position.set(wx, 0.42 + st * 0.62, -3.4);
          tire.castShadow = enableShadows;
          sg.add(tire);
        }
        const rimGlow = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.08, 6, 14), neonStripMat);
        rimGlow.rotation.x = Math.PI / 2;
        rimGlow.position.set(wx, 2.02, -3.4);
        sg.add(rimGlow);
      });
    } else if (isMultishot) {
      // Twin tri-ribbed splitter capacitor towers
      [-6.1, 6.1].forEach((mx) => {
        const core = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.56, 3.8, 8), matSteelFrame);
        core.position.set(mx, 1.95, -3.8);
        core.castShadow = enableShadows;
        sg.add(core);
        [1.1, 2.1, 3.1].forEach((ry) => {
          const fin = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.1, 8, 16), neonStripMat);
          fin.rotation.x = Math.PI / 2;
          fin.position.set(mx, ry, -3.8);
          sg.add(fin);
        });
      });
    } else if (isJump) {
      // Angled twin jump-thruster exhaust vents & plasma grates embedded at pad sides
      [-5.8, 5.8].forEach((jx) => {
        const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.15, 0.95, 12), matSteelFrame);
        housing.position.set(jx, 0.48, -3.5);
        housing.castShadow = enableShadows;
        sg.add(housing);
        const coreGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.18, 12), neonStripMat);
        coreGlow.position.set(jx, 0.96, -3.5);
        sg.add(coreGlow);
      });
    } else if (isShield) {
      // Hexagonal energy barrier projector pylons flanking the pad
      [-6.0, 6.0].forEach((bx) => {
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.72, 1.2, 6), matSteelFrame);
        base.position.set(bx, 0.6, -3.6);
        sg.add(base);
        const pane = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.8, 1.8), neonStripMat);
        pane.position.set(bx, 2.2, -3.6);
        sg.add(pane);
      });
    } else if (isReload) {
      // Twin overclock capacitor drums with glowing speed rings
      [-5.8, 5.8].forEach((rx) => {
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 2.6, 12), matSteelLight);
        drum.position.set(rx, 1.35, -3.6);
        sg.add(drum);
        [0.8, 1.5, 2.2].forEach((ry) => {
          const coil = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.08, 6, 14), neonStripMat);
          coil.rotation.x = Math.PI / 2;
          coil.position.set(rx, ry, -3.6);
          sg.add(coil);
        });
      });
    } else if (isMagnet) {
      // Twin horseshoe magnetic field induction arches
      [-5.8, 5.8].forEach((mx) => {
        const arch = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.24, 8, 18, Math.PI), matSteelFrame);
        arch.position.set(mx, 1.2, -3.6);
        arch.rotation.y = Math.PI / 2;
        sg.add(arch);
        [-0.95, 0.95].forEach((oz) => {
          const tip = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.45, 0.45), neonStripMat);
          tip.position.set(mx, 1.2, -3.6 + oz);
          sg.add(tip);
        });
      });
    } else if (isRegen) {
      // Nano repair bio-emitter pods with floating ring halos
      [-5.8, 5.8].forEach((gx) => {
        const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.62, 2.1, 10), matSteelLight);
        pod.position.set(gx, 1.1, -3.6);
        sg.add(pod);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 10), neonStripMat);
        bulb.position.set(gx, 2.35, -3.6);
        sg.add(bulb);
      });
    } else if (isEmp) {
      // Twin high-voltage Tesla coil towers with insulator discs & arc spheres
      [-5.9, 5.9].forEach((ex) => {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.42, 3.8, 10), matSteelFrame);
        pole.position.set(ex, 1.9, -3.6);
        sg.add(pole);
        [1.4, 2.2, 3.0].forEach((ry) => {
          const disc = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.08, 6, 16), neonStripMat);
          disc.rotation.x = Math.PI / 2;
          disc.position.set(ex, ry, -3.6);
          sg.add(disc);
        });
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 10), neonStripMat);
        orb.position.set(ex, 3.95, -3.6);
        sg.add(orb);
      });
    } else if (isCrit) {
      // Twin elevated laser rangefinder optics masts with calibrated lens heads
      [-5.9, 5.9].forEach((cx) => {
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 3.2, 8), matSteelLight);
        mast.position.set(cx, 1.6, -3.6);
        sg.add(mast);
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.56, 1.15), matSteelFrame);
        head.position.set(cx, 3.25, -3.6);
        sg.add(head);
        const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.2, 12), neonStripMat);
        lens.rotation.x = Math.PI / 2;
        lens.position.set(cx, 3.25, -3.0);
        sg.add(lens);
      });
    } else if (isBlast) {
      // Heavy radial mortar blast baffle drums with glowing vent cores
      [-5.9, 5.9].forEach((bx) => {
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.12, 1.85, 8), matSteelFrame);
        drum.position.set(bx, 0.94, -3.5);
        sg.add(drum);
        const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.62, 0.28, 8), neonStripMat);
        vent.position.set(bx, 1.92, -3.5);
        sg.add(vent);
        const baffle = new THREE.Mesh(new THREE.TorusGeometry(1.06, 0.11, 6, 8), neonStripMat);
        baffle.rotation.x = Math.PI / 2;
        baffle.position.set(bx, 1.15, -3.5);
        sg.add(baffle);
      });
    } else if (isProx || isRocket || isSpeed) {
      [-6.0, 6.0].forEach((px) => {
        const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.58, 3.6, 8), matSteelFrame);
        pylon.position.set(px, 1.85, -4.4);
        pylon.castShadow = enableShadows;
        sg.add(pylon);
        const coil = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.09, 8, 16), neonStripMat);
        coil.rotation.x = Math.PI / 2;
        coil.position.set(px, 2.8, -4.4);
        sg.add(coil);
      });
    } else {
      const crateA = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.3, 1.6), matRustRoof);
      crateA.position.set(5.6, 0.72, -4.4);
      crateA.castShadow = enableShadows;
      sg.add(crateA);
      const crateB = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.0, 1.2), matSteelLight);
      crateB.position.set(5.6, 1.85, -4.4);
      crateB.castShadow = enableShadows;
      sg.add(crateB);
    }

    // Large color-coded NEON spinning 3D symbol clearly showing what each station grants
    const beaconMat = new THREE.MeshStandardMaterial({
      color: neonHex,
      emissive: neonHex,
      emissiveIntensity: 3.4,
      roughness: 0.12,
      metalness: 0.12,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: neonHex,
      emissiveIntensity: 1.9,
      roughness: 0.2,
      metalness: 0.35,
    });
    const iconHaloMat = new THREE.MeshBasicMaterial({
      color: neonHex,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const ringMat = new THREE.MeshStandardMaterial({
      color: accentHex,
      emissive: accentHex,
      emissiveIntensity: 2.1,
      roughness: 0.18,
      metalness: 0.28,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(4.6, 0.24, 10, 32), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 2.6;
    sg.add(ring);

    const iconGroup = new THREE.Group();
    const baseBeaconY = 17.6;
    iconGroup.position.y = baseBeaconY;

    // Layered framing neon halo rings + 4 cardinal emblem brackets for crisp silhouette at any distance
    const iconHaloRing = new THREE.Mesh(new THREE.TorusGeometry(4.05, 0.18, 10, 36), iconHaloMat);
    iconGroup.add(iconHaloRing);
    const innerSpinRing = new THREE.Mesh(new THREE.TorusGeometry(3.25, 0.1, 8, 28), beaconMat);
    innerSpinRing.rotation.y = Math.PI / 2;
    iconGroup.add(innerSpinRing);
    [0, Math.PI / 2, Math.PI, Math.PI * 1.5].forEach((ang) => {
      const notch = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.72, 0.34), accentMat);
      notch.position.set(Math.sin(ang) * 4.05, Math.cos(ang) * 4.05, 0);
      notch.rotation.z = -ang;
      iconGroup.add(notch);
    });

    if (isHeal) {
      // Large Neon Emerald Medical Cross (+)
      const barV = new THREE.Mesh(new THREE.BoxGeometry(1.3, 4.4, 0.85), beaconMat);
      const barH = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.3, 0.85), beaconMat);
      const core = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.6, 1.02), accentMat);
      iconGroup.add(barV, barH, core);
    } else if (isProx) {
      // Large Neon Cyan Targeting Crosshair Reticle (⊕)
      const outer = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.28, 12, 32), beaconMat);
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.76, 1), accentMat);
      iconGroup.add(outer, core);
      [0, Math.PI / 2, Math.PI, Math.PI * 1.5].forEach((a) => {
        const tick = new THREE.Mesh(new THREE.BoxGeometry(0.38, 1.35, 0.42), beaconMat);
        tick.position.set(Math.sin(a) * 2.1, Math.cos(a) * 2.1, 0);
        tick.rotation.z = -a;
        iconGroup.add(tick);
      });
    } else if (isRocket) {
      // Large Neon Orange-Red Rocket Missile Silhouette
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.78, 3.1, 14), beaconMat);
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.7, 14), accentMat);
      nose.position.y = 2.4;
      const exhaust = new THREE.Mesh(new THREE.ConeGeometry(0.66, 1.45, 12), iconHaloMat);
      exhaust.rotation.x = Math.PI;
      exhaust.position.y = -2.2;
      iconGroup.add(body, nose, exhaust);
      [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].forEach((a) => {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.35, 1.15), beaconMat);
        fin.position.set(Math.sin(a) * 0.9, -0.95, Math.cos(a) * 0.9);
        fin.rotation.y = a;
        iconGroup.add(fin);
      });
    } else if (isSpeed) {
      // Large Neon Lime-Yellow Lightning Bolt (⚡)
      const boltShape = new THREE.Shape();
      boltShape.moveTo(0.55, 2.75);
      boltShape.lineTo(-1.55, -0.18);
      boltShape.lineTo(-0.08, -0.18);
      boltShape.lineTo(-0.72, -2.75);
      boltShape.lineTo(1.6, 0.36);
      boltShape.lineTo(0.14, 0.36);
      boltShape.closePath();
      const boltGeo = new THREE.ExtrudeGeometry(boltShape, {
        depth: 0.68,
        bevelEnabled: true,
        bevelThickness: 0.16,
        bevelSize: 0.14,
        bevelSegments: 2,
      });
      boltGeo.center();
      const bolt = new THREE.Mesh(boltGeo, beaconMat);
      iconGroup.add(bolt);
    } else if (isGuns) {
      // Sculpted Crimson/Gold Twin Heavy Autocannon Silhouette
      const receiver = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.15, 1.45), beaconMat);
      receiver.position.set(0, -0.25, -0.35);
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 1.55, 14), accentMat);
      drum.rotation.z = Math.PI / 2;
      drum.position.set(0, -0.95, -0.2);
      iconGroup.add(receiver, drum);
      [-0.65, 0.65].forEach((bx) => {
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 3.6, 10), beaconMat);
        barrel.rotation.x = Math.PI / 2;
        barrel.position.set(bx, 0.05, 1.5);
        const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.3, 0.55, 10), accentMat);
        muzzle.rotation.x = Math.PI / 2;
        muzzle.position.set(bx, 0.05, 3.25);
        iconGroup.add(barrel, muzzle);
      });
      // Elevated top rotary barrel for multi-calibre look
      const topBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 3.1, 8), accentMat);
      topBarrel.rotation.x = Math.PI / 2;
      topBarrel.position.set(0, 0.72, 1.25);
      iconGroup.add(topBarrel);
      iconGroup.rotation.x = -0.18;
    } else if (isWheels) {
      // Sculpted Electric Teal Off-Road Wheel with Tread Lugs & Rim Spokes
      const tire = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.62, 12, 24), beaconMat);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.16, 10, 20), accentMat);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.85, 12), accentMat);
      hub.rotation.x = Math.PI / 2;
      iconGroup.add(tire, rim, hub);
      for (let sp = 0; sp < 5; sp++) {
        const a = (sp / 5) * Math.PI * 2;
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.05, 0.32), accentMat);
        spoke.position.set(Math.sin(a) * 0.62, Math.cos(a) * 0.62, 0);
        spoke.rotation.z = -a;
        iconGroup.add(spoke);
      }
      for (let lg = 0; lg < 12; lg++) {
        const a = (lg / 12) * Math.PI * 2;
        const lug = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.42, 1.38), beaconMat);
        lug.position.set(Math.sin(a) * 2.28, Math.cos(a) * 2.28, 0);
        lug.rotation.z = -a;
        iconGroup.add(lug);
      }
    } else if (isMultishot) {
      // Vivid Magenta Triple-Fan Salvo Warhead Cluster
      const fanAngles = [-0.46, 0, 0.46];
      fanAngles.forEach((ang, idxF) => {
        const dart = new THREE.Group();
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.32, 2.75, 10), beaconMat);
        const head = new THREE.Mesh(new THREE.ConeGeometry(0.56, 1.35, 10), idxF === 1 ? accentMat : beaconMat);
        head.position.y = 1.9;
        const tail = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.72, 0.16), beaconMat);
        tail.position.y = -1.05;
        dart.add(shaft, head, tail);
        dart.position.set(Math.sin(ang) * 1.45, idxF === 1 ? 0.55 : -0.15, 0);
        dart.rotation.z = -ang;
        iconGroup.add(dart);
      });
    } else if (isJump) {
      // Sky-Blue Triple Upward Thruster Chevrons + Exhaust Plume Cone
      const chevShape = new THREE.Shape();
      chevShape.moveTo(0, 1.05);
      chevShape.lineTo(1.75, -0.5);
      chevShape.lineTo(1.15, -0.95);
      chevShape.lineTo(0, 0.15);
      chevShape.lineTo(-1.15, -0.95);
      chevShape.lineTo(-1.75, -0.5);
      chevShape.closePath();
      const chevGeo = new THREE.ExtrudeGeometry(chevShape, {
        depth: 0.48,
        bevelEnabled: true,
        bevelThickness: 0.08,
        bevelSize: 0.08,
        bevelSegments: 2,
      });
      chevGeo.center();
      [1.75, 0.55, -0.65].forEach((cy, ci) => {
        const c = new THREE.Mesh(chevGeo, ci === 0 ? accentMat : beaconMat);
        c.position.y = cy;
        c.scale.setScalar(1.08 - ci * 0.14);
        iconGroup.add(c);
      });
      const jet = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.85, 12), iconHaloMat);
      jet.rotation.x = Math.PI;
      jet.position.y = -2.0;
      iconGroup.add(jet);
    } else if (isShield) {
      // Royal Blue Hex Energy Shield Emblem
      const shieldShape = new THREE.Shape();
      shieldShape.moveTo(0, 2.45);
      shieldShape.lineTo(1.95, 1.45);
      shieldShape.lineTo(1.75, -0.55);
      shieldShape.lineTo(0, -2.55);
      shieldShape.lineTo(-1.75, -0.55);
      shieldShape.lineTo(-1.95, 1.45);
      shieldShape.closePath();
      const sGeo = new THREE.ExtrudeGeometry(shieldShape, {
        depth: 0.52,
        bevelEnabled: true,
        bevelThickness: 0.14,
        bevelSize: 0.12,
        bevelSegments: 2,
      });
      sGeo.center();
      const outer = new THREE.Mesh(sGeo, beaconMat);
      const inner = new THREE.Mesh(sGeo.clone(), accentMat);
      inner.scale.set(0.55, 0.55, 1.35);
      iconGroup.add(outer, inner);
    } else if (isReload) {
      // Amber-Orange Overclock Gear / Speed Clock Ring
      const gearRing = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.34, 10, 24), beaconMat);
      iconGroup.add(gearRing);
      for (let t = 0; t < 8; t++) {
        const a = (t / 8) * Math.PI * 2;
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.65, 0.55), beaconMat);
        tooth.position.set(Math.sin(a) * 2.15, Math.cos(a) * 2.15, 0);
        tooth.rotation.z = -a;
        iconGroup.add(tooth);
      }
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.5, 0.42), accentMat);
      hand.position.set(0.28, 0.45, 0.12);
      hand.rotation.z = -0.55;
      iconGroup.add(hand);
      const center = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), accentMat);
      iconGroup.add(center);
    } else if (isMagnet) {
      // Electric Violet U-Magnet Silhouette
      const arch = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.48, 10, 22, Math.PI), beaconMat);
      arch.rotation.z = Math.PI;
      arch.position.y = -0.25;
      iconGroup.add(arch);
      [-1.45, 1.45].forEach((px) => {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.85, 0.92), beaconMat);
        arm.position.set(px, 0.68, 0);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.62, 0.96), accentMat);
        cap.position.set(px, 1.72, 0);
        iconGroup.add(arm, cap);
      });
    } else if (isRegen) {
      // Mint Green Nano-Repair Double-Helix / Orbiting Cross
      const coreCrossV = new THREE.Mesh(new THREE.BoxGeometry(0.85, 2.75, 0.65), accentMat);
      const coreCrossH = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.85, 0.65), accentMat);
      iconGroup.add(coreCrossV, coreCrossH);
      for (let i = 0; i < 3; i++) {
        const orb = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.16, 8, 24), beaconMat);
        orb.rotation.set(i * 0.85, i * 1.1, 0);
        iconGroup.add(orb);
      }
    } else if (isEmp) {
      // Electric Indigo Fractured EMP Pulse Ring + Twin-Arc Lightning Bolt
      const outerArcA = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.24, 10, 20, Math.PI * 0.72), beaconMat);
      outerArcA.rotation.z = 0.35;
      const outerArcB = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.24, 10, 20, Math.PI * 0.72), beaconMat);
      outerArcB.rotation.z = Math.PI + 0.35;
      const boltShape = new THREE.Shape();
      boltShape.moveTo(0.45, 2.55);
      boltShape.lineTo(-1.25, -0.15);
      boltShape.lineTo(-0.08, -0.15);
      boltShape.lineTo(-0.62, -2.55);
      boltShape.lineTo(1.25, 0.28);
      boltShape.lineTo(0.14, 0.28);
      boltShape.closePath();
      const boltGeo = new THREE.ExtrudeGeometry(boltShape, {
        depth: 0.52,
        bevelEnabled: true,
        bevelThickness: 0.1,
        bevelSize: 0.1,
        bevelSegments: 2,
      });
      boltGeo.center();
      const bolt = new THREE.Mesh(boltGeo, accentMat);
      iconGroup.add(outerArcA, outerArcB, bolt);
    } else if (isCrit) {
      // Laser Gold Precision Sniper Scope Reticle + Diamond Core
      const ringA = new THREE.Mesh(new THREE.TorusGeometry(2.25, 0.2, 10, 32), beaconMat);
      const ringB = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.12, 8, 24), accentMat);
      const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.54, 0), accentMat);
      iconGroup.add(ringA, ringB, diamond);
      [0, Math.PI / 2, Math.PI, Math.PI * 1.5].forEach((a) => {
        const needle = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.55, 0.34), beaconMat);
        needle.position.set(Math.sin(a) * 1.9, Math.cos(a) * 1.9, 0);
        needle.rotation.z = -a;
        iconGroup.add(needle);
      });
    } else if (isBlast) {
      // Blast Ruby-Coral Expanding 8-Point Shockwave Starburst + Core Sphere
      const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.05, 1), accentMat);
      iconGroup.add(core);
      for (let s = 0; s < 8; s++) {
        const a = (s / 8) * Math.PI * 2;
        const spike = new THREE.Mesh(
          new THREE.ConeGeometry(0.46, s % 2 === 0 ? 2.15 : 1.55, 6),
          s % 2 === 0 ? beaconMat : accentMat,
        );
        const rad = s % 2 === 0 ? 1.85 : 1.52;
        spike.position.set(Math.sin(a) * rad, Math.cos(a) * rad, 0);
        spike.rotation.z = -a;
        iconGroup.add(spike);
      }
      const waveRing = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.14, 8, 28), iconHaloMat);
      waveRing.rotation.x = Math.PI / 2;
      iconGroup.add(waveRing);
    } else if (isSuperTitan) {
      // Super Titan Platinum-Gold Fortress Crown & Double Shield Core
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(1.55, 0), accentMat);
      const ringA = new THREE.Mesh(new THREE.TorusGeometry(2.65, 0.32, 10, 6), beaconMat);
      const ringB = new THREE.Mesh(new THREE.TorusGeometry(3.15, 0.16, 8, 24), accentMat);
      ringB.rotation.x = Math.PI / 2;
      iconGroup.add(core, ringA, ringB);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const spire = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.5, 6), accentMat);
        spire.position.set(Math.sin(a) * 2.55, Math.cos(a) * 2.55, 0);
        spire.rotation.z = -a;
        iconGroup.add(spire);
      }
    } else if (isSuperHyper) {
      // Super Hyper Twin Plasma Turbine Rings & Core Arrow
      const outer = new THREE.Mesh(new THREE.TorusGeometry(2.65, 0.24, 10, 28), beaconMat);
      const inner = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.2, 8, 24), accentMat);
      inner.rotation.y = Math.PI / 3;
      const core = new THREE.Mesh(new THREE.ConeGeometry(0.95, 3.6, 4), accentMat);
      core.rotation.x = Math.PI / 2;
      iconGroup.add(outer, inner, core);
    } else if (isSuperRail) {
      // Super Rail Electromagnetic Twin-Rail Accelerator Icon
      [-0.85, 0.85].forEach((rx) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.65, 4.6), beaconMat);
        rail.position.set(rx, 0, 0.3);
        iconGroup.add(rail);
      });
      for (let c = -1; c <= 1; c++) {
        const coil = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.14, 8, 20), accentMat);
        coil.position.set(0, 0, c * 1.4);
        iconGroup.add(coil);
      }
      const slug = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 5.2, 10), accentMat);
      slug.rotation.x = Math.PI / 2;
      iconGroup.add(slug);
    } else if (isSuperNova) {
      // Super Nova Solar Fusion Core & 3 Gyroscopic Containment Rings
      const sun = new THREE.Mesh(new THREE.IcosahedronGeometry(1.5, 1), accentMat);
      iconGroup.add(sun);
      for (let i = 0; i < 3; i++) {
        const gRing = new THREE.Mesh(new THREE.TorusGeometry(2.55 + i * 0.22, 0.18, 8, 28), i % 2 === 0 ? beaconMat : accentMat);
        gRing.rotation.set(i * 1.05, i * 0.72, 0);
        iconGroup.add(gRing);
      }
    } else {
      // Large Neon Amber-Gold Double Upgrade Chevron (▲▲)
      const chevShape = new THREE.Shape();
      chevShape.moveTo(0, 1.55);
      chevShape.lineTo(2.2, -0.62);
      chevShape.lineTo(1.4, -1.18);
      chevShape.lineTo(0, 0.28);
      chevShape.lineTo(-1.4, -1.18);
      chevShape.lineTo(-2.2, -0.62);
      chevShape.closePath();
      const chevGeo = new THREE.ExtrudeGeometry(chevShape, {
        depth: 0.58,
        bevelEnabled: true,
        bevelThickness: 0.12,
        bevelSize: 0.1,
        bevelSegments: 2,
      });
      chevGeo.center();
      const chevTop = new THREE.Mesh(chevGeo, accentMat);
      chevTop.position.y = 0.96;
      const chevBot = new THREE.Mesh(chevGeo.clone(), beaconMat);
      chevBot.position.y = -0.88;
      iconGroup.add(chevTop, chevBot);
    }

    // Super stations get an extra majestic crown halo ring around their floating 3D icon
    if (isSuper) {
      const crown = new THREE.Mesh(new THREE.TorusGeometry(4.75, 0.22, 10, 32), iconHaloMat);
      crown.rotation.x = Math.PI / 2;
      iconGroup.add(crown);
    }

    sg.add(iconGroup);

    // Ground glow pickup halo disc (shows station zone clearly)
    const haloMat = new THREE.MeshBasicMaterial({
      color: neonHex,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const halo = new THREE.Mesh(new THREE.RingGeometry(radius - 2.8, radius - 0.15, 36), haloMat);
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.22;
    sg.add(halo);

    // Inner capture control progress ring
    const captureRingMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const captureRing = new THREE.Mesh(new THREE.RingGeometry(radius - 4.4, radius - 3.4, 36), captureRingMat);
    captureRing.rotation.x = -Math.PI / 2;
    captureRing.position.y = 0.25;
    sg.add(captureRing);

    // Tall vertical locator shaft so stations are unmistakable across the entire canyon
    const shaftMat = new THREE.MeshBasicMaterial({
      color: neonHex,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.62, 54, 12), shaftMat);
    shaft.position.y = 27;
    sg.add(shaft);

    // Upgradeable 10-turret HEAVY defense ring + layered Aegis Superstructure Shield Dome
    const defenseTurrets: ArenaStationVisual['defenseTurrets'] = [];
    const turretMat = new THREE.MeshStandardMaterial({
      color: 0x1b222c,
      emissive: neonHex,
      emissiveIntensity: 1.05,
      roughness: 0.24,
      metalness: 0.88,
    });
    const tGunMetalMat = new THREE.MeshStandardMaterial({
      color: 0x262e38,
      roughness: 0.28,
      metalness: 0.92,
    });
    const tAccentMat = new THREE.MeshBasicMaterial({ color: neonHex });
    const tFlashOuterMat = new THREE.MeshBasicMaterial({
      color: 0xffb347,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const tFlashCoreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const tLaserMat = new THREE.MeshBasicMaterial({
      color: neonHex,
      transparent: true,
      opacity: 0.44,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const tLaserCoreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const tDotMat = new THREE.MeshBasicMaterial({
      color: 0xff4242,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    // Shared RGB approaching-enemy indicator materials (Red=close, Blue=approaching, Green=clear)
    const threatMats = {
      red: new THREE.MeshBasicMaterial({ color: 0x26080b }),
      green: new THREE.MeshBasicMaterial({ color: 0x22ff7a }),
      blue: new THREE.MeshBasicMaterial({ color: 0x061a2c }),
    };
    const threatRingMat = new THREE.MeshBasicMaterial({
      color: 0x22ff7a,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const threatRing = new THREE.Mesh(
      new THREE.RingGeometry(Math.max(radius - 0.55, 4.9), Math.max(radius - 0.12, 5.35), 32),
      threatRingMat,
    );
    threatRing.rotation.x = -Math.PI * 0.5;
    threatRing.position.y = 3.22;
    sg.add(threatRing);

    // Shared geometries across all 10 turrets (eliminates redundant GPU buffer allocations!)
    const tBaseGeo = new THREE.CylinderGeometry(0.62, 0.88, 0.96, 8);
    const tCollarGeo = new THREE.TorusGeometry(0.72, 0.085, 6, 16);
    tCollarGeo.rotateX(Math.PI * 0.5);
    const tHeadGeo = new THREE.BoxGeometry(1.04, 0.56, 1.32);
    const tMantletGeo = new THREE.BoxGeometry(0.86, 0.44, 0.32);
    const tCheekGeo = new THREE.BoxGeometry(0.18, 0.44, 1.04);
    const tRearCoreGeo = new THREE.BoxGeometry(0.68, 0.3, 0.3);
    const tPackGeo = new THREE.BoxGeometry(0.24, 0.32, 0.44);
    const tPodGeo = new THREE.BoxGeometry(0.36, 0.36, 0.76);
    const tPodGlowGeo = new THREE.BoxGeometry(0.26, 0.11, 0.09);
    const tBarrelGeo = new THREE.CylinderGeometry(0.085, 0.115, 2.38, 8);
    tBarrelGeo.rotateX(Math.PI * 0.5);
    const tShroudGeo = new THREE.CylinderGeometry(0.165, 0.17, 0.98, 8);
    tShroudGeo.rotateX(Math.PI * 0.5);
    const tCoilRingGeo = new THREE.TorusGeometry(0.14, 0.025, 5, 10);
    const tBrakeGeo = new THREE.CylinderGeometry(0.16, 0.12, 0.32, 6);
    tBrakeGeo.rotateX(Math.PI * 0.5);
    const tCapGeo = new THREE.CylinderGeometry(0.095, 0.095, 0.24, 6);
    tCapGeo.rotateX(Math.PI * 0.5);
    const tOpticGeo = new THREE.BoxGeometry(0.46, 0.26, 0.48);
    const tGlowGeo = new THREE.SphereGeometry(0.19, 8, 8);
    const tLedGeo = new THREE.SphereGeometry(0.105, 6, 5);
    const tLaserGeo = new THREE.CylinderGeometry(0.048, 0.068, 1.0, 6, 1, true);
    tLaserGeo.rotateX(Math.PI * 0.5);
    tLaserGeo.translate(0, 0, 0.5);
    const tLaserCoreGeo = new THREE.CylinderGeometry(0.016, 0.02, 1.0, 5, 1, true);
    tLaserCoreGeo.rotateX(Math.PI * 0.5);
    tLaserCoreGeo.translate(0, 0, 0.5);
    const tDotGeo = new THREE.SphereGeometry(0.34, 8, 6);
    const tFlashSpikeGeo = new THREE.ConeGeometry(0.18, 1.28, 5);
    tFlashSpikeGeo.rotateX(Math.PI * 0.5);
    tFlashSpikeGeo.translate(0, 0, 0.62);
    const tFlashCoreGeo = new THREE.SphereGeometry(0.28, 8, 6);

    const gunClass = getStationWeaponClass(type);
    const gunKit: StationGunKit = {
      gunMetal: tGunMetalMat,
      steel: matSteelLight,
      housing: turretMat,
      accent: tAccentMat,
      barrelGeo: tBarrelGeo,
      shroudGeo: tShroudGeo,
      coilGeo: tCoilRingGeo,
      brakeGeo: tBrakeGeo,
      capGeo: tCapGeo,
      podGeo: tPodGeo,
      podGlowGeo: tPodGlowGeo,
      glowGeo: tGlowGeo,
    };
    for (let t = 0; t < 10; t++) {
      const ang = (t / 10) * Math.PI * 2;
      const mountR = Math.max(radius - 1.1, 5.6);
      const lx = Math.cos(ang) * mountR;
      const lz = Math.sin(ang) * mountR;
      const ly = 3.35 + (t % 2) * 1.05;

      const tg = new THREE.Group();
      tg.position.set(lx, ly, lz);

      const pedestal = new THREE.Mesh(tBaseGeo, matSteelFrame);
      pedestal.position.y = -0.38;
      tg.add(pedestal);

      const collar = new THREE.Mesh(tCollarGeo, tAccentMat);
      collar.position.y = -0.02;
      tg.add(collar);

      const head = new THREE.Group();
      head.position.y = 0.34;
      const housing = new THREE.Mesh(tHeadGeo, turretMat);
      head.add(housing);

      // Sloped armored front gun mantlet & reactive side armor cheeks
      const mantlet = new THREE.Mesh(tMantletGeo, matSteelLight);
      mantlet.position.set(0, 0.04, 0.64);
      mantlet.rotation.x = -0.22;
      head.add(mantlet);

      for (const sx of [-1, 1]) {
        const cheek = new THREE.Mesh(tCheekGeo, matSteelLight);
        cheek.position.set(sx * 0.58, 0, 0.04);
        cheek.rotation.z = -sx * 0.22;
        head.add(cheek);

        // Dual rear capacitor battery packs
        const pack = new THREE.Mesh(tPackGeo, tGunMetalMat);
        pack.position.set(sx * 0.42, 0.08, -0.58);
        head.add(pack);
      }
      const rearCore = new THREE.Mesh(tRearCoreGeo, tAccentMat);
      rearCore.position.set(0, 0.04, -0.7);
      head.add(rearCore);

      // Top radar optic sensor pod & target-painter aperture + Red/Green/Blue threat indicator LEDs
      const optic = new THREE.Mesh(tOpticGeo, matSteelFrame);
      optic.position.set(0, 0.41, 0.14);
      head.add(optic);
      const beaconTip = new THREE.Mesh(tGlowGeo, tAccentMat);
      beaconTip.position.set(0, 0.41, 0.4);
      beaconTip.scale.set(0.75, 0.75, 0.55);
      head.add(beaconTip);
      const ledRed = new THREE.Mesh(tLedGeo, threatMats.red);
      ledRed.position.set(-0.2, 0.59, 0.16);
      head.add(ledRed);
      const ledGreen = new THREE.Mesh(tLedGeo, threatMats.green);
      ledGreen.position.set(0, 0.59, 0.16);
      head.add(ledGreen);
      const ledBlue = new THREE.Mesh(tLedGeo, threatMats.blue);
      ledBlue.position.set(0.2, 0.59, 0.16);
      head.add(ledBlue);
      mergeStaticMeshesByMaterial(head);

      // Pitch pivot holding heavy dual-barrel rail/autocannons, acceleration coils, muzzle brakes & side missile pod
      const barrelPivot = new THREE.Group();
      barrelPivot.position.set(0, 0.05, 0.48);
      const barrelGroup = new THREE.Group();
      // Weapon-family gun: each station family now has its own silhouette (see stationWeapons.ts)
      const muzzleZ = buildStationGun(gunClass, barrelGroup, gunKit);
      // Additive 3D multi-spike Muzzle Flash Starburst (flares brightly when turret fires!)
      const muzzleFlash = new THREE.Group();
      muzzleFlash.position.set(0, 0, muzzleZ);
      const fCore = new THREE.Mesh(tFlashCoreGeo, tFlashCoreMat);
      muzzleFlash.add(fCore);
      for (let sp = 0; sp < 4; sp++) {
        const spike = new THREE.Mesh(tFlashSpikeGeo, tFlashOuterMat);
        spike.scale.set(sp === 0 ? 1.65 : 0.95, sp === 0 ? 1.65 : 0.95, sp === 0 ? 1.8 : 1.1);
        if (sp > 0) {
          spike.rotation.y = (sp === 1 ? 1 : sp === 2 ? -1 : 0) * 0.55;
          spike.rotation.x = sp === 3 ? 0.52 : 0;
        }
        muzzleFlash.add(spike);
      }
      muzzleFlash.visible = false;
      mergeStaticMeshesByMaterial(barrelGroup);
      barrelGroup.add(muzzleFlash);

      barrelPivot.add(barrelGroup);

      // Twin-stage Laser Targeting Sight: translucent outer halo beam + razor-bright white inner core!
      const aimLaser = new THREE.Mesh(tLaserGeo, tLaserMat);
      aimLaser.position.set(0, 0.35, 0.24);
      const laserCore = new THREE.Mesh(tLaserCoreGeo, tLaserCoreMat);
      aimLaser.add(laserCore);
      aimLaser.visible = false;
      barrelPivot.add(aimLaser);

      // Glowing laser target-lock dot projected straight onto the locked enemy hull
      const aimLaserDot = new THREE.Mesh(tDotGeo, tDotMat);
      aimLaserDot.position.set(0, 0.35, 1.0);
      aimLaserDot.visible = false;
      barrelPivot.add(aimLaserDot);

      head.add(barrelPivot);
      tg.add(head);
      tg.visible = false; // Unlocks one turret per station level!
      sg.add(tg);

      defenseTurrets.push({
        group: tg,
        head,
        barrelPivot,
        barrelGroup,
        muzzleFlash,
        aimLaser,
        aimLaserDot,
        muzzleWorld: new THREE.Vector3(),
        baseLocal: new THREE.Vector3(lx, ly + 0.36, lz),
        recoil: 0,
        muzzleFlashTimer: 0,
      });
    }

    const siegeShieldMat = new THREE.MeshBasicMaterial({
      color: neonHex,
      transparent: true,
      opacity: 0.0,
      wireframe: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const siegeShieldMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(radius * 0.88, 2),
      siegeShieldMat,
    );
    siegeShieldMesh.position.y = 2.8;
    siegeShieldMesh.visible = false;
    sg.add(siegeShieldMesh);

    const siegeShieldInnerMat = new THREE.MeshBasicMaterial({
      color: neonHex,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const siegeShieldInnerMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(radius * 0.83, 1),
      siegeShieldInnerMat,
    );
    siegeShieldInnerMesh.position.y = 2.8;
    siegeShieldInnerMesh.visible = false;
    sg.add(siegeShieldInnerMesh);

    group.add(sg);
    // Store world-space trigger radius & visualScale so combat laser targeting matches 3x scale accurately
    stations.push({
      id: idx,
      name,
      type,
      x: sx,
      y: sy,
      z: sz,
      radius: worldRadius,
      visualScale: stationVisualScale,
      group: sg,
      ring,
      beacon: iconGroup,
      beaconMat,
      iconHaloMat,
      neonColorHex: neonHex,
      baseBeaconY,
      haloMat,
      shaftMat,
      captureRing,
      captureRingMat,
      laserArms,
      laserBeamMat,
      laserHaloMat,
      holoCore,
      catwalkRing,
      defenseTurrets,
      turretMat,
      threatMats,
      threatRingMat,
      siegeShieldMat,
      siegeShieldMesh,
      siegeShieldInnerMat,
      siegeShieldInnerMesh,
    });
  });

  // 10b. Reusable 3D Colored Waypoint Beacon Pillars (up to 6 pinned simultaneously from Power Wheel)
  const waypointBeacons: WaypointBeaconVisual[] = [];
  const wpPillarGeo = new THREE.CylinderGeometry(1.1, 2.8, 340, 12, 1, true);
  wpPillarGeo.translate(0, 170, 0);
  const wpRingGeo = new THREE.TorusGeometry(22, 1.4, 8, 32);
  wpRingGeo.rotateX(Math.PI / 2);
  const wpDiamondGeo = new THREE.OctahedronGeometry(11, 0);
  for (let w = 0; w < 6; w++) {
    const wg = new THREE.Group();
    const pillarMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const pillar = new THREE.Mesh(wpPillarGeo, pillarMat);
    wg.add(pillar);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(wpRingGeo, ringMat);
    ring.position.y = 42;
    wg.add(ring);

    const diamondMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const diamond = new THREE.Mesh(wpDiamondGeo, diamondMat);
    diamond.position.y = 92;
    wg.add(diamond);

    wg.visible = false;
    group.add(wg);
    waypointBeacons.push({ group: wg, pillarMat, ring, ringMat, diamond, diamondMat });
  }

  // 11. TWO Opposing 4v4 CTF Team BARS (Alpha South Blue Bar, Bravo North Red Bar), Home Flags & Center Flag Pedestal
  const ctfDisposables: Array<{ dispose: () => void }> = [];
  const createBarSignTex = (label: string, accent: string): THREE.CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#14171c';
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 512, 12);
    ctx.fillRect(0, 116, 512, 12);
    ctx.font = '900 66px Oxanium, Impact, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f5f7fa';
    ctx.fillText(label, 256, 66);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    ctfDisposables.push(tex);
    return tex;
  };

  const makeFlag = (colorHex: number, height: number, bannerW: number, bannerH: number, shaftHeight: number, isCenter = false): CtfFlagVisual => {
    const fg = new THREE.Group();
    const poleMat = new THREE.MeshStandardMaterial({ color: isCenter ? 0xf5d47a : 0xd0d4da, roughness: 0.25, metalness: 0.88 });
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.65, metalness: 0.6 });
    const clothGeo = new THREE.PlaneGeometry(bannerW, bannerH, 8, 3);
    clothGeo.translate(bannerW * 0.5, 0, 0);
    const clothMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: isCenter ? 0.65 : 0.35,
      roughness: 0.55,
      metalness: 0.12,
      side: THREE.DoubleSide,
    });
    const baseMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.95, 0.45, 12), baseMat);
    baseMesh.position.y = 0.22;
    fg.add(baseMesh);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, height, 10), poleMat);
    pole.position.y = height * 0.5;
    pole.castShadow = enableShadows;
    fg.add(pole);

    const finial = new THREE.Mesh(new THREE.OctahedronGeometry(isCenter ? 0.48 : 0.36, 0), poleMat);
    finial.position.y = height + 0.28;
    fg.add(finial);

    const cloth = new THREE.Mesh(clothGeo, clothMat);
    cloth.position.set(0.08, height - bannerH * 0.58, 0);
    cloth.castShadow = enableShadows;
    fg.add(cloth);

    const shaftMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: isCenter ? 0.28 : 0.14,
      depthWrite: false,
    });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.55, shaftHeight, 10), shaftMat);
    shaft.position.y = shaftHeight * 0.5 + 0.6;
    fg.add(shaft);

    const haloMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: isCenter ? 0.52 : 0.36,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const halo = new THREE.Mesh(new THREE.RingGeometry(isCenter ? 2.6 : 4.2, isCenter ? 4.4 : 6.4, 32), haloMat);
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.24;
    fg.add(halo);

    ctfDisposables.push(poleMat, baseMat, clothGeo, clothMat, shaftMat, haloMat);
    return { group: fg, cloth, shaftMat, haloMat };
  };

  const buildTeamBar = (bar: TerrainData['ctfArena']['alphaBar']): THREE.Group => {
    const isAlpha = bar.team === 'alpha';
    const accentHex = isAlpha ? 0xff7a18 : 0xe01e37;
    const accentCss = isAlpha ? '#ff7a18' : '#e01e37';
    const label = isAlpha ? 'AIM BASE' : 'FAME BASE';
    const bg = new THREE.Group();
    bg.position.set(bar.x, bar.y, bar.z);

    // Deep reinforced concrete retaining foundation anchoring Bar onto indestructible hill
    const foundation = new THREE.Mesh(
      new THREE.BoxGeometry(bar.width + 5.6, 5.4, bar.depth + 5.6),
      matBarrier,
    );
    foundation.position.y = -2.75;
    foundation.receiveShadow = enableShadows;
    bg.add(foundation);

    // Wide reinforced concrete slab apron
    const slab = new THREE.Mesh(new THREE.BoxGeometry(bar.width + 4, 0.56, bar.depth + 4), matPad);
    slab.position.y = -0.18;
    slab.receiveShadow = enableShadows;
    bg.add(slab);

    // 4 heavy steel outer gantry pillars (wide central drive-through!)
    const hw = bar.width * 0.5 - 1.8;
    const hd = bar.depth * 0.5 - 2.4;
    const colGeo = new THREE.BoxGeometry(1.4, 11.2, 1.4);
    const colPositions: [number, number][] = [
      [-hw, -hd], [hw, -hd], [-hw, hd], [hw, hd],
    ];
    colPositions.forEach(([cx, cz]) => {
      const col = new THREE.Mesh(colGeo, matSteelFrame);
      col.position.set(cx, 5.6, cz);
      col.castShadow = enableShadows;
      bg.add(col);
    });

    // Iconic wide steel CROSSBAR roof deck + glowing team light strips
    const roofDeck = new THREE.Mesh(new THREE.BoxGeometry(bar.width + 1.5, 1.3, bar.depth - 1.5), matRustRoof);
    roofDeck.position.y = 11.2;
    roofDeck.castShadow = enableShadows;
    bg.add(roofDeck);

    const glowMat = new THREE.MeshStandardMaterial({
      color: accentHex,
      emissive: accentHex,
      emissiveIntensity: 2.3,
      roughness: 0.18,
      metalness: 0.35,
    });
    const stripFront = new THREE.Mesh(new THREE.BoxGeometry(bar.width + 1.8, 0.55, 0.45), glowMat);
    stripFront.position.set(0, 10.6, isAlpha ? bar.depth * 0.5 - 0.6 : -(bar.depth * 0.5 - 0.6));
    bg.add(stripFront);

    const stripBack = new THREE.Mesh(new THREE.BoxGeometry(bar.width + 1.8, 0.55, 0.45), glowMat);
    stripBack.position.set(0, 10.6, isAlpha ? -(bar.depth * 0.5 - 0.6) : bar.depth * 0.5 - 0.6);
    bg.add(stripBack);

    // Overhead illuminated team BAR signboard facing the valley
    const signTex = createBarSignTex(label, accentCss);
    const signMat = new THREE.MeshBasicMaterial({ map: signTex });
    const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(16.5, 4.1), signMat);
    signMesh.position.set(0, 14.0, isAlpha ? bar.depth * 0.5 - 1.0 : -(bar.depth * 0.5 - 1.0));
    if (!isAlpha) signMesh.rotation.y = Math.PI;
    bg.add(signMesh);
    const signBack = new THREE.Mesh(new THREE.PlaneGeometry(16.5, 4.1), signMat);
    signBack.position.set(0, 14.0, isAlpha ? bar.depth * 0.5 - 1.2 : -(bar.depth * 0.5 - 1.2));
    if (isAlpha) signBack.rotation.y = Math.PI;
    bg.add(signBack);

    // Ground team scoring pad ring inside the Bar
    const padRingMat = new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const padRing = new THREE.Mesh(new THREE.RingGeometry(6.8, 8.2, 36), padRingMat);
    padRing.rotation.x = -Math.PI / 2;
    padRing.position.y = 0.22;
    bg.add(padRing);

    // Emerald repair bay perimeter ring & cross markers showing base heals HP + repairs all parts!
    const repairRingMat = new THREE.MeshBasicMaterial({
      color: 0x33ff99,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const repairOuterR = Math.max(bar.radius * 1.48, 19.2);
    const repairRing = new THREE.Mesh(
      new THREE.RingGeometry(repairOuterR - 0.85, repairOuterR, 48),
      repairRingMat,
    );
    repairRing.rotation.x = -Math.PI / 2;
    repairRing.position.y = 0.18;
    bg.add(repairRing);
    const repairCrossMat = new THREE.MeshStandardMaterial({
      color: 0x33ff99,
      emissive: 0x22ee88,
      emissiveIntensity: 2.2,
      roughness: 0.2,
    });
    [-hw + 0.5, hw - 0.5].forEach((rx) => {
      const cV = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.5, 0.24), repairCrossMat);
      cV.position.set(rx, 8.4, isAlpha ? bar.depth * 0.5 - 2.3 : -(bar.depth * 0.5 - 2.3));
      const cH = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.42, 0.24), repairCrossMat);
      cH.position.copy(cV.position);
      bg.add(cV, cH);
    });

    // Flanking desert jersey barriers & fuel barrel clusters for gritty Mad Max saloon bar vibe
    const barGeo2 = new THREE.BoxGeometry(4.2, 1.05, 0.8);
    [-hw + 2.8, hw - 2.8].forEach((bx) => {
      const jer = new THREE.Mesh(barGeo2, matBarrier);
      jer.position.set(bx, 0.55, isAlpha ? -hd - 1.1 : hd + 1.1);
      jer.castShadow = enableShadows;
      bg.add(jer);
    });

    ctfDisposables.push(colGeo, glowMat, signMat, padRingMat, repairRingMat, repairCrossMat, barGeo2);
    return bg;
  };

  const alphaBarGroup = buildTeamBar(terrain.ctfArena.alphaBar);
  const bravoBarGroup = buildTeamBar(terrain.ctfArena.bravoBar);
  group.add(alphaBarGroup, bravoBarGroup);

  // Nighttime desert floodlights, illuminated route bollards & warm camp sconces
  const nightEmissives: THREE.MeshStandardMaterial[] = [];
  const nightPointLights: THREE.PointLight[] = [];
  const bollardPostGeo = new THREE.CylinderGeometry(0.09, 0.12, 2.2, 6);
  bollardPostGeo.translate(0, 1.1, 0);
  const bollardCapGeo = new THREE.BoxGeometry(0.32, 0.24, 0.32);
  const bollardAmberMat = new THREE.MeshStandardMaterial({
    color: 0xffd288,
    emissive: 0xff9d2e,
    emissiveIntensity: 0.35,
    roughness: 0.2,
  });
  const bollardBlueMat = new THREE.MeshStandardMaterial({
    color: 0x80d4ff,
    emissive: 0x2d9dff,
    emissiveIntensity: 0.35,
    roughness: 0.2,
  });
  const bollardRedMat = new THREE.MeshStandardMaterial({
    color: 0xff8f8f,
    emissive: 0xff3b30,
    emissiveIntensity: 0.35,
    roughness: 0.2,
  });
  nightEmissives.push(bollardAmberMat, bollardBlueMat, bollardRedMat);
  ctfDisposables.push(bollardPostGeo, bollardCapGeo, bollardAmberMat, bollardBlueMat, bollardRedMat);

  // Place warm glowing flood beacons at Alpha & Bravo Bars (emissive-only to avoid PBR shader PointLight bloat)
  [
    { bar: terrain.ctfArena.alphaBar, mat: bollardBlueMat },
    { bar: terrain.ctfArena.bravoBar, mat: bollardRedMat },
  ].forEach(({ bar, mat }) => {
    [-16, 16].forEach((ox) => {
      const lamp = new THREE.Mesh(bollardPostGeo, matSteelFrame);
      lamp.scale.set(1.2, 2.2, 1.2);
      lamp.position.set(bar.x + ox, bar.y, bar.z + (bar.team === 'alpha' ? 14 : -14));
      const bulb = new THREE.Mesh(bollardCapGeo, mat);
      bulb.position.set(bar.x + ox, bar.y + 4.9, bar.z + (bar.team === 'alpha' ? 14 : -14));
      group.add(lamp, bulb);
    });
  });

  // Subtle glowing amber lantern markers along the central canyon runway (every ~68m)
  for (let i = -3; i <= 3; i++) {
    const lz = i * 95;
    [-18, 18].forEach((lx) => {
      const ly = sampleTerrainHeight(terrain, lx, lz);
      const post = new THREE.Mesh(bollardPostGeo, matSteelFrame);
      post.position.set(lx, ly - 0.1, lz);
      const cap = new THREE.Mesh(bollardCapGeo, bollardAmberMat);
      cap.position.set(lx, ly + 2.15, lz);
      group.add(post, cap);
    });
  }

  // Note: Per-station dynamic PointLights removed to eliminate 20+ lights from every PBR shader
  // (preventing WebGL context loss). Stations use vivid emissive beacons, halos & rings instead.

  const makeFallList = (count: number): FoliageFallItem[] =>
    Array.from({ length: count }, () => ({ knocked: false, angle: 0, vel: 0, dirX: 1, dirZ: 0 }));
  const foliageState = {
    trees: makeFallList(terrain.trees.length),
    palms: makeFallList(terrain.palms.length),
    shrubs: makeFallList(terrain.shrubs.length),
    grass: makeFallList(terrain.grassClumps.length),
    cacti: makeFallList(terrain.cacti.length),
    agaves: makeFallList(terrain.agaves.length),
  };

  // Two friendly Home Flags standing inside each Bar
  const alphaFlag = makeFlag(0xff7a18, 7.6, 3.6, 1.8, 38, false);
  alphaFlag.group.position.set(terrain.ctfArena.alphaBar.flagX, terrain.ctfArena.alphaBar.y + 0.1, terrain.ctfArena.alphaBar.flagZ);
  group.add(alphaFlag.group);

  const bravoFlag = makeFlag(0xe01e37, 7.6, 3.6, 1.8, 38, false);
  bravoFlag.group.position.set(terrain.ctfArena.bravoBar.flagX, terrain.ctfArena.bravoBar.y + 0.1, terrain.ctfArena.bravoBar.flagZ);
  group.add(bravoFlag.group);

  // Two commanding, fortified INDESTRUCTIBLE HILLTOP flag bastions far across the arena!
  const makeFieldPedestal = (
    spec: { x: number; y: number; z: number; radius: number },
    ringColor: number,
  ) => {
    const pg = new THREE.Group();
    pg.position.set(spec.x, spec.y, spec.z);

    // Armored reinforced hilltop bunker slab & sloped concrete retaining skirt
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(spec.radius, spec.radius + 3.2, 2.2, 32),
      matPad,
    );
    disc.position.y = -1.04;
    disc.receiveShadow = enableShadows;
    disc.castShadow = enableShadows;
    pg.add(disc);

    // Indestructible steel perimeter collar ring around summit edge
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x3b3f46,
      roughness: 0.45,
      metalness: 0.82,
    });
    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(spec.radius + 0.4, 0.48, 8, 32),
      steelMat,
    );
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.08;
    pg.add(collar);
    ctfDisposables.push(steelMat);

    // 8 armored bastion buttresses anchoring the hill crown
    const buttressGeo = new THREE.BoxGeometry(2.0, 2.8, 3.6);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const fin = new THREE.Mesh(buttressGeo, steelMat);
      fin.position.set(Math.cos(a) * (spec.radius + 0.9), -0.95, Math.sin(a) * (spec.radius + 0.9));
      fin.rotation.y = -a + Math.PI / 2;
      fin.rotation.x = -0.35;
      fin.castShadow = enableShadows;
      pg.add(fin);
    }
    ctfDisposables.push(buttressGeo);

    const rMat = new THREE.MeshBasicMaterial({
      color: ringColor,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const halo = new THREE.Mesh(new THREE.RingGeometry(5.6, 7.6, 36), rMat);
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.16;
    pg.add(halo);
    group.add(pg);
    ctfDisposables.push(rMat);
    return { pad: pg, halo };
  };

  const alphaPed = makeFieldPedestal(terrain.ctfArena.alphaFieldFlag, 0xff7a18);
  const bravoPed = makeFieldPedestal(terrain.ctfArena.bravoFieldFlag, 0xe01e37);

  // AIM Side Indestructible Hilltop Flag (South — FAME attacks this!)
  const alphaFieldFlag = makeFlag(0xff8c1a, 14.5, 6.2, 3.2, 60, true);
  alphaFieldFlag.group.position.set(
    terrain.ctfArena.alphaFieldFlag.x,
    terrain.ctfArena.alphaFieldFlag.y + 0.08,
    terrain.ctfArena.alphaFieldFlag.z,
  );
  group.add(alphaFieldFlag.group);

  // FAME Side Indestructible Hilltop Flag (North — AIM attacks this!)
  const bravoFieldFlag = makeFlag(0xe6203a, 14.5, 6.2, 3.2, 60, true);
  bravoFieldFlag.group.position.set(
    terrain.ctfArena.bravoFieldFlag.x,
    terrain.ctfArena.bravoFieldFlag.y + 0.08,
    terrain.ctfArena.bravoFieldFlag.z,
  );
  group.add(bravoFieldFlag.group);

  const ctf: CtfWorldVisuals = {
    alphaBarGroup,
    bravoBarGroup,
    alphaFieldPad: alphaPed.pad,
    bravoFieldPad: bravoPed.pad,
    alphaFlag,
    bravoFlag,
    alphaFieldFlag,
    bravoFieldFlag,
    alphaFieldHalo: alphaPed.halo,
    bravoFieldHalo: bravoPed.halo,
  };

  // === 5x LARGER GRAND HEALING GARAGE HOUSE & FREE-DRIVE PANORAMIC SANCTUARY ===
  // Footprint: 140m x 110m (15,400 m^2 = >5x the previous 58m x 52m / 3,016 m^2 structure!)
  // Features open 360-degree wrap-around driving lanes, 4-way drive-through glass pavilion,
  // 6 glowing rehab pads, dual wide sloped ramps (North & West), and GPU-safe materials.
  const garageDisposables: Array<{ dispose: () => void }> = [];
  // The garage now stands at the centre of the map, a no-fire zone both teams can drive up to
  // from their own side: one ramp faces each base. Its size and ramps scale with the map.
  const gLayout = getCentralGarageLayout(terrain.worldSize);
  const garageX = 0;
  const garageZ = 0;
  const garageWidth = gLayout.halfW * 2;
  const garageDepth = gLayout.halfD * 2;
  const bayStartZ = garageZ - gLayout.halfD; // North edge (Alpha side)
  const bayEndZ = garageZ + gLayout.halfD * 0.4; // Pavilion front opening onto the South terrace
  const terraceStartZ = bayEndZ;
  const terraceEndZ = garageZ + gLayout.halfD; // South edge (Fame side)

  // Primary North wide sloped ramp
  const rampWidth = gLayout.rampHalfW * 2;
  const rampStartZ = bayStartZ - gLayout.rampLen;
  const rampEndZ = bayStartZ;

  // Secondary West wide sloped ramp heading straight toward center battlefield
  // Secondary South ramp mirrors the North one, so each team has its own way up
  const rampSouthStartZ = terraceEndZ + gLayout.rampLen; // low end on the ground
  const rampSouthEndZ = terraceEndZ; // deck edge

  const groundUnderGarage = sampleTerrainHeight(terrain, garageX, garageZ);
  const rampStartY = sampleTerrainHeight(terrain, garageX, rampStartZ) + 0.15;
  const rampSouthStartY = sampleTerrainHeight(terrain, garageX, rampSouthStartZ) + 0.15;
  const deckY = Math.max(groundUnderGarage + gLayout.rise, terrain.waterLevel + gLayout.rise + 4);

  const garage: HealingGarageInfo = {
    x: garageX,
    y: groundUnderGarage,
    z: garageZ,
    width: garageWidth,
    depth: garageDepth,
    deckY,
    bayStartZ,
    bayEndZ,
    terraceStartZ,
    terraceEndZ,
    rampStartX: garageX,
    rampStartZ,
    rampEndX: garageX,
    rampEndZ,
    rampWidth,
    rampStartY,
    radius: Math.hypot(gLayout.halfW, gLayout.halfD),
    rampSouthStartZ,
    rampSouthEndZ,
    rampSouthStartY,
    parkingSpots: [],
  };

  const gGroup = new THREE.Group();
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    garageDisposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    garageDisposables.push(m);
    return m;
  };

  // GPU-safe lightweight materials (zero MeshPhysicalMaterial shader stalls!)
  const gConcreteMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x23272e, roughness: 0.82, metalness: 0.14 }),
  );
  const gFloorMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x181d24, roughness: 0.38, metalness: 0.42 }),
  );
  const gLaneMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x202832, roughness: 0.6, metalness: 0.25 }),
  );
  const gSteelMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x12151a, roughness: 0.36, metalness: 0.78 }),
  );
  const gArmorWhiteMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xe6ebf0, roughness: 0.36, metalness: 0.28 }),
  );
  const gGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.22,
      roughness: 0.15,
      metalness: 0.1,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const gTealGlowMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0x2dd4bf }),
  );
  const gWarmGlowMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xfcd34d }),
  );
  const gOrangeTrimMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xff7a18 }),
  );

  // Massive elevated concrete/steel slab deck (140m x 110m)
  const deckThickness = 3.2;
  const deckMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(garageWidth, deckThickness, garageDepth)),
    gFloorMat,
  );
  deckMesh.position.set(garageX, deckY - deckThickness * 0.5, garageZ);
  deckMesh.receiveShadow = true;
  gGroup.add(deckMesh);

  // Subtle wide wrap-around drive-lane deck loop markings (free driving all around the pavilion!)
  const loopPathMat = gLaneMat;
  const northSouthLaneGeo = trackGeo(new THREE.BoxGeometry(garageWidth - 16, 0.08, 16));
  const laneNorth = new THREE.Mesh(northSouthLaneGeo, loopPathMat);
  laneNorth.position.set(garageX, deckY + 0.04, bayStartZ + 12);
  gGroup.add(laneNorth);
  const laneSouth = new THREE.Mesh(northSouthLaneGeo, loopPathMat);
  laneSouth.position.set(garageX, deckY + 0.04, terraceEndZ - 14);
  gGroup.add(laneSouth);

  const eastWestLaneGeo = trackGeo(new THREE.BoxGeometry(16, 0.08, garageDepth - 24));
  const laneWest = new THREE.Mesh(eastWestLaneGeo, loopPathMat);
  laneWest.position.set(garageX - garageWidth * 0.5 + 14, deckY + 0.04, garageZ);
  gGroup.add(laneWest);
  const laneEast = new THREE.Mesh(eastWestLaneGeo, loopPathMat);
  laneEast.position.set(garageX + garageWidth * 0.5 - 14, deckY + 0.04, garageZ);
  gGroup.add(laneEast);

  // Crisp glowing perimeter trim around deck slab
  const fbRimGeo = trackGeo(new THREE.BoxGeometry(garageWidth + 1.2, 0.65, 0.65));
  const lrRimGeo = trackGeo(new THREE.BoxGeometry(0.65, 0.65, garageDepth + 1.2));
  const frontRim = new THREE.Mesh(fbRimGeo, gTealGlowMat);
  frontRim.position.set(garageX, deckY - 0.5, terraceEndZ + 0.2);
  gGroup.add(frontRim);
  const backRim = new THREE.Mesh(fbRimGeo, gOrangeTrimMat);
  backRim.position.set(garageX, deckY - 0.5, bayStartZ - 0.2);
  gGroup.add(backRim);
  const eastRim = new THREE.Mesh(lrRimGeo, gTealGlowMat);
  eastRim.position.set(garageX + garageWidth * 0.5 + 0.2, deckY - 0.5, garageZ);
  gGroup.add(eastRim);
  const westRim = new THREE.Mesh(lrRimGeo, gOrangeTrimMat);
  westRim.position.set(garageX - garageWidth * 0.5 - 0.2, deckY - 0.5, garageZ);
  gGroup.add(westRim);

  // 12 sturdy concrete support piers grounded deep beneath the massive deck
  const pillarOffsetsX = [-0.83, -0.29, 0.29, 0.83].map((f) => f * gLayout.halfW);
  const pillarOffsetsZ = [-0.8, 0, 0.8].map((f) => f * gLayout.halfD);
  const sharedPillarGeo = trackGeo(new THREE.CylinderGeometry(2.4, 3.3, 1, 8));
  for (const ox of pillarOffsetsX) {
    for (const oz of pillarOffsetsZ) {
      const px = garageX + ox;
      const pz = garageZ + oz;
      const gy = sampleTerrainHeight(terrain, px, pz) - 8;
      const pHeight = Math.max(10, deckY - deckThickness - gy);
      const pillar = new THREE.Mesh(sharedPillarGeo, gConcreteMat);
      pillar.scale.set(1, pHeight, 1);
      pillar.position.set(px, gy + pHeight * 0.5, pz);
      gGroup.add(pillar);
    }
  }

  // Primary North wide sloped drive-up ramp (130m long x 26m wide)
  const rampRun = rampEndZ - rampStartZ;
  const rampRise = deckY - rampStartY;
  const rampLen = Math.hypot(rampRun, rampRise);
  const rampPitch = Math.atan2(rampRise, rampRun);
  const rampMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(rampWidth, 1.8, rampLen)),
    gConcreteMat,
  );
  rampMesh.position.set(
    garageX,
    (rampStartY + deckY) * 0.5 - 0.9,
    (rampStartZ + rampEndZ) * 0.5,
  );
  rampMesh.rotation.x = -rampPitch;
  rampMesh.receiveShadow = true;
  gGroup.add(rampMesh);

  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.55, 1.0, rampLen)),
      side < 0 ? gTealGlowMat : gOrangeTrimMat,
    );
    rail.position.set(
      garageX + side * (rampWidth * 0.5 - 0.3),
      (rampStartY + deckY) * 0.5 + 0.5,
      (rampStartZ + rampEndZ) * 0.5,
    );
    rail.rotation.x = -rampPitch;
    gGroup.add(rail);
  }

  // Secondary South ramp (Fame side), mirror of the North ramp
  const rampSRun = rampSouthStartZ - rampSouthEndZ;
  const rampSRise = deckY - rampSouthStartY;
  const rampSLen = Math.hypot(rampSRun, rampSRise);
  const rampSPitch = Math.atan2(rampSRise, rampSRun);
  const rampSMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(rampWidth, 1.8, rampSLen)), gConcreteMat);
  rampSMesh.position.set(garageX, (rampSouthStartY + deckY) * 0.5 - 0.9, (rampSouthStartZ + rampSouthEndZ) * 0.5);
  rampSMesh.rotation.x = rampSPitch;
  rampSMesh.receiveShadow = true;
  gGroup.add(rampSMesh);
  for (const side of [-1, 1]) {
    const railS = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.55, 1.0, rampSLen)),
      side < 0 ? gOrangeTrimMat : gTealGlowMat,
    );
    railS.position.set(garageX + side * (rampWidth * 0.5 - 0.3), (rampSouthStartY + deckY) * 0.5 + 0.5, (rampSouthStartZ + rampSouthEndZ) * 0.5);
    railS.rotation.x = rampSPitch;
    gGroup.add(railS);
  }

  // No-fire zone markers: red-white hazard gates where each ramp meets the ground
  const gateMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xff3b3b }));
  const gateWhite = trackMat(new THREE.MeshBasicMaterial({ color: 0xf4f4f4 }));
  const gatePostGeo = trackGeo(new THREE.BoxGeometry(0.9, 7, 0.9));
  const gateBarGeo = trackGeo(new THREE.BoxGeometry(rampWidth + 1.8, 0.9, 0.5));
  for (const [gz, gy] of [[rampStartZ, rampStartY], [rampSouthStartZ, rampSouthStartY]] as const) {
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(gatePostGeo, side < 0 ? gateMat : gateWhite);
      post.position.set(garageX + side * (rampWidth * 0.5 + 0.9), gy + 3.5, gz);
      gGroup.add(post);
    }
    const bar = new THREE.Mesh(gateBarGeo, gateMat);
    bar.position.set(garageX, gy + 7.2, gz);
    gGroup.add(bar);
  }

  // Individual parking spots along the East and West lanes. Each one upgrades the parked
  // buggy's skills automatically (see combat.ts stepGarageParking).
  const spotMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x2dd4bf, transparent: true, opacity: 0.85 }));
  const spotFillMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x0f3b3a, transparent: true, opacity: 0.55, depthWrite: false }));
  const spotLineGeo = trackGeo(new THREE.BoxGeometry(0.35, 0.06, 9.5));
  const spotEndGeo = trackGeo(new THREE.BoxGeometry(5.6, 0.06, 0.35));
  const spotFillGeo = trackGeo(new THREE.PlaneGeometry(5.4, 9.2));
  const spotsPerSide = Math.max(3, Math.min(5, Math.floor((garageDepth - 16) / 13)));
  for (const side of [-1, 1]) {
    const laneX = garageX + side * (garageWidth * 0.5 - 7.5);
    for (let k = 0; k < spotsPerSide; k++) {
      const sz = garageZ - (spotsPerSide - 1) * 6.5 + k * 13;
      const fill = new THREE.Mesh(spotFillGeo, spotFillMat);
      fill.rotation.x = -Math.PI / 2;
      fill.position.set(laneX, deckY + 0.07, sz);
      gGroup.add(fill);
      for (const lx of [-2.8, 2.8]) {
        const line = new THREE.Mesh(spotLineGeo, spotMat);
        line.position.set(laneX + lx, deckY + 0.08, sz);
        gGroup.add(line);
      }
      const end = new THREE.Mesh(spotEndGeo, spotMat);
      end.position.set(laneX + side * 0, deckY + 0.08, sz - 4.75);
      gGroup.add(end);
      garage.parkingSpots!.push({ x: laneX, z: sz, yaw: side > 0 ? Math.PI / 2 : -Math.PI / 2 });
    }
  }

  // Central Soaring Bulletproof & Soundproof Rehab Pavilion (76m x 46m centered at garageX, garageZ-12)
  // Completely open 4-way arched drive-through so cars can drive straight through OR loop freely around it!
  const pavW = 76;
  const pavD = 46;
  const pavCenterZ = garageZ - 12;
  const pavHeight = 18;

  // 4 sculpted white-armor architectural corner piers leaving huge open drive-through portals on all 4 sides
  const cornerGeo = trackGeo(new THREE.BoxGeometry(10, pavHeight, 10));
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pier = new THREE.Mesh(cornerGeo, gArmorWhiteMat);
      pier.position.set(
        garageX + sx * (pavW * 0.5 - 5),
        deckY + pavHeight * 0.5,
        pavCenterZ + sz * (pavD * 0.5 - 5),
      );
      gGroup.add(pier);

      // Vertical glowing teal rehab accent blade
      const blade = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.65, pavHeight - 3, 0.65)),
        sx * sz > 0 ? gTealGlowMat : gOrangeTrimMat,
      );
      blade.position.set(
        garageX + sx * (pavW * 0.5 + 0.1),
        deckY + pavHeight * 0.5,
        pavCenterZ + sz * (pavD * 0.5 + 0.1),
      );
      gGroup.add(blade);
    }
  }

  // Grand soaring cantilevered roof canopy over the central pavilion with glowing sky-ring
  const roofMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(pavW + 14, 2.2, pavD + 14)),
    gSteelMat,
  );
  roofMesh.position.set(garageX, deckY + pavHeight + 1.1, pavCenterZ);
  gGroup.add(roofMesh);

  const skyBandGeo = trackGeo(new THREE.BoxGeometry(pavW + 14.8, 0.55, 0.55));
  const skyBandFront = new THREE.Mesh(skyBandGeo, gTealGlowMat);
  skyBandFront.position.set(garageX, deckY + pavHeight + 2.0, pavCenterZ + pavD * 0.5 + 7);
  gGroup.add(skyBandFront);
  const skyBandBack = new THREE.Mesh(skyBandGeo, gOrangeTrimMat);
  skyBandBack.position.set(garageX, deckY + pavHeight + 2.0, pavCenterZ - pavD * 0.5 - 7);
  gGroup.add(skyBandBack);

  // Subtle recessed ceiling glow strips inside pavilion
  for (const lx of [-20, 0, 20]) {
    const strip = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.4, 0.3, pavD - 6)),
      lx === 0 ? gTealGlowMat : gWarmGlowMat,
    );
    strip.position.set(garageX + lx, deckY + pavHeight - 0.15, pavCenterZ);
    gGroup.add(strip);
  }

  // 6 Dynamic Hydraulic Service Lift Bays inside the pavilion + 4 Live Computer Consoles around the Hero Center Lift!
  const garageLifts: GarageLiftPlatformVisual[] = [];
  const garageConsoles: GarageConsoleScreen[] = [];

  const padGeo = trackGeo(new THREE.RingGeometry(4.8, 6.1, 24));
  const liftDeckGeo = trackGeo(new THREE.BoxGeometry(1.35, 0.28, 6.8));
  const liftCrossGeo = trackGeo(new THREE.BoxGeometry(3.5, 0.22, 0.8));
  const liftBaseGeo = trackGeo(new THREE.BoxGeometry(5.8, 0.24, 7.2));
  const liftArmGeo = trackGeo(new THREE.BoxGeometry(0.28, 2.35, 0.32));
  const liftPostGeo = trackGeo(new THREE.BoxGeometry(0.62, 7.2, 0.62));
  const robotArmGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.32, 3.0));
  const scanRingGeo = trackGeo(new THREE.TorusGeometry(4.1, 0.14, 8, 28));
  const workHeadGeo = trackGeo(new THREE.SphereGeometry(0.34, 8, 8));
  const ramCylGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.28, 1.0, 10));
  const chockGeo = trackGeo(new THREE.BoxGeometry(1.25, 0.24, 0.42));

  for (const pxOff of [-22, 0, 22]) {
    for (const pzOff of [-10, 12]) {
      const bx = garageX + pxOff;
      const bz = pavCenterZ + pzOff;
      const isHero = pxOff === 0 && pzOff === 12;

      const bayGroup = new THREE.Group();
      bayGroup.position.set(bx, deckY, bz);

      // Glowing diagnostic perimeter ring on bay floor
      const pad = new THREE.Mesh(padGeo, isHero ? gOrangeTrimMat : gTealGlowMat);
      pad.rotation.x = -Math.PI * 0.5;
      pad.position.set(0, 0.09, 0);
      bayGroup.add(pad);

      // Steel pit baseplate + center floor inspection LEDs
      const base = new THREE.Mesh(liftBaseGeo, gSteelMat);
      base.position.set(0, 0.12, 0);
      bayGroup.add(base);
      const ledStrip = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(2.0, 0.06, 5.4)),
        isHero ? gTealGlowMat : gWarmGlowMat,
      );
      ledStrip.position.set(0, 0.26, 0);
      bayGroup.add(ledStrip);

      // Dynamic movable runway platform (smoothly rises/lowers with parked car!)
      const runwayGroup = new THREE.Group();
      runwayGroup.position.y = isHero ? 0.28 : 1.55;
      for (const sx of [-1.55, 1.55]) {
        const runway = new THREE.Mesh(liftDeckGeo, gConcreteMat);
        runway.position.set(sx, 0, 0);
        runwayGroup.add(runway);

        // Glowing amber/teal safety edge strip on lift track
        const edge = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.16, 0.2, 6.7)),
          isHero ? gTealGlowMat : gOrangeTrimMat,
        );
        edge.position.set(sx + (sx > 0 ? 0.68 : -0.68), 0, 0);
        runwayGroup.add(edge);

        // Front & rear tire safety chocks
        for (const cz of [-2.95, 2.95]) {
          const chock = new THREE.Mesh(chockGeo, gOrangeTrimMat);
          chock.position.set(sx, 0.22, cz);
          runwayGroup.add(chock);
        }
      }
      // Crossbeam connecting twin lift tracks
      for (const cz of [-1.6, 1.6]) {
        const cross = new THREE.Mesh(liftCrossGeo, gArmorWhiteMat);
        cross.position.set(0, -0.14, cz);
        runwayGroup.add(cross);
      }
      bayGroup.add(runwayGroup);

      // Hydraulic X-scissor arms & twin chrome pistons (scale dynamically with lift height!)
      const scissorArms: THREE.Mesh[] = [];
      for (const sx of [-1.55, 1.55]) {
        for (const tilt of [-0.58, 0.58]) {
          const arm = new THREE.Mesh(liftArmGeo, gArmorWhiteMat);
          arm.position.set(sx, 0.84, 0);
          arm.rotation.x = tilt;
          bayGroup.add(arm);
          scissorArms.push(arm);
        }
        const ram = new THREE.Mesh(ramCylGeo, gSteelMat);
        ram.position.set(sx, 0.78, 0);
        ram.scale.set(1, isHero ? 0.35 : 1.55, 1);
        bayGroup.add(ram);
        scissorArms.push(ram);
      }

      // 2 Heavy Service Gantry Posts + curved robotic mechanic welder arms working on the car
      for (const sx of [-3.75, 3.75]) {
        const post = new THREE.Mesh(liftPostGeo, gArmorWhiteMat);
        post.position.set(sx, 3.6, 0);
        bayGroup.add(post);

        const postBand = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.68, 0.28, 0.68)),
          isHero ? gTealGlowMat : gOrangeTrimMat,
        );
        postBand.position.set(sx, 5.2, 0);
        bayGroup.add(postBand);

        const robotArm = new THREE.Mesh(robotArmGeo, gSteelMat);
        robotArm.position.set(sx * 0.66, 4.4, sx > 0 ? -0.5 : 0.5);
        robotArm.rotation.y = sx > 0 ? -Math.PI * 0.42 : Math.PI * 0.42;
        robotArm.rotation.x = 0.25;
        bayGroup.add(robotArm);

        const head = new THREE.Mesh(workHeadGeo, sx > 0 ? gTealGlowMat : gWarmGlowMat);
        head.position.set(sx * 0.42, 3.8, sx > 0 ? -0.8 : 0.8);
        bayGroup.add(head);
      }

      // Floating holographic diagnostic scan ring encircling raised chassis level
      const scanRing = new THREE.Mesh(scanRingGeo, isHero ? gOrangeTrimMat : gTealGlowMat);
      scanRing.rotation.x = Math.PI * 0.5;
      scanRing.position.set(0, 2.85, 0);
      bayGroup.add(scanRing);

      gGroup.add(bayGroup);
      garageLifts.push({
        group: bayGroup,
        runwayGroup,
        scissorArms,
        scanRing,
        baseX: bx,
        baseZ: bz,
        deckY,
        currentHeight: isHero ? 0.28 : 1.55,
        isHero,
      });
    }
  }

  // 4 Live Diagnostic Computer Consoles surrounding the Hero Center Lift (plus overhead dual holographic status boards!)
  const consoleDefs: Array<{
    ox: number;
    oz: number;
    rotY: number;
    role: GarageConsoleScreen['role'];
    title: string;
    accent: string;
  }> = [
    { ox: -7.6, oz: 7.4, rotY: 2.25, role: 'armor', title: 'HULL & ARMOR', accent: '#2dd4bf' },
    { ox: 7.6, oz: 7.4, rotY: -2.25, role: 'weapons', title: 'WEAPONS · +100%', accent: '#ff9224' },
    { ox: -7.6, oz: 16.4, rotY: 0.88, role: 'progress', title: 'LIFT & PROCESS', accent: '#38bdf8' },
    { ox: 7.6, oz: 16.4, rotY: -0.88, role: 'systems', title: 'UPGRADE SYSTEMS', accent: '#a3e635' },
  ];

  const deskBaseGeo = trackGeo(new THREE.BoxGeometry(2.6, 1.35, 1.1));
  const deskTopGeo = trackGeo(new THREE.BoxGeometry(2.9, 0.14, 1.45));
  const kbGeo = trackGeo(new THREE.BoxGeometry(1.75, 0.08, 0.55));
  const monFrameGeo = trackGeo(new THREE.BoxGeometry(4.4, 2.55, 0.18));
  const monScreenGeo = trackGeo(new THREE.PlaneGeometry(4.15, 2.3));
  const monMastGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.18, 2.4, 8));
  const cableGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.12, 3.6));

  for (const cd of consoleDefs) {
    const cx = garageX + cd.ox;
    const cz = pavCenterZ + cd.oz;

    const cg = new THREE.Group();
    cg.position.set(cx, deckY, cz);
    cg.rotation.y = cd.rotY;

    // Angled console pedestal & desktop
    const stand = new THREE.Mesh(deskBaseGeo, gSteelMat);
    stand.position.y = 0.68;
    cg.add(stand);

    const deskTop = new THREE.Mesh(deskTopGeo, gConcreteMat);
    deskTop.position.set(0, 1.38, 0.15);
    cg.add(deskTop);

    const kb = new THREE.Mesh(kbGeo, gTealGlowMat);
    kb.position.set(0, 1.48, 0.42);
    cg.add(kb);

    // Dual support mast
    for (const mx of [-0.95, 0.95]) {
      const mast = new THREE.Mesh(monMastGeo, gArmorWhiteMat);
      mast.position.set(mx, 2.45, -0.35);
      cg.add(mast);
    }

    // Thick glowing armored monitor frame
    const frame = new THREE.Mesh(monFrameGeo, gSteelMat);
    frame.position.set(0, 3.45, -0.3);
    frame.rotation.x = -0.14;
    cg.add(frame);

    const edgeGlow = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(4.52, 0.12, 0.22)),
      cd.role === 'weapons' ? gOrangeTrimMat : gTealGlowMat,
    );
    edgeGlow.position.set(0, 4.74, -0.48);
    edgeGlow.rotation.x = -0.14;
    cg.add(edgeGlow);

    // Dynamic CanvasTexture screen updated live in engine.ts!
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 288;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#071318';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = cd.accent;
      ctx.lineWidth = 4;
      ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
      ctx.fillStyle = cd.accent;
      ctx.font = 'bold 28px monospace';
      ctx.fillText(cd.title, 26, 48);
      ctx.fillStyle = '#dbeafe';
      ctx.font = '18px monospace';
      ctx.fillText('LINKING LIVE TELEMETRY...', 26, 120);
    }
    const texture = new THREE.CanvasTexture(canvas);
    garageDisposables.push(texture);
    const screenMat = trackMat(
      new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide }),
    );
    const screenMesh = new THREE.Mesh(monScreenGeo, screenMat);
    screenMesh.position.set(0, 3.45, -0.2);
    screenMesh.rotation.x = -0.14;
    cg.add(screenMesh);

    // Armored power conduit running along the garage floor back toward the lift bay
    const cable = new THREE.Mesh(cableGeo, cd.role === 'weapons' ? gOrangeTrimMat : gTealGlowMat);
    cable.position.set(0, 0.08, 1.9);
    cg.add(cable);

    gGroup.add(cg);
    if (ctx) {
      garageConsoles.push({ canvas, ctx, texture, role: cd.role });
    }
  }

  // Wide low panoramic glass balustrades along the grand South battlefield overlook & East flank
  // (Low & open above so you have an unobstructed 180-degree view of the entire battlefield!)
  const glassH = 4.2;
  // South balustrade in two halves, leaving the opening onto the South ramp
  const glassSegW = (garageWidth - rampWidth) * 0.5 - 1;
  for (const side of [-1, 1]) {
    const segX = garageX + side * (rampWidth * 0.5 + glassSegW * 0.5 + 0.5);
    const southGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(glassSegW, glassH, 0.4)), gGlassMat);
    southGlass.position.set(segX, deckY + glassH * 0.5, terraceEndZ - 0.4);
    gGroup.add(southGlass);
    const southRail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(glassSegW + 1, 0.32, 0.55)), gTealGlowMat);
    southRail.position.set(segX, deckY + glassH + 0.1, terraceEndZ - 0.4);
    gGroup.add(southRail);
  }
  const westGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.4, glassH, garageDepth - 2)), gGlassMat);
  westGlass.position.set(garageX - garageWidth * 0.5 + 0.4, deckY + glassH * 0.5, garageZ);
  gGroup.add(westGlass);

  // East panoramic glass overlook
  const eastGlass = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.4, glassH, garageDepth - 2)),
    gGlassMat,
  );
  eastGlass.position.set(garageX + garageWidth * 0.5 - 0.4, deckY + glassH * 0.5, garageZ);
  gGroup.add(eastGlass);

  // Subtle steel mullions along the South panoramic overlook
  const mullionGeo = trackGeo(new THREE.BoxGeometry(0.55, glassH + 0.3, 0.7));
  for (let i = -5; i <= 5; i++) {
    if (Math.abs(i * 13.0) < rampWidth * 0.5 + 1 || Math.abs(i * 13.0) > garageWidth * 0.5 - 1) continue;
    const mullion = new THREE.Mesh(mullionGeo, gSteelMat);
    mullion.position.set(garageX + i * 13.0, deckY + glassH * 0.5, terraceEndZ - 0.4);
    gGroup.add(mullion);
  }

  // Landmark Roof Sign ("GRAND HEALING GARAGE · 5× SANCTUARY")
  const signCanvas = document.createElement('canvas');
  signCanvas.width = 1024;
  signCanvas.height = 192;
  const sCtx = signCanvas.getContext('2d');
  if (sCtx) {
    sCtx.fillStyle = '#090d12';
    sCtx.fillRect(0, 0, signCanvas.width, signCanvas.height);
    sCtx.strokeStyle = '#2dd4bf';
    sCtx.lineWidth = 8;
    sCtx.strokeRect(10, 10, signCanvas.width - 20, signCanvas.height - 20);
    sCtx.fillStyle = '#5eead4';
    sCtx.font = 'bold 64px sans-serif';
    sCtx.textAlign = 'center';
    sCtx.textBaseline = 'middle';
    sCtx.fillText('GRAND HEALING GARAGE · 5×', 512, 72);
    sCtx.fillStyle = '#ff9c3b';
    sCtx.font = 'bold 34px sans-serif';
    sCtx.fillText('FREE-DRIVE SANCTUARY · BULLETPROOF · SOUNDPROOF', 512, 140);
  }
  const signTex = new THREE.CanvasTexture(signCanvas);
  garageDisposables.push(signTex);
  const signMat = trackMat(
    new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide }),
  );
  const signMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(54, 10.2)), signMat);
  signMesh.position.set(garageX, deckY + pavHeight + 8.4, pavCenterZ + pavD * 0.5 + 7.2);
  gGroup.add(signMesh);
  const signBack = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(54, 10.2)), signMat);
  signBack.position.set(garageX, deckY + pavHeight + 8.4, pavCenterZ - pavD * 0.5 - 7.2);
  signBack.rotation.y = Math.PI;
  gGroup.add(signBack);

  group.add(gGroup);

  const dispose = () => {
    skyGeo.dispose();
    skyMat.dispose();
    lockLaserOuterGeo.dispose();
    lockLaserOuterMat.dispose();
    lockLaserCoreGeo.dispose();
    lockLaserCoreMat.dispose();
    terrainGeo.dispose();
    terrainMat.dispose();
    cliffGeoA.dispose();
    cliffGeoB.dispose();
    cliffMat.dispose();
    waterGeo.dispose();
    waterMat.dispose();
    rockGeo.dispose();
    rockMat.dispose();
    trunkGeo.dispose();
    trunkMat.dispose();
    canopyGeo.dispose();
    upperGeo.dispose();
    canopyMat.dispose();
    palmTrunkGeo.dispose();
    palmTrunkMat.dispose();
    palmCrownGeo.dispose();
    palmCrownMat.dispose();
    shrubGeo.dispose();
    shrubMat.dispose();
    grassGeo.dispose();
    grassMat.dispose();
    cactusGeo.dispose();
    cactusMat.dispose();
    agaveGeo.dispose();
    agaveMat.dispose();
    postGeo.dispose();
    postMat.dispose();
    lockPathGeo.dispose();
    lockPathMat.dispose();
    gantry.gateGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).geometry.dispose();
        const m = (obj as THREE.Mesh).material;
        if (Array.isArray(m)) m.forEach((mm) => mm.dispose());
        else m.dispose();
      }
    });
    trajGeo.dispose();
    trajMat.dispose();
    pylonGeo.dispose();
    pylonMat.dispose();
    beaconCapGeo.dispose();
    beaconCapMat.dispose();
    matPad.dispose();
    matSteelFrame.dispose();
    matRustRoof.dispose();
    matBarrier.dispose();
    stations.forEach((st) => {
      st.group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).geometry.dispose();
        }
      });
      st.beaconMat.dispose();
      st.iconHaloMat.dispose();
      (st.ring.material as THREE.Material).dispose();
      st.haloMat.dispose();
      st.shaftMat.dispose();
      st.captureRingMat.dispose();
    });
    [
      alphaBarGroup,
      bravoBarGroup,
      alphaPed.pad,
      bravoPed.pad,
      alphaFlag.group,
      bravoFlag.group,
      alphaFieldFlag.group,
      bravoFieldFlag.group,
    ].forEach((g) => {
      g.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).geometry.dispose();
        }
      });
    });
    wpPillarGeo.dispose();
    wpRingGeo.dispose();
    wpDiamondGeo.dispose();
    waypointBeacons.forEach((b) => {
      b.pillarMat.dispose();
      b.ringMat.dispose();
      b.diamondMat.dispose();
    });
    ctfDisposables.forEach((d) => d.dispose());
    garageDisposables.forEach((d) => d.dispose());
  };

  return {
    group,
    skyMesh,
    terrainMesh,
    waterMesh,
    stations,
    ctf,
    garage,
    garageVisuals: {
      lifts: garageLifts,
      consoles: garageConsoles,
    },
    nightEmissives,
    nightPointLights,
    foliageState,
    waterUniforms,
    skyUniforms,
    gateGroup: gantry.gateGroup,
    gateRing: gantry.bannerMesh,
    beacon: gantry.beacon,
    gateFlags: gantry.flags,
    trajectoryLine,
    lockPathLine,
    lockLaserBeam,
    lockLaserCore,
    waypointBeacons,
    propMeshes: {
      rockInst,
      trunkInst,
      canopyInst,
      upperInst,
      palmTrunkInst,
      palmCrownInst,
      shrubInst,
      grassInst,
      cactusInst,
      agaveInst,
      postInst,
    },
    dispose,
  };
}

/**
 * Updates the live GPU terrain mesh inside a crater footprint so rocket blasts
 * visibly carve sunken craters with scorched charcoal centers & dusty ejecta rims.
 */
export function applyCraterVisuals(
  world: WorldObjects,
  terrain: TerrainData,
  bounds: CraterBounds,
  scorchHex = 0x1e1916,
): void {
  const geo = world.terrainMesh.geometry;
  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const colAttr = geo.attributes.color as THREE.BufferAttribute;
  const { gridSize, halfSize, cellSize, heights } = terrain;
  const cScorch = new THREE.Color(scorchHex);
  const cRim = new THREE.Color(0x6e5138);
  const cTmp = new THREE.Color();
  const outerR = bounds.radius * 1.48;

  for (let gz = bounds.minGZ; gz <= bounds.maxGZ; gz++) {
    const wz = -halfSize + gz * cellSize;
    const dz = wz - bounds.cz;
    for (let gx = bounds.minGX; gx <= bounds.maxGX; gx++) {
      const wx = -halfSize + gx * cellSize;
      const dx = wx - bounds.cx;
      const dist = Math.hypot(dx, dz);
      const idx = gz * gridSize + gx;
      posAttr.setY(idx, heights[idx]);

      if (dist < outerR && !isProtectedTerrainZone(terrain, wx, wz)) {
        cTmp.setRGB(colAttr.getX(idx), colAttr.getY(idx), colAttr.getZ(idx));
        if (dist <= bounds.radius) {
          const u = dist / bounds.radius;
          const scorchAmt = (1 - u * u) * 0.82;
          cTmp.lerp(cScorch, scorchAmt);
        } else {
          const t = (dist - bounds.radius) / (outerR - bounds.radius);
          const rimAmt = Math.sin(t * Math.PI) * 0.48;
          cTmp.lerp(cRim, rimAmt);
        }
        colAttr.setXYZ(idx, cTmp.r, cTmp.g, cTmp.b);
      }
    }
  }

  posAttr.needsUpdate = true;
  colAttr.needsUpdate = true;
  geo.computeVertexNormals();

  // Re-ground all trees, palms, shrubs, grass, cacti, agaves, rocks & posts onto the deformed crater terrain!
  regroundCraterProps(world, terrain, bounds);
}

/**
 * Updates instanced world props inside a blast crater footprint so trees, rocks,
 * palms, shrubs, cacti, grass, agaves & stakes immediately settle onto the new terrain height.
 */
export function regroundCraterProps(
  world: WorldObjects,
  terrain: TerrainData,
  bounds: CraterBounds,
): void {
  const outerR = bounds.radius * 1.55 + 2.5;
  const outerSq = outerR * outerR;
  const { propMeshes } = world;
  const inBounds = (px: number, pz: number) => {
    const dx = px - bounds.cx;
    const dz = pz - bounds.cz;
    return dx * dx + dz * dz <= outerSq;
  };

  let rockDirty = false;
  for (let i = 0; i < terrain.rocks.length; i++) {
    const r = terrain.rocks[i];
    if (!inBounds(r.x, r.z)) continue;
    r.y = sampleTerrainHeight(terrain, r.x, r.z) - r.scale * 0.14;
    _pos.set(r.x, r.y, r.z);
    _euler.set(r.rotX, r.rotY, r.rotZ);
    _quat.setFromEuler(_euler);
    _scale.set(r.scale * 1.32, r.scale * 0.72, r.scale);
    _mat4.compose(_pos, _quat, _scale);
    propMeshes.rockInst.setMatrixAt(i, _mat4);
    rockDirty = true;
  }
  if (rockDirty) propMeshes.rockInst.instanceMatrix.needsUpdate = true;

  let treeDirty = false;
  for (let i = 0; i < terrain.trees.length; i++) {
    const tr = terrain.trees[i];
    if (!inBounds(tr.x, tr.z) || world.foliageState.trees[i]?.knocked) continue;
    tr.y = sampleTerrainHeight(terrain, tr.x, tr.z) - 0.18;
    _pos.set(tr.x, tr.y, tr.z);
    _euler.set(tr.rotX, tr.rotY, tr.rotZ);
    _quat.setFromEuler(_euler);
    const s = tr.y < 6.5 ? tr.scale * 0.55 : tr.scale;
    _scale.setScalar(s);
    _mat4.compose(_pos, _quat, _scale);
    propMeshes.trunkInst.setMatrixAt(i, _mat4);
    propMeshes.canopyInst.setMatrixAt(i, _mat4);
    propMeshes.upperInst.setMatrixAt(i, _mat4);
    treeDirty = true;
  }
  if (treeDirty) {
    propMeshes.trunkInst.instanceMatrix.needsUpdate = true;
    propMeshes.canopyInst.instanceMatrix.needsUpdate = true;
    propMeshes.upperInst.instanceMatrix.needsUpdate = true;
  }

  let palmDirty = false;
  for (let i = 0; i < terrain.palms.length; i++) {
    const p = terrain.palms[i];
    if (!inBounds(p.x, p.z) || world.foliageState.palms[i]?.knocked) continue;
    p.y = sampleTerrainHeight(terrain, p.x, p.z);
    _pos.set(p.x, p.y - 0.18, p.z);
    _euler.set(p.rotX, p.rotY, p.rotZ);
    _quat.setFromEuler(_euler);
    _scale.setScalar(p.scale);
    _mat4.compose(_pos, _quat, _scale);
    propMeshes.palmTrunkInst.setMatrixAt(i, _mat4);
    const crownLocal = new THREE.Vector3(0.47 * p.scale, 6.08 * p.scale, 0).applyQuaternion(_quat);
    _pos.set(p.x + crownLocal.x, p.y - 0.18 + crownLocal.y, p.z + crownLocal.z);
    _mat4.compose(_pos, _quat, _scale);
    propMeshes.palmCrownInst.setMatrixAt(i, _mat4);
    palmDirty = true;
  }
  if (palmDirty) {
    propMeshes.palmTrunkInst.instanceMatrix.needsUpdate = true;
    propMeshes.palmCrownInst.instanceMatrix.needsUpdate = true;
  }

  let shrubDirty = false;
  for (let i = 0; i < terrain.shrubs.length; i++) {
    const sh = terrain.shrubs[i];
    if (!inBounds(sh.x, sh.z) || world.foliageState.shrubs[i]?.knocked) continue;
    sh.y = sampleTerrainHeight(terrain, sh.x, sh.z);
    _pos.set(sh.x, sh.y - 0.14, sh.z);
    _euler.set(sh.rotX, sh.rotY, sh.rotZ);
    _quat.setFromEuler(_euler);
    _scale.set(sh.scale * 1.25, sh.scale * 0.68, sh.scale * 1.15);
    _mat4.compose(_pos, _quat, _scale);
    propMeshes.shrubInst.setMatrixAt(i, _mat4);
    shrubDirty = true;
  }
  if (shrubDirty) propMeshes.shrubInst.instanceMatrix.needsUpdate = true;

  let grassDirty = false;
  for (let i = 0; i < terrain.grassClumps.length; i++) {
    const gr = terrain.grassClumps[i];
    if (!inBounds(gr.x, gr.z) || world.foliageState.grass[i]?.knocked) continue;
    gr.y = sampleTerrainHeight(terrain, gr.x, gr.z);
    _pos.set(gr.x, gr.y - 0.08, gr.z);
    _euler.set(gr.rotX, gr.rotY, gr.rotZ);
    _quat.setFromEuler(_euler);
    _scale.set(gr.scale * 1.15, gr.scale * 1.32, gr.scale * 1.15);
    _mat4.compose(_pos, _quat, _scale);
    propMeshes.grassInst.setMatrixAt(i, _mat4);
    grassDirty = true;
  }
  if (grassDirty) propMeshes.grassInst.instanceMatrix.needsUpdate = true;

  let cactusDirty = false;
  for (let i = 0; i < terrain.cacti.length; i++) {
    const c = terrain.cacti[i];
    if (!inBounds(c.x, c.z) || world.foliageState.cacti[i]?.knocked) continue;
    c.y = sampleTerrainHeight(terrain, c.x, c.z) - 0.12;
    _pos.set(c.x, c.y, c.z);
    _euler.set(c.rotX, c.rotY, c.rotZ);
    _quat.setFromEuler(_euler);
    _scale.setScalar(c.scale);
    _mat4.compose(_pos, _quat, _scale);
    propMeshes.cactusInst.setMatrixAt(i, _mat4);
    cactusDirty = true;
  }
  if (cactusDirty) propMeshes.cactusInst.instanceMatrix.needsUpdate = true;

  let agaveDirty = false;
  for (let i = 0; i < terrain.agaves.length; i++) {
    const a = terrain.agaves[i];
    if (!inBounds(a.x, a.z) || world.foliageState.agaves[i]?.knocked) continue;
    a.y = sampleTerrainHeight(terrain, a.x, a.z) - 0.06;
    _pos.set(a.x, a.y, a.z);
    _euler.set(a.rotX, a.rotY, a.rotZ);
    _quat.setFromEuler(_euler);
    _scale.setScalar(a.scale);
    _mat4.compose(_pos, _quat, _scale);
    propMeshes.agaveInst.setMatrixAt(i, _mat4);
    agaveDirty = true;
  }
  if (agaveDirty) propMeshes.agaveInst.instanceMatrix.needsUpdate = true;

  let postDirty = false;
  for (let i = 0; i < terrain.posts.length; i++) {
    const p = terrain.posts[i];
    if (!inBounds(p.x, p.z)) continue;
    p.y = sampleTerrainHeight(terrain, p.x, p.z) - 0.08;
    _pos.set(p.x, p.y, p.z);
    _euler.set(0, p.rotY, 0);
    _quat.setFromEuler(_euler);
    _scale.setScalar(1);
    _mat4.compose(_pos, _quat, _scale);
    propMeshes.postInst.setMatrixAt(i, _mat4);
    postDirty = true;
  }
  if (postDirty) propMeshes.postInst.instanceMatrix.needsUpdate = true;
}

export interface FoliageKnockHit {
  x: number;
  y: number;
  z: number;
  isWood: boolean;
}

const _fallAxis = new THREE.Vector3();
const _fallQuat = new THREE.Quaternion();

/**
 * Checks every active vehicle footprint against trees, palms, cacti, shrubs, agaves & grass clumps.
 * Knocked items smoothly tip flat along the vehicle's travel direction and emit wood/leaf burst hits.
 */
export function knockDownFoliage(
  world: WorldObjects,
  terrain: TerrainData,
  vehicles: { posX: number; posY: number; posZ: number; velX: number; velZ: number; speedAbs: number; yaw: number }[],
  dt: number,
  outHits: FoliageKnockHit[],
): void {
  const { propMeshes, foliageState } = world;
  const maxAngle = 1.48;

  const triggerKnock = (
    item: FoliageFallItem,
    px: number,
    py: number,
    pz: number,
    radiusSq: number,
    isWood: boolean,
  ): boolean => {
    if (item.knocked) return false;
    for (let vIdx = 0; vIdx < vehicles.length; vIdx++) {
      const v = vehicles[vIdx];
      if (v.speedAbs < 0.8) continue;
      const dx = px - v.posX;
      const dz = pz - v.posZ;
      if (dx * dx + dz * dz < radiusSq && Math.abs(py - v.posY) < 4.5) {
        const sp = Math.hypot(v.velX, v.velZ);
        if (sp > 0.5) {
          item.dirX = v.velX / sp;
          item.dirZ = v.velZ / sp;
        } else {
          item.dirX = Math.sin(v.yaw);
          item.dirZ = Math.cos(v.yaw);
        }
        item.knocked = true;
        item.vel = Math.min(11, 3.8 + sp * 0.25);
        outHits.push({ x: px, y: py + (isWood ? 1.4 : 0.4), z: pz, isWood });
        return true;
      }
    }
    return false;
  };

  const advanceFall = (item: FoliageFallItem): boolean => {
    if (!item.knocked || item.angle >= maxAngle) return false;
    item.vel += 14.5 * dt;
    item.angle = Math.min(maxAngle, item.angle + item.vel * dt);
    return true;
  };

  // Trees
  let treeDirty = false;
  for (let i = 0; i < terrain.trees.length; i++) {
    const tr = terrain.trees[i];
    const st = foliageState.trees[i];
    if (!st) continue;
    const hit = triggerKnock(st, tr.x, tr.y, tr.z, 2.35 * 2.35, true);
    if (hit || advanceFall(st)) {
      _pos.set(tr.x, tr.y - st.angle * 0.08, tr.z);
      _euler.set(tr.rotX, tr.rotY, tr.rotZ);
      _quat.setFromEuler(_euler);
      _fallAxis.set(st.dirZ, 0, -st.dirX).normalize();
      _fallQuat.setFromAxisAngle(_fallAxis, st.angle);
      _quat.premultiply(_fallQuat);
      const s = tr.y < 6.5 ? tr.scale * 0.55 : tr.scale;
      _scale.setScalar(s);
      _mat4.compose(_pos, _quat, _scale);
      propMeshes.trunkInst.setMatrixAt(i, _mat4);
      propMeshes.canopyInst.setMatrixAt(i, _mat4);
      propMeshes.upperInst.setMatrixAt(i, _mat4);
      treeDirty = true;
    }
  }
  if (treeDirty) {
    propMeshes.trunkInst.instanceMatrix.needsUpdate = true;
    propMeshes.canopyInst.instanceMatrix.needsUpdate = true;
    propMeshes.upperInst.instanceMatrix.needsUpdate = true;
  }

  // Oasis Palms
  let palmDirty = false;
  for (let i = 0; i < terrain.palms.length; i++) {
    const p = terrain.palms[i];
    const st = foliageState.palms[i];
    if (!st) continue;
    const hit = triggerKnock(st, p.x, p.y, p.z, 2.4 * 2.4, true);
    if (hit || advanceFall(st)) {
      _pos.set(p.x, p.y - 0.18 - st.angle * 0.06, p.z);
      _euler.set(p.rotX, p.rotY, p.rotZ);
      _quat.setFromEuler(_euler);
      _fallAxis.set(st.dirZ, 0, -st.dirX).normalize();
      _fallQuat.setFromAxisAngle(_fallAxis, st.angle);
      _quat.premultiply(_fallQuat);
      _scale.setScalar(p.scale);
      _mat4.compose(_pos, _quat, _scale);
      propMeshes.palmTrunkInst.setMatrixAt(i, _mat4);
      const crownLocal = new THREE.Vector3(0.47 * p.scale, 6.08 * p.scale, 0).applyQuaternion(_quat);
      _pos.set(p.x + crownLocal.x, p.y - 0.18 - st.angle * 0.06 + crownLocal.y, p.z + crownLocal.z);
      _mat4.compose(_pos, _quat, _scale);
      propMeshes.palmCrownInst.setMatrixAt(i, _mat4);
      palmDirty = true;
    }
  }
  if (palmDirty) {
    propMeshes.palmTrunkInst.instanceMatrix.needsUpdate = true;
    propMeshes.palmCrownInst.instanceMatrix.needsUpdate = true;
  }

  // Cacti
  let cactusDirty = false;
  for (let i = 0; i < terrain.cacti.length; i++) {
    const c = terrain.cacti[i];
    const st = foliageState.cacti[i];
    if (!st) continue;
    const hit = triggerKnock(st, c.x, c.y, c.z, 2.0 * 2.0, false);
    if (hit || advanceFall(st)) {
      _pos.set(c.x, c.y, c.z);
      _euler.set(c.rotX, c.rotY, c.rotZ);
      _quat.setFromEuler(_euler);
      _fallAxis.set(st.dirZ, 0, -st.dirX).normalize();
      _fallQuat.setFromAxisAngle(_fallAxis, st.angle);
      _quat.premultiply(_fallQuat);
      _scale.setScalar(c.scale);
      _mat4.compose(_pos, _quat, _scale);
      propMeshes.cactusInst.setMatrixAt(i, _mat4);
      cactusDirty = true;
    }
  }
  if (cactusDirty) propMeshes.cactusInst.instanceMatrix.needsUpdate = true;

  // Shrubs (flatten & tilt when run over)
  let shrubDirty = false;
  for (let i = 0; i < terrain.shrubs.length; i++) {
    const sh = terrain.shrubs[i];
    const st = foliageState.shrubs[i];
    if (!st) continue;
    const hit = triggerKnock(st, sh.x, sh.y, sh.z, 2.1 * 2.1, false);
    if (hit || advanceFall(st)) {
      const f = st.angle / maxAngle;
      _pos.set(sh.x + st.dirX * f * 0.45, sh.y - 0.14 - f * 0.1, sh.z + st.dirZ * f * 0.45);
      _euler.set(sh.rotX, sh.rotY, sh.rotZ);
      _quat.setFromEuler(_euler);
      _scale.set(sh.scale * (1.25 + f * 0.35), sh.scale * Math.max(0.14, 0.68 * (1 - f * 0.78)), sh.scale * (1.15 + f * 0.35));
      _mat4.compose(_pos, _quat, _scale);
      propMeshes.shrubInst.setMatrixAt(i, _mat4);
      shrubDirty = true;
    }
  }
  if (shrubDirty) propMeshes.shrubInst.instanceMatrix.needsUpdate = true;

  // Agaves (squash flat)
  let agaveDirty = false;
  for (let i = 0; i < terrain.agaves.length; i++) {
    const a = terrain.agaves[i];
    const st = foliageState.agaves[i];
    if (!st) continue;
    const hit = triggerKnock(st, a.x, a.y, a.z, 1.9 * 1.9, false);
    if (hit || advanceFall(st)) {
      const f = st.angle / maxAngle;
      _pos.set(a.x, a.y, a.z);
      _euler.set(a.rotX, a.rotY, a.rotZ);
      _quat.setFromEuler(_euler);
      _scale.set(a.scale * (1 + f * 0.3), a.scale * Math.max(0.12, 1 - f * 0.86), a.scale * (1 + f * 0.3));
      _mat4.compose(_pos, _quat, _scale);
      propMeshes.agaveInst.setMatrixAt(i, _mat4);
      agaveDirty = true;
    }
  }
  if (agaveDirty) propMeshes.agaveInst.instanceMatrix.needsUpdate = true;

  // Grass tufts (trample flat)
  let grassDirty = false;
  for (let i = 0; i < terrain.grassClumps.length; i++) {
    const gr = terrain.grassClumps[i];
    const st = foliageState.grass[i];
    if (!st) continue;
    const hit = triggerKnock(st, gr.x, gr.y, gr.z, 1.85 * 1.85, false);
    if (hit || advanceFall(st)) {
      const f = st.angle / maxAngle;
      _pos.set(gr.x, gr.y - 0.08, gr.z);
      _euler.set(gr.rotX, gr.rotY, gr.rotZ);
      _quat.setFromEuler(_euler);
      _fallAxis.set(st.dirZ, 0, -st.dirX).normalize();
      _fallQuat.setFromAxisAngle(_fallAxis, st.angle * 0.78);
      _quat.premultiply(_fallQuat);
      _scale.set(gr.scale * 1.15, gr.scale * Math.max(0.22, 1.32 * (1 - f * 0.72)), gr.scale * 1.15);
      _mat4.compose(_pos, _quat, _scale);
      propMeshes.grassInst.setMatrixAt(i, _mat4);
      grassDirty = true;
    }
  }
  if (grassDirty) propMeshes.grassInst.instanceMatrix.needsUpdate = true;
}


export interface SolarState {
  sunDir: [number, number, number];
  topColor: number;
  midColor: number;
  botColor: number;
  fogColor: number;
  fogDensity: number;
  keyColor: number;
  keyIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  cloudCover: number;
  nightAmount: number;
  isNight: boolean;
  exposure: number;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smooth(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function lerpHex(a: number, b: number, t: number): number {
  const k = clamp01(t);
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  return (
    (Math.round(ar + (br - ar) * k) << 16) |
    (Math.round(ag + (bg - ag) * k) << 8) |
    Math.round(ab + (bb - ab) * k)
  );
}

/**
 * Pure astronomical daylight calculator mapping 0..24h solar clock + active weather
 * into Rayleigh/Mie sky colors, fog haze, sun/moon directional shadow light, and exposure.
 */
export function computeSolarState(hourRaw: number, weather: ActiveWeather): SolarState {
  const hour = ((hourRaw % 24) + 24) % 24;
  // Sunrise ~6.0, noon ~12.0, sunset ~18.0, midnight ~0.0
  const phase = ((hour - 6.0) / 24.0) * Math.PI * 2;
  const rawY = Math.sin(phase);
  const rawX = Math.cos(phase) * 0.88;
  const rawZ = 0.48 + Math.sin(phase * 0.5) * 0.22;
  const len = Math.hypot(rawX, rawY, rawZ) || 1;
  const sx = rawX / len;
  const sy = rawY / len;
  const sz = rawZ / len;

  const nightAmount = 1 - smooth(-0.22, 0.08, sy);
  const goldenAmount = Math.exp(-Math.pow((sy - 0.09) / 0.2, 2)) * (1 - nightAmount * 0.68);
  const isNight = nightAmount > 0.45;

  // Crisp sunlit desert morning/daytime restored, with deeper sculpted golden hour & starry moonlit night
  let top = lerpHex(0x235fa0, 0x2c3c6e, goldenAmount);
  top = lerpHex(top, 0x050b16, nightAmount);
  let mid = lerpHex(0x7aa3c9, 0x9b6b5d, goldenAmount);
  mid = lerpHex(mid, 0x0d1828, nightAmount);
  let bot = lerpHex(0xdfd0b4, 0xe89b62, goldenAmount);
  bot = lerpHex(bot, 0x172434, nightAmount);
  let fog = lerpHex(0xd4c3a4, 0xc98b60, goldenAmount * 0.85);
  fog = lerpHex(fog, 0x0e1624, nightAmount);

  let keyColor = lerpHex(0xfff1d6, 0xffad5a, goldenAmount);
  keyColor = lerpHex(keyColor, 0x84aee0, nightAmount);
  let keyIntensity = 2.85 + goldenAmount * -0.5;
  keyIntensity = keyIntensity * (1 - nightAmount) + 0.68 * nightAmount;

  let hemiSky = lerpHex(0x9fc2e6, 0x8fa0c4, goldenAmount);
  hemiSky = lerpHex(hemiSky, 0x203452, nightAmount);
  let hemiGround = lerpHex(0x78522f, 0x4b2e1c, goldenAmount);
  hemiGround = lerpHex(hemiGround, 0x100d0b, nightAmount);
  let hemiIntensity = 0.68 * (1 - nightAmount) + 0.25 * nightAmount;

  let fogDensity = 0.00046 + goldenAmount * 0.00016 + nightAmount * 0.00044;
  let cloudCover = 0.34 + goldenAmount * 0.14;
  let exposure = 0.94 * (1 - nightAmount) + 0.88 * nightAmount;

  // Blend active weather systems richly across both day & night
  const wp = getWeatherPalette(weather);
  if (weather !== 'clear') {
    const wMix = weather === 'rain' ? 0.78 : weather === 'snow' ? 0.72 : 0.7;
    const nightDim = 1 - nightAmount * 0.74;
    top = lerpHex(top, lerpHex(0x060b14, wp.top, nightDim), wMix);
    mid = lerpHex(mid, lerpHex(0x0d1522, wp.mid, nightDim), wMix);
    bot = lerpHex(bot, lerpHex(0x131d2b, wp.bot, nightDim), wMix);
    fog = lerpHex(fog, lerpHex(0x0a1019, wp.fog, nightDim), wMix);
    keyColor = lerpHex(keyColor, wp.sun, wMix * 0.58);
    keyIntensity *= weather === 'rain' ? 0.56 : weather === 'dust' ? 0.72 : 0.8;
    hemiSky = lerpHex(hemiSky, lerpHex(0x182534, wp.hemiSky, nightDim), wMix * 0.64);
    hemiIntensity *= weather === 'rain' ? 0.92 : weather === 'snow' ? 1.06 : 0.96;
    fogDensity = Math.max(fogDensity, wp.fogDensity);
    cloudCover = Math.max(cloudCover, wp.cloudCover);
    exposure *= weather === 'rain' ? 0.88 : weather === 'dust' ? 0.92 : 0.96;
  }

  return {
    sunDir: [sx, sy, sz],
    topColor: top,
    midColor: mid,
    botColor: bot,
    fogColor: fog,
    fogDensity,
    keyColor,
    keyIntensity,
    hemiSky,
    hemiGround,
    hemiIntensity,
    cloudCover,
    nightAmount,
    isNight,
    exposure,
  };
}

export function getWeatherPalette(weather: ActiveWeather): {
  top: number;
  mid: number;
  bot: number;
  fog: number;
  fogDensity: number;
  sun: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  cloudCover: number;
} {
  switch (weather) {
    case 'dust':
      return {
        top: 0x876a52,
        mid: 0xc99668,
        bot: 0xdfb48a,
        fog: 0xd1a478,
        fogDensity: 0.0068,
        sun: 0xffd5a2,
        sunIntensity: 1.9,
        hemiSky: 0xe6be94,
        hemiGround: 0x6b472b,
        hemiIntensity: 0.9,
        cloudCover: 0.72,
      };
    case 'rain':
      return {
        top: 0x2a3947,
        mid: 0x56697a,
        bot: 0x82919e,
        fog: 0x6a7885,
        fogDensity: 0.006,
        sun: 0xc9daeb,
        sunIntensity: 1.25,
        hemiSky: 0x99aebf,
        hemiGround: 0x3b3832,
        hemiIntensity: 0.98,
        cloudCover: 0.92,
      };
    case 'snow':
      return {
        top: 0x566d85,
        mid: 0xa2b6c7,
        bot: 0xdce6ef,
        fog: 0xcddae6,
        fogDensity: 0.0064,
        sun: 0xf2f7ff,
        sunIntensity: 1.65,
        hemiSky: 0xd9e8f5,
        hemiGround: 0x67727d,
        hemiIntensity: 1.12,
        cloudCover: 0.82,
      };
    default:
      // Crisp previous desert morning/daytime sunlight with clean blue sky & deep shadow relief
      return {
        top: 0x2662a4,
        mid: 0x8fb0cf,
        bot: 0xe3d2b6,
        fog: 0xd4c3a4,
        fogDensity: 0.00046,
        sun: 0xfff1d6,
        sunIntensity: 2.8,
        hemiSky: 0x9fc2e6,
        hemiGround: 0x78522f,
        hemiIntensity: 0.68,
        cloudCover: 0.34,
      };
  }
}

interface StationGunKit {
  gunMetal: THREE.Material;
  steel: THREE.Material;
  housing: THREE.Material;
  accent: THREE.Material;
  barrelGeo: THREE.BufferGeometry;
  shroudGeo: THREE.BufferGeometry;
  coilGeo: THREE.BufferGeometry;
  brakeGeo: THREE.BufferGeometry;
  capGeo: THREE.BufferGeometry;
  podGeo: THREE.BufferGeometry;
  podGlowGeo: THREE.BufferGeometry;
  glowGeo: THREE.BufferGeometry;
}

const gunShapeCache = new Map<string, THREE.BufferGeometry>();
function gunShape(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = gunShapeCache.get(key);
  if (!g) {
    g = make();
    gunShapeCache.set(key, g);
  }
  return g;
}

/**
 * Builds the gun for one station weapon family into `group` (barrels point along +Z) and
 * returns the muzzle distance. Autocannons keep the twin barrels; missile batteries get a
 * six-tube launcher box, rail cannons one long coil-wrapped barrel, ion projectors a pronged
 * emitter around a glowing core, flak shredders four short barrels with cooling fins, and
 * repair beacons a dish emitter.
 */
function buildStationGun(cls: StationWeaponClass, group: THREE.Group, k: StationGunKit): number {
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    group.add(m);
    return m;
  };
  switch (cls) {
    case 'missile': {
      const box = gunShape('missileBox', () => new THREE.BoxGeometry(1.18, 0.78, 1.1));
      const tube = gunShape('missileTube', () => new THREE.CylinderGeometry(0.15, 0.15, 0.16, 10).rotateX(Math.PI * 0.5));
      add(box, k.housing, 0, 0.06, 0.62);
      add(gunShape('missileRail', () => new THREE.BoxGeometry(1.3, 0.08, 1.2)), k.steel, 0, 0.5, 0.6);
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 3; col++) {
          add(tube, k.gunMetal, (col - 1) * 0.36, -0.12 + row * 0.36, 1.2);
          add(k.capGeo, k.accent, (col - 1) * 0.36, -0.12 + row * 0.36, 1.25, 1.1, 1.1, 0.3);
        }
      }
      return 1.35;
    }
    case 'rail': {
      add(k.barrelGeo, k.gunMetal, 0, 0, 1.75, 1.35, 1.35, 1.5);
      add(k.shroudGeo, k.steel, 0, 0, 0.62, 1.5, 1.5, 1.2);
      const railBar = gunShape('railBar', () => new THREE.BoxGeometry(0.07, 0.07, 3.0));
      add(railBar, k.steel, 0, 0.22, 1.85);
      add(railBar, k.steel, 0, -0.22, 1.85);
      for (const rz of [1.0, 1.55, 2.1, 2.65, 3.15]) add(k.coilGeo, k.accent, 0, 0, rz, 1.7, 1.7, 1.7);
      add(k.podGeo, k.gunMetal, 0, 0.34, 0.25, 1.4, 0.8, 1.2);
      add(k.glowGeo, k.accent, 0, 0, 3.45, 0.75, 0.75, 0.75);
      return 3.55;
    }
    case 'ion': {
      add(k.barrelGeo, k.gunMetal, 0, 0, 0.85, 1.6, 1.6, 0.55);
      const prong = gunShape('ionProng', () => new THREE.ConeGeometry(0.07, 0.95, 5).rotateX(Math.PI * 0.5));
      for (let p = 0; p < 3; p++) {
        const a = (p / 3) * Math.PI * 2;
        const m = add(prong, k.steel, Math.cos(a) * 0.3, Math.sin(a) * 0.3, 1.55);
        m.rotation.set(-Math.sin(a) * 0.25, Math.cos(a) * 0.25, 0);
      }
      add(k.glowGeo, k.accent, 0, 0, 1.6, 1.5, 1.5, 1.5);
      add(k.coilGeo, k.accent, 0, 0, 1.12, 2.4, 2.4, 2.4);
      return 1.9;
    }
    case 'flak': {
      for (const bx of [-0.19, 0.19]) {
        for (const by of [-0.16, 0.16]) {
          add(k.barrelGeo, k.gunMetal, bx, by, 0.95, 0.85, 0.85, 0.58);
          add(k.brakeGeo, k.housing, bx, by, 1.62, 0.85, 0.85, 0.9);
        }
      }
      const fin = gunShape('flakFin', () => new THREE.BoxGeometry(0.9, 0.04, 0.12));
      for (const fz of [0.45, 0.62, 0.79]) add(fin, k.steel, 0, 0, fz);
      add(k.shroudGeo, k.steel, 0, 0, 0.35, 2.4, 2.0, 0.7);
      return 1.75;
    }
    case 'repair': {
      const dish = gunShape('repairDish', () => new THREE.CylinderGeometry(0.55, 0.22, 0.22, 14).rotateX(Math.PI * 0.5));
      add(k.shroudGeo, k.steel, 0, 0, 0.45, 1.3, 1.3, 0.8);
      add(dish, k.housing, 0, 0, 0.95);
      const crossH = gunShape('repairCrossH', () => new THREE.BoxGeometry(0.42, 0.12, 0.06));
      const crossV = gunShape('repairCrossV', () => new THREE.BoxGeometry(0.12, 0.42, 0.06));
      add(crossH, k.accent, 0, 0, 1.08);
      add(crossV, k.accent, 0, 0, 1.08);
      return 1.2;
    }
    case 'autocannon':
    default: {
      for (const bx of [-0.26, 0.26]) {
        add(k.barrelGeo, k.gunMetal, bx, 0, 1.15);
        add(k.shroudGeo, k.steel, bx, 0, 0.52);
        for (const rz of [1.15, 1.55, 1.92]) add(k.coilGeo, k.accent, bx, 0, rz);
        add(k.brakeGeo, k.housing, bx, 0, 2.3);
        add(k.capGeo, k.accent, bx, 0, 2.18, 0.7, 0.7, 0.35);
      }
      add(k.podGeo, k.gunMetal, 0.62, 0.16, 0.18);
      add(k.podGlowGeo, k.accent, 0.62, 0.16, 0.57);
      return 2.48;
    }
  }
}

/**
 * Replaces a group's plain static child meshes with one merged mesh per material, cutting the
 * draw calls of each turret roughly in half. Child groups and animated parts are left alone.
 */
function mergeStaticMeshesByMaterial(group: THREE.Group): void {
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const toRemove: THREE.Mesh[] = [];
  for (const child of group.children) {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material) || mesh.children.length > 0) continue;
    mesh.updateMatrix();
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    g.applyMatrix4(mesh.matrix);
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
    }
    const mat = mesh.material as THREE.Material;
    const list = buckets.get(mat) ?? [];
    list.push(g);
    buckets.set(mat, list);
    toRemove.push(mesh);
  }
  for (const [mat, geos] of buckets) {
    if (geos.length < 2) {
      geos.forEach((g) => g.dispose());
      // keep the original single mesh as it was
      const keep = toRemove.findIndex((m) => m.material === mat);
      if (keep >= 0) toRemove.splice(keep, 1);
      continue;
    }
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!merged) {
      for (let i = toRemove.length - 1; i >= 0; i--) if (toRemove[i].material === mat) toRemove.splice(i, 1);
      continue;
    }
    group.add(new THREE.Mesh(merged, mat));
  }
  for (const m of toRemove) group.remove(m);
}
