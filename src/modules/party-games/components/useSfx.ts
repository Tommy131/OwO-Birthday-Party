/**
 * Reveal and award sounds. A party has one loud screen: the TV plays them, phones stay quiet
 * unless their owner asks for sound.
 */
import { createContext, useCallback, useContext, useRef } from "react";
import { useGameAudioControls } from "@core/audio/gameAudioChannel";
import { usePartySfxSwitch } from "@core/audio/partySfx";
import { GameAudioEngine } from "../audio/gameAudioEngine";
import type { GameSfxId } from "../domain/gameAssets";

/** Provided by the TV stage; everywhere else the screen counts as somebody's phone. */
export const SharedScreen = createContext(false);

export function useSfx(): (sfx: GameSfxId) => void {
  const shared = useContext(SharedScreen);
  const controls = useGameAudioControls();
  const [wanted] = usePartySfxSwitch(shared ? "tv" : "phone");
  const engineRef = useRef<GameAudioEngine | null>(null);
  // Read through a ref, so flipping a switch does not replay the last sound.
  const allowedRef = useRef(false);
  // A phone's own mute switches still win.
  allowedRef.current = wanted && !(controls && (controls.muted || !controls.sfxEnabled));

  return useCallback((sfx) => {
    if (!allowedRef.current) return;
    engineRef.current ??= new GameAudioEngine();
    engineRef.current.playSfx(sfx);
  }, []);
}
