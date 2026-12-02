import type { GameKind, UndercoverPhase, WerewolfPhase, WerewolfRole } from "@domain/gameViews";

export type GameBackdropId =
  | "werewolf_night"
  | "werewolf_day"
  | "undercover_lounge"
  | "undercover_vote"
  | "draw_guess_studio"
  | "draw_chain_studio"
  | "co_draw_studio"
  | "missions_party"
  | "trivia_stage";

export type GameBgmTrackId =
  | "lobby"
  | "werewolf_night"
  | "werewolf_day"
  | "undercover"
  | "undercover_vote"
  | "party_upbeat"
  | "missions_party";

export type GameSfxId =
  | "night_fall"
  | "wolf_howl"
  | "seer_chime"
  | "dawn_bell"
  | "vote_gavel"
  | "card_flip"
  | "clue_turn"
  | "spy_reveal"
  | "mission_join"
  | "mission_complete"
  | "countdown_go"
  | "victory"
  | "suspense"
  | "award_chime"
  | "award_fanfare";

export interface RoleVisualMeta {
  imageUrl: string;
  labelKey: string;
  abilityKey: string;
  faction: "werewolf" | "good";
}

export const GAME_CARD_BACK_URL = "/assets/games/roles/card-back.webp";
export const MISSIONS_ASSETS = {
  photoGoal: "/assets/games/missions/photo-goal.svg",
  messageGoal: "/assets/games/missions/message-goal.svg",
  wordGoal: "/assets/games/missions/message-goal.svg",
  countdownGoal: "/assets/games/missions/photo-goal.svg",
};

export function missionAssetForId(id: string): string {
  if (id.includes("photo")) return MISSIONS_ASSETS.photoGoal;
  if (id.includes("message")) return MISSIONS_ASSETS.messageGoal;
  if (id.includes("word")) return MISSIONS_ASSETS.wordGoal;
  return MISSIONS_ASSETS.countdownGoal;
}
export const UNDERCOVER_CARD_BACK_URL = "/assets/games/roles/undercover-card-back.webp";
export const UNDERCOVER_WORD_CARD_URL = "/assets/games/roles/undercover-word-card.webp";

export const WEREWOLF_ROLE_ASSETS: Record<WerewolfRole, RoleVisualMeta> = {
  werewolf: {
    imageUrl: "/assets/games/roles/werewolf.webp",
    labelKey: "games.role.werewolf",
    abilityKey: "games.ability.werewolf",
    faction: "werewolf",
  },
  seer: {
    imageUrl: "/assets/games/roles/seer.webp",
    labelKey: "games.role.seer",
    abilityKey: "games.ability.seer",
    faction: "good",
  },
  witch: {
    imageUrl: "/assets/games/roles/witch.webp",
    labelKey: "games.role.witch",
    abilityKey: "games.ability.witch",
    faction: "good",
  },
  guard: {
    imageUrl: "/assets/games/roles/guard.webp",
    labelKey: "games.role.guard",
    abilityKey: "games.ability.guard",
    faction: "good",
  },
  hunter: {
    imageUrl: "/assets/games/roles/hunter.webp",
    labelKey: "games.role.hunter",
    abilityKey: "games.ability.hunter",
    faction: "good",
  },
  villager: {
    imageUrl: "/assets/games/roles/villager.webp",
    labelKey: "games.role.villager",
    abilityKey: "games.ability.villager",
    faction: "good",
  },
};

export const UNDERCOVER_ROLE_ASSETS: Record<
  "civilian" | "undercover",
  { imageUrl: string; labelKey: string }
> = {
  civilian: {
    imageUrl: "/assets/games/roles/undercover-civilian.webp",
    labelKey: "games.role.civilian",
  },
  undercover: {
    imageUrl: "/assets/games/roles/undercover-spy.webp",
    labelKey: "games.role.undercover",
  },
};

export const GAME_BACKGROUNDS: Record<GameBackdropId, string> = {
  werewolf_night: "/assets/games/backgrounds/werewolf-night.webp",
  werewolf_day: "/assets/games/backgrounds/werewolf-day.webp",
  undercover_lounge: "/assets/games/backgrounds/undercover-lounge.webp",
  undercover_vote: "/assets/games/backgrounds/undercover-vote.webp",
  draw_guess_studio: "/assets/games/backgrounds/draw-guess-studio.webp",
  draw_chain_studio: "/assets/games/backgrounds/draw-chain-studio.webp",
  co_draw_studio: "/assets/games/backgrounds/co-draw-studio.webp",
  missions_party: "/assets/games/backgrounds/missions-party.webp",
  trivia_stage: "/assets/games/backgrounds/trivia-stage.webp",
};

export const GAME_BGM_TRACKS: Record<GameBgmTrackId, { url: string; titleKey: string }> = {
  lobby: {
    url: "/assets/games/audio/bgm-lobby.mp3",
    titleKey: "games.track.lobby",
  },
  werewolf_night: {
    url: "/assets/games/audio/bgm-werewolf-night.mp3",
    titleKey: "games.track.werewolfNight",
  },
  werewolf_day: {
    url: "/assets/games/audio/bgm-werewolf-day.mp3",
    titleKey: "games.track.werewolfDay",
  },
  undercover: {
    url: "/assets/games/audio/bgm-undercover.mp3",
    titleKey: "games.track.undercover",
  },
  undercover_vote: {
    url: "/assets/games/audio/bgm-undercover-vote.mp3",
    titleKey: "games.track.undercoverVote",
  },
  party_upbeat: {
    url: "/assets/games/audio/bgm-party-upbeat.mp3",
    titleKey: "games.track.partyUpbeat",
  },
  missions_party: {
    url: "/assets/games/audio/bgm-missions-party.mp3",
    titleKey: "games.track.missionsParty",
  },
};

export const GAME_SFX_CLIPS: Record<GameSfxId, string> = {
  night_fall: "/assets/games/audio/sfx-night-fall.mp3",
  wolf_howl: "/assets/games/audio/sfx-wolf-howl.mp3",
  seer_chime: "/assets/games/audio/sfx-seer-chime.mp3",
  dawn_bell: "/assets/games/audio/sfx-dawn-bell.mp3",
  vote_gavel: "/assets/games/audio/sfx-vote-gavel.mp3",
  card_flip: "/assets/games/audio/sfx-card-flip.mp3",
  clue_turn: "/assets/games/audio/sfx-clue-turn.mp3",
  spy_reveal: "/assets/games/audio/sfx-spy-reveal.mp3",
  mission_join: "/assets/games/audio/sfx-mission-join.wav",
  mission_complete: "/assets/games/audio/sfx-mission-complete.wav",
  countdown_go: "/assets/games/audio/sfx-countdown-go.wav",
  victory: "/assets/games/audio/sfx-victory.mp3",
  suspense: "/assets/games/audio/sfx-reveal-suspense.wav",
  award_chime: "/assets/games/audio/sfx-award-chime.wav",
  award_fanfare: "/assets/games/audio/sfx-award-fanfare.wav",
};

export function resolveBackdropForState(
  activeGame: GameKind | null,
  phase?: WerewolfPhase | UndercoverPhase
): GameBackdropId {
  if (activeGame === "werewolf") {
    if (phase === "role_reveal" || phase?.startsWith("night_")) {
      return "werewolf_night";
    }
    return "werewolf_day";
  }
  if (activeGame === "undercover") {
    if (phase === "vote" || phase === "game_over") {
      return "undercover_vote";
    }
    return "undercover_lounge";
  }
  if (activeGame === "draw_guess") {
    return "draw_guess_studio";
  }
  if (activeGame === "draw_chain") {
    return "draw_chain_studio";
  }
  if (activeGame === "co_draw") {
    return "co_draw_studio";
  }
  if (activeGame === "trivia") {
    return "trivia_stage";
  }
  return "missions_party";
}

export function resolveBgmForState(
  activeGame: GameKind | null,
  phase?: WerewolfPhase | UndercoverPhase
): GameBgmTrackId {
  if (!activeGame) {
    return "lobby";
  }
  if (activeGame === "werewolf") {
    if (phase === "role_reveal" || phase?.startsWith("night_")) {
      return "werewolf_night";
    }
    return "werewolf_day";
  }
  if (activeGame === "undercover") {
    if (phase === "vote") {
      return "undercover_vote";
    }
    return "undercover";
  }
  return activeGame === "missions" ? "missions_party" : "party_upbeat";
}

export function resolvePhaseSfx(
  activeGame: GameKind | null,
  prevPhase: string | null,
  nextPhase: string | null
): GameSfxId | null {
  if (!activeGame || !nextPhase || prevPhase === nextPhase) {
    return null;
  }
  if (activeGame === "undercover") {
    switch (nextPhase) {
      case "clue":
        return "clue_turn";
      case "vote":
        return "vote_gavel";
      case "game_over":
        return "spy_reveal";
      default:
        return null;
    }
  }
  // The chain reveal and the award show bring their own sounds.
  if (activeGame === "draw_guess") {
    return nextPhase === "round_reveal" ? "mission_complete" : null;
  }
  if (activeGame === "draw_chain") {
    return null;
  }
  if (activeGame === "co_draw") {
    if (nextPhase === "game_over") return "victory";
    return null;
  }
  if (activeGame === "missions" && nextPhase === "game_over") {
    return "victory";
  }
  if (nextPhase === "game_over") {
    return "victory";
  }
  if (activeGame === "werewolf") {
    switch (nextPhase) {
      case "night_guard":
        return "night_fall";
      case "night_wolf":
        return "wolf_howl";
      case "night_seer":
        return "seer_chime";
      case "day_discuss":
        return "dawn_bell";
      case "day_vote":
        return "vote_gavel";
      default:
        return null;
    }
  }
  return null;
}
