// Bäume, Büsche, Felsen: nahe Modelle plus ferne Bildkarten
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { M, T, impostorMat, unpack } from './look.js';
import baeume from '../models/baeume.js';
import { rng } from './world.js';

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
function species(k) { // aus Blender: nahe und mittlere Fassung
  const L = Object.values(baeume[k]).map(l => [unpack(l.laub), unpack(l.holz)]), p = L[0][0].attributes.position; let w = 0, h = 0; for (let i = 0; i < p.count; i++) { w = Math.max(w, Math.abs(p.getX(i))); h = Math.max(h, p.getY(i)); }
  return { lod: L, w: w * 2 + .2, h: h + .1 };
}
export class Flora {
  constructor(scene, renderer, list) { // list: { k, x, y, z, s }
    this.types = {}; this.scene = scene; const r = rng(77); this.last = new THREE.Vector3(1e9, 0, 0); this.near = 40;
    for (const k of ['eiche', 'birke']) this.types[k] = { ...species(k), items: [] };
    for (const b of list) { const v = .8 + r() * .3; this.types[b.k].items.push({ ...b, sy: b.s * (.9 + r() * .2), a: r() * 6.283, c: [v * .95, v, v * .9], h: r() }); }
    const inst = (g, m, n) => { const o = new THREE.InstancedMesh(g, m, n); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.setColorAt(0, new THREE.Color(1, 1, 1)); scene.add(o); return o; };
    for (const [k, t] of Object.entries(this.types)) {
      t.lv = [14, 60].map((cap, i) => ({ cap, n: 0, meshes: [inst(t.lod[i][0], M[k], cap), inst(t.lod[i][1], M['rinde_' + k], cap)] }));
      const [c, n] = this.shoot(renderer, t, k), n1 = Math.max(1, t.items.length); t.far = inst(this.crossGeo(t), impostorMat(c, n), n1); t.far.castShadow = false; t.lv.push({ cap: n1, n: 0, meshes: [t.far] });
      for (const it of t.items) it.m = new THREE.Matrix4().compose(v3(it.x, it.y, it.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, it.a, 0)), v3(it.s, it.sy, it.s)).elements.slice();
    }
  }
  crossGeo(t) {
    const g = []; for (let i = 0; i < 1; i++) { const p = new THREE.PlaneGeometry(t.w, t.h, 2, 2); p.translate(0, t.h / 2, 0); const q = p.attributes.position, n = p.attributes.normal; for (let j = 0; j < q.count; j++) { const x = q.getX(j) / t.w * 2; const l = Math.hypot(x * .9, .75, .45); n.setXYZ(j, x * .9 / l, .75 / l, .45 / l); } p.rotateY(i * Math.PI / 2); g.push(p); } return mergeGeometries(g);
  }
  shoot(renderer, t, k) { // Baum einmal fotografieren: Farbe und Normalen für die Ferne
    const s = new THREE.Scene(), cam = new THREE.OrthographicCamera(-t.w / 2, t.w / 2, t.h, 0, .1, 60), c = new THREE.Color(), a = renderer.getClearAlpha(); cam.position.z = 30; renderer.getClearColor(c);
    const nm = map => new THREE.ShaderMaterial({ side: 2, uniforms: { map: { value: map } }, vertexShader: 'varying vec3 n;varying vec2 u;void main(){n=normal;u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 n;varying vec2 u;uniform sampler2D map;void main(){if(texture2D(map,u).a<.34)discard;vec3 m=normalize(n);gl_FragColor=vec4(m*.5+.5,1.);}' });
    const out = [[new THREE.MeshBasicMaterial({ map: T[k], alphaTest: .34, side: 2, vertexColors: true }), new THREE.MeshBasicMaterial({ map: T['rinde_' + k] })], [nm(T[k]), nm(T['rinde_' + k])]].map((m, i) => {
      const rt = new THREE.WebGLRenderTarget(512, 768, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 }); s.clear(); s.add(new THREE.Mesh(t.lod[0][0], m[0]), new THREE.Mesh(t.lod[0][1], m[1]));
      renderer.setClearColor(i ? new THREE.Color().setRGB(.5, .85, .65) : new THREE.Color().setRGB(...{ fichte: [.025, .034, .015], eiche: [.036, .052, .013], birke: [.06, .072, .018] }[k]), 0); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(s, cam); return rt.texture;
    }); renderer.setRenderTarget(null); renderer.setClearColor(c, a); return out;
  }
  update(cam, dir, force) {
    const p = cam.position; this.dir ??= new THREE.Vector3(9, 0, 0);
    if (!force && this.last.distanceToSquared(p) < 9 && this.dir.dot(dir) > .985) return; this.last.copy(p); this.dir.copy(dir);
    const dl = Math.hypot(dir.x, dir.z) || 1, fx = dir.x / dl, fz = dir.z / dl, steep = Math.abs(dir.y) > .75, B = this.B ??= [[], [], []];
    for (const t of Object.values(this.types)) {
      for (const b of B) b.length = 0; const last = t.lv.length - 1;
      for (const it of t.items) {
        const dx = it.x - p.x, dz = it.z - p.z, d = Math.hypot(dx, dz), vis = steep || dx * fx + dz * fz > d * .42; if (!vis && d > (t.lod ? 30 : 12)) continue;
        if (t.lod) { const e = d / Math.max(1, it.s * .8); B[e < this.near * .36 ? 0 : e < this.near ? 1 : 2].push([d, it]); } else if (d < (t.rock ? 40 + it.s * 210 : this.near * 1.35)) B[0].push([d, it]);
      }
      t.lv.forEach((l, i) => {
        const b = B[i]; if (b.length > l.cap) { b.sort((x, y) => x[0] - y[0]); if (i < last) B[i + 1].push(...b.splice(l.cap)); else b.length = l.cap; }
        b.forEach(([, it], a) => { for (const m of l.meshes) { m.instanceMatrix.array.set(it.m, a * 16); m.instanceColor.array.set(it.c, a * 3); } });
        for (const m of l.meshes) { m.count = b.length; m.visible = b.length > 0; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; }
      });
    }
  }
}
