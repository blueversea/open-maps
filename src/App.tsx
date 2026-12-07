import { useEffect, useRef, useState } from 'react';
import { mountOsmViewport, type OsmViewportController } from './map/osmViewport';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<OsmViewportController | null>(null);
  const holdStartRef = useRef<number>(0);

  const [loadedTiles, setLoadedTiles] = useState(0);
  const [zoomLevel, setZoomLevel] = useState(14.5);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);

  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const controller = mountOsmViewport(mountEl, {
      onTilesLoaded: (count) => setLoadedTiles(count),
      onZoomChange: (z) => setZoomLevel(z),
      onError: (err) => setFetchError(err),
      onContextLost: () => setContextLost(true),
    });
    viewportRef.current = controller;

    const params = new URLSearchParams(window.location.search);
    const zoomParam = params.get('zoom');
    if (zoomParam) {
      const parsedZoom = Number(zoomParam);
      if (Number.isFinite(parsedZoom) && parsedZoom >= 1 && parsedZoom <= 16) {
        controller.setZoomLevel(parsedZoom);
      }
    }

    return () => {
      controller.dispose();
      viewportRef.current = null;
    };
  }, []);

  const handleHoldStart = (dir: 1 | -1) => {
    holdStartRef.current = performance.now();
    viewportRef.current?.setTiltInput(dir);
  };

  const handleHoldEnd = () => {
    viewportRef.current?.setTiltInput(0);
  };

  const handleClickStep = (dir: 1 | -1) => {
    const heldMs = holdStartRef.current === 0 ? 0 : performance.now() - holdStartRef.current;
    holdStartRef.current = 0;
    if (heldMs < 180) {
      viewportRef.current?.stepTilt(dir);
    }
  };

  return (
    <main
      className="relative h-screen w-screen overflow-hidden bg-[#deebf5]"
      data-loaded-tiles={loadedTiles}
      data-zoom={zoomLevel}
      data-fetch-error={fetchError ?? ''}
    >
      <div
        ref={canvasMountRef}
        data-testid="osm-map-canvas"
        className="h-full w-full"
        aria-label="OpenStreetMap 3D city map"
      />

      {/* Minimal bottom-left camera tilt controls (^ and ↓) */}
      <div className="fixed bottom-4 left-4 z-20 flex flex-col gap-1.5">
        <button
          type="button"
          data-testid="tilt-up-btn"
          aria-label="Miringkan sudut ke atas"
          onPointerDown={() => handleHoldStart(1)}
          onPointerUp={handleHoldEnd}
          onPointerLeave={handleHoldEnd}
          onPointerCancel={handleHoldEnd}
          onClick={() => handleClickStep(1)}
          className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-white/25 bg-slate-900/82 text-base font-semibold text-white shadow-lg transition hover:bg-slate-900/95 active:scale-95"
        >
          ^
        </button>
        <button
          type="button"
          data-testid="tilt-down-btn"
          aria-label="Miringkan sudut ke bawah"
          onPointerDown={() => handleHoldStart(-1)}
          onPointerUp={handleHoldEnd}
          onPointerLeave={handleHoldEnd}
          onPointerCancel={handleHoldEnd}
          onClick={() => handleClickStep(-1)}
          className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-white/25 bg-slate-900/82 text-base font-semibold text-white shadow-lg transition hover:bg-slate-900/95 active:scale-95"
        >
          ↓
        </button>
      </div>

      {contextLost && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-900/80 p-6 text-center text-white">
          <p className="text-sm font-medium">
            WebGL context paused. Reload the page to restore the 3D map.
          </p>
        </div>
      )}
    </main>
  );
}
