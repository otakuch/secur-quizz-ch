import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { viteSingleFile } from 'vite-plugin-singlefile';
import features from './src/config/features.json';

// SINGLEFILE=1 produit une démo autonome, ouvrable sans serveur.
const singleFile = process.env.SINGLEFILE === '1';

/** Version du cache hors ligne : à incrémenter à chaque changement d'assets. */
const CACHE_VERSION = 'secur-quiz-v4.2';

export default defineConfig({
  // Base relative : le même build fonctionne à la racine d'un domaine et
  // dans le sous-répertoire GitHub Pages (/secur-quizz-ch/).
  base: './',
  // Interrupteurs de fonctionnalités, remplacés par des littéraux : le code
  // d'un module désactivé est éliminé du bundle.
  // La démo en fichier unique n'a pas de service worker : l'enregistrement
  // y est remplacé par une fonction vide.
  resolve: singleFile
    ? { alias: { 'virtual:pwa-register': new URL('./src/pwa-register-stub.ts', import.meta.url).pathname } }
    : undefined,
  define: {
    __FEATURE_PRACTICE__: JSON.stringify(features.practice === true),
  },
  plugins: [
    react(),
    ...(singleFile
      ? [viteSingleFile()]
      : [
          VitePWA({
            registerType: 'autoUpdate',
            // Enregistré depuis src/main.tsx (virtual:pwa-register), pas par
            // le petit script injecté : lui ne recharge jamais la page. Un
            // appareil déjà installé restait sur l'ANCIENNE version après une
            // mise en ligne, jusqu'au chargement suivant.
            injectRegister: false,
            // Les icônes du manifest sont déjà couvertes par globPatterns.
            // Les ajouter une seconde fois créait des doublons à révisions
            // contradictoires, que Workbox rejette : plus RIEN n'était
            // précaché, application comprise.
            includeManifestIcons: false,
            workbox: {
              cacheId: CACHE_VERSION,
              // Tout ce qui sert à s'entraîner est précaché, assets
              // graphiques compris : l'application doit rester complète en
              // tunnel, en montagne ou en sous-sol. Le manifest est ajouté
              // par le plugin lui-même : pas de « webmanifest » ici.
              // Le mannequin anatomique (GLB, ~0,4 Mo) seulement si les
              // ateliers pratiques sont actifs : inutile de le faire
              // télécharger à tous pour un module masqué.
              globPatterns: [
                // Le mannequin BodyParts3D sert à la fiche victime (médecine de
                // catastrophe), même quand les ateliers pratiques sont désactivés.
                '**/*.{js,css,html,woff2,svg,webp,png}',
                'models/practice/mannequin.glb',
              ],
              // Seuls les fichiers émis et hachés par Vite (assets/nom-HASH.ext,
              // à plat) sont immuables. Le pack graphique vit lui aussi sous
              // assets/, mais avec des noms fixes : sans cette règle, ses
              // fichiers recevaient `revision: null` et une icône mise à jour
              // n'aurait jamais atteint les appareils déjà installés.
              dontCacheBustURLsMatching: /^assets\/[^/]+-[A-Za-z0-9_-]{8}\.\w+$/,
              navigateFallback: 'index.html',
              cleanupOutdatedCaches: true,
              // Explicites : sans le script injecté, le plugin n'ajoutait plus
              // clientsClaim, et la première visite n'était pas prise en
              // charge hors ligne avant un second chargement.
              clientsClaim: true,
              skipWaiting: true,
            },
            // Manifest existant, enrichi des icônes du pack graphique.
            manifest: {
              name: 'SECUR-QUIZ — Training Suite CH',
              short_name: 'SECUR-QUIZ',
              description:
                "Simulateur d'entraînement pour secouristes IAS 3 et médecine de catastrophe en Suisse.",
              lang: 'fr-CH',
              start_url: './',
              scope: './',
              display: 'standalone',
              background_color: '#EFEEEB',
              theme_color: '#B9402D',
              icons: [
                {
                  src: 'assets/secur-quiz/pwa/icon-192.png',
                  sizes: '192x192',
                  type: 'image/png',
                  purpose: 'any',
                },
                {
                  src: 'assets/secur-quiz/pwa/icon-192-maskable.png',
                  sizes: '192x192',
                  type: 'image/png',
                  purpose: 'maskable',
                },
                {
                  src: 'assets/secur-quiz/pwa/icon-512.png',
                  sizes: '512x512',
                  type: 'image/png',
                  purpose: 'any',
                },
                {
                  src: 'assets/secur-quiz/pwa/icon-512-maskable.png',
                  sizes: '512x512',
                  type: 'image/png',
                  purpose: 'maskable',
                },
                {
                  src: 'assets/secur-quiz/pwa/favicon.svg',
                  sizes: 'any',
                  type: 'image/svg+xml',
                  purpose: 'any',
                },
              ],
            },
          }),
        ]),
  ],
  build: {
    outDir: singleFile ? 'demo' : 'dist',
    assetsInlineLimit: singleFile ? 100_000_000 : 4096,
  },
});
