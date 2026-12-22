import { useEffect, useState, type ReactNode } from 'react';
import type { Level } from '../content/schema';
import { asset, type IconName } from './assets';
import { Icon } from './Icon';
import { FEATURES } from '../config/features';

/** Rubriques de navigation. N'existent ici que les écrans réellement livrés. */
export type Section = 'account' | 'presentation' | 'home' | 'training' | 'simulation' | 'flashcards' | 'referentiels' | 'seance' | 'practice' | 'level';

const NAV: { id: Section; label: string; short: string; icon: IconName }[] = [
  { id: 'home', label: 'Accueil', short: 'Accueil', icon: 'home' },
  { id: 'training', label: 'Quiz', short: 'Quiz', icon: 'intervention' },
  { id: 'simulation', label: 'Simulation', short: 'Simul.', icon: 'catastrophe' },
  { id: 'flashcards', label: 'Révision', short: 'Révision', icon: 'flashcards' },
  { id: 'referentiels', label: 'Référentiels', short: 'Référentiels', icon: 'debrief' },
  { id: 'seance', label: 'Séance', short: 'Séance', icon: 'groups' },
  { id: 'practice', label: 'Exercices', short: 'Exercices', icon: 'practice' },
].filter((item) => item.id !== 'practice' || FEATURES.practice) as {
  id: Section;
  label: string;
  short: string;
  icon: IconName;
}[];

const LEVEL_SHORT: Record<Level, string> = {
  secouriste: 'Secouriste IAS 3',
  sante: 'Professionnel de santé',
};

/** État réseau, mis à jour en direct. */
export function useOnline(): boolean {
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

function Brand({ onHome }: { onHome: () => void }) {
  return (
    <button className="sq-brand" onClick={onHome} aria-label="SECUR-QUIZ, retour à l'accueil">
      {/* Le mark SVG porte l'identité ; le nom est en texte HTML, pour un
          rendu typographique exact (le logo SVG emploie une police système). */}
      <img className="sq-brand__mark" src={asset('brand/mark.svg')} alt="" width={36} height={36} />
      <span className="sq-brand__text">
        <span className="sq-brand__name">
          SECUR-QUIZ <span className="sq-brand__version">v4.1</span>
        </span>
        <span className="sq-brand__tag">Training Suite CH</span>
      </span>
    </button>
  );
}

/**
 * Cadre commun : barre supérieure à capsules sur tablette et desktop,
 * barre de navigation inférieure sur mobile. La session en cours vit dans
 * l'état de l'application, pas dans l'écran : changer de rubrique ne la
 * perd pas.
 */
export function AppShell({
  current,
  level,
  theme,
  signedIn = false,
  onNavigate,
  onTheme,
  children,
}: {
  current: Section | null;
  level: Level | null;
  theme: string;
  signedIn?: boolean;
  onNavigate: (section: Section) => void;
  onTheme: () => void;
  children: ReactNode;
}) {
  const online = useOnline();
  const navigable = level !== null;

  return (
    <div className="sq-app" data-nav={navigable ? 'on' : 'off'} data-space={current === 'simulation' ? 'simulation' : current === 'training' || current === 'flashcards' ? 'quiz' : 'common'}>
      <a className="sq-skip" href="#contenu">
        Aller au contenu
      </a>

      <header className="sq-topbar">
        <div className="sq-topbar__inner">
          <Brand onHome={() => onNavigate(navigable ? 'home' : 'presentation')} />

          {navigable && (
            <nav className="sq-nav" aria-label="Navigation principale">
              {NAV.map((item) => (
                <button
                  key={item.id}
                  className="sq-nav__pill"
                  aria-current={current === item.id ? 'page' : undefined}
                  onClick={() => onNavigate(item.id)}
                >
                  <Icon name={item.icon} size={18} />
                  {item.label}
                </button>
              ))}
            </nav>
          )}

          <div className="sq-topbar__tools">
            {!online && (
              <span className="sq-status sq-status--offline" role="status">
                <Icon name="offline" size={16} />
                Hors ligne
              </span>
            )}
            {level && (
              <button
                className="sq-level-chip"
                onClick={() => onNavigate('level')}
                aria-current={current === 'level' ? 'page' : undefined}
                title="Changer de cadre d'intervention"
                aria-label="Changer de cadre d'intervention"
              >
                <Icon name="profile" size={18} />
                <span className="sq-level-chip__text">{LEVEL_SHORT[level]}</span>
              </button>
            )}
            <button
              className="sq-level-chip sq-account-btn"
              aria-label={signedIn ? 'Mon compte' : 'Connexion'}
              aria-current={current === 'account' ? 'page' : undefined}
              data-signed-in={signedIn}
              onClick={() => onNavigate('account')}
              title={signedIn ? 'Mon compte' : 'Connexion'}
            >
              <Icon name="lock" size={18} />
              <span className="sq-account-btn__label">{signedIn ? 'Mon compte' : 'Connexion'}</span>
            </button>
            <button
              className="sq-icon-btn"
              onClick={onTheme}
              aria-label={theme === 'dark' ? 'Passer en thème clair' : 'Passer en thème sombre'}
            >
              <svg className="sq-icon" width={18} height={18} viewBox="0 0 24 24" aria-hidden="true">
                {theme === 'dark' ? (
                  <g fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round">
                    <circle cx="12" cy="12" r="4" />
                    <path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
                  </g>
                ) : (
                  <path
                    d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.65"
                    strokeLinejoin="round"
                  />
                )}
              </svg>
            </button>
          </div>
        </div>
      </header>

      <div id="contenu" className="sq-content">
        {children}
      </div>

      {navigable && (
        <nav className="sq-mobilenav" aria-label="Navigation principale (mobile)">
          {NAV.map(
            (item) => (
              <button
                key={item.id}
                className="sq-mobilenav__item"
                aria-label={item.label}
                aria-current={current === item.id ? 'page' : undefined}
                onClick={() => onNavigate(item.id)}
              >
                <Icon name={item.icon} size={22} />
                <span>{item.short}</span>
              </button>
            )
          )}
        </nav>
      )}
    </div>
  );
}
