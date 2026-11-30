import type { SupportedLocale } from "../../auth/domain/types.js";
import type { GameProgressSnapshot } from "../domain/ports.js";

const TEMPLATES: Record<SupportedLocale, Record<string, string>> = {
  en: {
    night: "Round {{round}}: Night falls over the party. Everyone close your eyes and wait for your secret cue.",
    day: "Round {{round}}: Dawn breaks! {{alive}} players remain in the game. Let the discussion begin!",
    vote: "Round {{round}}: Time to cast your votes. Trust your instincts!",
    default: "Round {{round}} ({{phase}}): {{alive}} players still standing!",
  },
  "zh-CN": {
    night: "第 {{round}} 轮：夜幕降临，请所有朋友闭上双眼，留意各自手机上的秘密唤醒提示。",
    day: "第 {{round}} 轮：天亮了！目前还有 {{alive}} 位玩家在场，开始自由发言推理吧！",
    vote: "第 {{round}} 轮：投票时间到，请大家作出决定！",
    default: "第 {{round}} 轮（{{phase}}）：当前还有 {{alive}} 位玩家在场。",
  },
  de: {
    night: "Runde {{round}}: Die Nacht bricht an. Alle schließen die Augen und achten auf das geheime Signal.",
    day: "Runde {{round}}: Der Tag beginnt! Noch {{alive}} Spieler sind im Spiel. Die Diskussion startet!",
    vote: "Runde {{round}}: Zeit für die Abstimmung!",
    default: "Runde {{round}} ({{phase}}): Noch {{alive}} Spieler im Spiel.",
  },
  id: {
    night: "Ronde {{round}}: Malam tiba di pesta. Semua tutup mata dan tunggu sinyal rahasia di ponselmu.",
    day: "Ronde {{round}}: Pagi tiba! Tersisa {{alive}} pemain. Ayo mulai diskusi!",
    vote: "Ronde {{round}}: Waktunya memberikan suara!",
    default: "Ronde {{round}} ({{phase}}): {{alive}} pemain masih bertahan.",
  },
};

export function renderFallbackNarration(snapshot: GameProgressSnapshot): string {
  const dict = TEMPLATES[snapshot.locale] ?? TEMPLATES.en;
  const phaseKey = snapshot.phase.toLowerCase();
  const tpl = dict[phaseKey] ?? dict.default ?? "";
  return tpl
    .replaceAll("{{round}}", String(snapshot.roundNumber))
    .replaceAll("{{alive}}", String(snapshot.aliveCount))
    .replaceAll("{{phase}}", snapshot.phase);
}
