// Aussehen: Himmel, Dunst, Texturen, Materialien, Nachbearbeitung
import * as THREE from 'three';
import { SUN, MR, HALF, city, glow, noise, fbm, ridged, rng, clamp } from './world.js';

const f = x => x.toFixed(5);
export const SKY = /* glsl */`
#ifndef SKYFN
#define SKYFN
const vec3 SUND = vec3(${SUN.map(f).join(',')});
vec3 skyColor(vec3 d){
  float y=max(d.y,0.), mu=max(dot(d,SUND),0.);
  vec3 c=mix(vec3(.46,.43,.50),vec3(.040,.095,.25),1.-exp(-y*3.2));
  c=mix(c,vec3(1.10,.55,.27),pow(mu,4.)*.72*exp(-y*2.6));
  c+=vec3(1.,.72,.40)*(pow(mu,40.)*.45+pow(mu,350.)*1.3);
  return c;
}
vec3 aerial(vec3 col, vec3 v, float camY){
  float d=length(v); vec3 dir=v/max(d,.001);
  float b=.0075, k=b*v.y, hf=exp(-b*max(camY,0.))*(abs(k)<.001?1.:(1.-exp(-k))/k);
  float a=1.-exp(-d*.00150*hf);
  vec3 fc=skyColor(normalize(vec3(dir.x,max(dir.y,0.)*.5+.03,dir.z)));
  return mix(col,fc*.92,clamp(a,0.,1.));
}
#endif
`;
const C = THREE.ShaderChunk;
C.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogV;\n#endif';
C.fog_vertex = '#ifdef USE_FOG\nvFogV=transpose(mat3(viewMatrix))*mvPosition.xyz;\n#endif';
C.fog_pars_fragment = '#ifdef USE_FOG\nvarying vec3 vFogV;\n' + SKY + '\n#endif';
const CITYU = 'uniform sampler2D tCity,tGlow;\nvec4 cityAt(vec2 p){return texture2D(tCity,(p+256.)/512.);}\n';
C.fog_pars_fragment = C.fog_pars_fragment.replace('#endif', '#endif') + '\n#ifndef CITYFN\n#define CITYFN\n' + CITYU + '#endif';
// Licht in der Stadt: Fernschatten, Himmelsanteil in Straßenschluchten, Schein von Läden und Schildern
C.lights_fragment_begin = `float cS=1.,cA=1.;vec3 cG=vec3(0.);
#ifdef USE_FOG
{vec3 w=cameraPosition+vFogV,n=inverseTransformDirection(normal,viewMatrix);vec2 q=w.xz+n.xz*1.4;vec4 m=cityAt(q);float o=step(max(abs(q.x),abs(q.y)),254.);cS=mix(1.,smoothstep(-1.8,2.2,w.y-m.r),o);cA=mix(1.,mix(m.g,1.,clamp((w.y-1.6)/m.b,0.,1.)),o);cG=texture2D(tGlow,(q+256.)/512.).rgb*exp(-max(w.y-1.6,0.)/7.)*o;}
#endif
` + C.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color*=cS;');
C.lights_fragment_end += '\nreflectedLight.indirectDiffuse=reflectedLight.indirectDiffuse*cA+material.diffuseColor*cG*(.32+.75*abs(inverseTransformDirection(normal,viewMatrix).y));reflectedLight.indirectSpecular*=mix(cA,1.,.15);';
export const cityU = s => { s.uniforms.tCity = { value: T.city }; s.uniforms.tGlow = { value: T.glow }; };
THREE.MeshStandardMaterial.prototype.onBeforeCompile = cityU; THREE.MeshBasicMaterial.prototype.onBeforeCompile = cityU;
C.fog_fragment = '#ifdef USE_FOG\ngl_FragColor.rgb=aerial(gl_FragColor.rgb,vFogV,cameraPosition.y);\n#endif';

/* ---------- Texturen ---------- */
export const T = {};
const tex = (data, n, o = {}) => { const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, o.type || THREE.UnsignedByteType); t.wrapS = t.wrapT = o.wrap || THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = o.mip === false ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter; t.generateMipmaps = o.mip !== false; t.anisotropy = 8; if (o.srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };

export async function makeTextures(step) {
  const n = 512, rock = new Float32Array(n * n), gr = new Float32Array(n * n), wave = new Float32Array(n * n), D = new Uint8Array(n * n * 4), Nn = new Uint8Array(n * n * 4), W = new Uint8Array(n * n * 4), r = rng(5);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n, v = y / n, k = y * n + x, wx = u * 4 + .35 * noise(u * 8, v * 8, 8), wy = v * 4 + .35 * noise(u * 8 + 3, v * 8 + 5, 8);
    const crack = Math.min(1, Math.abs(fbm(wx, wy, 3, 4)) * 9);
    rock[k] = clamp(.30 + .22 * ridged(wx, wy, 6, 4) + .55 * fbm(wx * 2, wy * 2, 6, 8) + .32 * fbm(u * 32, v * 32, 4, 32) - .10 * (1 - crack), 0, 1);
    gr[k] = clamp(.5 + .55 * fbm(u * 24, v * 24, 4, 24) + .25 * fbm(u * 6, v * 6, 3, 6), 0, 1);
    wave[k] = fbm(u * 6 + .3 * noise(u * 6, v * 6, 6), v * 6, 5, 6);
    D[k * 4 + 2] = 255 * clamp(.5 + .75 * fbm(u * 4 + 11, v * 4, 6, 4), 0, 1); D[k * 4 + 3] = 255 * clamp(.5 + .5 * noise(u * 128, v * 128, 128) + (r() - .5) * .3, 0, 1);
  }
  await step('Beton, Glas und Asphalt …', .4);
  const g = (F, x, y) => F[((y + n) % n) * n + (x + n) % n], enc = v => 255 * clamp(v * .5 + .5, 0, 1);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const k = (y * n + x) * 4; D[k] = 255 * rock[k / 4]; D[k + 1] = 255 * gr[k / 4];
    Nn[k] = enc((g(rock, x - 1, y) - g(rock, x + 1, y)) * 7); Nn[k + 1] = enc((g(rock, x, y - 1) - g(rock, x, y + 1)) * 7);
    Nn[k + 2] = enc((g(gr, x - 1, y) - g(gr, x + 1, y)) * 4); Nn[k + 3] = enc((g(gr, x, y - 1) - g(gr, x, y + 1)) * 4);
    W[k] = enc((g(wave, x - 1, y) - g(wave, x + 1, y)) * 9); W[k + 1] = enc((g(wave, x, y - 1) - g(wave, x, y + 1)) * 9); W[k + 2] = 255 * clamp(wave[k / 4] + .5, 0, 1); W[k + 3] = 255;
  }
  T.D = tex(D, n); T.N = tex(Nn, n); T.W = tex(W, n);
  const F = new Uint8Array(64 * 64 * 4); for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const a = x / 64 * 50.265, b = y / 64 * 50.265; F.set([enc(.35 * Math.cos(a) * Math.sin(b) + .1 * (r() - .5)), enc(.35 * Math.cos(b) * Math.sin(a) + .1 * (r() - .5)), 250, 255], (y * 64 + x) * 4); } T.F = tex(F, 64); T.F.repeat.set(5, 5);
}
export function bakeMaps() {
  const half = F => { const o = new Uint16Array(F.length); for (let i = 0; i < o.length; i++) o[i] = THREE.DataUtils.toHalfFloat(F[i]); const t = tex(o, MR, { type: THREE.HalfFloatType, mip: false, wrap: THREE.ClampToEdgeWrapping }); t.anisotropy = 1; return t; };
  T.city = half(city); T.glow = half(glow);
}
// Leuchtschilder: ein Bogen mit acht senkrechten und acht waagerechten Schildern
export function makeSigns() {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const x = c.getContext('2d'); x.fillStyle = '#020204'; x.fillRect(0, 0, 1024, 1024); x.textAlign = 'center'; x.textBaseline = 'middle';
  const col = ['#ff9b45', '#4fd8ff', '#ff4f9a', '#8dff9e', '#fff1dc', '#ff5a3c', '#7fa6ff', '#ffd24a'], neon = (t, X, Y, f, k) => { x.font = f; x.shadowColor = k; x.shadowBlur = 22; x.fillStyle = k; x.fillText(t, X, Y); x.shadowBlur = 6; x.fillStyle = '#fff'; x.globalAlpha = .55; x.fillText(t, X, Y); x.globalAlpha = 1; };
  ['HOTEL', 'NUDELN', 'ORBIT', 'KINO', 'HELIX', 'BAR 27', 'LUMEN', 'ARKADE'].forEach((t, i) => { const X = i * 128, k = col[i]; x.save(); x.beginPath(); x.rect(X, 0, 128, 512); x.clip(); x.shadowBlur = 14; x.shadowColor = k; x.strokeStyle = k; x.lineWidth = 5; x.strokeRect(X + 12, 12, 104, 488); const h = Math.min(92, 460 / t.length); [...t].forEach((l, j) => neon(l, X + 64, 256 + (j - (t.length - 1) / 2) * h, `700 ${h * .92}px "Arial Narrow",Arial,sans-serif`, k)); x.restore(); });
  ['NACHTMARKT', 'KAFFEE 24 H', 'APOTHEKE', 'SYNTHWERK', 'MAGNETBAHN', 'RAMEN', 'AERO MOBIL', 'BLUMEN'].forEach((t, i) => { const X = (i >> 2) * 512, Y = 1024 - (i % 4 + 1) * 128, k = col[(i * 3 + 1) % 8]; x.save(); x.beginPath(); x.rect(X, Y, 512, 128); x.clip(); neon(t, X + 256, Y + 68, `700 ${Math.min(84, 760 / t.length)}px "Arial Narrow",Arial,sans-serif`, k); x.shadowBlur = 12; x.shadowColor = k; x.fillStyle = k; x.fillRect(X + 20, Y + 116, 472, 4); x.restore(); });
  const t = T.sign = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
}

// Bilder aus Blender: links Farbe, rechts Deckkraft oder Relief
const image = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(Error('Bild fehlt: ' + src)); i.src = src; });
const halves = i => { const w = i.width / 2, h = i.height, c = document.createElement('canvas'); c.width = w * 2; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(i, 0, 0); const flip = d => { const o = new Uint8Array(d.length), r = w * 4; for (let y = 0; y < h; y++) o.set(d.subarray((h - 1 - y) * r, (h - y) * r), y * r); return o; }; return [0, w].map(k => flip(x.getImageData(k, 0, w, h).data)).concat(w, h); };
const dt = (d, w, h, srgb, wrap) => { const t = tex(d, w, { srgb, wrap }); t.image = { data: d, width: w, height: h }; return t; };
export async function loadImages() {
  const K = ['eiche', 'birke'], I = await Promise.all([...K, ...K.map(k => 'rinde_' + k)].map(k => image(`models/${k}.jpg`)));
  K.forEach((k, n) => {
    const [c, a, w, h] = halves(I[n]); for (let q = 3; q < c.length; q += 4) c[q] = a[q - 1]; T[k] = dt(c, w, h, true, THREE.ClampToEdgeWrapping);
    const [b, m, u, v] = halves(I[n + K.length]); T['rinde_' + k] = dt(b, u, v, true); T['relief_' + k] = dt(m, u, v, false);
  });
  const load = (f, srgb) => new THREE.TextureLoader().loadAsync('models/' + f).then(t => { t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; });[T.figC, T.figN] = await Promise.all([load('figur_farbe.jpg', true), load('figur_normal.jpg')]);
}
// Geometrie aus den Blender-Modulen entpacken
export function unpack(d) {
  const raw = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer, P = new Uint16Array(raw(d.p)), Q = new Uint16Array(raw(d.u)), p = new Float32Array(d.n * 3), u = new Float32Array(d.n * 2), g = new THREE.BufferGeometry();
  for (let i = 0; i < d.n; i++) { for (let k = 0; k < 3; k++) p[i * 3 + k] = d.lo[k] + P[i * 3 + k] / 65535 * d.s[k]; for (let k = 0; k < 2; k++) u[i * 2 + k] = d.ul[k] + Q[i * 2 + k] / 65535 * d.us[k]; }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); const m = new Int8Array(raw(d.m)), n = new Float32Array(m.length); for (let i = 0; i < m.length; i++) n[i] = m[i] / 127; g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  g.setIndex(new THREE.BufferAttribute(d.n > 65535 ? new Uint32Array(raw(d.i)) : new Uint16Array(raw(d.i)), 1)); if (d.c) { const c = new Uint8Array(raw(d.c)), o = new Float32Array(d.n * 3); for (let i = 0; i < d.n; i++) o[i * 3] = o[i * 3 + 1] = o[i * 3 + 2] = c[i] / 255; g.setAttribute('color', new THREE.BufferAttribute(o, 3)); }
  if (d.j) { g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(raw(d.j)), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(raw(d.w)), 4, true)); d.g.forEach(q => g.addGroup(...q)); }
  return g;
}

/* ---------- Materialien ---------- */
export const U = { t: { value: 0 } };
const PARS = /* glsl */`
uniform sampler2D tD,tN; varying vec3 vW,vWN;
float h1(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
vec3 rockN(vec3 p,vec3 w,vec3 n,float s){vec2 a=texture2D(tN,p.zy).xy*2.-1.,b=texture2D(tN,p.xz).xy*2.-1.,c=texture2D(tN,p.xy).xy*2.-1.;return normalize(n+s*(vec3(0.,a.y,a.x)*w.x+vec3(b.x,0.,b.y)*w.y+vec3(c.xy,0.)*w.z));}
vec4 triD(vec3 p,vec3 w){return texture2D(tD,p.zy)*w.x+texture2D(tD,p.xz)*w.y+texture2D(tD,p.xy)*w.z;}
`;
const VERT = `vec4 wq=vec4(transformed,1.);vec3 wn=objectNormal;
vW=(modelMatrix*wq).xyz;vWN=normalize(mat3(modelMatrix)*wn);`;
const put = (s, a, b) => { if (!s.includes(a)) throw Error('Shader-Stelle fehlt: ' + a); return s.replace(a, () => b); };

// Grundgerüst: body setzt diffuseColor, ro (Rauheit), mt (Metall), em (Leuchten), wet (Spiegelanteil), nn (Normale)
function surface(opts, body) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, ...opts });
  m.onBeforeCompile = s => {
    cityU(s); Object.assign(s.uniforms, { tD: { value: T.D }, tN: { value: T.N } });
    s.vertexShader = put(put(put(s.vertexShader, '#include <common>', '#include <common>\nvarying vec3 vW,vWN;varying vec2 vU;'), '#include <begin_vertex>', '#include <begin_vertex>\n' + VERT + 'vU=uv;'), '#include <uv_vertex>', '#include <uv_vertex>');
    let g = put(s.fragmentShader, '#include <common>', '#include <common>\nvarying vec2 vU;' + PARS);
    g = put(g, '#include <map_fragment>', 'float ro=.9,mt=0.,wet=0.;vec3 em=vec3(0.),gn=normalize(vWN),nn=gn;float ds=distance(vW,cameraPosition);vec3 V=(vW-cameraPosition)/ds;{' + body + '}'); g = put(g, '#include <color_fragment>', '');
    g = put(g, '#include <roughnessmap_fragment>', 'float roughnessFactor=ro;'); g = put(g, '#include <metalnessmap_fragment>', 'float metalnessFactor=mt;');
    g = put(g, '#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(nn,0.)).xyz);'); g = put(g, '#include <emissivemap_fragment>', 'totalEmissiveRadiance+=em;');
    s.fragmentShader = put(g, '#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a=1.-clamp(wet,0.,.95);');
  };
  m.customProgramCacheKey = () => body; return m;
}
const FASSADE = /* glsl */`
  vec2 id=floor(vU),f=fract(vU),fw=max(fwidth(vU),vec2(1e-4)); float sd=vColor.r,st=floor(vColor.g*8.),cw=vColor.b*8.; bool shop=id.y<.5; float fh=shop?4.2:3.15;
  vec3 Tn=vec3(gn.z,0.,-gn.x); float um=dot(vW,Tn); vec2 key=id+vec2(floor(sd*911.)+gn.x*37.,gn.z*53.);
  vec2 lo=vec2(.02,.20),hi=vec2(.02,.025); if(st>2.5){lo=vec2(.09,.16);hi=vec2(.09,.08);}else if(st>1.5){lo=vec2(.24,.24);hi=vec2(.24,.15);}else if(st>.5){lo=vec2(.035,.29);hi=vec2(.035,.13);} if(shop){lo=vec2(.025,.07);hi=vec2(.025,.20);}
  vec2 a0=clamp((f-lo)/fw+.5,0.,1.),a1=clamp((1.-hi-f)/fw+.5,0.,1.); float cov=(1.-lo.x-hi.x)*(1.-lo.y-hi.y),det=1.-smoothstep(.30,1.0,max(fw.x,fw.y)),win=mix(cov,a0.x*a0.y*a1.x*a1.y,det);
  if(st>.5&&!shop&&st<2.5)win*=1.-det*(1.-smoothstep(.010,.010+fw.x,abs(f.x-.5)));
  float r1=h1(key),r2=h1(key+7.3),r3=h1(key+13.7),r4=h1(vec2(floor(id.x/3.),id.y)+key.yx*0.+sd*77.),pl=st<.5?.20+.30*sd:.24+.30*fract(sd*7.);
  float sid=floor(id.x/3.),s1=h1(vec2(sid,sd*91.)+gn.xz*17.),shut=shop?step(s1,.24):0.; float lit=shop?1.-shut:step(1.-pl,mix(r1,r4,.55)); vec3 warm=vec3(1.,.66,.36),cool=vec3(.62,.82,1.),lc=mix(warm,cool,step(.72,fract(sd*13.+r3*.35)));
  int ni=int(sd*4.); vec3 neon=ni==0?vec3(1.,.62,.30):ni==1?vec3(.30,.85,1.):ni==2?vec3(1.,.28,.62):vec3(.55,1.,.62); if(shop)lc=mix(vec3(1.,.80,.58),neon,.10+.55*step(.7,s1));
  vec3 avg=lc*(shop?.26:pl*.17),E=avg*cov;
  if(det>.02&&win>.01){
    vec3 rd=vec3(dot(V,Tn)+1e-4,V.y+1e-4,max(-dot(V,gn),.03)),p0=vec3(f.x*cw,f.y*fh,0.); float dep=shop?6.5:3.6+2.6*r2;
    float tx=((rd.x>0.?cw:0.)-p0.x)/rd.x,ty=((rd.y>0.?fh-.12:.04)-p0.y)/rd.y,tz=dep/rd.z,t=min(tx,min(ty,tz)); vec3 P=p0+rd*t; vec3 wc=mix(vec3(.62,.58,.52),mix(vec3(.55,.35,.24),vec3(.30,.42,.50),r3),step(.6,r2)*.7),rm;
    if(t==ty){rm=rd.y>0.?vec3(.55)+vec3(5.)*step(abs(P.x/cw-.5),.20)*step(abs(fract(P.z*.42)-.5),.13):vec3(.20,.15,.11)*(.8+.3*step(.5,fract(P.x*2.)));}
    else if(t==tz){vec2 q=P.xy*vec2(1.1,1.6);float s=h1(floor(q)+key);rm=wc*(.55+.65*s*step(.12,fract(q.x))*step(.10,fract(q.y)));if(shop)rm=mix(rm*.5,vec3(h1(floor(q*vec2(5.,3.))+3.),h1(floor(q*vec2(5.,3.))+5.),h1(floor(q*vec2(5.,3.))+9.))*.4+.1,step(.18,fract(q.y*1.5))*step(q.y,4.2)*step(.1,fract(q.x*5.)));}
    else{rm=wc*.8;if(shop){vec2 q=vec2(P.z*(3.+5.*h1(vec2(floor(P.y*2.2),key.x))),P.y*2.2);float b=step(.16,fract(q.y))*step(.14,fract(q.x))*step(P.y,2.5)*step(.25,h1(floor(q)+key+2.));vec3 pr=vec3(h1(floor(q)+1.),h1(floor(q)+2.),h1(floor(q)+4.));pr=mix(vec3(dot(pr,vec3(.33))),pr,.42)*(.25+.6*h1(floor(q)+6.));rm=mix(wc*(P.y<2.5?.28:.6),pr,b);}}
    float tq=dep*.42/rd.z; if(tq<t){vec2 q=(p0+rd*tq).xy;float s=h1(vec2(floor(q.x*1.4),key.x+key.y));if(q.y<.25+1.25*s&&fract(q.x*1.4)>.12)rm=wc*.10;}
    if(shop){float tm=.9/rd.z;if(tm<t){vec3 q=p0+rd*tm;float cx=cw*(.3+.4*r2),bx=abs(q.x-cx),hh=1.72;float bod=step(bx,.10+.13*smoothstep(1.45,1.2,q.y)*smoothstep(.75,1.1,q.y)+.06*step(q.y,.8))*step(q.y,1.46)+step(length((q.xy-vec2(cx,1.60))*vec2(1.25,1.)),.125);if(r3>.35&&bod>.5)rm=mix(vec3(.10,.09,.10),vec3(h1(key+1.),h1(key+2.),h1(key+3.))*.6,step(.8,q.y)*step(q.y,1.4))*(.8+.8*smoothstep(.2,.0,bx));if(q.y<.38)rm=wc*.35;}}
    rm*=1.-.085*P.z; vec3 I=rm*lc*(lit*(shop?.72+.35*r2:.80)+.012);
    if(!shop&&r3>.45){float b=1.-hi.y-(r3-.45)*1.05*(1.-lo.y);float bl=smoothstep(b-fw.y,b+fw.y,f.y);I=mix(I,lc*(lit*.30+.010)*(.75+.25*step(.3,fract(f.y*26.))),bl);}
    if(shop&&shut>.5){float sl=fract(f.y*30.);I=vec3(.030,.031,.034)*(.5+sl)*(.7+.6*texture2D(tD,vec2(um,vW.y)*.4).g);if(r2>.5)I+=neon*.05*step(.63,texture2D(tD,vec2(um,vW.y)*.12+r1).r);} I*=smoothstep(0.,.05,1.-hi.y-f.y)*.6+.4; E=mix(E,I*win,det);
  }
  vec3 w3=pow(abs(gn),vec3(4.));w3/=w3.x+w3.y+w3.z; vec4 a=triD(vW*.31,w3),b=triD(vW*.05,w3); float sk=texture2D(tD,vec2(um*.21,vW.y*.016)).b;
  int ci=int(fract(sd*5.3)*5.); vec3 wl=ci==0?vec3(.36,.35,.33):ci==1?vec3(.50,.47,.42):ci==2?vec3(.24,.135,.095):ci==3?vec3(.15,.16,.175):vec3(.38,.31,.24); float wr=.82;
  if(st<.5){wl=vec3(.055,.06,.068);wr=.35;mt=.7;} if(st>2.5){wl=mix(vec3(.10,.11,.125),wl*.7,.35);wr=.42;mt=.45;}
  if(shop)wl*=.55; wl*=(.72+.5*a.r)*(.66+.62*sk); wl*=1.-.35*smoothstep(.62,.35,b.b);
  vec2 jd=min(f,1.-f)*vec2(cw,fh); float jt=(1.-smoothstep(.012,.03,min(jd.x,jd.y)))*(1.-smoothstep(12.,60.,ds)); wl*=1.-.5*jt;
  float sill=smoothstep(0.,.05,lo.y-f.y)*smoothstep(.20,.05,lo.y-f.y); wl*=1.-.28*sill*det*(.4+a.g);
  vec3 gl=st<.5?mix(vec3(.16,.21,.25),vec3(.26,.20,.14),step(.75,fract(sd*3.7))):vec3(.10,.12,.14); float gm=st<.5?.75:.45;
  diffuseColor.rgb=mix(wl,gl,win); ro=mix(wr,mix(.07,.5,shut),win); mt=mix(mt,gm,win); em=E*1.15;
  vec3 tilt=vec3(h1(key+21.)-.5,h1(key+31.)-.5,h1(key+41.)-.5)*.022*det; nn=normalize(mix(rockN(vW*.31,w3,gn,.16*(1.-smoothstep(10.,50.,ds))),gn+tilt,win));`;
const NASS = /* glsl */`
  float nv=clamp(-V.y,0.,1.),Fr=.025+.975*pow(1.-nv,5.); float up=smoothstep(.8,.95,gn.y);`;
export const M = {};
export function makeMaterials() {
  M.facade = surface({}, FASSADE);
  M.ground = surface({}, NASS + /* glsl */`
    float k=step(.25,vColor.r),nah=1.-smoothstep(3.,22.,ds); vec4 t=texture2D(tD,vW.xz*.41),z=texture2D(tD,vW.xz*1.9),l=texture2D(tD,vW.xz*.017); float mu=texture2D(tD,vW.xz*.043).b;
    vec3 c=vec3(.040,.041,.044)*(.65+.75*mix(.5,z.a,nah))*(.7+.6*t.g); float patchy=smoothstep(.55,.57,texture2D(tD,floor(vW.xz*.11)*.137).b);c*=1.-.25*patchy; c*=1.-.45*smoothstep(.25,.10,t.r)*nah;
    vec2 g=vW.xz/vec2(1.2,.8);g.x+=.5*mod(floor(g.y),2.);vec2 gf=fract(g),ge=min(gf,1.-gf)*vec2(1.2,.8);float gj=1.-smoothstep(.006,.02+ds*.001,min(ge.x,ge.y)),gh=h1(floor(g)); gj*=1.-smoothstep(15.,45.,ds);
    vec3 sw=vec3(.150,.146,.140)*(.72+.42*gh)*(.7+.6*t.g)*(.85+.3*z.a*nah);sw*=1.-.6*gj; float gum=smoothstep(.80,.84,texture2D(tD,vW.xz*.77+.3).r);sw*=1.-.25*gum; c=mix(c,sw,k);
    float pu=smoothstep(.50,.60,mu*.72+l.b*.30+(t.g-.5)*.16-.02*k); pu*=1.-.35*k; float damp=.35+.65*smoothstep(.35,.6,l.b);
    c*=mix(1.,.62,damp*.6)*mix(1.,.45,pu); ro=mix(mix(.80,.40,damp),.05,pu); wet=Fr*mix(.22*damp,1.,pu)*up;
    diffuseColor.rgb=c; vec2 n2=(texture2D(tN,vW.xz*.41).zw*2.-1.)*.5+(texture2D(tN,vW.xz*1.9).zw*2.-1.)*nah*.8; nn=normalize(vec3(n2.x*.42*(1.-pu)+gj*.0,1.,n2.y*.42*(1.-pu)));`);
  M.roof = surface({}, NASS + /* glsl */`
    float nah=1.-smoothstep(3.,20.,ds); vec4 t=texture2D(tD,vW.xz*.33),z=texture2D(tD,vW.xz*2.3); float mu=texture2D(tD,vW.xz*.051+.37).b; vec2 g=vW.xz/vec2(2.4,1.2),ge=min(fract(g),1.-fract(g))*vec2(2.4,1.2);float gj=(1.-smoothstep(.01,.035,min(ge.x,ge.y)))*(1.-smoothstep(14.,40.,ds));
    vec3 c=vec3(.175,.170,.162)*vColor.r*(.62+.7*t.r)*(.75+.5*mix(.5,z.a,nah))*(.85+.3*h1(floor(g)))*(1.-.45*gj); float pu=smoothstep(.52,.60,mu+(t.g-.5)*.14); c*=mix(1.,.5,pu); ro=mix(.82,.05,pu); wet=Fr*pu*up;
    diffuseColor.rgb=c; vec2 n2=(texture2D(tN,vW.xz*.33).xy*2.-1.)*.4+(texture2D(tN,vW.xz*2.3).zw*2.-1.)*nah*.7; nn=normalize(vec3(n2.x*.4*(1.-pu),1.,n2.y*.4*(1.-pu)));`);
  M.conc = surface({}, /* glsl */`
    vec3 w=pow(abs(gn),vec3(4.));w/=w.x+w.y+w.z; float nah=1.-smoothstep(3.,16.,ds); vec4 a=triD(vW*.33,w),b=triD(vW*.06,w),d=triD(vW*1.9,w); float sk=texture2D(tD,vec2((vW.x+vW.z)*.23,vW.y*.02)).b;
    diffuseColor.rgb=vec3(.30,.292,.275)*vColor.r*(.70+.55*a.r)*(.7+.55*mix(b.b,sk,1.-abs(gn.y)))*mix(1.,.72+.56*d.r,nah); ro=.86; nn=normalize(rockN(vW*.33,w,gn,.35)+rockN(vW*1.9,w,gn,.5)*.5*nah);`);
  M.paint = surface({}, /* glsl */`
    vec3 w=pow(abs(gn),vec3(4.));w/=w.x+w.y+w.z; vec4 a=triD(vW*.9,w),b=triD(vW*.17,w); float ru=smoothstep(.70,.86,a.r*.55+b.b*.55); diffuseColor.rgb=mix(vColor*(.75+.35*b.b),vec3(.12,.055,.03)*(.6+a.g),ru*.85)*(1.-.3*smoothstep(.4,.9,gn.y)*b.g); ro=mix(.38+.25*b.b,.92,ru); mt=.05;`);
  M.metal = surface({}, /* glsl */`
    vec3 w=pow(abs(gn),vec3(4.));w/=w.x+w.y+w.z; vec4 a=triD(vW*1.1,w),b=triD(vW*.2,w); diffuseColor.rgb=vec3(.92,.95,1.)*vColor*(.7+.5*b.b); ro=.34+.35*a.g; mt=.75;`);
  M.grate = surface({ polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }, /* glsl */`
    vec2 g=abs(fract(vW.xz*vec2(14.,5.))-.5);float l=mix(max(smoothstep(.28,.36,g.x),smoothstep(.40,.44,g.y)),.45,smoothstep(3.,12.,ds)); diffuseColor.rgb=vec3(.20,.21,.22)*(.12+l); ro=.5; mt=.6*l;`);
  // Innenräume: Lampen sind fest eingerechnet, uv = (Art + Lichtton, Fußbodenhöhe)
  M.innen = surface({}, /* glsl */`
    float k=floor(vU.x+.001),tn=fract(vU.x+.001),H=vW.y-vU.y;vec3 w=pow(abs(gn),vec3(4.));w/=w.x+w.y+w.z;vec4 a=triD(vW*.45,w),b=triD(vW*1.7,w);vec3 c=vColor*(.82+.3*a.r);ro=.75;float nah=1.-smoothstep(3.,12.,ds);
    if(k==1.&&gn.y>.5){vec2 g=vW.xz/vec2(.17,2.1);g.y+=h1(vec2(floor(g.x),3.))*7.;vec2 e=min(fract(g),1.-fract(g))*vec2(.17,2.1);c=vColor*(.62+.6*h1(floor(g)))*(.8+.45*texture2D(tD,vW.xz*vec2(3.1,.35)).r)*(1.-.6*nah*(1.-smoothstep(.002,.006,min(e.x,e.y))));ro=.5;}
    if(k==3.&&gn.y>.5){vec2 g=vW.xz/.62,e=min(fract(g),1.-fract(g))*.62;c=vColor*(.85+.2*h1(floor(g)))*(.85+.25*a.r)*(1.-.45*nah*(1.-smoothstep(.003,.008,min(e.x,e.y))));ro=.42;}
    if(k==2.&&abs(gn.y)<.5){float um=dot(vW,vec3(gn.z,0.,-gn.x)),rw=floor((H-.06)*2.4),fr=fract((H-.06)*2.4);vec2 q=vec2(um*(4.+9.*h1(vec2(rw,floor(um*.55)))),rw);float id=h1(floor(q)),hh=.45+.42*h1(floor(q)+7.),bd=smoothstep(.04,.09,fract(q.x))*smoothstep(.96,.91,fract(q.x))*step(fr,hh)*step(.08,id);vec3 p=vec3(h1(floor(q)+1.),h1(floor(q)+2.),h1(floor(q)+4.));p=mix(vec3(dot(p,vec3(.33))),p,.6)*(.22+.55*h1(floor(q)+6.));float lab=step(abs(fr/hh-.5),.16)*step(.45,h1(floor(q)+11.));p=mix(p,vec3(.7,.68,.62)*(.5+.5*step(.4,fract(q.x*5.+id*9.))),lab*.7);c=mix(vec3(.045,.04,.035),p*(.7+.3*smoothstep(0.,.25,fract(q.x))),bd);}
    if(k==5.)c*=.75+.45*b.r;
    vec2 p2=(fract(vW.xz/3.6)-.5)*3.6;float sp=exp(-dot(p2,p2)*.42),L=gn.y>.5?.34+.52*sp:gn.y<-.5?.36+.55*exp(-dot(p2,p2)*1.6):.30+.24*smoothstep(0.,2.2,H)+.20*sp;L*=.72+.28*smoothstep(0.,.35,H+max(gn.y,0.));
    vec3 lc=tn>.3?vec3(.86,.96,1.08):vec3(1.14,.92,.68);em=c*lc*L*1.25;diffuseColor.rgb=c*.30;
    if(k==4.){em=vColor*1.4;diffuseColor.rgb=vec3(0.);}
    if(k==6.){vec2 q=vec2(dot(vW,vec3(gn.z,0.,-gn.x))*26.,H*34.);float ln=step(.35,fract(q.y))*step(h1(vec2(floor(q.y),floor(q.x/22.))),.75)*step(.18,h1(floor(q)));em=vColor*(.22+.85*ln);diffuseColor.rgb=vec3(0.);}`);
  M.innenwand = surface({}, /* glsl */`
    vec2 id=floor(vU),f=fract(vU);float st=floor(vColor.g*8.),cw=vColor.b*8.,sd=vColor.r;bool shop=id.y<.5;float fh=shop?4.2:3.15;vec2 lo=vec2(.02,.20),hi=vec2(.02,.025);if(st>2.5){lo=vec2(.09,.16);hi=vec2(.09,.08);}else if(st>1.5){lo=vec2(.24,.24);hi=vec2(.24,.15);}else if(st>.5){lo=vec2(.035,.29);hi=vec2(.035,.13);}if(shop){lo=vec2(.025,.07);hi=vec2(.025,.20);}
    vec2 e=min(f-lo,1.-hi-f)*vec2(cw,fh);float d=min(e.x,e.y);bool mid=st>.5&&st<2.5&&!shop&&abs(f.x-.5)*cw<.03;if(d>.05&&!mid)discard;
    vec3 w=pow(abs(gn),vec3(4.));w/=w.x+w.y+w.z;vec4 a=triD(vW*.45,w);float H=f.y*fh;vec3 pc=fract(sd*5.7)<.3?vec3(.50,.53,.50):fract(sd*5.7)<.6?vec3(.62,.56,.47):vec3(.60,.59,.57);vec3 c=pc*(.85+.25*a.r);if(H<.11)c=vec3(.30,.28,.26);if(d>0.||mid)c=vec3(.10,.10,.11);ro=.8;
    vec2 p2=(fract(vW.xz/3.6)-.5)*3.6;float L=(.32+.24*smoothstep(0.,2.2,H)+.18*exp(-dot(p2,p2)*.42))*(.7+.3*smoothstep(0.,.3,H));em=c*vec3(1.08,.95,.78)*L*1.2;diffuseColor.rgb=c*.30;`);
  const std = o => new THREE.MeshStandardMaterial(o);
  M.car = std({ vertexColors: true, roughness: .16, metalness: .35 }); M.black = std({ color: 0x07080a, roughness: .22, metalness: .3 }); M.solar = std({ color: 0x0b1730, roughness: .14, metalness: .6 }); M.soil = std({ color: 0x1c130c, roughness: 1 });
  M.mark = std({ vertexColors: true, roughness: .6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  M.glass = std({ color: 0xa8c4cc, roughness: .05, metalness: .2, transparent: true, opacity: .20, depthWrite: false, side: 2 });
  M.glow = new THREE.MeshBasicMaterial({ vertexColors: true }); M.sign = new THREE.MeshBasicMaterial({ map: T.sign, color: new THREE.Color(2.7, 2.7, 2.7) });
  for (const k of ['eiche', 'birke']) { M[k] = foliage(T[k], .34); M['rinde_' + k] = std({ map: T['rinde_' + k], normalMap: T['relief_' + k], normalScale: new THREE.Vector2(1.3, 1.3), roughness: .95 }); }
}
const DRY = '#include <lights_fragment_end>\nreflectedLight.directSpecular*=.12;reflectedLight.indirectSpecular*=.12;';
const noFlip = src => put(put(src, '#include <lights_fragment_end>', DRY), '#include <normal_fragment_begin>', put(C.normal_fragment_begin, 'gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
const TRANS = '{vec3 vd=normalize(vFogV);outgoingLight+=diffuseColor.rgb*vec3(1.,.72,.36)*pow(max(dot(vd,SUND),0.),5.)*TRK*cS;}\n#include <opaque_fragment>';
export function foliage(map, at) {
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: at, side: THREE.DoubleSide, roughness: .8, vertexColors: true });
  m.onBeforeCompile = s => {
    cityU(s); s.uniforms.uT = U.t;
    // Laub dicht vor den Augen weicht zur Seite, als würde man es wegschieben
    s.vertexShader = put(put(put(s.vertexShader, '#include <project_vertex>', '#include <project_vertex>\n{float dq=length(mvPosition.xyz),k=1.-smoothstep(1.1,3.4,dq);mvPosition.xy+=normalize(mvPosition.xy+vec2(1e-3,2e-3))*k*1.5;gl_Position=projectionMatrix*mvPosition;}'), '#include <common>', '#include <common>\nuniform float uT;'), '#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      {vec3 ip=instanceMatrix[3].xyz;float k=position.y*.012;transformed.x+=k*(sin(uT*1.1+ip.x*.13)+.5*sin(uT*2.7+ip.z+position.y))+.03*sin(uT*4.+position.x*3.+ip.x);transformed.z+=k*cos(uT*.9+ip.z*.17);}
      #endif`);
    s.fragmentShader = put(put(noFlip(s.fragmentShader), '#include <alphatest_fragment>', `{vec2 dx=dFdx(vMapUv*1024.),dy=dFdy(vMapUv*1024.);diffuseColor.a*=1.+max(.5*log2(max(max(dot(dx,dx),dot(dy,dy)),1e-6)),0.)*.24;}
#include <alphatest_fragment>`), '#include <opaque_fragment>', TRANS.replace('TRK', '2.2'));
  };
  m.customProgramCacheKey = () => 'fol'; return m;
}
export function impostorMat(map, nmap) {
  const m = new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: .9 });
  m.onBeforeCompile = s => { // Karte dreht sich um die Hochachse zur Kamera
    cityU(s); s.uniforms.tNo = { value: nmap }; s.vertexShader = put(put(put(s.vertexShader, '#include <common>', '#include <common>\nvarying vec3 vBf;'), '#include <beginnormal_vertex>', `vec3 bc=instanceMatrix[3].xyz,bf=cameraPosition-bc;bf.y=0.;bf=normalize(bf);vBf=bf;vec3 br=vec3(bf.z,0.,-bf.x);
      vec3 objectNormal=transpose(mat3(instanceMatrix))*(br*normal.x+vec3(0.,normal.y,0.)+bf*normal.z);`), '#include <begin_vertex>', `float bs=length(instanceMatrix[0].xyz),bh=length(instanceMatrix[1].xyz);
      vec3 transformed=(inverse(instanceMatrix)*vec4(bc+br*position.x*bs+vec3(0.,position.y*bh,0.),1.)).xyz;`);
    s.fragmentShader = put(put(put(put(noFlip(s.fragmentShader), '#include <common>', '#include <common>\nvarying vec3 vBf;uniform sampler2D tNo;'), '#include <normal_fragment_maps>', '{vec3 q=texture2D(tNo,vMapUv).xyz*2.-1.;normal=normalize((viewMatrix*vec4(vec3(vBf.z,0.,-vBf.x)*q.x+vec3(0.,q.y,0.)+vBf*q.z,0.)).xyz);}'), '#include <alphatest_fragment>', 'if(diffuseColor.a<.36)discard;diffuseColor.rgb*=.86;diffuseColor.a=1.;'), '#include <opaque_fragment>', TRANS.replace('TRK', '1.2')); };
  m.customProgramCacheKey = () => 'imp'; return m;
}

/* ---------- Himmel und Meer ---------- */
export function makeSky(disc = true) {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { uT: U.t, tD: { value: T.D } },
    vertexShader: 'varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
    fragmentShader: SKY + /* glsl */`varying vec3 vD;uniform float uT;uniform sampler2D tD;
    float dens(vec2 p){float a=texture2D(tD,p*.055).b,b=texture2D(tD,p*.17+.3).b,c=texture2D(tD,p*.61+.7).b;return a*.62+b*.27+c*.15;}
    void main(){vec3 d=normalize(vD);vec3 c=skyColor(d);
      if(d.y>.004){vec2 p=d.xz/(d.y+.13)*1.15+vec2(uT*.0035,uT*.0012);
        float n=dens(p),k=smoothstep(.505,.70,n);
        float l=clamp((n-dens(p+SUND.xz*.24))*5.5+.52,0.,1.);float mu=max(dot(d,SUND),0.);
        vec3 cc=mix(vec3(.20,.20,.27),vec3(1.05,.66,.46),l)*(1.-.28*k)+vec3(1.,.66,.36)*pow(mu,9.)*(1.-k*.75)*1.3;
        float ci=texture2D(tD,p*vec2(.035,.13)+.2).b*texture2D(tD,p*.4).b;c=mix(c,vec3(.95,.66,.55),smoothstep(.2,.5,ci)*.40*smoothstep(.02,.3,d.y));
        c=mix(c,cc,k*.93*smoothstep(.01,.13,d.y));${disc ? 'c+=vec3(1.,.82,.55)*smoothstep(.99972,.99988,dot(d,SUND))*26.*(1.-k);' : ''}}
      else c=${disc ? 'c' : 'mix(c,vec3(.15,.145,.10),smoothstep(0.,-.12,d.y))'};
      gl_FragColor=vec4(c,1.);}`
  });
  const s = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), m); s.frustumCulled = false; s.renderOrder = 5; return s;
}
export function makeWater() {
  const m = new THREE.ShaderMaterial({
    uniforms: { uT: U.t, tW: { value: T.W }, tCity: { value: T.city }, tGlow: { value: T.glow } }, vertexShader: 'varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
    fragmentShader: SKY + /* glsl */`varying vec3 vW;uniform float uT;uniform sampler2D tW,tCity,tGlow;
    void main(){vec2 p=vW.xz;vec3 v=vW-cameraPosition;float ds=length(v);vec3 vd=v/ds;float in1=step(max(abs(p.x),abs(p.y)),232.);
      vec2 a=texture2D(tW,p*.0135+vec2(uT*.010,uT*.007)).xy,b=texture2D(tW,p*.047-vec2(uT*.014,-uT*.017)).xy,c=texture2D(tW,p*.19+vec2(uT*.04,uT*.025)).xy;
      vec2 s=(a-.5)*.6+(b-.5)*.5+(c-.5)*.35*(1.-smoothstep(20.,130.,ds));s*=mix(1.,.3,smoothstep(60.,900.,ds))*mix(1.,.38,in1);
      vec3 n=normalize(vec3(s.x,1.,s.y));float fr=.02+.98*pow(1.-max(dot(-vd,n),0.),5.);vec4 cm=texture2D(tCity,(p+256.)/512.);float sky=mix(1.,cm.g*.8,in1);
      vec3 r=reflect(vd,n);r.y=abs(r.y);vec3 rc=skyColor(normalize(r+vec3(0.,.04,0.)))*sky; float sp=pow(max(dot(normalize(SUND-vd),n),0.),650.)*mix(1.,smoothstep(-2.,2.,-cm.r),in1);
      vec3 col=mix(vec3(.008,.026,.030)*(.4+sky)+texture2D(tGlow,(p+256.)/512.).rgb*.05*in1,rc,clamp(fr,0.,1.))+vec3(1.,.60,.32)*sp*8.;
      gl_FragColor=vec4(aerial(col,v,cameraPosition.y),1.-clamp(fr*1.1,0.,.92));}`
  });
  const w = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), m); w.renderOrder = 6; return w;
}

/* ---------- Nachbearbeitung ---------- */
export class Post {
  constructor(renderer) {
    this.r = renderer; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.sc = new THREE.Scene(); this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.q.frustumCulled = false; this.sc.add(this.q); this.bloom = true; this.ssr = true; this.samples = 4;
    const vs = 'varying vec2 vU;void main(){vU=uv;gl_Position=vec4(position.xy,0.,1.);}', mk = (u, fs) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: vs, fragmentShader: 'varying vec2 vU;' + fs, depthTest: false, depthWrite: false });
    const v = x => ({ value: x });
    this.bright = mk({ t: v(null), px: v(new THREE.Vector2()) }, 'uniform sampler2D t;uniform vec2 px;void main(){vec3 c=vec3(0.);for(int i=0;i<4;i++){vec2 o=vec2(float(i%2)*2.-1.,float(i/2)*2.-1.);c+=min(texture2D(t,vU+o*px).rgb,vec3(9.));}c*=.25;float l=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c*smoothstep(.85,2.,l),1.);}');
    this.blur = mk({ t: v(null), d: v(new THREE.Vector2()) }, 'uniform sampler2D t;uniform vec2 d;void main(){vec3 c=texture2D(t,vU).rgb*.227;c+=(texture2D(t,vU+d*1.385).rgb+texture2D(t,vU-d*1.385).rgb)*.316;c+=(texture2D(t,vU+d*3.23).rgb+texture2D(t,vU-d*3.23).rgb)*.0703;gl_FragColor=vec4(c,1.);}');
    this.rays = mk({ t: v(null), s: v(new THREE.Vector2()) }, 'uniform sampler2D t;uniform vec2 s;void main(){vec2 d=(s-vU)/26.;vec2 p=vU+d*fract(sin(dot(gl_FragCoord.xy,vec2(12.9,78.2)))*43758.5);vec3 c=vec3(0.);float w=1.;for(int i=0;i<24;i++){c+=min(texture2D(t,p).rgb,vec3(2.5))*w;w*=.95;p+=d;}gl_FragColor=vec4(c/15.,1.);}');
    const VZ = 'uniform sampler2D t,d;uniform mat4 P;uniform vec2 nf;float vz(vec2 u){return nf.x*nf.y/((nf.y-nf.x)*texture2D(d,u).r-nf.y);}vec3 vp(vec2 u){float z=vz(u);return vec3((u*2.-1.)*-z/vec2(P[0][0],P[1][1]),z);}';
    // Spiegelungen auf nassem Boden und Wasser aus dem fertigen Bild
    this.mir = mk({ t: v(null), d: v(null), P: v(null), nf: v(new THREE.Vector2()), up: v(new THREE.Vector3()) }, VZ + `uniform vec3 up;
      void main(){float r=1.-texture2D(t,vU).a;if(r<.02){gl_FragColor=vec4(0.);return;}vec3 p=vp(vU),V=normalize(p);float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      vec3 R=normalize(reflect(V,up)+(vec3(fract(j*7.3),fract(j*13.1),fract(j*3.7))-.5)*.014);float s=.12+.010*-p.z,dt=(.22-p.z*.012)*(.7+.6*j),ls=0.;vec2 u;float hit=0.;
      for(int i=0;i<26;i++){vec3 q=p+R*s;if(q.z>-.1)break;u=vec2(P[0][0],P[1][1])*q.xy/-q.z*.5+.5;if(u.x<0.||u.x>1.||u.y<0.||u.y>1.)break;float e=vz(u)-q.z;if(e>0.&&e<.25+dt*1.6){hit=1.;break;}ls=s;s+=dt;dt*=1.19;}
      if(hit>0.){float a=ls,b=s;for(int i=0;i<4;i++){float m=(a+b)*.5;vec3 q=p+R*m;u=vec2(P[0][0],P[1][1])*q.xy/-q.z*.5+.5;if(vz(u)>q.z)b=m;else a=m;}vec2 e=smoothstep(vec2(0.),vec2(.10),u)*smoothstep(vec2(0.),vec2(.10),1.-u);gl_FragColor=vec4(min(texture2D(t,u).rgb,vec3(7.)),e.x*e.y);}else gl_FragColor=vec4(0.);}`);
    this.occ = mk({ t: v(null), d: v(null), P: v(null), nf: v(new THREE.Vector2()) }, VZ + `void main(){vec3 p=vp(vU);if(-p.z>90.){gl_FragColor=vec4(1.);return;}vec3 n=normalize(cross(dFdx(p),dFdy(p)));float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.283,o=0.;float R=.9;vec2 sc=vec2(P[0][0],P[1][1])*R*.5/-p.z;sc=min(sc,vec2(.12));
      for(int i=0;i<8;i++){float a=j+float(i)*2.4,r=sqrt((float(i)+.5)/8.);vec3 q=vp(vU+vec2(cos(a),sin(a))*r*sc)-p;float l=length(q);o+=max(dot(n,q)/max(l,.01)-.12,0.)*smoothstep(R*1.6,R*.4,l);}gl_FragColor=vec4(clamp(1.-o*.27,0.,1.));}`);
    this.final = mk({ mir: v(null), occ: v(null), ks: v(0), hp: v(new THREE.Vector2()), t: v(null), b1: v(null), b2: v(null), ray: v(null), kb: v(1), kr: v(0), time: v(0), fade: v(0) }, `uniform sampler2D t,b1,b2,ray,mir,occ;uniform float kb,kr,time,fade,ks;uniform vec2 hp;
      vec3 aces(vec3 v){v=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*v;vec3 a=v*(v+.0245786)-.000090537,b=v*(.983729*v+.432951)+.238081;return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*(a/b),0.,1.);}
      void main(){vec4 c4=texture2D(t,vU);vec3 c=c4.rgb;if(ks>0.){float o=0.;vec4 m=vec4(0.);for(int i=0;i<4;i++){vec2 q=vU+(vec2(float(i%2),float(i/2))-.5)*hp*1.5;o+=texture2D(occ,q).r;vec4 e=texture2D(mir,q);m+=vec4(e.rgb*e.a,e.a);}o*=.25;c*=mix(o,1.,smoothstep(.7,2.2,max(c.r,max(c.g,c.b))));if(m.a>.01)c=mix(c,m.rgb/m.a,clamp((1.-c4.a)*m.a*.25,0.,1.));}c+=kb*(texture2D(b1,vU).rgb*.16+texture2D(b2,vU).rgb*.22)+kr*texture2D(ray,vU).rgb*vec3(1.,.82,.6);
      c=aces(c*1.32);float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,1.2);c=mix(c*vec3(.95,.99,1.06),c*vec3(1.03,1.,.96),smoothstep(0.,.6,l));
      vec2 q=vU-.5;c*=1.-dot(q,q)*.36;c=mix(c*12.92,1.055*pow(max(c,0.),vec3(1./2.4))-.055,step(.0031308,c));
      c+=(fract(sin(dot(gl_FragCoord.xy+time,vec2(12.9898,78.233)))*43758.5453)-.5)*.018;gl_FragColor=vec4(c*(1.-fade),1.);}`);
    this.v3 = new THREE.Vector3();
  }
  size(w, h) {
    for (const k of ['main', 'a1', 'a2', 'c1', 'c2', 'ra', 'mi', 'oc']) this[k]?.dispose(); this.main?.depthTexture?.dispose();
    const rt = (w, h, o) => new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: THREE.HalfFloatType, depthBuffer: false, ...o });
    this.main = rt(w, h, { depthBuffer: true, samples: this.samples }); if (this.ssr) { this.main.depthTexture = new THREE.DepthTexture(Math.max(1, w | 0), Math.max(1, h | 0), THREE.UnsignedIntType); this.mi = rt(w / 2, h / 2); this.oc = rt(w / 2, h / 2, { type: THREE.UnsignedByteType }); } this.a1 = rt(w / 4, h / 4); this.a2 = rt(w / 4, h / 4); this.c1 = rt(w / 16, h / 16); this.c2 = rt(w / 16, h / 16); this.ra = rt(w / 4, h / 4); this.w = w; this.h = h;
  }
  pass(m, to) { this.q.material = m; this.r.setRenderTarget(to); this.r.render(this.sc, this.cam); }
  render(scene, cam, time) {
    const r = this.r; r.setRenderTarget(this.main); r.render(scene, cam); const F = this.final.uniforms; let kr = 0;
    this.info = { calls: r.info.render.calls, tris: r.info.render.triangles };
    if (this.ssr) for (const [m, to] of [[this.mir, this.mi], [this.occ, this.oc]]) { const u = m.uniforms; u.t.value = this.main.texture; u.d.value = this.main.depthTexture; u.P.value = cam.projectionMatrix; u.nf.value.set(cam.near, cam.far); if (u.up) u.up.value.set(0, 1, 0).transformDirection(cam.matrixWorldInverse); this.pass(m, to); }
    F.ks.value = this.ssr ? 1 : 0; if (this.ssr) { F.mir.value = this.mi.texture; F.occ.value = this.oc.texture; F.hp.value.set(2 / this.w, 2 / this.h); }
    if (this.bloom) {
      const B = this.bright.uniforms, L = this.blur.uniforms; B.t.value = this.main.texture; B.px.value.set(1 / this.w, 1 / this.h); this.pass(this.bright, this.a1);
      const bl = (a, b, w, h) => { L.t.value = a.texture; L.d.value.set(1 / w, 0); this.pass(this.blur, b); L.t.value = b.texture; L.d.value.set(0, 1 / h); this.pass(this.blur, a); };
      const s = this.v3.set(...SUN).multiplyScalar(1000).add(cam.position).project(cam);
      if (s.z < 1) { kr = clamp(1.5 - Math.max(Math.abs(s.x), Math.abs(s.y)), 0, 1) * .42; if (kr > 0) { this.rays.uniforms.t.value = this.a1.texture; this.rays.uniforms.s.value.set(s.x * .5 + .5, s.y * .5 + .5); this.pass(this.rays, this.ra); } }
      bl(this.a1, this.a2, this.w / 4, this.h / 4);
      L.t.value = this.a1.texture; L.d.value.set(3 / this.w, 0); this.pass(this.blur, this.c1); bl(this.c1, this.c2, this.w / 16, this.h / 16); bl(this.c1, this.c2, this.w / 16, this.h / 16);
    }
    F.t.value = this.main.texture; F.b1.value = this.a1.texture; F.b2.value = this.c1.texture; F.ray.value = this.ra.texture; F.kb.value = this.bloom ? 1 : 0; F.kr.value = kr; F.time.value = time % 10; this.pass(this.final, null);
  }
}
