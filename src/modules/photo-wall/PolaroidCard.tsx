import type { PointerEvent as ReactPointerEvent } from "react";
import type {
  PolaroidPhotoItem,
  PolaroidReactionType,
  SupportedLocale,
  UserProfile,
} from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { PartyIcon } from "@core/ui/icons";
import { computePolaroidFrameSize, hasUserReacted } from "./domain/polaroidWallLogic";

const REACTION_META: ReadonlyArray<{ type: PolaroidReactionType; icon: string }> = [
  { type: "cake", icon: "🎂" },
  { type: "party", icon: "🥳" },
  { type: "heart", icon: "❤️" },
  { type: "fire", icon: "🔥" },
];

interface PolaroidCardProps {
  locale: SupportedLocale;
  user: UserProfile;
  photo: PolaroidPhotoItem;
  flipped: boolean;
  dragging: boolean;
  /** Placed in the page flow (list view) instead of at its spot on the wall. */
  flow?: boolean | undefined;
  /** Just arrived: ringed for a few seconds so it is easy to spot. */
  highlight?: boolean | undefined;
  onPointerDown?: ((evt: ReactPointerEvent<HTMLElement>) => void) | undefined;
  onPointerMove?: ((evt: ReactPointerEvent<HTMLElement>) => void) | undefined;
  onPointerUp?: ((evt: ReactPointerEvent<HTMLElement>) => void) | undefined;
  onFlip: () => void;
  onReact: (reaction: PolaroidReactionType) => void;
  onDelete: () => void;
}

const keepFromDragging = (evt: ReactPointerEvent) => evt.stopPropagation();

export function PolaroidCard({
  locale,
  user,
  photo,
  flipped,
  dragging,
  flow = false,
  highlight = false,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onFlip,
  onReact,
  onDelete,
}: PolaroidCardProps) {
  const geom = computePolaroidFrameSize(photo.naturalWidth, photo.naturalHeight);
  const t = (key: string, params?: Record<string, string>) =>
    defaultLocalizer.t(locale, key, params);
  const translated = photo.wishTranslations[locale];
  const isOwnLanguage = photo.authorLocale === locale;
  const caption = defaultLocalizer.pick(photo.caption, locale);
  const canDelete = user.role === "host" || photo.authorUserId === user.id;

  const flipButton = (labelKey: string) => (
    <button
      type="button"
      className="polaroid-flip-btn"
      aria-pressed={flipped}
      onPointerDown={keepFromDragging}
      onClick={(e) => {
        e.stopPropagation();
        onFlip();
      }}
    >
      {t(labelKey)}
    </button>
  );

  return (
    <article
      id={`polaroid-${photo.id}`}
      className={`polaroid-item ${dragging ? "polaroid-item--dragging" : ""} ${
        flipped ? "polaroid-item--flipped" : ""
      } ${flow ? "polaroid-item--flow" : ""} ${highlight ? "polaroid-item--new" : ""}`}
      style={
        flow
          ? { width: `${geom.cardWidth}px`, height: `${geom.cardHeight}px` }
          : {
              left: `${photo.x}px`,
              top: `${photo.y}px`,
              width: `${geom.cardWidth}px`,
              height: `${geom.cardHeight}px`,
              zIndex: photo.zIndex,
              transform: `rotate(${dragging ? 0 : photo.tiltDeg}deg) ${dragging ? "scale(1.03)" : ""}`,
            }
      }
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <div className="polaroid-sheet">
        <div className="polaroid-face polaroid-face--front" inert={flipped}>
          <div
            className="polaroid-photo-well"
            style={{ width: `${geom.photoWidth}px`, height: `${geom.photoHeight}px` }}
          >
            <img
              src={photo.imageUrl}
              alt={caption}
              className="polaroid-photo-img"
              draggable={false}
            />
          </div>

          <div className="polaroid-chin">
            <div className="polaroid-chin__title-row">
              <strong className="polaroid-caption">{caption}</strong>
              {flipButton("photoWall.flipAction")}
            </div>
            <span className="polaroid-sub">
              {photo.authorName} · {photo.takenAtLabel} · {photo.authorLocale}
            </span>

            <div className="polaroid-reactions" onPointerDown={keepFromDragging}>
              {REACTION_META.map((r) => {
                const reacted = hasUserReacted(photo, r.type, user.id);
                return (
                  <button
                    key={r.type}
                    type="button"
                    aria-pressed={reacted}
                    className={`polaroid-react-btn ${
                      reacted ? "polaroid-react-btn--active" : ""
                    }`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onReact(r.type);
                    }}
                  >
                    <span aria-hidden="true">{r.icon}</span>{" "}
                    <span className="party-mono">{photo.reactionUsers[r.type]?.length ?? 0}</span>
                  </button>
                );
              })}
              {canDelete ? (
                <button
                  type="button"
                  className="polaroid-react-btn"
                  aria-label={t("photoWall.deleteAction")}
                  title={t("photoWall.deleteAction")}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete();
                  }}
                >
                  <PartyIcon name="trash" />
                </button>
              ) : null}
            </div>
          </div>
        </div>

        <div className="polaroid-face polaroid-face--back" inert={!flipped}>
          <div className="party-row" style={{ justifyContent: "space-between" }}>
            <span className="party-badge">
              {t(
                isOwnLanguage
                  ? "photoWall.backYourLanguage"
                  : translated
                    ? "photoWall.backTranslated"
                    : "photoWall.backUntranslated"
              )}
            </span>
            {flipButton("photoWall.flipBackAction")}
          </div>

          {/* A long wish scrolls inside the card instead of spilling over its edge. */}
          <div className="polaroid-wish-scroll" onPointerDown={keepFromDragging}>
            <p className="polaroid-wish-text">{translated ?? photo.wishOriginal}</p>

            {translated && !isOwnLanguage ? (
              <div className="polaroid-origin-box">
                <span className="polaroid-sub">
                  {t("photoWall.backOrigin", { lang: photo.authorLocale })}
                </span>
                <p className="polaroid-origin-text">{photo.wishOriginal}</p>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </article>
  );
}
