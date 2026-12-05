/**
 * The show as a television puts it together, from the host's remote settings. The screen account
 * and the host's presentation mode both render this, so the two cannot drift apart.
 */
import type { ReactNode } from "react";
import { DEFAULT_SCREEN_STATE } from "@domain/screen";
import type { GameView } from "@domain/gameViews";
import type { PolaroidPhotoItem, SupportedLocale } from "@domain/types";
import type { RoomBus } from "@app/useLiveRoom";
import type { SharedPlayer } from "@modules/music-player/useSharedPlayer";
import type { PhotoWall } from "@modules/photo-wall/usePhotoWall";
import { DanmakuLayer } from "./DanmakuLayer";
import { KaraokeStage } from "./KaraokeStage";
import { ScreenMusicCard } from "./ScreenMusicCard";
import { TvPresentation } from "./TvPresentation";

interface LiveShowProps {
  locale: SupportedLocale;
  roomCode: string;
  bus: RoomBus;
  /** Guests in the room right now: the cake is cut into that many pieces. */
  present: number;
  wall: PhotoWall;
  player: SharedPlayer;
  game: GameView | null;
  photo: PolaroidPhotoItem | null;
  flying: boolean;
  /** Seconds to the cake; `null` when no time is set. */
  remaining: number | null;
  /** The guest Wi-Fi picture and whether it has the screen right now. */
  wifiImageUrl?: string | null | undefined;
  showWifi?: boolean | undefined;
  /** The way out of presentation mode; the television has none. */
  exit?: ReactNode;
}

export function LiveShow({ locale, wall, player, exit = null, ...show }: LiveShowProps) {
  const state = player.screen?.state ?? DEFAULT_SCREEN_STATE;
  return (
    <TvPresentation
      {...show}
      locale={locale}
      mode={state.mode}
      music={<ScreenMusicCard locale={locale} player={player} />}
      jam={player.state?.jam ?? null}
      song={player.screen?.nowPlaying ?? null}
      songRequests={player.screen?.requestsOpen ?? false}
      karaoke={<KaraokeStage locale={locale} player={player} />}
      overlay={
        state.danmu ? (
          <DanmakuLayer locale={locale} danmu={wall.danmu} speed={state.danmuSpeed} />
        ) : null
      }
      exit={exit}
    />
  );
}
