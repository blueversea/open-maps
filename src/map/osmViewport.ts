import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MAP_COLORS } from '../dataset';
import { LandmarkOverlay, type LandmarkWorldItem } from './landmarkOverlay';
import {
  computeMetersPerWorld,
  computeZoomForDistance,
  createTileCenterOrigin,
  latLonToTileFloat,
  type TileCoord,
} from './osmTileDecoder';
import { createMaterialLibrary, type MaterialLibrary } from './textures';
import { buildOsmTileGroupFromGeometry, type TileLandmarkAnchor } from './tileBuilder';
import type { TileWorkerRequest, TileWorkerResponse } from './tileWorker';

const TILEJSON_URL = 'https://tiles.openfreemap.org/planet';
const FALLBACK_TILE_TEMPLATE = 'https://tiles.openfreemap.org/planet/20261122_124456_pt/{z}/{x}/{y}.pbf';
const DEFAULT_LAT = 60.1678;
const DEFAULT_LON = 24.9505;
const WORKER_COUNT = 4;

const MIN_TILT_PHI = 0.14;
const MAX_TILT_PHI = 1.36;
const MIN_CAM_DIST = 22;
const MAX_CAM_DIST = 14_000_000;

export interface OsmViewportController {
  setTiltInput: (direction: 1 | -1 | 0) => void;
  stepTilt: (direction: 1 | -1) => void;
  zoomByFactor: (factor: number) => void;
  setZoomLevel: (zoom: number) => void;
  dispose: () => void;
}

export function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function disposeObjectTree(root: THREE.Object3D) {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !mesh.geometry.userData?.shared) {
      mesh.geometry.dispose();
    }
  });
}

function parseInitialCoords(): { lat: number; lon: number } {
  try {
    const params = new URLSearchParams(window.location.search);
    const latStr = params.get('lat');
    const lonStr = params.get('lon');
    if (latStr && lonStr) {
      const lat = Number(latStr);
      const lon = Number(lonStr);
      if (
        Number.isFinite(lat) &&
        Number.isFinite(lon) &&
        Math.abs(lat) <= 85 &&
        Math.abs(lon) <= 180
      ) {
        return { lat, lon };
      }
    }
  } catch {
    // Fallback to Helsinki
  }
  return { lat: DEFAULT_LAT, lon: DEFAULT_LON };
}

async function resolveTileUrlTemplate(signal: AbortSignal): Promise<string> {
  try {
    const res = await fetch(TILEJSON_URL, { signal });
    if (res.ok) {
      const json = (await res.json()) as { tiles?: string[] };
      if (Array.isArray(json.tiles) && typeof json.tiles[0] === 'string') {
        return json.tiles[0];
      }
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
  }
  return FALLBACK_TILE_TEMPLATE;
}

function createSkyDome(sunDir: THREE.Vector3): {
  mesh: THREE.Mesh;
  dispose: () => void;
} {
  const geo = new THREE.SphereGeometry(2600, 24, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSunDir: { value: sunDir.clone().normalize() },
      uZenith: { value: new THREE.Color(MAP_COLORS.skyZenith) },
      uHorizon: { value: new THREE.Color(MAP_COLORS.skyHorizon) },
      uGround: { value: new THREE.Color(MAP_COLORS.skyGround) },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      varying vec3 vWorldDir;
      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uZenith, pow(h, 0.55));
        if (dir.y < 0.0) {
          col = mix(uHorizon, uGround, clamp(-dir.y * 4.0, 0.0, 1.0));
        }
        float sunDot = max(dot(dir, uSunDir), 0.0);
        col += vec3(1.0, 0.94, 0.82) * pow(sunDot, 22.0) * 0.28;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return {
    mesh,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

interface MountedTile {
  fetchKey: string;
  coord: TileCoord;
  wrappedX: number;
  group: THREE.Group;
  lastUsed: number;
}

export function mountOsmViewport(
  container: HTMLElement,
  callbacks: {
    onTilesLoaded?: (count: number) => void;
    onZoomChange?: (zoom: number) => void;
    onError?: (err: string | null) => void;
    onContextLost?: () => void;
  }
): OsmViewportController {
  const isSoftwareGl = detectSoftwareWebGL();
  const width = container.clientWidth || window.innerWidth;
  const height = container.clientHeight || window.innerHeight;

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.setSize(width, height);
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const landmarkOverlay = new LandmarkOverlay(container);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(MAP_COLORS.skyHorizon);
  const sceneFog = new THREE.Fog(MAP_COLORS.skyHorizon, 850, 2400);
  scene.fog = sceneFog;

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTexture;
  scene.environmentIntensity = 0.44;
  pmremGenerator.dispose();

  const camera = new THREE.PerspectiveCamera(34, width / height, 5.0, 2800);
  camera.position.set(235, 146, 222);

  const controls = new MapControls(camera, renderer.domElement);
  controls.target.set(35, 10, -52);
  controls.enableDamping = !isSoftwareGl;
  controls.dampingFactor = 0.07;
  controls.screenSpacePanning = false;
  controls.minDistance = MIN_CAM_DIST;
  controls.maxDistance = MAX_CAM_DIST;
  controls.minPolarAngle = MIN_TILT_PHI;
  controls.maxPolarAngle = MAX_TILT_PHI;
  controls.update();

  const hemiLight = new THREE.HemisphereLight('#c4e0ff', '#5b6156', 0.72);
  hemiLight.position.set(0, 180, 0);
  scene.add(hemiLight);

  const sunOffset = new THREE.Vector3(-160, 140, 105);
  const sunDirNorm = sunOffset.clone().normalize();
  const skyDome = createSkyDome(sunOffset);
  scene.add(skyDome.mesh);

  const keyLight = new THREE.DirectionalLight('#fff2d9', 3.05);
  keyLight.position.copy(controls.target).add(sunOffset);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 20;
  keyLight.shadow.camera.far = 650;
  const initShadowHalf = 235;
  keyLight.shadow.camera.left = -initShadowHalf;
  keyLight.shadow.camera.right = initShadowHalf;
  keyLight.shadow.camera.top = initShadowHalf;
  keyLight.shadow.camera.bottom = -initShadowHalf;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.03;
  keyLight.shadow.radius = 2.5;
  scene.add(keyLight);
  scene.add(keyLight.target);

  const rimLight = new THREE.DirectionalLight('#a8c9ed', 0.56);
  rimLight.position.set(120, 85, -105);
  scene.add(rimLight);

  const groundGeo = new THREE.PlaneGeometry(6400, 6400);
  groundGeo.rotateX(-Math.PI / 2);
  const groundMat = new THREE.MeshStandardMaterial({
    color: MAP_COLORS.worldGround,
    roughness: 0.96,
    metalness: 0.0,
  });
  const groundPlane = new THREE.Mesh(groundGeo, groundMat);
  groundPlane.position.set(0, -0.45, 0);
  groundPlane.receiveShadow = true;
  scene.add(groundPlane);

  const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
  const matLib: MaterialLibrary = createMaterialLibrary(maxAnisotropy);
  const tilesRoot = new THREE.Group();
  scene.add(tilesRoot);

  const { lat, lon } = parseInitialCoords();
  const metersPerWorld = computeMetersPerWorld(lat);
  const initNorm = latLonToTileFloat(lat, lon, 0);
  let originMx = initNorm.x;
  let originMz = initNorm.y;

  const abortController = new AbortController();

  const mountedTiles = new Map<string, MountedTile>();
  const globalLandmarkNames = new Set<string>();
  const inFlightKeys = new Set<string>();
  const pendingCoordsByFetchKey = new Map<string, Array<{ unwrappedKey: string; coord: TileCoord; wrappedX: number }>>();
  let tileTemplatePromise: Promise<string> | null = null;
  let lastSyncSignature = '';
  let activeFetchZoom = 14;
  let lastReportedZoom = -1;
  let lastFurnitureVisible = true;
  let lastRooftopVisible = true;
  let lastFoliageVisible = true;
  let tickCounter = 0;

  let frameId = 0;
  let renderBusy = false;
  let renderDirty = false;
  let disposed = false;

  let nextReqId = 1;
  let workerIdx = 0;
  const workers: Worker[] = [];
  const pendingWorkerReqs = new Map<number, { fetchKey: string; coord: TileCoord }>();

  function positionMountedTile(entry: MountedTile, yOffset = 0) {
    const n = Math.pow(2, entry.coord.z);
    const tileCenterMx = (entry.coord.x + 0.5) / n;
    const tileCenterMz = (entry.coord.y + 0.5) / n;
    const dx = tileCenterMx - originMx;
    const dz = tileCenterMz - originMz;
    entry.group.position.set(dx * metersPerWorld, yOffset, dz * metersPerWorld);
  }

  function recenterFloatingOriginIfNeeded() {
    const distFromOrigin = Math.hypot(controls.target.x, controls.target.z);
    if (distFromOrigin < 65000) return;

    const shiftX = controls.target.x;
    const shiftZ = controls.target.z;
    const rawNewOriginMx = originMx + shiftX / metersPerWorld;
    const wrapDeltaWorlds = Math.floor(rawNewOriginMx);
    originMx = rawNewOriginMx - wrapDeltaWorlds;
    originMz = THREE.MathUtils.clamp(originMz + shiftZ / metersPerWorld, 0.02, 0.98);

    controls.target.x -= shiftX;
    controls.target.z -= shiftZ;
    camera.position.x -= shiftX;
    camera.position.z -= shiftZ;

    if (wrapDeltaWorlds !== 0) {
      const shiftedTiles = Array.from(mountedTiles.values());
      mountedTiles.clear();
      for (const entry of shiftedTiles) {
        entry.coord.x -= wrapDeltaWorlds * Math.pow(2, entry.coord.z);
        const newKey = `${entry.coord.z}/${entry.coord.x}/${entry.coord.y}`;
        mountedTiles.set(newKey, entry);
      }
      for (const list of pendingCoordsByFetchKey.values()) {
        for (const item of list) {
          item.coord.x -= wrapDeltaWorlds * Math.pow(2, item.coord.z);
          item.unwrappedKey = `${item.coord.z}/${item.coord.x}/${item.coord.y}`;
        }
      }
      lastSyncSignature = '';
    }

    for (const entry of mountedTiles.values()) {
      positionMountedTile(entry, entry.group.position.y);
    }
  }

  function removeMountedTile(unwrappedKey: string) {
    const entry = mountedTiles.get(unwrappedKey);
    if (!entry) return;
    const lmNames = entry.group.userData.landmarkNames as string[] | undefined;
    if (lmNames) {
      for (const n of lmNames) globalLandmarkNames.delete(n);
    }
    tilesRoot.remove(entry.group);
    disposeObjectTree(entry.group);
    mountedTiles.delete(unwrappedKey);
  }

  function pruneOldZoomOrDistantTiles(centerCoord: TileCoord, camDist: number) {
    let activeCount = 0;
    for (const entry of mountedTiles.values()) {
      if (entry.coord.z === activeFetchZoom) activeCount++;
    }

    if (activeCount >= 1) {
      for (const [k, entry] of mountedTiles.entries()) {
        if (entry.coord.z !== activeFetchZoom) {
          removeMountedTile(k);
        }
      }
    } else {
      const fallbackY = -Math.max(1.2, camDist * 0.002);
      for (const entry of mountedTiles.values()) {
        if (entry.coord.z !== activeFetchZoom) {
          positionMountedTile(entry, fallbackY);
        }
      }
    }

    if (mountedTiles.size > 20) {
      const entries = Array.from(mountedTiles.entries());
      for (const [k, entry] of entries) {
        if (entry.coord.z !== activeFetchZoom) continue;
        const dist = Math.max(
          Math.abs(entry.coord.x - centerCoord.x),
          Math.abs(entry.coord.y - centerCoord.y)
        );
        if (dist > 3) {
          removeMountedTile(k);
        }
      }
    }
  }

  for (let i = 0; i < WORKER_COUNT; i++) {
    const w = new Worker(new URL('./tileWorker.ts', import.meta.url), {
      type: 'module',
    });
    w.onmessage = (event: MessageEvent<TileWorkerResponse>) => {
      const msg = event.data;
      pendingWorkerReqs.delete(msg.id);
      inFlightKeys.delete(msg.fetchKey);

      const waiting = pendingCoordsByFetchKey.get(msg.fetchKey) ?? [];
      pendingCoordsByFetchKey.delete(msg.fetchKey);

      if (disposed) return;

      if (!msg.ok) {
        if (mountedTiles.size === 0) {
          callbacks.onError?.(msg.error);
        }
        return;
      }

      const hasActiveTiles = Array.from(mountedTiles.values()).some((m) => m.coord.z === activeFetchZoom);
      if (msg.coord.z !== activeFetchZoom && hasActiveTiles) {
        return;
      }

      for (const item of waiting) {
        if (mountedTiles.has(item.unwrappedKey)) continue;
        const group = buildOsmTileGroupFromGeometry(
          item.unwrappedKey,
          msg.coord.z,
          msg.geo,
          matLib,
          maxAnisotropy,
          !isSoftwareGl,
          globalLandmarkNames
        );
        const fg = group.getObjectByName('furniture');
        if (fg) fg.visible = lastFurnitureVisible;
        const rg = group.getObjectByName('rooftop');
        if (rg) rg.visible = lastRooftopVisible;
        const fol = group.getObjectByName('foliage');
        if (fol) fol.visible = lastFoliageVisible;

        const entry: MountedTile = {
          fetchKey: msg.fetchKey,
          coord: item.coord,
          wrappedX: item.wrappedX,
          group,
          lastUsed: ++tickCounter,
        };
        positionMountedTile(entry, 0);
        tilesRoot.add(group);
        mountedTiles.set(item.unwrappedKey, entry);
      }

      const camDist = camera.position.distanceTo(controls.target);
      const center = currentCenterTileCoord(activeFetchZoom);
      pruneOldZoomOrDistantTiles(center, camDist);

      callbacks.onError?.(null);
      callbacks.onTilesLoaded?.(mountedTiles.size);
      requestRender();
    };
    w.onerror = () => {
      if (mountedTiles.size === 0) {
        callbacks.onError?.('Tile worker failed');
      }
    };
    workers.push(w);
  }

  function currentCenterTileCoord(zoom: number): TileCoord {
    const n = Math.pow(2, zoom);
    const mx = originMx + controls.target.x / metersPerWorld;
    const mz = originMz + controls.target.z / metersPerWorld;
    return {
      z: zoom,
      x: Math.floor(mx * n),
      y: Math.max(0, Math.min(n - 1, Math.floor(mz * n))),
    };
  }

  async function ensureTileLoaded(coord: TileCoord) {
    if (disposed) return;
    const n = Math.pow(2, coord.z);
    if (coord.y < 0 || coord.y >= n) return;
    const wrappedX = ((coord.x % n) + n) % n;
    const unwrappedKey = `${coord.z}/${coord.x}/${coord.y}`;
    const fetchKey = `${coord.z}/${wrappedX}/${coord.y}`;

    if (mountedTiles.has(unwrappedKey)) {
      const ex = mountedTiles.get(unwrappedKey)!;
      ex.lastUsed = ++tickCounter;
      return;
    }

    const list = pendingCoordsByFetchKey.get(fetchKey);
    if (list) {
      if (!list.some((it) => it.unwrappedKey === unwrappedKey)) {
        list.push({ unwrappedKey, coord, wrappedX });
      }
      return;
    }

    if (inFlightKeys.has(fetchKey)) return;

    pendingCoordsByFetchKey.set(fetchKey, [{ unwrappedKey, coord, wrappedX }]);
    inFlightKeys.add(fetchKey);

    try {
      if (!tileTemplatePromise) {
        tileTemplatePromise = resolveTileUrlTemplate(abortController.signal);
      }
      const template = await tileTemplatePromise;
      if (disposed) {
        inFlightKeys.delete(fetchKey);
        pendingCoordsByFetchKey.delete(fetchKey);
        return;
      }

      const url = template
        .replace('{z}', String(coord.z))
        .replace('{x}', String(wrappedX))
        .replace('{y}', String(coord.y));

      const normCoord: TileCoord = { z: coord.z, x: wrappedX, y: coord.y };
      const tileOrigin = createTileCenterOrigin(normCoord, metersPerWorld, lat);
      const id = nextReqId++;
      pendingWorkerReqs.set(id, { fetchKey, coord: normCoord });
      const worker = workers[workerIdx % workers.length];
      workerIdx++;
      const req: TileWorkerRequest = { id, url, fetchKey, coord: normCoord, origin: tileOrigin };
      worker.postMessage(req);
    } catch (err) {
      inFlightKeys.delete(fetchKey);
      pendingCoordsByFetchKey.delete(fetchKey);
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      if (mountedTiles.size === 0) {
        callbacks.onError?.(err instanceof Error ? err.message : 'Failed to load OSM tile');
      }
    }
  }

  function syncVisibleTiles() {
    if (disposed) return;
    const center = currentCenterTileCoord(activeFetchZoom);
    const sig = `${center.z}/${center.x}/${center.y}`;
    if (sig === lastSyncSignature) return;
    lastSyncSignature = sig;

    const radiusX = activeFetchZoom <= 11 ? 2 : 1;
    const radiusY = activeFetchZoom <= 11 ? 2 : 1;
    const candidates: Array<{ coord: TileCoord; distSq: number }> = [];
    for (let dx = -radiusX; dx <= radiusX; dx++) {
      for (let dy = -radiusY; dy <= radiusY; dy++) {
        candidates.push({
          coord: { z: center.z, x: center.x + dx, y: center.y + dy },
          distSq: dx * dx + dy * dy,
        });
      }
    }
    candidates.sort((a, b) => a.distSq - b.distSq);

    for (const item of candidates) {
      void ensureTileLoaded(item.coord);
    }
    const camDist = camera.position.distanceTo(controls.target);
    pruneOldZoomOrDistantTiles(center, camDist);
  }

  const keysPressed = new Set<string>();
  let tiltInputDir: 1 | -1 | 0 = 0;
  let tiltStepRemaining = 0;
  let tiltStepDir: 1 | -1 = 1;
  const _panRight = new THREE.Vector3();
  const _panForward = new THREE.Vector3();
  const _tiltOffset = new THREE.Vector3();
  const _tiltSpherical = new THREE.Spherical();
  const _zoomOffset = new THREE.Vector3();
  let lastFrameTime = performance.now();

  function applyHorizontalPan(forwardAmount: number, rightAmount: number) {
    camera.getWorldDirection(_panForward);
    _panForward.y = 0;
    if (_panForward.lengthSq() < 1e-6) _panForward.set(0, 0, -1);
    _panForward.normalize();
    _panRight.crossVectors(_panForward, camera.up).normalize();

    const dx = _panForward.x * forwardAmount + _panRight.x * rightAmount;
    const dz = _panForward.z * forwardAmount + _panRight.z * rightAmount;
    camera.position.x += dx;
    camera.position.z += dz;
    controls.target.x += dx;
    controls.target.z += dz;
  }

  function applyCameraTilt(deltaPhi: number) {
    _tiltOffset.subVectors(camera.position, controls.target);
    _tiltSpherical.setFromVector3(_tiltOffset);
    _tiltSpherical.phi = THREE.MathUtils.clamp(
      _tiltSpherical.phi + deltaPhi,
      MIN_TILT_PHI,
      MAX_TILT_PHI
    );
    _tiltOffset.setFromSpherical(_tiltSpherical);
    camera.position.copy(controls.target).add(_tiltOffset);
  }

  function applyZoomFactor(factor: number) {
    _zoomOffset.subVectors(camera.position, controls.target);
    const curDist = _zoomOffset.length();
    const nextDist = THREE.MathUtils.clamp(curDist * factor, MIN_CAM_DIST, MAX_CAM_DIST);
    _zoomOffset.setLength(nextDist);
    camera.position.copy(controls.target).add(_zoomOffset);
    controls.update();
    requestRender();
  }

  function applyTargetZoomLevel(targetZoom: number) {
    const clampedZ = Math.max(1, Math.min(16, targetZoom));
    const idealTileMeters = metersPerWorld / Math.pow(2, clampedZ);
    const viewH = idealTileMeters / 5.2;
    const targetDist = THREE.MathUtils.clamp(
      viewH / (2 * Math.tan((17 * Math.PI) / 180)),
      MIN_CAM_DIST,
      MAX_CAM_DIST
    );
    _zoomOffset.subVectors(camera.position, controls.target);
    _zoomOffset.setLength(targetDist);
    camera.position.copy(controls.target).add(_zoomOffset);
    controls.update();
    requestRender();
  }

  function afterDraw(cb: () => void) {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    } else {
      frameId = window.setTimeout(cb, 80);
    }
  }

  function requestRender() {
    if (disposed) return;
    if (renderBusy) {
      renderDirty = true;
      return;
    }
    renderBusy = true;
    frameId = requestAnimationFrame((now) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
      lastFrameTime = now;
      renderDirty = false;

      let needsFollowUp = false;
      const preDist = camera.position.distanceTo(controls.target);

      if (keysPressed.size > 0) {
        const panSpeed = Math.max(30, preDist * 0.45) * dt;
        let forward = 0;
        let right = 0;
        if (keysPressed.has('KeyW') || keysPressed.has('ArrowUp')) forward += panSpeed;
        if (keysPressed.has('KeyS') || keysPressed.has('ArrowDown')) forward -= panSpeed;
        if (keysPressed.has('KeyD') || keysPressed.has('ArrowRight')) right += panSpeed;
        if (keysPressed.has('KeyA') || keysPressed.has('ArrowLeft')) right -= panSpeed;
        if (forward !== 0 || right !== 0) {
          applyHorizontalPan(forward, right);
          needsFollowUp = true;
        }
        if (keysPressed.has('Equal') || keysPressed.has('NumpadAdd')) {
          applyZoomFactor(Math.pow(0.45, dt));
          needsFollowUp = true;
        }
        if (keysPressed.has('Minus') || keysPressed.has('NumpadSubtract')) {
          applyZoomFactor(Math.pow(2.2, dt));
          needsFollowUp = true;
        }
      }

      if (tiltInputDir !== 0) {
        applyCameraTilt(tiltInputDir * 0.75 * dt);
        needsFollowUp = true;
      } else if (tiltStepRemaining > 0.002) {
        if (isSoftwareGl) {
          applyCameraTilt(tiltStepRemaining * tiltStepDir);
          tiltStepRemaining = 0;
        } else {
          const slice = Math.min(
            tiltStepRemaining,
            Math.max(0.006, tiltStepRemaining * (1 - Math.exp(-11 * dt)))
          );
          applyCameraTilt(slice * tiltStepDir);
          tiltStepRemaining -= slice;
          if (tiltStepRemaining > 0.002) needsFollowUp = true;
        }
      }

      controls.update();
      recenterFloatingOriginIfNeeded();

      const camDist = camera.position.distanceTo(controls.target);
      const { effectiveZoom, fetchZoom } = computeZoomForDistance(camDist, metersPerWorld, 34);
      activeFetchZoom = fetchZoom;
      if (effectiveZoom !== lastReportedZoom) {
        lastReportedZoom = effectiveZoom;
        callbacks.onZoomChange?.(effectiveZoom);
      }

      const desiredNear = THREE.MathUtils.clamp(camDist * 0.032, 1.5, 420000);
      const desiredFar = Math.max(2800, camDist * 9.5);
      if (
        Math.abs(desiredNear - camera.near) / camera.near > 0.05 ||
        Math.abs(desiredFar - camera.far) / camera.far > 0.05
      ) {
        camera.near = desiredNear;
        camera.far = desiredFar;
        camera.updateProjectionMatrix();
      }

      skyDome.mesh.position.copy(camera.position);
      skyDome.mesh.scale.setScalar(Math.max(1, camDist / 520));

      const groundScale = Math.max(1, camDist / 550);
      groundPlane.position.set(
        controls.target.x,
        -0.45 * Math.max(1, camDist / 800),
        controls.target.z
      );
      groundPlane.scale.setScalar(groundScale);

      sceneFog.near = Math.max(850, camDist * 2.5);
      sceneFog.far = Math.max(2400, camDist * 7.5);

      const lightReach = Math.max(220, camDist * 0.72);
      keyLight.target.position.set(controls.target.x, 0, controls.target.z);
      keyLight.position.set(
        controls.target.x + sunDirNorm.x * lightReach,
        sunDirNorm.y * lightReach,
        controls.target.z + sunDirNorm.z * lightReach
      );
      keyLight.target.updateMatrixWorld();

      if (!isSoftwareGl) {
        const shouldCastShadows = effectiveZoom >= 12.2 && camDist < 1800;
        keyLight.castShadow = shouldCastShadows;
        if (shouldCastShadows) {
          const halfExt = THREE.MathUtils.clamp(camDist * 0.72, 85, 420);
          if (Math.abs(halfExt - keyLight.shadow.camera.right) > 10) {
            keyLight.shadow.camera.left = -halfExt;
            keyLight.shadow.camera.right = halfExt;
            keyLight.shadow.camera.top = halfExt;
            keyLight.shadow.camera.bottom = -halfExt;
            keyLight.shadow.camera.far = lightReach * 2.6;
            keyLight.shadow.camera.updateProjectionMatrix();
          }
        }
      }

      // Extended full-zoom LOD: details stay visible smoothly even when zoomed out
      const lineFade = THREE.MathUtils.clamp(1 - (camDist - 750) / 500, 0, 1);
      matLib.yellowLineMaterial.opacity = lineFade;
      matLib.whiteLineMaterial.opacity = lineFade;
      matLib.yellowLineMaterial.visible = lineFade > 0.02;
      matLib.whiteLineMaterial.visible = lineFade > 0.02;

      const rippleFade = THREE.MathUtils.clamp(1 - (camDist - 550) / 850, 0, 1);
      matLib.waterMaterial.normalScale.setScalar(0.11 * rippleFade);

      const showFurniture = camDist < 1050;
      if (showFurniture !== lastFurnitureVisible) {
        lastFurnitureVisible = showFurniture;
        for (const entry of mountedTiles.values()) {
          const fg = entry.group.getObjectByName('furniture');
          if (fg) fg.visible = showFurniture;
        }
      }

      const showRooftop = camDist < 1900;
      if (showRooftop !== lastRooftopVisible) {
        lastRooftopVisible = showRooftop;
        for (const entry of mountedTiles.values()) {
          const rg = entry.group.getObjectByName('rooftop');
          if (rg) rg.visible = showRooftop;
        }
      }

      const showFoliage = effectiveZoom >= 10.0 && camDist < 2600;
      if (showFoliage !== lastFoliageVisible) {
        lastFoliageVisible = showFoliage;
        for (const entry of mountedTiles.values()) {
          const fol = entry.group.getObjectByName('foliage');
          if (fol) fol.visible = showFoliage;
        }
      }

      syncVisibleTiles();
      renderer.render(scene, camera);

      // Update pooled zero-lag DOM landmark labels cleanly
      const vw = container.clientWidth || window.innerWidth;
      const vh = container.clientHeight || window.innerHeight;
      const overlayItems: LandmarkWorldItem[] = [];
      for (const entry of mountedTiles.values()) {
        if (entry.coord.z !== activeFetchZoom && mountedTiles.size > 0) continue;
        const anchors = entry.group.userData.landmarkAnchors as TileLandmarkAnchor[] | undefined;
        if (!anchors) continue;
        const gx = entry.group.position.x;
        const gz = entry.group.position.z;
        const baseYFallback = Math.max(16, camDist * 0.02);
        for (const lm of anchors) {
          overlayItems.push({
            id: lm.id,
            name: lm.name,
            kind: lm.kind,
            worldX: gx + lm.x,
            worldY: lm.tileZoom >= 14 ? lm.y + 5 : baseYFallback,
            worldZ: gz + lm.z,
            priority: lm.priority,
            tileZoom: lm.tileZoom,
          });
        }
      }
      landmarkOverlay.update(overlayItems, camera, vw, vh);

      const done = () => {
        renderBusy = false;
        if (renderDirty || needsFollowUp) requestRender();
      };
      if (isSoftwareGl) afterDraw(done);
      else done();
    });
  }

  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }
  syncVisibleTiles();
  requestRender();

  const onControlsChange = () => {
    requestRender();
  };
  controls.addEventListener('change', onControlsChange);

  const trackedKeys = new Set([
    'KeyW',
    'KeyA',
    'KeyS',
    'KeyD',
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'Equal',
    'Minus',
    'NumpadAdd',
    'NumpadSubtract',
  ]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (trackedKeys.has(e.code)) {
      keysPressed.add(e.code);
      lastFrameTime = performance.now();
      requestRender();
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    keysPressed.delete(e.code);
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  const onResize = () => {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    requestRender();
  };
  window.addEventListener('resize', onResize);

  const onContextLost = (e: Event) => {
    e.preventDefault();
    callbacks.onContextLost?.();
  };
  renderer.domElement.addEventListener('webglcontextlost', onContextLost);

  return {
    setTiltInput: (direction: 1 | -1 | 0) => {
      tiltInputDir = direction;
      if (direction !== 0) {
        tiltStepRemaining = 0;
        lastFrameTime = performance.now();
        requestRender();
      }
    },
    stepTilt: (direction: 1 | -1) => {
      tiltStepDir = direction;
      tiltStepRemaining = 0.14;
      lastFrameTime = performance.now();
      requestRender();
    },
    zoomByFactor: (factor: number) => {
      applyZoomFactor(factor);
    },
    setZoomLevel: (zoom: number) => {
      applyTargetZoomLevel(zoom);
    },
    dispose: () => {
      disposed = true;
      abortController.abort();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      workers.forEach((w) => w.terminate());
      pendingWorkerReqs.clear();
      pendingCoordsByFetchKey.clear();
      controls.removeEventListener('change', onControlsChange);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);

      landmarkOverlay.dispose();
      disposeObjectTree(tilesRoot);
      mountedTiles.clear();
      skyDome.dispose();
      groundGeo.dispose();
      groundMat.dispose();
      matLib.dispose();
      envTexture.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
