import { describe, it, expect } from 'vitest';
import type { Case, Question } from '../src/content/schema';
import {
  buildDeck,
  currentCardId,
  deckDomains,
  deckProgress,
  gradeCard,
  initDeck,
  isComplete,
} from '../src/engine/flashcards';

function q(id: string, extra: Partial<Question> = {}): Question {
  return {
    id,
    text: `Énoncé ${id}`,
    multiSelect: false,
    choices: [
      { id: `${id}-A`, text: 'Bonne conduite', correct: true },
      { id: `${id}-B`, text: 'Mauvaise', correct: false },
    ],
    feedback: { correct: 'Justification', incorrect: 'Non', naca: null },
    domains: ['triage'],
    patientRef: null,
    levels: ['secouriste', 'sante'],
    reviewed: true,
    ...extra,
  };
}

const base: Omit<Case, 'questions'> = {
  id: 'IAS3-01',
  mode: 'ias3',
  status: 'published',
  title: 'Cas test',
  difficulty: null,
  location: null,
  briefing: { kind: 'clinical', description: 'ctx' },
};

const cases: Case[] = [
  { ...base, questions: [q('Q1'), q('Q2', { levels: ['sante'] }), q('Q3', { domains: ['rcp'] })] },
  {
    ...base,
    id: 'CAT-01',
    mode: 'catastrophe',
    briefing: {
      kind: 'incident',
      time: '10h',
      weather: 'clair',
      incident: 'x',
      estimatedVictims: '5',
      description: 'd',
    },
    questions: [q('C1')],
  },
  { ...base, id: 'IAS3-A-R', status: 'draft', questions: [q('D1')] },
];

describe('constitution du paquet', () => {
  it('respecte le niveau choisi', () => {
    expect(buildDeck(cases, { level: 'secouriste' }).map((c) => c.id)).toEqual(['Q1', 'Q3', 'C1']);
    expect(buildDeck(cases, { level: 'sante' })).toHaveLength(4);
  });

  it('exclut le contenu non relu par défaut', () => {
    expect(buildDeck(cases, { level: 'sante' }).some((c) => c.id === 'D1')).toBe(false);
    expect(buildDeck(cases, { level: 'sante', includeDrafts: true }).some((c) => c.id === 'D1')).toBe(true);
  });

  it('filtre par mode', () => {
    expect(buildDeck(cases, { level: 'sante', mode: 'catastrophe' }).map((c) => c.id)).toEqual(['C1']);
  });

  it('filtre par domaine', () => {
    expect(buildDeck(cases, { level: 'sante', domain: 'rcp' }).map((c) => c.id)).toEqual(['Q3']);
  });

  it('restitue la conduite attendue, pas les distracteurs', () => {
    const card = buildDeck(cases, { level: 'sante' })[0];
    expect(card.answer).toEqual(['Bonne conduite']);
    expect(JSON.stringify(card)).not.toContain('Mauvaise');
  });

  it('énumère les domaines réellement présents', () => {
    expect(deckDomains(buildDeck(cases, { level: 'sante' }))).toEqual(['rcp', 'triage']);
  });
});

describe('progression dans le paquet', () => {
  const cards = buildDeck(cases, { level: 'sante' });
  const order = cards.map((c) => c.id);

  it('retire une carte acquise', () => {
    let deck = initDeck(cards, order);
    deck = gradeCard(deck, 'Q1', 'acquis');
    expect(deck.queue).not.toContain('Q1');
    expect(deck.learned).toContain('Q1');
  });

  it('réinsère une carte à revoir plus loin, jamais immédiatement', () => {
    let deck = initDeck(cards, order);
    deck = gradeCard(deck, 'Q1', 'a-revoir');
    expect(deck.queue).toContain('Q1');
    expect(currentCardId(deck)).not.toBe('Q1');
  });

  it('ne perd pas une carte à revoir en fin de file', () => {
    let deck = initDeck(cards, ['Q1']);
    deck = gradeCard(deck, 'Q1', 'a-revoir');
    expect(deck.queue).toEqual(['Q1']);
    expect(isComplete(deck)).toBe(false);
  });

  it('se termine quand tout est acquis', () => {
    let deck = initDeck(cards, order);
    for (const id of order) deck = gradeCard(deck, id, 'acquis');
    expect(isComplete(deck)).toBe(true);
    expect(deckProgress(deck, order.length).learned).toBe(order.length);
  });

  it('compte les cartes ayant demandé plusieurs passages', () => {
    let deck = initDeck(cards, order);
    deck = gradeCard(deck, 'Q1', 'a-revoir');
    deck = gradeCard(deck, 'Q1', 'acquis');
    deck = gradeCard(deck, 'Q2', 'acquis');
    expect(deckProgress(deck, order.length).struggled).toBe(1);
  });

  it('ignore un identifiant absent du paquet', () => {
    const deck = initDeck(cards, [...order, 'INEXISTANT']);
    expect(deck.queue).not.toContain('INEXISTANT');
  });
});
