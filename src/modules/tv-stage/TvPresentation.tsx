/**
 * The shared screen on a projector or TV: one fixed page that fits any 16:9 window, with big
 * type and nothing to click.
 */
import type { ReactNode } from "react";
import type { GameView } from "@domain/gameViews";
import type { ScreenMode } from "@domain/screen";
import type { PolaroidPhotoItem, SupportedLocale } from "@domain/types";
import type { RoomBus } from "@app/useLiveRoom";
import { defaultLocalizer } from "@core/i18n/localizer";
import { FlipCountdown } from "@core/ui/FlipCountdown";
import type { JamBinding } from "@modules/music-player/domain/sharedPlayer";
import { CoDrawBoard } from "@modules/party-games/components/CoDrawBoard";
import { DrawChainBoard } from "@modules/party-games/components/DrawChainBoard";
import { DrawGuessBoard } from "@modules/party-games/components/DrawGuessBoard";
import { GameStage } from "@modules/party-games/components/GameStage";
import { GAME_TITLE_KEYS } from "@modules/party-games/domain/gameText";
import { PartyIcon } from "@core/ui/icons";
import { ScreenCodes } from "./ScreenCodes";
import { CakeMoment } from "./CakeMoment";
import { JudgeAvatar } from "./JudgeAvatar";
import { judgeMood } from "./judgeMotion";
import { SongToast } from "./SongToast";
import type { NowPlaying } from "@domain/screen";

interface TvPresentationProps {
  locale: SupportedLocale;
  roomCode: string;
  bus: RoomBus;
  game: GameView | null;
  photo: PolaroidPhotoItem | null;
  flying: boolean;
  /** Seconds to the cake; `null` when no time is set. */
  remaining: number | null;
  /** Guests in the room right now: the cake is cut into that many pieces. */
  present: number;
  exit: ReactNode;
  /** What fills the screen; `auto` shows a running match and otherwise the photos. */
  mode?: ScreenMode | undefined;
  /** The music card in the side column. */
  music?: ReactNode;
  /** The Spotify Jam to invite to; its code takes turns with the join code. */
  jam?: JamBinding | null | undefined;
  /** The song on Spotify; a new one is announced for a few seconds. */
  song?: NowPlaying | null | undefined;
  /** Fills the screen in karaoke mode. */
  karaoke?: ReactNode;
  /** Guests can scan a code to add songs. */
  songRequests?: boolean | undefined;
  /** Drawn over everything, e.g. scrolling wishes. */
  overlay?: ReactNode;
  /** The guest Wi-Fi picture; shown in the photo place when `showWifi`. */
  wifiImageUrl?: string | null | undefined;
  showWifi?: boolean | undefined;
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
  photo,
  flying,
  remaining,
  present,
  exit,
  mode = "auto",
  music,
  jam = null,
  song = null,
  karaoke,
  songRequests = false,
  overlay,
  wifiImageUrl = null,
  showWifi = false,
}: TvPresentationProps) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const showGame = mode === "auto" || mode === "game";
  const trivia = game?.play?.kind === "trivia" ? game.play : null;
  // The judge hosts werewolf and undercover.
  const mood = showGame ? judgeMood(game) : null;
  // A canvas needs the whole screen; photos and countdown return with the next game.
  const drawing =
    showGame &&
    (game?.play?.kind === "draw_guess" ||
      game?.play?.kind === "draw_chain" ||
      game?.play?.kind === "co_draw");

  return (
    <div
      className={`tv-presentation ${drawing ? "tv-presentation--drawing" : ""} ${
        mode === "karaoke" && karaoke ? "tv-presentation--karaoke" : ""
      }`}
      data-testid="tv-presentation"
    >
      {exit ? <div className="tv-presentation__exit">{exit}</div> : null}
      <CakeMoment locale={locale} remaining={remaining} present={present} />
      <SongToast locale={locale} song={song} />
      {mode === "karaoke" && karaoke ? <div className="tv-presentation__karaoke">{karaoke}</div> : null}
      {/* Wishes stay over the picture, off the countdown and codes; a canvas has the whole width. */}
      {drawing ? overlay : null}

      {showGame && game && !game.play ? (
        <div className="tv-presentation__game">
          <h2 className="party-h2">
            {t("tv.lobbyOpen", { game: t(GAME_TITLE_KEYS[game.kind]) })}
          </h2>
          <p>{game.seats.map((s) => s.name).join(" · ")}</p>
        </div>
      ) : null}

      {showGame && game?.play ? (
        <div className="tv-presentation__game">
          {mood ? (
            <div className="tv-judge-row">
              <JudgeAvatar locale={locale} mood={mood} />
              <GameStage locale={locale} game={game} />
            </div>
          ) : (
            <GameStage locale={locale} game={game} />
          )}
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
          {drawing ? null : overlay}
          {mode === "music" ? (
            music
          ) : showWifi && wifiImageUrl ? (
            <figure key="wifi" className="tv-wifi tv-polaroid-spotlight--fly-in">
              <img src={wifiImageUrl} alt={t("guestWifi.alt")} className="tv-wifi__img" />
            </figure>
          ) : photo ? (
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
                <PartyIcon name="cake" size={32} /> {t("tv.cakeTimeBanner")}
              </p>
            ) : (
              <FlipCountdown locale={locale} seconds={remaining} label={t("tv.countdownTitle")} />
            )}
          </section>

          {mode === "music" ? null : music}
          <ScreenCodes
            locale={locale}
            roomCode={roomCode}
            jam={jam}
            songRequests={songRequests}
          />
        </aside>
      </div>
    </div>
  );
}
