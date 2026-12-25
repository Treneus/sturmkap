// Die Stadt: Häuser, Gassen, Dächer, Kräne, Kollision und die sechs Signalrouten
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { M } from './look.js';
import { hAt, rng, fbm, clamp, BX, BZ, SL, KERB, EDGE, CANAL, isQuay, stamp, light, FLOOR } from './world.js';

/* ---------- Kollision ---------- */
const HC = 8, grid = new Map(), key = (i, j) => i * 4096 + j;
export const movers = [];
export function dropCollider(c) { const ex = c.hx, ez = c.hz, m = 1; for (let i = Math.floor((c.x - ex - m) / HC); i <= Math.floor((c.x + ex + m) / HC); i++) for (let j = Math.floor((c.z - ez - m) / HC); j <= Math.floor((c.z + ez + m) / HC); j++) { const a = grid.get(key(i, j)), k = a ? a.indexOf(c) : -1; if (k >= 0) { a[k] = a[a.length - 1]; a.pop(); } } }
export function addCollider(c) {
  if (rec) rec.c.push(c);
  const ex = c.r ?? Math.abs(c.c) * c.hx + Math.abs(c.s) * c.hz, ez = c.r ?? Math.abs(c.s) * c.hx + Math.abs(c.c) * c.hz, m = 1;
  for (let i = Math.floor((c.x - ex - m) / HC); i <= Math.floor((c.x + ex + m) / HC); i++) for (let j = Math.floor((c.z - ez - m) / HC); j <= Math.floor((c.z + ez + m) / HC); j++) { const k = key(i, j); grid.get(k)?.push(c) ?? grid.set(k, [c]); }
  return c;
}
export const near = (x, z) => { const a = grid.get(key(Math.floor(x / HC), Math.floor(z / HC))) || []; let r = a; for (const m of movers) if (Math.abs(m.x - x) < 9 && Math.abs(m.z - z) < 9) { if (r === a) r = a.slice(); r.push(m); } return r; };
export const addCyl = (x, z, r, y0, y1) => addCollider({ x, z, r, y0, y1 });
// Abstand/Normale vom Kreis (px,pz,r) zum Grundriss; null = keine Berührung
export function touch(c, px, pz, r, out) {
  const dx = px - c.x, dz = pz - c.z;
  if (c.r !== undefined) { const d = Math.hypot(dx, dz), e = c.r + r - d; if (e <= 0) return null; out.x = d ? dx / d : 1; out.z = d ? dz / d : 0; out.e = e; return out; }
  const lx = dx * c.c - dz * c.s, lz = dx * c.s + dz * c.c, qx = Math.max(-c.hx, Math.min(c.hx, lx)), qz = Math.max(-c.hz, Math.min(c.hz, lz)); let nx = lx - qx, nz = lz - qz; const d = Math.hypot(nx, nz);
  if (d >= r) return null;
  if (d > 1e-6) { nx /= d; nz /= d; out.e = r - d; } else { const ax = c.hx - Math.abs(lx), az = c.hz - Math.abs(lz); if (ax < az) { nx = Math.sign(lx) || 1; nz = 0; out.e = ax + r; } else { nx = 0; nz = Math.sign(lz) || 1; out.e = az + r; } }
  out.x = nx * c.c + nz * c.s; out.z = -nx * c.s + nz * c.c; return out;
}


/* ---------- Bauteile ---------- */
const R = rng(4242), parts = {}, G0 = SL + KERB; let group = null;
const E = new THREE.Euler(), Q = new THREE.Quaternion(), M4 = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
let rec = null; const stuff = []; // Dachaufbauten merken, damit ein Turm sie später ersetzen kann
function push(mat, g, col = 1, raw) {
  if (g.index) g = g.toNonIndexed(); const n = g.attributes.position.count, c = typeof col === 'number' ? [col, col, col] : col;
  if (!raw) { const a = new Float32Array(n * 3); for (let i = 0; i < a.length; i += 3) a.set(c, i); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); }
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); for (const k in g.attributes) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
  const p = g.attributes.position, ch = group ?? `${Math.floor((p.getX(0) + 270) / 90)}_${Math.floor((p.getZ(0) + 270) / 90)}`; const T = parts[mat + '|' + ch] ??= []; T.push(g); rec?.g.push([T, g]);
}
// y = Oberkante
function box(mat, x, y, z, sx, sy, sz, col = 1, o = {}) {
  const yaw = o.yaw || 0; push(mat, new THREE.BoxGeometry(sx, sy, sz).applyMatrix4(M4.compose(new THREE.Vector3(x, y - sy / 2, z), Q.setFromEuler(E.set(o.rx || 0, yaw, o.rz || 0)), one)), col);
  if (o.solid !== false) return addCollider({ x, z, hx: sx / 2, hz: sz / 2, c: Math.cos(yaw), s: Math.sin(yaw), y0: y - sy, y1: y, wood: o.metal ?? mat === 'metal' });
}
const deco = (mat, x, y, z, sx, sy, sz, col = 1, o = {}) => box(mat, x, y, z, sx, sy, sz, col, { ...o, solid: false });
const solid = (x, z, hx, hz, y0, y1, wood) => addCollider({ x, z, hx, hz, c: 1, s: 0, y0, y1, wood });
function beam(a, b, t = .1, mat = 'metal', col = .5) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B), g = new THREE.BoxGeometry(t, L, t); Q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()); g.applyMatrix4(M4.compose(A.add(B).multiplyScalar(.5), Q, one)); push(mat, g, col); }
function drum(mat, x, y0, z, r, h, col = 1, hard = true, seg = 20) { push(mat, new THREE.CylinderGeometry(r, r, h, seg).translate(x, y0 + h / 2, z), col); if (hard) addCollider({ x, z, r, y0, y1: y0 + h }); }
function quad(mat, x, y, z, sx, sz, col = 1) { push(mat, new THREE.PlaneGeometry(sx, sz).rotateX(-Math.PI / 2).translate(x, y, z), col); }
const STEEL = .32, DARK = .12, YEL = [.62, .30, .03], CY = [.35, 2.6, 3.2], MAG = [3.2, .45, 1.9], AMB = [3.4, 1.7, .5], WHT = [2.6, 2.7, 2.9], RED = [4.5, .25, .1];
export const NEON = [[1, .62, .30], [.30, .85, 1], [1, .28, .62], [.55, 1, .62]]; // gleiche Reihenfolge wie im Fassaden-Shader

/* ---------- Häuser ---------- */
export const masses = [], houses = [], beacons = [], shards = [], trees = [], moving = [], ladders = [], cars = [], stairs = [], decks = [], signs = [];
// Wand von (ax,az) nach (bx,bz), Außenseite rechts. uv zählt Fensterfelder und Stockwerke
// door = {t0,t1} schneidet eine Türöffnung aus. inset > 0 liefert die Innenseite, only: 1 = Erdgeschoss, 2 = Obergeschosse
export const DOORH = 2.65;
export function wallGeo(ax, az, bx, bz, y0, y1, seed, style, shop, door, inset = 0, only = 0, tw = null) {
  const L = Math.hypot(bx - ax, bz - az), nU = Math.max(1, Math.round(L / [2.4, 3.6, 3.1, 4.2][style])), cw = L / nU, nx = -(bz - az) / L, nz = (bx - ax) / L, P = [], U = [], N = [], C = [], f = inset ? -1 : 1;
  const q = (a, b, v0, v1, t0 = 0, t1 = 1) => { if (t1 - t0 < 1e-4) return; const X = t => ax + (bx - ax) * t - nx * inset, Z = t => az + (bz - az) * t - nz * inset, V = [[t0, a, v0], [t1, a, v0], [t1, b, v1], [t0, b, v1]]; for (const k of inset ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) { const [t, y, v] = V[k]; P.push(X(t), y, Z(t)); U.push(nU * t, v); N.push(nx * f, 0, nz * f); C.push(seed, (style + .5) / 8, cw / 8); } };
  if (tw) { // Turm: Stockwerke f0 bis f1, gates = Türen auf beliebigen Etagen
    const fh = tw.fh, G = tw.gates.slice().sort((a, b) => a.t0 - b.t0); let s = tw.f0; for (let f = tw.f0; f <= tw.f1; f++) { const D = f < tw.f1 ? G.filter(g => g.f === f) : []; if (f < tw.f1 && !D.length) continue; if (f > s) q(y0 + s * fh, y0 + f * fh, 1 + s, 1 + f); s = f + 1; if (f === tw.f1) break; const y = y0 + f * fh; let t = 0; for (const g of D) { q(y, y + fh, 1 + f, 2 + f, t, g.t0); q(y + DOORH, y + fh, 1 + f + DOORH / fh, 2 + f, g.t0, g.t1); t = g.t1; } q(y, y + fh, 1 + f, 2 + f, t, 1); }
  } else if (shop) { if (only !== 2) { if (door) { const v = DOORH / 4.2; q(y0, y0 + 4.2, 0, .999, 0, door.t0); q(y0, y0 + 4.2, 0, .999, door.t1, 1); q(y0 + DOORH, y0 + 4.2, v, .999, door.t0, door.t1); } else q(y0, y0 + 4.2, 0, .999); } if (only !== 1) q(y0 + 4.2, y1, 1, 1 + Math.max(1, Math.round((y1 - y0 - 4.2) / FLOOR))); } else q(y0, y1, 1, 1 + Math.max(1, Math.round((y1 - y0) / FLOOR)));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return g;
}
const wall = (...a) => push('facade', wallGeo(...a), 0, true);
export const sidesOf = b => [[b.x0, b.z1, b.x1, b.z1, 0, 1], [b.x1, b.z1, b.x1, b.z0, 1, 0], [b.x1, b.z0, b.x0, b.z0, 0, -1], [b.x0, b.z0, b.x0, b.z1, -1, 0]];
// Rechteck ohne Loch in bis zu vier Teile zerlegen
export function cut(x0, x1, z0, z1, h) { if (!h) return [[x0, x1, z0, z1]]; const [a, b, c, d] = [Math.max(x0, h[0]), Math.min(x1, h[1]), Math.max(z0, h[2]), Math.min(z1, h[3])]; return [[x0, a, z0, z1], [b, x1, z0, z1], [a, b, z0, c], [a, b, d, z1]].filter(q => q[1] - q[0] > .02 && q[3] - q[2] > .02); }

/* ---------- Treppenhäuser und Türen ---------- */
export const CU = 4.75, CV = 2.45, WT = .3; // Treppenhaus: Länge, Breite; Wandstärke
const WIDE = { U: 4.75, V: 2.45, l: 1.2, k: 8, r: .29, f: 1.18 }, SLIM = { U: 3.1, V: 1.86, l: .98, k: 5, r: .25, f: .9, slim: true };
export const coreAt = (c, u, v) => c.ax === 'x' ? [c.x + c.su * u, c.z + c.sv * v] : [c.x + c.sv * v, c.z + c.su * u];
export function coreRect(c, u0, u1, v0, v1) { const [a, b] = coreAt(c, u0, v0), [d, e] = coreAt(c, u1, v1); return [Math.min(a, d), Math.max(a, d), Math.min(b, e), Math.max(b, e)]; }
const inR = (r, x, z, m = 0) => x > r[0] - m && x < r[1] + m && z > r[2] - m && z < r[3] + m;
// Kompaktes Treppenhaus für schmale Türme
function slimCores(b) { const w = b.x1 - b.x0, d = b.z1 - b.z0, o = []; for (const ax of w > d ? ['x', 'z'] : ['z', 'x']) { if ((ax === 'x' ? w : d) < 3.75 || (ax === 'x' ? d : w) < 3.4) continue; for (const [i, j] of [[0, 0], [1, 1], [1, 0], [0, 1]]) { const sx = i ? -1 : 1, sz = j ? -1 : 1; o.push({ ax, x: i ? b.x1 - WT : b.x0 + WT, z: j ? b.z1 - WT : b.z0 + WT, su: ax === 'x' ? sx : sz, sv: ax === 'x' ? sz : sx, ...SLIM }); } } return o; }
function cores(b) { const w = b.x1 - b.x0, d = b.z1 - b.z0, o = []; for (const ax of w > d ? ['x', 'z'] : ['z', 'x']) { if ((ax === 'x' ? w : d) < CU + 1.6 || (ax === 'x' ? d : w) < CV + 2.9) continue; for (const [i, j] of [[0, 0], [1, 1], [1, 0], [0, 1]]) { const sx = i ? -1 : 1, sz = j ? -1 : 1; o.push({ ax, x: i ? b.x1 - WT : b.x0 + WT, z: j ? b.z1 - WT : b.z0 + WT, su: ax === 'x' ? sx : sz, sv: ax === 'x' ? sz : sx, ...WIDE }); } } return o; }
// Dachausgang: kleines Häuschen über dem Treppenhaus, wenn auf dem Dach Platz ist
function roofExit(b, L = cores(b)) {
  const h = b.h; if (!L.length) return; for (const c of L) {
    const { U: CU, V: CV, l } = c;
    const r = coreRect(c, -.2, CU + .4, -.2, CV + 1.6); let ok = true; const o = {};
    for (let x = r[0]; x <= r[1] && ok; x += .55) for (let z = r[2]; z <= r[3] && ok; z += .55) for (const q of near(x, z)) if (q.y1 > h + .35 && q.y0 < h + 2.8 && touch(q, x, z, .2, o)) { ok = false; break; }
    for (const l of ladders) if (Math.abs(l.y1 - h) < .8 && inR(r, l.x - l.nx, l.z - l.nz, .8)) ok = false; if (b.st) { const [ax, s, e, q] = b.st; if (inR(r, ax === 'x' ? e - s * 1.3 : q + 2.1, ax === 'x' ? q + 2.1 : e - s * 1.3, 1.1) || inR(r, ax === 'x' ? e - s * 1.3 : q - 2.1, ax === 'x' ? q - 2.1 : e - s * 1.3, 1.1)) ok = false; } if (!ok) continue;
    b.core = c; b.exit = true; b.hut = r; rec = b.hutRec = { g: [], c: [] }; const wl = (u0, u1, v0, v1, top, hh) => { const q = coreRect(c, u0, u1, v0, v1); box('conc', (q[0] + q[1]) / 2, h + top, (q[2] + q[3]) / 2, q[1] - q[0], hh, q[3] - q[2], .8); };
    wl(-.1, .05, -.1, CV + .1, 2.55, 2.55); wl(CU - .05, CU + .1, -.1, CV + .1, 2.55, 2.55); wl(-.1, CU + .1, -.1, .05, 2.55, 2.55); wl(l + .15, CU + .1, CV - .05, CV + .1, 2.55, 2.55); wl(0, l + .15, CV - .05, CV + .1, 2.55, .35); wl(-.3, CU + .3, -.1, CV + .55, 2.75, .2); wl(l - .05, l + .02, 0, c.f + .02, 1, 1); const [lx, lz] = coreAt(c, l * .58, CV + .13); deco('glow', lx, h + 2.36, lz, c.ax === 'x' ? .9 : .06, .07, c.ax === 'x' ? .06 : .9, AMB); const [ix, iz] = coreAt(c, CU * .55, CV / 2); deco('glow', ix, h + 2.5, iz, .5, .05, .5, [2.2, 1.7, 1.1]); rec = null; return;
  }
}
function pickDoors(b) {
  b.doors = [null, null, null, null]; const S = sidesOf(b), o = {}, street = i => { const [ax, s] = [['z', 1], ['x', 1], ['z', -1], ['x', -1]][i], e = s > 0 ? b[ax + 1] : b[ax + 0]; return (ax === 'x' ? BX : BZ).some(q => Math.abs((s > 0 ? q[1] - 3 : q[0] + 3) - e) < 1.2); }, ent = coreRect(b.core, -.3, CU + .3, -.3, CV + .2); let n = 0;
  for (const i of [0, 1, 2, 3].sort((p, q) => street(q) - street(p))) { if (n >= 2) break; const [ax, az, bx, bz, nx, nz] = S[i], L = Math.hypot(bx - ax, bz - az), nU = Math.max(1, Math.round(L / [2.4, 3.6, 3.1, 4.2][b.style])), cs = [...Array(nU).keys()].sort((p, q) => Math.abs(p + .5 - nU / 2) - Math.abs(q + .5 - nU / 2));
    for (const c of cs) { const t = (c + .5) / nU, hw = .85 / L, X = ax + (bx - ax) * t, Z = az + (bz - az) * t, tx = (bx - ax) / L, tz = (bz - az) / L; if (t * L < 1.4 || (1 - t) * L < 1.4) continue; let ok = !inR(ent, X - nx * .8, Z - nz * .8, .95); for (const d of [.45, .9, 1.5]) for (const u of [-.75, 0, .75]) { const x = X + nx * d + tx * u, z = Z + nz * d + tz * u; if (hAt(x, z) < 0) ok = false; if (ok) for (const q of near(x, z)) if (q !== b.sol && q.y1 > b.y0 + .3 && q.y0 < b.y0 + 2.5 && touch(q, x, z, .12, o)) { ok = false; break; } } if (!ok) continue;
      b.doors[i] = { t0: t - hw, t1: t + hw, x: X, z: Z, nx, nz }; n++; const cN = NEON[Math.floor(b.seed * 4)].map(v => v * 2.4), m = (u, d, y, w, h, dp, mat, col) => deco(mat, X + tx * u + nx * d, y, Z + tz * u + nz * d, tx ? w : dp, h, tx ? dp : w, col); for (const e of [-1, 1]) { m(e * .9, -.1, b.y0 + DOORH + .1, .1, DOORH + .1, .5, 'metal', .16); m(e * .97, .16, b.y0 + DOORH, .05, DOORH - .1, .04, 'glow', cN); } m(0, -.1, b.y0 + DOORH + .1, 1.9, .1, .5, 'metal', .16); m(0, .42, b.y0 + DOORH + .3, 2.5, .1, 1.1, 'metal', .14); m(0, .97, b.y0 + DOORH + .26, 2.4, .05, .03, 'glow', cN); light(X + nx * 1.2, Z + nz * 1.2, [1, .85, .62], 4, .35); break; } }
  return n;
}
function finish() {
  houses.forEach((b, i) => { b.id = i; b.n = Math.max(1, Math.round((b.h - b.y0 - 4.2) / FLOOR)); if (b.shop && !b.core) b.core = cores(b)[0]; b.enter = !!(b.shop && b.core && (pickDoors(b) || b.exit)); const D = b.doors || [];
    sidesOf(b).forEach((s, k) => wall(s[0], s[1], s[2], s[3], b.y0, b.h, b.seed, b.style, b.shop, D[k])); for (const [x0, x1, z0, z1] of cut(b.x0, b.x1, b.z0, b.z1, b.exit && b.enter ? coreRect(b.core, 1.2, CU, 0, CV) : null)) quad('roof', (x0 + x1) / 2, b.h, (z0 + z1) / 2, x1 - x0, z1 - z0, b.rc);
    if (b.enter && i % 9 === 4) { const [x, z] = coreAt(b.core, .6, CV + 1); shards.push([x, b.y0 + 4.2 + (b.h - b.y0 - 4.2) / b.n * (b.n - 1) + 1.1, z]); } });
}
function house(x0, x1, z0, z1, h, o = {}) {
  const y0 = o.y0 ?? G0, seed = o.seed ?? R(), style = o.style ?? (h > 45 ? (R() < .6 ? 0 : 3) : [1, 1, 2, 2, 3, 0][R() * 6 | 0]), shop = y0 < 3 && !o.noshop, b = { x0, x1, z0, z1, y0, h, seed, style, shop, rc: .8 + R() * .4, ...o };
  if (o.part && !o.defer) for (const s of sidesOf(b)) wall(s[0], s[1], s[2], s[3], y0, h, seed, style, shop);
  const X = (x0 + x1) / 2, Z = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0; if (o.part && !o.defer) quad('roof', X, h, Z, w, d, b.rc); b.sol = solid(X, Z, w / 2, d / 2, y0 > 5 ? y0 : y0 - 3, h); stamp(x0, x1, z0, z1, h);
  for (const [x, z, a, c] of [[X, z0 + .13, w + .04, .3], [X, z1 - .13, w + .04, .3], [x0 + .13, Z, .3, d + .04], [x1 - .13, Z, .3, d + .04]]) box('conc', x, h + .32, z, a, .62, c, .75);
  if (y0 < 3 && style > 0) for (const [x, z, a, c] of [[X, z0 - .14, w + .56, .28], [X, z1 + .14, w + .56, .28], [x0 - .14, Z, .28, d], [x1 + .14, Z, .28, d]]) deco('conc', x, y0 + 4.42, z, a, .34, c, .7);
  if (style === 3 || (style === 0 && h > 40)) { const c = NEON[Math.floor(seed * 4)].map(v => v * 2.2); for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) deco('glow', x, h, z, .16, h - y0 - 4.6, .16, c); }
  if (shop) { const c = NEON[Math.floor(seed * 4)]; for (let u = x0 + 3; u < x1; u += 6) { light(u, z0 - 2.2, c, 5, .34); light(u, z1 + 2.2, c, 5, .34); } for (let u = z0 + 3; u < z1; u += 6) { light(x0 - 2.2, u, c, 5, .34); light(x1 + 2.2, u, c, 5, .34); } }
  masses.push(b); if (!o.part) houses.push(b); return b;
}
function balconies(b) { // Balkone an Wohnhäusern, dienen auch als Kletterhilfe
  const n = Math.round((b.h - b.y0 - 4.2) / FLOOR), fh = (b.h - b.y0 - 4.2) / n; const s = R() > .5, w = s ? b.x1 - b.x0 : b.z1 - b.z0; if (w < 9) return;
  for (const e of [0, 1]) for (let c = 0; c < Math.floor(w / 6.4); c++) { if (R() < .35) continue; const u = 3.2 + c * 6.4; for (let i = 0; i < n; i++) { const y = b.y0 + 4.2 + i * fh + .12, x = s ? b.x0 + u : e ? b.x1 + .65 : b.x0 - .65, z = s ? (e ? b.z1 + .65 : b.z0 - .65) : b.z0 + u; if (b.free && !b.free(x, z)) continue;
    box('conc', x, y, z, s ? 3 : 1.3, .2, s ? 1.3 : 3, .8, { metal: false }); const o = e ? .62 : -.62; box('glass', x + (s ? 0 : o), y + 1, z + (s ? o : 0), s ? 3 : .05, .95, s ? .05 : 3, 1); } }
}
const flat = []; // Solarpaneele und Rohre ohne Kollision, für die Platzsuche der Container
function roofStuff(b) {
  const w = b.x1 - b.x0, d = b.z1 - b.z0, X = (b.x0 + b.x1) / 2, Z = (b.z0 + b.z1) / 2, y = b.h; if (w < 8 || d < 8) return; const n = Math.min(5, w * d / 90 | 0);
  for (let i = 0; i < n; i++) { const x = b.x0 + 3.4 + R() * (w - 6.8), z = b.z0 + 3.4 + R() * (d - 6.8), k = R(); if (b.keep?.(x, z)) continue; rec = { b, g: [], c: [], r: [x - 2, x + 2, z - 2, z + 2] }; stuff.push(rec);
    if (k < .42) { const a = 1.5 + R(), c = 1.2 + R() * .8, h = 1.1 + R() * .5; box('paint', x, y + h, z, a, h, c, [.42, .44, .46]); push('metal', new THREE.CylinderGeometry(c * .36, c * .36, .1, 18).translate(x, y + h + .05, z), .08); for (let q = 0; q < 5; q++) deco('metal', x, y + .3 + q * .16, z + c / 2 + .01, a * .8, .05, .03, .1); }
    else if (k < .6) { drum('metal', x, y, z, .28, 1.5, .5, true, 14); push('metal', new THREE.SphereGeometry(.42, 14, 8).scale(1, .7, 1).translate(x, y + 1.6, z), .55); }
    else if (k < .8) { flat.push([x - 1.7, x + 1.8, z - 1, z + 1, y]); for (let q = 0; q < 3; q++) deco('solar', x + q * 1.15 - 1.1, y + .75, z, 1.05, .05, 1.8, 1, { rx: .42 }); }
    else { drum('paint', x, y + .5, z, 1.1, 1.9, [.36, .38, .4]); push('metal', new THREE.ConeGeometry(1.2, .5, 20).translate(x, y + 2.65, z), .4); for (const [a, c] of [[.7, .7], [-.7, .7], [.7, -.7], [-.7, -.7]]) beam([x + a, y, z + c], [x + a, y + .5, z + c], .12); } }
  rec = { b, g: [], c: [], r: [b.x0 + .6, b.x0 + 1.8, b.z0 + .6, b.z0 + 1.8] }; stuff.push(rec);
  if (R() < .5) { const x = b.x0 + 1.2, z = b.z0 + 1.2, h = 4 + R() * 6; beam([x, y, z], [x, y + h, z], .09); beam([x - .6, y + h * .8, z], [x + .6, y + h * .8, z], .04); beam([x, y + h * .65, z - .5], [x, y + h * .65, z + .5], .04); deco('glow', x, y + h + .15, z, .14, .14, .14, RED); }
  rec = { b, g: [], c: [], r: null }; stuff.push(rec);
  if (R() < .4) { const z = b.z0 + 2 + R() * (d - 4); rec.r = [b.x0, b.x1, z - .3, z + .3]; flat.push([X - w / 2, X + w / 2, z - .25, z + .25, y]); push('metal', new THREE.CylinderGeometry(.16, .16, w - 2, 10).rotateZ(Math.PI / 2).translate(X, y + .24, z), .45); }
  rec = null;
}
// Platz für eine Feuertreppe? (keine Simse, Stege oder Nachbarn im Weg)
function stairFree(ax, s, e, q, h) {
  const o = {}; for (let u = -2.8; u <= 2.81; u += .7) for (const d of [.45, 1.2, 1.95, 2.5]) { const x = ax === 'x' ? e + s * d : q + u, z = ax === 'x' ? q + u : e + s * d; for (const c of near(x, z)) if (c.y1 > G0 + .3 && c.y0 < h + 1.9 && touch(c, x, z, .1, o)) return false; } for (let u = -2.8; u <= 2.81; u += .7) { const d = -1.3, x = ax === 'x' ? e + s * d : q + u, z = ax === 'x' ? q + u : e + s * d; for (const c of near(x, z)) if (c.y1 > h + .4 && c.y0 < h + 1.9 && touch(c, x, z, .36, o)) return false; } return true;
}
const P = (x, y, z, o) => Object.assign([x, y, z], o);
// Feuertreppe an einer Wand: (wx,wz) Mitte am Fuß, (nx,nz) zeigt nach außen
function fireStairs(wx, wz, nx, nz, y0, y1, flip = 1) {
  const tx = -nz * flip, tz = nx * flip, at = (u, d) => [wx + tx * u + nx * d, wz + tz * u + nz * d], sz = (a, b) => [Math.abs(tx) * a + Math.abs(nx) * b, Math.abs(tz) * a + Math.abs(nz) * b], n = Math.max(1, Math.ceil((y1 - y0) / 3.2)), F = (y1 - y0) / n, r = F / 8, lane = i => i % 2 ? 1.4 : .5, o = { tol: .3, walk: true, max: 8 }, pts = [P(...three(at(-2.4, .5), y0), o)];
  function three([x, z], y) { return [x, y, z]; }
  for (let i = 0; i < n; i++) {
    const e = i % 2 ? -1 : 1, d = lane(i), b = y0 + i * F, L = b + F;
    for (let k = 0; k < 8; k++) { const [x, z] = at(e * (-1.6 + (k + .5) * .4), d), [a, c] = sz(.42, .85); box('metal', x, b + r * (k + 1), z, a, .06, c, .3); }
    for (const q of [d - .43, d + .43]) { const A = at(-e * 1.6, q), B = at(e * 1.6, q); beam([A[0], b + .02, A[1]], [B[0], L - .1, B[1]], .08, 'metal', .2); }
    const [x, z] = at(e * 2.15, .95), [a, c] = sz(1.12, 1.78); box('metal', x, L, z, a, .08, c, .3);
    const oe = at(e * 2.68, .95), se = sz(.05, 1.78), oo = at(e * 2.15, 1.83), so = sz(1.12, .05); for (const h of [.5, 1]) { deco('metal', oe[0], L + h, oe[1], ...[se[0], .05, se[1]], .25); deco('metal', oo[0], L + h, oo[1], so[0], .05, so[1], .25); } solid(oe[0], oe[1], se[0] / 2, se[1] / 2, L, L + 1, true); solid(oo[0], oo[1], so[0] / 2, so[1] / 2, L, L + 1, true);
    if (i % 2) { const A = at(-e * 1.6, 1.86), B = at(e * 1.6, 1.86); beam([A[0], b + 1, A[1]], [B[0], L + 1, B[1]], .05, 'metal', .25); }
    const c1 = at(e * 2.66, 1.8); beam([c1[0], y0, c1[1]], [c1[0], L + 1, c1[1]], .09, 'metal', .22); deco('glow', ...three(at(e * 2.15, .06), L + 2.1), ...[sz(.5, .05)[0], .08, sz(.5, .05)[1]], AMB);
    pts.push(P(...three(at(e * 2.15, d), L), o), i < n - 1 ? P(...three(at(e * 2.15, lane(i + 1)), L), o) : P(...three(at(e * 2.15, -1.3), y1), { walk: true }));
  }
  const l = at(0, 1); light(l[0], l[1], [1, .55, .22], 4, .5); return pts;
}
// Leiter: Sprossen an (x,z), man klettert auf der Seite (nx,nz)
function ladder(x, z, nx, nz, y0, y1) {
  const tx = -nz, tz = nx; for (const w of [-.24, .24]) beam([x + tx * w, y0, z + tz * w], [x + tx * w, y1 + .95, z + tz * w], .06, 'paint', YEL); for (let y = y0 + .3; y < y1; y += .3) beam([x - tx * .24, y, z - tz * .24], [x + tx * .24, y, z + tz * .24], .035, 'metal', .5);
  ladders.push({ x, z, nx, nz, y0, y1 }); return [P(x + nx * .5, y0, z + nz * .5, { tol: .45, walk: true }), P(x - nx * .95, y1, z - nz * .95, { walk: true, max: (y1 - y0) / 2 + 5 })];
}
function deckX(x0, x1, z, y, w = 2.4, rail = true) { // Laufsteg entlang x
  box('metal', (x0 + x1) / 2, y, z, x1 - x0, .28, w, .26); quad('grate', (x0 + x1) / 2, y + .012, z, x1 - x0, w - .1); for (const s of [-1, 1]) { deco('glow', (x0 + x1) / 2, y - .08, z + s * (w / 2 + .02), x1 - x0, .06, .04, CY); if (rail) { box('glass', (x0 + x1) / 2, y + 1.05, z + s * w / 2, x1 - x0, 1, .05, 1); deco('metal', (x0 + x1) / 2, y + 1.1, z + s * w / 2, x1 - x0, .06, .08, .5); } }
}
function deckZ(z0, z1, x, y, w = 2.4, rail = true) {
  box('metal', x, y, (z0 + z1) / 2, w, .28, z1 - z0, .26); quad('grate', x, y + .012, (z0 + z1) / 2, w - .1, z1 - z0); for (const s of [-1, 1]) { deco('glow', x + s * (w / 2 + .02), y - .08, (z0 + z1) / 2, .04, .06, z1 - z0, CY); if (rail) { box('glass', x + s * w / 2, y + 1.05, (z0 + z1) / 2, .05, 1, z1 - z0, 1); deco('metal', x + s * w / 2, y + 1.1, (z0 + z1) / 2, .08, .06, z1 - z0, .5); } }
}
function lift(x, z, y0, y1, hx, hz, T) { // Aufzugplattform
  group = 'lift' + moving.length; deco('metal', 0, 0, 0, hx * 2, .22, hz * 2, .3); quad('grate', 0, .012, 0, hx * 2 - .1, hz * 2 - .1); for (const s of [-1, 1]) { deco('glow', 0, -.05, s * hz, hx * 2, .06, .05, CY); deco('glow', s * hx, -.05, 0, .05, .06, hz * 2, CY); }
  const m = new THREE.Group(); m.userData.parts = group; group = null; const col = { x, z, hx, hz, c: 1, s: 0, y0: y0 - .3, y1: y0, dx: 0, dy: 0, dz: 0 }; movers.push(col); moving.push({ m, col, A: [x, y0, z], B: [x, y1, z], T, ph: 0 }); return { mover: moving.length - 1 };
}
function shuttle(A, B, hx, hz, T, ph) { // fliegende Frachtplattform
  group = 'lift' + moving.length; deco('paint', 0, 0, 0, hx * 2, .3, hz * 2, [.5, .5, .52]); quad('grate', 0, .012, 0, hx * 2 - .3, hz * 2 - .3); for (const a of [-1, 1]) for (const b of [-1, 1]) { push('metal', new THREE.CylinderGeometry(.42, .3, .5, 16).translate(a * hx, -.2, b * hz), .15); push('glow', new THREE.CylinderGeometry(.27, .27, .04, 16).translate(a * hx, -.47, b * hz), CY); }
  const m = new THREE.Group(); m.userData.parts = group; group = null; const col = { x: A[0], z: A[2], hx, hz, c: 1, s: 0, y0: A[1] - .3, y1: A[1], dx: 0, dy: 0, dz: 0 }; movers.push(col); moving.push({ m, col, A, B, T, ph }); return { mover: moving.length - 1 };
}
function crane(x, z, y0, H, dx, dz, L, back = 12) { // Turmdrehkran, Ausleger begehbar
  const w = .95, C = [[-w, -w], [w, -w], [w, w], [-w, w]]; for (const [a, b] of C) beam([x + a, y0, z + b], [x + a, H, z + b], .2, 'paint', YEL);
  for (let y = y0, k = 0; y < H - 1; y += 2, k++) C.forEach(([a, b], i) => { const [c, d] = C[(i + 1) % 4], f = (k + i) % 2; beam([x + (f ? a : c), y, z + (f ? b : d)], [x + (f ? c : a), Math.min(H, y + 2), z + (f ? d : b)], .09, 'paint', YEL); beam([x + a, y, z + b], [x + c, y, z + d], .09, 'paint', YEL); });
  solid(x, z, w, w, y0 - 1, H, true); box('conc', x, y0 + .8, z, 4, 1.2, 4, .8); deco('metal', x, H, z, 2.2, .12, 2.2, .3);
  const px = -dz, pz = dx, at = (u, v, y) => [x + dx * u + px * v, y, z + dz * u + pz * v], seg = (u0, u1) => { for (let u = u0; u < u1 - .1; u += 8) { const e = Math.min(u1, u + 8), m = at((u + e) / 2, 0, 0); box('metal', m[0], H, m[2], Math.abs(dx) * (e - u) + Math.abs(px) * 1.3, .1, Math.abs(dz) * (e - u) + Math.abs(pz) * 1.3, .28); }
    for (const v of [-.72, .72]) { beam(at(u0, v, H), at(u1, v, H), .15, 'paint', YEL); for (let u = u0; u < u1 - .5; u += 2) { beam(at(u, v, H), at(u + 1, 0, H + 2.35), .07, 'paint', YEL); beam(at(u + 1, 0, H + 2.35), at(Math.min(u1, u + 2), v, H), .07, 'paint', YEL); } } beam(at(u0 + 1, 0, H + 2.35), at(u1 - 1, 0, H + 2.35), .13, 'paint', YEL); };
  seg(1, L); seg(-back, -1); for (const v of [-.6, .6]) beam(at(0, v, H), at(0, 0, H + 7), .16, 'paint', YEL); beam(at(0, 0, H + 7), at(L * .7, 0, H + 2.4), .06); beam(at(0, 0, H + 7), at(-back + 1, 0, H + 2.4), .06);
  { const c = at(-back + 1.6, 0, H - .2); deco('conc', c[0], c[1], c[2], 2.2, 2.6, 2.2, .7); const k = at(1.6, 1.9, H + 1.6); deco('paint', k[0], k[1], k[2], 1.7, 2.2, 1.7, [.55, .56, .58]); deco('glass', k[0], k[1] - .3, k[2], 1.76, 1.1, 1.76, 1); }
  const t = at(L * .55, 0, H - .1); for (const v of [-.2, .2]) beam([t[0] + v, H - 14, t[2]], [t[0] + v, H, t[2]], .035); deco('metal', t[0], H - 14, t[2], 3.2, .5, .5, .3); deco('glow', ...at(L, 0, H + 2.7), .22, .22, .22, RED); deco('glow', ...at(0, 0, H + 7.3), .25, .25, .25, RED);
  hooks.push([t[0], t[2], H - 15]); box('metal', ...swap(at(L + 1.3, 0, H)), 3, .14, 3, .28); function swap(a) { return a; } stamp(x - 1, x + 1, z - 1, z + 1, H * .5); return at;
}
function skeleton(x0, x1, z0, z1, n, fh = 3.3) { // Rohbau
  const X = (x0 + x1) / 2, Z = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0, nx = Math.round(w / 7), nz = Math.round(d / 7); for (let i = 1; i <= n; i++) box('conc', X, G0 + i * fh, Z, w, .32, d, .9);
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) { const x = x0 + .5 + i * (w - 1) / nx, z = z0 + .5 + j * (d - 1) / nz; box('conc', x, G0 + n * fh, z, .55, n * fh, .55, .8); if (R() < .6) for (const [a, b] of [[.15, .15], [-.15, -.15], [.15, -.15]]) beam([x + a, G0 + n * fh, z + b], [x + a, G0 + n * fh + 1.1, z + b], .03, 'metal', .2); }
  for (let i = 0; i < n; i++) if (R() < .75) { const x = x0 + 4 + R() * (w - 8); box('paint', x, G0 + i * fh + 1.3 + (i ? 0 : 0), z0 + 3 + R() * (d - 6), 1.2, 1.3, 1.2, [.5, .33, .12]); } for (let i = 1; i < n; i++) for (let u = x0 + 4; u < x1; u += 9) { deco('glow', u, G0 + i * fh - .36, Z, 1.4, .05, .1, WHT); }
  light(X, Z, [1, .9, .75], 12, .35); stamp(x0, x1, z0, z1, G0 + n * fh * .8); return G0 + n * fh;
}
const hooks = [];
const NAMES = { dach: 'Dachgarten', kran: 'Kran Nord', bahn: 'Magnetbahn', twin: 'Zwillingstürme', hafen: 'Hafenkran', meridian: 'Meridian-Turm' };
function beacon(id, x, y, z, route, start) { // Sendemast
  drum('metal', x, y, z, .55, .5, .2); drum('paint', x, y + .5, z, .34, .8, [.6, .62, .65]); push('glow', new THREE.TorusGeometry(.42, .035, 8, 28).rotateX(Math.PI / 2).translate(x, y + .9, z), AMB); beam([x, y + 1.3, z], [x, y + 3.2, z], .07); push('glow', new THREE.SphereGeometry(.09, 10, 8).translate(x, y + 3.25, z), RED);
  beacons.push({ id, name: NAMES[id], x, y, z, route, start, lit: false });
}
function sign(x, y, z, w, h, nx, nz, cell, k = 1) { // cell: Feld im Schilderbogen
  const g = new THREE.PlaneGeometry(w, h), u = g.attributes.uv, [a, b, c, d] = cell; for (let i = 0; i < 4; i++) u.setXY(i, a + u.getX(i) * c, b + u.getY(i) * d); g.rotateY(Math.atan2(nx, nz)); g.translate(x, y, z); push('sign', g, k);
}
export const VERT = i => [(i % 8) / 8, .5, 1 / 8, .5], HORI = i => [(i >> 2) % 2 * .5, (i % 4) / 8, .5, 1 / 8];

/* ---------- Besondere Orte ---------- */
export const spawn = { x: -26, z: 122 };
function sites() {
  let r, h;
  /* 1 Dachgarten: vier Häuser, Feuertreppe, Gassen, Vorsprünge */
  { const ha = 14.5, hb = 14.5, hc = 17, hd = 19.5, keep = () => true; house(-47, -28, 56, 75, ha, { style: 1, seed: .1, keep }); house(-24, -5, 56, 75, hb, { style: 2, seed: .4, keep }); house(-24, -5, 33, 52, hc, { style: 1, seed: .6, keep }); house(-47, -28, 33, 52, hd, { style: 3, seed: .3, keep });
    r = fireStairs(-28, 69, 1, 0, G0, ha, -1); box('conc', -14, hb + .5, 53.0, 3, .25, 2, .8); box('conc', -26.9, hc + .5, 42, 2.2, .25, 3, .8);
    r.push(P(-30, ha, 61), P(-22.4, hb, 61), P(-14, hb, 57.6), P(-14, hb + .5, 53.2), P(-14, hc, 50), P(-22.4, hc, 42), P(-26.6, hc + .5, 42), P(-30.5, hd, 42)); for (const [x, z] of [[-43, 36], [-43, 48], [-32, 36], [-32, 48]]) { box('conc', x, hd + .7, z, 3, .7, 3, .8); trees.push({ k: 'birke', x, y: hd + .5, z, s: .42 }); }
    light(-26, 54, [1, .5, .25], 8, .3); beacon('dach', -37.5, hd, 42, r, [-26, 82]); }

  /* 2 Baustelle mit Kran */
  { h = skeleton(-105, -82, -31, 8, 6); r = fireStairs(-82, -8, 1, 0, G0, h); deckX(-82, -71.4, -13.6, h, 1.6); const top = 44, at = crane(-70.5, -13.6, G0, top, 1, 0, 44); r.push(P(-83.5, h, -13.6)); const l = ladder(-71.6, -13.6, -1, 0, h, top); l[1][0] = -70.5; r.push(...l, P(-55, top, -13.6), P(-40, top, -13.6), P(-29, top, -13.6)); beacon('kran', -24.6, top, -13.6, r, [-78, -2]); for (let i = 0; i < 5; i++) box('paint', -76 + i * 2.6, G0 + 1 + (i % 2) * .5, 5, 2, 1 + (i % 2) * .5, 1.4, [[.45, .22, .08], [.35, .36, .38]][i % 2]); }
  /* 3 Magnetbahn über der Allee */
  { const T = SL + 10, X = -118; for (let z = -218; z < 218; z += 20) { box('conc', X, T - .9, z, 1.5, T - .9 - SL, 2.2, .85); deco('conc', X, T - .3, z, 7, .9, 1.6, .85); box('conc', X - 2, T, z + 10, 1.7, .9, 20, .9); box('metal', X + 2, T, z + 10, 1.8, .16, 20, .3); quad('grate', X + 2, T + .012, z + 10, 1.7, 20); deco('glow', X - 1.1, T - .4, z + 10, .05, .08, 20, CY); deco('metal', X + 2.9, T + 1, z + 10, .06, .06, 20, .5); for (let q = 0; q < 20; q += 4) beam([X + 2.9, T, z + q], [X + 2.9, T + 1, z + q], .05); }
    for (const z of [50, -150]) { box('conc', X + 5.75, T, z, 5.5, .5, 26, .9); for (const q of [-11, 0, 11]) { box('conc', X + 7.6, T - .5, z + q, .7, T - .5 - SL, .7, .85); beam([X + 8, T, z + q], [X + 8, T + 4.2, z + q], .22, 'metal', .3); beam([X + 8, T + 4.2, z + q], [X + 3.4, T + 4.7, z + q], .18, 'metal', .3); } box('metal', X + 5.9, T + 4.7, z, 5.4, .22, 27, .28); for (const q of [-8, 0, 8]) deco('glow', X + 5.9, T + 4.44, z + q, 3.4, .05, .14, WHT); sign(X + 8.55, T + 3.3, z, 10, 1.2, 1, 0, HORI(4)); sign(X + 8.45, T + 3.3, z, 10, 1.2, -1, 0, HORI(4)); light(X + 7, z, [.8, .9, 1], 10, .35); }
    box('conc', X + 9.6, G0, 51.2, 2.2, .2, 3.6, .9); r = fireStairs(X + 8.5, 50, 1, 0, G0, T, -1); for (let z = 40; z > -140; z -= 20) r.push(P(X + 2, T, z, { walk: true })); r.push(P(X + 2.2, T, -143, { walk: true })); r.push(P(X + 5, T, -152, { walk: true })); const l = ladder(X + 7.4, -161.5, 0, -1, T, T + 4.7); deco('metal', X + 7, T, -163.6, 3, .2, 1.3, .3); box('metal', X + 6.2, T, -164.2, 4.6, .2, 2.6, .3); r.push(P(X + 5.2, T, -164.2, { walk: true }), ...l); beacon('bahn', X + 6, T + 4.7, -150, r, [-106.4, 52]);
    for (let q = 0; q < 3; q++) { group = 'lift' + moving.length; const S = new THREE.Shape(); S.moveTo(-1.35, 0); S.lineTo(1.35, 0); S.quadraticCurveTo(1.55, 1.2, 1.15, 2.5); S.quadraticCurveTo(0, 3.0, -1.15, 2.5); S.quadraticCurveTo(-1.55, 1.2, -1.35, 0); push('car', new THREE.ExtrudeGeometry(S, { depth: 11.4, bevelEnabled: false, curveSegments: 8 }).translate(0, -2.85, -5.7), [.62, .65, .7]); for (const s of [-1, 1]) { deco('black', s * 1.42, -.72, 0, .1, .95, 10.6); deco('glow', s * 1.44, -1.9, 0, .05, .07, 11, CY); for (let w = -4; w <= 4; w += 2) deco('glow', s * 1.4, -.9, w, .12, .55, 1.3, [.9, .72, .45]); } deco('glow', 0, -2.1, 5.75, 1.7, .16, .06, q === 2 ? WHT : RED); deco('glow', 0, -2.1, -5.75, 1.7, .16, .06, q ? RED : WHT);
      const m = new THREE.Group(); m.userData.parts = group; group = null; const col = { x: X - 2, z: 0, hx: 1.4, hz: 5.8, c: 1, s: 0, y0: 0, y1: 0, dx: 0, dy: 0, dz: 0 }; movers.push(col); moving.push({ m, col, th: 2.85, A: [X - 2, T + 2.95, 190 - q * 12], B: [X - 2, T + 2.95, -166 - q * 12], T: 76, ph: 0 }); } }
  /* 4 Zwillingstürme mit Außenaufzug und Himmelssteg */
  { const y = 46, H = 62; house(145, 161, 42, 63, H, { style: 0, seed: .3, keep: () => 0 }); house(167, 183, 42, 63, H, { style: 0, seed: .8 }); r = [P(150, G0, 70.6)]; r.push(lift(150, 66.9, G0 + .15, y, 1.5, 1.5, 26)); box('conc', 153, y, 64.2, 16, .35, 2.4, .9); box('conc', 175, y, 64.2, 16, .35, 2.4, .9); box('metal', 164, y, 64.2, 7, .16, .7, .4); for (const s of [-.38, .38]) deco('glow', 164, y - .03, 64.2 + s, 7, .06, .05, CY); for (const x of [148.3, 151.7]) beam([x, G0, 65.5], [x, y + 3, 65.5], .16, 'metal', .3);
    r.push(P(153, y, 64.2), P(159.6, y, 64.2, { walk: true }), P(168.5, y, 64.2, { walk: true }), P(173, y, 64.4)); const l = ladder(175, 63.12, 0, 1, y, H); r.push(P(175, y, 64.6, { walk: true, tol: .4 }), ...l); beacon('twin', 175, H, 52, r, [150, 74]); light(150, 67, [.4, .9, 1], 7, .8); house(145, 183, 33, 38, 9, { style: 1, seed: .55 }); }
  /* 5 Hafen: Container und Portalkran über dem Kanal */
  { const col = [[.42, .07, .05], [.05, .16, .30], [.45, .26, .05], [.08, .26, .20], [.38, .38, .40]], CT = [], ct = (x, z, l, k) => { if (l === 1 && z !== -60) { CT.push([x, z, k]); return; } const y = G0 + l * 2.6; box('paint', x, y, z, 2.44, 2.56, 6.1, col[k % 5]); for (let q = -2.7; q < 2.8; q += .45) for (const s of [-1, 1]) deco('paint', x + s * 1.23, y - .12, z + q, .05, 2.3, .2, col[k % 5].map(v => v * .8)); };
    r = []; for (let i = 0; i < 4; i++) for (let l = 1; l <= i + 1; l++) ct(18 + i * 2.6, -60, l, i + l * 2); for (let i = 0; i < 4; i++) r.push(P(18 + i * 2.6, G0 + (i + 1) * 2.6, -60)); for (let i = 0; i < 26; i++) { const x = 16 + (i % 6) * 5.4, z = -92 + Math.floor(i / 6) * 7.2; if (z > -66 && x < 36) continue; const n = 1 + (R() * 3 | 0); for (let l = 1; l <= n; l++) ct(x, z, l, R() * 5 | 0); }
    for (const [x, z, k] of CT) { const s = [1, -1].find(s => x + s * 3.4 > 11 && x + s * 3.4 < 47.5 && !CT.some(q => q[0] !== x && Math.abs(q[0] - x - s * 2.6) < 2.4 && Math.abs(q[1] - z) < 4.4) && !(Math.abs(z + 60) < 4.6 && x + s * 1.3 < 28 + 1.3 && x + s * 3.4 > 15) && ![-65, -55].some(q => Math.abs(q - z) < 2.6 && Math.abs(33 - x - s * 2) < 1.8)); if (s) cargo(x, G0, z, 'x', s, col[k % 5]); else { box('paint', x, G0 + 2.6, z, 2.44, 2.56, 6.1, col[k % 5]); for (let q = -2.7; q < 2.8; q += .45) for (const e of [-1, 1]) deco('paint', x + e * 1.23, G0 + 2.48, z + q, .05, 2.3, .2, col[k % 5].map(v => v * .8)); } }
    const y = 26, cz = -60; for (const x of [33, 92]) for (const z of [cz - 5, cz + 5]) { box('paint', x, y - .4, z, 1.1, y - G0 - .4, 1.1, [.10, .28, .42]); solid(x, z, .55, .55, G0, y); } for (const x of [33, 92]) { deco('paint', x, y - .3, cz, 1.1, 1.3, 11, [.10, .28, .42]); beam([x, G0 + 1, cz - 5], [x, y - 2, cz + 5], .35, 'paint', [.10, .28, .42]); } for (let x = 28; x < 98; x += 10) { box('metal', x + 5, y, cz, 10, .5, 1.5, .28); for (const s of [-1.1, 1.1]) deco('paint', x + 5, y, cz + s, 10, 1.5, .5, [.10, .28, .42]); } for (let x = 30; x < 98; x += 6) deco('glow', x, y - .1, cz + 1.38, 1, .1, .06, AMB);
    box('metal', 29.4, G0 + 10.4, -60, 3.4, .2, 3, .3); const l = ladder(28, -60, -1, 0, G0 + 10.4, y); l[0][0] = 27.4; box('metal', 27.2, G0 + 10.4, -60, 1.8, .2, 2.4, .3); r.push(...l, P(45, y, cz, { walk: true }), P(60, y, cz, { walk: true })); box('metal', 67, y, cz, 5, .3, 5, .3); for (const s of [-1, 1]) beam([67 + s, y - 12, cz], [67 + s, y, cz], .05); deco('paint', 67, y - 12, cz, 2.44, 2.56, 6.1, col[2]); beacon('hafen', 67, y, cz + 1.4, r, [15, -53]); light(24, -62, [1, .75, .45], 12, .5); }
  /* 6 Meridian-Turm */
  { const X = -26, Z = -71, h1 = 12.6, h2 = 58, h3 = 90, h4 = 112, k = { keep: () => true, part: true }; house(-47, -5, -93, -49, h1, { style: 0, seed: .3, keep: () => true }); house(X - 13, X + 13, Z - 13, Z + 13, h2, { y0: h1, style: 0, seed: .3, ...k }); house(X - 9, X + 9, Z - 9, Z + 9, h3, { y0: h2, style: 3, seed: .3, ...k }); house(X - 6, X + 6, Z - 6, Z + 6, h4, { y0: h3, style: 0, seed: .3, ...k });
    r = fireStairs(-35, -49, 0, 1, G0, h1); r.push(P(X, h1, -52.5)); r.push(lift(X, Z + 14.75, h1 + .1, h2, 1.6, 1.6, 30)); r.push(P(X + 3, h2, Z + 11)); r.push(P(X + 11, h2, Z + 11)); const l = ladder(X + 9.12, Z, 1, 0, h2, h2 + 16); l[1][0] = X + 10.6; ladders.pop(); r.push(P(X + 11, h2, Z + 3)); r.push(lift(X + 10.75, Z, h2 + .1, h3, 1.6, 1.6, 22)); r.push(P(X + 7.4, h3, Z + 2)); r.push(...ladder(X + 6.12, Z + 2, 1, 0, h3, h4)); beacon('meridian', X, h4, Z, r, [-39, -45]);
    drum('metal', X, h4 + .0, Z - 3.5, .5, 1, .3); beam([X, h4, Z - 3.5], [X, h4 + 26, Z - 3.5], .32, 'metal', .5); for (let q = 0; q < 5; q++) push('glow', new THREE.TorusGeometry(1.5 - q * .22, .05, 6, 32).rotateX(Math.PI / 2).translate(X, h4 + 6 + q * 4, Z - 3.5), CY); for (const y of [h2, h3, h4]) { const s = y === h2 ? 13 : y === h3 ? 9 : 6; for (const [a, b, c, d] of [[0, s + .1, s * 2, .1], [0, -s - .1, s * 2, .1], [s + .1, 0, .1, s * 2], [-s - .1, 0, .1, s * 2]]) deco('glow', X + a, y - .5, Z + b, c, .25, d, [2.6, 1.9, 1.1]); } }
}

/* ---------- Gewöhnliche Blöcke ---------- */
const special = new Set(['3,5', '3,4', '2,3', '6,1', '1,5', '6,4', '4,2', '3,2']);
function lots(x0, x1, z0, z1, out, gapd = true) {
  const w = x1 - x0, d = z1 - z0, m = Math.max(w, d); if (m < 14.5 || (m < 18 && R() < .35)) { out.push([x0, x1, z0, z1]); return; }
  const k = R(), g = k < .22 ? 0 : k < .78 ? 3 : 4, t = .42 + R() * .16; if (w > d) { const c = Math.round(x0 + w * t); lots(x0, c - g / 2, z0, z1, out); lots(c + g / 2, x1, z0, z1, out); } else { const c = Math.round(z0 + d * t); lots(x0, x1, z0, c - g / 2, out); lots(x0, x1, c + g / 2, z1, out); }
}
const CORR = [[-85, -18, -17.5, -9.5], [174, 184, -142, -84], [-142, -132, 82, 140], [84, 102, -70, -50]]; // Schwenkbereiche der Kräne bleiben frei von Türmen
const first = [];
function blocks() {
  for (let i = 0; i < BX.length; i++) for (let j = 0; j < BZ.length; j++) {
    if (special.has(i + ',' + j)) continue; const [a, b] = BX[i], [c, d] = BZ[j], L = [], cx = (a + b) / 2, cz = (c + d) / 2, core = Math.exp(-(cx * cx + (cz + 40) ** 2) / 22000), base = 10 + 9 * clamp(fbm(cx * .013 + 3, cz * .013, 3) + .5, 0, 1) + 4 * core; lots(a + 3, b - 3, c + 3, d - 3, L); const H = [];
    for (const [x0, x1, z0, z1] of L) { const w = x1 - x0, e = z1 - z0; let h = G0 + base + [-2.5, 0, 0, 2.5, 5][R() * 5 | 0]; const tower = Math.min(w, e) > 8.4 && Math.max(w, e) > 10.5 && !CORR.some(q => x0 < q[1] && x1 > q[0] && z0 < q[3] && z1 > q[2]) && R() < .10 + .34 * core; if (x0 < 100 && x1 > 86 && z0 < -52 && z1 > -68) h = Math.min(h, 18); const o = house(x0, x1, z0, z1, h); o.bk = i + ',' + j; H.push(o); if (tower) { const s = Math.min(w, e) > 12 ? 1.8 + R() * 1.2 : .8 + R() * .5, t = h + 24 + R() * 38 + core * 45; const q = house(x0 + s, x1 - s, z0 + s, z1 - s, t, { y0: h, part: true, defer: true, style: R() < .65 ? 0 : 3, seed: o.seed }); o.tower = t; q.base = o; first.push(q); if (R() < .6) q.mast = t + 10 + R() * 18; } }
    connect(H);
  }
}
// Dächer eines Blocks verbinden und mindestens einen Aufstieg von der Straße schaffen
function connect(H) {
  const id = H.map((_, i) => i), find = i => id[i] === i ? i : (id[i] = find(id[i]));
  for (let i = 0; i < H.length; i++) for (let j = 0; j < H.length; j++) { if (i === j) continue; const A = H[i], B = H[j]; if (A.h > B.h) continue; // A niedriger, B höher
    for (const ax of ['x', 'z']) { const oz = ax === 'x' ? 'z' : 'x', lo = Math.max(A[oz + 0], B[oz + 0]), hi = Math.min(A[oz + 1], B[oz + 1]); if (hi - lo < 5) continue; const g1 = B[ax + 0] - A[ax + 1], g2 = A[ax + 0] - B[ax + 1], gap = Math.max(g1, g2); if (gap < -.1 || gap > 4.6) continue; const dh = B.h - A.h, m = lo + (hi - lo) * (.35 + .3 * R()), s = g1 > g2 ? -1 : 1, edge = s < 0 ? B[ax + 0] : B[ax + 1];
      if (gap > 1 && dh > .5 && dh < 5.2) { const y = A.h + .5, c = edge + s * 1; if (ax === 'x') box('conc', c, y, m, 2, .25, 3, .8); else box('conc', m, y, c, 3, .25, 2, .8); if (dh > 3.2) { const q = edge + s * .12; if (ax === 'x') ladder(q, m, s, 0, y, B.h); else ladder(m, q, 0, s, y, B.h); } }
      else if (gap < 1 && dh > 3) { const q = edge + s * .12; if (ax === 'x') ladder(q, m, s, 0, A.h, B.h); else ladder(m, q, 0, s, A.h, B.h); }
      else if (gap > 1 && dh < .5 && R() < .5) { const c = edge + s * gap / 2; if (ax === 'x') deckX(c - gap / 2 - .4, c + gap / 2 + .4, m, A.h + .1, 1.4, false); else deckZ(c - gap / 2 - .4, c + gap / 2 + .4, m, A.h + .1, 1.4, false); }
      else if (dh > 5.2) continue; id[find(i)] = find(j); break; } }
  const comps = {}; H.forEach((b, i) => (comps[find(i)] ??= []).push(b));
  for (const c of Object.values(comps)) { let n = 0; for (const b of c.sort((p, q) => p.h - q.h)) { if (n >= (c.length > 3 ? 2 : 1)) break; const w = [];
      for (const o of H) if (o !== b) { for (const [ax, s] of [['x', 1], ['x', -1], ['z', 1], ['z', -1]]) { const oz = ax === 'x' ? 'z' : 'x', e = s > 0 ? b[ax + 1] : b[ax + 0], g = s > 0 ? o[ax + 0] - e : e - o[ax + 1]; if (g > 3.5 && g < 5 && Math.min(b[oz + 1], o[oz + 1]) - Math.max(b[oz + 0], o[oz + 0]) > 9) w.push([ax, s, e, (Math.max(b[oz + 0], o[oz + 0]) + Math.min(b[oz + 1], o[oz + 1])) / 2]); } }
      // sonst an der Straßenseite
      if (!w.length) w.push(R() < .5 ? ['z', 1, b.z1, (b.x0 + b.x1) / 2] : ['x', 1, b.x1, (b.z0 + b.z1) / 2]);
      const pick = R() * w.length | 0; w.push(['z', 1, b.z1, (b.x0 + b.x1) / 2], ['x', 1, b.x1, (b.z0 + b.z1) / 2], ['z', -1, b.z0, (b.x0 + b.x1) / 2], ['x', -1, b.x0, (b.z0 + b.z1) / 2]); let sel = null; for (let k = 0; k < w.length && !sel; k++) { const [ax, s, e, m] = w[(pick + k) % w.length], oz = ax === 'x' ? 'z' : 'x'; for (const o of [0, 1.5, -1.5, 3, -3, 4.5, -4.5, 6.5, -6.5]) { const q = m + o; if (q - 3 < b[oz + 0] || q + 3 > b[oz + 1]) continue; if (stairFree(ax, s, e, q, b.h)) { sel = [ax, s, e, q]; break; } } } if (!sel) continue; const [ax, s, e, q] = sel; const pts = ax === 'x' ? fireStairs(e, q, s, 0, G0, b.h) : fireStairs(q, e, 0, s, G0, b.h); b.st = [ax, s, e, q]; stairs.push(pts); n++; } }
  for (const b of H) { if (!b.tower) roofExit(b); b.keep = b.tower ? () => true : (x, z) => (b.st && Math.abs((b.st[0] === 'x' ? z : x) - b.st[3]) < 4 && Math.abs((b.st[0] === 'x' ? x : z) - b.st[2]) < 5) || (b.hut && inR(b.hut, x, z, 1.7)); roofStuff(b); if (b.style === 2) { b.free = (x, z) => !b.st || Math.hypot(b.st[0] === 'x' ? x - b.st[2] : z - b.st[2], b.st[0] === 'x' ? z - b.st[3] : x - b.st[3]) > 6; const alley = (x, z) => H.every(o => o === b || x < o.x0 - 2.8 || x > o.x1 + 2.8 || z < o.z0 - 2.8 || z > o.z1 + 2.8), f = b.free; b.free = (x, z) => f(x, z) && alley(x, z); balconies(b); } }
}
// Stege über die Straßen zwischen Nachbarblöcken
function skyways() {
  const used = new Set(); let n = 0; const L = houses.filter(b => b.bk && !b.tower);
  for (const A of L) for (const B of L) { if (n > 38 || A.bk === B.bk || used.has(A) || used.has(B)) continue; const lo = Math.min(A.h, B.h), dh = Math.abs(A.h - B.h); if (dh > 12) continue; for (const ax of ['x', 'z']) { const oz = ax === 'x' ? 'z' : 'x', g = B[ax + 0] - A[ax + 1], a = Math.max(A[oz + 0], B[oz + 0]), b = Math.min(A[oz + 1], B[oz + 1]); if (g < 12 || g > 27 || b - a < 8) continue; const e0 = A[ax + 1], e1 = B[ax + 0]; if (ax === 'x' && e0 < -112 && e1 > -112 && lo < 19) continue;
      const m = (a + b) / 2 + (R() - .5) * (b - a - 7), hi = A.h > B.h ? A : B, cross = houses.some(o => o !== A && o !== B && o[ax + 0] < e1 && o[ax + 1] > e0 && o[oz + 0] < m + 1.6 && o[oz + 1] > m - 1.6 && o.h > lo - 3), clear = o => !o.st || o.st[0] !== ax || Math.abs(o.st[3] - m) > 5 || (o === A ? o.st[1] < 0 : o.st[1] > 0); if (cross || !clear(A) || !clear(B)) continue; const spot = (c, h) => { const X = ax === 'x' ? c : m, Z = ax === 'x' ? m : c; return near(X, Z).every(q => q.y1 < h + .3 || q.y0 > h + 1.9 || !touch(q, X, Z, .75, {})); }; if (![1.4, 2.2].every(k => spot(e0 - k, A.h) && spot(e1 + k, B.h))) continue; const y = lo + .1, s0 = A === hi && dh > .4 ? 0 : -.5, s1 = B === hi && dh > .4 ? 0 : .5; if (ax === 'x') deckX(e0 + s0, e1 + s1, m, y); else deckZ(e0 + s0, e1 + s1, m, y); const up = dh > .4 && dh < 2.6 ? 0 : dh > .4; let l = null; if (up) { const s = hi === A ? 1 : -1, q = (hi === A ? e0 : e1) + s * .12; l = ax === 'x' ? ladder(q, m, s, 0, y, hi.h) : ladder(m, q, 0, s, y, hi.h); }
      const pt = (c, y) => ax === 'x' ? P(c, y, m, {}) : P(m, y, c, {}); let t = lo === A.h ? [pt(e0 - 1.5, A.h), pt(e0 + 2, y), pt(e1 - 1.6, y)] : [pt(e1 + 1.5, B.h), pt(e1 - 2, y), pt(e0 + 1.6, y)]; t.push(...(l || [pt(hi === A ? e0 - 1.5 : e1 + 1.5, hi.h)])); decks.push(t); used.add(A).add(B); n++; break; } }
}

/* ---------- Straßenraum ---------- */
function streets() {
  const E2 = EDGE, W = (x0, x1, z0, z1, y, k) => quad('ground', (x0 + x1) / 2, y, (z0 + z1) / 2, x1 - x0, z1 - z0, k);
  for (let z = -E2; z < E2; z += 58) { W(-E2, -88, z, z + 58, SL, 0); W(-88, CANAL[0], z, z + 58, SL, 0); W(CANAL[1], E2, z, z + 58, SL, 0); }
  const kerb = (x0, x1, z0, z1) => { W(x0, x1, z0, z1, G0, .5); for (const [x, z, a, b] of [[(x0 + x1) / 2, z0, x1 - x0, .24], [(x0 + x1) / 2, z1, x1 - x0, .24], [x0, (z0 + z1) / 2, .24, z1 - z0], [x1, (z0 + z1) / 2, .24, z1 - z0]]) deco('conc', x, G0 + .012, z, a, .3, b, 1.05); };
  for (const [a, b] of BX) for (const [c, d] of BZ) kerb(a, b, c, d); for (const [a, b] of [[48, 56], [78, 86]]) kerb(a, b, -E2, E2);
  // Kaimauern
  for (const [x, s] of [[CANAL[0] - .3, 1], [CANAL[1] + .3, -1]]) { box('conc', x, G0 + .02, 0, .6, 9, E2 * 2, .7); for (let z = -E2 + 4; z < E2; z += 8) { drum('metal', x - s * .6, G0, z, .16, .55, .2, false, 10); } deco('glow', x + s * .33, G0 - .5, 0, .04, .07, E2 * 2, CY); }
  box('conc', 0, SL + .5, E2 - .3, E2 * 2, 9, .6, .7); box('conc', 0, SL + .5, -E2 + .3, E2 * 2, 9, .6, .7); box('conc', E2 - .3, SL + .5, 0, .6, 9, E2 * 2, .7); box('conc', -E2 + .3, SL + .5, 0, .6, 9, E2 * 2, .7);
  const gz = BZ.slice(1).map((b, i) => [BZ[i][1], b[0]]), gx = BX.slice(1).map((b, i) => [BX[i][1], b[0]]).filter(g => g[1] - g[0] < 30);
  for (const [a, b] of gz) { const m = (a + b) / 2, w = Math.min(12, b - a); box('conc', 67, G0 + .01, m, 23, .8, w, .9); for (const s of [-1, 1]) { box('conc', 67, G0 + .9, m + s * (w / 2 - .15), 23, .9, .3, .85); deco('glow', 67, G0 + .5, m + s * (w / 2 - .32), 22, .06, .05, AMB); } }
  // Markierungen und Zebrastreifen
  const pm = [.62, .62, .60]; for (const [a, b] of gx) { const m = (a + b) / 2; for (const [c, d] of BZ) { for (let z = c + 5; z < d - 5; z += 7) quad('mark', m, SL + .012, z, .16, 3, pm); for (let x = a + 1; x < b - .5; x += 1.3) for (const z of [c + 1.8, d - 1.8]) quad('mark', x, SL + .012, z, .6, 3, pm); } }
  for (const [a, b] of gz) { const m = (a + b) / 2; for (const [c, d] of BX) { for (let x = c + 5; x < d - 5; x += 7) quad('mark', x, SL + .012, m, 3, .16, pm); for (let z = a + 1; z < b - .5; z += 1.3) for (const x of [c + 1.8, d - 1.8]) quad('mark', x, SL + .012, z, 3, .6, pm); } }
  // Laternen, Bäume, Fahrzeuge, Schilder
  BX.forEach(([a, b], i) => BZ.forEach(([c, d], j) => {
    const lamp = (x, z, nx, nz) => { beam([x, G0, z], [x, G0 + 6.2, z], .13, 'metal', .2); addCyl(x, z, .1, G0, G0 + 6.2); beam([x, G0 + 6.2, z], [x + nx * 1.7, G0 + 6.5, z + nz * 1.7], .1, 'metal', .2); deco('glow', x + nx * 1.3, G0 + 6.36, z + nz * 1.3, .2 + Math.abs(nx) * .9, .05, .2 + Math.abs(nz) * .9, [3.2, 2.7, 2.1]); light(x + nx * 1.5, z + nz * 1.5, [1, .80, .55], 7.5, .75); };
    for (let z = c + 8; z < d - 4; z += 19) { lamp(a + .7, z, -1, 0); lamp(b - .7, z + 9 < d - 3 ? z + 9 : z, 1, 0); } for (let x = a + 9; x < b - 6; x += 21) { lamp(x, c + .7, 0, -1); lamp(x, d - .7, 0, 1); }
    const tree = (x, z) => { if (R() < .45) return; box('conc', x, G0 + .42, z, 1.5, .42, 1.5, .7); trees.push({ k: (i + j) % 2 ? 'birke' : 'eiche', x, y: G0 + .3, z, s: (i + j) % 2 ? .5 + R() * .12 : .42 + R() * .1 }); }; if (i !== 2 && i !== 1 && !(i === 4 && j === 2)) for (let z = c + 13; z < d - 6; z += 19) tree(b - 1.0, z); if (j % 2) for (let x = a + 16; x < b - 6; x += 21) tree(x, d - 1.0);
    const car = (x, z, yaw) => { if (R() < .52) return; const q = { x, z, y: SL, yaw, k: R() }; cars.push(q); q.col = addCollider({ x, z, hx: .95, hz: 2.25, c: Math.cos(yaw), s: Math.sin(yaw), y0: SL, y1: SL + 1.02, wood: true }); }; if (i < 7 && i !== 1 && i !== 2) for (let z = c + 8; z < d - 7; z += 6.2) car(b + 1.35, z, 0); for (let x = a + 8; x < b - 7; x += 6.2) if (j < 6) car(x, d + 1.35, Math.PI / 2);
  }));
  // Neonschilder an den Häusern
  for (const b of houses) { if (!b.bk) continue; const c = NEON[Math.floor(b.seed * 4)]; const put = (x, z, nx, nz) => { if (R() < .45 || b.style === 0 && R() < .5) return; const h = 5 + R() * 4, w = h / 4, y = G0 + 5.2 + h / 2 + R() * Math.max(0, b.h - G0 - h - 7), k = R() * 8 | 0, X = x + nx * (w / 2 + .35), Z = z + nz * (w / 2 + .35); deco('black', X, y + h / 2 + .1, Z, nx ? w + .2 : .16, h + .2, nz ? w + .2 : .16); for (const s of [-1, 1]) sign(X + (nx ? 0 : s * .09), y, Z + (nz ? 0 : s * .09), w, h, nx ? 0 : s, nz ? 0 : s, VERT(k), 1); light(X, Z, c, 7, y < 16 ? .55 : .25); };
    const f = (ax, s) => { const e = s > 0 ? b[ax + 1] : b[ax + 0]; return (ax === 'x' ? BX : BZ).some(q => Math.abs((s > 0 ? q[1] - 3 : q[0] + 3) - e) < .2); };
    if (f('x', 1)) put(b.x1, b.z0 + 2.2, 1, 0); if (f('x', -1)) put(b.x0, b.z1 - 2.2, -1, 0); if (f('z', 1)) put(b.x0 + 2.2, b.z1, 0, 1); if (f('z', -1)) put(b.x1 - 2.2, b.z0, 0, -1);
    const hs = (ax, s) => { if (!f(ax, s) || R() < .3) return; const e = (s > 0 ? b[ax + 1] : b[ax + 0]) + s * .34, m = ax === 'x' ? (b.z0 + b.z1) / 2 : (b.x0 + b.x1) / 2, k = R() * 8 | 0; ax === 'x' ? sign(e, G0 + 4.9, m, 5.4, 1.35, s, 0, HORI(k)) : sign(m, G0 + 4.9, e, 5.4, 1.35, 0, s, HORI(k)); }; hs('x', 1); hs('x', -1); hs('z', 1); hs('z', -1); }
}
function plaza() { // Startplatz mit Brunnen, Bäumen und Hologramm
  const [a, b] = BX[3], [c, d] = BZ[5]; for (const [x, z] of [[-42, 100], [-42, 130], [-10, 100], [-10, 130], [-42, 115], [-10, 115]]) { box('conc', x, G0 + .55, z, 5, .55, 5, .9); quad('soil', x, G0 + .56, z, 4.5, 4.5); trees.push({ k: 'eiche', x, y: G0 + .4, z, s: .62 }); deco('glow', x, G0 + .2, z + 2.53, 4.6, .05, .04, AMB); }
  drum('conc', -26, G0, 107, 4.2, .5, .9, true, 40); push('glow', new THREE.TorusGeometry(4.25, .04, 6, 48).rotateX(Math.PI / 2).translate(-26, G0 + .3, 107), CY); drum('metal', -26, G0 + .5, 107, .9, .35, .2, true, 24); light(-26, 107, [.35, .9, 1], 9, 1); for (const x of [-34, -18]) for (const z of [112, 126]) { box('conc', x, G0 + .48, z, 2.4, .48, .6, .95); }
}
function skyline() { // Hochhäuser am anderen Ufer
  for (let i = 0; i < 210; i++) { const a = R() * 6.283, d = 520 + R() * 620, x = Math.cos(a) * d, z = Math.sin(a) * d, w = 22 + R() * 34, e = 22 + R() * 34, h = 30 + 170 * R() ** 2.2 + 70 * clamp(fbm(Math.cos(a) * 2, Math.sin(a) * 2, 2) + .3, 0, 1), s = R(), st = R() < .6 ? 0 : 3; group = 'fern' + (a / 1.0472 | 0); wall(x - w / 2, z + e / 2, x + w / 2, z + e / 2, -2, h, s, st, false); wall(x + w / 2, z + e / 2, x + w / 2, z - e / 2, -2, h, s, st, false); wall(x + w / 2, z - e / 2, x - w / 2, z - e / 2, -2, h, s, st, false); wall(x - w / 2, z - e / 2, x - w / 2, z + e / 2, -2, h, s, st, false); quad('roof', x, h, z, w, e, .6); if (h > 130) deco('glow', x, h + 9, z, 1.2, 1.2, 1.2, RED); }
  for (let i = 0; i < 6; i++) { const a = i * 1.0472; group = 'fern' + i; push('conc', new THREE.RingGeometry(505, 1200, 10, 1, a, 1.0472).rotateX(-Math.PI / 2).translate(0, 1.2, 0), .25); } group = null;
}
// Datenkerne hoch in schmalen Gassen: nur mit Wandsprüngen erreichbar
export const shafts = [];
function alleyCores() {
  const L = houses.filter(b => b.bk); for (const A of L) for (const B of L) { if (A.bk !== B.bk || A === B) continue; for (const ax of ['x', 'z']) { const oz = ax === 'x' ? 'z' : 'x', g = B[ax + 0] - A[ax + 1], lo = Math.max(A[oz + 0], B[oz + 0]), hi = Math.min(A[oz + 1], B[oz + 1]); if (g < 2.5 || g > 3.5 || hi - lo < 7) continue; const c = A[ax + 1] + g / 2, m = lo + (hi - lo) * .5, X = ax === 'x' ? c : m, Z = ax === 'x' ? m : c, o = {}; let ok = true; for (const d of [-1, 0, 1]) for (const q of near(ax === 'x' ? X : X + d, ax === 'x' ? Z + d : Z)) if (q !== A.sol && q !== B.sol && q.y1 > G0 + .3 && q.y0 < 14 && touch(q, ax === 'x' ? X : X + d, ax === 'x' ? Z + d : Z, 1.2, o)) ok = false; if (ok) shafts.push({ x: X, z: Z, ax, g, h: Math.min(A.h, B.h) }); } }
  shafts.forEach((s, i) => { if (i % 5 === 0) shards.push([s.x, G0 + 7.5, s.z]); });
}
// Begehbarer Container mit Rolltor auf der langen Seite (Richtung ax, Vorzeichen s)
export const containers = [];
function cargo(x, y, z, ax, s, c) {
  const B = (mat, u, w, y1, du, h, dw, col, solid = true) => ax === 'x' ? box(mat, x + s * u, y + y1, z + w, du, h, dw, col, { solid, metal: true }) : box(mat, x + w, y + y1, z + s * u, dw, h, du, col, { solid, metal: true }), d = c.map(v => v * .8);
  B('paint', 0, 0, .12, 2.4, .12, 6.1, [.13, .10, .07]); B('paint', 0, 0, 2.6, 2.44, .12, 6.1, c); B('paint', -1.18, 0, 2.5, .08, 2.4, 6.1, c); for (const w of [-3.01, 3.01]) B('paint', 0, w, 2.5, 2.44, 2.4, .08, c); for (const w of [-2.1, 2.1]) B('paint', 1.18, w, 2.5, .08, 2.4, 1.9, c); B('paint', 1.15, 0, 2.5, .14, .12, 2.4, d);
  for (let w = -2.8; w < 2.9; w += .4) { B('paint', -1.24, w, 2.46, .05, 2.3, .18, d, false); if (Math.abs(w) > 1.25) B('paint', 1.24, w, 2.46, .05, 2.3, .18, d, false); } B('glow', -.4, 0, 2.47, .08, .03, 3, [2.2, 2, 1.6], false); B('paint', -.45, 0, .62, .7, .5, .9, [.30, .19, .09]); for (const w of [-2.2, 2.3]) B('paint', -.6, w, w > 0 ? .92 : 1.3, .9, w > 0 ? .8 : 1.18, 1, [.26, .17, .09]);
  const g = ax === 'x' ? { x: x + s * 1.17, z, hx: .05, hz: 1.18 } : { x, z: z + s * 1.17, hx: 1.18, hz: .05 }, dy = { y0: y, y1: y + 2.5 }; containers.push({ x, y, z, ax, s, col: c, door: addCollider({ ...g, c: 1, s: 0, ...dy, wood: true }), dy });
}
// Auf jedes Haus kommt ein Turm. Er nimmt das größte freie Rechteck des Dachs, damit alle Wege begehbar bleiben
export const lowOnes = [];
function towers() {
  const T = rng(9091), all = [...stairs, ...decks, ...beacons.map(b => b.route)], segs = all.flatMap(r => r.slice(1).map((p, i) => [r[i], p]).filter(q => q[0].length && q[1].length)), pts = beacons.map(b => [b.x, b.y, b.z]), junk = new Set(stuff.flatMap(s => s.c)), S = .5, tops = new Set(masses.map(m => m.sol)), bx = segs.map(([p, q]) => [Math.min(p[0], q[0]) - 2, Math.max(p[0], q[0]) + 2, Math.min(p[2], q[2]) - 2, Math.max(p[2], q[2]) + 2, Math.max(p[1], q[1])]);
  const kill = s => { for (const [, g] of s.g) g.dead = true; for (const c of s.c) c.y0 = c.y1 = -99; };
  const made = [];
  for (const b of houses.slice()) for (let pass = 0; pass < 6; pass++) {
    if (b.tower || masses.some(m => m !== b && m.y0 >= b.h - .1 && m.x0 >= b.x0 - .1 && m.x1 <= b.x1 + .1 && m.z0 >= b.z0 - .1 && m.z1 <= b.z1 + .1)) break; const link = !pass, own = pass === 1 || pass === 2, hutOff = pass !== 1 && pass !== 3; if (link && !(b.exit && b.enter)) continue; const h = b.h, I = link ? 0 : .4, min = [5.3, 5.3, 5.3, 4, 4, 3][pass], mg = pass > 4 ? .95 : 1.15, cr = link && coreRect(b.core, 0, CU, 0, CV), hutC = new Set(hutOff && b.hutRec ? b.hutRec.c : []), X = b.x0 + I, Z = b.z0 + I, nx = Math.floor((b.x1 - b.x0 - 2 * I) / S), nz = Math.floor((b.z1 - b.z0 - 2 * I) / S), G = new Uint8Array(nx * nz), C = new Float32Array(nx * nz).fill(999);
    const mark = (x0, x1, z0, z1, f) => { for (let i = Math.max(0, Math.floor((x0 - X) / S)); i < Math.min(nx, Math.ceil((x1 - X) / S)); i++) for (let j = Math.max(0, Math.floor((z0 - Z) / S)); j < Math.min(nz, Math.ceil((z1 - Z) / S)); j++) f(i * nz + j); }, block = k => { G[k] = 1; }, cap = y => k => { C[k] = Math.min(C[k], y); }, put = (x0, x1, z0, z1, lo, m) => mark(x0 - m, x1 + m, z0 - m, z1 + m, lo > h + 16 ? cap(lo - 6) : block);
    const cols = new Set(); for (let i = Math.floor((b.x0 - 1) / HC); i <= Math.floor((b.x1 + 1) / HC); i++) for (let j = Math.floor((b.z0 - 1) / HC); j <= Math.floor((b.z1 + 1) / HC); j++) for (const c of grid.get(key(i, j)) || []) cols.add(c);
    for (const c of cols) { if (c === b.sol || c.y1 < h + .05 || junk.has(c) || hutC.has(c)) continue; const ex = c.r ?? Math.abs(c.c) * c.hx + Math.abs(c.s) * c.hz, ez = c.r ?? Math.abs(c.s) * c.hx + Math.abs(c.c) * c.hz; if (c.x + ex < b.x0 - 1 || c.x - ex > b.x1 + 1 || c.z + ez < b.z0 - 1 || c.z - ez > b.z1 + 1) continue; if (Math.abs(c.y1 - h - .32) < .01 && Math.min(ex, ez) < .16 && c.x > b.x0 && c.x < b.x1 && c.z > b.z0 && c.z < b.z1) continue; const tall = tops.has(c), par = Math.min(ex, ez) < .16 && Math.max(ex, ez) > 2; put(c.x - ex, c.x + ex, c.z - ez, c.z + ez, c.y0, tall || par ? .1 : mg); }
    for (let e = 0; e < segs.length; e++) { const [p, q] = segs[e], B = bx[e]; if (B[4] < h - .6 || B[0] > b.x1 || B[1] < b.x0 || B[2] > b.z1 || B[3] < b.z0) continue; const n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[2] - p[2]) / .6)); for (let k = 0; k <= n; k++) { const t = k / n, x = p[0] + (q[0] - p[0]) * t, z = p[2] + (q[2] - p[2]) * t; put(x, x, z, z, Math.min(p[1], q[1]), mg); } }
    for (const [x, y, z] of pts) if (y > h - 1) put(x, x, z, z, y, 2.4); for (const [x, z, y] of hooks) if (y > h) put(x, x, z, z, y, 2.2); for (const l of ladders) if (l.y1 > h - .6) { const e = Math.abs(l.y1 - h) < .8 ? -1 : 1, x = l.x + l.nx * e * .8, z = l.z + l.nz * e * .8; put(x, x, z, z, l.y0 > h + 16 ? l.y0 : h, 1.2); }
    if (b.hut && !hutOff) mark(b.hut[0] - .3, b.hut[1] + .3, b.hut[2] - .3, b.hut[3] + .3, block); for (const t of trees) if (t.y > h - 1 && t.y < h + 3) put(t.x, t.x, t.z, t.z, h, 1.8);
    for (const c of containers) if (Math.abs(c.y - h) < 1) { const u0 = c.s > 0 ? -1.5 : -3.6, u1 = c.s > 0 ? 3.6 : 1.5; if (c.ax === 'x') mark(c.x + u0, c.x + u1, c.z - 3.4, c.z + 3.4, block); else mark(c.x - 3.4, c.x + 3.4, c.z + u0, c.z + u1, block); }
    // größtes Rechteck
    let best = null, A = 0; for (let i = 0; i < nx; i++) { const ok = new Uint8Array(nz).fill(1); let cz = new Float32Array(nz).fill(999); for (let e = i; e < nx; e++) { for (let j = 0; j < nz; j++) { if (G[e * nz + j]) ok[j] = 0; cz[j] = Math.min(cz[j], C[e * nz + j]); } const w = (e - i + 1) * S; if (w < min) continue; let s = 0, m = 999; for (let j = 0; j <= nz; j++) { if (j === nz || !ok[j]) { s = j + 1; m = 999; continue; } m = Math.min(m, cz[j]); const d = (j - s + 1) * S; if (d < min) continue; const room = m - h; if (room < 9 || ((link || own) && Math.max(w, d) < 6.3)) continue; if (link) { if (X + i * S > cr[0] - .28 || X + (e + 1) * S < Math.min(cr[1] + .28, b.x1 - .49) || Z + s * S > cr[2] - .28 || Z + (j + 1) * S < Math.min(cr[3] + .28, b.z1 - .49) || (b.core.ax === 'x' ? w : d) < CU + 1.5 || (b.core.ax === 'x' ? d : w) < CV + 2.8) continue; } const a = w * d * Math.min(1, .35 + room / 60) * Math.min(1, Math.min(w, d) / 7); if (a > A) { A = a; best = [X + i * S, X + (e + 1) * S, Z + s * S, Z + (j + 1) * S, m]; } } } }
    if (best && link) { if (b.x1 - best[1] < .5) best[1] = b.x1; if (b.z1 - best[3] < .5) best[3] = b.z1; }
    if (!best) { if (pass > 4) { lowOnes.push(b); break; } continue; }
    if (hutOff && b.hutRec) kill(b.hutRec); if (hutOff && !link && b.exit) { const [a, c, d, e] = coreRect(b.core, 1.2, CU, 0, CV), [sx, sz] = coreAt(b.core, .6, CV + 1); quad('roof', (a + c) / 2, h, (d + e) / 2, c - a, e - d, b.rc); b.exit = false; b.hut = null; if (!b.doors?.some(Boolean)) { b.enter = false; b.lost = shards.find(q => q[0] === sx && q[2] === sz); } }
    const [x0, x1, z0, z1, top] = best, w = Math.min(x1 - x0, z1 - z0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, core = Math.exp(-(cx * cx + (cz + 40) ** 2) / 22000), t = Math.min(top, h + Math.min(w * 11, 22 + T() * 40 + core * 44)), k = T();
    for (const s of stuff) if (s.b === b && s.r && s.r[0] < x1 && s.r[1] > x0 && s.r[2] < z1 && s.r[3] > z0) { kill(s); s.r = null; }
    const o = house(x0, x1, z0, z1, t, { y0: h, part: true, defer: true, style: k < .42 ? 0 : k < .68 ? 3 : k < .86 ? 1 : 2, seed: b.seed }); b.tower = t; o.linked = link; o.id = b.id + 5000; o.gates = []; o.n = Math.max(1, Math.round((t - h) / FLOOR)); o.fh = (t - h) / o.n; if (link) { o.core = b.core; b.hut = null; } made.push(o); o.base = b; tops.add(o.sol); if (b.lost) b.lost.splice(0, 3, cx, t + 1.1, cz); o.mast = T() < .35 && top > 900 ? t + 6 + T() * 14 : 0;
    break;
  }
  for (const o of first) { o.id = o.base.id + 5000; o.gates = []; o.n = Math.max(1, Math.round((o.h - o.y0) / FLOOR)); o.fh = (o.h - o.y0) / o.n; made.push(o); }
  towerDoors(made); bridges(made); towerShells(made);
}
// Türen der Türme: auf die Dachterrasse und zu den Brücken
const gateOk = (o, k, t) => { const [ax, az, bx, bz, nx, nz] = sidesOf(o)[k], L = Math.hypot(bx - ax, bz - az), X = ax + (bx - ax) * t, Z = az + (bz - az) * t; if (t * L < 1.35 || (1 - t) * L < 1.35) return null; const c = o.core; if (inR(coreRect(c, -.3, c.U + .12, -.3, c.V + .1), X - nx * .8, Z - nz * .8, c.slim ? .42 : .95)) return null; return { k, t0: t - .85 / L, t1: t + .85 / L, x: X, z: Z, nx, nz, tx: (bx - ax) / L, tz: (bz - az) / L }; };
function addGate(o, g, f) { // Rahmen und Leuchtstreifen
  g.f = f; g.b0 = o.y0 + f * o.fh + DOORH / 2; g.y = o.y0 + f * o.fh; o.gates.push(g); const { x, z, nx, nz, tx, y } = g, cN = NEON[Math.floor(o.seed * 4)].map(v => v * 2.4), m = (u, d, Y, w, h, dp, mat, col) => deco(mat, x + tx * u + nx * d, Y, z + g.tz * u + nz * d, tx ? w : dp, h, tx ? dp : w, col);
  for (const e of [-1, 1]) { m(e * .9, -.1, y + DOORH + .1, .1, DOORH + .1, .5, 'metal', .16); m(e * .97, .16, y + DOORH, .05, DOORH - .1, .04, 'glow', cN); } m(0, -.1, y + DOORH + .1, 1.9, .1, .5, 'metal', .16); m(0, .3, y + DOORH + .28, 2.3, .1, .8, 'metal', .14); m(0, .71, y + DOORH + .24, 2.2, .05, .03, 'glow', cN);
}
function towerDoors(made) {
  const o2 = {}; for (const o of made) { let L = o.linked ? [o.core] : cores(o); if (!L.length) L = slimCores(o); const P0 = o.base; let sel = []; for (const c of L) { o.core = c; const D = [];
      for (let k = 0; k < 4 && D.length < 2; k++) { const S = sidesOf(o)[k], len = Math.hypot(S[2] - S[0], S[3] - S[1]), nU = Math.max(1, Math.round(len / [2.4, 3.6, 3.1, 4.2][o.style])), ts = [...Array(nU).keys()].map(i => (i + .5) / nU).sort((a, b) => Math.abs(a - .5) - Math.abs(b - .5)); for (const t of ts) { const g = gateOk(o, k, t); if (!g) continue; let ok = true; for (const d of [.4, .9, 1.25]) for (const u of [-.7, 0, .7]) { const x = g.x + g.nx * d + g.tx * u, z = g.z + g.nz * d + g.tz * u; if (x < P0.x0 + .3 || x > P0.x1 - .3 || z < P0.z0 + .3 || z > P0.z1 - .3) { ok = false; break; } for (const q of near(x, z)) if (q !== o.sol && q !== P0.sol && q.y1 > o.y0 + .3 && q.y0 < o.y0 + 2.5 && touch(q, x, z, .12, o2)) { ok = false; break; } } if (ok) { D.push(g); break; } } }
      if (D.length > sel.length || !sel.length) sel = Object.assign(D, { c }); if (sel.length) break; }
    if (!L.length) { o.core = null; continue; } o.core = sel.c || L[0]; for (const g of sel) addGate(o, g, 0); }
}
// Brücken zwischen Türmen: aus einer Etage geradewegs in eine Etage des Nachbarn
export const spans = [];
function bridges(made) {
  const T = rng(5150), L = made.filter(o => o.core && o.n > 4), C = [], cnt = new Map(), o2 = {}; for (const A of L) for (const B of L) { if (A === B) continue; for (const ax of ['x', 'z']) { const oz = ax === 'x' ? 'z' : 'x', g = B[ax + 0] - A[ax + 1]; if (g < 2.6 || g > 27) continue; const lo = Math.max(A[oz + 0], B[oz + 0]) + 1.4, hi = Math.min(A[oz + 1], B[oz + 1]) - 1.4; if (hi - lo < 0) continue; C.push([T() + (g > 8 ? 0 : .25) - (A.gates.length ? 0 : .5) - (B.gates.length ? 0 : .5), A, B, ax, g, lo, hi]); } }
  C.sort((a, b) => a[0] - b[0]); let wide = 0, slim = 0; for (const [, A, B, ax, g, lo, hi] of C) {
    const big = g > 8, max = o => o.linked || o.gates.some(q => !q.f) ? 2 : 1; if ((cnt.get(A) || 0) >= max(A) || (cnt.get(B) || 0) >= max(B) || (big ? wide > 85 : slim > 85)) continue; const e0 = A[ax + 1], e1 = B[ax + 0], ka = ax === 'x' ? 1 : 0, kb = ax === 'x' ? 3 : 2, F = [];
    for (let fa = 2; fa < A.n; fa++) { const ya = A.y0 + fa * A.fh, fb = Math.round((ya - B.y0) / B.fh); if (fb < 1 || fb >= B.n) continue; const yb = B.y0 + fb * B.fh, dy = Math.abs(yb - ya), y0 = Math.min(ya, yb), y1 = Math.max(ya, yb); if (dy > 1.62 || g < dy * 2.1 + 1.2) continue; if (big && [[47.5, 53.5], [56.5, 62.5], [65.5, 71.5]].some(q => y1 + 3 > q[0] && y0 - .6 < q[1])) continue; F.push([dy * .7 + T(), fa, fb, ya, yb]); }
    F.sort((a, b) => a[0] - b[0]); let done = false; for (const [, fa, fb, ya, yb] of F.slice(0, 5)) { for (const s of [.5, .2, .8, 0, 1]) { const m = lo + (hi - lo) * s, side = (o, k) => { const S = sidesOf(o)[k], i = ax === 'x' ? 1 : 0; return gateOk(o, k, (m - S[i]) / (S[i + 2] - S[i])); }, ga = side(A, ka), gb = side(B, kb); if (!ga || !gb || [[A, ga, fa], [B, gb, fb]].some(([o, q, f]) => o.gates.some(z => z.f === f && z.k === q.k))) continue;
        const y0 = Math.min(ya, yb), y1 = Math.max(ya, yb); let ok = true; for (let c = e0 + .2; c < e1 && ok; c += .7) { const X = ax === 'x' ? c : m, Z = ax === 'x' ? m : c; for (const q of near(X, Z)) if (q !== A.sol && q !== B.sol && q.y1 > y0 - 1.5 && q.y0 < y1 + 3 && touch(q, X, Z, 1.5, o2)) { ok = false; break; } if (hooks.some(h => Math.hypot(h[0] - X, h[1] - Z) < 3.5 && h[2] < y1 + 3)) ok = false; } if (!ok) continue;
        addGate(A, ga, fa); addGate(B, gb, fb); span(ax, e0, e1, ya, yb, m); for (const o of [A, B]) cnt.set(o, (cnt.get(o) || 0) + 1); big ? wide++ : slim++; spans.push({ x: ax === 'x' ? (e0 + e1) / 2 : m, z: ax === 'x' ? m : (e0 + e1) / 2, y: Math.max(ya, yb), ax, e0, e1, ya, yb, m, A, B }); done = true; break; } if (done) break; } }
}
function span(ax, e0, e1, ya, yb, m) {
  const w = 2, dy = yb - ya, n = Math.ceil(Math.abs(dy) / .22), run = n * .42, c = (e0 + e1) / 2, s0 = c - run / 2, B = (mat, a, b, y, off, h, wd, col, o) => ax === 'x' ? box(mat, (a + b) / 2, y, m + off, b - a, h, wd, col, o) : box(mat, m + off, y, (a + b) / 2, wd, h, b - a, col, o), dc = { solid: false };
  const part = (a, b, y, i) => { B('metal', a, b, y, 0, .3, w, .26); if (ax === 'x') quad('grate', (a + b) / 2, y + .012, m, b - a, w - .12); else quad('grate', m, y + .012, (a + b) / 2, w - .12, b - a); };
  const rail = (a, b, y) => { for (const s of [-1, 1]) { B('glass', a, b, y + 1.05, s * w / 2, 1, .05, 1); B('metal', a, b, y + 1.12, s * w / 2, .07, .09, .5, dc); B('glow', a, b, y - .1, s * (w / 2 + .03), .07, .04, CY, dc); } };
  if (!n) { part(e0 - .32, e1 + .32, ya); rail(e0, e1, ya); } else { part(e0 - .32, s0, ya); rail(e0, s0, ya); for (let i = 0; i < n; i++) part(s0 + i * .42, s0 + (i + 1) * .42, ya + dy * (i + (dy > 0 ? 1 : 0)) / n); rail(s0, s0 + run, Math.max(ya, yb) - (Math.abs(dy) > .8 ? .45 : 0)); part(s0 + run, e1 + .32, yb); rail(s0 + run, e1, yb); }
  if (e1 - e0 > 12) for (const s of [-1, 1]) { B('metal', e0, e1, Math.min(ya, yb) - .3, s * .7, .35, .14, .2, dc); for (const k of [.25, .5, .75]) { const u = e0 + (e1 - e0) * k; B('glow', u - .5, u + .5, Math.min(ya, yb) - .66, 0, .05, .12, WHT, dc); } }
}
function towerShells(made) {
  for (const o of made) { if (o.core) roofExit(o, [o.core]); o.walk = !!(o.core && (o.linked || o.gates.length || o.exit)); sidesOf(o).forEach((s, k) => push('facade', wallGeo(s[0], s[1], s[2], s[3], o.y0, o.h, o.seed, o.style, false, null, 0, 0, { fh: o.fh, f0: 0, f1: o.n, gates: o.gates.filter(g => g.k === k) }), 0, true)); for (const [x0, x1, z0, z1] of cut(o.x0, o.x1, o.z0, o.z1, o.exit ? coreRect(o.core, o.core.l, o.core.U, 0, o.core.V) : null)) quad('roof', (x0 + x1) / 2, o.h, (z0 + z1) / 2, x1 - x0, z1 - z0, o.rc);
    if (o.mast) { const [hx, hz] = o.hut ? [(o.hut[0] + o.hut[1]) / 2, (o.hut[2] + o.hut[3]) / 2] : [o.x0, o.z0], x = hx < (o.x0 + o.x1) / 2 ? o.x1 - .9 : o.x0 + .9, z = hz < (o.z0 + o.z1) / 2 ? o.z1 - .9 : o.z0 + .9; beam([x, o.h, z], [x, o.mast, z], .2); deco('glow', x, o.mast + .3, z, .3, .3, .3, RED); } }
}
const CCOL = [[.42, .07, .05], [.05, .16, .30], [.45, .26, .05], [.08, .26, .20], [.30, .31, .33]];
function cargoSpots() { // Weitere Container auf Dächern und an den Kais
  const Q2 = rng(616), way = [...stairs, ...decks, ...beacons.map(b => b.route)].flatMap(r => r.filter(p => p.length)); for (const b of beacons) way.push([b.start[0], G0, b.start[1]]); for (const l of ladders) way.push([l.x, l.y1, l.z], [l.x, l.y0, l.z]);
  const seg = [...stairs, ...decks, ...beacons.map(b => b.route)].flatMap(r => r.slice(1).map((p, i) => [r[i], p]).filter(q => q[0].length && q[1].length)), dist = (x, z, [a, b]) => { const dx = b[0] - a[0], dz = b[2] - a[2], t = clamp(((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1), 0, 1); return Math.hypot(a[0] + dx * t - x, a[2] + dz * t - z); };
  const free = (x, y, z, ax, s, r) => { const o = {}; for (let u = -1.8; u <= 3.4; u += .65) for (let w = -3.6; w <= 3.61; w += .72) { const X = ax === 'x' ? x + s * u : x + w, Z = ax === 'x' ? z + w : z + s * u; if (X < r[0] || X > r[1] || Z < r[2] || Z > r[3] || flat.some(f => Math.abs(f[4] - y) < 1 && X > f[0] - .4 && X < f[1] + .4 && Z > f[2] - .4 && Z < f[3] + .4)) return false; for (const c of near(X, Z)) if (c.y1 > y + .2 && c.y0 < y + 3 && touch(c, X, Z, .3, o)) return false; } return !way.some(p => Math.abs(p[1] - y) < 5 && Math.hypot(p[0] - x, p[2] - z) < 5) && !seg.some(q => Math.min(q[0][1], q[1][1]) < y + 4 && Math.max(q[0][1], q[1][1]) > y - 1 && dist(x, z, q) < 4.6); };
  const put = (y, r) => { for (let k = 0; k < 14; k++) { const x = r[0] + (r[1] - r[0]) * Q2(), z = r[2] + (r[3] - r[2]) * Q2(), ax = Q2() < .5 ? 'x' : 'z', s = Q2() < .5 ? 1 : -1; if (free(x, y, z, ax, s, r)) { cargo(x, y, z, ax, s, CCOL[Q2() * 5 | 0]); return true; } } return false; };
  let n = 0; for (let k = 0; k < 14; k++) { const z = -200 + k * 30; put(G0, [k % 2 ? 48.4 : 78.4, k % 2 ? 55.2 : 85.6, z - 13, z + 13]); } const H = houses.filter(b => b.bk && !b.tower && b.shop && Math.min(b.x1 - b.x0, b.z1 - b.z0) > 7); for (let k = 0; k < 400 && n < 26; k++) { const b = H[Q2() * H.length | 0]; if (b.cargo || containers.some(c => Math.hypot(c.x - b.x0, c.z - b.z0) < 38)) continue; if (put(b.h, [b.x0 + .5, b.x1 - .5, b.z0 + .5, b.z1 - .5])) { b.cargo = true; n++; } }
}
export function buildCity() {
  sites(); blocks();
  { const h = skeleton(148, 172, -160, -134, 5); stairs.push(fireStairs(172, -146, 1, 0, G0, h)); crane(179, -128, G0, 52, 0, 1, 40); ladder(177.9, -128, -1, 0, G0 + .8, 52); }
  { const h = skeleton(-168, -146, 96, 118, 4); stairs.push(fireStairs(-157, 118, 0, 1, G0, h)); crane(-137, 126, G0, 38, 0, -1, 40); ladder(-137, 127.1, 0, 1, G0 + .8, 38); }
  skyways(); streets(); plaza(); finish(); alleyCores(); cargoSpots(); towers(); skyline();
  shuttle([-30, 21.5, 22], [40, 21.5, 22], 1.8, 1.8, 24, .2); shuttle([134.9, 20, -100], [134.9, 26, 20], 1.8, 1.8, 30, .5); shuttle([67, 14, 60], [67, 24, -40], 2, 2, 34, .1);
  for (const b of beacons) { const L = b.route.filter(p => p.length); for (let i = 2; i < L.length - 1; i += Math.max(2, Math.floor(L.length / 5))) shards.push([L[i][0], L[i][1] + 1.1, L[i][2]]); }
  for (const L of [stairs, decks]) L.forEach((p, i) => { if (i % 2) return; const q = p[L === stairs ? p.length - 1 : 1]; shards.push([q[0], q[1] + 1.1, q[2]]); });
  spans.forEach((s, i) => { if (i % 5 === 0) shards.push([s.x, s.y + 1.1, s.z]); });
}
export function assemble(scene) {
  for (const [k, all] of Object.entries(parts)) { const list = all.filter(g => !g.dead); if (!list.length) continue; const [mat, st] = k.split('|'), m = new THREE.Mesh(mergeGeometries(list), M[mat]); if (!M[mat]) throw Error('Material fehlt: ' + mat); const flat = ['glow', 'sign', 'mark', 'glass', 'grate', 'soil'].includes(mat); m.castShadow = !flat && mat !== 'ground' && mat !== 'roof' && !st.startsWith('fern'); m.receiveShadow = !['glow', 'sign'].includes(mat) && !st.startsWith('fern'); if (mat === 'glass') m.renderOrder = 4; const mv = moving.find(q => q.m.userData.parts === st); (mv ? mv.m : scene).add(m); if (mv) scene.add(mv.m); }
}
export function moveMovers(t) {
  for (const o of moving) { const k = .5 - .5 * Math.cos(((t / o.T + o.ph) % 1) * 6.2832), e = Math.min(1, Math.max(0, (k - .04) / .92)), x = o.A[0] + (o.B[0] - o.A[0]) * e, y = o.A[1] + (o.B[1] - o.A[1]) * e, z = o.A[2] + (o.B[2] - o.A[2]) * e, c = o.col; c.dx = x - c.x; c.dy = y - c.y1; c.dz = z - c.z; c.x = x; c.z = z; c.y1 = y; c.y0 = y - (o.th || .3); o.m.position.set(x, y, z); }
}
