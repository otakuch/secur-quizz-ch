import type { Vitals } from '../content/schema';
import { TraceCanvas } from './TraceCanvas';
import type { EcgRhythm } from './waveforms';

const RHYTHM_LABEL: Record<EcgRhythm, string> = {
  sinusal: 'Sinusal',
  sinusal_tachy: 'Tachy. sinusale',
  sinusal_brady: 'Brady. sinusale',
  fv: 'Fibrillation V.',
  tv: 'Tachycardie V.',
  asystolie: 'Asystolie',
  fa: 'Fibrillation A.',
  bav3: 'BAV III',
  supra_st: 'Sus-décalage ST',
};

type Param = 'hr' | 'spo2' | 'rr' | 'gcs';

const NORMAL: Record<Param, number> = { hr: 75, spo2: 98, rr: 14, gcs: 15 };

/**
 * Sens clinique d'une variation entre deux relevés.
 *
 * La flèche indique le sens de la variation, la couleur son interprétation :
 * les deux ne coïncident pas. Une FC qui descend de 144 à 88 baisse (▼) et
 * c'est une amélioration ; une SpO₂ qui baisse est une dégradation.
 */
function trendOf(param: Param, now: number, before: number) {
  const delta = now - before;
  if (delta === 0) return null;
  const improving =
    param === 'spo2' || param === 'gcs'
      ? delta > 0
      : Math.abs(now - NORMAL[param]) < Math.abs(before - NORMAL[param]);
  return {
    arrow: delta > 0 ? '▲' : '▼',
    delta: `${delta > 0 ? '+' : ''}${delta}`,
    color: improving ? 'var(--triage-green)' : 'var(--signal)',
  };
}

/** Une constante absente n'est pas nulle : elle est non mesurable. */
function Readout({
  label,
  param,
  value,
  previous,
  unit,
  color,
}: {
  label: string;
  param?: Param;
  value: string | number | null | undefined;
  previous?: number | null;
  unit?: string;
  color: string;
}) {
  const missing = value === null || value === undefined || value === '';
  const trend =
    !missing && param && typeof value === 'number' && typeof previous === 'number'
      ? trendOf(param, value, previous)
      : null;

  return (
    // `--ch` porte la couleur du canal : libellé, liseré et valeur restent
    // solidaires, comme sur un moniteur de chevet.
    <div className="readout" style={{ ['--ch' as string]: color }}>
      <div className="readout__label">{label}</div>
      <div className="readout__value" style={{ color: missing ? undefined : color }} data-na={missing}>
        {missing ? '---' : value}
        {!missing && unit && <span className="readout__unit">{unit}</span>}
      </div>
      {trend && (
        <div className="readout__trend" style={{ color: trend.color }}>
          {trend.arrow} {trend.delta}
        </div>
      )}
    </div>
  );
}

/**
 * Le relevé des constantes est un geste, pas un affichage automatique :
 * tant que le stagiaire n'a pas « posé le scope », l'écran reste muet.
 * C'est le comportement de la v3, conservé parce qu'il est pédagogiquement
 * juste — on ne connaît pas une SpO₂ qu'on n'est pas allé chercher.
 */
export function Scope({
  vitals,
  attached,
  onAttach,
  required = false,
  patientRef,
  previous,
  onDetach,
}: {
  vitals: Vitals | undefined;
  attached: boolean;
  onAttach: () => void;
  /** Au PMA, trier sans avoir évalué n'a pas de sens : le relevé est exigible. */
  required?: boolean;
  patientRef?: string | null;
  /** Dernier relevé du même patient, s'il a déjà été évalué. */
  previous?: Vitals | null;
  /** Repli du scope, hors PMA où il est exigé. */
  onDetach?: () => void;
}) {
  if (!vitals) return null;

  const rhythm = vitals.ecg as EcgRhythm;
  const bp = vitals.bp ? `${vitals.bp.systolic}/${vitals.bp.diastolic}` : null;
  const isRecheck = Boolean(previous);
  const patientLabel = patientRef ? `Patient ${patientRef}` : 'Patient';

  const summary = attached
    ? `${patientLabel}. Fréquence cardiaque ${vitals.hr ?? 'non mesurable'}. ` +
      `Saturation ${vitals.spo2 ?? 'non mesurable'} pour cent. ` +
      `Tension ${bp ?? 'non mesurable'}. Fréquence respiratoire ${vitals.rr ?? 'non mesurable'}. ` +
      `Glasgow ${vitals.gcs ?? 'non applicable'}. Rythme ${RHYTHM_LABEL[rhythm]}.` +
      (isRecheck ? ' Deuxième relevé : les écarts avec le précédent sont indiqués.' : '')
    : required
      ? `${patientLabel}. Constantes non relevées — évaluation requise avant de trier.`
      : 'Scope non posé.';

  return (
    <section className="scope" aria-label="Moniteur multiparamétrique">
      <div className="scope__bar">
        {/* Au PMA le patient change à chaque question : l'identifier en
            permanence évite d'attribuer à l'un les constantes d'un autre. */}
        <span className="scope__patient">{patientLabel}</span>
        {attached ? (
          <span className="scope__live">Tracé simulé</span>
        ) : required ? (
          <span className="scope__flag scope__flag--required">Relevé requis</span>
        ) : (
          <span className="scope__flag">Aide facultative</span>
        )}
      </div>

      {/* Résumé textuel : le canvas est décoratif pour un lecteur d'écran. */}
      <p className="sr-only" role="status">
        {summary}
      </p>

      {!attached ? (
        <div className="scope__gate">
          <p style={{ marginBottom: required ? '0.4rem' : '1rem' }}>
            {required ? 'Patient non évalué.' : 'Aucune constante relevée.'}
          </p>
          {required && (
            <p style={{ marginBottom: '1rem', fontSize: '0.78rem', color: '#8ba3b1' }}>
              Le triage se décide sur des constantes, pas sur une impression.
            </p>
          )}
          <button type="button" className="btn btn--hivis" onClick={onAttach}>
            {required ? 'Évaluer le patient' : 'Poser le scope'}
          </button>
        </div>
      ) : (
        <>
          {isRecheck && <p className="scope__recheck">Deuxième relevé · écart avec le précédent</p>}
          {!required && !isRecheck && (
            <p className="scope__hint">Appui à l'évaluation — non requis pour répondre</p>
          )}

          <div className="scope__traces">
            <TraceCanvas kind="ecg" rhythm={rhythm} hr={vitals.hr} color="var(--scope-ecg)" label="II" />
            <TraceCanvas kind="pleth" rhythm={rhythm} hr={vitals.hr} color="var(--scope-pleth)" label="SpO₂" />
          </div>

          <div className="scope__readouts">
            <Readout label="FC" param="hr" value={vitals.hr} previous={previous?.hr} unit="/min" color="var(--scope-ecg)" />
            <Readout label="SpO₂" param="spo2" value={vitals.spo2} previous={previous?.spo2} unit="%" color="var(--scope-pleth)" />
            <Readout label="PNI" value={bp} unit="mmHg" color="var(--scope-bp)" />
            <Readout label="FR" param="rr" value={vitals.rr} previous={previous?.rr} unit="/min" color="var(--scope-rr)" />
            <Readout label="GCS" param="gcs" value={vitals.gcs} previous={previous?.gcs} color="var(--scope-ecg)" />
          </div>

          <div className="scope__bar" style={{ borderTop: '1px solid #16242e', borderBottom: 'none' }}>
            <span>{RHYTHM_LABEL[rhythm]}</span>
            {vitals.state && <span style={{ textTransform: 'none' }}>{vitals.state}</span>}
          </div>

          {!required && onDetach && (
            <div className="scope__bar" style={{ borderBottom: 'none', justifyContent: 'center' }}>
              <button type="button" className="scope__toggle" onClick={onDetach}>
                Débrancher le scope
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
