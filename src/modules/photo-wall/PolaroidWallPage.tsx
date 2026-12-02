import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { PolaroidPhotoItem, RoomMember, SupportedLocale, UserProfile } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import { errorText } from "@core/i18n/errorText";
import { ConfirmModal } from "@core/ui/ConfirmModal";
import { PartyIcon } from "@core/ui/icons";
import type { ApiErrorBody } from "@app/apiClient";
import {
  arrangeGridPolaroids,
  computePolaroidFrameSize,
  scatterPolaroids,
  WALL_HEIGHT,
  WALL_WIDTH,
} from "@modules/photo-wall/domain/polaroidWallLogic";
import { PhotoComposer } from "./PhotoComposer";
import { PolaroidCard } from "./PolaroidCard";
import type { ActionOutcome, PhotoWall } from "./usePhotoWall";

interface PolaroidWallPageProps {
  locale: SupportedLocale;
  user: UserProfile;
  roomCode: string;
  wall: PhotoWall;
  /** Everyone who can be tagged as being in a photo. */
  members: RoomMember[];
}

const MIN_ZOOM = 0.35;
const MAX_ZOOM = 1.8;
const DRAG_THRESHOLD_PX = 6;
/** Closest a card may sit to the wall's edge; the server clamps to the same value. */
const WALL_EDGE = 20;
/** How far past its top-left corner the wall can be panned, so the edge stays recognisable. */
const PAN_MARGIN = 40;
const HOME_PAN = { x: 16, y: 16 };

const clampPan = (p: { x: number; y: number }) => ({
  x: Math.min(PAN_MARGIN, Math.round(p.x)),
  y: Math.min(PAN_MARGIN, Math.round(p.y)),
});

const clampZoom = (z: number) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(z.toFixed(3))));

const HIGHLIGHT_MS = 8000;
const PHONE_QUERY = "(max-width: 649px)";

type WallView = "wall" | "list";

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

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

export function PolaroidWallPage({ locale, user, roomCode, wall, members }: PolaroidWallPageProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [board, setBoard] = useState<HTMLDivElement | null>(null);
  const [flippedIds, setFlippedIds] = useState<Record<string, boolean>>({});
  const [composerOpen, setComposerOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<PolaroidPhotoItem | null>(null);
  const [actionError, setActionError] = useState<ApiErrorBody | null>(null);
  // A phone starts with a scrolling list; the free wall is one tap away.
  const [view, setView] = useState<WallView>(() =>
    window.matchMedia(PHONE_QUERY).matches ? "list" : "wall"
  );
  const [toolsOpen, setToolsOpen] = useState(false);
  const [pendingLayout, setPendingLayout] = useState<"scatter" | "grid" | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [arrivedId, setArrivedId] = useState<string | null>(null);
  const knownPhotosRef = useRef<Set<string> | null>(null);

  // Fullscreen & virtual canvas pan/zoom
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState(HOME_PAN);
  /** The card being dragged is against the edge of the wall. */
  const [atEdge, setAtEdge] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [panningCanvas, setPanningCanvas] = useState(false);

  const dragRef = useRef<DragSession | null>(null);
  /** Active touch points on the board, for pinch zoom. */
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{ distance: number; zoom: number } | null>(null);
  /** Current view for handlers that outlive a render. */
  const viewRef = useRef({ zoom: 1, pan: { x: 0, y: 0 } });
  viewRef.current = { zoom, pan };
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

  /** Zooms so that the point under `anchor` (viewport pixels; default the centre) stays put. */
  const zoomTo = (next: number, anchor?: { x: number; y: number }) => {
    const rect = board?.getBoundingClientRect();
    const { zoom: before, pan: origin } = viewRef.current;
    const after = clampZoom(next);
    if (!rect) {
      setZoom(after);
      return;
    }
    const ax = (anchor?.x ?? rect.left + rect.width / 2) - rect.left;
    const ay = (anchor?.y ?? rect.top + rect.height / 2) - rect.top;
    setPan(
      clampPan({
        x: ax - ((ax - origin.x) / before) * after,
        y: ay - ((ay - origin.y) / before) * after,
      })
    );
    setZoom(after);
  };
  const zoomToRef = useRef(zoomTo);
  zoomToRef.current = zoomTo;

  // React registers wheel listeners as passive, which cannot stop the page from scrolling.
  useEffect(() => {
    if (!board) {
      return;
    }
    const onWheel = (evt: WheelEvent) => {
      evt.preventDefault();
      zoomToRef.current(viewRef.current.zoom * Math.exp(-evt.deltaY * 0.0012), {
        x: evt.clientX,
        y: evt.clientY,
      });
    };
    board.addEventListener("wheel", onWheel, { passive: false });
    return () => board.removeEventListener("wheel", onWheel);
  }, [board]);

  /** Brings a photo into view: centred on the wall, scrolled to in the list. */
  const focusPhoto = (photoId: string) => {
    setHighlightId(photoId);
    setArrivedId(null);
    const photo = wall.photos.find((p) => p.id === photoId);
    if (!photo) return;
    if (view === "list" || !board) {
      document
        .getElementById(`polaroid-${photoId}`)
        ?.scrollIntoView({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" });
      return;
    }
    const geom = computePolaroidFrameSize(photo.naturalWidth, photo.naturalHeight);
    const rect = board.getBoundingClientRect();
    const { zoom: z } = viewRef.current;
    setPan(
      clampPan({
        x: rect.width / 2 - (photo.x + geom.cardWidth / 2) * z,
        y: rect.height / 2 - (photo.y + geom.cardHeight / 2) * z,
      })
    );
  };
  const focusPhotoRef = useRef(focusPhoto);
  focusPhotoRef.current = focusPhoto;

  // A photo that arrives while the wall is open is marked; your own is shown right away.
  useEffect(() => {
    if (wall.loading) {
      knownPhotosRef.current = null;
      return;
    }
    const known = knownPhotosRef.current;
    if (known) {
      const fresh = wall.photos.find((p) => !known.has(p.id));
      if (fresh) {
        setHighlightId(fresh.id);
        if (fresh.authorUserId === user.id) {
          window.setTimeout(() => focusPhotoRef.current(fresh.id), 0);
        } else {
          setArrivedId(fresh.id);
        }
      }
    }
    knownPhotosRef.current = new Set(wall.photos.map((p) => p.id));
  }, [wall.photos, wall.loading, user.id]);

  useEffect(() => {
    if (!highlightId) return;
    const id = window.setTimeout(() => setHighlightId(null), HIGHLIGHT_MS);
    return () => window.clearTimeout(id);
  }, [highlightId]);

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
      pinchRef.current = { distance: pinchDistance(), zoom: viewRef.current.zoom };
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
        const [a, b] = [...pointersRef.current.values()];
        zoomTo(
          pinch.zoom * (pinchDistance() / pinch.distance),
          a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : undefined
        );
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
      setPan(clampPan({ x: session.originX + dx, y: session.originY + dy }));
    } else if (session.photoId) {
      const photo = wall.photos.find((p) => p.id === session.photoId);
      const size = photo
        ? computePolaroidFrameSize(photo.naturalWidth, photo.naturalHeight)
        : { cardWidth: 0, cardHeight: 0 };
      const wantedX = Math.round(session.originX + dx / zoom);
      const wantedY = Math.round(session.originY + dy / zoom);
      session.x = Math.max(WALL_EDGE, Math.min(WALL_WIDTH - size.cardWidth - WALL_EDGE, wantedX));
      session.y = Math.max(WALL_EDGE, Math.min(WALL_HEIGHT - size.cardHeight - WALL_EDGE, wantedY));
      setAtEdge(session.x !== wantedX || session.y !== wantedY);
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
    setAtEdge(false);
  };

  const isHost = user.role === "host";
  const shownError = actionError ?? wall.error;

  const applyLayout = (kind: "scatter" | "grid") => {
    const layout =
      kind === "scatter" ? scatterPolaroids(wall.photos) : arrangeGridPolaroids(wall.photos);
    run(wall.arrange(layout, isHost));
  };
  // Rearranging for everybody is a big move; a private tidy-up needs no question.
  const requestLayout = (kind: "scatter" | "grid") =>
    isHost ? setPendingLayout(kind) : applyLayout(kind);

  return (
    <div
      ref={stageRef}
      className={`polaroid-wall-stage ${isFullscreen ? "polaroid-wall-stage--fullscreen" : ""}`}
    >
      <header className="polaroid-toolbar">
        <div className="polaroid-toolbar__head">
          <div className="polaroid-toolbar__title">
            <h1 className="party-h1">{t("photoWall.title")}</h1>
            <p className="party-muted">{t("photoWall.dragHint")}</p>
          </div>
          <div className="polaroid-toolbar__actions">
            <button
              type="button"
              className="party-btn party-btn--primary polaroid-toolbar__upload"
              aria-expanded={composerOpen}
              onClick={() => setComposerOpen((o) => !o)}
            >
              {t("photoWall.uploadAction")}
            </button>
            <div className="polaroid-view-switch" role="group" aria-label={t("photoWall.viewLabel")}>
              {(["list", "wall"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={`party-chip ${view === mode ? "party-chip--active" : ""}`}
                  aria-pressed={view === mode}
                  onClick={() => setView(mode)}
                >
                  {t(mode === "list" ? "photoWall.viewList" : "photoWall.viewWall")}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="party-chip polaroid-tools-toggle"
              aria-expanded={toolsOpen}
              aria-label={t("photoWall.moreActions")}
              onClick={() => setToolsOpen((open) => !open)}
            >
              <PartyIcon name="more" size={20} />
            </button>
          </div>
        </div>

        <div className={`polaroid-tools ${toolsOpen ? "" : "polaroid-tools--collapsed"}`}>
          {view === "wall" || isFullscreen ? (
            <button
              type="button"
              className="party-chip"
              onClick={() => void toggleFullscreen()}
            >
              {t(isFullscreen ? "photoWall.exitFullscreen" : "photoWall.enterFullscreen")}
            </button>
          ) : null}
          {view === "wall" ? (
            <>
              <button
                type="button"
                className="party-chip"
                title={t(isHost ? "photoWall.layoutShared" : "photoWall.layoutLocal")}
                onClick={() => requestLayout("scatter")}
              >
                {t("photoWall.scatterBtn")}
              </button>
              <button
                type="button"
                className="party-chip"
                title={t(isHost ? "photoWall.layoutShared" : "photoWall.layoutLocal")}
                onClick={() => requestLayout("grid")}
              >
                {t("photoWall.gridBtn")}
              </button>
            </>
          ) : null}
          <button type="button" className="party-chip" onClick={() => setExportOpen(true)}>
            {t("photoWall.exportAlbum")}
          </button>
        </div>

        {composerOpen ? (
          <PhotoComposer
            locale={locale}
            members={members}
            selfId={user.id}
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

      {arrivedId ? (
        <div className="polaroid-arrival" role="status">
          <span>📸 {t("photoWall.newArrival")}</span>
          <button
            type="button"
            className="party-btn party-btn--primary"
            onClick={() => focusPhoto(arrivedId)}
          >
            {t("photoWall.showNewArrival")}
          </button>
        </div>
      ) : null}

      {wall.photos.length === 0 ? (
        <section className="party-card polaroid-empty">
          <p className="party-muted" role="status">
            {t(wall.loading ? "common.loading" : "photoWall.empty")}
          </p>
        </section>
      ) : view === "list" ? (
        <div className="polaroid-feed">
          {wall.photos.map((photo) => (
            <PolaroidCard
              key={photo.id}
              locale={locale}
              user={user}
              photo={photo}
              flow
              highlight={highlightId === photo.id}
              flipped={Boolean(flippedIds[photo.id])}
              dragging={false}
              onFlip={() => setFlippedIds((prev) => ({ ...prev, [photo.id]: !prev[photo.id] }))}
              onReact={(reaction) => run(wall.react(photo.id, reaction))}
              onDelete={() => setPendingDelete(photo)}
            />
          ))}
        </div>
      ) : (
        <div
          ref={setBoard}
          className={`polaroid-board ${panningCanvas ? "polaroid-board--panning" : ""} ${
            atEdge ? "polaroid-board--at-edge" : ""
          }`}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          <div
            className="polaroid-canvas"
            style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
          >
            <div
              className="polaroid-bounds"
              style={{ width: WALL_WIDTH, height: WALL_HEIGHT }}
              aria-hidden="true"
            />
            {wall.photos.map((photo) => (
              <PolaroidCard
                key={photo.id}
                locale={locale}
                user={user}
                photo={photo}
                highlight={highlightId === photo.id}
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
          {atEdge ? (
            <p className="polaroid-edge-hint" role="status">
              {t("photoWall.atEdge")}
            </p>
          ) : null}
          {/* Presses here must not start a pan underneath. */}
          <div
            className="polaroid-zoom"
            role="group"
            aria-label={t("photoWall.zoomLabel")}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="party-chip"
              aria-label={t("photoWall.zoomOut")}
              onClick={() => zoomTo(viewRef.current.zoom - 0.15)}
            >
              −
            </button>
            <span className="party-badge party-mono">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              className="party-chip"
              aria-label={t("photoWall.zoomIn")}
              onClick={() => zoomTo(viewRef.current.zoom + 0.15)}
            >
              +
            </button>
            <button
              type="button"
              className="party-chip"
              aria-label={t("photoWall.resetView")}
              title={t("photoWall.resetView")}
              onClick={() => {
                setPan(HOME_PAN);
                setZoom(1);
              }}
            >
              <PartyIcon name="undo" />
            </button>
          </div>
        </div>
      )}

      <ConfirmModal
        open={pendingLayout !== null}
        title={t("photoWall.confirmLayoutTitle")}
        description={t("photoWall.confirmLayoutDesc")}
        confirmLabel={t(pendingLayout === "scatter" ? "photoWall.scatterBtn" : "photoWall.gridBtn")}
        cancelLabel={t("common.cancel")}
        tone="danger"
        onConfirm={() => {
          if (pendingLayout) applyLayout(pendingLayout);
          setPendingLayout(null);
        }}
        onCancel={() => setPendingLayout(null)}
      />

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
