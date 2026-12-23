// World-space maths. Units are metres in the ARCore "local" reference space (y is up).
// A camera is { matrix: camera-to-world 4x4, proj: 4x4 }, both column-major as WebXR gives them.
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = a => Math.hypot(a[0], a[1], a[2]);
export const norm = a => scale(a, 1 / (len(a) || 1));

export function rotate(q, v) {
  const [x, y, z, w] = q;
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
}

export function quatFromMatrix(m) {
  const [m00, m10, m20, , m01, m11, m21, , m02, m12, m22] = m;
  const t = m00 + m11 + m22;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; return [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4]; }
  if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; return [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]; }
  if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; return [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s]; }
  const s = Math.sqrt(1 + m22 - m00 - m11) * 2; return [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s];
}

export const position = cam => [cam.matrix[12], cam.matrix[13], cam.matrix[14]];
export const copyCam = c => ({ matrix: Float32Array.from(c.matrix), proj: Float32Array.from(c.proj) });

// image point (0..1, origin top-left) -> unit ray in the world
export function ray(cam, p) {
  const P = cam.proj, m = cam.matrix;
  const x = (2 * p.x - 1 + P[8]) / P[0], y = (1 - 2 * p.y + P[9]) / P[5];
  return norm([m[0] * x + m[4] * y - m[8], m[1] * x + m[5] * y - m[9], m[2] * x + m[6] * y - m[10]]);
}

export function toView(cam, p) {
  const m = cam.matrix, d = sub(p, position(cam));
  return [m[0] * d[0] + m[1] * d[1] + m[2] * d[2], m[4] * d[0] + m[5] * d[1] + m[6] * d[2], m[8] * d[0] + m[9] * d[1] + m[10] * d[2]];
}

// world point -> clip space. eyeShift moves the eye sideways (metres) for stereo.
export function clip(cam, p, eyeShift = 0) {
  const P = cam.proj, v = toView(cam, p); v[0] -= eyeShift;
  return [0, 1, 3].map(r => P[r] * v[0] + P[4 + r] * v[1] + P[8 + r] * v[2] + P[12 + r]); // x, y, w
}

export function project(cam, p) {
  const [x, y, w] = clip(cam, p);
  return w > 0.05 ? { x: (x / w + 1) / 2, y: (1 - y / w) / 2 } : null;
}

// Heading of the camera on the floor plane (still defined when looking straight down).
export function heading(cam) {
  const m = cam.matrix;
  let f = [-m[8], 0, -m[10]];
  if (len(f) < 0.3) f = [m[4] * (m[9] > 0 ? 1 : -1), 0, m[6] * (m[9] > 0 ? 1 : -1)]; // use the top of the view
  return norm(f);
}

// upright, front face turned towards `eye`
export function facing(pos, eye) {
  const half = Math.atan2(eye[0] - pos[0], eye[2] - pos[2]) / 2;
  return [0, Math.sin(half), 0, Math.cos(half)];
}

// point on an object, given in its own plane: lx, ly in metres from the centre
export const onObject = (o, lx, ly) => add(o.pos, rotate(o.q, [lx, ly, 0]));

// where a ray meets the front face of a flat object; u,v are 0..1 from its top-left
export function hitPlane(o, origin, dir) {
  const n = rotate(o.q, [0, 0, 1]), den = dot(n, dir);
  if (den > -1e-4) return null;
  const t = dot(n, sub(o.pos, origin)) / den;
  if (t <= 0) return null;
  const d = sub(add(origin, scale(dir, t)), o.pos);
  const u = dot(d, rotate(o.q, [1, 0, 0])) / o.w + 0.5, v = 0.5 - dot(d, rotate(o.q, [0, 1, 0])) / o.h;
  return { t, u, v, inside: u >= 0 && u <= 1 && v >= 0 && v <= 1 };
}

// How the camera view is placed inside one eye: x' = kx*x + ox*w, y' = ky*y
export function eyeMap(viewWidth, prefs, side) {
  if (prefs.mono) return { kx: 1, ky: 1, ox: 0 };
  const z = prefs.size * 0.8;
  return { kx: 2 * z, ky: z, ox: (side ? 1 : -1) * prefs.gap * 2 / viewWidth };
}

// CSS matrix3d mapping a w x h element onto four screen points (tl, tr, br, bl)
export function cssQuad(w, h, [a, b, c, d]) {
  const dx1 = b.x - c.x, dx2 = d.x - c.x, dx3 = a.x - b.x + c.x - d.x;
  const dy1 = b.y - c.y, dy2 = d.y - c.y, dy3 = a.y - b.y + c.y - d.y;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / den, k = (dx1 * dy3 - dx3 * dy1) / den;
  return `matrix3d(${[(b.x - a.x + g * b.x) / w, (b.y - a.y + g * b.y) / w, 0, g / w,
    (d.x - a.x + k * d.x) / h, (d.y - a.y + k * d.y) / h, 0, k / h,
    0, 0, 1, 0, a.x, a.y, 0, 1].join(',')})`;
}

export function trackingState(pose) {
  if (!pose) return 'lost';
  return pose.emulatedPosition ? 'limited' : 'ok'; // limited = rotation only, position unknown
}
