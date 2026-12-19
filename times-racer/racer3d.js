/* Times Table Racer 3D: the three.js road, cars, answer gates and effects.
   The cars are built from measured body stations, following the "Procedural 3D cars"
   skill by Meng To (MIT licence, github.com/MengTo/Skills): each design has station rows
   (normalised position, half-width, deck, shoulder and rocker heights in metres), two axles
   and a cabin, and the body is lofted through those stations with the wheel openings cut
   from the lower edge. Game rules stay in index.html. */
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/* ---------- the fleet (dimensions from the skill's fleet-dimensions.mjs) ---------- */
export const DESIGNS = [
  { id: 'kite', name: 'Sports coupe', length: 4.87, beam: 1.99,
    axles: [[-1.45, .351, .267, .829], [1.39, .351, .246, .822]], arch: .047,
    body: [[-1, .828, .748, .702, .312], [-.96, .891, .795, .731, .282], [-.87, .966, .858, .763, .244], [-.62, .996, .904, .782, .231], [-.34, .956, .900, .748, .224], [.14, .947, .862, .707, .228], [.44, .982, .824, .728, .229], [.58, .988, .774, .738, .235], [.77, .927, .667, .590, .230], [.94, .849, .541, .462, .245], [1, .775, .483, .415, .292]],
    cabin: { back: -1.57, front: .81, rearTop: -.83, frontTop: .105, roof: 1.287, width: .713, crown: .045 }, rim: .705 },
  { id: 'mica', name: 'City car', length: 3.65, beam: 1.72,
    axles: [[-1.105, .313, .199, .743], [1.056, .307, .184, .737]], arch: .046,
    body: [[-1, .673, .804, .663, .354], [-.97, .734, .866, .733, .287], [-.87, .818, .928, .797, .211], [-.67, .851, .933, .789, .190], [-.32, .857, .892, .747, .179], [.08, .841, .880, .729, .177], [.32, .849, .854, .701, .181], [.60, .851, .798, .705, .187], [.81, .817, .716, .665, .207], [.94, .751, .633, .601, .241], [1, .645, .589, .549, .262]],
    cabin: { back: -1.691, front: .837, rearTop: -1.085, frontTop: .235, roof: 1.485, width: .629, crown: .055 }, rim: .626 },
  { id: 'latch', name: 'Pickup', length: 4.99, beam: 2.07,
    axles: [[-1.47, .445, .323, .905], [1.46, .445, .315, .908]], arch: .069,
    body: [[-1, .889, 1.108, 1.031, .469], [-.96, .998, 1.141, 1.093, .385], [-.76, 1.017, 1.158, 1.108, .368], [-.53, 1.013, 1.157, 1.103, .365], [-.31, .981, 1.175, 1.102, .357], [.10, .984, 1.175, 1.087, .361], [.36, 1.009, 1.135, 1.059, .368], [.62, 1.034, 1.104, 1.041, .369], [.88, .981, 1.041, .984, .378], [.96, .931, .998, .922, .396], [1, .862, .930, .875, .458]],
    cabin: { back: -.96, front: .77, rearTop: -.79, frontTop: .29, roof: 1.832, width: .747, crown: .038 }, rim: .502, bed: true },
  { id: 'parcel', name: 'Van', length: 4.49, beam: 1.93,
    axles: [[-1.34, .341, .224, .822], [1.31, .340, .215, .811]], arch: .046,
    body: [[-1, .834, .975, .908, .306], [-.98, .921, 1.025, .976, .266], [-.89, .958, 1.036, .997, .241], [-.65, .966, 1.041, .999, .225], [-.23, .960, 1.044, .996, .226], [.25, .943, 1.045, .979, .231], [.42, .949, 1.013, .953, .226], [.70, .954, .959, .907, .244], [.91, .919, .891, .834, .265], [1, .839, .811, .774, .303]],
    cabin: { back: -2.11, front: .96, rearTop: -2.033, frontTop: .34, roof: 1.929, width: .792, crown: .075 }, rim: .594 },
];

/* shape-preserving cubic along the stations (from the skill's body-sections.mjs) */
function stationCurve(rows, column) {
  const slopes = rows.slice(1).map((row, i) => (row[column] - rows[i][column]) / (row[0] - rows[i][0]));
  const tangents = rows.map((_, i) => {
    if (i === 0) return slopes[0];
    if (i === slopes.length) return slopes[i - 1];
    const a = slopes[i - 1], b = slopes[i];
    return a * b <= 0 ? 0 : 2 / (1 / a + 1 / b);
  });
  return t => {
    if (t <= rows[0][0]) return rows[0][column];
    if (t >= rows.at(-1)[0]) return rows.at(-1)[column];
    const right = rows.findIndex(row => row[0] > t), left = right - 1, span = rows[right][0] - rows[left][0];
    const u = (t - rows[left][0]) / span, s = 1 - u;
    return s * s * (1 + 2 * u) * rows[left][column] + u * u * (3 - 2 * u) * rows[right][column] + span * (s * s * u * tangents[left] - s * u * u * tangents[right]);
  };
}
function sections(d) {
  const [width, deck, shoulder, rocker] = [1, 2, 3, 4].map(i => stationCurve(d.body, i));
  return z => {
    const t = THREE.MathUtils.clamp(2 * z / d.length, -1, 1);
    let cut = rocker(t);
    for (const [axleZ, radius] of d.axles) {
      const r = radius + d.arch, dz = z - axleZ;
      if (Math.abs(dz) < r) cut = Math.max(cut, .979 * radius + Math.sqrt(r * r - dz * dz));
    }
    return { halfWidth: width(t), deck: deck(t), shoulder: shoulder(t), rocker: rocker(t), wheelOpening: cut };
  };
}

/* ---------- small helpers ---------- */
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, srgb = true) { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
function hash(x, y) { const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); }
function vnoise(x, y) { const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy); const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function crumple(geo, amt, f) { geo.deleteAttribute('normal'); geo.deleteAttribute('uv'); const g = mergeVertices(geo); const p = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.multiplyScalar(1 + (vnoise(v.x * f + 9, v.y * f + v.z * f * .7) - .5) * amt); p.setXYZ(i, v.x, v.y, v.z); } g.computeVertexNormals(); return g; }
function mesh(geo, mat, parent, pos, rot, scl) {
  const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true;
  if (pos) m.position.set(...pos); if (rot) m.rotation.set(...rot); if (scl) m.scale.set(...scl);
  if (parent) parent.add(m); return m;
}
const std = (color, r = .6, m = 0, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: r, metalness: m }, o));

/* loft rings (each ring the same point count) into one closed mesh */
function loft(rings, capEnds = true) {
  const n = rings[0].length, pos = [], idx = [];
  rings.forEach(r => r.forEach(p => pos.push(p.x, p.y, p.z)));
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < n - 1; j++) {
    const a = i * n + j, b = a + 1, c = a + n, d = c + 1; idx.push(a, c, b, b, c, d);
  }
  if (capEnds) [0, rings.length - 1].forEach((ri, k) => {
    const ctr = new THREE.Vector3(); rings[ri].forEach(p => ctr.add(p)); ctr.multiplyScalar(1 / n);
    const ci = pos.length / 3; pos.push(ctr.x, ctr.y, ctr.z);
    for (let j = 0; j < n - 1; j++) { const a = ri * n + j, b = a + 1; if (k === 0) idx.push(ci, a, b); else idx.push(ci, b, a); }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

/* ---------- build one car ---------- */
function plateTex(text) { const [c, g] = canvas(256, 64); g.fillStyle = '#f4f4f0'; g.fillRect(0, 0, 256, 64); g.strokeStyle = '#222'; g.lineWidth = 6; g.strokeRect(3, 3, 250, 58); g.fillStyle = '#1d1b33'; g.font = 'bold 40px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 128, 35); return tex(c); }
function tyreGeo(r, w) {
  const pts = [], rim = r * .62, sh = Math.min(w * .3, r * .18);
  pts.push(new THREE.Vector2(rim, -w / 2 * .92));
  for (let i = 0; i <= 6; i++) { const a = -Math.PI / 2 + i / 6 * Math.PI / 2; pts.push(new THREE.Vector2(r - sh + Math.cos(a) * sh, -w / 2 + sh + Math.sin(a) * sh)); }
  for (let i = 0; i <= 6; i++) { const a = i / 6 * Math.PI / 2; pts.push(new THREE.Vector2(r - sh + Math.cos(a) * sh, w / 2 - sh + Math.sin(a) * sh)); }
  pts.push(new THREE.Vector2(rim, w / 2 * .92));
  const g = new THREE.LatheGeometry(pts, 36); g.rotateZ(Math.PI / 2); return g;
}
export function buildCar(d, paintHex, plate = '3 × 4') {
  const car = new THREE.Group(), S = sections(d), L = d.length;
  const paint = new THREE.MeshPhysicalMaterial({ color: paintHex, roughness: .32, metalness: .35, clearcoat: 1, clearcoatRoughness: .06 });
  const trim = std('#1e2226', .55, .2), glass = new THREE.MeshPhysicalMaterial({ color: '#16212b', roughness: .04, metalness: .1, clearcoat: 1, transparent: true, opacity: .82 });
  const chrome = std('#d9dde2', .15, 1), rubber = std('#18191b', .85);

  // body: rings along Z (tail to nose)
  const NS = 46, rings = [];
  for (let i = 0; i < NS; i++) {
    const u = i / (NS - 1), z = (-.5 + u) * L * .998, s = S(z), hw = s.halfWidth;
    const cut = Math.min(s.wheelOpening, s.shoulder - .06), bot = s.rocker + .02;
    const half = [
      [0, bot], [hw * .6, bot], [hw * .62, cut], [hw * .965, cut], [hw, cut + .02],
      [hw, s.shoulder - .04], [hw * .985, s.shoulder], [hw * .9, s.shoulder + (s.deck - s.shoulder) * .65], [hw * .62, s.deck - .012], [hw * .3, s.deck - .002], [0, s.deck]];
    const ring = [];
    half.slice().reverse().forEach(([x, y]) => ring.push(new THREE.Vector3(x, y, z)));
    half.slice(1).forEach(([x, y]) => ring.push(new THREE.Vector3(-x, y, z)));
    // close the ring back to its first point
    ring.push(ring[0].clone());
    rings.push(ring);
  }
  mesh(loft(rings), paint, car);

  // greenhouse: glass, then a painted roof just over it, then pillars
  const c = d.cabin, half = z => S(z).halfWidth;
  const ringsG = [], ringsR = [], NG = 22;
  const yTopAt = z => z < c.rearTop ? THREE.MathUtils.lerp(S(c.back).deck, c.roof, (z - c.back) / (c.rearTop - c.back)) : z > c.frontTop ? THREE.MathUtils.lerp(c.roof, S(c.front).deck, (z - c.frontTop) / (c.front - c.frontTop)) : c.roof;
  const back = Math.max(c.back, -L / 2 + .05), front = Math.min(c.front, L / 2 - .05);
  for (let i = 0; i < NG; i++) {
    const z = THREE.MathUtils.lerp(back, front, i / (NG - 1)), s = S(z), yb = Math.max(s.deck, s.shoulder) - .01, yt = Math.max(yb + .001, yTopAt(z));
    const k = (yt - yb) / Math.max(.01, c.roof - yb), hwB = s.halfWidth * .93, hwT = THREE.MathUtils.lerp(hwB, c.width, Math.min(1, k + .2));
    const half = [[hwB, yb], [hwT, yt - c.crown], [hwT * .55, yt - .006], [0, yt]];
    const ring = []; half.slice().reverse().forEach(([x, y]) => ring.push(new THREE.Vector3(x, y, z))); half.slice(1).forEach(([x, y]) => ring.push(new THREE.Vector3(-x, y, z)));
    ringsG.push(ring);
    if (z >= c.rearTop - .02 && z <= c.frontTop + .02) { const r2 = [[hwT * 1.012, yt - c.crown - .05], [hwT * 1.012, yt - c.crown + .005], [hwT * .56, yt + .006], [0, yt + .012]]; const rr = []; r2.slice().reverse().forEach(([x, y]) => rr.push(new THREE.Vector3(x, y, z))); r2.slice(1).forEach(([x, y]) => rr.push(new THREE.Vector3(-x, y, z))); ringsR.push(rr); }
  }
  mesh(loft(ringsG), glass, car);
  if (ringsR.length > 1) mesh(loft(ringsR), paint, car);
  // A and C pillars
  [[front, c.frontTop], [back, c.rearTop]].forEach(([zb, zt]) => [-1, 1].forEach(sd => {
    const sb = S(zb), yb = Math.max(sb.deck, sb.shoulder), p0 = new THREE.Vector3(sd * sb.halfWidth * .935, yb, zb), p1 = new THREE.Vector3(sd * c.width * 1.0, c.roof - c.crown, zt);
    const len = p0.distanceTo(p1), m = mesh(new THREE.BoxGeometry(.07, len, .07), paint, car); m.position.copy(p0).lerp(p1, .5); m.lookAt(p1); m.rotateX(Math.PI / 2);
  }));
  // B pillar
  { const zb = (c.rearTop + c.frontTop) / 2, s = S(zb); [-1, 1].forEach(sd => mesh(new THREE.BoxGeometry(.05, c.roof - s.shoulder, .09), trim, car, [sd * (s.halfWidth * .93 + c.width) / 2, (c.roof + s.shoulder) / 2 - .02, zb], [0, 0, sd * .1])); }
  // pickup bed: a dark tub behind the cab
  if (d.bed) { const z0 = -L / 2 + .12, z1 = c.back - .05, s = S((z0 + z1) / 2); mesh(new THREE.BoxGeometry(s.halfWidth * 1.7, .08, z1 - z0), trim, car, [0, s.deck - .1, (z0 + z1) / 2]); }

  // lamps, grille, plate, mirrors
  const nose = S(L / 2 * .96), tail = S(-L / 2 * .97);
  const head = std('#ffffff', .1, 0, { emissive: '#fff6d8', emissiveIntensity: 1.6 });
  const tailM = std('#7a0b0b', .3, 0, { emissive: '#ff1a1a', emissiveIntensity: .9 });
  [-1, 1].forEach(sd => {
    mesh(new THREE.BoxGeometry(.32, .1, .06), trim, car, [sd * nose.halfWidth * .62, nose.shoulder - .06, L / 2 * .965]);
    mesh(new THREE.BoxGeometry(.26, .065, .04), head, car, [sd * nose.halfWidth * .62, nose.shoulder - .06, L / 2 * .99]);
    mesh(new THREE.BoxGeometry(.36, .07, .05), tailM, car, [sd * tail.halfWidth * .72, tail.shoulder - .05, -L / 2 * .985]);
    const mir = mesh(new THREE.BoxGeometry(.18, .1, .12), paint, car, [sd * (S(c.front - .25).halfWidth + .08), S(c.front).shoulder + .12, c.front - .3]);
  });
  mesh(new THREE.BoxGeometry(nose.halfWidth * .9, .12, .05), trim, car, [0, (nose.rocker + nose.shoulder) / 2 - .02, L / 2 * .97]);
  mesh(new THREE.PlaneGeometry(.42, .105), std('#fff', .5, 0, { map: plateTex(plate) }), car, [0, (tail.rocker + tail.shoulder) / 2, -L / 2 - .006], [0, Math.PI, 0]);
  mesh(new THREE.BoxGeometry(tail.halfWidth * 1.6, .1, .08), trim, car, [0, tail.rocker + .1, -L / 2 * .99]);
  car.userData.tailM = tailM;

  // wheels: tyre and rim on a spinning hub, front ones on a steering upright
  const wheels = [], steer = [];
  d.axles.forEach(([z, r, w, track], ai) => [-1, 1].forEach(sd => {
    const up = new THREE.Group(); up.position.set(sd * track, r * .979, z); car.add(up);
    const hub = new THREE.Group(); up.add(hub);
    mesh(tyreGeo(r, w), rubber, hub);
    const rr = r * .62;
    mesh(new THREE.CylinderGeometry(rr, rr, w * .7, 28).rotateZ(Math.PI / 2), std('#2a2d31', .5, .6), hub);
    const face = new THREE.Group(); face.position.x = sd * w * .36; hub.add(face);
    mesh(new THREE.CylinderGeometry(rr * .98, rr * .98, .02, 28).rotateZ(Math.PI / 2), chrome, face);
    for (let k = 0; k < 5; k++) { const sp = mesh(new THREE.BoxGeometry(.03, rr * 1.7, rr * .26), std('#bfc4ca', .25, 1), face, [sd * .012, 0, 0]); sp.rotation.x = k / 5 * Math.PI; }
    mesh(new THREE.CylinderGeometry(rr * .25, rr * .25, .05, 16).rotateZ(Math.PI / 2), chrome, face, [sd * .015, 0, 0]);
    mesh(new THREE.BoxGeometry(.05, rr * .5, rr * .45), std('#d0312d', .4, .3), up, [sd * w * .2, rr * .45, rr * .2]);
    wheels.push({ hub, r }); if (ai === 1) steer.push(up);
  }));
  car.userData.wheels = wheels; car.userData.steer = steer; car.userData.design = d;
  car.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return car;
}

/* ---------- textures for the world ---------- */
function asphaltTex() {
  const [c, g] = canvas(512, 1024), img = g.createImageData(512, 1024);
  for (let j = 0; j < 1024; j++) for (let i = 0; i < 512; i++) { const n = vnoise(i * .05, j * .05) * .5 + hash(i, j) * .5; const v = 58 + n * 26; const k = (j * 512 + i) * 4; img.data[k] = v; img.data[k + 1] = v + 2; img.data[k + 2] = v + 8; img.data[k + 3] = 255; }
  g.putImageData(img, 0, 0);
  // lane dashes at 1/3 and 2/3, solid edge lines
  g.fillStyle = '#f2f0e6'; g.fillRect(10, 0, 10, 1024); g.fillRect(492, 0, 10, 1024);
  g.fillStyle = '#ffd43b'; [512 / 3, 1024 / 3].forEach(x => g.fillRect(x - 6, 120, 12, 440));
  g.globalAlpha = .12; g.fillStyle = '#000'; [86, 256, 426].forEach(x => g.fillRect(x - 30, 0, 60, 1024)); g.globalAlpha = 1;   // darker tyre tracks
  const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function kerbTex() { const [c, g] = canvas(32, 256); g.fillStyle = '#e8211b'; g.fillRect(0, 0, 32, 256); g.fillStyle = '#f5f5f5'; g.fillRect(0, 0, 32, 128); const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
function grassTex() {
  const [c, g] = canvas(512, 512), img = g.createImageData(512, 512);
  for (let j = 0; j < 512; j++) for (let i = 0; i < 512; i++) { const n = vnoise(i * .03, j * .03) * .6 + hash(i * 1.7, j) * .4, stripe = (Math.floor(j / 128) % 2) * .06; const k = (j * 512 + i) * 4; img.data[k] = 62 + n * 40 + stripe * 120; img.data[k + 1] = 128 + n * 60 + stripe * 140; img.data[k + 2] = 44 + n * 22; img.data[k + 3] = 255; }
  g.putImageData(img, 0, 0); const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function gateTex(text, col, finish) {
  const [c, g] = canvas(512, 320);
  if (finish) { for (let y = 0; y < 8; y++) for (let x = 0; x < 13; x++) { g.fillStyle = (x + y) % 2 ? '#111' : '#fff'; g.fillRect(x * 40, y * 40, 40, 40); } g.fillStyle = '#ff2d87'; g.beginPath(); g.roundRect(96, 110, 320, 100, 50); g.fill(); g.fillStyle = '#fff'; g.font = '800 72px "Baloo 2", Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('FINISH', 256, 164); return tex(c); }
  g.fillStyle = col; g.beginPath(); g.roundRect(0, 0, 512, 320, 48); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 18; g.beginPath(); g.roundRect(12, 12, 488, 296, 40); g.stroke();
  g.font = '800 200px "Baloo 2", Arial Black, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 16; g.strokeStyle = 'rgba(0,0,0,.35)'; g.strokeText(text, 256, 178); g.fillStyle = '#fff'; g.fillText(text, 256, 178);
  return tex(c);
}
function glowTex(inner, outer, edge) { const [c, g] = canvas(128, 128), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, inner); gr.addColorStop(.35, outer); gr.addColorStop(1, edge || outer.replace(/[\d.]+\)$/, '0)')); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return tex(c); }

/* ---------- scenery ---------- */
function tree(kind) {
  const g = new THREE.Group(), h = 3 + rnd() * 3;
  mesh(new THREE.CylinderGeometry(.14, .22, h * .5, 8), std('#6b4a2e', .9), g, [0, h * .25, 0]);
  const leaf = std(['#2f7d32', '#3d8b37', '#4a9a3c', '#2c6e3f'][Math.floor(rnd() * 4)], .85);
  if (kind) for (let k = 0; k < 3; k++) mesh(crumple(new THREE.ConeGeometry(1.3 - k * .3, 1.6, 10, 3), .2, 1.5), leaf, g, [0, h * .45 + k * .9, 0]);
  else for (let k = 0; k < 3; k++) mesh(crumple(new THREE.IcosahedronGeometry(1 + rnd() * .5, 2), .35, 1.3), leaf, g, [(rnd() - .5) * 1, h * .55 + rnd() * 1.2, (rnd() - .5) * 1]);
  return g;
}
function house() {
  const g = new THREE.Group(), w = 5 + rnd() * 3, dpt = 5 + rnd() * 2, h = 3 + rnd() * 1.5;
  const wall = std(['#f4e3c3', '#e9eef2', '#f2c9a0', '#cfe3d4', '#f6d6dd'][Math.floor(rnd() * 5)], .9);
  mesh(new THREE.BoxGeometry(w, h, dpt), wall, g, [0, h / 2, 0]);
  const roof = new THREE.Shape(); roof.moveTo(-w / 2 - .3, 0); roof.lineTo(w / 2 + .3, 0); roof.lineTo(0, 2); roof.closePath();
  const rg = new THREE.ExtrudeGeometry(roof, { depth: dpt + .6, bevelEnabled: false }); rg.translate(0, 0, -(dpt + .6) / 2);
  mesh(rg, std(['#b5453a', '#6b4f3a', '#3e5c76'][Math.floor(rnd() * 3)], .7), g, [0, h, 0]);
  const win = std('#9fc6e0', .1, .2, { emissive: '#203040', emissiveIntensity: .2 });
  [-1, 1].forEach(sx => mesh(new THREE.BoxGeometry(1, 1, .08), win, g, [sx * w * .25, h * .6, dpt / 2 + .01]));
  mesh(new THREE.BoxGeometry(.9, 1.9, .08), std('#7a4e2d', .7), g, [0, .95, dpt / 2 + .01]);
  return g;
}
function fence(len) { const g = new THREE.Group(), m = std('#f3f1ea', .8); for (let z = 0; z < len; z += 2) mesh(new THREE.BoxGeometry(.1, 1, .1), m, g, [0, .5, -z]); [.45, .85].forEach(y => mesh(new THREE.BoxGeometry(.06, .1, len), m, g, [0, y, -len / 2])); return g; }
function flowers() { const g = new THREE.Group(), cols = ['#ff4d6d', '#ffd43b', '#ffffff', '#b197fc', '#ff922b']; for (let k = 0; k < 14; k++) { mesh(new THREE.SphereGeometry(.09, 6, 5), std(cols[k % 5], .6), g, [(rnd() - .5) * 2.4, .25 + rnd() * .1, (rnd() - .5) * 2.4]); } mesh(crumple(new THREE.IcosahedronGeometry(.9, 1), .3, 2), std('#3f8f3a', .9), g, [0, .1, 0], null, [1.3, .3, 1.3]); return g; }
function cow() { const g = new THREE.Group(), w = std('#f7f7f2', .8), b = std('#222', .8); mesh(new THREE.BoxGeometry(.7, .7, 1.4), w, g, [0, 1, 0]); mesh(new THREE.BoxGeometry(.45, .45, .5), w, g, [0, 1.3, .85]); mesh(new THREE.BoxGeometry(.72, .3, .4), b, g, [0, 1.15, -.2]); [[-.25, .5], [.25, .5], [-.25, -.5], [.25, -.5]].forEach(p => mesh(new THREE.BoxGeometry(.15, .7, .15), w, g, [p[0], .35, p[1]])); mesh(new THREE.BoxGeometry(.3, .15, .1), std('#f2a3b3', .6), g, [0, 1.2, 1.1]); return g; }
function lampPost() { const g = new THREE.Group(), m = std('#5b6168', .4, .7); mesh(new THREE.CylinderGeometry(.07, .1, 6, 8), m, g, [0, 3, 0]); mesh(new THREE.BoxGeometry(1.4, .08, .12), m, g, [-.65, 6, 0]); mesh(new THREE.BoxGeometry(.5, .12, .25), std('#f8f3d8', .3, 0, { emissive: '#fff3c4', emissiveIntensity: .4 }), g, [-1.25, 5.92, 0]); return g; }

/* ---------- the race scene ---------- */
const LANE_W = 3.6, ROAD_W = LANE_W * 3;
export const laneX = l => (l - 1) * LANE_W;

export function createRace3D(host, opts) {
  seed = 11;
  const mobile = matchMedia('(pointer:coarse)').matches || Math.min(innerWidth, innerHeight) < 600;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, mobile ? 1.75 : 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .95;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const cv = renderer.domElement; cv.className = 'r3d-canvas'; host.insertBefore(cv, host.firstChild);

  const scene = new THREE.Scene(), FOG = new THREE.Color('#cfe4f0');
  scene.fog = new THREE.Fog(FOG, 60, 230);
  const camera = new THREE.PerspectiveCamera(55, 1, .1, 4000);
  const sun = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(50), THREE.MathUtils.degToRad(35));
  const sky = new Sky(); sky.scale.setScalar(3000); const su = sky.material.uniforms; su.turbidity.value = 2.2; su.rayleigh.value = 2.2; su.mieCoefficient.value = .004; su.mieDirectionalG.value = .8; su.sunPosition.value.copy(sun); scene.add(sky);
  const pmrem = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene(), sky2 = new Sky(); sky2.scale.setScalar(3000); Object.entries({ turbidity: 2.2, rayleigh: 2.2, mieCoefficient: .004, mieDirectionalG: .8 }).forEach(([k, v]) => sky2.material.uniforms[k].value = v); sky2.material.uniforms.sunPosition.value.copy(sun);
  envScene.add(sky2); const ground2 = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#5d8f45' })); ground2.position.y = -2; envScene.add(ground2);
  const envRT = pmrem.fromScene(envScene); scene.environment = envRT.texture; scene.environmentIntensity = .9;
  const dl = new THREE.DirectionalLight('#fff3df', 2.8); dl.castShadow = true; dl.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
  Object.assign(dl.shadow.camera, { left: -14, right: 14, top: 22, bottom: -22, near: 1, far: 120 }); dl.shadow.bias = -.0003; dl.shadow.normalBias = .03;
  scene.add(dl, dl.target, new THREE.HemisphereLight('#d6ecff', '#6a8f4a', .55));

  // road, kerbs, grass (all scroll their textures with the distance driven)
  const LEN = 420, Z0 = 30;
  const asphalt = asphaltTex(); asphalt.repeat.set(1, LEN / 14);
  const road = mesh(new THREE.PlaneGeometry(ROAD_W, LEN).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: asphalt, roughness: .85, metalness: 0 }), scene, [0, 0, Z0 - LEN / 2]); road.castShadow = false;
  const kt = kerbTex(); kt.repeat.set(1, LEN / 4);
  [-1, 1].forEach(sd => { const k = mesh(new THREE.BoxGeometry(.6, .08, LEN), new THREE.MeshStandardMaterial({ map: kt, roughness: .6 }), scene, [sd * (ROAD_W / 2 + .3), .04, Z0 - LEN / 2]); k.castShadow = false; });
  const gt = grassTex(); gt.repeat.set(30, LEN / 16);
  const grass = mesh(new THREE.PlaneGeometry(480, LEN).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: gt, roughness: .95 }), scene, [0, -.02, Z0 - LEN / 2]); grass.castShadow = false;
  // far hills
  const hillM = std('#5f9a4a', 1);
  for (let i = 0; i < 9; i++) { const r = 40 + rnd() * 50, m = new THREE.Mesh(crumple(new THREE.SphereGeometry(r, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), .18, .04), hillM); m.position.set(-260 + i * 65 + (rnd() - .5) * 30, -4, -330 - rnd() * 80); m.scale.y = .35 + rnd() * .25; scene.add(m); }
  // clouds
  const cloudT = glowTex('rgba(255,255,255,1)', 'rgba(255,255,255,.75)'), clouds = [];
  const cloudM = new THREE.SpriteMaterial({ map: cloudT, transparent: true, opacity: .9, depthWrite: false, fog: false, toneMapped: false });
  for (let i = 0; i < 9; i++) { const c = new THREE.Group(); c.position.set((rnd() - .5) * 700, 70 + rnd() * 60, -300 - rnd() * 250); for (let k = 0; k < 6; k++) { const s = new THREE.Sprite(cloudM); s.position.set((k - 2.5) * 9 + (rnd() - .5) * 6, Math.sin(k / 5 * Math.PI) * 6 + rnd() * 3, 0); const r = 16 + Math.sin(k / 5 * Math.PI) * 14 + rnd() * 6; s.scale.set(r, r * .8, 1); c.add(s); } scene.add(c); clouds.push(c); }

  // scenery that loops past the road
  const props = [];
  function addProp(obj, side, xMin, xMax, z) { obj.position.set(side * (xMin + rnd() * (xMax - xMin)), 0, z); obj.rotation.y = rnd() * 6.28; scene.add(obj); props.push({ obj, side, xMin, xMax }); }
  for (let i = 0; i < 26; i++) addProp(tree(rnd() < .4), rnd() < .5 ? -1 : 1, 10, 30, -i * 15);
  for (let i = 0; i < 6; i++) { const h = house(); addProp(h, i % 2 ? 1 : -1, 22, 34, -i * 60 - 20); h.rotation.y = h.position.x > 0 ? -Math.PI / 2 : Math.PI / 2; }
  for (let i = 0; i < 12; i++) addProp(flowers(), rnd() < .5 ? -1 : 1, 8, 14, -i * 32);
  for (let i = 0; i < 3; i++) addProp(cow(), 1, 16, 26, -i * 120 - 40);
  for (let i = 0; i < 10; i++) { const l = lampPost(); addProp(l, i % 2 ? 1 : -1, 7.6, 7.6, -i * 38); l.rotation.y = l.position.x > 0 ? 0 : Math.PI; }
  const fences = [-1, 1].map(sd => { const f = fence(LEN); f.position.set(sd * 8.6, 0, Z0); scene.add(f); return f; });

  // the player's car
  let car = buildCar(DESIGNS[opts.model] || DESIGNS[1], opts.colour); scene.add(car);
  const exhaust = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex('rgba(255,255,220,1)', 'rgba(255,140,0,.8)'), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); exhaust.scale.set(.01, .01, 1); scene.add(exhaust);
  const C = { x: 0, target: 0, yaw: 0, steer: 0, boost: 0, crash: 0, blink: 0, spin: 0, speed: 0, dist: 0, shake: 0, fov: 0 };

  // gates
  const GATE_W = LANE_W - .5, GATE_H = 1.9;
  let gate = null;
  function makeGate(g) {
    const grp = new THREE.Group(), frame = new THREE.Group(); scene.add(grp); grp.add(frame);
    const post = std('#e8e8ee', .35, .6), beam = std('#2b2f45', .4, .5);
    [-1, 1].forEach(sd => mesh(new THREE.BoxGeometry(.3, 5.2, .3), post, frame, [sd * (ROAD_W / 2 + .6), 2.6, 0]));
    mesh(new THREE.BoxGeometry(ROAD_W + 1.6, .5, .4), beam, frame, [0, 5.1, 0]);
    const boards = [];
    if (g.finish) { const b = mesh(new THREE.BoxGeometry(ROAD_W + 1.2, 1.4, .12), [beam, beam, beam, beam, std('#fff', .5, 0, { map: gateTex('', '', true) }), beam], grp, [0, 4.1, 0]); boards.push(b); }
    else g.opts.forEach((o, k) => {
      const face = std('#ffffff', .45, 0, { map: gateTex(String(o), g.cols[k]), emissive: '#ffffff', emissiveIntensity: .08 });
      face.emissiveMap = face.map;
      const edge = std(g.cols[k], .5);
      const b = mesh(new THREE.BoxGeometry(GATE_W, GATE_H, .14), [edge, edge, edge, edge, face, edge], grp, [laneX(k), .35 + GATE_H / 2, 0]);
      mesh(new THREE.BoxGeometry(.08, .35, .08), post, b, [-GATE_W / 2 + .2, -GATE_H / 2 - .17, 0]); mesh(new THREE.BoxGeometry(.08, .35, .08), post, b, [GATE_W / 2 - .2, -GATE_H / 2 - .17, 0]);
      b.userData = { v: new THREE.Vector3(), w: new THREE.Vector3(), mode: '' }; boards.push(b);
    });
    return { grp, frame, boards, finish: !!g.finish };
  }

  // particles
  const parts = [], fireT = glowTex('rgba(255,255,230,1)', 'rgba(255,140,20,.9)'), smokeT = glowTex('rgba(90,90,100,.6)', 'rgba(70,70,80,.4)');
  function sprite(map, add, pos, vel, life, s0, s1, grav = 0) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending })); s.position.copy(pos); s.scale.setScalar(s0); scene.add(s); parts.push({ o: s, v: vel, life, t: 0, s0, s1, grav, spr: true }); }
  function chunk(col, pos, vel, size, life = 1.6) { const m = mesh(new THREE.BoxGeometry(size, size * .6, size * .8), std(col, .5, .3), scene); m.position.copy(pos); parts.push({ o: m, v: vel, w: new THREE.Vector3(rnd() * 10, rnd() * 10, rnd() * 10), life, t: 0, grav: 14, bounce: true }); }
  function confetti(pos) { const cols = ['#ff2d87', '#ffd400', '#00b8ff', '#2fd24a', '#ff8a00', '#8a4dff']; for (let k = 0; k < 40; k++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(.14, .22), new THREE.MeshBasicMaterial({ color: cols[k % 6], side: THREE.DoubleSide })); m.position.copy(pos); scene.add(m); parts.push({ o: m, v: new THREE.Vector3((rnd() - .5) * 9, 4 + rnd() * 6, (rnd() - .5) * 6 + 3), w: new THREE.Vector3(rnd() * 12, rnd() * 12, 0), life: 1.8, t: 0, grav: 7, drag: 1.4 }); } }

  // sizing
  let W = 1, H = 1;
  const ro = new ResizeObserver(() => { W = host.clientWidth || 1; H = host.clientHeight || 1; renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix(); }); ro.observe(host);
  W = host.clientWidth || 1; H = host.clientHeight || 1; renderer.setSize(W, H, false); camera.aspect = W / H;

  const tmp = new THREE.Vector3(), clock = new THREE.Clock();
  let alive = true, raf = 0, gateZ = -100;

  function tick() {
    if (!alive) return; raf = requestAnimationFrame(tick);
    const dt = Math.min(.05, clock.getDelta()), t = clock.elapsedTime, sp = C.speed;
    const dz = sp * dt; C.dist += dz;
    // world scroll
    asphalt.offset.y = C.dist / 14 % 1; kt.offset.y = C.dist / 4 % 1; gt.offset.y = C.dist / 16 % 1;
    props.forEach(p => { p.obj.position.z += dz; if (p.obj.position.z > 25) { p.obj.position.z -= 390; p.obj.position.x = p.side * (p.xMin + rnd() * (p.xMax - p.xMin)); } });
    fences.forEach(f => { f.position.z = Z0 + (C.dist % 2); });
    clouds.forEach(c => { c.position.x += dt * 1.5; if (c.position.x > 320) c.position.x -= 640; });

    // car: slide to the lane with a damped steer, wheels spin with the road
    const prevX = C.x;
    C.x += (C.target - C.x) * Math.min(1, dt * 7);
    const vx = (C.x - prevX) / Math.max(dt, 1e-4);
    C.steer += (THREE.MathUtils.clamp(-vx * .045, -.45, .45) - C.steer) * Math.min(1, dt * 10);
    C.boost = Math.max(0, C.boost - dt); C.crash = Math.max(0, C.crash - dt); C.blink = Math.max(0, C.blink - dt); C.shake = Math.max(0, C.shake - dt * 2.2);
    car.position.set(C.x, 0, 0);
    car.rotation.y = Math.PI + C.steer * .35 + C.spin;
    car.rotation.z = -C.steer * .06;
    car.position.y = Math.sin(t * 31) * .006 * (sp > 1 ? 1 : .3) + (C.crash > 0 ? Math.max(0, Math.sin((1 - C.crash / 1) * Math.PI)) * 1.2 : 0);
    if (C.crash > 0) C.spin += dt * 14 * C.crash; else C.spin *= .85;
    car.visible = !(C.blink > 0 && Math.floor(C.blink * 12) % 2 === 0) && !(C.crash > .45);
    car.userData.wheels.forEach(w => w.hub.rotation.x -= dz / w.r);
    car.userData.steer.forEach(u => u.rotation.y = C.steer);
    car.userData.tailM.emissiveIntensity = C.crash > 0 || sp < 3 ? 2.4 : .9;
    // boost flame
    const d = car.userData.design;
    exhaust.position.set(C.x + .4, .35, d.length / 2 + .25);
    const fl = C.boost > 0 ? .9 + Math.sin(t * 60) * .25 : 0; exhaust.scale.set(fl, fl * .7, 1);

    // gate position
    if (gate) {
      gate.grp.position.z = gateZ;
      if (gateZ > -1.5) gate.boards.forEach(b => { if (!b.userData.mode && b.position.y > -2) b.position.y -= dt * 9; });
      gate.boards.forEach(b => { const u = b.userData; if (u.mode) { b.position.addScaledVector(u.v, dt); u.v.y -= (u.mode === 'fly' ? 3 : 14) * dt; b.rotation.x += u.w.x * dt; b.rotation.y += u.w.y * dt; b.rotation.z += u.w.z * dt; if (u.mode === 'fly') b.scale.multiplyScalar(1 - dt * .6); } });
    }
    // particles
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; p.t += dt; const k = p.t / p.life;
      if (p.drag) p.v.multiplyScalar(1 - p.drag * dt);
      p.v.y -= p.grav * dt; p.o.position.addScaledVector(p.v, dt); p.o.position.z += dz;
      if (p.bounce && p.o.position.y < .1) { p.o.position.y = .1; p.v.y *= -.35; p.v.x *= .7; p.v.z *= .7; }
      if (p.w) { p.o.rotation.x += p.w.x * dt; p.o.rotation.y += p.w.y * dt; p.o.rotation.z += p.w.z * dt; }
      if (p.spr) { p.o.scale.setScalar(THREE.MathUtils.lerp(p.s0, p.s1, Math.min(1, k * 1.4))); p.o.material.opacity = 1 - k; }
      if (k >= 1) { scene.remove(p.o); p.o.geometry?.dispose?.(); parts.splice(i, 1); }
    }

    // chase camera
    const portrait = camera.aspect < 1;
    const fov = (portrait ? 68 : 55) + (C.boost > 0 ? 6 : 0);
    camera.fov += (fov - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix();
    const sh = C.shake * C.shake;
    camera.position.set(C.x * .55 + (Math.random() - .5) * sh * .8, (portrait ? 5.4 : 3.6) + (Math.random() - .5) * sh * .5, portrait ? 9.5 : 8.2);
    camera.lookAt(C.x * .75, portrait ? .2 : .9, portrait ? -9 : -14);
    dl.target.position.set(0, 0, -8); dl.position.copy(dl.target.position).addScaledVector(sun, 60);

    renderer.render(scene, camera);
  }
  raf = requestAnimationFrame(tick);

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  return {
    setSpeed(mps) { C.speed = mps; },
    setLane(l, instant) { C.target = laneX(l); if (instant) C.x = C.target; },
    laneAt(cx, cy) { const r = cv.getBoundingClientRect(); ndc.set((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera); const p = new THREE.Vector3(); if (!ray.ray.intersectPlane(plane, p)) return null; return Math.max(0, Math.min(2, Math.round(p.x / LANE_W) + 1)); },
    showGate(g) { this.clearGate(); gate = makeGate(g); gateZ = -200; },
    placeGate(z) { gateZ = z; if (gate) { gate.grp.visible = z < 6; gate.frame.visible = z < -1.2 || gate.finish && z < 0; } },
    clearGate() { if (gate) { scene.remove(gate.grp); gate.grp.traverse(o => { if (o.geometry) o.geometry.dispose(); }); gate = null; } },
    hit(lane, ok, right) {
      if (!gate) return;
      gate.boards.forEach((b, k) => {
        const u = b.userData;
        if (k === lane && ok) { u.mode = 'fly'; u.v.set(0, 9, -4); u.w.set(4, 0, 2); confetti(tmp.set(laneX(k), 1.6, gateZ)); }
        else if (k === lane) { u.mode = 'fall'; u.v.set((rnd() - .5) * 4, 5, -6); u.w.set(-6, rnd() * 4, rnd() * 4); }
        else if (k === right && !ok) { const m = b.material[4]; m.emissive.set('#ffffff'); m.emissiveIntensity = .7; b.scale.setScalar(1.12); }
      });
    },
    boost() { C.boost = 1.2; },
    explode(colour) {
      C.crash = 1; C.shake = 1; const p = new THREE.Vector3(C.x, .9, -.2);
      for (let k = 0; k < 10; k++) sprite(fireT, true, p.clone().add(new THREE.Vector3((rnd() - .5) * 1.4, rnd() * .8, (rnd() - .5) * 1.4)), new THREE.Vector3((rnd() - .5) * 3, 1 + rnd() * 3, (rnd() - .5) * 3), .6 + rnd() * .3, .8, 2.2 + rnd() * 1.2);
      for (let k = 0; k < 10; k++) sprite(smokeT, false, p.clone().add(new THREE.Vector3((rnd() - .5) * 1.5, rnd(), (rnd() - .5) * 1.5)), new THREE.Vector3((rnd() - .5) * 1.5, 1.5 + rnd() * 2, (rnd() - .5) * 1.5 - 2), 1.4 + rnd() * .6, 1, 3 + rnd() * 1.5);
      const cols = [colour, colour, colour, '#1e2226', '#18191b', '#d9dde2'];
      for (let k = 0; k < 18; k++) chunk(cols[k % cols.length], p.clone().add(new THREE.Vector3((rnd() - .5), rnd() * .5, (rnd() - .5) * 2)), new THREE.Vector3((rnd() - .5) * 12, 4 + rnd() * 8, (rnd() - .5) * 10), .12 + rnd() * .22);
    },
    respawn() { C.crash = 0; C.spin = 0; C.blink = .95; },
    dispose() { alive = false; cancelAnimationFrame(raf); ro.disconnect(); renderer.dispose(); envRT.dispose(); pmrem.dispose(); scene.traverse(o => { if (o.geometry) o.geometry.dispose(); }); cv.remove(); },
    _debug: { scene, camera, C },
  };
}

/* ---------- car thumbnails for the picker ---------- */
let thumbR = null, thumbEnv = null;
export function carThumb(model, colour, w = 220, h = 140) {
  if (!thumbR) { thumbR = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); thumbR.toneMapping = THREE.ACESFilmicToneMapping; thumbR.setPixelRatio(1); const pm = new THREE.PMREMGenerator(thumbR), es = new THREE.Scene(), sk = new Sky(); sk.scale.setScalar(100); sk.material.uniforms.sunPosition.value.set(.4, .6, .5); es.add(sk); thumbEnv = pm.fromScene(es).texture; }
  thumbR.setSize(w, h, false);
  const s = new THREE.Scene(); s.environment = thumbEnv;
  s.add(new THREE.HemisphereLight('#ffffff', '#888888', 1.2)); const l = new THREE.DirectionalLight('#ffffff', 2); l.position.set(3, 5, 4); s.add(l);
  const d = DESIGNS[model], car = buildCar(d, colour); s.add(car); car.rotation.y = 1.15;
  const cam = new THREE.PerspectiveCamera(26, w / h, .1, 100); const r = d.length * 1.25; cam.position.set(r * .9, r * .5, r * .9); cam.lookAt(0, d.cabin.roof * .45, 0);
  thumbR.render(s, cam); const url = thumbR.domElement.toDataURL('image/png');
  s.traverse(o => { if (o.geometry) o.geometry.dispose(); });
  return url;
}
