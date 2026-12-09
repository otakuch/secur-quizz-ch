#!/usr/bin/env node
/**
 * MANNEQUIN ANATOMIQUE — génération reproductible
 *
 * Source : BodyParts3D 4.0 (© DBCLS, CC BY 4.0), tel que repackagé par
 * human-atlas (github.com/ashemag/human-atlas, code MIT) : `atlas.json`
 * + `body-N.bin`, mètres, Y vers le haut, pieds à y = 0, gauche du patient
 * en +x, face en +z.
 *
 * Le script produit deux fichiers, et seulement deux :
 *   public/models/practice/mannequin.glb
 *     La peau seule (mesh « Skin », couche externe), quantifiée
 *     (KHR_mesh_quantization, lu nativement par three.js, sans décodeur),
 *     avec un short de mannequin d'entraînement.
 *   src/features/practice3d/anatomy.generated.json
 *     Les repères anatomiques dérivés DES OS (clavicules, sternum, cartilages
 *     costaux, fémur, rotule), projetés sur la peau par lancer de rayon.
 *
 * Pourquoi les os : un repère cutané choisi à l'œil dérive à chaque nouveau
 * modèle. « 2,5 cm sous le bord inférieur du tiers latéral de la clavicule »
 * se recalcule ; « x = 0,22 » ne se recalcule pas — c'est d'ailleurs ainsi
 * que l'ancienne calibration avait placé RA et LA au-dessus de l'épaule.
 *
 * Les RAYONS de tolérance et les règles cliniques ne sont pas ici : ils
 * restent dans `calibration.ts`, relus par un humain.
 *
 * Usage : node scripts/build-anatomy.mjs <dossier human-atlas/public/models>
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = resolve(process.argv[2] ?? process.env.ANATOMY_SRC ?? join(ROOT, '../atlas/public/models'));
const OUT_GLB = join(ROOT, 'public/models/practice/mannequin.glb');
const OUT_JSON = join(ROOT, 'src/features/practice3d/anatomy.generated.json');

// Couleurs linéaires (glTF) : ivoire chaud mat, sans teinte de carnation —
// le mannequin ne représente personne en particulier.
const SKIN_COLOR = [0.62, 0.53, 0.44, 1];
const SHORTS_COLOR = [0.03, 0.09, 0.11, 1]; // pétrole sombre, ≈ #2F5560 en sRGB

/* ── Lecture de l'atlas ───────────────────────────────────────────── */

const atlas = JSON.parse(readFileSync(join(SRC, 'atlas.json'), 'utf8'));
const chunks = new Map();
function chunk(n) {
  if (!chunks.has(n)) {
    const b = readFileSync(join(SRC, `body-${n}.bin`));
    chunks.set(n, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  }
  return chunks.get(n);
}

function part(name) {
  const p = atlas.parts.find((q) => q.name === name);
  if (!p) throw new Error(`Partie absente de l'atlas : « ${name} »`);
  const buf = chunk(p.chunk);
  return {
    id: p.id,
    positions: new Float32Array(buf.slice(p.positions, p.positions + p.vertexCount * 12)),
    indices: new Uint32Array(buf.slice(p.indices, p.indices + p.indexCount * 4)),
  };
}

function* vertices(p) {
  for (let i = 0; i < p.positions.length; i += 3) {
    yield [p.positions[i], p.positions[i + 1], p.positions[i + 2]];
  }
}

const mean = (pts) => {
  if (pts.length === 0) throw new Error('Sélection de sommets vide : repère introuvable');
  const s = [0, 0, 0];
  for (const p of pts) for (let k = 0; k < 3; k++) s[k] += p[k];
  return s.map((v) => v / pts.length);
};

/* ── Peau : couche externe ────────────────────────────────────────── */
// Le mesh « Skin » de BodyParts3D est une coque à DEUX couches : la surface
// externe (normales vers l'extérieur, volume signé ≈ +70 L) et une surface
// interne 2 mm en retrait (normales vers l'intérieur, volume négatif), plus
// quelques débris. Seule la couche externe se voit et se clique : on garde
// la composante connexe de plus grand volume signé positif. Elle compte
// ~22 000 triangles, assez peu pour se passer de simplification.

const skin = part('Skin');
const parent = Int32Array.from({ length: skin.positions.length / 3 }, (_, i) => i);
const find = (x) => {
  while (parent[x] !== x) x = parent[x] = parent[parent[x]];
  return x;
};
for (let t = 0; t < skin.indices.length; t += 3) {
  const a = find(skin.indices[t]);
  parent[find(skin.indices[t + 1])] = a;
  parent[find(skin.indices[t + 2])] = a;
}
const volume = new Map();
const SP = skin.positions;
for (let t = 0; t < skin.indices.length; t += 3) {
  const [a, b, c] = [skin.indices[t] * 3, skin.indices[t + 1] * 3, skin.indices[t + 2] * 3];
  const v =
    (SP[a] * (SP[b + 1] * SP[c + 2] - SP[b + 2] * SP[c + 1]) -
      SP[a + 1] * (SP[b] * SP[c + 2] - SP[b + 2] * SP[c]) +
      SP[a + 2] * (SP[b] * SP[c + 1] - SP[b + 1] * SP[c])) / 6;
  const root = find(skin.indices[t]);
  volume.set(root, (volume.get(root) ?? 0) + v);
}
const [outer, outerVolume] = [...volume].sort((a, b) => b[1] - a[1])[0];
if (outerVolume < 0.03) throw new Error(`Couche externe douteuse : ${(outerVolume * 1000).toFixed(0)} L`);

// Compactage : on ne garde que les sommets de la couche externe.
const remap = new Int32Array(SP.length / 3).fill(-1);
const pos = [];
const kept = [];
for (let t = 0; t < skin.indices.length; t += 3) {
  if (find(skin.indices[t]) !== outer) continue;
  for (let k = 0; k < 3; k++) {
    const v = skin.indices[t + k];
    if (remap[v] < 0) {
      remap[v] = pos.length / 3;
      pos.push(SP[v * 3], SP[v * 3 + 1], SP[v * 3 + 2]);
    }
    kept.push(remap[v]);
  }
}
const idx = Uint32Array.from(kept);
const P = new Float32Array(pos);
const vertexCount = P.length / 3;
const triCount = idx.length / 3;
if (vertexCount > 65535) throw new Error('Trop de sommets pour des indices 16 bits');

/*
 * Pudeur : un mannequin de formation porte un short. BodyParts3D est un
 * modèle anatomique masculin complet ; dans le rectangle pubien ci-dessous,
 * tous les sommets antérieurs sont reposés sur une nappe de Coons tendue
 * entre les quatre bords du rectangle, relevés sur la peau elle-même. La
 * nappe raccorde l'aine et le pubis sans marche ni creux ; le short généré
 * plus bas la recouvre. Les zones de calibration sont hors de ce volume.
 */
const MODESTY = { x0: -0.065, x1: 0.065, y0: 0.76, y1: 0.905, zMin: -0.03, bulge: 0.005 };
const inModesty = (x, y, z) =>
  x >= MODESTY.x0 && x <= MODESTY.x1 && y >= MODESTY.y0 && y <= MODESTY.y1 && z > MODESTY.zMin;
const frontZ = (x, y) => raycast([x, y, 1], [0, 0, -1]).point[2];
const STEPS = 20;
const edge = (f) => Array.from({ length: STEPS + 1 }, (_, i) => f(i / STEPS));
const lerpX = (u) => MODESTY.x0 + (MODESTY.x1 - MODESTY.x0) * u;
const lerpY = (v) => MODESTY.y0 + (MODESTY.y1 - MODESTY.y0) * v;
// Relevés AVANT toute modification de P.
const top = edge((u) => frontZ(lerpX(u), MODESTY.y1));
const left = edge((v) => frontZ(MODESTY.x0, lerpY(v)));
const right = edge((v) => frontZ(MODESTY.x1, lerpY(v)));
// Bord inférieur : droite d'un pli de l'aine à l'autre. Relevé sur la peau,
// il suivrait le relief qu'on cherche justement à effacer.
const bottom = edge((u) => left[0] + (right[0] - left[0]) * u);
const sample = (curve, t) => {
  const f = Math.min(STEPS - 1e-9, Math.max(0, t * STEPS));
  const i = Math.floor(f);
  return curve[i] + (curve[i + 1] - curve[i]) * (f - i);
};
function coons(x, y) {
  const u = (x - MODESTY.x0) / (MODESTY.x1 - MODESTY.x0);
  const v = (y - MODESTY.y0) / (MODESTY.y1 - MODESTY.y0);
  return (
    (1 - v) * sample(bottom, u) + v * sample(top, u) +
    (1 - u) * sample(left, v) + u * sample(right, v) -
    ((1 - u) * (1 - v) * bottom[0] + u * (1 - v) * bottom[STEPS] + (1 - u) * v * top[0] + u * v * top[STEPS]) +
    // Légère convexité : un tissu tendu ne suit pas le creux sus-pubien.
    MODESTY.bulge * Math.sin(Math.PI * u) * Math.sin(Math.PI * v)
  );
}
const flattened = new Set();
for (let v = 0; v < vertexCount; v++) {
  if (!inModesty(P[v * 3], P[v * 3 + 1], P[v * 3 + 2])) continue;
  P[v * 3 + 2] = coons(P[v * 3], P[v * 3 + 1]);
  flattened.add(v);
}

// Normales lissées, pondérées par l'aire.
const N = new Float32Array(P.length);
for (let t = 0; t < idx.length; t += 3) {
  const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3];
  const e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]];
  const e2 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
  const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  for (const v of [a, b, c]) for (let k = 0; k < 3; k++) N[v + k] += n[k];
}
for (let v = 0; v < N.length; v += 3) {
  if (flattened.has(v / 3)) {
    // Normale de la nappe, par différences finies : la géométrie repliée
    // d'origine n'y a plus de sens.
    const h = 0.002;
    N[v] = -(coons(P[v] + h, P[v + 1]) - coons(P[v] - h, P[v + 1])) / (2 * h);
    N[v + 1] = -(coons(P[v], P[v + 1] + h) - coons(P[v], P[v + 1] - h)) / (2 * h);
    N[v + 2] = 1;
  }
  const l = Math.hypot(N[v], N[v + 1], N[v + 2]) || 1;
  N[v] /= l;
  N[v + 1] /= l;
  N[v + 2] /= l;
}

/* ── Lancer de rayon sur la peau simplifiée ───────────────────────── */
// C'est la peau EXPORTÉE qu'on interroge : les repères tombent sur la
// surface que l'utilisateur cliquera, pas sur la peau d'origine.

function raycast(origin, dir) {
  let best = null;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]];
    const e2 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
    const p = [dir[1] * e2[2] - dir[2] * e2[1], dir[2] * e2[0] - dir[0] * e2[2], dir[0] * e2[1] - dir[1] * e2[0]];
    const det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2];
    if (Math.abs(det) < 1e-12) continue;
    const inv = 1 / det;
    const s = [origin[0] - P[a], origin[1] - P[a + 1], origin[2] - P[a + 2]];
    const u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) * inv;
    if (u < 0 || u > 1) continue;
    const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]];
    const w = (dir[0] * q[0] + dir[1] * q[1] + dir[2] * q[2]) * inv;
    if (w < 0 || u + w > 1) continue;
    const dist = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) * inv;
    if (dist > 0 && (!best || dist < best.dist)) {
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const l = Math.hypot(...n);
      best = { dist, point: origin.map((o, k) => o + dir[k] * dist), normal: n.map((x) => x / l) };
    }
  }
  if (!best) throw new Error(`Aucune peau sur le rayon ${JSON.stringify(origin)}`);
  return best;
}

/** Point de peau antérieur à la verticale de (x, y). */
const front = (x, y) => raycast([x, y, 1], [0, 0, -1]);
const back = (x, y) => raycast([x, y, -1], [0, 0, 1]);

/* ── Repères osseux ───────────────────────────────────────────────── */

// Scope 3 brins : RA/LA dans la fosse infra-claviculaire, 2,5 cm sous le
// bord inférieur de la clavicule.
function infraclavicular(side) {
  const clav = [...vertices(part(`${side} clavicle`))];
  const xs = clav.map((v) => Math.abs(v[0]));
  const medial = Math.min(...xs), lateral = Math.max(...xs);
  // Jonction tiers moyen / tiers latéral : fossette infra-claviculaire,
  // au sommet du sillon delto-pectoral.
  const ax = medial + ((lateral - medial) * 2) / 3;
  const near = clav.filter((v) => Math.abs(Math.abs(v[0]) - ax) < 0.008);
  const inferior = Math.min(...near.map((v) => v[1]));
  const sign = side === 'Left' ? 1 : -1;
  return { bone: { medial, lateral, inferiorBorderY: inferior }, hit: front(sign * ax, inferior - 0.025) };
}
const ra = infraclavicular('Right');
const la = infraclavicular('Left');

// Sternum : manubrium + corps, sans l'appendice xiphoïde (mobile, non palpé
// pour la pose des palettes).
const sternumPts = [...vertices(part('Manubrium')), ...vertices(part('Body of sternum'))];
const sternumTop = Math.max(...sternumPts.map((v) => v[1]));
const sternumBottom = Math.min(...sternumPts.map((v) => v[1]));
const sternumHit = front(0, (sternumTop + sternumBottom) / 2);

// LL : sous le rebord costal gauche. Le rebord est le point le plus bas des
// cartilages costaux 7 à 10 et des côtes correspondantes, sur la verticale
// de la ligne médio-claviculaire gauche (milieu de la clavicule).
const midclavicularX = (la.bone.medial + la.bone.lateral) / 2;
const llX = midclavicularX + 0.015;
const marginParts = [
  'Left seventh costal cartilage',
  'Left eighth rib',
  'Left ninth rib',
  'Left tenth rib',
];
const marginPts = marginParts
  .flatMap((n) => [...vertices(part(n))])
  .filter((v) => Math.abs(v[0] - llX) < 0.012 && v[2] > 0);
const costalMarginY = Math.min(...marginPts.map((v) => v[1]));
const llHit = front(llX, costalMarginY - 0.04);

// Garrot : cuisse gauche. Axe du fémur estimé sur deux tranches de diaphyse.
const femur = [...vertices(part('Left femur'))];
const femurTop = Math.max(...femur.map((v) => v[1]));
const femurBottom = Math.min(...femur.map((v) => v[1]));
const femurAt = (t) => femurBottom + (femurTop - femurBottom) * t;
const slice = (y) => mean(femur.filter((v) => Math.abs(v[1] - y) < 0.01));
// 15 % et 70 % de la hauteur : diaphyse pure, hors condyles et trochanters.
const shaftLow = slice(femurAt(0.15));
const shaftHigh = slice(femurAt(0.7));
const axisRaw = shaftHigh.map((v, k) => v - shaftLow[k]);
const axisLen = Math.hypot(...axisRaw);
const proximalAxis = axisRaw.map((v) => v / axisLen);

// Plaie : mi-cuisse, face antérieure.
const woundY = femurAt(0.42);
const shaftAtWound = slice(woundY);
const woundHit = front(shaftAtWound[0], woundY);

// Section de la cuisse au niveau de la plaie : rayons tirés depuis le fémur
// (donc de l'intérieur du membre) dans le plan perpendiculaire à l'axe. Le
// premier impact est la peau de CETTE cuisse — ni la main qui pend à côté,
// ni la cuisse opposée.
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => v.map((x) => x / Math.hypot(...v));
const u = unit(cross(proximalAxis, [0, 0, 1]));
const w = cross(proximalAxis, u);
function section(y) {
  const origin = slice(y);
  const pts = [];
  for (let k = 0; k < 36; k++) {
    const a = (k / 36) * Math.PI * 2;
    const dir = u.map((x, i) => x * Math.cos(a) + w[i] * Math.sin(a));
    pts.push(raycast(origin, dir).point);
  }
  return pts;
}
function perpendicular(v, origin, axis) {
  const d = v.map((x, k) => x - origin[k]);
  const along = d[0] * axis[0] + d[1] * axis[1] + d[2] * axis[2];
  return Math.hypot(...d.map((x, k) => x - along * axis[k]));
}
const contour = section(woundY);
const limbCenter = mean(contour);
const limbRadius = Math.max(...contour.map((p) => perpendicular(p, limbCenter, proximalAxis)));
// La cuisse s'élargit vers la hanche : rayon maximal sur toute la bande où
// un clic de garrot peut tomber (3 cm sous la plaie → 12 cm au-dessus ;
// plus haut, l'entrejambe fusionne les deux membres).
let limbRadiusMax = 0;
for (let y = woundY - 0.03; y <= woundY + 0.12 + 1e-9; y += 0.01) {
  const radius = Math.max(...section(y).map((p) => perpendicular(p, limbCenter, proximalAxis)));
  if (process.env.DEBUG_ANATOMY) console.log(y.toFixed(3), radius.toFixed(3));
  limbRadiusMax = Math.max(limbRadiusMax, radius);
}
// Main gauche, pendante le long de la cuisse : peau du côté gauche, sur la
// bande, nettement hors de la section de cuisse.
let handNearest = Infinity;
for (let v = 0; v < P.length; v += 3) {
  const p = [P[v], P[v + 1], P[v + 2]];
  if (p[0] <= 0 || p[1] < woundY - 0.03 || p[1] > woundY + 0.12) continue;
  const d = perpendicular(p, limbCenter, proximalAxis);
  if (d > limbRadiusMax + 0.005) handNearest = Math.min(handNearest, d);
}
// Peau la plus proche de l'axe gauche du côté droit du corps, sur la bande
// où l'on pose le garrot : la marge disponible pour distinguer les membres.
let contralateralNearest = Infinity;
for (let v = 0; v < P.length; v += 3) {
  const p = [P[v], P[v + 1], P[v + 2]];
  if (p[0] >= 0 || p[1] < woundY - 0.02 || p[1] > woundY + 0.12) continue;
  contralateralNearest = Math.min(contralateralNearest, perpendicular(p, limbCenter, proximalAxis));
}

// Genou : centre de la rotule en x/y, milieu du membre en z.
const patella = mean([...vertices(part('Left patella'))]);
const kneeFront = front(patella[0], patella[1]);
const kneeBack = back(patella[0], patella[1]);
const kneeCenter = [patella[0], patella[1], (kneeFront.point[2] + kneeBack.point[2]) / 2];
const kneeHalfDepth = (kneeFront.point[2] - kneeBack.point[2]) / 2;

/* ── Short de mannequin ───────────────────────────────────────────── */
// Coque décalée de la peau sur le bassin. L'ourlet (bas de jambe à 0,755 m)
// reste au-dessus de la bande où se pose le garrot : la cuisse est nue là où
// l'exercice se joue.
const SHORTS = { yMin: 0.755, yMax: 0.955, halfWidth: 0.19, offset: 0.005 };
// Chaque triangle est découpé par les plans de taille et d'ourlet
// (Sutherland–Hodgman) : un tri par sommets donnerait un bord en dents de scie.
const shortsPos = [];
const shortsNrm = [];
const shortsIdx = [];
const vert = (v) => ({ p: [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], n: [N[v * 3], N[v * 3 + 1], N[v * 3 + 2]] });
const lerpV = (a, b, t) => ({
  p: a.p.map((x, k) => x + (b.p[k] - x) * t),
  n: unit(a.n.map((x, k) => x + (b.n[k] - x) * t)),
});
function clip(poly, keep, at) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ka = keep(a), kb = keep(b);
    if (ka) out.push(a);
    if (ka !== kb) out.push(lerpV(a, b, (at - a.p[1]) / (b.p[1] - a.p[1])));
  }
  return out;
}
for (let t = 0; t < idx.length; t += 3) {
  const tri = [idx[t], idx[t + 1], idx[t + 2]].map(vert);
  const cx = (tri[0].p[0] + tri[1].p[0] + tri[2].p[0]) / 3;
  if (Math.abs(cx) > SHORTS.halfWidth) continue;
  let poly = clip(tri, (q) => q.p[1] >= SHORTS.yMin, SHORTS.yMin);
  poly = clip(poly, (q) => q.p[1] <= SHORTS.yMax, SHORTS.yMax);
  if (poly.length < 3) continue;
  const base = shortsPos.length / 3;
  for (const q of poly) {
    // L'épaisseur s'amenuise près des bords : ourlet, pas tranche.
    const edge = Math.min(q.p[1] - SHORTS.yMin, SHORTS.yMax - q.p[1]);
    const off = SHORTS.offset * Math.min(1, 0.35 + edge / 0.012);
    shortsPos.push(...q.p.map((x, k) => x + q.n[k] * off));
    shortsNrm.push(...q.n);
  }
  for (let k = 1; k + 1 < poly.length; k++) shortsIdx.push(base, base + k, base + k + 1);
}

/* ── Écriture du GLB ──────────────────────────────────────────────── */

const primitives = [
  { name: 'Skin', P, N, idx, material: 0 },
  { name: 'Shorts', P: new Float32Array(shortsPos), N: new Float32Array(shortsNrm), idx: new Uint32Array(shortsIdx), material: 1 },
];

const min = [Infinity, Infinity, Infinity];
const max = [-Infinity, -Infinity, -Infinity];
for (const prim of primitives) {
  for (let v = 0; v < prim.P.length; v += 3) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], prim.P[v + k]);
      max[k] = Math.max(max[k], prim.P[v + k]);
    }
  }
}
const center = min.map((m, k) => (m + max[k]) / 2);
// Échelle uniforme : une échelle par axe déformerait les normales.
const half = Math.max(...max.map((m, k) => (m - min[k]) / 2));

const pad4 = (n) => Math.ceil(n / 4) * 4;
const binParts = [];
const bufferViews = [];
const accessors = [];
let offset = 0;
function pushView(bytes, extra) {
  bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.byteLength, ...extra });
  const padded = Buffer.alloc(pad4(bytes.byteLength));
  Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).copy(padded);
  binParts.push(padded);
  offset += padded.length;
  return bufferViews.length - 1;
}

const gltfPrimitives = primitives.map((prim) => {
  const n = prim.P.length / 3;
  if (n > 65535) throw new Error(`${prim.name} : trop de sommets pour des indices 16 bits`);
  const qPos = new Int16Array(n * 4);
  const qNrm = new Int8Array(n * 4);
  const qMin = [32767, 32767, 32767];
  const qMax = [-32767, -32767, -32767];
  for (let v = 0; v < n; v++) {
    for (let k = 0; k < 3; k++) {
      const q = Math.round(((prim.P[v * 3 + k] - center[k]) / half) * 32767);
      qPos[v * 4 + k] = q;
      qMin[k] = Math.min(qMin[k], q);
      qMax[k] = Math.max(qMax[k], q);
      qNrm[v * 4 + k] = Math.round(prim.N[v * 3 + k] * 127);
    }
  }
  const pv = pushView(qPos, { byteStride: 8, target: 34962 });
  accessors.push({
    bufferView: pv, componentType: 5122, normalized: true, count: n, type: 'VEC3',
    // Bornes en valeurs QUANTIFIÉES (entiers bruts) : three.js les
    // dénormalise lui-même pour construire boîte et sphère englobantes.
    // Données normalisées ici, la sphère se réduisait à un point : le
    // mannequin aurait été écarté par le frustum culling et par le
    // pré-test du lancer de rayon — clics perdus partout.
    min: qMin, max: qMax,
  });
  const nv = pushView(qNrm, { byteStride: 4, target: 34962 });
  accessors.push({ bufferView: nv, componentType: 5120, normalized: true, count: n, type: 'VEC3' });
  const iv = pushView(Uint16Array.from(prim.idx), { target: 34963 });
  accessors.push({ bufferView: iv, componentType: 5123, count: prim.idx.length, type: 'SCALAR' });
  const a = accessors.length;
  return { attributes: { POSITION: a - 3, NORMAL: a - 2 }, indices: a - 1, material: prim.material };
});
const bin = Buffer.concat(binParts);

const ATTRIBUTION =
  'Peau extraite de BodyParts3D, © The Database Center for Life Science (DBCLS), ' +
  'CC BY 4.0 — https://creativecommons.org/licenses/by/4.0/ — via human-atlas ' +
  '(github.com/ashemag/human-atlas). Modifié : peau seule, simplifiée, quantifiée, ' +
  'relief génital aplani, short ajouté.';

const gltf = {
  asset: { version: '2.0', generator: 'secur-quiz/scripts/build-anatomy.mjs', copyright: ATTRIBUTION },
  extensionsUsed: ['KHR_mesh_quantization'],
  extensionsRequired: ['KHR_mesh_quantization'],
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [{ name: 'mannequin', mesh: 0, translation: center, scale: [half, half, half] }],
  meshes: [{ name: 'Mannequin', primitives: gltfPrimitives }],
  materials: [
    { name: 'peau', pbrMetallicRoughness: { baseColorFactor: SKIN_COLOR, metallicFactor: 0, roughnessFactor: 0.8 } },
    { name: 'short', pbrMetallicRoughness: { baseColorFactor: SHORTS_COLOR, metallicFactor: 0, roughnessFactor: 0.95 } },
  ],
  buffers: [{ byteLength: bin.length }],
  bufferViews,
  accessors,
};

let json = Buffer.from(JSON.stringify(gltf), 'utf8');
json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8);
const chunkHead = (len, type) => {
  const b = Buffer.alloc(8);
  b.writeUInt32LE(len, 0);
  b.writeUInt32LE(type, 4);
  return b;
};
mkdirSync(dirname(OUT_GLB), { recursive: true });
writeFileSync(OUT_GLB, Buffer.concat([header, chunkHead(json.length, 0x4e4f534a), json, chunkHead(bin.length, 0x004e4942), bin]));

/* ── Repères ──────────────────────────────────────────────────────── */

const r = (v) => Math.round(v * 1000) / 1000;
const vec = ([x, y, z]) => ({ x: r(x), y: r(y), z: r(z) });

const landmarks = {
  $comment:
    'Généré par scripts/build-anatomy.mjs — ne pas éditer à la main. Mètres, repère du GLB (gauche du patient = +x, face = +z).',
  source: {
    atlas: atlas.version,
    skinPart: skin.id,
    triangles: triCount,
    vertices: vertexCount,
    volumeLitres: Math.round(outerVolume * 1000),
  },
  scope: {
    RA: vec(ra.hit.point),
    LA: vec(la.hit.point),
    LL: vec(llHit.point),
    sternum: vec(sternumHit.point),
    sternumHalfLength: r((sternumTop - sternumBottom) / 2),
    clavicleInferiorBorderY: r((ra.bone.inferiorBorderY + la.bone.inferiorBorderY) / 2),
    costalMarginY: r(costalMarginY),
  },
  tourniquet: {
    woundCenter: vec(woundHit.point),
    woundNormal: vec(woundHit.normal),
    proximalAxis: vec(proximalAxis),
    limbAxisPoint: vec(limbCenter),
    limbRadius: r(limbRadius),
    limbRadiusMax: r(limbRadiusMax),
    contralateralNearest: r(contralateralNearest),
    handNearest: r(handNearest),
    kneeCenter: vec(kneeCenter),
    kneeHalfDepth: r(kneeHalfDepth),
  },
};
writeFileSync(OUT_JSON, JSON.stringify(landmarks, null, 2) + '\n');

const kb = (n) => `${(n / 1024).toFixed(0)} Ko`;
console.log(`Peau : ${skin.indices.length / 3} → ${triCount} triangles (couche externe, ${(outerVolume * 1000).toFixed(0)} L), ${vertexCount} sommets`);
console.log(`Short : ${shortsIdx.length / 3} triangles`);
console.log(`GLB : ${kb(12 + 16 + json.length + bin.length)} → ${OUT_GLB.replace(ROOT + '/', '')}`);
console.log(JSON.stringify(landmarks.scope), '\n', JSON.stringify(landmarks.tourniquet));
