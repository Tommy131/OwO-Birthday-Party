/** The collapsed player: cover, title and progress. The whole card is the one way into the player. */
import { useEffect, useState, type ReactNode, type Ref } from "react";
import type { NowPlaying } from "@domain/screen";
import { PartyIcon } from "@core/ui/icons";
import { formatTimeSeconds } from "@modules/music-player/domain/playlistLogic";
import { usePlaybackClock } from "@modules/tv-stage/usePlaybackClock";

const TICK_MS = 500;

/** The album cover, or a note (moving bars while the party player sounds) where there is none. */
export function DockCover({ imageUrl, playing }: { imageUrl: string | null; playing: boolean }) {
  return (
    <span className="music-dock__cover" aria-hidden="true">
      {imageUrl ? (
        <img src={imageUrl} alt="" />
      ) : playing ? (
        <span className="music-eq music-eq--running">
          <span />
          <span />
          <span />
          <span />
        </span>
      ) : (
        <PartyIcon name="music" size={18} />
      )}
    </span>
  );
}

/** Position and length in seconds. Decorative here: the open player has the labelled controls. */
export function DockProgress({ position, duration }: { position: number; duration: number }) {
  return (
    <span className="music-dock__progress party-mono">
      <span>{formatTimeSeconds(position)}</span>
      <progress aria-hidden="true" max={duration} value={Math.min(position, duration)} />
      <span>{formatTimeSeconds(duration)}</span>
    </span>
  );
}

/** The same for the host's Spotify, counted on between the server's answers. */
export function SpotifyDockProgress({ track }: { track: NowPlaying }) {
  const clock = usePlaybackClock(track);
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!track.playing) return;
    const timer = window.setInterval(() => setTick((n) => n + 1), TICK_MS);
    return () => window.clearInterval(timer);
  }, [track]);

  return <DockProgress position={clock() / 1000} duration={track.durationMs / 1000} />;
}

interface DockMiniProps {
  label: string;
  cover: ReactNode;
  title: string;
  subtitle: ReactNode;
  /** Marks a title that comes from Spotify, not from the party player. */
  fromSpotify: boolean;
  progress: ReactNode;
  buttonRef: Ref<HTMLButtonElement>;
  onOpen: () => void;
}

export function DockMini(props: DockMiniProps) {
  return (
    <button
      ref={props.buttonRef}
      type="button"
      className="music-dock__open"
      aria-expanded={false}
      onClick={props.onOpen}
    >
      {/* The name keeps every visible word, after saying what the button does. */}
      <span className="party-visually-hidden">{props.label}: </span>
      {props.cover}
      <span className="music-dock__meta">
        <strong className="music-dock__title">{props.title}</strong>
        <span
          className={`party-mono music-dock__sub ${props.fromSpotify ? "music-dock__source" : ""}`}
        >
          {props.subtitle}
        </span>
      </span>
      {props.progress}
    </button>
  );
}
