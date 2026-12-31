// @vitest-environment jsdom
import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import { render, screen, waitFor, cleanup, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../src/App';

beforeAll(() => {
  // jsdom ne fournit ni canvas 2D, ni ResizeObserver, ni matchMedia :
  // le scope doit se dégrader sans planter.
  (globalThis as any).ResizeObserver = class {
    observe() {} unobserve() {} disconnect() {}
  };
  window.matchMedia = ((q: string) => ({
    matches: false, media: q, onchange: null,
    addListener() {}, removeListener() {}, addEventListener() {},
    removeEventListener() {}, dispatchEvent: () => false,
  })) as any;
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

/** Franchit l'écran de niveau, préalable à tout parcours. */
async function pickLevel(user: ReturnType<typeof userEvent.setup>, label = 'Secouriste') {
  const intro = screen.queryByRole('button', { name: "Commencer l'entraînement" });
  if (intro) await user.click(intro);
  await user.click(screen.getByRole('button', { name: new RegExp(label) }));
}


/** Lance un scénario IAS 3 et franchit son briefing clinique. */
async function startIas3(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getAllByRole('button', { name: /^Quiz$/ })[0]);
    await user.click(screen.getByRole('button', { name: 'Lancer un scénario IAS 3' }));
  await waitFor(() => screen.getByText('Engager'));
  await user.click(screen.getByText('Engager'));
  await waitFor(() => screen.getByRole('progressbar'));
}

/** Ouvre l'écran Entraînement, où vit le rejeu par code de session. */
async function openTraining(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getAllByRole('button', { name: /^Quiz$/ })[0]);
  await waitFor(() => screen.getByLabelText('Code de session'));
}

/** Répond à toutes les questions de la session ouverte, jusqu'au débriefing. */
async function answerAll(user: ReturnType<typeof userEvent.setup>) {
  for (let i = 0; i < 40; i++) {
    const choices = screen
      .getAllByRole('button')
      .filter((b) => b.className.includes('choice') && !(b as HTMLButtonElement).disabled);
    if (choices.length === 0) break;
    await user.click(choices[0]);
    const validate = screen.queryByRole('button', { name: /^Valider/ });
    if (validate) await user.click(validate);
    const next = screen.queryByRole('button', { name: /Question suivante|Voir le débriefing/ });
    if (!next) break;
    await user.click(next);
  }
  await waitFor(() => screen.getByText(/Débriefing ·/));
}

describe('sessions multiples et séance de groupe', () => {
  it('conserve une session en cours après un rechargement', async () => {
    const user = userEvent.setup();
    const first = render(<App />);
    await pickLevel(user);
    await startIas3(user);
    const choices = screen.getAllByRole('button').filter((b) => b.className.includes('choice'));
    await user.click(choices[0]);
    first.unmount();

    render(<App />);
    expect(screen.getByRole('button', { name: 'Reprendre' })).toBeDefined();
    expect(screen.getByText(/1 réponse\(s\) sur/)).toBeDefined();
  });

  it('mène deux sessions de front sans que l’une écrase l’autre', async () => {
    const user = userEvent.setup();
    render(<App />);
    await pickLevel(user);
    await startIas3(user);
    await user.click(screen.getAllByRole('button', { name: /^Accueil$/ })[0]);
    await user.click(screen.getAllByRole('button', { name: /^Quiz$/ })[0]);
    await user.click(screen.getByRole('button', { name: 'Lancer un scénario catastrophe' }));
    await waitFor(() => screen.getByText('Engager'));
    await user.click(screen.getAllByRole('button', { name: /^Accueil$/ })[0]);
    expect(screen.getAllByRole('button', { name: 'Reprendre' })).toHaveLength(2);
  });

  it('séance : le formateur crée, le participant joue, le tableau classe', async () => {
    const user = userEvent.setup();
    render(<App />);
    await pickLevel(user);

    // Formateur
    await user.click(screen.getAllByRole('button', { name: /^Séance$/ })[0]);
    await user.click(screen.getByRole('tab', { name: 'Animer' }));
    await user.click(screen.getByRole('radio', { name: 'Urgence individuelle' }));
    await user.click(screen.getByRole('button', { name: 'Créer la séance' }));
    const seanceCode = document.querySelector('.sq-board__seance')!.textContent!;
    expect(seanceCode).toMatch(/^[2-9A-Z]{3}-[2-9A-Z]{3}-[2-9A-Z]{3}$/);

    // Participant (même appareil pour le test)
    await user.click(screen.getByRole('tab', { name: 'Rejoindre' }));
    await user.type(screen.getByLabelText('Code de séance'), seanceCode);
    await user.type(screen.getByLabelText('Pseudo'), 'Léa');
    await user.click(screen.getByRole('button', { name: 'Rejoindre la séance' }));
    await waitFor(() => screen.getByText('Engager'));
    await user.click(screen.getByText('Engager'));
    await answerAll(user);
    const resultCode = screen.getByTestId('result-code').textContent!;
    expect(resultCode.length).toBeGreaterThan(20);

    // Retour au tableau du formateur
    await user.click(screen.getAllByRole('button', { name: /^Séance$/ })[0]);
    await user.click(screen.getByRole('tab', { name: 'Animer' }));
    await user.type(screen.getByLabelText('Codes de résultat reçus'), resultCode);
    await user.click(screen.getByRole('button', { name: 'Ajouter au tableau' }));
    await waitFor(() => expect(screen.getByRole('rowheader', { name: 'Léa' })).toBeDefined());
    expect(screen.queryByText(/code\(s\) écarté/)).toBeNull();
  });
});

describe('parcours utilisateur', () => {
  it('présente un accès compte sans simuler une connexion lorsque le serveur est absent', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Connexion' }));
    expect(screen.getByRole('heading', { name: 'Votre compte SECUR-QUIZ' })).toBeDefined();
    expect(screen.getByText(/service de connexion n'est pas encore configuré/)).toBeDefined();
    expect(screen.queryByLabelText('Mot de passe')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Continuer en invité' }));
    expect(screen.getByRole('heading', { name: /S’entraîner avant.*d’intervenir/ })).toBeDefined();
  });
  it('présente les modules puis demande le cadre de pratique au premier lancement', async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.getByRole('heading', { name: /S’entraîner avant.*d’intervenir/ })).toBeDefined();
    expect(screen.getByRole('heading', { name: 'Urgence individuelle' })).toBeDefined();
    expect(screen.getByRole('heading', { name: 'Médecine de catastrophe' })).toBeDefined();
    expect(screen.getByRole('heading', { name: 'Révision active' })).toBeDefined();
    expect(localStorage.getItem('sq_level')).toBeNull();
    await user.click(screen.getByRole('button', { name: "Commencer l'entraînement" }));
    expect(screen.getByRole('heading', { name: "Votre cadre d'intervention" })).toBeDefined();
    expect(screen.getByText('Secouriste')).toBeDefined();
    expect(screen.getByText('Professionnel de la santé')).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'Retour à la présentation' }));
    expect(screen.getByRole('heading', { name: /S’entraîner avant.*d’intervenir/ })).toBeDefined();
  });

  it('permet de consulter la présentation sans perdre son cadre enregistré', async () => {
    const user = userEvent.setup();
    localStorage.setItem('sq_level', 'secouriste');
    render(<App />);
    expect(screen.getByText(/Décider vite/i)).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'Présentation' }));
    expect(screen.getByRole('heading', { name: /S’entraîner avant.*d’intervenir/ })).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'Accéder au tableau de bord' }));
    expect(screen.getByText(/Décider vite/i)).toBeDefined();
    expect(localStorage.getItem('sq_level')).toBe('secouriste');
  });

  it('mémorise le niveau et n’en redemande pas au lancement suivant', async () => {
    const user = userEvent.setup();
    const first = render(<App />);
    await pickLevel(user);
    expect(screen.getByText(/Décider vite/i)).toBeDefined();
    first.unmount();
    render(<App />);
    expect(screen.getByText(/Décider vite/i)).toBeDefined();
  });

  it('affiche l’accueil avec les deux modes', async () => {
    const user = userEvent.setup();
    render(<App />);
    await pickLevel(user);
    expect(screen.getByText(/Décider vite/i)).toBeDefined();
    expect(screen.getByRole('heading', { name: 'SECUR-QUIZ' })).toBeDefined();
    expect(screen.getByRole('heading', { name: 'SECUR-SIM' })).toBeDefined();
  });

  it('lance un scénario IAS 3 et affiche une question avec ses propositions', async () => {
    const user = userEvent.setup();
    render(<App />);
    await pickLevel(user);
    await startIas3(user);
    const choices = screen.getAllByRole('button').filter(b => b.className.includes('choice'));
    expect(choices.length).toBeGreaterThanOrEqual(2);
  });

  it('corrige la réponse et propose de continuer', async () => {
    const user = userEvent.setup();
    render(<App />);
    await pickLevel(user);
    await startIas3(user);
    const choices = screen.getAllByRole('button').filter(b => b.className.includes('choice'));
    await user.click(choices[0]);
    await waitFor(() => {
      expect(screen.getByText(/Conduite (adaptée|à revoir)/)).toBeDefined();
    });
    expect(screen.getByText(/Question suivante|Voir le débriefing/)).toBeDefined();
  });

  it('n’affiche aucune constante tant que le scope n’est pas posé', async () => {
    const user = userEvent.setup();
    render(<App />);
    await pickLevel(user);
    await startIas3(user);
    expect(screen.getByText('Poser le scope')).toBeDefined();
    expect(screen.queryByText('FC')).toBeNull();
    await user.click(screen.getByText('Poser le scope'));
    expect(screen.getByText('FC')).toBeDefined();
  });

  it('applique un code de session aux deux modes', async () => {
    const user = userEvent.setup();
    render(<App />);
    await pickLevel(user);
    await openTraining(user);
    await user.type(screen.getByLabelText('Code de session'), '2222223');
    await user.click(screen.getByRole('button', { name: /Appliquer le code/ }));
    expect(screen.getByText(/Code appliqué/)).toBeDefined();
    // Le code n'impose pas le mode : la catastrophe reste accessible.
    await user.click(screen.getByRole('button', { name: /Lancer un scénario catastrophe/ }));
    await waitFor(() => expect(screen.getByText('Engager')).toBeDefined());
  });

  it('signale un code de session invalide', async () => {
    const user = userEvent.setup();
    render(<App />);
    await pickLevel(user);
    await openTraining(user);
    await user.type(screen.getByLabelText('Code de session'), 'AAA1AAA');
    await user.click(screen.getByRole('button', { name: /Appliquer le code/ }));
    expect(screen.getByRole('alert')).toBeDefined();
  });

  it('permet de revenir changer de niveau depuis l’accueil', async () => {
    const user = userEvent.setup();
    render(<App />);
    await pickLevel(user);
    await user.click(screen.getByText('Changer de niveau'));
    expect(screen.getByText(/cadre d'intervention/i)).toBeDefined();
  });

  it('verrouille les réponses au PMA tant que le patient n’est pas évalué', async () => {
    const user = userEvent.setup();
    render(<App />);
    await pickLevel(user, 'Professionnel');

    // Graine fixée : sans elle, le scénario tiré varie et le test devient
    // instable selon la structure du cas.
    await openTraining(user);
    await user.type(screen.getByLabelText('Code de session'), '2222223');
    await user.click(screen.getByRole('button', { name: /Appliquer le code/ }));
    await user.click(screen.getByRole('button', { name: /Lancer un scénario catastrophe/ }));
    await waitFor(() => screen.getByText('Engager'));
    await user.click(screen.getByText('Engager'));
    await waitFor(() => screen.getByRole('progressbar'));

    // Avance jusqu'à la première question PMA avec patient.
    for (let i = 0; i < 20; i++) {
      if (screen.queryByText('Évaluer le patient')) break;

      // Un scope facultatif peut être présent : on l'ignore et on répond.
      const choices = screen.getAllByRole('button').filter((b) => b.className.includes('choice'));
      const active = choices.filter((b) => !(b as HTMLButtonElement).disabled);
      if (active.length === 0) break;
      await user.click(active[0]);

      // Les questions à réponses multiples demandent une validation explicite.
      const validate = screen.queryByRole('button', { name: /^Valider/ });
      if (validate) await user.click(validate);

      const next = screen.queryByRole('button', { name: /Question suivante|Voir le débriefing/ });
      if (!next) break;
      await user.click(next);
    }

    expect(screen.getByText('Évaluer le patient')).toBeDefined();

    // Les propositions existent mais sont inertes.
    const locked = screen.getAllByRole('button').filter((b) => b.className.includes('choice'));
    expect(locked.length).toBeGreaterThan(0);
    expect(locked.every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
    expect(screen.getByText(/Évaluez le patient avant de décider/)).toBeDefined();

    // Après évaluation, la décision redevient possible.
    await user.click(screen.getByText('Évaluer le patient'));
    const unlocked = screen.getAllByRole('button').filter((b) => b.className.includes('choice'));
    expect(unlocked.every((b) => !(b as HTMLButtonElement).disabled)).toBe(true);
  });

  it('ouvre la révision et retourne une carte', async () => {
    const user = userEvent.setup();
    render(<App />);
    await pickLevel(user);
    await user.click(screen.getByText('Cartes'));
    await waitFor(() => expect(screen.getByText(/Restituer, pas reconnaître/)).toBeDefined());

    await user.click(await screen.findByRole('button', { name: /Tous les thèmes/ }));
    await user.click(screen.getByRole('button', { name: /Commencer/ }));
    await waitFor(() => expect(screen.getByText('Retourner la carte')).toBeDefined());

    // Les deux faces coexistent dans le DOM — c'est ce qui permet la
    // rotation. Ce qui compte est que le verso soit inaccessible tant que
    // la carte n'est pas retournée : masqué aux lecteurs d'écran et hors
    // d'atteinte du clavier.
    const back = document.querySelector('.card-flip__face--back')!;
    expect(back.getAttribute('aria-hidden')).toBe('true');
    // `aria-hidden` sort ces boutons de l'arbre d'accessibilité : on les
    // interroge donc via le DOM, et non par rôle.
    const backButtons = [...back.querySelectorAll('button')];
    expect(backButtons.length).toBeGreaterThan(0);
    expect(backButtons.every((b) => b.disabled)).toBe(true);
    expect(document.querySelector('.card-flip')!.getAttribute('data-face')).toBe('front');

    await user.click(screen.getByText('Retourner la carte'));
    expect(document.querySelector('.card-flip')!.getAttribute('data-face')).toBe('back');
    expect(back.getAttribute('aria-hidden')).toBe('false');
    expect([...back.querySelectorAll('button')].every((b) => b.disabled)).toBe(false);
    expect(screen.getByRole('button', { name: /Acquis/ })).toBeDefined();
  });

  it('révision : un thème est à choisir, et chaque carte rappelle la situation du scénario', async () => {
    const user = userEvent.setup();
    render(<App />);
    await pickLevel(user);
    await user.click(screen.getByText('Cartes'));
    const startBtn = await screen.findByRole('button', { name: /Commencer/ });
    // Sans thème choisi, pas de paquet : c'était le mélange par défaut qui
    // déroutait les premiers testeurs.
    expect((startBtn as HTMLButtonElement).disabled).toBe(true);
    const theme = screen
      .getAllByRole('button')
      .find((b) => b.classList.contains('fc-theme') && !b.classList.contains('fc-theme--all'))!;
    await user.click(theme);
    expect(theme.getAttribute('aria-pressed')).toBe('true');
    expect((startBtn as HTMLButtonElement).disabled).toBe(false);
    await user.click(startBtn);
    await waitFor(() => screen.getByText('Retourner la carte'));
    const situation = document.querySelector('.card-flip__face--front .card__situation');
    expect(situation?.querySelector('.card__face-title')?.textContent).toBe('Situation');
    expect(situation?.querySelector('.card__situation-text')?.textContent?.length).toBeGreaterThan(0);
    expect(document.querySelector('.card-flip__face--back .card__ref-id')?.textContent).toMatch(/^Réf\. (IAS3|CAT)-/);
  });

  it('relance l’animation à chaque retournement', async () => {
    const user = userEvent.setup();
    render(<App />);
    await pickLevel(user);
    await user.click(screen.getByText('Cartes'));
    await waitFor(() => screen.getByRole('button', { name: /Commencer/ }));
    await user.click(await screen.findByRole('button', { name: /Tous les thèmes/ }));
    await user.click(screen.getByRole('button', { name: /Commencer/ }));
    await waitFor(() => screen.getByText('Retourner la carte'));

    const flip = () => document.querySelector('.card-flip')!;

    // Aucune animation avant le premier retournement : sinon le reflet
    // jouerait à l'affichage de chaque carte, sans que rien ne tourne.
    expect(flip().getAttribute('data-turn')).toBeNull();

    await user.click(screen.getByText('Retourner la carte'));
    const first = flip().getAttribute('data-turn');
    expect(first).toBe('a');

    // Carte suivante puis retournement : le nom d'animation doit CHANGER,
    // faute de quoi le navigateur ne relance pas l'effet.
    await user.click(screen.getByRole('button', { name: /Acquis/ }));
    await waitFor(() => expect(flip().getAttribute('data-turn')).toBeNull());
    await user.click(screen.getByText('Retourner la carte'));
    expect(flip().getAttribute('data-turn')).toBe('a');
  });

  it('montre l’épaisseur du paquet et l’amincit vers la fin', async () => {
    const user = userEvent.setup();
    render(<App />);
    await pickLevel(user);
    await user.click(screen.getByText('Cartes'));
    await waitFor(() => screen.getByRole('button', { name: /Commencer/ }));
    await user.click(await screen.findByRole('button', { name: /Tous les thèmes/ }));
    await user.click(screen.getByRole('button', { name: /Commencer/ }));
    await waitFor(() => screen.getByText('Retourner la carte'));

    const depth = document.querySelector('.card-flip')!.getAttribute('data-depth');
    expect(Number(depth)).toBeGreaterThan(0);
    expect(Number(depth)).toBeLessThanOrEqual(3);
  });

  it('masque les ateliers pratiques désactivés, partout', async () => {
    const user = userEvent.setup();
    render(<App />);
    await pickLevel(user);
    expect(screen.queryByRole('button', { name: /^Exercices$/ })).toBeNull();
    expect(screen.queryByText('Exercices de placement')).toBeNull();
    expect(screen.queryByText('Atelier pratique')).toBeNull();
    expect(screen.queryByText(/Exercice garrot/)).toBeNull();
    expect(screen.queryAllByRole('button', { name: /ouvrir l'exercice/ })).toHaveLength(0);
  });

  it('ouvre un cas IAS 3 sur son contexte clinique, illustration comprise si affectée', async () => {
    const user = userEvent.setup();
    render(<App />);
    await pickLevel(user);
    await user.click(screen.getAllByRole('button', { name: /^Quiz$/ })[0]);
    await user.click(screen.getByRole('button', { name: 'Lancer un scénario IAS 3' }));
    await waitFor(() => screen.getByText('Engager'));
    // Le contexte (lieu, heure, témoins) précède la première question.
    expect(screen.getByText(/Prise en charge ·/)).toBeDefined();
    expect(document.querySelector('.briefing__desc')!.textContent!.length).toBeGreaterThan(40);
    expect(screen.queryByRole('progressbar')).toBeNull();
    // Jamais de briefing sans image : celle du cas, sinon celle du module,
    // annoncée comme telle.
    const img = document.querySelector('.briefing__scene img');
    expect(img).not.toBeNull();
    expect(img!.getAttribute('alt')).toBeTruthy();
    const note = document.querySelector('.briefing__scene .sq-photo-note')!.textContent;
    if (document.querySelector('.briefing__scene--module')) expect(note).toMatch(/Illustration · Urgence individuelle/);
    else expect(note).toBe('Illustration');
  });

  it('affiche la famille et le niveau cognitif sur la carte', async () => {
    const user = userEvent.setup();
    render(<App />);
    await pickLevel(user);
    await user.click(screen.getByText('Cartes'));
    await waitFor(() => screen.getByRole('button', { name: /Commencer/ }));
    await user.click(await screen.findByRole('button', { name: /Tous les thèmes/ }));
    await user.click(screen.getByRole('button', { name: /Commencer/ }));
    await waitFor(() => screen.getByText('Retourner la carte'));

    const flip = document.querySelector('.card-flip')!;
    expect(flip.getAttribute('data-family')).toBeTruthy();
    // Numérotation de carte au pied du recto, façon carte de collection.
    expect(document.querySelector('.card__index')!.textContent).toMatch(/^N° \d{3}\/\d{3}$/);
  });

  it('ouvre le débriefing sur les fragilités, pas sur le score', async () => {
    const user = userEvent.setup();
    render(<App />);
    await pickLevel(user);
    await startIas3(user);

    // Répondre à toutes les questions jusqu'au débriefing.
    for (let i = 0; i < 30; i++) {
      const choices = screen
        .getAllByRole('button')
        .filter((b) => b.className.includes('choice') && !(b as HTMLButtonElement).disabled);
      if (choices.length === 0) break;
      await user.click(choices[0]);
      const validate = screen.queryByRole('button', { name: /^Valider/ });
      if (validate) await user.click(validate);
      const next = screen.queryByRole('button', {
        name: /Question suivante|Voir le débriefing/,
      });
      if (!next) break;
      await user.click(next);
    }

    await waitFor(() => expect(screen.getByText(/Débriefing ·/)).toBeDefined());

    // Le dossier de conception l'exige : le score ne doit pas ouvrir la page.
    const lede = document.querySelector('.results__lede')!;
    expect(lede).toBeTruthy();
    const scoreBlock = document.querySelector('.score-block')!;
    expect(scoreBlock).toBeTruthy();

    // Le total apparaît APRÈS la maîtrise par domaine dans l'ordre du document.
    const position = lede.compareDocumentPosition(scoreBlock);
    expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('retourne la carte au clic sur la carte elle-même', async () => {
    const user = userEvent.setup();
    render(<App />);
    await pickLevel(user);
    await user.click(screen.getByText('Cartes'));
    await waitFor(() => screen.getByRole('button', { name: /Commencer/ }));
    await user.click(await screen.findByRole('button', { name: /Tous les thèmes/ }));
    await user.click(screen.getByRole('button', { name: /Commencer/ }));
    await waitFor(() => screen.getByText('Retourner la carte'));

    const flip = document.querySelector('.card-flip') as HTMLElement;
    expect(flip.getAttribute('data-face')).toBe('front');

    // Un clic sur le corps de la carte suffit — pas seulement sur le bouton.
    await user.click(document.querySelector('.card__prompt') as HTMLElement);
    expect(flip.getAttribute('data-face')).toBe('back');
  });

  it('ne retourne pas la carte quand on actionne un bouton', async () => {
    const user = userEvent.setup();
    render(<App />);
    await pickLevel(user);
    await user.click(screen.getByText('Cartes'));
    await waitFor(() => screen.getByRole('button', { name: /Commencer/ }));
    await user.click(await screen.findByRole('button', { name: /Tous les thèmes/ }));
    await user.click(screen.getByRole('button', { name: /Commencer/ }));
    await waitFor(() => screen.getByText('Retourner la carte'));

    const flip = document.querySelector('.card-flip') as HTMLElement;
    await user.click(screen.getByText('Retourner la carte'));
    expect(flip.getAttribute('data-face')).toBe('back');

    // « Acquis » passe à la carte suivante : le clic ne doit pas être
    // intercepté par le retournement.
    await user.click(screen.getByRole('button', { name: /Acquis/ }));
    await waitFor(() => expect(flip.getAttribute('data-face')).toBe('front'));
  });

  it('signale la rubrique active dans la navigation', async () => {
    const user = userEvent.setup();
    render(<App />);
    await pickLevel(user);
    const accueil = screen.getAllByRole('button', { name: /^Accueil$/ });
    expect(accueil.length).toBeGreaterThan(0);
    expect(accueil.every((b) => b.getAttribute('aria-current') === 'page')).toBe(true);
  });

  it('reprend une session en cours sans réenregistrer la réponse', async () => {
    const user = userEvent.setup();
    render(<App />);
    await pickLevel(user);
    await startIas3(user);

    const first = screen
      .getAllByRole('button')
      .filter((b) => b.className.includes('choice') && !(b as HTMLButtonElement).disabled)[0];
    await user.click(first);
    await waitFor(() => screen.getByText(/Conduite (adaptée|à revoir)/));

    // On quitte la question APRÈS avoir répondu, AVANT « Question suivante ».
    await user.click(screen.getAllByRole('button', { name: /^Accueil$/ })[0]);
    await user.click(screen.getByRole('button', { name: 'Reprendre' }));

    // La question s'ouvre verrouillée sur la réponse déjà donnée…
    await waitFor(() => screen.getByText(/Conduite (adaptée|à revoir)/));
    const choices = screen.getAllByRole('button').filter((b) => b.className.includes('choice'));
    expect(choices.every((b) => (b as HTMLButtonElement).disabled)).toBe(true);

    // …et une seule réponse est comptée.
    const answered = document.querySelectorAll(
      '.triage-band__seg[data-state="correct"], .triage-band__seg[data-state="wrong"]'
    );
    expect(answered).toHaveLength(1);
  });

  it('filtre les cartes par niveau', async () => {
    const user = userEvent.setup();
    const first = render(<App />);
    await pickLevel(user, 'Secouriste');
    await user.click(screen.getByText('Cartes'));
    await user.click(await screen.findByRole('button', { name: /Tous les thèmes/ }));
    const secouriste = (await screen.findByText(/cartes? · /)).textContent!;
    first.unmount();
    localStorage.clear();

    render(<App />);
    await pickLevel(user, 'Professionnel');
    await user.click(screen.getByText('Cartes'));
    await user.click(await screen.findByRole('button', { name: /Tous les thèmes/ }));
    const sante = (await screen.findByText(/cartes? · /)).textContent!;

    const n = (s: string) => parseInt(s.match(/\d+/)![0], 10);
    expect(n(sante)).toBeGreaterThan(n(secouriste));
  });

  it('affiche le briefing d’incident avant un scénario catastrophe', async () => {
    const user = userEvent.setup();
    render(<App />);
    await pickLevel(user);
    await user.click(screen.getAllByRole('button', { name: /^Quiz$/ })[0]);
    await user.click(screen.getByRole('button', { name: 'Lancer un scénario catastrophe' }));
    await waitFor(() => expect(screen.getByText('Engager')).toBeDefined());
    expect(screen.getByText(/Victimes estimées/i)).toBeDefined();
    expect(document.querySelector('.briefing__scene img')).not.toBeNull();
  });

  it('difficulté Expert : chronomètre, pas de moniteur d’aide, et temps écoulé compté faux', async () => {
    localStorage.setItem('sq_difficulty', 'expert');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      render(<App />);
      await pickLevel(user);
      await user.click(screen.getAllByRole('button', { name: /^Quiz$/ })[0]);
    await user.click(screen.getByRole('button', { name: 'Lancer un scénario IAS 3' }));
      await waitFor(() => screen.getByText('Engager'));
      expect(screen.getByText(/Difficulté Expert\./)).toBeDefined();
      await user.click(screen.getByText('Engager'));
      await waitFor(() => screen.getByRole('timer'));
      expect(screen.queryByText('Aide facultative')).toBeNull();

      await act(async () => {
        vi.advanceTimersByTime(61_000);
      });
      await waitFor(() => screen.getByText('Temps écoulé'));
      const choices = screen.getAllByRole('button').filter((b) => b.className.includes('choice'));
      expect(choices.every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('débriefing d’une session courte : pas de « aucune fragilité » ni de « données insuffisantes »', async () => {
    const user = userEvent.setup();
    render(<App />);
    await pickLevel(user);
    await startIas3(user);
    await answerAll(user);
    expect(screen.queryByText(/Aucune fragilité marquée/)).toBeNull();
    expect(screen.queryByText(/Données insuffisantes/)).toBeNull();
    const lede = document.querySelector('.results__lede')!.textContent!;
    if (document.querySelector('.missed')) {
      expect(lede).not.toMatch(/Toutes les réponses sont justes/);
      expect(document.querySelector('.missed__ref')!.textContent).toMatch(/^Réf\. IAS3-/);
    }
  });

  it('le choix Expert du hub pré-triage distribue les fiches sans afficher un compteur', async () => {
    const user = userEvent.setup();
    render(<App />);
    await pickLevel(user);
    await user.click(screen.getAllByRole('button', { name: /^Simulation$/ })[0]);
    await user.selectOptions(screen.getByLabelText('Difficulté du pré-triage'), 'expert');
    expect(localStorage.getItem('sq_sim_difficulty')).toBe('expert');
    expect(localStorage.getItem('sq_difficulty')).toBe('decouverte');
    await user.click(screen.getByRole('button', { name: "Ouvrir l'exercice de démonstration" }));
    expect(await screen.findByText(/Pré-triage · MCI-001 · Expert/)).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'Commencer' }));
    const actual = screen.getAllByText('À classer').length;
    expect(actual).toBe(1);
    expect(screen.getByRole('button', { name: 'Pause' })).toBeDefined();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.queryByText(/victimes validées/i)).toBeNull();
  });

  it('hub catastrophe : pré-triage jouable, activités futures affichées comme indisponibles', async () => {
    const user = userEvent.setup();
    render(<App />);
    await pickLevel(user);
    await user.click(screen.getAllByRole('button', { name: /^Simulation$/ })[0]);
    expect(await screen.findAllByText('Pas encore disponible')).toHaveLength(3);
    await user.click(screen.getByRole('button', { name: "Ouvrir l'exercice de démonstration" }));
    await user.click(await screen.findByRole('button', { name: 'Commencer' }));
    expect(screen.getAllByText(/non relus par un instructeur/).length).toBeGreaterThan(0);

    // Aucun classement n'est inscrit avant le bouton de confirmation.
    expect(screen.getAllByText('À classer')).toHaveLength(3);
    const final = screen.getByRole('button', { name: 'Valider mes choix' }) as HTMLButtonElement;
    expect(final.disabled).toBe(true);
    await user.click(screen.getByRole('button', { name: /V-02/ }));
    expect(screen.getAllByText('Non examiné')).toHaveLength(6);
    await user.click(screen.getByText('Rappel XABCDE (optionnel)'));
    const reminder = screen.getByRole('complementary', { name: 'Rappel XABCDE' });
    expect(reminder.textContent).toContain('Hémorragies massives');
    expect(reminder.textContent).toContain('Exposition et environnement');
    expect(document.querySelector('.body3d')).toBeNull();
    expect(screen.queryByText(/34 par minute/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Observer la respiration' }));
    expect(screen.getAllByText(/34 par minute/).length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: /^ROUGE/ }));
    expect(screen.getAllByText('À classer')).toHaveLength(3);
    expect(screen.getByText('Choix en attente : ROUGE')).toBeDefined();
    await user.click(screen.getByRole('button', { name: '3. Valider la catégorie' }));
    expect(screen.getAllByText('À classer')).toHaveLength(2);
    expect(final.disabled).toBe(true);

    await user.click(screen.getByRole('button', { name: /V-01/ }));
    await user.click(screen.getByRole('button', { name: 'Chercher le pouls radial' }));
    await user.click(screen.getByRole('button', { name: /^JAUNE/ }));
    await user.click(screen.getByRole('button', { name: '3. Valider la catégorie' }));
    await user.click(screen.getByRole('button', { name: /V-03/ }));
    await user.click(screen.getByRole('button', { name: 'Demander de marcher' }));
    await user.click(screen.getByRole('button', { name: /^VERT/ }));
    await user.click(screen.getByRole('button', { name: '3. Valider la catégorie' }));
    expect(final.disabled).toBe(false);
    // Modifier une catégorie rouvre une décision en attente, sans modifier
    // le classement enregistré jusqu'à la confirmation.
    await user.click(screen.getByRole('button', { name: /V-02/ }));
    await user.click(screen.getByRole('button', { name: /^JAUNE/ }));
    expect(final.disabled).toBe(true);
    await user.click(screen.getByRole('button', { name: /^ROUGE/ }));
    await user.click(screen.getByRole('button', { name: '3. Valider la catégorie' }));
    expect(final.disabled).toBe(false);
    await user.click(final);
    expect(await screen.findByText('Toutes les victimes sont classées conformément au référentiel.')).toBeDefined();
    expect(screen.queryByText('Erreurs critiques')).toBeNull();
    expect(document.querySelector('.incident__counts')!.textContent).toMatch(/3 sur 3/);
    expect(screen.getByText(/Décision 8 sur 8/)).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'Pas précédent' }));
    expect(screen.getByText(/Décision 7 sur 8/)).toBeDefined();
  });
});

describe('bibliothèque de référentiels', () => {
  it('ouvre le nouvel onglet depuis la navigation et filtre sans tenir compte des accents', async () => {
    const user = userEvent.setup();
    render(<App />);
    await pickLevel(user);
    await user.click(screen.getAllByRole('button', { name: /^Référentiels$/ })[0]);
    expect(screen.getByRole('heading', { name: 'Référentiels' })).toBeDefined();
    expect(screen.getByRole('heading', { name: 'XABCDE · Bilan primaire' })).toBeDefined();
    await user.click(screen.getByRole('button', { name: /^Catastrophe$/ }));
    expect(screen.queryByRole('heading', { name: 'XABCDE · Bilan primaire' })).toBeNull();
    await user.type(screen.getByLabelText('Rechercher un référentiel'), 'brulures');
    expect(screen.getByRole('heading', { name: 'Brûlures · Protocole local' })).toBeDefined();
    expect(screen.getAllByText('Protocole local à compléter')).toHaveLength(1);
    expect(screen.queryByRole('link', { name: /Ouvrir la source/ })).toBeNull();
    await user.clear(screen.getByLabelText('Rechercher un référentiel'));
    await user.type(screen.getByLabelText('Rechercher un référentiel'), 'introuvable');
    expect(screen.getByRole('heading', { name: 'Aucun référentiel trouvé' })).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'Effacer les filtres' }));
    expect(screen.getByRole('heading', { name: 'XABCDE · Bilan primaire' })).toBeDefined();
    expect(screen.getByRole('link', { name: /Ouvrir la source : Règlement First Aid IAS niveau 3/ }).getAttribute('href')).toContain('https://www.144.ch/');
  });

  it('la navigation vers les référentiels ne détruit pas la session en cours', async () => {
    const user = userEvent.setup();
    render(<App />);
    await pickLevel(user);
    await startIas3(user);
    await user.click(screen.getAllByRole('button', { name: /^Référentiels$/ })[0]);
    expect(screen.getByRole('heading', { name: 'Référentiels' })).toBeDefined();
    await user.click(screen.getAllByRole('button', { name: /^Accueil$/ })[0]);
    expect(screen.getByRole('button', { name: 'Reprendre' })).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'Reprendre' }));
    await waitFor(() => screen.getByText('Engager'));
  });
});

describe('espaces Quiz et Simulation', () => {
  it('sépare les parcours et conserve la simulation pendant la consultation du Quiz', async () => {
    const user = userEvent.setup();
    render(<App />);
    await pickLevel(user);
    await user.click(screen.getByRole('button', { name: /Ouvrir Simulation/ }));
    expect(screen.getByRole('heading', { name: 'SECUR-SIM' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Lancer un scénario catastrophe' })).toBeNull();
    expect(document.querySelector('.sq-app')?.getAttribute('data-space')).toBe('simulation');
    await user.click(screen.getByRole('button', { name: "Ouvrir l'exercice de démonstration" }));
    await user.click(await screen.findByRole('button', { name: 'Commencer' }));
    await user.click(screen.getByRole('button', { name: /^V-02/ }));
    await user.click(screen.getByRole('button', { name: 'Observer la respiration' }));
    await user.click(screen.getByRole('button', { name: /^ROUGE/ }));
    await user.click(screen.getAllByRole('button', { name: /^Quiz$/ })[0]);
    expect(screen.getByRole('heading', { name: 'SECUR-QUIZ' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Valider mes choix' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Lancer un scénario catastrophe' })).toBeDefined();
    expect(document.querySelector('.sq-app')?.getAttribute('data-space')).toBe('quiz');
    await user.click(screen.getAllByRole('button', { name: /^Simulation$/ })[0]);
    expect(screen.getByRole('button', { name: '3. Valider la catégorie' })).toBeDefined();
    expect(screen.getByText('Choix en attente : ROUGE')).toBeDefined();
    expect(screen.getByRole('button', { name: /^V-02/ }).getAttribute('aria-pressed')).toBe('true');
  });
});
