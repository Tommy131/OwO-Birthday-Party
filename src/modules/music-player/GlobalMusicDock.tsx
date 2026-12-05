import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type CSSProperties,
  type InputHTMLAttributes,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { ConfirmModal } from "@core/ui/ConfirmModal";
import {
  formatTimeSeconds,
  type PlayMode,
} from "@modules/music-player/domain/playlistLogic";
import { useGameAudioControls } from "@core/audio/gameAudioChannel";
import { PartyIcon } from "@core/ui/icons";
import { JamPanel } from "@modules/music-player/components/JamPanel";
import { SongRequestPanel } from "@modules/music-player/components/SongRequestPanel";
import { MusicNowPlaying } from "@modules/tv-stage/MusicNowPlaying";
import { useScreenWatch } from "@modules/tv-stage/useScreenWatch";
import type { PlayerActionResult, SharedPlayer } from "@modules/music-player/useSharedPlayer";
import { useSpeakerOutput } from "@modules/music-player/useSpeakerOutput";

type DockTab = "playlist" | "jam" | "game" | "requests";

interface GlobalMusicDockProps {
  locale: SupportedLocale;
  player: SharedPlayer;
  disabled?: boolean | undefined;
  /** True while this device is audibly playing, so games can mute their own music. */
  onPlayingChange?: ((playing: boolean) => void) | undefined;
  openJamSignal?: number | undefined;
}

const DOCK_Y_KEY = "owo.musicDock.bottom";
const DOCK_MIN_BOTTOM = 12;
const DOCK_DEFAULT_BOTTOM = 98;
/** Below this many px of travel a press counts as a tap, not a drag. */
const DRAG_THRESHOLD = 6;
/** Swiping the sheet handle down further than this closes the drawer. */
const SHEET_CLOSE_DISTANCE = 70;

function readStoredBottom(): number | null {
  try {
    const raw = Number(window.localStorage.getItem(DOCK_Y_KEY));
    return Number.isFinite(raw) && raw > 0 ? raw : null;
  } catch {
    return null;
  }
}

const MODES: PlayMode[] = ["sequence", "loop_one", "shuffle"];
const MODE_KEYS: Record<PlayMode, string> = {
  sequence: "music.modeSequence",
  loop_one: "music.modeLoopOne",
  shuffle: "music.modeShuffle",
};
const SOURCE_KEYS = {
  builtin: "music.sourceBuiltin",
  upload: "music.sourceUpload",
  url: "music.sourceUrl",
} as const;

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

/** Slider that follows the shared value but sends only once the user lets go. */
function CommitSlider({
  value,
  onCommit,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & {
  value: number;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState<number | null>(null);
  // Read at release time: the last input event may not have re-rendered yet.
  const draftRef = useRef<number | null>(null);
  const commit = () => {
    if (draftRef.current !== null) {
      onCommit(draftRef.current);
      draftRef.current = null;
      setDraft(null);
    }
  };
  return (
    <input
      {...props}
      type="range"
      value={draft ?? value}
      onChange={(e) => {
        draftRef.current = Number(e.target.value);
        setDraft(draftRef.current);
      }}
      onPointerUp={commit}
      onKeyUp={commit}
      onBlur={commit}
    />
  );
}

export function GlobalMusicDock({
  locale,
  player,
  disabled = false,
  onPlayingChange,
  openJamSignal = 0,
}: GlobalMusicDockProps) {
  const t = (key: string, params?: Record<string, string>) =>
    defaultLocalizer.t(locale, key, params);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { audioRef, audioProps, blocked, unlock } = useSpeakerOutput(player);
  const { state, tracks, canControl, isHost, isSpeaker } = player;

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<DockTab>("playlist");
  const [customTitle, setCustomTitle] = useState("");
  const [customUrl, setCustomUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [pendingRemove, setPendingRemove] = useState<{ id: string; title: string } | null>(null);
  const [, setTick] = useState(0);
  // Phones: the collapsed player rests half-hidden at the screen edge until tapped.
  const [docked, setDocked] = useState(true);
  const [dockBottom, setDockBottom] = useState<number | null>(readStoredBottom);
  const [sheetDrag, setSheetDrag] = useState(0);
  const dockRef = useRef<HTMLElement | null>(null);
  const dragRef = useRef<{ startY: number; startBottom: number; moved: boolean } | null>(null);
  const sheetRef = useRef<{ startY: number } | null>(null);

  const gameAudio = useGameAudioControls();
  const hidden = disabled || !state;
  // Collapsed by default so the floating player stays clear of page content.
  const expanded = drawerOpen && !hidden;
  const activeTrack = tracks.find((track) => track.id === state?.trackId) ?? null;
  const isPlaying = Boolean(state?.isPlaying);
  // The host's Spotify, shown here as on the living-room screen.
  useScreenWatch(!hidden);
  const spotify = hidden ? null : (player.screen?.nowPlaying ?? null);
  // While the party player is silent and the party listens through Spotify (a song there, or a
  // Jam), the built-in playlist, upload and controls step aside so the two cannot be confused.
  const spotifyMode = !hidden && !isPlaying && Boolean(state?.jam || spotify);
  const barSpotify = spotifyMode ? spotify : null;
  const requestsOpen = !hidden && Boolean(player.screen?.requestsOpen);
  const spotifyTab: DockTab = requestsOpen ? "requests" : "jam";
  // The game tab only exists while the games page is open.
  const tab: DockTab =
    activeTab === "game" && !gameAudio
      ? "playlist"
      : activeTab === "playlist" && spotifyMode
        ? spotifyTab
        : activeTab === "requests" && !requestsOpen
          ? spotifyMode
            ? "jam"
            : "playlist"
          : activeTab;

  // The code on the big screen leads here: open the request tab once it is available.
  const askedForSongs = useRef(new URLSearchParams(window.location.search).has("songs"));
  useEffect(() => {
    if (!askedForSongs.current || !requestsOpen) return;
    askedForSongs.current = false;
    setActiveTab("requests");
    setDrawerOpen(true);
    window.history.replaceState({}, "", window.location.pathname);
  }, [requestsOpen]);
  const position = player.currentPosition();
  const duration = state?.durationSec ?? 0;

  // Redraw the progress while the party player runs.
  useEffect(() => {
    if (!isPlaying) {
      return;
    }
    const timer = window.setInterval(() => setTick((n) => n + 1), 500);
    return () => window.clearInterval(timer);
  }, [isPlaying]);

  useEffect(() => {
    onPlayingChange?.(isSpeaker && isPlaying && !disabled);
  }, [isSpeaker, isPlaying, disabled, onPlayingChange]);

  const prevJamSignalRef = useRef(0);
  useEffect(() => {
    if (openJamSignal > prevJamSignalRef.current && !disabled) {
      prevJamSignalRef.current = openJamSignal;
      setActiveTab("jam");
      setDrawerOpen(true);
    }
  }, [openJamSignal, disabled]);

  // Lets the stylesheet tuck the bottom navigation away while the drawer is open.
  useEffect(() => {
    if (!expanded) {
      return;
    }
    document.body.classList.add("music-sheet-open");
    return () => document.body.classList.remove("music-sheet-open");
  }, [expanded]);

  // A tap anywhere outside the floating player tucks it back to the edge.
  useEffect(() => {
    if (docked || drawerOpen) {
      return;
    }
    const onOutside = (event: PointerEvent) => {
      if (dockRef.current && !dockRef.current.contains(event.target as Node)) {
        setDocked(true);
      }
    };
    document.addEventListener("pointerdown", onOutside);
    return () => document.removeEventListener("pointerdown", onOutside);
  }, [docked, drawerOpen]);

  const currentBottom = () => {
    const rect = dockRef.current?.getBoundingClientRect();
    return dockBottom ?? (rect ? window.innerHeight - rect.bottom : DOCK_DEFAULT_BOTTOM);
  };

  /** Vertical drag on the edge tab or the grip; a short press is a tap. */
  const beginDockDrag = (event: ReactPointerEvent<HTMLElement>) => {
    dragRef.current = { startY: event.clientY, startBottom: currentBottom(), moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const moveDockDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag) {
      return;
    }
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.abs(dy) < DRAG_THRESHOLD) {
      return;
    }
    drag.moved = true;
    const max = window.innerHeight - 80;
    setDockBottom(Math.min(max, Math.max(DOCK_MIN_BOTTOM, drag.startBottom - dy)));
  };
  /** Returns true when the gesture was a tap rather than a drag. */
  const endDockDrag = (event: ReactPointerEvent<HTMLElement>): boolean => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (drag?.moved) {
      try {
        if (dockBottom !== null) {
          window.localStorage.setItem(DOCK_Y_KEY, String(Math.round(dockBottom)));
        }
      } catch {
        /* position just isn't remembered */
      }
      return false;
    }
    return true;
  };

  const beginSheetDrag = (event: ReactPointerEvent<HTMLElement>) => {
    sheetRef.current = { startY: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const moveSheetDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if (sheetRef.current) {
      setSheetDrag(Math.max(0, event.clientY - sheetRef.current.startY));
    }
  };
  const endSheetDrag = () => {
    if (!sheetRef.current) {
      return;
    }
    sheetRef.current = null;
    if (sheetDrag > SHEET_CLOSE_DISTANCE) {
      setDrawerOpen(false);
    }
    setSheetDrag(0);
  };

  const run = async (action: Promise<PlayerActionResult>, success?: string) => {
    const result = await action;
    setError(result.ok ? null : (result.error ?? t("common.errorGeneric")));
    setNotice(result.ok ? (success ?? null) : null);
    return result.ok;
  };

  /** Pressing play with nobody sounding makes the host's current device the speaker. */
  const handleTogglePlay = async () => {
    if (isPlaying) {
      void run(player.send({ action: "pause" }));
      return;
    }
    if (isHost && !state?.speaker) {
      unlock();
      if (!(await run(player.claimSpeaker()))) {
        return;
      }
    } else if (isSpeaker) {
      unlock();
    }
    void run(player.send({ action: "play" }));
  };

  const handleSelect = async (trackId: string) => {
    if (isHost && !state?.speaker) {
      unlock();
      await run(player.claimSpeaker());
    } else if (isSpeaker) {
      unlock();
    }
    void run(player.send({ action: "select", trackId }));
  };

  const handleUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) {
      return;
    }
    setUploading(true);
    for (const file of files) {
      const added = await run(
        player.uploadTrack(file),
        t("music.addedNotice", { title: file.name })
      );
      if (!added) {
        break;
      }
    }
    setUploading(false);
  };

  const handleAddUrl = async (e: FormEvent) => {
    e.preventDefault();
    const added = await run(
      player.addUrlTrack(customUrl, customTitle),
      t("music.addedNotice", { title: customTitle.trim() || customUrl })
    );
    if (added) {
      setCustomTitle("");
      setCustomUrl("");
    }
  };

  const openTab = (next: DockTab) => {
    if (drawerOpen && tab === next) {
      setDrawerOpen(false);
    } else {
      setActiveTab(next);
      setDrawerOpen(true);
    }
  };

  const outputText = isSpeaker
    ? t("player.outputHere")
    : state?.speaker
      ? t("player.outputOther", { name: state.speaker.name })
      : t("player.outputNone");

  return (
    <aside
      ref={dockRef}
      className={`music-dock ${expanded ? "music-dock--expanded" : ""} ${hidden ? "music-dock--hidden" : ""} ${docked && !expanded ? "music-dock--docked" : ""}`}
      style={
        dockBottom !== null ? ({ "--dock-bottom": `${dockBottom}px` } as CSSProperties) : undefined
      }
      aria-label={t("music.dockTitle")}
      aria-hidden={hidden ? "true" : undefined}
    >
      <audio ref={audioRef} {...audioProps} />

      {expanded
        ? createPortal(
            <div
              className="music-dock__backdrop"
              aria-hidden="true"
              onPointerDown={() => setDrawerOpen(false)}
            />,
            document.body
          )
        : null}

      {expanded ? (
        <section
          className="music-dock__drawer"
          aria-label={t("music.playlistBtn")}
          style={
            sheetDrag > 0
              ? {
                  transform: `translateY(${sheetDrag}px)`,
                  transition: "none",
                  opacity: Math.max(0.4, 1 - sheetDrag / 260),
                }
              : undefined
          }
        >
          <div
            className="music-sheet-handle"
            aria-hidden="true"
            onPointerDown={beginSheetDrag}
            onPointerMove={moveSheetDrag}
            onPointerUp={endSheetDrag}
            onPointerCancel={endSheetDrag}
          />
          <div className="party-row party-row--between">
            <div>
              <strong className="party-label">{t("music.dockTitle")}</strong>
              <p className="party-muted party-caption">{t("player.sharedHint")}</p>
            </div>
            <button type="button" className="party-chip" onClick={() => setDrawerOpen(false)}>
              {t("music.closeDrawer")}
            </button>
          </div>

          {spotify ? (
            <div className="music-dock__spotify">
              <MusicNowPlaying locale={locale} player={player} compact fallback={null} />
            </div>
          ) : null}

          <div className="music-dock__tabs" role="tablist" aria-label={t("music.dockTitle")}>
            {spotifyMode ? null : (
              <button
                type="button"
                role="tab"
                aria-selected={tab === "playlist"}
                className={`party-chip ${tab === "playlist" ? "party-chip--active" : ""}`}
                onClick={() => setActiveTab("playlist")}
              >
                {t("player.playlistTab")} ({tracks.length})
              </button>
            )}
            {requestsOpen ? (
              <button
                type="button"
                role="tab"
                aria-selected={tab === "requests"}
                className={`party-chip ${tab === "requests" ? "party-chip--active" : ""}`}
                onClick={() => setActiveTab("requests")}
              >
                {t("songs.tab")}
              </button>
            ) : null}
            <button
              type="button"
              role="tab"
              aria-selected={tab === "jam"}
              className={`party-chip ${tab === "jam" ? "party-chip--spotify" : ""}`}
              onClick={() => setActiveTab("jam")}
            >
              {t("spotify.dockBtn")}
            </button>
            {gameAudio ? (
              <button
                type="button"
                role="tab"
                aria-selected={tab === "game"}
                className={`party-chip ${tab === "game" ? "party-chip--active" : ""}`}
                onClick={() => setActiveTab("game")}
              >
                {t("music.gameTab")}
              </button>
            ) : null}
          </div>

          {tab === "game" && gameAudio ? (
            <div className="game-audio-bar">
              <div className="party-row">
                <span className="party-badge party-badge--ok">{t(gameAudio.trackTitleKey)}</span>
              </div>
              <div className="party-row">
                <button
                  type="button"
                  className={`party-chip ${gameAudio.playing ? "party-chip--active" : ""}`}
                  onClick={gameAudio.togglePlaying}
                >
                  {t(gameAudio.playing ? "games.bgmPause" : "games.bgmPlay")}
                </button>
                <button
                  type="button"
                  className={`party-chip ${gameAudio.muted ? "party-chip--active" : ""}`}
                  onClick={gameAudio.toggleMuted}
                >
                  {t(gameAudio.muted ? "games.bgmUnmute" : "games.bgmMute")}
                </button>
                <button
                  type="button"
                  className={`party-chip ${gameAudio.sfxEnabled ? "party-chip--active" : ""}`}
                  onClick={gameAudio.toggleSfx}
                >
                  {t(gameAudio.sfxEnabled ? "games.bgmSfxOn" : "games.bgmSfxOff")}
                </button>
                <input
                  type="range"
                  className="game-audio-slider"
                  min={0}
                  max={1}
                  step={0.05}
                  value={gameAudio.volume}
                  aria-label={t("games.bgmVolume")}
                  onChange={(e) => gameAudio.setVolume(Number(e.target.value))}
                />
              </div>
            </div>
          ) : tab === "requests" ? (
            <SongRequestPanel locale={locale} />
          ) : tab === "jam" ? (
            <JamPanel locale={locale} player={player} />
          ) : (
            <>
              <div className="music-output">
                <span className="party-muted party-caption" role="status">
                  {outputText}
                </span>
                {isHost ? (
                  <button
                    type="button"
                    className={`party-chip ${isSpeaker ? "party-chip--active" : ""}`}
                    onClick={() => {
                      if (isSpeaker) {
                        void run(player.releaseSpeaker());
                      } else {
                        unlock();
                        void run(player.claimSpeaker());
                      }
                    }}
                  >
                    {isSpeaker ? t("player.releaseOutput") : t("player.claimOutput")}
                  </button>
                ) : null}
                {blocked ? (
                  <button type="button" className="party-btn party-btn--accent" onClick={unlock}>
                    {t("player.enableSound")}
                  </button>
                ) : null}
                {isHost ? (
                  <label className="music-output__toggle">
                    <input
                      type="checkbox"
                      checked={Boolean(state?.guestControl)}
                      onChange={(e) => void run(player.setGuestControl(e.target.checked))}
                    />
                    {t("player.guestControl")}
                  </label>
                ) : null}
                {!canControl ? (
                  <span className="party-muted party-caption">{t("player.controlForbidden")}</span>
                ) : null}
              </div>

              <div className="music-seek-row">
                <span className="party-mono party-caption">{formatTimeSeconds(position)}</span>
                <CommitSlider
                  className="music-seek-slider"
                  min={0}
                  max={duration > 0 ? duration : 100}
                  step={1}
                  value={Math.min(position, duration > 0 ? duration : 100)}
                  disabled={!canControl || duration <= 0}
                  aria-label={t("music.seek")}
                  onCommit={(positionSec) =>
                    void run(player.send({ action: "seek", positionSec }))
                  }
                />
                <span className="party-mono party-caption">{formatTimeSeconds(duration)}</span>
                <button
                  type="button"
                  className="party-chip"
                  disabled={!canControl}
                  onClick={() => {
                    const index = MODES.indexOf(state?.playMode ?? "sequence");
                    const playMode = MODES[(index + 1) % MODES.length]!;
                    void run(player.send({ action: "mode", playMode }));
                  }}
                >
                  {t(MODE_KEYS[state?.playMode ?? "sequence"])}
                </button>
              </div>

              <div className="music-upload-zone">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="audio/*,.mp3,.wav,.ogg,.m4a,.flac,.aac"
                  multiple
                  hidden
                  onChange={(e) => void handleUpload(e)}
                />
                <button
                  type="button"
                  className="party-btn party-btn--accent"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {uploading ? t("common.loading") : `+ ${t("music.uploadLocalBtn")}`}
                </button>
                <span className="party-muted party-caption">{t("music.uploadHint")}</span>
              </div>

              <form className="music-url-form" onSubmit={(e) => void handleAddUrl(e)}>
                <span className="party-label">{t("music.addUrlTitle")}</span>
                <div className="party-row">
                  <input
                    type="text"
                    className="party-input music-input"
                    placeholder={t("music.trackTitlePlaceholder")}
                    aria-label={t("music.trackTitlePlaceholder")}
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                  />
                  <input
                    type="text"
                    className="party-input music-input music-input--wide"
                    placeholder={t("music.trackUrlPlaceholder")}
                    aria-label={t("music.trackUrlPlaceholder")}
                    value={customUrl}
                    onChange={(e) => setCustomUrl(e.target.value)}
                  />
                  <button type="submit" className="party-btn party-btn--primary">
                    {t("music.addUrlBtn")}
                  </button>
                </div>
              </form>

              {error ? (
                <p className="party-banner party-banner--error" role="alert">
                  {error}
                </p>
              ) : null}
              {notice ? (
                <p className="party-banner party-banner--success" role="status">
                  {notice}
                </p>
              ) : null}

              <ul className="music-track-list">
                {tracks.map((track, idx) => {
                  const active = track.id === activeTrack?.id;
                  const removable =
                    track.source !== "builtin" &&
                    (isHost || track.addedByUserId === player.userId);
                  return (
                    <li
                      key={track.id}
                      className={`music-track-row ${active ? "music-track-row--active" : ""}`}
                    >
                      <button
                        type="button"
                        className="music-track-row__btn"
                        aria-current={active ? "true" : undefined}
                        disabled={!canControl}
                        onClick={() => void handleSelect(track.id)}
                      >
                        <span className="party-mono">{String(idx + 1).padStart(2, "0")}</span>
                        <span className="music-track-row__title">{track.title}</span>
                        <span className="party-badge party-mono">
                          {track.addedByName ?? t(SOURCE_KEYS[track.source])}
                        </span>
                      </button>
                      {removable ? (
                        <button
                          type="button"
                          className="party-chip"
                          aria-label={`${t("music.removeTrack")}: ${track.title}`}
                          onClick={() => setPendingRemove({ id: track.id, title: track.title })}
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

      {!hidden && !expanded ? (
        <button
          type="button"
          className="music-dock__peek"
          aria-label={t("music.dockTitle")}
          onPointerDown={beginDockDrag}
          onPointerMove={moveDockDrag}
          onPointerUp={(e) => {
            if (endDockDrag(e)) setDocked(false);
          }}
          onPointerCancel={endDockDrag}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setDocked(false);
            }
          }}
        >
          <DockIcon path="M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z" />
          <span
            className={`music-eq music-eq--mini ${isPlaying ? "music-eq--running" : ""}`}
            aria-hidden="true"
          >
            <span />
            <span />
            <span />
          </span>
        </button>
      ) : null}

      {!hidden ? (
        <div className="music-dock__bar">
          <div
            className="music-dock__grip"
            aria-hidden="true"
            onPointerDown={beginDockDrag}
            onPointerMove={moveDockDrag}
            onPointerUp={endDockDrag}
            onPointerCancel={endDockDrag}
          />
          <div className="music-dock__info">
            <div
              className={`music-eq ${isPlaying ? "music-eq--running" : ""}`}
              aria-hidden="true"
            >
              <span />
              <span />
              <span />
              <span />
            </div>
            <div className="music-dock__meta">
              <strong className="music-dock__title">
                {spotifyMode
                  ? (barSpotify?.title ?? state?.jam?.label ?? t("spotify.jamActiveTitle"))
                  : (activeTrack?.title ?? t("music.dockTitle"))}
              </strong>
              {spotifyMode ? (
                // Stays visible in every bar size: the buttons here do not control Spotify.
                <span className="party-mono music-dock__time music-dock__source">
                  {barSpotify ? (
                    <>
                      <PartyIcon name={barSpotify.playing ? "play" : "pause"} size={12} /> Spotify ·{" "}
                      {barSpotify.artists}
                    </>
                  ) : (
                    "Spotify Jam"
                  )}
                </span>
              ) : (
                <span className="party-mono music-dock__time">
                  {formatTimeSeconds(position)} / {formatTimeSeconds(duration)} · {outputText}
                </span>
              )}
            </div>
          </div>

          <div className="music-dock__controls">
            {/* These drive the party player only, so they make way while the bar names Spotify. */}
            {spotifyMode ? null : (
              <>
              <button
                type="button"
                className="party-chip music-dock__skip"
                aria-label={t("music.prev")}
                disabled={!canControl}
                onClick={() => void run(player.send({ action: "prev" }))}
              >
                <DockIcon path="M5 5v14M19 5 9 12l10 7z" />
              </button>
              <button
                type="button"
                className={`party-chip ${isPlaying ? "party-chip--active" : ""}`}
                aria-label={isPlaying ? t("music.pause") : t("music.play")}
                disabled={!canControl}
                onClick={() => void handleTogglePlay()}
              >
                <DockIcon path={isPlaying ? "M8 5v14M16 5v14" : "M7 5l12 7-12 7z"} />
                <span className="music-dock__btn-text">
                  {isPlaying ? t("music.pause") : t("music.play")}
                </span>
              </button>
              <button
                type="button"
                className="party-chip music-dock__skip"
                aria-label={t("music.next")}
                disabled={!canControl}
                onClick={() => void run(player.send({ action: "next" }))}
              >
                <DockIcon path="M19 5v14M5 5l10 7-10 7z" />
              </button>
              <CommitSlider
                className="game-audio-slider music-dock__volume"
                min={0}
                max={1}
                step={0.05}
                value={state?.volume ?? 0}
                disabled={!canControl}
                aria-label={t("music.volume")}
                onCommit={(volume) => void run(player.send({ action: "volume", volume }))}
              />
              </>
            )}
            {blocked ? (
              <button type="button" className="party-chip party-chip--active" onClick={unlock}>
                {t("player.enableSound")}
              </button>
            ) : null}
            {spotifyMode && !requestsOpen ? null : (
              <button
                type="button"
                className={`party-chip party-chip--spotify music-dock__jam ${expanded && tab === "jam" ? "party-chip--active" : ""}`}
                aria-expanded={expanded && tab === "jam"}
                onClick={() => openTab("jam")}
              >
                {t("spotify.dockBtn")}
              </button>
            )}
            {spotifyMode ? (
              // The one way in that every bar size keeps: add a song, or else the Jam invite.
              <button
                type="button"
                className={`party-chip ${requestsOpen ? "" : "party-chip--spotify"} ${expanded && tab === spotifyTab ? "party-chip--active" : ""}`}
                aria-expanded={expanded && tab === spotifyTab}
                aria-label={t(requestsOpen ? "songs.tab" : "spotify.dockBtn")}
                onClick={() => openTab(spotifyTab)}
              >
                <DockIcon path="M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z" />
                <span className="music-dock__btn-text">
                  {t(requestsOpen ? "songs.tab" : "spotify.dockBtn")}
                </span>
              </button>
            ) : (
              <button
                type="button"
                className={`party-chip ${expanded && tab === "playlist" ? "party-chip--active" : ""}`}
                aria-expanded={expanded && tab === "playlist"}
                onClick={() => openTab("playlist")}
              >
                <DockIcon path="M4 6h11M4 12h11M4 18h7M19 17V8l2 1.5M19 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0z" />
                <span className="music-dock__btn-text">
                  {t("music.playlistBtn")} ({tracks.length})
                </span>
              </button>
            )}
          </div>
        </div>
      ) : null}
      <ConfirmModal
        open={pendingRemove !== null}
        title={t("music.confirmRemoveTitle")}
        description={t("music.confirmRemoveDesc", { title: pendingRemove?.title ?? "" })}
        confirmLabel={t("music.removeTrack")}
        cancelLabel={t("common.cancel")}
        tone="danger"
        onConfirm={() => {
          if (pendingRemove) void run(player.removeTrack(pendingRemove.id));
          setPendingRemove(null);
        }}
        onCancel={() => setPendingRemove(null)}
      />
    </aside>
  );
}
