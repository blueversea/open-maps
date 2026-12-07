import test from 'node:test';
import assert from 'node:assert/strict';
import { PbfWriter } from 'pbf';
import {
  resolveRegionalBiome,
  WORLD_CITIES_DATASET,
} from '../dataset';
import {
  computeMetersPerWorld,
  computeZoomForDistance,
  createMercatorOrigin,
  createTileCenterOrigin,
  decodeOsmVectorTile,
  ensureCCW,
  ensureCW,
  latLonToTileFloat,
  mapOsmColourToTone,
  metersToTileCoord,
  pointInPolyWithHoles,
  signedRingArea,
  tilePixelToMeters,
} from './osmTileDecoder';
import { buildOsmTileGeometry, collectTransferableBuffers } from './tileGeometryBuilder';

test('Mercator origin and adjacent tile borders align with zero seam gap', () => {
  const origin = createMercatorOrigin(60.165, 24.938, 14);
  const { x: fx, y: fy } = latLonToTileFloat(60.165, 24.938, 14);
  const tx = Math.floor(fx);
  const ty = Math.floor(fy);

  const rightEdge = tilePixelToMeters(4096, 2048, 4096, { z: 14, x: tx, y: ty }, origin);
  const leftEdgeNext = tilePixelToMeters(0, 2048, 4096, { z: 14, x: tx + 1, y: ty }, origin);
  assert.ok(Math.abs(rightEdge.x - leftEdgeNext.x) < 1e-6);
  assert.ok(Math.abs(rightEdge.z - leftEdgeNext.z) < 1e-6);

  const resolved = metersToTileCoord(0, 0, origin);
  assert.equal(resolved.x, tx);
  assert.equal(resolved.y, ty);
});

test('Ring winding and polygon-with-hole containment behave accurately', () => {
  const outer = ensureCCW([
    { x: 0, z: 0 },
    { x: 0, z: 40 },
    { x: 40, z: 40 },
    { x: 40, z: 0 },
  ]);
  const hole = ensureCW([
    { x: 10, z: 10 },
    { x: 30, z: 10 },
    { x: 30, z: 30 },
    { x: 10, z: 30 },
  ]);
  assert.ok(signedRingArea(outer) < 0);
  assert.ok(signedRingArea(hole) > 0);
  assert.equal(pointInPolyWithHoles({ x: 5, z: 5 }, { outer, holes: [hole] }), true);
  assert.equal(pointInPolyWithHoles({ x: 20, z: 20 }, { outer, holes: [hole] }), false);
});

test('OSM colour tags map cleanly to facade tones', () => {
  assert.equal(mapOsmColourToTone('yellow', 0.1), 'butter');
  assert.equal(mapOsmColourToTone('#d48741', 0.1), 'terracotta');
  assert.equal(mapOsmColourToTone('#ebb982', 0.1), 'peach');
  assert.equal(mapOsmColourToTone('blue', 0.1), 'sky');
  assert.equal(mapOsmColourToTone('#68a4cc', 0.1), 'sky');
  assert.equal(mapOsmColourToTone(undefined, 0.25), 'butter');
});

test('Global biome resolver and city dataset cover worldwide regions', () => {
  assert.ok(WORLD_CITIES_DATASET.length >= 45);
  assert.equal(resolveRegionalBiome(60.1699, 24.9384).id, 'nordic');
  assert.equal(resolveRegionalBiome(25.7718, -80.1886).id, 'tropical-coast');
  assert.equal(resolveRegionalBiome(35.6762, 139.6503).id, 'east-asia');
  assert.equal(resolveRegionalBiome(25.2048, 55.2708).id, 'desert-modern');
});

test('MVT PBF decoder parses buildings, roads, railways, and parks cleanly', () => {
  const pbf = new PbfWriter();
  const writeLayer = (
    name: string,
    keys: string[],
    values: Array<string | number>,
    features: Array<{ id: number; type: number; tags: number[]; geom: number[] }>
  ) => {
    pbf.writeMessage(3, (_obj, w) => {
      w.writeVarintField(15, 2);
      w.writeStringField(1, name);
      w.writeVarintField(5, 4096);
      for (const k of keys) w.writeStringField(3, k);
      for (const v of values) {
        w.writeMessage(4, (_v, vw) => {
          if (typeof v === 'string') vw.writeStringField(1, v);
          else vw.writeDoubleField(3, v);
        }, undefined);
      }
      for (const f of features) {
        w.writeMessage(2, (_f, fw) => {
          fw.writeVarintField(1, f.id);
          fw.writePackedVarint(2, f.tags);
          fw.writeVarintField(3, f.type);
          fw.writePackedVarint(4, f.geom);
        }, undefined);
      }
    }, undefined);
  };

  const zz = (n: number) => (n << 1) ^ (n >> 31);
  const squareGeom = [
    (1 & 7) | (1 << 3), zz(100), zz(100),
    (2 & 7) | (3 << 3), zz(200), zz(0), zz(0), zz(200), zz(-200), zz(0),
    (7 & 7) | (1 << 3),
  ];
  const lineGeom = [
    (1 & 7) | (1 << 3), zz(50), zz(50),
    (2 & 7) | (1 << 3), zz(400), zz(0),
  ];
  const railGeom = [
    (1 & 7) | (1 << 3), zz(50), zz(150),
    (2 & 7) | (1 << 3), zz(600), zz(0),
  ];

  writeLayer('building', ['render_height', 'colour'], [16, 'yellow'], [
    { id: 1, type: 3, tags: [0, 0, 1, 1], geom: squareGeom },
  ]);
  writeLayer('transportation', ['class'], ['secondary', 'rail'], [
    { id: 2, type: 2, tags: [0, 0], geom: lineGeom },
    { id: 4, type: 2, tags: [0, 1], geom: railGeom },
  ]);
  writeLayer('landcover', ['class', 'subclass'], ['grass', 'park'], [
    { id: 3, type: 3, tags: [0, 0, 1, 1], geom: squareGeom },
  ]);

  const bytes = pbf.finish();
  const origin = createMercatorOrigin(60.165, 24.938, 14);
  const { x, y } = latLonToTileFloat(60.165, 24.938, 14);
  const decoded = decodeOsmVectorTile(bytes, { z: 14, x: Math.floor(x), y: Math.floor(y) }, origin);

  assert.equal(decoded.buildings.length, 1);
  assert.equal(decoded.buildings[0].tone, 'butter');
  assert.equal(decoded.buildings[0].height, 16);
  assert.equal(decoded.buildings[0].floors, 5);
  assert.equal(decoded.roads.length, 1);
  assert.equal(decoded.roads[0].roadClass, 'major');
  assert.equal(decoded.railways.length, 1);
  assert.equal(decoded.parks.length, 1);

  const built = buildOsmTileGeometry(decoded);
  assert.ok(built.sidewalk.pos.length > 0);
  assert.ok(built.railBallast.pos.length > 0);
  assert.ok(built.railTrack.pos.length > 0);
});

test('Miami origin spawns skyscrapers with flat roofs, palms, and zero-duplicate transferables', () => {
  const origin = createMercatorOrigin(25.7718, -80.1886, 14);
  const { x, y } = latLonToTileFloat(25.7718, -80.1886, 14);
  const coord = { z: 14, x: Math.floor(x), y: Math.floor(y) };

  const pbf = new PbfWriter();
  const zz = (n: number) => (n << 1) ^ (n >> 31);
  const towerSquare = [
    (1 & 7) | (1 << 3), zz(200), zz(200),
    (2 & 7) | (3 << 3), zz(140), zz(0), zz(0), zz(140), zz(-140), zz(0),
    (7 & 7) | (1 << 3),
  ];
  const parkSquare = [
    (1 & 7) | (1 << 3), zz(500), zz(500),
    (2 & 7) | (3 << 3), zz(800), zz(0), zz(0), zz(800), zz(-800), zz(0),
    (7 & 7) | (1 << 3),
  ];

  const writeLayer = (
    name: string,
    keys: string[],
    values: Array<string | number>,
    features: Array<{ id: number; type: number; tags: number[]; geom: number[] }>
  ) => {
    pbf.writeMessage(3, (_obj, w) => {
      w.writeVarintField(15, 2);
      w.writeStringField(1, name);
      w.writeVarintField(5, 4096);
      for (const k of keys) w.writeStringField(3, k);
      for (const v of values) {
        w.writeMessage(4, (_v, vw) => {
          if (typeof v === 'string') vw.writeStringField(1, v);
          else vw.writeDoubleField(3, v);
        }, undefined);
      }
      for (const f of features) {
        w.writeMessage(2, (_f, fw) => {
          fw.writeVarintField(1, f.id);
          fw.writePackedVarint(2, f.tags);
          fw.writeVarintField(3, f.type);
          fw.writePackedVarint(4, f.geom);
        }, undefined);
      }
    }, undefined);
  };

  writeLayer('building', ['render_height'], [180], [
    { id: 1, type: 3, tags: [0, 0], geom: towerSquare },
  ]);
  writeLayer('landcover', ['class'], ['grass'], [
    { id: 2, type: 3, tags: [0, 0], geom: parkSquare },
  ]);

  const decoded = decodeOsmVectorTile(pbf.finish(), coord, origin);
  assert.equal(decoded.buildings[0].height, 180);
  assert.equal(decoded.buildings[0].roofStyle, 'flat');
  assert.ok(decoded.trees.some((t) => t.kind === 'palm'));

  const built = buildOsmTileGeometry(decoded);
  assert.equal(built.wallBuckets.length, 1);
  assert.equal(built.wallBuckets[0].isTower, true);
  assert.ok(built.penthouseMatrices.length >= 16);
  assert.ok(built.palmTrunkMatrices.length >= 16);

  const transferables = collectTransferableBuffers(built);
  assert.equal(transferables.length, new Set(transferables).size);
});

test('Helsinki intersections spawn traffic lights & utility poles, and POI filter drops noisy tram stops', () => {
  const origin = createMercatorOrigin(60.1685, 24.9470, 14);
  const { x, y } = latLonToTileFloat(60.1685, 24.9470, 14);
  const coord = { z: 14, x: Math.floor(x), y: Math.floor(y) };

  const pbf = new PbfWriter();
  const zz = (n: number) => (n << 1) ^ (n >> 31);
  const writeLayer = (
    name: string,
    keys: string[],
    values: Array<string | number>,
    features: Array<{ id: number; type: number; tags: number[]; geom: number[] }>
  ) => {
    pbf.writeMessage(3, (_obj, w) => {
      w.writeVarintField(15, 2);
      w.writeStringField(1, name);
      w.writeVarintField(5, 4096);
      for (const k of keys) w.writeStringField(3, k);
      for (const v of values) {
        w.writeMessage(4, (_v, vw) => {
          if (typeof v === 'string') vw.writeStringField(1, v);
          else vw.writeDoubleField(3, v);
        }, undefined);
      }
      for (const f of features) {
        w.writeMessage(2, (_f, fw) => {
          fw.writeVarintField(1, f.id);
          fw.writePackedVarint(2, f.tags);
          fw.writeVarintField(3, f.type);
          fw.writePackedVarint(4, f.geom);
        }, undefined);
      }
    }, undefined);
  };

  const hRoad = [
    (1 & 7) | (1 << 3), zz(1000), zz(2048),
    (2 & 7) | (2 << 3), zz(1048), zz(0), zz(1048), zz(0),
  ];
  const vRoad = [
    (1 & 7) | (1 << 3), zz(2048), zz(1000),
    (2 & 7) | (2 << 3), zz(0), zz(1048), zz(0), zz(1048),
  ];
  writeLayer('transportation', ['class'], ['primary'], [
    { id: 10, type: 2, tags: [0, 0], geom: hRoad },
    { id: 11, type: 2, tags: [0, 0], geom: vRoad },
  ]);

  const cathedralPt = [(1 & 7) | (1 << 3), zz(1800), zz(1800)];
  const tramPt = [(1 & 7) | (1 << 3), zz(2200), zz(2200)];
  writeLayer(
    'poi',
    ['name_en', 'class', 'subclass', 'rank'],
    ['Helsinki Cathedral', 'place_of_worship', 'christian', 1, 'Senaatintori', 'railway', 'tram_stop', 1],
    [
      { id: 20, type: 1, tags: [0, 0, 1, 1, 2, 2, 3, 3], geom: cathedralPt },
      { id: 21, type: 1, tags: [0, 4, 1, 5, 2, 6, 3, 7], geom: tramPt },
    ]
  );

  const domeOct = [
    (1 & 7) | (1 << 3), zz(1400), zz(1400),
    (2 & 7) | (7 << 3),
    zz(18), zz(-9),
    zz(18), zz(9),
    zz(9), zz(18),
    zz(-9), zz(18),
    zz(-18), zz(9),
    zz(-18), zz(-9),
    zz(-9), zz(-18),
    (7 & 7) | (1 << 3),
  ];
  writeLayer(
    'building',
    ['render_height', 'render_min_height', 'colour'],
    [42, 35, '#b4c9b3'],
    [{ id: 30, type: 3, tags: [0, 0, 1, 1, 2, 2], geom: domeOct }]
  );

  const decoded = decodeOsmVectorTile(pbf.finish(), coord, origin);
  assert.equal(decoded.landmarks.length, 1);
  assert.equal(decoded.landmarks[0].name, 'Helsinki Cathedral');
  assert.equal(decoded.buildings.length, 1);
  assert.equal(decoded.buildings[0].roofStyle, 'dome');
  assert.equal(decoded.buildings[0].isSolidPart, true);

  const built = buildOsmTileGeometry(decoded);
  assert.ok(built.solidBuckets.length === 1);
  assert.ok(built.trafficPostMatrices.length >= 16);
  assert.ok(built.trafficLensMatrices.length >= 96);
  assert.ok(built.trafficLensColors.length === (built.trafficLensMatrices.length / 16) * 3);
  assert.ok(built.utilityPoleMatrices.length >= 16);
  assert.ok(built.lampBulbMatrices.length >= 16);

  const transferables = collectTransferableBuffers(built);
  assert.equal(transferables.length, new Set(transferables).size);
});

test('Angled 60-deg intersection places all 4 signal posts and mansard dormers stay inside footprint', () => {
  const origin = createMercatorOrigin(60.1685, 24.9470, 14);
  const { x, y } = latLonToTileFloat(60.1685, 24.9470, 14);
  const coord = { z: 14, x: Math.floor(x), y: Math.floor(y) };

  const pbf = new PbfWriter();
  const zz = (n: number) => (n << 1) ^ (n >> 31);
  const writeLayer = (
    name: string,
    keys: string[],
    values: Array<string | number>,
    features: Array<{ id: number; type: number; tags: number[]; geom: number[] }>
  ) => {
    pbf.writeMessage(3, (_obj, w) => {
      w.writeVarintField(15, 2);
      w.writeStringField(1, name);
      w.writeVarintField(5, 4096);
      for (const k of keys) w.writeStringField(3, k);
      for (const v of values) {
        w.writeMessage(4, (_v, vw) => {
          if (typeof v === 'string') vw.writeStringField(1, v);
          else vw.writeDoubleField(3, v);
        }, undefined);
      }
      for (const f of features) {
        w.writeMessage(2, (_f, fw) => {
          fw.writeVarintField(1, f.id);
          fw.writePackedVarint(2, f.tags);
          fw.writeVarintField(3, f.type);
          fw.writePackedVarint(4, f.geom);
        }, undefined);
      }
    }, undefined);
  };

  const rA = [(1 & 7) | (1 << 3), zz(1000), zz(2048), (2 & 7) | (1 << 3), zz(2096), zz(0)];
  const rB = [(1 & 7) | (1 << 3), zz(1548), zz(1182), (2 & 7) | (1 << 3), zz(1000), zz(1732)];
  writeLayer('transportation', ['class'], ['primary'], [
    { id: 1, type: 2, tags: [0, 0], geom: rA },
    { id: 2, type: 2, tags: [0, 0], geom: rB },
  ]);

  const mansard = [
    (1 & 7) | (1 << 3), zz(300), zz(300),
    (2 & 7) | (5 << 3),
    zz(160), zz(0),
    zz(0), zz(100),
    zz(-60), zz(0),
    zz(0), zz(-40),
    zz(-100), zz(0),
    (7 & 7) | (1 << 3),
  ];
  writeLayer('building', ['render_height'], [18], [{ id: 3, type: 3, tags: [0, 0], geom: mansard }]);

  const decoded = decodeOsmVectorTile(pbf.finish(), coord, origin);
  const built = buildOsmTileGeometry(decoded);

  assert.equal(built.trafficPostMatrices.length / 16, 4);

  const bPoly = decoded.buildings[0];
  const dCount = built.dormerMatrices.length / 16;
  assert.ok(dCount >= 1);
  for (let i = 0; i < dCount; i++) {
    const dx = built.dormerMatrices[i * 16 + 12];
    const dz = built.dormerMatrices[i * 16 + 14];
    assert.equal(pointInPolyWithHoles({ x: dx, z: dz }, bPoly), true);
  }
});

test('Oneway crossing produces only valid incoming near-side signals and a 2-leg bend produces zero signals', () => {
  const origin = createMercatorOrigin(60.1685, 24.9470, 14);
  const { x, y } = latLonToTileFloat(60.1685, 24.9470, 14);
  const coord = { z: 14, x: Math.floor(x), y: Math.floor(y) };

  const pbf = new PbfWriter();
  const zz = (n: number) => (n << 1) ^ (n >> 31);
  const writeLayer = (
    name: string,
    keys: string[],
    values: Array<string | number>,
    features: Array<{ id: number; type: number; tags: number[]; geom: number[] }>
  ) => {
    pbf.writeMessage(3, (_obj, w) => {
      w.writeVarintField(15, 2);
      w.writeStringField(1, name);
      w.writeVarintField(5, 4096);
      for (const k of keys) w.writeStringField(3, k);
      for (const v of values) {
        w.writeMessage(4, (_v, vw) => {
          if (typeof v === 'string') vw.writeStringField(1, v);
          else vw.writeDoubleField(3, v);
        }, undefined);
      }
      for (const f of features) {
        w.writeMessage(2, (_f, fw) => {
          fw.writeVarintField(1, f.id);
          fw.writePackedVarint(2, f.tags);
          fw.writeVarintField(3, f.type);
          fw.writePackedVarint(4, f.geom);
        }, undefined);
      }
    }, undefined);
  };

  const owEast = [(1 & 7) | (1 << 3), zz(1000), zz(2048), (2 & 7) | (1 << 3), zz(2096), zz(0)];
  const twNS = [(1 & 7) | (1 << 3), zz(2048), zz(1000), (2 & 7) | (1 << 3), zz(0), zz(2096)];

  const bendA = [(1 & 7) | (1 << 3), zz(300), zz(600), (2 & 7) | (1 << 3), zz(300), zz(0)];
  const bendB = [(1 & 7) | (1 << 3), zz(600), zz(600), (2 & 7) | (1 << 3), zz(0), zz(300)];

  writeLayer(
    'transportation',
    ['class', 'oneway'],
    ['primary', 1, 'primary', 0],
    [
      { id: 1, type: 2, tags: [0, 0, 1, 1], geom: owEast },
      { id: 2, type: 2, tags: [0, 2, 1, 3], geom: twNS },
      { id: 3, type: 2, tags: [0, 0, 1, 1], geom: bendA },
      { id: 4, type: 2, tags: [0, 0, 1, 1], geom: bendB },
    ]
  );

  const decoded = decodeOsmVectorTile(pbf.finish(), coord, origin);
  const built = buildOsmTileGeometry(decoded);
  assert.equal(built.trafficPostMatrices.length / 16, 3);
});

test('Multi-zoom 1-16 distance mapping seamlessly bridges z=12 and z=14 without empty z=13 building gap', () => {
  const metersPerWorld = computeMetersPerWorld(60.1678);
  const z16 = computeZoomForDistance(35, metersPerWorld);
  const z14 = computeZoomForDistance(280, metersPerWorld);
  const z13Bridge = computeZoomForDistance(700, metersPerWorld);
  const z8 = computeZoomForDistance(25000, metersPerWorld);
  const z1 = computeZoomForDistance(22_000_000, metersPerWorld);

  assert.ok(z16.effectiveZoom >= 15.5 && z16.fetchZoom === 14);
  assert.ok(z14.effectiveZoom >= 13.5 && z14.effectiveZoom <= 14.5 && z14.fetchZoom === 14);
  assert.equal(z13Bridge.fetchZoom, 14);
  assert.ok(z8.fetchZoom >= 7 && z8.fetchZoom <= 9);
  assert.ok(z1.effectiveZoom <= 2 && z1.fetchZoom >= 1 && z1.fetchZoom <= 2);

  const origin = createTileCenterOrigin({ z: 10, x: 582, y: 297 }, metersPerWorld, 60.1678);
  const center = tilePixelToMeters(2048, 2048, 4096, { z: 10, x: 582, y: 297 }, origin);
  assert.ok(Math.abs(center.x) < 1e-6);
  assert.ok(Math.abs(center.z) < 1e-6);
});

test('Mid-zoom z=11 urban blocks and z=5 global metro tiles synthesize 3D buildings automatically', () => {
  const metersPerWorld = computeMetersPerWorld(60.1699);

  // z=11 tile with landuse commercial block (no individual OSM building layer)
  const { x: x11, y: y11 } = latLonToTileFloat(60.1699, 24.9384, 11);
  const coord11 = { z: 11, x: Math.floor(x11), y: Math.floor(y11) };
  const origin11 = createTileCenterOrigin(coord11, metersPerWorld, 60.1699, 24.9384);

  const pbf11 = new PbfWriter();
  const zz = (n: number) => (n << 1) ^ (n >> 31);
  pbf11.writeMessage(3, (_obj, w) => {
    w.writeVarintField(15, 2);
    w.writeStringField(1, 'landuse');
    w.writeVarintField(5, 4096);
    w.writeStringField(3, 'class');
    w.writeMessage(4, (_v, vw) => vw.writeStringField(1, 'commercial'), undefined);
    w.writeMessage(2, (_f, fw) => {
      fw.writeVarintField(1, 1);
      fw.writePackedVarint(2, [0, 0]);
      fw.writeVarintField(3, 3);
      fw.writePackedVarint(4, [
        (1 & 7) | (1 << 3), zz(400), zz(400),
        (2 & 7) | (3 << 3), zz(1400), zz(0), zz(0), zz(1400), zz(-1400), zz(0),
        (7 & 7) | (1 << 3),
      ]);
    }, undefined);
  }, undefined);

  const decoded11 = decodeOsmVectorTile(pbf11.finish(), coord11, origin11);
  assert.ok(decoded11.urbanBlocks.length === 1);
  const built11 = buildOsmTileGeometry(decoded11);
  assert.ok(built11.urbanBlock.pos.length > 0);
  assert.ok(built11.wallBuckets.length > 0);

  // z=5 tile containing Tokyo synthesizes global skyline cluster
  const { x: x5, y: y5 } = latLonToTileFloat(35.6762, 139.6503, 5);
  const coord5 = { z: 5, x: Math.floor(x5), y: Math.floor(y5) };
  const origin5 = createTileCenterOrigin(coord5, computeMetersPerWorld(35.6762), 35.6762, 139.6503);
  const pbf5 = new PbfWriter();
  const decoded5 = decodeOsmVectorTile(pbf5.finish(), coord5, origin5);
  assert.ok(decoded5.cityNodes.some((c) => c.name === 'Tokyo'));
  const built5 = buildOsmTileGeometry(decoded5);
  assert.ok(built5.wallBuckets.length > 0);
});

test('Narrow sliver mansard buildings, skewed quads, and upper building:parts produce valid non-NaN geometry', () => {
  const origin = createMercatorOrigin(60.1678, 24.9505, 14);
  const { x, y } = latLonToTileFloat(60.1678, 24.9505, 14);
  const coord = { z: 14, x: Math.floor(x), y: Math.floor(y) };

  const pbf = new PbfWriter();
  const zz = (n: number) => (n << 1) ^ (n >> 31);
  const writeLayer = (
    name: string,
    keys: string[],
    values: Array<string | number>,
    features: Array<{ id: number; type: number; tags: number[]; geom: number[] }>
  ) => {
    pbf.writeMessage(3, (_obj, w) => {
      w.writeVarintField(15, 2);
      w.writeStringField(1, name);
      w.writeVarintField(5, 4096);
      for (const k of keys) w.writeStringField(3, k);
      for (const v of values) {
        w.writeMessage(4, (_v, vw) => {
          if (typeof v === 'string') vw.writeStringField(1, v);
          else vw.writeDoubleField(3, v);
        }, undefined);
      }
      for (const f of features) {
        w.writeMessage(2, (_f, fw) => {
          fw.writeVarintField(1, f.id);
          fw.writePackedVarint(2, f.tags);
          fw.writeVarintField(3, f.type);
          fw.writePackedVarint(4, f.geom);
        }, undefined);
      }
    }, undefined);
  };

  const thinL = [
    (1 & 7) | (1 << 3), zz(500), zz(500),
    (2 & 7) | (5 << 3),
    zz(120), zz(0),
    zz(0), zz(6),
    zz(-114), zz(0),
    zz(0), zz(90),
    zz(-6), zz(0),
    (7 & 7) | (1 << 3),
  ];

  const skewedQuad = [
    (1 & 7) | (1 << 3), zz(1000), zz(1000),
    (2 & 7) | (3 << 3),
    zz(140), zz(30),
    zz(40), zz(90),
    zz(-140), zz(-30),
    (7 & 7) | (1 << 3),
  ];

  const upperPart = [
    (1 & 7) | (1 << 3), zz(1600), zz(1600),
    (2 & 7) | (3 << 3),
    zz(100), zz(0),
    zz(0), zz(100),
    zz(-100), zz(0),
    (7 & 7) | (1 << 3),
  ];

  writeLayer(
    'building',
    ['render_height', 'render_min_height', 'colour'],
    [16, 0, 'yellow', 22, 10, 'white'],
    [
      { id: 1, type: 3, tags: [0, 0, 1, 1, 2, 2], geom: thinL },
      { id: 2, type: 3, tags: [0, 0, 1, 1, 2, 2], geom: skewedQuad },
      { id: 3, type: 3, tags: [0, 3, 1, 4, 2, 5], geom: upperPart },
    ]
  );

  const decoded = decodeOsmVectorTile(pbf.finish(), coord, origin);
  assert.equal(decoded.buildings.length, 3);
  assert.equal(decoded.buildings[0].hasGroundFloor, true);
  assert.equal(decoded.buildings[2].hasGroundFloor, false);
  assert.equal(decoded.buildings[2].isSolidPart, false);

  const built = buildOsmTileGeometry(decoded);
  for (const rb of built.roofBuckets) {
    assert.ok(rb.pos.length > 0);
    assert.equal(rb.col?.length, rb.pos.length);
    for (let i = 0; i < rb.pos.length; i++) {
      assert.ok(Number.isFinite(rb.pos[i]));
    }
  }
  for (const wb of built.wallBuckets) {
    assert.equal(wb.col?.length, wb.pos.length);
  }
});

test('Low-zoom z=2 tile decodes ocean water, country borders, and continent/city places', () => {
  const metersPerWorld = computeMetersPerWorld(60.1678);
  const coord = { z: 2, x: 2, y: 1 };
  const origin = createTileCenterOrigin(coord, metersPerWorld, 60.1678);

  const pbf = new PbfWriter();
  const zz = (n: number) => (n << 1) ^ (n >> 31);
  const writeLayer = (
    name: string,
    keys: string[],
    values: Array<string | number>,
    features: Array<{ id: number; type: number; tags: number[]; geom: number[] }>
  ) => {
    pbf.writeMessage(3, (_obj, w) => {
      w.writeVarintField(15, 2);
      w.writeStringField(1, name);
      w.writeVarintField(5, 4096);
      for (const k of keys) w.writeStringField(3, k);
      for (const v of values) {
        w.writeMessage(4, (_v, vw) => {
          if (typeof v === 'string') vw.writeStringField(1, v);
          else vw.writeDoubleField(3, v);
        }, undefined);
      }
      for (const f of features) {
        w.writeMessage(2, (_f, fw) => {
          fw.writeVarintField(1, f.id);
          fw.writePackedVarint(2, f.tags);
          fw.writeVarintField(3, f.type);
          fw.writePackedVarint(4, f.geom);
        }, undefined);
      }
    }, undefined);
  };

  const oceanQuad = [
    (1 & 7) | (1 << 3), zz(100), zz(100),
    (2 & 7) | (3 << 3), zz(2000), zz(0), zz(0), zz(2000), zz(-2000), zz(0),
    (7 & 7) | (1 << 3),
  ];
  const borderLine = [
    (1 & 7) | (1 << 3), zz(500), zz(500),
    (2 & 7) | (1 << 3), zz(1200), zz(600),
  ];
  const europePt = [(1 & 7) | (1 << 3), zz(1800), zz(1800)];

  writeLayer('water', ['class'], ['ocean'], [{ id: 1, type: 3, tags: [0, 0], geom: oceanQuad }]);
  writeLayer('boundary', ['admin_level', 'maritime'], [2, 0], [{ id: 2, type: 2, tags: [0, 0, 1, 1], geom: borderLine }]);
  writeLayer('place', ['class', 'name_en', 'rank'], ['continent', 'Europe', 1], [{ id: 3, type: 1, tags: [0, 0, 1, 1, 2, 2], geom: europePt }]);

  const decoded = decodeOsmVectorTile(pbf.finish(), coord, origin);
  assert.equal(decoded.waters.length, 1);
  assert.equal(decoded.borders.length, 1);
  assert.equal(decoded.landmarks.length, 1);
  assert.equal(decoded.landmarks[0].name, 'Europe');

  const built = buildOsmTileGeometry(decoded);
  assert.ok(built.water.pos.length > 0);
  assert.ok(built.border.pos.length > 0);
});
