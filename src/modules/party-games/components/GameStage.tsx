import type { GameView } from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import {
  GAME_BACKGROUNDS,
  resolveBackdropForState,
} from "@modules/party-games/domain/gameAssets";
import { GAME_TITLE_KEYS, narrationFor, type TextRef } from "@modules/party-games/domain/gameText";
import { formatClock, useCountdown } from "@core/ui/useCountdown";
import { PartyIcon } from "@core/ui/icons";

/** Backdrop, phase announcement and countdown; shared by player phones and the TV. */
export function GameStage({
  locale,
  game,
  guidance,
  children,
}: {
  locale: SupportedLocale;
  game: GameView;
  guidance?: TextRef | null | undefined;
  children?: React.ReactNode;
}) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const remaining = useCountdown(game.timerEndsAt);
  const play = game.play;
  const backdrop = resolveBackdropForState(
    game.kind,
    play?.kind === "werewolf" || play?.kind === "undercover" ? play.phase : undefined
  );
  const narration = narrationFor(game);

  return (
    <section className="game-stage-hero">
      <img src={GAME_BACKGROUNDS[backdrop]} alt="" className="game-stage-hero__bg" />
      <div className="game-stage-hero__scrim" aria-hidden="true" />
      <div className="game-stage-hero__content">
        <div className="party-row party-row--between">
          <span className="party-badge party-mono">
            {t(GAME_TITLE_KEYS[game.kind])}
            {play && (play.kind === "werewolf" || play.kind === "undercover")
              ? ` · ${t("games.roundBadge", { round: play.round })} · ${t(
                  `games.phase.${play.phase}`
                )}`
              : ""}
          </span>
          {remaining !== null ? (
            <span className="party-badge party-mono" role="timer">
              <PartyIcon name="clock" size={14} /> {formatClock(remaining)}
            </span>
          ) : null}
        </div>
        <h2 className="party-h2" aria-live="polite">
          {t(narration.key, narration.params)}
        </h2>
        {guidance ? (
          <p className="game-stage-hero__banner" role="status">
            {t(guidance.key, guidance.params)}
          </p>
        ) : null}
        {children}
      </div>
    </section>
  );
}
