import { useCallback, useEffect, useMemo, useState } from "react";
import { DRAWING_VIRTUAL_HEIGHT, DRAWING_VIRTUAL_WIDTH, type ArtworkItem } from "@domain/drawing";
import type { GameKind } from "@domain/gameViews";
import type { SupportedLocale } from "@domain/types";
import { apiFetch, apiSend, type ApiErrorBody } from "@app/apiClient";
import type { RoomBus } from "@app/useLiveRoom";
import { errorText } from "@core/i18n/errorText";
import { defaultLocalizer } from "@core/i18n/localizer";
import {
  renderStrokesToPngBlob,
  renderStrokesToPngDataUrl,
} from "@modules/party-games/components/DrawingCanvas";
import { GAME_TITLE_KEYS } from "@modules/party-games/domain/gameText";

interface ArtworksPageProps {
  locale: SupportedLocale;
  roomCode: string;
  bus: RoomBus;
  onBackToGames: () => void;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function safeFileSegment(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 48) || "art";
}

export function ArtworksPage({ locale, roomCode, bus, onBackToGames }: ArtworksPageProps) {
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const [artworks, setArtworks] = useState<ArtworkItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [filterKind, setFilterKind] = useState<"all" | GameKind>("all");
  const [busyBatch, setBusyBatch] = useState(false);
  const [postingId, setPostingId] = useState<string | null>(null);
  const [postedIds, setPostedIds] = useState<Record<string, boolean>>({});
  const [actionNotice, setActionNotice] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await apiFetch<{ artworks: ArtworkItem[] }>(
      `/api/rooms/${encodeURIComponent(roomCode)}/artworks`
    );
    setLoading(false);
    if (res.ok) {
      setArtworks(res.data.artworks);
      setError(null);
    } else {
      setError(res.error);
    }
  }, [roomCode]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(
    () =>
      bus.subscribe((frame) => {
        if (frame.type === "artworks.updated") {
          void load();
        }
      }),
    [bus, load]
  );

  const availableKinds = useMemo(() => {
    const set = new Set<GameKind>();
    for (const item of artworks) set.add(item.gameKind);
    return [...set];
  }, [artworks]);

  const filtered = useMemo(
    () =>
      filterKind === "all" ? artworks : artworks.filter((item) => item.gameKind === filterKind),
    [artworks, filterKind]
  );

  const groupedByMatch = useMemo(() => {
    const groups = new Map<
      string,
      { gameId: string; gameKind: GameKind; latestAt: string; items: ArtworkItem[] }
    >();
    for (const item of filtered) {
      const existing = groups.get(item.gameId);
      if (existing) {
        existing.items.push(item);
        if (item.createdAt > existing.latestAt) existing.latestAt = item.createdAt;
      } else {
        groups.set(item.gameId, {
          gameId: item.gameId,
          gameKind: item.gameKind,
          latestAt: item.createdAt,
          items: [item],
        });
      }
    }
    return [...groups.values()]
      .sort((a, b) => b.latestAt.localeCompare(a.latestAt))
      .map((group) => ({
        ...group,
        items: [...group.items].sort(
          (a, b) => a.roundNumber - b.roundNumber || a.stepIndex - b.stepIndex
        ),
      }));
  }, [filtered]);

  const filenameFor = (item: ArtworkItem, ext: "png" | "svg") =>
    `${safeFileSegment(roomCode)}-${item.gameKind}-r${item.roundNumber}-${safeFileSegment(item.artistName)}.${ext}`;

  const handleDownloadPng = async (item: ArtworkItem) => {
    try {
      const blob = await renderStrokesToPngBlob(item.strokes);
      triggerBlobDownload(blob, filenameFor(item, "png"));
    } catch {
      setActionNotice({ kind: "error", text: t("common.errorGeneric") });
    }
  };

  const handleDownloadAllPng = async () => {
    if (filtered.length === 0) return;
    setBusyBatch(true);
    setActionNotice(null);
    try {
      for (const item of filtered) {
        const blob = await renderStrokesToPngBlob(item.strokes);
        triggerBlobDownload(blob, filenameFor(item, "png"));
        await new Promise((resolve) => window.setTimeout(resolve, 120));
      }
      setActionNotice({
        kind: "success",
        text: t("artworks.downloadedAllCount", { count: filtered.length }),
      });
    } catch {
      setActionNotice({ kind: "error", text: t("common.errorGeneric") });
    } finally {
      setBusyBatch(false);
    }
  };

  const handlePostToWall = async (item: ArtworkItem) => {
    setPostingId(item.id);
    setActionNotice(null);
    try {
      const imageBase64 = await renderStrokesToPngDataUrl(item.strokes);
      const caption = item.prompt
        ? defaultLocalizer.pick(item.prompt, locale)
        : (item.guessText ?? t(GAME_TITLE_KEYS[item.gameKind]));
      const wish = item.gameKind === "draw_chain"
        ? t("artworks.wallWishArtist", { artist: item.artistName })
        : item.solved && item.guessedByName
          ? t("artworks.wallWishSolved", {
              artist: item.artistName,
              guesser: item.guessedByName,
            })
          : t("artworks.wallWishArtist", { artist: item.artistName });
      const res = await apiSend(`/api/rooms/${encodeURIComponent(roomCode)}/photos`, "POST", {
        imageBase64,
        captionText: caption.slice(0, 120),
        wishOriginal: wish.slice(0, 500),
        naturalWidth: DRAWING_VIRTUAL_WIDTH,
        naturalHeight: DRAWING_VIRTUAL_HEIGHT,
        participantUserIds: [],
      });
      if (res.ok) {
        setPostedIds((prev) => ({ ...prev, [item.id]: true }));
        setActionNotice({ kind: "success", text: t("artworks.postedToWall") });
      } else {
        setActionNotice({ kind: "error", text: errorText(locale, res.error) });
      }
    } catch {
      setActionNotice({ kind: "error", text: t("common.errorGeneric") });
    } finally {
      setPostingId(null);
    }
  };

  const exportHtmlUrl = `/api/rooms/${encodeURIComponent(roomCode)}/artworks/export`;

  return (
    <div className="party-container">
      <section className="party-card party-card--highlight">
        <div className="party-row party-row--between">
          <div>
            <h1 className="party-h1">{t("artworks.title")}</h1>
            <p className="party-muted">{t("artworks.subtitle", { code: roomCode })}</p>
          </div>
          <div className="party-row">
            <a className="party-btn" href={exportHtmlUrl} download>
              {t("artworks.downloadHtmlBtn")}
            </a>
            <button
              type="button"
              className="party-btn party-btn--primary"
              disabled={busyBatch || filtered.length === 0}
              onClick={() => void handleDownloadAllPng()}
            >
              {t("artworks.downloadAllPngBtn")}
            </button>
          </div>
        </div>

        {availableKinds.length > 1 ? (
          <div className="party-row">
            <button
              type="button"
              className={`party-chip ${filterKind === "all" ? "party-chip--active" : ""}`}
              aria-pressed={filterKind === "all"}
              onClick={() => setFilterKind("all")}
            >
              {t("artworks.filterAll")}
            </button>
            {availableKinds.map((kind) => (
              <button
                key={kind}
                type="button"
                className={`party-chip ${filterKind === kind ? "party-chip--active" : ""}`}
                aria-pressed={filterKind === kind}
                onClick={() => setFilterKind(kind)}
              >
                {t(GAME_TITLE_KEYS[kind])}
              </button>
            ))}
          </div>
        ) : null}

        {actionNotice ? (
          <p
            className={`party-banner ${
              actionNotice.kind === "error" ? "party-banner--error" : "party-banner--success"
            }`}
            role="status"
          >
            {actionNotice.text}
          </p>
        ) : null}
      </section>

      {loading ? (
        <section className="party-card" aria-busy="true">
          <p role="status">{t("common.loading")}</p>
        </section>
      ) : error ? (
        <section className="party-card">
          <div className="party-banner party-banner--error party-row" role="alert">
            <span>{errorText(locale, error)}</span>
            <button type="button" className="party-chip" onClick={() => void load()}>
              {t("common.retry")}
            </button>
          </div>
        </section>
      ) : groupedByMatch.length === 0 ? (
        <section className="party-card">
          <p className="party-muted">{t("artworks.empty")}</p>
          <div className="party-row">
            <button type="button" className="party-btn party-btn--primary" onClick={onBackToGames}>
              {t("artworks.goToGamesBtn")}
            </button>
          </div>
        </section>
      ) : (
        groupedByMatch.map((group) => (
          <section key={group.gameId} className="party-card">
            <div className="party-row party-row--between">
              <h2 className="party-h2">
                {t(GAME_TITLE_KEYS[group.gameKind])} ·{" "}
                <span className="party-mono">#{group.gameId.slice(0, 6)}</span>
              </h2>
              <span className="party-badge party-mono">
                {t("artworks.countBadge", { count: group.items.length })}
              </span>
            </div>

            <div className="artworks-grid">
              {group.items.map((item) => (
                <article key={item.id} className="artworks-card">
                  <div className="artworks-card__frame">
                    <img
                      src={item.imageUrl}
                      alt={
                        item.prompt
                          ? defaultLocalizer.pick(item.prompt, locale)
                          : t("artworks.roundLabel", { round: item.roundNumber })
                      }
                      className="artworks-card__img"
                      loading="lazy"
                    />
                  </div>
                  <div className="party-row party-row--between">
                    <span className="party-badge party-mono">
                      {t("artworks.roundLabel", { round: item.roundNumber })}
                    </span>
                    <span className="party-muted">{item.artistName}</span>
                  </div>
                  {item.prompt ? (
                    <strong>{defaultLocalizer.pick(item.prompt, locale)}</strong>
                  ) : item.guessText ? (
                    <strong>{item.guessText}</strong>
                  ) : null}
                  {item.gameKind === "draw_chain" ? (
                    <p className="party-muted">
                      {item.guessedByName
                        ? t("artworks.chainFrom", { name: item.guessedByName })
                        : ""}
                    </p>
                  ) : item.gameKind === "co_draw" ? (
                    <p className="party-muted">{t("artworks.coDrawBadge")}</p>
                  ) : (
                    <p className="party-muted">
                      {item.solved && item.guessedByName
                        ? t("games.drawGuess.solvedBadge", { name: item.guessedByName })
                        : t("games.drawGuess.unsolvedBadge")}
                    </p>
                  )}
                  <div className="artworks-card__actions">
                    <button
                      type="button"
                      className="party-btn"
                      onClick={() => void handleDownloadPng(item)}
                    >
                      {t("artworks.downloadPngBtn")}
                    </button>
                    <a
                      className="party-btn"
                      href={`${item.imageUrl}?download=1`}
                      download={filenameFor(item, "svg")}
                    >
                      {t("artworks.downloadSvgBtn")}
                    </a>
                    <button
                      type="button"
                      className="party-btn party-btn--accent"
                      disabled={postingId === item.id || Boolean(postedIds[item.id])}
                      onClick={() => void handlePostToWall(item)}
                    >
                      {postedIds[item.id]
                        ? t("artworks.postedBtn")
                        : t("artworks.postToWallBtn")}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
