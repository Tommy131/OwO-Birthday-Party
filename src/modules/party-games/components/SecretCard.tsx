import { useState } from "react";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { GAME_CARD_BACK_URL } from "@modules/party-games/domain/gameAssets";

interface SecretCardProps {
  locale: SupportedLocale;
  imageUrl: string;
  /** Optional card-back override; defaults to the shared card back. */
  cardBackUrl?: string | undefined;
  /** Large line shown while held: the role name or the secret word. */
  title: string;
  detail?: string | undefined;
  /** Small label above the title. */
  badge?: string | undefined;
  onReveal?: (() => void) | undefined;
}

/** Face down until held, so neighbours cannot read it. */
export function SecretCard({
  locale,
  imageUrl,
  cardBackUrl = GAME_CARD_BACK_URL,
  title,
  detail,
  badge,
  onReveal,
}: SecretCardProps) {
  const [held, setHeld] = useState(false);
  const t = (key: string) => defaultLocalizer.t(locale, key);
  const reveal = () => {
    if (!held) onReveal?.();
    setHeld(true);
  };
  const hide = () => setHeld(false);

  return (
    <div
      className={`game-role-card ${held ? "game-role-card--revealed" : ""}`}
      onPointerDown={reveal}
      onPointerUp={hide}
      onPointerLeave={hide}
      onPointerCancel={hide}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          reveal();
        }
      }}
      onKeyUp={hide}
      onBlur={hide}
      tabIndex={0}
      role="button"
      aria-pressed={held}
      aria-label={t("games.holdToPeek")}
    >
      <img
        src={held ? imageUrl : cardBackUrl}
        alt=""
        className="game-role-card__art"
        draggable={false}
      />
      <div className="game-role-card__meta" aria-live="polite">
        {held ? (
          <>
            {badge ? <span className="party-badge">{badge}</span> : null}
            <strong className="secret-word-text">{title}</strong>
            {detail ? <p className="party-muted">{detail}</p> : null}
          </>
        ) : (
          <>
            <strong>{t("games.peekHidden")}</strong>
            <p className="party-muted">{t("games.holdToPeek")}</p>
          </>
        )}
      </div>
    </div>
  );
}
