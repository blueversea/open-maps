import type { FacadeTone, RoofStyle } from '../map/types';

export type BiomeId =
  | 'nordic'
  | 'historic-euro'
  | 'glass-metro'
  | 'tropical-coast'
  | 'east-asia'
  | 'desert-modern';

export interface WorldCityEntry {
  name: string;
  country: string;
  lat: number;
  lon: number;
  tier: 1 | 2 | 3;
  maxTowerH: number;
  radiusMeters: number;
  biome: BiomeId;
}

export interface BiomeStyleSpec {
  id: BiomeId;
  worldGround: string;
  urbanBlockGround: string;
  parkGrass: string;
  defaultTones: FacadeTone[];
  preferredRoofs: RoofStyle[];
  towerRatio: number;
}

export const BIOME_PRESETS: Record<BiomeId, BiomeStyleSpec> = {
  nordic: {
    id: 'nordic',
    worldGround: '#e4e0d5',
    urbanBlockGround: '#dad5c8',
    parkGrass: '#528f39',
    defaultTones: ['ivory', 'butter', 'lavender', 'peach', 'sky', 'mint', 'terracotta', 'rose'],
    preferredRoofs: ['mansard', 'hipped', 'gabled'],
    towerRatio: 0.08,
  },
  'historic-euro': {
    id: 'historic-euro',
    worldGround: '#e6dfd3',
    urbanBlockGround: '#dbd3c5',
    parkGrass: '#56933d',
    defaultTones: ['ivory', 'peach', 'butter', 'lavender', 'terracotta', 'rose'],
    preferredRoofs: ['mansard', 'hipped', 'gabled'],
    towerRatio: 0.10,
  },
  'glass-metro': {
    id: 'glass-metro',
    worldGround: '#dfe2e5',
    urbanBlockGround: '#d4d8dd',
    parkGrass: '#4e9141',
    defaultTones: ['sky', 'ivory', 'lavender', 'mint', 'peach'],
    preferredRoofs: ['flat', 'flat', 'hipped'],
    towerRatio: 0.45,
  },
  'tropical-coast': {
    id: 'tropical-coast',
    worldGround: '#ebe3cf',
    urbanBlockGround: '#e2d9c4',
    parkGrass: '#549c3a',
    defaultTones: ['ivory', 'sky', 'peach', 'mint', 'butter', 'rose'],
    preferredRoofs: ['flat', 'hipped', 'gabled'],
    towerRatio: 0.38,
  },
  'east-asia': {
    id: 'east-asia',
    worldGround: '#e0e3e6',
    urbanBlockGround: '#d5d9de',
    parkGrass: '#4c943e',
    defaultTones: ['ivory', 'sky', 'lavender', 'mint', 'butter'],
    preferredRoofs: ['flat', 'flat', 'hipped'],
    towerRatio: 0.48,
  },
  'desert-modern': {
    id: 'desert-modern',
    worldGround: '#ece0c7',
    urbanBlockGround: '#e3d5b7',
    parkGrass: '#5b9841',
    defaultTones: ['ivory', 'peach', 'butter', 'sky'],
    preferredRoofs: ['flat', 'flat', 'dome'],
    towerRatio: 0.42,
  },
};

export const WORLD_CITIES_DATASET: WorldCityEntry[] = [
  // Northern & Western Europe
  { name: 'Helsinki', country: 'Finland', lat: 60.1699, lon: 24.9384, tier: 1, maxTowerH: 95, radiusMeters: 9500, biome: 'nordic' },
  { name: 'Stockholm', country: 'Sweden', lat: 59.3293, lon: 18.0686, tier: 1, maxTowerH: 110, radiusMeters: 11000, biome: 'nordic' },
  { name: 'Oslo', country: 'Norway', lat: 59.9139, lon: 10.7522, tier: 2, maxTowerH: 105, radiusMeters: 8500, biome: 'nordic' },
  { name: 'Copenhagen', country: 'Denmark', lat: 55.6761, lon: 12.5683, tier: 1, maxTowerH: 100, radiusMeters: 9500, biome: 'nordic' },
  { name: 'Tallinn', country: 'Estonia', lat: 59.437, lon: 24.7536, tier: 2, maxTowerH: 95, radiusMeters: 6500, biome: 'nordic' },
  { name: 'Riga', country: 'Latvia', lat: 56.9496, lon: 24.1052, tier: 2, maxTowerH: 90, radiusMeters: 6500, biome: 'nordic' },
  { name: 'London', country: 'UK', lat: 51.5074, lon: -0.1278, tier: 1, maxTowerH: 260, radiusMeters: 18000, biome: 'historic-euro' },
  { name: 'Paris', country: 'France', lat: 48.8566, lon: 2.3522, tier: 1, maxTowerH: 210, radiusMeters: 16000, biome: 'historic-euro' },
  { name: 'Berlin', country: 'Germany', lat: 52.52, lon: 13.405, tier: 1, maxTowerH: 155, radiusMeters: 15000, biome: 'historic-euro' },
  { name: 'Frankfurt', country: 'Germany', lat: 50.1109, lon: 8.6821, tier: 2, maxTowerH: 240, radiusMeters: 9500, biome: 'glass-metro' },
  { name: 'Amsterdam', country: 'Netherlands', lat: 52.3676, lon: 4.9041, tier: 1, maxTowerH: 135, radiusMeters: 9500, biome: 'historic-euro' },
  { name: 'Madrid', country: 'Spain', lat: 40.4168, lon: -3.7038, tier: 1, maxTowerH: 220, radiusMeters: 13000, biome: 'historic-euro' },
  { name: 'Barcelona', country: 'Spain', lat: 41.3874, lon: 2.1686, tier: 1, maxTowerH: 150, radiusMeters: 11000, biome: 'historic-euro' },
  { name: 'Rome', country: 'Italy', lat: 41.9028, lon: 12.4964, tier: 1, maxTowerH: 85, radiusMeters: 12000, biome: 'historic-euro' },
  { name: 'Milan', country: 'Italy', lat: 45.4642, lon: 9.19, tier: 2, maxTowerH: 205, radiusMeters: 10000, biome: 'historic-euro' },
  { name: 'Vienna', country: 'Austria', lat: 48.2082, lon: 16.3738, tier: 1, maxTowerH: 175, radiusMeters: 10500, biome: 'historic-euro' },
  { name: 'Warsaw', country: 'Poland', lat: 52.2297, lon: 21.0122, tier: 1, maxTowerH: 230, radiusMeters: 11000, biome: 'historic-euro' },
  { name: 'Moscow', country: 'Russia', lat: 55.7558, lon: 37.6173, tier: 1, maxTowerH: 280, radiusMeters: 18000, biome: 'historic-euro' },
  { name: 'Saint Petersburg', country: 'Russia', lat: 59.9311, lon: 30.3609, tier: 1, maxTowerH: 140, radiusMeters: 13000, biome: 'nordic' },
  { name: 'Istanbul', country: 'Turkey', lat: 41.0082, lon: 28.9784, tier: 1, maxTowerH: 210, radiusMeters: 16000, biome: 'historic-euro' },

  // North & South America
  { name: 'New York', country: 'USA', lat: 40.7128, lon: -74.006, tier: 1, maxTowerH: 340, radiusMeters: 20000, biome: 'glass-metro' },
  { name: 'Miami', country: 'USA', lat: 25.7718, lon: -80.1886, tier: 1, maxTowerH: 235, radiusMeters: 13000, biome: 'tropical-coast' },
  { name: 'Chicago', country: 'USA', lat: 41.8781, lon: -87.6298, tier: 1, maxTowerH: 310, radiusMeters: 15000, biome: 'glass-metro' },
  { name: 'San Francisco', country: 'USA', lat: 37.7749, lon: -122.4194, tier: 1, maxTowerH: 250, radiusMeters: 11000, biome: 'glass-metro' },
  { name: 'Los Angeles', country: 'USA', lat: 34.0522, lon: -118.2437, tier: 1, maxTowerH: 240, radiusMeters: 20000, biome: 'tropical-coast' },
  { name: 'Toronto', country: 'Canada', lat: 43.6532, lon: -79.3832, tier: 1, maxTowerH: 270, radiusMeters: 14000, biome: 'glass-metro' },
  { name: 'Mexico City', country: 'Mexico', lat: 19.4326, lon: -99.1332, tier: 1, maxTowerH: 215, radiusMeters: 18000, biome: 'tropical-coast' },
  { name: 'São Paulo', country: 'Brazil', lat: -23.5505, lon: -46.6333, tier: 1, maxTowerH: 210, radiusMeters: 20000, biome: 'tropical-coast' },
  { name: 'Rio de Janeiro', country: 'Brazil', lat: -22.9068, lon: -43.1729, tier: 1, maxTowerH: 155, radiusMeters: 14000, biome: 'tropical-coast' },
  { name: 'Buenos Aires', country: 'Argentina', lat: -34.6037, lon: -58.3816, tier: 1, maxTowerH: 195, radiusMeters: 16000, biome: 'historic-euro' },
  { name: 'Santiago', country: 'Chile', lat: -33.4489, lon: -70.6693, tier: 1, maxTowerH: 225, radiusMeters: 13000, biome: 'glass-metro' },
  { name: 'Bogotá', country: 'Colombia', lat: 4.711, lon: -74.0721, tier: 1, maxTowerH: 175, radiusMeters: 12000, biome: 'tropical-coast' },

  // Asia, Middle East, Africa, Oceania
  { name: 'Tokyo', country: 'Japan', lat: 35.6762, lon: 139.6503, tier: 1, maxTowerH: 280, radiusMeters: 22000, biome: 'east-asia' },
  { name: 'Osaka', country: 'Japan', lat: 34.6937, lon: 135.5023, tier: 2, maxTowerH: 220, radiusMeters: 14000, biome: 'east-asia' },
  { name: 'Seoul', country: 'South Korea', lat: 37.5665, lon: 126.978, tier: 1, maxTowerH: 270, radiusMeters: 17000, biome: 'east-asia' },
  { name: 'Beijing', country: 'China', lat: 39.9042, lon: 116.4074, tier: 1, maxTowerH: 275, radiusMeters: 21000, biome: 'east-asia' },
  { name: 'Shanghai', country: 'China', lat: 31.2304, lon: 121.4737, tier: 1, maxTowerH: 340, radiusMeters: 21000, biome: 'east-asia' },
  { name: 'Hong Kong', country: 'China', lat: 22.3193, lon: 114.1694, tier: 1, maxTowerH: 310, radiusMeters: 12000, biome: 'east-asia' },
  { name: 'Taipei', country: 'Taiwan', lat: 25.033, lon: 121.5654, tier: 1, maxTowerH: 260, radiusMeters: 11000, biome: 'east-asia' },
  { name: 'Singapore', country: 'Singapore', lat: 1.3521, lon: 103.8198, tier: 1, maxTowerH: 265, radiusMeters: 13000, biome: 'tropical-coast' },
  { name: 'Jakarta', country: 'Indonesia', lat: -6.2088, lon: 106.8456, tier: 1, maxTowerH: 250, radiusMeters: 19000, biome: 'tropical-coast' },
  { name: 'Surabaya', country: 'Indonesia', lat: -7.2575, lon: 112.7521, tier: 2, maxTowerH: 155, radiusMeters: 11000, biome: 'tropical-coast' },
  { name: 'Bangkok', country: 'Thailand', lat: 13.7563, lon: 100.5018, tier: 1, maxTowerH: 245, radiusMeters: 16000, biome: 'tropical-coast' },
  { name: 'Kuala Lumpur', country: 'Malaysia', lat: 3.139, lon: 101.6869, tier: 1, maxTowerH: 280, radiusMeters: 13000, biome: 'tropical-coast' },
  { name: 'Manila', country: 'Philippines', lat: 14.5995, lon: 120.9842, tier: 1, maxTowerH: 215, radiusMeters: 15000, biome: 'tropical-coast' },
  { name: 'Mumbai', country: 'India', lat: 19.076, lon: 72.8777, tier: 1, maxTowerH: 245, radiusMeters: 16000, biome: 'tropical-coast' },
  { name: 'New Delhi', country: 'India', lat: 28.6139, lon: 77.209, tier: 1, maxTowerH: 165, radiusMeters: 18000, biome: 'tropical-coast' },
  { name: 'Dubai', country: 'UAE', lat: 25.2048, lon: 55.2708, tier: 1, maxTowerH: 380, radiusMeters: 15000, biome: 'desert-modern' },
  { name: 'Riyadh', country: 'Saudi Arabia', lat: 24.7136, lon: 46.6753, tier: 1, maxTowerH: 255, radiusMeters: 15000, biome: 'desert-modern' },
  { name: 'Cairo', country: 'Egypt', lat: 30.0444, lon: 31.2357, tier: 1, maxTowerH: 145, radiusMeters: 17000, biome: 'desert-modern' },
  { name: 'Lagos', country: 'Nigeria', lat: 6.5244, lon: 3.3792, tier: 1, maxTowerH: 140, radiusMeters: 15000, biome: 'tropical-coast' },
  { name: 'Nairobi', country: 'Kenya', lat: -1.2921, lon: 36.8219, tier: 2, maxTowerH: 165, radiusMeters: 10000, biome: 'tropical-coast' },
  { name: 'Johannesburg', country: 'South Africa', lat: -26.2041, lon: 28.0473, tier: 1, maxTowerH: 190, radiusMeters: 14000, biome: 'glass-metro' },
  { name: 'Sydney', country: 'Australia', lat: -33.8688, lon: 151.2093, tier: 1, maxTowerH: 245, radiusMeters: 14000, biome: 'glass-metro' },
  { name: 'Melbourne', country: 'Australia', lat: -37.8136, lon: 144.9631, tier: 1, maxTowerH: 255, radiusMeters: 14000, biome: 'glass-metro' },
];

export function resolveRegionalBiome(lat: number, lon: number): BiomeStyleSpec {
  // Prefer nearest curated global metro within 2.5 degrees
  let bestCity: WorldCityEntry | null = null;
  let bestDistSq = 6.25;
  for (let i = 0; i < WORLD_CITIES_DATASET.length; i++) {
    const c = WORLD_CITIES_DATASET[i];
    const dLat = c.lat - lat;
    const dLon = c.lon - lon;
    const dSq = dLat * dLat + dLon * dLon;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestCity = c;
    }
  }
  if (bestCity) return BIOME_PRESETS[bestCity.biome];

  const absLat = Math.abs(lat);
  if (absLat >= 54) return BIOME_PRESETS.nordic;
  if (absLat <= 24) return BIOME_PRESETS['tropical-coast'];
  if (lon >= 100 && lon <= 150 && lat >= 20 && lat <= 46) return BIOME_PRESETS['east-asia'];
  if (lon >= -12 && lon <= 40 && lat >= 36 && lat < 54) return BIOME_PRESETS['historic-euro'];
  if (lon >= 15 && lon <= 65 && lat >= 14 && lat <= 35) return BIOME_PRESETS['desert-modern'];
  return BIOME_PRESETS['glass-metro'];
}

export function tileLatFromY(z: number, y: number): number {
  const n = Math.pow(2, z);
  const latRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / n)));
  return (latRad * 180) / Math.PI;
}

export function tileLonFromX(z: number, x: number): number {
  const n = Math.pow(2, z);
  return ((x + 0.5) / n) * 360 - 180;
}

export function getCitiesInTileBounds(
  coord: { z: number; x: number; y: number },
  origin: { zoom: number; originTileX: number; originTileY: number; metersPerTile: number }
): Array<{ city: WorldCityEntry; x: number; z: number }> {
  const n = Math.pow(2, coord.z);
  const worldMeters = origin.metersPerTile * Math.pow(2, origin.zoom);
  const nOrig = Math.pow(2, origin.zoom);
  const ox = origin.originTileX / nOrig;
  const oz = origin.originTileY / nOrig;

  const out: Array<{ city: WorldCityEntry; x: number; z: number }> = [];
  for (let i = 0; i < WORLD_CITIES_DATASET.length; i++) {
    const c = WORLD_CITIES_DATASET[i];
    const mx = (c.lon + 180) / 360;
    const latRad = (c.lat * Math.PI) / 180;
    const mz = (1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2;

    const tx = mx * n;
    const ty = mz * n;
    if (tx >= coord.x - 0.15 && tx <= coord.x + 1.15 && ty >= coord.y - 0.15 && ty <= coord.y + 1.15) {
      out.push({
        city: c,
        x: (mx - ox) * worldMeters,
        z: (mz - oz) * worldMeters,
      });
    }
  }
  return out;
}
