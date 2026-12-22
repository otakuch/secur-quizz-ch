// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { caseIndex, loadCase } from '../src/content/loader';
import { buildDeck } from '../src/engine/flashcards';
import { Flashcards } from '../src/routes/Flashcards';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('corpus de révision embarqué', () => {
  it('charge chaque scénario publié et conserve les deux niveaux et modes sans fetch', async () => {
    const fetch = vi.fn(() => Promise.reject(new Error('Hors ligne')));
    vi.stubGlobal('fetch', fetch);
    const index = caseIndex.filter((entry) => entry.status === 'published');
    expect(index.length).toBeGreaterThan(0);
    const cases = await Promise.all(index.map((entry) => loadCase(entry.mode, entry.id)));
    expect(cases.map((kase) => kase.id)).toEqual(index.map((entry) => entry.id));
    for (const level of ['secouriste', 'sante'] as const) {
      for (const mode of ['ias3', 'catastrophe'] as const) {
        const cards = buildDeck(cases, { level, mode });
        expect(cards.length).toBeGreaterThan(0);
        const expected = index.filter((entry) => entry.mode === mode)
          .reduce((sum, entry) => sum + (entry.levelCounts?.[level] ?? entry.questionCount), 0);
        expect(cards.length).toBe(expected);
      }
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each(['secouriste', 'sante'] as const)('ouvre et retourne une carte au niveau %s sans réseau', async (level) => {
    const fetch = vi.fn(() => Promise.reject(new Error('Hors ligne')));
    vi.stubGlobal('fetch', fetch);
    const user = userEvent.setup();
    render(<Flashcards level={level} onExit={() => {}} />);
    await user.click(await screen.findByRole('button', { name: /Tous les thèmes, mélangés/ }));
    await user.click(screen.getByRole('button', { name: 'Commencer' }));
    await user.click(screen.getByRole('button', { name: /Retourner la carte/ }));
    expect(screen.getByRole('button', { name: /Acquis/ })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /Acquis/ }));
    expect(screen.getByRole('button', { name: /Retourner la carte/ })).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });
});
