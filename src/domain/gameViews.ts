/**
 * Per-viewer projections of a party game, shared by the server (producer) and the client
 * (consumer). A view only ever carries what its viewer is allowed to know.
 */
import type { DrawingStroke } from "./drawing.js";
import type {
  GameControlPolicy,
  LocalizedTextMap,
  MissionCardItem,
  SupportedLocale,
} from "./types.js";

export const GAME_KINDS = [
  "werewolf",
  "undercover",
  "draw_guess",
  "draw_chain",
  "co_draw",
  "missions",
  "trivia",
] as const;
export type GameKind = (typeof GAME_KINDS)[number];
export type GameStage = "lobby" | "playing" | "finished";
/** Missions run beside the board games, so a room holds one match per slot. */
export type GameSlot = "main" | "side";

export function slotFor(kind: GameKind): GameSlot {
  return kind === "missions" ? "side" : "main";
}

export type WerewolfRole = "werewolf" | "seer" | "witch" | "guard" | "hunter" | "villager";
export type WerewolfPhase =
  | "role_reveal"
  | "night_guard"
  | "night_wolf"
  | "night_seer"
  | "night_witch"
  | "hunter_shot"
  | "day_discuss"
  | "day_vote"
  | "game_over";
export type UndercoverRole = "civilian" | "undercover";
export type UndercoverPhase = "peek" | "clue" | "vote" | "game_over";
export type DrawGuessPhase =
  | "choosing"
  | "drawing"
  | "round_reveal"
  | "gallery_vote"
  | "game_over";
export type DrawChainPhase =
  | "write_prompt"
  | "draw_step"
  | "guess_step"
  | "reveal"
  | "gallery_vote"
  | "game_over";
export type CoDrawPhase = "creating" | "game_over";

/** A speaker may not end their turn before this much of it has passed. */
export const MIN_SPEECH_SECONDS = 10;
export const DEFAULT_SPEECH_SECONDS = 60;
/** What the host may set before the game starts. */
export const SPEECH_SECONDS_RANGE = { min: 15, max: 300 } as const;

export interface GameOptions {
  /** How long each player speaks, in seconds. */
  speechSeconds: number;
}

export type GameAction =
  | { type: "guard_protect"; targetUserId: string | null }
  | { type: "wolf_vote"; targetUserId: string }
  | { type: "seer_check"; targetUserId: string }
  | { type: "witch_act"; save: boolean; poisonTargetUserId: string | null }
  | { type: "hunter_shoot"; targetUserId: string | null }
  | { type: "ready" }
  | { type: "end_speech"; text?: string | undefined }
  | { type: "day_vote"; targetUserId: string | null }
  | { type: "peek_done" }
  | { type: "clue"; text: string }
  | { type: "vote"; targetUserId: string }
  /** @deprecated Only accepted for goals of snapshots written by older releases. */
  | { type: "mission_submit"; missionId: string }
  | { type: "mission_text"; missionId: string; text: string }
  | { type: "mission_ready"; missionId: string; ready: boolean }
  | { type: "trivia_answer"; optionIndex: number }
  | { type: "draw_guess_submit"; text: string }
  | { type: "draw_chain_submit_text"; text: string }
  | { type: "draw_chain_submit_drawing"; strokes: DrawingStroke[] }
  | { type: "draw_guess_choose"; index: number }
  | { type: "draw_chain_judge"; matched: boolean }
  | { type: "gallery_vote"; entryId: string };

export type GameActionType = GameAction["type"];

export interface PlayerLimits {
  min: number;
  max: number;
}

export interface GameSeat {
  userId: string;
  name: string;
  seat: number;
}

export interface VoteTallyEntry {
  targetUserId: string | null;
  voterIds: string[];
}

export interface VoteResult {
  tally: VoteTallyEntry[];
  eliminatedUserId: string | null;
  /** A tie that leads to one revote, or (second time) to nobody leaving. */
  tie: boolean;
}

export interface GameLogEntry {
  id: string;
  round: number;
  /** Suffix of the `games.log.*` locale key. */
  key: string;
  names: string[];
}

export interface WerewolfPlayerView extends GameSeat {
  alive: boolean;
  /** `null` while this viewer may not know it. */
  role: WerewolfRole | null;
}

export interface WerewolfPrompt {
  action:
    | "guard_protect"
    | "wolf_vote"
    | "seer_check"
    | "witch_act"
    | "hunter_shoot"
    | "ready"
    | "end_speech"
    | "day_vote";
  targetUserIds: string[];
  /** The viewer already acted in this phase (votes may still be changed). */
  submitted: boolean;
  selectedUserId: string | null;
}

/** Something only its owner may read: a night result, or who the other wolves are. */
export interface WerewolfNote {
  id: string;
  round: number;
  /** Suffix of the `games.note.*` locale key. */
  key: string;
  names: string[];
  /** Only set in the referee view. */
  ownerName?: string;
}

export interface WerewolfView {
  kind: "werewolf";
  phase: WerewolfPhase;
  round: number;
  voteRound: number;
  roleCounts: Partial<Record<WerewolfRole, number>>;
  players: WerewolfPlayerView[];
  myRole: WerewolfRole | null;
  prompt: WerewolfPrompt | null;
  wolves: { teammateIds: string[]; votes: Record<string, string>; disagree: boolean } | null;
  /** Every seated player has this list, so owning one reveals nothing; `null` for onlookers. */
  myNotes: WerewolfNote[] | null;
  witch: { victimUserId: string | null; canSave: boolean; canPoison: boolean } | null;
  /** Who speaks in which order during the day; `null` outside the discussion. */
  speech: {
    order: string[];
    currentUserId: string | null;
    turnStartedAt: string | null;
    /** How long into a turn the speaker may end it. */
    minSeconds: number;
  } | null;
  /** Day and role-confirmation progress only; night progress would reveal who is alive. */
  voteProgress: { submitted: number; total: number } | null;
  voteCandidateIds: string[] | null;
  lastVote: VoteResult | null;
  hunterUserId: string | null;
  speeches?: Array<{ round: number; userId: string; name: string; text: string }>;
  log: GameLogEntry[];
  winner: "good" | "werewolf" | null;
}

export interface UndercoverPlayerView extends GameSeat {
  alive: boolean;
  role: UndercoverRole | null;
  word: LocalizedTextMap | null;
  seen: boolean;
  clues: Array<{ round: number; text: string }>;
}

export interface UndercoverPairReveal {
  civilian: LocalizedTextMap;
  undercover: LocalizedTextMap;
  why: LocalizedTextMap | null;
  origin: LocalizedTextMap | null;
  sourceUrl: string | null;
}

export interface UndercoverView {
  kind: "undercover";
  phase: UndercoverPhase;
  round: number;
  voteRound: number;
  undercoverCount: number;
  players: UndercoverPlayerView[];
  myWord: LocalizedTextMap | null;
  currentSpeakerId: string | null;
  /** When the current speaker's turn began (ISO), for the minimum speaking time. */
  turnStartedAt: string | null;
  minSpeechSeconds: number;
  prompt: {
    action: "peek_done" | "clue" | "vote";
    targetUserIds: string[];
    submitted: boolean;
    selectedUserId: string | null;
  } | null;
  voteProgress: { submitted: number; total: number } | null;
  voteCandidateIds: string[] | null;
  lastVote: VoteResult | null;
  lastEliminated: { userId: string; role: UndercoverRole } | null;
  pairReveal: UndercoverPairReveal | null;
  log: GameLogEntry[];
  winner: UndercoverRole | null;
}

export interface LeaderboardEntry {
  userId: string;
  name: string;
  score: number;
}

export interface MissionsView {
  kind: "missions";
  phase: "active" | "game_over";
  missions: MissionCardItem[];
  /** Goals this viewer has already contributed to (photo coverage, a text, a ready flag). */
  mySubmittedIds: string[];
  completedIds: string[];
  canSubmit: boolean;
  /** Seated players, so boards can name who is still missing. */
  players: Array<{ userId: string; name: string }>;
  progress: Record<string, { submitted: number; total: number }>;
  /** Evidence per goal. Everything here is meant to be public (shown on the TV too). */
  goals: Record<string, MissionGoalView>;
  leaderboard: LeaderboardEntry[];
}

export interface MissionGoalView {
  /** Players the server counts as done for this goal (photo coverage, text sent, ready). */
  covered: string[];
  /** Submitted words or wishes in submission order. */
  texts: Array<{ userId: string; name: string; text: string }>;
  /** Epoch ms at which the synchronized countdown ends; `null` while nobody started it. */
  countdownEndsAt: number | null;
}

export interface TriviaView {
  kind: "trivia";
  phase: "question" | "reveal" | "game_over";
  questionNumber: number;
  questionCount: number;
  question: {
    id: string;
    question: LocalizedTextMap;
    options: Record<SupportedLocale, string[]>;
  } | null;
  /** Only present once the question has been revealed. */
  reveal: { correctIndex: number; funFact: LocalizedTextMap; optionCounts: number[] } | null;
  myAnswer: number | null;
  canAnswer: boolean;
  answerProgress: { submitted: number; total: number };
  leaderboard: LeaderboardEntry[];
}

export interface DrawGuessGuessEntry {
  id: string;
  userId: string;
  name: string;
  /** `null` for somebody else's correct guess while the word is still secret. */
  text: string | null;
  correct: boolean;
  /** Only ever set on the viewer's own guesses. */
  close: boolean;
  createdAt: string;
}

export interface DrawGuessSolver {
  userId: string;
  name: string;
  points: number;
}

export interface DrawGuessRoundSummary {
  round: number;
  drawerUserId: string;
  drawerName: string;
  word: LocalizedTextMap;
  /** In the order they solved it. */
  solvers: DrawGuessSolver[];
  drawerPoints: number;
}

export interface GalleryEntryView {
  id: string;
  prompt: LocalizedTextMap | null;
  promptText: string | null;
  strokes: DrawingStroke[];
  /** The viewer's own drawing, which they cannot vote for. */
  isMine: boolean;
  /** Names and votes are only told once the match is over. */
  artistName: string | null;
  votes: number | null;
}

export interface GalleryVoteView {
  entries: GalleryEntryView[];
  myVoteId: string | null;
  canVote: boolean;
  progress: { submitted: number; total: number };
}

export type HeadlineAward = "champion" | "guess_king" | "best_art";

/** Suffix of the `games.awards.title.*` and `games.awards.note.*` locale keys. */
export type AwardTitle =
  | "mind_reader"
  | "louvre_calling"
  | "rumour_source"
  | "fast_mouth"
  | "abstract_pioneer"
  | "human_manual"
  | "buzzer_beater"
  | "never_right"
  | "so_close"
  | "eraser_shareholder"
  | "paint_wholesaler"
  | "minimalist"
  | "golden_silence"
  | "participation"
  | "cake_guard"
  | "hype_captain";

export interface DrawAwards {
  /** Ties share an award. */
  headline: Array<{ id: HeadlineAward; userIds: string[]; names: string[]; value: number }>;
  /** Exactly one per player. */
  titles: Array<{ userId: string; name: string; title: AwardTitle }>;
  /** Correct guesses per player. */
  correct: Record<string, number>;
  bestEntryIds: string[];
}

export interface DrawGuessView {
  kind: "draw_guess";
  phase: DrawGuessPhase;
  round: number;
  totalRounds: number;
  drawerUserId: string;
  drawerName: string;
  /** `null` while the drawer is still choosing. */
  category: LocalizedTextMap | null;
  /** The words on offer; only the drawer receives them. */
  wordChoices: LocalizedTextMap[] | null;
  /** The secret word with every letter blanked. */
  wordShape: LocalizedTextMap | null;
  /** Only populated for the active drawer, solvers, godView, or once revealed. */
  secretWord: LocalizedTextMap | null;
  /** Revealed word during round_reveal (null while it is secret). */
  revealedWord: LocalizedTextMap | null;
  strokes: DrawingStroke[];
  guesses: DrawGuessGuessEntry[];
  solvers: DrawGuessSolver[];
  scores: Record<string, number>;
  canDraw: boolean;
  canGuess: boolean;
  history: DrawGuessRoundSummary[];
  players: GameSeat[];
  /** From the vote on. */
  gallery: GalleryVoteView | null;
  /** Only once the match is over. */
  awards: DrawAwards | null;
}

export interface DrawChainTextEntry {
  kind: "text";
  step: number;
  authorUserId: string;
  authorName: string;
  text: string;
  /** The sentence in every language: a translation, or a stand-in the game wrote itself. */
  localized?: LocalizedTextMap | undefined;
  /** `localized` was machine-translated from `text`, which is worth showing too. */
  translated?: boolean | undefined;
}

export interface DrawChainDrawingEntry {
  kind: "drawing";
  step: number;
  authorUserId: string;
  authorName: string;
  strokes: DrawingStroke[];
}

export type DrawChainEntry = DrawChainTextEntry | DrawChainDrawingEntry;

export interface DrawChainBookView {
  bookIndex: number;
  ownerUserId: string;
  ownerName: string;
  entries: DrawChainEntry[];
}

export interface DrawChainAssignmentView {
  bookIndex: number;
  previousText: string | null;
  previousLocalized: LocalizedTextMap | null;
  previousTranslated: boolean;
  previousStrokes: DrawingStroke[] | null;
  submitted: boolean;
  myText: string | null;
  myStrokes: DrawingStroke[];
}

export interface DrawChainView {
  kind: "draw_chain";
  phase: DrawChainPhase;
  stepNumber: number;
  totalSteps: number;
  progress: { submitted: number; total: number };
  myAssignment: DrawChainAssignmentView | null;
  revealBookIndex: number;
  totalBooks: number;
  /** Earlier books in full; the current one up to the page being shown. */
  revealedBooks: DrawChainBookView[];
  /** The page of the current book being shown. */
  revealEntryIndex: number;
  /** `bookIndex:step` → the majority's answer; absent for a tie. */
  verdicts: Record<string, boolean>;
  /** `bookIndex:step` → how the closed votes went. */
  tallies: Record<string, { yes: number; no: number }>;
  /** Set while the page on show is a guess. */
  judging: {
    key: string;
    open: boolean;
    canVote: boolean;
    /** The viewer wrote this guess, so others judge it. */
    isMine: boolean;
    myVote: boolean | null;
    progress: { submitted: number; total: number };
  } | null;
  gallery: GalleryVoteView | null;
  awards: DrawAwards | null;
  players: GameSeat[];
}

export interface CoDrawView {
  kind: "co_draw";
  phase: CoDrawPhase;
  theme: {
    id: string;
    title: LocalizedTextMap;
    detail: LocalizedTextMap;
  };
  strokes: DrawingStroke[];
  contributorIds: string[];
  canDraw: boolean;
  players: GameSeat[];
}

export type GamePlayView =
  | WerewolfView
  | UndercoverView
  | DrawGuessView
  | DrawChainView
  | CoDrawView
  | MissionsView
  | TriviaView;

export interface GameView {
  gameId: string;
  kind: GameKind;
  stage: GameStage;
  createdByUserId?: string | null | undefined;
  /** Actions and forced advances must quote it; a stale number is rejected. */
  seq: number;
  options: GameOptions;
  seats: GameSeat[];
  limits: PlayerLimits;
  seated: boolean;
  godView: boolean;
  canUseGodView?: boolean;
  startedAt: string | null;
  /** Countdown shown to everyone, if the current phase has one. */
  timerEndsAt: string | null;
  play: GamePlayView | null;
  reports: Partial<Record<SupportedLocale, string>>;
}

export interface GameCatalogEntry {
  kind: GameKind;
  limits: PlayerLimits;
}

export interface GameEnvelope {
  /** All open/active/finished games in this room. */
  games: GameView[];
  /** Primary board game or quiz for the viewer (backward-compatible projection). */
  game: GameView | null;
  /** The mission board, running alongside. */
  side: GameView | null;
  catalog: GameCatalogEntry[];
  controlPolicy: GameControlPolicy;
  canControl: boolean;
  canUseGodView: boolean;
}
