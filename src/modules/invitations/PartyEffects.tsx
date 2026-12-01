/**
 * Balloons, streamers and confetti that fill the screen as the letter comes out of its envelope.
 * Pure CSS and decorative: pieces get stable pseudo-random positions from their index.
 */
import type { CSSProperties } from "react";
import { createPortal } from "react-dom";

/** How long the whole show lasts; the page removes it after this. */
export const PARTY_EFFECTS_MS = 10_500;

const BALLOONS = 14;
const STREAMERS = 12;
const CONFETTI_PER_SIDE = 34;

/** Deterministic value in [0, 1) for a piece and a purpose. */
function rand(index: number, salt: number): number {
  const x = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

const pieceStyle = (vars: Record<string, string | number>) => vars as CSSProperties;

export function PartyEffects() {
  return createPortal(
    <div className="party-fx" aria-hidden="true" data-testid="party-effects">
      {Array.from({ length: STREAMERS }, (_, i) => (
        <span
          key={`s${i}`}
          className={`fx-streamer fx-c${i % 5}`}
          style={pieceStyle({
            "--x": `${4 + (i / STREAMERS) * 92 + rand(i, 1) * 4}%`,
            "--d": `${0.4 + rand(i, 2) * 2.2}s`,
            "--t": `${4.6 + rand(i, 3) * 2.4}s`,
            "--h": `${30 + rand(i, 4) * 26}vh`,
            "--r": `${(rand(i, 5) - 0.5) * 50}deg`,
          })}
        />
      ))}

      {Array.from({ length: BALLOONS }, (_, i) => (
        <span
          key={`b${i}`}
          className={`fx-balloon fx-c${i % 5}`}
          style={pieceStyle({
            "--x": `${3 + (i / BALLOONS) * 90 + rand(i, 6) * 6}%`,
            "--d": `${0.2 + rand(i, 7) * 2.6}s`,
            "--t": `${5.5 + rand(i, 8) * 3}s`,
            "--s": `${46 + rand(i, 9) * 34}px`,
            "--sway": `${14 + rand(i, 10) * 26}px`,
          })}
        >
          <i className="fx-balloon__body" />
        </span>
      ))}

      {(["left", "right"] as const).flatMap((side, sideIndex) =>
        Array.from({ length: CONFETTI_PER_SIDE }, (_, i) => {
          const n = i + sideIndex * 100;
          const toward = side === "left" ? 1 : -1;
          return (
            <span
              key={`c${side}${i}`}
              className={`fx-confetti fx-c${n % 5} ${
                n % 3 === 0 ? "fx-confetti--round" : ""
              } fx-confetti--${side}`}
              style={pieceStyle({
                "--dx": `${toward * (8 + rand(n, 11) * 48)}vw`,
                "--dy": `${-(35 + rand(n, 12) * 50)}vh`,
                "--rot": `${(rand(n, 13) - 0.5) * 1440}deg`,
                "--d": `${1 + rand(n, 14) * 0.6}s`,
                "--t": `${4.2 + rand(n, 15) * 2.4}s`,
              })}
            />
          );
        })
      )}
    </div>,
    document.body
  );
}
