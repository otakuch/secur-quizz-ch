import { useMemo, useState } from 'react';
import { filterReferences, REFERENCES_CHECKED, REFERENCE_KIND_LABEL, type ReferenceCategory } from '../content/referentiels';
import { Icon } from '../ui/Icon';
import { useOnline } from '../ui/AppShell';
import '../styles/referentiels.css';

const CATEGORIES: { id: ReferenceCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'Tous' },
  { id: 'ias3', label: 'IAS 3' },
  { id: 'catastrophe', label: 'Catastrophe' },
];

export function Referentiels({ onRevise }: { onRevise: (domain: string) => void }) {
  const [category, setCategory] = useState<ReferenceCategory | 'all'>('all');
  const [query, setQuery] = useState('');
  const online = useOnline();
  const entries = useMemo(() => filterReferences(category, query), [category, query]);
  return (
    <main className="sq-page sq-reference-page">
      <header className="sq-pagehead">
        <p className="sq-eyebrow"><Icon name="debrief" size={18} /> Bibliothèque pédagogique</p>
        <h1 className="sq-pagehead__title">Référentiels</h1>
        <p className="sq-pagehead__lede">Retrouvez les sources de formation, les repères du corpus et les documents à consulter auprès de votre formateur.</p>
      </header>

      <div className="sq-panel sq-reference-filters">
        <div className="sq-field sq-reference-search">
          <label htmlFor="reference-query">Rechercher un référentiel</label>
          <input id="reference-query" className="sq-input" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="XABCDE, START, BLS-AED, PMA…" />
        </div>
        <fieldset className="sq-reference-categories">
          <legend>Domaines</legend>
          <div className="sq-reference-options">
            {CATEGORIES.map((item) => (
              <button type="button" className="sq-reference-filter" key={item.id} aria-pressed={category === item.id} onClick={() => setCategory(item.id)}>{item.label}</button>
            ))}
          </div>
        </fieldset>
        <p className="sq-panel__meta sq-reference-count" role="status">{entries.length} référentiel{entries.length === 1 ? '' : 's'} affiché{entries.length === 1 ? '' : 's'}</p>
      </div>
      <p className="sq-availability sq-reference-network">
        <Icon name={online ? 'sync' : 'offline'} size={18} />
        {online ? 'Les fiches et la recherche restent disponibles hors ligne. Les liens externes nécessitent Internet.' : 'Hors ligne : fiches disponibles. Reconnectez-vous pour ouvrir les documents externes.'}
      </p>
      {entries.length === 0 ? (
        <section className="sq-panel sq-reference-empty">
          <h2 className="sq-panel__title">Aucun référentiel trouvé</h2>
          <p>Essayez un autre mot-clé ou retirez le filtre.</p>
          <button type="button" className="sq-btn sq-btn--secondary" onClick={() => { setQuery(''); setCategory('all'); }}>Effacer les filtres</button>
        </section>
      ) : (
        <div className="sq-reference-grid">
          {entries.map((entry) => (
            <article key={entry.id} className="sq-panel sq-reference-card" aria-labelledby={'ref-' + entry.id}>
              <div className="sq-reference-card__top">
                <span className="sq-module__icon"><Icon name={entry.icon} size={24} /></span>
                <span className="sq-reference-kind" data-kind={entry.kind}>{REFERENCE_KIND_LABEL[entry.kind]}</span>
              </div>
              <p className="sq-eyebrow">{entry.category === 'ias3' ? 'IAS 3' : 'Médecine de catastrophe'}</p>
              <h2 id={'ref-' + entry.id} className="sq-panel__title">{entry.title}</h2>
              <p className="sq-reference-publisher">{entry.publisher}</p>
              <p className="sq-panel__meta">{entry.version}</p>
              <p className="sq-reference-description">{entry.description}</p>
              <div className="sq-reference-actions">
                {entry.url && (
                  <a className="sq-btn sq-btn--secondary" href={entry.url} target="_blank" rel="noopener noreferrer"
                    aria-label={'Ouvrir la source : ' + entry.title + ' (nouvel onglet)'}>
                    {entry.format ?? 'Ouvrir la source'} <span aria-hidden="true">↗</span>
                  </a>
                )}
                {entry.domain && <button type="button" className="sq-btn sq-btn--ghost" onClick={() => onRevise(entry.domain!)}>Réviser ce thème <Icon name="flashcards" size={16} /></button>}
              </div>
            </article>
          ))}
        </div>
      )}
      <p className="sq-disclaimer">Liens consultés le {REFERENCES_CHECKED}. Les fiches sont des repères de formation, pas des protocoles validés pour une intervention réelle. En pratique, appliquez les directives en vigueur, votre cadre de compétence et les consignes cantonales. Les documents externes ne sont pas copiés dans SECUR-QUIZ.</p>
    </main>
  );
}
