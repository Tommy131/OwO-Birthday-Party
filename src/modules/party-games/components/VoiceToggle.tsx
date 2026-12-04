import type { GameView } from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import { unlockVoice } from "@core/audio/voicePlayer";
import { useVoiceSwitch } from "@core/audio/voiceSwitch";
import { defaultLocalizer } from "@core/i18n/localizer";
import { useNarration } from "@app/useNarration";

interface VoiceToggleProps {
  locale: SupportedLocale;
  roomCode: string;
  game: GameView;
  /** The shared screen is speaking, so this phone stays quiet. */
  muted: boolean;
}

/** The phone's own narration, in the language its owner reads. */
export function VoiceToggle({ locale, roomCode, game, muted }: VoiceToggleProps) {
  const [on, toggle] = useVoiceSwitch();
  useNarration({ roomCode, game, locale, active: on && !muted });
  const t = (key: string) => defaultLocalizer.t(locale, key);

  return (
    <>
      <button
        type="button"
        className={`party-chip ${on ? "party-chip--active" : ""}`}
        aria-pressed={on}
        onClick={() => {
          // Inside the tap, so iOS lets later sentences play.
          if (!on) unlockVoice();
          toggle();
        }}
      >
        {t(on ? "voice.on" : "voice.off")}
      </button>
      {on && muted ? (
        <span className="party-muted party-caption" role="status">
          {t("voice.mutedByScreen")}
        </span>
      ) : null}
    </>
  );
}
