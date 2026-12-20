import { DIFFICULTY_LABEL, type Difficulty } from '../engine/difficulty';
import { DifficultyPicker } from '../ui/DifficultyPicker';
import { useEffect, useMemo, useState } from 'react';
import type { Case, Level, Mode } from '../content/schema';
import { drawCase } from '../content/draw';
import { randomSeed } from '../engine/rng';
import {
  buildBoard,
  caseHash,
  decodeSeance,
  encodeSeance,
  formatSeance,
  MAX_PSEUDO_BYTES,
  type Seance as SeanceParams,
} from '../engine/seance';
import { Icon } from '../ui/Icon';
import { accountStorage, type AccountStorage } from '../engine/account';

/**
 * SÉANCE DE GROUPE
 *
 * Rejoindre : le participant saisit le code projeté et un pseudo, puis joue
 * le tirage commun. Animer : le formateur crée la séance, projette son code
 * et colle les codes de résultat reçus dans le tableau comparatif.
 *
 * Tout reste sur l'appareil : aucun serveur, aucun compte. Le pseudo n'est
 * transmis que si le participant partage lui-même son code de résultat.
 */

const MODE_LABEL: Record<Mode, string> = { ias3: 'Urgence individuelle', catastrophe: 'Afflux de victimes' };
const LEVEL_LABEL: Record<Level, string> = { secouriste: 'Secouriste IAS 3', sante: 'Professionnel de santé' };

interface StoredSeance {
  code: string;
  label: string;
  createdAt: number;
  results: string[];
}

const SEANCES_KEY = 'sq_seances_v1';

function loadSeances(storage: AccountStorage): StoredSeance[] {
  try {
    const raw = storage.getItem(SEANCES_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((s): s is StoredSeance => !!s && typeof s.code === 'string' && Array.isArray(s.results))
      : [];
  } catch {
    return [];
  }
}

function saveSeances(seances: StoredSeance[], storage: AccountStorage) {
  try {
    storage.setItem(SEANCES_KEY, JSON.stringify(seances));
  } catch {
    /* stockage indisponible : la séance vit en mémoire */
  }
}

const minutes = (sec: number) => `${Math.floor(sec / 60)} min ${String(sec % 60).padStart(2, '0')} s`;

export function Seance({
  level,
  onJoin,
  storage = accountStorage(),
}: {
  level: Level;
  storage?: AccountStorage;
  onJoin: (seance: SeanceParams, code: string, pseudo: string) => void;
}) {
  const [tab, setTab] = useState<'join' | 'host'>('join');
  return (
    <main className="sq-page">
      <header className="sq-pagehead">
        <p className="sq-eyebrow">
          <Icon name="groups" size={16} /> Séance de groupe
        </p>
        <h1 className="sq-pagehead__title">Même tirage, résultats comparés</h1>
        <p className="sq-pagehead__lede">
          Tous les participants jouent exactement le même scénario. Chacun obtient un code de
          résultat que le formateur rassemble dans un tableau local. Le tableau du formateur ne passe pas par un serveur.
        </p>
      </header>

      <div className="sq-tabs" role="tablist" aria-label="Rôle dans la séance">
        <button role="tab" aria-selected={tab === 'join'} className="sq-tab" onClick={() => setTab('join')}>
          Rejoindre
        </button>
        <button role="tab" aria-selected={tab === 'host'} className="sq-tab" onClick={() => setTab('host')}>
          Animer
        </button>
      </div>

      {tab === 'join' ? <Join onJoin={onJoin} /> : <Host level={level} storage={storage} />}
    </main>
  );
}

/* ── Participant ─────────────────────────────────────────────────── */

function Join({ onJoin }: { onJoin: (seance: SeanceParams, code: string, pseudo: string) => void }) {
  const [code, setCode] = useState('');
  const [pseudo, setPseudo] = useState('');
  const parsed = useMemo(() => {
    try {
      return code.replace(/[\s-]/g, '').length === 9 ? decodeSeance(code) : null;
    } catch {
      return 'invalid' as const;
    }
  }, [code]);

  const ready = parsed && parsed !== 'invalid' && pseudo.trim().length > 0;

  return (
    <section className="sq-panel sq-seance-join" aria-labelledby="join-title">
      <h2 id="join-title" className="sq-panel__title">
        Rejoindre une séance
      </h2>
      <div className="sq-field">
        <label htmlFor="seance-code">Code de séance</label>
        <input
          id="seance-code"
          className="sq-input sq-input--code"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="3P4-K7M-2XQ"
          maxLength={11}
          autoComplete="off"
          spellCheck={false}
        />
      </div>
      <div className="sq-field">
        <label htmlFor="seance-pseudo">Pseudo</label>
        <input
          id="seance-pseudo"
          className="sq-input"
          value={pseudo}
          onChange={(e) => setPseudo(e.target.value)}
          placeholder="Prénom ou initiales"
          maxLength={MAX_PSEUDO_BYTES}
          autoComplete="off"
        />
        <p className="sq-field__hint">
          Visible par le formateur seulement si vous lui transmettez votre code de résultat. Évitez
          votre nom complet.
        </p>
      </div>

      {parsed === 'invalid' && (
        <p role="alert" className="sq-note sq-note--error">
          Code de séance invalide : vérifiez la saisie.
        </p>
      )}
      {parsed && parsed !== 'invalid' && (
        <p role="status" className="sq-note sq-note--info">
          {MODE_LABEL[parsed.mode]} · niveau imposé par la séance : {LEVEL_LABEL[parsed.level]} ·{' '}
          {DIFFICULTY_LABEL[parsed.difficulty ?? 'decouverte']}
        </p>
      )}

      <div className="actions">
        <button
          className="sq-btn sq-btn--primary"
          disabled={!ready}
          onClick={() => parsed && parsed !== 'invalid' && onJoin(parsed, code, pseudo.trim())}
        >
          Rejoindre la séance
        </button>
      </div>
    </section>
  );
}

/* ── Formateur ───────────────────────────────────────────────────── */

function Host({ level, storage }: { level: Level; storage: AccountStorage }) {
  const [seances, setSeances] = useState<StoredSeance[]>(() => loadSeances(storage));
  const [current, setCurrent] = useState<string | null>(() => loadSeances(storage)[0]?.code ?? null);
  const [label, setLabel] = useState('');
  const [mode, setMode] = useState<Mode>('catastrophe');
  const [seanceLevel, setSeanceLevel] = useState<Level>(level);
  const [difficulty, setDifficulty] = useState<Difficulty>('decouverte');

  useEffect(() => saveSeances(seances, storage), [seances, storage]);

  function create() {
    const code = encodeSeance({
      mode,
      level: seanceLevel,
      seed: randomSeed(),
      difficulty,
    });
    const s: StoredSeance = {
      code,
      label: label.trim() || `Séance du ${new Date().toLocaleDateString('fr-CH')}`,
      createdAt: Date.now(),
      results: [],
    };
    setSeances((all) => [s, ...all]);
    setCurrent(code);
    setLabel('');
  }

  const selected = seances.find((s) => s.code === current) ?? null;

  return (
    <div className="sq-seance-host">
      <section className="sq-panel" aria-labelledby="create-title">
        <h2 id="create-title" className="sq-panel__title">
          Nouvelle séance
        </h2>
        <div className="sq-field">
          <label htmlFor="seance-label">Intitulé</label>
          <input
            id="seance-label"
            className="sq-input"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Recyclage IAS 3 : groupe du mardi"
          />
        </div>
        <fieldset className="sq-field sq-choiceset">
          <legend>Module</legend>
          {(['catastrophe', 'ias3'] as const).map((m) => (
            <label key={m} className="sq-radio">
              <input type="radio" name="seance-mode" checked={mode === m} onChange={() => setMode(m)} />
              {MODE_LABEL[m]}
            </label>
          ))}
        </fieldset>
        <fieldset className="sq-field sq-choiceset">
          <legend>Niveau imposé</legend>
          {(['secouriste', 'sante'] as const).map((l) => (
            <label key={l} className="sq-radio">
              <input
                type="radio"
                name="seance-level"
                checked={seanceLevel === l}
                onChange={() => setSeanceLevel(l)}
              />
              {LEVEL_LABEL[l]}
            </label>
          ))}
        </fieldset>
        <DifficultyPicker name="seance-difficulty" value={difficulty} onChange={setDifficulty} />
        <div className="actions">
          <button className="sq-btn sq-btn--primary" onClick={create}>
            Créer la séance
          </button>
        </div>
      </section>

      {seances.length > 1 && (
        <section className="sq-panel" aria-labelledby="list-title">
          <h2 id="list-title" className="sq-panel__title">
            Séances enregistrées
          </h2>
          <ul className="sq-seance-list">
            {seances.map((s) => (
              <li key={s.code}>
                <button
                  className="sq-quick__item"
                  aria-current={s.code === current ? 'true' : undefined}
                  onClick={() => setCurrent(s.code)}
                >
                  <span>{s.label}</span>
                  <span className="sq-mono">{formatSeance(s.code)}</span>
                  <span className="sq-seance-list__count">{s.results.length} résultat(s)</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {selected && (
        <Board
          key={selected.code}
          seance={selected}
          onChange={(next) => setSeances((all) => all.map((s) => (s.code === next.code ? next : s)))}
          onDelete={() => {
            setSeances((all) => all.filter((s) => s.code !== selected.code));
            setCurrent(null);
          }}
        />
      )}
    </div>
  );
}

function Board({
  seance,
  onChange,
  onDelete,
}: {
  seance: StoredSeance;
  onChange: (s: StoredSeance) => void;
  onDelete: () => void;
}) {
  const params = useMemo(() => decodeSeance(seance.code), [seance.code]);
  const [kase, setKase] = useState<Case | null>(null);
  const [paste, setPaste] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Le cas de la séance, retrouvé par le même tirage que celui des participants.
  useEffect(() => {
    let alive = true;
    // En cas d'échec, le tableau reste utilisable : il compare les codes sans
    // afficher le libellé des questions.
    drawCase(params.mode, params.seed, [], params.level).then(
      (c) => alive && setKase(c),
      () => undefined
    );
    return () => {
      alive = false;
    };
  }, [params]);

  const board = useMemo(
    () => buildBoard(seance.code, kase ? caseHash(kase.id) : null, seance.results),
    [seance, kase]
  );

  function add() {
    // Un code par ligne, ou plusieurs séparés par des virgules / points-virgules.
    const codes = paste
      .split(/[\n,;]+/)
      .map((c) => c.trim())
      .filter(Boolean);
    if (codes.length) onChange({ ...seance, results: [...seance.results, ...codes] });
    setPaste('');
  }

  function exportCsv() {
    const header = ['rang', 'pseudo', 'score', 'total', 'duree_s', ...board.questionSuccess.map((_, i) => `Q${i + 1}`)];
    const rows = board.participants.map((p) => [
      p.rank,
      `"${p.pseudo.replace(/"/g, '""')}"`,
      p.score,
      p.total,
      p.durationSec,
      ...p.answers.map((a) => (a ? 1 : 0)),
    ]);
    const csv = [header, ...rows].map((r) => r.join(';')).join('\n');
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `seance-${seance.code}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // Questions les plus échouées : la matière du débriefing collectif.
  const hardest = board.questionSuccess
    .map((rate, i) => ({ rate, i }))
    .filter(() => board.participants.length > 0)
    .sort((a, b) => a.rate - b.rate)
    .slice(0, 3);

  return (
    <section className="sq-panel sq-board" aria-labelledby="board-title">
      <header className="sq-panel__head">
        <h2 id="board-title" className="sq-panel__title">
          {seance.label}
        </h2>
        <span className="sq-panel__meta">
          {MODE_LABEL[params.mode]} · {LEVEL_LABEL[params.level]} ·{' '}
          {DIFFICULTY_LABEL[params.difficulty ?? 'decouverte']}
        </span>
      </header>

      <div className="sq-board__code">
        <p className="sq-eyebrow">Code à projeter</p>
        <p className="sq-board__seance" aria-label={`Code de séance ${formatSeance(seance.code).split('').join(' ')}`}>
          {formatSeance(seance.code)}
        </p>
        {kase && (
          <p className="sq-field__hint">
            Scénario tiré : {kase.title} · {kase.questions.length} questions
          </p>
        )}
      </div>

      <div className="sq-field">
        <label htmlFor="board-paste">Codes de résultat reçus</label>
        <textarea
          id="board-paste"
          className="sq-input sq-textarea"
          rows={3}
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
          placeholder="Un code par ligne"
          spellCheck={false}
        />
      </div>
      <div className="actions">
        <button className="sq-btn sq-btn--primary" onClick={add} disabled={!paste.trim()}>
          Ajouter au tableau
        </button>
        {board.participants.length > 0 && (
          <button className="sq-btn sq-btn--secondary" onClick={exportCsv}>
            Exporter (CSV)
          </button>
        )}
      </div>

      {board.rejected.length > 0 && (
        <div role="alert" className="sq-note sq-note--error">
          <p>{board.rejected.length} code(s) écarté(s) :</p>
          <ul>
            {board.rejected.map((r, i) => (
              <li key={i}>{r.reason}</li>
            ))}
          </ul>
        </div>
      )}

      {board.participants.length === 0 ? (
        <p className="sq-empty">Aucun résultat pour l'instant.</p>
      ) : (
        <>
          <div className="sq-table-wrap">
            <table className="sq-table">
              <caption className="sr-only">Classement de la séance</caption>
              <thead>
                <tr>
                  <th scope="col">Rang</th>
                  <th scope="col">Participant</th>
                  <th scope="col">Score</th>
                  <th scope="col">Durée</th>
                  <th scope="col">Réponses</th>
                </tr>
              </thead>
              <tbody>
                {board.participants.map((p) => (
                  <tr key={p.pseudo}>
                    <td>{p.rank}</td>
                    <th scope="row">{p.pseudo}</th>
                    <td className="sq-mono">
                      {p.score}/{p.total}
                    </td>
                    <td className="sq-mono">{minutes(p.durationSec)}</td>
                    <td>
                      <span className="sq-answers" aria-label={`${p.score} bonnes réponses sur ${p.total}`}>
                        {p.answers.map((a, i) => (
                          <span key={i} className="sq-answers__dot" data-ok={a} title={`Q${i + 1} : ${a ? 'juste' : 'à revoir'}`} />
                        ))}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h3 className="sq-board__sub">À reprendre en débriefing</h3>
          <ol className="sq-board__hardest">
            {hardest.map(({ rate, i }) => (
              <li key={i}>
                <span className="sq-mono">Q{i + 1} · {Math.round(rate * 100)} % de réussite</span>
                {kase?.questions[i] && <span> : {kase.questions[i].text}</span>}
              </li>
            ))}
          </ol>
          <p className="sq-field__hint">
            Les codes comportent un contrôle de saisie, pas une signature : ce tableau convient à un
            entraînement entre pairs, pas à une évaluation certificative.
          </p>
        </>
      )}

      <div className="actions">
        {confirmDelete ? (
          <>
            <button className="sq-btn sq-btn--secondary" onClick={onDelete}>
              Confirmer la suppression
            </button>
            <button className="sq-btn sq-btn--ghost" onClick={() => setConfirmDelete(false)}>
              Annuler
            </button>
          </>
        ) : (
          <button className="sq-btn sq-btn--ghost" onClick={() => setConfirmDelete(true)}>
            Supprimer cette séance
          </button>
        )}
      </div>
    </section>
  );
}
