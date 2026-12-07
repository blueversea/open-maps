import * as THREE from 'three';
import { MAP_COLORS } from '../dataset';
import { FACADE_PALETTE, type FacadeTone } from './types';

export interface MaterialLibrary {
  facadeMaterials: Map<string, THREE.MeshStandardMaterial>;
  facadeBumpMaps: Map<number, THREE.CanvasTexture>;
  facadeRoughnessMaps: Map<number, THREE.CanvasTexture>;
  roofMaterials: Map<string, THREE.MeshStandardMaterial>;
  solidMaterials: Map<string, THREE.MeshStandardMaterial>;
  roofBumpMap: THREE.CanvasTexture;
  treeShadowTexture: THREE.CanvasTexture;
  treeShadowMaterial: THREE.MeshBasicMaterial;
  treeBarkMaterial: THREE.MeshStandardMaterial;
  palmBarkMaterial: THREE.MeshStandardMaterial;
  pineFoliageMaterial: THREE.MeshStandardMaterial;
  treeFoliageMaterial: THREE.MeshStandardMaterial;
  trimMaterial: THREE.MeshStandardMaterial;
  chimneyCapMaterial: THREE.MeshStandardMaterial;
  penthouseMaterial: THREE.MeshStandardMaterial;
  plinthMaterial: THREE.MeshStandardMaterial;
  grassMaterial: THREE.MeshStandardMaterial;
  courtyardGrassMaterial: THREE.MeshStandardMaterial;
  urbanBlockMaterial: THREE.MeshStandardMaterial;
  asphaltMaterial: THREE.MeshStandardMaterial;
  sidewalkMaterial: THREE.MeshStandardMaterial;
  curbMaterial: THREE.MeshStandardMaterial;
  railBallastMaterial: THREE.MeshStandardMaterial;
  railSteelMaterial: THREE.MeshStandardMaterial;
  plazaMaterial: THREE.MeshStandardMaterial;
  pierMaterial: THREE.MeshStandardMaterial;
  rockMaterial: THREE.MeshStandardMaterial;
  yellowLineMaterial: THREE.MeshStandardMaterial;
  whiteLineMaterial: THREE.MeshStandardMaterial;
  pathwayMaterial: THREE.MeshStandardMaterial;
  courtSurfaceMaterial: THREE.MeshStandardMaterial;
  waterMaterial: THREE.MeshStandardMaterial;
  waterwayMaterial: THREE.MeshStandardMaterial;
  borderMaterial: THREE.MeshStandardMaterial;
  dispose: () => void;
}

const TOWER_SURFACE_PALETTE: Record<FacadeTone, { frame: string; spandrel: string; glassTop: string; glassBot: string }> = {
  ivory: { frame: '#e9e4d8', spandrel: '#d4cec2', glassTop: '#2e687e', glassBot: '#1d4758' },
  lavender: { frame: '#cfd5df', spandrel: '#aeb7c6', glassTop: '#31627d', glassBot: '#21455b' },
  rose: { frame: '#d9b5bc', spandrel: '#b88f98', glassTop: '#316178', glassBot: '#204558' },
  terracotta: { frame: '#c98e7e', spandrel: '#a86e5e', glassTop: '#2d5c70', glassBot: '#1c4050' },
  sky: { frame: '#a8c6dc', spandrel: '#7ea4c2', glassTop: '#2a7396', glassBot: '#1b506c' },
  mint: { frame: '#9ec5be', spandrel: '#7aa8a0', glassTop: '#286c7e', glassBot: '#1a4c5b' },
  lime: { frame: '#b4c9a2', spandrel: '#8da67b', glassTop: '#2c6a72', glassBot: '#1e4a52' },
  butter: { frame: '#dfd0a4', spandrel: '#bfae7e', glassTop: '#2f6a7a', glassBot: '#1f4a58' },
  peach: { frame: '#dcc4ad', spandrel: '#bfa38a', glassTop: '#2e667c', glassBot: '#1e4758' },
};

function createFacadeCanvas(
  tone: FacadeTone,
  floors: number,
  isTower: boolean,
  hasGroundFloor: boolean
): HTMLCanvasElement {
  const palette = FACADE_PALETTE[tone];
  const towerPal = TOWER_SURFACE_PALETTE[tone];
  const width = 512;
  const height = Math.max(256, floors * 96);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isTower ? towerPal.frame : palette.wall;
  ctx.fillRect(0, 0, width, height);

  if (!isTower) {
    for (let i = 0; i < 900; i++) {
      const x = (i * 97) % width;
      const y = (i * 151) % height;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(28,22,18,0.04)';
      ctx.fillRect(x, y, 10, 5);
    }
  }

  const floorPx = height / floors;
  const cols = isTower ? 4 : 3;
  const colW = width / cols;

  if (!isTower && hasGroundFloor) {
    ctx.fillStyle = 'rgba(30, 34, 42, 0.11)';
    ctx.fillRect(0, height - floorPx, width, floorPx);

    for (let ry = height - floorPx + 8; ry < height - 10; ry += 12) {
      ctx.fillStyle = 'rgba(20, 24, 32, 0.08)';
      ctx.fillRect(0, ry, width, 2);
    }

    const aoGrad = ctx.createLinearGradient(0, height - 30, 0, height);
    aoGrad.addColorStop(0, 'rgba(15, 20, 28, 0)');
    aoGrad.addColorStop(1, 'rgba(15, 20, 28, 0.25)');
    ctx.fillStyle = aoGrad;
    ctx.fillRect(0, height - 30, width, 30);

    ctx.fillStyle = '#b4aea2';
    ctx.fillRect(0, height - Math.max(11, floorPx * 0.16), width, Math.max(11, floorPx * 0.16));

    const beltY = height - floorPx;
    ctx.fillStyle = palette.accent;
    ctx.fillRect(0, beltY - 6, width, 10);
    ctx.fillStyle = 'rgba(20, 28, 38, 0.18)';
    ctx.fillRect(0, beltY + 4, width, 4);
  }

  if (!isTower) {
    ctx.fillStyle = palette.accent;
    ctx.fillRect(0, 0, width, 10);
    ctx.fillStyle = 'rgba(16, 22, 32, 0.16)';
    ctx.fillRect(0, 10, width, 5);
  }

  for (let f = 0; f < floors; f++) {
    const fy = f * floorPx;
    const isGround = !isTower && hasGroundFloor && f === floors - 1;
    const winW = isTower ? colW * 0.80 : colW * 0.48;
    const winH = isTower ? floorPx * 0.72 : isGround ? floorPx * 0.62 : floorPx * 0.56;
    const winY = fy + (isTower ? floorPx * 0.14 : isGround ? floorPx * 0.18 : floorPx * 0.22);

    if (isTower) {
      ctx.fillStyle = towerPal.spandrel;
      ctx.fillRect(0, fy, width, floorPx * 0.16);
      ctx.fillStyle = 'rgba(15, 25, 38, 0.24)';
      ctx.fillRect(0, fy + floorPx * 0.16, width, 3);
    }

    for (let c = 0; c < cols; c++) {
      const cx = c * colW + (colW - winW) * 0.5;
      const framePad = isTower ? 3 : 6;

      ctx.fillStyle = isTower ? towerPal.frame : palette.accent;
      ctx.fillRect(cx - framePad, winY - framePad, winW + framePad * 2, winH + framePad * 2);

      ctx.fillStyle = 'rgba(12, 22, 30, 0.62)';
      ctx.fillRect(cx - 2.5, winY - 3.5, winW + 5, winH + 6);

      const glassGrad = ctx.createLinearGradient(cx, winY, cx, winY + winH);
      const warmWindow = !isTower && ((f * 7 + c * 13 + floors) % 5 === 0);
      if (isTower) {
        glassGrad.addColorStop(0, towerPal.glassTop);
        glassGrad.addColorStop(0.45, '#4c9eb8');
        glassGrad.addColorStop(1, towerPal.glassBot);
      } else if (warmWindow) {
        glassGrad.addColorStop(0, '#2a4552');
        glassGrad.addColorStop(0.55, '#546b66');
        glassGrad.addColorStop(1, '#7a694c');
      } else {
        glassGrad.addColorStop(0, '#193e4b');
        glassGrad.addColorStop(0.50, '#2e6a7d');
        glassGrad.addColorStop(1, '#15343f');
      }
      ctx.fillStyle = glassGrad;
      ctx.fillRect(cx, winY, winW, winH);

      ctx.fillStyle = isTower ? 'rgba(225, 246, 255, 0.28)' : 'rgba(225, 246, 255, 0.20)';
      ctx.beginPath();
      ctx.moveTo(cx, winY);
      ctx.lineTo(cx + winW * 0.58, winY);
      ctx.lineTo(cx, winY + winH * 0.48);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = isTower ? towerPal.spandrel : palette.accent;
      ctx.fillRect(cx + winW * 0.5 - 1.5, winY, 3, winH);
      if (!isTower) {
        ctx.fillRect(cx, winY + winH * 0.36 - 1.5, winW, 3);
        if (isGround) {
          ctx.fillRect(cx, winY + winH * 0.68 - 1.5, winW, 3);
        }
        ctx.fillRect(cx - framePad - 2, winY + winH + framePad - 2, winW + (framePad + 2) * 2, 5);
        ctx.fillStyle = 'rgba(20, 26, 36, 0.28)';
        ctx.fillRect(cx - framePad, winY + winH + framePad + 3, winW + framePad * 2, 4);
      }
    }
  }

  return canvas;
}

function createFacadeAuxCanvas(
  floors: number,
  isTower: boolean,
  hasGroundFloor: boolean,
  mode: 'bump' | 'roughness'
): HTMLCanvasElement {
  const width = 512;
  const height = Math.max(256, floors * 96);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = mode === 'bump' ? '#c4c4c4' : '#e8e8e8';
  ctx.fillRect(0, 0, width, height);

  const floorPx = height / floors;
  const cols = isTower ? 4 : 3;
  const colW = width / cols;

  if (!isTower && mode === 'bump') {
    if (hasGroundFloor) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, height - floorPx - 5, width, 10);
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, 10);
  }

  for (let f = 0; f < floors; f++) {
    const fy = f * floorPx;
    const isGround = !isTower && hasGroundFloor && f === floors - 1;
    const winW = isTower ? colW * 0.78 : colW * 0.48;
    const winH = isTower ? floorPx * 0.68 : isGround ? floorPx * 0.6 : floorPx * 0.56;
    const winY = fy + (isTower ? floorPx * 0.16 : isGround ? floorPx * 0.18 : floorPx * 0.22);

    for (let c = 0; c < cols; c++) {
      const cx = c * colW + (colW - winW) * 0.5;
      if (mode === 'bump') {
        ctx.fillStyle = '#f8f8f8';
        ctx.fillRect(cx - 5, winY - 5, winW + 10, winH + 10);
        ctx.fillStyle = '#242424';
        ctx.fillRect(cx, winY, winW, winH);
      } else {
        ctx.fillStyle = '#222222';
        ctx.fillRect(cx, winY, winW, winH);
      }
    }
  }

  return canvas;
}

function createRoofCanvas(hexColor: string): HTMLCanvasElement {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = hexColor;
  ctx.fillRect(0, 0, size, size);

  const isTile = hexColor.toLowerCase() === '#7e5147';
  if (isTile) {
    for (let y = 0; y < size; y += 16) {
      ctx.fillStyle = 'rgba(18, 10, 8, 0.16)';
      ctx.fillRect(0, y, size, 2);
      ctx.fillStyle = 'rgba(255, 220, 195, 0.08)';
      ctx.fillRect(0, y + 2, size, 2);
    }
    for (let x = 0; x < size; x += 14) {
      ctx.fillStyle = 'rgba(20, 10, 8, 0.12)';
      ctx.fillRect(x, 0, 2, size);
    }
  } else {
    for (let x = 0; x < size; x += 16) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
      ctx.fillRect(x, 0, 2, size);
      ctx.fillStyle = 'rgba(12, 18, 28, 0.22)';
      ctx.fillRect(x + 2, 0, 2, size);
    }
    for (let y = 0; y < size; y += 32) {
      ctx.fillStyle = 'rgba(12, 18, 28, 0.08)';
      ctx.fillRect(0, y, size, 1);
    }
  }

  for (let i = 0; i < 360; i++) {
    const x = (i * 53) % size;
    const y = (i * 97) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(12,18,28,0.05)';
    ctx.fillRect(x, y, 6, 4);
  }

  return canvas;
}

function createRoofBumpCanvas(): HTMLCanvasElement {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#787878';
  ctx.fillRect(0, 0, size, size);

  for (let x = 0; x < size; x += 16) {
    ctx.fillStyle = '#f0f0f0';
    ctx.fillRect(x, 0, 2, size);
    ctx.fillStyle = '#383838';
    ctx.fillRect(x + 2, 0, 2, size);
  }
  return canvas;
}

function createTreeShadowCanvas(): HTMLCanvasElement {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(14, 28, 12, 0.42)');
  grad.addColorStop(0.6, 'rgba(14, 28, 12, 0.18)');
  grad.addColorStop(1, 'rgba(14, 28, 12, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

function createBarkCanvas(isPalm: boolean): HTMLCanvasElement {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = isPalm ? '#7b654c' : '#533b27';
  ctx.fillRect(0, 0, size, size);

  if (isPalm) {
    for (let y = 0; y < size; y += 8) {
      ctx.fillStyle = 'rgba(38, 28, 18, 0.25)';
      ctx.fillRect(0, y, size, 3);
      ctx.fillStyle = 'rgba(220, 196, 165, 0.12)';
      ctx.fillRect(0, y + 3, size, 2);
    }
  } else {
    for (let i = 0; i < 180; i++) {
      const x = (i * 23) % size;
      const y = (i * 41) % size;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(26, 17, 10, 0.28)' : 'rgba(120, 92, 64, 0.18)';
      ctx.fillRect(x, y, 4, 16);
    }
  }
  return canvas;
}

function createPineNeedleCanvas(): HTMLCanvasElement {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#dce8d6';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 520; i++) {
    const x = (i * 37) % size;
    const y = (i * 73) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(22, 48, 18, 0.20)';
    ctx.fillRect(x, y, 2, 7);
  }
  return canvas;
}

function createGrassCanvas(courtyard: boolean): HTMLCanvasElement {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = courtyard ? '#437d2d' : '#53903a';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 750; i++) {
    const x = (i * 67) % size;
    const y = (i * 113) % size;
    const r = 5 + (i % 10);
    ctx.fillStyle =
      i % 3 === 0
        ? 'rgba(108, 165, 62, 0.22)'
        : i % 3 === 1
          ? 'rgba(34, 72, 22, 0.18)'
          : 'rgba(128, 180, 74, 0.15)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  return canvas;
}

function createAsphaltCanvas(): HTMLCanvasElement {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = MAP_COLORS.roadAsphalt;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 1400; i++) {
    const x = (i * 47) % size;
    const y = (i * 89) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.038)' : 'rgba(10,14,22,0.08)';
    ctx.fillRect(x, y, 2, 2);
  }

  return canvas;
}

function createSidewalkCanvas(): HTMLCanvasElement {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = MAP_COLORS.roadSidewalk;
  ctx.fillRect(0, 0, size, size);

  const step = 32;
  for (let y = 0; y < size; y += step) {
    ctx.fillStyle = 'rgba(40, 36, 30, 0.08)';
    ctx.fillRect(0, y, size, 1.5);
  }
  for (let x = 0; x < size; x += step) {
    ctx.fillStyle = 'rgba(40, 36, 30, 0.08)';
    ctx.fillRect(x, 0, 1.5, size);
  }
  for (let i = 0; i < 320; i++) {
    const x = (i * 61) % size;
    const y = (i * 107) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(40,36,28,0.04)';
    ctx.fillRect(x, y, 3, 3);
  }
  return canvas;
}

function createRailBallastCanvas(): HTMLCanvasElement {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = MAP_COLORS.railBallast;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 720; i++) {
    const x = (i * 41) % size;
    const y = (i * 83) % size;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(245, 240, 230, 0.14)' : 'rgba(30, 26, 22, 0.18)';
    ctx.fillRect(x, y, 3, 3);
  }
  return canvas;
}

function createPlazaCanvas(): HTMLCanvasElement {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = MAP_COLORS.plazaPaver;
  ctx.fillRect(0, 0, size, size);

  const step = 16;
  for (let y = 0; y < size; y += step) {
    const offset = (y / step) % 2 === 0 ? 0 : step * 0.5;
    for (let x = -step; x < size + step; x += step) {
      const shade = ((x * 7 + y * 13) % 14) - 7;
      ctx.fillStyle = `rgb(${208 + shade}, ${201 + shade}, ${189 + shade})`;
      ctx.fillRect(x + offset + 1, y + 1, step - 2, step - 2);
    }
  }
  return canvas;
}

function createPierCanvas(): HTMLCanvasElement {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = MAP_COLORS.pierTimber;
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 8) {
    ctx.fillStyle = y % 16 === 0 ? 'rgba(40,32,24,0.09)' : 'rgba(255,250,240,0.06)';
    ctx.fillRect(0, y, size, 2);
  }
  return canvas;
}

function createCurbCanvas(): HTMLCanvasElement {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = MAP_COLORS.roadCurb;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 420; i++) {
    const x = (i * 59) % size;
    const y = (i * 97) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(40,36,28,0.04)';
    ctx.fillRect(x, y, 4, 4);
  }
  return canvas;
}

function createWaterNormalCanvas(): HTMLCanvasElement {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      const dx =
        Math.cos(u * 2 + Math.sin(v * 2)) * 0.20 +
        Math.cos(u * 5 - v * 3) * 0.12;
      const dy =
        Math.sin(v * 3 + Math.cos(u * 2)) * 0.20 +
        Math.sin(v * 6 + u * 3) * 0.12;
      const nx = Math.max(0, Math.min(255, Math.round((dx * 0.5 + 0.5) * 255)));
      const ny = Math.max(0, Math.min(255, Math.round((dy * 0.5 + 0.5) * 255)));
      const idx = (y * size + x) * 4;
      d[idx] = nx;
      d[idx + 1] = ny;
      d[idx + 2] = 248;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

export function createMaterialLibrary(maxAnisotropy: number): MaterialLibrary {
  const facadeMaterials = new Map<string, THREE.MeshStandardMaterial>();
  const facadeBumpMaps = new Map<number, THREE.CanvasTexture>();
  const facadeRoughnessMaps = new Map<number, THREE.CanvasTexture>();
  const roofMaterials = new Map<string, THREE.MeshStandardMaterial>();
  const solidMaterials = new Map<string, THREE.MeshStandardMaterial>();
  const textures: THREE.Texture[] = [];

  const roofBumpMap = new THREE.CanvasTexture(createRoofBumpCanvas());
  roofBumpMap.wrapS = THREE.RepeatWrapping;
  roofBumpMap.wrapT = THREE.RepeatWrapping;
  roofBumpMap.repeat.set(2, 2);
  roofBumpMap.anisotropy = maxAnisotropy;
  textures.push(roofBumpMap);

  const treeShadowTexture = new THREE.CanvasTexture(createTreeShadowCanvas());
  treeShadowTexture.colorSpace = THREE.SRGBColorSpace;
  textures.push(treeShadowTexture);

  const treeShadowMaterial = new THREE.MeshBasicMaterial({
    map: treeShadowTexture,
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
  });

  const decBarkTex = new THREE.CanvasTexture(createBarkCanvas(false));
  decBarkTex.colorSpace = THREE.SRGBColorSpace;
  decBarkTex.wrapS = THREE.RepeatWrapping;
  decBarkTex.wrapT = THREE.RepeatWrapping;
  textures.push(decBarkTex);

  const palmBarkTex = new THREE.CanvasTexture(createBarkCanvas(true));
  palmBarkTex.colorSpace = THREE.SRGBColorSpace;
  palmBarkTex.wrapS = THREE.RepeatWrapping;
  palmBarkTex.wrapT = THREE.RepeatWrapping;
  textures.push(palmBarkTex);

  const pineNeedleTex = new THREE.CanvasTexture(createPineNeedleCanvas());
  pineNeedleTex.colorSpace = THREE.SRGBColorSpace;
  pineNeedleTex.wrapS = THREE.RepeatWrapping;
  pineNeedleTex.wrapT = THREE.RepeatWrapping;
  textures.push(pineNeedleTex);

  const treeBarkMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: decBarkTex,
    roughness: 0.92,
    metalness: 0.0,
  });

  const palmBarkMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: palmBarkTex,
    roughness: 0.94,
    metalness: 0.0,
  });

  const pineFoliageMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: pineNeedleTex,
    roughness: 0.85,
    metalness: 0.0,
  });

  const treeFoliageMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.0,
  });

  const trimMaterial = new THREE.MeshStandardMaterial({
    color: 0xf4efe4,
    roughness: 0.70,
    metalness: 0.04,
    vertexColors: true,
  });

  const chimneyCapMaterial = new THREE.MeshStandardMaterial({
    color: 0x3b4252,
    roughness: 0.62,
    metalness: 0.18,
  });

  const penthouseMaterial = new THREE.MeshStandardMaterial({
    color: 0xd9dfe7,
    roughness: 0.65,
    metalness: 0.14,
  });

  const plinthMaterial = new THREE.MeshStandardMaterial({
    color: 0xb7b1a4,
    roughness: 0.84,
    metalness: 0.03,
    vertexColors: true,
  });

  const grassTex = new THREE.CanvasTexture(createGrassCanvas(false));
  grassTex.colorSpace = THREE.SRGBColorSpace;
  grassTex.wrapS = THREE.RepeatWrapping;
  grassTex.wrapT = THREE.RepeatWrapping;
  grassTex.repeat.set(6, 6);
  grassTex.anisotropy = maxAnisotropy;
  textures.push(grassTex);

  const courtyardTex = new THREE.CanvasTexture(createGrassCanvas(true));
  courtyardTex.colorSpace = THREE.SRGBColorSpace;
  courtyardTex.wrapS = THREE.RepeatWrapping;
  courtyardTex.wrapT = THREE.RepeatWrapping;
  courtyardTex.repeat.set(4, 4);
  courtyardTex.anisotropy = maxAnisotropy;
  textures.push(courtyardTex);

  const asphaltTex = new THREE.CanvasTexture(createAsphaltCanvas());
  asphaltTex.colorSpace = THREE.SRGBColorSpace;
  asphaltTex.wrapS = THREE.RepeatWrapping;
  asphaltTex.wrapT = THREE.RepeatWrapping;
  asphaltTex.repeat.set(8, 8);
  asphaltTex.anisotropy = maxAnisotropy;
  textures.push(asphaltTex);

  const sidewalkTex = new THREE.CanvasTexture(createSidewalkCanvas());
  sidewalkTex.colorSpace = THREE.SRGBColorSpace;
  sidewalkTex.wrapS = THREE.RepeatWrapping;
  sidewalkTex.wrapT = THREE.RepeatWrapping;
  sidewalkTex.repeat.set(6, 6);
  sidewalkTex.anisotropy = maxAnisotropy;
  textures.push(sidewalkTex);

  const railBallastTex = new THREE.CanvasTexture(createRailBallastCanvas());
  railBallastTex.colorSpace = THREE.SRGBColorSpace;
  railBallastTex.wrapS = THREE.RepeatWrapping;
  railBallastTex.wrapT = THREE.RepeatWrapping;
  railBallastTex.repeat.set(4, 4);
  railBallastTex.anisotropy = maxAnisotropy;
  textures.push(railBallastTex);

  const plazaTex = new THREE.CanvasTexture(createPlazaCanvas());
  plazaTex.colorSpace = THREE.SRGBColorSpace;
  plazaTex.wrapS = THREE.RepeatWrapping;
  plazaTex.wrapT = THREE.RepeatWrapping;
  plazaTex.repeat.set(3.5, 3.5);
  plazaTex.anisotropy = maxAnisotropy;
  textures.push(plazaTex);

  const pierTex = new THREE.CanvasTexture(createPierCanvas());
  pierTex.colorSpace = THREE.SRGBColorSpace;
  pierTex.wrapS = THREE.RepeatWrapping;
  pierTex.wrapT = THREE.RepeatWrapping;
  pierTex.repeat.set(1.5, 1.5);
  pierTex.anisotropy = maxAnisotropy;
  textures.push(pierTex);

  const curbTex = new THREE.CanvasTexture(createCurbCanvas());
  curbTex.colorSpace = THREE.SRGBColorSpace;
  curbTex.wrapS = THREE.RepeatWrapping;
  curbTex.wrapT = THREE.RepeatWrapping;
  curbTex.repeat.set(6, 6);
  curbTex.anisotropy = maxAnisotropy;
  textures.push(curbTex);

  const waterNormalTex = new THREE.CanvasTexture(createWaterNormalCanvas());
  waterNormalTex.wrapS = THREE.RepeatWrapping;
  waterNormalTex.wrapT = THREE.RepeatWrapping;
  waterNormalTex.repeat.set(4, 4);
  waterNormalTex.anisotropy = maxAnisotropy;
  textures.push(waterNormalTex);

  const grassMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: grassTex,
    roughness: 0.94,
    metalness: 0.0,
  });

  const courtyardGrassMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: courtyardTex,
    roughness: 0.94,
    metalness: 0.0,
  });

  const urbanBlockMaterial = new THREE.MeshStandardMaterial({
    color: 0xd9d4c7,
    roughness: 0.94,
    metalness: 0.0,
  });

  const asphaltMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: asphaltTex,
    roughness: 0.88,
    metalness: 0.04,
  });

  const sidewalkMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: sidewalkTex,
    roughness: 0.86,
    metalness: 0.02,
  });

  const curbMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: curbTex,
    roughness: 0.84,
    metalness: 0.02,
  });

  const railBallastMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: railBallastTex,
    roughness: 0.95,
    metalness: 0.02,
  });

  const railSteelMaterial = new THREE.MeshStandardMaterial({
    color: MAP_COLORS.railSteel,
    roughness: 0.36,
    metalness: 0.72,
  });

  const plazaMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: plazaTex,
    roughness: 0.86,
    metalness: 0.03,
  });

  const pierMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: pierTex,
    roughness: 0.84,
    metalness: 0.04,
  });

  const rockMaterial = new THREE.MeshStandardMaterial({
    color: 0x999893,
    roughness: 0.92,
    metalness: 0.02,
  });

  const yellowLineMaterial = new THREE.MeshStandardMaterial({
    color: MAP_COLORS.roadYellowLine,
    roughness: 0.55,
    metalness: 0.02,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });

  const whiteLineMaterial = new THREE.MeshStandardMaterial({
    color: MAP_COLORS.roadWhiteLine,
    roughness: 0.55,
    metalness: 0.02,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });

  const pathwayMaterial = new THREE.MeshStandardMaterial({
    color: MAP_COLORS.pathwayStone,
    roughness: 0.88,
    metalness: 0.02,
  });

  const courtSurfaceMaterial = new THREE.MeshStandardMaterial({
    color: 0x3b7843,
    roughness: 0.84,
    metalness: 0.02,
  });

  const waterMaterial = new THREE.MeshStandardMaterial({
    color: MAP_COLORS.waterSurface,
    roughness: 0.25,
    metalness: 0.05,
    normalMap: waterNormalTex,
    normalScale: new THREE.Vector2(0.11, 0.11),
    envMapIntensity: 0.95,
  });

  const waterwayMaterial = new THREE.MeshStandardMaterial({
    color: MAP_COLORS.waterwaySurface,
    roughness: 0.30,
    metalness: 0.04,
  });

  const borderMaterial = new THREE.MeshStandardMaterial({
    color: MAP_COLORS.borderStroke,
    roughness: 0.88,
    metalness: 0.0,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });

  return {
    facadeMaterials,
    facadeBumpMaps,
    facadeRoughnessMaps,
    roofMaterials,
    solidMaterials,
    roofBumpMap,
    treeShadowTexture,
    treeShadowMaterial,
    treeBarkMaterial,
    palmBarkMaterial,
    pineFoliageMaterial,
    treeFoliageMaterial,
    trimMaterial,
    chimneyCapMaterial,
    penthouseMaterial,
    plinthMaterial,
    grassMaterial,
    courtyardGrassMaterial,
    urbanBlockMaterial,
    asphaltMaterial,
    sidewalkMaterial,
    curbMaterial,
    railBallastMaterial,
    railSteelMaterial,
    plazaMaterial,
    pierMaterial,
    rockMaterial,
    yellowLineMaterial,
    whiteLineMaterial,
    pathwayMaterial,
    courtSurfaceMaterial,
    waterMaterial,
    waterwayMaterial,
    borderMaterial,
    dispose: () => {
      facadeMaterials.forEach((m) => {
        m.map?.dispose();
        m.dispose();
      });
      facadeBumpMaps.forEach((t) => t.dispose());
      facadeRoughnessMaps.forEach((t) => t.dispose());
      roofMaterials.forEach((m) => {
        m.map?.dispose();
        m.dispose();
      });
      solidMaterials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      treeShadowMaterial.dispose();
      treeBarkMaterial.dispose();
      palmBarkMaterial.dispose();
      pineFoliageMaterial.dispose();
      treeFoliageMaterial.dispose();
      trimMaterial.dispose();
      chimneyCapMaterial.dispose();
      penthouseMaterial.dispose();
      plinthMaterial.dispose();
      grassMaterial.dispose();
      courtyardGrassMaterial.dispose();
      urbanBlockMaterial.dispose();
      asphaltMaterial.dispose();
      sidewalkMaterial.dispose();
      curbMaterial.dispose();
      railBallastMaterial.dispose();
      railSteelMaterial.dispose();
      plazaMaterial.dispose();
      pierMaterial.dispose();
      rockMaterial.dispose();
      yellowLineMaterial.dispose();
      whiteLineMaterial.dispose();
      pathwayMaterial.dispose();
      courtSurfaceMaterial.dispose();
      waterMaterial.dispose();
      waterwayMaterial.dispose();
      borderMaterial.dispose();
    },
  };
}

export function getFacadeMaterial(
  lib: MaterialLibrary,
  tone: FacadeTone,
  floors: number,
  isTower: boolean,
  hasGroundFloor: boolean,
  maxAnisotropy: number
): THREE.MeshStandardMaterial {
  const key = `${isTower ? 'T' : 'L'}-${hasGroundFloor ? 'G' : 'U'}-${tone}-${floors}`;
  const existing = lib.facadeMaterials.get(key);
  if (existing) return existing;

  const auxKey = (isTower ? 200 : hasGroundFloor ? 100 : 0) + floors;
  let bumpMap = lib.facadeBumpMaps.get(auxKey);
  if (!bumpMap) {
    bumpMap = new THREE.CanvasTexture(
      createFacadeAuxCanvas(floors, isTower, hasGroundFloor, 'bump')
    );
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = isTower ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    bumpMap.anisotropy = maxAnisotropy;
    lib.facadeBumpMaps.set(auxKey, bumpMap);
  }

  let roughnessMap = lib.facadeRoughnessMaps.get(auxKey);
  if (!roughnessMap) {
    roughnessMap = new THREE.CanvasTexture(
      createFacadeAuxCanvas(floors, isTower, hasGroundFloor, 'roughness')
    );
    roughnessMap.wrapS = THREE.RepeatWrapping;
    roughnessMap.wrapT = isTower ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    roughnessMap.anisotropy = maxAnisotropy;
    lib.facadeRoughnessMaps.set(auxKey, roughnessMap);
  }

  const tex = new THREE.CanvasTexture(
    createFacadeCanvas(tone, floors, isTower, hasGroundFloor)
  );
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = isTower ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAnisotropy;

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex,
    bumpMap,
    bumpScale: 0.14,
    roughness: 1.0,
    roughnessMap,
    metalness: isTower ? 0.24 : 0.04,
    envMapIntensity: isTower ? 1.2 : 0.90,
    vertexColors: true,
  });
  lib.facadeMaterials.set(key, mat);
  return mat;
}

export function getSolidPartMaterial(
  lib: MaterialLibrary,
  hexColor: string
): THREE.MeshStandardMaterial {
  const existing = lib.solidMaterials.get(hexColor);
  if (existing) return existing;

  const lower = hexColor.toLowerCase();
  const isGold = lower === '#dfb838' || lower === '#edde10';
  const isCopper = lower === '#6f9b86' || lower === '#b4c9b3';
  const mat = new THREE.MeshStandardMaterial({
    color: hexColor,
    roughness: isGold ? 0.26 : isCopper ? 0.42 : 0.78,
    metalness: isGold ? 0.78 : isCopper ? 0.38 : 0.05,
    vertexColors: true,
  });
  lib.solidMaterials.set(hexColor, mat);
  return mat;
}

export function getRoofMaterial(
  lib: MaterialLibrary,
  hexColor: string,
  maxAnisotropy: number
): THREE.MeshStandardMaterial {
  const existing = lib.roofMaterials.get(hexColor);
  if (existing) return existing;

  const lower = hexColor.toLowerCase();
  const isMetal = lower === '#6f9b86' || lower === '#5a7c6e' || lower === '#dfb838';
  const tex = new THREE.CanvasTexture(createRoofCanvas(hexColor));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = maxAnisotropy;

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex,
    bumpMap: lib.roofBumpMap,
    bumpScale: 0.08,
    roughness: isMetal ? 0.45 : 0.76,
    metalness: isMetal ? 0.34 : 0.10,
    vertexColors: true,
  });
  lib.roofMaterials.set(hexColor, mat);
  return mat;
}
