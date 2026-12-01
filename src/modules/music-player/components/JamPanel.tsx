import { useState, type FormEvent } from "react";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import type { SharedPlayer } from "@modules/music-player/useSharedPlayer";
import { QrCodeCard } from "./QrCodeCard";

/**
 * Spotify is used through Jam only: Spotify's own app keeps the queue and playback
 * in step, so this panel just shares the invite and lets the host set it.
 */
export function JamPanel({ locale, player }: { locale: SupportedLocale; player: SharedPlayer }) {
  const [url, setUrl] = useState("");
  const [label, setLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const jam = player.state?.jam ?? null;
  const t = (key: string) => defaultLocalizer.t(locale, key);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSaved(false);
    const result = await player.bindJam(url, label);
    setError(result.ok ? null : (result.error ?? t("spotify.invalidSessionUrl")));
    if (result.ok) {
      setSaved(true);
      setUrl("");
      setLabel("");
    }
  };

  return (
    <div className="spotify-panel">
      {jam ? (
        <QrCodeCard
          locale={locale}
          url={jam.url}
          compact
          title={jam.label || t("spotify.jamActiveTitle")}
          subtitle={t("spotify.jamSubtitle")}
        />
      ) : (
        <p className="party-banner" role="status">
          {t("spotify.noJam")}
        </p>
      )}

      {player.isHost ? (
        <form className="spotify-jam-form" onSubmit={(e) => void handleSubmit(e)}>
          <div className="party-row party-row--between">
            <span className="party-label">{t("spotify.bindJamTitle")}</span>
            {jam ? (
              <button
                type="button"
                className="party-chip"
                onClick={() => {
                  setSaved(false);
                  void player.clearJam();
                }}
              >
                {t("spotify.resetJamBtn")}
              </button>
            ) : null}
          </div>
          <p className="party-muted party-caption">{t("spotify.bindJamHint")}</p>
          <div className="party-row">
            <input
              type="text"
              className="party-input music-input music-input--wide"
              placeholder={t("spotify.jamPlaceholder")}
              aria-label={t("spotify.bindJamTitle")}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
            <input
              type="text"
              className="party-input music-input"
              placeholder={t("spotify.jamLabelPlaceholder")}
              aria-label={t("spotify.jamLabelPlaceholder")}
              maxLength={120}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
            <button type="submit" className="party-btn party-btn--spotify">
              {t("spotify.bindJamBtn")}
            </button>
          </div>
          {error ? (
            <p className="party-banner party-banner--error" role="alert">
              {error}
            </p>
          ) : null}
          {saved ? (
            <p className="party-banner party-banner--success" role="status">
              {t("spotify.sessionSaved")}
            </p>
          ) : null}
        </form>
      ) : null}
    </div>
  );
}
