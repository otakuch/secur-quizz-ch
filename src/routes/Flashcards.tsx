import { useEffect, useMemo, useState } from 'react';
import type { Case, Level, Mode } from '../content/schema';
import { caseIndex, domainLabel, loadCase } from '../content/loader';
import { createRng } from '../engine/rng';
import { COGNITIVE_LABELS, cognitiveLevelOf, familyOf, type FamilyId } from '../engine/cardFamilies';
import { Icon } from '../ui/Icon';
import type { IconName } from '../ui/assets';
import {
  buildDeck,
  currentCardId,
  deckDomains,
  deckOrder,
  deckProgress,
  gradeCard,
  initDeck,
  isComplete,
  type DeckState,
  type Flashcard,
} from '../engine/flashcards';

/** Pictogramme du pack pour chaque famille de cartes. */
const FAMILY_ICON: Record<FamilyId, IconName> = {
  airway: 'airway',
  breathing: 'breathing',
  circulation: 'circulation',
  disability: 'disability',
  exposure: 'exposure',
  methane: 'methane',
  triage: 'start',
  pma: 'pma',
  tracer: 'tracer',
  general: 'review',
};

/**
 * Mode révision.
 *
 * Contrairement au quiz, la carte demande de RESTITUER la conduite avant de
 * la découvrir. L'auto-évaluation est volontaire : corriger automatiquement
 * du texte libre médical produirait une précision illusoire.
 */
export function Flashcards({
  level,
  onExit,
  initialDomain = null,
}: {
  level: Level;
  onExit: () => void;
  /** Domaine pré-sélectionné, quand on arrive depuis un débriefing. */
  initialDomain?: string | null;
}) {
  const [cases, setCases] = useState<Case[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode | 'tous'>('tous');
  /**
   * Thème choisi : `undefined` tant que rien n'est choisi, `null` pour tout
   * le corpus. Sans choix explicite, un testeur partait sur un mélange de
   * tous les thèmes et ne comprenait pas ce qu'on lui demandait.
   */
  const [domain, setDomain] = useState<string | null | undefined>(initialDomain ?? undefined);
  const [deck, setDeck] = useState<DeckState | null>(null);
  const [revealed, setRevealed] = useState(false);
  /**
   * Compteur de retournements.
   *
   * Une animation CSS ne redémarre pas quand un sélecteur change mais que
   * `animation-name` reste identique. Les deux faces partageaient le même
   * nom : le reflet et le décollement ne jouaient qu'au montage. On alterne
   * donc deux noms d'animation à chaque retournement. `0` = aucun
   * retournement encore, donc aucune animation au premier affichage.
   */
  const [turns, setTurns] = useState(0);
  /** Situation dépliée : repliée par défaut, pour que la question reste visible sur mobile. */
  const [situationOpen, setSituationOpen] = useState(false);

  const flip = () => {
    setRevealed(true);
    setTurns((t) => t + 1);
  };

  // Le corpus est local. Le délai protège aussi l'interface d'une
  // régression qui réintroduirait un chargement sans réponse.
  useEffect(() => {
    let settled = false;
    const timeout = window.setTimeout(() => {
      settled = true;
      setLoadError('Le chargement prend trop de temps. Rechargez la page ou revenez à l’accueil.');
    }, 10_000);

    Promise.all(
      caseIndex
        .filter((c) => c.status === 'published')
        .map((c) => loadCase(c.mode, c.id))
    ).then(
      (loaded) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        if (loaded.length === 0) setLoadError('Aucun scénario publié dans le corpus.');
        else setCases(loaded);
      },
      (e: unknown) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        setLoadError(e instanceof Error ? e.message : 'Chargement impossible.');
      }
    );
    return () => {
      settled = true;
      window.clearTimeout(timeout);
    };
  }, []);

  // Cartes du domaine d'exercice choisi, tous thèmes confondus : la liste
  // des thèmes et leurs effectifs en découlent.
  const modeCards = useMemo(
    () => (cases ? buildDeck(cases, { level, mode }) : []),
    [cases, level, mode]
  );
  const domains = useMemo(() => deckDomains(modeCards), [modeCards]);
  const countFor = (d: string) => modeCards.filter((c) => c.domains.includes(d)).length;

  const cards = useMemo(
    () => (cases ? buildDeck(cases, { level, mode, domain: domain ?? null }) : []),
    [cases, level, mode, domain]
  );

  const byId = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const card: Flashcard | null = deck ? (byId.get(currentCardId(deck) ?? '') ?? null) : null;

  function start() {
    const order = deckOrder(cards, createRng(Date.now() >>> 0));
    setDeck(initDeck(cards, order));
    setRevealed(false);
    setTurns(0);
    setSituationOpen(false);
  }

  function grade(g: 'acquis' | 'a-revoir') {
    if (!deck || !card) return;
    // La carte suivante appartient souvent au même scénario : la situation
    // déjà lue reste repliée, celle d'un nouveau scénario aussi.
    setDeck(gradeCard(deck, card.id, g));
    setRevealed(false);
    setTurns(0);
    setSituationOpen(false);
  }

  // Révision au clavier : Espace retourne, 1 et 2 jugent. Réviser au clavier
  // permet d'enchaîner sans quitter la carte des yeux.
  useEffect(() => {
    if (!deck || !card) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        if (!revealed) flip();
      } else if (revealed && (e.key === '1' || e.key === '2')) {
        grade(e.key === '1' ? 'a-revoir' : 'acquis');
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (loadError) {
    return (
      <main className="sq-page">
        <p className="sq-eyebrow">Révision · cartes</p>
        <p role="alert" className="sq-note sq-note--error">
          Les cartes de révision n'ont pas pu être chargées. {loadError}
        </p>
        <div className="actions">
          <button className="sq-btn sq-btn--primary" onClick={() => window.location.reload()}>
            Recharger la page
          </button>
          <button className="sq-btn sq-btn--ghost" onClick={onExit}>
            Retour
          </button>
        </div>
      </main>
    );
  }

  if (!cases) {
    return (
      <main className="sq-page">
        <p className="sq-eyebrow" role="status">Chargement du corpus…</p>
        <button className="sq-btn sq-btn--ghost" onClick={onExit}>Retour</button>
      </main>
    );
  }

  /* ── Configuration ── */
  if (!deck) {
    return (
      <main className="sq-page sq-page--narrow">
        <p className="sq-eyebrow">
          <Icon name="flashcards" size={16} /> Révision · cartes
        </p>
        <h1 className="sq-pagehead__title">Restituer, pas reconnaître</h1>
        <ol className="fc-howto">
          <li>Lisez la situation et la question, au recto.</li>
          <li>Formulez votre conduite à voix haute ou par écrit, sans regarder.</li>
          <li>Retournez la carte et jugez-vous honnêtement : les cartes « À revoir » reviennent plus loin.</li>
        </ol>

        <div className="filters">
          <div className="field">
            <label htmlFor="fc-mode">Domaine d'exercice</label>
            <select id="fc-mode" value={mode} onChange={(e) => {
              setMode(e.target.value as Mode | 'tous');
              // Un thème absent du nouveau domaine viderait le paquet.
              setDomain((d) => (d === null ? null : undefined));
            }}>
              <option value="tous">Urgence individuelle et afflux de victimes</option>
              <option value="ias3">Urgence individuelle</option>
              <option value="catastrophe">Afflux de victimes</option>
            </select>
          </div>
        </div>

        <fieldset className="fc-themes">
          <legend>Choisissez un thème</legend>
          <div className="fc-themes__grid">
            {domains.map((d) => (
              <button
                key={d}
                type="button"
                className="fc-theme"
                aria-pressed={domain === d}
                disabled={countFor(d) === 0}
                onClick={() => setDomain(d)}
              >
                <span className="fc-theme__name">{domainLabel(d)}</span>
                <span className="fc-theme__count">{countFor(d)}</span>
              </button>
            ))}
            <button
              type="button"
              className="fc-theme fc-theme--all"
              aria-pressed={domain === null}
              onClick={() => setDomain(null)}
            >
              <span className="fc-theme__name">Tous les thèmes, mélangés</span>
              <span className="fc-theme__count">{modeCards.length}</span>
            </button>
          </div>
        </fieldset>

        <p className="sq-count" aria-live="polite">
          {domain === undefined
            ? 'Choisissez un thème pour composer le paquet.'
            : `${cards.length} carte${cards.length > 1 ? 's' : ''} · les questions d'un même scénario se suivent`}
        </p>

        <div className="actions">
          <button
            className="sq-btn sq-btn--primary"
            onClick={start}
            disabled={domain === undefined || cards.length === 0}
          >
            Commencer
          </button>
          <button className="sq-btn sq-btn--ghost" onClick={onExit}>
            Retour
          </button>
        </div>
      </main>
    );
  }

  const progress = deckProgress(deck, cards.length);

  /* ── Fin de paquet ── */
  if (isComplete(deck) || !card) {
    return (
      <main className="sq-page sq-page--narrow results">
        <p className="sq-eyebrow">Paquet terminé</p>
        <div className="score-line">
          {progress.learned}
          <span className="score-line__total">/{cards.length}</span>
        </div>
        <p style={{ fontSize: 'var(--step-1)', color: 'var(--ink-soft)' }}>
          {progress.struggled === 0
            ? 'Tout acquis du premier coup.'
            : `${progress.struggled} carte${progress.struggled > 1 ? 's ont' : ' a'} demandé plusieurs passages : c'est la matière à retravailler.`}
        </p>
        <div className="actions">
          <button className="sq-btn sq-btn--primary" onClick={start}>
            Refaire le paquet
          </button>
          <button className="sq-btn sq-btn--secondary" onClick={() => setDeck(null)}>
            Changer de thème
          </button>
          <button className="sq-btn sq-btn--ghost" onClick={onExit}>
            Accueil
          </button>
        </div>
      </main>
    );
  }

  /* ── Carte ── */
  // Famille et niveau cognitif se déduisent du contenu déjà tagué :
  // aucune saisie supplémentaire dans le corpus.
  const family = familyOf(card);
  const cognitive = cognitiveLevelOf(card);
  const position = cards.findIndex((c) => c.id === card.id) + 1;

  return (
    <>
      <div className="triage-band" role="progressbar" aria-valuemin={0} aria-valuemax={cards.length} aria-valuenow={progress.learned}>
        {Array.from({ length: cards.length }, (_, i) => (
          <span
            key={i}
            className="triage-band__seg"
            data-state={i < progress.learned ? 'correct' : i === progress.learned ? 'current' : 'pending'}
          />
        ))}
      </div>

      <main className="sq-page flashcard">
        <div className="quiz__status">
          <span className="tag tag--id">
            {card.caseId} · {progress.remaining} restante
            {progress.remaining > 1 ? 's' : ''}
          </span>
          {card.domains.slice(0, 2).map((d) => (
            <span className="tag tag--phase" key={d}>
              {domainLabel(d)}
            </span>
          ))}
        </div>

        {/* Deux faces réelles : le recto porte la hauteur, le verso se
            superpose déjà retourné. La rotation est donc une vraie rotation
            et non une permutation de contenu. */}
        {/* La carte entière est une cible de retournement : sur tablette, et
            a fortiori avec des gants, viser un bouton coûte plus cher que
            toucher la carte. Les boutons gardent leur action propre — d'où le
            filtrage des clics qui en proviennent. */}
        <div
          className="card-flip"
          onClick={(e) => {
            if (revealed) return;
            if ((e.target as HTMLElement).closest('button')) return;
            flip();
          }}
          data-family={family.id}
          style={{ ['--family' as string]: `var(${family.token})` }}
          data-face={revealed ? 'back' : 'front'}
          /* Alternance a/b : c'est le changement de nom d'animation qui la
             relance. Absent tant qu'aucun retournement n'a eu lieu. */
          data-turn={turns === 0 ? undefined : turns % 2 === 1 ? 'a' : 'b'}
          /* Épaisseur du paquet : plafonnée à 3, au-delà l'œil ne
             distingue plus le nombre de plans empilés. */
          data-depth={Math.min(progress.remaining, 3)}
        >
          <div className="card-flip__inner">
            {/* Gabarit du pack (63:88). La grille 100 / 680 / 100 reprend les
                séparateurs tracés dans le cadre SVG : bandeau, énoncé, pied. */}
            <div className="card-flip__face card-flip__face--front" aria-hidden={revealed}>
              <div className="card" data-face="front">
                <header className="card__band">
                  <span className="card__family">
                    <span className="card__family-icon">
                      <Icon name={FAMILY_ICON[family.id]} size={20} />
                    </span>
                    <span className="card__family-text">
                      <span className="card__family-name">{family.label}</span>
                      <span className="card__level">{COGNITIVE_LABELS[cognitive]}</span>
                    </span>
                  </span>
                  <span className="card__ref">
                    <span className="card__mode">{card.mode === 'ias3' ? 'IAS 3' : 'Catastrophe'}</span>
                    <span className="card__index">
                      N° {String(position).padStart(3, '0')}/{String(cards.length).padStart(3, '0')}
                    </span>
                  </span>
                </header>

                <div className="card__body">
                  {/* Titre de face symétrique au verso : on sait toujours de
                      quel côté de la carte on se trouve. */}
                  {card.situation && (
                    <div className="card__situation" data-open={situationOpen} title={card.caseTitle}>
                      <p className="card__face-title">Situation</p>
                      <p className="card__situation-text">{card.situation}</p>
                      {card.situation.length > 140 && (
                        <button
                          type="button"
                          className="card__situation-toggle"
                          aria-expanded={situationOpen}
                          disabled={revealed}
                          onClick={() => setSituationOpen((o) => !o)}
                        >
                          {situationOpen ? 'Replier' : 'Lire toute la situation'}
                        </button>
                      )}
                    </div>
                  )}
                  <p className="card__face-title">Question</p>
                  <p className="card__prompt">{card.prompt}</p>

                  {card.vitals && (
                    <dl className="card__vitals">
                      {[
                        ['FC', card.vitals.hr, '/min'],
                        ['SpO₂', card.vitals.spo2, '%'],
                        ['FR', card.vitals.rr, '/min'],
                        ['GCS', card.vitals.gcs, ''],
                      ].map(([label, value, unit]) => (
                        <div key={String(label)}>
                          <dt>{label}</dt>
                          <dd>
                            {value ?? '---'}
                            {value != null && unit ? ` ${unit}` : ''}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>

                {/* Pied de carte : zone atteignable au pouce. Une face tournée
                    reste dans le DOM, d'où le `disabled` — sans lui, le
                    clavier atteindrait les boutons de l'autre face. */}
                <footer className="card__foot">
                  <button className="card__cta" onClick={flip} disabled={revealed}>
                    Retourner la carte
                    <span className="kbd-hint kbd-hint--desktop">Espace</span>
                  </button>
                </footer>
              </div>
            </div>

            <div className="card-flip__face card-flip__face--back" aria-hidden={!revealed}>
              <div className="card" data-face="back">
                <header className="card__band">
                  <span className="card__family">
                    <span className="card__family-icon">
                      <Icon name="check" size={20} />
                    </span>
                    <span className="card__family-text">
                      <span className="card__family-name">Conduite attendue</span>
                      <span className="card__level">{family.label}</span>
                    </span>
                  </span>
                </header>

                <div className="card__body">
                  <ul className="card__answer-list">
                    {card.answer.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>

                  {card.explanation && (
                    <>
                      <p className="card__why-head">Pourquoi ?</p>
                      <p className="card__why">{card.explanation}</p>
                    </>
                  )}
                  {card.naca && <p className="card__naca">{card.naca}</p>}
                  {/* Référence citable : un retour « telle réponse est
                      discutable » ne sert que s'il désigne la question. */}
                  <p className="card__ref-id">Réf. {card.id}</p>
                </div>

                <footer className="card__foot card__foot--grade">
                  <button
                    className="card__grade card__grade--again"
                    onClick={() => grade('a-revoir')}
                    disabled={!revealed}
                  >
                    À revoir <span className="kbd-hint kbd-hint--desktop">1</span>
                  </button>
                  <button
                    className="card__grade card__grade--known"
                    onClick={() => grade('acquis')}
                    disabled={!revealed}
                  >
                    Acquis <span className="kbd-hint kbd-hint--desktop">2</span>
                  </button>
                </footer>
              </div>
            </div>
          </div>
        </div>

        <div className="flashcard__exit">
          <button className="sq-btn sq-btn--ghost" onClick={onExit}>
            Quitter la révision
          </button>
        </div>
      </main>
    </>
  );
}
