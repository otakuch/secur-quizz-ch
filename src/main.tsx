import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';

/**
 * Polices empaquetées avec l'application : aucune requête réseau, rendu
 * identique hors ligne (tunnels, montagne, sous-sols).
 *
 * Inter pour l'interface, IBM Plex Mono pour les constantes et les
 * identifiants. Sous-ensembles latins uniquement : le service worker
 * précache tout ce qui est dans le build, les autres alphabets pèseraient
 * pour rien.
 *
 * Limite connue : aucun de ces sous-ensembles ne contient ₂ ≤ ≥ →. Ces
 * quatre glyphes sont rendus par la police système, comme avec les polices
 * précédentes.
 */
import './styles/fonts.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';

/**
 * Mise à jour hors ligne.
 *
 * Au retour sur le site après une mise en ligne, le service worker sert
 * d'abord la version en cache. Le nouveau s'installe en arrière-plan ; dès
 * qu'il prend la main, la page se recharge sur la nouvelle version (les
 * sessions en cours sont enregistrées sur l'appareil, rien n'est perdu).
 * Sans ce rechargement, l'ancienne page demandait des fichiers que le
 * serveur ne publie plus, et le mode révision restait bloqué sur
 * « Chargement du corpus… ».
 *
 * Une application laissée ouverte (PWA installée, tablette de salle)
 * vérifie aussi les mises à jour toutes les heures.
 */
registerSW({
  immediate: true,
  onRegisteredSW(_url, registration) {
    if (registration) setInterval(() => void registration.update(), 60 * 60 * 1000);
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
