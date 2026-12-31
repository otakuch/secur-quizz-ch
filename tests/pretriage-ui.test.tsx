// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, act, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SimulationHub, IncidentExercise } from '../src/routes/Incident';
import { incidentCatalog, loadIncident } from '../src/content/incidents';
import { startTriage, IncidentDefinitionSchema, initIncident, learnerView } from '../src/engine/incident';
import type { Difficulty } from '../src/engine/difficulty';

afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe('scénarios de pré-triage simplifié', () => {
  it('présente dix contextes distincts et vérifie leur corpus', async () => {
    expect(incidentCatalog.map((c) => c.id)).toEqual(['MCI-001','MCI-002','MCI-004','MCI-005','MCI-006','MCI-007','MCI-008','MCI-009','MCI-010','MCI-011']);
    const categories = new Set<string>();
    for (const row of incidentCatalog) {
      const def = await loadIncident(row.id);
      expect(def.patients.length).toBe(row.patientCount);
      expect(def.reviewed).toBe(false);
      expect(def.doctrineRef.reviewed).toBe(false);
      def.patients.forEach((p) => p.stages.forEach((s) => categories.add(startTriage(s.facts).category)));
    }
    expect([...categories].sort()).toEqual(['jaune','noir','rouge','vert']);
  });

  it('permet de choisir un scénario et tire un autre contexte que le dernier', async () => {
    const user = userEvent.setup();
    const open = vi.fn();
    render(<SimulationHub onIncident={open} onExit={() => {}} previousIncidentId="MCI-001" difficulty="decouverte" onDifficulty={() => {}} />);
    expect(screen.getByRole('option', { name: /^Accident lors d'un événement public$/ })).toBeTruthy();
    expect(screen.queryByRole('option', { name: /victimes/ })).toBeNull();
    await user.selectOptions(screen.getByLabelText('Scénario de pré-triage'), 'MCI-006');
    await user.click(screen.getByRole('button', { name: "Ouvrir l'exercice de démonstration" }));
    expect(open).toHaveBeenLastCalledWith('MCI-006');
    vi.spyOn(Math, 'random').mockReturnValue(0);
    await user.click(screen.getByRole('button', { name: 'Scénario aléatoire' }));
    expect(open).toHaveBeenLastCalledWith('MCI-002');
  });

  it('ouvre un scénario alternatif à son rythme par défaut', async () => {
    const user = userEvent.setup();
    render(<IncidentExercise incidentId="MCI-006" onExit={() => {}} />);
    expect(await screen.findByRole('heading', { name: "Accident lors d'un événement public" })).toBeTruthy();
    expect((screen.getByRole('checkbox', { name: /Mode chronométré/ }) as HTMLInputElement).checked).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Commencer' }));
    expect(screen.getAllByText('À classer')).toHaveLength(5);
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.queryByText(/victimes validées/i)).toBeNull();
    expect(screen.queryByRole('timer')).toBeNull();
    expect(screen.getAllByText('Non examiné')).toHaveLength(6);
  });
  it('adapte les effectifs par difficulté et conserve une simulation reproductible', async () => {
    const limits = { decouverte: [3, 5], confirme: [6, 8], expert: [9, 12] } as const;
    for (const row of incidentCatalog) {
      for (const difficulty of Object.keys(limits) as Difficulty[]) {
        const counts = new Set<number>();
        const [min, max] = limits[difficulty];
        for (let seed = 1; seed <= 30; seed++) {
          const base = await loadIncident(row.id, 'decouverte', seed);
          const def = await loadIncident(row.id, difficulty, seed);
          counts.add(def.patients.length);
          expect(def.patients.length).toBeGreaterThanOrEqual(min);
          expect(def.patients.length).toBeLessThanOrEqual(max);
          expect(new Set(def.patients.map((p) => p.id)).size).toBe(def.patients.length);
          expect(def.patients.slice(0, base.patients.length)).toEqual(base.patients);
          expect(def.events).toEqual(base.events);
          expect(IncidentDefinitionSchema.safeParse(def).success).toBe(true);
          expect(await loadIncident(row.id, difficulty, seed)).toEqual(def);
          expect(learnerView(def, initIncident(def, seed)).patients).toHaveLength(def.patients.length);
        }
        if (difficulty !== 'decouverte') expect(counts.size).toBeGreaterThan(1);
      }
    }
  });

  it.each([['confirme', 2, 12_000], ['expert', 1, 7_000]] as const)('distribue progressivement les dossiers au niveau %s', async (difficulty, initial, interval) => {
    render(<IncidentExercise incidentId="MCI-001" difficulty={difficulty} onExit={() => {}} />);
    const start = await screen.findByRole('button', { name: 'Commencer' });
    vi.useFakeTimers();
    fireEvent.click(start);
    const list = () => within(screen.getByRole('region', {name: /Victimes/})).queryAllByRole('button');
    expect(list()).toHaveLength(initial);
    const final = screen.getByRole('button', {name:'Valider mes choix'}) as HTMLButtonElement;
    expect(final.disabled).toBe(true);
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.queryByText(/victimes validées/i)).toBeNull();
    expect(screen.queryByRole('timer')).toBeNull();
    const first = list()[0].querySelector('.victim__id')!.textContent!;
    fireEvent.click(screen.getByRole('button', {name: /^ROUGE/}));
    expect(list()).toHaveLength(initial); // le choix seul ne transmet rien
    fireEvent.click(screen.getByRole('button', {name: '3. Valider la catégorie'}));
    expect(list().some(b => b.textContent!.includes(first))).toBe(false);
    expect(final.disabled).toBe(true);
    const remaining = list().length;
    fireEvent.click(screen.getByRole('button', {name: 'Pause'}));
    act(() => vi.advanceTimersByTime(interval + 2000));
    expect(list()).toHaveLength(remaining);
    fireEvent.click(screen.getByRole('button', {name: 'Reprendre'}));
    act(() => vi.advanceTimersByTime(remaining ? interval : 2000));
    expect(list()).toHaveLength(remaining + 1);
    expect(screen.getByText(/Nouvelle victime disponible/)).toBeTruthy();

    // Traiter toute la file sans devoir attendre le délai normal lorsque la
    // file est vide ; le résultat conserve les dossiers transmis.
    let iterations = 0;
    while (final.disabled && iterations++ < 15) {
      if (!list().length) act(() => vi.advanceTimersByTime(2000));
      fireEvent.click(screen.getByRole('button', {name: /^ROUGE/}));
      fireEvent.click(screen.getByRole('button', {name: '3. Valider la catégorie'}));
    }
    expect(final.disabled).toBe(false);
    expect(list()).toHaveLength(0);
    fireEvent.click(final);
    expect(screen.getByText('Victime par victime')).toBeTruthy();
    expect(screen.getByText(new RegExp(first + ' ·'))).toBeTruthy();
    expect(screen.getByText(/Décision/)).toBeTruthy();
  });
});
