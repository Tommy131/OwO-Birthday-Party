import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { GAME_CARD_BACK_URL } from "@modules/party-games/domain/gameAssets";
import { usePeek } from "./usePeek";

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
  const t = (key: string) => defaultLocalizer.t(locale, key);
  const { held, announce, handlers } = usePeek(onReveal);

  return (
    <>
      <div
        className={`game-role-card ${held ? "game-role-card--revealed" : ""}`}
        {...handlers}
        onContextMenu={(e) => e.preventDefault()}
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
        {/* Not a live region: a secret must not be read aloud to the whole table. */}
        <div className="game-role-card__meta">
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
              <p className="party-muted">{t("games.peekKeyboardHint")}</p>
            </>
          )}
        </div>
      </div>
      {/* Only a keyboard or screen-reader reveal is spoken, and only for the person who asked. */}
      <span className="party-visually-hidden" role="status">
        {held && announce ? [badge, title, detail].filter(Boolean).join(". ") : ""}
      </span>
    </>
  );
}
