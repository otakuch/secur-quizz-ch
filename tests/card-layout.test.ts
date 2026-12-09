import { describe, it, expect } from 'vitest';
import fs from 'node:fs';

/**
 * DIMENSIONNEMENT DE LA CARTE DE RÉVISION
 *
 * La carte suit le gabarit du pack graphique : format carte de jeu 63:88.
 * Sa largeur décide, le ratio fixe sa hauteur ; la largeur est plafonnée
 * par la hauteur d'écran disponible pour que la carte reste entière à
 * l'écran.
 *
 * Régression historique à ne pas réintroduire : une capture mobile a
 * montré une carte occupant 60 % de l'écran pour deux lignes de texte,
 * parce qu'elle était en `flex: 1` dans une colonne à 100dvh — contrainte
 * de remplir l'espace quel que soit son contenu.
 */

const css = fs.readFileSync('src/styles/flashcards.css', 'utf8');

/** Corps d'une règle par sélecteur exact (première occurrence hors media). */
function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`(^|\\n)${escaped}\\s*\\{([^}]*)\\}`));
  if (!match) throw new Error(`Règle introuvable : ${selector}`);
  return match[2];
}

/** Corps d'une media query par sa condition. */
function mediaBlock(condition: string): string {
  const start = css.indexOf(`@media ${condition}`);
  if (start === -1) throw new Error(`Media query introuvable : ${condition}`);
  let depth = 0;
  for (let i = css.indexOf('{', start); i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) return css.slice(start, i + 1);
  }
  throw new Error('Bloc non terminé');
}

describe('dimensionnement de la carte', () => {
  it('conserve le format carte de jeu 63:88', () => {
    expect(rule('.card-flip')).toMatch(/aspect-ratio:\s*63\s*\/\s*88/);
  });

  it('borne la largeur, plafonnée par la hauteur d’écran disponible', () => {
    const width = rule('.card-flip').match(/width:\s*([^;]+);/)?.[1] ?? '';
    expect(width).toMatch(/min\(\s*calc\(100% - \d+px\)/);
    expect(width).toMatch(/100dvh/);
    const cap = Number(width.match(/(\d+)px\s*\)\s*\)\s*$/)?.[1] ?? 0);
    expect(cap).toBeGreaterThan(0);
    expect(cap).toBeLessThanOrEqual(420);
  });

  it('ne force jamais la carte à remplir l’espace disponible', () => {
    // Aucune règle de carte ne doit l'étirer : ni flex:1, ni colonne 100dvh.
    expect(css).not.toMatch(/\.card-flip\s*\{[^}]*flex:\s*1/);
    expect(css).not.toMatch(/\.flashcard\s*\{[^}]*(min-)?height:\s*[^;]*100dvh/);
  });

  it('aligne la grille interne sur les séparateurs du gabarit SVG', () => {
    // frame-front.svg trace ses lignes à y = 100 et y = 780 sur 880.
    expect(rule('.card')).toMatch(
      /grid-template-rows:\s*minmax\(0,\s*100fr\)\s*minmax\(0,\s*680fr\)\s*minmax\(0,\s*100fr\)/
    );
  });

  it('laisse défiler un énoncé long au lieu de réduire la police', () => {
    expect(rule('.card__body')).toMatch(/overflow-y:\s*auto/);
    expect(rule('.card__prompt')).toMatch(/font-size:\s*clamp\(1\.1rem/);
  });

  it('verrouille les couleurs de la carte, indépendantes du thème sombre', () => {
    expect(rule('.card')).toMatch(/--card-ink:\s*#292c30/);
  });

  it('masque les raccourcis clavier sur les pointeurs grossiers', () => {
    const touch = mediaBlock('(hover: none), (pointer: coarse)');
    expect(touch).toMatch(/\.kbd-hint--desktop[^}]*\{[^}]*display:\s*none/);
  });

  it('neutralise rotation et reflet en mouvement réduit', () => {
    const reduced = mediaBlock('(prefers-reduced-motion: reduce)');
    expect(reduced).toMatch(/transition:\s*none/);
    expect(reduced).toMatch(/\.card::after\s*\{[^}]*display:\s*none/);
  });
});
