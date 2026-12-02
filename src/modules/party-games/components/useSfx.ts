/** One-off sound effects that follow the games page's own sound switches. */
import { useCallback, useRef } from "react";
import { useGameAudioControls } from "@core/audio/gameAudioChannel";
import { GameAudioEngine } from "../audio/gameAudioEngine";
import type { GameSfxId } from "../domain/gameAssets";

export function useSfx(): (sfx: GameSfxId) => void {
  const controls = useGameAudioControls();
  const engineRef = useRef<GameAudioEngine | null>(null);
  // Read through a ref, so flipping a switch does not replay the last sound.
  const allowedRef = useRef(false);
  // Screens that publish no controls (the TV) stay silent.
  allowedRef.current = Boolean(controls && controls.sfxEnabled && !controls.muted);

  return useCallback((sfx) => {
    if (!allowedRef.current) return;
    engineRef.current ??= new GameAudioEngine();
    engineRef.current.playSfx(sfx);
  }, []);
}
