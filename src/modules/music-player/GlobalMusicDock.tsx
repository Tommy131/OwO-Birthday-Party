import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type InputHTMLAttributes,
} from "react";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { ConfirmModal } from "@core/ui/ConfirmModal";
import {
  formatTimeSeconds,
  type PlayMode,
} from "@modules/music-player/domain/playlistLogic";
import { JamPanel } from "@modules/music-player/components/JamPanel";
import type { PlayerActionResult, SharedPlayer } from "@modules/music-player/useSharedPlayer";
import { useSpeakerOutput } from "@modules/music-player/useSpeakerOutput";

type DockTab = "playlist" | "jam";

interface GlobalMusicDockProps {
  locale: SupportedLocale;
  player: SharedPlayer;
  disabled?: boolean | undefined;
  /** True while this device is audibly playing, so games can mute their own music. */
  onPlayingChange?: ((playing: boolean) => void) | undefined;
  openJamSignal?: number | undefined;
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

  const hidden = disabled || !state;
  // Collapsed by default so the floating player stays clear of page content.
  const expanded = drawerOpen && !hidden;
  const activeTrack = tracks.find((track) => track.id === state?.trackId) ?? null;
  const isPlaying = Boolean(state?.isPlaying);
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

  const openTab = (tab: DockTab) => {
    if (drawerOpen && activeTab === tab) {
      setDrawerOpen(false);
    } else {
      setActiveTab(tab);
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
      className={`music-dock ${expanded ? "music-dock--expanded" : ""} ${hidden ? "music-dock--hidden" : ""}`}
      aria-label={t("music.dockTitle")}
      aria-hidden={hidden ? "true" : undefined}
    >
      <audio ref={audioRef} {...audioProps} />

      {expanded ? (
        <section className="music-dock__drawer" aria-label={t("music.playlistBtn")}>
          <div className="music-sheet-handle" aria-hidden="true" />
          <div className="party-row party-row--between">
            <div>
              <strong className="party-label">{t("music.dockTitle")}</strong>
              <p className="party-muted party-caption">{t("player.sharedHint")}</p>
            </div>
            <button type="button" className="party-chip" onClick={() => setDrawerOpen(false)}>
              {t("music.closeDrawer")}
            </button>
          </div>

          <div className="music-dock__tabs" role="tablist" aria-label={t("music.dockTitle")}>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "playlist"}
              className={`party-chip ${activeTab === "playlist" ? "party-chip--active" : ""}`}
              onClick={() => setActiveTab("playlist")}
            >
              {t("player.playlistTab")} ({tracks.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "jam"}
              className={`party-chip ${activeTab === "jam" ? "party-chip--spotify" : ""}`}
              onClick={() => setActiveTab("jam")}
            >
              {t("spotify.dockBtn")}
            </button>
          </div>

          {activeTab === "jam" ? (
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

      {!hidden ? (
        <div className="music-dock__bar">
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
                {activeTrack?.title ?? t("music.dockTitle")}
              </strong>
              <span className="party-mono music-dock__time">
                {formatTimeSeconds(position)} / {formatTimeSeconds(duration)} · {outputText}
              </span>
            </div>
          </div>

          <div className="music-dock__controls">
            <button
              type="button"
              className="party-chip music-dock__skip"
              aria-label={t("music.prev")}
              disabled={!canControl}
              onClick={() => void run(player.send({ action: "prev" }))}
            >
              ⏮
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
              ⏭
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
            {blocked ? (
              <button type="button" className="party-chip party-chip--active" onClick={unlock}>
                {t("player.enableSound")}
              </button>
            ) : null}
            <button
              type="button"
              className={`party-chip party-chip--spotify music-dock__jam ${expanded && activeTab === "jam" ? "party-chip--active" : ""}`}
              aria-expanded={expanded && activeTab === "jam"}
              onClick={() => openTab("jam")}
            >
              {t("spotify.dockBtn")}
            </button>
            <button
              type="button"
              className={`party-chip ${expanded && activeTab === "playlist" ? "party-chip--active" : ""}`}
              aria-expanded={expanded && activeTab === "playlist"}
              onClick={() => openTab("playlist")}
            >
              <DockIcon path="M4 6h11M4 12h11M4 18h7M19 17V8l2 1.5M19 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0z" />
              <span className="music-dock__btn-text">
                {t("music.playlistBtn")} ({tracks.length})
              </span>
            </button>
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
