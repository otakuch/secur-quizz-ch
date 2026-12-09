/**
 * MANNEQUIN ANATOMIQUE — la calibration est-elle SUR le modèle livré ?
 *
 * Les tests de `placement.test.ts` valident les zones entre elles. Ceux-ci
 * les confrontent à la géométrie réelle du GLB : une cible d'électrode
 * flottant à 3 cm devant la peau serait inatteignable au clic, et rien
 * d'autre ne le signalerait. C'est exactement le défaut de l'ancienne
 * calibration, posée sur un mannequin procédural.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  distanceAboveWoundCm,
  evaluateScopePlacement,
  evaluateTourniquetPlacement,
  normalize,
  type Vec3,
} from '../src/engine/placement';
import anatomy from '../src/features/practice3d/anatomy.generated.json';
import { scopeCalibration, tourniquetCalibration } from '../src/features/practice3d/calibration';

const ROOT = resolve(__dirname, '..');
const GLB = resolve(ROOT, 'public/models/practice/mannequin.glb');

let subject: THREE.Object3D;
let skin: THREE.Mesh;
const raycaster = new THREE.Raycaster();

function hit(origin: Vec3, dir: Vec3): THREE.Intersection | undefined {
  raycaster.set(new THREE.Vector3(origin.x, origin.y, origin.z), new THREE.Vector3(dir.x, dir.y, dir.z).normalize());
  return raycaster.intersectObject(skin, false)[0];
}
/** Profondeur de la peau antérieure à la verticale de (x, y). */
const frontZ = (p: Vec3) => hit({ x: p.x, y: p.y, z: 1 }, { x: 0, y: 0, z: -1 })?.point.z;

beforeAll(async () => {
  const bytes = readFileSync(GLB);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const gltf = await new GLTFLoader().parseAsync(buffer, '');
  subject = gltf.scene;
  subject.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  subject.traverse((o) => {
    if (o instanceof THREE.Mesh) meshes.push(o);
  });
  // Le mesh peut porter deux primitives (peau, short) : three.js en fait
  // deux objets. La peau est celle du matériau « peau ».
  skin = meshes.find((m) => (m.material as THREE.Material).name === 'peau')!;
  expect(skin, 'mesh de peau introuvable dans le GLB').toBeTruthy();
  // Les sections de cuisse sont relevées par des rayons tirés DEPUIS l'axe
  // du membre : ils rencontrent la peau par sa face interne.
  (skin.material as THREE.Material).side = THREE.DoubleSide;
});

describe('modèle livré', () => {
  it('est un humain debout de taille adulte, en mètres', () => {
    const box = new THREE.Box3().setFromObject(subject);
    expect(box.min.y).toBeCloseTo(0, 2);
    expect(box.max.y).toBeGreaterThan(1.6);
    expect(box.max.y).toBeLessThan(1.9);
  });

  it('porte l’attribution BodyParts3D (CC BY 4.0) dans ses métadonnées', () => {
    const bytes = readFileSync(GLB);
    const jsonLength = bytes.readUInt32LE(12);
    const json = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString('utf8'));
    expect(json.asset.copyright).toMatch(/BodyParts3D/);
    expect(json.asset.copyright).toMatch(/CC BY 4\.0/);
  });

  it('reste léger pour le précache hors ligne', () => {
    // Workbox refuse au-delà de 2 Mio par défaut : l'atelier ne serait plus
    // disponible hors ligne, sans erreur visible.
    expect(readFileSync(GLB).byteLength).toBeLessThan(1024 * 1024);
  });

  it('n’a pas été régénéré sans ses repères (ou l’inverse)', () => {
    expect(skin.geometry.attributes.position.count).toBe(anatomy.source.vertices);
    expect((skin.geometry.index?.count ?? 0) / 3).toBe(anatomy.source.triangles);
  });

  /**
   * Bornes d'accesseur écrites en valeurs normalisées au lieu d'entiers
   * quantifiés : three.js en déduisait une sphère englobante ponctuelle. Le
   * mannequin aurait été écarté par le frustum culling et ignoré par le
   * lancer de rayon — aucun clic n'aurait abouti, sans la moindre erreur.
   */
  it('a une sphère englobante à l’échelle du corps (clics et rendu)', () => {
    const sphere = skin.geometry.boundingSphere!.clone().applyMatrix4(skin.matrixWorld);
    expect(sphere.radius).toBeGreaterThan(0.8);
    expect(sphere.center.y).toBeGreaterThan(0.7);
    expect(sphere.center.y).toBeLessThan(1);
  });
});

describe('cibles posées sur la peau', () => {
  const targets: [string, Vec3][] = [
    ['RA', scopeCalibration.targets.RA.center],
    ['LA', scopeCalibration.targets.LA.center],
    ['LL', scopeCalibration.targets.LL.center],
    ['sternum', scopeCalibration.sternum.center],
    ['plaie', tourniquetCalibration.woundCenter],
  ];

  it.each(targets)('%s est à moins de 2 mm de la peau antérieure', (_name, center) => {
    const z = frontZ(center);
    expect(z, 'aucune peau à cette verticale').toBeDefined();
    expect(Math.abs(z! - center.z)).toBeLessThan(0.002);
  });

  it('un clic sur la peau, au centre de chaque cible, est correct', () => {
    const placements = Object.fromEntries(
      (['RA', 'LA', 'LL'] as const).map((e) => {
        const c = scopeCalibration.targets[e].center;
        return [e, { x: c.x, y: c.y, z: frontZ(c)! }];
      })
    );
    expect(evaluateScopePlacement(placements, scopeCalibration).correct).toBe(true);
  });

  it('RA est à droite du patient (−x), LA à gauche (+x), LL sous le rebord costal', () => {
    expect(scopeCalibration.targets.RA.center.x).toBeLessThan(0);
    expect(scopeCalibration.targets.LA.center.x).toBeGreaterThan(0);
    expect(scopeCalibration.targets.LL.center.x).toBeGreaterThan(0);
    expect(scopeCalibration.targets.LL.center.y).toBeLessThan(anatomy.scope.costalMarginY);
    expect(scopeCalibration.targets.RA.center.y).toBeLessThan(anatomy.scope.clavicleInferiorBorderY);
  });

  it('un clic au milieu du sternum est refusé', () => {
    const c = scopeCalibration.sternum.center;
    const r = evaluateScopePlacement({ RA: { x: c.x, y: c.y, z: frontZ(c)! } }, scopeCalibration);
    expect(r.electrodes.RA.status).toBe('sternum');
  });
});

describe('garrot sur la cuisse réelle', () => {
  const c = tourniquetCalibration;
  const axis = normalize(c.proximalAxis);
  const limb = c.limb!;

  /** Peau de la cuisse à `cm` au-dessus de la plaie, dans la direction `angle`. */
  function thighSkin(cm: number, angle: number): Vec3 {
    const d = cm * c.unitsPerCm;
    const origin = {
      x: limb.axisPoint.x + axis.x * d,
      y: limb.axisPoint.y + axis.y * d,
      z: limb.axisPoint.z + axis.z * d,
    };
    const u = normalize({ x: axis.y, y: -axis.x, z: 0 });
    const w = { x: 0, y: 0, z: 1 };
    const dir = {
      x: u.x * Math.cos(angle) + w.x * Math.sin(angle),
      y: u.y * Math.cos(angle) + w.y * Math.sin(angle),
      z: u.z * Math.cos(angle) + w.z * Math.sin(angle),
    };
    const h = hit(origin, dir);
    if (!h) throw new Error(`pas de peau à ${cm} cm, angle ${angle}`);
    return { x: h.point.x, y: h.point.y, z: h.point.z };
  }

  it('tout le pourtour de la cuisse, à 6 cm, est une pose conforme', () => {
    for (let k = 0; k < 12; k++) {
      const p = thighSkin(6, (k / 12) * Math.PI * 2);
      const r = evaluateTourniquetPlacement(p, c);
      expect(r.status, `angle ${k * 30}° → ${JSON.stringify(p)}`).toBe('correct');
    }
  });

  it('la cuisse saine, à la même hauteur, est refusée', () => {
    for (let k = 0; k < 12; k++) {
      const p = thighSkin(6, (k / 12) * Math.PI * 2);
      const mirrored = { ...p, x: -p.x };
      expect(evaluateTourniquetPlacement(mirrored, c).status).toBe('wrong-limb');
    }
  });

  it('le rayon du membre passe entre la cuisse et la main', () => {
    expect(limb.radius).toBeGreaterThan(anatomy.tourniquet.limbRadiusMax);
    expect(limb.radius).toBeLessThan(anatomy.tourniquet.handNearest);
  });

  it('la fenêtre 5–7 cm reste sous le short (cuisse nue)', () => {
    // L'ourlet est à 0,755 m dans scripts/build-anatomy.mjs.
    const top = thighSkin(c.maxDistanceCm, Math.PI / 2);
    expect(top.y).toBeLessThan(0.755 - 0.01);
    expect(distanceAboveWoundCm(top, c)).toBeCloseTo(c.maxDistanceCm, 0);
  });

  it('la rotule tombe dans la zone articulaire', () => {
    const k = c.kneeZone.center;
    const p = { x: k.x, y: k.y, z: frontZ(k)! };
    expect(evaluateTourniquetPlacement(p, c).status).toBe('on-joint');
  });
});
