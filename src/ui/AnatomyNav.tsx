import { asset } from './assets';

export type ExerciseId = 'scope' | 'tourniquet';

/**
 * Régions de navigation, en % du cadre du mannequin (viewBox 300 × 620).
 *
 * Ce sont des RÉGIONS, pas des points : un point posé sur le thorax se
 * lirait comme un emplacement d'électrode — et le centre du thorax est
 * précisément le sternum, zone que l'exercice scope exclut (palettes de
 * défibrillation). Le schéma n'est pas calibré ; seule la correction de
 * l'atelier 3D fait foi.
 *
 * Une région n'existe que si l'exercice correspondant existe.
 */
const REGIONS: {
  id: ExerciseId;
  label: string;
  hint: string;
  box: { left: number; top: number; width: number; height: number };
  /** Étiquette sur le côté quand le panneau est large… */
  labelSide: 'left' | 'right';
  /** …au-dessus ou au-dessous quand il est étroit. */
  labelStack: 'above' | 'below';
}[] = [
  {
    id: 'scope',
    label: 'Scope 3 brins',
    hint: 'Thorax',
    box: { left: 33, top: 22, width: 34, height: 21 },
    labelSide: 'left',
    labelStack: 'above',
  },
  {
    // Plaie de cuisse gauche du patient : à droite de l'écran, mannequin vu de face.
    id: 'tourniquet',
    label: 'Garrot',
    hint: 'Cuisse',
    box: { left: 51, top: 55, width: 14, height: 15 },
    labelSide: 'right',
    labelStack: 'below',
  },
];

export function AnatomyNav({ onOpen }: { onOpen: (id: ExerciseId) => void }) {
  return (
    <section className="sq-panel sq-anatomy" aria-labelledby="anatomy-title">
      <header className="sq-panel__head">
        <h2 id="anatomy-title" className="sq-panel__title">
          Atelier pratique
        </h2>
        <span className="sq-panel__meta">{REGIONS.length} gestes</span>
      </header>

      <div className="sq-anatomy__stage">
        <div className="sq-anatomy__figure">
          <img
            className="sq-anatomy__body"
            src={asset('anatomy/mannequin-front.svg')}
            alt=""
            width={300}
            height={620}
          />
          <img className="sq-anatomy__orbit" src={asset('anatomy/orbit-guide.svg')} alt="" />

          {REGIONS.map((r) => (
            <button
              key={r.id}
              className="sq-region"
              data-side={r.labelSide}
              data-stack={r.labelStack}
              style={{
                left: `${r.box.left}%`,
                top: `${r.box.top}%`,
                width: `${r.box.width}%`,
                height: `${r.box.height}%`,
              }}
              onClick={() => onOpen(r.id)}
              aria-label={`${r.hint} — ouvrir l'exercice ${r.label}`}
            >
              <span className="sq-region__tag" aria-hidden="true">
                <span className="sq-region__hint">{r.hint}</span>
                {r.label}
              </span>
            </button>
          ))}
        </div>
      </div>

      <p className="sq-anatomy__legend">
        Schéma de navigation, non calibré. Les zones ouvrent les exercices ; elles n'indiquent pas
        les emplacements corrects.
      </p>
    </section>
  );
}
