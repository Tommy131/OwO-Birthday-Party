import { useState } from "react";
import type { GameView } from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import { getSharedAudio } from "@core/audio/sharedAudio";
import { enableVoiceAnalyser, unlockVoice } from "@core/audio/voicePlayer";
import { useNarration } from "@app/useNarration";

/**
 * Reads every new announcement aloud on the shared screen. It starts only after a tap, which
 * also unlocks audio playback.
 */
export function useNarrator(roomCode: string, game: GameView | null, locale: SupportedLocale) {
  const [enabled, setEnabled] = useState(false);
  useNarration({ roomCode, game, locale, active: enabled });

  return {
    enabled,
    toggle: () => {
      if (!enabled) {
        unlockVoice();
        // The judge on the presentation hears the clips through the shared context.
        enableVoiceAnalyser();
        void getSharedAudio()
          ?.resume()
          .catch(() => {});
      }
      setEnabled((v) => !v);
    },
  };
}
