/**
 * Whitelist projections: every field a viewer receives is copied explicitly, so new engine
 * state stays private until somebody decides otherwise.
 */
import type {
  CoDrawView,
  DrawChainAssignmentView,
  DrawChainView,
  DrawGuessView,
  GalleryVoteView,
  GameView,
  MissionsView,
  TriviaView,
  UndercoverView,
  WerewolfPrompt,
  WerewolfView,
} from "../../../../src/domain/gameViews.js";
import { drawChainAwards, drawGuessAwards } from "./awards.js";
import { coDrawContributors, type CoDrawState } from "./coDraw.js";
import { bookIndexForPlayer, judgesOf, pageToJudge, type DrawChainState } from "./drawChain.js";
import { galleryVoters, votesPerEntry, type GalleryEntry, type GalleryVotes } from "./gallery.js";
import { maskWord } from "./guessText.js";
import { currentDrawerId, type DrawGuessState } from "./drawGuess.js";
import {
  missionDoneBy,
  missionsLeaderboard,
  missionProgress,
  withDefaults,
  triviaLeaderboard,
  type MissionsState,
  type TriviaState,
} from "./casual.js";
import { playerLimits, type GameContent, type GameSession } from "./session.js";
import { currentSpeakerId, undercoverCountFor, type UndercoverState } from "./undercover.js";
import { actorsFor, canWitchSave, unanimousTarget, type WerewolfState } from "./werewolf.js";

export interface Viewer {
  /** `null` renders the audience view used by the TV stage. */
  userId: string | null;
  /** Referee view; the caller guarantees the viewer is an unseated host. */
  godView: boolean;
  /** Whether this viewer may toggle referee view for this specific match. */
  canUseGodView?: boolean;
}

function werewolfPrompt(state: WerewolfState, userId: string): WerewolfPrompt | null {
  if (!actorsFor(state).some((p) => p.userId === userId)) return null;
  const alive = state.players.filter((p) => p.alive);
  const others = alive.filter((p) => p.userId !== userId).map((p) => p.userId);
  const make = (
    action: WerewolfPrompt["action"],
    targetUserIds: string[],
    submitted = false,
    selectedUserId: string | null = null
  ): WerewolfPrompt => ({ action, targetUserIds, submitted, selectedUserId });

  switch (state.phase) {
    case "role_reveal":
      return make("ready", [], state.readyIds.includes(userId));
    case "night_guard":
      return make(
        "guard_protect",
        alive.map((p) => p.userId).filter((id) => id !== state.guard.lastTargetId)
      );
    case "night_wolf": {
      const mine = state.wolfVotes[userId] ?? null;
      return make(
        "wolf_vote",
        alive.filter((p) => p.role !== "werewolf").map((p) => p.userId),
        mine !== null,
        mine
      );
    }
    case "night_seer":
      return make("seer_check", others);
    case "night_witch":
      return make("witch_act", state.witch.poisonUsed ? [] : others);
    case "hunter_shot":
      return make("hunter_shoot", others);
    case "day_discuss":
      return make("end_speech", [], false);
    case "day_vote":
      return make(
        "day_vote",
        state.voteCandidateIds ? others.filter((id) => state.voteCandidateIds!.includes(id)) : others,
        userId in state.dayVotes,
        state.dayVotes[userId] ?? null
      );
    default:
      return null;
  }
}

export function projectWerewolf(state: WerewolfState, viewer: Viewer): WerewolfView {
  const me = state.players.find((p) => p.userId === viewer.userId) ?? null;
  const over = state.phase === "game_over";
  const seesAll = viewer.godView || over;
  const isWolf = me?.role === "werewolf";
  const isWitchTurn = state.phase === "night_witch" && me?.role === "witch" && me.alive;
  const roleCounts: WerewolfView["roleCounts"] = {};
  for (const p of state.players) {
    roleCounts[p.role] = (roleCounts[p.role] ?? 0) + 1;
  }
  const teammates = state.players.filter((p) => p.role === "werewolf").map((p) => p.userId);
  const aliveCount = state.players.filter((p) => p.alive).length;

  return {
    kind: "werewolf",
    phase: state.phase,
    round: state.round,
    voteRound: state.voteRound,
    roleCounts,
    players: state.players.map((p) => ({
      userId: p.userId,
      name: p.name,
      seat: p.seat,
      alive: p.alive,
      role:
        seesAll || p.userId === viewer.userId || (isWolf && p.role === "werewolf") ? p.role : null,
    })),
    myRole: me?.role ?? null,
    prompt: me ? werewolfPrompt(state, me.userId) : null,
    wolves:
      isWolf || viewer.godView
        ? {
            teammateIds: teammates,
            votes: state.phase === "night_wolf" ? { ...state.wolfVotes } : {},
            // Everyone has voted, yet not for the same player: they have to talk it over.
            disagree:
              state.phase === "night_wolf" &&
              actorsFor(state).every((p) => state.wolfVotes[p.userId]) &&
              unanimousTarget(state.wolfVotes) === null,
          }
        : null,
    myNotes: viewer.godView
      ? state.notes.map(({ userId, id, round, key, names }) => ({
          id,
          round,
          key,
          names,
          ownerName: state.players.find((p) => p.userId === userId)?.name ?? "",
        }))
      : me
        ? state.notes
            .filter((note) => note.userId === me.userId)
            .map(({ id, round, key, names }) => ({ id, round, key, names }))
        : null,
    witch:
      isWitchTurn && me
        ? {
            // A witch without antidote no longer learns who was attacked.
            victimUserId: state.witch.saveUsed ? null : state.wolfTargetId,
            canSave: canWitchSave(state, me.userId),
            canPoison: !state.witch.poisonUsed,
          }
        : null,
    speech:
      state.phase === "day_discuss"
        ? {
            order: state.speakOrder,
            currentUserId: state.speakOrder[state.speakIndex] ?? null,
            turnStartedAt: state.turnStartedAt ? new Date(state.turnStartedAt).toISOString() : null,
            minSeconds: Math.min(state.minSpeechMs, state.speechMs) / 1000,
          }
        : null,
    voteProgress:
      state.phase === "day_vote"
        ? { submitted: Object.keys(state.dayVotes).length, total: aliveCount }
        : state.phase === "role_reveal"
          ? { submitted: state.readyIds.length, total: aliveCount }
          : null,
    voteCandidateIds: state.voteCandidateIds,
    lastVote: state.lastVote,
    hunterUserId: state.pendingHunter?.userId ?? null,
    speeches: state.speeches ?? [],
    log: state.log,
    winner: state.winner,
  };
}

export function projectUndercover(state: UndercoverState, viewer: Viewer): UndercoverView {
  const me = state.players.find((p) => p.userId === viewer.userId) ?? null;
  const over = state.phase === "game_over";
  const seesAll = viewer.godView || over;
  const wordFor = (role: "civilian" | "undercover") =>
    role === "undercover" ? state.wordPair.undercover : state.wordPair.civilian;
  const speaker = currentSpeakerId(state);
  const alive = state.players.filter((p) => p.alive);

  let prompt: UndercoverView["prompt"] = null;
  if (me?.alive) {
    if (state.phase === "peek") {
      prompt = { action: "peek_done", targetUserIds: [], submitted: me.seen, selectedUserId: null };
    } else if (state.phase === "clue" && speaker === me.userId) {
      prompt = { action: "clue", targetUserIds: [], submitted: false, selectedUserId: null };
    } else if (state.phase === "vote") {
      const mine = state.votes[me.userId] ?? null;
      prompt = {
        action: "vote",
        targetUserIds: alive
          .map((p) => p.userId)
          .filter(
            (id) =>
              id !== me.userId &&
              (!state.voteCandidateIds || state.voteCandidateIds.includes(id))
          ),
        submitted: mine !== null,
        selectedUserId: mine,
      };
    }
  }

  return {
    kind: "undercover",
    phase: state.phase,
    round: state.round,
    voteRound: state.voteRound,
    undercoverCount: undercoverCountFor(state.players.length),
    players: state.players.map((p) => {
      // Eliminated players' sides are announced publicly.
      const revealed = seesAll || !p.alive;
      return {
        userId: p.userId,
        name: p.name,
        seat: p.seat,
        alive: p.alive,
        role: revealed ? p.role : null,
        word: seesAll ? wordFor(p.role) : null,
        seen: p.seen,
        clues: p.clues,
      };
    }),
    myWord: me ? wordFor(me.role) : null,
    currentSpeakerId: speaker,
    turnStartedAt: state.turnStartedAt ? new Date(state.turnStartedAt).toISOString() : null,
    minSpeechSeconds: Math.min(state.minSpeechMs, state.speechMs) / 1000,
    prompt,
    voteProgress:
      state.phase === "vote"
        ? { submitted: Object.keys(state.votes).length, total: alive.length }
        : state.phase === "peek"
          ? { submitted: alive.filter((p) => p.seen).length, total: alive.length }
          : null,
    voteCandidateIds: state.voteCandidateIds,
    lastVote: state.lastVote,
    lastEliminated: state.lastEliminated,
    pairReveal: over
      ? {
          civilian: state.wordPair.civilian,
          undercover: state.wordPair.undercover,
          why: state.wordPair.why ?? null,
          origin: state.wordPair.origin ?? null,
          sourceUrl: state.wordPair.sourceUrl ?? null,
        }
      : null,
    log: state.log,
    winner: state.winner,
  };
}

export function projectMissions(raw: MissionsState, viewer: Viewer): MissionsView {
  const state = withDefaults(raw);
  const seated = state.players.some((p) => p.userId === viewer.userId);
  const names = new Map(state.players.map((p) => [p.userId, p.name]));
  const goals = Object.fromEntries(
    state.missions.map((m) => [
      m.id,
      {
        covered: missionDoneBy(state, m),
        texts: (state.texts[m.id] ?? []).flatMap((t) =>
          names.has(t.userId) ? [{ userId: t.userId, name: names.get(t.userId)!, text: t.text }] : []
        ),
        countdownEndsAt: state.countdownEndsAt[m.id] ?? null,
      },
    ])
  );
  return {
    kind: "missions",
    phase: state.phase,
    missions: state.missions,
    mySubmittedIds: viewer.userId
      ? state.missions
          .filter((m) => goals[m.id]!.covered.includes(viewer.userId!))
          .map((m) => m.id)
      : [],
    completedIds: state.completed,
    canSubmit: seated && state.phase === "active",
    players: state.players.map((p) => ({ userId: p.userId, name: p.name })),
    progress: Object.fromEntries(state.missions.map((m) => [m.id, missionProgress(state, m.id)])),
    goals,
    leaderboard: missionsLeaderboard(state),
  };
}

export function projectTrivia(state: TriviaState, viewer: Viewer): TriviaView {
  const question = state.phase === "game_over" ? null : state.questions[state.index]!;
  const seated = state.players.some((p) => p.userId === viewer.userId);
  const myAnswer =
    question && viewer.userId ? (state.answers[viewer.userId]?.[question.id] ?? null) : null;
  const chosen = question
    ? state.players
        .map((p) => state.answers[p.userId]?.[question.id])
        .filter((a): a is number => a !== undefined)
    : [];
  return {
    kind: "trivia",
    phase: state.phase,
    questionNumber: state.index + 1,
    questionCount: state.questions.length,
    question: question
      ? { id: question.id, question: question.question, options: question.options }
      : null,
    reveal:
      question && state.phase === "reveal"
        ? {
            correctIndex: question.correctIndex,
            funFact: question.funFact,
            optionCounts: question.options.en.map(
              (_option, idx) => chosen.filter((a) => a === idx).length
            ),
          }
        : null,
    myAnswer,
    canAnswer: seated && state.phase === "question" && myAnswer === null,
    answerProgress: { submitted: chosen.length, total: state.players.length },
    leaderboard: triviaLeaderboard(state),
  };
}

function projectGallery(
  entries: readonly GalleryEntry[],
  votes: GalleryVotes,
  state: { phase: string; players: DrawGuessState["players"] },
  viewer: Viewer
): GalleryVoteView | null {
  const over = state.phase === "game_over";
  if (!over && state.phase !== "gallery_vote") return null;
  const voters = galleryVoters(entries, state.players);
  const counts = votesPerEntry(votes);
  return {
    entries: entries.map((entry) => ({
      id: entry.id,
      prompt: entry.prompt,
      promptText: entry.promptText,
      strokes: entry.strokes,
      isMine: entry.artistUserId === viewer.userId,
      artistName: over ? entry.artistName : null,
      votes: over ? (counts.get(entry.id) ?? 0) : null,
    })),
    myVoteId: viewer.userId ? (votes[viewer.userId] ?? null) : null,
    canVote: !over && viewer.userId !== null && voters.includes(viewer.userId),
    progress: { submitted: Object.keys(votes).length, total: voters.length },
  };
}

export function projectDrawGuess(state: DrawGuessState, viewer: Viewer): DrawGuessView {
  const drawerUserId = currentDrawerId(state);
  const drawerName = state.players.find((p) => p.userId === drawerUserId)?.name ?? "";
  const isDrawer = viewer.userId !== null && viewer.userId === drawerUserId;
  const isSeated = viewer.userId !== null && state.players.some((p) => p.userId === viewer.userId);
  const solved = state.solvers.some((s) => s.userId === viewer.userId);
  const choosing = state.phase === "choosing";
  const drawing = state.phase === "drawing";
  const revealed = !choosing && !drawing;
  const knows = isDrawer || viewer.godView || solved || revealed;
  const word = state.currentWord;
  return {
    kind: "draw_guess",
    phase: state.phase,
    round: state.round,
    totalRounds: state.totalRounds,
    drawerUserId,
    drawerName,
    category: choosing ? null : word.category,
    wordChoices: choosing && isDrawer ? state.choices.map((c) => c.word) : null,
    wordShape: drawing ? maskWord(word.word) : null,
    secretWord: !choosing && knows ? word.word : null,
    revealedWord: revealed ? word.word : null,
    strokes: state.strokes,
    guesses: state.guesses
      // A near miss all but spells the word, so only its author sees it while it is secret.
      .filter((g) => revealed || !g.close || g.userId === viewer.userId || viewer.godView)
      .map((g) => {
        const mine = g.userId === viewer.userId;
        const secret = g.correct && !revealed && !mine && !isDrawer && !viewer.godView;
        return {
          id: g.id,
          userId: g.userId,
          name: g.name,
          text: secret ? null : g.text,
          correct: g.correct,
          close: mine && g.close,
          createdAt: g.createdAt,
        };
      }),
    solvers: state.solvers,
    scores: state.scores,
    canDraw: drawing && isDrawer,
    canGuess: drawing && isSeated && !isDrawer && !solved,
    history: state.history,
    players: state.players,
    gallery: projectGallery(state.gallery, state.votes, state, viewer),
    awards: state.phase === "game_over" ? drawGuessAwards(state) : null,
  };
}

export function projectDrawChain(state: DrawChainState, viewer: Viewer): DrawChainView {
  const playerIndex = viewer.userId
    ? state.players.findIndex((p) => p.userId === viewer.userId)
    : -1;
  const activeStep =
    state.phase === "write_prompt" ||
    state.phase === "draw_step" ||
    state.phase === "guess_step";

  let myAssignment: DrawChainAssignmentView | null = null;
  if (activeStep && playerIndex >= 0 && viewer.userId) {
    const bookIndex = bookIndexForPlayer(state.players.length, playerIndex, state.stepNumber);
    const book = state.books[bookIndex];
    const lastEntry = book?.entries[book.entries.length - 1] ?? null;
    myAssignment = {
      bookIndex,
      previousText: lastEntry?.kind === "text" ? lastEntry.text : null,
      previousLocalized: lastEntry?.kind === "text" ? (lastEntry.localized ?? null) : null,
      previousTranslated: lastEntry?.kind === "text" && Boolean(lastEntry.translated),
      previousStrokes: lastEntry?.kind === "drawing" ? lastEntry.strokes : null,
      submitted:
        state.phase === "draw_step"
          ? viewer.userId in state.pendingDrawings
          : viewer.userId in state.pendingTexts,
      myText: state.phase === "draw_step" ? null : (state.pendingTexts[viewer.userId] ?? null),
      myStrokes:
        state.phase === "draw_step"
          ? (state.pendingDrawings[viewer.userId] ?? state.draftDrawings[viewer.userId] ?? [])
          : [],
    };
  }

  const submitted =
    state.phase === "draw_step"
      ? Object.keys(state.pendingDrawings).length
      : state.phase === "write_prompt" || state.phase === "guess_step"
        ? Object.keys(state.pendingTexts).length
        : state.players.length;

  const closed = state.phase === "gallery_vote" || state.phase === "game_over";
  const current = state.books[state.revealBookIndex];
  const revealedBooks = closed
    ? state.books
    : state.phase === "reveal"
      ? state.books.slice(0, state.revealBookIndex + 1).map((book) =>
          book.bookIndex === current?.bookIndex && !viewer.godView
            ? { ...book, entries: book.entries.slice(0, state.revealEntryIndex + 1) }
            : book
        )
      : viewer.godView
        ? state.books
        : [];
  const page = pageToJudge(state);
  const answers = page ? (state.judgeVotes[page] ?? {}) : {};
  const myAnswer = viewer.userId ? answers[viewer.userId] : undefined;
  const judges = judgesOf(state);
  // Counts are only told once a page's vote has closed.
  const tallies = Object.fromEntries(
    Object.entries(state.judgeVotes)
      .filter(([key]) => key !== page || state.judgeClosed)
      .map(([key, votes]) => {
        const yes = Object.values(votes).filter(Boolean).length;
        return [key, { yes, no: Object.keys(votes).length - yes }];
      })
  );

  return {
    kind: "draw_chain",
    phase: state.phase,
    stepNumber: state.stepNumber,
    totalSteps: state.totalSteps,
    progress: { submitted, total: state.players.length },
    myAssignment,
    revealBookIndex: state.revealBookIndex,
    totalBooks: state.books.length,
    revealedBooks,
    revealEntryIndex: state.revealEntryIndex,
    verdicts: state.verdicts,
    tallies,
    judging: page
      ? {
          key: page,
          open: !state.judgeClosed,
          canVote: !state.judgeClosed && viewer.userId !== null && judges.includes(viewer.userId),
          isMine: state.players.some((p) => p.userId === viewer.userId && !judges.includes(p.userId)),
          myVote: myAnswer ?? null,
          progress: { submitted: Object.keys(answers).length, total: judges.length },
        }
      : null,
    players: state.players,
    gallery: projectGallery(state.gallery, state.votes, state, viewer),
    awards: state.phase === "game_over" ? drawChainAwards(state) : null,
  };
}

export function projectCoDraw(state: CoDrawState, viewer: Viewer): CoDrawView {
  const isSeated = viewer.userId !== null && state.players.some((p) => p.userId === viewer.userId);
  return {
    kind: "co_draw",
    phase: state.phase,
    theme: {
      id: state.theme.id,
      title: state.theme.title,
      detail: state.theme.detail,
    },
    strokes: state.strokes,
    contributorIds: coDrawContributors(state),
    canDraw: state.phase === "creating" && isSeated,
    players: state.players,
  };
}

export function projectGame(session: GameSession, content: GameContent, viewer: Viewer): GameView {
  const engine = session.engine;
  let play: GameView["play"] = null;
  if (engine?.kind === "werewolf") play = projectWerewolf(engine, viewer);
  else if (engine?.kind === "undercover") play = projectUndercover(engine, viewer);
  else if (engine?.kind === "draw_guess") play = projectDrawGuess(engine, viewer);
  else if (engine?.kind === "draw_chain") play = projectDrawChain(engine, viewer);
  else if (engine?.kind === "co_draw") play = projectCoDraw(engine, viewer);
  else if (engine?.kind === "missions") play = projectMissions(engine, viewer);
  else if (engine?.kind === "trivia") play = projectTrivia(engine, viewer);

  return {
    gameId: session.gameId,
    kind: session.kind,
    stage: session.stage,
    createdByUserId: session.createdByUserId ?? null,
    seq: engine?.step ?? 0,
    options: session.options,
    seats: session.seats,
    limits: playerLimits(session.kind, content),
    seated: session.seats.some((s) => s.userId === viewer.userId),
    godView: viewer.godView,
    canUseGodView: viewer.canUseGodView ?? false,
    startedAt: session.startedAt,
    timerEndsAt: engine?.timerEndsAt ? new Date(engine.timerEndsAt).toISOString() : null,
    play,
    reports: session.stage === "finished" ? session.reports : {},
  };
}
