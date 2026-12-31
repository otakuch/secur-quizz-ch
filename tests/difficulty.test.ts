import { describe, it, expect } from 'vitest';
import { timeLimitSec, showsOptionalMonitor } from '../src/engine/difficulty';
import { answerQuestion, startSession, summarize, type PresentedQuestion } from '../src/engine/session';
import type { Question } from '../src/content/schema';

const q = (text: string, choices: string[], multiSelect = false) =>
  ({
    id: 'Q1',
    text,
    multiSelect,
    choices: choices.map((t, i) => ({ id: `C${i}`, text: t, correct: i === 0 })),
    feedback: { correct: 'ok', incorrect: 'non', naca: null },
    domains: ['triage'],
    patientRef: null,
    levels: ['secouriste', 'sante'],
    reviewed: false,
  }) as Question;

const typical = q('x'.repeat(150), ['a'.repeat(80), 'b'.repeat(80), 'c'.repeat(80)]);

describe('niveaux de difficulté', () => {
  it('Découverte : pas de chronomètre', () => {
    expect(timeLimitSec(typical, 'decouverte')).toBeNull();
  });

  it('Confirmé : temps de lecture plus décision, borné entre 30 et 90 s', () => {
    expect(timeLimitSec(typical, 'confirme')).toBe(Math.round(15 + 390 / 12));
    expect(timeLimitSec(q('Court ?', ['a', 'b']), 'confirme')).toBe(30);
    expect(timeLimitSec(q('x'.repeat(2000), ['a']), 'confirme')).toBe(90);
  });

  it('Expert : 60 % du temps Confirmé, borné entre 20 et 60 s', () => {
    const c = timeLimitSec(typical, 'confirme')!;
    expect(timeLimitSec(typical, 'expert')).toBe(Math.round(c * 0.6));
    expect(timeLimitSec(q('Court ?', ['a', 'b']), 'expert')).toBe(20);
  });

  it("l'évaluation exigée au PMA et les réponses multiples donnent du temps en plus", () => {
    const base = timeLimitSec(typical, 'confirme')!;
    expect(timeLimitSec(typical, 'confirme', { mustAssess: true })).toBe(base + 10);
    const multi = q(typical.text, typical.choices.map((c) => c.text), true);
    expect(timeLimitSec(multi, 'confirme')).toBe(base + 15);
  });

  it('Expert retire le moniteur d’aide facultatif, pas les autres niveaux', () => {
    expect(showsOptionalMonitor('decouverte')).toBe(true);
    expect(showsOptionalMonitor('confirme')).toBe(true);
    expect(showsOptionalMonitor('expert')).toBe(false);
  });

  it('temps écoulé : question comptée non réussie, même si une réponse juste était cochée', () => {
    const state = startSession('ias3', 'IAS3-01', 1, [], 0, 'expert');
    expect(state.difficulty).toBe('expert');
    const presented: PresentedQuestion = { question: typical, choices: typical.choices, position: 1, total: 1, isLast: true };
    const next = answerQuestion(state, presented, ['C0'], 20_000, { timedOut: true });
    expect(next.answers[0]).toMatchObject({ correct: false, timedOut: true, selectedChoiceIds: [] });
    expect(summarize(next).missedQuestionIds).toEqual(['Q1']);
  });
});
