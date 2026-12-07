import type { LandmarkKind } from '../map/types';

export const ELEVATION_LAYERS = {
  WATER: 0.0,
  WATERWAY: 0.02,
  ROCK: 0.08,
  PARK: 0.12,
  PITCH: 0.17,
  PLAZA: 0.21,
  URBAN_BLOCK: 0.05,
  SIDEWALK: 0.26,
  PATH: 0.28,
  CURB: 0.33,
  ROAD_SERVICE: 0.37,
  ROAD_MINOR: 0.42,
  ROAD_TERTIARY: 0.48,
  ROAD_MAJOR: 0.54,
  BORDER: 0.62,
  PIER_TOP: 0.72,
  BUILDING_BASE_OFFSET: 0.38,
  BUILDING_GROUND_ANCHOR: -0.22,
} as const;

export const MAP_COLORS = {
  skyZenith: '#5a96d4',
  skyHorizon: '#deebf5',
  skyGround: '#c8d4de',
  worldGround: '#e4e0d5',
  waterSurface: '#68c4ec', // Luminous light-blue sea & ocean
  waterwaySurface: '#6cc8ef',
  roadAsphalt: '#2f3745',
  roadSidewalk: '#ddd6c2',
  roadCurb: '#ebe5d4',
  roadYellowLine: '#ebc244',
  roadWhiteLine: '#f4f7fa',
  pathwayStone: '#c5bfb3',
  plazaPaver: '#beb7a8',
  pierTimber: '#c4baa8',
  railBallast: '#8b857b',
  railSteel: '#586373',
  bridgeParapet: '#d0c9ba',
  borderStroke: '#738194',
} as const;

export const ROOF_PALETTE = [
  '#4f596b',
  '#5d687a',
  '#465060',
  '#5a7c6e',
  '#7e5147',
] as const;

export interface ZoomTierSpec {
  minZoom: number;
  maxZoom: number;
  label: string;
  fetchRadius: number;
}

export const ZOOM_TIERS: ZoomTierSpec[] = [
  { minZoom: 1, maxZoom: 3, label: 'Global & Continental', fetchRadius: 2 },
  { minZoom: 4, maxZoom: 7, label: 'National & Maritime', fetchRadius: 2 },
  { minZoom: 8, maxZoom: 11, label: 'Metro & Regional', fetchRadius: 2 },
  { minZoom: 12, maxZoom: 16, label: 'Architectural Street 3D', fetchRadius: 1 },
];

export const LANDMARK_ACCENTS: Record<LandmarkKind, string> = {
  attraction: '#f5b942',
  park: '#4ade80',
  harbor: '#38bdf8',
  transit: '#60a5fa',
  district: '#e2e8f0',
  place: '#7dd3fc',
};

export const PROMINENT_LANDMARK_REGEX =
  /^(Helsinki Cathedral|Uspenski Cathedral|Central Railway Station|Market Square|Esplanadi Park|Senate Square|Parliament House|Finlandia Hall|National Museum|Oodi|Temppeliaukio|Eiffel Tower|Big Ben|Colosseum|Times Square|Burj Khalifa|Tokyo Tower|Marina Bay|Sydney Opera)/i;
