import { useEffect, useState, type FormEvent } from "react";
import type {
  SpotifyQueueItem,
  SpotifySessionConfig,
  SupportedLocale,
  UserRole,
} from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import {
  CURATED_SPOTIFY_HITS,
  buildSpotifyCodeSvgUrl,
  buildSpotifyQrUrl,
  isLoopbackUrl,
  parseSpotifyInput,
  parseSpotifySessionLink,
} from "@modules/music-player/domain/spotifyParser";
import { QrCodeCard } from "./QrCodeCard";

interface SpotifyJukeboxPanelProps {
  locale: SupportedLocale;
  roomCode?: string | null | undefined;
  demoMode?: boolean | undefined;
  queue: SpotifyQueueItem[];
  spotifySession?: SpotifySessionConfig | null | undefined;
  lanOriginCandidates?: string[] | undefined;
  customWebOrigin?: string | undefined;
  onCustomWebOriginChange?: ((origin: string) => void) | undefined;
  currentUserId?: string | undefined;
  currentUserRole?: UserRole | undefined;
  onBindSpotifySession?:
    | ((input: { url: string; label?: string }) => Promise<{ ok: boolean; error?: string }>)
    | undefined;
  onClearSpotifySession?: (() => void) | undefined;
  onAddTrack: (input: {
    url: string;
    title?: string;
    artist?: string;
    note?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onVoteTrack: (itemId: string) => void;
  onRemoveTrack: (itemId: string) => void;
}

export function SpotifyJukeboxPanel({
  locale,
  roomCode = null,
  demoMode = false,
  queue,
  spotifySession = null,
  lanOriginCandidates = [],
  customWebOrigin = "",
  onCustomWebOriginChange,
  currentUserId,
  currentUserRole,
  onBindSpotifySession,
  onClearSpotifySession,
  onAddTrack,
  onVoteTrack,
  onRemoveTrack,
}: SpotifyJukeboxPanelProps) {
  const [showQr, setShowQr] = useState(true);
  const [qrMode, setQrMode] = useState<"spotify-native" | "web-queue">("spotify-native");
  const [selectedId, setSelectedId] = useState<string>(() => queue[0]?.id ?? "");

  // Bind Spotify Jam / Collaborative Playlist form
  const [sessionInputUrl, setSessionInputUrl] = useState("");
  const [sessionLabel, setSessionLabel] = useState("");
  const [sessionSaving, setSessionSaving] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  // Add individual song form
  const [songUrl, setSongUrl] = useState("");
  const [songTitle, setSongTitle] = useState("");
  const [songNote, setSongNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (queue.length === 0) {
      setSelectedId("");
      return;
    }
    if (!queue.some((item) => item.id === selectedId)) {
      setSelectedId(queue[0]?.id ?? "");
    }
  }, [queue, selectedId]);

  const activeItem = queue.find((item) => item.id === selectedId) ?? queue[0] ?? null;

  // Native Spotify target (always real public spotify.link / open.spotify.com URL, never 127.0.0.1)
  const fallbackTrack = activeItem ?? null;
  const nativeTargetUrl =
    spotifySession?.sessionUrl ??
    fallbackTrack?.spotifyUrl ??
    CURATED_SPOTIFY_HITS[0]?.url ??
    "https://open.spotify.com/track/32OlwWuMpZ6b0aN2RZOeMS";
  const nativeSpotifyCodeUrl = spotifySession
    ? spotifySession.spotifyCodeUrl
    : fallbackTrack
      ? buildSpotifyCodeSvgUrl(`spotify:${fallbackTrack.spotifyType}:${fallbackTrack.spotifyId}`)
      : buildSpotifyCodeSvgUrl("spotify:track:32OlwWuMpZ6b0aN2RZOeMS");

  // Web Queue URL (uses user-specified LAN / HTTPS domain or current window origin)
  const rawOrigin =
    customWebOrigin.trim() ||
    (typeof window !== "undefined" ? window.location.origin : "http://127.0.0.1:5173");
  const webQueueUrl = buildSpotifyQrUrl(rawOrigin, { demoMode, roomCode });
  const webIsLoopback = isLoopbackUrl(webQueueUrl);

  const handleBindSession = async (e: FormEvent) => {
    e.preventDefault();
    setSessionError(null);
    setSessionNotice(null);
    const parsed = parseSpotifySessionLink(sessionInputUrl);
    if (!parsed.ok) {
      setSessionError(defaultLocalizer.t(locale, "spotify.invalidSessionUrl"));
      return;
    }
    if (!onBindSpotifySession) {
      return;
    }
    setSessionSaving(true);
    try {
      const res = await onBindSpotifySession({
        url: sessionInputUrl,
        ...(sessionLabel.trim() ? { label: sessionLabel.trim() } : {}),
      });
      if (!res.ok) {
        setSessionError(res.error ?? defaultLocalizer.t(locale, "spotify.invalidSessionUrl"));
        return;
      }
      setSessionNotice(defaultLocalizer.t(locale, "spotify.sessionSaved"));
      setSessionInputUrl("");
      setSessionLabel("");
    } finally {
      setSessionSaving(false);
    }
  };

  const submitTrackPayload = async (input: {
    url: string;
    title?: string;
    artist?: string;
    note?: string;
  }) => {
    setErrorMsg(null);
    setNotice(null);
    const parsed = parseSpotifyInput(input.url);
    if (!parsed.ok) {
      setErrorMsg(defaultLocalizer.t(locale, "spotify.invalidUrl"));
      return false;
    }
    setSubmitting(true);
    try {
      const res = await onAddTrack(input);
      if (!res.ok) {
        setErrorMsg(res.error ?? defaultLocalizer.t(locale, "spotify.invalidUrl"));
        return false;
      }
      setNotice(
        defaultLocalizer.t(locale, "spotify.addedNotice", {
          title: input.title?.trim() || parsed.link.id,
        })
      );
      return true;
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitTrack = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await submitTrackPayload({
      url: songUrl,
      ...(songTitle.trim() ? { title: songTitle.trim() } : {}),
      ...(songNote.trim() ? { note: songNote.trim() } : {}),
    });
    if (ok) {
      setSongUrl("");
      setSongTitle("");
      setSongNote("");
    }
  };

  return (
    <div className="spotify-panel">
      <div className="party-row" style={{ justifyContent: "space-between" }}>
        <div className="party-row">
          <span className="party-badge party-badge--spotify">Spotify QR</span>
          <strong className="party-label">{defaultLocalizer.t(locale, "spotify.panelTitle")}</strong>
        </div>
        <button
          type="button"
          className={`party-chip ${showQr ? "party-chip--active" : ""}`}
          onClick={() => setShowQr((s) => !s)}
        >
          {showQr
            ? defaultLocalizer.t(locale, "spotify.hideQrBtn")
            : defaultLocalizer.t(locale, "spotify.showQrBtn")}
        </button>
      </div>

      {showQr ? (
        <div className="spotify-qr-section">
          <div className="spotify-mode-tabs" role="tablist" aria-label={defaultLocalizer.t(locale, "spotify.qrTitle")}>
            <button
              type="button"
              role="tab"
              aria-selected={qrMode === "spotify-native"}
              className={`party-chip ${qrMode === "spotify-native" ? "party-chip--spotify" : ""}`}
              onClick={() => setQrMode("spotify-native")}
            >
              {defaultLocalizer.t(locale, "spotify.modeNative")}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={qrMode === "web-queue"}
              className={`party-chip ${qrMode === "web-queue" ? "party-chip--active" : ""}`}
              onClick={() => setQrMode("web-queue")}
            >
              {defaultLocalizer.t(locale, "spotify.modeWebQueue")}
            </button>
          </div>

          {qrMode === "spotify-native" ? (
            <>
              <QrCodeCard
                locale={locale}
                url={nativeTargetUrl}
                compact
                spotifyCodeUrl={nativeSpotifyCodeUrl}
                titleOverride={
                  spotifySession?.label
                    ? spotifySession.label
                    : spotifySession
                      ? defaultLocalizer.t(locale, "spotify.jamActiveTitle")
                      : defaultLocalizer.t(locale, "spotify.nativeQrTitle")
                }
                subtitleOverride={defaultLocalizer.t(locale, "spotify.nativeQrSubtitle")}
                openExternalHref={nativeTargetUrl}
              />

              <form className="spotify-jam-form" onSubmit={(e) => void handleBindSession(e)}>
                <div className="party-row" style={{ justifyContent: "space-between" }}>
                  <span className="party-label">{defaultLocalizer.t(locale, "spotify.bindJamTitle")}</span>
                  {spotifySession && onClearSpotifySession ? (
                    <button type="button" className="party-chip" onClick={onClearSpotifySession}>
                      {defaultLocalizer.t(locale, "spotify.resetJamBtn")}
                    </button>
                  ) : null}
                </div>
                <p className="party-muted" style={{ fontSize: "var(--font-size-caption)" }}>
                  {defaultLocalizer.t(locale, "spotify.bindJamHint")}
                </p>
                <div className="party-row">
                  <input
                    type="text"
                    className="party-input"
                    style={{ flex: "2 1 180px", minHeight: "38px" }}
                    placeholder={defaultLocalizer.t(locale, "spotify.jamPlaceholder")}
                    aria-label={defaultLocalizer.t(locale, "spotify.bindJamTitle")}
                    value={sessionInputUrl}
                    onChange={(e) => setSessionInputUrl(e.target.value)}
                  />
                  <input
                    type="text"
                    className="party-input"
                    style={{ flex: "1 1 110px", minHeight: "38px" }}
                    placeholder={defaultLocalizer.t(locale, "spotify.jamLabelPlaceholder")}
                    aria-label={defaultLocalizer.t(locale, "spotify.jamLabelPlaceholder")}
                    value={sessionLabel}
                    onChange={(e) => setSessionLabel(e.target.value)}
                  />
                  <button
                    type="submit"
                    disabled={sessionSaving}
                    className="party-btn party-btn--spotify"
                    style={{ minHeight: "38px" }}
                  >
                    {defaultLocalizer.t(locale, "spotify.bindJamBtn")}
                  </button>
                </div>
                {sessionError ? (
                  <p className="party-banner party-banner--error" role="alert" style={{ padding: "6px 10px" }}>
                    {sessionError}
                  </p>
                ) : null}
                {sessionNotice ? (
                  <p className="party-banner party-banner--success" role="status" style={{ padding: "6px 10px" }}>
                    {sessionNotice}
                  </p>
                ) : null}
              </form>
            </>
          ) : (
            <>
              <QrCodeCard
                locale={locale}
                url={webQueueUrl}
                compact
                loopbackWarning={webIsLoopback}
                titleOverride={defaultLocalizer.t(locale, "spotify.webQrTitle")}
                subtitleOverride={defaultLocalizer.t(locale, "spotify.webQrSubtitle")}
              />
              <div className="spotify-jam-form">
                <label className="party-label" htmlFor="spotify-lan-origin-input">
                  {defaultLocalizer.t(locale, "spotify.lanOriginLabel")}
                </label>
                <div className="party-row">
                  <input
                    id="spotify-lan-origin-input"
                    type="text"
                    className="party-input"
                    style={{ flex: "1 1 210px", minHeight: "38px" }}
                    placeholder="http://192.168.x.x:3000 or https://party.example.com"
                    value={customWebOrigin}
                    onChange={(e) => onCustomWebOriginChange?.(e.target.value)}
                  />
                  {customWebOrigin ? (
                    <button
                      type="button"
                      className="party-chip"
                      onClick={() => onCustomWebOriginChange?.("")}
                    >
                      {defaultLocalizer.t(locale, "hostInvite.cancelBtn")}
                    </button>
                  ) : null}
                </div>
                {lanOriginCandidates.length > 0 ? (
                  <div className="party-row">
                    <span className="party-muted" style={{ fontSize: "var(--font-size-caption)" }}>
                      {defaultLocalizer.t(locale, "spotify.detectedLanLabel")}
                    </span>
                    {lanOriginCandidates.map((originCandidate) => (
                      <button
                        key={originCandidate}
                        type="button"
                        className="party-chip party-mono"
                        onClick={() => onCustomWebOriginChange?.(originCandidate)}
                      >
                        {originCandidate}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </>
          )}
        </div>
      ) : null}

      {activeItem ? (
        <div className="spotify-embed-wrap">
          <div className="party-row" style={{ justifyContent: "space-between" }}>
            <span className="party-label">
              {defaultLocalizer.t(locale, "spotify.nowSpinning", { title: activeItem.title })}
            </span>
            <a
              href={activeItem.spotifyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="party-chip party-chip--spotify"
            >
              {defaultLocalizer.t(locale, "spotify.openInSpotify")}
            </a>
          </div>
          <iframe
            className="spotify-embed-iframe"
            src={activeItem.embedUrl}
            title={`Spotify Player: ${activeItem.title}`}
            height="152"
            loading="lazy"
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
          />
        </div>
      ) : null}

      <form className="music-url-form" onSubmit={(e) => void handleSubmitTrack(e)}>
        <span className="party-label">{defaultLocalizer.t(locale, "spotify.addFormTitle")}</span>
        <div className="party-row">
          <input
            type="text"
            className="party-input"
            style={{ flex: "2 1 190px", minHeight: "40px" }}
            placeholder={defaultLocalizer.t(locale, "spotify.urlPlaceholder")}
            aria-label={defaultLocalizer.t(locale, "spotify.urlPlaceholder")}
            value={songUrl}
            onChange={(e) => setSongUrl(e.target.value)}
          />
          <input
            type="text"
            className="party-input"
            style={{ flex: "1 1 120px", minHeight: "40px" }}
            placeholder={defaultLocalizer.t(locale, "spotify.titlePlaceholder")}
            aria-label={defaultLocalizer.t(locale, "spotify.titlePlaceholder")}
            value={songTitle}
            onChange={(e) => setSongTitle(e.target.value)}
          />
        </div>
        <div className="party-row">
          <input
            type="text"
            className="party-input"
            style={{ flex: "2 1 170px", minHeight: "40px" }}
            placeholder={defaultLocalizer.t(locale, "spotify.notePlaceholder")}
            aria-label={defaultLocalizer.t(locale, "spotify.notePlaceholder")}
            value={songNote}
            onChange={(e) => setSongNote(e.target.value)}
          />
          <button
            type="submit"
            disabled={submitting}
            className="party-btn party-btn--spotify"
            style={{ minHeight: "40px" }}
          >
            {submitting
              ? defaultLocalizer.t(locale, "common.loading")
              : defaultLocalizer.t(locale, "spotify.addBtn")}
          </button>
        </div>

        {errorMsg ? (
          <p className="party-banner party-banner--error" role="alert" style={{ padding: "6px 10px" }}>
            {errorMsg}
          </p>
        ) : null}
        {notice ? (
          <p className="party-banner party-banner--success" role="status" style={{ padding: "6px 10px" }}>
            {notice}
          </p>
        ) : null}
      </form>

      {/* 1-tap curated birthday hits */}
      <div className="spotify-quick-hits">
        <span className="party-muted" style={{ fontSize: "var(--font-size-caption)" }}>
          {defaultLocalizer.t(locale, "spotify.quickHitsLabel")}
        </span>
        <div className="party-row">
          {CURATED_SPOTIFY_HITS.map((hit) => (
            <button
              key={hit.id}
              type="button"
              className="party-chip"
              onClick={() =>
                void submitTrackPayload({
                  url: hit.url,
                  title: hit.title,
                  artist: hit.artist,
                  note: hit.note,
                })
              }
            >
              + {hit.title}
            </button>
          ))}
        </div>
      </div>

      {/* Live Collaborative Queue */}
      <div className="spotify-queue-section">
        <strong className="party-label">
          {defaultLocalizer.t(locale, "spotify.queueCount", { count: queue.length })}
        </strong>
        {queue.length === 0 ? (
          <p className="party-muted">{defaultLocalizer.t(locale, "spotify.emptyQueue")}</p>
        ) : (
          <ul className="spotify-queue-list">
            {queue.map((item, idx) => {
              const hasVoted = currentUserId ? item.voterIds.includes(currentUserId) : false;
              const canDelete =
                currentUserRole === "host" ||
                (Boolean(currentUserId) && item.addedByUserId === currentUserId);
              const isSelected = activeItem?.id === item.id;
              return (
                <li
                  key={item.id}
                  className={`spotify-queue-item ${isSelected ? "spotify-queue-item--active" : ""}`}
                >
                  <div className="spotify-queue-item__main">
                    <span className="party-mono spotify-queue-rank">#{idx + 1}</span>
                    <div className="spotify-queue-item__meta">
                      <strong>{item.title}</strong>
                      <span className="party-muted" style={{ fontSize: "var(--font-size-caption)" }}>
                        {item.artist} · {item.addedByName}
                        {item.note ? ` · “${item.note}”` : ""}
                      </span>
                    </div>
                  </div>
                  <div className="spotify-queue-item__actions">
                    <button
                      type="button"
                      className={`party-chip ${hasVoted ? "party-chip--spotify" : ""}`}
                      aria-pressed={hasVoted}
                      onClick={() => onVoteTrack(item.id)}
                    >
                      ▲ {item.voterIds.length}
                    </button>
                    <button
                      type="button"
                      className={`party-chip ${isSelected ? "party-chip--active" : ""}`}
                      onClick={() => setSelectedId(item.id)}
                    >
                      {isSelected
                        ? defaultLocalizer.t(locale, "spotify.playingLabel")
                        : defaultLocalizer.t(locale, "spotify.playInEmbed")}
                    </button>
                    {canDelete ? (
                      <button
                        type="button"
                        className="party-chip"
                        aria-label={defaultLocalizer.t(locale, "music.removeTrack")}
                        onClick={() => onRemoveTrack(item.id)}
                      >
                        ×
                      </button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
