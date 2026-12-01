import type { SupportedLocale } from "../../auth/domain/types.js";
import type { RoomMemberView } from "../../rooms/domain/room.js";

export type GameKind = "werewolf" | "undercover" | "missions" | "trivia";
export type WerewolfRole = "werewolf" | "seer" | "witch" | "guard" | "hunter" | "villager";
export type WerewolfPhase =
  | "night_guard"
  | "night_wolf"
  | "night_seer"
  | "night_witch"
  | "dawn_announce"
  | "day_discuss"
  | "day_vote"
  | "vote_result"
  | "game_over";

export interface WerewolfPlayerRecord {
  userId: string;
  name: string;
  seat: number;
  role: WerewolfRole;
  alive: boolean;
  suspicion: number;
}

export interface ServerWerewolfState {
  kind: "werewolf";
  round: number;
  phase: WerewolfPhase;
  players: WerewolfPlayerRecord[];
  lastGuardedId: string | null;
  currentGuardId: string | null;
  currentWolfTargetId: string | null;
  witchSaveUsed: boolean;
  witchPoisonUsed: boolean;
  currentWitchSaved: boolean;
  currentWitchPoisonTargetId: string | null;
  winner: "good" | "werewolf" | null;
  narratorLine: Record<SupportedLocale, string>;
  globalAnalysis: Record<SupportedLocale, string>;
  logs: Array<{ id: string; round: number; phase: WerewolfPhase; visibility: "public" | "referee"; text: Record<SupportedLocale, string> }>;
  stepCounter: number;
}

export interface WordPair {
  id: string;
  category: string;
  civilian: Record<SupportedLocale, string>;
  undercover: Record<SupportedLocale, string>;
}

export interface UndercoverPlayerRecord {
  userId: string;
  name: string;
  seat: number;
  role: "civilian" | "undercover";
  alive: boolean;
  clues: string[];
}

export interface ServerUndercoverState {
  kind: "undercover";
  round: number;
  phase: "peek" | "clue_round" | "vote" | "reveal" | "game_over";
  wordPair: WordPair;
  players: UndercoverPlayerRecord[];
  winner: "civilian" | "undercover" | null;
  lastEliminatedName: string | null;
  narratorLine: Record<SupportedLocale, string>;
  globalAnalysis: Record<SupportedLocale, string>;
  stepCounter: number;
}

export interface ServerMissionsState {
  kind: "missions";
  claimedByUser: Record<string, string[]>;
}

export interface ServerTriviaState {
  kind: "trivia";
  answersByUser: Record<string, Record<string, number>>;
}

export interface MissionCardRecord {
  id: string;
  title: Record<SupportedLocale, string>;
  detail: Record<SupportedLocale, string>;
  points: number;
}

export interface TriviaQuestionRecord {
  id: string;
  question: Record<SupportedLocale, string>;
  options: Record<SupportedLocale, string[]>;
  correctIndex: number;
  funFact: Record<SupportedLocale, string>;
}

export type ServerGameState =
  | ServerWerewolfState
  | ServerUndercoverState
  | ServerMissionsState
  | ServerTriviaState;

export interface SanitizedGameResponse {
  activeGame: GameKind | null;
  startedAt: string | null;
  myPrivateRole: string | null;
  myPrivateWord: Record<SupportedLocale, string> | null;
  state: ServerGameState | null;
}

function buildRolePool(playerCount: number): WerewolfRole[] {
  const n = Math.max(4, playerCount);
  const wolves = Math.max(1, Math.floor(n / 3));
  const pool: WerewolfRole[] = [];
  for (let i = 0; i < wolves; i += 1) pool.push("werewolf");
  if (n >= 4) pool.push("seer");
  if (n >= 5) pool.push("witch");
  if (n >= 6) pool.push("guard");
  if (n >= 7) pool.push("hunter");
  while (pool.length < n) {
    pool.push("villager");
  }
  return pool.slice(0, n);
}

function shuffleDeterministic<T>(items: T[], seed: number): T[] {
  const arr = [...items];
  let s = (seed % 2147483647) || 1;
  for (let i = arr.length - 1; i > 0; i -= 1) {
    s = (s * 16807) % 2147483647;
    const j = s % (i + 1);
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

export function createServerWerewolf(members: RoomMemberView[], seed = Date.now()): ServerWerewolfState {
  const roles = shuffleDeterministic(buildRolePool(members.length), seed);
  const players: WerewolfPlayerRecord[] = members.map((m, idx) => ({
    userId: m.userId,
    name: m.displayName,
    seat: idx + 1,
    role: roles[idx] ?? "villager",
    alive: true,
    suspicion: 0,
  }));

  const wolfCount = players.filter((p) => p.role === "werewolf").length;
  const goodCount = players.length - wolfCount;
  return {
    kind: "werewolf",
    round: 1,
    phase: "night_guard",
    players,
    lastGuardedId: null,
    currentGuardId: null,
    currentWolfTargetId: null,
    witchSaveUsed: false,
    witchPoisonUsed: false,
    currentWitchSaved: false,
    currentWitchPoisonTargetId: null,
    winner: null,
    narratorLine: {
      en: "Night 1 falls. Guard, open your eyes and protect one friend.",
      "zh-CN": "天黑请闭眼。守卫请睁眼，选择今晚要守护的朋友。",
      de: "Nacht 1 bricht an. Leibwächter, wähle eine Person.",
      id: "Malam 1 tiba. Pengawal, lindungi satu teman malam ini.",
    },
    globalAnalysis: {
      en: `AI Referee: ${players.length} players active (${wolfCount} Wolves vs ${goodCount} Good).`,
      "zh-CN": `AI 裁判全局：${players.length} 人开局（${wolfCount} 狼人 vs ${goodCount} 好人）。`,
      de: `KI-Schiedsrichter: ${players.length} Spieler (${wolfCount} Wölfe vs ${goodCount} Dorf).`,
      id: `Wasit AI: ${players.length} pemain (${wolfCount} Serigala vs ${goodCount} Warga).`,
    },
    logs: [],
    stepCounter: 0,
  };
}

function checkWerewolfWinner(players: WerewolfPlayerRecord[]): "good" | "werewolf" | null {
  const aliveWolves = players.filter((p) => p.alive && p.role === "werewolf").length;
  const aliveGood = players.filter((p) => p.alive && p.role !== "werewolf").length;
  if (aliveWolves === 0) return "good";
  if (aliveWolves >= aliveGood) return "werewolf";
  return null;
}

export function stepServerWerewolf(state: ServerWerewolfState, actorTargetId?: string): ServerWerewolfState {
  if (state.phase === "game_over") return state;
  const nextStep = state.stepCounter + 1;
  const players = state.players.map((p) => ({ ...p }));
  const alive = players.filter((p) => p.alive);
  const pickTarget = (pool: WerewolfPlayerRecord[]) =>
    pool.find((p) => p.userId === actorTargetId) ?? pool[nextStep % Math.max(1, pool.length)];

  if (state.phase === "night_guard") {
    const guardAlive = players.some((p) => p.alive && p.role === "guard");
    const target = guardAlive
      ? pickTarget(alive.filter((p) => p.userId !== state.lastGuardedId))
      : undefined;
    return {
      ...state,
      phase: "night_wolf",
      currentGuardId: target?.userId ?? null,
      stepCounter: nextStep,
      narratorLine: {
        en: "Werewolves open eyes and pick tonight's target.",
        "zh-CN": "狼人请睁眼，确认今夜袭击目标。",
        de: "Die Werwölfe wählen ihr Opfer.",
        id: "Serigala bangun dan memilih target malam ini.",
      },
      logs: target
        ? [
            ...state.logs,
            {
              id: `wlog-${nextStep}`,
              round: state.round,
              phase: "night_guard",
              visibility: "referee",
              text: {
                en: `Guard protected ${target.name}.`,
                "zh-CN": `守卫守护了 ${target.name}。`,
                de: `Leibwächter schützte ${target.name}.`,
                id: `Pengawal melindungi ${target.name}.`,
              },
            },
          ]
        : state.logs,
    };
  }

  if (state.phase === "night_wolf") {
    const nonWolves = alive.filter((p) => p.role !== "werewolf");
    const target = pickTarget(nonWolves.length > 0 ? nonWolves : alive);
    return {
      ...state,
      phase: "night_seer",
      currentWolfTargetId: target?.userId ?? null,
      stepCounter: nextStep,
      narratorLine: {
        en: "Seer, open your eyes and inspect one player.",
        "zh-CN": "预言家请睁眼，查验一名玩家身份。",
        de: "Seherin, prüfe einen Spieler.",
        id: "Peramal, periksa satu pemain.",
      },
    };
  }

  if (state.phase === "night_seer") {
    return {
      ...state,
      phase: "night_witch",
      stepCounter: nextStep,
      narratorLine: {
        en: "Witch, check tonight's outcome and decide whether to use a potion.",
        "zh-CN": "女巫请睁眼，决定是否使用解药或毒药。",
        de: "Hexe, entscheide über Trank oder Gift.",
        id: "Penyihir, tentukan penggunaan ramuan.",
      },
    };
  }

  if (state.phase === "night_witch") {
    const witchAlive = players.some((p) => p.alive && p.role === "witch");
    const shouldSave =
      witchAlive &&
      !state.witchSaveUsed &&
      Boolean(state.currentWolfTargetId) &&
      state.currentWolfTargetId !== state.currentGuardId;

    const killedIds: string[] = [];
    if (state.currentWolfTargetId && !shouldSave && state.currentWolfTargetId !== state.currentGuardId) {
      killedIds.push(state.currentWolfTargetId);
    }
    for (const p of players) {
      if (killedIds.includes(p.userId)) {
        p.alive = false;
      }
    }
    const winner = checkWerewolfWinner(players);
    return {
      ...state,
      players,
      witchSaveUsed: state.witchSaveUsed || shouldSave,
      currentWitchSaved: shouldSave,
      lastGuardedId: state.currentGuardId,
      winner,
      phase: winner ? "game_over" : "day_vote",
      stepCounter: nextStep,
      narratorLine: winner
        ? {
            en: `${winner.toUpperCase()} team wins!`,
            "zh-CN": `对局结束！${winner === "good" ? "好人阵营" : "狼人阵营"}获胜！`,
            de: `${winner === "good" ? "Dorf" : "Werwölfe"} gewinnen!`,
            id: `Tim ${winner} menang!`,
          }
        : {
            en: killedIds.length === 0
              ? "Dawn breaks peacefully! Discuss and cast votes."
              : "Dawn breaks after last night's attack. Cast your votes!",
            "zh-CN": killedIds.length === 0
              ? "天亮了，昨晚平安夜！请展开讨论并投票。"
              : "天亮了！请根据昨晚局势发言并放逐投票。",
            de: "Der Morgen graut. Jetzt wird diskutiert und abgestimmt!",
            id: "Fajar tiba! Diskusikan dan pilih tersangka.",
          },
    };
  }

  // day_vote / fallback -> eliminate highest-suspicion or selected target
  const target = pickTarget(alive);
  if (target) {
    target.alive = false;
  }
  const winner = checkWerewolfWinner(players);
  const nextRound = state.round + 1;
  return {
    ...state,
    players,
    round: winner ? state.round : nextRound,
    phase: winner ? "game_over" : "night_guard",
    winner,
    stepCounter: nextStep,
    narratorLine: winner
      ? {
          en: `${winner.toUpperCase()} team wins!`,
          "zh-CN": `游戏结束！${winner === "good" ? "好人阵营" : "狼人阵营"}获胜！`,
          de: `${winner === "good" ? "Dorf" : "Werwölfe"} gewinnen!`,
          id: `Tim ${winner} menang!`,
        }
      : {
          en: `Night ${nextRound} falls. Guard, protect one player.`,
          "zh-CN": `第 ${nextRound} 夜降临。守卫请睁眼。`,
          de: `Nacht ${nextRound} beginnt.`,
          id: `Malam ke-${nextRound} tiba.`,
        },
    logs: target
      ? [
          ...state.logs,
          {
            id: `wlog-${nextStep}`,
            round: state.round,
            phase: "day_vote",
            visibility: "public",
            text: {
              en: `${target.name} was voted out.`,
              "zh-CN": `${target.name} 被投票放逐出局。`,
              de: `${target.name} wurde herausgewählt.`,
              id: `${target.name} tereliminasi oleh suara mayoritas.`,
            },
          },
        ]
      : state.logs,
  };
}

export function createServerUndercover(members: RoomMemberView[], wordPair: WordPair, seed = Date.now()): ServerUndercoverState {
  const count = Math.max(3, members.length);
  const undercoverCount = count >= 7 ? 2 : 1;
  const undercoverIdx = seed % count;
  const secondIdx = (undercoverIdx + Math.floor(count / 2)) % count;
  const players: UndercoverPlayerRecord[] = members.map((m, idx) => ({
    userId: m.userId,
    name: m.displayName,
    seat: idx + 1,
    role: idx === undercoverIdx || (undercoverCount === 2 && idx === secondIdx) ? "undercover" : "civilian",
    alive: true,
    clues: [],
  }));

  return {
    kind: "undercover",
    round: 1,
    phase: "peek",
    wordPair,
    players,
    winner: null,
    lastEliminatedName: null,
    narratorLine: {
      en: "Secret cards dealt! Hold to peek your aligned word.",
      "zh-CN": "四语词卡已私密派发！请长按查看你的底牌词汇。",
      de: "Wortkarten ausgeteilt! Zum Ansehen gedrückt halten.",
      id: "Kartu kata dibagikan! Tahan untuk mengintip katamu.",
    },
    globalAnalysis: {
      en: `AI Referee: ${players.length} players active.`,
      "zh-CN": `AI 裁判全局：${players.length} 名好友进行谁是卧底对局。`,
      de: `KI-Schiedsrichter: ${players.length} Spieler aktiv.`,
      id: `Wasit AI: ${players.length} pemain aktif.`,
    },
    stepCounter: 0,
  };
}

export function stepServerUndercover(
  state: ServerUndercoverState,
  actorUserId: string,
  humanClue?: string,
  humanVoteTargetId?: string
): ServerUndercoverState {
  if (state.phase === "game_over") return state;
  const nextStep = state.stepCounter + 1;
  const players = state.players.map((p) => ({ ...p, clues: [...p.clues] }));

  if (state.phase === "peek") {
    for (const p of players) {
      if (!p.alive) continue;
      if (p.userId === actorUserId && humanClue?.trim()) {
        p.clues.push(humanClue.trim());
      } else {
        p.clues.push(p.role === "undercover" ? "Warm evening aroma" : "Popular party favorite");
      }
    }
    return {
      ...state,
      players,
      phase: "vote",
      stepCounter: nextStep,
      narratorLine: {
        en: "Clue round complete! Vote out the undercover.",
        "zh-CN": "发言线索收集完毕！请投票放逐卧底。",
        de: "Hinweise gesammelt! Stimmt jetzt ab.",
        id: "Petunjuk selesai! Saatnya voting penyamar.",
      },
    };
  }

  const alive = players.filter((p) => p.alive);
  const target =
    alive.find((p) => p.userId === humanVoteTargetId) ??
    alive.find((p) => p.role === "undercover") ??
    alive[nextStep % Math.max(1, alive.length)];

  if (target) {
    target.alive = false;
  }
  const aliveUc = players.filter((p) => p.alive && p.role === "undercover").length;
  const aliveCiv = players.filter((p) => p.alive && p.role === "civilian").length;
  let winner: "civilian" | "undercover" | null = null;
  if (aliveUc === 0) winner = "civilian";
  else if (aliveCiv <= aliveUc + 1) winner = "undercover";

  return {
    ...state,
    players,
    winner,
    lastEliminatedName: target?.name ?? null,
    round: winner ? state.round : state.round + 1,
    phase: winner ? "game_over" : "peek",
    stepCounter: nextStep,
    narratorLine: winner
      ? {
          en: `${winner.toUpperCase()} win! Eliminated ${target?.name ?? "-"}.`,
          "zh-CN": `对局结束！${winner === "civilian" ? "平民阵营" : "卧底阵营"}胜利！`,
          de: `${winner === "civilian" ? "Zivilisten" : "Undercover"} gewinnen!`,
          id: `Tim ${winner} menang!`,
        }
      : {
          en: `${target?.name ?? "Player"} eliminated. Next round begins!`,
          "zh-CN": `${target?.name ?? "玩家"} 出局，进入下一轮！`,
          de: `${target?.name ?? "Spieler"} schied aus. Nächste Runde!`,
          id: `${target?.name ?? "Pemain"} keluar. Lanjut ronde berikutnya!`,
        },
  };
}

export function sanitizeGameStateForViewer(
  activeGame: GameKind | null,
  startedAt: string | null,
  rawState: ServerGameState | null,
  viewerUserId: string,
  allowGodView = false
): SanitizedGameResponse {
  if (!activeGame || !rawState) {
    return {
      activeGame: null,
      startedAt: null,
      myPrivateRole: null,
      myPrivateWord: null,
      state: null,
    };
  }

  if (rawState.kind === "werewolf") {
    const me = rawState.players.find((p) => p.userId === viewerUserId) ?? null;
    const revealedAll = allowGodView || rawState.phase === "game_over";
    const maskedPlayers = rawState.players.map((p) => {
      const canSee = revealedAll || !p.alive || p.userId === viewerUserId;
      return canSee ? p : { ...p, role: "villager" as WerewolfRole };
    });
    return {
      activeGame,
      startedAt,
      myPrivateRole: me?.role ?? null,
      myPrivateWord: null,
      state: {
        ...rawState,
        players: maskedPlayers,
        currentGuardId: allowGodView ? rawState.currentGuardId : null,
        currentWolfTargetId: allowGodView ? rawState.currentWolfTargetId : null,
        currentWitchPoisonTargetId: allowGodView ? rawState.currentWitchPoisonTargetId : null,
        logs: rawState.logs.filter((l) => revealedAll || l.visibility === "public"),
      },
    };
  }

  if (rawState.kind === "undercover") {
    const me = rawState.players.find((p) => p.userId === viewerUserId) ?? null;
    const revealedAll = allowGodView || rawState.phase === "game_over";
    const maskedPlayers = rawState.players.map((p) => {
      const canSee = revealedAll || !p.alive || p.userId === viewerUserId;
      return canSee ? p : { ...p, role: "civilian" as const };
    });
    const myWord = me
      ? me.role === "undercover"
        ? rawState.wordPair.undercover
        : rawState.wordPair.civilian
      : null;
    const redactedWord = { en: "•••", "zh-CN": "•••", de: "•••", id: "•••" };
    return {
      activeGame,
      startedAt,
      myPrivateRole: me?.role ?? null,
      myPrivateWord: myWord,
      state: {
        ...rawState,
        wordPair: revealedAll
          ? rawState.wordPair
          : {
              ...rawState.wordPair,
              civilian: me?.role === "undercover" ? redactedWord : rawState.wordPair.civilian,
              undercover: me?.role === "undercover" ? rawState.wordPair.undercover : redactedWord,
            },
        players: maskedPlayers,
      },
    };
  }

  return {
    activeGame,
    startedAt,
    myPrivateRole: null,
    myPrivateWord: null,
    state: rawState,
  };
}
