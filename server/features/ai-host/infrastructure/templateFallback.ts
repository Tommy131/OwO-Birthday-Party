import type { SupportedLocale } from "../../auth/domain/types.js";
import type { GameProgressSnapshot } from "../domain/ports.js";

const TEMPLATES: Record<SupportedLocale, Record<string, string>> = {
  en: {
    night: "Round {{round}}: Night falls over the party. Everyone close your eyes and wait for your secret cue.",
    day: "Round {{round}}: Dawn breaks! {{alive}} players remain in the game. Let the discussion begin!",
    vote: "Round {{round}}: Time to cast your votes. Trust your instincts!",
    game_over: "Game over after round {{round}}! {{winner}} {{alive}} players made it to the end. Out along the way: {{eliminated}}. Well played, everyone!",
    default: "Round {{round}} ({{phase}}): {{alive}} players still standing!",
  },
  "zh-CN": {
    night: "第 {{round}} 轮：夜幕降临，请所有朋友闭上双眼，留意各自手机上的秘密唤醒提示。",
    day: "第 {{round}} 轮：天亮了！目前还有 {{alive}} 位玩家在场，开始自由发言推理吧！",
    vote: "第 {{round}} 轮：投票时间到，请大家作出决定！",
    game_over: "第 {{round}} 轮后对局结束！{{winner}}{{alive}} 位玩家坚持到了最后。中途出局：{{eliminated}}。大家辛苦了！",
    default: "第 {{round}} 轮（{{phase}}）：当前还有 {{alive}} 位玩家在场。",
  },
  de: {
    night: "Runde {{round}}: Die Nacht bricht an. Alle schließen die Augen und achten auf das geheime Signal.",
    day: "Runde {{round}}: Der Tag beginnt! Noch {{alive}} Spieler sind im Spiel. Die Diskussion startet!",
    vote: "Runde {{round}}: Zeit für die Abstimmung!",
    game_over: "Spielende nach Runde {{round}}! {{winner}} {{alive}} Spieler sind bis zum Schluss dabei. Unterwegs ausgeschieden: {{eliminated}}. Gut gespielt!",
    default: "Runde {{round}} ({{phase}}): Noch {{alive}} Spieler im Spiel.",
  },
  id: {
    night: "Ronde {{round}}: Malam tiba di pesta. Semua tutup mata dan tunggu sinyal rahasia di ponselmu.",
    day: "Ronde {{round}}: Pagi tiba! Tersisa {{alive}} pemain. Ayo mulai diskusi!",
    vote: "Ronde {{round}}: Waktunya memberikan suara!",
    game_over: "Permainan selesai setelah ronde {{round}}! {{winner}} {{alive}} pemain bertahan sampai akhir. Gugur di tengah jalan: {{eliminated}}. Mainnya seru!",
    default: "Ronde {{round}} ({{phase}}): {{alive}} pemain masih bertahan.",
  },
};

const WINNERS: Record<SupportedLocale, Record<string, string>> = {
  en: {
    good: "The village wins!",
    werewolf: "The werewolves win!",
    civilian: "The civilians win!",
    undercover: "The undercover side wins!",
  },
  "zh-CN": {
    good: "好人阵营获胜！",
    werewolf: "狼人阵营获胜！",
    civilian: "平民阵营获胜！",
    undercover: "卧底阵营获胜！",
  },
  de: {
    good: "Das Dorf gewinnt!",
    werewolf: "Die Werwölfe gewinnen!",
    civilian: "Die Bürger gewinnen!",
    undercover: "Die Undercover-Seite gewinnt!",
  },
  id: {
    good: "Warga desa menang!",
    werewolf: "Manusia serigala menang!",
    civilian: "Warga sipil menang!",
    undercover: "Kubu penyusup menang!",
  },
};

export function renderFallbackNarration(snapshot: GameProgressSnapshot): string {
  const dict = TEMPLATES[snapshot.locale] ?? TEMPLATES.en;
  const phaseKey = snapshot.phase.toLowerCase();
  const tpl = dict[phaseKey] ?? dict.default ?? "";
  const winner = WINNERS[snapshot.locale]?.[snapshot.winner ?? ""] ?? "";
  return tpl
    .replaceAll("{{winner}}", winner)
    .replaceAll("{{round}}", String(snapshot.roundNumber))
    .replaceAll("{{alive}}", String(snapshot.aliveCount))
    .replaceAll("{{phase}}", snapshot.phase)
    .replaceAll("{{eliminated}}", snapshot.eliminatedNames.join(", ") || "—");
}
