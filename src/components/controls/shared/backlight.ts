import { rng } from '../../../pixels/morphAlgorithm';

/**
 * What glass blocks are usually looking at: a sunlit garden, out of focus.
 * Painted once into the content under the blocks (they refract it): a
 * daylight gradient, soft foliage shapes in greens with a few warm flowers,
 * and a sun patch whose warmth follows the state (night → day).
 */
export function paintBacklight(
  g: CanvasRenderingContext2D,
  rect: { x: number; y: number; w: number; h: number; r: number },
  opts: { seed: number; dark: boolean; warmth: number; sunX: number; sunY: number },
): void {
  const { x, y, w, h } = rect;
  const { dark, warmth } = opts;
  g.save();
  g.beginPath();
  g.roundRect(x, y, w, h, rect.r);
  g.clip();
  // daylight from above, deeper green toward the bottom
  const sky = g.createLinearGradient(0, y, 0, y + h);
  if (dark) {
    sky.addColorStop(0, 'rgb(34,44,58)');
    sky.addColorStop(1, 'rgb(14,26,24)');
  } else {
    sky.addColorStop(0, `rgb(${226 + 20 * warmth},${236 + 6 * warmth},${222 - 10 * warmth})`);
    sky.addColorStop(0.55, 'rgb(170,200,150)');
    sky.addColorStop(1, 'rgb(86,128,82)');
  }
  g.fillStyle = sky;
  g.fillRect(x, y, w, h);
  // foliage: soft overlapping leaves and clumps (seeded, so the scene never changes)
  const rand = rng(opts.seed);
  const greens = dark ? ['rgba(60,110,80,0.55)', 'rgba(40,80,70,0.6)', 'rgba(90,140,90,0.4)'] : ['rgba(64,126,60,0.55)', 'rgba(108,160,72,0.5)', 'rgba(40,96,58,0.55)', 'rgba(150,190,96,0.45)'];
  for (let i = 0; i < 150; i++) {
    const cx = x + rand() * w;
    const cy = y + h * (0.12 + rand() * 0.95);
    // many small leaves, a few large ones: depth of field, not cartoon blobs
    const big = rand() < 0.15;
    const rx = big ? 14 + rand() * 18 : 4 + rand() * 9;
    const ry = rx * (0.3 + rand() * 0.35);
    g.save();
    g.translate(cx, cy);
    g.rotate((rand() - 0.5) * 2.4);
    const grad = g.createRadialGradient(0, 0, 1, 0, 0, rx);
    grad.addColorStop(0, greens[i % greens.length]);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  // sun breaking through the leaves: tiny bright specks
  for (let i = 0; i < 40; i++) {
    const cx = x + rand() * w;
    const cy = y + rand() * h * 0.8;
    const r = 1.5 + rand() * 3.5;
    const grad = g.createRadialGradient(cx, cy, 0.2, cx, cy, r);
    grad.addColorStop(0, dark ? 'rgba(220,230,200,0.35)' : 'rgba(255,252,230,0.85)');
    grad.addColorStop(1, 'rgba(255,252,230,0)');
    g.fillStyle = grad;
    g.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  // a few warm blossoms
  for (let i = 0; i < 7; i++) {
    const cx = x + rand() * w;
    const cy = y + h * (0.3 + rand() * 0.6);
    const r = 5 + rand() * 7;
    const grad = g.createRadialGradient(cx, cy, 0.5, cx, cy, r);
    grad.addColorStop(0, dark ? 'rgba(230,140,120,0.55)' : 'rgba(244,150,110,0.8)');
    grad.addColorStop(1, 'rgba(244,150,110,0)');
    g.fillStyle = grad;
    g.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  // the sun patch: where light comes through strongest (follows the state)
  const sun = g.createRadialGradient(opts.sunX, opts.sunY, 4, opts.sunX, opts.sunY, h * 1.1);
  const a = dark ? 0.18 + 0.25 * warmth : 0.35 + 0.35 * warmth;
  sun.addColorStop(0, `rgba(255,${236 - 20 * warmth},${190 - 60 * warmth},${a})`);
  sun.addColorStop(1, 'rgba(255,240,200,0)');
  g.fillStyle = sun;
  g.fillRect(x, y, w, h);
  g.restore();
}
