import * as THREE from 'three';
import { LANDMARK_ACCENTS } from '../dataset';
import type { LandmarkKind } from './types';

export interface LandmarkWorldItem {
  id: string;
  name: string;
  kind: LandmarkKind;
  worldX: number;
  worldY: number;
  worldZ: number;
  priority: number;
  tileZoom: number;
}

interface PoolSlot {
  el: HTMLDivElement;
  dotEl: HTMLSpanElement;
  textEl: HTMLSpanElement;
}

const POOL_SIZE = 24;

/**
 * Pooled zero-allocation DOM overlay projecting 3D map coordinates directly onto screen
 * with GPU transform positioning, priority-sorted collision culling, and zero backdrop-filter.
 */
export class LandmarkOverlay {
  private readonly root: HTMLDivElement;
  private readonly slots: PoolSlot[] = [];
  private readonly projVec = new THREE.Vector3();

  constructor(container: HTMLElement) {
    this.root = document.createElement('div');
    this.root.style.position = 'absolute';
    this.root.style.inset = '0';
    this.root.style.pointerEvents = 'none';
    this.root.style.overflow = 'hidden';
    this.root.style.zIndex = '10';
    this.root.setAttribute('aria-hidden', 'true');
    container.appendChild(this.root);

    for (let i = 0; i < POOL_SIZE; i++) {
      const el = document.createElement('div');
      el.style.position = 'absolute';
      el.style.left = '0';
      el.style.top = '0';
      el.style.display = 'none';
      el.style.alignItems = 'center';
      el.style.gap = '6px';
      el.style.padding = '3px 9px 3px 7px';
      el.style.borderRadius = '9999px';
      el.style.backgroundColor = 'rgba(15, 23, 42, 0.88)';
      el.style.border = '1px solid rgba(255, 255, 255, 0.28)';
      el.style.boxShadow = '0 3px 8px rgba(10, 18, 32, 0.35)';
      el.style.color = '#f8fafc';
      el.style.fontFamily = '"Plus Jakarta Sans", Inter, -apple-system, BlinkMacSystemFont, sans-serif';
      el.style.fontSize = '11px';
      el.style.fontWeight = '600';
      el.style.lineHeight = '1.2';
      el.style.letterSpacing = '0.01em';
      el.style.whiteSpace = 'nowrap';
      el.style.willChange = 'transform';

      const dotEl = document.createElement('span');
      dotEl.style.width = '7px';
      dotEl.style.height = '7px';
      dotEl.style.borderRadius = '9999px';
      dotEl.style.flexShrink = '0';

      const textEl = document.createElement('span');

      el.appendChild(dotEl);
      el.appendChild(textEl);
      this.root.appendChild(el);
      this.slots.push({ el, dotEl, textEl });
    }
  }

  update(
    items: LandmarkWorldItem[],
    camera: THREE.PerspectiveCamera,
    viewportW: number,
    viewportH: number
  ) {
    camera.updateMatrixWorld();
    const candidates: Array<{ item: LandmarkWorldItem; sx: number; sy: number; dist: number; halfW: number }> = [];

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      this.projVec.set(item.worldX, item.worldY, item.worldZ);
      this.projVec.project(camera);
      if (this.projVec.z < -1 || this.projVec.z > 1) continue;

      const sx = (this.projVec.x * 0.5 + 0.5) * viewportW;
      const sy = (-this.projVec.y * 0.5 + 0.5) * viewportH;
      if (sx < 40 || sx > viewportW - 40 || sy < 30 || sy > viewportH - 64) continue;

      const dist = camera.position.distanceTo(
        this.projVec.set(item.worldX, item.worldY, item.worldZ)
      );
      const halfW = Math.min(115, 16 + item.name.length * 3.4);
      candidates.push({ item, sx, sy, dist, halfW });
    }

    candidates.sort((a, b) => b.item.priority - a.item.priority || a.dist - b.dist);

    const placed: Array<{ x0: number; x1: number; y0: number; y1: number }> = [];
    let slotIdx = 0;

    for (let i = 0; i < candidates.length && slotIdx < POOL_SIZE; i++) {
      const c = candidates[i];
      const x0 = c.sx - c.halfW - 6;
      const x1 = c.sx + c.halfW + 6;
      const y0 = c.sy - 14;
      const y1 = c.sy + 14;

      let overlaps = false;
      for (let j = 0; j < placed.length; j++) {
        const p = placed[j];
        if (x0 < p.x1 && x1 > p.x0 && y0 < p.y1 && y1 > p.y0) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;
      placed.push({ x0, x1, y0, y1 });

      const slot = this.slots[slotIdx++];
      slot.dotEl.style.backgroundColor = LANDMARK_ACCENTS[c.item.kind];
      slot.textEl.textContent = c.item.name;
      slot.el.style.transform = `translate3d(${c.sx.toFixed(1)}px, ${c.sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
      slot.el.style.display = 'flex';
    }

    for (let i = slotIdx; i < POOL_SIZE; i++) {
      if (this.slots[i].el.style.display !== 'none') {
        this.slots[i].el.style.display = 'none';
      }
    }
  }

  dispose() {
    if (this.root.parentNode) {
      this.root.parentNode.removeChild(this.root);
    }
  }
}
