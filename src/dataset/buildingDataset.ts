import type { Point2D } from '../map/types';
import type { FacadeTone, RoofStyle } from '../map/types';
import { ROOF_PALETTE } from './mapStyleDataset';
import { BIOME_PRESETS, type BiomeStyleSpec } from './worldDataset';

export const NORDIC_FACADE_TONES: FacadeTone[] = [
  'ivory',
  'lavender',
  'rose',
  'peach',
  'sky',
  'mint',
  'butter',
  'terracotta',
  'lime',
];

export const TOWER_FACADE_TONES: FacadeTone[] = ['sky', 'ivory', 'lavender', 'peach', 'mint', 'sky'];

const NAMED_OSM_COLOURS: Record<string, FacadeTone> = {
  yellow: 'butter',
  cream: 'ivory',
  beige: 'ivory',
  white: 'ivory',
  grey: 'lavender',
  gray: 'lavender',
  pink: 'rose',
  red: 'terracotta',
  brown: 'terracotta',
  orange: 'peach',
  peach: 'peach',
  blue: 'sky',
  green: 'mint',
};

const TONE_RGB: Record<FacadeTone, [number, number, number]> = {
  ivory: [239, 230, 213],
  lavender: [223, 216, 232],
  rose: [226, 146, 157],
  terracotta: [196, 84, 71],
  sky: [108, 170, 210],
  mint: [95, 185, 146],
  lime: [129, 196, 89],
  butter: [235, 202, 73],
  peach: [235, 185, 130],
};

function hexToRgb(hex: string): [number, number, number] | null {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return Number.isNaN(r) ? null : [r, g, b];
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return Number.isNaN(r) ? null : [r, g, b];
  }
  return null;
}

export function mapOsmColourToTone(
  colour: unknown,
  seed: number,
  isTower = false,
  biome?: BiomeStyleSpec
): FacadeTone {
  if (typeof colour === 'string' && colour.trim().length > 0) {
    const lower = colour.trim().toLowerCase();
    if (NAMED_OSM_COLOURS[lower]) return NAMED_OSM_COLOURS[lower];
    const rgb = hexToRgb(lower);
    if (rgb) {
      let bestTone: FacadeTone = 'ivory';
      let bestDist = Infinity;
      for (const tone of NORDIC_FACADE_TONES) {
        const ref = TONE_RGB[tone];
        const d =
          (rgb[0] - ref[0]) ** 2 + (rgb[1] - ref[1]) ** 2 + (rgb[2] - ref[2]) ** 2;
        if (d < bestDist) {
          bestDist = d;
          bestTone = tone;
        }
      }
      return bestTone;
    }
  }
  const palette = isTower
    ? TOWER_FACADE_TONES
    : biome
      ? biome.defaultTones
      : NORDIC_FACADE_TONES;
  return palette[Math.abs(Math.floor(seed * 997)) % palette.length];
}

export interface BuildingClassification {
  tone: FacadeTone;
  roofStyle: RoofStyle;
  roofColor: string;
  isSolidPart: boolean;
  solidColor?: string;
}

export function classifyBuildingArchitecture(params: {
  colourStr: string;
  colourProp: unknown;
  minHeight: number;
  height: number;
  area: number;
  outerLen: number;
  holesCount: number;
  floors: number;
  seed: number;
  isDetailZoom: boolean;
  biome?: BiomeStyleSpec;
}): BuildingClassification {
  const {
    colourStr,
    colourProp,
    minHeight,
    height,
    area,
    outerLen,
    holesCount,
    floors,
    seed,
    isDetailZoom,
    biome = BIOME_PRESETS.nordic,
  } = params;

  const partSpan = height - minHeight;
  const isGoldFinial = (colourStr === '#edde10' || colourStr === 'gold') && area < 30;
  const isCopperOrGold =
    colourStr === '#b4c9b3' || colourStr === '#5a81a0' || isGoldFinial;
  const isWhiteHistoric = colourStr === 'white' || colourStr === '#ffffff';
  const isHistoricPart =
    isCopperOrGold || isWhiteHistoric || colourStr === '#c0baae' || minHeight > 0;

  const isTower =
    (partSpan >= 36 && !isHistoricPart) ||
    (!isHistoricPart && partSpan >= 24 && seed < biome.towerRatio);

  const isSmallWhiteTrim = isWhiteHistoric && (partSpan < 5.5 || area < 95);
  const isSolidPart =
    isCopperOrGold ||
    (minHeight === 0 && height <= 2.4) ||
    (minHeight > 0 && (partSpan <= 4.2 || isSmallWhiteTrim || area < 85));

  const isDomePart =
    holesCount === 0 &&
    ((minHeight >= 18 && outerLen >= 6 && area < 420) ||
      (isCopperOrGold && minHeight >= 12 && area < 360));

  const tone = isWhiteHistoric
    ? 'ivory'
    : mapOsmColourToTone(colourProp, seed, isTower, biome);

  let roofStyle: RoofStyle;
  if (isDomePart) {
    roofStyle = 'dome';
  } else if (isTower || !isDetailZoom) {
    roofStyle = 'flat';
  } else if (biome.preferredRoofs[0] === 'flat' && seed < 0.72) {
    roofStyle = 'flat';
  } else if (holesCount > 0 || outerLen > 5) {
    roofStyle = 'mansard';
  } else if (floors >= 5) {
    roofStyle = 'hipped';
  } else {
    roofStyle = biome.preferredRoofs[Math.floor(seed * biome.preferredRoofs.length)] ?? 'gabled';
  }

  let solidColor: string | undefined;
  if (isSolidPart) {
    if (colourStr === '#edde10' || colourStr === 'gold') solidColor = '#dfb838';
    else if (colourStr === '#b4c9b3') solidColor = '#6f9b86';
    else if (isWhiteHistoric) solidColor = '#f4f1ea';
    else if (colourStr.startsWith('#') && (colourStr.length === 7 || colourStr.length === 4)) {
      solidColor = colourStr;
    } else {
      solidColor = '#dcd6c8';
    }
  }

  const roofColor =
    isDomePart && solidColor
      ? solidColor
      : isCopperOrGold && solidColor
        ? solidColor
        : isWhiteHistoric
          ? '#7e8896'
          : ROOF_PALETTE[Math.floor(seed * ROOF_PALETTE.length) % ROOF_PALETTE.length];

  return { tone, roofStyle, roofColor, isSolidPart, solidColor };
}

export function createRectFootprint(cx: number, cz: number, hw: number, hd: number, angle = 0): Point2D[] {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const rot = (dx: number, dz: number): Point2D => ({
    x: cx + dx * c - dz * s,
    z: cz + dx * s + dz * c,
  });
  // Counter-clockwise in (x, z)
  return [
    rot(-hw, -hd),
    rot(-hw, hd),
    rot(hw, hd),
    rot(hw, -hd),
  ];
}
