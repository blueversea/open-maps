import type { TreeKind } from '../map/types';
import type { BiomeId } from './worldDataset';

export interface TreePaletteSet {
  deciduous: Array<[number, number, number]>;
  pine: Array<[number, number, number]>;
  palm: Array<[number, number, number]>;
}

export const TREE_PALETTES: TreePaletteSet = {
  deciduous: [
    [0.27, 0.50, 0.16],
    [0.35, 0.58, 0.20],
    [0.21, 0.42, 0.13],
    [0.41, 0.63, 0.23],
  ],
  pine: [
    [0.14, 0.34, 0.12],
    [0.19, 0.42, 0.15],
    [0.11, 0.28, 0.10],
    [0.23, 0.47, 0.18],
  ],
  palm: [
    [0.26, 0.56, 0.17],
    [0.34, 0.64, 0.20],
    [0.22, 0.48, 0.14],
    [0.39, 0.68, 0.22],
  ],
};

export function selectRegionalTreeKind(
  lat: number,
  isWood: boolean,
  rand: number,
  biomeId?: BiomeId
): TreeKind {
  if (biomeId === 'desert-modern') {
    return rand < 0.72 ? 'palm' : 'deciduous';
  }
  if (biomeId === 'tropical-coast' || Math.abs(lat) < 30) {
    return rand < (isWood ? 0.45 : 0.64) ? 'palm' : 'deciduous';
  }
  if (biomeId === 'nordic' || Math.abs(lat) >= 54) {
    return rand < (isWood ? 0.48 : 0.30) ? 'pine' : 'deciduous';
  }
  return rand < (isWood ? 0.35 : 0.18) ? 'pine' : 'deciduous';
}
