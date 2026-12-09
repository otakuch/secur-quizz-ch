import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Vec3 } from '../../engine/placement';

/**
 * Couche de rendu 3D.
 *
 * Son rôle s'arrête à convertir un clic écran en coordonnée locale du modèle.
 * Elle ne juge jamais qu'un geste est correct : c'est `engine/placement.ts`
 * qui applique les règles cliniques, et lui seul est testable sans GPU.
 */

export type SurfaceHit = {
  localPoint: Vec3;
  worldPoint: THREE.Vector3;
  worldNormal: THREE.Vector3;
};

/** Cadrage initial : point visé et distance de la caméra, en mètres. */
export type View = { target: Vec3; distance: number; azimuth?: number };

export type Unavailability = 'webgl' | 'model';

type Props = {
  modelUrl: string;
  view: View;
  onSurfaceClick: (hit: SurfaceHit, scene: THREE.Scene) => void;
  /** Décor non cliquable (plaie…), posé une fois le modèle chargé. */
  onSceneReady?: (scene: THREE.Scene) => void;
  onUnavailable?: (reason: Unavailability) => void;
  /** Sphères de calibration à visualiser (`?debug3d=zones`). */
  debugZones?: { center: Vec3; radius: number; color: number }[];
  label: string;
};

/** Le rendu est à la demande : une scène statique n'a pas à consommer de GPU en continu. */
export function Practice3DCanvas({
  modelUrl,
  view,
  onSurfaceClick,
  onSceneReady,
  onUnavailable,
  debugZones,
  label,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState(true);
  const [loading, setLoading] = useState(true);

  // Les callbacks changent d'identité à chaque rendu React ; les garder dans
  // une ref évite de reconstruire toute la scène 3D à chaque frappe.
  const clickRef = useRef(onSurfaceClick);
  clickRef.current = onSurfaceClick;
  const unavailableRef = useRef(onUnavailable);
  unavailableRef.current = onUnavailable;
  const readyRef = useRef(onSceneReady);
  readyRef.current = onSceneReady;
  const { x: tx, y: ty, z: tz } = view.target;
  const { distance, azimuth = 0 } = view;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    // Détection WebGL sans dépendre du helper Three : un contexte qui échoue
    // à se créer est le seul test fiable.
    const probe = document.createElement('canvas');
    const supported =
      typeof WebGLRenderingContext !== 'undefined' &&
      Boolean(probe.getContext('webgl2') || probe.getContext('webgl'));
    if (!supported) {
      setAvailable(false);
      unavailableRef.current?.('webgl');
      return;
    }

    let disposed = false;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      setAvailable(false);
      unavailableRef.current?.('webgl');
      return;
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xeceeec);

    const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 20);
    camera.position.set(tx + Math.sin(azimuth) * distance, ty + 0.05, tz + Math.cos(azimuth) * distance);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.domElement.className = 'practice3d__canvas';
    renderer.domElement.setAttribute('aria-label', label);
    host.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 2.2));
    const key = new THREE.DirectionalLight(0xffffff, 2.5);
    key.position.set(3, 4, 4);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 1.2);
    fill.position.set(-3, 2, 2);
    scene.add(fill);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(tx, ty, tz);
    controls.enablePan = false;
    // Assez près pour viser une fossette infra-claviculaire, assez loin
    // pour revoir le corps entier.
    controls.minDistance = 0.55;
    controls.maxDistance = 3.6;
    controls.minPolarAngle = Math.PI * 0.15;
    controls.maxPolarAngle = Math.PI * 0.85;
    controls.update();

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let subject: THREE.Object3D | null = null;

    function render() {
      if (!disposed) renderer.render(scene, camera);
    }

    function addDebugZones() {
      if (!debugZones) return;
      for (const zone of debugZones) {
        const mesh = new THREE.Mesh(
          new THREE.SphereGeometry(zone.radius, 20, 20),
          new THREE.MeshBasicMaterial({
            color: zone.color,
            transparent: true,
            opacity: 0.25,
            depthWrite: false,
          })
        );
        mesh.position.set(zone.center.x, zone.center.y, zone.center.z);
        mesh.userData.practiceHelper = true;
        scene.add(mesh);
      }
    }

    async function load() {
      try {
        const gltf = await new GLTFLoader().loadAsync(modelUrl);
        if (disposed) return;
        subject = gltf.scene;
      } catch {
        // Modèle absent ou illisible. Plus de silhouette de secours : ses
        // proportions ne correspondaient pas à la calibration, et un clic
        // juste aurait été jugé faux. Les repères textuels prennent le relais.
        if (disposed) return;
        setAvailable(false);
        unavailableRef.current?.('model');
        return;
      }
      subject.name = 'practice-subject';
      scene.add(subject);
      readyRef.current?.(scene);
      addDebugZones();
      setLoading(false);
      render();
    }

    controls.addEventListener('change', render);

    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect || rect.width === 0 || rect.height === 0) return;
      renderer.setSize(rect.width, rect.height, false);
      camera.aspect = rect.width / rect.height;
      camera.updateProjectionMatrix();
      render();
    });
    observer.observe(host);

    let pressedAt: { x: number; y: number } | null = null;

    const onPointerDown = (e: PointerEvent) => {
      pressedAt = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!pressedAt || !subject) return;
      const moved = Math.hypot(e.clientX - pressedAt.x, e.clientY - pressedAt.y);
      pressedAt = null;
      // Au-delà de 6 px, l'utilisateur faisait tourner la vue, il ne désignait pas.
      if (moved > 6) return;

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const hit = raycaster
        .intersectObject(subject, true)
        // Les marqueurs déjà posés ne doivent pas intercepter le clic suivant.
        .find((i) => i.object.userData.practiceHelper !== true);
      if (!hit) return;

      const local = subject.worldToLocal(hit.point.clone());
      const normal = hit.face
        ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld)
        : new THREE.Vector3(0, 0, 1);

      clickRef.current(
        {
          localPoint: { x: local.x, y: local.y, z: local.z },
          worldPoint: hit.point.clone(),
          worldNormal: normal,
        },
        scene
      );
      render();
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    load();
    render();

    return () => {
      disposed = true;
      observer.disconnect();
      controls.removeEventListener('change', render);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      // Sans libération explicite, chaque ouverture d'exercice laisse
      // géométries et textures sur le GPU.
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.geometry?.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) {
          for (const value of Object.values(material)) {
            if (value instanceof THREE.Texture) value.dispose();
          }
          material.dispose();
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [modelUrl, debugZones, label, tx, ty, tz, distance, azimuth]);

  if (!available) return null;
  return (
    <div ref={hostRef} className="practice3d" aria-busy={loading}>
      {loading && <p className="practice3d__note">Chargement du mannequin…</p>}
      <p className="practice3d__credit">
        Anatomie : BodyParts3D © DBCLS,{' '}
        <a href="https://creativecommons.org/licenses/by/4.0/deed.fr" rel="license noreferrer" target="_blank">
          CC BY 4.0
        </a>
      </p>
    </div>
  );
}
