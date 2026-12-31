/**
 * NIVEAU SECOURISTE IAS 3 — le corpus servi respecte-t-il le champ de compétence ?
 *
 * Référence : Règlement IAS niveau 3 (oxygène sur délégation, aucun
 * médicament de son propre chef, pas de voie veineuse ni de lecture d'ECG).
 * L'audit lui-même vit dans `scripts/audit-levels.mjs`, exécuté aussi par
 * `npm run ci` ; ces tests verrouillent en plus la mécanique des variantes.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error — module ESM de script, sans déclaration de types
import { auditCase } from '../scripts/audit-levels.mjs';

type Q = { id: string; text: string; levels: string[]; choices: { text: string; correct: boolean }[] };
type C = { id: string; status: string; questions: Q[] };

const DIR = 'content';
const index: { id: string; mode: string }[] = JSON.parse(fs.readFileSync(path.join(DIR, 'index.json'), 'utf8'));
const cases: C[] = index.map((e) => JSON.parse(fs.readFileSync(path.join(DIR, e.mode, `${e.id}.json`), 'utf8')));
const published = cases.filter((c) => c.status === 'published');
const spec = JSON.parse(fs.readFileSync(path.join(DIR, 'adaptations/niveaux.json'), 'utf8'));
const byId = new Map(cases.flatMap((c) => c.questions.map((q) => [q.id, { c, q }] as const)));

describe('champ de compétence IAS 3', () => {
  it('aucune question servie aux secouristes n’attend un geste hors champ', () => {
    const findings = published.flatMap((c) => auditCase(c));
    expect(findings.map((f: { id: string; term: string }) => `${f.id} (${f.term})`)).toEqual([]);
  });

  it('l’audit détecte bien un geste hors champ (contrôle du détecteur)', () => {
    const probe: C = {
      id: 'X',
      status: 'published',
      questions: [
        {
          id: 'X-Q1',
          text: 'Patient en choc.',
          levels: ['secouriste'],
          choices: [
            { text: 'Poser une VVP et remplir', correct: true },
            { text: 'Attendre', correct: false },
          ],
        },
      ],
    };
    expect(auditCase(probe)).not.toHaveLength(0);
    // …mais tolère une réponse qui cite l'acte pour en marquer la limite.
    probe.questions[0].choices[0].text = 'Ne pas donner d’aspirine sans ordre médical';
    expect(auditCase(probe)).toHaveLength(0);
  });

  it('chaque cas publié reste jouable aux deux niveaux (au moins 3 questions)', () => {
    for (const c of published) {
      for (const level of ['secouriste', 'sante']) {
        const n = c.questions.filter((q) => q.levels.includes(level)).length;
        expect(n, `${c.id} : ${n} question(s) au niveau ${level}`).toBeGreaterThanOrEqual(3);
      }
    }
  });
});

describe('variantes secouriste', () => {
  const originals: string[] = (spec.variants as { of: string }[]).map((v) => v.of);
  it.each(originals)('%s : original réservé santé, variante juste après', (of: string) => {
    const { c, q } = byId.get(of)!;
    const variant = byId.get(`${of}-S`);
    expect(variant, 'variante absente du contenu : relancer npm run content:adapt').toBeDefined();
    expect(q.levels).toEqual(['sante']);
    expect(variant!.q.levels).toEqual(['secouriste']);
    // Même rang dans le déroulé du cas : un secouriste voit la variante
    // exactement là où le professionnel voit l'original.
    const ids = c.questions.map((x) => x.id);
    expect(ids.indexOf(`${of}-S`)).toBe(ids.indexOf(of) + 1);
  });

  it('aucune variante ne rend la bonne réponse repérable à sa longueur', () => {
    const biased = spec.variants
      .map((v: { of: string }) => byId.get(`${v.of}-S`)!.q)
      .filter((q: Q) => q.choices.filter((ch) => ch.correct).length === 1)
      .filter((q: Q) => {
        const good = q.choices.find((ch) => ch.correct)!.text.length;
        return good > Math.max(...q.choices.filter((ch) => !ch.correct).map((ch) => ch.text.length));
      })
      .map((q: Q) => q.id);
    expect(biased).toEqual([]);
  });

  it('le comptage par niveau de l’index ne compte pas deux fois une question adaptée', () => {
    for (const e of JSON.parse(fs.readFileSync(path.join(DIR, 'index.json'), 'utf8'))) {
      const c = cases.find((k) => k.id === e.id)!;
      expect(e.levelCounts.secouriste).toBe(c.questions.filter((q) => q.levels.includes('secouriste')).length);
      expect(e.levelCounts.sante).toBe(c.questions.filter((q) => q.levels.includes('sante')).length);
    }
  });
});

describe('médecine de catastrophe', () => {
  it('chaque cas publié compte 20 questions, à chaque niveau', () => {
    for (const c of published.filter((k) => k.id.startsWith('CAT-'))) {
      for (const level of ['secouriste', 'sante']) {
        expect(c.questions.filter((q) => q.levels.includes(level)).length, `${c.id} ${level}`).toBe(20);
      }
    }
  });

  it('les questions ajoutées restent dans le déroulé : aucune phase « 1er arrivé » après le PMA', () => {
    for (const c of published.filter((k) => k.id.startsWith('CAT-'))) {
      const phases = (c.questions as (Q & { phase?: string })[]).map((q) => q.phase);
      const firstPma = phases.indexOf('pma');
      if (firstPma < 0) continue;
      const late = c.questions.filter((_q, i) => i > firstPma && phases[i] === 'ambulance').map((q) => q.id);
      // Seule exception héritée du legacy : CAT-02-Q12 (retour sur le terrain).
      expect(late.filter((id) => id !== 'CAT-02-Q12'), c.id).toEqual([]);
    }
  });

  it('chaque cas réévalue au PMA un patient déjà vu, à chaque niveau, pour afficher la tendance', () => {
    type V = Q & { patientRef?: string | null; vitals?: unknown; phase?: string };
    for (const c of published.filter((k) => k.id.startsWith('CAT-'))) {
      for (const level of ['secouriste', 'sante']) {
        const seen = new Map<string, number>();
        for (const q of c.questions as V[]) {
          if (!q.levels.includes(level) || !q.patientRef || !q.vitals) continue;
          seen.set(q.patientRef, (seen.get(q.patientRef) ?? 0) + 1);
        }
        const reassessed = [...seen.values()].some((n) => n >= 2);
        expect(reassessed, `${c.id} ${level} : aucune réévaluation d'un même patient avec constantes`).toBe(true);
      }
    }
  });
});
