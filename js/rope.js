// Seil: Haltepunkte suchen, schwingen, heranziehen
import * as THREE from 'three';
import { hAt, clamp } from './world.js';
import { masses, near } from './city.js';

// Strahl gegen alle Häuser: kleinster Abstand, Normale der getroffenen Fläche
export function ray(ox, oy, oz, dx, dy, dz, max, skip) {
  let best = null, T = max; for (const b of masses) { if (b === skip) continue; let a = 0, e = T, ax = -1, sg = 0; const lo = [b.x0, b.y0 - 2, b.z0], hi = [b.x1, b.h, b.z1], o = [ox, oy, oz], d = [dx, dy, dz]; let ok = true;
    for (let i = 0; i < 3; i++) { if (Math.abs(d[i]) < 1e-6) { if (o[i] < lo[i] || o[i] > hi[i]) { ok = false; break; } continue; } let t0 = (lo[i] - o[i]) / d[i], t1 = (hi[i] - o[i]) / d[i], s = -1; if (t0 > t1) { const q = t0; t0 = t1; t1 = q; s = 1; } if (t0 > a) { a = t0; ax = i; sg = s; } if (t1 < e) e = t1; if (a > e) { ok = false; break; } }
    if (ok && ax >= 0 && a < T) { T = a; best = { t: a, b, x: ox + dx * a, y: oy + dy * a, z: oz + dz * a, nx: ax === 0 ? sg : 0, ny: ax === 1 ? sg : 0, nz: ax === 2 ? sg : 0 }; } } return best;
}
const floorAt = (x, y, z) => { let f = Math.max(0, hAt(x, z)); for (const c of near(x, z)) if (c.dx === undefined && c.y1 < y + .3 && c.y1 > f && Math.max(c.hx ?? 0, c.hz ?? 0, c.r ?? 0) > 1.5 && Math.abs(x - c.x) < (c.hx ?? c.r) + 1 && Math.abs(z - c.z) < (c.hz ?? c.r) + 1) f = c.y1; return f; };
// Haltepunkt schräg vorn oben, abwechselnd links und rechts
export function anchor(p, dx, dz, sp, side, air) {
  const f0 = 13 + Math.min(10, sp * .4), qx = p.x + dx * f0 + dz * side * -8, qz = p.z + dz * f0 + dx * side * 8, C = []; for (const b of masses) {
    if (b.h < p.y + 5) continue; const inQ = qx > b.x0 && qx < b.x1 && qz > b.z0 && qz < b.z1, x = clamp(inQ ? p.x : qx, b.x0, b.x1), z = clamp(inQ ? p.z : qz, b.z0, b.z1), ex = x - p.x, ez = z - p.z, f = ex * dx + ez * dz, l = -ex * dz + ez * dx, y = Math.min(b.h - .3, p.y + 22); if (f < 1.5 || y < b.y0 + .5 || Math.abs(l) > 26) continue; const D = Math.hypot(ex, y - p.y, ez); if (D > 48 || D < 6) continue; C.push([Math.abs(f - f0) + Math.abs(Math.abs(l) - 7) * .8 + Math.max(0, 18 - (y - p.y)) * .9 + (l * side < 0 ? 5 : 0), x, y, z, b]); }
  C.sort((a, b) => a[0] - b[0]); for (const [, x, y, z, b] of C.slice(0, 8)) { const ex = x - p.x, ey = y - p.y - 1.5, ez = z - p.z, D = Math.hypot(ex, ey, ez), h = ray(p.x, p.y + 1.5, p.z, ex / D, ey / D, ez / D, D - .6, b); if (!h) return { x, y, z }; }
  // Über den Dächern hängt sich das Seil an einen Schwebewagen
  let best = null, s = 1e9; air?.each((x, y, z, vx, vz, i) => { const ex = x - p.x, ez = z - p.z, f = ex * dx + ez * dz, l = Math.abs(-ex * dz + ez * dx), u = y - p.y; if (f < -4 || u < 7 || Math.hypot(ex, u, ez) > 85) return; const q = Math.abs(f - 18) + l * 1.1 + Math.abs(u - 24) * .4 - (vx * dx + vz * dz) * 1.3; if (q < s) { s = q; best = { x, y, z, veh: i }; } }); return best;
}
export const Rope = {
  ropes(dt, inp) {
    const p = this.p, v = this.v, k = this.rope; this.swT = Math.max(0, (this.swT || 0) - dt); const dirx = Math.sin(this.view), dirz = Math.cos(this.view);
    if (inp.zip && !this.swim) { inp.zip = false; const t = this.aim(); if (t) { this.rope = { mode: 'zip', ...t, t: 0, hand: 1 }; this.wall = null; this.glide = false; this.ground = false; this.on = null; this.events.push('web'); return; } this.events.push('leer'); }
    if (!k) { if (!inp.sw) { this.miss = false; return; } if (this.swT > 0 || this.swim || (this.sling && v.y > -1 && this.auto)) return; const mv = Math.hypot(inp.x, inp.z), sp = Math.hypot(v.x, v.z); let ax = mv > .2 ? inp.x / mv : dirx, az = mv > .2 ? inp.z / mv : dirz; const side = this.side = -(this.side || 1), a = anchor(p, ax, az, sp, side, this.airCars); if (!a) { if (!this.miss) this.events.push('leer'); this.miss = true; this.swT = .25; return; }
      const D = Math.hypot(a.x - p.x, a.y - p.y - 1.4, a.z - p.z), fl = floorAt((p.x + a.x) / 2, p.y, (p.z + a.z) / 2); const lat = ((a.x - p.x) * -az + (a.z - p.z) * ax) * .85, sx = az * lat, sz = -ax * lat, D2 = Math.hypot(a.x + sx - p.x, a.y - p.y - 1.4, a.z + sz - p.z); this.rope = { mode: 'swing', ...a, sx, sz, L: D2, Lt: clamp(Math.min(D2 * .86, a.y - fl - 3.6), 5, a.veh === undefined ? 38 : 60), t: 0, hand: -(ax * (a.z - p.z) - az * (a.x - p.x)) > 0 ? 1 : 0 }; if (this.ground) { v.y = 8.8; this.ground = false; this.on = null; p.y += .02; } this.wall = null; this.glide = false; this.jumps = 1; this.wused.length = 0; this.lastKick = null; const s0 = 7 - (v.x * ax + v.z * az); if (s0 > 0) { v.x += ax * s0 * .7; v.z += az * s0 * .7; } this.events.push('web'); return; }
    k.t += dt; if (k.veh !== undefined) this.airCars.at(k.veh, k); const ex = k.x + (k.sx || 0) - p.x, ey = k.y - p.y - 1.4, ez = k.z + (k.sz || 0) - p.z, D = Math.hypot(ex, ey, ez) || 1, wl = k.mode === 'swing' && this.wallAt(1.2); if (wl) { v.x += wl.nx * 16 * dt; v.z += wl.nz * 16 * dt; } const nx = ex / D, ny = ey / D, nz = ez / D;
    if (k.mode === 'zip') { // gerade zum Ziel ziehen
      if (inp.jump) { inp.jump = false; this.cast(1.05, 5); return; } const sp = Math.min(36, 14 + k.t * 60), l = Math.hypot(k.x - p.x, k.y - p.y, k.z - p.z), prog = (k.last ?? 1e9) - l; k.stuck = prog < sp * dt * .25 && k.t > .15 ? (k.stuck || 0) + dt : 0; k.last = l;
      if (l < Math.max(.5, sp * dt * 1.5) || k.stuck > .12 || k.t > 3) { this.rope = null; this.swT = .2; this.sling = true; this.auto = false; if (k.top) { v.set(-k.nx * 5.5, 2.5, -k.nz * 5.5); } else if (k.ny > .5) v.multiplyScalar(.25); else { v.set(0, 2, 0); this.wused.length = 0; this.wall = { nx: k.nx, nz: k.nz, e: .2, t: 0, T: 99, s: 0, hang: .9 }; } return; }
      v.set((k.x - p.x) / l * sp, (k.y - p.y) / l * sp, (k.z - p.z) / l * sp); return; }
    if (inp.jump) { inp.jump = false; this.cast(1.06, 6.5); return; } if (!inp.sw) { this.cast(1.04, 3); return; }
    if (ny < .12 || k.t > (k.veh === undefined ? 7 : 3.6) || (k.t > .5 && ny < .5 && v.y > 0 && v.x * nx + v.z * nz < 0)) { this.cast(1.03, 3.5); this.auto = true; return; }
    k.L = Math.max(k.Lt, k.L - (k.L > k.Lt ? 11 : 0) * dt); const sp = v.length(), hs = Math.hypot(v.x, v.z) || 1; if (sp < 26) { v.x += v.x / hs * 5 * dt; v.z += v.z / hs * 5 * dt; } v.x += inp.x * 9 * dt; v.z += inp.z * 9 * dt; if (sp > 34) v.multiplyScalar(34 / sp);
    if (D > k.L) { const r = v.x * nx + v.y * ny + v.z * nz; const want = Math.min(12, (D - k.L) * 8); if (r < want) { const q = want - r; v.x += nx * q; v.y += ny * q; v.z += nz * q; } }
  },
  cast(f, up) { const v = this.v; this.rope = null; this.swT = .12; this.sling = true; this.auto = false; v.x *= f; v.z *= f; v.y = Math.min(16, Math.max(v.y, -4) + up); this.air = .1; this.events.push('los'); },
  aim() { // Ziel im Fadenkreuz
    const c = Math.cos(this.pitch), p = this.p, h = ray(p.x, p.y + 1.6, p.z, Math.sin(this.view) * c, -Math.sin(this.pitch), Math.cos(this.view) * c, 75); if (!h || h.t < 3.5) return null; if (h.ny > .5) return { x: h.x, y: h.y + .25, z: h.z, nx: 0, ny: 1, nz: 0 }; if (h.ny < -.5) return null; const top = h.b.h - h.y < 4.5, q = h.b.hut, hut = q && h.x > q[0] - 1 && h.x < q[1] + 1 && h.z > q[2] - 1 && h.z < q[3] + 1; return { x: h.x + h.nx * .5, y: top ? h.b.h + (hut ? 3.7 : 1.3) : h.y - 1, z: h.z + h.nz * .5, nx: h.nx, ny: 0, nz: h.nz, top };
  }
};
// Sichtbares Seil: leuchtender Faden von der Hand zum Haltepunkt
export function ropeMesh(scene) {
  const g = new THREE.CylinderGeometry(1.3, .16, 1, 6, 1, true).translate(0, .5, 0), m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 2.6, 3) })), knot = new THREE.Mesh(new THREE.IcosahedronGeometry(.13, 1), m.material), a = new THREE.Vector3(), b = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0); m.frustumCulled = false; m.visible = knot.visible = false; scene.add(m, knot); let show = 0;
  return (pl, dt) => { const k = pl.rope; m.visible = knot.visible = !!k; if (!k) { show = 0; return; } show = Math.min(1, show + dt * 9); pl.root.updateMatrixWorld(true); pl.arms[k.hand][2].getWorldPosition(a); b.set(k.x, k.y, k.z).sub(a); const l = b.length() * show; m.position.copy(a); m.quaternion.setFromUnitVectors(Y, b.normalize()); m.scale.set(.016, l, .016); knot.position.copy(a).addScaledVector(b, l); };
}
