/**
 * VALIDATION DES GESTES PRATIQUES — géométrie pure
 *
 * Ce module ne connaît ni le DOM, ni Three.js, ni WebGL. Il reçoit des
 * coordonnées et applique des règles cliniques testables.
 *
 * C'est délibéré : la couche 3D peut trouver un point sur le corps, elle ne
 * décide jamais qu'un geste est correct. On peut ainsi remplacer Three.js par
 * une photo interactive ou de la réalité augmentée sans toucher aux règles
 * médicales — et les tester sans navigateur ni GPU.
 */

export type Vec3 = { x: number; y: number; z: number };

export type SphereZone = {
  center: Vec3;
  radius: number;
};

/* ── Algèbre vectorielle ──────────────────────────────────────────── */

export const subtract = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const scale = (v: Vec3, factor: number): Vec3 => ({
  x: v.x * factor,
  y: v.y * factor,
  z: v.z * factor,
});
export const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const length = (v: Vec3): number => Math.sqrt(dot(v, v));

export function normalize(v: Vec3): Vec3 {
  const l = length(v);
  if (l === 0) throw new Error('Vecteur de longueur nulle : direction indéterminée');
  return scale(v, 1 / l);
}

export const distance = (a: Vec3, b: Vec3): number => length(subtract(a, b));
export const insideSphere = (point: Vec3, zone: SphereZone): boolean =>
  distance(point, zone.center) <= zone.radius;

/** Deux zones se chevauchent-elles ? Sert de garde-fou à la calibration. */
export const zonesOverlap = (a: SphereZone, b: SphereZone): boolean =>
  distance(a.center, b.center) < a.radius + b.radius;

/* ═══════════════════════════════════════════════════════════════
   SCOPE 3 BRINS (norme IEC)
   RA rouge = bras droit · LA jaune = bras gauche · LL vert = jambe gauche
═══════════════════════════════════════════════════════════════ */

export type ElectrodeId = 'RA' | 'LA' | 'LL';
export type ScopePlacement = Partial<Record<ElectrodeId, Vec3>>;

export type ScopeCalibration = {
  targets: Record<ElectrodeId, SphereZone>;
  /** Zone sternale : à laisser libre pour les palettes de défibrillation. */
  sternum: SphereZone;
};

export type ElectrodeAssessment =
  | { status: 'missing'; electrode: ElectrodeId }
  | { status: 'correct'; electrode: ElectrodeId }
  | { status: 'sternum'; electrode: ElectrodeId }
  | { status: 'swapped'; electrode: ElectrodeId; detectedTarget: ElectrodeId }
  | { status: 'off-target'; electrode: ElectrodeId };

export type ScopeAssessment = {
  correct: boolean;
  electrodes: Record<ElectrodeId, ElectrodeAssessment>;
};

export const ELECTRODES: readonly ElectrodeId[] = ['RA', 'LA', 'LL'];

/**
 * Chaque électrode est évaluée contre SA PROPRE cible. Ce n'est qu'après un
 * échec qu'on regarde si elle occupe la zone d'une autre.
 *
 * L'ordre importe : trois électrodes géométriquement bien posées mais
 * interverties donnent un tracé faux — inversion rouge/jaune, et l'axe
 * électrique s'inverse. Valider « toutes les zones sont couvertes » aurait
 * accepté cette erreur, qui est justement l'une des plus fréquentes.
 */
export function evaluateScopePlacement(
  placements: ScopePlacement,
  calibration: ScopeCalibration
): ScopeAssessment {
  const electrodes = {} as Record<ElectrodeId, ElectrodeAssessment>;

  for (const electrode of ELECTRODES) {
    const point = placements[electrode];

    if (!point) {
      electrodes[electrode] = { status: 'missing', electrode };
      continue;
    }

    if (insideSphere(point, calibration.sternum)) {
      electrodes[electrode] = { status: 'sternum', electrode };
      continue;
    }

    if (insideSphere(point, calibration.targets[electrode])) {
      electrodes[electrode] = { status: 'correct', electrode };
      continue;
    }

    const swappedTarget = ELECTRODES.find(
      (candidate) =>
        candidate !== electrode && insideSphere(point, calibration.targets[candidate])
    );

    electrodes[electrode] = swappedTarget
      ? { status: 'swapped', electrode, detectedTarget: swappedTarget }
      : { status: 'off-target', electrode };
  }

  return {
    correct: ELECTRODES.every((e) => electrodes[e].status === 'correct'),
    electrodes,
  };
}

/* ═══════════════════════════════════════════════════════════════
   GARROT
═══════════════════════════════════════════════════════════════ */

export type TourniquetCalibration = {
  woundCenter: Vec3;
  /** Direction proximale (vers la racine du membre), en repère modèle. */
  proximalAxis: Vec3;
  unitsPerCm: number;
  woundZone: SphereZone;
  kneeZone: SphereZone;
  minDistanceCm: number;
  maxDistanceCm: number;
  /**
   * Membre blessé : un point de son axe et le rayon du membre.
   *
   * Sans ce garde-fou, seule la distance LE LONG de l'axe était mesurée :
   * un garrot posé sur la cuisse saine, à la bonne hauteur, était déclaré
   * conforme. Le côté se lit par rapport au plan sagittal médian (x = 0) —
   * les deux cuisses se touchent près du pli de l'aine, un rayon seul ne
   * les départage pas — et le rayon écarte la main qui pend le long de la
   * cuisse.
   */
  limb?: { axisPoint: Vec3; radius: number };
};

export type TourniquetAssessment =
  | { status: 'correct'; distanceAboveWoundCm: number }
  | { status: 'wrong-limb'; distanceAboveWoundCm: number }
  | { status: 'on-wound'; distanceAboveWoundCm: number }
  | { status: 'on-joint'; distanceAboveWoundCm: number }
  | { status: 'distal'; distanceAboveWoundCm: number }
  | { status: 'too-low'; distanceAboveWoundCm: number }
  | { status: 'too-high'; distanceAboveWoundCm: number };

/**
 * Distance le long de l'axe du membre, comptée depuis la plaie vers la racine.
 * Négative si le point est distal (en aval de la plaie).
 */
export function distanceAboveWoundCm(point: Vec3, config: TourniquetCalibration): number {
  const axis = normalize(config.proximalAxis);
  const projected = dot(subtract(point, config.woundCenter), axis);
  return projected / config.unitsPerCm;
}

/** Distance d'un point à l'axe du membre (perpendiculairement à l'axe). */
export function distanceToAxis(point: Vec3, axisPoint: Vec3, axis: Vec3): number {
  const unit = normalize(axis);
  const d = subtract(point, axisPoint);
  return length(subtract(d, scale(unit, dot(d, unit))));
}

function onLimb(point: Vec3, limb: NonNullable<TourniquetCalibration['limb']>, axis: Vec3): boolean {
  if (Math.sign(point.x) !== Math.sign(limb.axisPoint.x)) return false;
  return distanceToAxis(point, limb.axisPoint, axis) <= limb.radius;
}

/**
 * Un garrot posé EN AVAL de la plaie ne comprime rien : l'hémorragie continue.
 * C'est une erreur de nature différente d'un garrot posé 3 cm au lieu de 5 —
 * l'un est inefficace, l'autre est perfectible. Le statut `distal` les
 * distingue, là où un simple `too-low` les aurait confondues.
 */
export function evaluateTourniquetPlacement(
  point: Vec3,
  config: TourniquetCalibration
): TourniquetAssessment {
  const cm = distanceAboveWoundCm(point, config);

  if (config.limb && !onLimb(point, config.limb, config.proximalAxis)) {
    return { status: 'wrong-limb', distanceAboveWoundCm: cm };
  }
  if (insideSphere(point, config.woundZone)) return { status: 'on-wound', distanceAboveWoundCm: cm };
  if (insideSphere(point, config.kneeZone)) return { status: 'on-joint', distanceAboveWoundCm: cm };
  if (cm < 0) return { status: 'distal', distanceAboveWoundCm: cm };
  if (cm < config.minDistanceCm) return { status: 'too-low', distanceAboveWoundCm: cm };
  if (cm > config.maxDistanceCm) return { status: 'too-high', distanceAboveWoundCm: cm };

  return { status: 'correct', distanceAboveWoundCm: cm };
}
