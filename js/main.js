// Spielablauf: Aufbau der Welt, Steuerung, Kamera, Anzeige
import * as THREE from 'three';
import { hAt, SUN, HALF, SL, BX, BZ, EDGE, isWater, isQuay, bakeCity, clamp, lerp, smooth } from './world.js';
import { makeTextures, loadImages, makeSigns, bakeMaps, makeMaterials, makeSky, makeWater, Post, M, T, U } from './look.js';
import { Flora } from './flora.js';
import { spans, masses, lowOnes, buildCity, assemble, beacons, shards, trees, cars, houses, stairs, decks, ladders, spawn as START, moveMovers, moving, near, touch, shafts, containers } from './city.js';
import { Player } from './player.js';
import { Sound } from './audio.js';
import { initInside, openNear, showRooms } from './inside.js';
import { People } from './people.js';
import { Cars } from './cars.js';
import { ropeMesh } from './rope.js';
import { Loot } from './loot.js';

const $ = i => document.getElementById(i), calm = matchMedia('(prefers-reduced-motion: reduce)').matches, touchUI = document.documentElement.classList.contains('touch');
const step = (txt, k) => { $('ltxt').textContent = txt; $('lbar').style.width = k * 100 + '%'; return new Promise(r => setTimeout(r, 16)); };
const store = { get() { try { return JSON.parse(localStorage.getItem('sturmkap-stadt3') || '{}'); } catch { return {}; } }, set(o) { try { localStorage.setItem('sturmkap-stadt3', JSON.stringify(o)); } catch { } } };
const sound = new Sound(); let save = store.get();
const S = { mode: 'load', time: save.time || 0, got: new Set(save.got || []), sens: save.sens || 1, fov: save.fov || 72, bob: save.bob ?? !calm, q: save.q || 'auto', cp: null, won: !!save.won };

async function main() {
  let renderer; try { renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' }); } catch { $('ltxt').textContent = 'Dein Browser stellt gerade kein WebGL 2 bereit. Bitte aktiviere die Hardwarebeschleunigung und lade neu.'; return; }
  renderer.info.autoReset = false; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.NoToneMapping; $('game').append(renderer.domElement);
  await step('Straßen und Gassen werden gezogen …', .06); buildCity(); await step('Licht fällt in die Schluchten …', .2); bakeCity();
  await makeTextures(step); await loadImages(); makeSigns(); bakeMaps(); makeMaterials();
  await step('Hochhäuser wachsen …', .6); const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(70, 1, .09, 4200); scene.fog = new THREE.FogExp2(0xffffff, .001);
  assemble(scene); initInside(scene); await step('Verkehr fließt …', .72);
  const flora = new Flora(scene, renderer, trees), pm = new THREE.PMREMGenerator(renderer);
  { const es = new THREE.Scene(); es.add(makeSky(false)); scene.environment = pm.fromScene(es, 0, .1, 10).texture; }
  scene.add(makeSky(), makeWater());
  const sun = new THREE.DirectionalLight(new THREE.Color(1, .64, .36), 8.5); sun.castShadow = true; sun.shadow.bias = -.0005; sun.shadow.normalBias = .05; const sc = sun.shadow.camera; scene.add(sun, sun.target);
  const fireLight = new THREE.PointLight(0x7fd8ff, 0, 30, 1.8); scene.add(fireLight); const flames = beacons.map(b => flame(scene, b)), gems = gemMesh(scene), traffic = fleet(scene);
  { // Umgebung für Spiegelungen: die Stadt selbst, von einer Dachhöhe aus aufgenommen
    const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType }), cc = new THREE.CubeCamera(.5, 3000, rt); cc.position.set(4, 25, 85); sun.castShadow = false; scene.add(cc); traffic.tick(0); cc.update(renderer, scene); scene.remove(cc); sun.castShadow = true; scene.environment = pm.fromCubemap(rt.texture).texture; scene.environmentIntensity = 1; rt.dispose(); }
  const pl = new Player(); scene.add(pl.root); await step('Menschen gehen auf die Straße …', .85); const people = new People(scene), cars3 = new Cars(scene, traffic); const dust = motes(scene), post = new Post(renderer);

  /* ---------- Grafikstufen ---------- */
  const Q = { low: { px: .72, sh: 1024, ext: 36, near: 26, bloom: true, ssr: false, ms: 0 }, mid: { px: .9, sh: 1536, ext: 46, near: 38, bloom: true, ssr: true, ms: 2 }, high: { px: 1.25, sh: 2048, ext: 60, near: 55, bloom: true, ssr: true, ms: 4 } };
  let q, scale = 1;
  const resize = () => { const w = innerWidth, h = innerHeight, pr = Math.min(devicePixelRatio || 1, q.px * (devicePixelRatio > 1 ? 1.2 : 1)) * scale; renderer.setPixelRatio(pr); renderer.setSize(w, h); post.size(w * pr, h * pr); cam.aspect = w / h; cam.fov = S.fov + (w < h ? 10 : 0); cam.updateProjectionMatrix(); };
  const setQ = k => {
    q = Q[k]; S.level = k; post.bloom = q.bloom; post.ssr = q.ssr; post.samples = q.ms; flora.near = q.near;
    sun.shadow.mapSize.set(q.sh, q.sh); sun.shadow.map?.dispose(); sun.shadow.map = null; sc.left = sc.bottom = -q.ext; sc.right = sc.top = q.ext; sc.near = 1; sc.far = 560; sc.updateProjectionMatrix(); resize(); flora.last.x = 1e9;
  };
  setQ(S.q === 'auto' ? (touchUI ? 'low' : 'mid') : S.q); addEventListener('resize', resize);

  /* ---------- Fortschritt ---------- */
  let loot = null; const persist = () => { save = { time: S.time, got: [...S.got], lit: beacons.filter(b => b.lit).map(b => b.id), sens: S.sens, q: S.q, fov: S.fov, bob: S.bob, won: S.won, items: loot?.inv || save.items, pos: S.mode === 'title' && !S.started ? save.pos : [pl.p.x, pl.p.y, pl.p.z, cy] }; store.set(save); };
  for (const b of beacons) b.lit = (save.lit || []).includes(b.id);
  const lit = () => beacons.filter(b => b.lit).length, next = () => beacons.filter(b => !b.lit).sort((a, b) => Math.hypot(a.x - pl.p.x, a.z - pl.p.z) - Math.hypot(b.x - pl.p.x, b.z - pl.p.z))[0];
  const spawn = () => { const s = START; pl.tp(s.x, hAt(s.x, s.z), s.z); pl.yaw = Math.PI; }; let cy = 0, cp = -.06, cd = 5;
  spawn(); if (save.pos && !masses.some(b => b.y0 > 5 && !b.walk && save.pos[1] > b.y0 - 1 && save.pos[1] < b.h - .5 && save.pos[0] > b.x0 - .4 && save.pos[0] < b.x1 + .4 && save.pos[2] > b.z0 - .4 && save.pos[2] < b.z1 + .4)) { pl.tp(...save.pos); cy = save.pos[3] || 0; } pl.canGlide = lit() >= 3;
  const say = (a, b = '', ms = 4200) => { $('msgA').textContent = a; $('msgB').textContent = b; $('msg').classList.add('on'); clearTimeout(say.t); say.t = setTimeout(() => $('msg').classList.remove('on'), ms); };
  const hud = () => { $('fires').replaceChildren(...beacons.map(b => { const i = document.createElement('i'); if (b.lit) i.className = 'lit'; return i; })); $('gem').textContent = `${S.got.size} / ${shards.length}`; };
  const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

  /* ---------- Eingabe ---------- */
  const keys = {}, inp = { x: 0, z: 0, run: false, jump: false, hold: false }; const padI = []; let jumpQ = false, zipQ = false, padZ = false, locked = false, padU = false, drag = null, stick = null, padJ = false;
  const canvas = renderer.domElement, lock = () => { if (!touchUI) try { canvas.requestPointerLock()?.catch?.(() => { }); } catch { } };
  const look = (dx, dy, k = .0023) => { if (Math.abs(dx) + Math.abs(dy) > 1) lookT = 0; cy -= dx * k * S.sens; cp = (cars3.drive ? S.carFp : pl.fp) ? clamp(cp + dy * k * S.sens, -1.45, 1.35) : clamp(cp + dy * k * S.sens, -.55, 1.25); };
  const view = () => { if (cars3.drive) { S.carFp = !S.carFp; cp = S.carFp ? 0 : .17; } else { pl.setFp(!pl.fp); cp = pl.fp ? 0 : .16; $('dot').hidden = !pl.fp; } };
  addEventListener('keydown', e => {
    if (e.target.matches?.('select,input')) return; if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code) && S.mode === 'play') e.preventDefault(); if (e.repeat) return; keys[e.code] = 1;
    if (e.code === 'Space' && S.mode === 'play') jumpQ = true; if (e.code === 'KeyR' && S.mode === 'play') back(); if (/^(Digit|Numpad)[1-5]$/.test(e.code) && S.mode === 'play') loot.use(+e.code.slice(-1) - 1); if (e.code === 'KeyF' && S.mode === 'play') zipQ = true; if (e.code === 'KeyE' && S.mode === 'play') use(); if (e.code === 'KeyV' && S.mode === 'play') view(); if (e.code === 'KeyM' && (S.mode === 'play' || S.mode === 'map')) map(S.mode !== 'map'); if ((e.code === 'Escape' || e.code === 'KeyP') && !locked) { if (S.mode === 'map') map(false); else if (S.mode === 'play') pause(); else if (S.mode === 'pause') play(); }
    if (e.code === 'KeyP' && locked) pause();
  });
  addEventListener('keyup', e => { keys[e.code] = 0; }); addEventListener('blur', () => { for (const k in keys) keys[k] = 0; });
  document.addEventListener('pointerlockchange', () => { const was = locked; locked = document.pointerLockElement === canvas; if (was && !locked && S.mode === 'play') pause(); });
  addEventListener('mousemove', e => { if (locked && S.mode === 'play') look(clamp(e.movementX, -180, 180), clamp(e.movementY, -180, 180)); });
  canvas.addEventListener('pointerdown', e => {
    if (S.mode !== 'play') return; if (e.pointerType === 'mouse') { lock(); drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; }
    else if (e.clientX < innerWidth * .42 && !stick) { stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 }; Object.assign($('stick').style, { left: e.clientX - 56 + 'px', top: e.clientY - 56 + 'px', opacity: 1 }); } else drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  addEventListener('pointermove', e => {
    if (stick?.id === e.pointerId) { let dx = (e.clientX - stick.x) / 52, dy = (e.clientY - stick.y) / 52; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; } stick.dx = dx; stick.dy = dy; $('knob').style.transform = `translate(${dx * 40}px,${dy * 40}px)`; }
    else if (drag?.id === e.pointerId && !locked && S.mode === 'play') { look(e.clientX - drag.x, e.clientY - drag.y, .005); drag.x = e.clientX; drag.y = e.clientY; }
  });
  const upP = e => { if (stick?.id === e.pointerId) { stick = null; $('stick').style.opacity = 0; $('knob').style.transform = ''; } if (drag?.id === e.pointerId) drag = null; }; addEventListener('pointerup', upP); addEventListener('pointercancel', upP);
  addEventListener('wheel', e => { if (S.mode === 'play') cd = clamp(cd + e.deltaY * .004, 2.6, 11); }, { passive: true });
  $('bJump').addEventListener('pointerdown', e => { e.preventDefault(); jumpQ = true; keys.touchJ = 1; }); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) $('bJump').addEventListener(n, () => { keys.touchJ = 0; }); $('bBack').onclick = () => back(); $('bMap').onclick = () => map(true); $('bPause').onclick = () => pause(); $('bView').onclick = () => view();
  const full = () => { if (touchUI && !window.STURMKAP_APP) try { document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.then(() => screen.orientation?.lock?.('landscape'))?.catch?.(() => { }); } catch { } };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { stick = drag = null; for (const k in keys) keys[k] = 0; if (S.mode === 'play') pause(); persist(); sound.sleep(true); } else sound.sleep(false); }); if (touchUI) addEventListener('contextmenu', e => e.preventDefault());
  window.sturmkapZurueck = () => { if (S.mode === 'play') { pause(); return true; } if (S.mode === 'map') { map(false); return true; } return false; };
  // Auto nehmen oder aussteigen
  let lookT = 9, prompt = ''; const use = () => {
    if (cars3.drive) { const c = cars3.drive; if (Math.hypot(c.vx, c.vz) > 14) { say('Erst bremsen', '', 1200); return; } const v = [c.vx, c.vz], q = cars3.leave(); pl.tp(...q); pl.v.set(v[0] * .6, 0, v[1] * .6); pl.yaw = c.yaw; pl.root.visible = true; pl.setFp(pl.fp); if (pl.fp) cp = 0; sound.play('door'); $('dot').hidden = !pl.fp; tgt.copy(pl.p); return; }
    if (pl.climb || pl.lad || pl.swim) return; const ct = loot.reach(pl.p); if (ct) { loot.open(ct); return; } const b = cars3.reach(pl.p); if (!b) return; const { car, driver } = cars3.take(b); if (driver) { const s = Math.sin(car.yaw), c = Math.cos(car.yaw); people.eject(car.x + c * 1.7, car.z - s * 1.7, car.yaw + Math.PI / 2); sound.play('yell'); } sound.play('door'); pl.wall = pl.climb = pl.rope = null; $('dot').hidden = true; lookT = 9; car.y0 = 0; let d = (car.yaw + Math.PI - cy + 9.42478) % 6.28319 - 3.14159; cy = car.yaw + Math.PI - d; S.carFp = false; cp = .2; dist = 3.2;
    if (!S.drove) { S.drove = 1; say(driver ? 'Auto geklaut' : 'Auto kurzgeschlossen', touchUI ? 'Links lenken und Gas geben, Sprung ist die Handbremse.' : 'W Gas, S Bremse, A und D lenken, Umschalt Turbo, Leertaste Handbremse, V Ansicht, E aussteigen.', 7000); }
  };
  if ($('bUse')) $('bUse').onclick = () => use();
  const hint = () => { const c = cars3.drive; let t = ''; $('dot').className = !c && pl.fp && !pl.rope && pl.aim() ? 'zip' : ''; if (c) t = `${Math.round(Math.abs(c.sp || 0) * 3.6)} km/h`; else if (pl.ground || pl.on) { const ct = loot.reach(pl.p); if (ct) t = (touchUI ? '' : 'E  ') + 'Container öffnen'; const b = !ct && cars3.reach(pl.p); if (b) t = (touchUI ? '' : 'E  ') + (b.own ? 'Einsteigen' : 'Auto klauen'); } if (t !== prompt) { $('act').textContent = prompt = t; $('act').className = c ? 'tacho' : ''; $('bUse').hidden = !t; $('touch').classList.toggle('auto', !!c); $('bJump').textContent = c ? 'Bremse' : 'Sprung'; $('bUse').textContent = c ? 'Raus' : t.includes('Container') ? 'Auf' : 'Auto'; } };
  loot = new Loot(scene, { pl, cars: cars3, sound, say, got: S.got, touchUI, el: $('inv'), fxEl: $('fx'), onShard: () => hud() }, save.items);
  const rope = ropeMesh(scene); pl.airCars = traffic.air; canvas.addEventListener('contextmenu', e => e.preventDefault()); addEventListener('mousedown', e => { if (e.button === 2 && S.mode === 'play') keys.sw = 1; }); addEventListener('mouseup', e => { if (e.button === 2) keys.sw = 0; });
  $('bSw').addEventListener('pointerdown', e => { e.preventDefault(); keys.sw = 1; }); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) $('bSw').addEventListener(n, () => { keys.sw = 0; }); $('bZip').onclick = () => { zipQ = true; };
  const read = dt => {
    let x = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0), y = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0), run = !!(keys.ShiftLeft || keys.ShiftRight), hold = !!(keys.Space || keys.touchJ);
    if (stick) { x = stick.dx; y = -stick.dy; run = Math.hypot(x, y) > .82; }
    const g = navigator.getGamepads?.().find?.(p => p); if (g) { const d = v => Math.abs(v) > .16 ? v : 0; if (d(g.axes[0]) || d(g.axes[1])) { x = g.axes[0]; y = -g.axes[1]; } look(d(g.axes[2] || 0) * dt * 1000, d(g.axes[3] || 0) * dt * 700); run ||= g.buttons[7]?.pressed || g.buttons[10]?.pressed; const j = g.buttons[0]?.pressed; hold ||= j; if (j && !padJ) jumpQ = true; padJ = j; const u = g.buttons[3]?.pressed; if (u && !padU) use(); padU = u; for (let i = 0; i < 4; i++) { const q = g.buttons[[12, 15, 13, 14][i]]?.pressed; if (q && !padI[i]) loot.use(i); padI[i] = q; } if (cars3.drive) { const a = (g.buttons[7]?.value || 0) - (g.buttons[6]?.value || 0); if (Math.abs(a) > .08) y = a; run = g.buttons[2]?.pressed; } }
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } const s = Math.sin(cy), c = Math.cos(cy); inp.sx = x; inp.sy = y; inp.x = c * x - s * y; inp.z = -s * x - c * y; inp.run = run; inp.hold = hold; inp.jump = jumpQ; jumpQ = false; inp.sw = !!(keys.KeyQ || keys.sw || g?.buttons[5]?.pressed); const pz = g?.buttons[4]?.pressed; if (pz && !padZ) zipQ = true; padZ = pz; inp.zip = zipQ; zipQ = false;
  };

  /* ---------- Zustände ---------- */
  const show = id => { for (const k of ['title', 'pause', 'map', 'win']) $(k).hidden = k !== id; $('hud').hidden = !!id && id !== 'map'; $('touch').hidden = !touchUI || !!id; };
  const play = () => { S.mode = 'play'; S.started = true; show(null); sound.start(); lock(); full(); document.activeElement?.blur?.(); };
  const pause = () => { S.mode = 'pause'; show('pause'); document.exitPointerLock?.(); $('pinfo').textContent = `${lit()} von 6 Sendern laufen, ${S.got.size} von ${shards.length} Datenkernen gefunden, Spielzeit ${clock(S.time)}.`; persist(); $('bResume').focus(); };
  const map = on => { if (on) { S.mode = 'map'; document.exitPointerLock?.(); show('map'); drawMap(); } else play(); };
  const back = () => { if (cars3.drive) { cars3.leave(); pl.root.visible = true; $('dot').hidden = !pl.fp; } const c = S.cp; if (c) pl.tp(c[0], c[1], c[2]); else spawn(); say('Zurück am Kontrollpunkt', '', 1500); };
  $('bStart').onclick = () => { const fresh = !S.started && !save.pos; play(); if (fresh) say('Starte die sechs Sender', 'Der Dachgarten liegt vor dir. Die Feuertreppe findest du in der Gasse.', 8000); }; $('bResume').onclick = play; $('bMapX').onclick = () => map(false); $('bWin').onclick = play;
  if (save.pos) { $('bStart').textContent = 'Weiterspielen'; $('bNew').hidden = false; }
  const reset = () => { S.time = 0; S.got.clear(); S.won = false; S.cp = null; loot.inv.length = 0; loot.fx = {}; loot.hud(true); beacons.forEach(b => b.lit = false); pl.canGlide = false; spawn(); cy = 0; save = {}; hud(); play(); say('Starte die sechs Sender', 'Der Dachgarten liegt vor dir. Die Feuertreppe findest du in der Gasse.', 8000); };
  $('bNew').onclick = reset; let arm = 0; $('bReset').onclick = () => { if (Date.now() - arm < 4000) { arm = 0; $('bReset').textContent = 'Neu beginnen'; reset(); } else { arm = Date.now(); $('bReset').textContent = 'Wirklich? Noch einmal drücken'; setTimeout(() => $('bReset').textContent = 'Neu beginnen', 4000); } };
  $('qual').value = S.q; $('qual').onchange = e => { S.q = e.target.value; scale = 1; setQ(S.q === 'auto' ? 'mid' : S.q); persist(); }; $('fov').value = S.fov; $('fov').oninput = e => { S.fov = +e.target.value; }; $('bob').checked = S.bob; $('bob').onchange = e => { S.bob = e.target.checked; }; $('sens').value = S.sens; $('sens').oninput = e => { S.sens = +e.target.value; }; $('snd').onchange = e => sound.mute(!e.target.checked);
  setInterval(() => S.mode === 'play' && persist(), 5000); addEventListener('pagehide', () => S.started && persist());

  /* ---------- Karte und Kompass ---------- */
  const mapImg = document.createElement('canvas'); { const n = mapImg.width = mapImg.height = 1100, k = n / (HALF * 2), x = mapImg.getContext('2d'), r = (a, b, c, d, f) => { x.fillStyle = f; x.fillRect((a + HALF) * k, (c + HALF) * k, (b - a) * k, (d - c) * k); }; r(-HALF, HALF, -HALF, HALF, '#0d1c26'); r(-EDGE, 56, -EDGE, EDGE, '#4a4d55'); r(78, EDGE, -EDGE, EDGE, '#4a4d55'); r(48, 56, -EDGE, EDGE, '#6b6d73'); r(78, 86, -EDGE, EDGE, '#6b6d73'); for (const [a, b] of BX) for (const [c, d] of BZ) r(a, b, c, d, '#33363d'); BZ.slice(1).forEach((b, i) => { const m = (BZ[i][1] + b[0]) / 2; r(56, 78, m - 5, m + 5, '#7b7d83'); });
    for (const b of houses) { const h = clamp(((b.tower || b.h) - 8) / 90, 0, 1); r(b.x0, b.x1, b.z0, b.z1, `hsl(${215 - h * 180},${14 + h * 40}%,${42 + h * 26}%)`); } for (const d of decks) { x.strokeStyle = '#6fe0f5'; x.lineWidth = 5; x.beginPath(); x.moveTo((d[1][0] + HALF) * k, (d[1][2] + HALF) * k); x.lineTo((d[2][0] + HALF) * k, (d[2][2] + HALF) * k); x.stroke(); } for (const s of stairs) { x.fillStyle = '#ffd24a'; x.fillRect((s[0][0] + HALF) * k - 5, (s[0][2] + HALF) * k - 5, 10, 10); } r(-121, -115, -218, 222, '#c9d2dc'); for (const c of containers) { x.fillStyle = '#1b1713'; x.fillRect((c.x + HALF) * k - 7, (c.z + HALF) * k - 7, 14, 14); x.fillStyle = '#5ee07a'; x.fillRect((c.x + HALF) * k - 5, (c.z + HALF) * k - 5, 10, 10); } }
  const drawMap = () => {
    const c = $('mapc'), n = c.width, x = c.getContext('2d'), P = (a, b) => [(a + HALF) / (HALF * 2) * n, (b + HALF) / (HALF * 2) * n]; x.imageSmoothingEnabled = true; x.drawImage(mapImg, 0, 0, n, n); x.font = '600 25px "Alegreya Sans",sans-serif'; x.textAlign = 'center'; x.lineJoin = 'round';
    for (const b of beacons) { const [X, Y] = P(b.x, b.z); x.beginPath(); x.arc(X, Y, 12, 0, 7); x.fillStyle = b.lit ? '#35c4e8' : '#fff'; x.fill(); x.lineWidth = 4; x.strokeStyle = b.lit ? '#fff' : '#231a14'; x.stroke(); x.lineWidth = 6; x.strokeStyle = '#1b1713'; x.strokeText(b.name, X, Y - 22); x.fillStyle = '#fff'; x.fillText(b.name, X, Y - 22); }
    const [X, Y] = P(pl.p.x, pl.p.z); x.save(); x.translate(X, Y); x.rotate(-cy); x.beginPath(); x.moveTo(0, -19); x.lineTo(12, 14); x.lineTo(0, 7); x.lineTo(-12, 14); x.closePath(); x.fillStyle = '#ffd34a'; x.strokeStyle = '#1b1713'; x.lineWidth = 4; x.stroke(); x.fill(); x.restore();
  };
  const marks = [['N', Math.PI], ['O', Math.PI / 2], ['S', 0], ['W', -Math.PI / 2]].map(([t, a]) => ({ a, el: Object.assign(document.createElement('b'), { textContent: t }) })), bm = beacons.map(b => ({ b, el: document.createElement('span') })); $('comp').append(...marks.map(m => m.el), ...bm.map(m => m.el));
  const compass = () => { const W = $('comp').clientWidth, f = Math.atan2(-Math.sin(cy), -Math.cos(cy)), put = (el, a) => { let d = (f - a + 9.4248) % 6.2832 - 3.1416; const k = d / 1.35; el.style.opacity = Math.abs(k) < 1 ? 1 - k * k * k * k : 0; el.style.transform = `translate(-50%) translateX(${k * W / 2}px)`; }; for (const m of marks) put(m.el, m.a); const nx = next(); for (const m of bm) { put(m.el, Math.atan2(m.b.x - pl.p.x, m.b.z - pl.p.z)); m.el.className = m.b.lit ? 'lit' : m.b === nx ? 'nx' : ''; } $('goal').textContent = nx ? `${nx.name}, ${Math.round(Math.hypot(nx.x - pl.p.x, nx.z - pl.p.z))} m` : 'Alle Sender laufen'; };

  /* ---------- Spielregeln ---------- */
  const rules = () => {
    const p = pl.p; for (const b of beacons) {
      if (!b.lit && Math.hypot(b.x - p.x, b.z - p.z) < 2.1 && Math.abs(p.y - b.y) < 1.8) {
        b.lit = true; S.cp = [b.x + 1.6, b.y + .1, b.z]; const n = lit(); sound.play('fire'); hud(); b.t = pl.t; persist();
        if (n === 6 && !S.won) { S.won = true; setTimeout(() => { S.mode = 'win'; document.exitPointerLock?.(); $('wtxt').textContent = `Du hast das Netz in ${clock(S.time)} Minuten wieder hochgefahren und ${S.got.size} von ${shards.length} Datenkernen gefunden.`; show('win'); persist(); }, 3200); say(b.name + ' sendet', 'Der letzte Sender'); }
        else if (n === 3) { pl.canGlide = true; say(b.name + ' sendet', 'Neu: Gleitschirm. In großer Höhe springen, dann die Sprungtaste noch einmal drücken und halten.', 9000); } else say(b.name + ' sendet', `${n} von 6 Sendern`);
      }
      if (!b.lit && Math.hypot(b.start[0] - p.x, b.start[1] - p.z) < 6 && pl.ground && S.cpb !== b) { S.cpb = b; S.cp = [b.start[0], hAt(...b.start), b.start[1]]; say(b.name, 'Kontrollpunkt gesetzt', 2600); }
    }
    shards.forEach((s, i) => { if (!S.got.has(i) && (s[0] - p.x) ** 2 + (s[1] - p.y - .9) ** 2 + (s[2] - p.z) ** 2 < 2) { S.got.add(i); sound.play('shard'); hud(); } });
  };
  // Worauf steht die Figur? Bestimmt den Klang der Schritte
  const ground = () => pl.on && (pl.on.wood || pl.on.dx !== undefined) ? 'blech' : pl.p.y < .3 ? 'wasser' : 'stein';
  const events = () => { for (const e of pl.events) { sound.play(e, ground()); if (e === 'land' || e === 'thud') dip = Math.max(dip, .035 + pl.land * .16); } pl.events.length = 0; };

  /* ---------- Kamera ---------- */
  const tgt = new THREE.Vector3(), dir = new THREE.Vector3(), out = {}, look3 = new THREE.Vector3(); let dist = 5, shake = 0, gt = 0, mt = 0; tgt.copy(pl.p); tgt.y += 1.5;
  const inside = (x, y, z) => { if (hAt(x, z) > y - .3) return true; for (const c of near(x, z)) if (y > c.y0 - .15 && y < c.y1 + .15 && touch(c, x, z, .22, out)) return true; return false; };
  // Augen: sitzen am Kopf des Körpermodells, Bewegungen werden leicht gedämpft wie beim echten Sehen
  const eye = new THREE.Vector3(), rel = new THREE.Vector3(), srel = new THREE.Vector3(0, 1.68, 0); let tickN = 0, stepY = 0, lastY = 0, wasG = false, dip = 0, dipS = 0, roll = 0, pk = 0, sprint = 0;
  const eyes = dt => {
    const p = pl.p, s = Math.sin(cy), c = Math.cos(cy), fx = -s, fz = -c, dn = Math.max(0, Math.sin(cp)), sp = Math.hypot(pl.v.x, pl.v.z); pl.head.getWorldPosition(eye); rel.copy(eye).sub(p); rel.y += .125; { const d = p.y - lastY; if (pl.ground && wasG && Math.abs(d) > .02 && Math.abs(d) < .5) stepY -= d; stepY *= Math.exp(-11 * dt); stepY = clamp(stepY, -.6, .6); lastY = p.y; wasG = pl.ground; }
    if (pl.swim) rel.set(fx * .85, 1.46 + .035 * Math.sin(pl.t * 1.9), fz * .85); if (!S.bob) { rel.x = 0; rel.z = 0; rel.y = pl.swim ? 1.42 : pl.climb ? 1.55 : 1.67; }
    const ax = rel.x * .8 + fx * (.10 + .15 * dn), az = rel.z * .8 + fz * (.10 + .15 * dn), al = Math.hypot(ax, az), lim = Math.min(1, (pl.swim ? .85 : .36) / (al || 1)), k = 1 - Math.exp(-22 * dt); srel.x += (ax * lim - srel.x) * k; srel.z += (az * lim - srel.z) * k; srel.y += (rel.y - srel.y) * (1 - Math.exp(-(S.bob ? 17 : 9) * dt));
    dip *= Math.exp(-7 * dt); dipS += (dip - dipS) * (1 - Math.exp(-20 * dt)); eye.copy(p).add(srel); eye.y += stepY - dipS; const y = eye.y; for (let i = 0; i < 3 && inside(eye.x, y, eye.z); i++) { eye.x = lerp(eye.x, p.x, .5); eye.z = lerp(eye.z, p.z, .5); } eye.y = Math.max(eye.y, hAt(eye.x, eye.z) + .35, .20); cam.position.copy(eye);
    const side = pl.v.x * c - pl.v.z * s, b = S.bob ? 1 : 0, run = smooth(4, 8, sp) * (pl.ground ? 1 : 0); let r = -side * .0045 + Math.sin(pl.ph) * (.0018 + .0052 * run) * Math.min(1, sp / 2), q = Math.abs(Math.cos(pl.ph)) * -.006 * run + dipS * .35 + .0016 * Math.sin(pl.t * 1.7) * (1 + 3 * pl.effort); if (pl.wall?.s) r += (-(c * pl.wall.nx - s * pl.wall.nz) > 0 ? 1 : -1) * .19; if (pl.rope) { const k = pl.rope, d = Math.hypot(k.x - p.x, k.y - p.y, k.z - p.z) || 1; r -= ((k.x - p.x) * c - (k.z - p.z) * s) / d * .30; } if (pl.climb) { r += .035 * Math.sin(pl.climb.t * Math.PI); q += -.06 * Math.sin(pl.climb.t * Math.PI * 2); } if (pl.glide) r -= side * .012; roll += (r * b - roll) * (1 - Math.exp(-9 * dt)); pk += (q * b - pk) * (1 - Math.exp(-14 * dt));
    cam.rotation.set(-cp - pk, cy, roll, 'YXZ'); sprint += ((S.bob ? smooth(5.5, 8.3, sp) * 5 + smooth(10, 28, sp) * 9 + smooth(9, 24, -pl.v.y) * 7 : 0) - sprint) * (1 - Math.exp(-4 * dt)); const fv = S.fov + (innerWidth < innerHeight ? 10 : 0) + sprint; if (Math.abs(fv - cam.fov) > .03) { cam.fov = fv; cam.updateProjectionMatrix(); } pl.root.visible = true; dist = 5;
  };
  const driveCam = dt => { // Verfolgerkamera oder Blick aus dem Wagen
    const c = cars3.drive, sp = Math.abs(c.sp || 0), yaw = c.yaw + Math.PI; cy += c.dyaw || 0; c.dyaw = 0; lookT += dt; const back = (c.sp || 0) < -1.5 && !S.carFp ? 0 : 0; if (lookT > 1.1) { const k = 1 - Math.exp(-(S.carFp ? 5 : 2.6) * dt * Math.min(1, sp / 5)), d = (yaw + back - cy + 15.70796) % 6.28319 - 3.14159; cy += d * k; cp += ((S.carFp ? 0 : .17) - cp) * k; }
    const s = Math.sin(c.yaw), k = Math.cos(c.yaw); if (S.carFp) { const lx = .36, lz = -.34; cam.position.set(c.x + k * lx + s * lz, c.y + 1.055 + .03 * Math.sin(U.t.value * 2.3 + c.k), c.z - s * lx + k * lz); cam.rotation.set(clamp(-cp - .02, -1, .7) - c.tilt * .6, cy, c.roll * .8 * (S.bob ? 1 : 0), 'YXZ'); srel.set(0, 1.6, 0); }
    else { const q = Math.max(cp, -.1); tgt.set(c.x, c.y + 1.25, c.z); dir.set(Math.sin(cy) * Math.cos(q), Math.sin(q), Math.cos(cy) * Math.cos(q)); const want = 5.6 + sp * .055; let d = 1.2; for (; d < want; d += .2) if (inside(tgt.x + dir.x * d, tgt.y + dir.y * d, tgt.z + dir.z * d)) break; d = Math.max(1.2, Math.min(d - .25, want)); dist = d < dist ? lerp(dist, d, 1 - Math.exp(-20 * dt)) : lerp(dist, d, 1 - Math.exp(-3 * dt)); cam.position.copy(tgt).addScaledVector(dir, dist); shake *= Math.exp(-7 * dt); if (!calm) cam.position.y += Math.sin(gt * 55) * shake * .12; look3.copy(tgt).addScaledVector(dir, -6); cam.rotation.order = 'XYZ'; cam.lookAt(look3); }
    const fv = (S.carFp ? S.fov : 64) + (innerWidth < innerHeight ? 10 : 0) + (S.bob ? 13 * smooth(8, 36, sp) : 0); if (Math.abs(fv - cam.fov) > .04) { cam.fov = lerp(cam.fov, fv, 1 - Math.exp(-4 * dt)); cam.updateProjectionMatrix(); } pl.root.visible = false;
  };
  const camera = dt => {
    if (cars3.drive) return driveCam(dt); if (pl.fp) return eyes(dt); cam.rotation.order = 'XYZ';
    const p = pl.p, k = 1 - Math.exp(-16 * dt); tgt.x = lerp(tgt.x, p.x, 1 - Math.exp(-28 * dt)); tgt.z = lerp(tgt.z, p.z, 1 - Math.exp(-28 * dt)); tgt.y = lerp(tgt.y, p.y + 1.55, k); if (tgt.distanceTo(p) > 12) tgt.set(p.x, p.y + 1.55, p.z);
    dir.set(Math.sin(cy) * Math.cos(cp), Math.sin(cp), Math.cos(cy) * Math.cos(cp)); const want = cd * (pl.glide ? 1.5 : 1); let d = .5; for (; d < want; d += .22) if (inside(tgt.x + dir.x * d, tgt.y + dir.y * d, tgt.z + dir.z * d)) break; d = Math.max(.5, Math.min(d - .2, want)); dist = d < dist ? lerp(dist, d, 1 - Math.exp(-30 * dt)) : lerp(dist, d, 1 - Math.exp(-4 * dt));
    cam.position.copy(tgt).addScaledVector(dir, dist); cam.position.y = Math.max(cam.position.y, .35, hAt(cam.position.x, cam.position.z) + .28); if (!calm && pl.land > .5) shake = pl.land * .1; shake *= Math.exp(-9 * dt); cam.position.y += Math.sin(gt * 60) * shake;
    look3.copy(tgt).addScaledVector(dir, -6); cam.lookAt(look3); const fv = (innerWidth < innerHeight ? 74 : 62) + (!S.bob ? 0 : 9 * smooth(7, 13, Math.hypot(pl.v.x, pl.v.z))); if (Math.abs(fv - cam.fov) > .05) { cam.fov = lerp(cam.fov, fv, 1 - Math.exp(-5 * dt)); cam.updateProjectionMatrix(); } pl.root.visible = dist > .9;
  };
  const title = t => { const a = calm ? 0 : Math.sin(t * .03) * .09; cam.position.set(68 - 14 * a, 88, 236 + 30 * a); cam.rotation.set(-.2, .3 + a, 0, 'YXZ'); };

  /* ---------- Schleife ---------- */
  let last = performance.now(), acc = 0, fc = 0, ft = 0, bad = 0, good = 0; const sx = new THREE.Vector3(), ax = new THREE.Vector3(), ay = new THREE.Vector3(), sd = new THREE.Vector3(...SUN);
  ax.crossVectors(new THREE.Vector3(0, 1, 0), sd).normalize(); ay.crossVectors(sd, ax);
  const sim = (dt, i) => { const w = loot.slow || 1; gt += dt; mt += dt * w; pl.view = cy + Math.PI; pl.pitch = cp; moveMovers(mt); openNear(pl.p); const c = cars3.drive, y0 = c?.yaw, ev = cars3.step(dt * w, i, pl.p, !c, people); if (c) { c.dyaw = (c.dyaw || 0) + ((c.yaw - y0 + 9.42478) % 6.28319 - 3.14159); pl.p.set(c.x, c.y, c.z); pl.v.set(c.vx, 0, c.vz); pl.t += dt; pl.ground = true; for (const [, k] of ev) { if (gt - (S.hit || 0) > .18) { S.hit = gt; sound.crash(k); shake = Math.max(shake, Math.min(1, k / 14)); } } } else pl.step(dt, i); };
  const frame = () => {
    renderer.info.reset(); cam.updateMatrixWorld(); const F = cam.getWorldDirection(dir); flora.update(cam, F);
    sx.copy(S.mode === 'title' ? cam.position : pl.p).addScaledVector(F, q.ext * .45); if (S.mode === 'title') sx.addScaledVector(F, 20); const tx = 2 * q.ext / q.sh, a = Math.round(sx.dot(ax) / tx) * tx, b = Math.round(sx.dot(ay) / tx) * tx, c = sx.dot(sd); sun.target.position.set(0, 0, 0).addScaledVector(ax, a).addScaledVector(ay, b).addScaledVector(sd, c); sun.position.copy(sun.target.position).addScaledVector(sd, 300);
    renderer.shadowMap.autoUpdate = q !== Q.low; if ((tickN = (tickN + 1) % 2) === 0) renderer.shadowMap.needsUpdate = true; post.render(scene, cam, gt);
  };
  const visuals = dt => {
    U.t.value += dt; const t = U.t.value; let fb = null, fd = 1e9; beacons.forEach((b, i) => { const f = flames[i]; f.visible = b.lit; if (b.lit) { f.rotation.y = Math.atan2(cam.position.x - b.x, cam.position.z - b.z); const d = cam.position.distanceTo(f.position); if (d < fd) { fd = d; fb = b; } } }); if (fb) { fireLight.position.set(fb.x, fb.y + 2.4, fb.z); fireLight.intensity = 46 + 5 * Math.sin(t * 5); } else fireLight.intensity = 0;
    gems.tick(t, S.got, cam); traffic.tick(t, cam.position); showRooms(S.mode === 'title' ? cam.position : pl.p); cars3.draw(t, cam.position, cars3.drive && S.carFp); rope(pl, dt); people.draw(cam, cam.getWorldDirection(look3)); dust.position.copy(cam.position); return fd;
  };
  const far0 = new THREE.Vector3(0, 500, 0), zero = new THREE.Vector3();
  const loop = now => {
    requestAnimationFrame(loop); const raw = (now - last) / 1000; last = now; const dt = Math.min(raw, .1); if (S.mode === 'pause' || S.mode === 'map') { return; }
    if (S.mode === 'play' || S.mode === 'win') { if (S.mode === 'play') { read(dt); S.time += dt; } else { inp.x = inp.z = 0; inp.jump = inp.hold = inp.sw = inp.zip = false; } const n = Math.max(1, Math.ceil(dt * 75)); for (let i = 0; i < n; i++) { sim(dt / n, inp); inp.jump = inp.zip = false; } events(); if (S.mode === 'play') { rules(); hint(); } loot.update(dt); if (people.update(dt * loot.slow, pl.p, pl.v, cars3.drive, cars3.L)) sound.play('yell'); camera(dt); compass(); }
    else { gt += dt; mt += dt; moveMovers(mt); cars3.step(dt, {}, far0, true, people); people.update(dt, far0, zero, null, cars3.L); title(gt); }
    const fd = visuals(dt * (S.mode === 'title' ? 1 : loot.slow || 1)); if (S.mode === 'play') { const sp = pl.v.length(); sound.ambient(sp, pl.p.y, lerp(.62, .22, clamp(pl.p.y / 70, 0, 1)), clamp(1 - fd / 16, 0, 1), gt); sound.breath(dt, cars3.drive ? 0 : pl.effort, pl.swim); sound.engine(cars3.drive, inp.sy || 0, inp.run, dt); } frame();
    // Auflösung an die Bildrate anpassen
    fc++; ft += raw; if (ft > 1.4) { const fps = fc / ft; S.fps = fps; fc = ft = 0; if (S.q === 'auto' && document.hasFocus()) { if (fps < 38) { good = 0; if (scale > .78) { scale = Math.max(.75, scale * .9); resize(); } else if (fps < 29 && S.level === 'mid' && ++bad > 1) { scale = .9; setQ('low'); } } else if (fps > 57 && ++good > 5) { good = 0; if (scale < (touchUI ? 1.7 : 1)) { scale = Math.min(touchUI ? 1.7 : 1, scale * 1.1); resize(); } else if (S.level === 'low' && !touchUI && (S.up = (S.up || 0) + 1) < 4) { bad = 0; setQ('mid'); } else if (S.level === 'mid' && !touchUI && devicePixelRatio >= 1 && !S.tried) { S.tried = 1; setQ('high'); } } } }
  };
  if (touchUI) $('keys').innerHTML = '<dt>Links ziehen</dt><dd>Laufen, weit ziehen zum Rennen</dd><dt>Rechts ziehen</dt><dd>Umsehen</dd><dt>Kanten</dt><dd>Dagegen springen, du ziehst dich hoch</dd><dt>Wände</dt><dd>Rennend anspringen zum Wandlauf, noch einmal Sprung zum Abstoßen</dd><dt>Seil</dt><dd>Halten zum Schwingen, Zug zieht dich zum Ziel in der Bildmitte</dd><dt>Container</dt><dd>Mit „Auf“ öffnen, Gegenstände links antippen</dd><dt>Ansicht</dt><dd>Figur von hinten sehen</dd>';
  hud(); await step('Letzter Schliff …', .95); S.mode = 'title'; title(0); visuals(.01); cam.updateMatrixWorld(); frame(); $('load').hidden = true; show('title'); $('bStart').focus({ preventScroll: true }); requestAnimationFrame(loop);
  window.sturmkap = { spans, masses, lowOnes, loot, rope, parked: cars, shafts, cars: cars3, people, use, hint, inp, openNear, showRooms, renderer, near, touch, S, pl, cam, beacons, shards, moving, sim, frame, camera, visuals, post, setQ, houses, stairs, decks, ladders, hAt, flora, rules, compass, scene, q: () => q, set: (a, b, c) => { cy = a; cp = b ?? cp; cd = c ?? cd; }, time: () => gt };
}

/* ---------- Szenenteile ---------- */
function flame(scene, b) { // Lichtsäule über einem laufenden Sender
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: 2, uniforms: { uT: U.t }, vertexShader: 'varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 vU;uniform float uT;void main(){float x=abs(vU.x-.5)*2.,f=exp(-x*x*9.)*.35+exp(-x*x*160.)*1.6;f*=(1.-vU.y)*(1.-vU.y)*(.75+.25*sin(vU.y*90.-uT*7.));gl_FragColor=vec4(vec3(.45,1.7,2.4)*f*smoothstep(1.,.8,x),0.);}' });
  const o = new THREE.Mesh(new THREE.PlaneGeometry(3, 90).translate(0, 45, 0), m); o.position.set(b.x, b.y + 1.2, b.z); o.renderOrder = 8; o.visible = false; scene.add(o); return o;
}
// Schwebewagen: Karosserie aus Querschnitten, Lichter getrennt
function carGeo(fine) {
  let Z = [-2.25, -2.18, -1.9, -1.3, -.7, .1, .8, 1.4, 1.9, 2.15, 2.24], W = [.62, .80, .92, .97, .97, .97, .96, .93, .86, .72, .5], H = [.55, .66, .74, .95, 1.10, 1.12, .98, .74, .62, .54, .46], n = fine ? 28 : 14, p = [], c = [], ix = [];
  if (fine) { const u = [], up = (A, f) => { const o = []; for (let i = 0; i < 21; i++) { const t = i / 2, k = Math.min(9, t | 0), v = t - k, g = j => A[Math.max(0, Math.min(10, j))], a = g(k - 1), b = g(k), c = g(k + 1), d = g(k + 2); o.push(b + .5 * v * (c - a + v * (2 * a - 5 * b + 4 * c - d + v * (3 * (b - c) + d - a)))); } return o; }; W = up(W); H = up(H); Z = up(Z); }
  Z.forEach((z, k) => { for (let i = 0; i < n; i++) { const a = i / n * 6.2832, ca = Math.cos(a), sa = Math.sin(a), e = .55, x = Math.sign(ca) * Math.abs(ca) ** e * W[k], y0 = Math.sign(sa) * Math.abs(sa) ** e, top = H[k], y = y0 > 0 ? .55 + (top - .55) * y0 : .55 + y0 * .30, tap = y > .62 ? 1 - .42 * (y - .62) / .5 : 1; p.push(x * tap, y - .02, z); const q = fine ? k / 2 : k, g = y > .68 && y < top - .035 + (q > 5 ? .2 : 0) && q > 1.2 && q < 7.4; c.push(...(g ? [.012, .014, .018] : y < .36 ? [.03, .03, .035] : [1, 1, 1])); } });
  for (let k = 0; k < Z.length - 1; k++) for (let i = 0; i < n; i++) { const a = k * n + i, b = k * n + (i + 1) % n; ix.push(a, b, a + n, b, b + n, a + n); } for (const k of [0, Z.length - 1]) for (let i = 1; i < n - 1; i++) k ? ix.push(k * n, k * n + i, k * n + i + 1) : ix.push(0, i + 1, i);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(ix); g.computeVertexNormals(); if (!fine) return g;
  const f = g.toNonIndexed(), P = f.attributes.position, K = f.attributes.color; for (let i = 0; i < P.count; i += 6) { const q = i / 6, k = q / n | 0, a = Math.sin((q % n + .5) / n * 6.2832), z = k < 20 ? (Z[k] + Z[k + 1]) / 2 : 9, glass = k < 20 && a > .2 && (z > .5 && z < 1.4 || z < -1.0 && z > -1.75 || Math.abs(z + .28) < .72 && Math.abs(z + .38) > .09 && a < .8), c = glass ? [.010, .012, .015] : a < -.3 ? [.03, .03, .035] : [1, 1, 1]; for (let j = i; j < Math.min(P.count, i + 6); j++) K.setXYZ(j, ...c); }
  return f;
}
function fleet(scene) {
  const body = carGeo(true), far = carGeo(), P = [], C = [], b = (x, y, z, w, h, d, c) => { const g = new THREE.BoxGeometry(w, h, d).toNonIndexed().translate(x, y, z).attributes.position.array; P.push(...g); for (let i = 0; i < g.length; i += 3) C.push(...c); }; for (const s of [-1, 1]) { b(s * .55, .52, 2.16, .42, .05, .12, [7, 7.4, 8]); b(s * .5, .60, -2.2, .55, .05, .1, [6, .2, .1]); b(s * .7, .22, 0, .1, .05, 3, [.3, 1.6, 2.2]); }
  const li = new THREE.BufferGeometry(); li.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); li.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  const pal = [0xa4aab0, 0x24282d, 0xd2d4d6, 0x8a1c1c, 0x1f5a86, 0x565d64, 0xb08a3a], o = new THREE.Object3D(), mk = (n, sh, geo = far) => { const a = new THREE.InstancedMesh(geo, M.car, n), l = new THREE.InstancedMesh(li, M.glow, n); a.castShadow = sh; a.receiveShadow = true; for (const m of [a, l]) { m.frustumCulled = false; scene.add(m); } const c = new THREE.Color(); for (let i = 0; i < n; i++) a.setColorAt(i, c.setHex(pal[i * 7 % 11 % 7])); return [a, l]; };
  const [na, nl] = mk(24, true, body), near = cars.map(() => new THREE.Matrix4()); nl.visible = false; let nt = 0;
  const [pa, pl] = mk(cars.length, true); cars.forEach((c, i) => { o.position.set(c.x, c.y, c.z); o.rotation.set(0, c.yaw + (c.k > .5 ? Math.PI : 0), 0); o.updateMatrix(); pa.setMatrixAt(i, o.matrix); near[i].copy(o.matrix); if (c.k > .86 || c.k < .1) o.scale.setScalar(1); else o.scale.set(1, 1, .001); o.updateMatrix(); pl.setMatrixAt(i, o.matrix); o.scale.setScalar(1); });
  const L = [], gx = BX.slice(1).map((b, i) => (BX[i][1] + b[0]) / 2), gz = BZ.slice(1).map((b, i) => (BZ[i][1] + b[0]) / 2); let s = 1; const rn = () => (s = s * 16807 % 2147483647) / 2147483647; for (let i = 0; i < 110; i++) { const z = i % 2, A = z ? gx : gz, h = 50 + (i % 3) * 9, k = i * 5 % A.length, d = (i % 4 < 2) ? 1 : -1; L.push({ z, at: A[k] + d * 2.4, y: h + d * 1.5 + rn() * 1.5, d, sp: 15 + rn() * 9, o: rn() * 1100 }); }
  const [fa, fl] = mk(L.length, false); const none = new THREE.Matrix4().makeScale(0, 0, 0), col = new THREE.Color(); const pos = (i, k) => { const c = L[i], t = U.t.value, u = ((c.o + t * c.sp) % 1100 - 550) * c.d; k.x = c.z ? c.at : u; k.y = c.y; k.z = c.z ? u : c.at; return c; }; return { pal, air: { at: pos, each(f) { const k = {}; for (let i = 0; i < L.length; i++) { const c = pos(i, k), s = c.d * c.sp; f(k.x, k.y, k.z, c.z ? 0 : s, c.z ? s : 0, i); } } }, make: n => mk(n, true, body), hide(i) { const c = new THREE.Color(); pa.getColorAt(i, c); near[i].copy(none); pa.setMatrixAt(i, none); pl.setMatrixAt(i, none); pa.instanceMatrix.needsUpdate = pl.instanceMatrix.needsUpdate = true; nt = 0; return c; }, tick(t, eye) { if (eye && nt++ % 20 === 0) { let k = 0; cars.forEach((c, i) => { const h = !c.gone && k < 24 && Math.hypot(c.x - eye.x, c.z - eye.z) < 55; if (h) { na.setMatrixAt(k, near[i]); pa.getColorAt(i, col); na.setColorAt(k++, col); } pa.setMatrixAt(i, h ? none : near[i]); }); na.count = k; na.instanceMatrix.needsUpdate = na.instanceColor.needsUpdate = pa.instanceMatrix.needsUpdate = true; } L.forEach((c, i) => { const u = ((c.o + t * c.sp) % 1100 - 550) * c.d; o.position.set(c.z ? c.at : u, c.y + Math.sin(t * .7 + i) * .4, c.z ? u : c.at); o.rotation.set(0, c.z ? (c.d > 0 ? 0 : Math.PI) : c.d * Math.PI / 2, 0); o.scale.setScalar(1.15); o.updateMatrix(); fa.setMatrixAt(i, o.matrix); fl.setMatrixAt(i, o.matrix); }); fa.instanceMatrix.needsUpdate = fl.instanceMatrix.needsUpdate = true; } };
}
function gemMesh(scene) {
  const g = new THREE.OctahedronGeometry(.24, 0).scale(.72, 1.25, .72), m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0xff9a1f, roughness: .12, metalness: .1, emissive: 0xff6a08, emissiveIntensity: 1.5, flatShading: true }), shards.length); m.frustumCulled = false; m.castShadow = true; scene.add(m); const o = new THREE.Object3D();
  return { tick(t, got) { shards.forEach((s, i) => { o.position.set(s[0], s[1] + Math.sin(t * 1.8 + i) * .1, s[2]); o.rotation.y = t * 1.3 + i; o.scale.setScalar(got.has(i) ? 0 : 1); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.instanceMatrix.needsUpdate = true; } };
}
function motes(scene) { // schwebende Pollen im Gegenlicht
  const n = 260, a = new Float32Array(n * 3); for (let i = 0; i < a.length; i++) a[i] = Math.random() * 24; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: U.t }, vertexShader: 'uniform float uT;varying float a;void main(){vec3 p=mod(position+vec3(uT*.5,sin(uT*.3+position.x)*.6,uT*.2)-cameraPosition,24.)-12.;vec4 v=viewMatrix*vec4(p+cameraPosition,1.);a=smoothstep(12.,6.,length(p))*smoothstep(1.,2.5,length(p))*(.5+.5*sin(uT*1.4+position.z*4.));gl_PointSize=34./max(-v.z,1.);gl_Position=projectionMatrix*v;}', fragmentShader: 'varying float a;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(vec3(.8,.75,.7)*.16*a*smoothstep(.5,.1,d),1.);}' });
  const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 9; scene.add(p); return p;
}
main().catch(e => { console.error(e); $('ltxt').textContent = 'Das Spiel konnte nicht starten: ' + e.message; });
