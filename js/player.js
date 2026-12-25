// Spielfigur: Bewegung, Kollision und Animation
import * as THREE from 'three';
import { T, unpack } from './look.js';
import figur from '../models/figur.js';
import { hAt, nAt, clamp, lerp, smooth } from './world.js';
import { near, touch, ladders } from './city.js';
import { Rope } from './rope.js';

const REST = .62, Z = new THREE.Vector3(0, 0, 1), Q1 = new THREE.Quaternion(), AX = new THREE.Vector3(), RAD = .34, TALL = 1.76, STEP = .45, GRAV = 25, JUMP = 8.7;
export class Player {
  constructor() {
    this.p = new THREE.Vector3(); this.v = new THREE.Vector3(); this.yaw = 0; this.ground = true; this.on = null; this.jumps = 0; this.coyote = 0; this.buf = 0; this.canGlide = false; this.glide = false; this.swim = false; this.ph = 0; this.land = 0; this.events = []; this.n = { x: 0, y: 1, z: 0 }; this.air = 0; this.lean = 0; this.t = 0; this.fp = true; this.view = Math.PI; this.pitch = 0; this.climb = null; this.lad = null; this.ladT = 0; this.wall = null; this.wj = 0; this.wused = []; this.effort = 0; this.hipTurn = 0; this.body();
  }
  tp(x, y, z) { this.p.set(x, y, z); this.v.set(0, 0, 0); this.on = null; this.ground = false; this.glide = false; this.jumps = 0; this.climb = null; this.lad = null; this.wall = null; this.wused = []; this.wj = 0; this.rope = null; this.sling = false; this.swT = 0; }
  // inp: x,z Richtung in der Welt (Länge ≤ 1), run, jump (gerade gedrückt), hold (gehalten)
  step(dt, inp) {
    const p = this.p, v = this.v, out = this.n2 ??= {};
    if (this.on?.dx !== undefined) { p.x += this.on.dx; p.z += this.on.dz; p.y += this.on.dy; }
    if (this.climb) { this.rope = null; this.climbing(dt); return; }
    if (this.ground && !this.rope) this.sling = false; this.ropes(dt, inp);
    if (this.lad || (!this.rope && this.reach(inp))) { this.rungs(dt, inp); return; }
    if (!this.rope && this.onWall(dt, inp)) return;
    this.buf = inp.jump ? .13 : this.buf - dt; this.coyote = this.ground ? .11 : this.coyote - dt;
    const h0 = hAt(p.x, p.z); this.swim = h0 < -1.15 && p.y < -1.02 && !this.on;
    const top = this.swim ? (inp.run ? 3.4 : 2.1) : this.glide ? 11.5 : (inp.run ? 8.3 : 3.9) * (this.boost || 1), ac = this.swim ? 5 : this.ground ? (inp.x || inp.z ? 27 : 34) : this.glide ? 6 : 13;
    const hs = Math.hypot(v.x, v.z), fly = this.rope || (this.sling && !this.ground && !this.swim && !this.glide && hs > 8.3), keep = fly && (this.rope || (!inp.x && !inp.z)); const tx = inp.x * (fly ? Math.max(top, hs) : top), tz = inp.z * (fly ? Math.max(top, hs) : top), ex = tx - v.x, ez = tz - v.z, el = Math.hypot(ex, ez), still = !inp.x && !inp.z, mx = (keep ? 0 : this.wj > 0 ? .10 : 1) * ac * (still && !this.ground && !this.swim ? .25 : 1) * dt; if (keep) { } else if (el > mx) { v.x += ex / el * mx; v.z += ez / el * mx; } else { v.x = tx; v.z = tz; }
    // Springen
    if (this.buf > 0 && !this.steep) {
      if (this.coyote > 0 || this.swim) { v.y = this.swim ? 7.2 : JUMP * (this.spring || 1); this.jumps = 1; this.ground = false; this.on = null; this.coyote = this.buf = 0; this.events.push('jump'); if (this.swim) p.y += .1; }
      else if (inp.jump && this.kick(inp, this.wallAt(.42) || this.kw)) { }
      else if (this.canGlide && !this.jet && inp.jump && !this.glide && this.air > .22 && p.y - hAt(p.x, p.z) > 2.5) { this.glide = true; this.buf = 0; this.events.push('glide'); }
    }
    this.kw = null; if (this.glide && (!inp.hold || this.ground || this.swim)) this.glide = false;
    if (this.swim && v.y <= 1) { v.y += (-1.22 + .06 * Math.sin(this.t * 1.7) - p.y) * 30 * dt; v.y *= Math.exp(-5 * dt); }
    else { v.y -= this.rope?.mode === 'zip' ? 0 : this.rope ? 19 * dt : GRAV * dt * (this.sling ? .8 : v.y > 0 && !inp.hold ? 1.35 : 1); if (this.glide) v.y = Math.max(v.y, -2.1); v.y = Math.max(v.y, -42); }
    this.jetOn = !!(this.jet && inp.hold && !this.ground && this.air > .22 && !this.swim && !this.rope); if (this.jetOn) { v.y = Math.min(v.y + (v.y < 0 ? 75 : 47) * dt, 10); this.sling = true; }
    // Steilhang: abrutschen
    if (this.steep) { v.x += this.n.x * 34 * dt; v.z += this.n.z * 34 * dt; const up = v.x * this.n.x + v.z * this.n.z; if (up < 0) { const q = Math.hypot(this.n.x, this.n.z); v.x -= up * this.n.x / (q * q); v.z -= up * this.n.z / (q * q); } }
    p.x += v.x * dt; p.z += v.z * dt; const d = Math.hypot(p.x, p.z); if (d > 400) { p.x *= 400 / d; p.z *= 400 / d; }
    const list = near(p.x, p.z);
    if (!this.ground && !this.glide && !this.rope && v.y < 4.5 && (inp.x || inp.z) && this.grab(list, inp)) { this.climbing(dt); return; }
    for (let n = 0; n < 2; n++) for (const c of list) if (p.y < c.y1 - STEP && p.y + TALL > c.y0 + .02 && touch(c, p.x, p.z, RAD, out)) { p.x += out.x * out.e; p.z += out.z * out.e; const q = v.x * out.x + v.z * out.z; if (q < 0) { v.x -= q * out.x; v.z -= q * out.z; } }
    const y0 = p.y; p.y += v.y * dt; let g = hAt(p.x, p.z), on = null;
    for (const c of list) if (touch(c, p.x, p.z, RAD * .6, out)) { if (c.y1 <= y0 + STEP) { if (c.y1 > g) { g = c.y1; on = c; } } else if (v.y > 0 && c.y0 >= y0 + TALL - .15 && p.y + TALL > c.y0) { p.y = c.y0 - TALL; v.y = 0; } }
    const was = this.ground, vy = v.y; this.steep = false;
    if (v.y <= 0 && (p.y <= g || (was && p.y - g < .5)) && !this.swim) {
      p.y = g; v.y = 0; this.ground = true; this.on = on; this.jumps = 0; this.wused.length = 0; this.wj = 0;
      if (!on) { nAt(p.x, p.z, this.n); this.steep = this.n.y < .60 && hAt(p.x, p.z) > 0; } if (!was) { this.land = clamp(-vy / 22, 0, 1); this.events.push(vy < -14 ? 'thud' : 'land'); }
    } else { this.ground = false; this.on = null; const t = hAt(p.x, p.z); if (p.y < t) { p.y = t; if (this.swim) v.y = Math.max(v.y, 0); } }
    this.effort = clamp(this.effort + (this.ground && inp.run && !still ? .085 : -.07) * dt, 0, 1);
    this.air = this.ground ? 0 : this.air + dt;
    if (!was || !this.ground) { if (p.y < -.6 && y0 >= -.6 && vy < -3 && h0 < -1) this.events.push('splash'); }
    if (this.fp) this.turn(dt, inp); else if (inp.x || inp.z) { const a = Math.atan2(inp.x, inp.z); let q = (a - this.yaw + Math.PI * 3) % (Math.PI * 2) - Math.PI; const s = 1 - Math.exp(-(this.glide ? 4 : 13) * dt); this.yaw += q * s; this.lean = lerp(this.lean, clamp(-q * .5, -.35, .35), s); } else this.lean *= Math.exp(-8 * dt);
    this.t += dt; this.animate(dt);
  }

  // Der Körper folgt dem Blick: beim Gehen sofort, im Stand erst nach einer größeren Drehung
  turn(dt, inp) {
    const wrap = a => (a % 6.28319 + 9.42478) % 6.28319 - 3.14159, d = wrap(this.view - this.yaw), mv = Math.hypot(this.v.x, this.v.z) > .5 || !this.ground; if (mv || Math.abs(d) > .75) this.turning = true; if (Math.abs(d) < .03 && !mv) this.turning = false;
    if (this.turning) this.yaw += d * (1 - Math.exp(-(mv ? 16 : 7) * dt)); let r = 0; if (this.ground && Math.hypot(this.v.x, this.v.z) > .6) { r = wrap(Math.atan2(this.v.x, this.v.z) - this.yaw); this.back = Math.abs(r) > 1.75; if (this.back) r = wrap(r + Math.PI); } else this.back = false;
    this.hipTurn = lerp(this.hipTurn, clamp(r, -.95, .95), 1 - Math.exp(-10 * dt)); this.lean = 0;
  }
  /* ---------- Wandlauf und Wandsprung ---------- */
  // Nächste hohe Wand in Reichweite: Richtung (nx,nz) zeigt von der Wand weg
  wallAt(reach = .30, k) {
    const p = this.p, o = {}; let best = null; for (const c of near(p.x, p.z)) { if (c.dx !== undefined || c.y1 < p.y + 1.15 || c.y0 > p.y + .5 || (c.r ?? Math.max(c.hx, c.hz)) < .75) continue; if (touch(c, p.x, p.z, RAD + reach, o) && (!k || o.x * k.nx + o.z * k.nz > (k.s ? .97 : .8)) && (!best || o.e > best.e)) best = { nx: o.x, nz: o.z, e: o.e, c }; } return best;
  }
  kick(inp, w = this.wallAt(.42)) { // von der Wand abstoßen
    if (!w || (this.lastKick && this.air < 9 && this.lastKick.n > 1 && this.lastKick.x * w.nx + this.lastKick.z * w.nz > .9)) return false; const v = this.v, a = v.x * -w.nz + v.z * w.nx, i = inp.x * -w.nz + inp.z * w.nx, t = clamp(a * .75 + i * 2.2, -8.3, 8.3), same = this.lastKick && this.lastKick.x * w.nx + this.lastKick.z * w.nz > .9;
    v.x = w.nx * 6.1 - w.nz * t; v.z = w.nz * 6.1 + w.nx * t; v.y = 8.9; this.lastKick = { x: w.nx, z: w.nz, n: same ? this.lastKick.n + 1 : 1 }; this.wused.length = 0; this.wused.push([w.nx, w.nz]); this.wall = null; this.wj = .34; this.buf = this.coyote = 0; this.air = .1; this.glide = false; this.events.push('kick'); return true;
  }
  onWall(dt, inp) {
    this.wj -= dt; if (this.ground) { this.wall = null; this.lastKick = null; return false; } const p = this.p, v = this.v; if (this.swim || this.glide) { this.wall = null; return false; }
    if (!this.wall) { // ansetzen: rennend an der Wand entlang, oder frontal zwei Schritte hinauf
      if (!inp.run || this.wj > .16 || this.air < .05 || (!inp.x && !inp.z) || v.y < -9) return false; const w = this.wallAt(); if (!w || this.wused.some(q => q[0] * w.nx + q[1] * w.nz > .9)) return false; const into = -(inp.x * w.nx + inp.z * w.nz), al = v.x * -w.nz + v.z * w.nx, il = inp.x * -w.nz + inp.z * w.nx;
      if (Math.abs(al) > 4 && Math.abs(il) > .45 && into > -.35 && al * il > 0) { this.wall = { ...w, t: 0, T: 3.6, s: Math.sign(al), gap: 0 }; v.y = Math.max(v.y * .5, 3); this.wused.push([w.nx, w.nz]); this.events.push('climb'); }
      else if (into > .75 && v.y > -2) { this.wused.push([w.nx, w.nz]); this.wall = { ...w, t: 0, T: 99, s: 0 }; v.y = Math.max(v.y, 7.4); this.events.push('climb'); } else return false;
    }
    const k = this.wall; k.t += dt; if (inp.jump) { this.kw = k; this.wall = null; return false; } const rc = k.s ? 1.25 : .45; let w = this.wallAt(rc, k); if (w) k.gap = 0; else if ((k.gap = (k.gap || 0) + dt) < (k.s ? .5 : .16)) w = { nx: k.nx, nz: k.nz, e: rc, none: 1 }; const il = inp.x * -k.nz + inp.z * k.nx, into = -(inp.x * k.nx + inp.z * k.nz);
    if (!w || w.nx * k.nx + w.nz * k.nz < .8 || k.t > k.T || (k.s && !inp.run) || (k.s ? il * k.s < .2 || into < -.6 : into < .4 && k.t > (k.hang || 0))) { this.wall = null; if (k.s && w) { v.x += k.nx * 1.6; v.z += k.nz * 1.6; } return false; }
    if (!k.s) { k.nx = w.nx; k.nz = w.nz; } const d = w.e - rc; { // Abstand zur Wand halten, Türrahmen und Vorsprünge umlaufen
      let m = d * .5; if (k.s) { const free = off => { const q = {}; for (const a of [.35, .8, 1.25]) { const x = p.x - k.nz * k.s * a + k.nx * off, z = p.z + k.nx * k.s * a + k.nz * off; for (const c of near(x, z)) if (p.y < c.y1 - STEP && p.y + TALL > c.y0 + .02 && touch(c, x, z, RAD * .96, q)) return false; } return true; }; if (!free(Math.max(m, .02))) m = [.3, .6, .95].some(free) ? 5.5 * dt : m; else m = clamp(m, free(-.12) ? -3.5 * dt : 0, .2); } p.x += k.nx * m; p.z += k.nz * m; }
    if (k.s) { const sp = lerp(8.8, 7.8, k.t / k.T); v.x = -k.nz * k.s * sp; v.z = k.nx * k.s * sp; v.y = Math.max(v.y - (k.t < 2.6 ? 2.1 : 4.5) * dt, -3.2); } else { v.x = v.z = 0; const up = into > .4 ? 5.4 : 0; v.y = v.y > up ? Math.max(up, v.y - 14 * dt) : up; this.effort = Math.min(1, this.effort + .05 * dt); } if (k.s === 0 && this.grab(near(p.x, p.z), inp)) { this.wall = null; this.climbing(dt); return true; }
    p.x += v.x * dt; p.z += v.z * dt; const y0 = p.y; p.y += v.y * dt; const o = {}; for (const c of near(p.x, p.z)) { if (p.y < c.y1 - STEP && p.y + TALL > c.y0 + .02 && touch(c, p.x, p.z, RAD * .98, o)) { p.x += o.x * o.e; p.z += o.z * o.e; const q = v.x * o.x + v.z * o.z; if (q < -3) { v.x -= q * o.x; v.z -= q * o.z; this.wall = null; } } else if (touch(c, p.x, p.z, RAD * .6, o)) { if (c.y1 <= y0 + STEP && p.y <= c.y1 && v.y <= 0) { p.y = c.y1; this.wall = null; } else if (v.y > 0 && c.y0 >= y0 + TALL - .15 && p.y + TALL > c.y0) { p.y = c.y0 - TALL; v.y = 0; } } } if (p.y <= hAt(p.x, p.z)) { p.y = hAt(p.x, p.z); this.wall = null; }
    this.air += dt; this.t += dt; const f0 = this.ph; this.ph += (k.s ? 14.5 : v.y > .5 ? 10 : 0) * dt; if (Math.floor(this.ph / Math.PI) !== Math.floor(f0 / Math.PI)) this.events.push('step'); this.effort = clamp(this.effort + .12 * dt, 0, 1); if (this.fp) this.turn(dt, inp); else if (k.s) this.yaw = Math.atan2(v.x, v.z); this.animate(dt); return true;
  }
  // Leitern: wer darauf zuläuft, greift zu
  reach(inp) {
    this.ladT -= 1 / 75; if (this.ladT > 0 || (!inp.x && !inp.z)) return false; const p = this.p;
    for (const l of ladders) { if (p.y < l.y0 - .4 || p.y > l.y1 - .25) continue; const x = p.x - l.x, z = p.z - l.z, a = x * l.nx + z * l.nz, b = Math.abs(x * l.nz - z * l.nx); if (a > -.1 && a < .78 && b < .55 && -(inp.x * l.nx + inp.z * l.nz) > .35) { this.lad = l; this.glide = false; this.events.push('climb'); return true; } } return false;
  }
  rungs(dt, inp) {
    const l = this.lad, p = this.p, to = -(inp.x * l.nx + inp.z * l.nz), d = to > .2 ? 1 : to < -.2 ? -1 : 0, k = 1 - Math.exp(-14 * dt), v = d * (inp.run ? 3.4 : 2.6), y = p.y; p.x += (l.x + l.nx * .44 - p.x) * k; p.z += (l.z + l.nz * .44 - p.z) * k; p.y += v * dt; this.v.set(0, 0, 0); this.ground = false; this.on = null; this.air = .2; this.t += dt; this.effort = clamp(this.effort + (d ? .05 : -.05) * dt, 0, 1);
    if (Math.floor(y / .6) !== Math.floor(p.y / .6)) this.events.push('rung');
    if (inp.jump) { this.lad = null; this.ladT = .45; this.v.set(l.nx * 4.4, 5.6, l.nz * 4.4); this.events.push('jump'); }
    else if (p.y >= l.y1 - .22 && d > 0) { this.lad = null; this.ladT = .4; this.climb = { c: { y1: l.y1 }, t: 0, T: .55, x: p.x, y: p.y, z: p.z, dx: -l.nx * 1.0, dz: -l.nz * 1.0, h: .4 }; }
    else if (p.y <= l.y0 + .02 && d < 0) { p.y = l.y0 + .02; this.lad = null; this.ladT = .5; }
    if (this.fp) this.turn(dt, {}); this.animate(dt);
  }
  // Kante in Reichweite? Dann mit den Händen greifen und hochziehen
  grab(list, inp) {
    const p = this.p, l = Math.hypot(inp.x, inp.z), dx = inp.x / l, dz = inp.z / l, o = {};
    for (const c of list) {
      const h = c.y1 - p.y; if (h < STEP || h > 1.95 || (c.r ?? Math.min(c.hx, c.hz)) < .2 || !touch(c, p.x + dx * .5, p.z + dz * .5, .1, o)) continue;
      const x = p.x + dx * .82, z = p.z + dz * .82; if (!touch(c, x, z, .12, o) || hAt(x, z) > c.y1 + .1) continue; let free = true; for (const q of list) if (q !== c && q.y1 > c.y1 + STEP && q.y0 < c.y1 + 1.6 && touch(q, x, z, RAD * .8, o)) free = false; if (!free) continue;
      this.climb = { c, t: 0, T: .30 + .27 * h, x: p.x, y: p.y, z: p.z, dx: dx * .82, dz: dz * .82, h, ox: 0, oy: 0, oz: 0 }; this.v.set(0, 0, 0); this.on = null; this.ground = false; this.events.push('climb'); return true;
    } return false;
  }
  climbing(dt) {
    const k = this.climb, c = k.c, p = this.p; k.t = Math.min(1, k.t + dt / k.T); if (c.dx !== undefined) { k.x += c.dx; k.y += c.dy; k.z += c.dz; } const u = smooth(0, .78, k.t), f = smooth(.42, 1, k.t); p.set(k.x + k.dx * f, k.y + (c.y1 - k.y) * u, k.z + k.dz * f); this.effort = Math.min(1, this.effort + .1 * dt); this.air = .2; this.ground = false; this.t += dt;
    if (k.t >= 1) { this.climb = null; this.ground = true; this.on = c; this.jumps = 0; this.air = 0; this.v.set(k.dx * 3, 0, k.dz * 3); this.land = Math.max(this.land, .12); }
    if (this.fp) this.turn(dt, {}); this.animate(dt);
  }

  /* ---------- Körper ---------- */
  body() {
    const cloth = (c, r = .9) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
    const mesh = (g, m, par, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; par.add(o); return o; }, grp = (par, x, y, z) => { const o = new THREE.Group(); o.position.set(x, y, z); par.add(o); return o; };
    // Skelett: Gelenke in der Ruhehaltung des Blender-Modells (Arme 0,62 rad abgespreizt)
    this.root = new THREE.Group(); const S = Math.sin(REST), C = Math.cos(REST), list = [], bone = (par, x, y, z) => { const b = new THREE.Bone(); b.w = new THREE.Vector3(x, y, z); b.position.copy(b.w); if (par.w) b.position.sub(par.w); par.add(b); list.push(b); return b; };
    this.hip = bone(this.root, 0, .95, 0); this.spine = bone(this.hip, 0, 1.08, -.01); this.chest = bone(this.spine, 0, 1.24, -.015); this.head = bone(this.chest, 0, 1.545, -.02);
    this.arms = [-1, 1].map(s => { const a = bone(this.chest, s * .178, 1.435, -.012), b = bone(a, s * (.178 + S * .285), 1.435 - C * .285, -.012), h = bone(b, s * (.178 + S * .543), 1.435 - C * .543, 0); return [a, b, h, s]; });
    this.legs = [-1, 1].map(s => { const a = bone(this.hip, s * .092, .92, -.004), b = bone(a, s * .100, .505, .008), f = bone(b, s * .103, .095, -.020); return [a, b, f, s]; });
    const mt = r => new THREE.MeshStandardMaterial({ color: new THREE.Color(1.45, 1.42, 1.4), map: T.figC, normalMap: T.figN, roughness: r }), sk = this.mesh = new THREE.SkinnedMesh(unpack(figur), [mt(.88), mt(.56), mt(.12), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })]); this.headParts = [0, 3, 4].map(i => [sk.geometry.groups[i], sk.geometry.groups[i].materialIndex]); this.setFp(true); sk.castShadow = sk.receiveShadow = true; sk.frustumCulled = false; this.root.add(sk); this.root.updateMatrixWorld(true); sk.bind(new THREE.Skeleton(list));
    // Gleitschirm
    const gl = this.kite = grp(this.root, 0, 2.7, 0), w = new THREE.PlaneGeometry(4.6, 1.45, 28, 6).rotateX(-Math.PI / 2), q = w.attributes.position; for (let i = 0; i < q.count; i++) { const x = q.getX(i), z = q.getZ(i); q.setXYZ(i, x, .55 - x * x * .17 + .07 * Math.abs(Math.cos(x * 3.4)) - z * z * .22, z * (1 - x * x * .06)); } w.computeVertexNormals();
    mesh(w, new THREE.MeshStandardMaterial({ color: 0xd9552b, side: 2, roughness: .7, emissive: 0x4a1605 }), gl); const lp = []; for (const s of [-1, 1]) for (const x of [.7, 1.5, 2.2]) for (const z of [-.45, .5]) lp.push(s * x, .5 - x * x * .17, z, s * .3, -.85, .1); const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); gl.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x2a211b }))); gl.scale.setScalar(.001);
  }
  wallSide() { const w = this.wall; return w ? Math.sign(-(Math.cos(this.yaw) * -w.nx - Math.sin(this.yaw) * -w.nz)) : 0; } // +1: Wand rechts vom Körper
  // In der Egoperspektive wirft der Kopf nur noch Schatten
  setFp(on) { this.fp = on; for (const [g, m] of this.headParts) g.materialIndex = on ? 3 : m; }
  animate(dt) {
    const sp = Math.hypot(this.v.x, this.v.z), run = smooth(4.5, 8.8, sp), mv = clamp(sp / 4, 0, 1), k = 1 - Math.exp(-14 * dt), o = this.pose ??= { hipY: .95, tilt: 0, arm: [0, 0], el: [0, 0], az: [0, 0], leg: [0, 0], kn: [0, 0], ft: [0, 0], tw: 0 }, g = { arm: [], el: [], az: [], leg: [], kn: [], ft: [] };
    const ph0 = this.ph; if (this.ground) { this.ph += (this.back ? -1 : 1) * sp * dt * lerp(2.45, 1.82, run); if (sp > .8 && Math.floor(this.ph / Math.PI) !== Math.floor(ph0 / Math.PI)) this.events.push('step'); }
    for (let i = 0; i < 2; i++) {
      const a = this.ph + i * Math.PI, s = Math.sin(a), si = i ? 1 : -1;
      if (this.climb) { const q = this.climb.t; // Hände bleiben auf der Kante liegen, der Körper zieht sich daran hoch
        const k = this.climb, A = .29, B = .33, fw = Math.max(.12, .52 - .82 * smooth(.42, 1, q)), up = k.c.y1 + .05 - this.p.y - 1.40, D = clamp(Math.hypot(fw, up), .2, A + B - .01), e = Math.acos(clamp((D * D - A * A - B * B) / (2 * A * B), -1, 1)), w = smooth(0, .12, q) * (1 - smooth(.74, .96, q));
        g.arm[i] = -(Math.atan2(fw, -up) - Math.atan2(B * Math.sin(e), A + B * Math.cos(e))) * w; g.el[i] = -e * w - .25; g.az[i] = si * .10; g.leg[i] = i ? -1.7 * smooth(.35, .75, q) * (1 - smooth(.85, 1, q)) : .15; g.kn[i] = i ? 1.9 * smooth(.35, .75, q) * (1 - smooth(.85, 1, q)) : .5; g.ft[i] = .2; }
      else if (this.lad) { const A = .29, B = .33, r = (this.p.y - this.lad.y0) / .6 + i * .5, fr = r - Math.floor(r), mvh = smooth(.7, 1, fr), up = .42 - .6 * fr + .6 * mvh, fw = .43 - .10 * Math.sin(mvh * Math.PI), D = clamp(Math.hypot(fw, up), .2, A + B - .01), e = Math.acos(clamp((D * D - A * A - B * B) / (2 * A * B), -1, 1)), s = Math.sin(r * Math.PI * 2); g.arm[i] = -(Math.atan2(fw, -up) - Math.atan2(B * Math.sin(e), A + B * Math.cos(e))); g.el[i] = -e; g.az[i] = si * .03; g.leg[i] = -.75 + .42 * s; g.kn[i] = 1.15 - .5 * s; g.ft[i] = .1; }
      else if (this.rope) { const k = this.rope, z = k.mode === 'zip', h = k.hand === i, dy = k.y - this.p.y - 1.4, dh = Math.hypot(k.x - this.p.x, k.z - this.p.z), f = (k.x - this.p.x) * Math.sin(this.yaw) + (k.z - this.p.z) * Math.cos(this.yaw), sw = clamp(this.v.y * .06, -.6, .6); g.arm[i] = h ? -(Math.PI / 2 + (this.fp ? clamp(Math.atan2(dy, Math.max(.5, f)), -.3, .42 - clamp(this.pitch, -.6, .5)) : Math.atan2(dy, Math.max(.5, f)))) : z ? .7 : -1.1 + sw; g.el[i] = h ? -.12 : -.9; g.az[i] = h ? si * .12 : si * .55; g.leg[i] = (i ? -.85 : .25) - sw * .8; g.kn[i] = i ? 1.35 : .75; g.ft[i] = .5; }
      else if (this.wall) { const w = this.wall, sd = w.s ? (this.wallSide() > 0 ? 0 : 1) : -1, hand = sd === i || sd < 0; g.arm[i] = hand ? (sd < 0 ? -1.9 + .5 * s : -.75 + .25 * s) : -s * .9; g.el[i] = hand ? -.45 : -1.5; g.az[i] = hand && sd >= 0 ? si * 1.05 : si * .12; g.leg[i] = s * .85 - .25; g.kn[i] = Math.max(0, -Math.cos(a + .35)) * 1.6 + .15; g.ft[i] = -.2 * s; }
      else if (this.swim) { const b = this.t * (2.4 + sp * .5) + i * Math.PI; g.arm[i] = -1.8 - 1.25 * Math.sin(b); g.el[i] = -.5; g.az[i] = si * .35; g.leg[i] = .3 + .35 * Math.sin(b * 1.6); g.kn[i] = .3; g.ft[i] = .5; }
      else if (this.glide) { g.arm[i] = -2.85; g.el[i] = -.35; g.az[i] = si * .28; g.leg[i] = .25 + .08 * Math.sin(this.t * 2 + i * 2); g.kn[i] = .45 + i * .2; g.ft[i] = .5; }
      else if (!this.ground && this.air > .07) { const up = this.v.y > 0; g.arm[i] = up ? (i ? -1.5 : .7) : -.7 + i * .3; g.el[i] = -.8; g.az[i] = si * (up ? .35 : .95); g.leg[i] = up ? (i ? .55 : -1.15) : (i ? .15 : -.55); g.kn[i] = up ? (i ? .9 : 1.35) : .65; g.ft[i] = .35; }
      else { g.arm[i] = -s * lerp(.45, .95, run) * mv + .02 * Math.sin(this.t * 1.6); g.el[i] = lerp(-.16, lerp(-.42, -1.55, run), mv); g.az[i] = si * .11; g.leg[i] = s * lerp(.52, .92, run) * mv - .22 * run * mv; g.kn[i] = mv * Math.max(0, -Math.cos(a + .35)) * lerp(.85, 1.75, run) + .05; g.ft[i] = mv * -.25 * s; }
    }
    if (this.fp && this.ground && !this.swim) for (let i = 0; i < 2; i++) { g.arm[i] -= .34 * run * mv; g.el[i] -= .22 * run * mv; }
    const loco = this.ground && !this.swim; this.land *= Math.exp(-7 * dt); for (const q in g) for (let i = 0; i < 2; i++) o[q][i] = lerp(o[q][i], g[q][i], loco && mv > .2 ? Math.min(1, k * 1.8) : k);
    // Beine heben sich nach vorn, wenn das Knie beugt (Schwungphase)
    const tilt = this.swim ? 1.25 : this.glide ? .3 : loco ? lerp(0, .30, run) * mv + .03 * mv : .16; o.tilt = lerp(o.tilt, tilt, k); o.hipY = lerp(o.hipY, .95 - .035 * run * mv - this.land * .32 + (loco ? Math.abs(Math.cos(this.ph)) * .055 * mv - .02 * mv : 0), k * 1.3 > 1 ? 1 : k * 1.3); o.tw = lerp(o.tw, loco ? Math.sin(this.ph) * .22 * mv : 0, k);
    const ht = this.fp ? this.hipTurn * mv : 0; this.hip.position.y = o.hipY + (this.swim ? .15 : 0); this.hip.rotation.set(this.swim ? 1.15 * smooth(.4, 2, sp) + .15 : 0, -o.tw * .5 + ht, 0); const ti = this.swim ? 0 : o.tilt + this.land * .5; this.spine.rotation.set(ti * .5, o.tw * .45 - ht, 0); this.chest.rotation.set(ti * .5 + .012 * Math.sin(this.t * 1.7), o.tw * .55, 0); this.head.rotation.set(this.swim ? -.9 * smooth(.4, 2, sp) : -o.tilt * .75, -o.tw * .5, 0);
    this.arms.forEach(([a, b, h, s], i) => { a.rotation.set(o.arm[i], 0, o.az[i] + s * .13 * (1 - smooth(1.2, 2.4, -o.arm[i]))); a.quaternion.multiply(Q1.setFromAxisAngle(Z, -REST * s)); AX.set(Math.cos(REST), s * Math.sin(REST), 0); b.quaternion.setFromAxisAngle(AX, o.el[i]); h.quaternion.setFromAxisAngle(AX, -.12); }); this.legs.forEach(([a, b, f], i) => { a.rotation.set(o.leg[i] - this.land * .7, 0, 0); b.rotation.x = o.kn[i] + this.land * 1.3; f.rotation.x = o.ft[i] - this.land * .6; });
    if (this.fp) this.head.rotation.x = clamp(this.pitch, -.8, .8) - o.tilt;
    this.root.position.copy(this.p); this.root.rotation.set(0, this.yaw, 0); this.root.rotateZ(this.lean * (this.glide ? 1.3 : .5) * mv);
    const ks = lerp(this.kite.scale.x, this.glide ? 1 : .001, 1 - Math.exp(-11 * dt)); this.kite.scale.setScalar(ks); this.kite.visible = ks > .03; this.kite.rotation.x = -.05 + .03 * Math.sin(this.t * 2.3);
  }
}
Object.assign(Player.prototype, Rope);
