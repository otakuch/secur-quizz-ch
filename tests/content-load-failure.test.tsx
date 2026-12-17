// @vitest-environment jsdom
/**
 * Un scénario introuvable ne doit plus bloquer le mode révision.
 *
 * Constaté en ligne : une page ouverte avant une mise en ligne demandait des
 * fichiers que le serveur ne publiait plus, et l'écran restait figé sur
 * « Chargement du corpus… », sans message ni issue.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, act } from '@testing-library/react';
import { readFileSync } from 'node:fs';

vi.mock('../src/content/loader', async (orig) => {
  const real = await orig<typeof import('../src/content/loader')>();
  return {
    ...real,
    loadCase: vi.fn(async (_mode: string, id: string) => {
      throw new real.ContentLoadError(id, new TypeError('Failed to fetch dynamically imported module'));
    }),
  };
});

import { loadCase } from '../src/content/loader';
import { Flashcards } from '../src/routes/Flashcards';

afterEach(cleanup);

describe('échec de chargement du contenu', () => {
  it('le mode révision affiche une erreur et propose de recharger', async () => {
    render(<Flashcards level="secouriste" onExit={() => {}} />);
    expect((await screen.findByRole('alert')).textContent).toMatch(/n'ont pas pu être chargées/);
    expect(screen.getByRole('button', { name: 'Recharger la page' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Retour' })).toBeTruthy();
    expect(screen.queryByText(/Chargement du corpus/)).toBeNull();
  });

  it('un chargement sans réponse expire au lieu de bloquer la révision', async () => {
    vi.useFakeTimers();
    const mockedLoad = vi.mocked(loadCase);
    const original = mockedLoad.getMockImplementation()!;
    mockedLoad.mockImplementation(() => new Promise(() => {}));
    try {
      render(<Flashcards level="secouriste" onExit={() => {}} />);
      expect(screen.getByRole('status').textContent).toMatch(/Chargement du corpus/);
      expect(screen.getByRole('button', { name: 'Retour' })).toBeTruthy();
      await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
      expect(screen.getByRole('alert').textContent).toMatch(/trop de temps/);
      expect(screen.queryByRole('status')).toBeNull();
      expect(screen.getByRole('button', { name: 'Recharger la page' })).toBeTruthy();
    } finally {
      mockedLoad.mockImplementation(original);
      vi.useRealTimers();
    }
  });

  it("le service worker est enregistré par l'application, qui se recharge après une mise à jour", () => {
    const config = readFileSync('vite.config.ts', 'utf8');
    const main = readFileSync('src/main.tsx', 'utf8');
    // Le script injecté par défaut ne recharge jamais la page.
    expect(config).toMatch(/injectRegister:\s*false/);
    expect(config).toMatch(/registerType:\s*'autoUpdate'/);
    expect(config).toMatch(/clientsClaim:\s*true/);
    expect(main).toMatch(/from 'virtual:pwa-register'/);
    expect(main).toMatch(/registerSW\(\{\s*immediate: true/);
  });
});
