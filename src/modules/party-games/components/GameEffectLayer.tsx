/** Full-screen, non-blocking effect for the public happening that `useGameEffects` found. */
import type { CSSProperties } from "react";
import { createPortal } from "react-dom";
import type { SupportedLocale } from "@domain/types";
import { defaultLocalizer } from "@core/i18n/localizer";
import type { GameEffect } from "./useGameEffects";
import "../gameTable.css";

const EMOJI: Record<GameEffect["kind"], string> = {
  night_fall: "🌙",
  night_deaths: "💀",
  night_peaceful: "🌅",
  vote_out: "🔨",
  vote_none: "⚖️",
  vote_runoff: "⚖️",
  hunter_shot: "🎯",
  hunter_pass: "🏹",
  winner_good: "🏆",
  winner_werewolf: "🐺",
  winner_civilian: "🏆",
  winner_undercover: "🕵️",
};

/** Falling pieces (embers, stars, confetti) get fixed pseudo-random places from their index. */
const piece = (i: number, salt: number) => {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

const PIECES = 26;

export function GameEffectLayer({
  locale,
  effect,
}: {
  locale: SupportedLocale;
  effect: GameEffect | null;
}) {
  if (!effect) return null;
  const t = (key: string, params?: Record<string, string | number>) =>
    defaultLocalizer.t(locale, key, params);
  const names = effect.names.join(", ");

  return createPortal(
    <div
      key={effect.id}
      className={`gfx gfx--${effect.kind}`}
      data-effect={effect.kind}
      role="status"
      aria-live="assertive"
    >
      <div className="gfx__wash" aria-hidden="true" />
      <div className="gfx__pieces" aria-hidden="true">
        {Array.from({ length: PIECES }, (_, i) => (
          <i
            key={i}
            style={
              {
                "--x": `${piece(i, 1) * 100}%`,
                "--d": `${piece(i, 2) * 1.2}s`,
                "--t": `${1.8 + piece(i, 3) * 1.6}s`,
                "--s": `${6 + piece(i, 4) * 12}px`,
              } as CSSProperties
            }
          />
        ))}
      </div>
      <div className="gfx__center">
        <span className="gfx__icon" aria-hidden="true">
          {EMOJI[effect.kind]}
        </span>
        <strong className="gfx__text">{t(`games.fx.${effect.kind}`, { names })}</strong>
      </div>
    </div>,
    document.body
  );
}
