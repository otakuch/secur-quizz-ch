/**
 * RÉGION DU CORPS À PARTIR D'UN POINT CLIQUÉ sur le mannequin BodyParts3D
 * (public/models/practice/mannequin.glb, issu de ashemag/human-atlas).
 *
 * Fonction pure, testable sans GPU. Repère du modèle : mètres, Y vers le
 * haut, face = +Z, GAUCHE DU PATIENT = +X (indépendant de la caméra).
 *
 * Les limites sont mesurées sur CE modèle (1,72 m) : elles ne valent pour
 * aucun autre, et ce découpage sert à choisir une zone d'examen, pas à
 * localiser une lésion. Non relu par un instructeur.
 */
import type { Region } from '../../engine/incident';

export const REGION_LIMITS = {
  /** Au-dessus : tête et cou (base du cou, au-dessus des clavicules à 1,415 m). */
  neckBaseY: 1.46,
  /** Rebord costal mesuré sur le modèle : thorax au-dessus, abdomen en dessous. */
  costalMarginY: 1.18,
  abdomenFloorY: 0.98,
  /** Sous cette hauteur, les deux membres inférieurs sont séparés. */
  crotchY: 0.84,
  /** Demi-largeur du tronc : au-delà, c'est un membre supérieur (bras le long du corps). */
  trunkHalfWidth: 0.165,
  /** Bout des doigts : en dessous, il n'y a plus de membre supérieur. */
  handFloorY: 0.72,
} as const;

export const REGION_LABEL: Record<Region, string> = {
  tete_cou: 'Tête et cou',
  thorax: 'Thorax',
  abdomen: 'Abdomen',
  bassin: 'Bassin',
  membre_sup_droit: 'Membre supérieur droit',
  membre_sup_gauche: 'Membre supérieur gauche',
  membre_inf_droit: 'Membre inférieur droit',
  membre_inf_gauche: 'Membre inférieur gauche',
};

export function regionOf(p: { x: number; y: number }): Region {
  const L = REGION_LIMITS;
  const left = p.x > 0;
  if (p.y >= L.neckBaseY) return 'tete_cou';
  if (Math.abs(p.x) > L.trunkHalfWidth && p.y >= L.handFloorY)
    return left ? 'membre_sup_gauche' : 'membre_sup_droit';
  if (p.y >= L.costalMarginY) return 'thorax';
  if (p.y >= L.abdomenFloorY) return 'abdomen';
  if (p.y >= L.crotchY) return 'bassin';
  return left ? 'membre_inf_gauche' : 'membre_inf_droit';
}
