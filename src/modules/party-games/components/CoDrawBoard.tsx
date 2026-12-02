import { useEffect, useState } from "react";
import {
  applyCanvasOp,
  CO_DRAW_MAX_STROKES,
  type CanvasOp,
  type DrawingStroke,
} from "@domain/drawing";
import type { CoDrawView } from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import { apiSend } from "@app/apiClient";
import type { RoomBus } from "@app/useLiveRoom";
import { defaultLocalizer } from "@core/i18n/localizer";
import { DrawingCanvas } from "./DrawingCanvas";

interface CoDrawBoardProps {
  locale: SupportedLocale;
  userId: string;
  roomCode: string;
  gameId: string;
  bus: RoomBus;
  play: CoDrawView;
  onOpenArtworks?: (() => void) | undefined;
}

function tagLocalOp(op: CanvasOp, userId: string): CanvasOp {
  if (op.op === "upsert_stroke") {
    return {
      op: "upsert_stroke",
      stroke: { ...op.stroke, authorUserId: userId },
    };
  }
  return { op: op.op, authorUserId: userId };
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
  const [liveStrokes, setLiveStrokes] = useState<DrawingStroke[]>(play.strokes);

  useEffect(() => {
    setLiveStrokes(play.strokes);
  }, [play.strokes, play.phase]);

  useEffect(
    () =>
      bus.subscribe((frame) => {
        if (frame.type !== "game.canvas.updated") return;
        const payload = frame.payload as { gameId?: string; op?: CanvasOp };
        if (payload.gameId !== gameId || !payload.op) return;
        setLiveStrokes((prev) => applyCanvasOp(prev, payload.op!, CO_DRAW_MAX_STROKES));
      }),
    [bus, gameId]
  );

  const handleCanvasOp = (op: CanvasOp) => {
    const tagged = userId ? tagLocalOp(op, userId) : op;
    setLiveStrokes((prev) => applyCanvasOp(prev, tagged, CO_DRAW_MAX_STROKES));
    void apiSend(`/api/rooms/${encodeURIComponent(roomCode)}/game/draw`, "POST", {
      op,
      gameId,
    });
  };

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
