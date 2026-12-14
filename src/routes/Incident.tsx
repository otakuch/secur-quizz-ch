/**
 * MÉDECINE DE CATASTROPHE : hub des activités et exercice de pré-triage.
 *
 * L'écran ne connaît que la vue apprenant (learnerView) : l'état réel des
 * victimes reste dans le moteur. Le temps simulé avance par des commandes
 * ADVANCE_TIME envoyées par une minuterie ; la pause gèle tout.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { loadIncident } from '../content/incidents';
import {
  CATEGORIES,
  REGIONS,
  debrief,
  dispatch,
  initIncident,
  learnerView,
  stateAt,
  type Category,
  type Command,
  type Exam,
  type IncidentDefinition,
  type IncidentState,
  type Region,
  examsFor,
} from '../engine/incident';
import { REGION_LABEL } from '../features/anatomy3d/regions';

import { Icon } from '../ui/Icon';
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
    id: 'connaissances',
    title: 'Connaissances',
    desc: 'Les scénarios à questions : METHANE, START, PMA, TRACER.',
    state: 'ready',
  },
  {
    id: 'pretriage',
    title: 'Pré-triage',
    desc: 'Des victimes à examiner puis à classer, en temps simulé. Leur état peut changer.',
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
    desc: 'Plan du site, moyens, rapport METHANE, évacuation et journal radio.',
    state: 'later',
  },
  {
    id: 'collectif',
    title: 'Exercice collectif',
    desc: 'Plusieurs rôles sur un même incident. Nécessite un serveur, absent de cette version.',
    state: 'later',
  },
] as const;

export function CatastropheHub({
  onQuiz,
  onIncident,
  onExit,
}: {
  onQuiz: () => void;
  onIncident: (id: string) => void;
  onExit: () => void;
}) {
  return (
    <main className="sq-page">
      <p className="sq-eyebrow">
        <Icon name="catastrophe" size={16} /> Médecine de catastrophe
      </p>
      <h1 className="sq-pagehead__title">Cinq façons de s'entraîner</h1>
      <p className="sq-pagehead__lede">
        Du questionnaire à la simulation : ici, vous examinez, vous décidez, puis vous réévaluez.
      </p>

      <ul className="hub">
        {ACTIVITIES.map((a) => (
          <li className="hub__item" key={a.id} data-state={a.state}>
            <div>
              <h2 className="hub__title">{a.title}</h2>
              <p className="hub__desc">{a.desc}</p>
              {a.state === 'demo' && (
                <p className="hub__flag">Démonstration : scénario et référentiel non relus par un instructeur.</p>
              )}
            </div>
            {a.id === 'connaissances' && (
              <button className="sq-btn sq-btn--primary" onClick={onQuiz}>
                Lancer un scénario à questions
              </button>
            )}
            {a.id === 'pretriage' && (
              <button className="sq-btn sq-btn--primary" onClick={() => onIncident('MCI-001')}>
                Ouvrir l'exercice de démonstration
              </button>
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
export function IncidentExercise({ incidentId, onExit }: { incidentId: string; onExit: () => void }) {
  const [def, setDef] = useState<IncidentDefinition | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<IncidentState | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [region, setRegion] = useState<Region | null>(null);
  const [speed, setSpeed] = useState(1);
  const [notice, setNotice] = useState<string | null>(null);
  const [activePanel, setActivePanel] = useState('incident-exam');
  function openPanel(id: string) {
    setActivePanel(id);
    const target = document.getElementById(id);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: 'nearest', behavior: 'auto' });
  }
  const commands = useRef<Command[]>([]);
  const counter = useRef(0);
  const seed = useRef((Date.now() >>> 0) || 1);

  useEffect(() => {
    let alive = true;
    loadIncident(incidentId).then(
      (d) => {
        if (!alive) return;
        setDef(d);
        setState(initIncident(d, seed.current));
      },
      (e: unknown) => alive && setError(e instanceof Error ? e.message : 'Chargement impossible.')
    );
    return () => {
      alive = false;
    };
  }, [incidentId]);

  /** Envoie une commande au moteur ; un rejet s'affiche, l'état ne bouge pas. */
  function send(partial: Record<string, unknown> & { type: Command['type'] }) {
    if (!def) return;
    setState((current) => {
      if (!current) return current;
      const cmd = { id: `c${counter.current++}`, actorId: 'local', role: 'secouriste', ...partial } as Command;
      const r = dispatch(def, current, cmd);
      if (!r.ok) {
        setNotice(r.reason);
        return current;
      }
      commands.current.push(cmd);
      if (cmd.type !== 'ADVANCE_TIME') setNotice(null);
      return r.state;
    });
  }

  const running = state?.status === 'running';
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => send({ type: 'ADVANCE_TIME', deltaMs: 1000 * speed }), 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, speed, def]);

  const view = useMemo(() => (def && state ? learnerView(def, state) : null), [def, state]);

  if (error) {
    return (
      <main className="sq-page">
        <p role="alert" className="sq-note sq-note--error">
          L'exercice n'a pas pu être chargé. {error}
        </p>
        <div className="actions">
          <button className="sq-btn sq-btn--ghost" onClick={onExit}>
            Retour
          </button>
        </div>
      </main>
    );
  }
  if (!def || !state || !view) return <main className="sq-page sq-loading">Chargement de l'exercice…</main>;

  const flag = !def.reviewed && (
    <p className="incident__flag">
      Démonstration : scénario et référentiel START non relus par un instructeur. Outil d'entraînement, qui ne
      remplace ni une formation ni le jugement clinique.
    </p>
  );

  /* ── Briefing ── */
  if (state.status === 'ready') {
    return (
      <main className="sq-page incident">
        <p className="sq-eyebrow">
          Pré-triage · {def.id} · version {def.version}
        </p>
        <h1 className="sq-pagehead__title">{def.title}</h1>
        {flag}
        <p className="incident__setting">{def.setting}</p>
        <p className="incident__briefing">{def.briefing}</p>
        <h2 className="results__section">Objectifs</h2>
        <ul className="incident__objectives">
          {def.objectives.map((o) => (
            <li key={o.id}>{o.text}</li>
          ))}
        </ul>
        <p className="results__note">
          Durée simulée : {clock(def.durationMs)}. Référentiel : {def.doctrineRef.id} ({def.doctrineRef.version}).
          Fonctionne hors connexion.
        </p>
        <div className="actions">
          <button className="sq-btn sq-btn--primary" onClick={() => send({ type: 'START' })} autoFocus>
            Commencer
          </button>
          <button className="sq-btn sq-btn--ghost" onClick={onExit}>
            Retour
          </button>
        </div>
      </main>
    );
  }

  /* ── Débriefing ── */
  if (state.status === 'ended') {
    return <IncidentDebrief def={def} state={state} commands={commands.current} seed={seed.current} onExit={onExit} />;
  }

  /* ── Exercice ── */
  const patient = view.patients.find((p) => p.id === selected) ?? null;
  const classified = view.patients.filter((p) => p.category).length;

  return (
    <main
      className="sq-page incident incident--run"
      style={{ '--sq-alpine-art': `url(${import.meta.env.BASE_URL}assets/secur-quiz/ui/alpine-sidebar.svg)` } as React.CSSProperties}
    >
      <header className="incident__bar">
        <div>
          <p className="incident__code">{def.id}</p>
          <h1 className="incident__title">{def.title}</h1>
          <p className="incident__sidebar-note">Pré-triage · Simulation</p>
        </div>
        <nav className="incident-side-nav" aria-label="Navigation de l'incident">
          <button onClick={() => openPanel('incident-context')}><Icon name="catastrophe" size={22} /> Situation</button>
          <button disabled><Icon name="methane" size={22} /> METHANE <small>À venir</small></button>
          <button aria-current={activePanel !== 'incident-journal' && activePanel !== 'incident-context' ? 'page' : undefined} onClick={() => openPanel('incident-victims')}><Icon name="groups" size={22} /> Victimes <b>{view.patients.length}</b></button>
          <button disabled><Icon name="pma" size={22} /> PMA <small>À venir</small></button>
          <button disabled><Icon name="intervention" size={22} /> Ressources <small>À venir</small></button>
          <button disabled><Icon name="tracer" size={22} /> Évacuation <small>À venir</small></button>
          <button aria-current={activePanel === 'incident-journal' ? 'page' : undefined} onClick={() => openPanel('incident-journal')}><Icon name="debrief" size={22} /> Journal</button>
        </nav>
        <p className="incident__clock" role="timer" aria-label={`Temps simulé ${clock(view.simTimeMs)}`}>
          <span>Temps simulé</span>
          {clock(view.simTimeMs)} / {clock(view.durationMs)}
        </p>
        <div className="incident__controls">
          {state.status === 'running' ? (
            <button className="sq-btn sq-btn--secondary sq-btn--sm" onClick={() => send({ type: 'PAUSE' })}>
              Pause
            </button>
          ) : (
            <button className="sq-btn sq-btn--primary sq-btn--sm" onClick={() => send({ type: 'RESUME' })}>
              Reprendre
            </button>
          )}
          <button
            className="sq-btn sq-btn--secondary sq-btn--sm"
            aria-pressed={speed === 4}
            onClick={() => setSpeed((s) => (s === 1 ? 4 : 1))}
          >
            Vitesse ×{speed}
          </button>
          <button className="sq-btn sq-btn--ghost sq-btn--sm" onClick={() => send({ type: 'END' })}>
            Terminer
          </button>
        </div>
        <div className="incident-side-progress">
          <span>Victimes classées</span><strong>{classified} / {view.patients.length}</strong>
          <progress value={classified} max={view.patients.length || 1} aria-label="Victimes classées" />
        </div>
      </header>
      <div className="incident-workhead">
        <h2>Fiche victime</h2>
        <nav className="incident-tabs" aria-label="Rubriques de la fiche">
          {([
            ['incident-exam', 'Examen', 'practice'],
            ['incident-vitals', 'Constantes', 'scope'],
            ['incident-observations', 'Observations', 'review'],
            ['incident-journal', 'Historique', 'debrief'],
          ] as const).map(([id, label, icon]) => (
            <button key={id} aria-current={activePanel === id ? 'location' : undefined} onClick={() => openPanel(id)}>
              <Icon name={icon} size={20} /> {label}
            </button>
          ))}
        </nav>
      </div>
      {flag}
      {state.status === 'paused' && (
        <p className="sq-note" role="status">
          Exercice en pause : le temps et les événements sont figés.
        </p>
      )}
      {notice && (
        <p className="sq-note sq-note--error" role="alert">
          {notice}
        </p>
      )}

      <div className="incident__grid">
        <div className="incident-column">
        <section id="incident-context" tabIndex={-1} aria-label="Identité et contexte" className="incident__panel">
          <div className="incident-identity">
            <div className="incident-avatar" aria-hidden="true"><Icon name="profile" size={40} /></div>
            <div><h2>{patient ? patient.id : 'Victime'}</h2><p>{patient ? patient.label : 'Choisissez une victime'}</p></div>
          </div>
          <div className="incident-context">
            <h3><Icon name="review" size={20} /> Contexte</h3>
            <p>{patient ? patient.location + '. ' + patient.appearance : 'Sélectionnez une victime pour consulter son dossier.'}</p>
          </div>
        </section>
        <section id="incident-victims" tabIndex={-1} aria-label="Victimes" className="incident__panel">
          <h2 className="incident__h">
            Victimes <span>{classified} classées sur {view.patients.length}</span>
          </h2>
          <ul className="victims">
            {view.patients.map((p) => (
              <li key={p.id}>
                <button
                  className="victim"
                  aria-pressed={selected === p.id}
                  onClick={() => {
                    // Nouvelle victime : la sélection anatomique repart de zéro,
                    // son historique reste dans le moteur.
                    setSelected(p.id);
                    setRegion(null);
                  }}
                >
                  <span className="victim__id">{p.id}</span>
                  <span className="victim__label">{p.label}</span>
                  <span className="victim__where">{p.location}</span>
                  <span className="victim__look">{p.appearance}</span>
                  <CategoryTag category={p.category} />
                </button>
              </li>
            ))}
          </ul>
        </section>
        </div>

        <section id="incident-exam" tabIndex={-1} aria-label="Fiche victime" className="incident__panel incident__panel--body">
          {!patient ? (
            <p className="incident__empty">Choisissez une victime pour ouvrir sa fiche.</p>
          ) : (
            <>
              <h2 className="incident__h"><span className="incident-heading"><Icon name="practice" size={22} /> Examen clinique</span></h2>
              <aside className="incident-reminder" aria-label="Rappel XABCDE">
                <h3 className="incident__sub">Rappel XABCDE</h3>
                <dl>
                  <div><dt>X</dt><dd>Hémorragies massives</dd></div>
                  <div><dt>A</dt><dd>Voies aériennes</dd></div>
                  <div><dt>B</dt><dd>Respiration</dd></div>
                  <div><dt>C</dt><dd>Circulation</dd></div>
                  <div><dt>D</dt><dd>État neurologique</dd></div>
                  <div><dt>E</dt><dd>Exposition et environnement</dd></div>
                </dl>
                <p>Repère pédagogique distinct de l'algorithme de pré-triage START de cet exercice.</p>
              </aside>
              <h3 className="incident__sub">Régions à examiner</h3>
              <div className="body__regions" role="group" aria-label="Régions du corps">
                {REGIONS.map((r) => (
                  <button key={r} type="button" aria-pressed={region === r} onClick={() => setRegion(r)}>
                    {REGION_LABEL[r]}
                  </button>
                ))}
              </div>
              <h3 className="incident__sub">{region ? 'Examen : ' + REGION_LABEL[region] : 'Examen de la région'}</h3>
              {!region ? (
                <p className="incident__empty">Sélectionnez une région du corps, puis un examen.</p>
              ) : (
                <div className="exams">
                  {examsFor(region).map((e) => (
                    <button
                      key={e}
                      className="sq-btn sq-btn--secondary sq-btn--sm"
                      disabled={state.status !== 'running'}
                      onClick={() => send({ type: 'EXAMINE', patientId: patient.id, exam: e, region })}
                    >
                      {EXAM_LABEL[e]}
                    </button>
                  ))}
                </div>
              )}

            </>
          )}
        </section>

        <div className="incident-column">
        <section id="incident-vitals" tabIndex={-1} aria-label="Constantes vitales" className="incident__panel">
          <h2 className="incident__h"><span className="incident-heading"><Icon name="scope" size={22} /> Constantes vitales</span></h2>
          <div className="incident-vitals-grid">
            {([
              ['FC', 'bpm', 'circulation'], ['FR', '/min', 'breathing'], ['SpO₂', '%', 'scope'],
              ['PNI', 'mmHg', 'circulation'], ['GCS', '/15', 'disability'], ['T°', '°C', 'exposure'],
            ] as const).map(([label, unit, icon]) => (
              <div className="incident-vital" key={label}>
                <span><Icon name={icon} size={20} /> {label}</span>
                <strong>… <small>{unit}</small></strong>
              </div>
            ))}
          </div>
          <p className="incident__empty">Monitorage chiffré non simulé dans ce scénario. Les résultats d'examen acquis figurent ci-dessous.</p>
        </section>
        <section id="incident-observations" tabIndex={-1} aria-label="Examen et catégorie" className="incident__panel">
          <h2 className="incident__h"><span className="incident-heading"><Icon name="review" size={22} /> Lésions et observations</span></h2>
          {!patient ? (
            <p className="incident__empty">Les examens apparaissent ici.</p>
          ) : (
            <>
              <h3 className="incident__sub">Observations acquises</h3>
              {patient.observations.length === 0 ? (
                <p className="incident__empty">Aucune pour l'instant.</p>
              ) : (
                <ol className="observations">
                  {patient.observations.map((o, i) => (
                    <li key={i}>
                      <time>{clock(o.simTimeMs)}</time> {o.region && <em>{REGION_LABEL[o.region]} : </em>}
                      {o.result}
                    </li>
                  ))}
                </ol>
              )}

              <h3 className="incident__sub">Catégorie</h3>
              <div className="categories" role="group" aria-label={`Catégorie de ${patient.id}`}>
                {CATEGORIES.map((c) => (
                  <button
                    key={c}
                    className="category"
                    data-category={c}
                    aria-pressed={patient.category === c}
                    disabled={state.status !== 'running'}
                    onClick={() => send({ type: 'CLASSIFY', patientId: patient.id, category: c })}
                  >
                    <strong>{CATEGORY_LABEL[c]}</strong>
                    <span>{CATEGORY_HINT[c]}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </section>
        <section className="incident__panel" aria-label="Équipements et gestes">
          <h2 className="incident__h"><span className="incident-heading"><Icon name="intervention" size={22} /> Équipements et gestes</span></h2>
          <p className="incident__empty">La pose d'équipements n'est pas simulée dans ce scénario de pré-triage.</p>
          <button className="sq-btn sq-btn--primary" disabled={!patient} onClick={() => openPanel('incident-exam')}>Réévaluer</button>
        </section>
        </div>

        <section id="incident-journal" tabIndex={-1} aria-label="Journal" className="incident__panel incident__panel--journal">
          <h2 className="incident__h">Journal</h2>
          <ol className="journal" aria-live="polite">
            {[...view.journal].reverse().map((e) => (
              <li key={e.id} data-type={e.type}>
                <time>{clock(e.simTimeMs)}</time> <JournalLine event={e} />
              </li>
            ))}
          </ol>
        </section>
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
    () => commands.map((c, i) => ({ c, n: i + 1 })).filter(({ c }) => c.type !== 'ADVANCE_TIME'),
    [commands]
  );
  const [step, setStep] = useState(steps.length - 1);
  const at = useMemo(
    () => learnerView(def, stateAt(def, seed, commands, steps[step]?.n ?? commands.length)),
    [def, seed, commands, steps, step]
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
          Retour aux activités
        </button>
      </div>
    </main>
  );
}
