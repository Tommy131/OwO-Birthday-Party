/**
 * Who gets which award. Deterministic and read from what the engines recorded; no model or chance
 * is involved. Everybody leaves with a title.
 */
import type {
  AwardTitle,
  DrawAwards,
  GameSeat,
  HeadlineAward,
} from "../../../../src/domain/gameViews.js";
import type { DrawChainState } from "./drawChain.js";
import { emptyStats, type DrawGuessState } from "./drawGuess.js";
import { votesPerEntry, type GalleryEntry, type GalleryVotes } from "./gallery.js";
import { ERASER_COLOR } from "../../../../src/domain/drawing.js";

type Metric =
  | "correct"
  | "votes"
  | "first"
  | "unsolved"
  | "solveRate"
  | "lastSecond"
  | "wrong"
  | "close"
  | "edits"
  | "strokes"
  | "colors"
  | "silent"
  | "derailed";

type Metrics = Partial<Record<Metric, number>>;

interface TitleRule {
  title: AwardTitle;
  metric: Metric;
  /** Smaller values do not deserve the title. */
  atLeast: number;
  /** The title goes to the lowest value instead of the highest. */
  lowest?: boolean;
}

/** In order of precedence: a player keeps the first title they earn. */
const TITLE_RULES: TitleRule[] = [
  { title: "mind_reader", metric: "correct", atLeast: 1 },
  { title: "louvre_calling", metric: "votes", atLeast: 1 },
  { title: "rumour_source", metric: "derailed", atLeast: 1 },
  { title: "fast_mouth", metric: "first", atLeast: 1 },
  { title: "abstract_pioneer", metric: "unsolved", atLeast: 1 },
  { title: "human_manual", metric: "solveRate", atLeast: 50 },
  { title: "buzzer_beater", metric: "lastSecond", atLeast: 1 },
  { title: "never_right", metric: "wrong", atLeast: 3 },
  { title: "so_close", metric: "close", atLeast: 1 },
  { title: "eraser_shareholder", metric: "edits", atLeast: 2 },
  { title: "paint_wholesaler", metric: "colors", atLeast: 3 },
  { title: "minimalist", metric: "strokes", atLeast: 1, lowest: true },
  { title: "golden_silence", metric: "silent", atLeast: 1 },
];

const FALLBACK_TITLES: AwardTitle[] = ["participation", "cake_guard", "hype_captain"];

export function assignTitles(
  players: readonly GameSeat[],
  metrics: Record<string, Metrics>
): DrawAwards["titles"] {
  const given = new Map<string, AwardTitle>();
  // A distinction most of the table shares is not worth announcing.
  const crowd = Math.max(2, Math.floor(players.length / 2));
  for (const rule of TITLE_RULES) {
    const scored = players.flatMap((p) => {
      const value = metrics[p.userId]?.[rule.metric];
      return value !== undefined && value >= rule.atLeast ? [{ userId: p.userId, value }] : [];
    });
    if (scored.length === 0) continue;
    const values = scored.map((s) => s.value);
    const best = rule.lowest ? Math.min(...values) : Math.max(...values);
    const winners = scored.filter((s) => s.value === best);
    if (winners.length > crowd) continue;
    for (const { userId } of winners) {
      if (!given.has(userId)) given.set(userId, rule.title);
    }
  }
  return players.map((p, index) => ({
    userId: p.userId,
    name: p.name,
    title: given.get(p.userId) ?? FALLBACK_TITLES[index % FALLBACK_TITLES.length]!,
  }));
}

function headline(
  id: HeadlineAward,
  players: readonly GameSeat[],
  values: Record<string, number>
): DrawAwards["headline"] {
  const best = Math.max(0, ...players.map((p) => values[p.userId] ?? 0));
  if (best === 0) return [];
  const winners = players.filter((p) => values[p.userId] === best);
  return [
    {
      id,
      userIds: winners.map((p) => p.userId),
      names: winners.map((p) => p.name),
      value: best,
    },
  ];
}

function votesByArtist(
  gallery: readonly GalleryEntry[],
  votes: GalleryVotes
): { received: Record<string, number>; bestEntryIds: string[] } {
  const counts = votesPerEntry(votes);
  const received: Record<string, number> = {};
  for (const entry of gallery) {
    received[entry.artistUserId] =
      (received[entry.artistUserId] ?? 0) + (counts.get(entry.id) ?? 0);
  }
  const top = Math.max(0, ...counts.values());
  return {
    received,
    bestEntryIds: gallery.filter((e) => top > 0 && counts.get(e.id) === top).map((e) => e.id),
  };
}

/** The prettiest-drawing award goes by the single best drawing, not by the sum of votes. */
function bestArt(
  players: readonly GameSeat[],
  gallery: readonly GalleryEntry[],
  votes: GalleryVotes,
  bestEntryIds: readonly string[]
): DrawAwards["headline"] {
  const counts = votesPerEntry(votes);
  const values: Record<string, number> = {};
  for (const entry of gallery) {
    if (bestEntryIds.includes(entry.id)) values[entry.artistUserId] = counts.get(entry.id)!;
  }
  return headline("best_art", players, values);
}

export function drawGuessAwards(state: DrawGuessState): DrawAwards {
  const { received, bestEntryIds } = votesByArtist(state.gallery, state.votes);
  const correct: Record<string, number> = {};
  const metrics: Record<string, Metrics> = {};
  for (const { userId } of state.players) {
    const s = state.stats[userId] ?? emptyStats();
    correct[userId] = s.correct;
    metrics[userId] = {
      correct: s.correct,
      votes: received[userId] ?? 0,
      first: s.first,
      unsolved: s.unsolvedDrawings,
      solveRate: s.drawnGuessers ? Math.round((100 * s.drawnSolved) / s.drawnGuessers) : 0,
      lastSecond: s.lastSecond,
      wrong: s.wrong,
      close: s.close,
      edits: s.edits,
      ...(s.strokes > 0 ? { strokes: s.strokes } : {}),
      colors: s.colors.length,
      silent: s.attempts === 0 ? 1 : 0,
    };
  }
  return {
    headline: [
      ...headline("champion", state.players, state.scores),
      ...headline("guess_king", state.players, correct),
      ...bestArt(state.players, state.gallery, state.votes, bestEntryIds),
    ],
    titles: assignTitles(state.players, metrics),
    correct,
    bestEntryIds,
  };
}

export function drawChainAwards(state: DrawChainState): DrawAwards {
  const { received, bestEntryIds } = votesByArtist(state.gallery, state.votes);
  const correct: Record<string, number> = {};
  const derailed: Record<string, number> = {};
  for (const book of state.books) {
    for (const entry of book.entries) {
      const verdict = state.verdicts[`${book.bookIndex}:${entry.step}`];
      if (verdict === undefined) continue;
      const tally = verdict ? correct : derailed;
      tally[entry.authorUserId] = (tally[entry.authorUserId] ?? 0) + 1;
    }
  }
  const metrics: Record<string, Metrics> = {};
  for (const { userId } of state.players) {
    const painted = state.gallery
      .filter((e) => e.artistUserId === userId)
      .flatMap((e) => e.strokes.filter((s) => s.color !== ERASER_COLOR));
    metrics[userId] = {
      correct: correct[userId] ?? 0,
      votes: received[userId] ?? 0,
      derailed: derailed[userId] ?? 0,
      ...(painted.length > 0 ? { strokes: painted.length } : {}),
      colors: new Set(painted.map((s) => s.color)).size,
    };
  }
  return {
    headline: [
      ...headline("guess_king", state.players, correct),
      ...bestArt(state.players, state.gallery, state.votes, bestEntryIds),
    ],
    titles: assignTitles(state.players, metrics),
    correct,
    bestEntryIds,
  };
}
