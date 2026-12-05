// Pure hand-gesture maths (no camera), so it can be checked without a webcam.
export type Pt = { x: number; y: number };
type Lm = { x: number; y: number };

const d = (a: Lm, b: Lm) => Math.hypot(a.x - b.x, a.y - b.y);

// MediaPipe hand landmarks -> pinch / point / open, plus the index fingertip (mirrored like a selfie view).
export function classify(h: Lm[]): { kind: "pinch" | "point" | "open"; tip: Pt } {
  const tip = { x: 1 - h[8].x, y: h[8].y };
  const size = d(h[0], h[9]) || 1e-6; // wrist to middle knuckle
  if (d(h[4], h[8]) < 0.35 * size) return { kind: "pinch", tip };
  const up = (t: number, p: number) => d(h[0], h[t]) > d(h[0], h[p]);
  if (up(8, 6) && !up(12, 10) && !up(16, 14) && !up(20, 18)) return { kind: "point", tip };
  return { kind: "open", tip };
}

// Finger path (screen coords, y down) -> 8 sideways offsets from bottom to top, as a fraction of drawn height.
// Null if the stroke is too short or straight to mean a bend.
export function curveFromPath(path: Pt[], n = 8): number[] | null {
  if (path.length < 5) return null;
  const ys = path.map((p) => p.y);
  const top = Math.min(...ys), bottom = Math.max(...ys);
  const h = bottom - top;
  if (h < 0.15) return null;
  const near = (y: number) => path.reduce((a, b) => (Math.abs(b.y - y) < Math.abs(a.y - y) ? b : a));
  const xb = near(bottom).x, xt = near(top).x;
  const curve = Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1); // 0 = bottom
    const off = near(bottom - t * h).x - (xb + (xt - xb) * t);
    return Math.max(-0.5, Math.min(0.5, off / h));
  });
  return curve.some((c) => Math.abs(c) > 0.03) ? curve : null;
}
