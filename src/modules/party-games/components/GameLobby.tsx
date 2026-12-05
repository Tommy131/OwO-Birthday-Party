import { MIN_SPEECH_SECONDS, SPEECH_SECONDS_RANGE, type GameView } from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { PlayerAvatar } from "./PlayerAvatar";

interface GameLobbyProps {
  locale: SupportedLocale;
  userId: string;
  game: GameView;
  onlineIds: string[];
  canControl: boolean;
  busy: boolean;
  onJoin: () => void;
  onLeave: () => void;
  onRemove: (userId: string) => void;
  onStart: () => void;
  onSpeechSeconds: (seconds: number) => void;
}

/** The waiting room: nobody plays until enough seats are taken and the host starts. */
export function GameLobby({
  locale,
  userId,
  game,
  onlineIds,
  canControl,
  busy,
  onJoin,
  onLeave,
  onRemove,
  onStart,
  onSpeechSeconds,
}: GameLobbyProps) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const { min, max } = game.limits;
  const count = game.seats.length;
  const missing = Math.max(0, min - count);
  const full = count >= max;

  return (
    <section className="party-card game-lobby">
      <div className="party-row party-row--between">
        <h2 className="party-h2">{t("games.lobbyTitle")}</h2>
        <span className="party-badge party-mono">
          {t("games.playerRange", { count, min, max })}
        </span>
      </div>

      <p
        className={`party-banner ${missing === 0 ? "party-banner--success" : ""}`}
        role="status"
      >
        {missing > 0 ? t("games.needMore", { count: missing }) : t("games.readyToStart")}
      </p>

      {game.kind === "werewolf" ||
      game.kind === "undercover" ||
      game.kind === "draw_guess" ||
      game.kind === "draw_chain" ||
      game.kind === "co_draw" ? (
        <div className="party-field">
          <span className="party-label" id="speech-time-label">
            {t(
              game.kind === "draw_guess" ||
                game.kind === "draw_chain" ||
                game.kind === "co_draw"
                ? "games.drawTime"
                : "games.speechTime"
            )}
          </span>
          {canControl ? (
            <div className="party-row" role="group" aria-labelledby="speech-time-label">
              <button
                type="button"
                className="party-btn"
                aria-label={t("games.speechShorter")}
                disabled={busy || game.options.speechSeconds <= SPEECH_SECONDS_RANGE.min}
                onClick={() => onSpeechSeconds(game.options.speechSeconds - 15)}
              >
                −
              </button>
              <strong className="party-mono" role="status">
                {t("games.speechSeconds", { seconds: game.options.speechSeconds })}
              </strong>
              <button
                type="button"
                className="party-btn"
                aria-label={t("games.speechLonger")}
                disabled={busy || game.options.speechSeconds >= SPEECH_SECONDS_RANGE.max}
                onClick={() => onSpeechSeconds(game.options.speechSeconds + 15)}
              >
                +
              </button>
            </div>
          ) : (
            <strong className="party-mono">
              {t("games.speechSeconds", { seconds: game.options.speechSeconds })}
            </strong>
          )}
          {game.kind !== "draw_guess" &&
          game.kind !== "draw_chain" &&
          game.kind !== "co_draw" ? (
            <span className="party-muted">{t("games.speechTimeHint", { seconds: MIN_SPEECH_SECONDS })}</span>
          ) : (
            <span className="party-muted">{t("games.drawTimeHint")}</span>
          )}
        </div>
      ) : null}

      <progress
        className="game-lobby__meter"
        max={min}
        value={Math.min(count, min)}
        aria-label={t("games.playerRange", { count, min, max })}
      />

      {count === 0 ? (
        <p className="party-muted">{t("games.lobbyEmpty")}</p>
      ) : (
        <ol className="party-list">
          {game.seats.map((seat) => (
            <li key={seat.userId} className="party-list__item">
              <span className="seat-pill__identity">
                <PlayerAvatar
                  className="seat-avatar"
                  userId={seat.userId}
                  name={seat.name}
                  locale={locale}
                />
                <span className="party-mono">#{seat.seat}</span> <strong>{seat.name}</strong>{" "}
                {seat.userId === userId ? (
                  <span className="party-badge">{t("games.you")}</span>
                ) : null}
              </span>
              <span className="party-row">
                <span
                  className={`party-badge ${
                    onlineIds.includes(seat.userId) ? "party-badge--ok" : "party-badge--warn"
                  }`}
                >
                  {t(onlineIds.includes(seat.userId) ? "lobby.online" : "lobby.offline")}
                </span>
                {canControl && seat.userId !== userId ? (
                  <button
                    type="button"
                    className="party-chip"
                    disabled={busy}
                    onClick={() => onRemove(seat.userId)}
                  >
                    {t("games.removeSeat")}
                  </button>
                ) : null}
              </span>
            </li>
          ))}
        </ol>
      )}

      <div className="party-row">
        {game.seated ? (
          <button type="button" className="party-btn" disabled={busy} onClick={onLeave}>
            {t("games.leaveSeat")}
          </button>
        ) : (
          <button
            type="button"
            className="party-btn party-btn--primary"
            disabled={busy || full}
            onClick={onJoin}
          >
            {t(full ? "games.lobbyFull" : "games.joinSeat")}
          </button>
        )}
        {canControl ? (
          <button
            type="button"
            className="party-btn party-btn--primary"
            disabled={busy || missing > 0}
            onClick={onStart}
          >
            {t("games.startGameBtn")}
          </button>
        ) : (
          <span className="party-muted">{t("games.waitHostStart")}</span>
        )}
      </div>
    </section>
  );
}
