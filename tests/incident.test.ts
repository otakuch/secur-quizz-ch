import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import {
  IncidentDefinitionSchema,
  debrief,
  dispatch,
  initIncident,
  learnerView,
  replay,
  startTriage,
  stateAt,
  type Command,
  type IncidentState,
  examsFor,
} from '../src/engine/incident';
import { regionOf } from '../src/features/anatomy3d/regions';

const def = IncidentDefinitionSchema.parse(JSON.parse(fs.readFileSync('content/incidents/MCI-001.json', 'utf8')));
let n = 0;
const cmd = (c: Record<string, unknown>): Command =>
  ({ id: `c${n++}`, actorId: 'u1', role: 'secouriste', ...c }) as Command;
const run = (cmds: Command[], seed = 7) => replay(def, seed, cmds);
const must = (s: IncidentState, c: Command) => {
  const r = dispatch(def, s, c);
  if (!r.ok) throw new Error(r.reason);
  return r.state;
};

describe('référentiel START', () => {
  const base = { walks: false, breathes: true, breathesAfterAirway: false, respiratoryRate: 20, radialPulse: true, obeysCommands: true };
  it('suit l’algorithme dans l’ordre', () => {
    expect(startTriage({ ...base, walks: true, respiratoryRate: 40 }).category).toBe('vert');
    expect(startTriage({ ...base, breathes: false }).category).toBe('noir');
    expect(startTriage({ ...base, breathes: false, breathesAfterAirway: true }).category).toBe('rouge');
    expect(startTriage({ ...base, respiratoryRate: 31 }).category).toBe('rouge');
    expect(startTriage({ ...base, respiratoryRate: 30 }).category).toBe('jaune');
    expect(startTriage({ ...base, radialPulse: false }).category).toBe('rouge');
    expect(startTriage({ ...base, obeysCommands: false }).category).toBe('rouge');
    expect(startTriage(base).path.at(-1)).toBe('Ordres simples : exécutés');
  });
});

describe('incident MCI-001 : contenu', () => {
  it('reste un brouillon non relu, avec une doctrine non relue', () => {
    expect(def.status).toBe('draft');
    expect(def.reviewed).toBe(false);
    expect(def.doctrineRef.reviewed).toBe(false);
  });
  it('refuse reviewed: true sans le statut « reviewed »', () => {
    const raw = JSON.parse(fs.readFileSync('content/incidents/MCI-001.json', 'utf8'));
    expect(IncidentDefinitionSchema.safeParse({ ...raw, reviewed: true }).success).toBe(false);
  });
});

describe('moteur d’incident', () => {
  it('est déterministe : mêmes commandes, même état', () => {
    const cmds = [
      cmd({ type: 'START' }),
      cmd({ type: 'EXAMINE', patientId: 'V-02', exam: 'respiration' }),
      cmd({ type: 'ADVANCE_TIME', deltaMs: 95_000 }),
      cmd({ type: 'CLASSIFY', patientId: 'V-02', category: 'rouge' }),
      cmd({ type: 'ADVANCE_TIME', deltaMs: 250_000 }),
    ];
    expect(run(cmds)).toEqual(run(cmds));
    expect(JSON.stringify(run(cmds))).toBe(JSON.stringify(run(cmds)));
    expect(run(cmds, 8).order).not.toBeUndefined();
  });

  it('ne mute jamais l’état reçu et rejette avec un motif', () => {
    const s0 = initIncident(def, 1);
    const frozen = JSON.stringify(s0);
    const r = dispatch(def, s0, cmd({ type: 'EXAMINE', patientId: 'V-01', exam: 'pouls' }));
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toMatch(/pas en cours/);
    expect(JSON.stringify(s0)).toBe(frozen);
    const s1 = must(s0, cmd({ type: 'START' }));
    expect(dispatch(def, s1, cmd({ type: 'EXAMINE', patientId: 'V-99', exam: 'pouls' })).ok).toBe(false);
    expect(dispatch(def, s1, cmd({ type: 'ADVANCE_TIME', deltaMs: -5 })).ok).toBe(false);
    expect(dispatch(def, s1, cmd({ type: 'START' })).ok).toBe(false);
  });

  it('une commande rejouée n’agit qu’une fois ; une révision périmée est refusée', () => {
    const s1 = must(initIncident(def, 1), cmd({ type: 'START' }));
    const c = cmd({ type: 'EXAMINE', patientId: 'V-01', exam: 'pouls' });
    const s2 = must(s1, c);
    expect(must(s2, c)).toBe(s2);
    expect(dispatch(def, s2, cmd({ type: 'PAUSE', expectedRevision: 0 })).ok).toBe(false);
  });

  it('la pause gèle le temps et les événements', () => {
    let s = must(initIncident(def, 1), cmd({ type: 'START' }));
    s = must(s, cmd({ type: 'PAUSE' }));
    expect(dispatch(def, s, cmd({ type: 'ADVANCE_TIME', deltaMs: 400_000 })).ok).toBe(false);
    expect(s.simTimeMs).toBe(0);
    expect(s.firedEvents).toEqual([]);
  });

  it('déclenche un événement à la milliseconde exacte, une seule fois, dans un ordre stable', () => {
    let s = must(initIncident(def, 1), cmd({ type: 'START' }));
    s = must(s, cmd({ type: 'ADVANCE_TIME', deltaMs: 89_999 }));
    expect(s.firedEvents).toEqual([]);
    s = must(s, cmd({ type: 'ADVANCE_TIME', deltaMs: 1 }));
    expect(s.firedEvents).toEqual(['E-01']);
    s = must(s, cmd({ type: 'ADVANCE_TIME', deltaMs: 300_000 }));
    expect(s.firedEvents).toEqual(['E-01', 'E-02', 'E-03']);
    const times = s.log.map((e) => e.simTimeMs);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(s.log.map((e) => e.sequence)).toEqual(s.log.map((_, i) => i));
    expect(s.patients['V-01'].stage).toBe(1);
  });

  it('se termine à la durée prévue, puis refuse toute commande', () => {
    let s = must(initIncident(def, 1), cmd({ type: 'START' }));
    s = must(s, cmd({ type: 'ADVANCE_TIME', deltaMs: 10_000_000 }));
    expect(s.simTimeMs).toBe(def.durationMs);
    expect(s.status).toBe('ended');
    expect(dispatch(def, s, cmd({ type: 'CLASSIFY', patientId: 'V-01', category: 'rouge' })).ok).toBe(false);
  });

  it('rejeu : l’état à un instant se reconstruit depuis les commandes', () => {
    const cmds = [
      cmd({ type: 'START' }),
      cmd({ type: 'EXAMINE', patientId: 'V-03', exam: 'marche' }),
      cmd({ type: 'CLASSIFY', patientId: 'V-03', category: 'vert' }),
      cmd({ type: 'ADVANCE_TIME', deltaMs: 120_000 }),
    ];
    expect(stateAt(def, 3, cmds, 2).patients['V-03'].category).toBeNull();
    expect(stateAt(def, 3, cmds, 3).patients['V-03'].category).toBe('vert');
    expect(stateAt(def, 3, cmds, 4)).toEqual(replay(def, 3, cmds));
  });
});

describe('vue apprenant', () => {
  it('ne contient ni faits de triage, ni étape réelle, ni changement caché', () => {
    let s = must(initIncident(def, 1), cmd({ type: 'START' }));
    s = must(s, cmd({ type: 'ADVANCE_TIME', deltaMs: 310_000 }));
    const view = JSON.stringify(learnerView(def, s));
    expect(view).not.toMatch(/"facts"|"stage"|PATIENT_STAGE|respiratoryRate|obeysCommands|"hidden"/);
    // L'indice scénarisé, lui, est bien transmis.
    expect(view).toMatch(/ne me répond plus/);
  });

  it('ne montre un résultat qu’après l’examen, et suit l’état réel', () => {
    let s = must(initIncident(def, 1), cmd({ type: 'START' }));
    expect(learnerView(def, s).patients.every((p) => p.observations.length === 0 && p.category === null)).toBe(true);
    s = must(s, cmd({ type: 'EXAMINE', patientId: 'V-01', exam: 'ordres' }));
    s = must(s, cmd({ type: 'ADVANCE_TIME', deltaMs: 300_000 }));
    s = must(s, cmd({ type: 'EXAMINE', patientId: 'V-01', exam: 'ordres' }));
    const obs = learnerView(def, s).patients.find((p) => p.id === 'V-01')!.observations;
    expect(obs.map((o) => o.result)).toEqual([
      'Il serre votre main à la demande.',
      'Il ouvre les yeux à la voix, mais ne serre pas votre main.',
    ]);
  });
});

describe('débriefing calculé', () => {
  const perfect = () => [
    cmd({ type: 'START' }),
    ...(['V-01', 'V-02', 'V-03'] as const).flatMap((id) => [cmd({ type: 'EXAMINE', patientId: id, exam: 'marche' })]),
    cmd({ type: 'CLASSIFY', patientId: 'V-01', category: 'jaune' }),
    cmd({ type: 'CLASSIFY', patientId: 'V-02', category: 'rouge' }),
    cmd({ type: 'CLASSIFY', patientId: 'V-03', category: 'vert' }),
    cmd({ type: 'ADVANCE_TIME', deltaMs: 305_000 }),
  ];

  it('une victime aggravée et non réévaluée devient un sous-triage critique', () => {
    const d = debrief(def, run([...perfect(), cmd({ type: 'END' })]));
    expect(d.triage).toEqual({ correct: 2, total: 3 });
    expect(d.reevaluation).toEqual({ done: 0, total: 1 });
    const v1 = d.patients.find((p) => p.id === 'V-01')!;
    expect(v1).toMatchObject({ expected: 'rouge', given: 'jaune', verdict: 'sous-triage', changedAfterClassification: true });
    expect(d.critical).toEqual(['V-01 : classée JAUNE, attendu ROUGE']);
  });

  it('réévaluée et reclassée : tout est juste, sans erreur critique', () => {
    const d = debrief(
      def,
      run([
        ...perfect(),
        cmd({ type: 'EXAMINE', patientId: 'V-01', exam: 'ordres' }),
        cmd({ type: 'CLASSIFY', patientId: 'V-01', category: 'rouge' }),
        cmd({ type: 'END' }),
      ])
    );
    expect(d.triage).toEqual({ correct: 3, total: 3 });
    expect(d.reevaluation).toEqual({ done: 1, total: 1 });
    expect(d.critical).toEqual([]);
    expect(d.classifiedWithoutExam).toEqual({ count: 0, total: 4 });
  });

  it('compte les classements posés sans examen et les victimes non classées', () => {
    const d = debrief(def, run([cmd({ type: 'START' }), cmd({ type: 'CLASSIFY', patientId: 'V-03', category: 'rouge' }), cmd({ type: 'END' })]));
    expect(d.classifiedWithoutExam).toEqual({ count: 1, total: 1 });
    expect(d.patients.find((p) => p.id === 'V-03')!.verdict).toBe('sur-triage');
    expect(d.patients.find((p) => p.id === 'V-02')!.verdict).toBe('non classée');
    expect(d.critical).toContain('V-02 : victime ROUGE non classée');
  });
});

describe('régions du corps', () => {
  it('un examen lancé sur une mauvaise région est rejeté ; la région est consignée', () => {
    let s = must(initIncident(def, 1), cmd({ type: 'START' }));
    const bad = dispatch(def, s, cmd({ type: 'EXAMINE', patientId: 'V-02', exam: 'respiration', region: 'abdomen' }));
    expect(!bad.ok && bad.reason).toMatch(/ne se pratique pas/);
    s = must(s, cmd({ type: 'EXAMINE', patientId: 'V-02', exam: 'respiration', region: 'thorax' }));
    expect(s.patients['V-02'].observations[0]).toMatchObject({ region: 'thorax', exam: 'respiration' });
    expect(examsFor('thorax')).toEqual(['respiration', 'saignement']);
    expect(examsFor('membre_sup_gauche')).toEqual(['pouls', 'saignement']);
  });

  it('le côté est celui du patient (gauche = +x), quelle que soit la vue', () => {
    expect(regionOf({ x: 0, y: 1.6 })).toBe('tete_cou');
    expect(regionOf({ x: 0.05, y: 1.3 })).toBe('thorax');
    expect(regionOf({ x: -0.05, y: 1.05 })).toBe('abdomen');
    expect(regionOf({ x: 0, y: 0.9 })).toBe('bassin');
    expect(regionOf({ x: 0.25, y: 1.1 })).toBe('membre_sup_gauche');
    expect(regionOf({ x: -0.25, y: 1.1 })).toBe('membre_sup_droit');
    expect(regionOf({ x: 0.09, y: 0.5 })).toBe('membre_inf_gauche');
    expect(regionOf({ x: -0.09, y: 0.5 })).toBe('membre_inf_droit');
    // Sous les mains, un point très latéral reste un membre inférieur.
    expect(regionOf({ x: -0.2, y: 0.4 })).toBe('membre_inf_droit');
  });
});

describe('arrivées progressives au pré-triage', () => {
  it('garde la file déterministe, masque les arrivées futures et empêche leur examen', () => {
    const initial = initIncident(def, 13, 'expert');
    expect(initial.arrivedIds).toEqual(['V-01']); // dossier évolutif prioritaire
    let s = must(initial, cmd({type:'START'}));
    const hidden = s.order.find(id => !s.arrivedIds.includes(id))!;
    expect(learnerView(def,s).patients.map(p => p.id)).not.toContain(hidden);
    expect(learnerView(def,s).pendingArrivals).toBe(true);
    expect(dispatch(def,s,cmd({type:'EXAMINE',patientId:hidden,exam:'marche'})).ok).toBe(false);
    expect(dispatch(def,s,cmd({type:'CLASSIFY',patientId:hidden,category:'vert'})).ok).toBe(false);
    const arrive = cmd({type:'ARRIVE_NEXT'});
    s = must(s,arrive);
    expect(s.arrivedIds).toHaveLength(2);
    expect(s.arrivedIds).toContain(hidden);
    expect(must(s,arrive)).toBe(s);
    expect(s.log.at(-1)).toMatchObject({type:'ARRIVED',patientId:hidden});
  });

  it('transmet la fiche validée, la rappelle si elle évolue et bloque la fin prématurée', () => {
    let s = must(initIncident(def, 13, 'confirme'), cmd({type:'START'}));
    s = must(s,cmd({type:'CLASSIFY',patientId:'V-01',category:'jaune'}));
    expect(learnerView(def,s).patients.find(p => p.id === 'V-01')!.needsAssessment).toBe(false);
    expect(dispatch(def,s,cmd({type:'EXAMINE',patientId:'V-01',exam:'marche'})).ok).toBe(false);
    expect(dispatch(def,s,cmd({type:'END'})).ok).toBe(false);
    s = must(s,cmd({type:'ADVANCE_TIME',deltaMs:305_000}));
    expect(learnerView(def,s).patients.find(p => p.id === 'V-01')!.needsAssessment).toBe(true);
    s = must(s,cmd({type:'CLASSIFY',patientId:'V-01',category:'rouge'}));
    expect(learnerView(def,s).patients.find(p => p.id === 'V-01')!.needsAssessment).toBe(false);
    expect(debrief(def,s).patients.find(p => p.id === 'V-01')!.given).toBe('rouge');
  });

  it('gèle les arrivées en pause, permet le rejeu et n’évalue pas les dossiers jamais arrivés', () => {
    const cmds = [cmd({type:'START'}),cmd({type:'ARRIVE_NEXT'}),cmd({type:'PAUSE'})];
    let s = replay(def,7,cmds,'expert');
    expect(dispatch(def,s,cmd({type:'ARRIVE_NEXT'})).ok).toBe(false);
    s = must(s,cmd({type:'RESUME'}));
    s = must(s,cmd({type:'ADVANCE_TIME',deltaMs:def.durationMs}));
    expect(debrief(def,s).triage.total).toBe(2);
    expect(debrief(def,s).patients).toHaveLength(2);
    expect(stateAt(def,7,cmds,1,'expert').arrivedIds).toHaveLength(1);
    expect(stateAt(def,7,cmds,3,'expert')).toEqual(replay(def,7,cmds,'expert'));
  });
});
