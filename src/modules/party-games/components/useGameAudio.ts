import { useEffect, useRef, useState } from "react";
import {
  resolvePhaseSfx,
  type GameBgmTrackId,
  type GameSfxId,
} from "@modules/party-games/domain/gameAssets";
import type { GameKind } from "@domain/gameViews";
import { GameAudioEngine } from "@modules/party-games/audio/gameAudioEngine";

export interface GameAudio {
  playing: boolean;
  muted: boolean;
  sfxEnabled: boolean;
  volume: number;
  togglePlaying(): void;
  toggleMuted(): void;
  toggleSfx(): void;
  setVolume(volume: number): void;
  playSfx(sfx: GameSfxId): void;
}

/** Background music and phase sound effects of the games page. */
export function useGameAudio(
  trackId: GameBgmTrackId,
  kind: GameKind | null,
  phase: string | null,
  externalMusicPlaying: boolean
): GameAudio {
  const engineRef = useRef<GameAudioEngine | null>(null);
  const previousPhaseRef = useRef<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [sfxEnabled, setSfxEnabled] = useState(true);
  const [volume, setVolume] = useState(0.45);

  useEffect(() => {
    const engine = new GameAudioEngine();
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setTrack(trackId);
    engine.setVolume(volume);
    engine.setMuted(muted);
    engine.setSfxEnabled(sfxEnabled);
    engine.setPlaying(playing);
  }, [trackId, volume, muted, sfxEnabled, playing]);

  // The shared party music wins over the local game loop.
  useEffect(() => {
    if (externalMusicPlaying) setPlaying(false);
  }, [externalMusicPlaying]);

  useEffect(() => {
    const previous = previousPhaseRef.current;
    previousPhaseRef.current = phase;
    // No effect for the phase that is already running when the page opens.
    const sfx = previous === null ? null : resolvePhaseSfx(kind, previous, phase);
    if (sfx) engineRef.current?.playSfx(sfx);
  }, [kind, phase]);

  return {
    playing,
    muted,
    sfxEnabled,
    volume,
    togglePlaying() {
      if (!playing) engineRef.current?.unlockOnGesture();
      setPlaying((p) => !p);
    },
    toggleMuted: () => setMuted((m) => !m),
    toggleSfx: () => setSfxEnabled((s) => !s),
    setVolume,
    playSfx: (sfx) => engineRef.current?.playSfx(sfx),
  };
}
