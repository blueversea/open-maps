export { FACADE_PALETTE } from '../dataset/buildingDataset';

export interface Point2D {
  x: number;
  z: number;
}

export type FacadeTone =
  | 'ivory'
  | 'lavender'
  | 'rose'
  | 'terracotta'
  | 'sky'
  | 'mint'
  | 'lime'
  | 'butter'
  | 'peach';

export type RoofStyle = 'hipped' | 'gabled' | 'mansard' | 'flat' | 'dome';

export type TreeKind = 'deciduous' | 'pine' | 'palm';

export interface TreeSpec {
  id: string;
  x: number;
  z: number;
  scale: number;
  kind: TreeKind;
  toneIndex: number;
}

export type LandmarkKind = 'attraction' | 'park' | 'transit' | 'harbor' | 'district' | 'place';

export interface LandmarkSpec {
  id: string;
  name: string;
  kind: LandmarkKind;
  x: number;
  y: number;
  z: number;
  priority: number;
}
