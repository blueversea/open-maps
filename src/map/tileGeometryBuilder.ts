import earcut from 'earcut';
import {
  BIOME_PRESETS,
  BRIDGE_STYLE_DATASET,
  createRectFootprint,
  ELEVATION_LAYERS,
  RAIL_STYLE_DATASET,
  ROAD_CLASS_DATASET,
  ROOF_PALETTE,
  TREE_PALETTES,
} from '../dataset';
import {
  hashSeed,
  pointInPolyWithHoles,
  signedRingArea,
  type DecodedOsmTile,
  type OsmBuildingPoly,
  type OsmPolygonFeature,
} from './osmTileDecoder';
import type { FacadeTone, LandmarkSpec, Point2D } from './types';

export interface MeshBufferData {
  pos: Float32Array;
  norm: Float32Array;
  uv: Float32Array;
  col?: Float32Array;
}

export interface WallBucketData extends MeshBufferData {
  tone: FacadeTone;
  floors: number;
  isTower: boolean;
  hasGroundFloor: boolean;
}

export interface RoofBucketData extends MeshBufferData {
  color: string;
}

export interface SolidBucketData extends MeshBufferData {
  color: string;
}

export interface BuiltTileGeometry {
  tileMeters: number;
  wallBuckets: WallBucketData[];
  roofBuckets: RoofBucketData[];
  solidBuckets: SolidBucketData[];
  plinth: MeshBufferData;
  trim: MeshBufferData;
  chimneyMatrices: Float32Array;
  chimneyCapMatrices: Float32Array;
  dormerMatrices: Float32Array;
  penthouseMatrices: Float32Array;
  asphalt: MeshBufferData;
  sidewalk: MeshBufferData;
  curb: MeshBufferData;
  urbanBlock: MeshBufferData;
  railBallast: MeshBufferData;
  railTrack: MeshBufferData;
  plaza: MeshBufferData;
  pier: MeshBufferData;
  rock: MeshBufferData;
  yellowLine: MeshBufferData;
  dashedLine: MeshBufferData;
  path: MeshBufferData;
  park: MeshBufferData;
  pitch: MeshBufferData;
  water: MeshBufferData;
  waterway: MeshBufferData;
  border: MeshBufferData;
  treeShadowMatrices: Float32Array;
  deciduousTrunkMatrices: Float32Array;
  deciduousLobeMatrices: Float32Array;
  deciduousLobeColors: Float32Array;
  pineTrunkMatrices: Float32Array;
  pineConeMatrices: Float32Array;
  pineConeColors: Float32Array;
  palmTrunkMatrices: Float32Array;
  palmFrondMatrices: Float32Array;
  palmFrondColors: Float32Array;
  utilityPoleMatrices: Float32Array;
  utilityCrossArmMatrices: Float32Array;
  lampHeadMatrices: Float32Array;
  lampBulbMatrices: Float32Array;
  trafficPostMatrices: Float32Array;
  trafficArmMatrices: Float32Array;
  trafficBoxMatrices: Float32Array;
  trafficLensMatrices: Float32Array;
  trafficLensColors: Float32Array;
  landmarks: LandmarkSpec[];
}

const BAY_TILE_WIDTH = 5.4;

const Y_WATER = ELEVATION_LAYERS.WATER;
const Y_WATERWAY = ELEVATION_LAYERS.WATERWAY;
const Y_URBAN_BLOCK = ELEVATION_LAYERS.URBAN_BLOCK;
const Y_ROCK = ELEVATION_LAYERS.ROCK;
const Y_PARK = ELEVATION_LAYERS.PARK;
const Y_PITCH = ELEVATION_LAYERS.PITCH;
const Y_PLAZA = ELEVATION_LAYERS.PLAZA;
const Y_SIDEWALK = ELEVATION_LAYERS.SIDEWALK;
const Y_PATH = ELEVATION_LAYERS.PATH;
const Y_CURB = ELEVATION_LAYERS.CURB;
const Y_ROAD_SERVICE = ELEVATION_LAYERS.ROAD_SERVICE;
const Y_ROAD_MINOR = ELEVATION_LAYERS.ROAD_MINOR;
const Y_ROAD_TERTIARY = ELEVATION_LAYERS.ROAD_TERTIARY;
const Y_ROAD_MAJOR = ELEVATION_LAYERS.ROAD_MAJOR;
const Y_BORDER = ELEVATION_LAYERS.BORDER;
const Y_PIER_TOP = ELEVATION_LAYERS.PIER_TOP;
const Y_BUILDING_BASE_OFFSET = ELEVATION_LAYERS.BUILDING_BASE_OFFSET;
const Y_BUILDING_GROUND_ANCHOR = ELEVATION_LAYERS.BUILDING_GROUND_ANCHOR;

interface BuildingAABB {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface RoadSegInfo {
  roadIdx: number;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  oneway: boolean;
  isMajor: boolean;
  isMinor: boolean;
  halfW: number;
  angle: number;
}

function writeMatrix4(
  out: number[],
  tx: number,
  ty: number,
  tz: number,
  rx: number,
  ry: number,
  rz: number,
  sx: number,
  sy: number,
  sz: number
) {
  const cx = Math.cos(rx), sinx = Math.sin(rx);
  const cy = Math.cos(ry), siny = Math.sin(ry);
  const cz = Math.cos(rz), sinz = Math.sin(rz);

  const ae = cx * cz;
  const af = cx * sinz;
  const be = sinx * cz;
  const bf = sinx * sinz;

  out.push(
    cy * cz * sx,
    (af + be * siny) * sx,
    (bf - ae * siny) * sx,
    0,

    -cy * sinz * sy,
    (ae - bf * siny) * sy,
    (be + af * siny) * sy,
    0,

    siny * sz,
    -sinx * cy * sz,
    cx * cy * sz,
    0,

    tx,
    ty,
    tz,
    1
  );
}

function computeTriangleNormals(positions: number[]): Float32Array {
  const normals = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i += 9) {
    const ax = positions[i], ay = positions[i + 1], az = positions[i + 2];
    const bx = positions[i + 3], by = positions[i + 4], bz = positions[i + 5];
    const cx = positions[i + 6], cy = positions[i + 7], cz = positions[i + 8];

    const abx = bx - ax, aby = by - ay, abz = bz - az;
    const acx = cx - ax, acy = cy - ay, acz = cz - az;

    let nx = aby * acz - abz * acy;
    let ny = abz * acx - abx * acz;
    let nz = abx * acy - aby * acx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;

    normals[i] = nx; normals[i + 1] = ny; normals[i + 2] = nz;
    normals[i + 3] = nx; normals[i + 4] = ny; normals[i + 5] = nz;
    normals[i + 6] = nx; normals[i + 7] = ny; normals[i + 8] = nz;
  }
  return normals;
}

function packMesh(pos: number[], norm: number[], uv: number[], col?: number[]): MeshBufferData {
  const out: MeshBufferData = {
    pos: new Float32Array(pos),
    norm: new Float32Array(norm),
    uv: new Float32Array(uv),
  };
  if (col && col.length === pos.length) {
    out.col = new Float32Array(col);
  }
  return out;
}

function pushColor3(cols: number[], r: number, g: number, b: number, count = 1) {
  for (let i = 0; i < count; i++) {
    cols.push(r, g, b);
  }
}

function buildWallGeometryForRing(
  ring: Point2D[],
  yBottom: number,
  yTop: number,
  vMax: number,
  positions: number[],
  normals: number[],
  uvs: number[],
  colors?: number[],
  seedTint = 1.0,
  applyBottomAo = false,
  applyEaveAo = false
) {
  const height = yTop - yBottom;
  if (height <= 0.15) return;
  const baseBotMul = (applyBottomAo ? 0.72 : 0.92) * seedTint;
  const baseTopMul = (applyEaveAo ? 0.88 : 1.00) * seedTint;

  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.15) continue;

    const nx = -dz / len;
    const nz = dx / len;
    const faceShade = 0.95 + (-0.58 * nx + 0.42 * nz) * 0.08;
    const botMul = baseBotMul * faceShade;
    const topMul = baseTopMul * faceShade;
    const uMax = Math.max(0.5, Math.round(len / (BAY_TILE_WIDTH * 0.5)) * 0.5);

    positions.push(
      a.x, yBottom, a.z,
      b.x, yBottom, b.z,
      b.x, yTop, b.z,

      a.x, yBottom, a.z,
      b.x, yTop, b.z,
      a.x, yTop, a.z
    );
    for (let k = 0; k < 6; k++) normals.push(nx, 0, nz);
    uvs.push(0, 0, uMax, 0, uMax, vMax, 0, 0, uMax, vMax, 0, vMax);
    if (colors) {
      pushColor3(colors, botMul, botMul, botMul, 2);
      pushColor3(colors, topMul, topMul, topMul, 1);
      pushColor3(colors, botMul, botMul, botMul, 1);
      pushColor3(colors, topMul, topMul, topMul, 2);
    }
  }
}

function appendBottomCapWithHoles(
  poly: OsmPolygonFeature,
  y: number,
  positions: number[],
  normals: number[],
  uvs: number[],
  colors?: number[],
  tint = 0.78
) {
  const flat: number[] = [];
  const holeIndices: number[] = [];
  const allPts: Point2D[] = [];
  for (const p of poly.outer) {
    flat.push(p.x, p.z);
    allPts.push(p);
  }
  for (const h of poly.holes) {
    if (h.length < 3) continue;
    holeIndices.push(allPts.length);
    for (const p of h) {
      flat.push(p.x, p.z);
      allPts.push(p);
    }
  }
  const indices = earcut(flat, holeIndices.length > 0 ? holeIndices : undefined);
  for (let i = 0; i < indices.length; i += 3) {
    const p0 = allPts[indices[i]];
    const p1 = allPts[indices[i + 1]];
    const p2 = allPts[indices[i + 2]];
    if (!p0 || !p1 || !p2) continue;
    positions.push(p0.x, y, p0.z, p1.x, y, p1.z, p2.x, y, p2.z);
    normals.push(0, -1, 0, 0, -1, 0, 0, -1, 0);
    uvs.push(0, 0, 0, 0, 0, 0);
    if (colors) pushColor3(colors, tint, tint, tint, 3);
  }
}

function appendVerticalPilastersForRing(
  ring: Point2D[],
  yBottom: number,
  yTop: number,
  positions: number[],
  uvs: number[],
  colors?: number[]
) {
  const h = yTop - yBottom;
  if (h < 3.5) return;
  const depth = 0.16;
  const halfW = 0.20;

  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 12.0) continue;

    const ux = dx / len;
    const uz = dz / len;
    const nx = -dz / len;
    const nz = dx / len;

    const bayStep = 12.5;
    const count = Math.min(4, Math.floor((len - 4.0) / bayStep));
    if (count <= 0) continue;

    for (let k = 1; k <= count; k++) {
      const dist = (len * k) / (count + 1);
      const cx = a.x + ux * dist;
      const cz = a.z + uz * dist;

      const p0x = cx - ux * halfW, p0z = cz - uz * halfW;
      const p1x = cx + ux * halfW, p1z = cz + uz * halfW;
      const o0x = p0x + nx * depth, o0z = p0z + nz * depth;
      const o1x = p1x + nx * depth, o1z = p1z + nz * depth;

      positions.push(
        o0x, yBottom, o0z,
        o1x, yBottom, o1z,
        o1x, yTop, o1z,
        o0x, yBottom, o0z,
        o1x, yTop, o1z,
        o0x, yTop, o0z,
        p0x, yBottom, p0z,
        o0x, yBottom, o0z,
        o0x, yTop, o0z,
        p0x, yBottom, p0z,
        o0x, yTop, o0z,
        p0x, yTop, p0z,
        o1x, yBottom, o1z,
        p1x, yBottom, p1z,
        p1x, yTop, p1z,
        o1x, yBottom, o1z,
        p1x, yTop, p1z,
        o1x, yTop, o1z
      );
      for (let u = 0; u < 18; u++) uvs.push(0, 0);
      if (colors) pushColor3(colors, 0.96, 0.96, 0.96, 18);
    }
  }
}

function appendFlatPolygonWithHoles(
  poly: OsmPolygonFeature,
  y: number,
  positions: number[],
  normals: number[],
  uvs: number[],
  uvScale = 0.08
) {
  const flat: number[] = [];
  const holeIndices: number[] = [];
  const allPts: Point2D[] = [];

  for (const p of poly.outer) {
    flat.push(p.x, p.z);
    allPts.push(p);
  }
  for (const h of poly.holes) {
    if (h.length < 3) continue;
    holeIndices.push(allPts.length);
    for (const p of h) {
      flat.push(p.x, p.z);
      allPts.push(p);
    }
  }

  const indices = earcut(flat, holeIndices.length > 0 ? holeIndices : undefined);
  for (let i = 0; i < indices.length; i += 3) {
    const p0 = allPts[indices[i]];
    const p1 = allPts[indices[i + 2]];
    const p2 = allPts[indices[i + 1]];
    if (!p0 || !p1 || !p2) continue;

    positions.push(p0.x, y, p0.z, p1.x, y, p1.z, p2.x, y, p2.z);
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    uvs.push(
      p0.x * uvScale, p0.z * uvScale,
      p1.x * uvScale, p1.z * uvScale,
      p2.x * uvScale, p2.z * uvScale
    );
  }
}

function insetRing(ring: Point2D[], amount: number): Point2D[] {
  const n = ring.length;
  const out: Point2D[] = [];
  for (let i = 0; i < n; i++) {
    const prev = ring[(i - 1 + n) % n];
    const curr = ring[i];
    const next = ring[(i + 1) % n];

    const dx1 = curr.x - prev.x;
    const dz1 = curr.z - prev.z;
    const len1 = Math.hypot(dx1, dz1) || 1;
    const nx1 = dz1 / len1;
    const nz1 = -dx1 / len1;

    const dx2 = next.x - curr.x;
    const dz2 = next.z - curr.z;
    const len2 = Math.hypot(dx2, dz2) || 1;
    const nx2 = dz2 / len2;
    const nz2 = -dx2 / len2;

    let bx = nx1 + nx2;
    let bz = nz1 + nz2;
    const bLen = Math.hypot(bx, bz);
    if (bLen < 0.08) {
      out.push({ x: curr.x + nx1 * amount, z: curr.z + nz1 * amount });
    } else {
      bx /= bLen;
      bz /= bLen;
      const dot = Math.max(0.52, bx * nx1 + bz * nz1);
      const step = Math.min(Math.abs(amount) * 1.45, Math.abs(amount) / dot) * Math.sign(amount);
      out.push({ x: curr.x + bx * step, z: curr.z + bz * step });
    }
  }
  return out;
}

function cleanMicroVertices(ring: Point2D[], minSeg = 0.25): Point2D[] {
  if (ring.length <= 3) return ring;
  const out: Point2D[] = [ring[0]];
  for (let i = 1; i < ring.length; i++) {
    const prev = out[out.length - 1];
    const curr = ring[i];
    if (Math.hypot(curr.x - prev.x, curr.z - prev.z) >= minSeg) {
      out.push(curr);
    }
  }
  if (
    out.length > 3 &&
    Math.hypot(out[0].x - out[out.length - 1].x, out[0].z - out[out.length - 1].z) < minSeg
  ) {
    out.pop();
  }
  return out.length >= 3 ? out : ring;
}

function ringPerimeter(ring: Point2D[]): number {
  let p = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    p += Math.hypot(b.x - a.x, b.z - a.z);
  }
  return p;
}

function segmentsCross(a: Point2D, b: Point2D, c: Point2D, d: Point2D): boolean {
  const ccw = (p1: Point2D, p2: Point2D, p3: Point2D) =>
    (p3.z - p1.z) * (p2.x - p1.x) > (p2.z - p1.z) * (p3.x - p1.x);
  return ccw(a, c, d) !== ccw(b, c, d) && ccw(a, b, c) !== ccw(a, b, d);
}

function hasSelfIntersection(ring: Point2D[]): boolean {
  const n = ring.length;
  if (n < 4) return false;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const c = ring[j];
      const d = ring[(j + 1) % n];
      if (segmentsCross(a, b, c, d)) return true;
    }
  }
  return false;
}

function isConvexQuad(ring: Point2D[]): boolean {
  if (ring.length !== 4) return false;
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % 4];
    const c = ring[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x);
    if (Math.abs(cross) < 1e-4) return false;
    const s = cross > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (sign !== s) return false;
  }
  return true;
}

function appendBandExtrusion(
  ring: Point2D[],
  yBottom: number,
  yTop: number,
  outward: number,
  positions: number[],
  uvs: number[],
  withSoffit = false,
  colors?: number[],
  tint = 0.96,
  withInnerWall = false
) {
  const cleanRing = cleanMicroVertices(ring, 0.25);
  const expanded = insetRing(cleanRing, -outward);
  for (let i = 0; i < cleanRing.length; i++) {
    const a = expanded[i];
    const b = expanded[(i + 1) % cleanRing.length];
    const ia = cleanRing[i];
    const ib = cleanRing[(i + 1) % cleanRing.length];

    positions.push(
      a.x, yBottom, a.z,
      b.x, yBottom, b.z,
      b.x, yTop, b.z,
      a.x, yBottom, a.z,
      b.x, yTop, b.z,
      a.x, yTop, a.z,

      a.x, yTop, a.z,
      b.x, yTop, b.z,
      ib.x, yTop, ib.z,
      a.x, yTop, a.z,
      ib.x, yTop, ib.z,
      ia.x, yTop, ia.z
    );
    let verts = 12;
    if (withSoffit) {
      positions.push(
        a.x, yBottom, a.z,
        ib.x, yBottom, ib.z,
        b.x, yBottom, b.z,
        a.x, yBottom, a.z,
        ia.x, yBottom, ia.z,
        ib.x, yBottom, ib.z
      );
      verts += 6;
    }
    if (withInnerWall) {
      positions.push(
        ia.x, yBottom, ia.z,
        ib.x, yTop, ib.z,
        ib.x, yBottom, ib.z,
        ia.x, yBottom, ia.z,
        ia.x, yTop, ia.z,
        ib.x, yTop, ib.z
      );
      verts += 6;
    }
    for (let k = 0; k < verts; k++) uvs.push(0, 0);
    if (colors) pushColor3(colors, tint, tint, tint, verts);
  }
}

function computePolygonLongestEdgeIndex(pts: Point2D[]): number {
  let bestLen = -1;
  let bestIdx = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lenSq = dx * dx + dz * dz;
    if (lenSq > bestLen) {
      bestLen = lenSq;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function computePolygonLongestAngle(pts: Point2D[]): number {
  const idx = computePolygonLongestEdgeIndex(pts);
  const a = pts[idx];
  const b = pts[(idx + 1) % pts.length];
  return Math.atan2(b.z - a.z, b.x - a.x);
}

function appendDomeRoof(
  outer: Point2D[],
  eaveY: number,
  partSpan: number,
  roofPositions: number[],
  roofUvs: number[],
  roofColors: number[]
) {
  let cx = 0, cz = 0;
  for (const p of outer) {
    cx += p.x;
    cz += p.z;
  }
  cx /= outer.length;
  cz /= outer.length;

  let avgR = 0;
  for (const p of outer) {
    avgR += Math.hypot(p.x - cx, p.z - cz);
  }
  avgR /= outer.length;

  const domeH = Math.max(1.2, Math.min(9.5, Math.max(partSpan * 0.85, avgR * 0.92)));
  const tiers = 5;
  const ringPts: Point2D[][] = [outer];
  const ringYs: number[] = [eaveY];

  for (let t = 1; t < tiers; t++) {
    const phi = (t / tiers) * (Math.PI * 0.48);
    const scale = Math.cos(phi);
    const y = eaveY + Math.sin(phi) * domeH;
    ringPts.push(
      outer.map((p) => ({
        x: cx + (p.x - cx) * scale,
        z: cz + (p.z - cz) * scale,
      }))
    );
    ringYs.push(y);
  }

  for (let t = 0; t < tiers - 1; t++) {
    const rA = ringPts[t];
    const rB = ringPts[t + 1];
    const yA = ringYs[t];
    const yB = ringYs[t + 1];
    const cA = 0.90 + (t / tiers) * 0.14;
    const cB = 0.90 + ((t + 1) / tiers) * 0.14;
    for (let i = 0; i < rA.length; i++) {
      const a = rA[i];
      const b = rA[(i + 1) % rA.length];
      const ia = rB[i];
      const ib = rB[(i + 1) % rA.length];
      roofPositions.push(
        a.x, yA, a.z,
        b.x, yA, b.z,
        ib.x, yB, ib.z,
        a.x, yA, a.z,
        ib.x, yB, ib.z,
        ia.x, yB, ia.z
      );
      roofUvs.push(
        a.x * 0.12, a.z * 0.12,
        b.x * 0.12, b.z * 0.12,
        ib.x * 0.12, ib.z * 0.12,
        a.x * 0.12, a.z * 0.12,
        ib.x * 0.12, ib.z * 0.12,
        ia.x * 0.12, ia.z * 0.12
      );
      pushColor3(roofColors, cA, cA, cA, 2);
      pushColor3(roofColors, cB, cB, cB, 1);
      pushColor3(roofColors, cA, cA, cA, 1);
      pushColor3(roofColors, cB, cB, cB, 2);
    }
  }

  const topRing = ringPts[tiers - 1];
  const topY = ringYs[tiers - 1];
  const apexY = eaveY + domeH;
  for (let i = 0; i < topRing.length; i++) {
    const a = topRing[i];
    const b = topRing[(i + 1) % topRing.length];
    roofPositions.push(a.x, topY, a.z, b.x, topY, b.z, cx, apexY, cz);
    roofUvs.push(a.x * 0.12, a.z * 0.12, b.x * 0.12, b.z * 0.12, cx * 0.12, cz * 0.12);
    pushColor3(roofColors, 1.02, 1.02, 1.02, 2);
    pushColor3(roofColors, 1.07, 1.07, 1.07, 1);
  }
}

function appendFlatWithParapet(
  b: OsmBuildingPoly,
  eaveY: number,
  isDetailZoom: boolean,
  roofPositions: number[],
  roofUvs: number[],
  roofColors: number[],
  trimPositions: number[],
  trimUvs: number[],
  trimColors: number[],
  penthouses: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number }>,
  buildingTint: number
) {
  const cleanOuter = cleanMicroVertices(b.outer, 0.25);
  const cleanHoles = b.holes
    .map((h) => cleanMicroVertices(h, 0.25))
    .filter((h) => h.length >= 3);

  if (isDetailZoom && !b.isSolidPart) {
    appendBandExtrusion(
      cleanOuter,
      eaveY - 0.14,
      eaveY + 0.54,
      0.22,
      trimPositions,
      trimUvs,
      true,
      trimColors,
      0.95,
      true
    );
  }

  const flat: number[] = [];
  const holeIndices: number[] = [];
  const allPts: Point2D[] = [];
  for (const p of cleanOuter) {
    flat.push(p.x, p.z);
    allPts.push(p);
  }
  for (const h of cleanHoles) {
    holeIndices.push(allPts.length);
    for (const p of h) {
      flat.push(p.x, p.z);
      allPts.push(p);
    }
  }
  const indices = earcut(flat, holeIndices.length > 0 ? holeIndices : undefined);
  const roofY = b.isSolidPart ? eaveY : eaveY + 0.08;
  const colTint = 0.98 * buildingTint;
  for (let i = 0; i < indices.length; i += 3) {
    const p0 = allPts[indices[i]];
    const p1 = allPts[indices[i + 2]];
    const p2 = allPts[indices[i + 1]];
    if (!p0 || !p1 || !p2) continue;
    roofPositions.push(p0.x, roofY, p0.z, p1.x, roofY, p1.z, p2.x, roofY, p2.z);
    roofUvs.push(p0.x * 0.12, p0.z * 0.12, p1.x * 0.12, p1.z * 0.12, p2.x * 0.12, p2.z * 0.12);
    pushColor3(roofColors, colTint, colTint, colTint, 3);
  }

  if (isDetailZoom && !b.isSolidPart && b.holes.length === 0) {
    let cx = 0, cz = 0;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of b.outer) {
      cx += p.x;
      cz += p.z;
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    cx /= b.outer.length;
    cz /= b.outer.length;
    const span = Math.min(maxX - minX, maxZ - minZ);
    if (span > 11 && b.roofStyle === 'flat') {
      const angle = computePolygonLongestAngle(b.outer);
      const phW = Math.min(12, span * 0.34);
      const phD = Math.min(9, span * 0.28);
      const phH = Math.min(5.2, 2.4 + b.floors * 0.06);
      penthouses.push({
        x: cx,
        y: roofY + phH * 0.5,
        z: cz,
        sx: phW,
        sy: phH,
        sz: phD,
        ry: -angle,
      });

      // Architectural rooftop HVAC / chiller unit beside mechanical core
      if (span > 18) {
        const off = phW * 0.55;
        penthouses.push({
          x: cx + Math.cos(angle) * off,
          y: roofY + 0.75,
          z: cz + Math.sin(angle) * off,
          sx: 2.8,
          sy: 1.5,
          sz: 2.2,
          ry: -angle,
        });
      }
    }
  }
}

function appendBuildingRoof(
  b: OsmBuildingPoly,
  isDetailZoom: boolean,
  roofPositions: number[],
  roofUvs: number[],
  roofColors: number[],
  trimPositions: number[],
  trimUvs: number[],
  trimColors: number[],
  chimneys: Array<{ x: number; y: number; z: number }>,
  dormers: Array<{ x: number; y: number; z: number; ry: number }>,
  penthouses: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number }>,
  buildingTint: number
) {
  const topY = b.height + Y_BUILDING_BASE_OFFSET;
  const eaveY = topY + 0.04;
  const outer = b.outer;

  if (b.roofStyle === 'dome') {
    if (isDetailZoom) {
      appendBandExtrusion(outer, topY - 0.18, topY + 0.10, 0.24, trimPositions, trimUvs, true, trimColors, 0.99);
    }
    appendDomeRoof(outer, eaveY - 0.04, b.height - b.minHeight, roofPositions, roofUvs, roofColors);
    return;
  }

  if (b.roofStyle === 'flat' || (b.isSolidPart && b.height - b.minHeight <= 3.8)) {
    appendFlatWithParapet(
      b,
      eaveY,
      isDetailZoom,
      roofPositions,
      roofUvs,
      roofColors,
      trimPositions,
      trimUvs,
      trimColors,
      penthouses,
      buildingTint
    );
    return;
  }

  if (b.holes.length === 0 && outer.length === 4 && isConvexQuad(outer)) {
    const e0 = computePolygonLongestEdgeIndex(outer);
    const p0 = outer[e0];
    const p1 = outer[(e0 + 1) % 4];
    const p2 = outer[(e0 + 2) % 4];
    const p3 = outer[(e0 + 3) % 4];

    const edgeDx = p1.x - p0.x;
    const edgeDz = p1.z - p0.z;
    const edgeLen = Math.hypot(edgeDx, edgeDz);
    const ux = edgeDx / (edgeLen || 1);
    const uz = edgeDz / (edgeLen || 1);
    const vx = uz;
    const vz = -ux;

    const midFrontX = (p0.x + p1.x) * 0.5;
    const midFrontZ = (p0.z + p1.z) * 0.5;
    const midBackX = (p2.x + p3.x) * 0.5;
    const midBackZ = (p2.z + p3.z) * 0.5;
    const spanV = Math.max(1.0, Math.abs((midBackX - midFrontX) * vx + (midBackZ - midFrontZ) * vz));

    const ridgeH = Math.min(4.2, Math.max(1.8, Math.min(edgeLen, spanV) * 0.24));
    const ridgeY = eaveY + ridgeH;

    const leftMidX = (p3.x + p0.x) * 0.5;
    const leftMidZ = (p3.z + p0.z) * 0.5;
    const rightMidX = (p1.x + p2.x) * 0.5;
    const rightMidZ = (p1.z + p2.z) * 0.5;

    const rVecX = rightMidX - leftMidX;
    const rVecZ = rightMidZ - leftMidZ;
    const rTotalLen = Math.hypot(rVecX, rVecZ);
    if (rTotalLen < 0.8) {
      appendFlatWithParapet(
        b, eaveY, isDetailZoom, roofPositions, roofUvs, roofColors, trimPositions, trimUvs, trimColors, penthouses, buildingTint
      );
      return;
    }

    const pullIn = b.roofStyle === 'gabled'
      ? Math.min(0.28, rTotalLen * 0.08)
      : Math.min(rTotalLen * 0.30, spanV * 0.44);
    const t0 = pullIn / rTotalLen;
    const t1 = 1 - t0;
    const rStart: [number, number, number] = [
      leftMidX + rVecX * t0,
      ridgeY,
      leftMidZ + rVecZ * t0,
    ];
    const rEnd: [number, number, number] = [
      leftMidX + rVecX * t1,
      ridgeY,
      leftMidZ + rVecZ * t1,
    ];

    const w0: [number, number, number] = [p0.x, eaveY, p0.z];
    const w1: [number, number, number] = [p1.x, eaveY, p1.z];
    const w2: [number, number, number] = [p2.x, eaveY, p2.z];
    const w3: [number, number, number] = [p3.x, eaveY, p3.z];

    const eaveC = 0.89 * buildingTint;
    const ridgeC = 1.06 * buildingTint;

    const pushRoofTri = (
      a: [number, number, number],
      bPt: [number, number, number],
      c: [number, number, number],
      cA: number,
      cB: number,
      cC: number
    ) => {
      const abx = bPt[0] - a[0], abz = bPt[2] - a[2];
      const acx = c[0] - a[0], acz = c[2] - a[2];
      const ny = abz * acx - abx * acz;
      if (ny < 0) {
        roofPositions.push(a[0], a[1], a[2], c[0], c[1], c[2], bPt[0], bPt[1], bPt[2]);
        roofUvs.push(a[0] * 0.12, a[2] * 0.12, c[0] * 0.12, c[2] * 0.12, bPt[0] * 0.12, bPt[2] * 0.12);
        pushColor3(roofColors, cA, cA, cA, 1);
        pushColor3(roofColors, cC, cC, cC, 1);
        pushColor3(roofColors, cB, cB, cB, 1);
      } else {
        roofPositions.push(a[0], a[1], a[2], bPt[0], bPt[1], bPt[2], c[0], c[1], c[2]);
        roofUvs.push(a[0] * 0.12, a[2] * 0.12, bPt[0] * 0.12, bPt[2] * 0.12, c[0] * 0.12, c[2] * 0.12);
        pushColor3(roofColors, cA, cA, cA, 1);
        pushColor3(roofColors, cB, cB, cB, 1);
        pushColor3(roofColors, cC, cC, cC, 1);
      }
    };

    pushRoofTri(w0, w1, rEnd, eaveC, eaveC, ridgeC);
    pushRoofTri(w0, rEnd, rStart, eaveC, ridgeC, ridgeC);
    pushRoofTri(w2, w3, rStart, eaveC, eaveC, ridgeC);
    pushRoofTri(w2, rStart, rEnd, eaveC, ridgeC, ridgeC);
    pushRoofTri(w3, w0, rStart, eaveC, eaveC, ridgeC);
    pushRoofTri(w1, w2, rEnd, eaveC, eaveC, ridgeC);

    const rx = rEnd[0] - rStart[0];
    const rz = rEnd[2] - rStart[2];
    const rLen = Math.hypot(rx, rz);
    if (rLen > 0.8) {
      const nx = (-rz / rLen) * 0.18;
      const nz = (rx / rLen) * 0.18;
      const ry = ridgeY + 0.10;
      trimPositions.push(
        rStart[0] - nx, ry, rStart[2] - nz,
        rEnd[0] - nx, ry, rEnd[2] - nz,
        rEnd[0] + nx, ry, rEnd[2] + nz,
        rStart[0] - nx, ry, rStart[2] - nz,
        rEnd[0] + nx, ry, rEnd[2] + nz,
        rStart[0] + nx, ry, rStart[2] + nz
      );
      for (let k = 0; k < 6; k++) trimUvs.push(0, 0);
      pushColor3(trimColors, 0.94, 0.94, 0.94, 6);
    }

    if (isDetailZoom && !b.isSolidPart) {
      appendBandExtrusion(outer, topY - 0.18, topY + 0.10, 0.28, trimPositions, trimUvs, true, trimColors, 0.99);
    }
    if (!b.isSolidPart) {
      for (let c = 0; c < 2; c++) {
        const t = c === 0 ? 0.3 : 0.7;
        chimneys.push({
          x: rStart[0] + (rEnd[0] - rStart[0]) * t,
          y: ridgeY + 0.35,
          z: rStart[2] + (rEnd[2] - rStart[2]) * t,
        });
      }
    }
    return;
  }

  const cleanOuter = cleanMicroVertices(outer, 0.65);
  const outerArea = Math.abs(signedRingArea(cleanOuter));
  const perim = ringPerimeter(cleanOuter);
  const halfThickness = outerArea / Math.max(1, perim * 0.5);
  const safeInset = Math.min(2.35, halfThickness * 0.56);

  if (safeInset < 0.72 || cleanOuter.length < 3) {
    appendFlatWithParapet(
      b, eaveY, isDetailZoom, roofPositions, roofUvs, roofColors, trimPositions, trimUvs, trimColors, penthouses, buildingTint
    );
    return;
  }

  const insetOuter = insetRing(cleanOuter, safeInset);
  const insetSigned = signedRingArea(insetOuter);
  const insetValid =
    insetSigned < 0 &&
    Math.abs(insetSigned) >= outerArea * 0.14 &&
    !hasSelfIntersection(insetOuter) &&
    insetOuter.every((pt) => pointInPolyWithHoles(pt, b));

  if (!insetValid) {
    appendFlatWithParapet(
      b, eaveY, isDetailZoom, roofPositions, roofUvs, roofColors, trimPositions, trimUvs, trimColors, penthouses, buildingTint
    );
    return;
  }

  const cleanHoles = b.holes.map((h) => cleanMicroVertices(h, 0.65)).filter((h) => h.length >= 3);
  const insetHoles: Point2D[][] = [];
  for (const h of cleanHoles) {
    const ih = insetRing(h, safeInset);
    const hArea = Math.abs(signedRingArea(h));
    const ihSigned = signedRingArea(ih);
    if (ihSigned <= 0 || Math.abs(ihSigned) < hArea * 0.15 || hasSelfIntersection(ih)) {
      appendFlatWithParapet(
        b, eaveY, isDetailZoom, roofPositions, roofUvs, roofColors, trimPositions, trimUvs, trimColors, penthouses, buildingTint
      );
      return;
    }
    insetHoles.push(ih);
  }

  const ridgeY = eaveY + Math.min(2.4, safeInset * 1.05);
  const eaveC = 0.88 * buildingTint;
  const ridgeC = 1.05 * buildingTint;

  const appendSkirt = (ringA: Point2D[], ringB: Point2D[]) => {
    for (let i = 0; i < ringA.length; i++) {
      const a = ringA[i];
      const bPt = ringA[(i + 1) % ringA.length];
      const ia = ringB[i];
      const ib = ringB[(i + 1) % ringA.length];
      roofPositions.push(
        a.x, eaveY, a.z,
        bPt.x, eaveY, bPt.z,
        ib.x, ridgeY, ib.z,
        a.x, eaveY, a.z,
        ib.x, ridgeY, ib.z,
        ia.x, ridgeY, ia.z
      );
      roofUvs.push(
        a.x * 0.12, a.z * 0.12,
        bPt.x * 0.12, bPt.z * 0.12,
        ib.x * 0.12, ib.z * 0.12,
        a.x * 0.12, a.z * 0.12,
        ib.x * 0.12, ib.z * 0.12,
        ia.x * 0.12, ia.z * 0.12
      );
      pushColor3(roofColors, eaveC, eaveC, eaveC, 2);
      pushColor3(roofColors, ridgeC, ridgeC, ridgeC, 1);
      pushColor3(roofColors, eaveC, eaveC, eaveC, 1);
      pushColor3(roofColors, ridgeC, ridgeC, ridgeC, 2);
    }
  };

  if (isDetailZoom && !b.isSolidPart) {
    appendBandExtrusion(cleanOuter, topY - 0.18, topY + 0.10, 0.28, trimPositions, trimUvs, true, trimColors, 0.99);
  }
  appendSkirt(cleanOuter, insetOuter);
  for (let hIdx = 0; hIdx < cleanHoles.length; hIdx++) {
    appendSkirt(cleanHoles[hIdx], insetHoles[hIdx]);
  }

  const flat: number[] = [];
  const holeIndices: number[] = [];
  const allPts: Point2D[] = [];
  for (const p of insetOuter) {
    flat.push(p.x, p.z);
    allPts.push(p);
  }
  for (const h of insetHoles) {
    holeIndices.push(allPts.length);
    for (const p of h) {
      flat.push(p.x, p.z);
      allPts.push(p);
    }
  }
  const indices = earcut(flat, holeIndices.length > 0 ? holeIndices : undefined);
  const topC = 1.02 * buildingTint;
  for (let i = 0; i < indices.length; i += 3) {
    const p0 = allPts[indices[i]];
    const p1 = allPts[indices[i + 2]];
    const p2 = allPts[indices[i + 1]];
    if (!p0 || !p1 || !p2) continue;
    roofPositions.push(p0.x, ridgeY, p0.z, p1.x, ridgeY, p1.z, p2.x, ridgeY, p2.z);
    roofUvs.push(p0.x * 0.12, p0.z * 0.12, p1.x * 0.12, p1.z * 0.12, p2.x * 0.12, p2.z * 0.12);
    pushColor3(roofColors, topC, topC, topC, 3);
  }

  if (!b.isSolidPart) {
    const chimStep = Math.max(1, Math.floor(insetOuter.length / 3));
    for (let i = 0; i < insetOuter.length; i += chimStep) {
      const pt = insetOuter[i];
      chimneys.push({ x: pt.x, y: ridgeY + 0.3, z: pt.z });
    }

    if (b.floors >= 4 && safeInset >= 1.5) {
      for (let i = 0; i < cleanOuter.length; i++) {
        const a = cleanOuter[i];
        const bPt = cleanOuter[(i + 1) % cleanOuter.length];
        const dx = bPt.x - a.x;
        const dz = bPt.z - a.z;
        const len = Math.hypot(dx, dz);
        if (len < 18) continue;
        const ux = dx / len;
        const uz = dz / len;
        const inX = uz;
        const inZ = -ux;
        const edgeAngle = Math.atan2(dz, dx);
        const count = Math.min(2, Math.floor((len - 6) / 16));
        for (let d = 1; d <= count; d++) {
          const dist = (len * d) / (count + 1);
          if (dist < 4.0 || dist > len - 4.0) continue;
          const dmX = a.x + ux * dist + inX * (safeInset * 0.48);
          const dmZ = a.z + uz * dist + inZ * (safeInset * 0.48);
          if (
            !pointInPolyWithHoles({ x: dmX, z: dmZ }, b) ||
            !pointInPolyWithHoles({ x: dmX + inX * 0.75, z: dmZ + inZ * 0.75 }, b)
          ) {
            continue;
          }
          dormers.push({
            x: dmX,
            y: eaveY + (ridgeY - eaveY) * 0.46,
            z: dmZ,
            ry: -edgeAngle,
          });
        }
      }
    }
  }
}

function appendRoundCap(
  cx: number,
  cz: number,
  radius: number,
  y: number,
  positions: number[],
  normals: number[],
  uvs: number[]
) {
  const segs = 6;
  for (let k = 0; k < segs; k++) {
    const a0 = (k / segs) * Math.PI * 2;
    const a1 = ((k + 1) / segs) * Math.PI * 2;
    const x1 = cx + Math.cos(a0) * radius;
    const z1 = cz + Math.sin(a0) * radius;
    const x2 = cx + Math.cos(a1) * radius;
    const z2 = cz + Math.sin(a1) * radius;
    positions.push(cx, y, cz, x2, y, z2, x1, y, z1);
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    uvs.push(0.5, 0.5, 0.5, 0.5, 0.5, 0.5);
  }
}

function pushUpwardQuad(
  l0x: number,
  l0z: number,
  r0x: number,
  r0z: number,
  l1x: number,
  l1z: number,
  r1x: number,
  r1z: number,
  y: number,
  d0: number,
  d1: number,
  positions: number[],
  normals: number[],
  uvs: number[]
) {
  const vAx = r0x - l0x;
  const vAz = r0z - l0z;
  const vBx = r1x - l0x;
  const vBz = r1z - l0z;
  if (vAz * vBx - vAx * vBz >= 0) {
    positions.push(
      l0x, y, l0z, r0x, y, r0z, r1x, y, r1z,
      l0x, y, l0z, r1x, y, r1z, l1x, y, l1z
    );
    uvs.push(0, d0, 1, d0, 1, d1, 0, d0, 1, d1, 0, d1);
  } else {
    positions.push(
      l0x, y, l0z, r1x, y, r1z, r0x, y, r0z,
      l0x, y, l0z, l1x, y, l1z, r1x, y, r1z
    );
    uvs.push(0, d0, 1, d1, 1, d0, 0, d0, 0, d1, 1, d1);
  }
  for (let k = 0; k < 6; k++) normals.push(0, 1, 0);
}

/**
 * Mitered continuous polyline ribbon extrusion (eliminates wedge gaps on road curves
 * and cleanly joins curved highways, sidewalks, rails, borders & bridge parapets).
 */
function appendMiteredRibbon(
  points: Point2D[],
  halfWidth: number,
  y: number,
  positions: number[],
  normals: number[],
  uvs: number[],
  lateralOffset = 0,
  withEndCaps = true,
  maxMiterRatio = 1.9
) {
  if (points.length < 2) return;

  // Deduplicate near-identical consecutive points (and tiny coarse-zoom kinks smaller than halfWidth fraction)
  const minVertDist = Math.max(0.25, Math.min(120, Math.abs(halfWidth) > 2.5 ? Math.abs(halfWidth) * 0.35 : 0.25));
  const pts: Point2D[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = pts[pts.length - 1];
    if (Math.hypot(points[i].x - prev.x, points[i].z - prev.z) >= minVertDist) {
      pts.push(points[i]);
    }
  }
  const endPt = points[points.length - 1];
  const lastKept = pts[pts.length - 1];
  if (Math.hypot(endPt.x - lastKept.x, endPt.z - lastKept.z) >= 0.2) {
    pts.push(endPt);
  }
  if (pts.length < 2) return;

  const segDirX: number[] = [];
  const segDirZ: number[] = [];
  const segNorX: number[] = [];
  const segNorZ: number[] = [];
  const segLen: number[] = [];

  for (let i = 0; i < pts.length - 1; i++) {
    const dx = pts[i + 1].x - pts[i].x;
    const dz = pts[i + 1].z - pts[i].z;
    const len = Math.hypot(dx, dz) || 1;
    const ux = dx / len;
    const uz = dz / len;
    segDirX.push(ux);
    segDirZ.push(uz);
    segNorX.push(-uz);
    segNorZ.push(ux);
    segLen.push(len);
  }

  const leftX: number[] = [];
  const leftZ: number[] = [];
  const rightX: number[] = [];
  const rightZ: number[] = [];

  for (let i = 0; i < pts.length; i++) {
    let nx: number;
    let nz: number;
    let miterScale = 1.0;

    if (i === 0) {
      nx = segNorX[0];
      nz = segNorZ[0];
    } else if (i === pts.length - 1) {
      nx = segNorX[segNorX.length - 1];
      nz = segNorZ[segNorZ.length - 1];
    } else {
      const n1x = segNorX[i - 1], n1z = segNorZ[i - 1];
      const n2x = segNorX[i], n2z = segNorZ[i];
      let bx = n1x + n2x;
      let bz = n1z + n2z;
      const bLen = Math.hypot(bx, bz);
      if (bLen < 0.08) {
        nx = n1x;
        nz = n1z;
      } else {
        bx /= bLen;
        bz /= bLen;
        const dot = Math.max(0.38, bx * n1x + bz * n1z);
        miterScale = Math.min(maxMiterRatio, 1 / dot);
        const sinHalf = Math.sqrt(Math.max(0, 1 - dot * dot));
        const minAdj = Math.min(segLen[i - 1], segLen[i]);
        const spanNeeded = (Math.abs(halfWidth) * miterScale * sinHalf);
        if (spanNeeded > minAdj * 0.44 && sinHalf > 0.05) {
          const safeScale = Math.max(0.85, (minAdj * 0.44) / Math.max(0.1, Math.abs(halfWidth) * sinHalf));
          miterScale = Math.min(miterScale, safeScale);
        }
        nx = bx;
        nz = bz;
      }
    }

    const cx = pts[i].x + nx * lateralOffset * miterScale;
    const cz = pts[i].z + nz * lateralOffset * miterScale;
    const hw = halfWidth * miterScale;
    leftX.push(cx + nx * hw);
    leftZ.push(cz + nz * hw);
    rightX.push(cx - nx * hw);
    rightZ.push(cz - nz * hw);
  }

  let distAcc = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const d0 = distAcc * 0.1;
    distAcc += segLen[i];
    const d1 = distAcc * 0.1;

    // Prevent inside-edge bowtie inversion when consecutive tight bends exceed road width
    let l0x = leftX[i], l0z = leftZ[i];
    let r0x = rightX[i], r0z = rightZ[i];
    let l1x = leftX[i + 1], l1z = leftZ[i + 1];
    let r1x = rightX[i + 1], r1z = rightZ[i + 1];

    const lDot = (l1x - l0x) * segDirX[i] + (l1z - l0z) * segDirZ[i];
    const rDot = (r1x - r0x) * segDirX[i] + (r1z - r0z) * segDirZ[i];
    if (lDot < 0) {
      const mx = (l0x + l1x) * 0.5;
      const mz = (l0z + l1z) * 0.5;
      l0x = mx; l0z = mz;
      l1x = mx; l1z = mz;
    }
    if (rDot < 0) {
      const mx = (r0x + r1x) * 0.5;
      const mz = (r0z + r1z) * 0.5;
      r0x = mx; r0z = mz;
      r1x = mx; r1z = mz;
    }

    pushUpwardQuad(
      l0x,
      l0z,
      r0x,
      r0z,
      l1x,
      l1z,
      r1x,
      r1z,
      y,
      d0,
      d1,
      positions,
      normals,
      uvs
    );
  }

  if (withEndCaps && halfWidth >= 0.8 && halfWidth <= 12 && lateralOffset === 0) {
    appendRoundCap(pts[0].x, pts[0].z, halfWidth, y - 0.002, positions, normals, uvs);
    const last = pts[pts.length - 1];
    appendRoundCap(last.x, last.z, halfWidth, y - 0.002, positions, normals, uvs);
  }
}

function appendRibbonExcludingZones(
  points: Point2D[],
  halfWidth: number,
  y: number,
  positions: number[],
  normals: number[],
  uvs: number[],
  lateralOffset: number,
  exclusionZones: Array<{ x: number; z: number; rSq: number }>
) {
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 1.2) continue;

    // Chop segments cleanly around intersections so centerlines stop neatly before crosswalks
    const ux = dx / len;
    const uz = dz / len;
    const splits: Array<[number, number]> = [[0, len]];
    for (const z of exclusionZones) {
      const proj = (z.x - a.x) * ux + (z.z - a.z) * uz;
      const px = a.x + ux * proj;
      const pz = a.z + uz * proj;
      const perpSq = (z.x - px) * (z.x - px) + (z.z - pz) * (z.z - pz);
      if (perpSq >= z.rSq) continue;
      const halfChord = Math.sqrt(z.rSq - perpSq);
      const cut0 = proj - halfChord;
      const cut1 = proj + halfChord;

      const nextSplits: Array<[number, number]> = [];
      for (const [s0, s1] of splits) {
        if (cut1 <= s0 || cut0 >= s1) {
          nextSplits.push([s0, s1]);
        } else {
          if (cut0 > s0 + 0.5) nextSplits.push([s0, cut0]);
          if (cut1 < s1 - 0.5) nextSplits.push([cut1, s1]);
        }
      }
      splits.length = 0;
      splits.push(...nextSplits);
    }

    for (const [s0, s1] of splits) {
      if (s1 - s0 < 1.0) continue;
      const p0 = { x: a.x + ux * s0, z: a.z + uz * s0 };
      const p1 = { x: a.x + ux * s1, z: a.z + uz * s1 };
      appendMiteredRibbon([p0, p1], halfWidth, y, positions, normals, uvs, lateralOffset, false);
    }
  }
}

function appendDashedRibbon(
  points: Point2D[],
  halfWidth: number,
  y: number,
  positions: number[],
  normals: number[],
  uvs: number[],
  exclusionZones: Array<{ x: number; z: number; rSq: number }> = [],
  step = 8.5,
  dashLen = 3.2,
  lateralOffset = 0
) {
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 6) continue;
    const ux = dx / len;
    const uz = dz / len;
    for (let d = 2.5; d + dashLen < len - 2.0; d += step) {
      const mx = a.x + ux * (d + dashLen * 0.5);
      const mz = a.z + uz * (d + dashLen * 0.5);
      if (exclusionZones.some((ez) => (ez.x - mx) ** 2 + (ez.z - mz) ** 2 < ez.rSq)) {
        continue;
      }
      const p0 = { x: a.x + ux * d, z: a.z + uz * d };
      const p1 = { x: a.x + ux * (d + dashLen), z: a.z + uz * (d + dashLen) };
      appendMiteredRibbon([p0, p1], halfWidth, y, positions, normals, uvs, lateralOffset, false);
    }
  }
}

function appendRailTies(
  points: Point2D[],
  halfWidth: number,
  tieSpacing: number,
  y: number,
  positions: number[],
  normals: number[],
  uvs: number[]
) {
  let acc = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 1.5) continue;
    const ux = dx / len;
    const uz = dz / len;
    const nx = -uz;
    const nz = ux;

    let d = tieSpacing - acc;
    while (d < len) {
      const cx = a.x + ux * d;
      const cz = a.z + uz * d;
      const tieHalfThick = 0.22;
      const p0 = { x: cx - nx * halfWidth, z: cz - nz * halfWidth };
      const p1 = { x: cx + nx * halfWidth, z: cz + nz * halfWidth };
      appendMiteredRibbon([p0, p1], tieHalfThick, y, positions, normals, uvs, 0, false);
      d += tieSpacing;
    }
    acc = (acc + len) % tieSpacing;
  }
}

function isNearBuilding(x: number, z: number, aabbs: BuildingAABB[], pad: number): boolean {
  for (let i = 0; i < aabbs.length; i++) {
    const b = aabbs[i];
    if (x >= b.minX - pad && x <= b.maxX + pad && z >= b.minZ - pad && z <= b.maxZ + pad) {
      return true;
    }
  }
  return false;
}

function isInsideRoadAsphalt(x: number, z: number, segs: RoadSegInfo[], clearance: number): boolean {
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const pad = s.halfW + clearance;
    if (x < s.minX - pad || x > s.maxX + pad || z < s.minZ - pad || z > s.maxZ + pad) {
      continue;
    }
    const dx = s.bx - s.ax;
    const dz = s.bz - s.az;
    const lenSq = dx * dx + dz * dz;
    if (lenSq < 1e-4) continue;
    const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / lenSq));
    const px = s.ax + t * dx;
    const pz = s.az + t * dz;
    const distSq = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (distSq < pad * pad) return true;
  }
  return false;
}

export function buildOsmTileGeometry(tile: DecodedOsmTile): BuiltTileGeometry {
  const isDetailZoom = tile.coord.z >= 14;
  const scaleFactor = isDetailZoom ? 1 : Math.max(1, tile.tileMeters / 1216);
  const yScale = isDetailZoom ? 1 : Math.max(1, scaleFactor * 0.45);
  const roadScale = isDetailZoom ? 1 : Math.min(16000, Math.pow(scaleFactor, 0.62));

  const isInWater = (x: number, z: number): boolean => {
    for (let i = 0; i < tile.waters.length; i++) {
      if (pointInPolyWithHoles({ x, z }, tile.waters[i])) return true;
    }
    return false;
  };

  // Pre-build road segment descriptors for intersection / exclusion / collision avoidance
  const roadSegsAll: RoadSegInfo[] = [];
  for (let rIdx = 0; rIdx < tile.roads.length; rIdx++) {
    const r = tile.roads[rIdx];
    const spec = ROAD_CLASS_DATASET[r.roadClass];
    const halfW = (r.oneway ? spec.onewayHalfWidthMeters : spec.halfWidthMeters) * roadScale;
    const isMajor = r.roadClass === 'major';
    const isMinor = r.roadClass === 'minor' || r.roadClass === 'service' || r.roadClass === 'path';
    for (let i = 0; i < r.points.length - 1; i++) {
      const p0 = r.points[i];
      const p1 = r.points[i + 1];
      const dx = p1.x - p0.x;
      const dz = p1.z - p0.z;
      if (dx * dx + dz * dz < 4) continue;
      roadSegsAll.push({
        roadIdx: rIdx,
        ax: p0.x,
        az: p0.z,
        bx: p1.x,
        bz: p1.z,
        minX: Math.min(p0.x, p1.x) - 2,
        maxX: Math.max(p0.x, p1.x) + 2,
        minZ: Math.min(p0.z, p1.z) - 2,
        maxZ: Math.max(p0.z, p1.z) + 2,
        oneway: r.oneway,
        isMajor,
        isMinor,
        halfW,
        angle: Math.atan2(dz, dx),
      });
    }
  }

  // Full-Zoom 3D Buildings: combine real OSM buildings (z>=14) + synthesized multi-unit blocks & city cores (z=10..12) + terrestrial skyline clusters (z=3..9)
  const effectiveBuildings: OsmBuildingPoly[] = [...tile.buildings];
  const biomeSpec = BIOME_PRESETS[tile.biomeId] ?? BIOME_PRESETS.nordic;
  const placedCenters: Array<{ x: number; z: number; r: number }> = [];

  const overlapsPlaced = (cx: number, cz: number, minDist: number): boolean => {
    for (let i = 0; i < placedCenters.length; i++) {
      const c = placedCenters[i];
      const d = minDist + c.r;
      if ((c.x - cx) * (c.x - cx) + (c.z - cz) * (c.z - cz) < d * d) return true;
    }
    return false;
  };

  if (!isDetailZoom && tile.buildings.length === 0) {
    if (tile.coord.z >= 10) {
      const blockW = Math.max(10, Math.min(36, tile.tileMeters * 0.0038));
      const blockD = Math.max(8, Math.min(28, tile.tileMeters * 0.0030));
      const baseH = Math.max(15, Math.min(48, tile.tileMeters * 0.0055));

      // 1) Synthesize downtown district massing around cityNodes so central hubs look authentically 3D at z=10..12
      for (let cIdx = 0; cIdx < tile.cityNodes.length && effectiveBuildings.length < 280; cIdx++) {
        const cn = tile.cityNodes[cIdx];
        const cityBiome = BIOME_PRESETS[cn.biome] ?? biomeSpec;
        const clusterSpan = Math.min(tile.tileMeters * 0.16, Math.max(700, cn.radiusMeters * 0.42));
        const unitCount = cn.tier === 1 ? 48 : cn.tier === 2 ? 32 : 20;

        for (let k = 0; k < unitCount * 2 && effectiveBuildings.length < 280; k++) {
          const sx = hashSeed(cIdx + 43, k, tile.coord.x);
          const sz = hashSeed(k, cIdx + 43, tile.coord.y);
          const ang = sx * Math.PI * 2;
          const rad = Math.sqrt(sz) * clusterSpan;
          const cx = cn.x + Math.cos(ang) * rad;
          const cz = cn.z + Math.sin(ang) * rad;
          if (isInWater(cx, cz)) continue;
          if (isInsideRoadAsphalt(cx, cz, roadSegsAll, blockW * 0.85)) continue;

          const seed = hashSeed(cx, cz, cIdx * 11 + k);
          const isCore = rad < clusterSpan * 0.36;
          const isHigh = isCore && seed < Math.max(0.42, cityBiome.towerRatio);
          const h = baseH * (isHigh ? 1.85 + seed * 1.6 : 0.85 + seed * 0.75);
          const hw = blockW * (0.48 + seed * 0.32);
          const hd = blockD * (0.48 + (1 - seed) * 0.32);
          if (overlapsPlaced(cx, cz, Math.max(hw, hd) * 0.9)) continue;

          placedCenters.push({ x: cx, z: cz, r: Math.max(hw, hd) });
          effectiveBuildings.push({
            outer: createRectFootprint(cx, cz, hw, hd, (seed - 0.5) * 1.1),
            holes: [],
            minHeight: 0,
            height: h,
            floors: Math.max(3, Math.round(h / 4)),
            hasGroundFloor: true,
            tone: cityBiome.defaultTones[Math.floor(seed * cityBiome.defaultTones.length) % cityBiome.defaultTones.length],
            roofStyle: isHigh ? 'flat' : 'hipped',
            roofColor: ROOF_PALETTE[Math.floor(seed * ROOF_PALETTE.length) % ROOF_PALETTE.length],
            isSolidPart: false,
            seed,
          });
        }
      }

      // 2) Populate regional urbanBlocks across districts
      for (let bIdx = 0; bIdx < tile.urbanBlocks.length && effectiveBuildings.length < 280; bIdx++) {
        const poly = tile.urbanBlocks[bIdx];
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (const p of poly.outer) {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.z < minZ) minZ = p.z;
          if (p.z > maxZ) maxZ = p.z;
        }
        const area = Math.abs(signedRingArea(poly.outer));
        const perBlockCount = Math.min(20, Math.max(2, Math.floor(area / (blockW * blockD * 18))));
        for (let k = 0; k < perBlockCount * 2 && effectiveBuildings.length < 280; k++) {
          const sx = hashSeed(bIdx + 17, k, tile.coord.x);
          const sz = hashSeed(k, bIdx + 17, tile.coord.y);
          const cx = minX + sx * (maxX - minX);
          const cz = minZ + sz * (maxZ - minZ);
          if (!pointInPolyWithHoles({ x: cx, z: cz }, poly)) continue;
          if (isInWater(cx, cz)) continue;
          if (isInsideRoadAsphalt(cx, cz, roadSegsAll, blockW * 0.85)) continue;

          const seed = hashSeed(cx, cz, bIdx * 7 + k);
          const isHigh = seed < biomeSpec.towerRatio;
          const h = baseH * (isHigh ? 1.45 + seed * 1.35 : 0.72 + seed * 0.65);
          const hw = blockW * (0.45 + seed * 0.35);
          const hd = blockD * (0.45 + (1 - seed) * 0.35);
          if (overlapsPlaced(cx, cz, Math.max(hw, hd) * 0.85)) continue;

          placedCenters.push({ x: cx, z: cz, r: Math.max(hw, hd) });
          effectiveBuildings.push({
            outer: createRectFootprint(cx, cz, hw, hd, (seed - 0.5) * 1.4),
            holes: [],
            minHeight: 0,
            height: h,
            floors: Math.max(2, Math.round(h / 4)),
            hasGroundFloor: true,
            tone: biomeSpec.defaultTones[Math.floor(seed * biomeSpec.defaultTones.length) % biomeSpec.defaultTones.length],
            roofStyle: isHigh ? 'flat' : 'hipped',
            roofColor: ROOF_PALETTE[Math.floor(seed * ROOF_PALETTE.length) % ROOF_PALETTE.length],
            isSolidPart: false,
            seed,
          });
        }
      }
    }

    if (tile.coord.z >= 3 && tile.coord.z <= 9 && tile.cityNodes.length > 0) {
      for (let cIdx = 0; cIdx < tile.cityNodes.length; cIdx++) {
        const cn = tile.cityNodes[cIdx];
        const cityBiome = BIOME_PRESETS[cn.biome] ?? biomeSpec;
        const clusterSpan = Math.min(tile.tileMeters * 0.015, Math.max(1800, cn.radiusMeters * 0.45));
        const towerCount = cn.tier === 1 ? 9 : cn.tier === 2 ? 6 : 4;
        const footBase = Math.max(65, Math.min(1800, tile.tileMeters * 0.0014));

        for (let t = 0; t < towerCount; t++) {
          const ang = (t / towerCount) * Math.PI * 2 + hashSeed(cIdx, t, 31) * 0.4;
          const rad = t === 0 ? 0 : clusterSpan * (0.28 + hashSeed(t, cIdx, 19) * 0.65);
          let tx = cn.x + Math.cos(ang) * rad;
          let tz = cn.z + Math.sin(ang) * rad;

          if (isInWater(tx, tz)) {
            // Pull coastal satellites toward dry land or omit if still in water
            let foundLand = false;
            for (const fAng of [ang + Math.PI, ang + Math.PI * 0.5, ang - Math.PI * 0.5]) {
              const candX = cn.x + Math.cos(fAng) * rad * 0.45;
              const candZ = cn.z + Math.sin(fAng) * rad * 0.45;
              if (!isInWater(candX, candZ)) {
                tx = candX;
                tz = candZ;
                foundLand = true;
                break;
              }
            }
            if (!foundLand) continue;
          }

          const seed = hashSeed(t + 5, cIdx + 3, 97);
          const footSize = footBase * (t === 0 ? 1.25 : 0.72 + seed * 0.35);
          const towerH = Math.max(140, footSize * (t === 0 ? 3.8 : 2.2 + seed * 2.2));
          effectiveBuildings.push({
            outer: createRectFootprint(tx, tz, footSize, footSize * 0.84, ang),
            holes: [],
            minHeight: 0,
            height: towerH,
            floors: Math.max(6, Math.min(48, Math.round(towerH / 22))),
            hasGroundFloor: false,
            tone: cityBiome.defaultTones[t % cityBiome.defaultTones.length],
            roofStyle: 'flat',
            roofColor: '#566478',
            isSolidPart: false,
            seed,
          });
        }
      }
    }
  }

  const wallBucketsMap = new Map<
    string,
    {
      tone: FacadeTone;
      floors: number;
      isTower: boolean;
      hasGroundFloor: boolean;
      pos: number[];
      norm: number[];
      uv: number[];
      col: number[];
    }
  >();
  const roofBucketsMap = new Map<
    string,
    { color: string; pos: number[]; uv: number[]; col: number[] }
  >();
  const solidBucketsMap = new Map<
    string,
    { color: string; pos: number[]; uv: number[]; col: number[] }
  >();
  const plinthPos: number[] = [];
  const plinthUv: number[] = [];
  const plinthCol: number[] = [];
  const trimPos: number[] = [];
  const trimUv: number[] = [];
  const trimCol: number[] = [];
  const chimneys: Array<{ x: number; y: number; z: number }> = [];
  const dormers: Array<{ x: number; y: number; z: number; ry: number }> = [];
  const penthouses: Array<{
    x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number;
  }> = [];
  const buildingAABBs: BuildingAABB[] = [];

  for (const b of effectiveBuildings) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of b.outer) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    buildingAABBs.push({ minX, maxX, minZ, maxZ });

    const baseY = b.minHeight === 0 ? Y_BUILDING_GROUND_ANCHOR : b.minHeight + Y_BUILDING_BASE_OFFSET;
    const topY = b.height + Y_BUILDING_BASE_OFFSET;
    const wallH = topY - baseY;
    const buildingTint = 0.94 + b.seed * 0.11;

    if (b.isSolidPart && b.solidColor) {
      let sb = solidBucketsMap.get(b.solidColor);
      if (!sb) {
        sb = { color: b.solidColor, pos: [], uv: [], col: [] };
        solidBucketsMap.set(b.solidColor, sb);
      }
      const tmpNorm: number[] = [];
      buildWallGeometryForRing(
        b.outer,
        baseY,
        topY,
        1,
        sb.pos,
        tmpNorm,
        sb.uv,
        sb.col,
        buildingTint,
        b.minHeight === 0,
        true
      );
      for (const h of b.holes) {
        buildWallGeometryForRing(
          h,
          baseY,
          topY,
          1,
          sb.pos,
          tmpNorm,
          sb.uv,
          sb.col,
          buildingTint,
          b.minHeight === 0,
          true
        );
      }
      if (b.minHeight > 0) {
        appendBottomCapWithHoles(b, baseY, sb.pos, tmpNorm, sb.uv, sb.col, 0.78);
      }
      if (isDetailZoom && wallH >= 3.2 && b.holes.length === 0) {
        if (b.minHeight === 0 && wallH >= 5.5) {
          appendBandExtrusion(
            b.outer,
            Y_BUILDING_GROUND_ANCHOR,
            Y_BUILDING_BASE_OFFSET + 1.15,
            0.20,
            plinthPos,
            plinthUv,
            false,
            plinthCol,
            0.94
          );
        }
        if (wallH >= 8.0) {
          appendVerticalPilastersForRing(b.outer, baseY + 0.5, topY - 0.16, trimPos, trimUv, trimCol);
        }
        appendBandExtrusion(
          b.outer,
          topY - 0.16,
          topY + 0.18,
          0.22,
          trimPos,
          trimUv,
          false,
          trimCol,
          0.98
        );
      }
    } else {
      const isTower = b.roofStyle === 'flat';
      const floorBucket = isTower
        ? 4
        : b.floors <= 2
          ? 2
          : b.floors <= 3
            ? 3
            : b.floors <= 4
              ? 4
              : b.floors <= 5
                ? 5
                : b.floors <= 7
                  ? 6
                  : 8;

      const wKey = `${isTower ? 'T' : 'L'}-${b.hasGroundFloor ? 'G' : 'U'}-${b.tone}-${floorBucket}`;
      let wb = wallBucketsMap.get(wKey);
      if (!wb) {
        wb = {
          tone: b.tone,
          floors: floorBucket,
          isTower,
          hasGroundFloor: b.hasGroundFloor,
          pos: [],
          norm: [],
          uv: [],
          col: [],
        };
        wallBucketsMap.set(wKey, wb);
      }

      const vMax = isTower ? Math.max(2, b.floors / 4) : 1;

      buildWallGeometryForRing(
        b.outer,
        baseY,
        topY,
        vMax,
        wb.pos,
        wb.norm,
        wb.uv,
        wb.col,
        buildingTint,
        b.hasGroundFloor,
        true
      );
      for (const h of b.holes) {
        buildWallGeometryForRing(
          h,
          baseY,
          topY,
          vMax,
          wb.pos,
          wb.norm,
          wb.uv,
          wb.col,
          buildingTint,
          b.hasGroundFloor,
          true
        );
      }
      if (b.minHeight > 0) {
        appendBottomCapWithHoles(b, baseY, wb.pos, wb.norm, wb.uv, wb.col, 0.78);
      }

      if (isDetailZoom) {
        if (!isTower) {
          if (b.minHeight === 0 && wallH >= 6.0) {
            const plinthTop = Y_BUILDING_BASE_OFFSET + Math.min(2.3, wallH * 0.16);
            appendBandExtrusion(
              b.outer,
              Y_BUILDING_GROUND_ANCHOR,
              plinthTop,
              0.24,
              plinthPos,
              plinthUv,
              false,
              plinthCol,
              0.92
            );
          }
          if (b.floors >= 4 && wallH >= 11.0) {
            const beltY = Y_BUILDING_BASE_OFFSET + Math.min(3.8, (b.height - b.minHeight) / b.floors);
            appendBandExtrusion(
              b.outer,
              beltY - 0.10,
              beltY + 0.16,
              0.16,
              trimPos,
              trimUv,
              false,
              trimCol,
              0.97
            );
            appendVerticalPilastersForRing(b.outer, beltY + 0.16, topY - 0.18, trimPos, trimUv, trimCol);
          }
        } else {
          const stepH = 10.5;
          for (let fy = baseY + stepH; fy < topY - 3; fy += stepH) {
            appendBandExtrusion(b.outer, fy - 0.12, fy + 0.14, 0.24, trimPos, trimUv, false, trimCol, 0.96);
          }
        }
      }
    }

    let rb = roofBucketsMap.get(b.roofColor);
    if (!rb) {
      rb = { color: b.roofColor, pos: [], uv: [], col: [] };
      roofBucketsMap.set(b.roofColor, rb);
    }
    appendBuildingRoof(
      b,
      isDetailZoom,
      rb.pos,
      rb.uv,
      rb.col,
      trimPos,
      trimUv,
      trimCol,
      chimneys,
      dormers,
      penthouses,
      buildingTint
    );
  }

  const wallBuckets: WallBucketData[] = [];
  for (const wb of wallBucketsMap.values()) {
    if (wb.pos.length === 0) continue;
    wallBuckets.push({
      tone: wb.tone,
      floors: wb.floors,
      isTower: wb.isTower,
      hasGroundFloor: wb.hasGroundFloor,
      pos: new Float32Array(wb.pos),
      norm: new Float32Array(wb.norm),
      uv: new Float32Array(wb.uv),
      col: new Float32Array(wb.col),
    });
  }

  const roofBuckets: RoofBucketData[] = [];
  for (const rb of roofBucketsMap.values()) {
    if (rb.pos.length === 0) continue;
    roofBuckets.push({
      color: rb.color,
      pos: new Float32Array(rb.pos),
      norm: computeTriangleNormals(rb.pos),
      uv: new Float32Array(rb.uv),
      col: new Float32Array(rb.col),
    });
  }

  const solidBuckets: SolidBucketData[] = [];
  for (const sb of solidBucketsMap.values()) {
    if (sb.pos.length === 0) continue;
    solidBuckets.push({
      color: sb.color,
      pos: new Float32Array(sb.pos),
      norm: computeTriangleNormals(sb.pos),
      uv: new Float32Array(sb.uv),
      col: new Float32Array(sb.col),
    });
  }

  const plinth: MeshBufferData = {
    pos: new Float32Array(plinthPos),
    norm: computeTriangleNormals(plinthPos),
    uv: new Float32Array(plinthUv),
    col: new Float32Array(plinthCol),
  };

  const trim: MeshBufferData = {
    pos: new Float32Array(trimPos),
    norm: computeTriangleNormals(trimPos),
    uv: new Float32Array(trimUv),
    col: new Float32Array(trimCol),
  };

  const chimMats: number[] = [];
  const chimCapMats: number[] = [];
  if (isDetailZoom) {
    for (const c of chimneys) {
      writeMatrix4(chimMats, c.x, c.y, c.z, 0, 0, 0, 1, 1, 1);
      writeMatrix4(chimCapMats, c.x, c.y + 0.72, c.z, 0, 0, 0, 1, 1, 1);
    }
  }

  const dormerMats: number[] = [];
  if (isDetailZoom) {
    for (const dm of dormers) {
      writeMatrix4(dormerMats, dm.x, dm.y, dm.z, 0, dm.ry, 0, 1, 1, 1);
    }
  }

  const phMats: number[] = [];
  for (const ph of penthouses) {
    writeMatrix4(phMats, ph.x, ph.y, ph.z, 0, ph.ry, 0, ph.sx, ph.sy, ph.sz);
  }

  // Roads, Sidewalks, Curbs, Bridge Parapets & Signalized Intersections
  const asphaltPos: number[] = [], asphaltNorm: number[] = [], asphaltUv: number[] = [];
  const sidewalkPos: number[] = [], sidewalkNorm: number[] = [], sidewalkUv: number[] = [];
  const curbPos: number[] = [], curbNorm: number[] = [], curbUv: number[] = [];
  const yellowPos: number[] = [], yellowNorm: number[] = [], yellowUv: number[] = [];
  const dashedPos: number[] = [], dashedNorm: number[] = [], dashedUv: number[] = [];
  const pathPos: number[] = [], pathNorm: number[] = [], pathUv: number[] = [];

  const arterialSegs = roadSegsAll.filter((s) => !tile.roads[s.roadIdx].isBridge && (s.isMajor || !s.isMinor || tile.roads[s.roadIdx].roadClass === 'minor'));

  for (let rIdx = 0; rIdx < tile.roads.length; rIdx++) {
    const r = tile.roads[rIdx];
    const spec = ROAD_CLASS_DATASET[r.roadClass];

    if (r.roadClass === 'path') {
      appendMiteredRibbon(r.points, spec.halfWidthMeters * roadScale, spec.elevationY * yScale, pathPos, pathNorm, pathUv, 0, true, spec.maxMiterRatio);
      continue;
    }
    if (r.roadClass === 'service') {
      appendMiteredRibbon(r.points, spec.halfWidthMeters * roadScale, spec.elevationY * yScale, asphaltPos, asphaltNorm, asphaltUv, 0, true, spec.maxMiterRatio);
      continue;
    }

    const halfW = (r.oneway ? spec.onewayHalfWidthMeters : spec.halfWidthMeters) * roadScale;
    const bridgeRaise = r.isBridge ? BRIDGE_STYLE_DATASET.deckRaiseMeters * yScale : 0;
    const yRoad = spec.elevationY * yScale + bridgeRaise;
    const yCurb = Y_CURB * yScale + bridgeRaise;

    if (isDetailZoom && spec.sidewalkExtraMeters > 0 && !r.isBridge) {
      appendMiteredRibbon(
        r.points,
        halfW + spec.sidewalkExtraMeters * roadScale,
        Y_SIDEWALK * yScale,
        sidewalkPos,
        sidewalkNorm,
        sidewalkUv,
        0,
        true,
        spec.maxMiterRatio
      );
    }

    appendMiteredRibbon(
      r.points,
      halfW + spec.curbLipExtraMeters * roadScale,
      yCurb,
      curbPos,
      curbNorm,
      curbUv,
      0,
      true,
      spec.maxMiterRatio
    );
    appendMiteredRibbon(
      r.points,
      halfW,
      yRoad,
      asphaltPos,
      asphaltNorm,
      asphaltUv,
      0,
      true,
      spec.maxMiterRatio
    );

    if (isDetailZoom && r.isBridge) {
      const paraOffset = halfW + BRIDGE_STYLE_DATASET.parapetHalfWidth;
      appendMiteredRibbon(
        r.points,
        BRIDGE_STYLE_DATASET.parapetHalfWidth,
        yRoad + 0.16,
        curbPos,
        curbNorm,
        curbUv,
        -paraOffset,
        false,
        spec.maxMiterRatio
      );
      appendMiteredRibbon(
        r.points,
        BRIDGE_STYLE_DATASET.parapetHalfWidth,
        yRoad + 0.16,
        curbPos,
        curbNorm,
        curbUv,
        paraOffset,
        false,
        spec.maxMiterRatio
      );
    }
  }

  interface JunctionLeg {
    lx: number;
    lz: number;
    halfW: number;
    isMajor: boolean;
  }

  interface IncomingApproach {
    tx: number;
    tz: number;
    halfW: number;
    isMajor: boolean;
  }

  interface SignalCenter {
    x: number;
    z: number;
    ax: number;
    az: number;
    bx: number;
    bz: number;
    legs: JunctionLeg[];
    approaches: IncomingApproach[];
    score: number;
  }

  const trafficPostMats: number[] = [];
  const trafficArmMats: number[] = [];
  const trafficBoxMats: number[] = [];
  const trafficLensMats: number[] = [];
  const trafficLensCols: number[] = [];
  const utilPoleMats: number[] = [];
  const utilCrossArmMats: number[] = [];
  const lampHeadMats: number[] = [];
  const lampBulbMats: number[] = [];
  const signalCenters: SignalCenter[] = [];
  const intersectionExclusions: Array<{ x: number; z: number; rSq: number }> = [];

  if (isDetailZoom) {
    const rawCrossings: Array<{ x: number; z: number; score: number }> = [];
    for (let i = 0; i < arterialSegs.length; i++) {
      const s1 = arterialSegs[i];
      const rdx = s1.bx - s1.ax;
      const rdz = s1.bz - s1.az;
      for (let j = i + 1; j < arterialSegs.length; j++) {
        const s2 = arterialSegs[j];
        if (s1.roadIdx === s2.roadIdx) continue;
        if (s1.isMinor && s2.isMinor) continue;
        if (!s1.isMajor && !s2.isMajor && (s1.isMinor || s2.isMinor)) continue;
        if (
          s1.maxX < s2.minX ||
          s1.minX > s2.maxX ||
          s1.maxZ < s2.minZ ||
          s1.minZ > s2.maxZ
        ) {
          continue;
        }
        const sdx = s2.bx - s2.ax;
        const sdz = s2.bz - s2.az;
        const denom = rdx * sdz - rdz * sdx;
        const l1 = Math.hypot(rdx, rdz);
        const l2 = Math.hypot(sdx, sdz);
        if (Math.abs(denom) < 0.74 * l1 * l2) continue;

        const qpx = s2.ax - s1.ax;
        const qpz = s2.az - s1.az;
        const t = (qpx * sdz - qpz * sdx) / denom;
        const u = (qpx * rdz - qpz * rdx) / denom;
        if (t >= -0.04 && t <= 1.04 && u >= -0.04 && u <= 1.04) {
          const isInteriorBoth = t > 0.1 && t < 0.9 && u > 0.1 && u < 0.9;
          if ((s1.isMinor || s2.isMinor) && !isInteriorBoth) continue;
          rawCrossings.push({
            x: s1.ax + t * rdx,
            z: s1.az + t * rdz,
            score:
              (s1.isMajor && s2.isMajor ? 20 : s1.isMajor || s2.isMajor ? 12 : 6) +
              (isInteriorBoth ? 6 : 2),
          });
        }
      }
    }
    rawCrossings.sort((a, b) => b.score - a.score);

    for (const cand of rawCrossings) {
      if (
        signalCenters.some(
          (s) => (s.x - cand.x) * (s.x - cand.x) + (s.z - cand.z) * (s.z - cand.z) < 1156
        )
      ) {
        continue;
      }

      const legs: JunctionLeg[] = [];
      const approaches: IncomingApproach[] = [];

      const addLeg = (lx: number, lz: number, halfW: number, isMajor: boolean) => {
        for (const ex of legs) {
          if (ex.lx * lx + ex.lz * lz > 0.866) {
            if (halfW > ex.halfW) ex.halfW = halfW;
            if (isMajor) ex.isMajor = true;
            return;
          }
        }
        legs.push({ lx, lz, halfW, isMajor });
      };

      const addApproach = (tx: number, tz: number, halfW: number, isMajor: boolean) => {
        for (const ex of approaches) {
          if (ex.tx * tx + ex.tz * tz > 0.866) {
            if (halfW > ex.halfW) ex.halfW = halfW;
            if (isMajor) ex.isMajor = true;
            return;
          }
        }
        approaches.push({ tx, tz, halfW, isMajor });
      };

      for (let i = 0; i < arterialSegs.length; i++) {
        const s = arterialSegs[i];
        if (
          cand.x < s.minX - 10 ||
          cand.x > s.maxX + 10 ||
          cand.z < s.minZ - 10 ||
          cand.z > s.maxZ + 10
        ) {
          continue;
        }
        const dx = s.bx - s.ax;
        const dz = s.bz - s.az;
        const segLen = Math.hypot(dx, dz);
        if (segLen < 4.5) continue;
        const ux = dx / segLen;
        const uz = dz / segLen;

        const tProj = Math.max(0, Math.min(1, ((cand.x - s.ax) * dx + (cand.z - s.az) * dz) / (segLen * segLen)));
        const px = s.ax + tProj * dx;
        const pz = s.az + tProj * dz;
        const dist = Math.hypot(cand.x - px, cand.z - pz);
        if (dist > 6.5) continue;

        const distA = Math.hypot(px - s.ax, pz - s.az);
        const distB = Math.hypot(px - s.bx, pz - s.bz);

        if (distA >= 5.5 && distB >= 5.5) {
          addLeg(ux, uz, s.halfW, s.isMajor);
          addLeg(-ux, -uz, s.halfW, s.isMajor);
          addApproach(ux, uz, s.halfW, s.isMajor);
          if (!s.oneway) addApproach(-ux, -uz, s.halfW, s.isMajor);
        } else if (distB < 8.0 && distA >= 4.5) {
          addLeg(-ux, -uz, s.halfW, s.isMajor);
          addApproach(ux, uz, s.halfW, s.isMajor);
        } else if (distA < 8.0 && distB >= 4.5) {
          addLeg(ux, uz, s.halfW, s.isMajor);
          if (!s.oneway) addApproach(-ux, -uz, s.halfW, s.isMajor);
        }
      }

      if (legs.length < 3 || approaches.length < 2) continue;

      let bestCross = 0;
      let primaryApp = approaches[0];
      let crossApp = approaches[1];
      for (let a = 0; a < approaches.length; a++) {
        for (let b = a + 1; b < approaches.length; b++) {
          const cross = Math.abs(
            approaches[a].tx * approaches[b].tz - approaches[a].tz * approaches[b].tx
          );
          const weight = cross * (approaches[a].halfW + approaches[b].halfW);
          if (cross >= 0.71 && weight > bestCross) {
            bestCross = weight;
            primaryApp = approaches[a].halfW >= approaches[b].halfW ? approaches[a] : approaches[b];
            crossApp = approaches[a].halfW >= approaches[b].halfW ? approaches[b] : approaches[a];
          }
        }
      }
      if (bestCross === 0) continue;

      signalCenters.push({
        x: cand.x,
        z: cand.z,
        ax: primaryApp.tx,
        az: primaryApp.tz,
        bx: crossApp.tx,
        bz: crossApp.tz,
        legs,
        approaches,
        score: cand.score,
      });
      intersectionExclusions.push({ x: cand.x, z: cand.z, rSq: 78 });
      if (signalCenters.length >= 22) break;
    }

    // Zebra crosswalks + stop bars at intersections
    for (const sc of signalCenters) {
      const cwY = Y_ROAD_MAJOR + 0.095;
      for (const leg of sc.legs) {
        let cwDist = 4.8;
        for (const other of sc.legs) {
          const dot = Math.abs(leg.lx * other.lx + leg.lz * other.lz);
          if (dot < 0.65) {
            const nLx = -other.lz, nLz = other.lx;
            const cross = Math.max(0.70, Math.abs(leg.lx * nLx + leg.lz * nLz));
            const req = (other.halfW + 1.65 + (leg.halfW * 0.78) * Math.abs((-leg.lz) * nLx + leg.lx * nLz)) / cross;
            if (req > cwDist) cwDist = req;
          }
        }
        const stripeCount = leg.halfW >= 3.6 ? 5 : 4;
        const span = leg.halfW * 0.78;
        for (let s = -stripeCount + 1; s <= stripeCount - 1; s += 2) {
          const lat = (s / stripeCount) * span;
          const cx = sc.x + cwDist * leg.lx - lat * leg.lz;
          const cz = sc.z + cwDist * leg.lz + lat * leg.lx;
          appendMiteredRibbon(
            [
              { x: cx - 0.85 * leg.lx, z: cz - 0.85 * leg.lz },
              { x: cx + 0.85 * leg.lx, z: cz + 0.85 * leg.lz },
            ],
            0.23,
            cwY,
            dashedPos,
            dashedNorm,
            dashedUv,
            0,
            false
          );
        }
        // Crisp stop bar cleanly behind the zebra crosswalk
        const sbDist = cwDist + 1.55;
        const nX = -leg.lz;
        const nZ = leg.lx;
        const sbx = sc.x + sbDist * leg.lx;
        const sbz = sc.z + sbDist * leg.lz;
        const stopSpan = leg.halfW * 0.72;
        appendMiteredRibbon(
          [
            { x: sbx - nX * stopSpan, z: sbz - nZ * stopSpan },
            { x: sbx + nX * stopSpan, z: sbz + nZ * stopSpan },
          ],
          0.18,
          cwY,
          dashedPos,
          dashedNorm,
          dashedUv,
          0,
          false
        );
      }
    }

    for (let sIdx = 0; sIdx < signalCenters.length; sIdx++) {
      const sc = signalCenters[sIdx];
      const phaseFlip = sIdx % 2 === 0;

      for (const app of sc.approaches) {
        const faceX = -app.tx;
        const faceZ = -app.tz;
        const rightX = -app.tz;
        const rightZ = app.tx;
        const curbDist = app.halfW + 1.25;

        let backDist = 5.4;
        for (const leg of sc.legs) {
          const dot = Math.abs(app.tx * leg.lx + app.tz * leg.lz);
          if (dot < 0.68) {
            const nLx = -leg.lz, nLz = leg.lx;
            const cross = app.tx * nLx + app.tz * nLz;
            const absCross = Math.max(0.70, Math.abs(cross));
            const rightProj = (rightX * nLx + rightZ * nLz) * Math.sign(cross || 1);
            const req = (leg.halfW + 1.85 + curbDist * rightProj) / absCross;
            if (req > backDist) backDist = req;
          }
        }

        const px = sc.x + faceX * backDist + rightX * curbDist;
        const pz = sc.z + faceZ * backDist + rightZ * curbDist;

        if (isNearBuilding(px, pz, buildingAABBs, 1.05)) continue;
        if (isInsideRoadAsphalt(px, pz, arterialSegs, 0.25)) continue;
        if (isInWater(px, pz)) continue;

        const armX = -rightX;
        const armZ = -rightZ;
        const armYaw = -Math.atan2(armZ, armX);
        const faceYaw = Math.atan2(faceX, faceZ);

        writeMatrix4(trafficPostMats, px, Y_CURB, pz, 0, armYaw, 0, 1, 1, 1);

        const armHalf = Math.max(1.4, Math.min(2.1, app.halfW * 0.36 + 0.58));
        writeMatrix4(
          trafficArmMats,
          px + armX * armHalf,
          Y_CURB + 5.15,
          pz + armZ * armHalf,
          0,
          armYaw,
          0,
          armHalf / 1.55,
          1,
          1
        );

        const boxDist = armHalf * 1.62;
        const boxX = px + armX * boxDist;
        const boxZ = pz + armZ * boxDist;
        writeMatrix4(trafficBoxMats, boxX, Y_CURB + 4.65, boxZ, 0, faceYaw, 0, 1, 1, 1);

        writeMatrix4(
          trafficBoxMats,
          px + faceX * 0.24,
          Y_CURB + 2.95,
          pz + faceZ * 0.24,
          0,
          faceYaw,
          0,
          0.78,
          0.78,
          0.78
        );

        const alignA = Math.abs(app.tx * sc.ax + app.tz * sc.az);
        const alignB = Math.abs(app.tx * sc.bx + app.tz * sc.bz);
        const axisGreen = alignA >= alignB ? phaseFlip : !phaseFlip;

        const lensDefs: Array<{ dy: number; col: [number, number, number] }> = [
          { dy: 0.29, col: !axisGreen ? [1.0, 0.14, 0.12] : [0.16, 0.08, 0.08] },
          { dy: 0.0, col: [0.18, 0.14, 0.06] },
          { dy: -0.29, col: axisGreen ? [0.12, 1.0, 0.44] : [0.07, 0.16, 0.09] },
        ];

        for (const l of lensDefs) {
          writeMatrix4(
            trafficLensMats,
            boxX + faceX * 0.21,
            Y_CURB + 4.65 + l.dy,
            boxZ + faceZ * 0.21,
            0,
            faceYaw,
            0,
            1,
            1,
            1
          );
          trafficLensCols.push(l.col[0], l.col[1], l.col[2]);

          writeMatrix4(
            trafficLensMats,
            px + faceX * 0.41,
            Y_CURB + 2.95 + l.dy * 0.78,
            pz + faceZ * 0.41,
            0,
            faceYaw,
            0,
            0.78,
            0.78,
            0.78
          );
          trafficLensCols.push(l.col[0], l.col[1], l.col[2]);
        }
      }
    }

    // Road lane markings (neatly trimmed out of intersections so yellow/dashed lines don't cut zebra crossings)
    for (const r of tile.roads) {
      if (r.roadClass !== 'major' && r.roadClass !== 'tertiary') continue;
      const spec = ROAD_CLASS_DATASET[r.roadClass];
      const yRoad = spec.elevationY + (r.isBridge ? BRIDGE_STYLE_DATASET.deckRaiseMeters : 0);

      if (r.roadClass === 'major' && !r.oneway) {
        appendRibbonExcludingZones(
          r.points,
          0.12,
          yRoad + 0.08,
          yellowPos,
          yellowNorm,
          yellowUv,
          -0.21,
          intersectionExclusions
        );
        appendRibbonExcludingZones(
          r.points,
          0.12,
          yRoad + 0.08,
          yellowPos,
          yellowNorm,
          yellowUv,
          0.21,
          intersectionExclusions
        );
        // Edge shoulder dashed lines on wide 2-way highways/arterials
        appendDashedRibbon(r.points, 0.08, yRoad + 0.08, dashedPos, dashedNorm, dashedUv, intersectionExclusions, 9.0, 3.0, -2.55);
        appendDashedRibbon(r.points, 0.08, yRoad + 0.08, dashedPos, dashedNorm, dashedUv, intersectionExclusions, 9.0, 3.0, 2.55);
      } else if ((r.roadClass === 'major' && r.oneway) || r.roadClass === 'tertiary') {
        appendDashedRibbon(r.points, 0.12, yRoad + 0.08, dashedPos, dashedNorm, dashedUv, intersectionExclusions);
      }
    }

    // Streetlight & utility poles along major/tertiary streets
    let poleCounter = 0;
    for (const r of tile.roads) {
      if ((r.roadClass !== 'major' && r.roadClass !== 'tertiary') || r.isBridge) continue;
      const isMajor = r.roadClass === 'major';
      const spec = ROAD_CLASS_DATASET[r.roadClass];
      const halfW = r.oneway ? spec.onewayHalfWidthMeters : spec.halfWidthMeters;
      const curbOff = halfW + 0.56;
      const spacing = isMajor ? 36 : 46;
      let distSincePole = spacing * 0.45;

      for (let i = 0; i < r.points.length - 1; i++) {
        const a = r.points[i];
        const b = r.points[i + 1];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const segLen = Math.hypot(dx, dz);
        if (segLen < 8) continue;

        const ux = dx / segLen;
        const uz = dz / segLen;
        const nx = -uz;
        const nz = ux;
        const segAngle = Math.atan2(dz, dx);

        let d = spacing - distSincePole;
        while (d < segLen - 6) {
          if (poleCounter >= 170) break;
          const side = poleCounter % 2 === 0 ? 1 : -1;
          const px = a.x + ux * d + nx * curbOff * side;
          const pz = a.z + uz * d + nz * curbOff * side;

          const nearSignal = signalCenters.some(
            (s) => (s.x - px) * (s.x - px) + (s.z - pz) * (s.z - pz) < 324
          );
          if (
            !nearSignal &&
            !isNearBuilding(px, pz, buildingAABBs, 1.25) &&
            !isInsideRoadAsphalt(px, pz, arterialSegs, 0.25) &&
            !isInWater(px, pz)
          ) {
            const inX = -nx * side;
            const inZ = -nz * side;
            const poleYaw = -Math.atan2(inZ, inX);

            writeMatrix4(utilPoleMats, px, Y_CURB, pz, 0, poleYaw, 0, 1, 1, 1);

            if (isMajor && poleCounter % 2 === 0) {
              writeMatrix4(
                utilCrossArmMats,
                px + inX * 0.15,
                Y_CURB + 5.55,
                pz + inZ * 0.15,
                0,
                -segAngle,
                0,
                1,
                1,
                1
              );
            }

            writeMatrix4(
              lampHeadMats,
              px + inX * 0.68,
              Y_CURB + 6.08,
              pz + inZ * 0.68,
              0,
              poleYaw,
              0,
              1,
              1,
              1
            );
            writeMatrix4(
              lampBulbMats,
              px + inX * 1.24,
              Y_CURB + 6.00,
              pz + inZ * 1.24,
              0,
              poleYaw,
              0,
              1,
              1,
              1
            );
            poleCounter++;
          }
          d += spacing;
        }
        distSincePole = (distSincePole + segLen) % spacing;
        if (poleCounter >= 170) break;
      }
      if (poleCounter >= 170) break;
    }
  } else if (tile.coord.z >= 7) {
    // At mid zooms (z=7..13), draw crisp centerlines along major highways too!
    for (const r of tile.roads) {
      if (r.roadClass !== 'major') continue;
      const yRoad = Y_ROAD_MAJOR * yScale;
      appendMiteredRibbon(
        r.points,
        0.16 * roadScale,
        yRoad + 0.08 * yScale,
        yellowPos,
        yellowNorm,
        yellowUv,
        0,
        false
      );
    }
  }

  // Railways: ballast bed + twin parallel steel rails + crossties
  const railBallastPos: number[] = [], railBallastNorm: number[] = [], railBallastUv: number[] = [];
  const railTrackPos: number[] = [], railTrackNorm: number[] = [], railTrackUv: number[] = [];
  for (const rw of tile.railways) {
    const rScale = isDetailZoom ? 1 : Math.min(40, Math.pow(scaleFactor, 0.58));
    const yRail = RAIL_STYLE_DATASET.elevationY * yScale;
    appendMiteredRibbon(
      rw,
      RAIL_STYLE_DATASET.ballastHalfWidth * rScale,
      yRail,
      railBallastPos,
      railBallastNorm,
      railBallastUv,
      0,
      false,
      1.6
    );
    const gauge = RAIL_STYLE_DATASET.railGaugeHalf * rScale;
    const crownW = RAIL_STYLE_DATASET.railCrownHalfWidth * rScale;
    appendMiteredRibbon(rw, crownW, yRail + 0.06 * yScale, railTrackPos, railTrackNorm, railTrackUv, -gauge, false, 1.6);
    appendMiteredRibbon(rw, crownW, yRail + 0.06 * yScale, railTrackPos, railTrackNorm, railTrackUv, gauge, false, 1.6);
    if (isDetailZoom) {
      appendRailTies(
        rw,
        RAIL_STYLE_DATASET.railGaugeHalf * 1.45,
        RAIL_STYLE_DATASET.tieSpacingMeters,
        yRail + 0.03,
        railBallastPos,
        railBallastNorm,
        railBallastUv
      );
    }
  }

  // Landuse urban ground blocks (z >= 9)
  const urbanBlockPos: number[] = [], urbanBlockNorm: number[] = [], urbanBlockUv: number[] = [];
  for (const ub of tile.urbanBlocks) {
    appendFlatPolygonWithHoles(ub, Y_URBAN_BLOCK * yScale, urbanBlockPos, urbanBlockNorm, urbanBlockUv, 0.03);
  }

  const plazaPos: number[] = [], plazaNorm: number[] = [], plazaUv: number[] = [];
  for (const pl of tile.plazas) {
    appendFlatPolygonWithHoles(pl, Y_PLAZA * yScale, plazaPos, plazaNorm, plazaUv, 0.12);
  }

  const pierPos: number[] = [], pierNorm: number[] = [], pierUv: number[] = [];
  for (const pr of tile.piers) {
    appendFlatPolygonWithHoles(pr, Y_PIER_TOP, pierPos, pierNorm, pierUv, 0.1);
    buildWallGeometryForRing(pr.outer, Y_WATER - 0.3, Y_PIER_TOP, 1, pierPos, pierNorm, pierUv);
  }

  const rockPos: number[] = [], rockNorm: number[] = [], rockUv: number[] = [];
  for (const rk of tile.rocks) {
    appendFlatPolygonWithHoles(rk, Y_ROCK * yScale, rockPos, rockNorm, rockUv, 0.08);
  }

  const parkPos: number[] = [], parkNorm: number[] = [], parkUv: number[] = [];
  const parkUvScale = isDetailZoom ? 0.05 : 0.05 / Math.max(1, scaleFactor * 0.5);
  for (const p of tile.parks) {
    appendFlatPolygonWithHoles(p, Y_PARK * yScale, parkPos, parkNorm, parkUv, parkUvScale);
  }

  const pitchPos: number[] = [], pitchNorm: number[] = [], pitchUv: number[] = [];
  for (const pt of tile.pitches) {
    appendFlatPolygonWithHoles(pt, Y_PITCH, pitchPos, pitchNorm, pitchUv, 0.08);
  }

  const waterPos: number[] = [], waterNorm: number[] = [], waterUv: number[] = [];
  const waterUvScale = isDetailZoom ? 0.015 : 0.015 / Math.max(1, scaleFactor * 0.5);
  for (const w of tile.waters) {
    appendFlatPolygonWithHoles(w, Y_WATER, waterPos, waterNorm, waterUv, waterUvScale);
  }

  const waterwayPos: number[] = [], waterwayNorm: number[] = [], waterwayUv: number[] = [];
  const riverHalfW = Math.max(3.5, Math.min(28000, tile.tileMeters * 0.0045));
  for (const ww of tile.waterways) {
    appendMiteredRibbon(ww, riverHalfW, Y_WATERWAY * yScale, waterwayPos, waterwayNorm, waterwayUv, 0, true, 1.5);
  }

  const borderPos: number[] = [], borderNorm: number[] = [], borderUv: number[] = [];
  const borderHalfW = Math.max(8, Math.min(8200, tile.tileMeters * 0.0011));
  for (const bd of tile.borders) {
    appendMiteredRibbon(bd, borderHalfW, Y_BORDER * yScale, borderPos, borderNorm, borderUv, 0, true, 1.4);
  }

  // Organic multi-part trees & contact shadows across mid-to-close zoom
  const deciduous = tile.trees.filter((t) => t.kind === 'deciduous');
  const pines = tile.trees.filter((t) => t.kind === 'pine');
  const palms = tile.trees.filter((t) => t.kind === 'palm');

  const treeShadowMats: number[] = [];
  for (const t of tile.trees) {
    const sr = t.kind === 'palm' ? 1.85 * t.scale : 2.25 * t.scale;
    writeMatrix4(treeShadowMats, t.x, Y_PARK * yScale + 0.025, t.z, 0, 0, 0, sr, 1, sr);
  }

  const decTrunkMats: number[] = [];
  const decLobeMats: number[] = [];
  const decLobeCols: number[] = [];
  const decPalette = TREE_PALETTES.deciduous;
  const lobeOffsets = [
    { dx: 0, dy: 3.45, dz: 0, s: 1.65 },
    { dx: 0.92, dy: 2.75, dz: 0.55, s: 1.22 },
    { dx: -0.88, dy: 2.85, dz: 0.45, s: 1.24 },
    { dx: 0.12, dy: 2.82, dz: -0.90, s: 1.18 },
    { dx: -0.25, dy: 4.15, dz: 0.15, s: 0.98 },
  ];
  deciduous.forEach((t, idx) => {
    writeMatrix4(decTrunkMats, t.x, Y_PARK * yScale, t.z, 0, idx * 1.7, 0, t.scale, t.scale, t.scale);
    const angle = idx * 2.1;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    lobeOffsets.forEach((lo, lIdx) => {
      const rx = lo.dx * cos - lo.dz * sin;
      const rz = lo.dx * sin + lo.dz * cos;
      const sc = lo.s * t.scale;
      writeMatrix4(
        decLobeMats,
        t.x + rx * t.scale,
        Y_PARK * yScale + lo.dy * t.scale,
        t.z + rz * t.scale,
        lIdx * 0.4,
        angle,
        0,
        sc,
        sc * 0.88,
        sc
      );
      const rgb = decPalette[(t.toneIndex + lIdx) % decPalette.length];
      decLobeCols.push(rgb[0], rgb[1], rgb[2]);
    });
  });

  const pineTrunkMats: number[] = [];
  const pineConeMats: number[] = [];
  const pineConeCols: number[] = [];
  const pinePalette = TREE_PALETTES.pine;
  const pineTiers = [
    { dy: 2.25, r: 1.65, h: 1.45 },
    { dy: 3.55, r: 1.28, h: 1.32 },
    { dy: 4.75, r: 0.86, h: 1.18 },
    { dy: 5.65, r: 0.48, h: 0.85 },
  ];
  pines.forEach((t, idx) => {
    writeMatrix4(pineTrunkMats, t.x, Y_PARK * yScale, t.z, 0, idx * 0.9, 0, t.scale, t.scale, t.scale);
    pineTiers.forEach((td, tIdx) => {
      writeMatrix4(
        pineConeMats,
        t.x,
        Y_PARK * yScale + td.dy * t.scale,
        t.z,
        0,
        idx * 0.7 + tIdx * 0.5,
        0,
        td.r * t.scale,
        td.h * t.scale,
        td.r * t.scale
      );
      const rgb = pinePalette[(t.toneIndex + tIdx) % pinePalette.length];
      pineConeCols.push(rgb[0], rgb[1], rgb[2]);
    });
  });

  const palmTrunkMats: number[] = [];
  const palmFrondMats: number[] = [];
  const palmFrondCols: number[] = [];
  const palmPalette = TREE_PALETTES.palm;
  palms.forEach((t, idx) => {
    const lean = ((idx % 5) - 2) * 0.038;
    const yaw = idx * 1.4;
    const hScale = t.scale * 1.15;
    writeMatrix4(palmTrunkMats, t.x, Y_PARK * yScale, t.z, lean, yaw, 0, t.scale * 0.9, hScale, t.scale * 0.9);

    const crownY = Y_PARK * yScale + 5.8 * hScale;
    const crownX = t.x + Math.sin(yaw) * Math.sin(lean) * 2.2 * hScale;
    const crownZ = t.z + Math.cos(yaw) * Math.sin(lean) * 2.2 * hScale;
    for (let f = 0; f < 7; f++) {
      const fYaw = yaw + (f * Math.PI * 2) / 7;
      const pitch = 0.34 + (f % 2) * 0.20;
      writeMatrix4(
        palmFrondMats,
        crownX,
        crownY,
        crownZ,
        pitch,
        fYaw,
        0,
        t.scale * 0.98,
        t.scale * 0.88,
        t.scale * 1.18
      );
      const rgb = palmPalette[(t.toneIndex + f) % palmPalette.length];
      palmFrondCols.push(rgb[0], rgb[1], rgb[2]);
    }
  });

  return {
    tileMeters: tile.tileMeters,
    wallBuckets,
    roofBuckets,
    solidBuckets,
    plinth,
    trim,
    chimneyMatrices: new Float32Array(chimMats),
    chimneyCapMatrices: new Float32Array(chimCapMats),
    dormerMatrices: new Float32Array(dormerMats),
    penthouseMatrices: new Float32Array(phMats),
    asphalt: packMesh(asphaltPos, asphaltNorm, asphaltUv),
    sidewalk: packMesh(sidewalkPos, sidewalkNorm, sidewalkUv),
    curb: packMesh(curbPos, curbNorm, curbUv),
    urbanBlock: packMesh(urbanBlockPos, urbanBlockNorm, urbanBlockUv),
    railBallast: packMesh(railBallastPos, railBallastNorm, railBallastUv),
    railTrack: packMesh(railTrackPos, railTrackNorm, railTrackUv),
    plaza: packMesh(plazaPos, plazaNorm, plazaUv),
    pier: packMesh(pierPos, pierNorm, pierUv),
    rock: packMesh(rockPos, rockNorm, rockUv),
    yellowLine: packMesh(yellowPos, yellowNorm, yellowUv),
    dashedLine: packMesh(dashedPos, dashedNorm, dashedUv),
    path: packMesh(pathPos, pathNorm, pathUv),
    park: packMesh(parkPos, parkNorm, parkUv),
    pitch: packMesh(pitchPos, pitchNorm, pitchUv),
    water: packMesh(waterPos, waterNorm, waterUv),
    waterway: packMesh(waterwayPos, waterwayNorm, waterwayUv),
    border: packMesh(borderPos, borderNorm, borderUv),
    treeShadowMatrices: new Float32Array(treeShadowMats),
    deciduousTrunkMatrices: new Float32Array(decTrunkMats),
    deciduousLobeMatrices: new Float32Array(decLobeMats),
    deciduousLobeColors: new Float32Array(decLobeCols),
    pineTrunkMatrices: new Float32Array(pineTrunkMats),
    pineConeMatrices: new Float32Array(pineConeMats),
    pineConeColors: new Float32Array(pineConeCols),
    palmTrunkMatrices: new Float32Array(palmTrunkMats),
    palmFrondMatrices: new Float32Array(palmFrondMats),
    palmFrondColors: new Float32Array(palmFrondCols),
    utilityPoleMatrices: new Float32Array(utilPoleMats),
    utilityCrossArmMatrices: new Float32Array(utilCrossArmMats),
    lampHeadMatrices: new Float32Array(lampHeadMats),
    lampBulbMatrices: new Float32Array(lampBulbMats),
    trafficPostMatrices: new Float32Array(trafficPostMats),
    trafficArmMatrices: new Float32Array(trafficArmMats),
    trafficBoxMatrices: new Float32Array(trafficBoxMats),
    trafficLensMatrices: new Float32Array(trafficLensMats),
    trafficLensColors: new Float32Array(trafficLensCols),
    landmarks: tile.landmarks,
  };
}

export function collectTransferableBuffers(geo: BuiltTileGeometry): ArrayBuffer[] {
  const bufs = new Set<ArrayBuffer>();
  const addBuf = (arr?: Float32Array) => {
    if (arr && arr.byteLength > 0 && arr.buffer instanceof ArrayBuffer) {
      bufs.add(arr.buffer);
    }
  };
  const addMesh = (m: MeshBufferData) => {
    addBuf(m.pos);
    addBuf(m.norm);
    addBuf(m.uv);
    addBuf(m.col);
  };
  for (const w of geo.wallBuckets) addMesh(w);
  for (const r of geo.roofBuckets) addMesh(r);
  for (const s of geo.solidBuckets) addMesh(s);
  addMesh(geo.plinth);
  addMesh(geo.trim);
  addMesh(geo.asphalt);
  addMesh(geo.sidewalk);
  addMesh(geo.curb);
  addMesh(geo.urbanBlock);
  addMesh(geo.railBallast);
  addMesh(geo.railTrack);
  addMesh(geo.plaza);
  addMesh(geo.pier);
  addMesh(geo.rock);
  addMesh(geo.yellowLine);
  addMesh(geo.dashedLine);
  addMesh(geo.path);
  addMesh(geo.park);
  addMesh(geo.pitch);
  addMesh(geo.water);
  addMesh(geo.waterway);
  addMesh(geo.border);

  const arrays = [
    geo.chimneyMatrices,
    geo.chimneyCapMatrices,
    geo.dormerMatrices,
    geo.penthouseMatrices,
    geo.treeShadowMatrices,
    geo.deciduousTrunkMatrices,
    geo.deciduousLobeMatrices,
    geo.deciduousLobeColors,
    geo.pineTrunkMatrices,
    geo.pineConeMatrices,
    geo.pineConeColors,
    geo.palmTrunkMatrices,
    geo.palmFrondMatrices,
    geo.palmFrondColors,
    geo.utilityPoleMatrices,
    geo.utilityCrossArmMatrices,
    geo.lampHeadMatrices,
    geo.lampBulbMatrices,
    geo.trafficPostMatrices,
    geo.trafficArmMatrices,
    geo.trafficBoxMatrices,
    geo.trafficLensMatrices,
    geo.trafficLensColors,
  ];
  for (const a of arrays) {
    addBuf(a);
  }
  return Array.from(bufs);
}
