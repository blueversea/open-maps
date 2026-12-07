import { decodeOsmVectorTile, type MercatorOrigin, type TileCoord } from './osmTileDecoder';
import {
  buildOsmTileGeometry,
  collectTransferableBuffers,
  type BuiltTileGeometry,
} from './tileGeometryBuilder';

export interface TileWorkerRequest {
  id: number;
  url: string;
  fetchKey: string;
  coord: TileCoord;
  origin: MercatorOrigin;
}

export type TileWorkerResponse =
  | {
      id: number;
      ok: true;
      fetchKey: string;
      coord: TileCoord;
      geo: BuiltTileGeometry;
    }
  | {
      id: number;
      ok: false;
      fetchKey: string;
      error: string;
    };

const CACHE_NAME = 'nordika-mvt-v1';
const pbfCache = new Map<string, Uint8Array>();

async function readPersistentCache(url: string): Promise<Uint8Array | null> {
  if (typeof caches === 'undefined') return null;
  try {
    const cache = await caches.open(CACHE_NAME);
    const match = await cache.match(url);
    if (!match) return null;
    return new Uint8Array(await match.arrayBuffer());
  } catch {
    return null;
  }
}

async function writePersistentCache(url: string, buffer: ArrayBuffer) {
  if (typeof caches === 'undefined') return;
  try {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(
      url,
      new Response(buffer, {
        status: 200,
        headers: { 'Content-Type': 'application/x-protobuf' },
      })
    );
  } catch {
    // Non-fatal quota / private browsing error
  }
}

self.onmessage = async (event: MessageEvent<TileWorkerRequest>) => {
  const { id, url, fetchKey, coord, origin } = event.data;

  try {
    let bytes = pbfCache.get(url);
    if (!bytes) {
      const cached = await readPersistentCache(url);
      if (cached) {
        bytes = cached;
      } else {
        const res = await fetch(url);
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const ab = await res.arrayBuffer();
        bytes = new Uint8Array(ab);
        void writePersistentCache(url, ab.slice(0));
      }

      if (pbfCache.size >= 80) {
        const oldest = pbfCache.keys().next().value;
        if (oldest) pbfCache.delete(oldest);
      }
      pbfCache.set(url, bytes);
    }

    const decoded = decodeOsmVectorTile(bytes, coord, origin);
    const geo = buildOsmTileGeometry(decoded);
    const transferables = collectTransferableBuffers(geo);

    const response: TileWorkerResponse = {
      id,
      ok: true,
      fetchKey,
      coord,
      geo,
    };
    self.postMessage(response, { transfer: transferables });
  } catch (err) {
    const response: TileWorkerResponse = {
      id,
      ok: false,
      fetchKey,
      error: err instanceof Error ? err.message : 'Tile worker error',
    };
    self.postMessage(response);
  }
};
