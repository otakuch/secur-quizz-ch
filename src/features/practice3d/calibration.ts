import type { ScopeCalibration, SphereZone, TourniquetCalibration, Vec3 } from '../../engine/placement';
import anatomy from './anatomy.generated.json';

/**
 * CALIBRATION — mannequin BodyParts3D (`public/models/practice/mannequin.glb`)
 *
 * Deux sources, volontairement séparées :
 *
 * - Les CENTRES viennent de `anatomy.generated.json`, produit par
 *   `scripts/build-anatomy.mjs` à partir des os du modèle (clavicules,
 *   sternum, cartilages costaux, fémur, rotule) projetés sur la peau.
 *   Changer de modèle = relancer le script, pas retoucher des coordonnées.
 * - Les RAYONS de tolérance sont des choix pédagogiques et vivent ici, en
 *   clair, avec leur justification.
 *
 * Mètres, repère du GLB : pieds à y = 0, gauche du patient en +x, face en +z.
 *
 * ⚠️ À relire par un instructeur : emplacements et tolérances sont dérivés
 * de repères anatomiques standards, pas validés en séance. `?debug3d=zones`
 * affiche les sphères ; `?debug3d=1` journalise les coordonnées d'un clic.
 */

const s = anatomy.scope;
const t = anatomy.tourniquet;
const zone = (center: Vec3, radius: number): SphereZone => ({ center, radius });

export const scopeCalibration: ScopeCalibration = {
  targets: {
    // Fossette infra-claviculaire droite : 2,5 cm sous la clavicule, à la
    // jonction tiers moyen / tiers latéral. 5,5 cm de tolérance : assez pour
    // un geste réel, pas assez pour glisser vers le sternum.
    RA: zone(s.RA, 0.055),
    // Symétrique, à gauche.
    LA: zone(s.LA, 0.055),
    // 4 cm sous le rebord costal gauche, ligne médio-claviculaire.
    LL: zone(s.LL, 0.06),
  },
  // Manubrium + corps du sternum : à laisser libre pour les palettes de
  // défibrillation. 6 cm couvrent la largeur sternale (≈ 5 cm) avec marge.
  sternum: zone(s.sternum, 0.06),
};

export const tourniquetCalibration: TourniquetCalibration = {
  // Face antérieure de la cuisse GAUCHE, à mi-hauteur du fémur.
  woundCenter: t.woundCenter,
  // Axe de la diaphyse fémorale, orienté vers la hanche : oblique, comme le
  // fémur lui-même (angle d'inclinaison du col).
  proximalAxis: t.proximalAxis,
  unitsPerCm: 0.01,
  /**
   * 2,5 cm : l'étendue de la plaie elle-même. À 4,5 cm, la sphère avalait
   * presque toute la bande « trop bas » (0–5 cm). C'est la règle de distance
   * qui juge la proximité, pas cette zone.
   */
  woundZone: zone(t.woundCenter, 0.025),
  // Genou : centré dans l'épaisseur du membre, au niveau de la rotule ; le
  // rayon couvre toute la circonférence de l'articulation.
  kneeZone: zone(t.kneeCenter, t.kneeHalfDepth + 0.01),
  minDistanceCm: 5,
  maxDistanceCm: 7,
  limb: {
    axisPoint: t.limbAxisPoint,
    // Rayon maximal de la cuisse sur la bande de pose + 1,2 cm, mais en deçà
    // de la main qui pend le long du membre (`handNearest`).
    radius: t.limbRadiusMax + 0.012,
  },
};

/** Données d'affichage — n'interviennent pas dans la correction. */
export const display = {
  woundNormal: t.woundNormal,
  limbRadius: t.limbRadius,
  sternum: s.sternum,
  thighCenter: t.limbAxisPoint,
};
