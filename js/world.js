// Stadtgrundriss: Blöcke, Kanal, Höhen, vorberechnete Schatten und Himmelslicht
export const HALF = 256, SL = 1.6, KERB = .15, FLOOR = 3.15;
export const SUN = (() => { const v = [-0.78, 0.30, -0.46], l = Math.hypot(...v); return v.map(a => a / l); })();

export function rng(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const perm = new Uint8Array(512);
{ const r = rng(4711), p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = r() * (i + 1) | 0;[p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) perm[i] = p[i & 255]; }
const G = [...Array(16)].map((_, i) => [Math.cos(i * Math.PI / 8), Math.sin(i * Math.PI / 8)]);
// Gradientenrauschen, mit Periode "per" kachelbar
export function noise(x, y, per = 256) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const m = a => ((a % per) + per) % per, X = m(x0), Y = m(y0), X1 = m(x0 + 1), Y1 = m(y0 + 1);
  const g = (a, b, dx, dy) => { const q = G[perm[perm[a & 255] + (b & 255)] & 15]; return q[0] * dx + q[1] * dy; };
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  return 1.5 * lerp(lerp(g(X, Y, fx, fy), g(X1, Y, fx - 1, fy), u), lerp(g(X, Y1, fx, fy - 1), g(X1, Y1, fx - 1, fy - 1), u), v);
}
export function fbm(x, y, o = 5, per = 256) { let s = 0, a = .5; for (let i = 0; i < o; i++) { s += a * noise(x + i * 17, y + i * 31, per); x *= 2; y *= 2; per *= 2; a *= .5; } return s; }
export function ridged(x, y, o = 5, per = 256) { let s = 0, a = .5, w = 1; for (let i = 0; i < o; i++) { let n = 1 - Math.abs(noise(x + i * 13, y + i * 7, per)); n *= n * w; w = clamp(n * 1.8, 0, 1); s += a * n; x *= 2; y *= 2; per *= 2; a *= .5; } return s; }


/* ---------- Grundriss ---------- */
export const EDGE = 232, CANAL = [56, 78], QUAY = [[48, 56], [78, 86]];
export const BX = [[-228, -184], [-174, -128], [-108, -60], [-52, 0], [10, 48], [86, 130], [140, 188], [198, 229]];
export const BZ = [[-228, -176], [-166, -112], [-100, -44], [-36, 16], [28, 80], [90, 142], [154, 228]];
const inB = (L, v) => L.some(b => v > b[0] && v < b[1]);
export const isWater = (x, z) => Math.abs(x) > EDGE || Math.abs(z) > EDGE || (x > CANAL[0] && x < CANAL[1]);
export const isQuay = x => (x >= QUAY[0][0] && x <= QUAY[0][1]) || (x >= QUAY[1][0] && x <= QUAY[1][1]);
export function hAt(x, z) { if (isWater(x, z)) return -8; return isQuay(x) || (inB(BX, x) && inB(BZ, z)) ? SL + KERB : SL; }
export function nAt(x, z, o) { o.x = 0; o.y = 1; o.z = 0; return o; }

/* ---------- Lichtkarten ---------- */
export const MR = 256, MC = 2; // Raster 2 m
export const roofs = new Float32Array(MR * MR), city = new Float32Array(MR * MR * 4), glow = new Float32Array(MR * MR * 4);
const cell = v => clamp(Math.floor((v + HALF) / MC), 0, MR - 1);
export function stamp(x0, x1, z0, z1, h) { for (let j = cell(z0 + .9); j <= cell(z1 - 1.1); j++) for (let i = cell(x0 + .9); i <= cell(x1 - 1.1); i++) roofs[j * MR + i] = Math.max(roofs[j * MR + i], h); }
export function light(x, z, c, r = 7, k = 1) { // Lichtschein auf Straße und Wänden
  const n = Math.ceil(r * 2 / MC), I = Math.floor((x + HALF) / MC), J = Math.floor((z + HALF) / MC);
  for (let j = J - n; j <= J + n; j++) for (let i = I - n; i <= I + n; i++) { if (i < 0 || j < 0 || i >= MR || j >= MR) continue; const d = Math.hypot((i + .5) * MC - HALF - x, (j + .5) * MC - HALF - z), w = k * Math.exp(-d * d / (r * r * .45)); for (let q = 0; q < 3; q++) glow[(j * MR + i) * 4 + q] += c[q] * w; }
}
export function bakeCity() {
  const L = Math.hypot(SUN[0], SUN[2]), ux = SUN[0] / L, uz = SUN[2] / L, tan = SUN[1] / L, at = (x, z) => { const i = Math.floor((x + HALF) / MC), j = Math.floor((z + HALF) / MC); return i < 0 || j < 0 || i >= MR || j >= MR ? 0 : roofs[j * MR + i]; };
  const D = [...Array(10)].map((_, i) => [Math.cos(i * .62832), Math.sin(i * .62832)]), S = [3, 6, 10, 16, 25, 40, 64];
  for (let j = 0; j < MR; j++) for (let i = 0; i < MR; i++) {
    const x = (i + .5) * MC - HALF, z = (j + .5) * MC - HALF, k = (j * MR + i) * 4; let sh = 0; for (let s = 2; s < 420; s += 2) { const h = at(x + ux * s, z + uz * s) - s * tan; if (h > sh) sh = h; }
    let vis = 0, mean = 0; for (const [a, b] of D) { let t = 0, m = 0; for (const s of S) { const h = at(x + a * s, z + b * s) - SL; if (h / s > t) t = h / s; if (s < 30 && h > m) m = h; } vis += 1 / (1 + t * t); mean += m; }
    city[k] = sh; city[k + 1] = vis / D.length; city[k + 2] = mean / D.length + 3; city[k + 3] = 1;
  }
}
