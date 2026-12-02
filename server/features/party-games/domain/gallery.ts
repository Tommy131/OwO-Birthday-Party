/** The "which drawing is the prettiest" vote shared by the drawing games. Zero IO. */
import type { DrawingStroke } from "../../../../src/domain/drawing.js";
import type { GameSeat } from "../../../../src/domain/gameViews.js";
import type { LocalizedTextMap } from "../../../../src/domain/types.js";
import { accept, reject, type EngineResult } from "./common.js";

export const GALLERY_VOTE_MS = 60_000;

export interface GalleryEntry {
  id: string;
  artistUserId: string;
  artistName: string;
  /** What was to be drawn: a catalog word, or a sentence another player wrote. */
  prompt: LocalizedTextMap | null;
  promptText: string | null;
  strokes: DrawingStroke[];
}

/** voterId → entryId. */
export type GalleryVotes = Record<string, string>;

/** Players with at least one drawing by somebody else to choose from. */
export function galleryVoters(
  entries: readonly GalleryEntry[],
  players: readonly GameSeat[]
): string[] {
  return players
    .filter((p) => entries.some((e) => e.artistUserId !== p.userId))
    .map((p) => p.userId);
}

/** One vote each, never for oneself; it may be changed while the vote is open. */
export function castGalleryVote(
  entries: readonly GalleryEntry[],
  votes: GalleryVotes,
  players: readonly GameSeat[],
  voterId: string,
  entryId: string
): EngineResult<GalleryVotes> {
  if (!players.some((p) => p.userId === voterId)) return reject("notPlayer");
  const entry = entries.find((e) => e.id === entryId);
  if (!entry || entry.artistUserId === voterId) return reject("invalidTarget");
  return accept({ ...votes, [voterId]: entryId });
}

export function everyoneVoted(
  entries: readonly GalleryEntry[],
  votes: GalleryVotes,
  players: readonly GameSeat[]
): boolean {
  return galleryVoters(entries, players).every((id) => votes[id] !== undefined);
}

export function votesPerEntry(votes: GalleryVotes): Map<string, number> {
  const counts = new Map<string, number>();
  for (const entryId of Object.values(votes)) {
    counts.set(entryId, (counts.get(entryId) ?? 0) + 1);
  }
  return counts;
}
