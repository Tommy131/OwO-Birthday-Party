import { useCallback, useEffect, useRef, useState } from "react";
import type { SharedPlayer } from "@modules/music-player/useSharedPlayer";

/** Seek the speaker only when it is further off than this. */
const RESYNC_SEC = 1.2;
const REPORT_MS = 4000;

/**
 * Drives the one <audio> element that makes sound when this device is the speaker,
 * and reports its progress back so everyone else sees it.
 */
export function useSpeakerOutput(player: SharedPlayer) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const appliedRef = useRef({ revision: 0, trackId: "" });
  const playerRef = useRef(player);
  playerRef.current = player;
  const [blocked, setBlocked] = useState(false);

  const { state, isSpeaker, tracks } = player;
  const track = tracks.find((item) => item.id === state?.trackId) ?? null;
  const trackUrl = track?.url ?? null;

  const sync = useCallback(() => {
    const audio = audioRef.current;
    const { state: now, isSpeaker: speaking, currentPosition } = playerRef.current;
    if (!audio) {
      return;
    }
    if (!speaking || !now || !trackUrl) {
      audio.pause();
      setBlocked(false);
      return;
    }
    if (audio.getAttribute("src") !== trackUrl) {
      audio.setAttribute("src", trackUrl);
    }
    audio.volume = now.volume;
    appliedRef.current = { revision: now.revision, trackId: now.trackId };
    const target = currentPosition();
    if (audio.readyState >= 1 && Math.abs(audio.currentTime - target) > RESYNC_SEC) {
      audio.currentTime = target;
    }
    if (!now.isPlaying) {
      audio.pause();
    } else if (audio.paused) {
      audio.play().then(
        () => setBlocked(false),
        // Autoplay needs a tap on this device first.
        (error: unknown) =>
          setBlocked(error instanceof DOMException && error.name === "NotAllowedError")
      );
    }
  }, [trackUrl]);

  useEffect(sync, [sync, isSpeaker, state?.revision, state?.anchorMs]);

  const report = useCallback((endedTrackId?: string) => {
    const audio = audioRef.current;
    if (!audio || !playerRef.current.isSpeaker) {
      return;
    }
    const audible = !audio.paused && audio.readyState >= 2;
    playerRef.current.report({
      revision: appliedRef.current.revision,
      positionSec: audible ? audio.currentTime : null,
      durationSec:
        Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : null,
      ...(endedTrackId ? { endedTrackId } : {}),
    });
  }, []);

  // Heartbeat: also keeps this device registered as the speaker.
  useEffect(() => {
    if (!isSpeaker) {
      return;
    }
    const timer = window.setInterval(() => report(), REPORT_MS);
    return () => window.clearInterval(timer);
  }, [isSpeaker, report]);

  /** Call from a click handler so the browser allows later remote-triggered playback. */
  const unlock = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }
    if (!audio.getAttribute("src") && trackUrl) {
      audio.setAttribute("src", trackUrl);
    }
    audio.play().then(
      () => {
        setBlocked(false);
        // Stay silent unless this device is the speaker and the party player is running.
        if (!(playerRef.current.isSpeaker && playerRef.current.state?.isPlaying)) {
          audio.pause();
        }
      },
      () => undefined
    );
  }, [trackUrl]);

  return {
    audioRef,
    blocked,
    unlock,
    audioProps: {
      preload: "metadata" as const,
      onLoadedMetadata: () => {
        sync();
        report();
      },
      onEnded: () => report(appliedRef.current.trackId),
    },
  };
}
