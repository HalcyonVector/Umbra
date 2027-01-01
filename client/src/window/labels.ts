import type { Place } from '../earth/placeNames';
import { siderealDeg, STAR_DIRECTIONS, toGround } from '../lib/sky';
import { hitsEarth, projectDirection, projectPlace, type Camera } from './camera';
import { toVec, type Vec } from './vectors';

const MAX_LABELS = 12;
const LABEL_GAP_X = 150;
const LABEL_GAP_Y = 34;
const EDGE = 24;

export interface Label {
  name: string;
  spot: Vec;
  /** The visitor's own place, drawn in the accent colour. */
  own?: boolean;
}

/**
 * Picks the largest places in view that leave each other room. Places already
 * labelled go first, so names do not flicker as the ground moves past.
 */
export function pickLabels(
  camera: Camera,
  places: Place[],
  current: Label[],
  own: Label | null,
  bottomPx: number,
): Label[] {
  const candidates: Label[] = [
    ...(own ? [own] : []),
    ...current.filter((label) => !label.own),
    ...places.map(([name, , lat, lon]) => ({ name, spot: toVec(lat, lon) })),
  ];
  const limit = Math.min(MAX_LABELS, Math.max(4, Math.round(camera.width / 130)));
  const taken: { x: number; y: number }[] = [];
  const picked: Label[] = [];
  for (const label of candidates) {
    if (picked.length >= limit) break;
    if (picked.some((other) => other.name === label.name)) continue;
    const at = projectPlace(camera, label.spot);
    if (!at || at.x < EDGE || at.x > camera.width - 120) continue;
    if (at.y < EDGE || at.y > camera.height - bottomPx) continue;
    const crowded = taken.some(
      (other) => Math.abs(other.x - at.x) < LABEL_GAP_X && Math.abs(other.y - at.y) < LABEL_GAP_Y,
    );
    if (crowded) continue;
    taken.push(at);
    picked.push(label);
  }
  return picked;
}

export function drawStars(ctx: CanvasRenderingContext2D, camera: Camera, atMs: number) {
  const sidereal = siderealDeg(atMs);
  for (const { direction, magnitude } of STAR_DIRECTIONS) {
    const ground = toGround(direction, sidereal);
    const at = projectDirection(camera, ground);
    if (!at || at.x < 0 || at.x > camera.width || at.y < 0 || at.y > camera.height) continue;
    if (hitsEarth(camera, ground)) continue;
    ctx.globalAlpha = Math.max(0.15, 1 - magnitude * 0.19);
    ctx.beginPath();
    ctx.arc(at.x, at.y, Math.max(0.6, 2 - magnitude * 0.35), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export function drawLabels(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  labels: Label[],
  colours: { text: string; accent: string; outline: string; font: string },
) {
  ctx.font = `600 15px ${colours.font}`;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4;
  ctx.strokeStyle = colours.outline;
  for (const label of labels) {
    const at = projectPlace(camera, label.spot);
    if (!at) continue;
    ctx.fillStyle = label.own ? colours.accent : colours.text;
    ctx.beginPath();
    ctx.arc(at.x, at.y, label.own ? 5 : 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeText(label.name, at.x + 10, at.y + 1);
    ctx.fillText(label.name, at.x + 10, at.y + 1);
  }
}
