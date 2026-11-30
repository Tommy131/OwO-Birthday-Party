import type { LocalizedTextMap, RoomMember } from "@domain/types";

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

export interface WerewolfPlayer {
  userId: string;
  name: string;
  seat: number;
  role: WerewolfRole;
  alive: boolean;
  isHuman: boolean;
  suspicion: number;
}

export interface WerewolfLogEntry {
  id: string;
  round: number;
  phase: WerewolfPhase;
  visibility: "public" | "referee";
  text: LocalizedTextMap;
}

export interface WerewolfGameState {
  round: number;
  phase: WerewolfPhase;
  players: WerewolfPlayer[];
  lastGuardedId: string | null;
  currentGuardId: string | null;
  currentWolfTargetId: string | null;
  witchSaveUsed: boolean;
  witchPoisonUsed: boolean;
  currentWitchSaved: boolean;
  currentWitchPoisonTargetId: string | null;
  seerChecks: Array<{ targetId: string; targetName: string; isWolf: boolean }>;
  pendingHumanAction: boolean;
  lastNightDeaths: string[];
  lastVotedOutId: string | null;
  winner: "good" | "werewolf" | null;
  narratorLine: LocalizedTextMap;
  globalAnalysis: LocalizedTextMap;
  logs: WerewolfLogEntry[];
  stepCounter: number;
}

const ROLE_POOL_10: WerewolfRole[] = [
  "seer",
  "werewolf",
  "villager",
  "werewolf",
  "witch",
  "guard",
  "villager",
  "werewolf",
  "hunter",
  "villager",
];

function nextPseudoRand(seed: number): () => number {
  let state = seed % 2147483647;
  if (state <= 0) {
    state += 2147483646;
  }
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

export function createWerewolfGame(
  members: RoomMember[],
  humanUserId: string,
  seed = 42
): WerewolfGameState {
  const rand = nextPseudoRand(seed);
  const roles = [...ROLE_POOL_10];
  // Shuffle deterministically with seed (skip seat 0 if seed === 42? no, fair shuffle)
  for (let i = roles.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = roles[i]!;
    roles[i] = roles[j]!;
    roles[j] = tmp;
  }

  const players: WerewolfPlayer[] = members.slice(0, 10).map((m, idx) => ({
    userId: m.userId,
    name: m.displayName,
    seat: idx + 1,
    role: roles[idx] ?? "villager",
    alive: true,
    isHuman: m.userId === humanUserId,
    suspicion: 10 + (idx % 3) * 5,
  }));

  return {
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
    seerChecks: [],
    pendingHumanAction: isHumanTurnForPhase(players, "night_guard"),
    lastNightDeaths: [],
    lastVotedOutId: null,
    winner: null,
    narratorLine: {
      en: "Night 1 falls. Guard, please open your eyes and protect one friend.",
      "zh-CN": "第 1 夜降临。守卫请睁眼，选择今晚要守护的朋友。",
      de: "Nacht 1 beginnt. Wächter, öffne die Augen und schütze eine Person.",
      id: "Malam 1 tiba. Penjaga, buka mata dan lindungi satu teman.",
    },
    globalAnalysis: {
      en: "AI Referee: 10 players active (3 Wolves vs 7 Good). Night 1 opening phase.",
      "zh-CN": "AI 裁判全局：10 人局已开盘（3 狼 vs 7 好人），进入第 1 夜守卫行动。",
      de: "KI-Schiedsrichter: 10 Spieler aktiv (3 Werwölfe vs. 7 Gute).",
      id: "Wasit AI: 10 pemain aktif (3 Serigala vs 7 Warga Baik).",
    },
    logs: [],
    stepCounter: 0,
  };
}

function isHumanTurnForPhase(players: WerewolfPlayer[], phase: WerewolfPhase): boolean {
  const human = players.find((p) => p.isHuman && p.alive);
  if (!human) {
    return false;
  }
  switch (phase) {
    case "night_guard":
      return human.role === "guard";
    case "night_wolf":
      return human.role === "werewolf";
    case "night_seer":
      return human.role === "seer";
    case "night_witch":
      return human.role === "witch";
    case "day_vote":
      return true;
    default:
      return false;
  }
}

function checkWinner(players: WerewolfPlayer[]): "good" | "werewolf" | null {
  const aliveWolves = players.filter((p) => p.alive && p.role === "werewolf").length;
  const aliveGood = players.filter((p) => p.alive && p.role !== "werewolf").length;
  if (aliveWolves === 0) {
    return "good";
  }
  if (aliveWolves >= aliveGood) {
    return "werewolf";
  }
  return null;
}

function makeLog(
  state: WerewolfGameState,
  visibility: "public" | "referee",
  text: LocalizedTextMap
): WerewolfLogEntry {
  return {
    id: `wlog-${state.round}-${state.stepCounter}-${state.logs.length}`,
    round: state.round,
    phase: state.phase,
    visibility,
    text,
  };
}

function pickAiTarget(
  candidates: WerewolfPlayer[],
  preferHighSuspicion: boolean,
  stepCounter: number
): WerewolfPlayer | undefined {
  if (candidates.length === 0) {
    return undefined;
  }
  const sorted = [...candidates].sort((a, b) =>
    preferHighSuspicion ? b.suspicion - a.suspicion : a.suspicion - b.suspicion
  );
  return sorted[stepCounter % Math.min(2, sorted.length)] ?? sorted[0];
}

function buildGlobalSummary(players: WerewolfPlayer[], round: number): LocalizedTextMap {
  const aliveWolves = players.filter((p) => p.alive && p.role === "werewolf").length;
  const aliveGood = players.filter((p) => p.alive && p.role !== "werewolf").length;
  const topSuspect = [...players]
    .filter((p) => p.alive)
    .sort((a, b) => b.suspicion - a.suspicion)[0];
  const suspectLabel = topSuspect ? `${topSuspect.name} (${topSuspect.suspicion})` : "-";

  return {
    en: `Round ${round} · Alive: ${aliveGood} Good vs ${aliveWolves} Wolves · Top Suspicion: ${suspectLabel}`,
    "zh-CN": `第 ${round} 轮 · 存活比：好人 ${aliveGood} vs 狼人 ${aliveWolves} · 最高疑点：${suspectLabel}`,
    de: `Runde ${round} · Lebend: ${aliveGood} Gute vs ${aliveWolves} Wölfe · Verdacht: ${suspectLabel}`,
    id: `Ronde ${round} · Hidup: ${aliveGood} Baik vs ${aliveWolves} Serigala · Paling Dicurigai: ${suspectLabel}`,
  };
}

export function stepWerewolfGame(
  prev: WerewolfGameState,
  humanTargetId?: string
): WerewolfGameState {
  if (prev.phase === "game_over") {
    return prev;
  }

  const players = prev.players.map((p) => ({ ...p }));
  const logs = [...prev.logs];
  const stepCounter = prev.stepCounter + 1;
  const findAlive = (id?: string | null) => players.find((p) => p.userId === id && p.alive);

  if (prev.phase === "night_guard") {
    const guard = players.find((p) => p.role === "guard" && p.alive);
    let chosen: WerewolfPlayer | undefined;
    if (guard) {
      const validTargets = players.filter((p) => p.alive && p.userId !== prev.lastGuardedId);
      chosen =
        (humanTargetId && guard.isHuman
          ? validTargets.find((p) => p.userId === humanTargetId)
          : undefined) ?? pickAiTarget(validTargets, false, stepCounter);
      if (chosen) {
        logs.push(
          makeLog(prev, "referee", {
            en: `Guard protected ${chosen.name}.`,
            "zh-CN": `守卫守护了 ${chosen.name}。`,
            de: `Wächter schützte ${chosen.name}.`,
            id: `Penjaga melindungi ${chosen.name}.`,
          })
        );
      }
    }

    const nextPhase: WerewolfPhase = "night_wolf";
    return {
      ...prev,
      players,
      logs,
      stepCounter,
      currentGuardId: chosen?.userId ?? null,
      lastGuardedId: chosen?.userId ?? prev.lastGuardedId,
      phase: nextPhase,
      pendingHumanAction: isHumanTurnForPhase(players, nextPhase),
      narratorLine: {
        en: "Guard closes eyes. Werewolves, wake up and pick tonight's target!",
        "zh-CN": "守卫请闭眼。狼人请睁眼，决定今晚袭击的目标！",
        de: "Wächter schläft ein. Werwölfe erwachen und wählen ihr Opfer!",
        id: "Penjaga tutup mata. Werewolf bangun dan pilih target malam ini!",
      },
      globalAnalysis: buildGlobalSummary(players, prev.round),
    };
  }

  if (prev.phase === "night_wolf") {
    const wolves = players.filter((p) => p.role === "werewolf" && p.alive);
    const humanWolf = wolves.find((p) => p.isHuman);
    const nonWolves = players.filter((p) => p.alive && p.role !== "werewolf");
    const chosen =
      (humanTargetId && humanWolf
        ? nonWolves.find((p) => p.userId === humanTargetId)
        : undefined) ??
      pickAiTarget(
        nonWolves.filter((p) => p.role === "seer" || p.role === "witch").length > 0 &&
          stepCounter % 2 === 0
          ? nonWolves
          : nonWolves,
        false,
        stepCounter
      );

    if (chosen) {
      logs.push(
        makeLog(prev, "referee", {
          en: `Werewolves targeted ${chosen.name}.`,
          "zh-CN": `狼人今晚选择袭击 ${chosen.name}。`,
          de: `Werwölfe wählten ${chosen.name}.`,
          id: `Werewolf menargetkan ${chosen.name}.`,
        })
      );
    }

    const nextPhase: WerewolfPhase = "night_seer";
    return {
      ...prev,
      players,
      logs,
      stepCounter,
      currentWolfTargetId: chosen?.userId ?? null,
      phase: nextPhase,
      pendingHumanAction: isHumanTurnForPhase(players, nextPhase),
      narratorLine: {
        en: "Werewolves close eyes. Seer, wake up and inspect one player.",
        "zh-CN": "狼人请闭眼。预言家请睁眼，查验一位玩家的身份。",
        de: "Werwölfe schlafen ein. Seherin, wache auf und prüfe jemanden.",
        id: "Werewolf tutup mata. Peramal bangun dan periksa satu pemain.",
      },
      globalAnalysis: buildGlobalSummary(players, prev.round),
    };
  }

  if (prev.phase === "night_seer") {
    const seer = players.find((p) => p.role === "seer" && p.alive);
    const seerChecks = [...prev.seerChecks];
    if (seer) {
      const checkedIds = new Set(seerChecks.map((c) => c.targetId));
      const candidates = players.filter(
        (p) => p.alive && p.userId !== seer.userId && !checkedIds.has(p.userId)
      );
      const fallbackPool = players.filter((p) => p.alive && p.userId !== seer.userId);
      const target =
        (humanTargetId && seer.isHuman
          ? fallbackPool.find((p) => p.userId === humanTargetId)
          : undefined) ?? pickAiTarget(candidates.length > 0 ? candidates : fallbackPool, true, stepCounter);

      if (target) {
        const isWolf = target.role === "werewolf";
        seerChecks.push({ targetId: target.userId, targetName: target.name, isWolf });
        target.suspicion = isWolf ? Math.min(99, target.suspicion + 45) : Math.max(0, target.suspicion - 20);
        logs.push(
          makeLog(prev, "referee", {
            en: `Seer inspected ${target.name}: ${isWolf ? "WEREWOLF" : "Good"}.`,
            "zh-CN": `预言家查验了 ${target.name}：结果是【${isWolf ? "狼人" : "好人"}】。`,
            de: `Seherin prüfte ${target.name}: ${isWolf ? "WERWOLF" : "Gut"}.`,
            id: `Peramal memeriksa ${target.name}: ${isWolf ? "WEREWOLF" : "Baik"}.`,
          })
        );
      }
    }

    const nextPhase: WerewolfPhase = "night_witch";
    return {
      ...prev,
      players,
      logs,
      stepCounter,
      seerChecks,
      phase: nextPhase,
      pendingHumanAction: isHumanTurnForPhase(players, nextPhase),
      narratorLine: {
        en: "Seer closes eyes. Witch, wake up and decide whether to use antidote or poison.",
        "zh-CN": "预言家请闭眼。女巫请睁眼，决定是否使用解药或毒药。",
        de: "Seherin schläft ein. Hexe, entscheide über Heiltrank oder Gift.",
        id: "Peramal tutup mata. Penyihir bangun dan tentukan ramuanmu.",
      },
      globalAnalysis: buildGlobalSummary(players, prev.round),
    };
  }

  if (prev.phase === "night_witch") {
    const witch = players.find((p) => p.role === "witch" && p.alive);
    let witchSaveUsed = prev.witchSaveUsed;
    let witchPoisonUsed = prev.witchPoisonUsed;
    let currentWitchSaved = false;
    let currentWitchPoisonTargetId: string | null = null;

    if (witch) {
      if (witch.isHuman && humanTargetId) {
        if (humanTargetId === "SAVE" && !witchSaveUsed && prev.currentWolfTargetId) {
          witchSaveUsed = true;
          currentWitchSaved = true;
        } else if (humanTargetId !== "SKIP" && !witchPoisonUsed) {
          const poisonTarget = findAlive(humanTargetId);
          if (poisonTarget) {
            witchPoisonUsed = true;
            currentWitchPoisonTargetId = poisonTarget.userId;
          }
        }
      } else {
        // AI witch logic: save on round 1 if not already guarded, or poison high-suspicion player in round >= 2
        if (!witchSaveUsed && prev.currentWolfTargetId && prev.round === 1) {
          witchSaveUsed = true;
          currentWitchSaved = true;
        } else if (!witchPoisonUsed && prev.round >= 2) {
          const suspect = pickAiTarget(
            players.filter((p) => p.alive && p.userId !== witch.userId && p.suspicion >= 50),
            true,
            stepCounter
          );
          if (suspect) {
            witchPoisonUsed = true;
            currentWitchPoisonTargetId = suspect.userId;
          }
        }
      }
    }

    // Resolve night deaths
    const nightDeathNames: string[] = [];
    const wolfTarget = findAlive(prev.currentWolfTargetId);
    if (wolfTarget) {
      const guarded = prev.currentGuardId === wolfTarget.userId;
      // Classic rule: Guard + Witch Save on same player = double-kill ("同守同救")
      const survives = (guarded && !currentWitchSaved) || (!guarded && currentWitchSaved);
      if (!survives) {
        wolfTarget.alive = false;
        nightDeathNames.push(wolfTarget.name);
      }
    }

    const poisonedTarget = findAlive(currentWitchPoisonTargetId);
    if (poisonedTarget && poisonedTarget.alive) {
      poisonedTarget.alive = false;
      nightDeathNames.push(poisonedTarget.name);
    }

    // Hunter shot if eliminated by wolves (not poisoned)
    const deadHunter = players.find(
      (p) =>
        p.role === "hunter" &&
        !p.alive &&
        nightDeathNames.includes(p.name) &&
        p.userId !== currentWitchPoisonTargetId
    );
    if (deadHunter) {
      const shotTarget = pickAiTarget(
        players.filter((p) => p.alive),
        true,
        stepCounter
      );
      if (shotTarget) {
        shotTarget.alive = false;
        nightDeathNames.push(`${shotTarget.name} (Hunter)`);
      }
    }

    const dawnMsg: LocalizedTextMap =
      nightDeathNames.length === 0
        ? {
            en: "Dawn breaks! Last night was peaceful — nobody was eliminated!",
            "zh-CN": "天亮了！昨晚是个平安夜，无人出局！",
            de: "Der Morgen bricht an! Friedliche Nacht — niemand schied aus!",
            id: "Pagi tiba! Semalam damai — tidak ada yang tereliminasi!",
          }
        : {
            en: `Dawn breaks! Eliminated last night: ${nightDeathNames.join(", ")}.`,
            "zh-CN": `天亮了！昨晚出局的玩家是：${nightDeathNames.join("、")}。`,
            de: `Der Morgen bricht an! Ausgeschieden: ${nightDeathNames.join(", ")}.`,
            id: `Pagi tiba! Tereliminasi semalam: ${nightDeathNames.join(", ")}.`,
          };

    logs.push(makeLog(prev, "public", dawnMsg));

    const winner = checkWinner(players);
    if (winner) {
      return {
        ...prev,
        players,
        logs,
        stepCounter,
        witchSaveUsed,
        witchPoisonUsed,
        currentWitchSaved,
        currentWitchPoisonTargetId,
        lastNightDeaths: nightDeathNames,
        phase: "game_over",
        pendingHumanAction: false,
        winner,
        narratorLine: {
          en: winner === "good" ? "Game Over! The Good Village wins!" : "Game Over! Werewolves win!",
          "zh-CN": winner === "good" ? "游戏结束！好人阵营获胜！" : "游戏结束！狼人阵营获胜！",
          de: winner === "good" ? "Spielende! Die Guten gewinnen!" : "Spielende! Die Werwölfe gewinnen!",
          id: winner === "good" ? "Permainan Selesai! Warga Baik menang!" : "Permainan Selesai! Werewolf menang!",
        },
        globalAnalysis: buildGlobalSummary(players, prev.round),
      };
    }

    return {
      ...prev,
      players,
      logs,
      stepCounter,
      witchSaveUsed,
      witchPoisonUsed,
      currentWitchSaved,
      currentWitchPoisonTargetId,
      lastNightDeaths: nightDeathNames,
      phase: "dawn_announce",
      pendingHumanAction: false,
      narratorLine: dawnMsg,
      globalAnalysis: buildGlobalSummary(players, prev.round),
    };
  }

  if (prev.phase === "dawn_announce") {
    // AI friends raise suspicion subtly based on night outcome
    for (const p of players) {
      if (p.alive && p.role === "werewolf") {
        p.suspicion = Math.min(95, p.suspicion + 14);
      } else if (p.alive) {
        p.suspicion = Math.min(85, p.suspicion + 5);
      }
    }
    const discussLine: LocalizedTextMap = {
      en: `Day ${prev.round} Discussion: Friends are exchanging clues. AI Referee tracks voting patterns.`,
      "zh-CN": `第 ${prev.round} 天发言推理：朋友们正在激烈盘逻辑，AI 裁判实时记录疑点变化。`,
      de: `Tag ${prev.round} Diskussion: Alle tauschen Hinweise aus.`,
      id: `Diskusi Hari ${prev.round}: Semua bertukar petunjuk sebelum voting.`,
    };
    logs.push(makeLog(prev, "public", discussLine));

    return {
      ...prev,
      players,
      logs,
      stepCounter,
      phase: "day_discuss",
      pendingHumanAction: false,
      narratorLine: discussLine,
      globalAnalysis: buildGlobalSummary(players, prev.round),
    };
  }

  if (prev.phase === "day_discuss") {
    const nextPhase: WerewolfPhase = "day_vote";
    return {
      ...prev,
      players,
      logs,
      stepCounter,
      phase: nextPhase,
      pendingHumanAction: isHumanTurnForPhase(players, nextPhase),
      narratorLine: {
        en: `Day ${prev.round} Vote: Choose who should be exiled today.`,
        "zh-CN": `第 ${prev.round} 天投票放逐：请选出今天你认为最可疑的玩家！`,
        de: `Tag ${prev.round} Abstimmung: Wen wählt ihr heute raus?`,
        id: `Voting Hari ${prev.round}: Pilih pemain yang ingin dieliminasi.`,
      },
      globalAnalysis: buildGlobalSummary(players, prev.round),
    };
  }

  if (prev.phase === "day_vote") {
    const alivePlayers = players.filter((p) => p.alive);
    const votes = new Map<string, number>();

    for (const voter of alivePlayers) {
      let target: WerewolfPlayer | undefined;
      if (voter.isHuman && humanTargetId) {
        target = alivePlayers.find((p) => p.userId === humanTargetId && p.userId !== voter.userId);
      }
      if (!target) {
        const pool = alivePlayers.filter((p) => p.userId !== voter.userId);
        // Wolves try to vote non-wolves; good players vote highest suspicion
        const preferred =
          voter.role === "werewolf"
            ? pool.filter((p) => p.role !== "werewolf")
            : pool;
        target = pickAiTarget(preferred.length > 0 ? preferred : pool, voter.role !== "werewolf", stepCounter);
      }
      if (target) {
        votes.set(target.userId, (votes.get(target.userId) ?? 0) + 1);
      }
    }

    let exiled: WerewolfPlayer | undefined;
    let bestCount = -1;
    for (const [uid, cnt] of votes.entries()) {
      if (cnt > bestCount) {
        bestCount = cnt;
        exiled = alivePlayers.find((p) => p.userId === uid);
      }
    }

    if (exiled) {
      exiled.alive = false;
    }

    const voteMsg: LocalizedTextMap = exiled
      ? {
          en: `Vote Result: ${exiled.name} was exiled (${bestCount} votes).`,
          "zh-CN": `投票结果：${exiled.name} 以 ${bestCount} 票被放逐出局。`,
          de: `Ergebnis: ${exiled.name} wurde mit ${bestCount} Stimmen verbannt.`,
          id: `Hasil Voting: ${exiled.name} tereliminasi (${bestCount} suara).`,
        }
      : {
          en: "Vote tied — nobody was exiled today.",
          "zh-CN": "投票平票，今天无人被放逐。",
          de: "Unentschieden — niemand wurde verbannt.",
          id: "Suara seri — tidak ada yang tereliminasi hari ini.",
        };

    logs.push(makeLog(prev, "public", voteMsg));

    const winner = checkWinner(players);
    if (winner) {
      return {
        ...prev,
        players,
        logs,
        stepCounter,
        lastVotedOutId: exiled?.userId ?? null,
        phase: "game_over",
        pendingHumanAction: false,
        winner,
        narratorLine: {
          en: winner === "good" ? "Game Over! The Good Village wins!" : "Game Over! Werewolves win!",
          "zh-CN": winner === "good" ? "游戏结束！好人阵营获胜！" : "游戏结束！狼人阵营获胜！",
          de: winner === "good" ? "Spielende! Die Guten gewinnen!" : "Spielende! Die Werwölfe gewinnen!",
          id: winner === "good" ? "Permainan Selesai! Warga Baik menang!" : "Permainan Selesai! Werewolf menang!",
        },
        globalAnalysis: buildGlobalSummary(players, prev.round),
      };
    }

    return {
      ...prev,
      players,
      logs,
      stepCounter,
      lastVotedOutId: exiled?.userId ?? null,
      phase: "vote_result",
      pendingHumanAction: false,
      narratorLine: voteMsg,
      globalAnalysis: buildGlobalSummary(players, prev.round),
    };
  }

  // vote_result -> next round night_guard
  const nextRound = prev.round + 1;
  const nextPhase: WerewolfPhase = "night_guard";
  return {
    ...prev,
    round: nextRound,
    players,
    logs,
    stepCounter,
    currentGuardId: null,
    currentWolfTargetId: null,
    currentWitchSaved: false,
    currentWitchPoisonTargetId: null,
    phase: nextPhase,
    pendingHumanAction: isHumanTurnForPhase(players, nextPhase),
    narratorLine: {
      en: `Night ${nextRound} falls. Guard, wake up and choose whom to protect.`,
      "zh-CN": `第 ${nextRound} 夜降临。守卫请睁眼，选择今晚要守护的玩家。`,
      de: `Nacht ${nextRound} beginnt. Wächter, schütze jemanden.`,
      id: `Malam ${nextRound} tiba. Penjaga, pilih pemain untuk dilindungi.`,
    },
    globalAnalysis: buildGlobalSummary(players, nextRound),
  };
}
