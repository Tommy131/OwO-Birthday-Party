import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { useVoiceInput, type MicPermissionState } from "./useVoiceInput";
import { PartyIcon } from "@core/ui/icons";

interface VoiceInputControlProps {
  locale: SupportedLocale;
  active: boolean;
  disabled?: boolean;
  micPermission: MicPermissionState;
  onMicPermissionChange: (next: MicPermissionState) => void;
  onTranscript: (text: string) => void;
  compact?: boolean;
}

export function VoiceInputControl({
  locale,
  active,
  disabled = false,
  micPermission,
  onMicPermissionChange,
  onTranscript,
  compact = false,
}: VoiceInputControlProps) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);

  const voice = useVoiceInput({
    locale,
    active: active && !disabled,
    autoStart: true,
    micPermission,
    onMicPermissionChange,
    onTranscript,
  });

  if (!voice.localeSupported) {
    return (
      <p className={compact ? "gt-voice-note" : "party-muted"} role="status">
        {t("games.voice.localeUnsupported")}
      </p>
    );
  }

  if (!voice.supported) {
    return (
      <p className={compact ? "gt-voice-note" : "party-muted"} role="status">
        {t("games.voice.unsupported")}
      </p>
    );
  }

  const label = voice.listening ? t("games.voice.listening") : t("games.voice.holdToSpeak");

  return (
    <div className={compact ? "gt-voice" : "voice-input-box"}>
      <div className="voice-input-box__controls">
        <button
          type="button"
          className={`party-btn voice-hold-btn ${voice.listening ? "voice-hold-btn--active" : "party-btn--accent"}`}
          disabled={disabled}
          aria-pressed={voice.listening}
          onPointerDown={(e) => {
            if (disabled) return;
            e.preventDefault();
            if (!voice.listening) {
              voice.requestAndStart();
            }
          }}
          onPointerUp={() => {
            if (voice.listening) voice.stopListening();
          }}
          onPointerCancel={() => {
            if (voice.listening) voice.stopListening();
          }}
          onClick={() => {
            // Keyboard / assistive click fallback: toggle listening when activated via keyboard.
            if (disabled) return;
            if (voice.listening) voice.stopListening();
            else voice.requestAndStart();
          }}
        >
          <PartyIcon name="mic" />
          <span>{label}</span>
        </button>
        {voice.listening ? (
          <button
            type="button"
            className="party-chip"
            onClick={() => voice.stopListening()}
          >
            {t("games.voice.stop")}
          </button>
        ) : null}
      </div>
      {voice.interimText ? (
        <p className={compact ? "gt-voice-interim" : "party-muted"} aria-live="polite">
          {voice.interimText}
        </p>
      ) : null}
      {voice.error === "permission" || micPermission === "denied" ? (
        <p className={compact ? "gt-voice-note" : "party-muted"} role="alert">
          {t("games.voice.permissionDenied")}
        </p>
      ) : null}
    </div>
  );
}
