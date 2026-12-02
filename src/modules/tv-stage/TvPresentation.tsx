/**
 * The shared screen on a projector or TV: one fixed page that fits any 16:9 window, with big
 * type and nothing to click.
 */
import type { ReactNode } from "react";
import type { GameView } from "@domain/gameViews";
import type { DanmuMessage, PolaroidPhotoItem, SupportedLocale } from "@domain/types";
import type { RoomBus } from "@app/useLiveRoom";
import { defaultLocalizer } from "@core/i18n/localizer";
import { FlipCountdown } from "@core/ui/FlipCountdown";
import { QrCodeCard } from "@modules/music-player/components/QrCodeCard";
import { Leaderboard } from "@modules/party-games/components/CasualBoards";
import { CoDrawBoard } from "@modules/party-games/components/CoDrawBoard";
import { DrawChainBoard } from "@modules/party-games/components/DrawChainBoard";
import { DrawGuessBoard } from "@modules/party-games/components/DrawGuessBoard";
import { GameStage } from "@modules/party-games/components/GameStage";
import { missionAssetForId } from "@modules/party-games/domain/gameAssets";

interface TvPresentationProps {
  locale: SupportedLocale;
  roomCode: string;
  bus: RoomBus;
  game: GameView | null;
  side: GameView | null;
  photo: PolaroidPhotoItem | null;
  flying: boolean;
  /** Seconds to the cake; `null` when no time is set. */
  remaining: number | null;
  danmu: DanmuMessage[];
  exit: ReactNode;
}

/** Who is still in, as large pills; roles stay hidden until the audience view reveals them. */
function Seats({ locale, game }: { locale: SupportedLocale; game: GameView }) {
  const t = (key: string) => defaultLocalizer.t(locale, key);
  const play = game.play;
  if (play?.kind !== "werewolf" && play?.kind !== "undercover") return null;
  return (
    <ul className="tv-presentation__seats" aria-label={t("games.playersTitle")}>
      {play.players.map((p) => (
        <li key={p.userId} className={`tv-seat ${p.alive ? "" : "tv-seat--out"}`}>
          <span className="party-mono">#{p.seat}</span> {p.name}
        </li>
      ))}
    </ul>
  );
}

export function TvPresentation({
  locale,
  roomCode,
  bus,
  game,
  side,
  photo,
  flying,
  remaining,
  danmu,
  exit,
}: TvPresentationProps) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const trivia = game?.play?.kind === "trivia" ? game.play : null;
  const board = side?.play?.kind === "missions" ? side.play : null;
  // A canvas needs the whole screen; photos and countdown return with the next game.
  const drawing =
    game?.play?.kind === "draw_guess" ||
    game?.play?.kind === "draw_chain" ||
    game?.play?.kind === "co_draw";

  return (
    <div
      className={`tv-presentation ${drawing ? "tv-presentation--drawing" : ""}`}
      data-testid="tv-presentation"
    >
      <div className="tv-presentation__exit">{exit}</div>

      {game?.play ? (
        <div className="tv-presentation__game">
          <GameStage locale={locale} game={game} />
          <Seats locale={locale} game={game} />
          {trivia?.question ? (
            <p className="tv-presentation__question">
              {defaultLocalizer.pick(trivia.question.question, locale)}
            </p>
          ) : null}
          {game.play.kind === "draw_guess" ? (
            <DrawGuessBoard
              locale={locale}
              roomCode={roomCode}
              gameId={game.gameId}
              bus={bus}
              play={game.play}
              busy={false}
            />
          ) : null}
          {game.play.kind === "draw_chain" ? (
            <DrawChainBoard
              locale={locale}
              roomCode={roomCode}
              gameId={game.gameId}
              play={game.play}
              busy={false}
            />
          ) : null}
          {game.play.kind === "co_draw" ? (
            <CoDrawBoard
              locale={locale}
              userId=""
              roomCode={roomCode}
              gameId={game.gameId}
              bus={bus}
              play={game.play}
            />
          ) : null}
        </div>
      ) : null}

      <div className="tv-presentation__body">
        <section className="tv-presentation__photo" aria-live="off">
          {photo ? (
            <div
              key={photo.id}
              className={`tv-polaroid-spotlight tv-presentation__frame ${
                flying ? "tv-polaroid-spotlight--fly-in" : ""
              }`}
            >
              <div className="tv-spotlight-frame">
                <img
                  src={photo.imageUrl}
                  alt={defaultLocalizer.pick(photo.caption, locale)}
                  className="tv-spotlight-img"
                />
              </div>
              <h2 className="party-h2">{defaultLocalizer.pick(photo.caption, locale)}</h2>
              <p className="party-banner">{photo.wishTranslations[locale] ?? photo.wishOriginal}</p>
              <p className="party-muted">
                {photo.authorName} · {photo.takenAtLabel}
              </p>
            </div>
          ) : (
            <p className="party-muted">{t("photoWall.empty")}</p>
          )}
        </section>

        <aside className="tv-presentation__side">
          <section className="party-card">
            <h2 className="party-h2">{t("tv.countdownTitle")}</h2>
            {remaining === null ? (
              <p className="party-muted">{t("tv.countdownUnset")}</p>
            ) : remaining === 0 ? (
              <p className="tv-countdown-clock party-wake-pulse" role="status">
                🎂 {t("tv.cakeTimeBanner")}
              </p>
            ) : (
              <FlipCountdown locale={locale} seconds={remaining} label={t("tv.countdownTitle")} />
            )}
          </section>

          {board ? <Leaderboard locale={locale} entries={board.leaderboard.slice(0, 5)} /> : null}
          {board ? (
            <section className="party-card tv-presentation__missions" aria-live="polite">
              <h2 className="party-h2">{t("games.missions")}</h2>
              {board.missions.map((mission) => {
                const progress = board.progress[mission.id];
                const complete = board.completedIds.includes(mission.id);
                const goal = board.goals[mission.id];
                const sentence =
                  mission.kind === "text_word" && goal ? goal.texts.map((e) => e.text).join(" ") : "";
                return (
                  <div key={mission.id} className={complete ? "mission-goal-card--complete" : ""}>
                    <img src={missionAssetForId(mission.id)} alt="" className="mission-goal-card__art" aria-hidden="true" />
                    <strong>{defaultLocalizer.pick(mission.title, locale)}</strong>
                    <p className="party-muted">
                      {complete ? t("games.missionGoalDone") : t("games.missionProgress", progress)}
                    </p>
                    {sentence ? <p className="mission-goal-card__sentence">{sentence}</p> : null}
                    {mission.kind === "text_wish" && goal && goal.texts.length > 0 ? (
                      <p className="party-muted">
                        <strong>{goal.texts[goal.texts.length - 1]!.name}</strong>:{" "}
                        {goal.texts[goal.texts.length - 1]!.text}
                      </p>
                    ) : null}
                    {goal?.countdownEndsAt && !complete ? (
                      <p className="party-muted" role="status">
                        {t("games.missionCountdownRunning", {
                          seconds: Math.max(0, Math.ceil((goal.countdownEndsAt - Date.now()) / 1000)),
                        })}
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </section>
          ) : null}

          <section className="party-card tv-presentation__danmu">
            <h2 className="party-h2">{t("tv.danmuTitle")}</h2>
            <ul className="party-list" aria-live="polite">
              {danmu.slice(0, 5).map((item) => (
                <li key={item.id} className="party-list__item">
                  <span>
                    <strong>{item.author}</strong>: {item.text}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section className="party-card tv-presentation__qr">
            <QrCodeCard
              locale={locale}
              compact
              url={`${window.location.origin}/join/${roomCode}`}
              title={t("lobby.joinQrTitle")}
              subtitle={t("lobby.joinQrSubtitle", { code: roomCode })}
              openLabel={t("lobby.openJoinLink")}
            />
          </section>
        </aside>
      </div>
    </div>
  );
}
