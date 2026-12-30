import * as THREE from 'three';
import { WHEEL_SPECS, type WheelSpec } from './types';
import { createVehicleCamoTexture, type ProceduralTextures } from './textures';
import type { VehicleState } from './physics';

export interface BuggyPaintConfig {
  secondaryHex: number;
  accentHex: number;
  camoPattern: number;
}

export interface WheelRig {
  spec: WheelSpec;
  steerPivot: THREE.Group;
  wheelMesh: THREE.Group;
  armMesh: THREE.Mesh;
  shockBody: THREE.Mesh;
  shockCoil: THREE.Mesh;
}

export interface BuggyRig {
  root: THREE.Group;
  chassis: THREE.Group;
  steeringWheel: THREE.Group;
  driverGroup: THREE.Group;
  turretYawPivot: THREE.Group;
  turretPitchPivot: THREE.Group;
  gunBarrels: THREE.Group;
  muzzleFlash: THREE.Group;
  muzzleLight: THREE.PointLight | null;
  muzzlePoint: THREE.Object3D;
  rocketPodPoint: THREE.Object3D;
  gunnerGroup: THREE.Group;
  hoodMesh: THREE.Mesh;
  hoodStripe: THREE.Mesh;
  leftSidePanel: THREE.Mesh;
  rightSidePanel: THREE.Mesh;
  leftSideTrim: THREE.Mesh;
  rightSideTrim: THREE.Mesh;
  spareTire: THREE.Group;
  flagMesh: THREE.Mesh;
  liveryMat: THREE.MeshStandardMaterial;
  baseLiveryHex: number;
  tracerHex: number;
  wheels: WheelRig[];
  brakeLightMat: THREE.MeshStandardMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  dashScreenMat: THREE.MeshStandardMaterial;
  headlightBeamMat: THREE.ShaderMaterial;
  headlightBeams: THREE.Mesh[];
  contactShadow: THREE.Mesh;
  headlightSpot: THREE.SpotLight | null;
  loadingRocket: THREE.Group;
  loadingRocketGlowMat: THREE.MeshStandardMaterial;
  markerLightMat: THREE.MeshStandardMaterial;
  lockLedMat: THREE.MeshStandardMaterial;
  camoMat: THREE.MeshStandardMaterial;
  upgradeShells: {
    sides: THREE.Group;
    front: THREE.Group;
    back: THREE.Group;
    top: THREE.Group;
    gunnerCover: THREE.Group;
    gunnerDome: THREE.Group;
  };
  upgradeTiers: {
    sides: THREE.Group[];
    front: THREE.Group[];
    back: THREE.Group[];
    top: THREE.Group[];
    gunner: THREE.Group[];
  };
  powerUpgrades: {
    guns: THREE.Group[];
    multishot: THREE.Group[];
    jumpThrusters: THREE.Group[];
    thrusterFlames: THREE.Mesh[];
    shieldAura: THREE.Mesh;
    shieldLevel: number;
    wheelsLevel: number;
    jumpLevel: number;
    baseSpringHex: number;
  };
  upgradeMarkings: THREE.MeshStandardMaterial[];
  reflectiveMats: { mat: THREE.MeshStandardMaterial; intensity: number }[];
  dispose: () => void;
}

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

/**
 * Generates a realistic helical coil-over spring TubeGeometry for long-travel dampers.
 */
function createHelicalSpringGeometry(
  radius = 0.062,
  height = 0.56,
  turns = 6.5,
  wireRadius = 0.014,
): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  const steps = Math.round(turns * 10);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = t * turns * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(angle) * radius, (t - 0.5) * height, Math.sin(angle) * radius));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, steps, wireRadius, 6, false);
}

/**
 * High-detail 7-system 3D desert sand rail matching the reference image:
 * - DOM orange tubular roll cage with metallic desert wear & PMREM reflections
 * - Angled rear-mounted off-road spare tire inside cage
 * - Real helical blue coil-over springs around chrome dampers
 * - Deep-lug staggered chevron tires with dust-coated shoulders & beadlocks
 * - Rear-mounted flat-4 engine, twin carbs, dual header exhaust & stinger pipe
 * - Driver torso + orange helmet & dark visor (auto-hidden in cockpit FPV)
 */
export function buildBuggyModel(
  textures: ProceduralTextures,
  enableShadows: boolean,
  liveryHex = 0x1d6fe8,
  tracerHex = 0x38f0ff,
  enableDynamicLights = true,
  paintConfig?: BuggyPaintConfig,
): BuggyRig {
  const secondaryHex = paintConfig?.secondaryHex ?? 0x0b2859;
  const accentHex = paintConfig?.accentHex ?? tracerHex;
  const camoPattern = paintConfig?.camoPattern ?? 0;
  const camoTex = createVehicleCamoTexture(liveryHex, secondaryHex, accentHex, camoPattern, 4);

  const camoMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: camoTex,
    roughness: 0.42,
    metalness: 0.48,
  });
  const matWirePrimary = new THREE.MeshStandardMaterial({
    color: accentHex,
    roughness: 0.55,
    metalness: 0.25,
  });
  const matWireDark = new THREE.MeshStandardMaterial({
    color: 0x111418,
    roughness: 0.78,
    metalness: 0.2,
  });
  const markerLightMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 1.4,
    roughness: 0.15,
  });
  const lockLedMat = new THREE.MeshStandardMaterial({
    color: 0x44e0a0,
    emissive: 0x22c87a,
    emissiveIntensity: 1.2,
    roughness: 0.15,
  });
  const loadingRocketGlowMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: tracerHex,
    emissiveIntensity: 0.6,
    roughness: 0.25,
    metalness: 0.4,
  });
  const matTube = new THREE.MeshStandardMaterial({
    color: liveryHex,
    roughness: 0.34,
    metalness: 0.68,
  });
  const matDarkSteel = new THREE.MeshStandardMaterial({
    color: 0x1e2024,
    roughness: 0.46,
    metalness: 0.86,
  });
  const matRustIron = new THREE.MeshStandardMaterial({
    color: 0x4d3426,
    roughness: 0.84,
    metalness: 0.42,
  });
  const matJerryRed = new THREE.MeshStandardMaterial({
    color: 0x8f2419,
    roughness: 0.52,
    metalness: 0.35,
  });
  const matAlum = new THREE.MeshStandardMaterial({
    color: 0xd0d6dc,
    roughness: 0.16,
    metalness: 0.96,
  });
  const matBrass = new THREE.MeshStandardMaterial({
    color: 0xc89a3c,
    roughness: 0.28,
    metalness: 0.9,
  });
  const matExhaust = new THREE.MeshStandardMaterial({
    color: 0x6e5a49,
    roughness: 0.32,
    metalness: 0.88,
  });
  const matRubberTread = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.tireTreadMap,
    bumpMap: textures.tireTreadBump,
    bumpScale: 0.16,
    roughness: 0.94,
    metalness: 0.04,
  });
  const matRubberSide = new THREE.MeshStandardMaterial({
    color: 0x26201a,
    roughness: 0.95,
    metalness: 0.04,
  });
  const matRim = new THREE.MeshStandardMaterial({
    color: 0x2e3238,
    roughness: 0.26,
    metalness: 0.92,
  });
  const matSeat = new THREE.MeshStandardMaterial({
    color: 0x1b1918,
    roughness: 0.9,
    metalness: 0.05,
  });
  const matVisor = new THREE.MeshStandardMaterial({
    color: 0x0b0e13,
    roughness: 0.04,
    metalness: 1.0,
  });
  const matAccent = new THREE.MeshStandardMaterial({
    color: 0x35e08d,
    emissive: 0x16b064,
    emissiveIntensity: 0.85,
    roughness: 0.35,
    metalness: 0.4,
  });
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0xff2244,
    emissive: 0xaa0022,
    emissiveIntensity: 0.55,
    roughness: 0.2,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff6e8,
    emissive: 0xffe4b8,
    emissiveIntensity: 1.75,
    roughness: 0.1,
  });
  const matSpring = new THREE.MeshStandardMaterial({
    color: 0xc26e28,
    roughness: 0.28,
    metalness: 0.78,
  });

  const root = new THREE.Group();
  const chassis = new THREE.Group();
  root.add(chassis);

  function addTube(
    parent: THREE.Object3D,
    p1: [number, number, number],
    p2: [number, number, number],
    radius = 0.044,
    mat: THREE.Material = matTube,
  ): THREE.Mesh {
    const v1 = new THREE.Vector3(...p1);
    const v2 = new THREE.Vector3(...p2);
    const dist = v1.distanceTo(v2);
    const geo = new THREE.CylinderGeometry(radius, radius, dist, 10);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(v1).add(v2).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(_up, v2.clone().sub(v1).normalize());
    mesh.castShadow = enableShadows;
    parent.add(mesh);
    return mesh;
  }

  // System 1: Floor pan, skid plate, hood & side panels
  const floorPan = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.08, 2.54), matAlum);
  floorPan.position.set(0, 0, 0.1);
  floorPan.castShadow = enableShadows;
  floorPan.receiveShadow = enableShadows;
  chassis.add(floorPan);

  const skid = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.06, 0.88), matAlum);
  skid.position.set(0, 0.18, 1.5);
  skid.rotation.x = -0.45;
  chassis.add(skid);

  const hood = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.055, 0.92), camoMat);
  hood.position.set(0, 0.56, 1.08);
  hood.rotation.x = 0.25;
  hood.castShadow = enableShadows;
  chassis.add(hood);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.88), matTube);
  stripe.position.set(0, 0.566, 1.08);
  stripe.rotation.x = 0.25;
  chassis.add(stripe);

  // Side accent paint decals flanking the hood nose
  [-0.32, 0.32].forEach((hx) => {
    const slash = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.062, 0.72), markerLightMat);
    slash.position.set(hx, 0.564, 1.06);
    slash.rotation.x = 0.25;
    chassis.add(slash);
  });

  const sidePanels: THREE.Mesh[] = [];
  const sideTrims: THREE.Mesh[] = [];
  [-0.59, 0.59].forEach((sx) => {
    const side = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.44, 1.56), camoMat);
    side.position.set(sx, 0.28, 0.12);
    side.castShadow = enableShadows;
    chassis.add(side);
    sidePanels.push(side);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.09, 1.32), matTube);
    trim.position.set(sx, 0.36, 0.12);
    chassis.add(trim);
    sideTrims.push(trim);
    // Side tactical running light strip + rock underglow pod
    const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.026, 0.92), markerLightMat);
    ledStrip.position.set(sx, 0.14, 0.12);
    chassis.add(ledStrip);
    const wellGlow = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.028, 0.26), markerLightMat);
    wellGlow.position.set(sx * 0.92, 0.02, 0.92);
    chassis.add(wellGlow);
    const wellGlowRear = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.028, 0.26), markerLightMat);
    wellGlowRear.position.set(sx * 0.92, 0.02, -0.92);
    chassis.add(wellGlowRear);
    // Welded scrap armor skirt ribs & side spike studs
    for (let r = -0.45; r <= 0.65; r += 0.36) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.16, 6), matAlum);
      spike.rotation.z = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
      spike.position.set(sx + (sx > 0 ? 0.08 : -0.08), 0.24, r);
      chassis.add(spike);
    }
  });

  // Mad Max Spiked Front Ramming Plow / Cowcatcher Bumper + Coiled Winch Drum
  const ramBeam = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.18, 0.14), matDarkSteel);
  ramBeam.position.set(0, 0.28, 1.72);
  ramBeam.castShadow = enableShadows;
  chassis.add(ramBeam);
  const ramPlate = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.34, 0.06), matRustIron);
  ramPlate.position.set(0, 0.22, 1.78);
  ramPlate.rotation.x = 0.42;
  ramPlate.castShadow = enableShadows;
  chassis.add(ramPlate);
  for (let s = -0.5; s <= 0.501; s += 0.25) {
    const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.34, 5), matAlum);
    tooth.rotation.x = Math.PI / 2 - 0.18;
    tooth.position.set(s, 0.28, 1.94);
    tooth.castShadow = enableShadows;
    chassis.add(tooth);
  }
  const winchDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.44, 12), matBrass);
  winchDrum.rotation.z = Math.PI / 2;
  winchDrum.position.set(0, 0.42, 1.62);
  chassis.add(winchDrum);

  // Welded Windshield Armor Louver Bars (protects driver from shrapnel)
  for (let lx = -0.34; lx <= 0.341; lx += 0.17) {
    addTube(chassis, [lx, 0.64, 0.72], [lx * 0.96, 1.27, 0.19], 0.014, matDarkSteel);
  }

  // Tubular DOM Roll Cage (crisp reinforced wasteland sand-rail geometry)
  [-0.55, 0.55].forEach((x) => {
    addTube(chassis, [x, 0.04, -1.25], [x, 0.04, 1.35], 0.048, matDarkSteel);
    addTube(chassis, [x, 0.04, 1.35], [x * 0.72, 0.52, 1.5], 0.042);
    addTube(chassis, [x * 0.72, 0.52, 1.5], [x * 0.72, 0.64, 0.72], 0.042);
    addTube(chassis, [x * 0.72, 0.64, 0.72], [x * 0.75, 1.28, 0.18], 0.048);
    addTube(chassis, [x * 0.75, 1.28, 0.18], [x * 0.75, 1.3, -0.58], 0.048);
    addTube(chassis, [x * 0.75, 1.3, -0.58], [x * 0.85, 0.04, -0.78], 0.048);
    addTube(chassis, [x * 0.75, 1.3, -0.58], [x * 0.78, 0.44, -1.62], 0.044);
    addTube(chassis, [x, 0.04, -1.25], [x * 0.78, 0.44, -1.62], 0.044);
    addTube(chassis, [x, 0.42, -0.68], [x, 0.42, 0.72], 0.038, matDarkSteel);
    // Front fender brush guard hoops
    addTube(chassis, [x * 0.86, 0.36, 1.58], [x * 0.86, 0.62, 1.15], 0.028, matRustIron);
  });
  addTube(chassis, [-0.41, 1.28, 0.18], [0.41, 1.28, 0.18], 0.044);
  addTube(chassis, [-0.41, 1.3, -0.58], [0.41, 1.3, -0.58], 0.044);
  addTube(chassis, [-0.43, 0.44, -1.62], [0.43, 0.44, -1.62], 0.048, matDarkSteel);
  addTube(chassis, [-0.4, 0.52, 1.5], [0.4, 0.52, 1.5], 0.048, matDarkSteel);
  addTube(chassis, [-0.41, 1.28, -0.58], [0.43, 0.44, -1.62], 0.032, matRustIron);
  addTube(chassis, [0.41, 1.28, -0.58], [-0.43, 0.44, -1.62], 0.032, matRustIron);
  addTube(chassis, [-0.41, 0.64, 0.72], [0.41, 0.64, 0.72], 0.038);
  addTube(chassis, [-0.55, 0.04, -1.25], [0.55, 0.04, -1.25], 0.044);

  // Rear Bumper Cage Hoops + Heavy Rear Bash Bar
  addTube(chassis, [-0.48, 0.14, -1.32], [-0.43, 0.44, -1.62], 0.038);
  addTube(chassis, [0.48, 0.14, -1.32], [0.43, 0.44, -1.62], 0.038);
  const rearBar = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.14, 0.12), matDarkSteel);
  rearBar.position.set(0, 0.24, -1.66);
  chassis.add(rearBar);

  // Rear aerodynamic diffuser plate + 4 splitter strakes + mud flaps
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 0.46), matDarkSteel);
  diffuser.position.set(0, 0.08, -1.52);
  diffuser.rotation.x = 0.24;
  chassis.add(diffuser);
  [-0.36, -0.12, 0.12, 0.36].forEach((fx) => {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.18, 0.36), matRustIron);
    fin.position.set(fx, 0.08, -1.54);
    chassis.add(fin);
  });

  // Sculpted flared rear & front wheel arch fenders + side nerf-bar rock rails
  [-0.74, 0.74].forEach((fx) => {
    const rearFender = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 0.92), camoMat);
    rearFender.position.set(fx * 1.18, 0.72, -1.08);
    rearFender.rotation.z = fx > 0 ? -0.22 : 0.22;
    rearFender.castShadow = enableShadows;
    chassis.add(rearFender);
    const mudFlap = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.3, 0.025), matRubberSide);
    mudFlap.position.set(fx * 1.38, 0.24, -1.66);
    mudFlap.rotation.x = 0.12;
    chassis.add(mudFlap);
    const frontFender = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.68), camoMat);
    frontFender.position.set(fx * 1.05, 0.56, 1.18);
    frontFender.rotation.z = fx > 0 ? -0.2 : 0.2;
    chassis.add(frontFender);
    // Heavy side nerf-bar rail protecting doors
    addTube(chassis, [fx * 0.96, 0.12, -0.68], [fx * 0.96, 0.12, 0.88], 0.028, matAlum);
  });

  // Twin rear glowing tow shackles & central license plate reflector bar
  [-0.36, 0.36].forEach((tx) => {
    const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.016, 6, 12), matBrass);
    shackle.position.set(tx, 0.16, -1.72);
    chassis.add(shackle);
  });

  // System 2: Supercharged V8 War-Rig Engine, Blower Scoop, Twin Vertical Exhaust Stacks & Fuel Jerry Cans
  const engineBlock = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.46, 0.64), matDarkSteel);
  engineBlock.position.set(0, 0.3, -1.16);
  engineBlock.castShadow = enableShadows;
  chassis.add(engineBlock);

  const blower = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.46), matAlum);
  blower.position.set(0, 0.62, -1.16);
  blower.castShadow = enableShadows;
  chassis.add(blower);
  const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.34), matDarkSteel);
  scoop.position.set(0, 0.78, -1.04);
  chassis.add(scoop);
  [-0.09, 0.09].forEach((bx) => {
    const butterfly = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 10), matBrass);
    butterfly.rotation.x = Math.PI / 2;
    butterfly.position.set(bx, 0.78, -0.86);
    chassis.add(butterfly);
  });

  // Twin vertical Mad Max war-rig exhaust stacks angled backward
  [-0.44, 0.44].forEach((ex) => {
    addTube(chassis, [ex * 0.75, 0.3, -1.2], [ex * 1.15, 0.72, -1.32], 0.044, matExhaust);
    addTube(chassis, [ex * 1.15, 0.72, -1.32], [ex * 1.18, 1.56, -1.48], 0.046, matAlum);
    const flap = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.025, 10), matDarkSteel);
    flap.position.set(ex * 1.18, 1.58, -1.48);
    flap.rotation.x = 0.28;
    chassis.add(flap);
  });

  // Strapped Rust-Red Fuel Jerry Cans flanking the rear cage
  [-0.58, 0.58].forEach((jx) => {
    const can = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.34, 0.28), matJerryRed);
    can.position.set(jx, 0.56, -0.94);
    can.castShadow = enableShadows;
    chassis.add(can);
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.05, 0.3), matDarkSteel);
    strap.position.set(jx, 0.56, -0.94);
    chassis.add(strap);
  });

  const fuelTank = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.74, 16), matRustIron);
  fuelTank.rotation.z = Math.PI / 2;
  fuelTank.position.set(0, 0.64, -0.78);
  chassis.add(fuelTank);

  // Painted camo roof skid plate & rear deck harness wires
  const roofPlate = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.035, 0.74), camoMat);
  roofPlate.position.set(0, 1.315, -0.2);
  roofPlate.castShadow = enableShadows;
  chassis.add(roofPlate);

  // Braided hydraulic cables & insulated electrical wiring looms
  const wireCurves = [
    // Left power harness: engine bay -> cage rail -> roof light bar
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.34, 0.45, -1.08),
      new THREE.Vector3(-0.56, 0.76, -0.78),
      new THREE.Vector3(-0.48, 1.18, -0.46),
      new THREE.Vector3(-0.36, 1.34, 0.14),
    ]),
    // Right power harness: engine bay -> cage rail -> roof light bar
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.34, 0.45, -1.08),
      new THREE.Vector3(0.56, 0.78, -0.74),
      new THREE.Vector3(0.49, 1.2, -0.42),
      new THREE.Vector3(0.36, 1.34, 0.14),
    ]),
    // Front winch steel loop & headlight feed wire
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.28, 0.56, 1.46),
      new THREE.Vector3(-0.18, 0.42, 1.66),
      new THREE.Vector3(0.18, 0.42, 1.66),
      new THREE.Vector3(0.28, 0.56, 1.46),
    ]),
    // Rear hydraulic brake & fuel pressure hose over roll frame
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.26, 0.62, -0.78),
      new THREE.Vector3(-0.12, 0.88, -0.96),
      new THREE.Vector3(0.12, 0.86, -1.02),
      new THREE.Vector3(0.28, 0.58, -1.14),
    ]),
  ];
  wireCurves.forEach((curve, wi) => {
    const wireGeo = new THREE.TubeGeometry(curve, 14, wi < 2 ? 0.015 : 0.012, 6, false);
    const wireMesh = new THREE.Mesh(wireGeo, wi % 2 === 0 ? matWirePrimary : matWireDark);
    chassis.add(wireMesh);
  });

  // Extra rear LED beacon bars flanking the bash bar
  [-0.42, 0.42].forEach((tx) => {
    const tailBar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.055, 0.035), brakeLightMat);
    tailBar.position.set(tx, 0.52, -1.56);
    chassis.add(tailBar);
    const roofBeacon = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.045, 0.06), markerLightMat);
    roofBeacon.position.set(tx * 0.9, 1.36, -0.58);
    chassis.add(roofBeacon);
  });

  // Rear Whip Antennas + Glowing Red (L) / White-Cyan (R) Night Beacons + Tattered Pennant
  const whiteBeaconMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xdff6ff,
    emissiveIntensity: 3.4,
    roughness: 0.15,
  });
  const redBeaconMat = new THREE.MeshStandardMaterial({
    color: 0xff4a3a,
    emissive: 0xff2a1c,
    emissiveIntensity: 3.4,
    roughness: 0.15,
  });
  addTube(chassis, [-0.42, 1.3, -0.58], [-0.46, 2.52, -0.72], 0.014, matDarkSteel);
  const whipTipL = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), redBeaconMat);
  whipTipL.position.set(-0.46, 2.54, -0.72);
  chassis.add(whipTipL);
  addTube(chassis, [0.42, 1.3, -0.58], [0.47, 2.66, -0.72], 0.014, matDarkSteel);
  const whipTipR = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), whiteBeaconMat);
  whipTipR.position.set(0.47, 2.68, -0.72);
  chassis.add(whipTipR);
  const flag = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.28, 0.42), camoMat);
  flag.position.set(-0.46, 2.28, -0.92);
  chassis.add(flag);

  // Dual roof tactical ammo canisters & rear light bar strip
  [-0.26, 0.26].forEach((cx) => {
    const can = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.28), matRustIron);
    can.position.set(cx, 1.37, -0.44);
    chassis.add(can);
  });

  // System 3: Transaxle
  const transaxle = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.28, 0.42), matDarkSteel);
  transaxle.position.set(0, 0.18, -0.82);
  chassis.add(transaxle);

  // System 7: Cockpit Seats, Harnesses, Steering Wheel & Driver Helmet
  [-0.27, 0.27].forEach((sx) => {
    const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.46), matSeat);
    cushion.position.set(sx, 0.14, -0.1);
    chassis.add(cushion);
    const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.58, 0.1), matSeat);
    backrest.position.set(sx, 0.44, -0.34);
    backrest.rotation.x = -0.22;
    chassis.add(backrest);
    addTube(chassis, [sx - 0.1, 0.68, -0.3], [sx - 0.12, 0.22, -0.05], 0.017, matAccent);
    addTube(chassis, [sx + 0.1, 0.68, -0.3], [sx + 0.12, 0.22, -0.05], 0.017, matAccent);
  });

  // Driver inside cockpit (visible in chase/hood/orbit, hidden in cockpit FPV!)
  const driverGroup = new THREE.Group();
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.22), matDarkSteel);
  torso.position.set(0.24, 0.52, -0.16);
  torso.rotation.x = -0.15;
  driverGroup.add(torso);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.145, 16, 12), matTube);
  helmet.position.set(0.24, 0.87, -0.14);
  helmet.scale.set(0.95, 1.04, 1.12);
  driverGroup.add(helmet);
  const helmetStripe = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.26, 0.28), matDarkSteel);
  helmetStripe.position.set(0.24, 0.9, -0.13);
  driverGroup.add(helmetStripe);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.085, 0.14), matVisor);
  visor.position.set(0.24, 0.88, -0.02);
  driverGroup.add(visor);
  chassis.add(driverGroup);

  // System 8: Roof-Mounted Rotating Heavy Machine-Gun Turret, Rocket Pod & Composite Gunner
  const turretBaseRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.4, 0.042, 10, 24),
    matDarkSteel,
  );
  turretBaseRing.rotation.x = Math.PI / 2;
  turretBaseRing.position.set(0, 1.32, -0.22);
  turretBaseRing.castShadow = enableShadows;
  chassis.add(turretBaseRing);

  const turretYawPivot = new THREE.Group();
  turretYawPivot.position.set(0, 1.34, -0.22);
  chassis.add(turretYawPivot);

  // Turret armored swivel collar & angled gun shield
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.28, 0.14, 12),
    matAlum,
  );
  collar.position.set(0, 0.07, 0);
  turretYawPivot.add(collar);

  const shieldMat = new THREE.MeshStandardMaterial({
    color: liveryHex,
    roughness: 0.38,
    metalness: 0.68,
  });
  const gunShield = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.36, 0.045), shieldMat);
  gunShield.position.set(0, 0.4, 0.36);
  gunShield.rotation.x = -0.22;
  gunShield.castShadow = enableShadows;
  turretYawPivot.add(gunShield);

  const gunShieldAccent = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.06, 0.055), matDarkSteel);
  gunShieldAccent.position.set(0, 0.56, 0.32);
  gunShieldAccent.rotation.x = -0.22;
  turretYawPivot.add(gunShieldAccent);

  // Composite Gunner standing on the turret platform, turning with the gun!
  const gunnerGroup = new THREE.Group();
  gunnerGroup.position.set(0, 0.06, -0.18);
  const gTorso = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.4, 0.2), matDarkSteel);
  gTorso.position.set(0, 0.28, 0);
  gTorso.castShadow = enableShadows;
  gunnerGroup.add(gTorso);
  const gVest = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.22), matTube);
  gVest.position.set(0, 0.3, 0);
  gunnerGroup.add(gVest);
  // Arms reaching forward toward spade grips
  [-0.19, 0.19].forEach((ax) => {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.38, 8), matDarkSteel);
    arm.position.set(ax, 0.36, 0.17);
    arm.rotation.x = 1.25;
    arm.rotation.z = ax > 0 ? 0.18 : -0.18;
    gunnerGroup.add(arm);
  });
  const gHelmet = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 12), matTube);
  gHelmet.position.set(0, 0.62, 0.02);
  gHelmet.scale.set(0.95, 1.04, 1.1);
  gHelmet.castShadow = enableShadows;
  gunnerGroup.add(gHelmet);
  const gVisor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.075, 0.12), matVisor);
  gVisor.position.set(0, 0.63, 0.13);
  gunnerGroup.add(gVisor);
  // Subtle glowing tactical goggles matching tracer hue
  const matTracerGlow = new THREE.MeshBasicMaterial({ color: tracerHex });
  const gGoggle = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.032, 0.02), matTracerGlow);
  gGoggle.position.set(0, 0.635, 0.192);
  gunnerGroup.add(gGoggle);
  turretYawPivot.add(gunnerGroup);

  // Elevating twin-barrel heavy machine gun + side-mounted power rocket pod
  const turretPitchPivot = new THREE.Group();
  turretPitchPivot.position.set(0, 0.44, 0.22);
  turretYawPivot.add(turretPitchPivot);

  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 0.56), matDarkSteel);
  receiver.position.set(0, 0, 0.18);
  receiver.castShadow = enableShadows;
  turretPitchPivot.add(receiver);

  const ammoBox = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.24), matRustIron);
  ammoBox.position.set(-0.24, -0.02, 0.14);
  turretPitchPivot.add(ammoBox);
  // Visible brass ammunition belt feeding from box into receiver
  const ammoBelt = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.055, 0.09), matBrass);
  ammoBelt.position.set(-0.14, 0.03, 0.14);
  ammoBelt.rotation.z = 0.28;
  turretPitchPivot.add(ammoBelt);

  const gunBarrels = new THREE.Group();
  turretPitchPivot.add(gunBarrels);
  [-0.068, 0.068].forEach((bx) => {
    // Heavy .50 cal precision rifled barrel
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.028, 1.12, 8),
      matDarkSteel,
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(bx, 0.02, 0.86);
    barrel.castShadow = enableShadows;
    gunBarrels.add(barrel);
    // Perforated heat shroud cooling jacket
    const jacket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.044, 0.044, 0.5, 8),
      matRustIron,
    );
    jacket.rotation.x = Math.PI / 2;
    jacket.position.set(bx, 0.02, 0.58);
    gunBarrels.add(jacket);
    // Slotted heavy rifle muzzle brake
    const brake = new THREE.Mesh(
      new THREE.BoxGeometry(0.062, 0.058, 0.12),
      matAlum,
    );
    brake.position.set(bx, 0.02, 1.4);
    gunBarrels.add(brake);
  });

  // Side-mounted Armored Rocket Pod + Visible Sliding Loading Rocket + Lock Status LED
  const rocketPod = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.26, 0.62), camoMat);
  rocketPod.position.set(0.34, 0.06, 0.14);
  rocketPod.castShadow = enableShadows;
  turretPitchPivot.add(rocketPod);
  const rocketRing = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.092, 0.64, 10), matTracerGlow);
  rocketRing.rotation.x = Math.PI / 2;
  rocketRing.position.set(0.34, 0.06, 0.15);
  turretPitchPivot.add(rocketRing);
  const lockLed = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.09), lockLedMat);
  lockLed.position.set(0.34, 0.21, 0.32);
  turretPitchPivot.add(lockLed);

  // Side-mounted tactical green laser emitter module matching reference turret glow
  const laserPod = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.22, 8), matDarkSteel);
  laserPod.rotation.x = Math.PI / 2;
  laserPod.position.set(-0.18, 0.08, 0.38);
  turretPitchPivot.add(laserPod);
  const laserLensMat = new THREE.MeshBasicMaterial({ color: 0x4bff96 });
  const laserLens = new THREE.Mesh(
    new THREE.SphereGeometry(0.036, 8, 8),
    laserLensMat,
  );
  laserLens.position.set(-0.18, 0.08, 0.5);
  turretPitchPivot.add(laserLens);

  // Turret power wire loop feeding the rocket pod
  const podWire = new THREE.Mesh(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.05, 0.02, -0.05),
        new THREE.Vector3(0.18, 0.16, -0.18),
        new THREE.Vector3(0.34, 0.14, -0.12),
      ]),
      10,
      0.012,
      6,
      false,
    ),
    matWirePrimary,
  );
  turretPitchPivot.add(podWire);

  // Visible Rocket inside launcher tube (slides forward & glows during 2s lock-on!)
  const loadingRocket = new THREE.Group();
  loadingRocket.position.set(0.34, 0.06, -0.12);
  const lrBody = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.056, 0.66, 10), matAlum);
  lrBody.rotation.x = Math.PI / 2;
  loadingRocket.add(lrBody);
  const lrWarhead = new THREE.Mesh(new THREE.ConeGeometry(0.058, 0.26, 10), loadingRocketGlowMat);
  lrWarhead.rotation.x = Math.PI / 2;
  lrWarhead.position.z = 0.44;
  loadingRocket.add(lrWarhead);
  const lrCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.064, 0.08, 10), loadingRocketGlowMat);
  lrCollar.rotation.x = Math.PI / 2;
  lrCollar.position.z = -0.26;
  loadingRocket.add(lrCollar);
  for (let fi = 0; fi < 4; fi++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.14, 0.14), matDarkSteel);
    fin.rotation.z = (fi * Math.PI) / 2;
    fin.position.set(Math.sin((fi * Math.PI) / 2) * 0.06, Math.cos((fi * Math.PI) / 2) * 0.06, -0.24);
    loadingRocket.add(fin);
  }
  loadingRocket.visible = false;
  turretPitchPivot.add(loadingRocket);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.02, 1.48);
  turretPitchPivot.add(muzzlePoint);

  const rocketPodPoint = new THREE.Object3D();
  rocketPodPoint.position.set(0.34, 0.06, 0.56);
  turretPitchPivot.add(rocketPodPoint);

  // Realistic Multi-Layered Incandescent Rifle Muzzle Flash (white-hot core + crossed amber fire petals!)
  const muzzleFlash = new THREE.Group();
  muzzleFlash.position.copy(muzzlePoint.position);
  const muzzleCoreGeo = new THREE.SphereGeometry(0.14, 8, 6);
  const muzzleCoreMat = new THREE.MeshBasicMaterial({
    color: 0xfffce0,
    transparent: true,
    opacity: 0.98,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const muzzleCore = new THREE.Mesh(muzzleCoreGeo, muzzleCoreMat);
  muzzleCore.scale.set(1.0, 1.0, 1.9);
  muzzleFlash.add(muzzleCore);

  const muzzleFlashGeo = new THREE.ConeGeometry(0.2, 0.85, 6);
  muzzleFlashGeo.rotateX(Math.PI / 2);
  muzzleFlashGeo.translate(0, 0, 0.42);
  const muzzleFlashMat = new THREE.MeshBasicMaterial({
    color: 0xff9a2e,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const flameMain = new THREE.Mesh(muzzleFlashGeo, muzzleFlashMat);
  muzzleFlash.add(flameMain);

  // Side-venting muzzle brake gas jets
  [-1, 1].forEach((side) => {
    const jet = new THREE.Mesh(muzzleFlashGeo, muzzleFlashMat);
    jet.rotation.y = side * (Math.PI / 2.2);
    jet.scale.set(0.65, 0.55, 0.52);
    muzzleFlash.add(jet);
  });
  muzzleFlash.visible = false;
  turretPitchPivot.add(muzzleFlash);

  let muzzleLight: THREE.PointLight | null = null;
  if (enableShadows && enableDynamicLights) {
    muzzleLight = new THREE.PointLight(0xffb454, 0, 18, 2);
    muzzleLight.position.copy(muzzlePoint.position);
    turretPitchPivot.add(muzzleLight);
  }

  // Compact digital dash pod visible in cockpit 1st-person mode
  const dashPod = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.075, 0.06), matDarkSteel);
  dashPod.position.set(-0.27, 0.65, 0.66);
  dashPod.rotation.x = -0.32;
  chassis.add(dashPod);
  const dashScreen = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.04, 0.012), matAccent);
  dashScreen.position.set(-0.27, 0.65, 0.625);
  dashScreen.rotation.x = -0.32;
  chassis.add(dashScreen);

  // Steering Column & Wheel
  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(-0.27, 0.62, 0.46);
  steeringWheel.rotation.x = -0.35;
  chassis.add(steeringWheel);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.022, 8, 24), matRubberSide);
  steeringWheel.add(rim);
  const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, 0.02), matAlum);
  steeringWheel.add(spoke);
  const topMarker = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.052, 0.032), matTube);
  topMarker.position.set(0, 0.15, 0);
  steeringWheel.add(topMarker);

  // Roof LED Light Bar + Front Pod Spots
  const lightBarHousing = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.07, 0.08), matDarkSteel);
  lightBarHousing.position.set(0, 1.35, 0.18);
  chassis.add(lightBarHousing);
  const lightBarLens = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.04, 0.022), headlightMat);
  lightBarLens.position.set(0, 1.35, 0.225);
  chassis.add(lightBarLens);

  [-0.28, 0.28].forEach((hx) => {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, 0.09, 12), matDarkSteel);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(hx, 0.56, 1.48);
    chassis.add(pod);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.052, 12), headlightMat);
    lens.position.set(hx, 0.56, 1.528);
    chassis.add(lens);
  });

  let headlightSpot: THREE.SpotLight | null = null;
  if (enableShadows && enableDynamicLights) {
    headlightSpot = new THREE.SpotLight(0xffd896, 0, 128, Math.PI / 3.8, 0.62, 0.92);
    headlightSpot.position.set(0, 1.35, 0.35);
    headlightSpot.target.position.set(0, -0.35, 26);
    chassis.add(headlightSpot);
    chassis.add(headlightSpot.target);
  }

  // Feathered volumetric headlight light-shaft shader (smooth Fresnel edge & distance fade, zero hard polygons!)
  const headlightBeamMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uOpacity: { value: 0.0 },
      uColor: { value: new THREE.Color(0xffe9b5) },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      uniform vec3 uColor;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        // vUv.y: 1.0 at apex (headlight lens) -> 0.0 at wide far end
        float along = smoothstep(0.0, 0.82, vUv.y) * smoothstep(1.0, 0.9, vUv.y);
        float distFade = pow(clamp(vUv.y, 0.0, 1.0), 1.65);
        float edge = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 2.2);
        float alpha = along * distFade * edge * uOpacity;
        if (alpha < 0.002) discard;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });

  const headlightBeams: THREE.Mesh[] = [];
  const podBeamGeo = new THREE.ConeGeometry(2.35, 19, 28, 1, true);
  podBeamGeo.rotateX(-Math.PI / 2);
  podBeamGeo.translate(0, 0, 9.5);
  [-0.28, 0.28].forEach((hx) => {
    const beam = new THREE.Mesh(podBeamGeo, headlightBeamMat);
    beam.position.set(hx, 0.56, 1.54);
    beam.rotation.x = 0.055;
    beam.visible = false;
    chassis.add(beam);
    headlightBeams.push(beam);
  });

  // Soft ground headlight illumination pool washing ahead of the buggy on sand (visible even on SwiftShader)
  const poolGeo = new THREE.PlaneGeometry(11.5, 24);
  poolGeo.rotateX(-Math.PI / 2);
  poolGeo.translate(0, 0, 13.5);
  const poolMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    uniforms: {
      uOpacity: { value: 0.0 },
      uColor: { value: new THREE.Color(0xffe7ad) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        // After rotateX(-PI/2): z' = -y, so vUv.y=1 is near bumper (-Z) and vUv.y=0 is far ahead (+Z)
        float fwd = 1.0 - vUv.y;
        float spread = mix(0.16, 0.48, clamp(fwd, 0.0, 1.0));
        float xDist = abs(vUv.x - 0.5) / spread;
        float lateral = exp(-xDist * xDist * 2.8);
        float longitudinal = smoothstep(0.0, 0.14, fwd) * pow(max(0.0, 1.0 - fwd), 1.55);
        float alpha = lateral * longitudinal * uOpacity * 1.45;
        if (alpha < 0.002) discard;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
  const groundPool = new THREE.Mesh(poolGeo, poolMat);
  groundPool.position.set(0, -0.78, 0.5);
  groundPool.visible = false;
  groundPool.renderOrder = 2;
  chassis.add(groundPool);
  headlightBeams.push(groundPool);

  // Sculpted glowing red LED chevron ribbon taillights + rear illuminated plate panel
  const tailRibbonGeo = new THREE.BoxGeometry(0.32, 0.036, 0.042);
  const tailDropGeo = new THREE.BoxGeometry(0.038, 0.16, 0.042);
  [-1, 1].forEach((side) => {
    const topSeg = new THREE.Mesh(tailRibbonGeo, brakeLightMat);
    topSeg.position.set(side * 0.42, 0.56, -1.62);
    topSeg.rotation.z = side * 0.18;
    chassis.add(topSeg);
    const botSeg = new THREE.Mesh(tailRibbonGeo, brakeLightMat);
    botSeg.position.set(side * 0.38, 0.42, -1.65);
    botSeg.rotation.z = side * -0.22;
    chassis.add(botSeg);
    const outerSeg = new THREE.Mesh(tailDropGeo, brakeLightMat);
    outerSeg.position.set(side * 0.56, 0.49, -1.62);
    outerSeg.rotation.z = side * 0.32;
    chassis.add(outerSeg);
    const innerDot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.04), brakeLightMat);
    innerDot.position.set(side * 0.24, 0.49, -1.64);
    chassis.add(innerDot);
  });
  const plateGlow = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.13, 0.032), headlightMat);
  plateGlow.position.set(0, 0.8, -1.42);
  chassis.add(plateGlow);

  // Reusable deep-lug chevron tire builder
  function createWheelMesh(radius: number, width: number, isRear: boolean): THREE.Group {
    const g = new THREE.Group();
    // Treaded cylinder with textured tread band + matte dusty sidewalls
    const tireMats = [matRubberTread, matRubberSide, matRubberSide];
    const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 24, 1, false);
    const tire = new THREE.Mesh(tireGeo, tireMats);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = enableShadows;
    g.add(tire);

    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.025, 16),
      matRim,
    );
    hub.rotation.z = Math.PI / 2;
    g.add(hub);

    const beadOut = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.53, 0.022, 8, 20), matRim);
    beadOut.rotation.y = Math.PI / 2;
    beadOut.position.x = width * 0.51;
    g.add(beadOut);
    const beadIn = beadOut.clone();
    beadIn.position.x = -width * 0.51;
    g.add(beadIn);

    // Wheel lug nuts + aggressive Mad Max center axle spike cone
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const lug = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, width + 0.05, 6), matBrass);
      lug.rotation.z = Math.PI / 2;
      lug.position.set(0, Math.sin(a) * radius * 0.28, Math.cos(a) * radius * 0.28);
      g.add(lug);
    }
    const hubSpike = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.16, 6), matAlum);
    hubSpike.rotation.z = -Math.PI / 2;
    hubSpike.position.x = width * 0.56;
    g.add(hubSpike);
    const hubSpikeIn = hubSpike.clone();
    hubSpikeIn.rotation.z = Math.PI / 2;
    hubSpikeIn.position.x = -width * 0.56;
    g.add(hubSpikeIn);

    if (isRear) {
      // Aggressive side-biting paddle lugs protruding slightly past radius
      const paddleCount = 12;
      for (let i = 0; i < paddleCount; i++) {
        const a = (i / paddleCount) * Math.PI * 2;
        const p = new THREE.Mesh(new THREE.BoxGeometry(width * 0.92, 0.055, 0.036), matRubberSide);
        p.position.set(0, Math.sin(a) * (radius + 0.014), Math.cos(a) * (radius + 0.014));
        p.rotation.x = -a;
        g.add(p);
      }
    } else {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(radius + 0.01, 0.028, 8, 24), matRubberSide);
      rib.rotation.y = Math.PI / 2;
      g.add(rib);
    }
    return g;
  }

  // Angled Rear-Mounted Spare Tire inside roll cage (iconic reference detail!)
  const spareTire = createWheelMesh(0.41, 0.28, false);
  spareTire.position.set(0, 0.86, -0.82);
  spareTire.rotation.set(0.32, 0, Math.PI / 2);
  chassis.add(spareTire);

  // Shared helical coil-over spring geometry (scaled dynamically with shock travel!)
  const springGeo = createHelicalSpringGeometry(0.062, 0.56, 6.5, 0.014);

  // System 4 & 5: 4-Wheel Independent Trailing Arms, Chrome Dampers, Helical Blue Springs & Tires
  const wheels: WheelRig[] = WHEEL_SPECS.map((spec) => {
    const steerPivot = new THREE.Group();
    chassis.add(steerPivot);
    const wheelMesh = createWheelMesh(spec.radius, spec.width, !spec.isFront);
    steerPivot.add(wheelMesh);

    const armMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 1, 8), matDarkSteel);
    armMesh.castShadow = enableShadows;
    chassis.add(armMesh);

    const shockBody = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 8), matAlum);
    chassis.add(shockBody);

    const shockCoil = new THREE.Mesh(springGeo, matSpring);
    chassis.add(shockCoil);

    return {
      spec,
      steerPivot,
      wheelMesh,
      armMesh,
      shockBody,
      shockCoil,
    };
  });

  // Soft warm desert contact shadow beneath buggy
  const shadowGeo = new THREE.PlaneGeometry(3.9, 5.0);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.renderOrder = 1;

  // =========================================================================
  // 5-STAGE FUTURISTIC TRANSLUCENT BLACK CARBON-FIBER SEE-THROUGH BODY KIT
  // Woven smoked obsidian carbon reveals the internal chassis, roll cage & neon core!
  // Each upgrade unlocks: 1 Sides -> 2 Front -> 3 Back -> 4 Top -> 5 Gunner Cover
  // =========================================================================
  const carbonCanvas = document.createElement('canvas');
  carbonCanvas.width = 64;
  carbonCanvas.height = 64;
  const cCtx = carbonCanvas.getContext('2d');
  if (cCtx) {
    cCtx.fillStyle = '#090b0f';
    cCtx.fillRect(0, 0, 64, 64);
    for (let y = 0; y < 64; y += 8) {
      for (let x = 0; x < 64; x += 8) {
        const shift = ((x + y) / 8) % 2 === 0;
        cCtx.fillStyle = shift ? '#1c212b' : '#0f1319';
        cCtx.fillRect(x, y, 7, 7);
        cCtx.fillStyle = shift ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.28)';
        cCtx.fillRect(x + 1, y + 1, 5, 2);
      }
    }
  }
  const carbonTex = new THREE.CanvasTexture(carbonCanvas);
  carbonTex.wrapS = THREE.RepeatWrapping;
  carbonTex.wrapT = THREE.RepeatWrapping;
  carbonTex.repeat.set(6, 6);

  const matWhiteShell = new THREE.MeshPhysicalMaterial({
    color: 0x0e1218,
    map: carbonTex,
    roughness: 0.14,
    metalness: 0.58,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    transparent: true,
    opacity: 0.48,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const matWhiteTrim = new THREE.MeshStandardMaterial({
    color: 0x161b24,
    map: carbonTex,
    roughness: 0.24,
    metalness: 0.72,
    transparent: true,
    opacity: 0.78,
  });
  const matTintGlass = new THREE.MeshPhysicalMaterial({
    color: 0x040912,
    roughness: 0.04,
    metalness: 0.55,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const matShellNeon = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 3.1,
    roughness: 0.12,
    metalness: 0.1,
  });

  // STAGE 1: Smooth White Aero Side Pods, Wheel-Arch Flares & Lower Skirts
  const shellSides = new THREE.Group();
  shellSides.visible = false;
  [-1, 1].forEach((side) => {
    const pod = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.24, 1.56, 10, 18),
      matWhiteShell,
    );
    pod.rotation.x = Math.PI / 2;
    pod.scale.set(0.76, 1.0, 1.24);
    pod.position.set(side * 0.68, 0.34, 0.08);
    pod.castShadow = enableShadows;
    shellSides.add(pod);

    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 1.88), matWhiteTrim);
    skirt.position.set(side * 0.66, 0.12, 0.08);
    skirt.castShadow = enableShadows;
    shellSides.add(skirt);

    const sideGlow = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.044, 1.54), matShellNeon);
    sideGlow.position.set(side * 0.86, 0.32, 0.08);
    shellSides.add(sideGlow);

    // Extra side glass bay + lower ground-effect light strip
    const sideGlassBay = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.16, 1.04), matTintGlass);
    sideGlassBay.position.set(side * 0.855, 0.43, 0.12);
    shellSides.add(sideGlassBay);
    const sideGlassTrim = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.02, 1.12), matShellNeon);
    sideGlassTrim.position.set(side * 0.87, 0.515, 0.12);
    shellSides.add(sideGlassTrim);
    const lowerGroundGlow = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.022, 1.62), matShellNeon);
    lowerGroundGlow.position.set(side * 0.76, 0.06, 0.08);
    shellSides.add(lowerGroundGlow);

    // Swept aero fender arches over front & rear inner shoulders
    const archF = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.46, 0.22, 16, 1, false, 0, Math.PI),
      matWhiteShell,
    );
    archF.rotation.z = Math.PI / 2;
    archF.position.set(side * 0.66, 0.42, 1.08);
    shellSides.add(archF);

    const archR = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.5, 0.24, 16, 1, false, 0, Math.PI),
      matWhiteShell,
    );
    archR.rotation.z = Math.PI / 2;
    archR.position.set(side * 0.68, 0.46, -0.94);
    shellSides.add(archR);

    // Recessed aero intake scoop, chamfered bolt bosses & lower diffuser strakes
    const scoopFrame = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, 0.52), matWhiteTrim);
    scoopFrame.position.set(side * 0.84, 0.44, -0.36);
    shellSides.add(scoopFrame);
    const scoopInlet = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.34), matDarkSteel);
    scoopInlet.position.set(side * 0.89, 0.44, -0.32);
    shellSides.add(scoopInlet);
    [-0.72, -0.22, 0.28, 0.78].forEach((bz) => {
      const boltBoss = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.04, 6), matAlum);
      boltBoss.rotation.z = Math.PI / 2;
      boltBoss.position.set(side * 0.86, 0.22, bz);
      shellSides.add(boltBoss);
    });
    const strake = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 1.18), matWhiteShell);
    strake.position.set(side * 0.82, 0.08, 0.05);
    strake.rotation.z = side * 0.14;
    shellSides.add(strake);
  });
  chassis.add(shellSides);

  // STAGE 2: Smooth White Futuristic Nose Cone, Sculpted Hood Cowl & LED Visor Strip
  const shellFront = new THREE.Group();
  shellFront.visible = false;
  const noseDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.68, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.58),
    matWhiteShell,
  );
  noseDome.scale.set(1.06, 0.68, 1.72);
  noseDome.position.set(0, 0.3, 0.92);
  noseDome.castShadow = enableShadows;
  shellFront.add(noseDome);

  const frontBumperFairing = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.18, 1.02, 8, 16),
    matWhiteShell,
  );
  frontBumperFairing.rotation.z = Math.PI / 2;
  frontBumperFairing.position.set(0, 0.26, 1.76);
  frontBumperFairing.castShadow = enableShadows;
  shellFront.add(frontBumperFairing);

  const frontVisorBar = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.055, 0.14), matShellNeon);
  frontVisorBar.position.set(0, 0.46, 1.74);
  shellFront.add(frontVisorBar);

  // Sculpted center keel spine, armored front grille ducts & twin titanium tow shackles
  const keelSpine = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 1.38), matWhiteTrim);
  keelSpine.position.set(0, 0.64, 1.02);
  keelSpine.rotation.x = 0.24;
  shellFront.add(keelSpine);
  [-0.36, 0.36].forEach((gx) => {
    const duct = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.22), matDarkSteel);
    duct.position.set(gx, 0.34, 1.74);
    shellFront.add(duct);
    const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.018, 6, 12), matAlum);
    shackle.position.set(gx * 1.15, 0.21, 1.88);
    shellFront.add(shackle);
  });
  const frontAccentBar = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.034, 0.09), matShellNeon);
  frontAccentBar.position.set(0, 0.67, 1.16);
  frontAccentBar.rotation.x = 0.24;
  shellFront.add(frontAccentBar);
  // Expansive smoked glass hood insert & twin DRL brow light guides
  const frontGlassDeck = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.034, 0.84), matTintGlass);
  frontGlassDeck.position.set(0, 0.618, 1.08);
  frontGlassDeck.rotation.x = 0.24;
  shellFront.add(frontGlassDeck);
  [-0.44, 0.44].forEach((bx) => {
    const drl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.032, 0.08), matShellNeon);
    drl.position.set(bx, 0.52, 1.66);
    drl.rotation.z = bx > 0 ? 0.16 : -0.16;
    shellFront.add(drl);
  });
  chassis.add(shellFront);

  // STAGE 3: Smooth White Rear Engine Cowling, Aero Tail Wing & Full-Width LED Blade
  const shellBack = new THREE.Group();
  shellBack.visible = false;
  const rearShell = new THREE.Mesh(
    new THREE.SphereGeometry(0.74, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
    matWhiteShell,
  );
  rearShell.scale.set(1.06, 0.88, 1.48);
  rearShell.position.set(0, 0.42, -0.78);
  rearShell.castShadow = enableShadows;
  shellBack.add(rearShell);

  const rearWing = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.08, 0.42), matWhiteShell);
  rearWing.position.set(0, 1.18, -1.52);
  rearWing.rotation.x = 0.16;
  rearWing.castShadow = enableShadows;
  shellBack.add(rearWing);

  [-0.74, 0.74].forEach((wx) => {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, 0.54), matWhiteTrim);
    fin.position.set(wx, 1.06, -1.46);
    shellBack.add(fin);
  });

  const rearDiffuser = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.24, 0.42), matWhiteTrim);
  rearDiffuser.position.set(0, 0.26, -1.52);
  shellBack.add(rearDiffuser);

  const rearLedBlade = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.055, 0.08), matShellNeon);
  rearLedBlade.position.set(0, 0.74, -1.58);
  shellBack.add(rearLedBlade);

  // Dual armored exhaust shrouds, angled diffuser strakes & reinforced winglet caps
  [-0.38, 0.38].forEach((ex) => {
    const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.34, 10), matDarkSteel);
    shroud.rotation.x = Math.PI / 2;
    shroud.position.set(ex, 0.34, -1.72);
    shellBack.add(shroud);
    const trim = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.018, 6, 12), matAlum);
    trim.position.set(ex, 0.34, -1.88);
    shellBack.add(trim);
  });
  [-0.44, -0.16, 0.16, 0.44].forEach((dx) => {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.18, 0.36), matDarkSteel);
    fin.position.set(dx, 0.2, -1.62);
    shellBack.add(fin);
  });
  const spineRidge = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 1.12), matWhiteTrim);
  spineRidge.position.set(0, 1.0, -1.0);
  spineRidge.rotation.x = -0.22;
  shellBack.add(spineRidge);
  // Rear panoramic engine-bay glass louver & dual wingtip light blades
  const rearBayGlass = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.036, 0.66), matTintGlass);
  rearBayGlass.position.set(0, 0.88, -1.16);
  rearBayGlass.rotation.x = -0.38;
  shellBack.add(rearBayGlass);
  const rearWingGlow = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.028, 0.045), matShellNeon);
  rearWingGlow.position.set(0, 1.21, -1.72);
  shellBack.add(rearWingGlow);
  [-0.75, 0.75].forEach((wx) => {
    const tipGlow = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.34, 0.04), matShellNeon);
    tipGlow.position.set(wx, 1.06, -1.73);
    shellBack.add(tipGlow);
  });
  chassis.add(shellBack);

  // STAGE 4: Smooth White Enclosed Canopy Roof Shell & Panoramic Tinted Windshield
  const shellTop = new THREE.Group();
  shellTop.visible = false;
  const canopyRoof = new THREE.Mesh(
    new THREE.SphereGeometry(0.74, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.52),
    matWhiteShell,
  );
  canopyRoof.scale.set(1.04, 0.74, 1.62);
  canopyRoof.position.set(0, 0.92, -0.08);
  canopyRoof.castShadow = enableShadows;
  shellTop.add(canopyRoof);

  const glassVisor = new THREE.Mesh(
    new THREE.SphereGeometry(0.72, 22, 14, -Math.PI * 0.5, Math.PI, Math.PI * 0.16, Math.PI * 0.34),
    matTintGlass,
  );
  glassVisor.rotation.y = Math.PI / 2;
  glassVisor.scale.set(1.0, 0.78, 1.48);
  glassVisor.position.set(0, 0.88, 0.08);
  shellTop.add(glassVisor);

  const dorsalFin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.92), matWhiteShell);
  dorsalFin.position.set(0, 1.48, -0.68);
  dorsalFin.rotation.x = -0.14;
  shellTop.add(dorsalFin);

  const roofSeamGlow = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.035, 0.08), matShellNeon);
  roofSeamGlow.position.set(0, 1.38, 0.34);
  shellTop.add(roofSeamGlow);

  // Armored windshield mullions, side quarter glass, roof crossbar rack & eyebrow vents
  [-0.38, 0.38].forEach((mx) => {
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.34, 0.09), matWhiteTrim);
    mullion.position.set(mx, 1.18, 0.62);
    mullion.rotation.x = -0.58;
    shellTop.add(mullion);
  });
  [-0.68, 0.68].forEach((sx) => {
    const qGlass = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.56), matTintGlass);
    qGlass.position.set(sx, 1.12, -0.34);
    shellTop.add(qGlass);
    const eyebrow = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.24), matDarkSteel);
    eyebrow.position.set(sx * 0.55, 1.44, -0.18);
    shellTop.add(eyebrow);
  });
  [-0.35, 0.15].forEach((rz) => {
    const cross = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.04, 0.08), matAlum);
    cross.position.set(0, 1.49, rz);
    shellTop.add(cross);
  });
  // Full-length panoramic skylight glass strips & luminous roof halo corner pods
  [-0.24, 0.24].forEach((sx) => {
    const skyPanel = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.032, 0.94), matTintGlass);
    skyPanel.position.set(sx, 1.44, -0.18);
    shellTop.add(skyPanel);
    const haloRail = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.032, 1.08), matShellNeon);
    haloRail.position.set(sx * 2.15, 1.43, -0.18);
    shellTop.add(haloRail);
  });
  const dorsalGlow = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.035, 0.92), matShellNeon);
  dorsalGlow.position.set(0, 1.62, -0.68);
  dorsalGlow.rotation.x = -0.14;
  shellTop.add(dorsalGlow);
  chassis.add(shellTop);

  // STAGE 5: White Armored Gunner Ring Collar, Cheek Shields & Lower Protection Skirt
  const shellGunnerCover = new THREE.Group();
  shellGunnerCover.visible = false;
  const turretSkirt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.66, 0.72, 0.30, 24),
    matWhiteTrim,
  );
  turretSkirt.position.set(0, 0.08, -0.04);
  turretSkirt.castShadow = enableShadows;
  shellGunnerCover.add(turretSkirt);
  [-0.58, 0.58].forEach((gx) => {
    const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.42, 0.74), matWhiteShell);
    cheek.position.set(gx, 0.32, 0.04);
    cheek.rotation.z = gx > 0 ? -0.18 : 0.18;
    cheek.castShadow = enableShadows;
    shellGunnerCover.add(cheek);
    const arc = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.06, 0.76), matShellNeon);
    arc.position.set(gx * 1.07, 0.34, 0.04);
    shellGunnerCover.add(arc);
  });
  const rearRingBack = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.66, 0.36, 16, 1, true, Math.PI * 0.62, Math.PI * 0.76),
    matWhiteShell,
  );
  rearRingBack.position.set(0, 0.32, -0.06);
  shellGunnerCover.add(rearRingBack);
  const frontMantletPlate = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.32, 0.1), matWhiteShell);
  frontMantletPlate.position.set(0, 0.34, 0.46);
  frontMantletPlate.rotation.x = -0.22;
  shellGunnerCover.add(frontMantletPlate);

  // Stepped turret bustle rack, bolt-on collar rivets & chamfered gun shield ribs
  const bustleRack = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.22, 0.36), matWhiteTrim);
  bustleRack.position.set(0, 0.36, -0.62);
  shellGunnerCover.add(bustleRack);
  for (let r = 0; r < 8; r++) {
    const a = (r / 8) * Math.PI * 2;
    const rivet = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.05, 6), matAlum);
    rivet.position.set(Math.sin(a) * 0.69, 0.2, Math.cos(a) * 0.69 - 0.04);
    shellGunnerCover.add(rivet);
  }
  [-0.36, 0.36].forEach((sx) => {
    const chute = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.42), matDarkSteel);
    chute.position.set(sx * 1.48, 0.28, 0.24);
    shellGunnerCover.add(chute);
  });
  turretYawPivot.add(shellGunnerCover);

  // STAGE 6: Full Enclosed Gunner Protection Dome (snaps in automatically once all 5 white modules assemble!)
  const shellGunnerDome = new THREE.Group();
  shellGunnerDome.visible = false;
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.67, 26, 18, 0, Math.PI * 2, 0, Math.PI * 0.56),
    matWhiteShell,
  );
  dome.scale.set(1.08, 1.02, 1.28);
  dome.position.set(0, 0.2, -0.04);
  dome.castShadow = enableShadows;
  shellGunnerDome.add(dome);

  // Six-plate overlapping white armor ribs across the dome carapace (6-level armored plating!)
  for (let r = 0; r < 6; r++) {
    const ribAngle = (r / 6) * Math.PI * 2;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.09, 1.28), matWhiteTrim);
    rib.position.set(0, 0.54, -0.04);
    rib.rotation.y = ribAngle;
    rib.rotation.x = 0.22;
    shellGunnerDome.add(rib);
  }
  const domeBand = new THREE.Mesh(
    new THREE.TorusGeometry(0.69, 0.036, 10, 28),
    matShellNeon,
  );
  domeBand.rotation.x = Math.PI / 2;
  domeBand.scale.set(1.04, 1.18, 1.0);
  domeBand.position.set(0, 0.24, -0.04);
  shellGunnerDome.add(domeBand);

  const gunnerSlit = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.16, 0.34), matTintGlass);
  gunnerSlit.position.set(0, 0.46, 0.56);
  shellGunnerDome.add(gunnerSlit);

  // Top reinforced dome hatch + glowing armored status beacon
  const topHatch = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.29, 0.1, 14), matWhiteTrim);
  topHatch.position.set(0, 0.88, -0.04);
  shellGunnerDome.add(topHatch);
  const topDomeGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.06, 12), matShellNeon);
  topDomeGlow.position.set(0, 0.94, -0.04);
  shellGunnerDome.add(topDomeGlow);

  // Heavy white cannon shroud sealing the twin barrels
  const cannonShroud = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.26, 0.96), matWhiteShell);
  cannonShroud.position.set(0, 0.38, 0.92);
  cannonShroud.castShadow = enableShadows;
  shellGunnerDome.add(cannonShroud);
  const shroudGlow = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.04, 0.72), matShellNeon);
  shroudGlow.position.set(0, 0.49, 0.94);
  shellGunnerDome.add(shroudGlow);

  // Multi-tier overlapping ERA armor shingles, visor brow frame, side sensor pods & barrel cooling fins
  for (let s = 0; s < 8; s++) {
    const ang = (s / 8) * Math.PI * 2;
    if (Math.abs(Math.sin(ang)) < 0.28 && Math.cos(ang) > 0) continue; // keep visor clear
    const era = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.08), matWhiteTrim);
    era.position.set(Math.sin(ang) * 0.69, 0.34, -0.04 + Math.cos(ang) * 0.8);
    era.rotation.y = ang;
    era.rotation.x = -0.28;
    shellGunnerDome.add(era);
  }
  const visorBrow = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.07, 0.22), matWhiteTrim);
  visorBrow.position.set(0, 0.56, 0.66);
  shellGunnerDome.add(visorBrow);
  [-0.72, 0.72].forEach((px) => {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.36), matWhiteTrim);
    pod.position.set(px, 0.42, -0.14);
    shellGunnerDome.add(pod);
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), markerLightMat);
    lens.position.set(px, 0.42, 0.06);
    shellGunnerDome.add(lens);
  });
  const domeBustle = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.28, 0.42), matWhiteTrim);
  domeBustle.position.set(0, 0.44, -0.82);
  shellGunnerDome.add(domeBustle);
  [0.62, 0.88, 1.14].forEach((fz) => {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.3, 0.04), matAlum);
    fin.position.set(0, 0.38, fz);
    shellGunnerDome.add(fin);
  });
  const muzzleCollar = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.28, 0.14), matDarkSteel);
  muzzleCollar.position.set(0, 0.38, 1.42);
  shellGunnerDome.add(muzzleCollar);
  turretYawPivot.add(shellGunnerDome);

  // Helper: creates 10 distinct progressive visual upgrades on a white armor module:
  // 1 Panels, 2 Handles, 3 Wires, 4 Lights, 5 Glass Windows,
  // 6 Cooling Vents, 7 Sensor Optics, 8 Power Cells/Flanges, 9 Neon Seam Bars, 10 Apex Fins
  const makeWire = (pts: [number, number, number][], mat: THREE.Material, radius = 0.012) =>
    new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 10, radius, 5, false),
      mat,
    );

  const buildSidesTiers = (): THREE.Group[] => {
    const tiers = Array.from({ length: 10 }, () => new THREE.Group());
    [-1, 1].forEach((s) => {
      // 1: Ceramic sub-panels
      const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.62), matWhiteTrim);
      p1.position.set(s * 0.87, 0.34, 0.56);
      tiers[0].add(p1);
      const p2 = p1.clone();
      p2.position.z = -0.44;
      tiers[0].add(p2);
      // 2: Grab handles & rails
      const hRail = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.46, 6), matAlum);
      hRail.rotation.x = Math.PI / 2;
      hRail.position.set(s * 0.91, 0.46, 0.08);
      tiers[1].add(hRail);
      [-0.2, 0.2].forEach((hz) => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.025, 0.03), matDarkSteel);
        post.position.set(s * 0.87, 0.46, 0.08 + hz);
        tiers[1].add(post);
      });
      // 3: Braided hydraulic wires
      tiers[2].add(makeWire([[s * 0.84, 0.22, -0.78], [s * 0.9, 0.2, -0.1], [s * 0.88, 0.28, 0.52], [s * 0.82, 0.24, 0.95]], matWirePrimary, 0.014));
      tiers[2].add(makeWire([[s * 0.82, 0.4, -0.68], [s * 0.88, 0.38, 0.08], [s * 0.84, 0.42, 0.72]], matWireDark, 0.011));
      // 4: LED marker lights
      [-0.58, 0.08, 0.72].forEach((lz) => {
        const led = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.12), markerLightMat);
        led.position.set(s * 0.89, 0.41, lz);
        tiers[3].add(led);
      });
      // 5: Tinted armored side windows / glass slots
      const winFrame = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.58), matWhiteTrim);
      winFrame.position.set(s * 0.88, 0.38, 0.08);
      tiers[4].add(winFrame);
      const winGlass = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.1, 0.48), matTintGlass);
      winGlass.position.set(s * 0.884, 0.38, 0.08);
      tiers[4].add(winGlass);
      // 6: Slatted intake vent louvers
      for (let v = 0; v < 4; v++) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.025, 0.22), matDarkSteel);
        slat.position.set(s * 0.87, 0.24 + v * 0.05, -0.58);
        slat.rotation.x = 0.28;
        tiers[5].add(slat);
      }
      // 7: Side sensor pods & short antenna
      const sensor = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.2), matWhiteTrim);
      sensor.position.set(s * 0.9, 0.52, 0.62);
      tiers[6].add(sensor);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.032, 8), markerLightMat);
      lens.position.set(s * 0.9, 0.52, 0.725);
      tiers[6].add(lens);
      // 8: Dual external power cells & bolt flanges
      [-0.3, 0.3].forEach((cz) => {
        const cell = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.28, 8), matBrass);
        cell.rotation.x = Math.PI / 2;
        cell.position.set(s * 0.92, 0.18, cz);
        tiers[7].add(cell);
      });
      // 9: Full-length neon under-skirt light strip
      const underStrip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 1.72), matShellNeon);
      underStrip.position.set(s * 0.84, 0.09, 0.08);
      tiers[8].add(underStrip);
      // 10: Apex aero side wings & chrome blades
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.035, 1.32), matWhiteShell);
      blade.position.set(s * 0.98, 0.18, -0.1);
      blade.rotation.z = s * 0.18;
      tiers[9].add(blade);
      const trimEdge = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.045, 1.3), matShellNeon);
      trimEdge.position.set(s * 1.08, 0.2, -0.1);
      tiers[9].add(trimEdge);
    });
    tiers.forEach((t) => { t.visible = false; shellSides.add(t); });
    return tiers;
  };

  const buildFrontTiers = (): THREE.Group[] => {
    const tiers = Array.from({ length: 10 }, () => new THREE.Group());
    // 1: Nose ceramic armor plates
    [-0.28, 0.28].forEach((x) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 0.54), matWhiteTrim);
      p.position.set(x, 0.61, 1.18);
      p.rotation.x = 0.24;
      tiers[0].add(p);
    });
    // 2: Front recovery handles
    [-0.44, 0.44].forEach((x) => {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.03, 0.035), matAlum);
      bar.position.set(x, 0.46, 1.88);
      tiers[1].add(bar);
    });
    // 3: Front braided sensor wires
    [-1, 1].forEach((s) => {
      tiers[2].add(makeWire([[s * 0.42, 0.52, 0.72], [s * 0.48, 0.54, 1.24], [s * 0.34, 0.46, 1.72]], matWirePrimary, 0.013));
    });
    // 4: Dual front LED foglights
    [-0.46, 0.46].forEach((x) => {
      const light = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.055, 0.08, 10), headlightMat);
      light.rotation.x = Math.PI / 2;
      light.position.set(x, 0.34, 1.9);
      tiers[3].add(light);
    });
    // 5: Armored front glass sensor visor window
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.14, 0.08), matTintGlass);
    visor.position.set(0, 0.58, 1.56);
    visor.rotation.x = -0.35;
    tiers[4].add(visor);
    // 6: Front ram cooling vents
    for (let i = -2; i <= 2; i++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.025, 0.2), matDarkSteel);
      slat.position.set(i * 0.19, 0.65, 0.92);
      slat.rotation.x = 0.2;
      tiers[5].add(slat);
    }
    // 7: Optical LIDAR turret & laser rangefinders
    const lidar = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.12, 12), matWhiteTrim);
    lidar.position.set(0, 0.72, 1.18);
    tiers[6].add(lidar);
    const lGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.03, 12), matShellNeon);
    lGlow.position.set(0, 0.73, 1.18);
    tiers[6].add(lGlow);
    // 8: External front power capacitor bars
    [-0.58, 0.58].forEach((x) => {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.38), matBrass);
      cap.position.set(x, 0.38, 1.48);
      tiers[7].add(cap);
    });
    // 9: Full-width illuminated nose chevron bar
    const neonChev = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.05, 0.06), matShellNeon);
    neonChev.position.set(0, 0.28, 1.94);
    tiers[8].add(neonChev);
    // 10: Apex front splitter wing & twin canards
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.04, 0.38), matWhiteShell);
    splitter.position.set(0, 0.14, 1.92);
    tiers[9].add(splitter);
    [-0.74, 0.74].forEach((x) => {
      const canard = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.36), matWhiteTrim);
      canard.position.set(x, 0.26, 1.82);
      tiers[9].add(canard);
    });
    tiers.forEach((t) => { t.visible = false; shellFront.add(t); });
    return tiers;
  };

  const buildBackTiers = (): THREE.Group[] => {
    const tiers = Array.from({ length: 10 }, () => new THREE.Group());
    // 1: Rear upper deck ceramic panels
    [-0.36, 0.36].forEach((x) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 0.68), matWhiteTrim);
      p.position.set(x, 0.88, -1.16);
      p.rotation.x = -0.18;
      tiers[0].add(p);
    });
    // 2: Rear service grab handles
    [-0.48, 0.48].forEach((x) => {
      const h = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.34, 6), matAlum);
      h.rotation.z = Math.PI / 2;
      h.position.set(x, 0.88, -1.56);
      tiers[1].add(h);
    });
    // 3: Rear power conduits & wire harnesses
    [-1, 1].forEach((s) => {
      tiers[2].add(makeWire([[s * 0.38, 0.96, -0.78], [s * 0.56, 0.84, -1.24], [s * 0.58, 0.62, -1.58]], matWirePrimary, 0.013));
    });
    // 4: Rear LED matrix lights
    [-0.52, -0.26, 0.26, 0.52].forEach((x) => {
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.06), brakeLightMat);
      led.position.set(x, 0.58, -1.72);
      tiers[3].add(led);
    });
    // 5: Rear engine viewing glass window
    const rWin = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.06, 0.48), matTintGlass);
    rWin.position.set(0, 1.0, -1.04);
    rWin.rotation.x = -0.24;
    tiers[4].add(rWin);
    // 6: Rear heat-extraction louver vents
    for (let i = 0; i < 4; i++) {
      const v = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.03, 0.08), matDarkSteel);
      v.position.set(0, 0.42 + i * 0.09, -1.68);
      tiers[5].add(v);
    }
    // 7: Twin rear comm antennas & rear camera pod
    [-0.64, 0.64].forEach((x) => {
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.72, 6), matAlum);
      ant.position.set(x, 1.54, -1.48);
      tiers[6].add(ant);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), markerLightMat);
      tip.position.set(x, 1.9, -1.48);
      tiers[6].add(tip);
    });
    // 8: Twin rear plasma fuel cells
    [-0.44, 0.44].forEach((x) => {
      const cell = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.42, 10), matBrass);
      cell.rotation.x = Math.PI / 2;
      cell.position.set(x, 0.48, -1.58);
      tiers[7].add(cell);
    });
    // 9: Wing trailing-edge full neon strip
    const wGlow = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.04, 0.05), matShellNeon);
    wGlow.position.set(0, 1.21, -1.72);
    tiers[8].add(wGlow);
    // 10: Upper twin-plane GT wing & center shark fin
    const upperWing = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.06, 0.34), matWhiteShell);
    upperWing.position.set(0, 1.46, -1.56);
    upperWing.rotation.x = 0.14;
    tiers[9].add(upperWing);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.48, 0.62), matWhiteTrim);
    fin.position.set(0, 1.28, -1.44);
    tiers[9].add(fin);
    tiers.forEach((t) => { t.visible = false; shellBack.add(t); });
    return tiers;
  };

  const buildTopTiers = (): THREE.Group[] => {
    const tiers = Array.from({ length: 10 }, () => new THREE.Group());
    // 1: Roof white armor plates
    [-0.38, 0.38].forEach((x) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 0.72), matWhiteTrim);
      p.position.set(x, 1.42, -0.02);
      tiers[0].add(p);
    });
    // 2: Roof tactical carry handles / rails
    [-0.56, 0.56].forEach((x) => {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.92, 6), matAlum);
      rail.rotation.x = Math.PI / 2;
      rail.position.set(x, 1.38, -0.06);
      tiers[1].add(rail);
    });
    // 3: Canopy exterior wiring looms
    [-1, 1].forEach((s) => {
      tiers[2].add(makeWire([[s * 0.54, 1.28, 0.58], [s * 0.62, 1.42, -0.02], [s * 0.52, 1.34, -0.68]], matWirePrimary, 0.013));
    });
    // 4: Roof auxiliary spotlight pod row
    [-0.32, -0.1, 0.1, 0.32].forEach((x) => {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.1), headlightMat);
      pod.position.set(x, 1.42, 0.44);
      tiers[3].add(pod);
    });
    // 5: Panoramic tinted skylight roof window
    const skylight = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.05, 0.64), matTintGlass);
    skylight.position.set(0, 1.46, 0.08);
    tiers[4].add(skylight);
    // 6: Roof intake scoop & vent slats
    const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.48), matWhiteTrim);
    scoop.position.set(0, 1.54, -0.34);
    tiers[5].add(scoop);
    // 7: Comms dish / tactical beacon mast
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.42, 8), matAlum);
    mast.position.set(0.36, 1.66, -0.66);
    tiers[6].add(mast);
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), matWhiteShell);
    dish.position.set(0.36, 1.88, -0.66);
    dish.rotation.x = Math.PI * 0.8;
    tiers[6].add(dish);
    // 8: Twin roof battery capacitors
    [-0.5, 0.5].forEach((x) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.46), matBrass);
      b.position.set(x, 1.46, -0.36);
      tiers[7].add(b);
    });
    // 9: Full canopy rim neon halo strip
    [-1, 1].forEach((s) => {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.04, 1.18), matShellNeon);
      strip.position.set(s * 0.68, 1.24, -0.02);
      tiers[8].add(strip);
    });
    // 10: Apex swept dorsal stabilizers
    [-0.52, 0.52].forEach((x) => {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 0.86), matWhiteShell);
      fin.position.set(x, 1.56, -0.48);
      fin.rotation.x = -0.18;
      tiers[9].add(fin);
    });
    tiers.forEach((t) => { t.visible = false; shellTop.add(t); });
    return tiers;
  };

  const buildGunnerTiers = (): THREE.Group[] => {
    const tiers = Array.from({ length: 10 }, () => new THREE.Group());
    // 1: Extra turret cheek armor panels
    [-0.68, 0.68].forEach((x) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.54), matWhiteTrim);
      p.position.set(x, 0.32, 0.02);
      tiers[0].add(p);
    });
    // 2: Side entry grab handles
    [-0.62, 0.62].forEach((x) => {
      const h = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.28, 6), matAlum);
      h.position.set(x, 0.54, -0.34);
      tiers[1].add(h);
    });
    // 3: Turret braided power feeds
    [-1, 1].forEach((s) => {
      tiers[2].add(makeWire([[s * 0.5, 0.16, -0.48], [s * 0.66, 0.36, -0.22], [s * 0.56, 0.44, 0.28]], matWirePrimary, 0.014));
    });
    // 4: Corner turret LED beacons
    [-0.52, 0.52].forEach((x) => {
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.1), markerLightMat);
      led.position.set(x, 0.52, 0.44);
      tiers[3].add(led);
    });
    // 5: Armored turret viewport glass panes
    [-0.64, 0.64].forEach((x) => {
      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.34), matTintGlass);
      glass.position.set(x, 0.44, 0.18);
      tiers[4].add(glass);
    });
    // 6: Heat vent slats along rear ring
    for (let i = -1; i <= 1; i++) {
      const v = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.12), matDarkSteel);
      v.position.set(i * 0.24, 0.22, -0.68);
      tiers[5].add(v);
    }
    // 7: Twin optics & radar sensor mast
    const radar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.26, 8), matAlum);
    radar.position.set(-0.42, 0.68, -0.28);
    tiers[6].add(radar);
    const optic = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), markerLightMat);
    optic.position.set(-0.42, 0.82, -0.28);
    tiers[6].add(optic);
    // 8: External turret capacitors
    [-0.72, 0.72].forEach((x) => {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.28, 8), matBrass);
      cap.position.set(x, 0.26, -0.24);
      tiers[7].add(cap);
    });
    // 9: Full turret skirt glowing halo
    const ringGlow = new THREE.Mesh(new THREE.TorusGeometry(0.73, 0.028, 8, 28), matShellNeon);
    ringGlow.rotation.x = Math.PI / 2;
    ringGlow.position.set(0, 0.1, -0.04);
    tiers[8].add(ringGlow);
    // 10: Apex gunner crown fins
    [-0.58, 0.58].forEach((x) => {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.44), matWhiteShell);
      fin.position.set(x, 0.66, -0.28);
      fin.rotation.x = -0.32;
      tiers[9].add(fin);
    });
    tiers.forEach((t) => { t.visible = false; shellGunnerCover.add(t); });
    return tiers;
  };

  const upgradeTiers = {
    sides: buildSidesTiers(),
    front: buildFrontTiers(),
    back: buildBackTiers(),
    top: buildTopTiers(),
    gunner: buildGunnerTiers(),
  };

  const upgradeShells = {
    sides: shellSides,
    front: shellFront,
    back: shellBack,
    top: shellTop,
    gunnerCover: shellGunnerCover,
    gunnerDome: shellGunnerDome,
  };

  // =========================================================================
  // 4 NEW POWER STATION VISUAL UPGRADES (separate from white armor shell)
  // =========================================================================
  const matGunNeon = new THREE.MeshStandardMaterial({
    color: 0xff3d71,
    emissive: 0xff2965,
    emissiveIntensity: 2.0,
    roughness: 0.2,
    metalness: 0.5,
  });
  const matMultiNeon = new THREE.MeshStandardMaterial({
    color: 0xd946ef,
    emissive: 0xee46ff,
    emissiveIntensity: 2.2,
    roughness: 0.18,
    metalness: 0.4,
  });
  const matJumpNeon = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x29cfff,
    emissiveIntensity: 2.6,
    roughness: 0.16,
    metalness: 0.25,
  });
  const matThrusterFlame = new THREE.MeshBasicMaterial({
    color: 0x67e8f9,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // Extra Guns (5 progressive mount groups for gunsLevel 1..10)
  const gunGroups: THREE.Group[] = Array.from({ length: 5 }, () => new THREE.Group());
  // Tier 1: Twin front-fender autocannons
  [-0.92, 0.92].forEach((gx) => {
    const mount = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.42), matDarkSteel);
    mount.position.set(gx, 0.42, 0.98);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.044, 1.15, 8), matDarkSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(gx, 0.44, 1.56);
    const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.048, 0.14, 8), matBrass);
    muzzle.rotation.x = Math.PI / 2;
    muzzle.position.set(gx, 0.44, 2.12);
    gunGroups[0].add(mount, barrel, muzzle);
  });
  // Tier 2: Twin heavy hood .50 cal repeaters
  [-0.36, 0.36].forEach((gx) => {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.46), matGunNeon);
    box.position.set(gx, 0.62, 0.82);
    const brl = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.05, 1.28, 8), matDarkSteel);
    brl.rotation.x = Math.PI / 2;
    brl.position.set(gx, 0.64, 1.54);
    gunGroups[1].add(box, brl);
  });
  // Tier 3: Side-pod elevated mini-gatling barrels
  [-1.08, 1.08].forEach((gx) => {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.56, 10), matDarkSteel);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(gx, 0.68, 0.35);
    const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.12, 10), matGunNeon);
    shroud.rotation.x = Math.PI / 2;
    shroud.position.set(gx, 0.68, 0.66);
    [-0.04, 0.04].forEach((oy) => {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.08, 6), matAlum);
      b.rotation.x = Math.PI / 2;
      b.position.set(gx, 0.68 + oy, 1.02);
      gunGroups[2].add(b);
    });
    gunGroups[2].add(pod, shroud);
  });
  // Tier 4: Heavy turret-side calibre cannons (attached to chassis shoulders)
  [-0.78, 0.78].forEach((gx) => {
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.24, 10), matBrass);
    drum.rotation.z = Math.PI / 2;
    drum.position.set(gx, 1.05, 0.18);
    const hBrl = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.06, 1.48, 8), matDarkSteel);
    hBrl.rotation.x = Math.PI / 2;
    hBrl.position.set(gx, 1.12, 0.92);
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.06, 0.16, 8), matGunNeon);
    tip.rotation.x = Math.PI / 2;
    tip.position.set(gx, 1.12, 1.66);
    gunGroups[3].add(drum, hBrl, tip);
  });
  // Tier 5: Dual rear-facing armored defense cannons + glowing heat rails
  [-0.64, 0.64].forEach((gx) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.85), matGunNeon);
    rail.position.set(gx, 0.96, -0.78);
    const rBrl = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.048, 0.95, 8), matDarkSteel);
    rBrl.rotation.x = Math.PI / 2;
    rBrl.position.set(gx, 0.98, -1.32);
    gunGroups[4].add(rail, rBrl);
  });
  gunGroups.forEach((g) => { g.visible = false; chassis.add(g); });

  // Multishot Salvo Splitter Rails on Turret Pitch Pivot (5 progressive tiers)
  const multishotGroups: THREE.Group[] = Array.from({ length: 5 }, () => new THREE.Group());
  [-0.28, 0.28].forEach((mx) => {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.72), matMultiNeon);
    fin.position.set(mx, 0.06, 0.92);
    multishotGroups[0].add(fin);
    const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.036, 0.82, 8), matDarkSteel);
    fork.rotation.x = Math.PI / 2;
    fork.position.set(mx * 1.45, 0.04, 1.15);
    multishotGroups[1].add(fork);
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.022, 6, 12), matMultiNeon);
    coil.position.set(mx * 1.45, 0.04, 1.38);
    multishotGroups[2].add(coil);
  });
  [-0.5, 0.5].forEach((mx) => {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.62), matDarkSteel);
    pod.position.set(mx, 0.2, 0.86);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.44), matMultiNeon);
    glow.position.set(mx, 0.28, 0.9);
    multishotGroups[3].add(pod, glow);
  });
  const splitterArc = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.032, 8, 20, Math.PI), matMultiNeon);
  splitterArc.position.set(0, 0.08, 1.38);
  multishotGroups[4].add(splitterArc);
  multishotGroups.forEach((g) => { g.visible = false; turretPitchPivot.add(g); });

  // Vertical Jump Thrusters (5 progressive tiers + dynamic exhaust flame cones)
  const jumpThrusterGroups: THREE.Group[] = Array.from({ length: 5 }, () => new THREE.Group());
  const thrusterFlames: THREE.Mesh[] = [];
  const addThruster = (grp: THREE.Group, tx: number, ty: number, tz: number, r = 0.14, h = 0.28, tiltX = 0.22) => {
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.72, r, h, 10), matDarkSteel);
    nozzle.position.set(tx, ty, tz);
    nozzle.rotation.x = tiltX;
    const core = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.68, r * 0.68, 0.06, 10), matJumpNeon);
    core.position.set(tx, ty - h * 0.45, tz - Math.sin(tiltX) * h * 0.35);
    core.rotation.x = tiltX;
    const flame = new THREE.Mesh(new THREE.ConeGeometry(r * 0.82, 0.95, 10), matThrusterFlame);
    flame.rotation.x = Math.PI + tiltX;
    flame.position.set(tx, ty - h * 0.48 - 0.42, tz - Math.sin(tiltX) * 0.2);
    flame.visible = false;
    grp.add(nozzle, core, flame);
    thrusterFlames.push(flame);
  };
  [-0.58, 0.58].forEach((tx) => addThruster(jumpThrusterGroups[0], tx, 0.24, -1.28, 0.14, 0.28, 0.18));
  [-0.95, 0.95].forEach((tx) => addThruster(jumpThrusterGroups[1], tx, 0.2, -0.35, 0.12, 0.24, 0.08));
  [-0.86, 0.86].forEach((tx) => addThruster(jumpThrusterGroups[2], tx, 0.26, 0.85, 0.11, 0.22, -0.1));
  addThruster(jumpThrusterGroups[3], 0, 0.24, -1.42, 0.18, 0.34, 0.28);
  [-0.45, 0.45].forEach((tx) => {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.46), matJumpNeon);
    fin.position.set(tx, 0.62, -1.28);
    fin.rotation.x = 0.35;
    jumpThrusterGroups[4].add(fin);
  });
  jumpThrusterGroups.forEach((g) => { g.visible = false; chassis.add(g); });

  // Pulsing royal-blue energy shield ring around the vehicle chassis (Shield Array station)
  const matShieldAura = new THREE.MeshBasicMaterial({
    color: 0x60a5fa,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const shieldAura = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.14, 10, 32), matShieldAura);
  shieldAura.rotation.x = Math.PI / 2;
  shieldAura.position.y = 0.68;
  shieldAura.visible = false;
  chassis.add(shieldAura);

  const baseSpringHex = matSpring.color.getHex();
  const powerUpgrades = {
    guns: gunGroups,
    multishot: multishotGroups,
    jumpThrusters: jumpThrusterGroups,
    thrusterFlames,
    shieldAura,
    shieldLevel: 0,
    wheelsLevel: 0,
    jumpLevel: 0,
    baseSpringHex,
  };

  // === TOUGHER ARMORED EXTERIOR + OBSIDIAN BLACK GLASS PANELS + MICRO NEON LIGHTS ===
  const matObsidianGlass = new THREE.MeshStandardMaterial({
    color: 0x05070c,
    metalness: 0.96,
    roughness: 0.04,
  });
  const matMicroNeon = new THREE.MeshStandardMaterial({
    color: tracerHex,
    emissive: tracerHex,
    emissiveIntensity: 2.3,
    roughness: 0.12,
  });
  const matMicroNeonAlt = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: accentHex,
    emissiveIntensity: 1.95,
    roughness: 0.1,
  });
  const armorGroup = new THREE.Group();
  chassis.add(armorGroup);

  // Heavy front armored bash-bar, lower bull-plate & twin forward ram tusks
  const bashPlate = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.18, 0.18), matDarkSteel);
  bashPlate.position.set(0, 0.22, 1.62);
  bashPlate.rotation.x = -0.28;
  bashPlate.castShadow = enableShadows;
  armorGroup.add(bashPlate);
  const splitterLip = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.045, 0.24), matObsidianGlass);
  splitterLip.position.set(0, 0.11, 1.68);
  armorGroup.add(splitterLip);
  const frontNeonBrow = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.018, 0.022), matMicroNeon);
  frontNeonBrow.position.set(0, 0.135, 1.79);
  armorGroup.add(frontNeonBrow);
  [-0.46, 0.46].forEach((tx) => {
    const tusk = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.3), matDarkSteel);
    tusk.position.set(tx, 0.28, 1.72);
    tusk.rotation.x = -0.34;
    tusk.castShadow = enableShadows;
    armorGroup.add(tusk);
    const tuskTip = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.018, 0.14), matMicroNeonAlt);
    tuskTip.position.set(tx, 0.39, 1.77);
    tuskTip.rotation.x = -0.34;
    armorGroup.add(tuskTip);
  });

  // Hood stealth obsidian black glass louver deck + V micro neon seams
  const hoodGlassMain = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.026, 0.72), matObsidianGlass);
  hoodGlassMain.position.set(0, 0.602, 1.07);
  hoodGlassMain.rotation.x = 0.25;
  armorGroup.add(hoodGlassMain);
  [-0.19, 0.19].forEach((hx) => {
    const hoodNeonV = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.032, 0.66), matMicroNeon);
    hoodNeonV.position.set(hx, 0.606, 1.06);
    hoodNeonV.rotation.x = 0.25;
    hoodNeonV.rotation.y = hx > 0 ? 0.14 : -0.14;
    armorGroup.add(hoodNeonV);
  });
  [-0.36, 0.36].forEach((hx) => {
    const cheekGlass = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.028, 0.54), matObsidianGlass);
    cheekGlass.position.set(hx, 0.594, 1.12);
    cheekGlass.rotation.x = 0.25;
    cheekGlass.rotation.z = hx > 0 ? -0.16 : 0.16;
    armorGroup.add(cheekGlass);
  });

  // Wide bolted side armor skirts, obsidian door glass inserts, canopy quarter-glass & micro neon strips
  [-1, 1].forEach((side) => {
    const sx = side * 0.645;
    const armorSkirt = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.15, 1.62), matDarkSteel);
    armorSkirt.position.set(side * 0.65, 0.1, 0.1);
    armorSkirt.castShadow = enableShadows;
    armorGroup.add(armorSkirt);

    const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.24, 1.18), matObsidianGlass);
    doorGlass.position.set(sx, 0.3, 0.12);
    armorGroup.add(doorGlass);

    const doorGlassUpper = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.14, 0.94), matObsidianGlass);
    doorGlassUpper.position.set(side * 0.638, 0.45, 0.06);
    doorGlassUpper.rotation.z = side * 0.18;
    armorGroup.add(doorGlassUpper);

    // Side canopy black quarter-glass panels
    const quarterGlass = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.32, 0.54), matObsidianGlass);
    quarterGlass.position.set(side * 0.54, 0.98, -0.34);
    quarterGlass.rotation.z = side * 0.22;
    armorGroup.add(quarterGlass);

    // Crisp micro neon side skirt strip + upper crease strip
    const skirtNeon = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.016, 1.46), matMicroNeon);
    skirtNeon.position.set(side * 0.7, 0.105, 0.1);
    armorGroup.add(skirtNeon);
    const doorNeonTop = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.014, 1.08), matMicroNeonAlt);
    doorNeonTop.position.set(side * 0.662, 0.425, 0.12);
    armorGroup.add(doorNeonTop);

    // Tiny bolt-node micro neon diodes spaced along door armor
    for (let bz = -0.38; bz <= 0.62; bz += 0.33) {
      const diode = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.032), matMicroNeon);
      diode.position.set(side * 0.664, 0.2, bz);
      armorGroup.add(diode);
    }

    // Chunky armored fender flares over front & rear arches with micro neon arch bars
    const frontFlare = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.065, 0.74), matDarkSteel);
    frontFlare.position.set(side * 0.81, 0.605, 1.18);
    frontFlare.rotation.z = side * -0.22;
    frontFlare.castShadow = enableShadows;
    armorGroup.add(frontFlare);
    const frontFlareGlass = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.024, 0.56), matObsidianGlass);
    frontFlareGlass.position.set(side * 0.82, 0.635, 1.18);
    frontFlareGlass.rotation.z = side * -0.22;
    armorGroup.add(frontFlareGlass);
    const frontFlareNeon = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.014, 0.62), matMicroNeon);
    frontFlareNeon.position.set(side * 0.945, 0.585, 1.18);
    armorGroup.add(frontFlareNeon);

    const rearFlare = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.075, 0.98), matDarkSteel);
    rearFlare.position.set(side * 0.91, 0.765, -1.08);
    rearFlare.rotation.z = side * -0.24;
    rearFlare.castShadow = enableShadows;
    armorGroup.add(rearFlare);
    const rearFlareGlass = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.026, 0.76), matObsidianGlass);
    rearFlareGlass.position.set(side * 0.92, 0.802, -1.08);
    rearFlareGlass.rotation.z = side * -0.24;
    armorGroup.add(rearFlareGlass);
    const rearFlareNeon = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.015, 0.84), matMicroNeon);
    rearFlareNeon.position.set(side * 1.07, 0.745, -1.08);
    armorGroup.add(rearFlareNeon);
  });

  // Armored roof visor cowl, twin obsidian black skylight glass slats & roof micro neon bar
  const roofVisor = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.06, 0.2), matDarkSteel);
  roofVisor.position.set(0, 1.345, 0.22);
  roofVisor.rotation.x = 0.24;
  roofVisor.castShadow = enableShadows;
  armorGroup.add(roofVisor);
  const roofNeonBar = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.016, 0.022), matMicroNeon);
  roofNeonBar.position.set(0, 1.352, 0.322);
  armorGroup.add(roofNeonBar);
  [-0.22, 0.22].forEach((rx) => {
    const skyGlass = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.024, 0.62), matObsidianGlass);
    skyGlass.position.set(rx, 1.34, -0.22);
    armorGroup.add(skyGlass);
    const skyNeon = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.028, 0.54), matMicroNeonAlt);
    skyNeon.position.set(rx * 1.65, 1.342, -0.22);
    armorGroup.add(skyNeon);
  });

  // Angled rear engine-bay black glass hatch, reinforced rear diffuser & twin armored tail-fin blades
  const rearHatchGlass = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.028, 0.52), matObsidianGlass);
  rearHatchGlass.position.set(0, 0.94, -1.34);
  rearHatchGlass.rotation.x = -0.44;
  armorGroup.add(rearHatchGlass);
  const armorRearDiffuser = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.16, 0.18), matDarkSteel);
  armorRearDiffuser.position.set(0, 0.14, -1.72);
  armorRearDiffuser.castShadow = enableShadows;
  armorGroup.add(armorRearDiffuser);
  for (let fx = -0.42; fx <= 0.42; fx += 0.21) {
    const strake = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.18, 0.22), matObsidianGlass);
    strake.position.set(fx, 0.12, -1.76);
    armorGroup.add(strake);
  }
  const rearNeonLine = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.016, 0.02), matMicroNeon);
  rearNeonLine.position.set(0, 0.23, -1.81);
  armorGroup.add(rearNeonLine);
  [-0.56, 0.56].forEach((tx) => {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.58, 0.34), matObsidianGlass);
    fin.position.set(tx, 1.18, -1.52);
    fin.rotation.x = -0.32;
    fin.castShadow = enableShadows;
    armorGroup.add(fin);
    const finTrim = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.52, 0.018), matMicroNeon);
    finTrim.position.set(tx, 1.18, -1.69);
    finTrim.rotation.x = -0.32;
    armorGroup.add(finTrim);
  });

  // === UPGRADE LEVEL COLOR MARKINGS (6 glowing rank pips on flanks, hood & rear) ===
  const UPGRADE_MARK_COLORS = [0x26dcff, 0x33f585, 0xffc733, 0xff7a18, 0xd947f2, 0xffffff];
  const upgradeMarkings: THREE.MeshStandardMaterial[] = UPGRADE_MARK_COLORS.map(
    (col) =>
      new THREE.MeshStandardMaterial({
        color: 0x1e242c,
        emissive: col,
        emissiveIntensity: 0.0,
        roughness: 0.22,
        metalness: 0.3,
      }),
  );
  const rankGroup = new THREE.Group();
  chassis.add(rankGroup);
  for (let i = 0; i < 6; i++) {
    const mat = upgradeMarkings[i];
    const zOff = -0.35 + i * 0.19;
    // Left & right flank angled rank hash stripes
    [-1, 1].forEach((side) => {
      const pip = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.11, 0.12), mat);
      pip.position.set(side * 0.676, 0.34, zOff);
      pip.rotation.x = 0.22;
      rankGroup.add(pip);
    });
    // Hood center-flank rank bar
    const hoodPip = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.022, 0.045), mat);
    hoodPip.position.set(-0.325 + i * 0.13, 0.628, 1.38);
    hoodPip.rotation.x = 0.25;
    rankGroup.add(hoodPip);
    // Rear tail rank bar
    const rearPip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.036, 0.03), mat);
    rearPip.position.set(-0.375 + i * 0.15, 0.56, -1.78);
    rankGroup.add(rearPip);
  }

  const dispose = () => {
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).geometry.dispose();
      }
    });
    springGeo.dispose();
    podBeamGeo.dispose();
    poolGeo.dispose();
    poolMat.dispose();
    shadowGeo.dispose();
    shadowMat.dispose();
    headlightBeamMat.dispose();
    muzzleFlashGeo.dispose();
    muzzleFlashMat.dispose();
    muzzleCoreGeo.dispose();
    muzzleCoreMat.dispose();
    matTracerGlow.dispose();
    shieldMat.dispose();
    camoTex.dispose();
    [
      matTube,
      camoMat,
      matWirePrimary,
      matWireDark,
      markerLightMat,
      lockLedMat,
      loadingRocketGlowMat,
      matDarkSteel,
      matRustIron,
      matJerryRed,
      matAlum,
      matBrass,
      matExhaust,
      matRubberTread,
      matRubberSide,
      matRim,
      matSeat,
      matVisor,
      matAccent,
      brakeLightMat,
      headlightMat,
      matSpring,
      whiteBeaconMat,
      redBeaconMat,
      laserLensMat,
      matWhiteShell,
      matWhiteTrim,
      matTintGlass,
      matShellNeon,
      matGunNeon,
      matMultiNeon,
      matJumpNeon,
      matThrusterFlame,
      matShieldAura,
      matObsidianGlass,
      matMicroNeon,
      matMicroNeonAlt,
      ...upgradeMarkings,
    ].forEach((m) => m.dispose());
  };

  const reflectiveMats: { mat: THREE.MeshStandardMaterial; intensity: number }[] = [
    { mat: matAlum, intensity: 1.85 },
    { mat: matBrass, intensity: 1.55 },
    { mat: matVisor, intensity: 2.1 },
    { mat: matExhaust, intensity: 1.35 },
    { mat: matRim, intensity: 1.3 },
    { mat: matTube, intensity: 1.15 },
    { mat: matDarkSteel, intensity: 1.05 },
    { mat: matSpring, intensity: 1.1 },
    { mat: matWhiteShell, intensity: 1.5 },
    { mat: matTintGlass, intensity: 2.0 },
    { mat: matObsidianGlass, intensity: 2.35 },
  ];

  return {
    root,
    chassis,
    steeringWheel,
    driverGroup,
    turretYawPivot,
    turretPitchPivot,
    gunBarrels,
    muzzleFlash,
    muzzleLight,
    muzzlePoint,
    rocketPodPoint,
    gunnerGroup,
    hoodMesh: hood,
    hoodStripe: stripe,
    leftSidePanel: sidePanels[0],
    rightSidePanel: sidePanels[1],
    leftSideTrim: sideTrims[0],
    rightSideTrim: sideTrims[1],
    spareTire,
    flagMesh: flag,
    liveryMat: matTube,
    baseLiveryHex: liveryHex,
    tracerHex,
    wheels,
    brakeLightMat,
    headlightMat,
    dashScreenMat: matAccent,
    headlightBeamMat,
    headlightBeams,
    contactShadow,
    headlightSpot,
    loadingRocket,
    loadingRocketGlowMat,
    markerLightMat,
    lockLedMat,
    camoMat,
    upgradeShells,
    upgradeTiers,
    powerUpgrades,
    upgradeMarkings,
    reflectiveMats,
    dispose,
  };
}

export interface BuggyModuleVisualLevels {
  sides: number;
  front: number;
  back: number;
  top: number;
  gunner: number;
}

/**
 * Reveals the progressive 6-stage smooth glossy-white futuristic armor kit on a buggy:
 * 1: Aero sides, 2: Nose/front, 3: Rear shell/wing, 4: Canopy top, 5: Gunner ring/shields,
 * 6: Full gunner protection dome (snaps in automatically once all 5 white modules assemble!).
 * Each of the 5 white modules independently reveals up to 10 visual detail tiers.
 */
export function applyBuggyUpgradeVisuals(
  rig: BuggyRig,
  upgradeLevel: number,
  moduleLevels?: BuggyModuleVisualLevels,
): void {
  const lv = Math.max(0, Math.min(6, Math.floor(upgradeLevel)));
  const showSides = lv >= 1 || (moduleLevels?.sides ?? 0) > 0;
  const showFront = lv >= 2 || (moduleLevels?.front ?? 0) > 0;
  const showBack = lv >= 3 || (moduleLevels?.back ?? 0) > 0;
  const showTop = lv >= 4 || (moduleLevels?.top ?? 0) > 0;
  const showGunnerRing = lv >= 5 || (moduleLevels?.gunner ?? 0) > 0;
  const showDome = lv >= 6;

  rig.upgradeShells.sides.visible = showSides;
  rig.upgradeShells.front.visible = showFront;
  rig.upgradeShells.back.visible = showBack;
  rig.upgradeShells.top.visible = showTop;
  rig.upgradeShells.gunnerCover.visible = showGunnerRing;
  rig.upgradeShells.gunnerDome.visible = showDome;
  // Hide exposed gunner figure once the 6th full white protection dome snaps in
  rig.gunnerGroup.visible = !showDome;

  // Toggle 10 visual detail tiers (panels, handles, wires, lights, glass, vents, sensors, cells, neon, fins)
  const applyTiers = (tiers: THREE.Group[], level: number) => {
    const clamped = Math.max(0, Math.min(10, Math.floor(level)));
    for (let i = 0; i < tiers.length; i++) {
      tiers[i].visible = clamped >= i + 1;
    }
  };
  applyTiers(rig.upgradeTiers.sides, moduleLevels?.sides ?? (lv >= 1 ? lv : 0));
  applyTiers(rig.upgradeTiers.front, moduleLevels?.front ?? (lv >= 2 ? lv : 0));
  applyTiers(rig.upgradeTiers.back, moduleLevels?.back ?? (lv >= 3 ? lv : 0));
  applyTiers(rig.upgradeTiers.top, moduleLevels?.top ?? (lv >= 4 ? lv : 0));
  applyTiers(rig.upgradeTiers.gunner, moduleLevels?.gunner ?? (lv >= 5 ? lv : 0));

  // Light up hull color-coded upgrade rank markings (cyan -> green -> gold -> orange -> magenta -> white)
  const UPGRADE_MARK_COLORS = [0x26dcff, 0x33f585, 0xffc733, 0xff7a18, 0xd947f2, 0xffffff];
  for (let i = 0; i < rig.upgradeMarkings.length; i++) {
    const m = rig.upgradeMarkings[i];
    if (lv >= i + 1) {
      m.color.setHex(UPGRADE_MARK_COLORS[i]);
      m.emissiveIntensity = 2.8 + (i === 5 ? 0.8 : 0);
    } else {
      m.color.setHex(0x1b2028);
      m.emissiveIntensity = 0.0;
    }
  }
}

export interface BuggyPowerVisualLevels {
  gunsLevel: number;
  wheelsLevel: number;
  multishotLevel: number;
  jumpLevel: number;
  shieldLevel?: number;
}

const _tmpSpringColor = new THREE.Color();
const _tealSpringColor = new THREE.Color(0x00f0cf);

/**
 * Updates visual weapon mounts, oversized high-grip tires/shocks, multishot splitter rails,
 * glowing jump thruster nozzles, and energy shield ring independently from the white armor shell.
 */
export function applyBuggyPowerVisuals(rig: BuggyRig, levels: BuggyPowerVisualLevels): void {
  const gl = Math.max(0, Math.min(10, Math.floor(levels.gunsLevel)));
  const wl = Math.max(0, Math.min(10, Math.floor(levels.wheelsLevel)));
  const ml = Math.max(0, Math.min(10, Math.floor(levels.multishotLevel)));
  const jl = Math.max(0, Math.min(10, Math.floor(levels.jumpLevel)));
  const sl = Math.max(0, Math.min(10, Math.floor(levels.shieldLevel ?? 0)));

  const pu = rig.powerUpgrades;
  pu.wheelsLevel = wl;
  pu.jumpLevel = jl;
  pu.shieldLevel = sl;
  pu.shieldAura.visible = sl > 0;

  for (let i = 0; i < pu.guns.length; i++) {
    pu.guns[i].visible = gl >= i * 2 + 1;
  }
  for (let i = 0; i < pu.multishot.length; i++) {
    pu.multishot[i].visible = ml >= i * 2 + 1;
  }
  for (let i = 0; i < pu.jumpThrusters.length; i++) {
    pu.jumpThrusters[i].visible = jl >= i * 2 + 1;
  }

  // Scale tires wider (local X) and slightly taller (local Y/Z) with upgraded wheel system
  const widthScale = 1 + wl * 0.026;
  const radiusScale = 1 + wl * 0.014;
  for (let i = 0; i < rig.wheels.length; i++) {
    rig.wheels[i].wheelMesh.scale.set(widthScale, radiusScale, radiusScale);
    const mat = rig.wheels[i].shockCoil.material as THREE.MeshStandardMaterial;
    _tmpSpringColor.setHex(pu.baseSpringHex).lerp(_tealSpringColor, wl / 10);
    mat.color.copy(_tmpSpringColor);
  }
}

/**
 * Binds a live CubeCamera environment map to every metallic & painted buggy surface
 * so chrome shocks, skidplate, exhaust headers, visor, rims, and roll cage reflect
 * the actual sky, clouds, cliffs, dunes, and oasis water.
 */
export function applyBuggyEnvMap(rig: BuggyRig, envMap: THREE.Texture): void {
  for (let i = 0; i < rig.reflectiveMats.length; i++) {
    const entry = rig.reflectiveMats[i];
    entry.mat.envMap = envMap;
    entry.mat.envMapIntensity = entry.intensity;
    entry.mat.needsUpdate = true;
  }
}

export function syncBuggyVisuals(
  rig: BuggyRig,
  state: VehicleState,
  braking: boolean,
  rainy: boolean,
  hideDriver = false,
  lightsOn = false,
  nightAmount = 0,
): void {
  rig.root.position.set(state.posX, state.posY, state.posZ);
  rig.root.rotation.order = 'YXZ';
  rig.root.rotation.y = state.yaw;
  rig.root.rotation.x = state.pitch;
  rig.root.rotation.z = state.roll;

  rig.driverGroup.visible = !hideDriver;
  rig.steeringWheel.rotation.z = -state.steer * 2.25;

  const activeLights = lightsOn || rainy;
  const tailBase = nightAmount > 0.15 ? 3.2 : 1.15;
  rig.brakeLightMat.emissiveIntensity = braking ? 5.2 : tailBase;
  rig.headlightMat.emissiveIntensity = activeLights
    ? 5.6 + nightAmount * 2.2
    : 1.6;
  rig.dashScreenMat.emissiveIntensity = nightAmount > 0.15 ? 2.8 : 1.0;
  rig.markerLightMat.emissiveIntensity = activeLights
    ? 3.8 + nightAmount * 2.4
    : 1.4;

  const beamOpacity = activeLights
    ? Math.min(0.42, 0.11 + nightAmount * 0.28 + (rainy ? 0.05 : 0))
    : 0;
  rig.headlightBeamMat.uniforms.uOpacity.value = beamOpacity;
  for (let i = 0; i < rig.headlightBeams.length; i++) {
    const mesh = rig.headlightBeams[i];
    mesh.visible = beamOpacity > 0.015;
    const mat = mesh.material as THREE.ShaderMaterial;
    if (mat !== rig.headlightBeamMat && mat.uniforms?.uOpacity) {
      mat.uniforms.uOpacity.value = beamOpacity * 1.15;
    }
  }

  if (rig.headlightSpot) {
    rig.headlightSpot.intensity = activeLights ? 46 + nightAmount * 98 : 0;
  }

  // Ground contact shadow stays flush below vehicle even while flipping/jumping
  const groundY = state.posY - 1.0 - state.airHeight;
  rig.contactShadow.position.set(state.posX, groundY + 0.06, state.posZ);
  rig.contactShadow.rotation.y = state.yaw;
  const shadowScale = 1 + Math.min(0.65, state.airHeight * 0.08);
  rig.contactShadow.scale.set(shadowScale, 1, shadowScale);
  (rig.contactShadow.material as THREE.MeshBasicMaterial).opacity = Math.max(
    0.05,
    0.46 - state.airHeight * 0.075,
  );

  for (let i = 0; i < rig.wheels.length; i++) {
    const wr = rig.wheels[i];
    const ws = state.wheels[i];
    wr.steerPivot.position.set(wr.spec.x, ws.localY, wr.spec.z);
    wr.steerPivot.rotation.y = wr.spec.isFront ? state.steer : 0;
    wr.wheelMesh.rotation.x = state.wheelSpin;

    // Articulating trailing arm from chassis base to wheel hub
    _v1.set(wr.spec.armBase[0], wr.spec.armBase[1], wr.spec.armBase[2]);
    _v2.set(wr.spec.x * 0.86, ws.localY, wr.spec.z);
    const armLen = _v1.distanceTo(_v2);
    wr.armMesh.scale.set(1, Math.max(0.05, armLen), 1);
    wr.armMesh.position.copy(_v1).add(_v2).multiplyScalar(0.5);
    _dir.copy(_v2).sub(_v1).normalize();
    wr.armMesh.quaternion.setFromUnitVectors(_up, _dir);

    // Articulating chrome damper & helical blue coil-over spring
    _v1.set(wr.spec.shockTop[0], wr.spec.shockTop[1], wr.spec.shockTop[2]);
    _v2.set(wr.spec.x * 0.88, ws.localY + 0.08, wr.spec.z);
    const shockLen = _v1.distanceTo(_v2);
    wr.shockBody.scale.set(1, Math.max(0.05, shockLen), 1);
    wr.shockBody.position.copy(_v1).add(_v2).multiplyScalar(0.5);
    _dir.copy(_v2).sub(_v1).normalize();
    wr.shockBody.quaternion.setFromUnitVectors(_up, _dir);

    const coilThick = 1 + rig.powerUpgrades.wheelsLevel * 0.035;
    wr.shockCoil.scale.set(coilThick, Math.max(0.42, Math.min(1.35, shockLen * 0.88)), coilThick);
    wr.shockCoil.position.copy(_v1).lerp(_v2, 0.56);
    wr.shockCoil.quaternion.copy(wr.shockBody.quaternion);
  }

  // Flare sky-blue plasma jump thruster cones while soaring or launching upward
  const pu = rig.powerUpgrades;
  const flare = pu.jumpLevel > 0 && (state.airborne || state.velY > 3.2);
  const flareScale = flare ? 0.85 + Math.min(1.15, Math.max(0, state.velY * 0.045) + pu.jumpLevel * 0.09) : 0;
  for (let i = 0; i < pu.thrusterFlames.length; i++) {
    const f = pu.thrusterFlames[i];
    const parentVis = f.parent?.visible ?? false;
    f.visible = flare && parentVis;
    if (f.visible) {
      f.scale.set(1, flareScale * (0.85 + 0.25 * Math.sin(state.elapsed * 42 + i)), 1);
    }
  }

  // Gentle pulse on energy shield ring when active
  if (pu.shieldLevel > 0) {
    pu.shieldAura.visible = true;
    const sp = 0.96 + Math.sin(state.elapsed * 5.2) * 0.04;
    pu.shieldAura.scale.set(sp, sp, 1 + pu.shieldLevel * 0.08);
    (pu.shieldAura.material as THREE.MeshBasicMaterial).opacity =
      0.16 + pu.shieldLevel * 0.025 + Math.sin(state.elapsed * 6.5) * 0.05;
  } else {
    pu.shieldAura.visible = false;
  }
}
