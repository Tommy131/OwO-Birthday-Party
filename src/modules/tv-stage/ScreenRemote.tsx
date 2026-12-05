/** The host's remote control for the television. */
import { useState } from "react";
import { DANMU_SPEEDS, SCREEN_MODES, type ScreenSnapshot } from "@domain/screen";
import type { DanmuMessage, SupportedLocale } from "@domain/types";
import { defaultLocalizer, SUPPORTED_LOCALES } from "@core/i18n/localizer";
import { errorText } from "@core/i18n/errorText";
import { apiSend } from "@app/apiClient";

interface ScreenRemoteProps {
  locale: SupportedLocale;
  screen: ScreenSnapshot;
  danmu: DanmuMessage[];
  onRemoveDanmu: (id: string) => void;
}

const LISTED = 8;

export function ScreenRemote({ locale, screen, danmu, onRemoveDanmu }: ScreenRemoteProps) {
  const [error, setError] = useState<string | null>(null);
  const t = (key: string) => defaultLocalizer.t(locale, key);
  const { state } = screen;

  const steer = async (patch: object) => {
    setError(null);
    // The new state arrives over the player socket.
    const res = await apiSend("/api/screen/state", "PATCH", patch);
    if (!res.ok) setError(errorText(locale, res.error));
  };

  const chip = (label: string, active: boolean, patch: object) => (
    <button
      key={label}
      type="button"
      className={`party-chip ${active ? "party-chip--active" : ""}`}
      aria-pressed={active}
      onClick={() => void steer(patch)}
    >
      {label}
    </button>
  );

  return (
    <section className="party-card">
      <h2 className="party-h2">{t("screen.remoteTitle")}</h2>
      <p className="party-banner" role="status">
        {t(!screen.online ? "screen.offline" : screen.speaking ? "screen.speaking" : "screen.online")}
      </p>
      {error ? (
        <p className="party-banner party-banner--error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="screen-remote-groups">
        <div className="screen-remote-group">
          <h3 className="party-label">{t("screen.mode")}</h3>
          <div className="party-row">
            {SCREEN_MODES.map((mode) =>
              chip(t(`screen.mode_${mode}`), state.mode === mode, { mode })
            )}
          </div>
        </div>

        <div className="screen-remote-group">
          <h3 className="party-label">{t("screen.photos")}</h3>
          <div className="party-row">
            {chip(t("screen.slideshow"), state.slideshow, { slideshow: !state.slideshow })}
            <button type="button" className="party-btn" onClick={() => void steer({ nextSlide: true })}>
              {t("tv.nextPhoto")}
            </button>
          </div>
        </div>

        <div className="screen-remote-group">
          <h3 className="party-label">{t("screen.musicTitle")}</h3>
          <div className="party-row">
            {chip(t("nowPlaying.lyrics"), state.lyrics, { lyrics: !state.lyrics })}
            {chip(t("songs.toggle"), state.requests, { requests: !state.requests })}
          </div>
        </div>

        <div className="screen-remote-group">
          <h3 className="party-label">{t("screen.narration")}</h3>
          <div className="party-row">
            {chip(t("screen.narrationToggle"), state.narration, { narration: !state.narration })}
            {SUPPORTED_LOCALES.map(({ code, nativeLabel }) =>
              chip(nativeLabel, state.locale === code, { locale: code })
            )}
          </div>
        </div>

        <div className="screen-remote-group">
          <h3 className="party-label">{t("tv.danmuTitle")}</h3>
          <div className="party-row">
            {chip(t("screen.danmuToggle"), state.danmu, { danmu: !state.danmu })}
            {DANMU_SPEEDS.map((danmuSpeed) =>
              chip(t(`screen.speed_${danmuSpeed}`), state.danmuSpeed === danmuSpeed, { danmuSpeed })
            )}
          </div>
        </div>
      </div>
      <ul className="party-list">
        {danmu.slice(0, LISTED).map((item) => (
          <li key={item.id} className="party-list__item party-row party-row--between">
            <span>
              <strong>{item.author}</strong>: {item.text}
            </span>
            <button type="button" className="party-chip" onClick={() => onRemoveDanmu(item.id)}>
              {t("screen.removeDanmu")}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
