import type { GameKind } from "./arenaSession";
import type { WerewolfPhase, WerewolfRole } from "./werewolfEngine";

export type GameBackdropId =
  | "werewolf_night"
  | "werewolf_day"
  | "undercover_lounge"
  | "missions_party"
  | "trivia_stage";

export type GameBgmTrackId =
  | "lobby"
  | "werewolf_night"
  | "werewolf_day"
  | "undercover"
  | "party_upbeat";

export type GameSfxId =
  | "night_fall"
  | "wolf_howl"
  | "seer_chime"
  | "dawn_bell"
  | "vote_gavel"
  | "card_flip"
  | "victory";

export interface RoleVisualMeta {
  imageUrl: string;
  labelKey: string;
  abilityKey: string;
  faction: "werewolf" | "good";
}

export const GAME_CARD_BACK_URL = "/assets/games/roles/card-back.webp";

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
  party_upbeat: {
    url: "/assets/games/audio/bgm-party-upbeat.mp3",
    titleKey: "games.track.partyUpbeat",
  },
};

export const GAME_SFX_CLIPS: Record<GameSfxId, string> = {
  night_fall: "/assets/games/audio/sfx-night-fall.mp3",
  wolf_howl: "/assets/games/audio/sfx-wolf-howl.mp3",
  seer_chime: "/assets/games/audio/sfx-seer-chime.mp3",
  dawn_bell: "/assets/games/audio/sfx-dawn-bell.mp3",
  vote_gavel: "/assets/games/audio/sfx-vote-gavel.mp3",
  card_flip: "/assets/games/audio/sfx-card-flip.mp3",
  victory: "/assets/games/audio/sfx-victory.mp3",
};

export function resolveBackdropForState(
  activeGame: GameKind | null,
  wolfPhase?: WerewolfPhase
): GameBackdropId {
  if (activeGame === "werewolf") {
    if (
      wolfPhase === "night_guard" ||
      wolfPhase === "night_wolf" ||
      wolfPhase === "night_seer" ||
      wolfPhase === "night_witch"
    ) {
      return "werewolf_night";
    }
    return "werewolf_day";
  }
  if (activeGame === "undercover") {
    return "undercover_lounge";
  }
  if (activeGame === "trivia") {
    return "trivia_stage";
  }
  return "missions_party";
}

export function resolveBgmForState(
  activeGame: GameKind | null,
  wolfPhase?: WerewolfPhase
): GameBgmTrackId {
  if (!activeGame) {
    return "lobby";
  }
  if (activeGame === "werewolf") {
    if (
      wolfPhase === "night_guard" ||
      wolfPhase === "night_wolf" ||
      wolfPhase === "night_seer" ||
      wolfPhase === "night_witch"
    ) {
      return "werewolf_night";
    }
    return "werewolf_day";
  }
  if (activeGame === "undercover") {
    return "undercover";
  }
  return "party_upbeat";
}

export function resolvePhaseSfx(
  activeGame: GameKind | null,
  prevPhase: string | null,
  nextPhase: string | null
): GameSfxId | null {
  if (!activeGame || !nextPhase || prevPhase === nextPhase) {
    return null;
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
      case "dawn_announce":
        return "dawn_bell";
      case "day_vote":
        return "vote_gavel";
      default:
        return null;
    }
  }
  if (activeGame === "undercover" && nextPhase === "vote") {
    return "vote_gavel";
  }
  return null;
}
