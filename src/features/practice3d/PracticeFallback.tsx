/**
 * Repli sans WebGL.
 *
 * Un appareil sans WebGL ne doit jamais bloquer une séance de formation :
 * les repères validés restent consultables sous forme textuelle. C'est un
 * appauvrissement assumé, pas une panne — le message le dit explicitement.
 */
export function PracticeFallback({
  type,
  reason = 'webgl',
}: {
  type: 'scope' | 'tourniquet';
  reason?: 'webgl' | 'model';
}) {
  return (
    <section className="practice-fallback">
      <p className="eyebrow">
        {reason === 'model'
          ? 'Mannequin 3D introuvable — repères textuels'
          : 'Visualisation 3D indisponible sur cet appareil'}
      </p>

      {type === 'scope' ? (
        <>
          <h2>Repères — scope 3 brins (IEC)</h2>
          <dl className="briefing__grid">
            <div className="briefing__cell">
              <dt>Rouge · RA</dt>
              <dd>Sous la clavicule droite</dd>
            </div>
            <div className="briefing__cell">
              <dt>Jaune · LA</dt>
              <dd>Sous la clavicule gauche</dd>
            </div>
            <div className="briefing__cell">
              <dt>Vert · LL</dt>
              <dd>Flanc gauche, sous le rebord costal</dd>
            </div>
          </dl>
          <p className="practice-note">
            La zone sternale reste libre : c'est l'emplacement des palettes de défibrillation.
          </p>
        </>
      ) : (
        <>
          <h2>Repères — pose du garrot</h2>
          <dl className="briefing__grid">
            <div className="briefing__cell">
              <dt>Position</dt>
              <dd>5 à 7 cm au-dessus de la plaie, sur le membre blessé</dd>
            </div>
            <div className="briefing__cell">
              <dt>Jamais</dt>
              <dd>Sur une articulation ni sur la plaie</dd>
            </div>
            <div className="briefing__cell">
              <dt>Toujours</dt>
              <dd>En amont, noter l'heure de pose</dd>
            </div>
          </dl>
        </>
      )}
    </section>
  );
}
