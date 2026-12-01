import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { PolaroidPhotoItem, SupportedLocale, UserProfile } from "@domain/types";
import { defaultLocalizer, SUPPORTED_LOCALES } from "@core/i18n/localizer";
import { errorText } from "@core/i18n/errorText";
import { ConfirmModal } from "@core/ui/ConfirmModal";
import type { ApiErrorBody } from "@app/apiClient";
import {
  arrangeGridPolaroids,
  scatterPolaroids,
} from "@modules/photo-wall/domain/polaroidWallLogic";
import { PhotoComposer } from "./PhotoComposer";
import { PolaroidCard } from "./PolaroidCard";
import type { ActionOutcome, PhotoWall } from "./usePhotoWall";

interface PolaroidWallPageProps {
  locale: SupportedLocale;
  user: UserProfile;
  roomCode: string;
  wall: PhotoWall;
}

const MIN_ZOOM = 0.35;
const MAX_ZOOM = 1.8;
const DRAG_THRESHOLD_PX = 6;

const clampZoom = (z: number) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(z.toFixed(3))));

interface DragSession {
  kind: "photo" | "canvas";
  photoId?: string;
  startClientX: number;
  startClientY: number;
  originX: number;
  originY: number;
  x: number;
  y: number;
  moved: boolean;
}

export function PolaroidWallPage({ locale, user, roomCode, wall }: PolaroidWallPageProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [board, setBoard] = useState<HTMLDivElement | null>(null);
  const [flippedIds, setFlippedIds] = useState<Record<string, boolean>>({});
  const [filterLocale, setFilterLocale] = useState<"all" | SupportedLocale>("all");
  const [composerOpen, setComposerOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<PolaroidPhotoItem | null>(null);
  const [actionError, setActionError] = useState<ApiErrorBody | null>(null);

  // Fullscreen & virtual canvas pan/zoom
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [panningCanvas, setPanningCanvas] = useState(false);

  const dragRef = useRef<DragSession | null>(null);
  /** Active touch points on the board, for pinch zoom. */
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{ distance: number; zoom: number } | null>(null);
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);

  const run = (outcome: ActionOutcome) => {
    void outcome.then(setActionError);
  };

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen(false);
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

  // React registers wheel listeners as passive, which cannot stop the page from scrolling.
  useEffect(() => {
    if (!board) {
      return;
    }
    const onWheel = (evt: WheelEvent) => {
      evt.preventDefault();
      setZoom((z) => clampZoom(z * Math.exp(-evt.deltaY * 0.0012)));
    };
    board.addEventListener("wheel", onWheel, { passive: false });
    return () => board.removeEventListener("wheel", onWheel);
  }, [board]);

  const toggleFullscreen = async () => {
    if (!isFullscreen) {
      setIsFullscreen(true);
      try {
        await stageRef.current?.requestFullscreen?.();
      } catch {
        // CSS fixed fullscreen overlay fallback remains active
      }
    } else {
      setIsFullscreen(false);
      if (document.fullscreenElement) {
        await document.exitFullscreen().catch(() => {});
      }
    }
  };

  const startSession = (
    evt: ReactPointerEvent<HTMLElement>,
    session: Pick<DragSession, "kind" | "photoId" | "originX" | "originY">
  ) => {
    evt.currentTarget.setPointerCapture(evt.pointerId);
    dragRef.current = {
      ...session,
      startClientX: evt.clientX,
      startClientY: evt.clientY,
      x: session.originX,
      y: session.originY,
      moved: false,
    };
  };

  const pinchDistance = () => {
    const [a, b] = [...pointersRef.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };

  const handleCanvasPointerDown = (evt: ReactPointerEvent<HTMLDivElement>) => {
    if (evt.button !== 0 && evt.pointerType === "mouse") {
      return;
    }
    pointersRef.current.set(evt.pointerId, { x: evt.clientX, y: evt.clientY });
    if (pointersRef.current.size === 2) {
      pinchRef.current = { distance: pinchDistance(), zoom };
      dragRef.current = null;
      evt.currentTarget.setPointerCapture(evt.pointerId);
      return;
    }
    setPanningCanvas(true);
    startSession(evt, { kind: "canvas", originX: pan.x, originY: pan.y });
  };

  const handlePhotoPointerDown = (
    evt: ReactPointerEvent<HTMLElement>,
    photo: PolaroidPhotoItem
  ) => {
    evt.stopPropagation();
    if (evt.button !== 0 && evt.pointerType === "mouse") {
      return;
    }
    wall.drag(photo.id, photo.x, photo.y);
    setDraggingId(photo.id);
    startSession(evt, { kind: "photo", photoId: photo.id, originX: photo.x, originY: photo.y });
  };

  const handlePointerMove = (evt: ReactPointerEvent<HTMLElement>) => {
    if (pointersRef.current.has(evt.pointerId)) {
      pointersRef.current.set(evt.pointerId, { x: evt.clientX, y: evt.clientY });
      const pinch = pinchRef.current;
      if (pinch && pinch.distance > 0) {
        setZoom(clampZoom(pinch.zoom * (pinchDistance() / pinch.distance)));
        return;
      }
    }
    const session = dragRef.current;
    if (!session) {
      return;
    }
    const dx = evt.clientX - session.startClientX;
    const dy = evt.clientY - session.startClientY;
    if (Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
      session.moved = true;
    }
    if (!session.moved) {
      return;
    }
    if (session.kind === "canvas") {
      setPan({ x: Math.round(session.originX + dx), y: Math.round(session.originY + dy) });
    } else if (session.photoId) {
      session.x = Math.max(20, Math.round(session.originX + dx / zoom));
      session.y = Math.max(20, Math.round(session.originY + dy / zoom));
      wall.drag(session.photoId, session.x, session.y);
    }
  };

  const handlePointerUp = (evt: ReactPointerEvent<HTMLElement>) => {
    pointersRef.current.delete(evt.pointerId);
    if (pointersRef.current.size < 2) {
      pinchRef.current = null;
    }
    const session = dragRef.current;
    if (session) {
      try {
        evt.currentTarget.releasePointerCapture(evt.pointerId);
      } catch {
        // already released
      }
      // One request per drag, sent when the card is put down.
      if (session.kind === "photo" && session.moved && session.photoId) {
        run(wall.drop(session.photoId, session.x, session.y));
      }
    }
    dragRef.current = null;
    setDraggingId(null);
    setPanningCanvas(false);
  };

  const isHost = user.role === "host";
  const visiblePhotos =
    filterLocale === "all"
      ? wall.photos
      : wall.photos.filter((p) => p.authorLocale === filterLocale);
  const shownError = actionError ?? wall.error;

  return (
    <div
      ref={stageRef}
      className={`polaroid-wall-stage ${isFullscreen ? "polaroid-wall-stage--fullscreen" : ""}`}
    >
      <header className="polaroid-toolbar">
        <div className="polaroid-toolbar__head">
          <div>
            <h1 className="party-h1">{t("photoWall.title")}</h1>
            <p className="party-muted">{t("photoWall.dragHint")}</p>
          </div>
          <div className="party-row">
            <button
              type="button"
              className="party-btn party-btn--primary"
              aria-expanded={composerOpen}
              onClick={() => setComposerOpen((o) => !o)}
            >
              {t("photoWall.uploadAction")}
            </button>
            <button
              type="button"
              className="party-btn party-btn--accent"
              onClick={() => void toggleFullscreen()}
            >
              {t(isFullscreen ? "photoWall.exitFullscreen" : "photoWall.enterFullscreen")}
            </button>
            <button type="button" className="party-btn" onClick={() => setExportOpen(true)}>
              {t("photoWall.exportAlbum")}
            </button>
          </div>
        </div>

        <div className="party-row" style={{ justifyContent: "space-between" }}>
          <div className="party-row" role="group" aria-label={t("common.language")}>
            <button
              type="button"
              className={`party-chip ${filterLocale === "all" ? "party-chip--active" : ""}`}
              onClick={() => setFilterLocale("all")}
            >
              {t("photoWall.filterAll")} ({wall.photos.length})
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
              aria-label={t("photoWall.zoomOut")}
              onClick={() => setZoom((z) => clampZoom(z - 0.15))}
            >
              −
            </button>
            <span className="party-badge party-mono">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              className="party-chip"
              aria-label={t("photoWall.zoomIn")}
              onClick={() => setZoom((z) => clampZoom(z + 0.15))}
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
              {t("photoWall.resetView")}
            </button>
            <button
              type="button"
              className="party-chip"
              title={t(isHost ? "photoWall.layoutShared" : "photoWall.layoutLocal")}
              onClick={() => run(wall.arrange(scatterPolaroids(wall.photos), isHost))}
            >
              {t("photoWall.scatterBtn")}
            </button>
            <button
              type="button"
              className="party-chip"
              title={t(isHost ? "photoWall.layoutShared" : "photoWall.layoutLocal")}
              onClick={() => run(wall.arrange(arrangeGridPolaroids(wall.photos), isHost))}
            >
              {t("photoWall.gridBtn")}
            </button>
          </div>
        </div>

        {composerOpen ? (
          <PhotoComposer
            locale={locale}
            upload={wall.upload}
            onDone={() => setComposerOpen(false)}
            onCancel={() => setComposerOpen(false)}
          />
        ) : null}

        {shownError ? (
          <div className="party-banner party-banner--error party-row" role="alert">
            <span>{errorText(locale, shownError)}</span>
            <button
              type="button"
              className="party-chip"
              onClick={() => {
                setActionError(null);
                wall.reload();
              }}
            >
              {t("common.retry")}
            </button>
          </div>
        ) : null}
      </header>

      {visiblePhotos.length === 0 ? (
        <section className="party-card" style={{ margin: "var(--space-lg)" }}>
          <p className="party-muted" role="status">
            {t(wall.loading ? "common.loading" : "photoWall.empty")}
          </p>
        </section>
      ) : (
        <div
          ref={setBoard}
          className={`polaroid-board ${panningCanvas ? "polaroid-board--panning" : ""}`}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          <div
            className="polaroid-canvas"
            style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
          >
            {visiblePhotos.map((photo) => (
              <PolaroidCard
                key={photo.id}
                locale={locale}
                user={user}
                photo={photo}
                flipped={Boolean(flippedIds[photo.id])}
                dragging={draggingId === photo.id}
                onPointerDown={(e) => handlePhotoPointerDown(e, photo)}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onFlip={() =>
                  setFlippedIds((prev) => ({ ...prev, [photo.id]: !prev[photo.id] }))
                }
                onReact={(reaction) => run(wall.react(photo.id, reaction))}
                onDelete={() => setPendingDelete(photo)}
              />
            ))}
          </div>
        </div>
      )}

      <ConfirmModal
        open={pendingDelete !== null}
        title={t("photoWall.confirmDeleteTitle")}
        description={t("photoWall.confirmDeleteDesc")}
        confirmLabel={t("photoWall.deleteAction")}
        cancelLabel={t("common.cancel")}
        tone="danger"
        onConfirm={() => {
          if (pendingDelete) {
            run(wall.remove(pendingDelete.id));
          }
          setPendingDelete(null);
        }}
        onCancel={() => setPendingDelete(null)}
      />

      <ConfirmModal
        open={exportOpen}
        title={t("photoWall.exportAlbum")}
        description={t("photoWall.exportedNotice", { count: wall.photos.length })}
        confirmLabel={t("photoWall.downloadAlbumBtn")}
        cancelLabel={t("common.cancel")}
        onConfirm={() => {
          window.open(`/api/rooms/${encodeURIComponent(roomCode)}/photos/export`, "_blank");
          setExportOpen(false);
        }}
        onCancel={() => setExportOpen(false)}
      />
    </div>
  );
}
