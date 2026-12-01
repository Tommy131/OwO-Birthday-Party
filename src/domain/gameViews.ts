/**
 * Per-viewer projections of a party game, shared by the server (producer) and the client
 * (consumer). A view only ever carries what its viewer is allowed to know.
 */
import type {
  GameControlPolicy,
  LocalizedTextMap,
  MissionCardItem,
  SupportedLocale,
} from "./types.js";

export const GAME_KINDS = ["werewolf", "undercover", "missions", "trivia"] as const;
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
  | { type: "end_speech" }
  | { type: "day_vote"; targetUserId: string | null }
  | { type: "peek_done" }
  | { type: "clue"; text: string }
  | { type: "vote"; targetUserId: string }
  | { type: "mission_submit"; missionId: string }
  /** @deprecated Legacy catalog compatibility. Team missions never accept this action. */
  | { type: "mission_toggle"; missionId: string }
  | { type: "trivia_answer"; optionIndex: number };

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
  mySubmittedIds: string[];
  /** @deprecated Compatibility field for old catalog snapshots. */
  myClaimedIds: string[];
  completedIds: string[];
  canSubmit: boolean;
  progress: Record<string, { submitted: number; total: number }>;
  leaderboard: LeaderboardEntry[];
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

export type GamePlayView = WerewolfView | UndercoverView | MissionsView | TriviaView;

export interface GameView {
  gameId: string;
  kind: GameKind;
  stage: GameStage;
  /** Actions and forced advances must quote it; a stale number is rejected. */
  seq: number;
  options: GameOptions;
  seats: GameSeat[];
  limits: PlayerLimits;
  seated: boolean;
  godView: boolean;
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
  /** The board game or quiz. */
  game: GameView | null;
  /** The mission board, running alongside. */
  side: GameView | null;
  catalog: GameCatalogEntry[];
  controlPolicy: GameControlPolicy;
  canControl: boolean;
  canUseGodView: boolean;
}
