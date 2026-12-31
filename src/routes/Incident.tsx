/**
 * MÉDECINE DE CATASTROPHE : hub des activités et exercice de pré-triage.
 *
 * L'écran ne connaît que la vue apprenant (learnerView) : l'état réel des
 * victimes reste dans le moteur. Le temps n'avance que dans le mode
 * chronométré facultatif ; la pause gèle tout.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { incidentCatalog, incidentImage, isBankIncident, loadIncident } from '../content/incidents';
import { DIFFICULTIES, DIFFICULTY_LABEL, type Difficulty } from '../engine/difficulty';
import { randomSeed } from '../engine/rng';
import {
  CATEGORIES,
  EXAMS,
  debrief,
  arrivalDelayMs,
  dispatch,
  initIncident,
  learnerView,
  stateAt,
  type Category,
  type Command,
  type Exam,
  type IncidentDefinition,
  type IncidentState,
} from '../engine/incident';
import { Icon } from '../ui/Icon';
import { asset } from '../ui/assets';
import '../styles/incident.css';

const EXAM_LABEL: Record<Exam, string> = {
  marche: 'Demander de marcher',
  respiration: 'Observer la respiration',
  voies: 'Libérer les voies aériennes',
  pouls: 'Chercher le pouls radial',
  ordres: 'Donner un ordre simple',
  saignement: 'Chercher un saignement',
};
const CATEGORY_LABEL: Record<Category, string> = {
  rouge: 'ROUGE',
  jaune: 'JAUNE',
  vert: 'VERT',
  noir: 'NOIR',
};
const CATEGORY_HINT: Record<Category, string> = {
  rouge: 'urgence immédiate',
  jaune: 'urgence différée',
  vert: 'blessé léger',
  noir: 'décédé',
};
const VERDICT_LABEL = {
  correct: 'Conforme',
  'sur-triage': 'Sur-triage',
  'sous-triage': 'Sous-triage',
  'non classée': 'Non classée',
} as const;

const clock = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

/* ═══════════════════════════════════════════════════════════════
   HUB
═══════════════════════════════════════════════════════════════ */
const ACTIVITIES = [
  {
    id: 'pretriage',
    title: 'Pré-triage',
    desc: 'Examinez chaque victime, choisissez sa catégorie et validez votre pré-triage.',
    state: 'demo',
  },
  {
    id: 'pma',
    title: 'Gestion du PMA',
    desc: 'Flux des victimes entre les secteurs, capacités et réévaluations.',
    state: 'later',
  },
  {
    id: 'commandement',
    title: 'Commandement',
    desc: 'Moyens, rapport METHANE, évacuation et journal radio.',
    state: 'later',
  },
  {
    id: 'collectif',
    title: 'Exercice collectif',
    desc: 'Plusieurs rôles sur un même incident. Nécessite un serveur, absent de cette version.',
    state: 'later',
  },
] as const;

export function SimulationHub({
  onIncident,
  onExit,
  previousIncidentId = null,
  difficulty,
  onDifficulty,
}: {
  onIncident: (id: string) => void;
  onExit: () => void;
  previousIncidentId?: string | null;
  difficulty: Difficulty;
  onDifficulty: (d: Difficulty) => void;
}) {
  const [scenarioId, setScenarioId] = useState(incidentCatalog[0]?.id ?? '');
  const chooseRandom = () => {
    const alternatives = incidentCatalog.filter((c) => c.id !== previousIncidentId);
    const pool = alternatives.length ? alternatives : incidentCatalog;
    if (pool.length) onIncident(pool[Math.floor(Math.random() * pool.length)].id);
  };
  return (
    <main className="sq-page">
      <header className="sq-pagehead">
        <p className="sq-eyebrow"><Icon name="catastrophe" size={16} /> Simulation · Médecine de catastrophe</p>
        <h1 className="sq-pagehead__title">SECUR-SIM</h1>
        <p className="sq-pagehead__lede">Examinez, décidez, réévaluez. Les profils et situations varient au fil des exercices.</p>
      </header>

      <ul className="hub sq-sim-hub">
        {ACTIVITIES.map((a) => (
          <li className="hub__item" key={a.id} data-state={a.state}>
            <div>
              <h2 className="hub__title">{a.title}</h2>
              <p className="hub__desc">{a.desc}</p>
              {a.state === 'demo' && (
                <p className="hub__flag">Démonstration : scénario et référentiel non relus par un instructeur.</p>
              )}
            </div>
            {a.id === 'pretriage' && (
              <div className="pretriage-picker">
                <label htmlFor="pretriage-difficulty">Difficulté du pré-triage</label>
                <select id="pretriage-difficulty" value={difficulty} onChange={(e) => onDifficulty(e.target.value as Difficulty)}>
                  {DIFFICULTIES.map((d) => <option key={d} value={d}>{DIFFICULTY_LABEL[d]}</option>)}
                </select>
                <label htmlFor="pretriage-scenario">Scénario de pré-triage</label>
                <select id="pretriage-scenario" value={scenarioId} onChange={(e) => setScenarioId(e.target.value)}>
                  {incidentCatalog.map((c) => (
                    <option key={c.id} value={c.id}>{c.title}</option>
                  ))}
                </select>
                {scenarioId && <figure className="sq-sim-preview">
                  <img src={asset(incidentImage(scenarioId, 800))} alt={isBankIncident(scenarioId) ? 'Illustration générique de formation au PMA' : 'Illustration fictive du scénario sélectionné'} />
                  <figcaption>{isBankIncident(scenarioId) ? 'Illustration générique de formation' : 'Illustration du scénario · exercice fictif'}</figcaption>
                </figure>}
                <button className="sq-btn sq-btn--primary" disabled={!scenarioId} onClick={() => onIncident(scenarioId)}>
                  Ouvrir l'exercice de démonstration
                </button>
                <button className="sq-btn sq-btn--secondary" disabled={!scenarioId} onClick={chooseRandom}>
                  Scénario aléatoire
                </button>
              </div>
            )}
            {a.state === 'later' && <p className="hub__soon">Pas encore disponible</p>}
          </li>
        ))}
      </ul>

      <div className="actions">
        <button className="sq-btn sq-btn--ghost" onClick={onExit}>
          Retour
        </button>
      </div>
    </main>
  );
}

/* ═══════════════════════════════════════════════════════════════
   EXERCICE DE PRÉ-TRIAGE
═══════════════════════════════════════════════════════════════ */
export function IncidentExercise({ incidentId, difficulty = 'decouverte', active = true, onExit }: { incidentId: string; difficulty?: Difficulty; active?: boolean; onExit: () => void }) {
  const [def, setDef] = useState<IncidentDefinition | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<IncidentState | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Partial<Record<string, Category>>>({});
  const [timed, setTimed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [abandon, setAbandon] = useState(false);
  const stateRef = useRef<IncidentState | null>(null);
  const victimList = useRef<HTMLUListElement>(null);
  const commands = useRef<Command[]>([]);
  const counter = useRef(0);
  const seed = useRef(randomSeed());

  useEffect(() => {
    let alive = true;
    loadIncident(incidentId, difficulty, seed.current).then(
      (d) => {
        if (!alive) return;
        const initial = initIncident(d, seed.current, difficulty);
        stateRef.current = initial;
        setDef(d);
        setState(initial);
        setSelected(initial.arrivedIds[0] ?? null);
      },
      (e: unknown) => { if (alive) setError(e instanceof Error ? e.message : 'Chargement impossible.'); }
    );
    return () => { alive = false; };
  }, [incidentId, difficulty]);

  /** Journaliser une commande une seule fois, même en React StrictMode. */
  function send(partial: Record<string, unknown> & { type: Command['type'] }): boolean {
    const current = stateRef.current;
    if (!def || !current) return false;
    const cmd = { id: `c${counter.current++}`, actorId: 'local', role: 'secouriste', ...partial } as Command;
    const r = dispatch(def, current, cmd);
    if (!r.ok) {
      // Confirmer une catégorie inchangée est accepté par l'interface,
      // sans ajouter une classification redondante au journal.
      if (cmd.type === 'CLASSIFY' && r.reason === 'Victime déjà classée dans cette catégorie.') {
        setNotice(null);
        return true;
      }
      setNotice(r.reason);
      return false;
    }
    stateRef.current = r.state;
    commands.current.push(cmd);
    setState(r.state);
    if (cmd.type !== 'ADVANCE_TIME') setNotice(null);
    return true;
  }

  const running = state?.status === 'running';
  useEffect(() => {
    if (!active || !running || !timed) return;
    const t = setInterval(() => send({ type: 'ADVANCE_TIME', deltaMs: 1000 }), 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, running, timed, def]);

  const view = useMemo(() => (def && state ? learnerView(def, state) : null), [def, state]);
  const progressive = difficulty !== 'decouverte';
  const workPatients = view?.patients.filter(p => !progressive || p.needsAssessment) ?? [];
  const patient = workPatients.find(p => p.id === selected) ?? workPatients[0];
  const waiting = workPatients.length === 0;
  const arrivedLength = view?.patients.length ?? 0;
  const pendingArrivals = view?.pendingArrivals ?? false;

  // Les arrivées continuent même sans chronomètre clinique. Pas de compte à
  // rebours : le stagiaire ne connaît ni le prochain dossier ni l'effectif.
  useEffect(() => {
    const delay = arrivalDelayMs(difficulty, waiting);
    if (!active || !running || !pendingArrivals || delay === null) return;
    const t = setTimeout(() => send({ type: 'ARRIVE_NEXT' }), delay);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, running, pendingArrivals, arrivedLength, waiting, def, difficulty]);

  useEffect(() => {
    if (patient?.id !== selected) setSelected(patient?.id ?? null);
  }, [patient?.id, selected]);

  // Les grands effectifs ne doivent pas allonger la page ni faire perdre
  // la prochaine victime : déplacer uniquement la liste, jamais la page.
  useEffect(() => {
    if (!active) return;
    const list = victimList.current;
    const activeButton = list?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if (!list || !activeButton) return;
    const box = list.getBoundingClientRect();
    const item = activeButton.getBoundingClientRect();
    if (item.top < box.top) list.scrollTop -= box.top - item.top;
    else if (item.bottom > box.bottom) list.scrollTop += item.bottom - box.bottom;
    if (item.left < box.left) list.scrollLeft -= box.left - item.left;
    else if (item.right > box.right) list.scrollLeft += item.right - box.right;
  }, [active, patient?.id, running, arrivedLength]);

  if (error) {
    return (
      <main className="sq-page">
        <p role="alert" className="sq-note sq-note--error">L'exercice n'a pas pu être chargé. {error}</p>
        <button className="sq-btn sq-btn--ghost" onClick={onExit}>Retour</button>
      </main>
    );
  }
  if (!def || !state || !view) return <main className="sq-page sq-loading" role="status">Chargement de l'exercice…</main>;

  const flag = !def.reviewed && (
    <p className="incident__flag">
      Démonstration : scénario et référentiel START non relus par un instructeur. Outil d'entraînement, sans valeur de certification.
    </p>
  );

  if (state.status === 'ready') {
    const generic = isBankIncident(def.id);
    return (
      <main className="sq-page incident pretriage-brief">
        <p className="sq-eyebrow">Pré-triage · {def.id} · {DIFFICULTY_LABEL[difficulty]}</p>
        <h1 className="sq-pagehead__title">{def.title}</h1>
        <figure className="pretriage-image">
          <img src={asset(incidentImage(def.id, 800))} srcSet={`${asset(incidentImage(def.id, 400))} 400w, ${asset(incidentImage(def.id, 800))} 800w`} sizes="(max-width: 700px) 100vw, 680px" alt={generic ? 'Illustration générique de formation au PMA' : `Illustration fictive : ${def.title}`} />
          <figcaption>{generic ? 'Illustration générique de formation' : 'Illustration fictive'}</figcaption>
        </figure>
        <p className="incident__briefing">{def.briefing}</p>
        <p className="pretriage-steps"><strong>1.</strong> Examiner <span>→</span> <strong>2.</strong> Choisir <span>→</span> <strong>3.</strong> Valider</p>
        {progressive && <p className="sq-note">Les victimes arrivent au compte-gouttes. Après validation, la fiche quitte la file de travail. Réévaluez les victimes qui reviennent si leur état évolue.</p>}
        <label className="pretriage-timed">
          <input type="checkbox" checked={timed} onChange={(e) => setTimed(e.target.checked)} />
          <span><strong>Mode chronométré</strong><small>Facultatif : {clock(def.durationMs)}, événements simulés et fin automatique. Sans cette option, l'état reste stable{progressive ? ', mais les arrivées restent progressives.' : '.'}</small></span>
        </label>
        {flag}
        <div className="actions">
          <button className="sq-btn sq-btn--primary" onClick={() => send({ type: 'START' })}>Commencer</button>
          <button className="sq-btn sq-btn--ghost" onClick={onExit}>Retour</button>
        </div>
      </main>
    );
  }

  if (state.status === 'ended') {
    return <IncidentDebrief def={def} state={state} commands={commands.current} seed={seed.current} onExit={onExit} />;
  }

  const draft = patient ? drafts[patient.id] : undefined;
  const pendingCount = Object.keys(drafts).length;
  const complete = !pendingArrivals && view.patients.every((p) => progressive ? !p.needsAssessment : p.category !== null) && pendingCount === 0;
  const buttonCategory = draft ?? (progressive ? undefined : patient?.category);
  const latestArrival = view.journal.filter(e => e.type === 'ARRIVED').at(-1);
  const messages = view.journal.filter((e) => e.type === 'MESSAGE');
  const currentMessage = messages.at(-1);

  function validateCategory() {
    if (!patient || !draft || !send({ type: 'CLASSIFY', patientId: patient.id, category: draft })) return;
    setDrafts((old) => {
      const next = { ...old };
      delete next[patient.id];
      return next;
    });
    // En Confirmé/Expert le dossier validé quitte la file. En Découverte
    // il reste accessible pour permettre la correction avant le débriefing.
    const next = workPatients.find(p => p.id !== patient.id && (progressive ? p.needsAssessment : !p.category));
    if (progressive || next) setSelected(next?.id ?? null);
  }

  return (
    <main className="sq-page sq-page--wide incident pretriage">
      <header className="pretriage-header">
        <div>
          <p className="sq-eyebrow">Pré-triage · {def.id} · {DIFFICULTY_LABEL[difficulty]}</p>
          <h1 className="sq-pagehead__title">{def.title}</h1>
        </div>
        {(timed || progressive) && <div className="pretriage-clock">
          {timed && <p className="incident__clock" role="timer"><span>Temps simulé</span>{clock(view.simTimeMs)} / {clock(view.durationMs)}</p>}
          <button className="sq-btn sq-btn--secondary sq-btn--sm" onClick={() => send({ type: running ? 'PAUSE' : 'RESUME' })}>{running ? 'Pause' : 'Reprendre'}</button>
        </div>}
      </header>
      {flag}
      {currentMessage?.type === 'MESSAGE' && <p className="sq-note" role="status"><strong>{currentMessage.from} :</strong> {currentMessage.text}</p>}
      {state.status === 'paused' && <p className="sq-note" role="status">Exercice en pause.</p>}
      {notice && <p className="sq-note sq-note--error" role="alert">{notice}</p>}
      {progressive && <p className="pretriage-flow" role="status">{waiting ? (pendingArrivals ? 'En attente de la prochaine victime…' : 'Aucun dossier en attente.') : latestArrival?.type === 'ARRIVED' && workPatients.some(p => p.id === latestArrival.patientId) ? `Nouvelle victime disponible · ${latestArrival.patientId}` : 'Pré-triage en cours · dossiers à traiter'}</p>}

      <div className="pretriage-grid">
        <section className="incident__panel pretriage-victims" aria-label="Victimes">
          <h2 className="incident__h">{progressive ? 'File de pré-triage' : 'Victimes'}</h2>
          <ul className="victims" ref={victimList}>
            {workPatients.map((p) => (
              <li key={p.id}>
                <button className="victim" aria-pressed={patient?.id === p.id} onClick={() => setSelected(p.id)}>
                  <span className="victim__id">{p.id}</span>
                  <span className="victim__label">{p.label}</span>
                  <span className="victim__where">{p.location}</span>
                  {progressive && p.category && p.needsAssessment ? <span className="tag" data-category="none">À réévaluer</span> : <CategoryTag category={p.category} />}
                  {drafts[p.id] && <small className="pretriage-pending">Choix non validé</small>}
                </button>
              </li>
            ))}
          </ul>
        </section>

        {patient ? <section className="incident__panel pretriage-card" aria-label="Fiche victime" key={patient.id}>
          <div className="pretriage-patient">
            <div className="incident-avatar" aria-hidden="true"><Icon name="profile" size={32} /></div>
            <div><p className="sq-eyebrow">{patient.id}</p><h2>{patient.label}</h2><p>{patient.location}</p></div>
          </div>
          {progressive && patient.category && patient.needsAssessment && <p className="sq-note">Victime revenue pour réévaluation. Catégorie précédente : {CATEGORY_LABEL[patient.category]}.</p>}
          <p className="pretriage-observed">{patient.appearance}</p>
          <h3 className="pretriage-section-title">1. Examiner</h3>
          <p className="incident__empty">Cliquez sur un examen pour obtenir son résultat. Renouvelez-le si nécessaire.</p>
          <div className="pretriage-exams">
            {EXAMS.map((exam) => {
              const last = patient.observations.filter((o) => o.exam === exam).at(-1);
              return (
                <div className="pretriage-exam" key={exam}>
                  <button className="sq-btn sq-btn--secondary" disabled={!running} onClick={() => send({ type: 'EXAMINE', patientId: patient.id, exam })}>
                    {EXAM_LABEL[exam]} {last && <Icon name="check" size={16} />}
                  </button>
                  <p aria-live="polite" className={last ? 'pretriage-result' : 'incident__empty'}>
                    {last ? <>{last.result} {timed && <small>({clock(last.simTimeMs)})</small>}</> : 'Non examiné'}
                  </p>
                </div>
              );
            })}
          </div>
          <details className="incident-reminder">
            <summary>Rappel XABCDE (optionnel)</summary>
            <aside aria-label="Rappel XABCDE">
              <dl><div><dt>X</dt><dd>Hémorragies massives</dd></div><div><dt>A</dt><dd>Voies aériennes</dd></div><div><dt>B</dt><dd>Respiration</dd></div><div><dt>C</dt><dd>Circulation</dd></div><div><dt>D</dt><dd>État neurologique</dd></div><div><dt>E</dt><dd>Exposition et environnement</dd></div></dl>
              <p>Repère distinct du pré-triage START de cet exercice.</p>
            </aside>
          </details>
          <h3 className="pretriage-section-title">2. Choisir la catégorie</h3>
          <div className="categories pretriage-categories" role="group" aria-label={`Catégorie de ${patient.id}`}>
            {CATEGORIES.map((c) => (
              <button key={c} className="category" data-category={c} aria-pressed={buttonCategory === c} disabled={!running}
                onClick={() => setDrafts((old) => ({ ...old, [patient.id]: c }))}>
                <strong>{CATEGORY_LABEL[c]}</strong><span>{CATEGORY_HINT[c]}</span>
              </button>
            ))}
          </div>
          <p className="pretriage-choice" aria-live="polite">{draft ? `Choix en attente : ${CATEGORY_LABEL[draft]}` : patient.category ? (progressive ? 'Choisissez une catégorie après réévaluation.' : `Catégorie validée : ${CATEGORY_LABEL[patient.category]}`) : 'Choisissez une catégorie.'}</p>
          <button className="sq-btn sq-btn--primary pretriage-validate" disabled={!draft || !running} onClick={validateCategory}>
            3. Valider la catégorie
          </button>
        </section> : <section className="incident__panel pretriage-card pretriage-empty" aria-label="Attente de victimes"><Icon name="catastrophe" size={32} /><h2>{pendingArrivals ? 'Attente de la prochaine victime' : 'File de pré-triage vide'}</h2><p>{pendingArrivals ? (running ? 'La prochaine fiche s’ouvrira automatiquement.' : 'Reprenez l’exercice pour poursuivre les arrivées.') : 'Vous pouvez maintenant valider vos choix.'}</p></section>}
      </div>
      <section className="incident__panel pretriage-finish" aria-label="Validation finale">
        <div><h2 className="incident__h">Terminer le pré-triage</h2>
          <p>{complete ? (progressive ? 'Le pré-triage est terminé. Accédez au débriefing.' : 'Toutes les catégories sont validées. Vous pouvez encore les modifier.') : pendingCount > 0 ? 'Confirmez les choix en attente avant de terminer.' : pendingArrivals ? 'Traitez les dossiers et attendez la fin des arrivées.' : 'Validez une catégorie pour chaque victime.'}</p></div>
        <button className="sq-btn sq-btn--primary" disabled={!complete || !running} onClick={() => send({ type: 'END' })}>Valider mes choix</button>
      </section>
      <details className="incident__panel pretriage-journal">
        <summary>Journal des examens et décisions</summary>
        <ol className="journal">{[...view.journal].reverse().map((e) => <li key={e.id} data-type={e.type}><time>{clock(e.simTimeMs)}</time> <JournalLine event={e} /></li>)}</ol>
      </details>
      <div className="actions">
        {abandon ? <><p>Quitter cet exercice sans enregistrer le résultat ?</p><button className="sq-btn sq-btn--ghost" onClick={onExit}>Confirmer l'abandon</button><button className="sq-btn sq-btn--secondary" onClick={() => setAbandon(false)}>Continuer l'exercice</button></> :
          <button className="sq-btn sq-btn--ghost" onClick={() => setAbandon(true)}>Abandonner</button>}
      </div>
    </main>
  );
}

function CategoryTag({ category }: { category: Category | null }) {
  return (
    <span className="tag" data-category={category ?? 'none'}>
      {category ? CATEGORY_LABEL[category] : 'À classer'}
    </span>
  );
}

function JournalLine({ event: e }: { event: ReturnType<typeof learnerView>['journal'][number] }) {
  switch (e.type) {
    case 'STARTED':
      return <>Début de l'exercice.</>;
    case 'ARRIVED':
      return <>{e.patientId} : arrivée au pré-triage.</>;
    case 'PAUSED':
      return <>Pause.</>;
    case 'RESUMED':
      return <>Reprise.</>;
    case 'ENDED':
      return <>Fin de l'exercice.</>;
    case 'MESSAGE':
      return (
        <>
          <strong>{e.from} :</strong> {e.text}
        </>
      );
    case 'OBSERVED':
      return (
        <>
          {e.patientId}, {EXAM_LABEL[e.exam].toLowerCase()} : {e.result}
        </>
      );
    case 'CLASSIFIED':
      return (
        <>
          {e.patientId} classée {CATEGORY_LABEL[e.category]}
          {e.previous ? ` (avant : ${CATEGORY_LABEL[e.previous]})` : ''}.
        </>
      );
  }
}

/* ═══════════════════════════════════════════════════════════════
   DÉBRIEFING ET REJEU
═══════════════════════════════════════════════════════════════ */
function IncidentDebrief({
  def,
  state,
  commands,
  seed,
  onExit,
}: {
  def: IncidentDefinition;
  state: IncidentState;
  commands: Command[];
  seed: number;
  onExit: () => void;
}) {
  const d = useMemo(() => debrief(def, state), [def, state]);
  // Rejeu : seules les décisions sont des pas ; le temps qui passe entre deux est regroupé.
  const steps = useMemo(
    () => commands.map((c, i) => ({ c, n: i + 1 })).filter(({ c, n }) => c.type !== 'ADVANCE_TIME' || n === commands.length),
    [commands]
  );
  const [step, setStep] = useState(steps.length - 1);
  const at = useMemo(
    () => learnerView(def, stateAt(def, seed, commands, steps[step]?.n ?? commands.length, state.difficulty)),
    [def, seed, commands, steps, step, state.difficulty]
  );

  return (
    <main className="sq-page incident">
      <p className="sq-eyebrow">Débriefing · {def.id}</p>
      <h1 className="results__lede">
        {d.critical.length > 0
          ? 'Des erreurs critiques sont à reprendre.'
          : d.triage.correct === d.triage.total
            ? 'Toutes les victimes sont classées conformément au référentiel.'
            : 'Certaines catégories sont à revoir.'}
      </h1>
      {!def.reviewed && (
        <p className="incident__flag">
          Démonstration : scénario et référentiel START non relus. Ces résultats ne valent ni évaluation ni
          certification.
        </p>
      )}

      {state.arrivedIds.length < state.order.length && <p className="sq-note">Temps écoulé avant la fin des arrivées. Seules les victimes accueillies sont évaluées.</p>}
      {d.critical.length > 0 && (
        <>
          <h2 className="results__section">Erreurs critiques</h2>
          <ul className="incident__critical">
            {d.critical.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </>
      )}

      <h2 className="results__section">Objectifs</h2>
      <ul className="incident__counts">
        <li>
          <strong>
            {d.triage.correct} sur {d.triage.total}
          </strong>{' '}
          victimes classées conformément à START en fin d'exercice.
        </li>
        <li>
          {d.reevaluation.total === 0 ? (
            <>Aucune victime n'a changé d'état : réévaluation non mesurée.</>
          ) : (
            <>
              <strong>
                {d.reevaluation.done} sur {d.reevaluation.total}
              </strong>{' '}
              victime dont l'état a changé a été réexaminée puis reclassée.
            </>
          )}
        </li>
        <li>
          {d.classifiedWithoutExam.total === 0 ? (
            <>Aucun classement posé : méthode non mesurée.</>
          ) : (
            <>
              <strong>
                {d.classifiedWithoutExam.count} sur {d.classifiedWithoutExam.total}
              </strong>{' '}
              classements posés sans aucun examen préalable.
            </>
          )}
        </li>
      </ul>

      <h2 className="results__section">Victime par victime</h2>
      <ul className="incident__patients">
        {d.patients.map((p) => (
          <li key={p.id} data-verdict={p.verdict}>
            <p className="incident__pt">
              <strong>
                {p.id} · {p.label}
              </strong>{' '}
              <span className="incident__verdict">{VERDICT_LABEL[p.verdict]}</span>
            </p>
            <p>
              Votre catégorie : <CategoryTag category={p.given} /> Attendue : <CategoryTag category={p.expected} />
            </p>
            {p.changedAfterClassification && (
              <p>Son état a changé après votre classement : une réévaluation était attendue.</p>
            )}
            <p className="incident__path">Raisonnement START : {p.path.join(' → ')}.</p>
          </li>
        ))}
      </ul>

      <h2 className="results__section">Rejeu</h2>
      {steps.length === 0 ? (
        <p className="incident__empty">Aucune décision à rejouer.</p>
      ) : (
        <div className="replay">
          <div className="replay__nav">
            <button
              className="sq-btn sq-btn--secondary sq-btn--sm"
              disabled={step <= 0}
              onClick={() => setStep((s) => s - 1)}
            >
              Pas précédent
            </button>
            <p aria-live="polite">
              Décision {step + 1} sur {steps.length} · temps simulé {clock(at.simTimeMs)}
            </p>
            <button
              className="sq-btn sq-btn--secondary sq-btn--sm"
              disabled={step >= steps.length - 1}
              onClick={() => setStep((s) => s + 1)}
            >
              Pas suivant
            </button>
          </div>
          <ul className="replay__state">
            {at.patients.map((p) => (
              <li key={p.id}>
                {p.id} <CategoryTag category={p.category} /> {p.observations.length} observation
                {p.observations.length > 1 ? 's' : ''}
              </li>
            ))}
          </ul>
          <p className="replay__last">
            {at.journal.length > 0 && <JournalLine event={at.journal[at.journal.length - 1]} />}
          </p>
        </div>
      )}

      <div className="actions">
        <button className="sq-btn sq-btn--primary" onClick={onExit}>
          Choisir un autre scénario
        </button>
      </div>
    </main>
  );
}
