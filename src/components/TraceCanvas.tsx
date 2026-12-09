import { useEffect, useRef } from 'react';
import { canvasColor } from './canvasColor';
import { ecgSample, plethSample, rhythmRate, type EcgRhythm } from './waveforms';

/**
 * Tracé à balayage.
 *
 * Un moniteur de chevet ne fait pas défiler la courbe vers la gauche : un
 * curseur balaie l'écran de gauche à droite en effaçant devant lui. C'est
 * cette barre d'effacement qui donne la signature visuelle de l'instrument.
 *
 * Deux garde-fous que la v3 n'avait pas :
 *  - l'animation s'arrête quand l'onglet passe en arrière-plan (batterie) ;
 *  - `prefers-reduced-motion` rend une bande figée au lieu d'animer.
 */
export function TraceCanvas({
  kind,
  rhythm,
  hr,
  color,
  label,
}: {
  kind: 'ecg' | 'pleth';
  rhythm: EcgRhythm;
  hr: number | null | undefined;
  color: string;
  label: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const SWEEP_SECONDS = 5;
    let raf = 0;
    let width = 0;
    let height = 0;
    let cursor = 0;
    let lastY: number | null = null;
    let startedAt = performance.now();

    // Résolu une fois par cycle de rendu : le canvas n'accepte que des
    // couleurs littérales, jamais `var(--x)`.
    const stroke = canvasColor(color);

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas!.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      canvas!.width = Math.max(1, Math.round(width * dpr));
      canvas!.height = Math.max(1, Math.round(height * dpr));
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintBackground(0, width);
      cursor = 0;
      lastY = null;
      startedAt = performance.now();
      if (reduced) paintStatic();
    }

    /**
     * Efface une bande du canvas. Le fond n'est plus peint ici : la grille
     * du moniteur (monitor/grid.svg du pack) est posée en CSS sous le
     * canvas, qui reste transparent. Repeindre un fond plein recouvrirait
     * cette grille — la barre d'effacement du balayage efface donc au lieu
     * de repeindre.
     */
    function paintBackground(x: number, w: number) {
      ctx!.clearRect(x, 0, w, height);
    }

    const amplitudeAt = (seconds: number) => {
      const rate = rhythmRate(rhythm, hr);
      if (kind === 'pleth') {
        // Pas de pouls périphérique sans activité mécanique efficace.
        if (rhythm === 'asystolie' || rhythm === 'fv') return 0;
        const phase = (seconds * Math.max(rate, 0.3)) % 1;
        return plethSample(phase) * 0.75;
      }
      const phase = rate > 0 ? (seconds * rate) % 1 : 0;
      return ecgSample(rhythm, phase, seconds) * 0.8;
    };

    const toY = (amp: number) => height / 2 - amp * (height / 2 - 8);

    /** Tracé figé de 5 s : lisible sans mouvement. */
    function paintStatic() {
      paintBackground(0, width);
      ctx!.strokeStyle = stroke;
      ctx!.lineWidth = 1.6;
      ctx!.lineJoin = 'round';
      ctx!.beginPath();
      for (let px = 0; px <= width; px++) {
        const y = toY(amplitudeAt((px / width) * SWEEP_SECONDS));
        px === 0 ? ctx!.moveTo(px, y) : ctx!.lineTo(px, y);
      }
      ctx!.stroke();
    }

    function frame(now: number) {
      const elapsed = (now - startedAt) / 1000;
      const target = ((elapsed % SWEEP_SECONDS) / SWEEP_SECONDS) * width;

      // Retour du balayage en début de ligne
      if (target < cursor) {
        paintBackground(0, width);
        cursor = 0;
        lastY = null;
      }

      // Fenêtre d'effacement devant le curseur : la trace ancienne disparaît
      // juste avant que la nouvelle ne s'inscrive.
      const eraseWidth = Math.max(10, width * 0.025);
      paintBackground(cursor, Math.min(eraseWidth, width - cursor));

      ctx!.strokeStyle = stroke;
      ctx!.lineWidth = 1.6;
      ctx!.lineJoin = 'round';
      ctx!.beginPath();
      for (let px = Math.floor(cursor); px <= target; px++) {
        const seconds = (px / width) * SWEEP_SECONDS + Math.floor(elapsed / SWEEP_SECONDS) * SWEEP_SECONDS;
        const y = toY(amplitudeAt(seconds));
        if (lastY === null) ctx!.moveTo(px, y);
        else ctx!.lineTo(px, y);
        lastY = y;
      }
      ctx!.stroke();
      cursor = target;
      raf = requestAnimationFrame(frame);
    }

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    function start() {
      if (reduced || raf) return;
      startedAt = performance.now() - (cursor / width) * SWEEP_SECONDS * 1000;
      raf = requestAnimationFrame(frame);
    }
    function stop() {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    function onVisibility() {
      document.hidden ? stop() : start();
    }

    document.addEventListener('visibilitychange', onVisibility);
    start();

    return () => {
      stop();
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [kind, rhythm, hr, color]);

  return (
    <div className="scope__trace">
      <span className="scope__trace-label" style={{ color }}>
        {label}
      </span>
      <canvas ref={canvasRef} aria-hidden="true" />
    </div>
  );
}
