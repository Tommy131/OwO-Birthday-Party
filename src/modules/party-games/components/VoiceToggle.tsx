import type { SupportedLocale } from "@domain/types";
import { unlockVoice } from "@core/audio/voicePlayer";
import { useVoiceSwitch } from "@core/audio/voiceSwitch";
import { defaultLocalizer } from "@core/i18n/localizer";

/**
 * Switches this phone's narration. It only shows the switch: on phones it sits in a menu that
 * closes again, so the page itself does the speaking.
 */
export function VoiceToggle({ locale, muted }: { locale: SupportedLocale; muted: boolean }) {
  const [on, toggle] = useVoiceSwitch();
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
