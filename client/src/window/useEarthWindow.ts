import { useEffect, useRef, useState, type RefObject } from 'react';
import { loadPlaces, type Place } from '../earth/placeNames';
import type { StoredObserver } from '../lib/localSettings';
import type { Locate } from '../orbital/publishedOrbit';
import { subsolarPoint } from '../orbital/solarTerminator';
import { createCamera, type Look } from './camera';
import { detailBox, loadPatch, needsNewPatch, type Box } from './detailPatch';
import { createEarthRenderer } from './earthRenderer';
import { drawLabels, drawStars, pickLabels, type Label } from './labels';
import { toVec } from './vectors';

const MAX_PIXEL_RATIO = 1.5;
const FRAME_MS = 1000 / 30;
/** With reduced motion on, the view steps forward instead of gliding. */
const STILL_FRAME_MS = 5000;
const LABEL_REFRESH_MS = 1000;
const PATCH_RETRY_MS = 60_000;

interface EarthWindowOptions {
  locate: Locate | null;
  observer: StoredObserver | null;
  /** Read on every frame, so dragging never waits for React. */
  getLook: (atMs: number) => Look;
}

/** Runs the window: draws Earth, stars and place names, and fetches sharper pictures on the way. */
export function useEarthWindow(
  frameRef: RefObject<HTMLDivElement>,
  earthRef: RefObject<HTMLCanvasElement>,
  overlayRef: RefObject<HTMLCanvasElement>,
  options: EarthWindowOptions,
) {
  const [supported, setSupported] = useState(true);
  const [ready, setReady] = useState(false);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const redrawRef = useRef(() => {});

  useEffect(() => {
    const frame = frameRef.current;
    const overlay = overlayRef.current;
    const ctx = overlay?.getContext('2d');
    const renderer =
      earthRef.current && createEarthRenderer(earthRef.current, () => setReady(true));
    if (!frame || !overlay || !ctx || !renderer) {
      setSupported(false);
      return;
    }

    const style = getComputedStyle(frame);
    const colours = {
      text: style.color,
      accent: style.getPropertyValue('--amber'),
      outline: style.getPropertyValue('--space-veil'),
      font: style.fontFamily,
    };
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    const saveData =
      (navigator as { connection?: { saveData?: boolean } }).connection?.saveData ?? false;

    let places: Place[] = [];
    void loadPlaces()
      .then((list) => (places = list))
      .catch(() => {});

    let width = 0;
    let height = 0;
    let labels: Label[] = [];
    let labelsAtMs = 0;
    let patchBox: Box | null = null;
    let patchBusyUntil = 0;
    let lastFrameMs = 0;
    let frameId = 0;
    let stopped = false;

    const resize = () => {
      const ratio = Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio || 1);
      width = frame.clientWidth;
      height = frame.clientHeight;
      renderer.resize(Math.round(width * ratio), Math.round(height * ratio));
      overlay.width = Math.round(width * ratio);
      overlay.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      labelsAtMs = 0;
      lastFrameMs = 0;
    };

    const draw = (elapsedMs: number) => {
      const { locate, observer, getLook } = optionsRef.current;
      const atMs = Date.now();
      const station = locate?.(atMs);
      if (!station || width === 0 || height === 0) return;
      const look = getLook(atMs);
      const camera = createCamera(station, look, width, height);
      const sun = subsolarPoint(new Date(atMs));
      renderer.advance(elapsedMs);
      renderer.draw(camera, toVec(sun.lat, sun.lon));

      if (atMs - labelsAtMs > LABEL_REFRESH_MS) {
        labelsAtMs = atMs;
        const own = observer && {
          name: 'You',
          spot: toVec(observer.lat, observer.lon),
          own: true,
        };
        labels = pickLabels(camera, places, labels, own, 130);
      }
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = colours.text;
      drawStars(ctx, camera, atMs);
      drawLabels(ctx, camera, labels, colours);

      const wanted = detailBox(station, look.headingDeg);
      if (!saveData && atMs > patchBusyUntil && needsNewPatch(patchBox, wanted)) {
        patchBusyUntil = atMs + PATCH_RETRY_MS;
        loadPatch(wanted, new Date(atMs), width < 768 ? 2048 : 3072)
          .then((patch) => {
            if (stopped) return;
            renderer.setPatch(patch);
            patchBox = wanted;
            patchBusyUntil = 0;
          })
          // The built-in pictures stay up, and another try follows in a minute.
          .catch(() => {});
      }
    };

    const loop = (timeMs: number) => {
      frameId = requestAnimationFrame(loop);
      const elapsed = timeMs - lastFrameMs;
      if (elapsed < (still.matches ? STILL_FRAME_MS : FRAME_MS) - 2) return;
      lastFrameMs = timeMs;
      draw(elapsed);
    };

    redrawRef.current = () => {
      labelsAtMs = 0;
      lastFrameMs = 0;
    };
    const observerOfSize = new ResizeObserver(resize);
    observerOfSize.observe(frame);
    resize();
    frameId = requestAnimationFrame(loop);

    return () => {
      stopped = true;
      cancelAnimationFrame(frameId);
      observerOfSize.disconnect();
      renderer.dispose();
    };
  }, [frameRef, earthRef, overlayRef]);

  // With reduced motion the next frame can be seconds away, so a finished
  // picture or a new look asks for one now.
  useEffect(() => redrawRef.current(), [ready]);

  return { supported, ready, redraw: () => redrawRef.current() };
}
