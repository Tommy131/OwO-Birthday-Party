import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { SpotifyAppSettings } from "@domain/screen";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { errorText } from "@core/i18n/errorText";
import { apiFetch, apiSend } from "@app/apiClient";
import { ConfirmModal } from "@core/ui/ConfirmModal";
import { PartyIcon } from "@core/ui/icons";

interface SpotifyAppFormProps {
  locale: SupportedLocale;
  /** The connection may have changed with the app. */
  onChanged: () => void;
}

/** The host enters the Spotify app's id and secret. A stored secret is never shown again. */
export function SpotifyAppForm({ locale, onChanged }: SpotifyAppFormProps) {
  const [app, setApp] = useState<SpotifyAppSettings | null>(null);
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = (key: string) => defaultLocalizer.t(locale, key);

  const show = useCallback((next: SpotifyAppSettings) => {
    setApp(next);
    setClientId(next.clientId);
    setClientSecret("");
  }, []);

  useEffect(() => {
    void apiFetch<SpotifyAppSettings>("/api/spotify/app").then((res) => {
      if (res.ok) show(res.data);
      else setError(errorText(locale, res.error));
    });
  }, [locale, show]);

  const send = async (method: "PUT" | "DELETE") => {
    setBusy(true);
    setSaved(false);
    setError(null);
    const res = await apiSend<SpotifyAppSettings>(
      "/api/spotify/app",
      method,
      method === "PUT" ? { clientId: clientId.trim(), clientSecret: clientSecret.trim() } : undefined
    );
    setBusy(false);
    setConfirming(false);
    if (!res.ok) return setError(errorText(locale, res.error));
    show(res.data);
    setSaved(true);
    onChanged();
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void send("PUT");
  };

  const keepsSecret = app?.source === "settings" && app.clientId === clientId.trim();

  return (
    <section className="party-card">
      <h2 className="party-h2">
        <PartyIcon name="lock" size={20} /> {t("spotifyApp.title")}
      </h2>
      <p className="party-muted">{t("spotifyApp.hint")}</p>
      {app ? (
        <p className="party-banner" role="status">
          {t(`spotifyApp.source_${app.source}`)}
        </p>
      ) : null}
      <form className="party-form" onSubmit={handleSubmit}>
        <label className="party-field">
          <span className="party-label">{t("spotifyApp.clientId")}</span>
          <input
            className="party-input party-mono"
            value={clientId}
            required
            maxLength={128}
            autoComplete="off"
            spellCheck={false}
            disabled={app === null}
            onChange={(e) => setClientId(e.target.value)}
          />
        </label>
        <label className="party-field">
          <span className="party-label">{t("spotifyApp.clientSecret")}</span>
          <input
            className="party-input party-mono"
            type="password"
            value={clientSecret}
            required={!keepsSecret}
            maxLength={128}
            autoComplete="new-password"
            placeholder={keepsSecret ? t("spotifyApp.secretKeep") : undefined}
            disabled={app === null}
            onChange={(e) => setClientSecret(e.target.value)}
          />
        </label>
        {app ? (
          <div className="party-field">
            <span className="party-label">{t("spotifyApp.redirectUri")}</span>
            <span className="party-mono">{app.redirectUri}</span>
            <span className="party-muted">{t("spotifyApp.redirectHint")}</span>
          </div>
        ) : null}
        {error ? (
          <p className="party-banner party-banner--error" role="alert">
            {error}
          </p>
        ) : null}
        {saved ? (
          <p className="party-banner party-banner--success" role="status">
            {t("spotifyApp.saved")}
          </p>
        ) : null}
        <div className="party-row">
          <button type="submit" className="party-btn party-btn--primary" disabled={busy || !app}>
            {t("spotifyApp.save")}
          </button>
          {app?.source === "settings" ? (
            <button type="button" className="party-btn" onClick={() => setConfirming(true)}>
              {t("spotifyApp.reset")}
            </button>
          ) : null}
        </div>
      </form>
      <ConfirmModal
        open={confirming}
        tone="danger"
        busy={busy}
        title={t("spotifyApp.resetTitle")}
        description={t("spotifyApp.resetHint")}
        confirmLabel={t("spotifyApp.reset")}
        cancelLabel={t("spotifyApp.cancel")}
        onConfirm={() => void send("DELETE")}
        onCancel={() => setConfirming(false)}
      />
    </section>
  );
}
