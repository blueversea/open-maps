import { PbfReader } from 'pbf';
import { VectorTile, classifyRings } from '@mapbox/vector-tile';
import {
  classifyBuildingArchitecture,
  getCitiesInTileBounds,
  mapOsmColourToTone as mapDatasetColourToTone,
  PROMINENT_LANDMARK_REGEX,
  resolveRegionalBiome,
  selectRegionalTreeKind,
  tileLonFromX,
  type BiomeId,
} from '../dataset';
import type {
  FacadeTone,
  LandmarkKind,
  LandmarkSpec,
  Point2D,
  RoofStyle,
  TreeSpec,
} from './types';

export interface TileCoord {
  z: number;
  x: number;
  y: number;
}

export interface MercatorOrigin {
  zoom: number;
  originTileX: number;
  originTileY: number;
  metersPerTile: number;
  lat: number;
  lon?: number;
}

export interface OsmBuildingPoly {
  outer: Point2D[];
  holes: Point2D[][];
  minHeight: number;
  height: number;
  floors: number;
  hasGroundFloor: boolean;
  tone: FacadeTone;
  roofStyle: RoofStyle;
  roofColor: string;
  isSolidPart: boolean;
  solidColor?: string;
  seed: number;
}

export interface OsmRoadLine {
  points: Point2D[];
  roadClass: 'major' | 'tertiary' | 'minor' | 'service' | 'path';
  oneway: boolean;
  isBridge: boolean;
}

export interface OsmPolygonFeature {
  outer: Point2D[];
  holes: Point2D[][];
}

export interface DecodedCityNode {
  name: string;
  x: number;
  z: number;
  maxTowerH: number;
  radiusMeters: number;
  tier: 1 | 2 | 3;
  biome: BiomeId;
}

export interface DecodedOsmTile {
  key: string;
  coord: TileCoord;
  tileMeters: number;
  biomeId: BiomeId;
  buildings: OsmBuildingPoly[];
  roads: OsmRoadLine[];
  railways: Point2D[][];
  borders: Point2D[][];
  waterways: Point2D[][];
  urbanBlocks: OsmPolygonFeature[];
  cityNodes: DecodedCityNode[];
  plazas: OsmPolygonFeature[];
  piers: OsmPolygonFeature[];
  parks: OsmPolygonFeature[];
  rocks: OsmPolygonFeature[];
  pitches: OsmPolygonFeature[];
  waters: OsmPolygonFeature[];
  trees: TreeSpec[];
  landmarks: LandmarkSpec[];
}

const EARTH_CIRCUMFERENCE = 40075016.68557849;

export function latLonToTileFloat(lat: number, lon: number, zoom: number): { x: number; y: number } {
  const n = Math.pow(2, zoom);
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, lat));
  const x = ((lon + 180) / 360) * n;
  const latRad = (clampedLat * Math.PI) / 180;
  const y =
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  return { x, y };
}

export function computeMetersPerWorld(lat: number): number {
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, lat));
  return EARTH_CIRCUMFERENCE * Math.cos((clampedLat * Math.PI) / 180);
}

export function createMercatorOrigin(lat: number, lon: number, zoom: number): MercatorOrigin {
  const { x, y } = latLonToTileFloat(lat, lon, zoom);
  const metersPerTile = computeMetersPerWorld(lat) / Math.pow(2, zoom);
  return {
    zoom,
    originTileX: x,
    originTileY: y,
    metersPerTile,
    lat,
    lon,
  };
}

export function createTileCenterOrigin(
  coord: TileCoord,
  metersPerWorld: number,
  lat: number,
  lon?: number
): MercatorOrigin {
  return {
    zoom: coord.z,
    originTileX: coord.x + 0.5,
    originTileY: coord.y + 0.5,
    metersPerTile: metersPerWorld / Math.pow(2, coord.z),
    lat,
    lon: lon ?? tileLonFromX(coord.z, coord.x),
  };
}

export function computeZoomForDistance(
  camDist: number,
  metersPerWorld: number,
  fovDeg = 34
): { effectiveZoom: number; fetchZoom: number } {
  const safeDist = Math.max(12, camDist);
  const viewH = 2 * safeDist * Math.tan(((fovDeg * 0.5) * Math.PI) / 180);
  const idealTileMeters = Math.max(40, viewH * 5.2);
  const rawZ = Math.log2(metersPerWorld / idealTileMeters);
  const effectiveZoom = Math.max(1, Math.min(16, Math.round(rawZ * 10) / 10));
  // OpenFreeMap z=13 omits ~99% of buildings; bridge seamlessly between z=12 (urban blocks + roads) and z=14 (full 3D)
  const fetchZoom = rawZ >= 12.2 ? 14 : Math.max(1, Math.min(12, Math.round(rawZ)));
  return { effectiveZoom, fetchZoom };
}

export function tilePixelToMeters(
  px: number,
  py: number,
  extent: number,
  tile: TileCoord,
  origin: MercatorOrigin
): Point2D {
  const worldMeters = origin.metersPerTile * Math.pow(2, origin.zoom);
  const nTile = Math.pow(2, tile.z);
  const nOrig = Math.pow(2, origin.zoom);
  const mx = (tile.x + px / extent) / nTile;
  const my = (tile.y + py / extent) / nTile;
  const ox = origin.originTileX / nOrig;
  const oz = origin.originTileY / nOrig;
  return {
    x: (mx - ox) * worldMeters,
    z: (my - oz) * worldMeters,
  };
}

export function metersToTileCoord(
  x: number,
  z: number,
  origin: MercatorOrigin,
  targetZoom = origin.zoom
): TileCoord {
  const worldMeters = origin.metersPerTile * Math.pow(2, origin.zoom);
  const nOrig = Math.pow(2, origin.zoom);
  const nTarget = Math.pow(2, targetZoom);
  const mx = origin.originTileX / nOrig + x / worldMeters;
  const my = origin.originTileY / nOrig + z / worldMeters;
  return {
    z: targetZoom,
    x: Math.floor(mx * nTarget),
    y: Math.floor(my * nTarget),
  };
}

export function signedRingArea(pts: Point2D[]): number {
  if (pts.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a.x * b.z - b.x * a.z;
  }
  return sum * 0.5;
}

export function ensureCCW(pts: Point2D[]): Point2D[] {
  return signedRingArea(pts) > 0 ? [...pts].reverse() : [...pts];
}

export function ensureCW(pts: Point2D[]): Point2D[] {
  return signedRingArea(pts) < 0 ? [...pts].reverse() : [...pts];
}

export function pointInRing(pt: Point2D, ring: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x;
    const zi = ring[i].z;
    const xj = ring[j].x;
    const zj = ring[j].z;
    const intersect =
      zi > pt.z !== zj > pt.z && pt.x < ((xj - xi) * (pt.z - zi)) / (zj - zi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function pointInPolyWithHoles(pt: Point2D, poly: OsmPolygonFeature): boolean {
  if (!pointInRing(pt, poly.outer)) return false;
  for (const h of poly.holes) {
    if (pointInRing(pt, h)) return false;
  }
  return true;
}

export function hashSeed(a: number, b: number, c: number): number {
  const h = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453;
  return h - Math.floor(h);
}

export function mapOsmColourToTone(colour: unknown, seed: number, isTower = false): FacadeTone {
  return mapDatasetColourToTone(colour, seed, isTower);
}

function cleanRingPoints(
  ring: Array<{ x: number; y: number }>,
  extent: number,
  tile: TileCoord,
  origin: MercatorOrigin,
  minDist = 0.45
): Point2D[] {
  const pts: Point2D[] = [];
  for (const pt of ring) {
    const m = tilePixelToMeters(pt.x, pt.y, extent, tile, origin);
    const prev = pts[pts.length - 1];
    if (!prev || Math.hypot(m.x - prev.x, m.z - prev.z) > minDist) {
      pts.push(m);
    }
  }
  if (
    pts.length > 2 &&
    Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].z - pts[pts.length - 1].z) < minDist
  ) {
    pts.pop();
  }
  return pts;
}

function simplifyPolyline(pts: Point2D[], tolerance: number): Point2D[] {
  if (pts.length <= 2) return pts;
  const out: Point2D[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = out[out.length - 1];
    const b = pts[i];
    const c = pts[i + 1];
    const dx = c.x - a.x;
    const dz = c.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.01) continue;
    const perpDist = Math.abs((b.x - a.x) * dz - (b.z - a.z) * dx) / len;
    if (perpDist > tolerance) {
      out.push(b);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

export function decodeOsmVectorTile(
  buffer: Uint8Array,
  coord: TileCoord,
  origin: MercatorOrigin
): DecodedOsmTile {
  const key = `${coord.z}/${coord.x}/${coord.y}`;
  const worldMeters = origin.metersPerTile * Math.pow(2, origin.zoom);
  const tileMeters = worldMeters / Math.pow(2, coord.z);
  const tile = new VectorTile(new PbfReader(buffer));

  const tileLon = origin.lon ?? tileLonFromX(coord.z, coord.x);
  const biome = resolveRegionalBiome(origin.lat, tileLon);

  const cityNodes: DecodedCityNode[] = getCitiesInTileBounds(coord, origin).map((c) => ({
    name: c.city.name,
    x: c.x,
    z: c.z,
    maxTowerH: c.city.maxTowerH,
    radiusMeters: c.city.radiusMeters,
    tier: c.city.tier,
    biome: c.city.biome,
  }));

  const buildings: OsmBuildingPoly[] = [];
  const roads: OsmRoadLine[] = [];
  const railways: Point2D[][] = [];
  const borders: Point2D[][] = [];
  const waterways: Point2D[][] = [];
  const urbanBlocks: OsmPolygonFeature[] = [];
  const plazas: OsmPolygonFeature[] = [];
  const piers: OsmPolygonFeature[] = [];
  const parks: OsmPolygonFeature[] = [];
  const rocks: OsmPolygonFeature[] = [];
  const pitches: OsmPolygonFeature[] = [];
  const waters: OsmPolygonFeature[] = [];
  const trees: TreeSpec[] = [];
  const landmarks: LandmarkSpec[] = [];

  const isDetailZoom = coord.z >= 14;
  const isCityZoom = coord.z >= 12;
  const polyMinDist = isDetailZoom ? 0.45 : Math.max(1.2, tileMeters / 720);
  const polyMinArea = isDetailZoom ? 20 : tileMeters * tileMeters * 5e-6;
  const roadMinDist = isDetailZoom ? 1.35 : Math.max(2.0, tileMeters / 540);
  const roadTol = isDetailZoom ? 0.34 : Math.max(0.8, tileMeters / 1200);

  // 1. Buildings (z >= 13; full 3D parts at z >= 14)
  const bLayer = coord.z >= 13 ? tile.layers.building : undefined;
  const buildingCenters: Array<{ x: number; z: number; h: number }> = [];
  if (bLayer) {
    for (let i = 0; i < bLayer.length; i++) {
      const feat = bLayer.feature(i);
      if (feat.type !== 3) continue;
      if (feat.properties.hide_3d === true) continue;

      const rawH = Number(feat.properties.render_height ?? 14);
      const rawMinH = Number(feat.properties.render_min_height ?? 0);
      const minHeight = Number.isFinite(rawMinH) && rawMinH > 0 ? Math.min(280, rawMinH) : 0;
      const height = Number.isFinite(rawH)
        ? Math.max(minHeight + 0.65, Math.min(340, rawH))
        : Math.max(minHeight + 4, 14);
      const partSpan = height - minHeight;
      const floors = Math.max(1, Math.min(95, Math.round(partSpan / 3.35)));
      const colourProp = feat.properties.colour;
      const colourStr = typeof colourProp === 'string' ? colourProp.trim().toLowerCase() : '';

      const classified = classifyRings(feat.loadGeometry());
      for (let pIdx = 0; pIdx < classified.length; pIdx++) {
        const rings = classified[pIdx];
        if (!rings || rings.length === 0) continue;

        const outer = ensureCCW(cleanRingPoints(rings[0], bLayer.extent, coord, origin, 0.45));
        const area = Math.abs(signedRingArea(outer));
        const minArea = minHeight > 0 || colourStr.length > 0 ? 1.5 : 16;
        if (outer.length < 3 || area < minArea) continue;

        const holes: Point2D[][] = [];
        for (let hIdx = 1; hIdx < rings.length; hIdx++) {
          const hole = ensureCW(cleanRingPoints(rings[hIdx], bLayer.extent, coord, origin, 0.45));
          if (hole.length >= 3 && Math.abs(signedRingArea(hole)) >= 10) {
            holes.push(hole);
          }
        }

        const cx = outer.reduce((s, p) => s + p.x, 0) / outer.length;
        const cz = outer.reduce((s, p) => s + p.z, 0) / outer.length;
        const seed = hashSeed(Math.round(cx), Math.round(cz), i + pIdx * 13);

        const arch = classifyBuildingArchitecture({
          colourStr,
          colourProp,
          minHeight,
          height,
          area,
          outerLen: outer.length,
          holesCount: holes.length,
          floors,
          seed,
          isDetailZoom,
          biome,
        });

        buildingCenters.push({ x: cx, z: cz, h: height });

        buildings.push({
          outer,
          holes,
          minHeight,
          height,
          floors,
          hasGroundFloor: minHeight === 0,
          tone: arch.tone,
          roofStyle: arch.roofStyle,
          roofColor: arch.roofColor,
          isSolidPart: arch.isSolidPart,
          solidColor: arch.solidColor,
          seed,
        });
      }
    }
  }

  // 2. Transportation & Railways (full multi-zoom hierarchy across z=3..14)
  const tLayer = coord.z >= 3 ? tile.layers.transportation : undefined;
  if (tLayer) {
    for (let i = 0; i < tLayer.length; i++) {
      const feat = tLayer.feature(i);
      const cls = String(feat.properties.class ?? '');
      const subRoad = String(feat.properties.subclass ?? '');

      if (feat.type === 3 && isDetailZoom) {
        if (cls !== 'path' && cls !== 'pier' && cls !== 'bridge') continue;
        if (cls === 'path' && subRoad !== 'pedestrian' && subRoad !== 'platform') continue;
        const classified = classifyRings(feat.loadGeometry());
        for (const rings of classified) {
          const outer = ensureCCW(cleanRingPoints(rings[0], tLayer.extent, coord, origin, 0.45));
          if (outer.length < 3 || Math.abs(signedRingArea(outer)) < 16) continue;
          const holes = rings
            .slice(1)
            .map((r) => ensureCW(cleanRingPoints(r, tLayer.extent, coord, origin, 0.45)))
            .filter((h) => h.length >= 3);
          const poly: OsmPolygonFeature = { outer, holes };
          if (cls === 'pier') piers.push(poly);
          else plazas.push(poly);
        }
        continue;
      }

      if (feat.type !== 2) continue;

      if (cls === 'rail' && coord.z >= 10) {
        const geom = feat.loadGeometry();
        for (const line of geom) {
          const pts: Point2D[] = [];
          for (const pt of line) {
            const m = tilePixelToMeters(pt.x, pt.y, tLayer.extent, coord, origin);
            const prev = pts[pts.length - 1];
            if (!prev || Math.hypot(m.x - prev.x, m.z - prev.z) > roadMinDist) {
              pts.push(m);
            }
          }
          const simplified = simplifyPolyline(pts, roadTol);
          if (simplified.length >= 2) railways.push(simplified);
        }
        continue;
      }

      if (
        cls === 'rail' ||
        cls === 'ferry' ||
        cls === 'transit' ||
        cls.endsWith('_construction')
      ) {
        continue;
      }

      let roadClass: OsmRoadLine['roadClass'] = 'minor';
      if (cls === 'motorway' || cls === 'trunk') {
        roadClass = 'major';
      } else if (cls === 'primary') {
        if (coord.z < 5) continue;
        roadClass = 'major';
      } else if (cls === 'secondary') {
        if (coord.z < 7) continue;
        roadClass = 'major';
      } else if (cls === 'tertiary') {
        if (coord.z < 10) continue;
        roadClass = 'tertiary';
      } else if (cls === 'minor' || cls === 'bridge' || (cls === 'path' && subRoad === 'pedestrian')) {
        if (coord.z < 12) continue;
        roadClass = cls === 'path' ? 'service' : 'minor';
      } else if (cls === 'service') {
        if (coord.z < 13) continue;
        roadClass = 'service';
      } else if (cls === 'path' || cls === 'track') {
        if (coord.z < 13) continue;
        roadClass = 'path';
      } else {
        continue;
      }

      const oneway = Boolean(feat.properties.oneway);
      const isBridge = feat.properties.brunnel === 'bridge';

      const geom = feat.loadGeometry();
      for (const line of geom) {
        const pts: Point2D[] = [];
        for (const pt of line) {
          const m = tilePixelToMeters(pt.x, pt.y, tLayer.extent, coord, origin);
          const prev = pts[pts.length - 1];
          if (!prev || Math.hypot(m.x - prev.x, m.z - prev.z) > roadMinDist) {
            pts.push(m);
          }
        }
        const simplified = simplifyPolyline(pts, roadTol);
        if (simplified.length >= 2) {
          roads.push({ points: simplified, roadClass, oneway, isBridge });
        }
      }
    }
  }

  // 2b. Country & regional borders (z <= 11)
  const bdLayer = coord.z <= 11 ? tile.layers.boundary : undefined;
  if (bdLayer) {
    for (let i = 0; i < bdLayer.length; i++) {
      const feat = bdLayer.feature(i);
      if (feat.type !== 2) continue;
      if (Number(feat.properties.maritime ?? 0) === 1) continue;
      const admin = Number(feat.properties.admin_level ?? 99);
      if (coord.z <= 6 && admin > 2) continue;
      if (coord.z > 6 && admin > 4) continue;

      const geom = feat.loadGeometry();
      for (const line of geom) {
        const pts: Point2D[] = [];
        for (const pt of line) {
          const m = tilePixelToMeters(pt.x, pt.y, bdLayer.extent, coord, origin);
          const prev = pts[pts.length - 1];
          if (!prev || Math.hypot(m.x - prev.x, m.z - prev.z) > roadMinDist) {
            pts.push(m);
          }
        }
        const simplified = simplifyPolyline(pts, roadTol * 1.2);
        if (simplified.length >= 2) borders.push(simplified);
      }
    }
  }

  // 2c. Waterways (rivers & canals at z >= 5)
  const wwLayer = coord.z >= 5 ? tile.layers.waterway : undefined;
  if (wwLayer) {
    for (let i = 0; i < wwLayer.length; i++) {
      const feat = wwLayer.feature(i);
      if (feat.type !== 2) continue;
      const cls = String(feat.properties.class ?? '');
      if (coord.z < 11 && cls !== 'river' && cls !== 'canal') continue;
      const geom = feat.loadGeometry();
      for (const line of geom) {
        const pts: Point2D[] = [];
        for (const pt of line) {
          const m = tilePixelToMeters(pt.x, pt.y, wwLayer.extent, coord, origin);
          const prev = pts[pts.length - 1];
          if (!prev || Math.hypot(m.x - prev.x, m.z - prev.z) > roadMinDist) {
            pts.push(m);
          }
        }
        const simplified = simplifyPolyline(pts, roadTol);
        if (simplified.length >= 2) waterways.push(simplified);
      }
    }
  }

  // 3. Parks, Grass, Gardens, Bare Rock, Urban Landuse Blocks & Sports Pitches
  const spawnTreesInPoly = (
    poly: OsmPolygonFeature,
    featureIdx: number,
    isWood: boolean,
    salt: number
  ) => {
    if (coord.z < 10) return;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of poly.outer) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    const area = Math.abs(signedRingArea(poly.outer));
    const maxTotal = isDetailZoom ? 550 : 320;
    const perPolyCap = isDetailZoom ? 20 : 18;
    const areaDivisor = isDetailZoom ? 250 : Math.max(420, tileMeters * tileMeters * 0.00042);
    const targetCount = Math.min(perPolyCap, Math.max(1, Math.floor(area / areaDivisor)));
    const scaleBoost = isDetailZoom ? 1 : Math.min(9.5, Math.max(1.4, tileMeters / 560));

    for (let t = 0; t < targetCount * 2 && trees.length < maxTotal; t++) {
      const sx = hashSeed(featureIdx + salt, t, coord.x);
      const sz = hashSeed(t, featureIdx + salt, coord.y);
      const pt = {
        x: minX + sx * (maxX - minX),
        z: minZ + sz * (maxZ - minZ),
      };
      if (pointInPolyWithHoles(pt, poly)) {
        const rKind = hashSeed(pt.x, pt.z, 7 + salt);
        const kind = selectRegionalTreeKind(origin.lat, isWood, rKind, biome.id);
        trees.push({
          id: `${key}-tr-${salt}-${featureIdx}-${t}`,
          x: pt.x,
          z: pt.z,
          scale: (0.72 + hashSeed(pt.z, pt.x, 11 + salt) * 0.52) * scaleBoost,
          kind,
          toneIndex: Math.floor(hashSeed(pt.x, pt.z, 19 + salt) * 4),
        });
      }
    }
  };

  const lcLayer = coord.z >= 5 ? tile.layers.landcover : undefined;
  if (lcLayer) {
    for (let i = 0; i < lcLayer.length; i++) {
      const feat = lcLayer.feature(i);
      if (feat.type !== 3) continue;
      const cls = String(feat.properties.class ?? '');
      if (cls !== 'grass' && cls !== 'wood' && cls !== 'rock') continue;

      const classified = classifyRings(feat.loadGeometry());
      for (const rings of classified) {
        const outer = ensureCCW(cleanRingPoints(rings[0], lcLayer.extent, coord, origin, polyMinDist));
        if (outer.length < 3 || Math.abs(signedRingArea(outer)) < polyMinArea) continue;
        const holes = rings
          .slice(1)
          .map((r) => ensureCW(cleanRingPoints(r, lcLayer.extent, coord, origin, polyMinDist)))
          .filter((h) => h.length >= 3);
        const poly: OsmPolygonFeature = { outer, holes };
        if (cls === 'rock') {
          if (isCityZoom) rocks.push(poly);
          continue;
        }
        parks.push(poly);
        const isWood = cls === 'wood' || feat.properties.subclass === 'park';
        spawnTreesInPoly(poly, i, isWood, 11);
      }
    }
  }

  const luLayer = coord.z >= 8 ? tile.layers.landuse : undefined;
  if (luLayer) {
    for (let i = 0; i < luLayer.length; i++) {
      const feat = luLayer.feature(i);
      if (feat.type !== 3) continue;
      const cls = String(feat.properties.class ?? '');
      const isPitch = cls === 'pitch';
      const isGreen = cls === 'cemetery' || cls === 'park' || cls === 'meadow';
      const isUrban =
        cls === 'commercial' ||
        cls === 'residential' ||
        cls === 'industrial' ||
        cls === 'retail' ||
        cls === 'school' ||
        cls === 'university' ||
        cls === 'hospital';
      if (!isPitch && !isGreen && !isUrban) continue;

      const classified = classifyRings(feat.loadGeometry());
      for (const rings of classified) {
        const outer = ensureCCW(cleanRingPoints(rings[0], luLayer.extent, coord, origin, polyMinDist));
        if (outer.length < 3 || Math.abs(signedRingArea(outer)) < polyMinArea) continue;
        const holes = rings
          .slice(1)
          .map((r) => ensureCW(cleanRingPoints(r, luLayer.extent, coord, origin, polyMinDist)))
          .filter((h) => h.length >= 3);
        const poly: OsmPolygonFeature = { outer, holes };

        if (isPitch) {
          if (isDetailZoom) pitches.push(poly);
        } else if (isUrban) {
          urbanBlocks.push(poly);
        } else {
          parks.push(poly);
          spawnTreesInPoly(poly, i, cls === 'park', 307);
        }
      }
    }
  }

  // 4. Water bodies (ocean, sea, pond, river, canal) across ALL zoom levels 1..14
  const wLayer = tile.layers.water;
  if (wLayer) {
    const waterMinArea = isDetailZoom ? 25 : tileMeters * tileMeters * 2.5e-6;
    const waterMinDist = isDetailZoom ? 0.45 : Math.max(1.2, tileMeters / 820);
    for (let i = 0; i < wLayer.length; i++) {
      const feat = wLayer.feature(i);
      if (feat.type !== 3) continue;
      const classified = classifyRings(feat.loadGeometry());
      for (const rings of classified) {
        const outer = ensureCCW(cleanRingPoints(rings[0], wLayer.extent, coord, origin, waterMinDist));
        if (outer.length < 3 || Math.abs(signedRingArea(outer)) < waterMinArea) continue;
        const holes = rings
          .slice(1)
          .map((r) => ensureCW(cleanRingPoints(r, wLayer.extent, coord, origin, waterMinDist)))
          .filter((h) => h.length >= 3 && Math.abs(signedRingArea(h)) >= waterMinArea * 0.5);
        waters.push({ outer, holes });
      }
    }
  }

  // 5. Real OSM Landmarks (POI at z >= 14, Places at all zooms)
  const rawLandmarks: LandmarkSpec[] = [];
  const getLocalElevation = (x: number, z: number): number => {
    if (!isDetailZoom) return Math.max(18, tileMeters * 0.015);
    let maxH = 0;
    for (const bc of buildingCenters) {
      if (Math.abs(bc.x - x) < 42 && Math.abs(bc.z - z) < 42) {
        if (bc.h > maxH) maxH = bc.h;
      }
    }
    return maxH > 0 ? maxH + 10 : 16;
  };

  const poiLayer = isDetailZoom ? tile.layers.poi : undefined;
  if (poiLayer) {
    for (let i = 0; i < poiLayer.length; i++) {
      const feat = poiLayer.feature(i);
      if (feat.type !== 1) continue;
      const name = String(feat.properties.name_en ?? feat.properties.name ?? '').trim();
      if (!name || name.length > 34) continue;
      const cls = String(feat.properties.class ?? '');
      const sub = String(feat.properties.subclass ?? '');
      const rank = Number(feat.properties.rank ?? 99);

      let kind: LandmarkKind | null = null;
      let priority = 0;
      if (cls === 'place_of_worship' && rank <= 22) {
        kind = 'attraction';
        priority = 112 - rank;
      } else if (
        (['stadium', 'museum', 'monument', 'castle', 'theatre', 'arts_centre'].includes(cls) && rank <= 10) ||
        (cls === 'library' && sub !== 'books' && rank <= 4)
      ) {
        kind = 'attraction';
        priority = 104 - rank;
      } else if (cls === 'town_hall' && (sub === 'townhall' || sub === 'courthouse') && rank <= 10) {
        kind = 'attraction';
        priority = 92 - rank;
      } else if (cls === 'attraction' && rank <= 10 && !name.startsWith('The Crypt')) {
        kind = 'attraction';
        priority = 90 - rank;
      } else if (cls === 'harbor' && rank <= 8) {
        kind = 'harbor';
        priority = 84 - rank;
      } else if (cls === 'park' && rank <= 10) {
        kind = 'park';
        priority = 78 - rank;
      } else if (cls === 'railway' && sub !== 'tram_stop' && rank <= 7) {
        kind = 'transit';
        priority = 80 - rank;
      }
      if (!kind) continue;
      if (PROMINENT_LANDMARK_REGEX.test(name)) {
        priority += 28;
      }

      const geom = feat.loadGeometry();
      if (!geom[0]?.[0]) continue;
      const pt = geom[0][0];
      if (pt.x < 120 || pt.x > poiLayer.extent - 120 || pt.y < 120 || pt.y > poiLayer.extent - 120) {
        continue;
      }
      const m = tilePixelToMeters(pt.x, pt.y, poiLayer.extent, coord, origin);
      rawLandmarks.push({
        id: `${key}-poi-${i}`,
        name,
        kind,
        x: m.x,
        y: getLocalElevation(m.x, m.z),
        z: m.z,
        priority,
      });
    }
  }

  const placeLayer = tile.layers.place;
  if (placeLayer) {
    for (let i = 0; i < placeLayer.length; i++) {
      const feat = placeLayer.feature(i);
      if (feat.type !== 1) continue;
      const cls = String(feat.properties.class ?? '');
      const rank = Number(feat.properties.rank ?? 99);
      let kind: LandmarkKind = 'district';
      let priority = 0;

      if (coord.z <= 3) {
        if (cls === 'continent' || (cls === 'country' && rank <= 5)) {
          kind = 'place';
          priority = (cls === 'continent' ? 120 : 100) - rank;
        } else continue;
      } else if (coord.z <= 6) {
        if (cls === 'country' || (cls === 'city' && rank <= 6)) {
          kind = 'place';
          priority = (cls === 'country' ? 110 : 95) - rank;
        } else continue;
      } else if (coord.z <= 12) {
        if (cls === 'city' || (cls === 'town' && rank <= 12)) {
          kind = 'place';
          priority = (cls === 'city' ? 100 : 75) - rank;
        } else continue;
      } else {
        if (!['neighbourhood', 'suburb', 'island', 'city', 'town'].includes(cls)) continue;
        kind = cls === 'city' || cls === 'town' ? 'place' : 'district';
        priority = cls === 'city' ? 92 : cls === 'island' ? 76 : 62;
      }

      const name = String(feat.properties.name_en ?? feat.properties.name ?? '').trim();
      if (!name || name.length > 26) continue;
      const geom = feat.loadGeometry();
      if (!geom[0]?.[0]) continue;
      const pt = geom[0][0];
      if (pt.x < 140 || pt.x > placeLayer.extent - 140 || pt.y < 140 || pt.y > placeLayer.extent - 140) {
        continue;
      }
      const m = tilePixelToMeters(pt.x, pt.y, placeLayer.extent, coord, origin);
      rawLandmarks.push({
        id: `${key}-pl-${i}`,
        name,
        kind,
        x: m.x,
        y: getLocalElevation(m.x, m.z) + (isDetailZoom ? 12 : 0),
        z: m.z,
        priority,
      });
    }
  }

  rawLandmarks.sort((a, b) => b.priority - a.priority);
  const seenNames = new Set<string>();
  const minLabelDist = isDetailZoom ? 175 : tileMeters * 0.18;
  const maxLabels = isDetailZoom ? 9 : 7;
  for (const lm of rawLandmarks) {
    if (seenNames.has(lm.name)) continue;
    const tooClose = landmarks.some(
      (existing) => Math.hypot(existing.x - lm.x, existing.z - lm.z) < minLabelDist
    );
    if (tooClose) continue;
    seenNames.add(lm.name);
    landmarks.push(lm);
    if (landmarks.length >= maxLabels) break;
  }

  return {
    key,
    coord,
    tileMeters,
    biomeId: biome.id,
    buildings,
    roads,
    railways,
    borders,
    waterways,
    urbanBlocks,
    cityNodes,
    plazas,
    piers,
    parks,
    rocks,
    pitches,
    waters,
    trees,
    landmarks,
  };
}
