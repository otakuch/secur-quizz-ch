import { Icon, Photo } from '../ui/Icon';
import type { IconName } from '../ui/assets';
import '../styles/presentation.css';

const modules: { icon: IconName; title: string; description: string; detail: string }[] = [
  {
    icon: 'intervention',
    title: 'Urgence individuelle',
    description: 'Entraînez-vous à évaluer un patient et à prendre des décisions dans des scénarios cliniques.',
    detail: 'IAS 3 · XABCDE · Surveillance',
  },
  {
    icon: 'catastrophe',
    title: 'Médecine de catastrophe',
    description: 'Apprenez à structurer une intervention, à pré-trier les victimes et à réévaluer vos choix.',
    detail: 'METHANE · START · PMA · TRACER',
  },
  {
    icon: 'flashcards',
    title: 'Révision active',
    description: 'Testez votre mémoire avec les cartes de révision et retravaillez les notions moins bien maîtrisées.',
    detail: 'Cartes · Thèmes · Répétition',
  },
];

export function Presentation({ hasLevel, onEnter }: { hasLevel: boolean; onEnter: () => void }) {
  return (
    <main className="sq-page sq-presentation">
      <section className="sq-intro-hero" aria-labelledby="presentation-title">
        <div className="sq-intro-hero__copy">
          <p className="sq-eyebrow">SECUR-QUIZ · Training Suite CH</p>
          <h1 id="presentation-title">S’entraîner avant<br className="sq-intro-break" /> d’intervenir.</h1>
          <p className="sq-intro-hero__lede">
            Deux espaces complémentaires : SECUR-QUIZ pour maîtriser les connaissances, SECUR-SIM pour les mettre en pratique. Pour les secouristes IAS 3 et professionnels de santé en Suisse.
          </p>
          <div className="sq-intro-hero__actions">
            <button type="button" className="sq-btn sq-btn--primary" onClick={onEnter}>
              {hasLevel ? 'Accéder au tableau de bord' : "Commencer l'entraînement"}
              <span aria-hidden="true">→</span>
            </button>
            <p className="sq-intro-hero__note">À votre rythme, en invité ou avec un compte.</p>
          </div>
        </div>
        <Photo name="alpin" sizes="(min-width: 860px) 48vw, 100vw" eager
          className="sq-intro-hero__photo" caption="Illustration fictive" />
      </section>

      <section className="sq-intro-modules" aria-labelledby="presentation-modules">
        <h2 id="presentation-modules">Quiz, révision et simulation</h2>
        <div className="sq-intro-grid">
          {modules.map((module) => (
            <article key={module.icon} className="sq-intro-card">
              <span className="sq-intro-card__icon"><Icon name={module.icon} size={26} /></span>
              <h3>{module.title}</h3>
              <p>{module.description}</p>
              <p className="sq-intro-card__detail">{module.detail}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="sq-intro-method" aria-labelledby="presentation-method">
        <div>
          <h2 id="presentation-method">Une progression adaptée à votre niveau</h2>
          <p>Choisissez votre cadre d'intervention et votre difficulté : Découverte, Confirmé ou Expert.
            Vos décisions sont suivies d'un retour pédagogique.</p>
        </div>
        <ul className="sq-intro-benefits">
          <li><Icon name="groups" size={22} /><span><strong>Séances de groupe</strong><br />Un code commun pour s'entraîner ensemble.</span></li>
          <li><Icon name="offline" size={22} /><span><strong>Disponible hors ligne</strong><br />Après une installation complète sur l'appareil.</span></li>
          <li><Icon name="lock" size={22} /><span><strong>Historique personnel</strong><br />Local en invité, synchronisable avec un compte.</span></li>
        </ul>
      </section>

      <div className="sq-intro-bottom">
        <p>SECUR-QUIZ est un outil d'entraînement théorique. Il ne remplace ni une formation certifiante,
          ni le jugement clinique sur le terrain. Certains scénarios restent à relire par un instructeur.</p>
        <button type="button" className="sq-btn sq-btn--secondary" onClick={onEnter}>
          {hasLevel ? 'Reprendre mes sessions' : 'Choisir mon cadre de pratique'}
          <span aria-hidden="true">→</span>
        </button>
      </div>
    </main>
  );
}
