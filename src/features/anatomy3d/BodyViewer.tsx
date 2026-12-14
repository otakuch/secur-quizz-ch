/**
 * MANNEQUIN 3D DE LA FICHE VICTIME.
 *
 * Réutilise le canevas des ateliers pratiques (un seul moteur de rendu
 * pour toute l'app) et le modèle BodyParts3D. Un clic sur le corps
 * SÉLECTIONNE une région ; il ne lance aucun examen et ne révèle rien.
 * Une rotation ou un pincement n'est pas un clic (géré par le canevas).
 */
import { useRef, useState } from 'react';
import * as THREE from 'three';
import { Practice3DCanvas, type SurfaceHit, type View } from '../practice3d/Practice3DCanvas';
import type { Region } from '../../engine/incident';
import { regionOf } from './regions';

const MODEL = `${import.meta.env.BASE_URL}models/practice/mannequin.glb`;
const VIEWS: Record<'face' | 'dos', View> = {
  face: { target: { x: 0, y: 0.88, z: 0 }, distance: 4.6, azimuth: 0 },
  dos: { target: { x: 0, y: 0.88, z: 0 }, distance: 4.6, azimuth: Math.PI },
};
const MARKER = 'region-marker';

export default function BodyViewer({
  onSelect,
  onUnavailable,
}: {
  onSelect: (region: Region) => void;
  onUnavailable: () => void;
}) {
  const [side, setSide] = useState<'face' | 'dos'>('face');
  const marker = useRef<THREE.Mesh | null>(null);

  function handle(hit: SurfaceHit, scene: THREE.Scene) {
    // Marqueur de SÉLECTION (bleu clinique), pas un signe clinique.
    scene.getObjectByName(MARKER)?.removeFromParent();
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(0.022, 20, 14),
      new THREE.MeshBasicMaterial({ color: 0x276a75 })
    );
    m.name = MARKER;
    m.position.copy(hit.worldPoint).addScaledVector(hit.worldNormal, 0.006);
    m.raycast = () => {}; // jamais une cible de clic
    scene.add(m);
    marker.current = m;
    onSelect(regionOf(hit.localPoint));
  }

  return (
    <div className="body3d">
      <div className="body3d__views" role="group" aria-label="Vue du mannequin">
        {(['face', 'dos'] as const).map((s) => (
          <button key={s} type="button" aria-pressed={side === s} onClick={() => setSide(s)}>
            {s === 'face' ? 'Face' : 'Dos'}
          </button>
        ))}
      </div>
      <Practice3DCanvas
        key={side}
        modelUrl={MODEL}
        view={VIEWS[side]}
        onSurfaceClick={handle}
        onUnavailable={onUnavailable}
        label="Mannequin : cliquez une région du corps pour la sélectionner. La liste des régions à côté offre le même choix."
      />
    </div>
  );
}
