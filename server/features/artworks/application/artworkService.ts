import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  DRAWING_VIRTUAL_HEIGHT,
  DRAWING_VIRTUAL_WIDTH,
  renderStrokesToSvg,
  type ArtworkItem,
} from "../../../../src/domain/drawing.js";
import type { AppConfig } from "../../../framework/config.js";
import type { Logger } from "../../../framework/logger.js";
import { appError, err, ok, type Result } from "../../../framework/result.js";
import type { AuthUser } from "../../auth/domain/types.js";
import type { ArtworkArchiveInput } from "../../party-games/application/partyGameService.js";
import type { RealtimeHub } from "../../realtime/wsHub.js";
import { resolveRoomAccess } from "../../rooms/application/roomAccess.js";
import type { SqliteRoomStore } from "../../rooms/infrastructure/sqliteRoomStore.js";
import {
  toArtworkView,
  type SqliteArtworkStore,
  type StoredArtworkRecord,
} from "../infrastructure/sqliteArtworkStore.js";

const SAFE_SEGMENT_RE = /^[A-Za-z0-9_-]{1,80}$/;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeSegment(raw: string, fallback: string): string {
  const cleaned = raw.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 64);
  return SAFE_SEGMENT_RE.test(cleaned) ? cleaned : fallback;
}

export class ArtworkService {
  constructor(
    private readonly config: AppConfig,
    private readonly store: SqliteArtworkStore,
    private readonly roomStore: SqliteRoomStore,
    private readonly realtimeHub: RealtimeHub,
    private readonly logger: Logger
  ) {}

  private artworksRootDir(): string {
    return path.resolve(this.config.mediaUploadDir, "artworks");
  }

  private resolveSafePath(relPath: string): string | null {
    const root = this.artworksRootDir();
    const resolved = path.resolve(root, relPath);
    if (!resolved.startsWith(root + path.sep)) {
      return null;
    }
    return resolved;
  }

  saveFromGame(input: ArtworkArchiveInput): void {
    const id = randomUUID();
    const safeRoomDir = sanitizeSegment(input.roomId, "room");
    const safeGameId = sanitizeSegment(input.gameId, "game");
    const relPath = path.join(
      safeRoomDir,
      `game-${safeGameId}-r${input.roundNumber}-s${input.stepIndex}-${id}.svg`
    );
    const fullPath = this.resolveSafePath(relPath);
    const createdAt = new Date().toISOString();

    const record: StoredArtworkRecord = {
      id,
      roomId: input.roomId,
      roomCode: input.roomCode,
      gameId: input.gameId,
      gameKind: input.gameKind,
      roundNumber: input.roundNumber,
      stepIndex: input.stepIndex,
      artistUserId: input.artistUserId,
      artistName: input.artistName,
      prompt: input.prompt,
      guessText: input.guessText,
      guessedByName: input.guessedByName,
      solved: input.solved,
      strokes: input.strokes,
      width: DRAWING_VIRTUAL_WIDTH,
      height: DRAWING_VIRTUAL_HEIGHT,
      fileRelPath: relPath,
      createdAt,
    };

    const inserted = this.store.saveArtwork(record);
    if (!inserted) {
      return;
    }

    if (fullPath) {
      try {
        fs.mkdirSync(path.dirname(fullPath), { recursive: true });
        fs.writeFileSync(
          fullPath,
          renderStrokesToSvg(record.strokes, record.width, record.height),
          "utf8"
        );
      } catch (error) {
        this.logger.warn("Failed to write artwork SVG to disk", {
          roomId: input.roomId,
          artworkId: id,
          reason: error instanceof Error ? error.message : String(error),
        });
      }
    }

    this.realtimeHub.broadcastPublic(input.roomCode, {
      type: "artworks.updated",
      payload: {
        roomCode: input.roomCode,
        artworkId: id,
        gameId: input.gameId,
        roundNumber: input.roundNumber,
      },
    });
  }

  listArtworks(user: AuthUser, roomCode: string): Result<ArtworkItem[]> {
    const room = resolveRoomAccess(this.roomStore, user, roomCode, "read");
    if (!room.ok) return room;
    return ok(this.store.listByRoom(room.data.id).map(toArtworkView));
  }

  getArtworkSvg(
    user: AuthUser,
    roomCode: string,
    artworkId: string
  ): Result<{ svg: string; filename: string }> {
    const room = resolveRoomAccess(this.roomStore, user, roomCode, "read");
    if (!room.ok) return room;
    const record = this.store.getById(room.data.id, artworkId);
    if (!record) {
      return err(appError("NOT_FOUND", "artworks.notFound", "Artwork not found", 404));
    }

    let svg: string | null = null;
    const fullPath = this.resolveSafePath(record.fileRelPath);
    if (fullPath && fs.existsSync(fullPath)) {
      try {
        svg = fs.readFileSync(fullPath, "utf8");
      } catch {
        svg = null;
      }
    }
    if (!svg) {
      svg = renderStrokesToSvg(record.strokes, record.width, record.height);
    }

    const safeArtist = sanitizeSegment(record.artistName, "artist");
    const filename = `${room.data.code}-${record.gameKind}-r${record.roundNumber}-${safeArtist}.svg`;
    return ok({ svg, filename });
  }

  buildOfflineGalleryHtml(user: AuthUser, roomCode: string): Result<{ html: string; filename: string }> {
    const room = resolveRoomAccess(this.roomStore, user, roomCode, "read");
    if (!room.ok) return room;
    const records = this.store.listByRoom(room.data.id);

    const byGame = new Map<string, StoredArtworkRecord[]>();
    for (const rec of records) {
      const list = byGame.get(rec.gameId);
      if (list) list.push(rec);
      else byGame.set(rec.gameId, [rec]);
    }

    const sectionsHtml = [...byGame.entries()]
      .map(([gameId, items]) => {
        const sorted = [...items].sort(
          (a, b) => a.roundNumber - b.roundNumber || a.stepIndex - b.stepIndex
        );
        const cards = sorted
          .map((item) => {
            const svg = renderStrokesToSvg(item.strokes, item.width, item.height);
            const wordText = item.prompt
              ? `${item.prompt.en} / ${item.prompt["zh-CN"]} / ${item.prompt.de} / ${item.prompt.id}`
              : "";
            const statusText = item.solved
              ? `Solved by ${item.guessedByName ?? "team"}${item.guessText ? ` (${item.guessText})` : ""}`
              : "Time up";
            return `
              <article class="card">
                <div class="canvas">${svg}</div>
                <div class="meta">
                  <div class="badge">Round ${item.roundNumber} · ${escapeHtml(item.artistName)}</div>
                  ${wordText ? `<h3>${escapeHtml(wordText)}</h3>` : ""}
                  <p>${escapeHtml(statusText)}</p>
                </div>
              </article>
            `;
          })
          .join("");
        return `
          <section class="match">
            <h2>Match ${escapeHtml(gameId.slice(0, 8))} · ${escapeHtml(sorted[0]?.gameKind ?? "draw_guess")}</h2>
            <div class="grid">${cards}</div>
          </section>
        `;
      })
      .join("");

    const safeRoomName = escapeHtml(room.data.name || room.data.code);
    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>OwO Birthday Party Artworks · ${safeRoomName}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 24px; background: #fff9f4; color: #2b1a22; }
    header { max-width: 1120px; margin: 0 auto 24px; }
    .match { max-width: 1120px; margin: 0 auto 32px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 16px; }
    .card { background: #ffffff; border: 1px solid #eedbe2; border-radius: 14px; overflow: hidden; box-shadow: 0 6px 20px rgba(194,24,91,0.08); }
    .canvas svg { display: block; width: 100%; height: auto; background: #fffdf9; }
    .meta { padding: 12px 14px; }
    .badge { font-size: 12px; font-weight: 700; color: #c2185b; margin-bottom: 4px; }
    h3 { margin: 4px 0; font-size: 16px; }
    p { margin: 4px 0 0; font-size: 13px; color: #6d5160; }
  </style>
</head>
<body>
  <header>
    <h1>🎨 ${safeRoomName} (${escapeHtml(room.data.code)})</h1>
    <p>${records.length} saved artwork(s)</p>
  </header>
  ${sectionsHtml || "<p>No artworks saved yet.</p>"}
</body>
</html>`;

    return ok({
      html,
      filename: `owo-artworks-${sanitizeSegment(room.data.code, "room")}.html`,
    });
  }
}
