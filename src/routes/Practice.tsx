import { useState } from 'react';
import { Scope3LeadExercise, TourniquetExercise } from '../features/practice3d/exercises';
import { Icon, Photo } from '../ui/Icon';
import type { IconName } from '../ui/assets';
import type { ExerciseId } from '../ui/AnatomyNav';

const EXERCISES: { id: ExerciseId; title: string; summary: string; icon: IconName }[] = [
  {
    id: 'scope',
    title: 'Brancher un scope 3 brins',
    summary: 'Norme IEC : rouge bras droit, jaune bras gauche, vert jambe gauche.',
    icon: 'scope',
  },
  {
    id: 'tourniquet',
    title: 'Poser un garrot',
    summary: 'Hémorragie de cuisse : position, distance et articulation.',
    icon: 'circulation',
  },
];

export function Practice({
  onExit,
  initial = null,
}: {
  onExit: () => void;
  /** Exercice ouvert directement, depuis le mannequin de l'accueil. */
  initial?: ExerciseId | null;
}) {
  const [active, setActive] = useState<ExerciseId | null>(initial);
  const current = EXERCISES.find((e) => e.id === active);

  if (!current) {
    return (
      <main className="sq-page">
        <header className="sq-pagehead">
          <p className="sq-eyebrow">Atelier pratique</p>
          <h1 className="sq-pagehead__title">Exercices de placement</h1>
          <p className="sq-pagehead__lede">
            Désigner un emplacement sur un modèle anatomique. La correction est géométrique :
            distance, zone et identité de chaque repère.
          </p>
        </header>

        <div className="sq-practice-grid">
          <Photo
            name="monitorage"
            sizes="(min-width: 1024px) 480px, 100vw"
            className="sq-practice-photo"
          />
          <div className="sq-module-list">
            {EXERCISES.map((e) => (
              <button key={e.id} className="sq-module" onClick={() => setActive(e.id)}>
                <span className="sq-module__icon">
                  <Icon name={e.icon} />
                </span>
                <span className="sq-module__body">
                  <span className="sq-module__eyebrow">Geste</span>
                  <span className="sq-module__title">{e.title}</span>
                  <span className="sq-module__desc">{e.summary}</span>
                </span>
                <span className="sq-module__go" aria-hidden="true">
                  →
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="actions">
          <button className="sq-btn sq-btn--ghost" onClick={onExit}>
            Retour à l'accueil
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="sq-page practice">
      <div className="sq-pagehead sq-pagehead--inline">
        <div>
          <p className="sq-eyebrow">
            <Icon name={current.icon} size={16} /> Atelier pratique
          </p>
          <h1 className="sq-pagehead__title">{current.title}</h1>
        </div>
        <button className="sq-btn sq-btn--ghost" onClick={() => setActive(null)}>
          Changer d'exercice
        </button>
      </div>

      {active === 'scope' ? <Scope3LeadExercise /> : <TourniquetExercise />}
    </main>
  );
}
