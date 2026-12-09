import { describe, it, expect } from 'vitest';
import type { Case, CaseIndexEntry, Level, Question } from '../src/content/schema';
import { createRng, codeToSeed, seedToCode, shuffle } from '../src/engine/rng';
import {
  advance,
  applyLevel,
  hasQuestionsForLevel,
  previousReading,
  scopeRequired,
  scopePersists,
  answerQuestion,
  gradeAnswer,
  pickNextCase,
  presentQuestion,
  startSession,
  summarize,
} from '../src/engine/session';

/* ── Fixtures ─────────────────────────────────────────────────────── */

function makeQuestion(
  id: string,
  domains: string[],
  correctIds: string[],
  levels: Level[] = ['secouriste', 'sante'],
  extra: Partial<Question> = {}
): Question {
  return {
    id,
    text: `Énoncé ${id}`,
    multiSelect: correctIds.length > 1,
    choices: ['A', 'B', 'C'].map((suffix) => ({
      id: `${id}-${suffix}`,
      text: `Proposition ${suffix}`,
      correct: correctIds.includes(`${id}-${suffix}`),
    })),
    feedback: { correct: 'ok', incorrect: 'ko', naca: null },
    domains,
    levels,
    patientRef: null,
    reviewed: true,
    ...extra,
  };
}

const kase: Case = {
  id: 'IAS3-01',
  mode: 'ias3',
  status: 'published',
  title: 'Cas de test',
  difficulty: null,
  location: null,
  briefing: { kind: 'clinical', description: 'Contexte' },
  questions: [
    makeQuestion('Q1', ['abcde'], ['Q1-A']),
    makeQuestion('Q2', ['abcde', 'rcp'], ['Q2-B']),
    makeQuestion('Q3', ['rcp'], ['Q3-A', 'Q3-C']),
  ],
};

const index: CaseIndexEntry[] = [
  { id: 'IAS3-01', mode: 'ias3', status: 'published', title: 'A', questionCount: 3, domains: [] },
  { id: 'IAS3-02', mode: 'ias3', status: 'published', title: 'B', questionCount: 3, domains: [] },
  { id: 'IAS3-03', mode: 'ias3', status: 'published', title: 'C', questionCount: 3, domains: [] },
  { id: 'IAS3-99', mode: 'ias3', status: 'draft', title: 'Brouillon', questionCount: 3, domains: [] },
  { id: 'CAT-01', mode: 'catastrophe', status: 'published', title: 'D', questionCount: 3, domains: [] },
];

/* ── Déterminisme ─────────────────────────────────────────────────── */

describe('graine de session', () => {
  it('produit la même séquence pour une graine identique', () => {
    const a = Array.from({ length: 5 }, createRng(42));
    const b = Array.from({ length: 5 }, createRng(42));
    expect(a).toEqual(b);
  });

  it('fait un aller-retour code ↔ graine sans perte', () => {
    for (const seed of [0, 1, 12345, 999999999, 4294967295]) {
      expect(codeToSeed(seedToCode(seed))).toBe(seed);
    }
  });

  it('rejette un code contenant un caractère ambigu', () => {
    expect(() => codeToSeed('A1BCDEF')).toThrow(/invalide/);
  });

  it('mélange sans muter la source ni perdre d’élément', () => {
    const source = [1, 2, 3, 4, 5];
    const out = shuffle(source, createRng(7));
    expect(source).toEqual([1, 2, 3, 4, 5]);
    expect([...out].sort()).toEqual(source);
  });

  it('présente les propositions dans le même ordre pour deux sessions de même graine', () => {
    const s1 = startSession('ias3', 'IAS3-01', 2024, [], 0);
    const s2 = startSession('ias3', 'IAS3-01', 2024, [], 0);
    expect(presentQuestion(s1, kase).choices.map((c) => c.id)).toEqual(
      presentQuestion(s2, kase).choices.map((c) => c.id)
    );
  });
});

/* ── Rotation des cas ─────────────────────────────────────────────── */

describe('sélection du cas', () => {
  it('exclut les cas en brouillon et les autres modes', () => {
    const rng = createRng(1);
    for (let i = 0; i < 30; i++) {
      const picked = pickNextCase(index, 'ias3', [], rng);
      expect(picked.status).toBe('published');
      expect(picked.mode).toBe('ias3');
    }
  });

  it('épuise tous les cas avant d’en répéter un', () => {
    const rng = createRng(99);
    const history: string[] = [];
    for (let i = 0; i < 3; i++) history.push(pickNextCase(index, 'ias3', history, rng).id);
    expect(new Set(history).size).toBe(3);
  });

  it('n’enchaîne pas deux fois le même cas au changement de cycle', () => {
    const rng = createRng(5);
    const history = ['IAS3-01', 'IAS3-02', 'IAS3-03'];
    expect(pickNextCase(index, 'ias3', history, rng).id).not.toBe('IAS3-03');
  });

  it('lève une erreur explicite si aucun cas publié', () => {
    expect(() => pickNextCase([], 'ias3', [], createRng(1))).toThrow(/Aucun cas publié/);
  });
});

/* ── Niveaux de pratique ──────────────────────────────────────────── */

describe('niveau de pratique', () => {
  const mixed: Case = {
    ...kase,
    questions: [
      makeQuestion('L1', ['abcde'], ['L1-A']),
      makeQuestion('L2', ['abcde'], ['L2-A'], ['sante']),
      makeQuestion('L3', ['rcp'], ['L3-A']),
    ],
  };

  it('masque au secouriste les questions exigeant un acte médical délégué', () => {
    const filtered = applyLevel(mixed, 'secouriste');
    expect(filtered.questions.map((q) => q.id)).toEqual(['L1', 'L3']);
  });

  it('donne au professionnel de santé l’intégralité du corpus', () => {
    expect(applyLevel(mixed, 'sante').questions).toHaveLength(3);
  });

  it('ne perd jamais les autres champs du cas', () => {
    const filtered = applyLevel(mixed, 'secouriste');
    expect(filtered.id).toBe(mixed.id);
    expect(filtered.briefing).toEqual(mixed.briefing);
  });

  it('détecte un cas sans question au niveau demandé', () => {
    const santeOnly: Case = {
      ...kase,
      questions: [makeQuestion('S1', ['abcde'], ['S1-A'], ['sante'])],
    };
    expect(hasQuestionsForLevel(santeOnly, 'secouriste')).toBe(false);
    expect(hasQuestionsForLevel(santeOnly, 'sante')).toBe(true);
  });

  it('renumérote correctement la progression après filtrage', () => {
    const filtered = applyLevel(mixed, 'secouriste');
    const state = startSession('ias3', filtered.id, 1, [], 0);
    expect(presentQuestion(state, filtered).total).toBe(2);
  });
});

/* ── Poste médical avancé ─────────────────────────────────────────── */

describe('poste médical avancé', () => {
  const vitals = { hr: 144, spo2: 88, rr: 32, gcs: 11, ecg: 'sinusal_tachy' as const };
  const better = { hr: 88, spo2: 96, rr: 20, gcs: 15, ecg: 'sinusal' as const };

  const pmaCase: Case = {
    ...kase,
    // Le mode compte : en catastrophe chaque question amène un patient
    // distinct, contrairement à l'intervention individuelle.
    mode: 'catastrophe',
    briefing: {
      kind: 'incident',
      time: 'T0+20',
      weather: 'Sec',
      incident: 'Test',
      estimatedVictims: '10',
      description: 'Test',
    },
    questions: [
      makeQuestion('P1', ['triage'], ['P1-A'], undefined, {
        phase: 'pma',
        vitals,
        patientRef: 'A',
      }),
      makeQuestion('P2', ['triage'], ['P2-A'], undefined, {
        phase: 'pma',
        vitals: { ...vitals, hr: 120 },
        patientRef: 'B',
      }),
      // Réévaluation du patient A, après le passage du patient B.
      makeQuestion('P3', ['triage'], ['P3-A'], undefined, {
        phase: 'pma',
        vitals: better,
        patientRef: 'A',
      }),
      makeQuestion('P4', ['organisation'], ['P4-A'], undefined, { phase: 'pma' }),
    ],
  };

  it('exige le relevé des constantes au PMA', () => {
    expect(scopeRequired(pmaCase.questions[0])).toBe(true);
  });

  it('n’exige rien sur une question d’organisation sans patient', () => {
    expect(scopeRequired(pmaCase.questions[3])).toBe(false);
  });

  it('reste facultatif et branché en intervention individuelle', () => {
    expect(scopePersists(kase)).toBe(true);
    expect(scopePersists(pmaCase)).toBe(false);
  });

  it('laisse le scope facultatif hors PMA', () => {
    const ias3 = makeQuestion('X', [], ['X-A'], undefined, { vitals });
    expect(scopeRequired(ias3)).toBe(false);
  });

  it('retrouve le relevé précédent du même patient malgré un patient intercalé', () => {
    expect(previousReading(pmaCase, 2)).toEqual(vitals);
  });

  it('ne compare pas deux patients différents', () => {
    expect(previousReading(pmaCase, 1)).toBeNull();
  });

  it('ne compare rien au premier passage du patient', () => {
    expect(previousReading(pmaCase, 0)).toBeNull();
  });

  it('ne rapproche jamais des patients non identifiés', () => {
    const anon: Case = {
      ...pmaCase,
      questions: [
        makeQuestion('A1', [], ['A1-A'], undefined, { phase: 'pma', vitals }),
        makeQuestion('A2', [], ['A2-A'], undefined, { phase: 'pma', vitals: better }),
      ],
    };
    expect(previousReading(anon, 1)).toBeNull();
  });
});

/* ── Surveillance en intervention individuelle ────────────────────── */

describe('scope en intervention individuelle', () => {
  const evolving: Case = {
    ...kase,
    questions: [
      makeQuestion('E1', ['abcde'], ['E1-A'], undefined, {
        vitals: { hr: 98, spo2: 93, rr: 22, gcs: 15, ecg: 'sinusal_tachy' },
      }),
      // Question de doctrine, sans patient au scope.
      makeQuestion('E2', ['ethique'], ['E2-A']),
      makeQuestion('E3', ['abcde'], ['E3-A'], undefined, {
        vitals: { hr: 48, spo2: 91, rr: 18, gcs: 14, ecg: 'sinusal_brady' },
      }),
    ],
  };

  it('compare au relevé précédent sans identifiant patient explicite', () => {
    // Toutes les questions portent sur le même patient : la comparaison
    // fonctionne même si `patientRef` est absent.
    expect(previousReading(evolving, 2)?.hr).toBe(98);
  });

  it('franchit une question sans patient pour retrouver le relevé antérieur', () => {
    expect(previousReading(evolving, 2)).not.toBeNull();
  });

  it('ne compare rien au premier relevé du cas', () => {
    expect(previousReading(evolving, 0)).toBeNull();
  });

  it('n’exige jamais le relevé en intervention individuelle', () => {
    expect(evolving.questions.some(scopeRequired)).toBe(false);
  });
});

/* ── Correction ───────────────────────────────────────────────────── */

describe('correction', () => {
  it('valide une réponse unique juste', () => {
    expect(gradeAnswer(kase.questions[0], ['Q1-A'])).toBe(true);
  });

  it('rejette une réponse unique fausse', () => {
    expect(gradeAnswer(kase.questions[0], ['Q1-B'])).toBe(false);
  });

  it('exige l’ensemble exact en réponse multiple', () => {
    const q = kase.questions[2];
    expect(gradeAnswer(q, ['Q3-A', 'Q3-C'])).toBe(true);
    expect(gradeAnswer(q, ['Q3-C', 'Q3-A'])).toBe(true); // ordre indifférent
    expect(gradeAnswer(q, ['Q3-A'])).toBe(false); // incomplet
    expect(gradeAnswer(q, ['Q3-A', 'Q3-B', 'Q3-C'])).toBe(false); // pollué
  });

  it('rejette une absence de réponse', () => {
    expect(gradeAnswer(kase.questions[0], [])).toBe(false);
  });
});

/* ── Cycle complet ────────────────────────────────────────────────── */

describe('session complète', () => {
  it('progresse puis se termine à la dernière question', () => {
    let state = startSession('ias3', 'IAS3-01', 1, [], 0);
    for (let i = 0; i < kase.questions.length; i++) {
      const presented = presentQuestion(state, kase);
      state = answerQuestion(state, presented, ['Q1-A'], 1000);
      state = advance(state, kase.questions.length, 5000);
    }
    expect(state.finishedAt).toBe(5000);
    expect(state.answers).toHaveLength(3);
  });

  it('reste sérialisable pour la reprise de session', () => {
    let state = startSession('ias3', 'IAS3-01', 1, [], 0);
    state = answerQuestion(state, presentQuestion(state, kase), ['Q1-A'], 800);
    expect(JSON.parse(JSON.stringify(state))).toEqual(state);
  });
});

/* ── Analyse pédagogique ──────────────────────────────────────────── */

describe('analyse de fin de session', () => {
  it('agrège la maîtrise par domaine tagué', () => {
    let state = startSession('ias3', 'IAS3-01', 1, [], 0);
    // Q1 juste (abcde), Q2 fausse (abcde + rcp), Q3 fausse (rcp)
    state = answerQuestion(state, presentQuestion(state, kase), ['Q1-A'], 100);
    state = advance(state, 3, 0);
    state = answerQuestion(state, presentQuestion(state, kase), ['Q2-A'], 100);
    state = advance(state, 3, 0);
    state = answerQuestion(state, presentQuestion(state, kase), ['Q3-A'], 100);
    state = advance(state, 3, 3000);

    const summary = summarize(state);
    expect(summary.score).toBe(1);
    expect(summary.total).toBe(3);

    const abcde = summary.domains.find((d) => d.domain === 'abcde')!;
    expect(abcde).toMatchObject({ attempted: 2, correct: 1, mastery: 0.5 });

    const rcp = summary.domains.find((d) => d.domain === 'rcp')!;
    expect(rcp.mastery).toBe(0);
  });

  it('ne signale jamais un domaine non travaillé — régression du legacy', () => {
    // Le moteur legacy cherchait des mots-clés dans le texte des erreurs et
    // pouvait conseiller de réviser un protocole jamais abordé.
    let state = startSession('ias3', 'IAS3-01', 1, [], 0);
    state = answerQuestion(state, presentQuestion(state, kase), ['Q1-B'], 100);
    state = advance(state, 3, 1000);

    const summary = summarize(state);
    expect(summary.domains.map((d) => d.domain)).toEqual(['abcde']);
    expect(summary.domains.some((d) => d.domain === 'rcp')).toBe(false);
  });

  it('n’alerte pas sur un domaine vu une seule fois (échantillon insuffisant)', () => {
    let state = startSession('ias3', 'IAS3-01', 1, [], 0);
    state = answerQuestion(state, presentQuestion(state, kase), ['Q1-B'], 100);
    state = advance(state, 3, 1000);
    expect(summarize(state).weakDomains).toHaveLength(0);
  });

  it('gère une session vide sans division par zéro', () => {
    const summary = summarize(startSession('ias3', 'IAS3-01', 1, [], 0), 1000);
    expect(summary.ratio).toBe(0);
    expect(summary.domains).toEqual([]);
  });
});
