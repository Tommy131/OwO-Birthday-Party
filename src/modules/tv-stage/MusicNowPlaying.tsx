/**
 * The song playing right now, for every place that shows it: the host's Spotify with its lyrics
 * when there is one, otherwise whatever the caller shows instead.
 */
import type { ReactNode } from "react";
import type { SupportedLocale } from "@domain/types";
import type { SharedPlayer } from "@modules/music-player/useSharedPlayer";
import { SpotifyNowPlaying } from "./SpotifyNowPlaying";

interface MusicNowPlayingProps {
  locale: SupportedLocale;
  player: SharedPlayer;
  /** Shown while Spotify has no song. */
  fallback: ReactNode;
  /** Leave the lyrics out where there is no room for them. */
  compact?: boolean | undefined;
}

export function MusicNowPlaying({ locale, player, fallback, compact }: MusicNowPlayingProps) {
  const track = player.screen?.nowPlaying;
  if (!track) return <>{fallback}</>;
  return (
    <SpotifyNowPlaying
      locale={locale}
      track={track}
      lyrics={!compact && (player.screen?.state.lyrics ?? false)}
      wave={!compact}
    />
  );
}
