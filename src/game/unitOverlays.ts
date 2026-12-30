import * as THREE from 'three';
import { computeUpgradeBars } from './battleMath';
import type { CombatUnit } from './combat';
import type { TeamId } from './types';

/**
 * Tiny colour-coded holographic upgrade tags beside every buggy, plus the lockdown dome.
 *
 * Each tag is one sprite with a small canvas texture: the frame is cyan for friends and red for
 * enemies, five bars show upgrade groups (guns, armour, mobility, blast, tech), and the header
 * shows the buggy's Power rating. The texture is redrawn only when the numbers change, at most
 * four times a second, so the cost is a few small texture uploads.
 */

const TAG_W = 192;
const TAG_H = 104;

export const UPGRADE_BAR_COLORS = {
  guns: '#ff6b3d',
  armor: '#4da3ff',
  mobility: '#5ef29e',
  blast: '#ffc233',
  tech: '#c77dff',
} as const;

const BAR_LABELS: Array<[keyof typeof UPGRADE_BAR_COLORS, string]> = [
  ['guns', 'GUN'],
  ['armor', 'ARM'],
  ['mobility', 'MOB'],
  ['blast', 'BLS'],
  ['tech', 'TEC'],
];

interface Tag {
  sprite: THREE.Sprite;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  material: THREE.SpriteMaterial;
  hash: string;
  redrawTimer: number;
  dome: THREE.Mesh;
}

export class UnitOverlays {
  private readonly group = new THREE.Group();
  private readonly tags = new Map<number, Tag>();
  private readonly domeGeo = new THREE.IcosahedronGeometry(3.6, 1);
  private readonly domeMat = new THREE.MeshBasicMaterial({
    color: 0xffb020,
    wireframe: true,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  });
  private time = 0;
  public enabled = true;
  /** hidden in free drive, where there are no upgrades to show */
  public driveHidden = false;

  constructor(scene: THREE.Scene) {
    this.group.renderOrder = 6;
    scene.add(this.group);
  }

  private createTag(id: number): Tag {
    const canvas = document.createElement('canvas');
    canvas.width = TAG_W;
    canvas.height = TAG_H;
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    const material = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      opacity: 0.92,
    });
    const sprite = new THREE.Sprite(material);
    sprite.center.set(0, 0.5);
    sprite.visible = false;
    this.group.add(sprite);
    const dome = new THREE.Mesh(this.domeGeo, this.domeMat);
    dome.visible = false;
    this.group.add(dome);
    const tag: Tag = { sprite, canvas, ctx, texture, material, hash: '', redrawTimer: 0, dome };
    this.tags.set(id, tag);
    return tag;
  }

  private draw(tag: Tag, u: CombatUnit, friendly: boolean): void {
    const { ctx } = tag;
    const frame = friendly ? '#38f0ff' : '#ff3b47';
    ctx.clearRect(0, 0, TAG_W, TAG_H);
    // translucent holographic panel
    ctx.fillStyle = friendly ? 'rgba(6, 34, 44, 0.72)' : 'rgba(44, 8, 12, 0.72)';
    ctx.fillRect(2, 2, TAG_W - 4, TAG_H - 4);
    ctx.strokeStyle = frame;
    ctx.lineWidth = 3;
    ctx.strokeRect(2.5, 2.5, TAG_W - 5, TAG_H - 5);
    // corner ticks
    ctx.fillStyle = frame;
    ctx.fillRect(0, 0, 14, 4);
    ctx.fillRect(0, 0, 4, 14);
    ctx.fillRect(TAG_W - 14, TAG_H - 4, 14, 4);
    ctx.fillRect(TAG_W - 4, TAG_H - 14, 4, 14);

    ctx.font = 'bold 17px monospace';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#f4fbff';
    ctx.fillText(u.profile.name.toUpperCase().slice(0, 8), 10, 8);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffe08a';
    ctx.fillText(`P${u.powerRating}`, TAG_W - 10, 8);
    ctx.textAlign = 'left';

    const bars = computeUpgradeBars(
      u.stationLevels as unknown as Record<string, number>,
      u.moduleLevels as unknown as Record<string, number>,
    );
    const x0 = 10;
    const colW = (TAG_W - 20) / BAR_LABELS.length;
    const barTop = 32;
    const barH = 36;
    ctx.font = 'bold 11px monospace';
    BAR_LABELS.forEach(([key, label], i) => {
      const x = x0 + i * colW;
      const v = bars[key];
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(x + 4, barTop, colW - 8, barH);
      ctx.fillStyle = UPGRADE_BAR_COLORS[key];
      const h = Math.max(2, v * barH);
      ctx.fillRect(x + 4, barTop + barH - h, colW - 8, h);
      ctx.fillStyle = 'rgba(244,251,255,0.82)';
      ctx.fillText(label, x + 6, barTop + barH + 3);
    });

    ctx.font = 'bold 13px monospace';
    ctx.fillStyle = u.lockdownTimer > 0 ? '#ffb020' : '#cfe7ee';
    const momentum = `x${u.momentumMult.toFixed(2)}`;
    const status = u.lockdownTimer > 0
      ? `LOCK ${Math.ceil(u.lockdownTimer)}s${u.lockdownCombo > 0 ? ` C+${u.lockdownCombo}` : ''}`
      : `T${u.weaponTier} M${u.upgradeLevel}`;
    ctx.fillText(status, 10, TAG_H - 20);
    ctx.textAlign = 'right';
    ctx.fillStyle = u.momentumMult >= 1.02 ? '#5ef29e' : u.momentumMult <= 0.98 ? '#ff8a8a' : '#cfe7ee';
    ctx.fillText(momentum, TAG_W - 10, TAG_H - 20);
    ctx.textAlign = 'left';
    tag.texture.needsUpdate = true;
  }

  public update(units: CombatUnit[], camera: THREE.Camera, playerTeam: TeamId, dt: number, hideOwn: boolean): void {
    this.time += dt;
    const camPos = camera.position;
    const seen = new Set<number>();
    const pulse = 0.24 + Math.sin(this.time * 6) * 0.08;
    this.domeMat.opacity = pulse;
    for (const u of units) {
      const id = u.profile.id;
      seen.add(id);
      const tag = this.tags.get(id) ?? this.createTag(id);
      const v = u.vehicle;
      tag.dome.visible = u.alive && u.lockdownTimer > 0;
      if (tag.dome.visible) {
        tag.dome.position.set(v.posX, v.posY + 0.9, v.posZ);
        tag.dome.rotation.y += dt * 0.8;
      }
      const dist = Math.hypot(v.posX - camPos.x, v.posY - camPos.y, v.posZ - camPos.z);
      const show = this.enabled && !this.driveHidden && u.alive && dist < 260 && id !== 0;
      tag.sprite.visible = show;
      if (!show) continue;
      const friendly = u.profile.team === playerTeam;
      tag.redrawTimer -= dt;
      if (tag.redrawTimer <= 0) {
        tag.redrawTimer = 0.25;
        let lv = '';
        for (const k in u.stationLevels) lv += (u.stationLevels as unknown as Record<string, number>)[k] + ',';
        for (const k in u.moduleLevels) lv += (u.moduleLevels as unknown as Record<string, number>)[k] + ',';
        const hash = `${friendly}|${u.powerRating}|${u.weaponTier}|${u.upgradeLevel}|${u.momentumMult.toFixed(2)}|${Math.ceil(u.lockdownTimer)}|${u.lockdownCombo}|${lv}`;
        if (hash !== tag.hash) {
          tag.hash = hash;
          this.draw(tag, u, friendly);
        }
      }
      // sit beside the buggy, on the camera's right, and stay readable at range
      // roughly constant, small on-screen size: about 1.2 m wide up close, growing with range
      const w = Math.max(1.2, Math.min(7.5, dist * 0.042));
      tag.sprite.scale.set(w, w * (TAG_H / TAG_W), 1);
      const rx = camera.matrixWorld.elements[0];
      const rz = camera.matrixWorld.elements[2];
      const side = 1.7 + w * 0.15;
      tag.sprite.position.set(v.posX + rx * side, v.posY + 1.9 + w * 0.35, v.posZ + rz * side);
      tag.material.opacity = 0.86 + Math.sin(this.time * 9 + id) * 0.05;
    }
    for (const [id, tag] of this.tags) {
      if (!seen.has(id)) {
        tag.sprite.visible = false;
        tag.dome.visible = false;
      }
    }
  }

  public dispose(): void {
    for (const tag of this.tags.values()) {
      tag.texture.dispose();
      tag.material.dispose();
    }
    this.tags.clear();
    this.domeGeo.dispose();
    this.domeMat.dispose();
    this.group.removeFromParent();
  }
}
