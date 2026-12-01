import { appError, err, ok, type Result } from "../../../framework/result.js";
import type { AuthUser } from "../../auth/domain/types.js";
import type { RealtimeHub } from "../../realtime/wsHub.js";
import type { SqliteRoomStore } from "../../rooms/infrastructure/sqliteRoomStore.js";
import {
  parseSpotifyInput,
  parseSpotifySessionLink,
  type SpotifyMetadataPort,
  type SpotifyQueueRecord,
  type SpotifySessionRecord,
} from "../domain/spotifyParser.js";
import type { SqliteSpotifyStore } from "../infrastructure/sqliteSpotifyStore.js";

export class SpotifyJukeboxService {
  constructor(
    private readonly spotifyStore: SqliteSpotifyStore,
    private readonly roomStore: SqliteRoomStore,
    private readonly metadataPort: SpotifyMetadataPort,
    private readonly realtimeHub: RealtimeHub
  ) {}

  private ensureRoom(user: AuthUser, roomCode: string) {
    const room = this.roomStore.findByCode(roomCode);
    if (!room) {
      return err(appError("NOT_FOUND", "rooms.notFound", "Room not found", 404));
    }
    this.roomStore.addMember(room.id, user.id);
    return ok(room);
  }

  listQueue(
    user: AuthUser,
    roomCode: string
  ): Result<{ queue: SpotifyQueueRecord[]; session: SpotifySessionRecord | null }> {
    const roomRes = this.ensureRoom(user, roomCode);
    if (!roomRes.ok) return roomRes;
    return ok({
      queue: this.spotifyStore.listByRoom(roomRes.data.id),
      session: this.spotifyStore.getSession(roomRes.data.id),
    });
  }

  async bindSession(
    user: AuthUser,
    roomCode: string,
    input: { url: string; label?: string | undefined }
  ): Promise<Result<{ session: SpotifySessionRecord }>> {
    const roomRes = this.ensureRoom(user, roomCode);
    if (!roomRes.ok) return roomRes;
    const room = roomRes.data;

    const parsed = parseSpotifySessionLink(input.url);
    if (!parsed.ok) {
      return err(appError("VALIDATION_ERROR", "spotify.invalidUrl", parsed.reason, 400));
    }

    let resolvedLabel = input.label?.trim() ?? "";
    if (!resolvedLabel && parsed.session.spotifyUri) {
      const meta = await this.metadataPort.resolve(parsed.session.sessionUrl.split("?")[0]!);
      if (meta.title) {
        resolvedLabel = meta.title;
      }
    }

    const session = this.spotifyStore.upsertSession(room.id, {
      sessionUrl: parsed.session.sessionUrl,
      sessionKind: parsed.session.sessionKind,
      spotifyUri: parsed.session.spotifyUri,
      label: resolvedLabel.slice(0, 120),
      updatedByName: user.displayName,
    });
    this.realtimeHub.broadcastPublic(room.code, {
      type: "spotify.session.updated",
      payload: { session },
    });
    return ok({ session });
  }

  clearSession(user: AuthUser, roomCode: string): Result<{ session: null }> {
    const roomRes = this.ensureRoom(user, roomCode);
    if (!roomRes.ok) return roomRes;
    const room = roomRes.data;
    this.spotifyStore.clearSession(room.id);
    this.realtimeHub.broadcastPublic(room.code, {
      type: "spotify.session.updated",
      payload: { session: null },
    });
    return ok({ session: null });
  }

  async enqueueTrack(
    user: AuthUser,
    roomCode: string,
    input: {
      url: string;
      title?: string | undefined;
      artist?: string | undefined;
      note?: string | undefined;
    }
  ): Promise<Result<{ item: SpotifyQueueRecord; queue: SpotifyQueueRecord[] }>> {
    const roomRes = this.ensureRoom(user, roomCode);
    if (!roomRes.ok) return roomRes;
    const room = roomRes.data;

    const parsed = parseSpotifyInput(input.url);
    if (!parsed.ok) {
      return err(appError("VALIDATION_ERROR", "spotify.invalidUrl", parsed.reason, 400));
    }

    const meta = await this.metadataPort.resolve(parsed.link.spotifyUrl);
    const title =
      input.title?.trim() ||
      meta.title ||
      `Spotify ${parsed.link.type === "track" ? "Track" : parsed.link.type === "album" ? "Album" : "Playlist"} (${parsed.link.id.slice(0, 6)})`;
    const artist = input.artist?.trim() || meta.artist || "Spotify";
    const note = input.note?.trim() ?? "";

    const item = this.spotifyStore.addItem({
      roomId: room.id,
      spotifyType: parsed.link.type,
      spotifyId: parsed.link.id,
      spotifyUrl: parsed.link.spotifyUrl,
      embedUrl: parsed.link.embedUrl,
      title: title.slice(0, 140),
      artist: artist.slice(0, 120),
      thumbnailUrl: meta.thumbnailUrl,
      note: note.slice(0, 160),
      addedByUserId: user.id,
      addedByName: user.displayName,
    });

    const queue = this.spotifyStore.listByRoom(room.id);
    this.realtimeHub.broadcastPublic(room.code, {
      type: "spotify.queue.updated",
      payload: { queue },
    });
    return ok({ item, queue });
  }

  toggleVote(
    user: AuthUser,
    roomCode: string,
    itemId: string
  ): Result<{ queue: SpotifyQueueRecord[] }> {
    const roomRes = this.ensureRoom(user, roomCode);
    if (!roomRes.ok) return roomRes;
    const room = roomRes.data;

    const existing = this.spotifyStore.findById(itemId);
    if (!existing || existing.roomId !== room.id) {
      return err(appError("NOT_FOUND", "common.notFound", "Queue item not found", 404));
    }

    this.spotifyStore.toggleVote(itemId, user.id);
    const queue = this.spotifyStore.listByRoom(room.id);
    this.realtimeHub.broadcastPublic(room.code, {
      type: "spotify.queue.updated",
      payload: { queue },
    });
    return ok({ queue });
  }

  removeTrack(
    user: AuthUser,
    roomCode: string,
    itemId: string
  ): Result<{ queue: SpotifyQueueRecord[] }> {
    const roomRes = this.ensureRoom(user, roomCode);
    if (!roomRes.ok) return roomRes;
    const room = roomRes.data;

    const existing = this.spotifyStore.findById(itemId);
    if (!existing || existing.roomId !== room.id) {
      return err(appError("NOT_FOUND", "common.notFound", "Queue item not found", 404));
    }

    if (user.role !== "host" && existing.addedByUserId !== user.id) {
      return err(
        appError("FORBIDDEN", "auth.hostRequired", "Only the host or requester can remove this song", 403)
      );
    }

    this.spotifyStore.deleteItem(itemId);
    const queue = this.spotifyStore.listByRoom(room.id);
    this.realtimeHub.broadcastPublic(room.code, {
      type: "spotify.queue.updated",
      payload: { queue },
    });
    return ok({ queue });
  }
}
