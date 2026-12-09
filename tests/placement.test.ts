import { describe, expect, it } from 'vitest';
import {
  ELECTRODES,
  distanceAboveWoundCm,
  evaluateScopePlacement,
  evaluateTourniquetPlacement,
  insideSphere,
  normalize,
  zonesOverlap,
  type Vec3,
} from '../src/engine/placement';
import { scopeCalibration, tourniquetCalibration } from '../src/features/practice3d/calibration';

const at = (base: Vec3, d: Partial<Vec3>): Vec3 => ({
  x: base.x + (d.x ?? 0),
  y: base.y + (d.y ?? 0),
  z: base.z + (d.z ?? 0),
});

/** Point situé à `cm` au-dessus de la plaie, le long de l'axe du membre. */
const alongLimb = (cm: number): Vec3 => {
  const c = tourniquetCalibration;
  const axis = normalize(c.proximalAxis);
  const d = cm * c.unitsPerCm;
  return at(c.woundCenter, { x: axis.x * d, y: axis.y * d, z: axis.z * d });
};

/* ═══════════════════════════════════════════════════════════════
   COHÉRENCE DE LA CALIBRATION
   Ces tests ne valident pas un geste : ils valident les zones
   elles-mêmes. Deux sphères qui se chevauchent rendraient un
   placement correct indécidable, et l'erreur serait invisible.
═══════════════════════════════════════════════════════════════ */
describe('cohérence des zones', () => {
  it('aucune cible d’électrode n’empiète sur une autre', () => {
    for (const a of ELECTRODES) {
      for (const b of ELECTRODES) {
        if (a >= b) continue;
        expect(
          zonesOverlap(scopeCalibration.targets[a], scopeCalibration.targets[b]),
          `${a} et ${b} se chevauchent`
        ).toBe(false);
      }
    }
  });

  it('aucune cible n’empiète sur la zone sternale', () => {
    for (const e of ELECTRODES) {
      expect(
        zonesOverlap(scopeCalibration.targets[e], scopeCalibration.sternum),
        `${e} chevauche le sternum : un placement correct serait rejeté`
      ).toBe(false);
    }
  });

  it('la zone du genou n’empiète pas sur la fenêtre de pose du garrot', () => {
    // La fenêtre correcte commence à 5 cm au-dessus de la plaie ; le genou
    // doit rester en deçà, sinon une pose correcte serait refusée.
    const windowStart = alongLimb(tourniquetCalibration.minDistanceCm);
    expect(insideSphere(windowStart, tourniquetCalibration.kneeZone)).toBe(false);
  });

  /**
   * Sans ce garde-fou, une zone de plaie trop large ré-avalerait la bande
   * « trop bas » sans que rien ne le signale : le statut deviendrait
   * inatteignable et le stagiaire recevrait un message faux.
   */
  it('laisse une bande « trop bas » exploitable entre la plaie et la fenêtre', () => {
    const woundEdgeCm = tourniquetCalibration.woundZone.radius / tourniquetCalibration.unitsPerCm;
    const band = tourniquetCalibration.minDistanceCm - woundEdgeCm;
    expect(band, 'bande « trop bas » trop étroite pour être atteinte').toBeGreaterThanOrEqual(2);
  });

  it('la fenêtre de pose est atteignable hors de la zone de plaie', () => {
    const windowStart = alongLimb(tourniquetCalibration.minDistanceCm);
    expect(insideSphere(windowStart, tourniquetCalibration.woundZone)).toBe(false);
  });
});

/* ═══════════════════════════════════════════════════════════════
   SCOPE 3 BRINS
═══════════════════════════════════════════════════════════════ */
describe('scope 3 brins', () => {
  const t = scopeCalibration.targets;

  it('accepte trois électrodes correctement posées', () => {
    const result = evaluateScopePlacement(
      { RA: t.RA.center, LA: t.LA.center, LL: t.LL.center },
      scopeCalibration
    );
    expect(result.correct).toBe(true);
  });

  it('rejette l’inversion rouge / jaune', () => {
    const result = evaluateScopePlacement(
      { RA: t.LA.center, LA: t.RA.center, LL: t.LL.center },
      scopeCalibration
    );
    expect(result.correct).toBe(false);
    expect(result.electrodes.RA).toEqual({
      status: 'swapped',
      electrode: 'RA',
      detectedTarget: 'LA',
    });
    expect(result.electrodes.LA).toEqual({
      status: 'swapped',
      electrode: 'LA',
      detectedTarget: 'RA',
    });
    // L'électrode non concernée ne doit pas être pénalisée.
    expect(result.electrodes.LL.status).toBe('correct');
  });

  it('rejette une pose en zone sternale', () => {
    const result = evaluateScopePlacement({ RA: scopeCalibration.sternum.center }, scopeCalibration);
    expect(result.electrodes.RA.status).toBe('sternum');
  });

  it('signale une électrode non posée', () => {
    const result = evaluateScopePlacement({ RA: t.RA.center }, scopeCalibration);
    expect(result.electrodes.LA.status).toBe('missing');
    expect(result.electrodes.LL.status).toBe('missing');
    expect(result.correct).toBe(false);
  });

  it('signale une pose hors de toute zone', () => {
    const result = evaluateScopePlacement({ RA: { x: 0, y: 0, z: 3 } }, scopeCalibration);
    expect(result.electrodes.RA.status).toBe('off-target');
  });

  it('accepte une pose en bordure de tolérance', () => {
    const edge = at(t.RA.center, { x: t.RA.radius * 0.98 });
    const result = evaluateScopePlacement({ RA: edge }, scopeCalibration);
    expect(result.electrodes.RA.status).toBe('correct');
  });

  it('refuse une pose juste au-delà de la tolérance', () => {
    const beyond = at(t.RA.center, { x: t.RA.radius * 1.05 });
    const result = evaluateScopePlacement({ RA: beyond }, scopeCalibration);
    expect(result.electrodes.RA.status).not.toBe('correct');
  });

  it('un montage vide n’est jamais correct', () => {
    expect(evaluateScopePlacement({}, scopeCalibration).correct).toBe(false);
  });
});

/* ═══════════════════════════════════════════════════════════════
   GARROT
═══════════════════════════════════════════════════════════════ */
describe('garrot', () => {
  const c = tourniquetCalibration;
  const above = alongLimb;

  it('accepte une pose dans la fenêtre 5–7 cm', () => {
    const result = evaluateTourniquetPlacement(above(6), c);
    expect(result.status).toBe('correct');
    expect(result.distanceAboveWoundCm).toBeCloseTo(6, 5);
  });

  it('rejette une pose sur la plaie', () => {
    expect(evaluateTourniquetPlacement(c.woundCenter, c).status).toBe('on-wound');
  });

  it('rejette une pose sur l’articulation', () => {
    expect(evaluateTourniquetPlacement(c.kneeZone.center, c).status).toBe('on-joint');
  });

  it('rejette une pose trop proche de la plaie', () => {
    expect(evaluateTourniquetPlacement(above(3), c).status).toBe('too-low');
  });

  it('rejette une pose trop haute', () => {
    expect(evaluateTourniquetPlacement(above(12), c).status).toBe('too-high');
  });

  /**
   * Un garrot en aval de la plaie ne comprime rien : l'hémorragie continue.
   * Le confondre avec « trop bas » laisserait croire à un simple réglage,
   * alors que le geste est sans effet.
   */
  it('distingue une pose distale d’une pose trop basse', () => {
    const distal = evaluateTourniquetPlacement(above(-8), c);
    expect(distal.status).toBe('distal');
    expect(distal.distanceAboveWoundCm).toBeLessThan(0);
    expect(evaluateTourniquetPlacement(above(3), c).status).toBe('too-low');
  });

  it('mesure la distance le long de l’axe, en ignorant l’écart latéral', () => {
    // Un point décalé sur le pourtour du membre reste à la même hauteur :
    // décalage perpendiculaire à l'axe (z est quasi orthogonal à un fémur
    // incliné dans le plan frontal).
    const a = normalize(c.proximalAxis);
    const perp = normalize({ x: -a.z * a.x, y: -a.z * a.y, z: 1 - a.z * a.z });
    const lateral = at(above(6), { x: perp.x * 0.04, y: perp.y * 0.04, z: perp.z * 0.04 });
    expect(distanceAboveWoundCm(lateral, c)).toBeCloseTo(6, 5);
  });

  it('normalise un axe non unitaire', () => {
    const a = normalize(c.proximalAxis);
    const scaled = { ...c, proximalAxis: { x: a.x * 7, y: a.y * 7, z: a.z * 7 } };
    expect(distanceAboveWoundCm(above(6), scaled)).toBeCloseTo(6, 5);
  });

  /**
   * Avant le contrôle du membre, seule la distance le long de l'axe était
   * mesurée : la même hauteur sur la cuisse saine était « conforme ».
   */
  it('rejette un garrot posé sur le membre sain', () => {
    const mirrored = { ...above(6), x: -above(6).x };
    const result = evaluateTourniquetPlacement(mirrored, c);
    expect(result.status).toBe('wrong-limb');
  });

  it('rejette un point hors du membre (main pendante)', () => {
    const a = normalize(c.proximalAxis);
    // Vers l'extérieur, dans le plan frontal, à 14 cm de l'axe.
    const out = normalize({ x: a.y, y: -a.x, z: 0 });
    const hand = at(c.limb!.axisPoint, { x: out.x * 0.14 + a.x * 0.06, y: out.y * 0.14 + a.y * 0.06 });
    expect(evaluateTourniquetPlacement(hand, c).status).toBe('wrong-limb');
  });

  it('sans contrôle de membre déclaré, le comportement antérieur est conservé', () => {
    const { limb: _ignored, ...legacy } = c;
    const mirrored = { ...above(6), x: -above(6).x };
    expect(evaluateTourniquetPlacement(mirrored, legacy).status).not.toBe('wrong-limb');
  });

  it('refuse un axe de longueur nulle plutôt que de produire NaN', () => {
    const broken = { ...c, proximalAxis: { x: 0, y: 0, z: 0 } };
    expect(() => distanceAboveWoundCm(above(6), broken)).toThrow(/longueur nulle/);
  });
});

describe('algèbre', () => {
  it('normalize produit un vecteur unitaire', () => {
    const n = normalize({ x: 3, y: 4, z: 0 });
    expect(Math.hypot(n.x, n.y, n.z)).toBeCloseTo(1, 10);
  });
});
