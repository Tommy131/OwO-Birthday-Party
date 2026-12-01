import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type {
  PolaroidPhotoItem,
  PolaroidReactionType,
  SupportedLocale,
  UserProfile,
} from "@domain/types";
import { defaultLocalizer, SUPPORTED_LOCALES } from "@core/i18n/localizer";
import { MOCK_POLAROID_ART } from "@core/demo/mockAssets";
import { ConfirmModal } from "@core/ui/ConfirmModal";
import {
  computePolaroidFrameSize,
  hasUserReacted,
} from "@modules/photo-wall/domain/polaroidWallLogic";

interface PolaroidWallPageProps {
  locale: SupportedLocale;
  user: UserProfile;
  photos: PolaroidPhotoItem[];
  liveRoomCode?: string | null | undefined;
  onAddPhoto: (photo: PolaroidPhotoItem) => void;
  onToggleReaction: (photoId: string, reaction: PolaroidReactionType, userId: string) => void;
  onMovePhoto: (photoId: string, x: number, y: number) => void;
  onBringToFront: (photoId: string) => void;
  onScatterPhotos: () => void;
  onArrangeGrid: () => void;
}

const REACTION_META: ReadonlyArray<{ type: PolaroidReactionType; icon: string }> = [
  { type: "cake", icon: "🎂" },
  { type: "party", icon: "🥳" },
  { type: "heart", icon: "❤️" },
  { type: "fire", icon: "🔥" },
];

export function PolaroidWallPage({
  locale,
  user,
  photos,
  liveRoomCode,
  onAddPhoto,
  onToggleReaction,
  onMovePhoto,
  onBringToFront,
  onScatterPhotos,
  onArrangeGrid,
}: PolaroidWallPageProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [flippedIds, setFlippedIds] = useState<Record<string, boolean>>({});
  const [filterLocale, setFilterLocale] = useState<"all" | SupportedLocale>("all");
  const [caption, setCaption] = useState("");
  const [wish, setWish] = useState("");
  const [uploadMedia, setUploadMedia] = useState<{
    url: string;
    naturalWidth: number;
    naturalHeight: number;
  } | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  // Fullscreen & virtual canvas pan/zoom (New-Year-Celebration PhotoWall interaction)
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [panningCanvas, setPanningCanvas] = useState(false);

  const dragSessionRef = useRef<{
    kind: "photo" | "canvas";
    photoId?: string;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        // Only exit if browser exited native fullscreen
        setIsFullscreen((prev) => (prev ? false : prev));
      }
    };
    const onKeyDown = (evt: KeyboardEvent) => {
      if (evt.key === "Escape" && isFullscreen) {
        setIsFullscreen(false);
        if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
        }
      }
    };
    document.addEventListener("fullscreenchange", onFsChange);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isFullscreen]);

  const toggleFullscreen = async () => {
    if (!isFullscreen) {
      setIsFullscreen(true);
      try {
        if (stageRef.current?.requestFullscreen) {
          await stageRef.current.requestFullscreen();
        }
      } catch {
        // CSS fixed fullscreen overlay fallback remains active
      }
    } else {
      setIsFullscreen(false);
      if (document.fullscreenElement) {
        try {
          await document.exitFullscreen();
        } catch {
          // ignore
        }
      }
    }
  };

  const toggleFlip = (id: string) => {
    setFlippedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleFileChange = (evt: ChangeEvent<HTMLInputElement>) => {
    const file = evt.target.files?.[0];
    if (!file) {
      setUploadMedia(null);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        return;
      }
      const dataUrl = reader.result;
      const img = new Image();
      img.onload = () => {
        setUploadMedia({
          url: dataUrl,
          naturalWidth: img.naturalWidth || 600,
          naturalHeight: img.naturalHeight || 450,
        });
      };
      img.onerror = () => {
        setUploadMedia({ url: dataUrl, naturalWidth: 600, naturalHeight: 450 });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleSnapSubmit = (evt: FormEvent) => {
    evt.preventDefault();
    const safeCaption = caption.trim() || defaultLocalizer.t(locale, "photoWall.title");
    const safeWish = wish.trim() || "Happy Birthday!! 🎂";
    const chosen = uploadMedia ?? {
      url: MOCK_POLAROID_ART.fireworksFinale,
      naturalWidth: 640,
      naturalHeight: 420,
    };
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    const maxZ = photos.reduce((max, p) => Math.max(max, p.zIndex), 1);

    onAddPhoto({
      id: `pol-${Date.now()}`,
      imageUrl: chosen.url,
      naturalWidth: chosen.naturalWidth,
      naturalHeight: chosen.naturalHeight,
      authorName: user.displayName,
      authorLocale: locale,
      caption: {
        en: safeCaption,
        "zh-CN": safeCaption,
        de: safeCaption,
        id: safeCaption,
      },
      wishOriginal: safeWish,
      wishTranslations: {
        en: safeWish,
        "zh-CN": safeWish,
        de: safeWish,
        id: safeWish,
      },
      takenAtLabel: `${hh}:${mm}`,
      x: Math.round(140 + Math.random() * 240),
      y: Math.round(90 + Math.random() * 140),
      zIndex: maxZ + 1,
      tiltDeg: Number((Math.random() * 6 - 3).toFixed(1)),
      reactionUsers: { cake: [user.id], party: [], heart: [], fire: [] },
    });
    setCaption("");
    setWish("");
    setUploadMedia(null);
    setComposerOpen(false);
  };

  const handleCanvasPointerDown = (evt: ReactPointerEvent<HTMLDivElement>) => {
    if (evt.button !== 0 && evt.pointerType === "mouse") {
      return;
    }
    evt.currentTarget.setPointerCapture(evt.pointerId);
    setPanningCanvas(true);
    dragSessionRef.current = {
      kind: "canvas",
      startClientX: evt.clientX,
      startClientY: evt.clientY,
      originX: pan.x,
      originY: pan.y,
      moved: false,
    };
  };

  const handlePhotoPointerDown = (
    evt: ReactPointerEvent<HTMLElement>,
    photo: PolaroidPhotoItem
  ) => {
    evt.stopPropagation();
    if (evt.button !== 0 && evt.pointerType === "mouse") {
      return;
    }
    onBringToFront(photo.id);
    evt.currentTarget.setPointerCapture(evt.pointerId);
    setDraggingId(photo.id);
    dragSessionRef.current = {
      kind: "photo",
      photoId: photo.id,
      startClientX: evt.clientX,
      startClientY: evt.clientY,
      originX: photo.x,
      originY: photo.y,
      moved: false,
    };
  };

  const handlePointerMove = (evt: ReactPointerEvent<HTMLElement>) => {
    const session = dragSessionRef.current;
    if (!session) {
      return;
    }
    const dx = evt.clientX - session.startClientX;
    const dy = evt.clientY - session.startClientY;
    if (Math.hypot(dx, dy) >= 6) {
      session.moved = true;
    }

    if (session.kind === "canvas") {
      setPan({
        x: Math.round(session.originX + dx),
        y: Math.round(session.originY + dy),
      });
    } else if (session.kind === "photo" && session.photoId) {
      onMovePhoto(
        session.photoId,
        session.originX + dx / zoom,
        session.originY + dy / zoom
      );
    }
  };

  const handlePointerUp = (evt: ReactPointerEvent<HTMLElement>) => {
    if (dragSessionRef.current) {
      try {
        evt.currentTarget.releasePointerCapture(evt.pointerId);
      } catch {
        // ignore if already released
      }
    }
    dragSessionRef.current = null;
    setDraggingId(null);
    setPanningCanvas(false);
  };

  const visiblePhotos =
    filterLocale === "all"
      ? photos
      : photos.filter((p) => p.authorLocale === filterLocale);

  return (
    <div
      ref={stageRef}
      className={`polaroid-wall-stage ${isFullscreen ? "polaroid-wall-stage--fullscreen" : ""}`}
    >
      <header className="polaroid-toolbar">
        <div className="polaroid-toolbar__head">
          <div>
            <h1 className="party-h1">{defaultLocalizer.t(locale, "photoWall.title")}</h1>
            <p className="party-muted">{defaultLocalizer.t(locale, "photoWall.dragHint")}</p>
          </div>
          <div className="party-row">
            <button
              type="button"
              className="party-btn party-btn--primary"
              onClick={() => setComposerOpen((o) => !o)}
            >
              {defaultLocalizer.t(locale, "photoWall.uploadAction")}
            </button>
            <button
              type="button"
              className="party-btn party-btn--accent"
              onClick={() => void toggleFullscreen()}
            >
              {isFullscreen
                ? defaultLocalizer.t(locale, "photoWall.exitFullscreen")
                : defaultLocalizer.t(locale, "photoWall.enterFullscreen")}
            </button>
            <button
              type="button"
              className="party-btn"
              onClick={() => setExportOpen(true)}
            >
              {defaultLocalizer.t(locale, "photoWall.exportAlbum")}
            </button>
          </div>
        </div>

        <div className="party-row" style={{ justifyContent: "space-between" }}>
          <div className="party-row" role="group" aria-label={defaultLocalizer.t(locale, "common.language")}>
            <button
              type="button"
              className={`party-chip ${filterLocale === "all" ? "party-chip--active" : ""}`}
              onClick={() => setFilterLocale("all")}
            >
              {defaultLocalizer.t(locale, "photoWall.filterAll")} ({photos.length})
            </button>
            {SUPPORTED_LOCALES.map((loc) => (
              <button
                key={loc.code}
                type="button"
                className={`party-chip ${filterLocale === loc.code ? "party-chip--active" : ""}`}
                onClick={() => setFilterLocale(loc.code)}
              >
                {loc.nativeLabel}
              </button>
            ))}
          </div>

          <div className="party-row">
            <button
              type="button"
              className="party-chip"
              onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.15).toFixed(2))))}
            >
              −
            </button>
            <span className="party-badge party-mono">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              className="party-chip"
              onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.15).toFixed(2))))}
            >
              +
            </button>
            <button
              type="button"
              className="party-chip"
              onClick={() => {
                setPan({ x: 0, y: 0 });
                setZoom(1);
              }}
            >
              {defaultLocalizer.t(locale, "photoWall.resetView")}
            </button>
            <button type="button" className="party-chip" onClick={onScatterPhotos}>
              {defaultLocalizer.t(locale, "photoWall.scatterBtn")}
            </button>
            <button type="button" className="party-chip" onClick={onArrangeGrid}>
              {defaultLocalizer.t(locale, "photoWall.gridBtn")}
            </button>
          </div>
        </div>

        {composerOpen ? (
          <form className="party-card" onSubmit={handleSnapSubmit}>
            <div className="party-grid">
              <div className="party-field">
                <label htmlFor="polaroid-caption" className="party-label">
                  {defaultLocalizer.t(locale, "photoWall.captionLabel")}
                </label>
                <input
                  id="polaroid-caption"
                  type="text"
                  className="party-input"
                  maxLength={80}
                  required
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                />
              </div>

              <div className="party-field">
                <label htmlFor="polaroid-wish" className="party-label">
                  {defaultLocalizer.t(locale, "photoWall.wishLabel")}
                </label>
                <input
                  id="polaroid-wish"
                  type="text"
                  className="party-input"
                  maxLength={240}
                  required
                  value={wish}
                  onChange={(e) => setWish(e.target.value)}
                />
              </div>

              <div className="party-field">
                <label htmlFor="polaroid-file" className="party-label">
                  {defaultLocalizer.t(locale, "photoWall.pickFileLabel")}
                </label>
                <input
                  id="polaroid-file"
                  type="file"
                  accept="image/*"
                  className="party-input"
                  onChange={handleFileChange}
                />
              </div>
            </div>

            <div className="party-row">
              <button type="submit" className="party-btn party-btn--primary">
                {defaultLocalizer.t(locale, "photoWall.uploadAction")}
              </button>
              <button
                type="button"
                className="party-btn"
                onClick={() => setComposerOpen(false)}
              >
                {defaultLocalizer.t(locale, "hostInvite.cancelBtn")}
              </button>
            </div>
          </form>
        ) : null}
      </header>

      {visiblePhotos.length === 0 ? (
        <section className="party-card" style={{ margin: "var(--space-lg)" }}>
          <p className="party-muted">{defaultLocalizer.t(locale, "photoWall.empty")}</p>
        </section>
      ) : (
        <div
          className={`polaroid-board ${panningCanvas ? "polaroid-board--panning" : ""}`}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          <div
            className="polaroid-canvas"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            }}
          >
            {visiblePhotos.map((photo) => {
              const isFlipped = Boolean(flippedIds[photo.id]);
              const isDragging = draggingId === photo.id;
              const geom = computePolaroidFrameSize(photo.naturalWidth, photo.naturalHeight);

              return (
                <article
                  key={photo.id}
                  className={`polaroid-item ${isDragging ? "polaroid-item--dragging" : ""} ${
                    isFlipped ? "polaroid-item--flipped" : ""
                  }`}
                  style={{
                    left: `${photo.x}px`,
                    top: `${photo.y}px`,
                    width: `${geom.cardWidth}px`,
                    height: `${geom.cardHeight}px`,
                    zIndex: photo.zIndex,
                    transform: `rotate(${isDragging ? 0 : photo.tiltDeg}deg) ${
                      isDragging ? "scale(1.03)" : ""
                    }`,
                  }}
                  onPointerDown={(e) => handlePhotoPointerDown(e, photo)}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                >
                  <div className="polaroid-sheet">
                    <div className="polaroid-face polaroid-face--front">
                      <div
                        className="polaroid-photo-well"
                        style={{
                          width: `${geom.photoWidth}px`,
                          height: `${geom.photoHeight}px`,
                        }}
                      >
                        <img
                          src={photo.imageUrl}
                          alt={defaultLocalizer.pick(photo.caption, locale)}
                          className="polaroid-photo-img"
                          draggable={false}
                        />
                      </div>

                      <div className="polaroid-chin">
                        <div className="polaroid-chin__title-row">
                          <strong className="polaroid-caption">
                            {defaultLocalizer.pick(photo.caption, locale)}
                          </strong>
                          <button
                            type="button"
                            className="polaroid-flip-btn"
                            aria-pressed={isFlipped}
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleFlip(photo.id);
                            }}
                          >
                            {defaultLocalizer.t(locale, "photoWall.flipAction")}
                          </button>
                        </div>
                        <span className="polaroid-sub">
                          {photo.authorName} · {photo.takenAtLabel} · {photo.authorLocale}
                        </span>

                        <div
                          className="polaroid-reactions"
                          onPointerDown={(e) => e.stopPropagation()}
                        >
                          {REACTION_META.map((r) => {
                            const reacted = hasUserReacted(photo, r.type, user.id);
                            const count = photo.reactionUsers[r.type]?.length ?? 0;
                            return (
                              <button
                                key={r.type}
                                type="button"
                                aria-pressed={reacted}
                                className={`polaroid-react-btn ${
                                  reacted ? "polaroid-react-btn--active" : ""
                                }`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleReaction(photo.id, r.type, user.id);
                                }}
                              >
                                <span aria-hidden="true">{r.icon}</span>{" "}
                                <span className="party-mono">{count}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    <div className="polaroid-face polaroid-face--back">
                      <div className="party-row" style={{ justifyContent: "space-between" }}>
                        <span className="party-badge">
                          {defaultLocalizer.t(locale, "photoWall.backTranslated")}
                        </span>
                        <button
                          type="button"
                          className="polaroid-flip-btn"
                          aria-pressed={isFlipped}
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleFlip(photo.id);
                          }}
                        >
                          {defaultLocalizer.t(locale, "photoWall.flipBackAction")}
                        </button>
                      </div>

                      <p className="polaroid-wish-text">
                        {defaultLocalizer.pick(photo.wishTranslations, locale)}
                      </p>

                      <div className="polaroid-origin-box">
                        <span className="polaroid-sub">
                          {defaultLocalizer.t(locale, "photoWall.backOrigin", {
                            lang: photo.authorLocale,
                          })}
                        </span>
                        <p className="polaroid-origin-text">{photo.wishOriginal}</p>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      <ConfirmModal
        open={exportOpen}
        title={defaultLocalizer.t(locale, "photoWall.exportAlbum")}
        description={defaultLocalizer.t(locale, "photoWall.exportedNotice", {
          count: photos.length,
        })}
        confirmLabel={defaultLocalizer.t(locale, "photoWall.downloadAlbumBtn")}
        cancelLabel={defaultLocalizer.t(locale, "hostInvite.cancelBtn")}
        onConfirm={() => {
          if (liveRoomCode) {
            window.open(`/api/rooms/${encodeURIComponent(liveRoomCode)}/photos/export`, "_blank");
            setExportOpen(false);
            return;
          }
          const esc = (v: string) =>
            v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
          const body = photos
            .map(
              (p) =>
                `<article style="background:#faf8f4;color:#1f1a1d;padding:14px;border-radius:6px"><img src="${esc(p.imageUrl)}" style="width:100%;max-height:260px;object-fit:contain"/><h3>${esc(defaultLocalizer.pick(p.caption, locale))}</h3><p>${esc(p.authorName)} · ${esc(p.takenAtLabel)}</p><p>${esc(defaultLocalizer.pick(p.wishTranslations, locale))}</p></article>`
            )
            .join("");
          const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>OwO Birthday Album</title></head><body style="background:#0c0e14;color:#f1f5f9;font-family:sans-serif;padding:24px"><h1>OwO Birthday Polaroid Album (${photos.length})</h1><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:18px">${body}</div></body></html>`;
          const blob = new Blob([html], { type: "text/html;charset=utf-8" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = "owo-birthday-polaroid-album.html";
          a.click();
          window.setTimeout(() => URL.revokeObjectURL(url), 1000);
          setExportOpen(false);
        }}
        onCancel={() => setExportOpen(false)}
      />
    </div>
  );
}
