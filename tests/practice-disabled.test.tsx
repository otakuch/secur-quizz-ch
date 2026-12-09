// @vitest-environment jsdom
/**
 * Ateliers pratiques DÉSACTIVÉS dans l'application, mais conservés et testés :
 * leur réactivation (src/config/features.json) ne doit pas exhumer un module
 * cassé entre-temps. Les composants sont rendus directement.
 */
import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import features from '../src/config/features.json';
import { AnatomyNav } from '../src/ui/AnatomyNav';
import { Practice } from '../src/routes/Practice';

beforeAll(() => {
  (globalThis as any).ResizeObserver = class {
    observe() {} unobserve() {} disconnect() {}
  };
});
afterEach(cleanup);

describe('ateliers pratiques (module en réserve)', () => {
  it('sont désactivés dans la configuration livrée', () => {
    expect(features.practice).toBe(false);
  });

  it('se replient sur les repères textuels sans WebGL', async () => {
    const user = userEvent.setup();
    render(<Practice initial={null} onExit={() => {}} />);
    await user.click(screen.getByText('Brancher un scope 3 brins'));
    await waitFor(() => expect(screen.getByText(/Visualisation 3D indisponible/)).toBeDefined());
    expect(screen.getByText(/Sous la clavicule droite/)).toBeDefined();
  });

  it('le mannequin de navigation n’ouvre que des exercices qui existent', async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    render(<AnatomyNav onOpen={onOpen} />);
    expect(screen.getAllByRole('button', { name: /ouvrir l'exercice/ })).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: /Cuisse — ouvrir l'exercice Garrot/ }));
    expect(onOpen).toHaveBeenCalledWith('tourniquet');
  });
});
