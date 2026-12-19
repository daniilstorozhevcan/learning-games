/* Leo's Beach Cleanup 3D: the realistic three.js beach.
   The game logic (index.html) keeps working in normalised beach coordinates
   (fx 0..1 across, fy .34 at the shoreline .. .97 at the back) and this module
   draws everything: sky, sea with shore foam, wet and dry sand, Leo, the litter,
   palms, rocks, gulls, footprints and the lifeguard who handles dangerous things. */
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/* ---------- world mapping ---------- */
const BW = 26, BD = 14;                       // play area in metres
const FY0 = .34, FY1 = .97;
export const toWorld = (fx, fy) => ({ x: (fx - .5) * BW, z: -7 + (fy - FY0) / (FY1 - FY0) * BD });
const toNorm = (x, z) => ({ fx: x / BW + .5, fy: FY0 + (z + 7) / BD * (FY1 - FY0) });

/* ---------- noise ---------- */
function hash(x, y) { const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); }
function vnoise(x, y, P) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const w = P ? (a => ((a % P) + P) % P) : (a => a);
  const a = hash(w(ix), w(iy)), b = hash(w(ix + 1), w(iy)), c = hash(w(ix), w(iy + 1)), d = hash(w(ix + 1), w(iy + 1));
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, P, oct = 4) { let s = 0, a = .5, f = 1; for (let i = 0; i < oct; i++) { s += a * vnoise(x * f, y * f, P ? P * f : 0); a *= .5; f *= 2; } return s; }
let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/* ground height: must match groundY() in the water shader */
function groundY(x, z) {
  let y = z < -7 ? (z + 7) * .085 : (z + 7) * .03;
  if (z > -2) y += .035 * (vnoise(x * .35, z * .35) - .5) * Math.min(1, (z + 2) / 3);
  if (z > 9) { const t = z - 9; y += t * t * .03 + (fbm(x * .06, z * .06) - .4) * t * .12; }
  return y;
}

/* ---------- textures drawn in code ---------- */
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function sandTextures() {
  const N = 512, [c, g] = canvas(N, N), [cn, gn] = canvas(N, N);
  const img = g.createImageData(N, N), nimg = gn.createImageData(N, N), H = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = i / N, v = j / N;
    const n = fbm(u * 8, v * 8, 8, 5), gr = hash(i * 1.3, j * 2.1);
    const ripple = Math.sin(2 * Math.PI * (6 * u + .6 * Math.sin(2 * Math.PI * (2 * v + u)) + .25 * fbm(u * 4, v * 4, 4, 3)));
    H[j * N + i] = ripple * .55 + gr * .45 + n * .3;
    let r = 224, gg = 194, b = 146;                        // dry sand
    const t = n * .9 + (gr - .5) * .35;
    r += (t - .5) * 44; gg += (t - .5) * 40; b += (t - .5) * 36;
    if (gr > .985) { r -= 70; gg -= 62; b -= 52; }         // dark grains
    else if (gr < .012) { r += 25; gg += 25; b += 30; }    // bright quartz
    const k = (j * N + i) * 4; img.data[k] = r; img.data[k + 1] = gg; img.data[k + 2] = b; img.data[k + 3] = 255;
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const hx = H[j * N + (i + 1) % N] - H[j * N + (i - 1 + N) % N], hy = H[((j + 1) % N) * N + i] - H[((j - 1 + N) % N) * N + i];
    const s = 1.6, nx = -hx * s, ny = -hy * s, l = Math.hypot(nx, ny, 1), k = (j * N + i) * 4;
    nimg.data[k] = (nx / l * .5 + .5) * 255; nimg.data[k + 1] = (ny / l * .5 + .5) * 255; nimg.data[k + 2] = (1 / l * .5 + .5) * 255; nimg.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0); gn.putImageData(nimg, 0, 0);
  const map = new THREE.CanvasTexture(c), nmap = new THREE.CanvasTexture(cn);
  map.colorSpace = THREE.SRGBColorSpace;
  for (const t of [map, nmap]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
  return { map, nmap };
}
function stripesTex(cols, n = 8, vertical = false) {
  const [c, g] = canvas(256, 256);
  for (let i = 0; i < n; i++) { g.fillStyle = cols[i % cols.length]; if (vertical) g.fillRect(0, i * 256 / n, 256, 256 / n + 1); else g.fillRect(i * 256 / n, 0, 256 / n + 1, 256); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function recycleTex() {
  const [c, g] = canvas(128, 128);
  g.fillStyle = 'rgba(0,0,0,0)'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#fff'; g.font = 'bold 104px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('\u267B', 64, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function newspaperTex() {
  const [c, g] = canvas(256, 192);
  g.fillStyle = '#e9e6dc'; g.fillRect(0, 0, 256, 192); g.fillStyle = '#222'; g.fillRect(14, 12, 228, 18);
  g.fillStyle = '#777';
  for (let col = 0; col < 3; col++) for (let y = 40; y < 180; y += 6) g.fillRect(14 + col * 78, y, 66 - (hash(col, y) > .8 ? 30 : 0), 2.4);
  g.fillStyle = '#9a9a9a'; g.fillRect(170, 40, 72, 50);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function hazardTex() {
  const [c, g] = canvas(128, 128);
  g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#ff7b00'; g.beginPath(); g.moveTo(64, 14); g.lineTo(116, 108); g.lineTo(12, 108); g.closePath(); g.fill();
  g.fillStyle = '#111'; g.font = 'bold 64px Arial'; g.textAlign = 'center'; g.fillText('!', 64, 98);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function netTex() {
  const [c, g] = canvas(256, 256);
  g.clearRect(0, 0, 256, 256); g.strokeStyle = '#fff'; g.lineWidth = 5;
  for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32 + 64, 256); g.stroke(); g.beginPath(); g.moveTo(i * 32 + 64, 0); g.lineTo(i * 32, 256); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2); return t;
}
function frondTex() {
  const [c, g] = canvas(128, 512);
  g.clearRect(0, 0, 128, 512);
  g.strokeStyle = '#fff'; g.lineCap = 'round';
  for (let y = 18; y < 500; y += 9) {
    const len = 58 * Math.sin(Math.PI * Math.min(1, y / 470)) + 6;
    g.lineWidth = 5;
    g.beginPath(); g.moveTo(64, y); g.quadraticCurveTo(64 - len * .5, y + 6, 64 - len, y + 26); g.stroke();
    g.beginPath(); g.moveTo(64, y); g.quadraticCurveTo(64 + len * .5, y + 6, 64 + len, y + 26); g.stroke();
  }
  g.lineWidth = 6; g.beginPath(); g.moveTo(64, 0); g.lineTo(64, 512); g.stroke();
  return new THREE.CanvasTexture(c);
}
function footTex() {
  const [c, g] = canvas(64, 128);
  g.fillStyle = '#fff';
  g.beginPath(); g.ellipse(32, 40, 18, 28, 0, 0, 7); g.fill();
  g.beginPath(); g.ellipse(32, 98, 14, 20, 0, 0, 7); g.fill();
  return new THREE.CanvasTexture(c);
}

/* ---------- material helpers ---------- */
const M = {
  std: (color, r = .6, m = 0, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: r, metalness: m }, o)),
  plastic: (color, op = 1) => new THREE.MeshPhysicalMaterial({ color, roughness: .28, clearcoat: .6, clearcoatRoughness: .2, transparent: op < 1, opacity: op, side: op < 1 ? THREE.DoubleSide : THREE.FrontSide, depthWrite: op >= 1 }),
  glass: (color, op = .55) => new THREE.MeshPhysicalMaterial({ color, roughness: .04, metalness: 0, clearcoat: 1, transparent: true, opacity: op, envMapIntensity: 1.6, depthWrite: false }),
  metal: (color, r = .3) => new THREE.MeshStandardMaterial({ color, roughness: r, metalness: 1 }),
};
function crumple(geo, amt, f = 6) {
  const p = geo.attributes.position, v = new THREE.Vector3(), o = rnd() * 50;
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = vnoise(v.x * f + o, v.y * f + v.z * f * .7) - .5; v.multiplyScalar(1 + n * amt); p.setXYZ(i, v.x, v.y, v.z); }
  geo.computeVertexNormals(); return geo;
}
const lathe = (pts, seg = 24) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg);
function mesh(geo, mat, parent, pos, rot, scl) {
  const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true;
  if (pos) m.position.set(pos[0], pos[1], pos[2]); if (rot) m.rotation.set(rot[0], rot[1], rot[2]); if (scl) m.scale.set(scl[0], scl[1], scl[2]);
  if (parent) parent.add(m); return m;
}
function tube(points, r, mat, parent, closed = false, seg = 64) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(p[0], p[1], p[2])), closed);
  return mesh(new THREE.TubeGeometry(curve, seg, r, 8, closed), mat, parent);
}
function coil(n, R, h = .01) { const pts = []; for (let i = 0; i <= n; i++) { const a = i * .7 + rnd() * .3, r = R * (.55 + .45 * rnd()); pts.push([Math.cos(a) * r, h + rnd() * .012, Math.sin(a) * r]); } return pts; }

/* ---------- litter: one small model per item (sizes slightly larger than life so kids can spot them) ---------- */
const HEX = { blue: '#3d8fd6', white: '#f3f3f0', green: '#2f9e44', red: '#d9302c', yellow: '#f2c418', brown: '#9c6a3c', grey: '#9aa1a8', orange: '#f07c14', pink: '#f27aa6' };
function bottleGeo(h = .26, r = .045) { return lathe([[0, 0], [r * .9, 0], [r, .01], [r, h * .62], [r * .95, h * .7], [r * .42, h * .86], [r * .36, h * .97], [r * .38, h], [0, h]]); }
function cupGeo(rb = .03, rt = .045, h = .1) { const g = lathe([[rb * .9, .002], [rb, 0], [rt, h], [rt * 1.06, h + .004], [rt * .98, h + .006]]); return g; }
const BUILD = {
  bottle(g, c) { const b = mesh(bottleGeo(), M.plastic(c, .55), g, [0, .045, 0], [0, 0, Math.PI / 2]); mesh(new THREE.CylinderGeometry(.018, .018, .02, 16), M.plastic(HEX.blue), b, [0, .265, 0]); mesh(new THREE.CylinderGeometry(.0465, .0465, .07, 24, 1, true), M.std('#e8f4ff', .5, 0, { side: THREE.DoubleSide }), b, [0, .12, 0]); },
  bag(g, c) { mesh(crumple(new THREE.SphereGeometry(.16, 28, 18), .9, 7), M.plastic('#f4f6f7', .72), g, [0, .03, 0], null, [1, .22, .8]); mesh(crumple(new THREE.TorusGeometry(.04, .012, 6, 16, 3.5), .5), M.plastic('#f4f6f7', .72), g, [.13, .04, 0], [1.3, 0, 0]); },
  straw(g, c) { tube([[-.11, .008, 0], [.02, .008, .01], [.06, .02, .03], [.08, .04, .06]], .006, M.plastic(c), g); },
  cup(g, c) { mesh(crumple(cupGeo(), .25), M.plastic(c, .95), g, [0, .045, 0], [0, 0, Math.PI / 2 - .1]); },
  lid(g, c) { mesh(new THREE.CylinderGeometry(.052, .052, .008, 28), M.plastic(c, .85), g, [0, .006, 0], [.1, 0, .05]); mesh(new THREE.TorusGeometry(.05, .006, 6, 28), M.plastic(c, .85), g, [0, .01, 0], [Math.PI / 2 + .1, 0, 0]); },
  wrapper(g, c) { mesh(crumple(new THREE.SphereGeometry(.06, 20, 12), .8, 9), M.std(c, .25, .6), g, [0, .012, 0], null, [1.4, .25, .8]); },
  container(g, c) { const m = M.plastic(c, .8); mesh(new THREE.BoxGeometry(.16, .06, .11), m, g, [0, .03, 0]); mesh(new THREE.BoxGeometry(.17, .008, .12), m, g, [.03, .07, .02], [0, .3, .15]); },
  fragments(g) { ['#3d8fd6', '#f3f3f0', '#d9302c', '#2f9e44', '#f2c418', '#f07c14', '#3d8fd6'].forEach((col, i) => mesh(new THREE.TetrahedronGeometry(.014 + rnd() * .014), M.plastic(col), g, [(rnd() - .5) * .22, .008, (rnd() - .5) * .16], [rnd() * 3, rnd() * 3, rnd() * 3], [1, .4, 1.3])); },
  caps(g) { ['#3d8fd6', '#d9302c', '#f3f3f0', '#2f9e44'].forEach(col => { mesh(new THREE.CylinderGeometry(.016, .016, .014, 18), M.plastic(col), g, [(rnd() - .5) * .16, .007, (rnd() - .5) * .12], [rnd() < .3 ? Math.PI / 2 : 0, 0, 0]); }); },
  styrofoam(g) { mesh(crumple(new THREE.BoxGeometry(.3, .11, .2, 6, 3, 4), .06, 12), M.std('#fbfbf7', .95), g, [0, .055, 0], [0, 0, .06]); },
  foambox(g) { const m = M.std('#f7f7f2', .92); mesh(new THREE.BoxGeometry(.15, .035, .15), m, g, [0, .018, 0]); const lid = new THREE.Group(); lid.position.set(0, .036, -.075); lid.rotation.x = -1.9; g.add(lid); mesh(new THREE.BoxGeometry(.15, .035, .15), m, lid, [0, -.018, .075]); },
  foamtray(g) { const m = M.std('#f7f7f2', .9); mesh(new THREE.BoxGeometry(.24, .012, .16), m, g, [0, .006, 0]); [[0, .07], [0, -.07]].forEach(p => mesh(new THREE.BoxGeometry(.24, .02, .012), m, g, [p[0], .014, p[1]])); [[.115, 0], [-.115, 0]].forEach(p => mesh(new THREE.BoxGeometry(.012, .02, .16), m, g, [p[0], .014, p[1]])); },
  foamcup(g) { mesh(crumple(cupGeo(.03, .045, .1), .35), M.std('#f7f7f2', .9, 0, { side: THREE.DoubleSide }), g, [0, .04, 0], [0, 0, Math.PI / 2 - .15], [1, 1, .75]); },
  foambits(g) { for (let i = 0; i < 12; i++) mesh(new THREE.SphereGeometry(.008 + rnd() * .01, 8, 6), M.std('#fbfbf7', .9), g, [(rnd() - .5) * .2, .008, (rnd() - .5) * .16]); },
  newspaper(g) { const m = M.std('#ffffff', .95, 0, { map: newspaperTex(), side: THREE.DoubleSide }); const a = mesh(new THREE.PlaneGeometry(.28, .2), m, g, [0, .012, 0], [-Math.PI / 2, 0, .2]); const b = mesh(new THREE.PlaneGeometry(.28, .2), m, g, [.02, .05, -.09], [-Math.PI / 2 + .7, 0, .2]); },
  cardboard(g) { mesh(new THREE.BoxGeometry(.36, .02, .26), M.std('#b88a55', .95), g, [0, .01, 0], [0, .3, 0]); mesh(new THREE.BoxGeometry(.37, .022, .04), M.std('#c9b48a', .4), g, [0, .012, 0], [0, .3, 0]); },
  paperbag(g) { mesh(crumple(new THREE.BoxGeometry(.13, .2, .08, 4, 6, 3), .12, 8), M.std('#a9784a', .95), g, [0, .042, 0], [Math.PI / 2, 0, .4]); },
  tissue(g) { mesh(crumple(new THREE.SphereGeometry(.05, 18, 12), .7, 10), M.std('#fbfbfb', 1), g, [0, .03, 0], null, [1, .6, 1]); },
  wipes(g) { mesh(crumple(new THREE.BoxGeometry(.17, .03, .1, 6, 2, 4), .08), M.plastic('#e8f3fb'), g, [0, .016, 0]); mesh(new THREE.BoxGeometry(.06, .032, .04), M.plastic('#3d8fd6'), g, [0, .02, 0]); },
  alcan(g, c) { const can = new THREE.Group(); g.add(can); can.position.y = .035; can.rotation.z = Math.PI / 2; can.rotation.y = .2; mesh(crumple(new THREE.CylinderGeometry(.033, .033, .12, 28, 6), .07, 9), M.std(c, .32, .55), can); [.06, -.06].forEach(y => mesh(new THREE.CylinderGeometry(.03, .033, .006, 28), M.metal('#d8dadd', .25), can, [0, y, 0])); },
  tincan(g) { const can = new THREE.Group(); g.add(can); can.position.y = .042; can.rotation.z = Math.PI / 2; mesh(new THREE.CylinderGeometry(.04, .04, .1, 28, 1, true), M.metal('#c4c8cc', .35), can).material.side = THREE.DoubleSide; mesh(new THREE.CylinderGeometry(.0405, .0405, .07, 28, 1, true), M.std('#2b8a3e', .7, 0, { side: THREE.DoubleSide }), can); mesh(new THREE.CylinderGeometry(.04, .04, .004, 28), M.metal('#c4c8cc', .3), can, [0, -.05, 0]); const lid = mesh(new THREE.CylinderGeometry(.039, .039, .003, 28), M.metal('#d0d3d6', .25), can, [0, .06, .03]); lid.rotation.x = 1.1; },
  metalcap(g, c) { const geo = new THREE.CylinderGeometry(.018, .018, .007, 21); const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), r = Math.hypot(p.getX(i), p.getZ(i)); if (r > .015) { const k = 1 + .12 * Math.sign(Math.sin(a * 21)); p.setX(i, Math.cos(a) * .018 * k); p.setZ(i, Math.sin(a) * .018 * k); } } geo.computeVertexNormals(); mesh(geo, M.std(c, .3, .8), g, [0, .004, 0], [.2, 0, 0]); },
  foil(g) { const m = M.metal('#c9ccd0', .45); m.side = THREE.DoubleSide; mesh(crumple(new THREE.BoxGeometry(.2, .03, .14, 8, 2, 6), .08, 14), m, g, [0, .015, 0]); },
  glassbottle(g, c) { const b = mesh(bottleGeo(.3, .042), M.glass('#2f8a3a', .78), g, [0, .042, 0], [0, 0, Math.PI / 2 + .05]); mesh(new THREE.CylinderGeometry(.0428, .0428, .08, 24, 1, true), M.std('#efe6c8', .8, 0, { side: THREE.DoubleSide }), b, [0, .14, 0]); },
  jar(g) { const j = mesh(lathe([[0, 0], [.045, 0], [.05, .015], [.05, .09], [.04, .1], [.04, .11], [0, .11]]), M.glass('#dfeef0', .45), g, [0, .05, 0], [0, 0, Math.PI / 2]); mesh(new THREE.CylinderGeometry(.043, .043, .02, 24), M.metal('#c9a23a', .35), j, [0, .115, 0]); mesh(new THREE.SphereGeometry(.035, 12, 8), M.std('#d8c08a', 1), j, [0, .02, 0], null, [1, .4, 1]); },
  brokenglass(g) { const m = M.glass('#3a9a46', .8); m.side = THREE.DoubleSide; for (let i = 0; i < 6; i++) { const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(.04 + rnd() * .04, .01); s.lineTo(.01 + rnd() * .03, .05 + rnd() * .04); s.closePath(); mesh(new THREE.ExtrudeGeometry(s, { depth: .004, bevelEnabled: false }), m, g, [(rnd() - .5) * .22, .006, (rnd() - .5) * .16], [-Math.PI / 2 + (rnd() - .5) * .5, 0, rnd() * 6]); } const bt = mesh(lathe([[.03, 0], [.04, 0], [.042, .03], [.03, .07], [.018, .09], [.02, .1], [.012, .1]]), m, g, [.08, .03, .05], [0, 0, Math.PI / 2]); },
  net(g, c) { const geo = new THREE.PlaneGeometry(.75, .5, 18, 12); geo.rotateX(-Math.PI / 2); const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, .01 + .07 * fbm(p.getX(i) * 4 + 3, p.getZ(i) * 4) * (1 - Math.abs(p.getX(i)) / .5)); geo.computeVertexNormals(); const m = M.std(c, .85, 0, { alphaMap: netTex(), transparent: true, alphaTest: .4, side: THREE.DoubleSide }); mesh(geo, m, g); mesh(new THREE.SphereGeometry(.035, 14, 10), M.plastic(HEX.orange), g, [.3, .03, .15], null, [1, .75, 1]); },
  line(g) { const m = M.plastic('#d8f5ee', .85); tube(coil(60, .1), .0035, m, g, false, 200); tube(coil(30, .07), .0035, m, g, false, 120); },
  rope(g, c) { tube(coil(26, .12, .02), .017, M.std(c, .9), g, false, 160); },
  hook(g) { const h = new THREE.Group(); g.add(h); h.position.y = .012; h.rotation.x = -Math.PI / 2; h.scale.setScalar(1.6); const m = M.metal('#cfd3d6', .2); mesh(new THREE.TorusGeometry(.022, .0035, 8, 24, 4.2), m, h, [0, 0, 0], [0, 0, Math.PI]); mesh(new THREE.CylinderGeometry(.0035, .0035, .06, 8), m, h, [.022, .03, 0]); mesh(new THREE.TorusGeometry(.006, .002, 6, 12), m, h, [.022, .064, 0]); mesh(new THREE.ConeGeometry(.006, .014, 6), m, h, [-.022, .006, 0]); },
  floats(g, c) { [[0, 0], [.1, .05]].forEach(p => mesh(new THREE.SphereGeometry(.055, 24, 16), M.plastic(c), g, [p[0], .04, p[1]], [0, rnd() * 3, Math.PI / 2], [1, 1.35, 1])); },
  cigarette(g) { const c = new THREE.Group(); g.add(c); c.position.y = .008; c.rotation.z = Math.PI / 2; c.scale.setScalar(1.8); mesh(new THREE.CylinderGeometry(.0045, .0045, .03, 12), M.std('#f2efe8', .9), c, [0, .015, 0]); mesh(new THREE.CylinderGeometry(.0046, .0046, .022, 12), M.std('#d98a3a', .9), c, [0, -.011, 0]); },
  flipflop(g, c) { const s = new THREE.Shape(); s.absellipse(0, 0, .05, .13, 0, Math.PI * 2); const sole = mesh(new THREE.ExtrudeGeometry(s, { depth: .018, bevelEnabled: true, bevelSize: .004, bevelThickness: .004, bevelSegments: 2 }), M.std(c, .85), g, [0, .02, 0], [Math.PI / 2, 0, .4]); mesh(new THREE.TorusGeometry(.04, .006, 8, 18, Math.PI), M.std('#2b2b2b', .7), g, [0, .022, 0], [0, .4 + Math.PI / 2, 0]); },
  toy(g, c) { const car = new THREE.Group(); g.add(car); car.rotation.set(0, .5, .35); car.position.y = .035; const m = M.plastic(c); mesh(new THREE.BoxGeometry(.14, .04, .07), m, car, [0, .02, 0]); mesh(new THREE.BoxGeometry(.07, .035, .06), M.plastic('#74c0fc', .8), car, [-.01, .055, 0]); const wm = M.std('#222', .8); [[.045, .035], [.045, -.035], [-.045, .035]].forEach(p => mesh(new THREE.CylinderGeometry(.018, .018, .014, 16), wm, car, [p[0], 0, p[1]], [Math.PI / 2, 0, 0])); },
  balloon(g, c) { mesh(crumple(new THREE.SphereGeometry(.05, 20, 14), .5, 7), M.plastic(c), g, [0, .02, 0], null, [1.3, .45, 1]); tube([[.06, .006, 0], [.12, .006, .04], [.16, .006, -.02], [.24, .006, .03]], .0018, M.std('#eee', .8), g); },
  mask(g, c) { const geo = new THREE.CylinderGeometry(.12, .12, .09, 20, 1, true, -.7, 1.4); mesh(geo, M.std(c, .9, 0, { side: THREE.DoubleSide }), g, [0, .04, -.1], [Math.PI / 2, 0, 0]); [-1, 1].forEach(s => mesh(new THREE.TorusGeometry(.035, .0025, 6, 20), M.std('#f5f5f5', .9), g, [s * .095, .006, .03], [Math.PI / 2, 0, 0])); },
  food(g) { const core = mesh(lathe([[0, 0], [.02, .005], [.014, .03], [.012, .05], [.02, .075], [.026, .09], [0, .095]]), M.std('#f0e2b6', .8), g, [0, .022, 0], [0, 0, Math.PI / 2]); mesh(new THREE.SphereGeometry(.026, 14, 8, 0, Math.PI * 2, 0, 1.1), M.std('#b8262c', .5), core, [0, .07, 0]); const pm = M.std('#e6c34a', .7, 0, { side: THREE.DoubleSide }); for (let i = 0; i < 3; i++) { const a = i * 2.1; mesh(new THREE.CylinderGeometry(.03, .02, .16, 10, 4, true, 0, 1.2), pm, g, [.14 + Math.cos(a) * .04, .012, Math.sin(a) * .04], [Math.PI / 2, a, 0]); } mesh(new THREE.SphereGeometry(.012, 8, 6), M.std('#5a3d20', .9), g, [.14, .02, 0]); },
  snack(g, c) { mesh(crumple(new THREE.BoxGeometry(.18, .04, .13, 8, 3, 6), .18, 10), M.std(c, .25, .7), g, [0, .02, 0], [0, .4, 0]); },
  syringe(g) { const s = new THREE.Group(); g.add(s); s.position.y = .012; s.rotation.set(0, .6, Math.PI / 2); s.scale.setScalar(1.6); mesh(new THREE.CylinderGeometry(.008, .008, .07, 14), M.glass('#eaf6ff', .6), s); mesh(new THREE.CylinderGeometry(.0035, .0035, .05, 8), M.std('#f5f5f5', .6), s, [0, .055, 0]); mesh(new THREE.CylinderGeometry(.011, .011, .003, 14), M.std('#f5f5f5', .6), s, [0, .08, 0]); mesh(new THREE.CylinderGeometry(.004, .002, .008, 8), M.plastic('#f2c418'), s, [0, -.038, 0]); mesh(new THREE.CylinderGeometry(.0006, .0006, .03, 6), M.metal('#dfe3e6', .15), s, [0, -.056, 0]); },
  battery(g) { const b = new THREE.Group(); g.add(b); b.position.y = .016; b.rotation.set(0, .3, Math.PI / 2); b.scale.setScalar(1.5); mesh(new THREE.CylinderGeometry(.0105, .0105, .05, 20), M.std('#1d1d1f', .35, .3), b); mesh(new THREE.CylinderGeometry(.0107, .0107, .014, 20), M.std('#c27a2c', .3, .8), b, [0, .02, 0]); mesh(new THREE.CylinderGeometry(.004, .004, .003, 12), M.metal('#d8dadd'), b, [0, .027, 0]); },
  chemical(g, c) { const j = new THREE.Group(); g.add(j); j.rotation.set(0, .5, 1.45); j.position.y = .055; const m = M.plastic(c); mesh(new THREE.BoxGeometry(.12, .16, .07), m, j, [0, .08, 0]); mesh(new THREE.CylinderGeometry(.02, .02, .03, 14), m, j, [.03, .175, 0]); mesh(new THREE.CylinderGeometry(.022, .022, .015, 14), M.plastic('#222'), j, [.03, .195, 0]); mesh(new THREE.TorusGeometry(.03, .009, 8, 16, Math.PI), m, j, [-.025, .16, 0]); mesh(new THREE.PlaneGeometry(.07, .07), M.std('#fff', .6, 0, { map: hazardTex() }), j, [0, .08, .0355]); },
  sharpmetal(g) { const s = new THREE.Shape(); s.moveTo(0, 0); const pts = [[.12, .02], [.16, -.03], [.22, .03], [.2, .1], [.24, .14], [.15, .15], [.12, .2], [.07, .13], [.01, .16], [.03, .08]]; pts.forEach(p => s.lineTo(p[0], p[1])); s.closePath(); const m = M.std('#8a8f93', .55, .85, { side: THREE.DoubleSide }); mesh(crumple(new THREE.ExtrudeGeometry(s, { depth: .006, bevelEnabled: false }), .03, 20), m, g, [-.1, .025, .08], [-Math.PI / 2 + .15, 0, .3]); mesh(new THREE.CircleGeometry(.05, 12), M.std('#8b4a22', 1, 0, { transparent: true, opacity: .6 }), g, [-.02, .03, .02], [-Math.PI / 2 + .15, 0, 0]); },
};
const ITEM_SCALE = 2.4;
function buildItem(it) {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const f = BUILD[it.id] || BUILD.wrapper;
  f(inner, HEX[it.color] || '#cccccc');
  inner.scale.setScalar(ITEM_SCALE);
  inner.rotation.y = rnd() * Math.PI * 2;
  inner.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

/* ---------- people: Leo and the lifeguard ---------- */
function person(o) {
  const H = o.height, s = H / 1.35, root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const skin = M.std(o.skin, .55), shirt = M.std(o.shirt, .9), shorts = M.std(o.shorts, .9), shoe = M.std(o.shoes, .6), glove = M.std(o.gloves || o.skin, .6);
  const P = {};
  // legs (pivot at the hip)
  [-1, 1].forEach(side => {
    const hip = new THREE.Group(); hip.position.set(side * .075 * s, .62 * s, 0); body.add(hip);
    mesh(new THREE.CylinderGeometry(.068 * s, .062 * s, .16 * s, 14), shorts, hip, [0, -.06 * s, 0]);
    mesh(new THREE.CapsuleGeometry(.045 * s, .4 * s, 4, 12), skin, hip, [0, -.32 * s, 0]);
    const sh = mesh(new THREE.BoxGeometry(.09 * s, .07 * s, .19 * s), shoe, hip, [0, -.575 * s, .035 * s]);
    mesh(new THREE.BoxGeometry(.092 * s, .018 * s, .195 * s), M.std('#f1f3f5', .7), sh, [0, -.03 * s, 0]);
    P[side < 0 ? 'legL' : 'legR'] = hip;
  });
  mesh(new THREE.CylinderGeometry(.15 * s, .14 * s, .12 * s, 18), shorts, body, [0, .66 * s, 0], null, [1, 1, .72]);
  const torso = mesh(new THREE.CapsuleGeometry(.14 * s, .24 * s, 6, 18), shirt, body, [0, .88 * s, 0], null, [1, 1, .72]);
  if (o.logo) mesh(new THREE.PlaneGeometry(.13 * s, .13 * s), new THREE.MeshStandardMaterial({ map: o.logo, transparent: true, roughness: .9 }), body, [0, .9 * s, .103 * s]);
  // arms (pivot at the shoulder)
  [-1, 1].forEach(side => {
    const sh = new THREE.Group(); sh.position.set(side * .175 * s, 1.0 * s, 0); body.add(sh);
    mesh(new THREE.SphereGeometry(.06 * s, 14, 10), shirt, sh, [0, -.01 * s, 0]);
    mesh(new THREE.CylinderGeometry(.056 * s, .05 * s, .12 * s, 12), shirt, sh, [0, -.07 * s, 0]);
    mesh(new THREE.CapsuleGeometry(.036 * s, .26 * s, 4, 10), skin, sh, [0, -.2 * s, 0]);
    const hand = mesh(new THREE.SphereGeometry(.048 * s, 14, 10), glove, sh, [0, -.37 * s, 0], null, [1, 1.15, 1]);
    sh.rotation.z = side * .12;
    P[side < 0 ? 'armL' : 'armR'] = sh; P[side < 0 ? 'handL' : 'handR'] = hand;
  });
  // head
  const head = new THREE.Group(); head.position.y = 1.17 * s; body.add(head); P.head = head;
  mesh(new THREE.CylinderGeometry(.04 * s, .045 * s, .08 * s, 10), skin, body, [0, 1.08 * s, 0]);
  mesh(new THREE.SphereGeometry(.125 * s, 28, 20), skin, head, null, null, [1, 1.05, 1]);
  [-1, 1].forEach(x => { mesh(new THREE.SphereGeometry(.03 * s, 10, 8), skin, head, [x * .122 * s, -.005 * s, 0], null, [.6, 1, 1]); });
  const eyeW = M.std('#ffffff', .3), eyeB = M.std('#2a1d14', .2);
  [-1, 1].forEach(x => { mesh(new THREE.SphereGeometry(.02 * s, 12, 10), eyeW, head, [x * .045 * s, .015 * s, .108 * s], null, [1, 1.1, .5]); mesh(new THREE.SphereGeometry(.012 * s, 10, 8), eyeB, head, [x * .045 * s, .015 * s, .119 * s], null, [1, 1.1, .5]); mesh(new THREE.BoxGeometry(.04 * s, .008 * s, .01 * s), M.std(o.hair, .9), head, [x * .046 * s, .052 * s, .114 * s], [0, 0, -x * .15]); });
  mesh(new THREE.SphereGeometry(.018 * s, 10, 8), skin, head, [0, -.012 * s, .125 * s]);
  mesh(new THREE.TorusGeometry(.03 * s, .006 * s, 6, 14, Math.PI), M.std('#9c3b3b', .6), head, [0, -.045 * s, .112 * s], [0, 0, Math.PI]);
  [-1, 1].forEach(x => mesh(new THREE.CircleGeometry(.018 * s, 12), new THREE.MeshStandardMaterial({ color: '#ff8f8f', transparent: true, opacity: .35, roughness: 1 }), head, [x * .075 * s, -.025 * s, .101 * s], [0, x * .55, 0]));
  mesh(new THREE.SphereGeometry(.13 * s, 24, 16, 0, Math.PI * 2, 0, 1.75), M.std(o.hair, .95), head, [0, .01 * s, -.01 * s], [-.35, 0, 0]);
  if (o.cap) {
    const cm = M.std(o.cap, .75);
    mesh(new THREE.SphereGeometry(.135 * s, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), cm, head, [0, .03 * s, -.005 * s]);
    mesh(new THREE.CylinderGeometry(.11 * s, .11 * s, .012 * s, 24, 1, false, -Math.PI / 2 - .9, 1.8), M.std(o.capBrim || o.cap, .75), head, [0, .035 * s, .06 * s], null, [1, 1, 1.25]);
  }
  root.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  P.root = root; P.body = body; P.torso = torso; P.scale = s;
  return P;
}

/* ---------- palms, rocks, decor ---------- */
let FROND_TEX = null;
function palm(x, z, h, lean) {
  const g = new THREE.Group(), y0 = groundY(x, z); g.position.set(x, y0, z);
  const pts = [], n = 8; for (let i = 0; i <= n; i++) { const t = i / n; pts.push(new THREE.Vector3(lean.x * h * t * t, h * t, lean.z * h * t * t)); }
  const curve = new THREE.CatmullRomCurve3(pts), geo = new THREE.TubeGeometry(curve, 40, .16, 10, false);
  const p = geo.attributes.position, uv = geo.attributes.uv, tmp = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { const t = uv.getX(i), c = curve.getPointAt(Math.min(1, t)); tmp.fromBufferAttribute(p, i).sub(c).multiplyScalar(1.25 - .55 * t).add(c); p.setXYZ(i, tmp.x, tmp.y, tmp.z); }
  geo.computeVertexNormals();
  const bark = stripesTex(['#7a5a3a', '#8e6b46', '#6b4c30', '#94714b'], 36, true); bark.wrapS = bark.wrapT = THREE.RepeatWrapping; bark.repeat.set(1, 1);
  mesh(geo, M.std('#ffffff', .95, 0, { map: bark }), g);
  const top = curve.getPointAt(1);
  if (!FROND_TEX) FROND_TEX = frondTex();
  const fm = new THREE.MeshStandardMaterial({ color: '#4f8a2b', alphaMap: FROND_TEX, alphaTest: .5, side: THREE.DoubleSide, roughness: .75 });
  const nf = 10;
  for (let i = 0; i < nf; i++) {
    const L = 2.6 + rnd() * .8, fg = new THREE.PlaneGeometry(1.1, L, 1, 14); fg.translate(0, L / 2, 0);
    const fp = fg.attributes.position;
    for (let k = 0; k < fp.count; k++) { const t = fp.getY(k) / L; fp.setZ(k, -t * t * L * .65 + Math.abs(fp.getX(k)) * .35); }
    fg.computeVertexNormals();
    const f = new THREE.Mesh(fg, fm); f.castShadow = true;
    const a = i / nf * Math.PI * 2 + rnd() * .3;
    f.position.copy(top); f.rotation.order = 'YXZ'; f.rotation.y = a; f.rotation.x = -1.05 - rnd() * .35;
    g.add(f);
  }
  for (let i = 0; i < 4; i++) mesh(new THREE.SphereGeometry(.13, 12, 10), M.std('#5b4022', .8), g, [top.x + (rnd() - .5) * .3, top.y - .18, top.z + (rnd() - .5) * .3]);
  return g;
}
function rock(x, z, r, col = '#8a8580') {
  const base = new THREE.IcosahedronGeometry(r, 4); base.deleteAttribute('normal'); base.deleteAttribute('uv'); const geo = crumple(mergeVertices(base), .45, 1.4 / r); const tint = new THREE.Color(col).offsetHSL(0, 0, (rnd() - .5) * .12); const m = mesh(geo, M.std(tint, .85), null, [x, groundY(x, z) + r * .15, z], [rnd(), rnd() * 6, rnd()], [1, .6, 1]); return m;
}
function shell(x, z) { const g = new THREE.Group(); g.position.set(x, groundY(x, z), z); g.rotation.y = rnd() * 6; mesh(new THREE.SphereGeometry(.05, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.std(rnd() < .5 ? '#f3d9c9' : '#efe5d4', .6), g, [0, 0, 0], null, [1, .5, 1.2]); return g; }
function starfish(x, z) { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, r = i % 2 ? .035 : .1; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } s.closePath(); return mesh(new THREE.ExtrudeGeometry(s, { depth: .015, bevelEnabled: true, bevelSize: .01, bevelThickness: .01 }), M.std('#e8743b', .8), null, [x, groundY(x, z) + .01, z], [-Math.PI / 2, 0, rnd() * 6]); }
function umbrella(x, z) {
  const g = new THREE.Group(); g.position.set(x, groundY(x, z), z);
  mesh(new THREE.CylinderGeometry(.025, .025, 2.3, 10), M.std('#eee', .4, .3), g, [0, 1.15, 0], [.12, 0, .05]);
  const t = stripesTex(['#e03131', '#ffffff'], 12); const c = mesh(new THREE.ConeGeometry(1.25, .45, 24, 1, true), M.std('#fff', .8, 0, { map: t, side: THREE.DoubleSide }), g, [.13, 2.25, .28], [.12, 0, .05]);
  const towel = mesh(new THREE.PlaneGeometry(.8, 1.7), M.std('#fff', .95, 0, { map: stripesTex(['#1c7ed6', '#ffd43b', '#1c7ed6', '#ffffff'], 8, true) }), g, [.9, .015, .3], [-Math.PI / 2, 0, .25]);
  return g;
}
function gull() {
  const g = new THREE.Group(), wm = M.std('#f4f4f4', .7), dark = M.std('#4a4f55', .7);
  mesh(new THREE.SphereGeometry(.09, 12, 8), wm, g, null, null, [1, .8, 2.2]);
  mesh(new THREE.SphereGeometry(.06, 10, 8), wm, g, [0, .05, .17]);
  mesh(new THREE.ConeGeometry(.015, .07, 6), M.std('#f2b705', .5), g, [0, .04, .25], [Math.PI / 2, 0, 0]);
  const wings = [];
  [-1, 1].forEach(sd => { const w = new THREE.Group(); g.add(w); const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, .08, 0, 0, -.1, sd * .62, 0, -.06, 0, 0, -.1, sd * .62, 0, -.06, sd * .7, 0, -.14], 3)); geo.computeVertexNormals(); const m = new THREE.Mesh(geo, wm.clone()); m.material.side = THREE.DoubleSide; w.add(m); const tip = new THREE.BufferGeometry(); tip.setAttribute('position', new THREE.Float32BufferAttribute([sd * .5, .001, -.06, sd * .7, .001, -.14, sd * .62, .001, -.06], 3)); const tm = new THREE.Mesh(tip, dark); tm.material.side = THREE.DoubleSide; w.add(tm); wings.push(w); });
  g.userData.wings = wings; g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
function crab() {
  const g = new THREE.Group(), m = M.std('#d4552b', .55);
  mesh(new THREE.SphereGeometry(.07, 16, 10), m, g, [0, .04, 0], null, [1.3, .55, 1]);
  const legs = [];
  [-1, 1].forEach(sd => { for (let i = 0; i < 3; i++) { const l = mesh(new THREE.CylinderGeometry(.008, .006, .11, 6), m, g, [sd * .09, .03, (i - 1) * .035], [0, 0, sd * 1.1]); legs.push(l); } const cl = mesh(new THREE.SphereGeometry(.03, 10, 8), m, g, [sd * .07, .05, .08], null, [1, .7, 1.3]); });
  [-1, 1].forEach(sd => mesh(new THREE.SphereGeometry(.012, 8, 6), M.std('#111', .3), g, [sd * .025, .085, .05]));
  g.userData.legs = legs; return g;
}

/* ---------- water ---------- */
const WATER_VS = `
uniform float uTime; uniform float uLevel;
varying vec3 vW;
void main(){
  vec4 w = modelMatrix * vec4(position,1.);
  float dist = clamp((-7.5 - w.z) / 8., 0., 1.);
  w.y += uLevel + dist * (0.09*sin(w.z*.55 + uTime*1.2 + w.x*.05) + 0.05*sin(w.z*1.1 - w.x*.3 + uTime*1.9));
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const WATER_FS = `
uniform float uTime; uniform float uLevel; uniform vec3 uSun; uniform vec3 uFog; uniform float uFogNear; uniform float uFogFar;
varying vec3 vW;
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float fb(vec2 p){ float s=0., a=.5; for(int i=0;i<4;i++){ s+=a*vn(p); p*=2.03; a*=.5; } return s; }
float groundY(vec2 p){ return p.y < -7. ? (p.y+7.)*.085 : (p.y+7.)*.03; }
float swash(float x, float t){ return .035*sin(t*.7 + x*.15) + .02*sin(t*1.3 - x*.27); }
vec3 waveN(vec2 p, float t, float amp){
  vec2 e = vec2(.06, 0.);
  float h0 = fb(p*vec2(.45,.9) + vec2(t*.05, t*.32)) + .5*fb(p*1.7 + vec2(-t*.11, t*.25));
  float hx = fb((p+e.xy)*vec2(.45,.9) + vec2(t*.05, t*.32)) + .5*fb((p+e.xy)*1.7 + vec2(-t*.11, t*.25));
  float hz = fb((p+e.yx)*vec2(.45,.9) + vec2(t*.05, t*.32)) + .5*fb((p+e.yx)*1.7 + vec2(-t*.11, t*.25));
  return normalize(vec3(-(hx-h0)/e.x*amp, 1., -(hz-h0)/e.x*amp));
}
void main(){
  float t = uTime;
  float wl = uLevel + swash(vW.x, t);
  float depth = wl - groundY(vW.xz);
  if (depth < -0.002) discard;
  vec3 V = normalize(cameraPosition - vW);
  float far = clamp((-7.5 - vW.z)/10., 0., 1.);
  float fd = length(cameraPosition - vW);
  float att = 1. / (1. + fd*fd*.006);
  vec3 N = waveN(vW.xz, t, (.22 + .35*far) * att);
  // colour by depth
  vec3 shallow = vec3(.36,.78,.74), mid = vec3(.06,.52,.62), deep = vec3(.02,.20,.34);
  float d1 = 1. - exp(-depth*2.2), d2 = 1. - exp(-depth*.35);
  vec3 col = mix(mix(shallow, mid, d1), deep, d2);
  // sky reflection
  vec3 R = reflect(-V, N);
  vec3 sky = mix(vec3(.80,.88,.92), vec3(.32,.56,.82), clamp(R.y*1.6, 0., 1.));
  float fres = .02 + .98*pow(1. - max(dot(N, V), 0.), 5.);
  col = mix(col, sky, fres*.85);
  col += vec3(1.,.95,.85) * pow(max(dot(R, uSun), 0.), 240.) * 3.5;
  col += vec3(1.,.97,.9) * pow(max(dot(R, uSun), 0.), 30.) * .12;
  // foam: the edge of each swash, plus streaks in the surf zone
  float n = fb(vW.xz*vec2(1.6,3.) + vec2(t*.2, t*.9));
  float edge = 1. - smoothstep(0., .03 + .09*n, depth);
  float surf = smoothstep(.55, .75, fb(vW.xz*vec2(.9,2.2) + vec2(0., t*.7))) * (1. - smoothstep(.05, .45, depth)) * smoothstep(0., .03, depth);
  float lines = smoothstep(.62, .8, fb(vec2(vW.x*.5, vW.z*1.4 - t*.55)) ) * (1. - smoothstep(.25, .9, depth));
  float foam = clamp(edge*.95 + surf*.8 + lines*.55, 0., 1.);
  col = mix(col, vec3(.97,.98,.97), foam);
  float a = smoothstep(-0.002, .06, depth) * (.55 + .45*d1) ;
  a = max(a, foam*smoothstep(-0.002, .01, depth));
  a = clamp(a + fres*.3, 0., 1.);
  col = mix(col, uFog, smoothstep(uFogNear, uFogFar, fd));
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/* ---------- the scene ---------- */
export function createBeach3D(sc, opts) {
  seed = 7;
  const ents = opts.ents;
  const mobile = matchMedia('(pointer:coarse)').matches || Math.min(innerWidth, innerHeight) < 600;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, mobile ? 1.75 : 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .9;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const cv = renderer.domElement; cv.className = 'b3d-canvas'; sc.insertBefore(cv, sc.firstChild);

  const scene = new THREE.Scene();
  const FOG = new THREE.Color('#b4d2e6');
  scene.fog = new THREE.Fog(FOG, 70, 320);
  const camera = new THREE.PerspectiveCamera(40, 1, .1, 3000);

  // sky + sun + environment light
  const sun = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(48), THREE.MathUtils.degToRad(-62));
  const sky = new Sky(); sky.scale.setScalar(2500);
  const su = sky.material.uniforms; su.turbidity.value = 2.5; su.rayleigh.value = 2.4; su.mieCoefficient.value = .004; su.mieDirectionalG.value = .82; su.sunPosition.value.copy(sun);
  scene.add(sky);
  const pmrem = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene(), sky2 = new Sky(); sky2.scale.setScalar(2500); sky2.material.uniforms.sunPosition.value.copy(sun); sky2.material.uniforms.turbidity.value = 2.5; sky2.material.uniforms.rayleigh.value = 2.4; envScene.add(sky2);
  const envRT = pmrem.fromScene(envScene); scene.environment = envRT.texture; scene.environmentIntensity = .55;
  const dl = new THREE.DirectionalLight('#fff1dc', 2.7); dl.castShadow = true;
  const S = mobile ? 1024 : 2048; dl.shadow.mapSize.set(S, S);
  Object.assign(dl.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 80 });
  dl.shadow.bias = -.0004; dl.shadow.normalBias = .025;
  scene.add(dl, dl.target);
  scene.add(new THREE.HemisphereLight('#cfe8ff', '#d9bd85', .55));

  // sand
  const { map, nmap } = sandTextures();
  map.repeat.set(48, 32); nmap.repeat.set(48, 32);
  const sandGeo = new THREE.PlaneGeometry(150, 96, 300, 192); sandGeo.rotateX(-Math.PI / 2); sandGeo.translate(0, 0, 6);
  { const p = sandGeo.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, groundY(p.getX(i), p.getZ(i))); sandGeo.computeVertexNormals(); }
  const sandMat = new THREE.MeshStandardMaterial({ map, normalMap: nmap, normalScale: new THREE.Vector2(.4, .4), roughness: .96, color: '#ffffff' });
  const sandU = { uReach: { value: -7.4 }, uTime: { value: 0 } };
  sandMat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, sandU);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWp = (modelMatrix*vec4(transformed,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; uniform float uReach; uniform float uTime;\nfloat wetAt(vec3 p){ float base = 1. - smoothstep(-8.6, -6.6, p.z + .25*sin(p.x*.4)); float extra = 1. - smoothstep(uReach - .6, uReach + .4, p.z + .2*sin(p.x*.5)); return max(base, extra*.85); }')
      .replace('#include <map_fragment>', '#include <map_fragment>\nfloat wet = wetAt(vWp);\nfloat mv = fract(sin(dot(floor(vWp.xz*.12), vec2(12.9898,78.233)))*43758.5453);\nvec2 mf = fract(vWp.xz*.12); mf = mf*mf*(3.-2.*mf);\nfloat m00 = fract(sin(dot(floor(vWp.xz*.12), vec2(12.9898,78.233)))*43758.5453), m10 = fract(sin(dot(floor(vWp.xz*.12)+vec2(1.,0.), vec2(12.9898,78.233)))*43758.5453), m01 = fract(sin(dot(floor(vWp.xz*.12)+vec2(0.,1.), vec2(12.9898,78.233)))*43758.5453), m11 = fract(sin(dot(floor(vWp.xz*.12)+vec2(1.,1.), vec2(12.9898,78.233)))*43758.5453);\nfloat macro = mix(mix(m00,m10,mf.x), mix(m01,m11,mf.x), mf.y);\ndiffuseColor.rgb *= .9 + .18*macro;\ndiffuseColor.rgb *= mix(1., .5, wet);\ndiffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*vec3(.92,.95,1.), wet*.5);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .32, wet);');
  };
  const sand = new THREE.Mesh(sandGeo, sandMat); sand.receiveShadow = true; scene.add(sand);

  // sea
  const wU = { uTime: { value: 0 }, uLevel: { value: 0 }, uSun: { value: sun.clone() }, uFog: { value: FOG.clone() }, uFogNear: { value: 70 }, uFogFar: { value: 320 } };
  const waterGeo = new THREE.PlaneGeometry(700, 420, 280, 140); waterGeo.rotateX(-Math.PI / 2); waterGeo.translate(0, 0, -205);
  const water = new THREE.Mesh(waterGeo, new THREE.ShaderMaterial({ uniforms: wU, vertexShader: WATER_VS, fragmentShader: WATER_FS, transparent: true, depthWrite: false }));
  water.renderOrder = 2; scene.add(water);

  // far headlands and islands
  const landM = M.std('#4f6b45', 1);
  [[-95, -150, 38, 14], [-150, -120, 30, 22], [120, -180, 45, 12], [40, -260, 26, 6]].forEach(a => { const geo = crumple(new THREE.SphereGeometry(a[2], 36, 18, 0, Math.PI * 2, 0, Math.PI / 2), .25, .05); const m = new THREE.Mesh(geo, landM); m.position.set(a[0], -1.5, a[1]); m.scale.y = a[3] / a[2]; scene.add(m); });

  // palms, rocks, decor (kept outside the play area)
  [[-16.5, 10, 6.5, { x: .14, z: -.08 }], [-14, 13, 7.5, { x: .05, z: -.12 }], [16, 10.5, 7, { x: -.14, z: -.08 }], [18.5, 14, 8, { x: -.05, z: -.1 }], [-19, -3, 6, { x: .16, z: -.05 }], [20, -2, 6.5, { x: -.16, z: -.04 }], [4, 17, 8.5, { x: 0, z: -.06 }], [-7, 18, 7.5, { x: .04, z: -.08 }], [-22, 6, 7, { x: .1, z: 0 }], [23, 7, 7.5, { x: -.1, z: 0 }]].forEach(a => scene.add(palm(a[0], a[1], a[2], a[3])));
  [[-17, -9, 1.3], [-18.5, -8, .8], [-15.6, -10.5, .6], [17, -9.5, 1.5], [18.8, -8.2, .9], [16, -11, .7], [-19, 1, .7], [19.5, 7, 1], [-14, 13, .9]].forEach(a => scene.add(rock(a[0], a[1], a[2])));
  [[-11, -5.6], [9, -6.2], [12, 1], [-12.3, 4], [6, 6.6]].forEach(a => scene.add(shell(a[0], a[1])));
  scene.add(starfish(-9.5, -7.3)); scene.add(starfish(12.5, -6.8));
  scene.add(umbrella(-15, 6));
  const gulls = []; for (let i = 0; i < 4; i++) { const gl = gull(); gl.userData.r = 9 + i * 3; gl.userData.h = 7 + i * 1.6; gl.userData.c = new THREE.Vector3(-8 + i * 6, 0, -14 - i * 3); gl.userData.s = .22 + i * .05; gl.userData.p = i * 1.7; scene.add(gl); gulls.push(gl); }
  const crabG = crab(); scene.add(crabG); const crabS = { x: 10, z: -6.2, t: 0, dir: 1 };

  // Leo
  const leo = person({ height: 1.35, skin: '#e9b77f', shirt: '#2f9e44', shorts: '#1b4f8a', shoes: '#1c7ed6', gloves: '#f2c418', hair: '#5a341a', cap: '#d9302c', capBrim: '#b52525', logo: recycleTex() });
  scene.add(leo.root);
  const bag = new THREE.Group(); leo.handL.add(bag);
  const bagMesh = mesh(crumple(new THREE.SphereGeometry(.16, 24, 18), .25, 5), new THREE.MeshPhysicalMaterial({ color: '#3a3f44', roughness: .32, clearcoat: .7, clearcoatRoughness: .25 }), bag, [0, -.2, 0], null, [.9, 1.15, .85]);
  mesh(crumple(new THREE.ConeGeometry(.05, .1, 12), .3), bagMesh.material, bag, [0, -.02, 0], [Math.PI, 0, 0]);
  const L = { x: 0, z: 6, ry: Math.PI, phase: 0, moving: 0, crouch: 0, crouchT: -1, fill: 0 };

  // footprints
  const ftex = footTex(), prints = [], fpGeo = new THREE.PlaneGeometry(.11, .22);
  for (let i = 0; i < 70; i++) { const m = new THREE.Mesh(fpGeo, new THREE.MeshStandardMaterial({ color: '#8c6f45', alphaMap: ftex, transparent: true, opacity: 0, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 })); m.rotation.x = -Math.PI / 2; m.receiveShadow = true; m.userData.age = 99; scene.add(m); prints.push(m); }
  let printI = 0, printSide = 1, lastPrint = new THREE.Vector2(0, 6);
  function stamp() { const m = prints[printI++ % prints.length], a = L.ry, side = printSide = -printSide; m.position.set(L.x + Math.cos(a) * .07 * side, groundY(L.x, L.z) + .004, L.z - Math.sin(a) * .07 * side); m.rotation.z = a; m.userData.age = 0; }

  // ground marker for taps
  const ring = mesh(new THREE.RingGeometry(.25, .34, 32), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }), scene); ring.rotation.x = -Math.PI / 2; ring.castShadow = false; ring.userData.t = 9;

  // lifeguards for reported dangers
  const guards = [];
  function guardFor(e) {
    const p = person({ height: 1.75, skin: '#c98d5a', shirt: '#e03131', shorts: '#f2c418', shoes: '#333333', gloves: '#3b5bdb', hair: '#2b1d12' });
    const w = toWorld(e.fx, e.fy), a = Math.atan2(L.x - w.x, L.z - w.z) + .6;
    p.root.position.set(w.x + Math.sin(a) * .9, groundY(w.x, w.z), w.z + Math.cos(a) * .9);
    p.root.rotation.y = a + Math.PI;
    p.root.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0; } });
    const flag = new THREE.Group(); flag.position.set(w.x + .35, groundY(w.x, w.z), w.z - .25);
    mesh(new THREE.CylinderGeometry(.012, .012, 1.1, 8), M.std('#ddd', .4, .5), flag, [0, .55, 0]);
    const cloth = mesh(new THREE.PlaneGeometry(.38, .24, 6, 1), M.std('#e8211b', .7, 0, { side: THREE.DoubleSide }), flag, [.19, .97, 0]);
    flag.scale.setScalar(.001); scene.add(p.root, flag);
    p.root.traverse(o => { if (o.isMesh) o.castShadow = true; });
    guards.push({ p, flag, cloth, t: 0 });
  }

  // litter meshes
  const view = new Map();
  function sync(e) {
    let v = view.get(e);
    if (!v) {
      const g = buildItem(e.it), w = toWorld(e.fx, e.fy);
      g.position.set(w.x, groundY(w.x, w.z) - .005, w.z);
      if (e.quick) g.scale.setScalar(.75);
      v = { g, base: g.scale.x, state: 'on', t: 0, pop: e.pop ? 0 : 1, reported: false }; view.set(e, v); scene.add(g);
    }
    if (v.state !== e.state) { v.state = e.state; v.t = 0; if (e.state === 'taken') { v.from = v.g.position.clone(); L.crouchT = 0; L.fill = Math.min(1, L.fill + .09); } }
    if (e.reported && !v.reported) { v.reported = true; guardFor(e); }
    return v;
  }

  // off-screen pointer to the nearest litter
  const arrow = document.createElement('div'); arrow.className = 'b3d-arrow'; arrow.textContent = '\u27A4'; sc.appendChild(arrow);

  // sizing
  let W = 1, Hh = 1;
  function resize() { W = sc.clientWidth || 1; Hh = sc.clientHeight || 1; renderer.setSize(W, Hh, false); camera.aspect = W / Hh; camera.updateProjectionMatrix(); }
  const ro = new ResizeObserver(resize); ro.observe(sc); resize();

  const camT = new THREE.Vector3(0, 0, 4), tmp = new THREE.Vector3(), clock = new THREE.Clock();
  let wave = { t: -1 }, alive = true, raf = 0, level = 0;

  function camDist() { const want = camera.aspect < 1.2 ? 6.2 : 10.5; return THREE.MathUtils.clamp(want / (2 * Math.tan(THREE.MathUtils.degToRad(20)) * camera.aspect), 6.5, 12.5); }

  function tick() {
    if (!alive) return; raf = requestAnimationFrame(tick);
    const dt = Math.min(.05, clock.getDelta()), t = clock.elapsedTime;
    // the big wave and normal swash
    if (wave.t >= 0) { wave.t += dt; const k = wave.t / 2.6; level = k < .45 ? Math.sin(k / .45 * Math.PI / 2) * .19 : Math.max(0, Math.cos((k - .45) / .55 * Math.PI / 2)) * .19; sandU.uReach.value = Math.max(sandU.uReach.value, -7 + (level + .02) / .03); if (k >= 1) { wave.t = -1; level = 0; } }
    sandU.uReach.value += (-7.4 - sandU.uReach.value) * dt * .08;
    wU.uTime.value = t; wU.uLevel.value = level;

    // Leo: turn toward motion, walk cycle, pickup crouch
    const tgt = L.target;
    if (tgt) { const dx = tgt.x - L.x, dz = tgt.z - L.z, d = Math.hypot(dx, dz); if (d > .002) { const a = Math.atan2(dx, dz); let da = a - L.ry; da = Math.atan2(Math.sin(da), Math.cos(da)); L.ry += da * Math.min(1, dt * 12); } L.x = tgt.x; L.z = tgt.z; if (Math.hypot(L.x - lastPrint.x, L.z - lastPrint.y) > .34) { stamp(); lastPrint.set(L.x, L.z); } }
    L.moving += ((L.walk ? 1 : 0) - L.moving) * Math.min(1, dt * 10);
    L.phase += dt * 9.5 * L.moving;
    const sw = Math.sin(L.phase) * L.moving;
    if (L.crouchT >= 0) { L.crouchT += dt; L.crouch = Math.sin(Math.min(1, L.crouchT / .7) * Math.PI); if (L.crouchT > .7) { L.crouchT = -1; L.crouch = 0; } }
    const c = L.crouch, s = leo.scale;
    leo.root.position.set(L.x, groundY(L.x, L.z), L.z); leo.root.rotation.y = L.ry;
    leo.body.position.y = Math.abs(Math.cos(L.phase)) * .035 * L.moving - c * .16 + Math.sin(t * 2) * .004;
    leo.body.rotation.x = c * .55 + .05 * L.moving;
    leo.legL.rotation.x = sw * .62 - c * .9; leo.legR.rotation.x = -sw * .62 - c * .9;
    leo.armR.rotation.x = -sw * .55 - c * 1.1; leo.armL.rotation.x = sw * .25 + .05; leo.armL.rotation.z = -.25 - L.fill * .15;
    leo.head.rotation.x = -c * .3 + Math.sin(t * .7) * .03; leo.head.rotation.y = Math.sin(t * .45) * .12 * (1 - L.moving);
    bag.rotation.x = -sw * .3; const bs = .55 + L.fill * .7; bag.scale.set(bs, bs, bs);

    // footprints fade
    prints.forEach(m => { m.userData.age += dt; const a = m.userData.age; m.material.opacity = a > 14 ? 0 : .38 * Math.min(1, a * 4) * (1 - a / 14) * (m.position.z < sandU.uReach.value ? 0 : 1); m.visible = m.material.opacity > .01; });

    // litter
    for (const e of ents) {
      const v = sync(e); v.t += dt;
      if (v.pop < 1) { v.pop = Math.min(1, v.pop + dt * 2.2); const k = v.pop, o = 1 + Math.sin(k * Math.PI) * .25; v.g.scale.setScalar(v.base * k * o); }
      if (v.state === 'taken') { const k = Math.min(1, v.t / .5); leo.handL.getWorldPosition(tmp); tmp.y -= .2; v.g.position.lerpVectors(v.from, tmp, k * k); v.g.position.y += Math.sin(k * Math.PI) * .5; v.g.scale.setScalar(v.base * (1 - k * .9)); v.g.visible = k < 1; }
      else if (v.state === 'gone') { const k = Math.min(1, v.t / .6); v.g.scale.setScalar(v.base * (1 - k)); v.g.visible = k < 1; }
      else if (v.state === 'on' && wave.t >= 0) { const w = toWorld(e.fx, e.fy); v.g.position.y = groundY(w.x, w.z) - .005 + Math.max(0, level - groundY(w.x, w.z)) * .5; }
    }
    // lifeguards
    for (let i = guards.length - 1; i >= 0; i--) { const gd = guards[i]; gd.t += dt; const a = gd.t < .4 ? gd.t / .4 : gd.t > 2.2 ? Math.max(0, 1 - (gd.t - 2.2) / .5) : 1; gd.p.root.traverse(o => { if (o.isMesh) o.material.opacity = a; }); gd.p.armR.rotation.x = -Math.min(1, gd.t) * 1.2 + Math.sin(gd.t * 6) * .1; gd.flag.scale.setScalar(Math.min(1, gd.t * 3)); gd.cloth.rotation.y = Math.sin(t * 5) * .25; if (gd.t > 2.75) { scene.remove(gd.p.root); guards.splice(i, 1); } }

    // gulls and the crab
    gulls.forEach(g => { const u = g.userData, a = t * u.s + u.p; g.position.set(u.c.x + Math.cos(a) * u.r, u.h + Math.sin(t * .7 + u.p) * .6, u.c.z + Math.sin(a) * u.r * .6); g.rotation.y = -a; const f = Math.sin(t * 6 + u.p) * .45; u.wings[0].rotation.z = f; u.wings[1].rotation.z = -f; });
    crabS.t += dt; const near = Math.hypot(crabS.x - L.x, crabS.z - L.z) < 3;
    crabS.x += crabS.dir * dt * (near ? 1.6 : .35); if (crabS.x > 12.5 || crabS.x < 6) crabS.dir *= -1;
    crabG.position.set(crabS.x, groundY(crabS.x, crabS.z) + .005, crabS.z); crabG.rotation.y = Math.PI / 2 * 0 + .2; crabG.userData.legs.forEach((l, i) => l.rotation.x = Math.sin(t * (near ? 22 : 9) + i) * .4);

    // marker
    if (ring.userData.t < 1) { ring.userData.t += dt * 1.6; ring.material.opacity = .7 * (1 - ring.userData.t); ring.scale.setScalar(1 + ring.userData.t * .5); }

    // camera follows Leo
    const d = camDist(), halfW = d * Math.tan(THREE.MathUtils.degToRad(20)) * camera.aspect;
    const lim = Math.max(0, 14.5 - halfW);
    camT.x += (THREE.MathUtils.clamp(L.x, -lim, lim) - camT.x) * Math.min(1, dt * 3);
    camT.z += (THREE.MathUtils.clamp(L.z + .4, -4, 5.5) - camT.z) * Math.min(1, dt * 3);
    camT.y = .6;
    const el = THREE.MathUtils.degToRad(27);
    camera.position.set(camT.x, camT.y + Math.sin(el) * d, camT.z + Math.cos(el) * d);
    camera.lookAt(camT.x, camT.y + .5, camT.z - 5.5);
    // shadows follow the action
    dl.target.position.set(camT.x, 0, camT.z - 1); dl.position.copy(dl.target.position).addScaledVector(sun, 40);

    // arrow toward the nearest litter if it is off screen
    let best = null, bd = 1e9;
    for (const e of ents) { if (e.state !== 'on' || e.danger) continue; const w = toWorld(e.fx, e.fy), dd = Math.hypot(w.x - L.x, w.z - L.z); if (dd < bd) { bd = dd; best = w; } }
    if (best) { tmp.set(best.x, groundY(best.x, best.z) + .2, best.z).project(camera); const off = Math.abs(tmp.x) > .92 || tmp.y > .92 || tmp.y < -.92; arrow.style.opacity = off ? '1' : '0'; if (off) { const ax = THREE.MathUtils.clamp(tmp.x, -.9, .9), ay = THREE.MathUtils.clamp(tmp.y, -.86, .86), ang = Math.atan2(-tmp.y, tmp.x); arrow.style.left = (ax * .5 + .5) * 100 + '%'; arrow.style.top = (-ay * .5 + .5) * 100 + '%'; arrow.style.transform = 'translate(-50%,-50%) rotate(' + ang + 'rad)'; } } else arrow.style.opacity = '0';

    renderer.render(scene, camera);
  }
  raf = requestAnimationFrame(tick);

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  return {
    toWorld,
    setLeo(fx, fy, walking) { const w = toWorld(fx, fy); L.target = w; L.walk = walking; },
    fromClient(cx, cy) {
      const r = cv.getBoundingClientRect(); ndc.set((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      // the beach slopes gently, so refine the hit twice against the local height
      let p = new THREE.Vector3(), h = groundY(L.x, L.z);
      for (let k = 0; k < 3; k++) { plane.constant = -h; if (!ray.ray.intersectPlane(plane, p)) return null; h = groundY(p.x, p.z); }
      ring.position.set(p.x, h + .01, p.z); ring.userData.t = 0;
      return toNorm(p.x, p.z);
    },
    bigWave() { wave.t = 0; },
    dispose() { alive = false; cancelAnimationFrame(raf); ro.disconnect(); renderer.dispose(); envRT.dispose(); pmrem.dispose(); scene.traverse(o => { if (o.geometry) o.geometry.dispose(); }); cv.remove(); arrow.remove(); },
    _debug: { scene, camera, renderer, L },
  };
}
