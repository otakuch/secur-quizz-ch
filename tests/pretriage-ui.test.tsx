// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CatastropheHub, IncidentExercise } from '../src/routes/Incident';
import { incidentCatalog, loadIncident } from '../src/content/incidents';
import { startTriage } from '../src/engine/incident';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('scénarios de pré-triage simplifié', () => {
  it('présente cinq contextes distincts et vérifie leur corpus', async () => {
    expect(incidentCatalog.map((c) => c.id)).toEqual(['MCI-001','MCI-002','MCI-004','MCI-005','MCI-006']);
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
    render(<CatastropheHub onQuiz={() => {}} onIncident={open} onExit={() => {}} previousIncidentId="MCI-001" />);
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
    expect(screen.queryByRole('timer')).toBeNull();
    expect(screen.getAllByText('Non examiné')).toHaveLength(6);
  });
});
