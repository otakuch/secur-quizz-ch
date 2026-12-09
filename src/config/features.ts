/**
 * Interrupteurs de fonctionnalités.
 *
 * Un module désactivé disparaît de toute l'interface (navigation, tableau de
 * bord, accès rapides) et n'est plus précaché. Son code reste en place et
 * testé : le réactiver se fait dans `features.json`, sans fouiller
 * l'application.
 *
 * La valeur est injectée à la compilation (`define` dans vite.config.ts) :
 * un module désactivé est éliminé du bundle — three.js n'est alors ni
 * téléchargé ni précaché.
 */
export const FEATURES = {
  /** Ateliers pratiques 3D — désactivés : calibration à relire par un instructeur. */
  practice: __FEATURE_PRACTICE__,
} as const;
