import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  getFacadeMaterial,
  getRoofMaterial,
  getSolidPartMaterial,
  type MaterialLibrary,
} from './textures';
import type { BuiltTileGeometry, MeshBufferData } from './tileGeometryBuilder';
import type { LandmarkSpec } from './types';

export interface TileLandmarkAnchor extends LandmarkSpec {
  tileZoom: number;
}

const sharedPoleSteelMat = new THREE.MeshStandardMaterial({
  color: 0x2c3440,
  roughness: 0.42,
  metalness: 0.65,
});

const sharedCrossArmMat = new THREE.MeshStandardMaterial({
  color: 0x475569,
  roughness: 0.45,
  metalness: 0.60,
});

const sharedLampBulbMat = new THREE.MeshBasicMaterial({
  color: 0xfff3d1,
  toneMapped: false,
});

const sharedTrafficBoxMat = new THREE.MeshStandardMaterial({
  color: 0x181e27,
  roughness: 0.52,
  metalness: 0.35,
});

const sharedTrafficLensMat = new THREE.MeshBasicMaterial({
  color: 0xffffff,
  toneMapped: false,
});

function createSharedGeo<T extends THREE.BufferGeometry>(geo: T): T {
  geo.userData.shared = true;
  return geo;
}

function createDeciduousTrunkGeometry(): THREE.BufferGeometry {
  const main = new THREE.CylinderGeometry(0.14, 0.28, 2.3, 6);
  main.translate(0, 1.15, 0);

  const b1 = new THREE.CylinderGeometry(0.07, 0.13, 1.15, 5);
  b1.rotateZ(-0.52);
  b1.translate(0.32, 2.35, 0);

  const b2 = new THREE.CylinderGeometry(0.06, 0.12, 1.05, 5);
  b2.rotateZ(0.48);
  b2.rotateY(2.1);
  b2.translate(-0.24, 2.28, 0.22);

  const rawParts = [main, b1, b2].map((g) => (g.index ? g.toNonIndexed() : g));
  const merged = mergeGeometries(rawParts, false) ?? main;
  merged.computeVertexNormals();
  return createSharedGeo(merged);
}

function createCurvedPalmTrunkGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.28, 1.85, 0.08),
    new THREE.Vector3(0.38, 3.85, 0.12),
    new THREE.Vector3(0.05, 5.85, 0.02),
  ]);
  const geo = new THREE.TubeGeometry(curve, 10, 0.17, 6, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = Math.max(0, Math.min(1, y / 5.85));
    const taper = 1.25 - t * 0.62;
    const cx = t < 0.5 ? t * 0.65 : (1 - t) * 0.72;
    pos.setX(i, cx + (pos.getX(i) - cx) * taper);
    pos.setZ(i, pos.getZ(i) * taper);
  }
  geo.computeVertexNormals();
  return createSharedGeo(geo);
}

function createScallopedPineConeGeometry(): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(1.0, 1.85, 10, 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < 0.75) {
      const ang = Math.atan2(pos.getZ(i), pos.getX(i));
      const rib = 1 + Math.cos(ang * 5) * 0.12;
      pos.setX(i, pos.getX(i) * rib);
      pos.setZ(i, pos.getZ(i) * rib);
    }
  }
  geo.computeVertexNormals();
  return createSharedGeo(geo);
}

function createPalmFrondGeometry(): THREE.BufferGeometry {
  const positions = [
    0, 0, 0, -0.36, 0.28, 0.92, 0.36, 0.28, 0.92,
    -0.36, 0.28, 0.92, -0.28, -0.04, 1.95, 0.28, -0.04, 1.95,
    -0.36, 0.28, 0.92, 0.28, -0.04, 1.95, 0.36, 0.28, 0.92,
    -0.28, -0.04, 1.95, 0, -0.62, 2.90, 0.28, -0.04, 1.95,
  ];
  const flipped: number[] = [];
  for (let i = 0; i < positions.length; i += 9) {
    flipped.push(
      positions[i], positions[i + 1], positions[i + 2],
      positions[i + 6], positions[i + 7], positions[i + 8],
      positions[i + 3], positions[i + 4], positions[i + 5]
    );
  }
  const all = new Float32Array(positions.length + flipped.length);
  all.set(positions, 0);
  all.set(flipped, positions.length);
  const dbl = new THREE.BufferGeometry();
  dbl.setAttribute('position', new THREE.BufferAttribute(all, 3));
  dbl.computeVertexNormals();
  return createSharedGeo(dbl);
}

const SHARED_GEOS = {
  chimney: createSharedGeo(new THREE.BoxGeometry(0.75, 1.35, 0.75)),
  chimneyCap: createSharedGeo(new THREE.BoxGeometry(0.88, 0.16, 0.88)),
  dormer: createSharedGeo(new THREE.BoxGeometry(1.42, 1.08, 1.50)),
  dormerCap: (() => {
    const g = new THREE.BoxGeometry(1.62, 0.28, 1.72);
    g.translate(0, 0.62, 0);
    return createSharedGeo(g);
  })(),
  penthouse: createSharedGeo(new THREE.BoxGeometry(1, 1, 1)),
  treeShadow: (() => {
    const g = new THREE.CircleGeometry(1, 10);
    g.rotateX(-Math.PI / 2);
    return createSharedGeo(g);
  })(),
  decTrunk: createDeciduousTrunkGeometry(),
  decLobe: createSharedGeo(new THREE.IcosahedronGeometry(1.0, 1)),
  pineTrunk: (() => {
    const g = new THREE.CylinderGeometry(0.15, 0.26, 2.0, 6);
    g.translate(0, 1.0, 0);
    return createSharedGeo(g);
  })(),
  pineCone: createScallopedPineConeGeometry(),
  palmTrunk: createCurvedPalmTrunkGeometry(),
  palmFrond: createPalmFrondGeometry(),
  utilityPole: (() => {
    const g = new THREE.CylinderGeometry(0.09, 0.14, 6.2, 6);
    g.translate(0, 3.1, 0);
    return createSharedGeo(g);
  })(),
  utilityCrossArm: createSharedGeo(new THREE.BoxGeometry(1.65, 0.09, 0.09)),
  lampHead: createSharedGeo(new THREE.BoxGeometry(1.42, 0.12, 0.28)),
  lampBulb: createSharedGeo(new THREE.BoxGeometry(0.46, 0.08, 0.22)),
  trafficPost: (() => {
    const g = new THREE.CylinderGeometry(0.11, 0.16, 5.3, 6);
    g.translate(0, 2.65, 0);
    return createSharedGeo(g);
  })(),
  trafficArm: createSharedGeo(new THREE.BoxGeometry(3.15, 0.13, 0.13)),
  trafficBox: createSharedGeo(new THREE.BoxGeometry(0.32, 1.02, 0.36)),
  trafficLens: (() => {
    const g = new THREE.CylinderGeometry(0.13, 0.13, 0.09, 8);
    g.rotateX(Math.PI / 2);
    return createSharedGeo(g);
  })(),
};

function bufferFromData(data: MeshBufferData): THREE.BufferGeometry | null {
  if (data.pos.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(data.pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(data.norm, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(data.uv, 2));
  if (data.col && data.col.length === data.pos.length) {
    geo.setAttribute('color', new THREE.BufferAttribute(data.col, 3));
  }
  return geo;
}

function createInstancedFromMatrices(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  matrices: Float32Array,
  colors: Float32Array | null,
  castShadows: boolean,
  receiveShadow: boolean
): THREE.InstancedMesh | null {
  const count = Math.floor(matrices.length / 16);
  if (count <= 0) return null;

  const inst = new THREE.InstancedMesh(geo, mat, count);
  inst.instanceMatrix.array.set(matrices);
  inst.instanceMatrix.needsUpdate = true;
  inst.castShadow = castShadows;
  inst.receiveShadow = receiveShadow;

  if (colors && colors.length === count * 3) {
    inst.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);
    inst.instanceColor.needsUpdate = true;
  }
  inst.computeBoundingSphere();
  return inst;
}

export function buildOsmTileGroupFromGeometry(
  key: string,
  tileZoom: number,
  built: BuiltTileGeometry,
  lib: MaterialLibrary,
  maxAnisotropy: number,
  castShadows: boolean,
  seenLandmarks?: Set<string>
): THREE.Group {
  const tileGroup = new THREE.Group();
  tileGroup.name = key;

  for (const wb of built.wallBuckets) {
    const geo = bufferFromData(wb);
    if (!geo) continue;
    const mat = getFacadeMaterial(
      lib,
      wb.tone,
      wb.floors,
      wb.isTower,
      wb.hasGroundFloor,
      maxAnisotropy
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = castShadows;
    mesh.receiveShadow = true;
    tileGroup.add(mesh);
  }

  for (const rb of built.roofBuckets) {
    const geo = bufferFromData(rb);
    if (!geo) continue;
    const mat = getRoofMaterial(lib, rb.color, maxAnisotropy);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = castShadows;
    mesh.receiveShadow = true;
    tileGroup.add(mesh);
  }

  for (const sb of built.solidBuckets) {
    const geo = bufferFromData(sb);
    if (!geo) continue;
    const mat = getSolidPartMaterial(lib, sb.color);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = castShadows;
    mesh.receiveShadow = true;
    tileGroup.add(mesh);
  }

  const plinthGeo = bufferFromData(built.plinth);
  if (plinthGeo) {
    const plinthMesh = new THREE.Mesh(plinthGeo, lib.plinthMaterial);
    plinthMesh.castShadow = castShadows;
    plinthMesh.receiveShadow = true;
    tileGroup.add(plinthMesh);
  }

  const trimGeo = bufferFromData(built.trim);
  if (trimGeo) {
    const trimMesh = new THREE.Mesh(trimGeo, lib.trimMaterial);
    trimMesh.castShadow = false;
    trimMesh.receiveShadow = true;
    tileGroup.add(trimMesh);
  }

  const rooftopGroup = new THREE.Group();
  rooftopGroup.name = 'rooftop';

  if (built.chimneyMatrices.length >= 16) {
    const chimInst = createInstancedFromMatrices(
      SHARED_GEOS.chimney,
      lib.trimMaterial,
      built.chimneyMatrices,
      null,
      false,
      false
    );
    const capInst = createInstancedFromMatrices(
      SHARED_GEOS.chimneyCap,
      lib.chimneyCapMaterial,
      built.chimneyCapMatrices,
      null,
      false,
      false
    );
    if (chimInst) rooftopGroup.add(chimInst);
    if (capInst) rooftopGroup.add(capInst);
  }

  if (built.dormerMatrices.length >= 16) {
    const dormerInst = createInstancedFromMatrices(
      SHARED_GEOS.dormer,
      lib.trimMaterial,
      built.dormerMatrices,
      null,
      false,
      true
    );
    const dormerCapInst = createInstancedFromMatrices(
      SHARED_GEOS.dormerCap,
      lib.chimneyCapMaterial,
      built.dormerMatrices,
      null,
      false,
      true
    );
    if (dormerInst) rooftopGroup.add(dormerInst);
    if (dormerCapInst) rooftopGroup.add(dormerCapInst);
  }

  if (built.penthouseMatrices.length >= 16) {
    const phInst = createInstancedFromMatrices(
      SHARED_GEOS.penthouse,
      lib.penthouseMaterial,
      built.penthouseMatrices,
      null,
      castShadows,
      true
    );
    if (phInst) tileGroup.add(phInst);
  }

  if (rooftopGroup.children.length > 0) {
    tileGroup.add(rooftopGroup);
  }

  const addFlat = (data: MeshBufferData, mat: THREE.Material) => {
    const g = bufferFromData(data);
    if (!g) return;
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    tileGroup.add(m);
  };

  addFlat(built.urbanBlock, lib.urbanBlockMaterial);
  addFlat(built.sidewalk, lib.sidewalkMaterial);
  addFlat(built.curb, lib.curbMaterial);
  addFlat(built.railBallast, lib.railBallastMaterial);
  addFlat(built.railTrack, lib.railSteelMaterial);
  addFlat(built.plaza, lib.plazaMaterial);
  addFlat(built.pier, lib.pierMaterial);
  addFlat(built.rock, lib.rockMaterial);
  addFlat(built.asphalt, lib.asphaltMaterial);
  addFlat(built.yellowLine, lib.yellowLineMaterial);
  addFlat(built.dashedLine, lib.whiteLineMaterial);
  addFlat(built.path, lib.pathwayMaterial);
  addFlat(built.park, lib.grassMaterial);
  addFlat(built.pitch, lib.courtSurfaceMaterial);
  addFlat(built.water, lib.waterMaterial);
  addFlat(built.waterway, lib.waterwayMaterial);
  addFlat(built.border, lib.borderMaterial);

  const foliageGroup = new THREE.Group();
  foliageGroup.name = 'foliage';

  if (built.treeShadowMatrices.length >= 16) {
    const shadowInst = createInstancedFromMatrices(
      SHARED_GEOS.treeShadow,
      lib.treeShadowMaterial,
      built.treeShadowMatrices,
      null,
      false,
      false
    );
    if (shadowInst) foliageGroup.add(shadowInst);
  }

  if (built.deciduousTrunkMatrices.length >= 16) {
    const trunkInst = createInstancedFromMatrices(
      SHARED_GEOS.decTrunk,
      lib.treeBarkMaterial,
      built.deciduousTrunkMatrices,
      null,
      castShadows,
      false
    );
    const lobeInst = createInstancedFromMatrices(
      SHARED_GEOS.decLobe,
      lib.treeFoliageMaterial,
      built.deciduousLobeMatrices,
      built.deciduousLobeColors,
      castShadows,
      true
    );
    if (trunkInst) foliageGroup.add(trunkInst);
    if (lobeInst) foliageGroup.add(lobeInst);
  }

  if (built.pineTrunkMatrices.length >= 16) {
    const trunkInst = createInstancedFromMatrices(
      SHARED_GEOS.pineTrunk,
      lib.treeBarkMaterial,
      built.pineTrunkMatrices,
      null,
      castShadows,
      false
    );
    const coneInst = createInstancedFromMatrices(
      SHARED_GEOS.pineCone,
      lib.pineFoliageMaterial,
      built.pineConeMatrices,
      built.pineConeColors,
      castShadows,
      true
    );
    if (trunkInst) foliageGroup.add(trunkInst);
    if (coneInst) foliageGroup.add(coneInst);
  }

  if (built.palmTrunkMatrices.length >= 16) {
    const trunkInst = createInstancedFromMatrices(
      SHARED_GEOS.palmTrunk,
      lib.palmBarkMaterial,
      built.palmTrunkMatrices,
      null,
      castShadows,
      false
    );
    const frondInst = createInstancedFromMatrices(
      SHARED_GEOS.palmFrond,
      lib.treeFoliageMaterial,
      built.palmFrondMatrices,
      built.palmFrondColors,
      castShadows,
      true
    );
    if (trunkInst) foliageGroup.add(trunkInst);
    if (frondInst) foliageGroup.add(frondInst);
  }

  if (foliageGroup.children.length > 0) {
    tileGroup.add(foliageGroup);
  }

  const furnitureGroup = new THREE.Group();
  furnitureGroup.name = 'furniture';

  const addFurniture = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    mats: Float32Array,
    cols: Float32Array | null,
    shadows: boolean
  ) => {
    const inst = createInstancedFromMatrices(geo, mat, mats, cols, shadows, false);
    if (inst) furnitureGroup.add(inst);
  };

  addFurniture(SHARED_GEOS.utilityPole, sharedPoleSteelMat, built.utilityPoleMatrices, null, false);
  addFurniture(SHARED_GEOS.utilityCrossArm, sharedCrossArmMat, built.utilityCrossArmMatrices, null, false);
  addFurniture(SHARED_GEOS.lampHead, sharedPoleSteelMat, built.lampHeadMatrices, null, false);
  addFurniture(SHARED_GEOS.lampBulb, sharedLampBulbMat, built.lampBulbMatrices, null, false);
  addFurniture(SHARED_GEOS.trafficPost, sharedPoleSteelMat, built.trafficPostMatrices, null, false);
  addFurniture(SHARED_GEOS.trafficArm, sharedPoleSteelMat, built.trafficArmMatrices, null, false);
  addFurniture(SHARED_GEOS.trafficBox, sharedTrafficBoxMat, built.trafficBoxMatrices, null, false);
  addFurniture(SHARED_GEOS.trafficLens, sharedTrafficLensMat, built.trafficLensMatrices, built.trafficLensColors, false);

  if (furnitureGroup.children.length > 0) {
    tileGroup.add(furnitureGroup);
  }

  const mountedNames: string[] = [];
  const landmarkAnchors: TileLandmarkAnchor[] = [];
  for (const lm of built.landmarks) {
    if (seenLandmarks && seenLandmarks.has(lm.name)) continue;
    seenLandmarks?.add(lm.name);
    mountedNames.push(lm.name);
    landmarkAnchors.push({ ...lm, tileZoom });
  }
  tileGroup.userData.landmarkNames = mountedNames;
  tileGroup.userData.landmarkAnchors = landmarkAnchors;

  return tileGroup;
}
