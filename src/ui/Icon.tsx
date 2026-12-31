import { asset, PHOTOS, photoSources, type IconName, type PhotoName } from './assets';
import { caseImageSources, type CaseImage } from '../content/illustrations';

/**
 * Pictogramme du sprite local.
 *
 * Utilisé via <use> : les tracés en `currentColor` héritent de la couleur
 * du texte parent, ce qu'une balise <img> ne permettrait pas.
 *
 * Décoratif par défaut (masqué aux lecteurs d'écran) : le libellé voisin
 * porte le sens. Passer `label` quand l'icône est seule à le porter.
 */
export function Icon({
  name,
  label,
  size = 24,
  className,
}: {
  name: IconName;
  label?: string;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      className={className ? `sq-icon ${className}` : 'sq-icon'}
      width={size}
      height={size}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true, focusable: false })}
    >
      <use href={asset(`icons/sprite.svg#sq-${name}`)} />
    </svg>
  );
}

/**
 * Illustration responsive : 400 ou 800 px selon la largeur réellement
 * occupée et la densité de l'écran. Dimensions déclarées pour réserver la
 * place avant chargement — pas de saut de mise en page.
 */
export function Photo({
  name,
  sizes,
  eager = false,
  className,
  caption = 'Illustration',
}: {
  name: PhotoName;
  sizes: string;
  eager?: boolean;
  className?: string;
  /** Mention affichée sur l'image (« Illustration » par défaut). */
  caption?: string;
}) {
  const { src, srcSet } = photoSources(name);
  return (
    <figure className={className ? `sq-photo-frame ${className}` : 'sq-photo-frame'}>
      <img
        className="sq-photo"
        src={src}
        srcSet={srcSet}
        sizes={sizes}
        width={800}
        height={450}
        alt={PHOTOS[name].alt}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
      />
      {/* Les photos sont générées : le dire évite qu'on y lise une doctrine. */}
      <figcaption className="sq-photo-note">{caption}</figcaption>
    </figure>
  );
}

/**
 * Illustration de cas. Même contrat que `Photo` (400/800 px, place réservée,
 * mention « Illustration ») : l'image situe une scène, elle ne documente ni
 * le lieu exact ni le geste attendu.
 */
export function CaseFigure({
  image,
  sizes,
  eager = false,
  className,
}: {
  image: CaseImage;
  sizes: string;
  eager?: boolean;
  className?: string;
}) {
  const { src, srcSet } = caseImageSources(image.id);
  return (
    <figure className={className ? `sq-photo-frame ${className}` : 'sq-photo-frame'}>
      <img
        className="sq-photo"
        src={src}
        srcSet={srcSet}
        sizes={sizes}
        width={image.width}
        height={image.height}
        alt={image.alt}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
      />
      <figcaption className="sq-photo-note">Illustration</figcaption>
    </figure>
  );
}
