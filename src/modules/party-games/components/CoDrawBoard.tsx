import { CO_DRAW_MAX_STROKES } from "@domain/drawing";
import type { CoDrawView } from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import type { RoomBus } from "@app/useLiveRoom";
import { defaultLocalizer } from "@core/i18n/localizer";
import { DrawingCanvas } from "./DrawingCanvas";
import { useLiveStrokes } from "./useLiveStrokes";

interface CoDrawBoardProps {
  locale: SupportedLocale;
  userId: string;
  roomCode: string;
  gameId: string;
  bus: RoomBus;
  play: CoDrawView;
  onOpenArtworks?: (() => void) | undefined;
}

export function CoDrawBoard({
  locale,
  userId,
  roomCode,
  gameId,
  bus,
  play,
  onOpenArtworks,
}: CoDrawBoardProps) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const {
    strokes: liveStrokes,
    applyOp: handleCanvasOp,
    failed: drawFailed,
  } = useLiveStrokes({
    roomCode,
    gameId,
    userId,
    role: play.canDraw ? "shared" : "viewer",
    serverStrokes: play.strokes,
    syncKey: play.phase,
    bus,
    maxStrokes: CO_DRAW_MAX_STROKES,
    tagAuthor: true,
  });

  const activeAuthorIds = new Set<string>(play.contributorIds);
  for (const stroke of liveStrokes) {
    if (stroke.authorUserId) activeAuthorIds.add(stroke.authorUserId);
  }

  return (
    <div className="co-draw-layout">
      <section className="party-card party-card--highlight co-draw-header">
        <div className="party-row party-row--between">
          <div>
            <h3 className="party-h2">{defaultLocalizer.pick(play.theme.title, locale)}</h3>
            <p className="party-muted">{defaultLocalizer.pick(play.theme.detail, locale)}</p>
          </div>
          <span className="party-badge party-badge--ok party-mono">
            {t("games.coDraw.strokeCount", { count: liveStrokes.length })}
          </span>
        </div>

        <ul className="co-draw-contributors" aria-label={t("games.playersTitle")}>
          {play.players.map((player) => {
            const contributed = activeAuthorIds.has(player.userId);
            return (
              <li
                key={player.userId}
                className={`party-badge ${contributed ? "party-badge--ok" : ""}`}
              >
                {contributed ? "🎨 " : ""}
                {player.name}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="party-card">
        {drawFailed ? (
          <p className="party-banner party-banner--error" role="alert">
            {t("games.drawGuess.syncFailed")}
          </p>
        ) : null}
        <DrawingCanvas
          locale={locale}
          strokes={liveStrokes}
          editable={play.canDraw}
          onOp={play.canDraw ? handleCanvasOp : undefined}
          ariaLabel={defaultLocalizer.pick(play.theme.title, locale)}
        />
        {play.phase === "game_over" ? (
          <div className="party-row co-draw-done">
            <p className="party-banner party-banner--success" role="status">
              {t("games.coDraw.gameOverBanner")}
            </p>
            {onOpenArtworks ? (
              <button
                type="button"
                className="party-btn party-btn--primary"
                onClick={onOpenArtworks}
              >
                {t("games.drawGuess.openArtworksBtn")}
              </button>
            ) : null}
          </div>
        ) : null}
      </section>
    </div>
  );
}
