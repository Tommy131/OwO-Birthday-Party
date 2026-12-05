/** Guests search Spotify and add a song to what the host's Spotify plays next. */
import { useState, type FormEvent } from "react";
import type { SpotifySearchResult } from "@domain/screen";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { errorText } from "@core/i18n/errorText";
import { apiFetch, apiSend } from "@app/apiClient";

export function SongRequestPanel({ locale }: { locale: SupportedLocale }) {
  const [query, setQuery] = useState("");
  const [tracks, setTracks] = useState<SpotifySearchResult[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const t = (key: string, params?: Record<string, string>) =>
    defaultLocalizer.t(locale, key, params);

  const search = async (event: FormEvent) => {
    event.preventDefault();
    if (!query.trim()) return;
    setBusy("search");
    setMessage(null);
    const res = await apiFetch<{ tracks: SpotifySearchResult[] }>(
      `/api/spotify/search?q=${encodeURIComponent(query.trim())}`
    );
    setBusy(null);
    if (res.ok) setTracks(res.data.tracks);
    else setMessage({ error: true, text: errorText(locale, res.error) });
  };

  const add = async (track: SpotifySearchResult) => {
    setBusy(track.trackId);
    setMessage(null);
    const res = await apiSend("/api/spotify/requests", "POST", { trackId: track.trackId });
    setBusy(null);
    setMessage(
      res.ok
        ? { error: false, text: t("songs.added", { title: track.title }) }
        : { error: true, text: errorText(locale, res.error) }
    );
  };

  return (
    <div className="song-requests">
      <p className="party-muted party-caption">{t("songs.hint")}</p>
      <form className="song-requests__search" onSubmit={(e) => void search(e)}>
        <input
          type="search"
          className="party-input"
          value={query}
          maxLength={80}
          placeholder={t("songs.searchPlaceholder")}
          aria-label={t("songs.searchPlaceholder")}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="submit" className="party-btn party-btn--primary" disabled={busy !== null}>
          {t("songs.search")}
        </button>
      </form>
      {message ? (
        <p
          className={`party-banner party-banner--${message.error ? "error" : "success"}`}
          role={message.error ? "alert" : "status"}
        >
          {message.text}
        </p>
      ) : null}
      {tracks && tracks.length === 0 ? (
        <p className="party-muted" role="status">
          {t("songs.nothing")}
        </p>
      ) : null}
      <ul className="party-list">
        {tracks?.map((track) => (
          <li key={track.trackId} className="party-list__item song-requests__item">
            {track.imageUrl ? <img src={track.imageUrl} alt="" /> : <span />}
            <span className="song-requests__name">
              <strong>{track.title}</strong>
              <span className="party-muted party-caption">{track.artists}</span>
            </span>
            <button
              type="button"
              className="party-chip party-chip--spotify"
              disabled={busy !== null}
              aria-label={t("songs.addNamed", { title: track.title })}
              onClick={() => void add(track)}
            >
              {t("songs.add")}
            </button>
          </li>
        ))}
      </ul>
      {tracks && tracks.length > 0 ? <span className="party-caption party-muted">Spotify</span> : null}
    </div>
  );
}
