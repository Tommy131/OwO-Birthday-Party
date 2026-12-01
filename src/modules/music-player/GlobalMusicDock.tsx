import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import type {
  SpotifyQueueItem,
  SpotifySessionConfig,
  SupportedLocale,
  UserRole,
} from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import {
  BUILTIN_PARTY_TRACKS,
  addTrackToPlaylist,
  extractTitleFromFilename,
  formatTimeSeconds,
  getNextTrackIndex,
  getPrevTrackIndex,
  removeTrackFromPlaylist,
  validateAudioUrl,
  type MusicTrack,
  type PlayMode,
} from "@modules/music-player/domain/playlistLogic";
import { SpotifyJukeboxPanel } from "@modules/music-player/components/SpotifyJukeboxPanel";
import {
  deleteUploadedAudioBlob,
  loadSavedUrlTracks,
  loadUploadedAudioTracks,
  saveUploadedAudioBlob,
  saveUrlTracks,
} from "@modules/music-player/audio/localTrackStorage";

interface GlobalMusicDockProps {
  locale: SupportedLocale;
  disabled?: boolean | undefined;
  onPlayingChange?: ((playing: boolean) => void) | undefined;
  roomCode?: string | null | undefined;
  demoMode?: boolean | undefined;
  currentUserId?: string | undefined;
  currentUserRole?: UserRole | undefined;
  spotifyQueue?: SpotifyQueueItem[] | undefined;
  spotifySession?: SpotifySessionConfig | null | undefined;
  lanOriginCandidates?: string[] | undefined;
  customWebOrigin?: string | undefined;
  onCustomWebOriginChange?: ((origin: string) => void) | undefined;
  onBindSpotifySession?:
    | ((input: { url: string; label?: string }) => Promise<{ ok: boolean; error?: string }>)
    | undefined;
  onClearSpotifySession?: (() => void) | undefined;
  onAddSpotifyTrack?:
    | ((input: {
        url: string;
        title?: string;
        artist?: string;
        note?: string;
      }) => Promise<{ ok: boolean; error?: string }>)
    | undefined;
  onVoteSpotifyTrack?: ((itemId: string) => void) | undefined;
  onRemoveSpotifyTrack?: ((itemId: string) => void) | undefined;
  autoOpenSpotifySignal?: number | undefined;
}

/** Shown in place of the text label while the dock is collapsed. */
function DockIcon({ path }: { path: string }) {
  return (
    <svg
      className="music-dock__btn-icon"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );
}

export function GlobalMusicDock({
  locale,
  disabled = false,
  onPlayingChange,
  roomCode = null,
  demoMode = false,
  currentUserId,
  currentUserRole,
  spotifyQueue = [],
  spotifySession = null,
  lanOriginCandidates = [],
  customWebOrigin = "",
  onCustomWebOriginChange,
  onBindSpotifySession,
  onClearSpotifySession,
  onAddSpotifyTrack,
  onVoteSpotifyTrack,
  onRemoveSpotifyTrack,
  autoOpenSpotifySignal = 0,
}: GlobalMusicDockProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [tracks, setTracks] = useState<MusicTrack[]>(() => [
    ...BUILTIN_PARTY_TRACKS,
    ...loadSavedUrlTracks(),
  ]);
  const [currentTrackId, setCurrentTrackId] = useState<string>(
    () => BUILTIN_PARTY_TRACKS[0]?.id ?? ""
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [playMode, setPlayMode] = useState<PlayMode>("sequence");
  const [volume, setVolume] = useState(0.55);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"local" | "spotify">("local");

  const prevAutoSpotifyRef = useRef(0);
  useEffect(() => {
    if (autoOpenSpotifySignal > prevAutoSpotifyRef.current && !disabled) {
      prevAutoSpotifyRef.current = autoOpenSpotifySignal;
      setActiveTab("spotify");
      setDrawerOpen(true);
    }
  }, [autoOpenSpotifySignal, disabled]);

  // Add by URL form state
  const [customTitle, setCustomTitle] = useState("");
  const [customUrl, setCustomUrl] = useState("");
  const [urlError, setUrlError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const currentIndex = useMemo(() => {
    const idx = tracks.findIndex((t) => t.id === currentTrackId);
    return idx >= 0 ? idx : 0;
  }, [tracks, currentTrackId]);

  const activeTrack = tracks[currentIndex] ?? null;

  // Hydrate uploaded audio blobs from IndexedDB on mount
  useEffect(() => {
    let active = true;
    void loadUploadedAudioTracks().then((uploaded) => {
      if (!active || uploaded.length === 0) {
        return;
      }
      setTracks((prev) => {
        let next = prev;
        for (const item of uploaded) {
          next = addTrackToPlaylist(next, item);
        }
        return next;
      });
    });
    return () => {
      active = false;
    };
  }, []);

  // Persist URL tracks whenever list updates
  useEffect(() => {
    saveUrlTracks(tracks);
  }, [tracks]);

  // Notify parent so Party Games avoids double BGM audio
  useEffect(() => {
    onPlayingChange?.(isPlaying && !disabled);
  }, [isPlaying, disabled, onPlayingChange]);

  // Keep element volume synced
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = Math.max(0, Math.min(1, volume));
    }
  }, [volume]);

  // Pause safely when Setup Wizard locks the shell
  useEffect(() => {
    if (disabled && audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
      setIsPlaying(false);
    }
  }, [disabled]);

  const playElement = useCallback(async () => {
    const el = audioRef.current;
    if (!el || disabled) {
      return;
    }
    try {
      await el.play();
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
    }
  }, [disabled]);

  const selectTrack = useCallback(
    (trackId: string, autoPlay = true) => {
      setCurrentTrackId(trackId);
      setCurrentTime(0);
      if (autoPlay) {
        window.setTimeout(() => {
          void playElement();
        }, 30);
      }
    },
    [playElement]
  );

  const handleTogglePlay = useCallback(() => {
    const el = audioRef.current;
    if (!el || !activeTrack || disabled) {
      return;
    }
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      void playElement();
    }
  }, [activeTrack, disabled, isPlaying, playElement]);

  const handleNext = useCallback(() => {
    if (tracks.length === 0) {
      return;
    }
    const nextIdx = getNextTrackIndex(
      currentIndex,
      tracks.length,
      playMode === "loop_one" ? "sequence" : playMode
    );
    const target = tracks[nextIdx];
    if (target) {
      selectTrack(target.id, true);
    }
  }, [currentIndex, tracks, playMode, selectTrack]);

  const handlePrev = useCallback(() => {
    if (tracks.length === 0) {
      return;
    }
    const prevIdx = getPrevTrackIndex(currentIndex, tracks.length);
    const target = tracks[prevIdx];
    if (target) {
      selectTrack(target.id, true);
    }
  }, [currentIndex, tracks, selectTrack]);

  const handleEnded = useCallback(() => {
    if (tracks.length === 0) {
      return;
    }
    if (playMode === "loop_one" && audioRef.current) {
      audioRef.current.currentTime = 0;
      void playElement();
      return;
    }
    const nextIdx = getNextTrackIndex(currentIndex, tracks.length, playMode);
    const target = tracks[nextIdx];
    if (target) {
      selectTrack(target.id, true);
    }
  }, [tracks, playMode, currentIndex, playElement, selectTrack]);

  // OS / Mobile background media controls
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator) || !activeTrack) {
      return;
    }
    try {
      if (typeof MediaMetadata !== "undefined") {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: activeTrack.title,
          artist: activeTrack.artist,
          album: "OwO Birthday Party",
        });
      }
      navigator.mediaSession.setActionHandler("play", () => void playElement());
      navigator.mediaSession.setActionHandler("pause", () => {
        audioRef.current?.pause();
        setIsPlaying(false);
      });
      navigator.mediaSession.setActionHandler("previoustrack", handlePrev);
      navigator.mediaSession.setActionHandler("nexttrack", handleNext);
    } catch {
      // ignore unsupported MediaSession handlers
    }
  }, [activeTrack, playElement, handlePrev, handleNext]);

  const handleUploadFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) {
      return;
    }
    const created: MusicTrack[] = [];
    for (const file of files) {
      const id = `upload-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const title = extractTitleFromFilename(file.name);
      const addedAt = new Date().toISOString();
      const objectUrl = URL.createObjectURL(file);
      await saveUploadedAudioBlob(id, title, "Local File", file, addedAt);
      created.push({
        id,
        title,
        artist: "Local Upload",
        url: objectUrl,
        source: "upload",
        addedAt,
      });
    }
    setTracks((prev) => {
      let next = prev;
      for (const item of created) {
        next = addTrackToPlaylist(next, item);
      }
      return next;
    });
    if (created[0]) {
      setNotice(defaultLocalizer.t(locale, "music.addedNotice", { title: created[0].title }));
      selectTrack(created[0].id, true);
    }
  };

  const handleAddUrlTrack = (e: FormEvent) => {
    e.preventDefault();
    setUrlError(null);
    const check = validateAudioUrl(customUrl);
    if (!check.ok) {
      setUrlError(defaultLocalizer.t(locale, "music.invalidUrl"));
      return;
    }
    const title = customTitle.trim() || extractTitleFromFilename(check.url.split("/").pop() || "Custom Stream");
    const newTrack: MusicTrack = {
      id: `url-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      artist: "Custom URL",
      url: check.url,
      source: "url",
      addedAt: new Date().toISOString(),
    };
    setTracks((prev) => addTrackToPlaylist(prev, newTrack));
    setCustomTitle("");
    setCustomUrl("");
    setNotice(defaultLocalizer.t(locale, "music.addedNotice", { title: newTrack.title }));
    selectTrack(newTrack.id, true);
  };

  const handleRemoveTrack = (track: MusicTrack) => {
    if (tracks.length <= 1) {
      return;
    }
    if (track.source === "upload") {
      if (track.url.startsWith("blob:")) {
        URL.revokeObjectURL(track.url);
      }
      void deleteUploadedAudioBlob(track.id);
    }
    const remaining = removeTrackFromPlaylist(tracks, track.id);
    setTracks(remaining);
    if (track.id === activeTrack?.id && remaining[0]) {
      selectTrack(remaining[0].id, isPlaying);
    }
  };

  const cyclePlayMode = () => {
    setPlayMode((m) => (m === "sequence" ? "loop_one" : m === "loop_one" ? "shuffle" : "sequence"));
  };

  const sourceLabel = (src: MusicTrack["source"]) =>
    src === "upload"
      ? defaultLocalizer.t(locale, "music.sourceUpload")
      : src === "url"
        ? defaultLocalizer.t(locale, "music.sourceUrl")
        : defaultLocalizer.t(locale, "music.sourceBuiltin");

  const modeLabel =
    playMode === "loop_one"
      ? defaultLocalizer.t(locale, "music.modeLoopOne")
      : playMode === "shuffle"
        ? defaultLocalizer.t(locale, "music.modeShuffle")
        : defaultLocalizer.t(locale, "music.modeSequence");

  // Collapsed by default so the floating player stays clear of page content.
  const expanded = drawerOpen && !disabled;

  return (
    <aside
      className={`music-dock ${expanded ? "music-dock--expanded" : ""} ${disabled ? "music-dock--hidden" : ""}`}
      aria-label={defaultLocalizer.t(locale, "music.dockTitle")}
      aria-hidden={disabled ? "true" : undefined}
    >
      <audio
        ref={audioRef}
        src={activeTrack?.url}
        preload="metadata"
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onEnded={handleEnded}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
      />

      {expanded ? (
        <section className="music-dock__drawer" aria-label={defaultLocalizer.t(locale, "music.playlistBtn")}>
          <div className="music-sheet-handle" aria-hidden="true" />
          <div className="party-row" style={{ justifyContent: "space-between" }}>
            <div>
              <strong className="party-label">{defaultLocalizer.t(locale, "music.dockTitle")}</strong>
              <p className="party-muted" style={{ fontSize: "var(--font-size-caption)" }}>
                {defaultLocalizer.t(locale, "music.backgroundHint")}
              </p>
            </div>
            <button
              type="button"
              className="party-chip"
              onClick={() => setDrawerOpen(false)}
            >
              {defaultLocalizer.t(locale, "music.closeDrawer")}
            </button>
          </div>

          <div className="music-dock__tabs" role="tablist" aria-label={defaultLocalizer.t(locale, "music.dockTitle")}>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "local"}
              className={`party-chip ${activeTab === "local" ? "party-chip--active" : ""}`}
              onClick={() => setActiveTab("local")}
            >
              {defaultLocalizer.t(locale, "spotify.localTab")} ({tracks.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "spotify"}
              className={`party-chip ${activeTab === "spotify" ? "party-chip--spotify" : ""}`}
              onClick={() => setActiveTab("spotify")}
            >
              {defaultLocalizer.t(locale, "spotify.tabLabel")} ({spotifyQueue.length})
            </button>
          </div>

          {activeTab === "spotify" ? (
            <SpotifyJukeboxPanel
              locale={locale}
              roomCode={roomCode}
              demoMode={demoMode}
              queue={spotifyQueue}
              spotifySession={spotifySession}
              lanOriginCandidates={lanOriginCandidates}
              customWebOrigin={customWebOrigin}
              onCustomWebOriginChange={onCustomWebOriginChange}
              currentUserId={currentUserId}
              currentUserRole={currentUserRole}
              onBindSpotifySession={onBindSpotifySession}
              onClearSpotifySession={onClearSpotifySession}
              onAddTrack={
                onAddSpotifyTrack ??
                (async () => ({ ok: false, error: defaultLocalizer.t(locale, "spotify.invalidUrl") }))
              }
              onVoteTrack={(itemId) => onVoteSpotifyTrack?.(itemId)}
              onRemoveTrack={(itemId) => onRemoveSpotifyTrack?.(itemId)}
            />
          ) : (
            <>
              <div className="music-seek-row">
                <span className="party-mono" style={{ fontSize: "var(--font-size-caption)" }}>
                  {formatTimeSeconds(currentTime)}
                </span>
                <input
                  type="range"
                  className="music-seek-slider"
                  min={0}
                  max={duration > 0 ? duration : 100}
                  step={1}
                  value={Math.min(currentTime, duration > 0 ? duration : 100)}
                  aria-label={defaultLocalizer.t(locale, "music.seek")}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setCurrentTime(val);
                    if (audioRef.current) {
                      audioRef.current.currentTime = val;
                    }
                  }}
                />
                <span className="party-mono" style={{ fontSize: "var(--font-size-caption)" }}>
                  {formatTimeSeconds(duration)}
                </span>
                <button type="button" className="party-chip" onClick={cyclePlayMode}>
                  {modeLabel}
                </button>
              </div>

              {/* Local Audio File Upload */}
              <div className="music-upload-zone">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="audio/*,.mp3,.wav,.ogg,.m4a,.flac,.aac"
                  multiple
                  hidden
                  onChange={(e) => void handleUploadFiles(e)}
                />
                <button
                  type="button"
                  className="party-btn party-btn--accent"
                  onClick={() => fileInputRef.current?.click()}
                >
                  + {defaultLocalizer.t(locale, "music.uploadLocalBtn")}
                </button>
                <span className="party-muted" style={{ fontSize: "var(--font-size-caption)" }}>
                  {defaultLocalizer.t(locale, "music.uploadHint")}
                </span>
              </div>

              {/* Add Audio URL Form */}
              <form className="music-url-form" onSubmit={handleAddUrlTrack}>
                <span className="party-label">{defaultLocalizer.t(locale, "music.addUrlTitle")}</span>
                <div className="party-row">
                  <input
                    type="text"
                    className="party-input"
                    style={{ flex: "1 1 130px", minHeight: "40px" }}
                    placeholder={defaultLocalizer.t(locale, "music.trackTitlePlaceholder")}
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                  />
                  <input
                    type="text"
                    className="party-input"
                    style={{ flex: "2 1 180px", minHeight: "40px" }}
                    placeholder={defaultLocalizer.t(locale, "music.trackUrlPlaceholder")}
                    value={customUrl}
                    onChange={(e) => setCustomUrl(e.target.value)}
                  />
                  <button
                    type="submit"
                    className="party-btn party-btn--primary"
                    style={{ minHeight: "40px" }}
                  >
                    {defaultLocalizer.t(locale, "music.addUrlBtn")}
                  </button>
                </div>
                {urlError ? (
                  <p className="party-banner party-banner--error" role="alert" style={{ padding: "6px 10px" }}>
                    {urlError}
                  </p>
                ) : null}
                {notice ? (
                  <p className="party-banner party-banner--success" role="status" style={{ padding: "6px 10px" }}>
                    {notice}
                  </p>
                ) : null}
              </form>

              {/* Track List */}
              <ul className="music-track-list">
                {tracks.map((track, idx) => {
                  const active = track.id === activeTrack?.id;
                  return (
                    <li
                      key={track.id}
                      className={`music-track-row ${active ? "music-track-row--active" : ""}`}
                    >
                      <button
                        type="button"
                        className="music-track-row__btn"
                        onClick={() => selectTrack(track.id, true)}
                      >
                        <span className="party-mono" style={{ opacity: 0.7 }}>
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                        <span className="music-track-row__title">{track.title}</span>
                        <span className="party-badge party-mono">{sourceLabel(track.source)}</span>
                      </button>
                      {track.source !== "builtin" ? (
                        <button
                          type="button"
                          className="party-chip"
                          aria-label={defaultLocalizer.t(locale, "music.removeTrack")}
                          onClick={() => handleRemoveTrack(track)}
                        >
                          ×
                        </button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>
      ) : null}

      {/* Compact Floating Glass Console Bar */}
      {!disabled ? (
        <div className="music-dock__bar">
          <div className="music-dock__info">
            <div className={`music-eq ${isPlaying ? "music-eq--running" : ""}`} aria-hidden="true">
              <span />
              <span />
              <span />
              <span />
            </div>
            <div className="music-dock__meta">
              <strong className="music-dock__title">
                {activeTrack?.title ?? defaultLocalizer.t(locale, "music.dockTitle")}
              </strong>
              <span className="party-mono music-dock__time">
                {formatTimeSeconds(currentTime)} / {formatTimeSeconds(duration)} ·{" "}
                {activeTrack ? sourceLabel(activeTrack.source) : ""}
              </span>
            </div>
          </div>

          <div className="music-dock__controls">
            <button
              type="button"
              className="party-chip music-dock__skip"
              aria-label={defaultLocalizer.t(locale, "music.prev")}
              onClick={handlePrev}
            >
              ⏮
            </button>
            <button
              type="button"
              className={`party-chip ${isPlaying ? "party-chip--active" : ""}`}
              aria-label={
                isPlaying
                  ? defaultLocalizer.t(locale, "music.pause")
                  : defaultLocalizer.t(locale, "music.play")
              }
              onClick={handleTogglePlay}
            >
              <DockIcon path={isPlaying ? "M8 5v14M16 5v14" : "M7 5l12 7-12 7z"} />
              <span className="music-dock__btn-text">
                {isPlaying
                  ? defaultLocalizer.t(locale, "music.pause")
                  : defaultLocalizer.t(locale, "music.play")}
              </span>
            </button>
            <button
              type="button"
              className="party-chip music-dock__skip"
              aria-label={defaultLocalizer.t(locale, "music.next")}
              onClick={handleNext}
            >
              ⏭
            </button>
            <input
              type="range"
              className="game-audio-slider music-dock__volume"
              style={{ width: "76px" }}
              min={0}
              max={1}
              step={0.05}
              value={volume}
              aria-label={defaultLocalizer.t(locale, "music.volume")}
              onChange={(e) => setVolume(Number(e.target.value))}
            />
            <button
              type="button"
              className={`party-chip party-chip--spotify music-dock__spotify ${drawerOpen && activeTab === "spotify" ? "party-chip--active" : ""}`}
              aria-expanded={drawerOpen && activeTab === "spotify"}
              onClick={() => {
                if (drawerOpen && activeTab === "spotify") {
                  setDrawerOpen(false);
                } else {
                  setActiveTab("spotify");
                  setDrawerOpen(true);
                }
              }}
            >
              {defaultLocalizer.t(locale, "spotify.dockBtn")}
            </button>
            <button
              type="button"
              className={`party-chip ${drawerOpen && activeTab === "local" ? "party-chip--active" : ""}`}
              aria-expanded={drawerOpen && activeTab === "local"}
              onClick={() => {
                if (drawerOpen && activeTab === "local") {
                  setDrawerOpen(false);
                } else {
                  setActiveTab("local");
                  setDrawerOpen(true);
                }
              }}
            >
              <DockIcon path="M4 6h11M4 12h11M4 18h7M19 17V8l2 1.5M19 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0z" />
              <span className="music-dock__btn-text">
                {defaultLocalizer.t(locale, "music.playlistBtn")} ({tracks.length})
              </span>
            </button>
          </div>
        </div>
      ) : null}
    </aside>
  );
}
