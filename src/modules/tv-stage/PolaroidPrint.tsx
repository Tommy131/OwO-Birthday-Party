/**
 * One photo as an instant print: the paper hugs the picture whatever its shape, and the caption,
 * wish and author are written on the wide bottom edge.
 */
import type { CSSProperties } from "react";
import type { PolaroidPhotoItem, SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";

interface PolaroidPrintProps {
  locale: SupportedLocale;
  photo: PolaroidPhotoItem;
  /** Play the arrival animation. */
  flying: boolean;
}

export function PolaroidPrint({ locale, photo, flying }: PolaroidPrintProps) {
  const caption = defaultLocalizer.pick(photo.caption, locale);
  // The stylesheet sizes the paper from the picture's shape.
  const style = {
    "--print-ratio": photo.naturalWidth / photo.naturalHeight || 4 / 3,
  } as CSSProperties;

  return (
    <figure className={`tv-print ${flying ? "tv-polaroid-spotlight--fly-in" : ""}`} style={style}>
      <img className="tv-print__photo" src={photo.imageUrl} alt={caption} />
      <figcaption className="tv-print__chin">
        <strong className="tv-print__caption">{caption}</strong>
        <span className="tv-print__wish">
          {photo.wishTranslations[locale] ?? photo.wishOriginal}
        </span>
        <span className="tv-print__meta">
          {photo.authorName} · {photo.takenAtLabel}
        </span>
      </figcaption>
    </figure>
  );
}
