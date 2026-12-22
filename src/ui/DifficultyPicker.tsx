import { DIFFICULTIES, DIFFICULTY_HINT, DIFFICULTY_LABEL, type Difficulty } from '../engine/difficulty';

/** Choix de la difficulté : boutons radio natifs, accessibles au clavier. */
export function DifficultyPicker({
  name,
  value,
  onChange,
}: {
  name: string;
  value: Difficulty;
  onChange: (d: Difficulty) => void;
}) {
  return (
    <fieldset className="sq-field sq-choiceset sq-difficulty">
      <legend>Difficulté</legend>
      {DIFFICULTIES.map((d) => (
        <label key={d} className="sq-radio">
          <input type="radio" name={name} checked={value === d} onChange={() => onChange(d)} />
          {DIFFICULTY_LABEL[d]}
        </label>
      ))}
      <p className="sq-field__hint sq-difficulty__hint">{DIFFICULTY_HINT[value]}</p>
    </fieldset>
  );
}
