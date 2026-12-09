import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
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

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
