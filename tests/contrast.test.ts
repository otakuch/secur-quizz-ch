import { describe, it, expect } from 'vitest';
import fs from 'node:fs';

/**
 * Les libellés du scope (FC, SpO₂, PNI…) sont affichés en corps 9-11 px sur
 * un fond quasi noir. Ils étaient tombés à 4,2:1 — sous le seuil WCAG AA —
 * et devenaient illisibles. Ce test verrouille le niveau de contraste des
 * couleurs de texte de l'instrument.
 */

const tokens = fs.readFileSync('src/styles/tokens.css', 'utf8');

function tokenValue(name: string): string {
  const match = tokens.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!match) throw new Error(`Jeton introuvable : ${name}`);
  return match[1];
}

const channel = (v: number) => {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
};

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)];
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

describe('lisibilité de l’interface', () => {
  const paper = tokenValue('--paper');
  const card = tokenValue('--card');

  it.each([
    ['--ink', '--paper'],
    ['--ink-soft', '--paper'],
    ['--ink-faint', '--paper'],
  ])('le texte %s reste lisible sur %s', (fg) => {
    expect(contrast(tokenValue(fg), paper)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['--triage-red', '--triage-green', '--param-blue', '--signal-text'])(
    'la couleur fonctionnelle %s est utilisable en texte',
    (token) => {
      expect(contrast(tokenValue(token), card)).toBeGreaterThanOrEqual(4.5);
    }
  );

  it('l’orange sécurité reste conforme pour les aplats et bordures', () => {
    // « Signal » est désormais le corail d'action du pack (#b9402d) :
    // conforme en aplat (3:1) comme en texte (4,5:1).
    expect(contrast(tokenValue('--signal'), card)).toBeGreaterThanOrEqual(3);
  });
});

describe('lisibilité du moniteur', () => {
  const bg = tokenValue('--scope-bg');

  it('le texte principal dépasse largement le seuil AA', () => {
    expect(contrast(tokenValue('--scope-text'), bg)).toBeGreaterThanOrEqual(7);
  });

  it('le texte secondaire respecte le seuil AA', () => {
    expect(contrast(tokenValue('--scope-muted'), bg)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['--scope-ecg', '--scope-pleth', '--scope-bp', '--scope-rr'])(
    'la couleur de canal %s reste lisible sur le fond du scope',
    (token) => {
      expect(contrast(tokenValue(token), bg)).toBeGreaterThanOrEqual(4.5);
    }
  );
});

/**
 * PALETTE DU PACK GRAPHIQUE (SECUR Clinical Design System)
 *
 * Mesurée sur les combinaisons réellement employées dans clinical.css et
 * flashcards.css. Trois couleurs du pack ne portent PAS de texte : le
 * corail clair #eb7057 en fond de texte blanc (3,0:1), le bleu clair
 * #5e9fab (2,9:1) et l'ambre #f4cd75 (1,5:1 avec du blanc). Les tests
 * négatifs ci-dessous documentent ces limites : si quelqu'un « corrige »
 * la palette, il saura pourquoi ces variantes existent.
 */
describe('palette du pack — combinaisons employées', () => {
  const v = tokenValue;
  const WHITE = '#ffffff';

  it.each([
    ['--sq-text', '--sq-bg'],
    ['--sq-text', '--sq-surface'],
    ['--sq-text-secondary', '--sq-bg'],
    ['--sq-text-secondary', '--sq-surface'],
    ['--sq-secondary-action', '--sq-surface'],
    ['--sq-success', '--sq-surface'],
    ['--sq-danger', '--sq-surface'],
    ['--sq-primary-action', '--sq-surface'],
    ['--sq-primary-action', '--sq-primary-soft'],
    ['--sq-alert-info-text', '--sq-alert-info-bg'],
    ['--sq-alert-error-text', '--sq-primary-soft'],
    ['--ink-faint', '--surface-technical'],
  ])('texte %s sur %s ≥ 4,5:1', (fg, bg) => {
    expect(contrast(v(fg), v(bg))).toBeGreaterThanOrEqual(4.5);
  });

  it('texte blanc sur le corail d’action (boutons principaux)', () => {
    expect(contrast(WHITE, v('--sq-primary-action'))).toBeGreaterThanOrEqual(4.5);
  });

  it('onglet actif : texte graphite sur corail clair', () => {
    expect(contrast(v('--sq-text'), v('--sq-primary'))).toBeGreaterThanOrEqual(4.5);
  });

  it('étiquette PMA : texte graphite sur aplat jaune de triage', () => {
    expect(contrast(v('--sq-text'), v('--triage-yellow'))).toBeGreaterThanOrEqual(4.5);
  });

  it('pastille d’électrode LA : texte graphite sur jaune IEC', () => {
    expect(contrast(v('--sq-text'), v('--sq-iec-la'))).toBeGreaterThanOrEqual(4.5);
  });

  it('contours de champs et contrôles ≥ 3:1 (WCAG 1.4.11)', () => {
    expect(contrast(v('--sq-border-strong'), v('--sq-surface'))).toBeGreaterThanOrEqual(3);
    expect(contrast(v('--sq-border-strong'), v('--sq-bg'))).toBeGreaterThanOrEqual(3);
  });

  describe('limites documentées : ces couleurs ne portent pas de texte', () => {
    it('blanc sur corail clair : insuffisant', () => {
      expect(contrast(WHITE, v('--sq-primary'))).toBeLessThan(4.5);
    });
    it('bleu clair en texte : insuffisant', () => {
      expect(contrast(v('--sq-secondary'), v('--sq-surface'))).toBeLessThan(4.5);
    });
    it('bordure décorative du pack : insuffisante pour délimiter un champ', () => {
      expect(contrast(v('--sq-border'), v('--sq-surface'))).toBeLessThan(3);
    });
  });
});

describe('aucun texte blanc sur une couleur trop claire', () => {
  const css = ['src/styles/clinical.css', 'src/styles/flashcards.css']
    .map((f) => fs.readFileSync(f, 'utf8'))
    .join('\n');

  it('jamais de texte blanc sur --sq-primary, --sq-secondary ou --sq-warning', () => {
    const rules = css.match(/\{[^}]*\}/g) ?? [];
    const offenders = rules.filter(
      (r) =>
        /(^|[^-])color:\s*(#fff\b|#ffffff|white)/i.test(r) &&
        /background(-color)?:\s*var\(--sq-(primary|secondary|warning)\)/.test(r)
    );
    expect(offenders).toEqual([]);
  });
});
