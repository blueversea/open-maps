import { ELEVATION_LAYERS } from './mapStyleDataset';
import type { OsmRoadLine } from '../map/osmTileDecoder';

export type RoadRenderClass = OsmRoadLine['roadClass'];

export interface RoadClassStyleSpec {
  halfWidthMeters: number;
  onewayHalfWidthMeters: number;
  sidewalkExtraMeters: number;
  curbLipExtraMeters: number;
  elevationY: number;
  maxMiterRatio: number;
  doubleYellowCenter: boolean;
  dashedCenter: boolean;
  dashedEdgeLanes: boolean;
  crosswalkStripes: number;
}

export const ROAD_CLASS_DATASET: Record<RoadRenderClass, RoadClassStyleSpec> = {
  major: {
    halfWidthMeters: 4.35,
    onewayHalfWidthMeters: 3.65,
    sidewalkExtraMeters: 2.35,
    curbLipExtraMeters: 0.42,
    elevationY: ELEVATION_LAYERS.ROAD_MAJOR,
    maxMiterRatio: 2.0,
    doubleYellowCenter: true,
    dashedCenter: false,
    dashedEdgeLanes: true,
    crosswalkStripes: 5,
  },
  tertiary: {
    halfWidthMeters: 3.25,
    onewayHalfWidthMeters: 2.95,
    sidewalkExtraMeters: 1.95,
    curbLipExtraMeters: 0.36,
    elevationY: ELEVATION_LAYERS.ROAD_TERTIARY,
    maxMiterRatio: 1.9,
    doubleYellowCenter: false,
    dashedCenter: true,
    dashedEdgeLanes: false,
    crosswalkStripes: 4,
  },
  minor: {
    halfWidthMeters: 2.45,
    onewayHalfWidthMeters: 2.25,
    sidewalkExtraMeters: 1.45,
    curbLipExtraMeters: 0.28,
    elevationY: ELEVATION_LAYERS.ROAD_MINOR,
    maxMiterRatio: 1.8,
    doubleYellowCenter: false,
    dashedCenter: false,
    dashedEdgeLanes: false,
    crosswalkStripes: 3,
  },
  service: {
    halfWidthMeters: 1.85,
    onewayHalfWidthMeters: 1.85,
    sidewalkExtraMeters: 0.45,
    curbLipExtraMeters: 0.18,
    elevationY: ELEVATION_LAYERS.ROAD_SERVICE,
    maxMiterRatio: 1.6,
    doubleYellowCenter: false,
    dashedCenter: false,
    dashedEdgeLanes: false,
    crosswalkStripes: 0,
  },
  path: {
    halfWidthMeters: 0.95,
    onewayHalfWidthMeters: 0.95,
    sidewalkExtraMeters: 0.0,
    curbLipExtraMeters: 0.0,
    elevationY: ELEVATION_LAYERS.PATH,
    maxMiterRatio: 1.5,
    doubleYellowCenter: false,
    dashedCenter: false,
    dashedEdgeLanes: false,
    crosswalkStripes: 0,
  },
};

export const RAIL_STYLE_DATASET = {
  ballastHalfWidth: 1.65,
  railGaugeHalf: 0.56,
  railCrownHalfWidth: 0.12,
  elevationY: ELEVATION_LAYERS.URBAN_BLOCK + 0.09,
  tieSpacingMeters: 2.2,
} as const;

export const BRIDGE_STYLE_DATASET = {
  deckRaiseMeters: 0.16,
  parapetHalfWidth: 0.26,
  parapetHeight: 0.65,
} as const;
