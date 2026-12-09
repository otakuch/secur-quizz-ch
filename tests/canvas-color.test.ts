// @vitest-environment jsdom
import { describe, it, expect, beforeAll } from 'vitest';
import { canvasColor } from '../src/components/canvasColor';

beforeAll(() => {
  document.documentElement.style.setProperty('--scope-ecg', '#4ade80');
});

describe('couleurs du canvas', () => {
  // Régression : le canvas ignore silencieusement `strokeStyle = 'var(--x)'`
  // et garde le noir par défaut. Les tracés du scope étaient invisibles.
  it('résout une variable CSS déclarée', () => {
    expect(canvasColor('var(--scope-ecg)')).toBe('#4ade80');
  });

  it('laisse passer les couleurs littérales', () => {
    expect(canvasColor('#4ade80')).toBe('#4ade80');
    expect(canvasColor('rgb(74, 222, 128)')).toBe('rgb(74, 222, 128)');
  });

  it('utilise le repli quand la variable est absente', () => {
    expect(canvasColor('var(--scope-pleth)')).toBe('#38bdf8');
  });

  it('respecte un repli déclaré dans la valeur', () => {
    expect(canvasColor('var(--inexistante, #ff00ff)')).toBe('#ff00ff');
  });

  it('ne renvoie JAMAIS une chaîne var() au canvas', () => {
    for (const v of ['var(--scope-ecg)', 'var(--scope-bg)', 'var(--totalement-inconnue)']) {
      expect(canvasColor(v)).not.toContain('var(');
    }
  });
});
