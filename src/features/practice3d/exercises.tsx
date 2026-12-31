import { asset } from '../../ui/assets';
import { useCallback, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  ELECTRODES,
  evaluateScopePlacement,
  evaluateTourniquetPlacement,
  type ElectrodeId,
  type ScopeAssessment,
  type ScopePlacement,
  distanceToAxis,
  type TourniquetAssessment,
  type Vec3,
} from '../../engine/placement';
import { display, scopeCalibration, tourniquetCalibration } from './calibration';
import { Practice3DCanvas, type SurfaceHit, type Unavailability, type View } from './Practice3DCanvas';
import { PracticeFallback } from './PracticeFallback';

const ELECTRODE_COLORS: Record<ElectrodeId, number> = {
  RA: 0xd62d2d,
  LA: 0xe5c62f,
  LL: 0x28a864,
};

const ELECTRODE_LABELS: Record<ElectrodeId, string> = {
  RA: 'Rouge : bras droit',
  LA: 'Jaune : bras gauche',
  LL: 'Vert : jambe gauche',
};

/**
 * Relatif à la base Vite : un chemin absolu (« /models/… ») viserait la
 * racine du domaine et échouerait sous le sous-répertoire GitHub Pages.
 */
const MODEL_URL = `${import.meta.env.BASE_URL}models/practice/mannequin.glb`;

/** Thorax de face : clavicules en haut du cadre, rebord costal en bas. */
const SCOPE_VIEW: View = {
  target: { x: 0, y: (display.sternum.y + scopeCalibration.targets.LL.center.y) / 2 + 0.03, z: 0 },
  distance: 1.15,
};

/** Cuisse blessée vue de trois quarts : plaie, genou et pli de l'aine. */
const TOURNIQUET_VIEW: View = {
  target: { x: display.thighCenter.x, y: display.thighCenter.y + 0.02, z: 0 },
  distance: 1.25,
  azimuth: 0.35,
};

const debugParam = () =>
  typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('debug3d');

function markerAt(hit: SurfaceHit, mesh: THREE.Mesh) {
  mesh.userData.practiceHelper = true;
  mesh.position.copy(hit.worldPoint).add(hit.worldNormal.clone().multiplyScalar(0.004));
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), hit.worldNormal);
  return mesh;
}

function disposeMarker(scene: THREE.Scene, mesh: THREE.Mesh | undefined | null) {
  if (!mesh) return;
  scene.remove(mesh);
  mesh.geometry.dispose();
  (mesh.material as THREE.Material).dispose();
}

/* ═══════════════════════════════════════════════════════════════
   SCOPE 3 BRINS
═══════════════════════════════════════════════════════════════ */
export function Scope3LeadExercise() {
  const [selected, setSelected] = useState<ElectrodeId>('RA');
  const [placements, setPlacements] = useState<ScopePlacement>({});
  const [result, setResult] = useState<ScopeAssessment | null>(null);
  const [unavailable, setUnavailable] = useState<Unavailability | null>(null);
  const markers = useRef<Partial<Record<ElectrodeId, THREE.Mesh>>>({});

  const debugZones = useMemo(() => {
    if (debugParam() !== 'zones') return undefined;
    return [
      ...ELECTRODES.map((e) => ({ ...scopeCalibration.targets[e], color: ELECTRODE_COLORS[e] })),
      { ...scopeCalibration.sternum, color: 0x8855ff },
    ];
  }, []);

  const handleHit = useCallback(
    (hit: SurfaceHit, scene: THREE.Scene) => {
      if (debugParam() === '1') console.table(hit.localPoint);
      disposeMarker(scene, markers.current[selected]);
      const mesh = markerAt(
        hit,
        new THREE.Mesh(
          // Électrode réelle : ~4,5 cm de diamètre.
          new THREE.CircleGeometry(0.022, 32),
          new THREE.MeshStandardMaterial({
            color: ELECTRODE_COLORS[selected],
            roughness: 0.8,
            side: THREE.DoubleSide,
          })
        )
      );
      scene.add(mesh);
      markers.current[selected] = mesh;
      setPlacements((current) => ({ ...current, [selected]: hit.localPoint }));
      setResult(null);
    },
    [selected]
  );

  if (unavailable) return <PracticeFallback type="scope" reason={unavailable} />;

  const placedCount = ELECTRODES.filter((e) => placements[e]).length;

  return (
    <div className="practice-layout">
      <Practice3DCanvas
        modelUrl={MODEL_URL}
        view={SCOPE_VIEW}
        onSurfaceClick={handleHit}
        onUnavailable={setUnavailable}
        debugZones={debugZones}
        label="Modèle anatomique : placement des électrodes"
      />

      <aside className="practice-panel">
        <h2 className="practice-panel__title">Électrodes</h2>
        <p className="practice-panel__hint">
          Sélectionnez une électrode, puis désignez son emplacement sur le modèle.
        </p>

        <div role="radiogroup" aria-label="Électrode à poser">
          {ELECTRODES.map((id) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={selected === id}
              className={selected === id ? 'electrode electrode--active' : 'electrode'}
              onClick={() => setSelected(id)}
            >
              {/* Pastille du pack graphique : simple repère de sélection. La
                  géométrie et la correction restent celles du modèle 3D calibré. */}
              <img
                className="electrode-pill"
                src={asset(`anatomy/electrode-${id.toLowerCase()}.svg`)}
                alt=""
                width={32}
                height={32}
              />
              <span>{ELECTRODE_LABELS[id]}</span>
              {/* L'état ne repose pas seulement sur la couleur du point. */}
              <span className="electrode__state">{placements[id] ? 'posée' : 'à poser'}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          className="btn"
          onClick={() => setResult(evaluateScopePlacement(placements, scopeCalibration))}
          disabled={placedCount === 0}
        >
          Vérifier le montage
        </button>

        {result && <ScopeFeedback result={result} />}
      </aside>
    </div>
  );
}

function describeElectrode(a: ScopeAssessment['electrodes'][ElectrodeId]): string {
  switch (a.status) {
    case 'correct':
      return 'placement correct';
    case 'missing':
      return 'électrode non posée';
    case 'sternum':
      return 'zone sternale : à laisser libre pour les palettes de défibrillation';
    case 'swapped':
      return `posée dans la zone de ${ELECTRODE_LABELS[a.detectedTarget]}`;
    case 'off-target':
      return 'position à revoir';
  }
}

function ScopeFeedback({ result }: { result: ScopeAssessment }) {
  return (
    <div className="verdict" data-ok={result.correct} role="status">
      <p
        className="verdict__head"
        style={{ color: result.correct ? 'var(--triage-green)' : 'var(--triage-red)' }}
      >
        {result.correct ? 'Montage conforme' : 'Montage à corriger'}
      </p>
      <ul className="practice-results">
        {ELECTRODES.map((id) => {
          const a = result.electrodes[id];
          return (
            <li key={id} data-ok={a.status === 'correct'}>
              <strong>{ELECTRODE_LABELS[id]}</strong> : {describeElectrode(a)}
            </li>
          );
        })}
      </ul>
      {!result.correct &&
        ELECTRODES.some((e) => result.electrodes[e].status === 'swapped') && (
          <p className="practice-note">
            Deux électrodes interverties donnent un tracé exploitable en apparence, mais l'axe
            électrique est inversé : le rythme peut être mal interprété.
          </p>
        )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   GARROT
═══════════════════════════════════════════════════════════════ */
export function TourniquetExercise() {
  const [placement, setPlacement] = useState<Vec3 | null>(null);
  const [assessment, setAssessment] = useState<TourniquetAssessment | null>(null);
  const [unavailable, setUnavailable] = useState<Unavailability | null>(null);
  const marker = useRef<THREE.Mesh | null>(null);

  const debugZones = useMemo(() => {
    if (debugParam() !== 'zones') return undefined;
    return [
      { ...tourniquetCalibration.woundZone, color: 0xd62d2d },
      { ...tourniquetCalibration.kneeZone, color: 0x1f5e84 },
    ];
  }, []);

  const handleHit = useCallback((hit: SurfaceHit, scene: THREE.Scene) => {
    if (debugParam() === '1') console.table(hit.localPoint);
    disposeMarker(scene, marker.current);
    const c = tourniquetCalibration;
    const axis = new THREE.Vector3(c.proximalAxis.x, c.proximalAxis.y, c.proximalAxis.z).normalize();
    const p = hit.localPoint;
    // Le garrot ceint le membre : centré sur son axe, à la hauteur du clic,
    // et serré à son rayon — pas un anneau posé à côté de la cuisse.
    const origin = new THREE.Vector3(display.thighCenter.x, display.thighCenter.y, display.thighCenter.z);
    const along = new THREE.Vector3(p.x, p.y, p.z).sub(origin).dot(axis);
    const center = origin.clone().addScaledVector(axis, along);
    const band = limbBand(scene, center, axis);
    const mesh =
      band ??
      new THREE.Mesh(
        new THREE.TorusGeometry(distanceToAxis(p, display.thighCenter, c.proximalAxis) + 0.006, 0.011, 12, 64),
        new THREE.MeshStandardMaterial({ color: 0x15191c, roughness: 0.7 })
      );
    mesh.userData.practiceHelper = true;
    if (!band) {
      mesh.position.copy(center);
      // Plan de l'anneau perpendiculaire à l'axe du membre.
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis);
    }
    scene.add(mesh);
    marker.current = mesh;
    setPlacement(hit.localPoint);
    setAssessment(null);
  }, []);

  if (unavailable) return <PracticeFallback type="tourniquet" reason={unavailable} />;

  return (
    <div className="practice-layout">
      <Practice3DCanvas
        modelUrl={MODEL_URL}
        view={TOURNIQUET_VIEW}
        onSurfaceClick={handleHit}
        onSceneReady={addWound}
        onUnavailable={setUnavailable}
        debugZones={debugZones}
        label="Modèle anatomique : pose du garrot, plaie à la cuisse gauche"
      />

      <aside className="practice-panel">
        <h2 className="practice-panel__title">Pose du garrot</h2>
        <p className="practice-panel__hint">
          Plaie hémorragique à la cuisse gauche du patient (à droite de l'écran, vue de face).
          Désignez l'emplacement du garrot.
        </p>

        <button
          type="button"
          className="btn"
          onClick={() =>
            placement && setAssessment(evaluateTourniquetPlacement(placement, tourniquetCalibration))
          }
          disabled={!placement}
        >
          Vérifier le placement
        </button>

        {assessment && <TourniquetFeedback assessment={assessment} />}
      </aside>
    </div>
  );
}

/**
 * Sangle épousant la section réelle du membre : une cuisse n'est pas un
 * cylindre, un tore rigide flottait d'un côté et s'enfonçait de l'autre.
 * Rayons tirés de l'extérieur vers l'axe ; on garde l'impact le plus proche
 * de l'axe, qui est la peau de la cuisse même si la main s'interpose.
 */
function limbBand(scene: THREE.Scene, center: THREE.Vector3, axis: THREE.Vector3): THREE.Mesh | null {
  const subject = scene.getObjectByName('practice-subject');
  if (!subject) return null;
  const u = new THREE.Vector3().crossVectors(axis, new THREE.Vector3(0, 0, 1)).normalize();
  const w = new THREE.Vector3().crossVectors(axis, u).normalize();
  const raycaster = new THREE.Raycaster();
  const points: THREE.Vector3[] = [];
  const REACH = 0.3;
  for (let k = 0; k < 40; k++) {
    const angle = (k / 40) * Math.PI * 2;
    const dir = u.clone().multiplyScalar(Math.cos(angle)).addScaledVector(w, Math.sin(angle));
    raycaster.set(center.clone().addScaledVector(dir, REACH), dir.clone().negate());
    raycaster.far = REACH;
    const hits = raycaster.intersectObject(subject, true).filter((h) => !h.object.userData.practiceHelper);
    const skin = hits[hits.length - 1];
    if (!skin) return null;
    // 4 mm au-dessus de la peau : la sangle serre, elle ne traverse pas.
    points.push(skin.point.clone().addScaledVector(dir, 0.004));
  }
  const curve = new THREE.CatmullRomCurve3(points, true, 'centripetal');
  return new THREE.Mesh(
    new THREE.TubeGeometry(curve, 120, 0.009, 10, true),
    new THREE.MeshStandardMaterial({ color: 0x15191c, roughness: 0.7 })
  );
}

/**
 * La plaie n'était pas représentée : le stagiaire devait poser un garrot
 * « 5 à 7 cm au-dessus » d'une plaie invisible. Elle est maintenant posée sur
 * la peau, orientée selon la surface, et ne capte pas les clics.
 */
function addWound(scene: THREE.Scene) {
  const c = tourniquetCalibration.woundCenter;
  const n = display.woundNormal;
  const normal = new THREE.Vector3(n.x, n.y, n.z).normalize();
  const group = new THREE.Group();
  group.userData.practiceHelper = true;
  const layer = (rx: number, ry: number, color: number, lift: number) => {
    const mesh = new THREE.Mesh(
      new THREE.CircleGeometry(1, 40),
      new THREE.MeshStandardMaterial({ color, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2 })
    );
    mesh.scale.set(rx, ry, 1);
    mesh.position.z = lift;
    mesh.userData.practiceHelper = true;
    group.add(mesh);
  };
  // Plaie allongée dans l'axe du membre : halo, berges, fond.
  layer(0.016, 0.026, 0x8c2a2a, 0.0015);
  layer(0.009, 0.019, 0x5e1414, 0.0022);
  layer(0.004, 0.013, 0x2f0707, 0.0028);
  group.position.set(c.x, c.y, c.z);
  // Repère local : z = normale à la peau, y = axe du membre projeté sur la
  // peau — l'ellipse s'allonge le long de la cuisse.
  const a = tourniquetCalibration.proximalAxis;
  const along = new THREE.Vector3(a.x, a.y, a.z).projectOnPlane(normal).normalize();
  const side = new THREE.Vector3().crossVectors(along, normal);
  group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, along, normal));
  scene.add(group);
}

function describeTourniquet(a: TourniquetAssessment): { title: string; detail: string } {
  switch (a.status) {
    case 'wrong-limb':
      return {
        title: 'Mauvais membre',
        detail: 'Le garrot est posé hors de la cuisse blessée : il ne comprime pas l’axe qui saigne.',
      };
    case 'correct':
      return { title: 'Pose conforme', detail: 'Garrot en amont de la plaie, hors articulation.' };
    case 'on-wound':
      return {
        title: 'Pose sur la plaie',
        detail: 'Un garrot posé sur la plaie aggrave la lésion sans comprimer l’axe artériel.',
      };
    case 'on-joint':
      return {
        title: 'Pose sur l’articulation',
        detail:
          'Sur le genou, la compression ne s’applique pas à l’axe vasculaire : le garrot est inefficace.',
      };
    case 'distal':
      return {
        title: 'Pose en aval de la plaie',
        detail:
          'Le garrot est en dessous de la plaie : il ne comprime rien en amont, l’hémorragie se poursuit.',
      };
    case 'too-low':
      return {
        title: 'Trop proche de la plaie',
        detail: `À ${a.distanceAboveWoundCm.toFixed(1)} cm : visez 5 à 7 cm au-dessus.`,
      };
    case 'too-high':
      return {
        title: 'Trop haut',
        detail: `À ${a.distanceAboveWoundCm.toFixed(1)} cm : un garrot inutilement proximal sacrifie du membre sain.`,
      };
  }
}

function TourniquetFeedback({ assessment }: { assessment: TourniquetAssessment }) {
  const ok = assessment.status === 'correct';
  const { title, detail } = describeTourniquet(assessment);
  return (
    <div className="verdict" data-ok={ok} role="status">
      <p
        className="verdict__head"
        style={{ color: ok ? 'var(--triage-green)' : 'var(--triage-red)' }}
      >
        {title}
      </p>
      <p>{detail}</p>
      {/* Sur le membre sain, une distance mesurée le long de l'autre cuisse
          n'a aucun sens : on ne l'affiche pas. */}
      {assessment.status !== 'wrong-limb' && (
      <p className="verdict__naca">
        Distance mesurée : {assessment.distanceAboveWoundCm.toFixed(1)} cm au-dessus de la plaie
      </p>
      )}
    </div>
  );
}
