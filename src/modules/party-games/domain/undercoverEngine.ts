import type { LocalizedTextMap, RoomMember, UndercoverWordPair } from "@domain/types";

export type UndercoverPhase = "peek" | "clue_round" | "vote" | "reveal" | "game_over";

export interface UndercoverPlayer {
  userId: string;
  name: string;
  seat: number;
  role: "civilian" | "undercover";
  alive: boolean;
  isHuman: boolean;
  clues: string[];
}

export interface UndercoverGameState {
  round: number;
  phase: UndercoverPhase;
  wordPair: UndercoverWordPair;
  players: UndercoverPlayer[];
  winner: "civilian" | "undercover" | null;
  lastEliminatedName: string | null;
  lastEliminatedRole: "civilian" | "undercover" | null;
  narratorLine: LocalizedTextMap;
  globalAnalysis: LocalizedTextMap;
  stepCounter: number;
}

const CIVILIAN_CLUES = [
  "Sweet & popular at gatherings",
  "Many toppings available",
  "Refreshing cup with friends",
];
const UNDERCOVER_CLUES = [
  "Roasted aroma, pairs with milk",
  "Great morning pick-me-up",
  "Served chilled with ice",
];

export function createUndercoverGame(
  members: RoomMember[],
  humanUserId: string,
  wordPair: UndercoverWordPair,
  undercoverSeats: number[] = [2, 5]
): UndercoverGameState {
  const players: UndercoverPlayer[] = members.slice(0, 8).map((m, idx) => ({
    userId: m.userId,
    name: m.displayName,
    seat: idx + 1,
    role: undercoverSeats.includes(idx + 1) ? "undercover" : "civilian",
    alive: true,
    isHuman: m.userId === humanUserId,
    clues: [],
  }));

  return {
    round: 1,
    phase: "peek",
    wordPair,
    players,
    winner: null,
    lastEliminatedName: null,
    lastEliminatedRole: null,
    narratorLine: {
      en: "Cards dealt! Hold to peek your secret word in your own language.",
      "zh-CN": "词卡已发放！请长按查看你母语版本的词汇，注意防偷窥。",
      de: "Karten verteilt! Halte gedrückt, um dein geheimes Wort zu sehen.",
      id: "Kartu dibagikan! Tahan untuk mengintip katamu dalam bahasamu sendiri.",
    },
    globalAnalysis: {
      en: "AI Referee: 8 players (6 Civilians vs 2 Undercovers). Four-language word alignment active.",
      "zh-CN": "AI 裁判全局：8 人局已开盘（6 平民 vs 2 卧底），四语词卡已对齐。",
      de: "KI-Schiedsrichter: 8 Spieler (6 Zivilisten vs. 2 Undercover).",
      id: "Wasit AI: 8 pemain (6 Warga vs 2 Penyamar).",
    },
    stepCounter: 0,
  };
}

function evaluateUndercoverWinner(players: UndercoverPlayer[]): "civilian" | "undercover" | null {
  const aliveUndercover = players.filter((p) => p.alive && p.role === "undercover").length;
  const aliveCivilian = players.filter((p) => p.alive && p.role === "civilian").length;
  if (aliveUndercover === 0) {
    return "civilian";
  }
  if (aliveUndercover >= aliveCivilian || players.filter((p) => p.alive).length <= 2) {
    return "undercover";
  }
  return null;
}

export function stepUndercoverGame(
  prev: UndercoverGameState,
  options?: { humanClue?: string; humanVoteTargetId?: string }
): UndercoverGameState {
  if (prev.phase === "game_over") {
    return prev;
  }
  const players = prev.players.map((p) => ({ ...p, clues: [...p.clues] }));
  const stepCounter = prev.stepCounter + 1;

  if (prev.phase === "peek") {
    for (const p of players) {
      if (!p.alive) {
        continue;
      }
      if (p.isHuman) {
        p.clues.push(options?.humanClue?.trim() || "Classic party favorite");
      } else {
        const pool = p.role === "undercover" ? UNDERCOVER_CLUES : CIVILIAN_CLUES;
        p.clues.push(pool[(prev.round + p.seat) % pool.length]!);
      }
    }
    return {
      ...prev,
      players,
      stepCounter,
      phase: "clue_round",
      narratorLine: {
        en: `Round ${prev.round}: Everyone shared a clue! Review all descriptions before voting.`,
        "zh-CN": `第 ${prev.round} 轮发言结束！大家已给出线索，准备进入全员投票。`,
        de: `Runde ${prev.round}: Alle Hinweise sind da — gleich wird abgestimmt.`,
        id: `Ronde ${prev.round}: Semua petunjuk terkumpul — bersiap voting!`,
      },
      globalAnalysis: {
        en: `AI Referee: Analyzing ${players.filter((p) => p.alive).length} clues for subtle outliers.`,
        "zh-CN": `AI 裁判推理：正在比对 ${players.filter((p) => p.alive).length} 位存活玩家的描述差异。`,
        de: "KI-Schiedsrichter analysiert die Hinweise auf Ausreißer.",
        id: "Wasit AI menganalisis perbedaan deskripsi antar pemain.",
      },
    };
  }

  if (prev.phase === "clue_round") {
    return {
      ...prev,
      players,
      stepCounter,
      phase: "vote",
      narratorLine: {
        en: `Round ${prev.round} Vote: Pick the player whose clue sounds most suspicious!`,
        "zh-CN": `第 ${prev.round} 轮投票：选出描述最像卧底的那位朋友！`,
        de: `Runde ${prev.round} Abstimmung: Wer klingt am verdächtigsten?`,
        id: `Voting Ronde ${prev.round}: Pilih pemain yang paling mencurigakan!`,
      },
    };
  }

  if (prev.phase === "vote") {
    const alive = players.filter((p) => p.alive);
    const votes = new Map<string, number>();

    for (const voter of alive) {
      let target: UndercoverPlayer | undefined;
      if (voter.isHuman && options?.humanVoteTargetId) {
        target = alive.find((p) => p.userId === options.humanVoteTargetId && p.userId !== voter.userId);
      }
      if (!target) {
        const pool = alive.filter((p) => p.userId !== voter.userId);
        // Civilians lean toward voting undercover; undercovers vote civilians
        const preferred =
          voter.role === "civilian"
            ? pool.filter((p) => p.role === "undercover")
            : pool.filter((p) => p.role === "civilian");
        const pickFrom = preferred.length > 0 ? preferred : pool;
        target = pickFrom[stepCounter % pickFrom.length] ?? pool[0];
      }
      if (target) {
        votes.set(target.userId, (votes.get(target.userId) ?? 0) + 1);
      }
    }

    let eliminated: UndercoverPlayer | undefined;
    let maxVotes = -1;
    for (const [uid, cnt] of votes.entries()) {
      if (cnt > maxVotes) {
        maxVotes = cnt;
        eliminated = alive.find((p) => p.userId === uid);
      }
    }
    if (eliminated) {
      eliminated.alive = false;
    }

    const winner = evaluateUndercoverWinner(players);
    if (winner) {
      return {
        ...prev,
        players,
        stepCounter,
        phase: "game_over",
        winner,
        lastEliminatedName: eliminated?.name ?? null,
        lastEliminatedRole: eliminated?.role ?? null,
        narratorLine: {
          en: winner === "civilian" ? "Game Over! Civilians found all Undercovers!" : "Game Over! The Undercover survived!",
          "zh-CN": winner === "civilian" ? "游戏结束！平民成功找出全部卧底！" : "游戏结束！卧底成功隐匿获胜！",
          de: winner === "civilian" ? "Spielende! Zivilisten gewinnen!" : "Spielende! Undercover gewinnt!",
          id: winner === "civilian" ? "Permainan Selesai! Warga menang!" : "Permainan Selesai! Penyamar menang!",
        },
        globalAnalysis: {
          en: `Final reveal: ${eliminated?.name ?? "-"} was ${eliminated?.role ?? "-"}.`,
          "zh-CN": `终局揭晓：最后出局的 ${eliminated?.name ?? "-"} 身份是【${eliminated?.role === "undercover" ? "卧底" : "平民"}】。`,
          de: `Auflösung: ${eliminated?.name ?? "-"} war ${eliminated?.role ?? "-"}.`,
          id: `Terungkap: ${eliminated?.name ?? "-"} adalah ${eliminated?.role ?? "-"}.`,
        },
      };
    }

    return {
      ...prev,
      players,
      stepCounter,
      phase: "reveal",
      lastEliminatedName: eliminated?.name ?? null,
      lastEliminatedRole: eliminated?.role ?? null,
      narratorLine: {
        en: `${eliminated?.name ?? "Someone"} was eliminated — the game continues!`,
        "zh-CN": `${eliminated?.name ?? "一名玩家"} 被票出局，游戏继续进入下一轮！`,
        de: `${eliminated?.name ?? "Jemand"} schied aus — weiter geht's!`,
        id: `${eliminated?.name ?? "Seseorang"} tereliminasi — lanjut ronde berikutnya!`,
      },
    };
  }

  // reveal -> next round peek
  return {
    ...prev,
    round: prev.round + 1,
    players,
    stepCounter,
    phase: "peek",
    narratorLine: {
      en: `Round ${prev.round + 1} starts! Prepare a sharper clue.`,
      "zh-CN": `第 ${prev.round + 1} 轮开始！请给出更巧妙的新线索。`,
      de: `Runde ${prev.round + 1} startet!`,
      id: `Ronde ${prev.round + 1} dimulai!`,
    },
  };
}
