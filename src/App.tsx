import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import type { Case, Level, Mode, Question } from './content/schema';
import { domainLabel, loadCase, publishedCases } from './content/loader';
import { codeToSeed, randomSeed, seedToCode } from './engine/rng';
import {
  advance,
  answerQuestion,
  applyLevel,
  previousReading,
  scopeRequired,
  scopePersists,
  presentQuestion,
  startSession,
  summarize,
  type PresentedQuestion,
  type SessionState,
} from './engine/session';
import {
  caseHistory,
  completed as completedRecords,
  inProgress as inProgressRecords,
  loadRecords,
  newRecordId,
  removeRecord,
  saveRecords,
  upsertRecord,
  type SeanceLink,
  type SessionRecord,
} from './engine/store';
import { caseHash, decodeSeance, encodeResult, formatResult, formatSeance, type Seance as SeanceParams } from './engine/seance';
import { drawCase } from './content/draw';
import { Seance } from './routes/Seance';
import { Scope } from './components/Scope';
import { Flashcards } from './routes/Flashcards';
import { AppShell, useOnline, type Section } from './ui/AppShell';
import { AnatomyNav, type ExerciseId } from './ui/AnatomyNav';
import { CaseFigure, Icon, Photo } from './ui/Icon';
import { FEATURES } from './config/features';
import { caseIllustration } from './content/illustrations';
import type { IconName } from './ui/assets';

/**
 * Three.js et le modèle 3D ne sont téléchargés qu'à l'ouverture d'un
 * exercice. Sans cela, ~600 Ko de moteur alourdiraient l'écran d'accueil
 * pour tous les utilisateurs, y compris ceux qui ne feront jamais de 3D.
 */
const Practice = FEATURES.practice
  ? lazy(() => import('./routes/Practice').then((m) => ({ default: m.Practice })))
  : null;
import './styles/app.css';
import './styles/clinical.css';
import './styles/flashcards.css';

type Screen =
  | 'level'
  | 'home'
  | 'training'
  | 'briefing'
  | 'quiz'
  | 'results'
  | 'practice'
  | 'seance'
  | 'flashcards';

/** Rubrique de navigation active pour chaque écran. */
const SECTION_OF: Record<Screen, Section> = {
  level: 'level',
  home: 'home',
  training: 'training',
  briefing: 'training',
  quiz: 'training',
  results: 'training',
  practice: 'practice',
  seance: 'seance',
  flashcards: 'flashcards',
};

const LEVEL_LABEL: Record<Level, string> = {
  secouriste: 'Secouriste',
  sante: 'Professionnel de la santé',
};
const MODE_LABEL: Record<Mode, string> = {
  ias3: 'Urgence individuelle',
  catastrophe: 'Afflux de victimes',
};
const KEYS = 'ABCDEF';

const DISCLAIMER =
  "Outil d'entraînement théorique. Il ne remplace ni une formation certifiante ni le jugement clinique d'un professionnel sur le terrain.";

/* ═══════════════════════════════════════════════════════════════
   BANDE DE TRIAGE — progression
═══════════════════════════════════════════════════════════════ */
function TriageBand({ total, results, current }: { total: number; results: boolean[]; current: number }) {
  return (
    <div
      className="triage-band"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={current}
      aria-label={`Question ${current + 1} sur ${total}`}
    >
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className="triage-band__seg"
          data-state={i < results.length ? (results[i] ? 'correct' : 'wrong') : i === current ? 'current' : 'pending'}
        />
      ))}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   CARTE DE MODULE — brique commune accueil / entraînement
═══════════════════════════════════════════════════════════════ */
function ModuleCard({
  icon,
  eyebrow,
  title,
  description,
  meta,
  onOpen,
  tone = 'default',
}: {
  icon: IconName;
  eyebrow: string;
  title: string;
  description: string;
  meta?: string;
  onOpen: () => void;
  tone?: 'default' | 'primary';
}) {
  return (
    <button className="sq-module" data-tone={tone} onClick={onOpen}>
      <span className="sq-module__icon">
        <Icon name={icon} />
      </span>
      <span className="sq-module__body">
        <span className="sq-module__eyebrow">{eyebrow}</span>
        <span className="sq-module__title">{title}</span>
        <span className="sq-module__desc">{description}</span>
        {meta && <span className="sq-module__meta">{meta}</span>}
      </span>
      <span className="sq-module__go" aria-hidden="true">
        →
      </span>
    </button>
  );
}

/* ═══════════════════════════════════════════════════════════════
   NIVEAU DE PRATIQUE
   Le choix n'est pas une difficulté : c'est un cadre de compétence.
═══════════════════════════════════════════════════════════════ */
function LevelPicker({ current, onPick }: { current: Level | null; onPick: (level: Level) => void }) {
  return (
    <main className="sq-page sq-page--narrow">
      <Photo name="alpin" sizes="(min-width: 900px) 760px, 100vw" eager className="sq-hero-photo" />

      <header className="sq-pagehead">
        <p className="sq-eyebrow">{current ? 'Cadre d’intervention' : 'Avant de commencer'}</p>
        <h1 className="sq-pagehead__title">Votre cadre d'intervention</h1>
        <p className="sq-pagehead__lede">
          Il détermine les questions posées. Vous pourrez en changer à tout moment.
        </p>
      </header>

      <div className="sq-choice-grid">
        <button
          className="sq-choicecard"
          aria-pressed={current === 'secouriste'}
          onClick={() => onPick('secouriste')}
        >
          <span className="sq-eyebrow">Niveau IAS 3</span>
          <span className="sq-choicecard__title">Secouriste</span>
          <span className="sq-choicecard__desc">
            Bilan, gestes de premiers secours, oxygène, DAE, immobilisation, transmission. Les actes
            médicaux délégués sont écartés : ils sortent de votre cadre.
          </span>
          <span className="sq-choicecard__meta">Sans acte médical professionnel</span>
        </button>

        <button
          className="sq-choicecard"
          aria-pressed={current === 'sante'}
          onClick={() => onPick('sante')}
        >
          <span className="sq-eyebrow">Ambulancier · infirmier · médecin</span>
          <span className="sq-choicecard__title">Professionnel de la santé</span>
          <span className="sq-choicecard__desc">
            L'intégralité du corpus, gestes délégués et thérapeutiques compris : abords vasculaires,
            gestion avancée des voies aériennes, médication.
          </span>
          <span className="sq-choicecard__meta">Corpus complet</span>
        </button>
      </div>

      <p className="sq-disclaimer">{DISCLAIMER}</p>
    </main>
  );
}

/* ═══════════════════════════════════════════════════════════════
   ACCUEIL — tableau de bord pédagogique
   Ordre du DOM = priorité mobile : session en cours, modules,
   atelier, accès rapides. Sur grand écran, la grille les replace
   en trois colonnes sans changer cet ordre de lecture.
═══════════════════════════════════════════════════════════════ */
const shortDate = (t: number) =>
  new Date(t).toLocaleDateString('fr-CH', { day: 'numeric', month: 'short' }) +
  ' · ' +
  new Date(t).toLocaleTimeString('fr-CH', { hour: '2-digit', minute: '2-digit' });

/**
 * Sessions conservées sur l'appareil : plusieurs peuvent être en cours, les
 * terminées forment l'historique. Rien n'est inventé pour remplir le
 * panneau : vide, il le dit.
 */
function SessionsPanel({
  records,
  level,
  onOpen,
  onDelete,
  onTraining,
}: {
  records: SessionRecord[];
  level: Level;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onTraining: () => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);
  const open = inProgressRecords(records);
  const done = completedRecords(records);
  const shown = showAll ? done : done.slice(0, 4);

  const badges = (r: SessionRecord) => (
    <>
      {r.level !== level && <span className="sq-tag">{LEVEL_LABEL[r.level]}</span>}
      {r.seance && (
        <span className="sq-tag sq-tag--seance">
          <Icon name="groups" size={12} /> {r.seance.pseudo}
        </span>
      )}
    </>
  );

  return (
    <section className="sq-panel sq-dash-session" aria-labelledby="session-title">
      <header className="sq-panel__head">
        <h2 id="session-title" className="sq-panel__title">
          Sessions
        </h2>
        {done.length > 0 && <span className="sq-panel__meta">{done.length} terminée(s)</span>}
      </header>

      {open.length === 0 ? (
        <div className="sq-empty">
          <p>Aucune session en cours.</p>
          <button className="sq-btn sq-btn--primary sq-btn--block" onClick={onTraining}>
            Démarrer un scénario
          </button>
        </div>
      ) : (
        <ul className="sq-sessions" aria-label="Sessions en cours">
          {open.map((r) => (
            <li key={r.id} className="sq-session">
              <p className="sq-session__mode">
                {MODE_LABEL[r.state.mode]} {badges(r)}
              </p>
              <p className="sq-session__title">{r.caseTitle}</p>
              <p className="sq-session__meta">
                <Icon name="progress" size={16} />
                {r.state.answers.length} réponse(s) sur {r.total}
                <span aria-hidden="true">·</span>
                <span className="sq-mono">{r.state.caseId}</span>
              </p>
              <div className="sq-session__actions">
                <button className="sq-btn sq-btn--primary" onClick={() => onOpen(r.id)}>
                  Reprendre
                </button>
                {confirm === r.id ? (
                  <button className="sq-btn sq-btn--secondary" onClick={() => onDelete(r.id)}>
                    Confirmer l'abandon
                  </button>
                ) : (
                  <button className="sq-btn sq-btn--ghost" onClick={() => setConfirm(r.id)}>
                    Abandonner
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {done.length > 0 && (
        <div className="sq-history">
          <h3 className="sq-history__title">Historique</h3>
          <ul className="sq-history__list">
            {shown.map((r) => (
              <li key={r.id}>
                <button className="sq-history__item" onClick={() => onOpen(r.id)}>
                  <span className="sq-history__case">
                    {r.caseTitle} {badges(r)}
                  </span>
                  <span className="sq-history__meta">
                    {shortDate(r.state.finishedAt!)} ·{' '}
                    <span className="sq-mono">
                      {r.state.answers.filter((a) => a.correct).length}/{r.state.answers.length}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {done.length > 4 && (
            <button className="sq-link" onClick={() => setShowAll(!showAll)}>
              {showAll ? 'Afficher moins' : `Afficher tout (${done.length})`}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function Home({
  level,
  records,
  onStart,
  onOpen,
  onDelete,
  onChangeLevel,
  onRevise,
  onPractice,
  onTraining,
}: {
  level: Level;
  records: SessionRecord[];
  onStart: (mode: Mode) => void;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onChangeLevel: () => void;
  onRevise: () => void;
  onPractice: (exercise?: ExerciseId) => void;
  onTraining: () => void;
}) {
  const online = useOnline();
  const counts = useMemo(
    () => ({ ias3: publishedCases('ias3'), catastrophe: publishedCases('catastrophe') }),
    []
  );
  // Par niveau : une variante secouriste et son original « santé » ne
  // doivent pas être comptés deux fois.
  const total = (mode: Mode) =>
    counts[mode].reduce((n, c) => n + (c.levelCounts?.[level] ?? c.questionCount), 0);

  const offlineReady =
    typeof navigator !== 'undefined' && 'serviceWorker' in navigator && !!navigator.serviceWorker.controller;

  return (
    <main className="sq-page sq-page--wide">
      <header className="sq-pagehead sq-pagehead--inline">
        <div>
          <p className="sq-eyebrow">Tableau de bord</p>
          <h1 className="sq-pagehead__title">Décider vite, décider juste</h1>
        </div>
        <p className="sq-levelline">
          <span className="sq-tag">{LEVEL_LABEL[level]}</span>
          <button className="sq-link" onClick={onChangeLevel}>
            Changer de niveau
          </button>
        </p>
      </header>

      <div className="sq-dashboard" data-practice={FEATURES.practice ? 'on' : 'off'}>
        {/* ── Sessions : en cours et historique ── */}
        <SessionsPanel
          records={records}
          level={level}
          onOpen={onOpen}
          onDelete={onDelete}
          onTraining={onTraining}
        />

        {/* ── Modules ── */}
        <section className="sq-panel sq-dash-modules" aria-labelledby="modules-title">
          <header className="sq-panel__head">
            <h2 id="modules-title" className="sq-panel__title">
              Modules d'entraînement
            </h2>
          </header>
          <div className="sq-module-list">
            <ModuleCard
              icon="intervention"
              eyebrow="Intervention IAS 3"
              title="Urgence individuelle"
              description="Un patient, une approche <C>ABCDE : bilan, gestes prioritaires, surveillance, transmission au 144."
              meta={`${counts.ias3.length} scénarios · ${total('ias3')} décisions`}
              onOpen={() => onStart('ias3')}
            />
            <ModuleCard
              icon="catastrophe"
              eyebrow="Médecine de catastrophe"
              title="Afflux de victimes"
              description="Premier arrivé : METHANE, triage START, montée en puissance, poste médical avancé."
              meta={`${counts.catastrophe.length} scénarios · ${total('catastrophe')} décisions`}
              onOpen={() => onStart('catastrophe')}
            />
            <ModuleCard
              icon="flashcards"
              eyebrow="Révision"
              title="Cartes"
              description="Restituer la conduite de mémoire, sans propositions. Les cartes ratées reviennent."
              meta="Tout le corpus de votre niveau"
              onOpen={onRevise}
            />
            {FEATURES.practice && (
              <ModuleCard
                icon="practice"
                eyebrow="Gestes pratiques"
                title="Exercices de placement"
                description="Scope 3 brins et garrot sur modèle anatomique, correction géométrique."
                meta="2 gestes"
                onOpen={() => onPractice()}
              />
            )}
          </div>
        </section>

        {/* ── Atelier anatomique ── */}
        {FEATURES.practice && (
          <div className="sq-dash-anatomy">
            <AnatomyNav onOpen={(id) => onPractice(id)} />
          </div>
        )}

        {/* ── Accès rapides et disponibilité ── */}
        <section className="sq-panel sq-dash-quick" aria-labelledby="quick-title">
          <header className="sq-panel__head">
            <h2 id="quick-title" className="sq-panel__title">
              Accès rapides
            </h2>
          </header>
          <ul className="sq-quick">
            <li>
              <button className="sq-quick__item" onClick={() => onStart('ias3')}>
                <Icon name="start" size={20} />
                Nouvelle session IAS 3
              </button>
            </li>
            <li>
              <button className="sq-quick__item" onClick={onRevise}>
                <Icon name="review" size={20} />
                Réviser les cartes
              </button>
            </li>
            {FEATURES.practice && (
              <>
                <li>
                  <button className="sq-quick__item" onClick={() => onPractice('scope')}>
                    <Icon name="scope" size={20} />
                    Exercice scope 3 brins
                  </button>
                </li>
                <li>
                  <button className="sq-quick__item" onClick={() => onPractice('tourniquet')}>
                    <Icon name="circulation" size={20} />
                    Exercice garrot
                  </button>
                </li>
              </>
            )}
          </ul>

          <div className="sq-availability" role="status">
            <Icon name={online ? 'sync' : 'offline'} size={18} />
            <span>
              {online ? 'En ligne' : 'Hors ligne'}
              {' · '}
              {offlineReady
                ? 'contenu installé sur cet appareil'
                : 'installation hors ligne au premier chargement complet'}
            </span>
          </div>
        </section>
      </div>

      <p className="sq-disclaimer">{DISCLAIMER}</p>
    </main>
  );
}

/* ═══════════════════════════════════════════════════════════════
   ENTRAÎNEMENT — choix du mode et rejeu déterministe
═══════════════════════════════════════════════════════════════ */
function Training({ onStart }: { onStart: (mode: Mode, seed?: number) => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  // Une graine saisie s'applique au mode choisi ensuite : le code identifie
  // un tirage, pas un mode.
  const [pendingSeed, setPendingSeed] = useState<number | null>(null);

  const counts = useMemo(
    () => ({ ias3: publishedCases('ias3'), catastrophe: publishedCases('catastrophe') }),
    []
  );

  function applyCode() {
    try {
      setPendingSeed(codeToSeed(code));
      setError(null);
    } catch {
      setPendingSeed(null);
      setError('Code à 7 caractères, chiffres et lettres. Vérifiez la saisie.');
    }
  }

  const launch = (mode: Mode) => onStart(mode, pendingSeed ?? undefined);

  return (
    <main className="sq-page">
      <header className="sq-pagehead">
        <p className="sq-eyebrow">Entraînement</p>
        <h1 className="sq-pagehead__title">Scénarios de terrain</h1>
        <p className="sq-pagehead__lede">
          Chaque décision est corrigée immédiatement selon les recommandations SRC, IAS et les
          protocoles romands.
        </p>
      </header>

      <div className="sq-scenario-grid">
        <article className="sq-scenario">
          <Photo name="intervention" sizes="(min-width: 1024px) 560px, (min-width: 768px) 50vw, 100vw" />
          <div className="sq-scenario__body">
            <p className="sq-eyebrow">
              <Icon name="intervention" size={16} /> Intervention IAS 3
            </p>
            <h2 className="sq-scenario__title">Urgence individuelle</h2>
            <p className="sq-scenario__desc">
              Un patient, une approche &lt;C&gt;ABCDE. Bilan, gestes prioritaires, surveillance et
              transmission au 144. Le scope est une aide facultative.
            </p>
            <p className="sq-scenario__meta">{counts.ias3.length} scénarios · patient unique</p>
            <button className="sq-btn sq-btn--primary" onClick={() => launch('ias3')}>
              Lancer un scénario IAS 3
            </button>
          </div>
        </article>

        <article className="sq-scenario">
          <Photo name="pma" sizes="(min-width: 1024px) 560px, (min-width: 768px) 50vw, 100vw" />
          <div className="sq-scenario__body">
            <p className="sq-eyebrow">
              <Icon name="catastrophe" size={16} /> Médecine de catastrophe
            </p>
            <h2 className="sq-scenario__title">Afflux de victimes</h2>
            <p className="sq-scenario__desc">
              Premier arrivé sur les lieux : METHANE, triage START, montée en puissance et tenue du
              poste médical avancé. Au PMA, le relevé des constantes est requis.
            </p>
            <p className="sq-scenario__meta">
              {counts.catastrophe.length} scénarios · METHANE · START · PMA · TRACER
            </p>
            <button className="sq-btn sq-btn--primary" onClick={() => launch('catastrophe')}>
              Lancer un scénario catastrophe
            </button>
          </div>
        </article>
      </div>

      <section className="sq-panel sq-replay" aria-labelledby="replay-title">
        <h2 id="replay-title" className="sq-panel__title">
          Rejouer une session
        </h2>
        <p className="sq-replay__text">
          Un code rejoue le même tirage — mêmes scénarios, même ordre des propositions. Appliquez-le,
          puis choisissez le mode. Ce code ne donne accès à aucune donnée personnelle.
        </p>
        <div className="sq-replay__row">
          <label htmlFor="seed" className="sr-only">
            Code de session
          </label>
          <input
            id="seed"
            className="sq-input sq-input--code"
            value={code}
            onChange={(e) => {
              setCode(e.target.value.toUpperCase());
              setError(null);
            }}
            placeholder="P4K7M2X"
            maxLength={7}
            autoComplete="off"
            spellCheck={false}
          />
          <button className="sq-btn sq-btn--secondary" onClick={applyCode} disabled={code.length !== 7}>
            Appliquer le code
          </button>
        </div>
        {pendingSeed !== null && (
          <p role="status" className="sq-note sq-note--info">
            Code appliqué — choisissez le mode à rejouer ci-dessus.
          </p>
        )}
        {error && (
          <p role="alert" className="sq-note sq-note--error">
            {error}
          </p>
        )}
      </section>
    </main>
  );
}

/* ═══════════════════════════════════════════════════════════════
   BRIEFING
═══════════════════════════════════════════════════════════════ */
/** Illustration de repli par module : la même que sur l'écran Entraînement. */
const MODULE_PHOTO = { ias3: 'intervention', catastrophe: 'pma' } as const;
const MODULE_LABEL = { ias3: 'Urgence individuelle', catastrophe: 'Afflux de victimes' } as const;

function Briefing({ kase, onGo }: { kase: Case; onGo: () => void }) {
  const b = kase.briefing;
  const image = caseIllustration(kase.id, 'briefing');
  return (
    <main className="sq-page sq-page--narrow briefing">
      <p className="sq-eyebrow">
        {b.kind === 'incident' ? (
          <>
            <Icon name="methane" size={16} /> Engagement · {kase.id}
          </>
        ) : (
          <>
            <Icon name="intervention" size={16} /> Prise en charge · {kase.id}
          </>
        )}
      </p>
      <h1 className="sq-pagehead__title">{kase.title}</h1>

      {/* Illustration propre au cas si elle existe ; sinon celle du module,
          annoncée comme telle pour qu'on n'y lise pas la scène du cas. */}
      {image ? (
        <CaseFigure image={image} eager sizes="(min-width: 760px) 720px, 100vw" className="briefing__scene" />
      ) : (
        <Photo
          name={MODULE_PHOTO[kase.mode]}
          eager
          sizes="(min-width: 760px) 720px, 100vw"
          className="briefing__scene briefing__scene--module"
          caption={`Illustration · ${MODULE_LABEL[kase.mode]}`}
        />
      )}

      {b.kind === 'incident' && (
        <dl className="briefing__grid">
          <div className="briefing__cell">
            <dt>Heure</dt>
            <dd>{b.time}</dd>
          </div>
          <div className="briefing__cell">
            <dt>Météo</dt>
            <dd>{b.weather}</dd>
          </div>
          <div className="briefing__cell">
            <dt>Victimes estimées</dt>
            <dd>{b.estimatedVictims}</dd>
          </div>
          <div className="briefing__cell">
            <dt>Nature</dt>
            <dd>{b.incident}</dd>
          </div>
        </dl>
      )}

      {/* Le contexte clinique n'était jamais affiché : un cas IAS 3
          s'ouvrait sur « l'homme est conscient, pâle » sans dire où, quand,
          ni ce que rapportaient les témoins. */}
      <p className="briefing__desc">{b.description}</p>

      <div className="actions">
        <button className="sq-btn sq-btn--primary" onClick={onGo} autoFocus>
          Engager
        </button>
      </div>
    </main>
  );
}

/* ═══════════════════════════════════════════════════════════════
   QUIZ
═══════════════════════════════════════════════════════════════ */
function Quiz({
  kase,
  state,
  presented,
  onAnswer,
  onNext,
  results,
}: {
  kase: Case;
  state: SessionState;
  presented: PresentedQuestion;
  onAnswer: (ids: string[]) => void;
  onNext: () => void;
  results: boolean[];
}) {
  const q: Question = presented.question;

  /**
   * Réponse déjà enregistrée pour la question courante ? C'est le cas
   * quand on revient sur une session après avoir répondu sans passer à la
   * suite. L'écran doit alors s'ouvrir verrouillé sur cette réponse —
   * sinon la même question pourrait être enregistrée une seconde fois.
   */
  const recorded = state.answers.length > state.questionIndex ? state.answers[state.questionIndex] : null;

  const [selected, setSelected] = useState<string[]>(() => recorded?.selectedChoiceIds ?? []);
  const [locked, setLocked] = useState(() => recorded !== null);
  const [attached, setAttached] = useState(false);

  // Au PMA, le patient est inconnu : l'évaluer fait partie de la décision.
  const mustAssess = scopeRequired(q);
  const locked_by_scope = mustAssess && !attached && !locked;
  const previous = previousReading(kase, state.questionIndex);

  const persists = scopePersists(kase);

  useEffect(() => {
    const already = state.answers.length > state.questionIndex ? state.answers[state.questionIndex] : null;
    setSelected(already?.selectedChoiceIds ?? []);
    setLocked(already !== null);
    // En intervention individuelle le monitorage reste branché sur le même
    // patient ; en catastrophe chaque question amène un nouveau patient.
    if (!persists) setAttached(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.id, persists]);

  // Nouveau scénario : nouveau patient, quel que soit le mode.
  useEffect(() => {
    setAttached(false);
  }, [kase.id]);

  const verdict = locked
    ? q.choices.filter((c) => c.correct).every((c) => selected.includes(c.id)) &&
      selected.every((id) => q.choices.find((c) => c.id === id)?.correct)
    : null;

  function toggle(id: string) {
    if (locked || locked_by_scope) return;
    if (q.multiSelect) {
      setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
    } else {
      setSelected([id]);
      setLocked(true);
      onAnswer([id]);
    }
  }

  function validate() {
    setLocked(true);
    onAnswer(selected);
  }

  function verdictFor(choiceId: string): string | undefined {
    if (!locked) return undefined;
    const choice = q.choices.find((c) => c.id === choiceId)!;
    if (choice.correct) return selected.includes(choiceId) ? 'correct' : 'missed';
    return selected.includes(choiceId) ? 'wrong' : undefined;
  }

  // Bascule au poste médical avancé : l'illustration accompagne la première
  // question du cas en phase PMA, pas les suivantes.
  const firstPma = kase.questions.findIndex((x) => x.phase === 'pma');
  const pmaScene =
    q.phase === 'pma' && state.questionIndex === firstPma ? caseIllustration(kase.id, 'pma') : null;

  const phaseTag =
    q.phase === 'pma' ? (
      <span className="tag tag--pma">
        <Icon name="pma" size={14} /> PMA
      </span>
    ) : q.phase === 'ambulance' ? (
      <span className="tag tag--phase">1ᵉʳ arrivé</span>
    ) : null;

  return (
    <>
      <TriageBand total={presented.total} results={results} current={state.questionIndex} />
      <main className="sq-page quiz">
        <div className="quiz__decision sq-panel">
          <div className="quiz__status">
            <span className="quiz__mode">
              <Icon name={kase.mode === 'ias3' ? 'intervention' : 'catastrophe'} size={18} />
              {MODE_LABEL[kase.mode]}
            </span>
            {phaseTag}
            <span className="tag tag--id">
              {kase.id} · Question {String(presented.position).padStart(2, '0')} /{' '}
              {String(presented.total).padStart(2, '0')}
            </span>
            {q.multiSelect && <span className="tag tag--id">Réponses multiples</span>}
          </div>

          {pmaScene && (
            <CaseFigure image={pmaScene} sizes="(min-width: 1024px) 560px, 100vw" className="quiz__scene" />
          )}

          <h1 className="question">{q.text}</h1>

          {locked_by_scope && (
            <p className="assess-notice" role="status">
              Évaluez le patient avant de décider de son orientation.
            </p>
          )}

          {/* Toutes les propositions ont strictement la même présentation :
              ni taille, ni couleur, ni graisse ne distinguent la bonne avant
              la correction. */}
          <div
            className="choices"
            role="group"
            aria-label="Propositions"
            data-awaiting-assessment={locked_by_scope}
          >
            {presented.choices.map((choice, i) => (
              <button
                key={choice.id}
                className="choice"
                onClick={() => toggle(choice.id)}
                disabled={locked || locked_by_scope}
                data-selected={selected.includes(choice.id)}
                data-verdict={verdictFor(choice.id)}
                aria-pressed={q.multiSelect ? selected.includes(choice.id) : undefined}
              >
                <span className="choice__key" aria-hidden="true">
                  {KEYS[i]}
                </span>
                <span>{choice.text}</span>
              </button>
            ))}
          </div>

          {q.multiSelect && !locked && (
            <div className="actions">
              <button
                className="sq-btn sq-btn--primary"
                onClick={validate}
                disabled={selected.length === 0 || locked_by_scope}
              >
                Valider la réponse {selected.length > 0 && `(${selected.length})`}
              </button>
            </div>
          )}

          {locked && (
            <div className="verdict" data-ok={verdict} role="status">
              <p className="verdict__head">
                <Icon name={verdict ? 'check' : 'help'} size={18} />
                {verdict ? 'Conduite adaptée' : 'Conduite à revoir'}
              </p>
              <p>{verdict ? q.feedback.correct : q.feedback.incorrect}</p>
              {/* Après une erreur, on ne montrait que ce qui n'allait pas :
                  la justification de la bonne conduite (souvent le cœur de
                  la réponse, déplacé là lors du rééquilibrage des
                  propositions) restait invisible, et la bonne réponse
                  paraissait arbitraire. */}
              {!verdict && q.feedback.correct && (
                <>
                  <p className="verdict__subhead">Ce qui était attendu</p>
                  <p>{q.feedback.correct}</p>
                </>
              )}
              {q.feedback.naca && <p className="verdict__naca">{q.feedback.naca}</p>}
              <p className="verdict__ref">Réf. {q.id}</p>
              <div className="actions">
                <button className="sq-btn sq-btn--primary" onClick={onNext} autoFocus>
                  {presented.isLast ? 'Voir le débriefing' : 'Question suivante'}
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="quiz__instrument">
          <Scope
            vitals={q.vitals}
            attached={attached}
            onAttach={() => setAttached(true)}
            required={mustAssess}
            patientRef={q.patientRef}
            previous={previous}
            onDetach={() => setAttached(false)}
          />
        </div>
      </main>
    </>
  );
}

/* ═══════════════════════════════════════════════════════════════
   CODE DE RÉSULTAT — séance de groupe
═══════════════════════════════════════════════════════════════ */
function ResultCode({
  seance,
  state,
  kase,
  durationMs,
}: {
  seance: SeanceLink;
  state: SessionState;
  kase: Case;
  durationMs: number;
}) {
  const [copied, setCopied] = useState(false);
  const code = useMemo(
    () =>
      formatResult(
        encodeResult({
          seance: decodeSeance(seance.code),
          caseHash: caseHash(kase.id),
          pseudo: seance.pseudo,
          answers: state.answers.map((a) => a.correct),
          durationSec: Math.round(durationMs / 1000),
        })
      ),
    [seance, state, kase, durationMs]
  );

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="sq-panel sq-resultcode" aria-labelledby="resultcode-title">
      <h2 id="resultcode-title" className="sq-panel__title">
        Code de résultat · séance {formatSeance(seance.code)}
      </h2>
      <p className="sq-field__hint">
        Transmettez ce code au formateur : il contient votre pseudo ({seance.pseudo}), vos réponses
        justes ou fausses et la durée. Rien n'est envoyé automatiquement.
      </p>
      <p className="sq-resultcode__value" data-testid="result-code">
        {code}
      </p>
      <div className="actions">
        <button className="sq-btn sq-btn--secondary" onClick={copy}>
          {copied ? 'Copié' : 'Copier le code'}
        </button>
      </div>
    </section>
  );
}

/* ═══════════════════════════════════════════════════════════════
   RÉSULTATS — fragilités avant score
═══════════════════════════════════════════════════════════════ */
function Results({
  state,
  kase,
  seance,
  onRestart,
  onHome,
  onRevise,
}: {
  state: SessionState;
  kase: Case;
  /** Session jouée dans une séance de groupe : affiche le code de résultat. */
  seance: SeanceLink | null;
  onRestart: () => void;
  onHome: () => void;
  /** Passerelle vers un paquet de cartes filtré sur le domaine fragile. */
  onRevise: (domain: string) => void;
}) {
  const summary = useMemo(() => summarize(state), [state]);
  const pct = Math.round(summary.ratio * 100);

  const verdict =
    pct >= 90
      ? 'Protocoles maîtrisés sur cette session.'
      : pct >= 70
        ? 'Bon niveau, quelques points à consolider.'
        : pct >= 50
          ? 'Révision ciblée nécessaire.'
          : 'Reprise des protocoles recommandée avant intervention.';

  const barColor = (m: number) =>
    m >= 0.8 ? 'var(--sq-success)' : m >= 0.5 ? 'var(--triage-yellow)' : 'var(--sq-danger)';

  return (
    <main className="sq-page sq-page--narrow results">
      <p className="sq-eyebrow">
        <Icon name="debrief" size={16} /> Débriefing · {kase.title}
      </p>

      {/* L'ordre est délibéré : un score en tête de page devient la seule
          chose que l'on retient. Les fragilités passent avant le chiffre. */}
      {summary.weakDomains.length > 0 ? (
        <>
          <h1 className="results__lede">À reprendre en priorité</h1>
          <ul className="weak-list">
            {summary.weakDomains.map((d) => (
              <li className="weak" key={d.domain}>
                <div>
                  <p className="weak__name">{domainLabel(d.domain)}</p>
                  <p className="weak__score">
                    {d.correct} sur {d.attempted} — maîtrise insuffisante
                  </p>
                </div>
                <button className="sq-btn sq-btn--secondary sq-btn--sm" onClick={() => onRevise(d.domain)}>
                  Réviser ce domaine
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <h1 className="results__lede">
          {summary.domains.length > 0 ? 'Aucune fragilité marquée sur cette session.' : 'Session terminée.'}
        </h1>
      )}

      <h2 className="results__section">Maîtrise par domaine</h2>
      <p className="results__note">
        Calculée sur les domaines réellement abordés pendant cette session. Un domaine vu une seule
        fois ne permet pas de conclure.
      </p>

      <ul className="domain-list">
        {summary.domains.map((d) => (
          <li className="domain" key={d.domain}>
            <span>{domainLabel(d.domain)}</span>
            <span className="domain__score">
              {d.attempted < 2 ? 'Données insuffisantes' : `${d.correct}/${d.attempted}`}
            </span>
            <span className="domain__bar">
              <span
                className="domain__fill"
                style={{ width: `${d.mastery * 100}%`, background: barColor(d.mastery) }}
              />
            </span>
          </li>
        ))}
      </ul>

      {/* Le score arrive en fin de lecture : il résume, il n'introduit pas. */}
      <div className="score-block">
        <p className="sq-eyebrow">Total</p>
        <div className="score-line">
          {summary.score}
          <span className="score-line__total">/{summary.total}</span>
        </div>
        <p className="score-block__verdict">{verdict}</p>
        <p className="score-block__note">
          Résultat d'entraînement : il ne vaut ni certification IAS 3 ni validation de compétence
          clinique.
        </p>
      </div>

      {seance ? (
        <ResultCode seance={seance} state={state} kase={kase} durationMs={summary.durationMs} />
      ) : (
        <div className="seed-note">
          Code de cette session : <span className="seed-code">{seedToCode(state.seed)}</span> — le
          partager rejoue exactement le même tirage.
        </div>
      )}

      <div className="actions">
        <button className="sq-btn sq-btn--primary" onClick={onRestart}>
          Scénario suivant
        </button>
        <button className="sq-btn sq-btn--ghost" onClick={onHome}>
          Retour à l'accueil
        </button>
      </div>
    </main>
  );
}

/* ═══════════════════════════════════════════════════════════════
   APPLICATION
═══════════════════════════════════════════════════════════════ */
export default function App() {
  const [level, setLevel] = useState<Level | null>(
    () => (localStorage.getItem('sq_level') as Level | null) ?? null
  );
  const [screen, setScreen] = useState<Screen>(() =>
    localStorage.getItem('sq_level') ? 'home' : 'level'
  );
  const [kase, setCase] = useState<Case | null>(null);
  /** Toutes les sessions de l'appareil : en cours et terminées. */
  const [records, setRecords] = useState<SessionRecord[]>(() => loadRecords());
  const [activeId, setActiveId] = useState<string | null>(null);
  const active = records.find((r) => r.id === activeId) ?? null;
  const state = active?.state ?? null;

  useEffect(() => {
    saveRecords(records);
  }, [records]);

  const setState = (next: SessionState) =>
    setRecords((rs) => {
      const current = rs.find((r) => r.id === activeId);
      return current ? upsertRecord(rs, { ...current, state: next, updatedAt: Date.now() }) : rs;
    });
  /** Domaine transmis au mode révision depuis un débriefing. */
  const [reviseDomain, setReviseDomain] = useState<string | null>(null);
  /** Exercice ouvert directement depuis le mannequin ou un accès rapide. */
  const [practiceTarget, setPracticeTarget] = useState<ExerciseId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [theme, setTheme] = useState(() => localStorage.getItem('sq_theme') ?? 'light');

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('sq_theme', theme);
  }, [theme]);

  // Changement d'écran : on remonte en haut, sans animation imposée.
  useEffect(() => {
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      try {
        window.scrollTo({ top: 0 });
      } catch {
        /* jsdom */
      }
    }
  }, [screen]);

  /**
   * Démarre une NOUVELLE session, sans toucher aux sessions en cours.
   * `hist` vide = tirage pur de la graine (rejeu, séance de groupe) ;
   * sinon la rotation évite de resservir les cas déjà joués.
   */
  const begin = useCallback(
    async (
      mode: Mode,
      seed = randomSeed(),
      opts: { hist?: string[]; level?: Level; seance?: SeanceLink } = {}
    ) => {
      const lvl = opts.level ?? level;
      if (!lvl) return;
      setError(null);
      try {
        const hist = opts.hist ?? caseHistory(records, mode);
        const loaded = await drawCase(mode, seed, hist, lvl);
        if (!loaded) {
          setError("Aucun scénario disponible pour ce niveau. Essayez l'autre mode.");
          return;
        }
        const now = Date.now();
        const record: SessionRecord = {
          id: newRecordId(now),
          level: lvl,
          caseTitle: loaded.title,
          total: loaded.questions.length,
          state: startSession(mode, loaded.id, seed, hist, now),
          seance: opts.seance ?? null,
          updatedAt: now,
        };
        setRecords((rs) => upsertRecord(rs, record));
        setActiveId(record.id);
        setCase(loaded);
        setScreen('briefing');
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Chargement du scénario impossible.');
      }
    },
    [level, records]
  );

  /** Rouvre une session de l'appareil : reprise, ou débriefing si terminée. */
  async function openRecord(id: string) {
    const record = records.find((r) => r.id === id);
    if (!record) return;
    setError(null);
    try {
      const loaded = applyLevel(await loadCase(record.state.mode, record.state.caseId), record.level);
      setCase(loaded);
      setActiveId(id);
      setScreen(
        record.state.finishedAt !== null ? 'results' : record.state.answers.length === 0 ? 'briefing' : 'quiz'
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Session illisible.');
    }
  }

  function deleteRecord(id: string) {
    setRecords((rs) => removeRecord(rs, id));
    if (id === activeId) {
      setActiveId(null);
      setCase(null);
    }
  }

  const presented = useMemo(
    () => (state && kase && screen === 'quiz' ? presentQuestion(state, kase) : null),
    [state, kase, screen]
  );

  function handleAnswer(ids: string[]) {
    if (!state || !presented) return;
    // Garde-fou : une question ne s'enregistre qu'une fois.
    if (state.answers.length > state.questionIndex) return;
    setState(answerQuestion(state, presented, ids, 0));
  }

  function handleNext() {
    if (!state || !kase) return;
    const next = advance(state, kase.questions.length);
    setState(next);
    if (next.finishedAt !== null) setScreen('results');
  }

  function navigate(section: Section) {
    setError(null);
    if (section === 'flashcards') setReviseDomain(null);
    if (section === 'practice') {
      if (!FEATURES.practice) return;
      setPracticeTarget(null);
    }
    // « Entraînement » ramène à la session active si elle est en cours.
    if (section === 'training' && state && kase && state.finishedAt === null) {
      setScreen(state.answers.length === 0 ? 'briefing' : 'quiz');
      return;
    }
    setScreen(section);
  }

  const results = state?.answers.map((a) => a.correct) ?? [];

  return (
    <AppShell
      current={SECTION_OF[screen]}
      level={level}
      theme={theme}
      onNavigate={navigate}
      onTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
    >
      {error && (
        <div className="sq-page" role="alert">
          <p className="sq-note sq-note--error">{error}</p>
        </div>
      )}

      {screen === 'level' && (
        <LevelPicker
          current={level}
          onPick={(l) => {
            setLevel(l);
            localStorage.setItem('sq_level', l);
            setScreen('home');
          }}
        />
      )}
      {screen === 'home' && level && (
        <Home
          level={level}
          records={records}
          onStart={(m) => begin(m)}
          onOpen={openRecord}
          onDelete={deleteRecord}
          onChangeLevel={() => setScreen('level')}
          onRevise={() => {
            setReviseDomain(null);
            setScreen('flashcards');
          }}
          onPractice={(id) => {
            setPracticeTarget(id ?? null);
            setScreen('practice');
          }}
          onTraining={() => setScreen('training')}
        />
      )}
      {screen === 'training' && level && (
        <Training onStart={(m, s) => (s === undefined ? begin(m) : begin(m, s, { hist: [] }))} />
      )}
      {screen === 'practice' && Practice && (
        <Suspense
          fallback={
            <main className="sq-page">
              <p className="sq-eyebrow">Préparation de l'exercice…</p>
            </main>
          }
        >
          <Practice
            key={practiceTarget ?? 'list'}
            initial={practiceTarget}
            onExit={() => setScreen('home')}
          />
        </Suspense>
      )}
      {screen === 'seance' && level && (
        <Seance
          level={level}
          onJoin={(params: SeanceParams, code: string, pseudo: string) =>
            begin(params.mode, params.seed, { hist: [], level: params.level, seance: { code, pseudo } })
          }
        />
      )}
      {screen === 'flashcards' && level && (
        <Flashcards level={level} initialDomain={reviseDomain} onExit={() => setScreen('home')} />
      )}
      {screen === 'briefing' && kase && <Briefing kase={kase} onGo={() => setScreen('quiz')} />}
      {screen === 'quiz' && kase && state && presented && (
        <Quiz
          key={`${kase.id}-${state.seed}`}
          kase={kase}
          state={state}
          presented={presented}
          onAnswer={handleAnswer}
          onNext={handleNext}
          results={results}
        />
      )}
      {screen === 'results' && kase && state && (
        <Results
          state={state}
          kase={kase}
          seance={active?.seance ?? null}
          onRestart={() => begin(state.mode)}
          onHome={() => setScreen('home')}
          onRevise={(domain) => {
            setReviseDomain(domain);
            setScreen('flashcards');
          }}
        />
      )}
    </AppShell>
  );
}
